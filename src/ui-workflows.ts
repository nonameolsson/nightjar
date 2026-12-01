// The Workflows page of `nightjar ui`: one Workflow map per Workflow in the checkout's factory.json (GLOSSARY.md), each the fixed build loop in the order a build reaches it with that Workflow's Steps at their points. It reads factory.json on every request and shows no live state.
import { conflictFixLimits, LIMITS, pullFixLimits } from './build.js';
import { STAGE_TEXT, type Stage } from './build-cost.js';
import { neverRun, STAGES_IN_TIME } from './build-stages.js';
import {
	DEFAULT_PREFLIGHT,
	DEFAULT_REVIEW_FIX_ROUNDS,
	DEFAULT_ROUNDS,
	loadConfig,
	promptFileOf,
	type Config
} from './config.js';
import { AUTOMATIC_ROUNDS } from './feedback-round.js';
import { escapeHtml as escape } from './markdown.js';
import { why } from './say.js';
import { promptOf, skillsNamed } from './workflow.js';
import { readInside } from './worktree.js';

// The page's address on the server.
export const WORKFLOWS_PATH = '/workflows';

type Workflow = NonNullable<Config['workflows']>[string];
type Step = Workflow['steps'][number];
type StepPoint = Step['point'];

// How the page reads a file of the checkout, by its path from the root; null when it is not there. A Step's `@file` prompt is read through it, as `nightjar doctor` reads it.
export type ReadFile = (path: string) => Promise<string | null>;

// One line of a box's detail: what it is and what it says. `missing` marks a Step's `@file` that is not in the checkout.
export interface Fact {
	readonly label: string;
	readonly value: string;
	readonly missing?: true;
}

// What a box opens to.
export interface BoxDetail {
	readonly facts: readonly Fact[];
}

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

// Who does a box's work: the Coding agent in a Session, Nightjar's own code with no agent, or a person.
export type Who = 'agent' | 'nightjar' | 'person';

// What a round's cap limits: the fix rounds of a red check, the rounds of a Step with an `until`, the Review rounds, the fixes of a draft pull request, the automatic Feedback rounds, or the Preflight run again on each Go.
export type CapKind = 'check' | 'until' | 'reviewRounds' | 'fix' | 'feedback' | 'preflight';

// A round's cap, drawn as a dashed return line on a box: how many times the work may go round again.
export interface Cap {
	readonly kind: CapKind;
	// the most rounds, read from factory.json or from the default the build loop uses; null when no number caps them, as for the Preflight
	readonly rounds: number | null;
	// what the rounds are, in a few words
	readonly label: string;
	// the cap in words, as the return line says it
	readonly text: string;
	// the box the line returns to: the box's own kind for a loop on itself, the Review for the Review rounds
	readonly returnsTo: BoxKind;
	// whether the box it sits on is off, so a build never goes round
	readonly off: boolean;
}

// A cap before its box's state is known.
type BareCap = Omit<Cap, 'off'>;

export interface MapBox {
	readonly kind: BoxKind;
	readonly name: string;
	// the Steps bar stage whose bracket it sits under; null for the draft pull request and Publish
	readonly stage: Stage | null;
	// when a Step runs; only on a Step's box
	readonly point?: StepPoint;
	readonly who: Who;
	// whether the repo's factory.json turns the stage off, so a build skips it
	readonly off: boolean;
	// whether the stage runs only under `--watch`, on or off
	readonly watchOnly: boolean;
	// the box's own round, then the check's fix rounds when its Session runs the check; none for a box with no rounds
	readonly caps: readonly Cap[];
	// what the box opens to under the map
	readonly detail: BoxDetail;
}

// A box before its who, its state, its caps and its detail from the config are known; a Step's own cap is already on it.
type BareBox = Omit<MapBox, 'who' | 'off' | 'watchOnly' | 'caps' | 'detail'> & {
	readonly caps?: readonly BareCap[];
};

// A way into a build, which a person (or a Source in a trusted person's name) opens: the Go, a standing Go from a Source, or a trusted request for changes.
export interface WayIn {
	readonly id: 'go' | 'standingGo' | 'changes';
	readonly name: string;
	// what it is, in words
	readonly text: string;
	// the box it enters at: null before the first stage
	readonly enters: BoxKind | null;
}

// What leads to an exit: its words, the box it comes from, and whether that box is off, so the cause is off with it.
export interface Cause {
	readonly text: string;
	readonly on: BoxKind;
	readonly off: boolean;
}

// A way out of a build, named by the Signal it puts on the Feature, each with what leads to it.
export interface Exit {
	readonly signal: 'needsInfo' | 'needsPerson';
	readonly name: string;
	readonly causes: readonly Cause[];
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
	// where a person comes in: the Go and a standing Go before the first stage, a request for changes at the Feedback round
	readonly waysIn: readonly WayIn[];
	// where a build hands the Feature back: needs info, needs a person, and for a note Workflow the note
	readonly exits: readonly Exit[];
	// the pause for the day's budget or minutes: a note on the loop, never an exit, as the run comes back to it on its own
	readonly pause: string;
	// what the Workflow adds to the sandbox: a port it serves on, the local network, its own allowed commands
	readonly adds: readonly string[];
	// what a build under it produces
	readonly output: string;
	// the Workflow's own prompt, given in every Ticket's Session; null when it has none
	readonly prompt: string | null;
}

const POINT_TEXT: Readonly<Record<StepPoint, string>> = {
	afterEachTicket: 'after each Ticket',
	afterAllTickets: 'after all Tickets'
};

const box = (kind: BoxKind, name: string, stage: Stage | null): BareBox => ({ kind, name, stage });

const WHO: Readonly<Record<BoxKind, Who>> = {
	preflight: 'agent',
	tickets: 'agent',
	step: 'agent',
	noSteps: 'agent',
	feedback: 'agent',
	review: 'agent',
	reviewRounds: 'agent',
	pull: 'nightjar',
	conflictFix: 'agent',
	pullCheckFix: 'agent',
	publish: 'nightjar'
};

