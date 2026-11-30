// The Workflows page of `nightjar ui`: one Workflow map per Workflow in the checkout's factory.json (GLOSSARY.md), each the fixed build loop in the order a build reaches it with that Workflow's Steps at their points. It reads factory.json on every request and shows no live state.
import { STAGE_TEXT, type Stage } from './build-cost.js';
import { STAGES_IN_TIME } from './build-stages.js';
import { loadConfig, type Config } from './config.js';
import { escapeHtml as escape } from './markdown.js';
import { why } from './say.js';

// The page's address on the server.
export const WORKFLOWS_PATH = '/workflows';

type Workflow = NonNullable<Config['workflows']>[string];
type StepPoint = Workflow['steps'][number]['point'];

// What a box on a map stands for: a stage of the loop, one Step, or a point no stage of the Steps bar counts (the draft pull request, Publish).
export type BoxKind =
	| 'preflight'
	| 'tickets'
	| 'step'
	| 'noSteps'
	| 'feedback'
	| 'review'
	| 'reviewRounds'
	| 'pull'
	| 'conflictFix'
	| 'pullCheckFix'
	| 'publish';

export interface MapBox {
	readonly kind: BoxKind;
	readonly name: string;
	// the Steps bar stage whose bracket it sits under; null for the draft pull request and Publish
	readonly stage: Stage | null;
	// when a Step runs; only on a Step's box
	readonly point?: StepPoint;
}

export interface WorkflowMap {
	// null for the "No Workflow" map: what a Feature with no **Workflow:** line gets when no defaultWorkflow is set
	readonly workflow: string | null;
	// the map's id on the page, the Workflow's name made safe for one
	readonly anchor: string;
	// whether it is the defaultWorkflow
	readonly isDefault: boolean;
	// the boxes in the order a build reaches them
	readonly boxes: readonly MapBox[];
}

const POINT_TEXT: Readonly<Record<StepPoint, string>> = {
	afterEachTicket: 'after each Ticket',
	afterAllTickets: 'after all Tickets'
};

const box = (kind: BoxKind, name: string, stage: Stage | null): MapBox => ({ kind, name, stage });

// A Workflow's Steps at their points: those after each Ticket first, then those after all Tickets, each in factory.json's order. With none, one box says so.
function stepBoxes(flow: Workflow | undefined): MapBox[] {
	const steps = flow?.steps ?? [];
	if (steps.length === 0) return [box('noSteps', 'No Steps', 'steps')];
	const ordered = [
		...steps.filter((s) => s.point === 'afterEachTicket'),
		...steps.filter((s) => s.point === 'afterAllTickets')
	];
	return ordered.map((s) => ({ ...box('step', s.name, 'steps'), point: s.point }));
}

// The boxes of each stage of the loop. A Record, so a stage added to the loop without a box does not compile.
const BOXES: Readonly<Record<Stage, (flow: Workflow | undefined) => MapBox[]>> = {
	preflight: () => [box('preflight', 'Preflight', 'preflight')],
	tickets: () => [box('tickets', 'Build each Ticket', 'tickets')],
	steps: stepBoxes,
	feedback: () => [box('feedback', 'Feedback round', 'feedback')],
	review: () => [box('review', 'Review', 'review')],
	reviewRounds: () => [box('reviewRounds', 'Review rounds', 'reviewRounds')],
	// a Conflict fix, like a Pull-check fix, fixes the draft after the pull request opens, so the Steps bar counts both under Pull checks
	pullChecks: () => [
		box('conflictFix', 'Conflict fix', 'pullChecks'),
		box('pullCheckFix', 'Pull-check fix', 'pullChecks')
	]
};

// The first stage of the loop that works on the draft pull request, so the draft opens just before it.
const AFTER_PULL: Stage = 'pullChecks';

// One map's boxes: the loop's stages in time order, the draft pull request where it opens, and Publish last.
function boxesOf(flow: Workflow | undefined): MapBox[] {
	const loop = STAGES_IN_TIME.flatMap((stage) => [
		...(stage === AFTER_PULL ? [box('pull', 'Draft pull request', null)] : []),
		...BOXES[stage](flow)
	]);
	return [...loop, box('publish', 'Publish', null)];
}

