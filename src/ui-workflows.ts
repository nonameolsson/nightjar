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

// The map's drawing, in viewBox units: the build loop left to right in the order a build reaches it, the way in at its left, a box's own round as a dashed line back over the top with its words, and a bracket under each run of boxes one stage of the Steps bar counts, with the stage's name.
const BOX_W = 140;
const BOX_GAP = 32;
const PITCH = BOX_W + BOX_GAP;
const PAD = 10;
const LINE = 16;
// where the loops run back, above the boxes, and where their words sit
const LOOP_Y = 30;
const TOP = 46;
// the way in: a person's diamond and "Go", then the line into the first box
const ENTRY_W = 56;
const FIRST_X = ENTRY_W + 28;
// the characters of a 13px name that fit on one line of a box
const FITS = 16;
// a name takes at most two lines in its box; the whole name is in its detail
const NAME_LINES = 2;
// how far a mark's words sit in from the box's edge, past the mark
const MARK_W = 16;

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

// A name in at most two lines, the second ending in an ellipsis when it runs on.
function nameLines(name: string): string[] {
	const lines = wrap(name);
	if (lines.length <= NAME_LINES) return lines;
	const kept = lines.slice(0, NAME_LINES);
	const last = kept[NAME_LINES - 1] ?? '';
	kept[NAME_LINES - 1] = `${last.slice(0, FITS - 1)}…`;
	return kept;
}

const n = (value: number) => String(Math.round(value * 10) / 10);

const nameOf = (map: WorkflowMap) => map.workflow ?? 'No Workflow';

// Who does a box, in the few words its box has room for.
const WHO_SHORT: Readonly<Record<Who, string>> = {
	agent: 'Coding agent',
	nightjar: 'Nightjar',
	person: 'A person'
};

// The mark of who does a box, a shape of its own for each so no hue tells them apart: a ring for the Coding agent, a square for Nightjar, a diamond for a person, centred on (cx, cy).
function markAt(who: Who, cx: number, cy: number): string {
	const shape: Readonly<Record<Who, string>> = {
		agent: `<circle class="wm-agent" cx="${n(cx)}" cy="${n(cy)}" r="4.5"/>`,
		nightjar: `<rect class="wm-nightjar" x="${n(cx - 4)}" y="${n(cy - 4)}" width="8" height="8" rx="1"/>`,
		person: `<path class="wm-person" d="M${n(cx)} ${n(cy - 5.5)}L${n(cx + 5.5)} ${n(cy)}L${n(cx)} ${n(cy + 5.5)}L${n(cx - 5.5)} ${n(cy)}Z"/>`
	};
	return shape[who];
}

// A mark on its own, for a legend or a list: a small SVG of the one shape.
const markIcon = (who: Who) =>
	`<svg class="wf-mark" viewBox="0 0 14 14" width="14" height="14" aria-hidden="true" focusable="false">${markAt(who, 7, 7)}</svg>`;

// The id of a box's detail on the page. A `:` is no part of a map's anchor, so no box's id is another map's.
const boxId = (map: WorkflowMap, at: number) => `${map.anchor}:${String(at + 1)}`;

// A box's own round, drawn on the map: every cap but the check's fix rounds, which every box that runs the check has and the legend says once.
const drawnCap = (b: MapBox): Cap | undefined => b.caps.find((c) => c.kind !== 'check');

// A round's words on its loop line, short enough to sit over a box.
function loopText(c: Cap): string {
	if (c.kind === 'preflight') return 'again on each Go';
	if (c.kind === 'feedback') return c.text.split(',')[0] ?? c.text;
	if (c.kind === 'fix') return `${c.text} fixes`;
	return `${c.text} rounds`;
}

// The lines of a box under its name: who does it (with its mark), a Step's point, and the states it is in.
interface BoxLine {
	readonly cls: 'wm-name' | 'wm-who' | 'wm-note' | 'wm-state';
	readonly text: string;
}

function linesOf(b: MapBox): BoxLine[] {
	return [
		...nameLines(b.name).map((text): BoxLine => ({ cls: 'wm-name', text })),
		{ cls: 'wm-who', text: WHO_SHORT[b.who] },
		...(b.point === undefined ? [] : [{ cls: 'wm-note', text: POINT_TEXT[b.point] } as const]),
		...(b.off ? [{ cls: 'wm-state', text: 'off in factory.json' } as const] : []),
		...(b.watchOnly ? [{ cls: 'wm-state', text: 'under --watch only' } as const] : [])
	];
}