const WHO_TEXT: Readonly<Record<Who, string>> = {
	agent: 'Coding agent',
	nightjar: 'Nightjar, no agent',
	person: 'A person'
};

// The passes that run only under `--watch`, on a pull request already open.
const WATCH_ONLY: ReadonlySet<BoxKind> = new Set(['conflictFix', 'pullCheckFix', 'publish']);

// Whether factory.json turns a box off. What the Steps bar counts as never run is read from its own `neverRun`; the Conflict fix, Publish and Preflight the bar has no such rule for, so each is off unless its setting turns it on.
const OFF: Readonly<Record<BoxKind, (config: Config, never: ReadonlySet<Stage>) => boolean>> = {
	preflight: (config) => config.preflight?.enabled !== true,
	tickets: () => false,
	step: () => false,
	noSteps: (_, never) => never.has('steps'),
	feedback: () => false,
	review: (_, never) => never.has('review'),
	reviewRounds: (_, never) => never.has('reviewRounds'),
	pull: () => false,
	conflictFix: (config) => config.conflicts?.enabled !== true,
	pullCheckFix: (_, never) => never.has('pullChecks'),
	publish: (config) => config.publish !== true
};

const cap = (
	kind: CapKind,
	rounds: number | null,
	label: string,
	returnsTo: BoxKind,
	text = `up to ${String(rounds)}`
): BareCap => ({ kind, rounds, label, text, returnsTo });

// A Workflow's Steps at their points: those after each Ticket first, then those after all Tickets, each in factory.json's order. With none, one box says so.
function stepBoxes(flow: Workflow | undefined): BareBox[] {
	const steps = flow?.steps ?? [];
	if (steps.length === 0) return [box('noSteps', 'No Steps', 'steps')];
	const ordered = [
		...steps.filter((s) => s.point === 'afterEachTicket'),
		...steps.filter((s) => s.point === 'afterAllTickets')
	];
	return ordered.map((s) => {
		// a Step runs again only while it has an `until`, as the build loop reads it
		const rounds = s.maxRounds ?? DEFAULT_ROUNDS;
		const own = s.until === undefined ? [] : [cap('until', rounds, 'Rounds of this Step', 'step')];
		return { ...box('step', s.name, 'steps'), point: s.point, caps: own };
	});
}

// The boxes whose Session runs the check, so a red check gets fix rounds in it: the Preflight and the Review change no file, a Publish and the draft pull request run no Session.
const RUNS_CHECK: ReadonlySet<BoxKind> = new Set([
	'tickets',
	'step',
	'feedback',
	'reviewRounds',
	'conflictFix',
	'pullCheckFix'
]);

// The check's fix rounds on a box, from the build loop's own limit, and spent within the Session's budget.
const checkCap = (on: BoxKind): BareCap =>
	cap(
		'check',
		LIMITS.fixRounds,
		'Fix rounds on a red check',
		on,
		`up to ${String(LIMITS.fixRounds)}, within the budget`
	);

// A box's own round besides the check's, each cap read where the build loop reads it: the config, else its default. A Step's own is on its box already.
const CAP_OF: Readonly<Record<BoxKind, (config: Config) => BareCap[]>> = {
	// the Preflight has no count: a build that is not buildable stops, and each later Go runs it again
	preflight: () => [
		cap(
			'preflight',
			null,
			'Rounds of the Preflight',
			'preflight',
			'again on each Go until buildable'
		)
	],
	tickets: () => [],
	step: () => [],
	noSteps: () => [],
	feedback: () => [
		cap(
			'feedback',
			AUTOMATIC_ROUNDS,
			'Automatic rounds',
			'feedback',
			`up to ${String(AUTOMATIC_ROUNDS)} per pull request, then only a Go starts another`
		)
	],
	review: () => [],
	reviewRounds: (config) => [
		cap(
			'reviewRounds',
			config.review?.fixRounds ?? DEFAULT_REVIEW_FIX_ROUNDS,
			'Back to the Review',
			'review'
		)
	],
	pull: () => [],
	conflictFix: (config) => [
		cap(
			'fix',
			conflictFixLimits(config.conflicts).conflictFixRounds,
			'Fixes per pull request',
			'conflictFix'
		)
	],
	pullCheckFix: (config) => [
		cap(
			'fix',
			pullFixLimits(config.pullChecks).pullFixRounds,
			'Fixes per pull request',
			'pullCheckFix'
		)
	],
	publish: () => []
};