// The page's own ids, which no map may take.
const PAGE_IDS = ['panels', 'scroll', 'live', 'top'];

// A name made safe for an id: letters, digits, `_`, `.` and `-`, every other run of characters one `-`.
const safeId = (name: string) => {
	const id = name.replace(/[^\p{L}\p{N}_.-]+/gu, '-');
	return id.replace(/^-+|-+$/g, '');
};

// The maps of a loaded factory.json: one per Workflow in its order, the defaultWorkflow marked, and before them a "No Workflow" map when no defaultWorkflow is set.
export function workflowMaps(config: Config): WorkflowMap[] {
	const taken = new Set(PAGE_IDS);
	const anchor = (want: string) => {
		const base = want === '' ? 'workflow' : want;
		let id = base;
		for (let i = 2; taken.has(id); i += 1) id = `${base}-${String(i)}`;
		taken.add(id);
		return id;
	};
	const named: WorkflowMap[] = [];
	for (const [name, flow] of Object.entries(config.workflows ?? {})) {
		named.push({
			workflow: name,
			anchor: anchor(safeId(name)),
			isDefault: name === config.defaultWorkflow,
			boxes: boxesOf(flow)
		});
	}
	if (config.defaultWorkflow !== undefined) return named;
	const none: WorkflowMap = {
		workflow: null,
		anchor: anchor('no-workflow'),
		isDefault: false,
		boxes: boxesOf(undefined)
	};
	return [none, ...named];
}

// The map's drawing, in viewBox units: a column of stage labels with their brackets, then the boxes, top to bottom in time order.
const WIDTH = 360;
const STAGE_RIGHT = 92;
const BRACKET_X = 100.5;
const BOX_X = 112.5;
const BOX_W = 224;
const PAD = 10;
const LINE = 16;
const GAP = 18;
const TOP = 8;
// the characters of a 13px name that fit on one line of a box
const FITS = 28;

// A name broken into lines that fit a box, at spaces where it can be, else mid-word.
function wrap(text: string): string[] {
	const lines: string[] = [];
	let line = '';
	for (const word of text.split(/\s+/).filter((w) => w !== '')) {
		let rest = word;
		while (rest.length > FITS) {
			if (line !== '') lines.push(line);
			lines.push(rest.slice(0, FITS));
			line = '';
			rest = rest.slice(FITS);
		}
		const next = line === '' ? rest : `${line} ${rest}`;
		if (next.length > FITS) {
			lines.push(line);
			line = rest;
		} else {
			line = next;
		}
	}
	if (line !== '') lines.push(line);
	return lines.length === 0 ? [''] : lines;
}

interface Placed {
	readonly box: MapBox;
	readonly y: number;
	readonly height: number;
	readonly lines: readonly string[];
}

// Each box's place down the map.
function place(boxes: readonly MapBox[]): Placed[] {
	let y = TOP;
	return boxes.map((b) => {
		const lines = [...wrap(b.name), ...(b.point === undefined ? [] : [POINT_TEXT[b.point]])];
		const placed = { box: b, y, height: PAD * 2 + lines.length * LINE, lines };
		y += placed.height + GAP;
		return placed;
	});
}

const n = (value: number) => String(Math.round(value * 10) / 10);

// One box: its outline, its name and, for a Step, its point. A `<tspan>` per line, each but the last ending in a space, so the words read and search as one text.
function boxSvg({ box: b, y, height, lines }: Placed): string {
	const named = lines.length - (b.point === undefined ? 0 : 1);
	const spans = lines
		.map((text, i) => {
			const cls = i < named ? 'wm-name' : 'wm-note';
			const space = i < lines.length - 1 ? ' ' : '';
			return `<tspan class="${cls}" x="${n(BOX_X + PAD)}" y="${n(y + PAD + 12 + i * LINE)}">${escape(text)}${space}</tspan>`;
		})
		.join('');
	return `<g><rect class="wm-box" x="${n(BOX_X)}" y="${n(y + 0.5)}" width="${n(BOX_W)}" height="${n(height - 1)}" rx="6"/><text>${spans}</text></g>`;
}