// One box, as a link to its detail: its outline, then a `<tspan>` per line, each but the last ending in a space so the words read and search as one text. A box the repo turns off is in a `wm-off` group, a Step of this Workflow in a `wm-own` one.
function boxSvg(b: MapBox, x: number, height: number, id: string): string {
	const lines = linesOf(b);
	const base = (i: number) => TOP + PAD + 12 + i * LINE;
	const spans = lines
		.map(({ cls, text }, i) => {
			const space = i < lines.length - 1 ? ' ' : '';
			const left = cls === 'wm-who' ? x + PAD + MARK_W : x + PAD;
			return `<tspan class="${cls}" x="${n(left)}" y="${n(base(i))}">${escape(text)}${space}</tspan>`;
		})
		.join('');
	const who = lines.findIndex((l) => l.cls === 'wm-who');
	const group = b.off ? ' class="wm-off"' : b.kind === 'step' ? ' class="wm-own"' : '';
	return (
		`<g${group}><a href="#${escape(id)}" data-box="${escape(id)}"><title>${escape(b.name)}</title>` +
		`<rect class="wm-box" x="${n(x + 0.5)}" y="${n(TOP + 0.5)}" width="${n(BOX_W - 1)}" height="${n(height - 1)}" rx="6"/>` +
		markAt(b.who, x + PAD + 5, base(who) - 4) +
		`<text>${spans}</text></a></g>`
	);
}

// The line from `x1` to `x2` along `y`, with its arrowhead.
function arrowSvg(x1: number, x2: number, y: number): string {
	return `<path class="wm-flow" d="M${n(x1)} ${n(y)}H${n(x2 - 5)}"/><path class="wm-head" d="M${n(x2 - 6)} ${n(y - 4)}V${n(y + 4)}L${n(x2)} ${n(y)}Z"/>`;
}

// A box's own round: a dashed line out of its top, up over to the box it returns to (itself, or the Review for the Review rounds) and down into it, with its words over the line. A round on a box that is off is dotted, with a hollow head.
function loopSvg(c: Cap, from: number, to: number): string {
	const onItself = from === to;
	const start = onItself ? from + BOX_W - 28 : from + BOX_W / 2;
	const end = onItself ? from + 28 : to + BOX_W / 2 + 16;
	const off = c.off ? ' wm-return-off' : '';
	const head = c.off ? 'wm-head-off' : 'wm-return-head';
	const middle = (start + end) / 2;
	return (
		`<path class="wm-return${off}" d="M${n(start)} ${n(TOP)}V${n(LOOP_Y)}H${n(end)}V${n(TOP - 6)}"/>` +
		`<path class="${head}" d="M${n(end - 4)} ${n(TOP - 6)}L${n(end)} ${n(TOP)}L${n(end + 4)} ${n(TOP - 6)}Z"/>` +
		`<text class="wm-loop" x="${n(middle)}" y="${n(LOOP_Y - 6)}" text-anchor="middle">${escape(loopText(c))}</text>`
	);
}

// A bracket under each run of boxes that one stage of the Steps bar counts, with the stage's name under it.
function bracketsSvg(boxes: readonly MapBox[], xs: readonly number[], below: number): string {
	const runs: { stage: Stage; first: number; last: number }[] = [];
	boxes.forEach((b, i) => {
		const run = runs.at(-1);
		if (b.stage !== null && run?.stage === b.stage && run.last === i - 1) run.last = i;
		else if (b.stage !== null) runs.push({ stage: b.stage, first: i, last: i });
	});
	return runs
		.map(({ stage, first, last }) => {
			const left = (xs[first] ?? 0) + 4;
			const right = (xs[last] ?? 0) + BOX_W - 4;
			return (
				`<path class="wm-bracket" d="M${n(left)} ${n(below - 5)}V${n(below)}H${n(right)}V${n(below - 5)}"/>` +
				`<text class="wm-stage" x="${n(left)}" y="${n(below + 16)}">${escape(STAGE_TEXT[stage])}</text>`
			);
		})
		.join('');
}