// The boxes of each stage of the loop. A Record, so a stage added to the loop without a box does not compile.
const BOXES: Readonly<Record<Stage, (flow: Workflow | undefined) => BareBox[]>> = {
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

// What a Session may spend and be run on, for a box that starts one.
interface Spend {
	readonly usd: number;
	readonly minutes: number;
	readonly model: string | undefined;
	readonly effort: string | undefined;
}

// A Session that runs on the defaults a build runs on: the config's own model and effort, and what a Ticket may spend.
const ticketSpend = (config: Config): Spend => ({
	usd: LIMITS.ticketUsd,
	minutes: LIMITS.ticketMinutes,
	model: config.model,
	effort: config.effort
});

// The Review's own model and effort, else the defaults.
const reviewOwn = (config: Config) => ({
	model: config.review?.model ?? config.model,
	effort: config.review?.effort ?? config.effort
});

// What each box's Session may spend, read where the build loop reads it: the config, else its default. Null for a box that starts no Session.
const SPEND: Readonly<Record<BoxKind, (config: Config) => Spend | null>> = {
	preflight: (config) => ({
		usd: config.preflight?.usd ?? DEFAULT_PREFLIGHT.usd,
		minutes: config.preflight?.minutes ?? DEFAULT_PREFLIGHT.minutes,
		model: config.preflight?.model ?? config.model,
		effort: config.preflight?.effort ?? config.effort
	}),
	tickets: ticketSpend,
	step: () => null,
	noSteps: () => null,
	feedback: ticketSpend,
	review: (config) => ({
		usd: LIMITS.reviewUsd,
		minutes: LIMITS.reviewMinutes,
		...reviewOwn(config)
	}),
	reviewRounds: (config) => ({ ...ticketSpend(config), ...reviewOwn(config) }),
	pull: () => null,
	conflictFix: (config) => {
		const limits = conflictFixLimits(config.conflicts);
		return {
			...ticketSpend(config),
			usd: limits.conflictFixUsd,
			minutes: limits.conflictFixMinutes
		};
	},
	pullCheckFix: (config) => {
		const limits = pullFixLimits(config.pullChecks);
		return { ...ticketSpend(config), usd: limits.pullFixUsd, minutes: limits.pullFixMinutes };
	},
	publish: () => null
};

const usdText = (usd: number) => `$${String(usd)}`;
const minutesText = (minutes: number) => `${String(minutes)} minute${minutes === 1 ? '' : 's'}`;
const DEFAULT_TEXT = "the Coding agent's own default";

// A box's dollars, minutes, model and effort; a box that starts no Session says so.
function spendFacts(spend: Spend | null): Fact[] {
	if (spend === null) {
		return [
			{ label: 'Dollars', value: 'none, no Session' },
			{ label: 'Minutes', value: 'none, no Session' },
			{ label: 'Model', value: 'none, no Coding agent' },
			{ label: 'Effort', value: 'none, no Coding agent' }
		];
	}
	return [
		{ label: 'Dollars', value: usdText(spend.usd) },
		{ label: 'Minutes', value: minutesText(spend.minutes) },
		{ label: 'Model', value: spend.model ?? DEFAULT_TEXT },
		{ label: 'Effort', value: spend.effort ?? DEFAULT_TEXT }
	];
}

// A Step's detail: when it runs, its prompt (an `@file` as its path, never the file's text, and "missing" when the checkout has none), its `until`, its rounds, its dollars and the skills its prompt names.
async function stepFacts(s: Step, read: ReadFile): Promise<Fact[]> {
	const prompt = await promptOf(s.prompt, read);
	const named = 'missing' in prompt ? [] : skillsNamed(prompt.text);
	return [
		{ label: 'Runs', value: POINT_TEXT[s.point] },
		promptFact(s.prompt, prompt),
		{ label: 'Until', value: s.until ?? 'none, one round' },
		{ label: 'Max rounds', value: roundsText(s) },
		{ label: 'Budget', value: budgetText(s) },
		{ label: 'Skills', value: named.length === 0 ? 'none' : named.map((k) => `/${k}`).join(', ') }
	];
}

// A Step's prompt as its detail shows it: the text, or the `@file` path (marked missing when the checkout has none), never the file's contents.
function promptFact(prompt: string, read: Awaited<ReturnType<typeof promptOf>>): Fact {
	if ('missing' in read) return { label: 'Prompt', value: `@${read.missing}`, missing: true };
	return { label: 'Prompt', value: promptFileOf(prompt) === null ? read.text : prompt };
}

// How many rounds a Step may run: one without an `until`, else its `maxRounds` or the default.
function roundsText(s: Step): string {
	if (s.until === undefined) return 'none, one round';
	if (s.maxRounds === undefined) return `${String(DEFAULT_ROUNDS)}, the default`;
	return String(s.maxRounds);
}

// What a Step's run may cost: its own `budgetUsd`, else a Ticket's.
function budgetText(s: Step): string {
	if (s.budgetUsd === undefined) return `${usdText(LIMITS.ticketUsd)}, a Ticket's`;
	return usdText(s.budgetUsd);
}

// What a box opens to: a Step its own settings; the Tickets box, the Workflow's prompt too; every other box what its Session may spend.
async function detailOf(
	b: BareBox,
	config: Config,
	flow: Workflow | undefined,
	read: ReadFile
): Promise<BoxDetail> {
	const step = b.kind === 'step' ? flow?.steps.find((s) => s.name === b.name) : undefined;
	if (step !== undefined) return { facts: await stepFacts(step, read) };
	const text = b.kind === 'tickets' ? flow?.prompt : undefined;
	const prompt: Fact[] = text === undefined ? [] : [{ label: 'Workflow prompt', value: text }];
	return { facts: [...spendFacts(SPEND[b.kind](config)), ...prompt] };
}

// One map's boxes: the loop's stages in time order, the draft pull request where it opens, and Publish last. `name` is the map's Workflow, null for the "No Workflow" map.
function boxesOf(config: Config, name: string | null, read: ReadFile): Promise<MapBox[]> {
	const flow = name === null ? undefined : config.workflows?.[name];
	const never = neverRun(config, name);
	const loop = STAGES_IN_TIME.flatMap((stage) => [
		...(stage === AFTER_PULL ? [box('pull', 'Draft pull request', null)] : []),
		...BOXES[stage](flow)
	]);
	return Promise.all(
		[...loop, box('publish', 'Publish', null)].map(async (b) => {
			const off = OFF[b.kind](config, never);
			const caps = [
				...(b.caps ?? []),
				...CAP_OF[b.kind](config),
				...(RUNS_CHECK.has(b.kind) ? [checkCap(b.kind)] : [])
			];
			return {
				...b,
				who: WHO[b.kind],
				off,
				watchOnly: WATCH_ONLY.has(b.kind),
				// a cap on a box that is off is off too
				caps: caps.map((c) => ({ ...c, off })),
				detail: await detailOf(b, config, flow, read)
			};
		})
	);
}

// The ways into a build, the same on every map: the Go and a standing Go from a Source enter before the first stage, a trusted request for changes on the draft pull request at the Feedback round.
const WAYS_IN: readonly WayIn[] = [
	{
		id: 'go',
		name: 'The Go',
		text: 'a person puts it on a Feature',
		enters: null
	},
	{
		id: 'standingGo',
		name: 'A standing Go',
		text: 'a Source with "go": true gives it',
		enters: null
	},
	{
		id: 'changes',
		name: 'Request for changes',
		text: 'a trusted request on the draft pull request',
		enters: 'feedback'
	}
];

// What leads to each exit, each from the box it comes from. A cause on a box that is off is off with it.
const CAUSES: Readonly<Record<Exit['signal'], readonly (readonly [string, BoxKind])[]>> = {
	needsInfo: [
		['questions on a Ticket', 'tickets'],
		['a Feedback round that failed', 'feedback'],
		['Preflight questions', 'preflight']
	],
	needsPerson: [
		['blocked', 'tickets'],
		['out of Review rounds', 'reviewRounds'],
		['out of Pull-check fixes', 'pullCheckFix'],
		['out of Conflict fixes', 'conflictFix'],
		['Preflight out of reach', 'preflight']
	]
};

const EXIT_NAME: Readonly<Record<Exit['signal'], string>> = {
	needsInfo: 'needs info',
	needsPerson: 'needs a person'
};

// A Workflow with `output: "note"` ends at the draft pull request, and always comes back to a person to read the note.
const NOTE_EXIT = 'needs a person: read the note';

// The pause for the day's budget or minutes, which is a note on the loop and no exit: the run comes back to it on its own.
const PAUSE = 'Pause: the budget or minutes for the day ran out. The run comes back on its own.';

// A map's exits: needs info and needs a person, each with its causes, and after them the note exit of a note Workflow.
function exitsOf(boxes: readonly MapBox[], flow: Workflow | undefined): Exit[] {
	const off = (kind: BoxKind) => boxes.find((b) => b.kind === kind)?.off ?? false;
	const exits: Exit[] = [];
	for (const signal of ['needsInfo', 'needsPerson'] as const) {
		const causes = CAUSES[signal].map(([text, on]) => ({ text, on, off: off(on) }));
		exits.push({ signal, name: EXIT_NAME[signal], causes });
	}
	if (flow?.output !== 'note') return exits;
	const cause: Cause = {
		text: 'always, after the draft pull request',
		on: 'pull',
		off: off('pull')
	};
	return [...exits, { signal: 'needsPerson', name: NOTE_EXIT, causes: [cause] }];
}

// What a Workflow adds to the sandbox. The "No Workflow" map adds nothing.
function addsOf(flow: Workflow | undefined): string[] {
	const adds: string[] = [];
	if (flow?.serve !== undefined) adds.push('serves on a port');
	if (flow?.localNetwork === true) adds.push('local network');
	for (const command of flow?.allowedCommands ?? []) adds.push(command);
	return adds;
}

const outputOf = (flow: Workflow | undefined) =>
	flow?.output === 'note' ? 'Note under docs/research/' : 'Draft pull request';

// The page's own ids, which no map may take.
const PAGE_IDS = ['panels', 'scroll', 'live', 'top'];

// A name made safe for an id: letters, digits, `_`, `.` and `-`, every other run of characters one `-`.
const safeId = (name: string) => {
	const id = name.replace(/[^\p{L}\p{N}_.-]+/gu, '-');
	return id.replace(/^-+|-+$/g, '');
};

// The maps of a loaded factory.json: one per Workflow in its order, the defaultWorkflow marked, and before them a "No Workflow" map when no defaultWorkflow is set.
export async function workflowMaps(config: Config, read: ReadFile): Promise<WorkflowMap[]> {
	const taken = new Set(PAGE_IDS);
	const anchor = (want: string) => {
		// a name of dots alone would be no path of its own
		const base = want === '' || /^\.+$/.test(want) ? 'workflow' : want;
		let id = base;
		for (let i = 2; taken.has(id); i += 1) id = `${base}-${String(i)}`;
		taken.add(id);
		return id;
	};
	const make = async (
		name: string | null,
		id: string,
		isDefault: boolean
	): Promise<WorkflowMap> => {
		const boxes = await boxesOf(config, name, read);
		const flow = name === null ? undefined : config.workflows?.[name];
		return {
			workflow: name,
			anchor: id,
			isDefault,
			boxes,
			waysIn: WAYS_IN,
			exits: exitsOf(boxes, flow),
			pause: PAUSE,
			adds: addsOf(flow),
			output: outputOf(flow),
			prompt: flow?.prompt ?? null
		};
	};
	// the anchors are taken in the page's order, before any map is made
	const wanted: [string | null, string, boolean][] = [];
	for (const name of Object.keys(config.workflows ?? {})) {
		wanted.push([name, anchor(safeId(name)), name === config.defaultWorkflow]);
	}
	if (config.defaultWorkflow === undefined) wanted.unshift([null, anchor('no-workflow'), false]);
	return Promise.all(wanted.map(([name, id, isDefault]) => make(name, id, isDefault)));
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
// A way in that enters at a box sits above it, set in from the box's left edge so the loop's own line runs past it.
const SIDE_X = BOX_X + 28;
const SIDE_W = BOX_W - 28;
const BYPASS_X = BOX_X + 14;
// the characters of a 13px name that fit on one line of a box
const FITS = 28;

// the characters of a 12px line that fit past the indent of a cap's words
const CAP_FITS = 26;

// A name broken into lines that fit a box, at spaces where it can be, else mid-word.
function wrap(text: string, fits = FITS): string[] {
	const lines: string[] = [];
	let line = '';
	for (const word of text.split(/\s+/).filter((w) => w !== '')) {
		let rest = word;
		while (rest.length > fits) {
			if (line !== '') lines.push(line);
			lines.push(rest.slice(0, fits));
			line = '';
			rest = rest.slice(fits);
		}
		const next = line === '' ? rest : `${line} ${rest}`;
		if (next.length > fits) {
			lines.push(line);
			line = rest;
		} else {
			line = next;
		}
	}
	if (line !== '') lines.push(line);
	return lines.length === 0 ? [''] : lines;
}

// One line of a box: its name, a Step's point, who does it (indented past its mark), a state it is in, or a round's cap, its label and then its words. `cap` is the index of the cap that a cap's line belongs to.
interface Row {
	readonly cls: 'wm-name' | 'wm-note' | 'wm-who' | 'wm-state' | 'wm-cap-label' | 'wm-cap';
	readonly text: string;
	readonly cap?: number;
}

interface Placed {
	readonly box: MapBox;
	readonly y: number;
	readonly height: number;
	readonly rows: readonly Row[];
}

// The lines of a box, top to bottom: its name, a Step's point, who does it, the states it is in, then each cap's label and words.
function rowsOf(b: MapBox): Row[] {
	return [
		...wrap(b.name).map((text): Row => ({ cls: 'wm-name', text })),
		...(b.point === undefined ? [] : [{ cls: 'wm-note', text: POINT_TEXT[b.point] } satisfies Row]),
		{ cls: 'wm-who', text: WHO_TEXT[b.who] },
		...(b.off ? [{ cls: 'wm-state', text: 'off in factory.json' } satisfies Row] : []),
		...(b.watchOnly ? [{ cls: 'wm-state', text: 'under --watch only' } satisfies Row] : []),
		...b.caps.flatMap((c, cap) => [
			...wrap(c.label, CAP_FITS).map((text): Row => ({ cls: 'wm-cap-label', text, cap })),
			...wrap(c.text, CAP_FITS).map((text): Row => ({ cls: 'wm-cap', text, cap }))
		])
	];
}

type Reserve = ReadonlyMap<BoxKind, number>;

// Each box's place down the map, from `from`. `reserve` leaves room above a kind of box for the boxes of the ways in that enter at it.
function place(boxes: readonly MapBox[], from: number, reserve: Reserve): Placed[] {
	let y = from;
	return boxes.map((b) => {
		y += reserve.get(b.kind) ?? 0;
		const rows = rowsOf(b);
		const placed = { box: b, y, height: PAD * 2 + rows.length * LINE, rows };
		y += placed.height + GAP;
		return placed;
	});
}

const n = (value: number) => String(Math.round(value * 10) / 10);

// How far the words of who does a box sit in from the box's edge, past the mark.
const MARK_W = 16;

// The mark of who does a box, a shape of its own for each so no hue tells them apart: a ring for the Coding agent, a square for Nightjar, a diamond for a person. `cy` is the middle of its line, `left` the box's left edge.
function markSvg(who: Who, cy: number, left = BOX_X): string {
	const cx = left + PAD + 5;
	const shape: Readonly<Record<Who, string>> = {
		agent: `<circle class="wm-agent" cx="${n(cx)}" cy="${n(cy)}" r="4.5"/>`,
		nightjar: `<rect class="wm-nightjar" x="${n(cx - 4)}" y="${n(cy - 4)}" width="8" height="8" rx="1"/>`,
		person: `<path class="wm-person" d="M${n(cx)} ${n(cy - 5.5)}L${n(cx + 5.5)} ${n(cy)}L${n(cx)} ${n(cy + 5.5)}L${n(cx - 5.5)} ${n(cy)}Z"/>`
	};
	return shape[who];
}

// The id of a box's `<details>` under its map. A `:` is no part of a map's anchor, so no box's id is another map's.
const boxId = (map: WorkflowMap, at: number) => `${map.anchor}:${String(at + 1)}`;

// One box: its outline, its name, a Step's point, who does it with its mark, and the states it is in, in a link to the box's detail under the map. A `<tspan>` per line, each but the last ending in a space, so the words read and search as one text. A box the repo turns off is in a `wm-off` group.
function boxSvg({ box: b, y, height, rows }: Placed, id: string): string {
	const base = (i: number) => y + PAD + 12 + i * LINE;
	const spans = rows
		.map(({ cls, text }, i) => {
			const space = i < rows.length - 1 ? ' ' : '';
			const flush = cls === 'wm-name' || cls === 'wm-note' || cls === 'wm-state';
			const x = flush ? BOX_X + PAD : BOX_X + PAD + MARK_W;
			return `<tspan class="${cls}" x="${n(x)}" y="${n(base(i))}">${escape(text)}${space}</tspan>`;
		})
		.join('');
	const who = rows.findIndex((r) => r.cls === 'wm-who');
	// the map's own Steps, the part of the loop its Workflow adds, are drawn heavier
	const open = b.off ? '<g class="wm-off">' : b.kind === 'step' ? '<g class="wm-own">' : '<g>';
	return `${open}<a href="#${escape(id)}"><rect class="wm-box" x="${n(BOX_X)}" y="${n(y + 0.5)}" width="${n(BOX_W)}" height="${n(height - 1)}" rx="6"/>${markSvg(b.who, base(who) - 4)}<text>${spans}</text></a></g>`;
}

// The line down from `start` to `end` at `x`, with its arrowhead.
function flowSvg(x: number, start: number, end: number): string {
	return `<path class="wm-flow" d="M${n(x)} ${n(start)}V${n(end - 5)}"/><path class="wm-head" d="M${n(x - 4)} ${n(end - 6)}H${n(x + 4)}L${n(x)} ${n(end)}Z"/>`;
}

// A way in or out is a person's box. A line of one: a name, what it is, a cause (with a dot before it), who does it, or the pause.
interface WayRow {
	readonly cls:
		'wm-way' | 'wm-way-note' | 'wm-way-cause' | 'wm-way-cause-off' | 'wm-who' | 'wm-pause';
	readonly text: string;
	// whether a dot leads the line, on the first line of a cause
	readonly dot: boolean;
}

interface PlacedWay {
	readonly x: number;
	readonly width: number;
	readonly y: number;
	readonly height: number;
	readonly rows: readonly WayRow[];
}

// The characters of a 12px or 13px line that fit a box `width` wide, past `indent`.
function wayFits(width: number, indent = 0): number {
	return Math.max(8, Math.floor((width - PAD * 2 - indent) / 7.3));
}

function wayRows(cls: WayRow['cls'], text: string, fits: number, dot = false): WayRow[] {
	return wrap(text, fits).map((line, i) => ({ cls, text: line, dot: dot && i === 0 }));
}

const PERSON_ROW: WayRow = { cls: 'wm-who', text: WHO_TEXT.person, dot: false };

// Where a way in enters, in words: before the first stage, or at the box it names.
function whereIn(map: WorkflowMap, way: WayIn): string {
	if (way.enters === null) return 'before the first stage';
	const box = map.boxes.find((b) => b.kind === way.enters);
	return `at the ${box?.name ?? 'build'}`;
}

// The boxes on a way in, at `width`: each way's name and what it is and where it enters, then a person as who does it.
function waysInRows(map: WorkflowMap, ways: readonly WayIn[], width: number): WayRow[] {
	const fits = wayFits(width);
	const rows = ways.flatMap((w) => [
		...wayRows('wm-way', w.name, fits),
		...wayRows('wm-way-note', `${w.text}, entering ${whereIn(map, w)}`, fits)
	]);
	return [...rows, PERSON_ROW];
}

// An exit's name, what leads to it, then a person as who does it. A cause on a box that is off says so, and is Muted.
function exitRows(exit: Exit, width: number): WayRow[] {
	const rows = wayRows('wm-way', exit.name, wayFits(width));
	for (const c of exit.causes) {
		const cls = c.off ? 'wm-way-cause-off' : 'wm-way-cause';
		const text = c.off ? `${c.text}, off in factory.json` : c.text;
		rows.push(...wayRows(cls, text, wayFits(width, MARK_W), true));
	}
	return [...rows, PERSON_ROW];
}

const heightOf = (rows: readonly unknown[]) => PAD * 2 + rows.length * LINE;

function dotSvg(cx: number, cy: number): string {
	return `<circle class="wm-way-dot" cx="${n(cx)}" cy="${n(cy)}" r="1.5"/>`;
}

// One way's box, with the person mark. A `<tspan>` per line, as in a box of the loop.
function waySvg({ x, width, y, height, rows }: PlacedWay): string {
	const base = (i: number) => y + PAD + 12 + i * LINE;
	const left = x + PAD;
	const spans = rows
		.map(({ cls, text }, i) => {
			const space = i < rows.length - 1 ? ' ' : '';
			const flush = cls === 'wm-way' || cls === 'wm-way-note';
			return `<tspan class="${cls}" x="${n(flush ? left : left + MARK_W)}" y="${n(base(i))}">${escape(text)}${space}</tspan>`;
		})
		.join('');
	const dots = rows.map((r, i) => (r.dot ? dotSvg(left + 5, base(i) - 4) : '')).join('');
	const who = rows.findIndex((r) => r.cls === 'wm-who');
	return `<g><rect class="wm-box" x="${n(x)}" y="${n(y + 0.5)}" width="${n(width)}" height="${n(height - 1)}" rx="6"/>${dots}${markSvg('person', base(who) - 4, x)}<text>${spans}</text></g>`;
}

// The pause, a note on the loop: two bars and a few words, in no box and with no line to or from it.
function pauseSvg(y: number, rows: readonly WayRow[]): string {
	const left = BOX_X + PAD;
	const spans = rows
		.map(({ cls, text }, i) => {
			const space = i < rows.length - 1 ? ' ' : '';
			return `<tspan class="${cls}" x="${n(left + MARK_W)}" y="${n(y + 12 + i * LINE)}">${escape(text)}${space}</tspan>`;
		})
		.join('');
	const bar = (x: number) => `M${n(x)} ${n(y + 4)}V${n(y + 12)}`;
	return `<g><path class="wm-pause-mark" d="${bar(left + 2)}${bar(left + 8)}"/><text>${spans}</text></g>`;
}

// How far a return line sits out from the box's right edge.
const RETURN_OUT = 10;

// Each cap's dashed return line, out of the box's right edge from its last line and back in: to the cap's first line for a loop on the box, else to the box it returns to, with an arrowhead where it goes in. A line on a box that is off is drawn dotted, with a hollow head.
function returnsSvg(placed: readonly Placed[]): string {
	const edge = BOX_X + BOX_W;
	const middle = (p: Placed, row: number) => p.y + PAD + 8 + row * LINE;
	const drawn: string[] = [];
	for (const p of placed) {
		for (const [i, c] of p.box.caps.entries()) {
			const rows = p.rows.flatMap((r, at) => (r.cap === i ? [at] : []));
			const from = middle(p, rows.at(-1) ?? 0);
			const onItself = c.returnsTo === p.box.kind;
			const target = placed.find((q) => q.box.kind === c.returnsTo);
			const to = onItself || target === undefined ? middle(p, rows[0] ?? 0) : middle(target, 0);
			const off = c.off ? ' wm-return-off' : '';
			const head = c.off ? 'wm-head-off' : 'wm-return-head';
			drawn.push(
				`<path class="wm-return${off}" d="M${n(edge)} ${n(from)}H${n(edge + RETURN_OUT)}V${n(to)}H${n(edge + 6)}"/>`,
				`<path class="${head}" d="M${n(edge + 6)} ${n(to - 4)}L${n(edge)} ${n(to)}L${n(edge + 6)} ${n(to + 4)}Z"/>`
			);
		}
	}
	return drawn.join('');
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
	// the ways in that enter before the first stage in one box above the loop; each that enters at a box in a box of its own just above it, set in from the left so the loop's own line runs past it
	const startWays = map.waysIn.filter((w) => w.enters === null);
	const startRows = waysInRows(map, startWays, BOX_W);
	const start: PlacedWay = {
		x: BOX_X,
		width: BOX_W,
		y: TOP,
		height: heightOf(startRows),
		rows: startRows
	};
	const sides = map.waysIn.flatMap((w) => {
		if (w.enters === null) return [];
		const rows = waysInRows(map, [w], SIDE_W);
		return [{ at: w.enters, rows, height: heightOf(rows) }];
	});
	const reserve = new Map<BoxKind, number>();
	for (const s of sides) reserve.set(s.at, (reserve.get(s.at) ?? 0) + s.height + GAP);
	const placed = place(map.boxes, start.y + start.height + GAP, reserve);
	const taken = new Map<BoxKind, number>();
	const sideBoxes = sides.flatMap((s) => {
		const target = placed.find((p) => p.box.kind === s.at);
		if (target === undefined) return [];
		const up = (taken.get(s.at) ?? 0) + s.height + GAP;
		taken.set(s.at, up);
		const way: PlacedWay = {
			x: SIDE_X,
			width: SIDE_W,
			y: target.y - up,
			height: s.height,
			rows: s.rows
		};
		return [{ way, target }];
	});
	const center = BOX_X + BOX_W / 2;
	const flows: string[] = [];
	const first = placed[0];
	if (first !== undefined) flows.push(flowSvg(center, start.y + start.height, first.y));
	for (const [i, to] of placed.entries()) {
		const from = placed[i - 1];
		if (from === undefined) continue;
		// a box a way in enters at is reached by the loop's line past the way's box, which has its own line in
		const x = taken.has(to.box.kind) ? BYPASS_X : center;
		flows.push(flowSvg(x, from.y + from.height, to.y));
	}
	for (const { way, target } of sideBoxes) {
		flows.push(flowSvg(way.x + way.width / 2, way.y + way.height, target.y));
	}
	// below the loop: the pause as a note, then the exits one under another, with no line joining either to a box
	const last = placed.at(-1);
	let y = last === undefined ? start.y + start.height + GAP : last.y + last.height + GAP;
	const pauseRows = wayRows('wm-pause', map.pause, wayFits(BOX_W, MARK_W));
	const pause = pauseSvg(y, pauseRows);
	y += pauseRows.length * LINE + GAP;
	const exits: PlacedWay[] = [];
	for (const exit of map.exits) {
		const rows = exitRows(exit, BOX_W);
		exits.push({ x: BOX_X, width: BOX_W, y, height: heightOf(rows), rows });
		y += heightOf(rows) + GAP;
	}
	const height = y - GAP + TOP;
	// in the order a build reaches them, so the words read in it too: a way in just before the box it enters at
	const loop = placed.flatMap((p, at) => {
		const mine = sideBoxes.filter(({ target }) => target === p);
		return [...mine.map(({ way }) => waySvg(way)), boxSvg(p, boxId(map, at))];
	});
	return (
		`<svg class="wm-svg" role="group" aria-label="Workflow map of ${escape(nameOf(map))}" viewBox="0 0 ${String(WIDTH)} ${n(height)}" width="${String(WIDTH)}" height="${n(height)}" focusable="false">` +
		flows.join('') +
		bracketsSvg(placed) +
		waySvg(start) +
		loop.join('') +
		returnsSvg(placed) +
		pause +
		exits.map(waySvg).join('') +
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

// A map's own page, under the Workflows page.
export const workflowHref = (map: WorkflowMap) =>
	`${WORKFLOWS_PATH}/${encodeURIComponent(map.anchor)}`;

const defaultMark = (map: WorkflowMap) =>
	map.isDefault ? ' <span class="wm-default">default</span>' : '';

// One fact of a detail: its label and its words, and a "missing" mark after a prompt file the checkout does not hold.
function factHtml({ label, value, missing }: Fact): string {
	const mark = missing === true ? ' <strong class="wm-missing">missing</strong>' : '';
	return `<dt>${escape(label)}</dt><dd>${escape(value)}${mark}</dd>`;
}

const field = (label: string, value: string, cls = '') =>
	`<div${cls === '' ? '' : ` class="${cls}"`}><dt>${label}</dt><dd>${value}</dd></div>`;

const NONE = '<span class="wf-none">nothing</span>';

// What a Workflow adds to the sandbox, as a field's words.
const addsHtml = (map: WorkflowMap) =>
	map.adds.length === 0 ? NONE : map.adds.map((a) => escape(a)).join(', ');

// The map's Steps in the order a build reaches them, each with its point; "No Steps" when it has none.
function stepsHtml(map: WorkflowMap): string {
	const steps = map.boxes.filter((b) => b.kind === 'step');
	if (steps.length === 0) return '<span class="wf-none">No Steps</span>';
	const item = (b: MapBox) =>
		`<li>${escape(b.name)} <span>${b.point === undefined ? '' : POINT_TEXT[b.point]}</span></li>`;
	return `<ol class="wf-steps">${steps.map(item).join('')}</ol>`;
}

// One line of the Workflows ledger: the Workflow's name, which opens its map, how a Feature gets it, then what sets it apart from the others: its Steps, its output and what it adds to the sandbox.
function ledgerRow(map: WorkflowMap): string {
	return (
		`<li class="wf-row" id="${escape(map.anchor)}">` +
		`<div><h2><a href="${escape(workflowHref(map))}">${escape(nameOf(map))}</a>${defaultMark(map)}</h2>` +
		`<p class="wf-gets">${whoGetsIt(map)}</p></div>` +
		'<dl class="wf-sum">' +
		field('Steps', stepsHtml(map)) +
		field('Output', escape(map.output)) +
		field('Adds to the sandbox', addsHtml(map)) +
		'</dl></li>'
	);
}

const HEADER =
	'<header><h1>Workflows</h1> <span>What each Workflow adds to the build loop, from factory.json in this checkout</span></header>';

// Why there are no maps: factory.json does not load.
const faultHtml = (fault: unknown) =>
	`<p class="wm-fault" role="alert">Nightjar cannot draw the Workflow maps: factory.json does not load.</p>` +
	`<pre>${escape(why(fault))}</pre>`;

// The checkout's maps, or why factory.json gives none. A Step's prompt file is the checkout's, as `nightjar doctor` reads it.
async function mapsOf(
	root: string
): Promise<{ config: Config; maps: WorkflowMap[] } | { fault: unknown }> {
	let config: Config;
	try {
		config = loadConfig(root);
	} catch (fault) {
		return { fault };
	}
	const maps = await workflowMaps(config, (path) => Promise.resolve(readInside(root, path)));
	return { config, maps };
}

// The Workflows page's content: the lines for every Workflow, then the ledger, one line per map, each opening the map's own page; when factory.json does not load, its error in their place.
export async function workflowsMain(root: string): Promise<string> {
	const got = await mapsOf(root);
	if ('fault' in got) return HEADER + faultHtml(got.fault);
	const shared =
		'<p class="wm-line">The deny rules are the same for every Workflow, and no Workflow loosens them.</p>' +
		'<p class="wm-line"><code>nightjar doctor</code> checks each Step\'s skills on this machine; this page does not.</p>';
	const none =
		Object.keys(got.config.workflows ?? {}).length === 0
			? '<p class="wm-line">This repo has no Workflows: <code>workflows</code> in <code>factory.json</code> adds Steps to the build loop.</p>'
			: '';
	const rows = got.maps.map(ledgerRow).join('');
	return HEADER + shared + none + `<ol class="wf-ledger" aria-label="Workflows">${rows}</ol>`;
}

// The other maps, to go to one without the ledger: shown when there is more than one, the open one marked as the page.
function switcherHtml(maps: readonly WorkflowMap[], open: WorkflowMap): string {
	if (maps.length < 2) return '';
	const link = (m: WorkflowMap) =>
		`<a href="${escape(workflowHref(m))}"${m === open ? ' aria-current="page"' : ''}>${escape(nameOf(m))}</a>`;
	return `<nav class="wf-nav" aria-label="Workflows">${maps.map(link).join('')}</nav>`;
}

// What the Workflow sets itself: its prompt, its output, what it adds to the sandbox, then each Step with its settings, at the id its box in the drawing links to.
function ownHtml(map: WorkflowMap): string {
	const name = escape(nameOf(map));
	const prompt =
		map.prompt === null
			? '<span class="wf-none">none</span>'
			: `<span class="wf-prompt">${escape(map.prompt)}</span>`;
	const steps = map.boxes.flatMap((b, at) =>
		b.kind === 'step'
			? [
					`<li class="wf-step" id="${escape(boxId(map, at))}"><h3>${escape(b.name)}</h3>` +
						`<dl class="wm-facts">${b.detail.facts.map(factHtml).join('')}</dl></li>`
				]
			: []
	);
	const stepList =
		steps.length === 0
			? '<p class="wm-line">No Steps: the loop runs as it is, with this Workflow’s prompt.</p>'
			: `<ol class="wf-step-list" aria-label="The Steps of ${name}">${steps.join('')}</ol>`;
	return (
		'<section class="wf-part" aria-labelledby="own"><h2 id="own">What it adds to the loop</h2>' +
		'<dl class="wf-sum">' +
		field('Prompt for each Ticket', prompt, 'wf-wide') +
		field('Output', escape(map.output)) +
		field('Adds to the sandbox', addsHtml(map)) +
		'</dl>' +
		stepList +
		'</section>'
	);
}

// The details list: one native `<details>` per box of the loop that is no Step of this Workflow, in the map's order, named by the box, which the box in the drawing links to.
function detailsHtml(map: WorkflowMap): string {
	return map.boxes
		.flatMap((b, at) =>
			b.kind === 'step'
				? []
				: [
						`<li><details id="${escape(boxId(map, at))}"><summary>${escape(b.name)}</summary>` +
							`<dl class="wm-facts">${b.detail.facts.map(factHtml).join('')}</dl></details></li>`
					]
		)
		.join('');
}

// The fixed loop with the Workflow's Steps at their points, the drawing beside the details of its boxes where the page is wide.
function loopHtml(map: WorkflowMap): string {
	const name = escape(nameOf(map));
	const own =
		map.workflow === null
			? 'With no Workflow, the loop runs with no Steps.'
			: `The Steps of ${name} are the boxes drawn heavier; every other box is the same under every Workflow.`;
	return (
		'<section class="wf-part" aria-labelledby="loop"><h2 id="loop">The build loop</h2>' +
		`<p class="wm-line">${own} A box opens what it may spend.</p>` +
		'<div class="wf-split">' +
		mapSvg(map) +
		`<ul class="wm-details" aria-label="The boxes of ${name}">${detailsHtml(map)}</ul>` +
		'</div></section>'
	);
}

// A box in the drawing links to its details: following the link opens them, as well as showing them.
const OPEN_TARGET =
	"const openTarget = () => { const t = document.getElementById(decodeURIComponent(location.hash.slice(1))); if (t instanceof HTMLDetailsElement) t.open = true; }; addEventListener('hashchange', openTarget); openTarget();";

// One Workflow's page, by its map's anchor: its name, how a Feature gets it and the other Workflows to go to, what it adds to the loop, then the loop. Null when no map has the anchor.
export async function workflowMain(
	root: string,
	anchor: string
): Promise<{ title: string; main: string } | null> {
	const got = await mapsOf(root);
	if ('fault' in got) return { title: 'Workflows', main: HEADER + faultHtml(got.fault) };
	const map = got.maps.find((m) => m.anchor === anchor);
	if (map === undefined) return null;
	const name = escape(nameOf(map));
	return {
		title: nameOf(map),
		main:
			switcherHtml(got.maps, map) +
			`<header><h1>${name}</h1>${defaultMark(map)} <span>${whoGetsIt(map)}</span></header>` +
			ownHtml(map) +
			loopHtml(map) +
			`<script>${OPEN_TARGET}</script>`
	};
}

// The page for an anchor no map has, with the way to the ones there are.
export const NO_WORKFLOW_MAIN =
	'<header><h1>No such Workflow</h1></header>' +
	`<p class="wm-line">factory.json in this checkout has no Workflow at this address. <a class="open" href="${WORKFLOWS_PATH}">See every Workflow</a></p>`;