// The line from one box down to the next, with its arrowhead.
function flowSvg(from: Placed, to: Placed): string {
	const x = BOX_X + BOX_W / 2;
	const start = from.y + from.height;
	const end = to.y;
	return `<path class="wm-flow" d="M${n(x)} ${n(start)}V${n(end - 5)}"/><path class="wm-head" d="M${n(x - 4)} ${n(end - 6)}H${n(x + 4)}L${n(x)} ${n(end)}Z"/>`;
}

// A bracket beside each run of boxes that one stage of the Steps bar counts, with the stage's name.
function bracketsSvg(placed: readonly Placed[]): string {
	const runs: { stage: Stage; first: Placed; last: Placed }[] = [];
	let before: Placed | null = null;
	for (const p of placed) {
		const stage = p.box.stage;
		const run = runs.at(-1);
		if (stage !== null && run?.stage === stage && run.last === before) run.last = p;
		else if (stage !== null) runs.push({ stage, first: p, last: p });
		before = p;
	}
	return runs
		.map(({ stage, first, last }) => {
			const top = first.y + 4;
			const bottom = last.y + last.height - 4;
			const mid = (top + bottom) / 2;
			return (
				`<path class="wm-bracket" d="M${n(BRACKET_X + 6)} ${n(top)}H${n(BRACKET_X)}V${n(bottom)}H${n(BRACKET_X + 6)}"/>` +
				`<text class="wm-stage" x="${n(STAGE_RIGHT)}" y="${n(mid + 4)}" text-anchor="end">${escape(STAGE_TEXT[stage])}</text>`
			);
		})
		.join('');
}

const nameOf = (map: WorkflowMap) => map.workflow ?? 'No Workflow';

// The map as inline SVG, as wide as its viewBox and narrower where the page is, so it fits a phone. Every word on it is text.
function mapSvg(map: WorkflowMap): string {
	const placed = place(map.boxes);
	const last = placed.at(-1);
	const height = last === undefined ? TOP : last.y + last.height + TOP;
	const flows = placed.slice(1).map((to, i) => flowSvg(placed[i] ?? to, to));
	return (
		`<svg class="wm-svg" role="group" aria-label="Workflow map of ${escape(nameOf(map))}" viewBox="0 0 ${String(WIDTH)} ${n(height)}" width="${String(WIDTH)}" height="${n(height)}" focusable="false">` +
		flows.join('') +
		bracketsSvg(placed) +
		placed.map(boxSvg).join('') +
		'</svg>'
	);
}

// What a Feature gets this map by.
function whoGetsIt(map: WorkflowMap): string {
	const noLine = 'a Feature with no <code>**Workflow:**</code> line';
	if (map.workflow === null) return `what ${noLine} gets`;
	const line = `<code>**Workflow:** ${escape(map.workflow)}</code>`;
	return map.isDefault ? `a Feature with ${line}, and ${noLine}` : `a Feature with ${line}`;
}

// One map's section: its heading with the default mark, its tag row, its drawing and its details list, in that order.
function mapSection(map: WorkflowMap): string {
	const name = escape(nameOf(map));
	const mark = map.isDefault ? ' <span class="wm-default">default</span>' : '';
	return (
		`<section class="wm" id="${escape(map.anchor)}">` +
		`<h2>${name}${mark} <small>${whoGetsIt(map)}</small></h2>` +
		`<ul class="wm-tags" aria-label="What ${name} adds"></ul>` +
		mapSvg(map) +
		`<ul class="wm-details" aria-label="The boxes of ${name}"></ul>` +
		'</section>'
	);
}

const HEADER =
	'<header><h1>Workflows</h1> <span>The build loop each Workflow runs, from factory.json in this checkout</span></header>';

// The page's content: the lines for the whole page, then one section per map; when factory.json does not load, its error in their place.
export function workflowsMain(root: string): string {
	let config: Config;
	try {
		config = loadConfig(root);
	} catch (fault) {
		return (
			HEADER +
			`<p class="wm-fault" role="alert">Nightjar cannot draw the Workflow maps: factory.json does not load.</p>` +
			`<pre>${escape(why(fault))}</pre>`
		);
	}
	const lines =
		Object.keys(config.workflows ?? {}).length === 0
			? '<p class="wm-line">This repo has no Workflows: <code>workflows</code> in <code>factory.json</code> adds Steps to the build loop.</p>'
			: '';
	return HEADER + lines + workflowMaps(config).map(mapSection).join('');
}