// The map as inline SVG at its own size; the page scrolls it sideways where it is wider than the page. Every word on it is text.
function mapSvg(map: WorkflowMap): string {
	const xs = map.boxes.map((_, i) => FIRST_X + i * PITCH);
	const height = PAD * 2 + Math.max(...map.boxes.map((b) => linesOf(b).length)) * LINE;
	const mid = TOP + height / 2;
	const go = `<g class="wm-go">${markAt('person', 8, mid)}<text class="wm-way" x="20" y="${n(mid + 4)}">Go</text></g>`;
	const flows = [arrowSvg(ENTRY_W - 14, FIRST_X, mid)];
	for (let i = 1; i < xs.length; i += 1) {
		flows.push(arrowSvg((xs[i - 1] ?? 0) + BOX_W, xs[i] ?? 0, mid));
	}
	const loops = map.boxes.flatMap((b, i) => {
		const c = drawnCap(b);
		if (c === undefined) return [];
		const to = map.boxes.findIndex((t) => t.kind === c.returnsTo);
		return [loopSvg(c, xs[i] ?? 0, c.returnsTo === b.kind ? (xs[i] ?? 0) : (xs[to] ?? 0))];
	});
	const below = TOP + height + 12;
	const width = (xs.at(-1) ?? FIRST_X) + BOX_W + 2;
	const total = below + 26;
	return (
		`<svg class="wm-svg" role="group" aria-label="Workflow map of ${escape(nameOf(map))}" viewBox="0 0 ${n(width)} ${n(total)}" width="${n(width)}" height="${n(total)}" focusable="false">` +
		go +
		flows.join('') +
		loops.join('') +
		map.boxes.map((b, i) => boxSvg(b, xs[i] ?? 0, height, boxId(map, i))).join('') +
		bracketsSvg(map.boxes, xs, below) +
		'</svg>'
	);
}

// The legend under the map: who does a box by its mark, a Step of this Workflow, a box that is off, a round, and the check's fix rounds every box that runs the check has.
function legendHtml(map: WorkflowMap): string {
	const check = map.boxes.flatMap((b) => b.caps).find((c) => c.kind === 'check');
	const item = (icon: string, text: string) => `<li>${icon}${text}</li>`;
	const swatch = (cls: string) => `<span class="wf-swatch ${cls}" aria-hidden="true"></span>`;
	return (
		'<div class="wf-key"><ul class="wf-legend" aria-label="Legend">' +
		item(markIcon('agent'), WHO_TEXT.agent) +
		item(markIcon('nightjar'), WHO_TEXT.nightjar) +
		item(markIcon('person'), WHO_TEXT.person) +
		(map.workflow === null ? '' : item(swatch('wf-swatch-own'), 'Step of this Workflow')) +
		item(swatch('wf-swatch-off'), 'Off in factory.json') +
		item('<span class="wf-loop-key" aria-hidden="true"></span>', 'Goes round again') +
		'</ul>' +
		(check === undefined
			? ''
			: `<p class="wm-line">In every box whose Session runs the check, a red check gets up to ${String(check.rounds)} fix rounds, within the box’s budget.</p>`) +
		'</div>'
	);
}

// What a box's panel says of it: who does it and the states it is in, as a line under its name.
function stateHtml(b: MapBox): string {
	const states = [
		...(b.off ? ['off in factory.json'] : []),
		...(b.watchOnly ? ['under --watch only'] : [])
	];
	const words = [WHO_TEXT[b.who], ...(b.point === undefined ? [] : [POINT_TEXT[b.point]])];
	const pills = states.map((s) => ` <span class="wf-pill">${escape(s)}</span>`).join('');
	return `<p class="wf-box-who">${markIcon(b.who)}${escape(words.join(', '))}${pills}</p>`;
}

// One fact of a detail: its label and its words, and a "missing" mark after a prompt file the checkout does not hold.
function factHtml({ label, value, missing }: Fact): string {
	const mark = missing === true ? ' <strong class="wm-missing">missing</strong>' : '';
	// a prompt runs long, so it takes the whole row
	const wide = /prompt/i.test(label) ? ' class="wf-wide"' : '';
	return `<div${wide}><dt>${escape(label)}</dt><dd>${escape(value)}${mark}</dd></div>`;
}

// The facts in their order, a prompt, which takes a whole row, after the rest so the short ones share rows.
const wideLast = (facts: readonly Fact[]) => [
	...facts.filter((f) => !/prompt/i.test(f.label)),
	...facts.filter((f) => /prompt/i.test(f.label))
];

// A box's detail, which its box in the drawing and its row in the table open: its name, who does it, its rounds, then its facts. Only the open one shows.
function boxPanel(b: MapBox, id: string, open: boolean): string {
	const rounds =
		b.caps.length === 0
			? ''
			: '<ul class="wf-rounds">' +
				b.caps
					.map(
						(c) =>
							`<li><span class="wm-cap-label">${escape(c.label)}</span> <span class="wm-cap">${escape(c.text)}</span></li>`
					)
					.join('') +
				'</ul>';
	return (
		`<section class="wf-box" id="${escape(id)}" aria-label="${escape(b.name)}"${open ? '' : ' hidden'}>` +
		`<h3>${escape(b.name)}</h3>${stateHtml(b)}${rounds}` +
		`<dl class="wf-facts">${wideLast(b.detail.facts).map(factHtml).join('')}</dl></section>`
	);
}

// The loop as a table, a row per box, for a narrow page or a reader who wants it in rows.
function tableHtml(map: WorkflowMap): string {
	const rows = map.boxes
		.map((b, i) => {
			const rounds = b.caps.map((c) => `${c.label}: ${c.text}`).join('; ');
			const state = [...(b.off ? ['off'] : []), ...(b.watchOnly ? ['under --watch only'] : [])];
			return (
				`<tr${b.off ? ' class="wf-row-off"' : ''}><td>${b.stage === null ? '' : escape(STAGE_TEXT[b.stage])}</td>` +
				`<td><a href="#${escape(boxId(map, i))}" data-box="${escape(boxId(map, i))}">${escape(b.name)}</a></td>` +
				`<td>${escape(WHO_TEXT[b.who])}</td><td>${escape(rounds)}</td><td>${escape(state.join(', '))}</td></tr>`
			);
		})
		.join('');
	return (
		'<div class="scroll wf-table"><table><thead><tr><th>Stage</th><th>Box</th><th>Who</th><th>Rounds</th><th>State</th></tr></thead>' +
		`<tbody>${rows}</tbody></table></div>`
	);
}

// The box a page opens on: the Workflow's first Step, else the first box.
const firstOpen = (map: WorkflowMap) =>
	Math.max(
		0,
		map.boxes.findIndex((b) => b.kind === 'step')
	);

// The build loop's panel: its heading with the Map and Table switch, the map (or the table), its legend, then the open box's detail.
function loopHtml(map: WorkflowMap): string {
	const open = firstOpen(map);
	const panels = map.boxes.map((b, i) => boxPanel(b, boxId(map, i), i === open)).join('');
	return (
		`<section class="wf-card wf-loop" aria-labelledby="loop" data-view="map" data-first="${escape(boxId(map, open))}">` +
		'<div class="wf-card-head"><h2 id="loop">The build loop</h2>' +
		'<div class="wf-views" role="group" aria-label="Show the loop as">' +
		'<button type="button" data-show="table" aria-pressed="false">Table</button>' +
		'<button type="button" data-show="map" aria-pressed="true">Map</button></div></div>' +
		`<div class="wf-map" tabindex="0" role="region" aria-label="The map, scrolls sideways">${mapSvg(map)}</div>` +
		tableHtml(map) +
		legendHtml(map) +
		`<div class="wf-boxes">${panels}</div></section>`
	);
}

// What the Workflow sets itself, as the side's first card: its Steps (each opening its box), its prompt, its output and what it adds to the sandbox.
function ownCard(map: WorkflowMap): string {
	const steps = map.boxes.flatMap((b, i) =>
		b.kind === 'step'
			? [
					`<li><a href="#${escape(boxId(map, i))}" data-box="${escape(boxId(map, i))}">${escape(b.name)}</a> <span>${b.point === undefined ? '' : POINT_TEXT[b.point]}</span></li>`
				]
			: []
	);
	const stepsHtml =
		steps.length === 0
			? '<span class="wf-none">No Steps</span>'
			: `<ol class="wf-steps">${steps.join('')}</ol>`;
	const prompt =
		map.prompt === null
			? '<span class="wf-none">none</span>'
			: `<span class="wf-prompt">${escape(map.prompt)}</span>`;
	return (
		'<section class="wf-card" aria-labelledby="own"><h2 id="own">What it adds to the loop</h2>' +
		'<dl class="wf-sum">' +
		field('Steps', stepsHtml, 'wf-wide') +
		field('Prompt for each Ticket', prompt, 'wf-wide') +
		field('Output', escape(map.output)) +
		field('Adds to the sandbox', addsHtml(map)) +
		'</dl></section>'
	);
}

// Where a way in enters, in words: before the first stage, or at the box it names.
function whereIn(map: WorkflowMap, way: WayIn): string {
	if (way.enters === null) return 'before the first stage';
	const box = map.boxes.find((b) => b.kind === way.enters);
	return `at the ${box?.name ?? 'build'}`;
}

// Where a person comes in and where the build hands the Feature back, as the side's second card, then the pause, which is no exit.
function peopleCard(map: WorkflowMap): string {
	const ways = map.waysIn
		.map(
			(w) =>
				`<li class="wf-way">${markIcon('person')}<span><span class="wm-way">${escape(w.name)}</span> <span class="wm-way-note">${escape(`${w.text}, entering ${whereIn(map, w)}`)}</span></span></li>`
		)
		.join('');
	const exits = map.exits
		.map((e) => {
			const causes = e.causes
				.map((c) =>
					c.off
						? `<li class="wm-way-cause-off">${escape(c.text)}, off in factory.json</li>`
						: `<li class="wm-way-cause">${escape(c.text)}</li>`
				)
				.join('');
			return `<li class="wf-way">${markIcon('person')}<span><span class="wm-way">${escape(e.name)}</span><ul class="wf-causes">${causes}</ul></span></li>`;
		})
		.join('');
	return (
		'<section class="wf-card" aria-labelledby="people"><h2 id="people">Where a person comes in</h2>' +
		`<ul class="wf-ways" aria-label="Ways in">${ways}</ul>` +
		'<h3>Where it hands the Feature back</h3>' +
		`<ul class="wf-ways" aria-label="Exits">${exits}</ul>` +
		`<p class="wf-pause"><span class="wm-pause-mark" aria-hidden="true"></span>${escape(map.pause)}</p>` +
		'</section>'
	);
}

// Following a box's link, in the drawing, the table or the Steps, opens its detail under the map and marks its box; the Map and Table switch shows one or the other.
const LOOP_SCRIPT = `
const loop = document.querySelector('.wf-loop');
const select = (id) => {
	const panel = id ? document.getElementById(id) : null;
	if (!loop || !panel || !panel.classList.contains('wf-box')) return false;
	for (const p of loop.querySelectorAll('.wf-box')) p.hidden = p !== panel;
	for (const a of document.querySelectorAll('[data-box]')) {
		const on = a.dataset.box === id;
		a.classList.toggle('wm-on', on);
		if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
	}
	return true;
};
document.addEventListener('click', (e) => {
	const a = e.target instanceof Element ? e.target.closest('a[data-box]') : null;
	if (a && select(a.dataset.box)) {
		e.preventDefault();
		history.replaceState(null, '', '#' + encodeURIComponent(a.dataset.box));
	}
	const b = e.target instanceof Element ? e.target.closest('button[data-show]') : null;
	if (b && loop) {
		loop.dataset.view = b.dataset.show;
		for (const x of loop.querySelectorAll('button[data-show]')) x.setAttribute('aria-pressed', String(x === b));
	}
});
addEventListener('hashchange', () => select(decodeURIComponent(location.hash.slice(1))));
if (!select(decodeURIComponent(location.hash.slice(1))) && loop) select(loop.dataset.first);
`;

// One Workflow's page, by its map's anchor: the other Workflows to go to, its name and how a Feature gets it, then the build loop beside what the Workflow adds and where a person comes in. Null when no map has the anchor.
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
			'<div class="wf-body">' +
			loopHtml(map) +
			`<div class="wf-side">${ownCard(map)}${peopleCard(map)}</div>` +
			'</div>' +
			`<script>${LOOP_SCRIPT}</script>`
	};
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

// The page for an anchor no map has, with the way to the ones there are.
export const NO_WORKFLOW_MAIN =
	'<header><h1>No such Workflow</h1></header>' +
	`<p class="wm-line">factory.json in this checkout has no Workflow at this address. <a class="open" href="${WORKFLOWS_PATH}">See every Workflow</a></p>`;
