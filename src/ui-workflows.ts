// The Workflows page of `nightjar ui`: one Workflow map per Workflow in the checkout's factory.json (GLOSSARY.md), each the fixed build loop in the order a build reaches it with that Workflow's Steps at their points. It reads factory.json on every request and shows no live state.
import { conflictFixLimits, limitsOf, pullFixLimits } from './build.js';
import { STAGE_TEXT, type Stage } from './build-cost.js';
import { neverRun, STAGES_IN_TIME } from './build-stages.js';
import {
	publishOn,
	DEFAULT_PREFLIGHT,
	DEFAULT_REVIEW_FIX_ROUNDS,
	DEFAULT_ROUNDS,
	loadConfig,
	promptFileOf,
	type Config
} from './config.js';
import { escape, html, joinHtml, scriptElement, type Html } from './html.js';
import { why } from './say.js';
import { factChip, factMark, factShapes, type PullMark } from './ui-pull-facts.js';
import { promptOf, skillsNamed } from './workflow.js';
import { shippedTemplates, type WorkflowTemplate } from './workflow-templates.js';
import { readInside } from './worktree.js';
import {
	arrowSvg,
	loopSvg,
	MAP_SCRIPT,
	mapRegion,
	n,
	nameLines,
	viewSwitchHead
} from './ui-map.js';

// The page's address on the server.
export const WORKFLOWS_PATH = '/workflows';

// Where a shipped Workflow template's map is: `/workflows/templates/<name>`, two segments, so no repo Workflow's own page (one segment) is ever in its way.
export const TEMPLATES_PATH = `${WORKFLOWS_PATH}/templates`;

// The Templates section of the Workflows page, by its id.
export const TEMPLATES_HREF = `${WORKFLOWS_PATH}#templates`;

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

// What a box opens to: what the box does, in a sentence (a Step's own `description`, null when it has none), then its facts.
export interface BoxDetail {
	readonly about: string | null;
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
	// a Step's `@file` prompt the checkout does not hold, as its path; null when it has it, or is no `@file`
	readonly promptMissing: string | null;
}

// A box before its who, its state, its caps and its detail from the config are known; a Step's own cap is already on it.
type BareBox = Omit<MapBox, 'who' | 'off' | 'watchOnly' | 'caps' | 'detail' | 'promptMissing'> & {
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
	// what the Workflow is for, in its own `description`; null when it has none. The agent is never given it.
	readonly description: string | null;
	// the model and effort the Workflow itself sets, each null when it leaves it to the repo's
	readonly model: string | null;
	readonly effort: string | null;
}

const POINT_TEXT = {
	afterEachTicket: 'after each Ticket',
	afterAllTickets: 'after all Tickets'
} as const satisfies Readonly<Record<StepPoint, string>>;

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

const WHO_TEXT = {
	agent: 'Coding agent',
	nightjar: 'Nightjar, no agent',
	person: 'A person'
} as const satisfies Readonly<Record<Who, string>>;

// The passes that run only under `--watch`, on a pull request already open.
const WATCH_ONLY: ReadonlySet<BoxKind> = new Set(['conflictFix', 'pullCheckFix', 'publish']);

// Whether factory.json turns a box off. What the Steps bar counts as never run is read from its own `neverRun`; the Conflict fix, Publish and Preflight the bar has no such rule for, so each is off unless its setting turns it on.
const OFF: Readonly<Record<BoxKind, (config: Config, never: ReadonlySet<Stage>) => boolean>> = {
	preflight: (config) => config.preflight?.enabled !== true,
	tickets: () => false,
	step: () => false,
	// a map with no Steps has nothing turned off: its box only says the build goes straight on
	noSteps: () => false,
	feedback: () => false,
	review: (_, never) => never.has('review'),
	reviewRounds: (_, never) => never.has('reviewRounds'),
	pull: () => false,
	conflictFix: (config) => config.conflicts?.enabled !== true,
	pullCheckFix: (_, never) => never.has('pullChecks'),
	publish: (config) => !publishOn(config.publish)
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
const checkCap = (on: BoxKind, config: Config): BareCap => {
	const { fixRounds } = limitsOf(config);
	return cap(
		'check',
		fixRounds,
		'Fix rounds on a red check',
		on,
		html`up to ${fixRounds}, within the budget`
	);
};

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
	feedback: (config) => [
		cap(
			'feedback',
			limitsOf(config).feedbackRounds,
			'Automatic rounds',
			'feedback',
			html`up to ${limitsOf(config).feedbackRounds} per pull request, then only a Go starts another`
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

// A Session that runs on the defaults a build runs on: the map's Workflow's model and effort, each else the config's own, and what a Ticket may spend.
const ticketSpend = (config: Config, flow: Workflow | undefined): Spend => ({
	usd: limitsOf(config).ticketUsd,
	minutes: limitsOf(config).ticketMinutes,
	model: flow?.model ?? config.model,
	effort: flow?.effort ?? config.effort
});

// The Review's own model and effort, else the defaults.
const reviewOwn = (config: Config) => ({
	model: config.review?.model ?? config.model,
	effort: config.review?.effort ?? config.effort
});

// What each box's Session may spend, read where the build loop reads it: the config, else its default; the Review's and the Preflight's never follow the map's Workflow. Null for a box that starts no Session.
const SPEND: Readonly<
	Record<BoxKind, (config: Config, flow: Workflow | undefined) => Spend | null>
> = {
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
		usd: limitsOf(config).reviewUsd,
		minutes: limitsOf(config).reviewMinutes,
		...reviewOwn(config)
	}),
	reviewRounds: (config) => ({ ...ticketSpend(config, undefined), ...reviewOwn(config) }),
	pull: () => null,
	conflictFix: (config, flow) => {
		const limits = conflictFixLimits(config.conflicts);
		return {
			...ticketSpend(config, flow),
			usd: limits.conflictFixUsd,
			minutes: limits.conflictFixMinutes
		};
	},
	pullCheckFix: (config, flow) => {
		const limits = pullFixLimits(config.pullChecks);
		return { ...ticketSpend(config, flow), usd: limits.pullFixUsd, minutes: limits.pullFixMinutes };
	},
	publish: () => null
};

const usdText = (usd: number) => html`$${usd}`;
const minutesText = (minutes: number) => html`${minutes} minute${minutes === 1 ? '' : 's'}`;
const DEFAULT_TEXT = "the Coding agent's own default";

// A box's budget, time limit, model and effort; a box that starts no Session has none. A model and an effort both left to the Coding agent are one fact.
function spendFacts(spend: Spend | null): Fact[] {
	if (spend === null) return [];
	return [
		{ label: 'Budget', value: usdText(spend.usd) },
		{ label: 'Time limit', value: minutesText(spend.minutes) },
		...modelFacts(spend.model, spend.effort)
	];
}

// The model and effort a Session runs on: one fact when both are the Coding agent's own defaults, else each.
function modelFacts(model: string | undefined, effort: string | undefined): Fact[] {
	if (model === undefined && effort === undefined)
		return [{ label: 'Model and effort', value: "the Coding agent's defaults" }];
	return [
		{ label: 'Model', value: model ?? DEFAULT_TEXT },
		{ label: 'Effort', value: effort ?? DEFAULT_TEXT }
	];
}

// A Step's detail: when it runs, its prompt (an `@file` as its path, never the file's text, and "missing" when the checkout has none), its `until`, its rounds, its dollars and the skills its prompt names.
async function stepFacts(s: Step, config: Config, read: ReadFile): Promise<Fact[]> {
	const prompt = await promptOf(s.prompt, read);
	const named = 'missing' in prompt ? [] : skillsNamed(prompt.text);
	return [
		{ label: 'Runs', value: POINT_TEXT[s.point] },
		promptFact(s.prompt, prompt),
		{ label: 'Until', value: s.until ?? 'none, one round' },
		{ label: 'Max rounds', value: roundsText(s) },
		{ label: 'Budget', value: budgetText(s, config) },
		{
			label: 'Time limit',
			value: html`${minutesText(limitsOf(config).ticketMinutes)}, a Ticket's`
		},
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
	if (s.maxRounds === undefined) return html`${DEFAULT_ROUNDS}, the default`;
	return String(s.maxRounds);
}

// What a Step's run may cost: its own `budgetUsd`, else a Ticket's.
function budgetText(s: Step, config: Config): Html {
	if (s.budgetUsd === undefined) return html`${usdText(limitsOf(config).ticketUsd)}, a Ticket's`;
	return usdText(s.budgetUsd);
}

// What each box of Nightjar's own loop does, as its detail says it. A Step's comes from its `description` in factory.json.
const ABOUT: Readonly<Record<Exclude<BoxKind, 'step'>, string>> = {
	preflight:
		'Reads the Feature, its Tickets and the repo before the first Ticket, changes no file, and says whether the Feature can be built here: buildable, questions, or out of reach.',
	tickets: 'A Session builds each Ticket of the Feature in turn, and the check runs on its work.',
	noSteps: 'This Workflow adds no Steps, so the build goes straight on.',
	feedback:
		'On a later Go, or after a trusted request for changes, answers the unanswered trusted Feedback on the draft pull request in one commit, and replies to each piece with it.',
	review:
		"Reads the Feature's whole diff on two axes, Standards and Spec, and changes no file. Nightjar gives the verdict: approve, or changes.",
	reviewRounds:
		'Fixes the issues the Review left for a Session, before the draft pull request opens; then the Review runs again.',
	pull: "Nightjar pushes the branch and opens the Feature's draft pull request.",
	conflictFix:
		'Resolves the merge conflicts between the draft pull request and its base, after Nightjar merges the base in, as one merge commit.',
	pullCheckFix: 'Fixes the failed Pull checks on the draft pull request, as one commit.',
	publish:
		'Nightjar takes the draft pull request out of draft once the Feature is complete, its last Review approves, its Pull checks are green and no person has engaged.'
};

// What a box opens to: a Step its own settings; the Tickets box, the Workflow's prompt too; every other box what its Session may spend.
async function detailOf(
	b: BareBox,
	config: Config,
	flow: Workflow | undefined,
	read: ReadFile
): Promise<BoxDetail> {
	const step = b.kind === 'step' ? flow?.steps.find((s) => s.name === b.name) : undefined;
	if (step !== undefined)
		return { about: step.description ?? null, facts: await stepFacts(step, config, read) };
	const text = b.kind === 'tickets' ? flow?.prompt : undefined;
	const prompt: Fact[] =
		text === undefined ? [] : [{ label: 'Prompt for each Ticket', value: text }];
	const about =
		b.kind === 'step'
			? null
			: b.kind === 'noSteps' && flow === undefined
				? 'No Workflow adds Steps here, so the build goes straight on.'
				: ABOUT[b.kind];
	return { about, facts: [...spendFacts(SPEND[b.kind](config, flow)), ...prompt] };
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
				...(RUNS_CHECK.has(b.kind) ? [checkCap(b.kind, config)] : [])
			];
			const detail = await detailOf(b, config, flow, read);
			const missing = detail.facts.find((f) => f.missing === true);
			return {
				...b,
				who: WHO[b.kind],
				off,
				watchOnly: WATCH_ONLY.has(b.kind),
				// a cap on a box that is off is off too
				caps: caps.map((c) => ({ ...c, off })),
				detail,
				promptMissing: missing === undefined ? null : missing.value.replace(/^@/, '')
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

const EXIT_NAME = {
	needsInfo: 'needs info',
	needsPerson: 'needs a person'
} as const satisfies Readonly<Record<Exit['signal'], string>>;

// A Workflow with `output: "note"` ends at the draft pull request, and always comes back to a person to read the note.
const NOTE_EXIT = 'needs a person: read the note';

// The pause for the day's budget or minutes, which is a note on the loop and no exit: the run comes back to it on its own.
const PAUSE = "Pause: the day's budget or minutes ran out; the run resumes on its own.";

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
const PAGE_IDS = ['panels', 'scroll', 'live', 'top', 'templates'];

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
			prompt: flow?.prompt ?? null,
			description: flow?.description ?? null,
			model: flow?.model ?? null,
			effort: flow?.effort ?? null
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
// how far a mark's words sit in from the box's edge, past the mark
const MARK_W = 16;

const nameOf = (map: WorkflowMap) => map.workflow ?? 'No Workflow';

// The boxes that answer a fact of the draft pull request wear that fact's mark before their name, the one every view draws it with: the Conflict fix a conflict, the Pull-check fix red Pull checks. The Feedback round, which answers changes requested, wears none: that fact's amber diamond would read as a person's, the one amber mark on the map.
const BOX_FACT: Partial<Readonly<Record<BoxKind, PullMark>>> = {
	conflictFix: 'conflict',
	pullCheckFix: 'red'
};

// That mark beside a box's name in the table, in its hue
function factIcon(kind: BoxKind): Html {
	const fact = BOX_FACT[kind];
	return fact === undefined
		? html``
		: html`<span class="wm-fact wm-fact-${fact}">${factMark(fact)}</span> `;
}

// What a box's detail says it answers: the fact's chip, as the Table draws it on a pull request
function answersHtml(kind: BoxKind): Html {
	const fact = BOX_FACT[kind];
	return fact === undefined ? html`` : html`<p class="wf-answers">Answers ${factChip(fact)}</p>`;
}

// Who does a box, in the few words its box has room for.
const WHO_SHORT = {
	agent: 'Coding agent',
	nightjar: 'Nightjar',
	person: 'A person'
} as const satisfies Readonly<Record<Who, string>>;

// The mark of who does a box, a shape of its own for each so no hue tells them apart: a ring for the Coding agent, a square for Nightjar, a diamond for a person, centred on (cx, cy).
function markAt(who: Who, cx: number, cy: number): Html {
	const shape: Readonly<Record<Who, Html>> = {
		agent: html`<circle class="wm-agent" cx="${n(cx)}" cy="${n(cy)}" r="4.5"/>`,
		nightjar: html`<rect class="wm-nightjar" x="${n(cx - 4)}" y="${n(cy - 4)}" width="8" height="8" rx="1"/>`,
		person: html`<path class="wm-person" d="M${n(cx)} ${n(cy - 5.5)}L${n(cx + 5.5)} ${n(cy)}L${n(cx)} ${n(cy + 5.5)}L${n(cx - 5.5)} ${n(cy)}Z"/>`
	};
	return shape[who];
}

// A mark on its own, for a list: a small SVG of the one shape.
const markIcon = (who: Who) =>
	html`<svg class="wf-mark" viewBox="0 0 14 14" width="14" height="14" aria-hidden="true" focusable="false">${markAt(who, 7, 7)}</svg>`;

// The id of a box's detail on the page. A `:` is no part of a map's anchor, so no box's id is another map's.
const boxId = (map: WorkflowMap, at: number) => `${map.anchor}:${String(at + 1)}`;

// A box's own round, drawn on the map: every cap but the check's fix rounds, which every box that runs the check has and the line under the map says once.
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
	readonly cls: 'wm-name' | 'wm-who' | 'wm-note' | 'wm-state' | 'wm-miss';
	readonly text: string;
}

// A box that is off says only that: whether it would run under `--watch` is its panel's to say. The No Steps box runs nothing, so it names no one.
function linesOf(b: MapBox): BoxLine[] {
	const state: BoxLine[] = b.off
		? [{ cls: 'wm-state', text: 'off in factory.json' }]
		: b.watchOnly
			? [{ cls: 'wm-state', text: 'under --watch only' }]
			: [];
	return [
		...nameLines(b.name).map((text): BoxLine => ({ cls: 'wm-name', text })),
		...(hasWho(b) ? [{ cls: 'wm-who', text: WHO_SHORT[b.who] } as const] : []),
		...(b.point === undefined ? [] : [{ cls: 'wm-note', text: POINT_TEXT[b.point] } as const]),
		...state,
		...(b.promptMissing === null ? [] : [{ cls: 'wm-miss', text: MISSING_TEXT } as const])
	];
}

// Whether a box names who does it: every box but No Steps, which runs nothing.
const hasWho = (b: MapBox) => b.kind !== 'noSteps';

// What a Step whose prompt file the checkout lacks says on its box, its side card line and its ledger line: a cross and the words, so the Fault Red is never alone.
const MISSING_TEXT = '✕ prompt file missing';

// One box, as a link to its detail: its outline, then a `<tspan>` per line, each but the last ending in a space so the words read and search as one text. Its group's `wm-by-` class washes it in the hue of who runs it; a box the repo turns off is also `wm-off`, a Step of this Workflow `wm-own`.
function boxSvg(b: MapBox, x: number, height: number, id: string): Html {
	const lines = linesOf(b);
	const base = (i: number) => TOP + PAD + 12 + i * LINE;
	const fact = BOX_FACT[b.kind];
	const spans = joinHtml(
		lines.map(({ cls, text }, i) => {
			const space = i < lines.length - 1 ? ' ' : '';
			const left = cls === 'wm-who' || (fact !== undefined && i === 0) ? x + PAD + MARK_W : x + PAD;
			return html`<tspan class="${cls}" x="${n(left)}" y="${n(base(i))}">${escape(text)}${space}</tspan>`;
		})
	);
	const who = lines.findIndex((l) => l.cls === 'wm-who');
	const mark = who === -1 ? html`` : markAt(b.who, x + PAD + 5, base(who) - 4);
	const group = html` class="wm-by-${b.who}${b.off ? ' wm-off' : b.kind === 'step' ? ' wm-own' : ''}"`;
	return joinHtml([
		html`<g${group}><a href="#${escape(id)}" data-box="${escape(id)}" aria-controls="${escape(id)}"><title>${escape(b.name)}</title>`,
		html`<rect class="wm-box" x="${n(x + 0.5)}" y="${n(TOP + 0.5)}" width="${n(BOX_W - 1)}" height="${n(height - 1)}" rx="6"/>`,
		mark,
		fact === undefined
			? html``
			: html`<g class="wm-fact wm-fact-${fact}" transform="translate(${n(x + PAD - 1)} ${n(base(0) - 11)})">${factShapes(fact)}</g>`,
		html`<text>${spans}</text></a></g>`
	]);
}

// A box's own round: a dashed line out of its top, up over to the box it returns to (itself, or the Review for the Review rounds) and down into it, with its words over the line. A round on a box that is off is dotted, with a hollow head.
function capLoopSvg(c: Cap, from: number, to: number): Html {
	const onItself = from === to;
	return loopSvg({
		start: onItself ? from + BOX_W - 28 : from + BOX_W / 2,
		end: onItself ? from + 28 : to + BOX_W / 2 + 16,
		top: TOP,
		y: LOOP_Y,
		text: loopText(c),
		off: c.off
	});
}

// A bracket under each run of boxes that one stage of the Steps bar counts, with the stage's name under it.
function bracketsSvg(boxes: readonly MapBox[], xs: readonly number[], below: number): Html {
	const runs: { stage: Stage; first: number; last: number }[] = [];
	boxes.forEach((b, i) => {
		const run = runs.at(-1);
		if (b.stage !== null && run?.stage === b.stage && run.last === i - 1) run.last = i;
		else if (b.stage !== null) runs.push({ stage: b.stage, first: i, last: i });
	});
	return joinHtml(
		runs.map(({ stage, first, last }) => {
			const left = (xs[first] ?? 0) + 4;
			const right = (xs[last] ?? 0) + BOX_W - 4;
			return joinHtml([
				html`<path class="wm-bracket" d="M${n(left)} ${n(below - 5)}V${n(below)}H${n(right)}V${n(below - 5)}"/>`,
				html`<text class="wm-stage" x="${n(left)}" y="${n(below + 16)}">${escape(STAGE_TEXT[stage])}</text>`
			]);
		})
	);
}

// The map as inline SVG at its own size; the page scrolls it sideways where it is wider than the page. Every word on it is text.
function mapSvg(map: WorkflowMap): Html {
	const xs = map.boxes.map((_, i) => FIRST_X + i * PITCH);
	const height = PAD * 2 + Math.max(...map.boxes.map((b) => linesOf(b).length)) * LINE;
	const mid = TOP + height / 2;
	const go = html`<g class="wm-go">${markAt('person', 8, mid)}<text class="wm-way" x="20" y="${n(mid + 4)}">Go</text></g>`;
	const flows = [arrowSvg(ENTRY_W - 14, FIRST_X, mid)];
	for (let i = 1; i < xs.length; i += 1) {
		flows.push(arrowSvg((xs[i - 1] ?? 0) + BOX_W, xs[i] ?? 0, mid));
	}
	const loops = map.boxes.flatMap((b, i) => {
		const c = drawnCap(b);
		if (c === undefined) return [];
		const to = map.boxes.findIndex((t) => t.kind === c.returnsTo);
		return [capLoopSvg(c, xs[i] ?? 0, c.returnsTo === b.kind ? (xs[i] ?? 0) : (xs[to] ?? 0))];
	});
	const below = TOP + height + 12;
	const width = (xs.at(-1) ?? FIRST_X) + BOX_W + 2;
	const total = below + 26;
	return joinHtml([
		html`<svg class="wm-svg" role="group" aria-label="Workflow map of ${escape(nameOf(map))}" viewBox="0 0 ${n(width)} ${n(total)}" width="${n(width)}" height="${n(total)}" focusable="false">`,
		go,
		joinHtml(flows),
		joinHtml(loops),
		joinHtml(map.boxes.map((b, i) => boxSvg(b, xs[i] ?? 0, height, boxId(map, i)))),
		bracketsSvg(map.boxes, xs, below),
		html`</svg>`
	]);
}

// The line under the map, said once for the map and the table alike, so neither repeats it on every box: the check's fix rounds every box that runs the check has.
function checkLineHtml(map: WorkflowMap): Html {
	const check = map.boxes.flatMap((b) => b.caps).find((c) => c.kind === 'check');
	return check === undefined
		? html``
		: html`<p class="wm-line">In every box whose Session runs the check, a red check gets up to ${escape(String(check.rounds))} fix rounds, within the box’s budget.</p>`;
}

// What a box's panel says of it: who does it and the states it is in, as a line under its name.
function stateHtml(b: MapBox): Html {
	const states = [
		...(b.off ? ['off in factory.json'] : []),
		...(b.watchOnly ? ['under --watch only'] : [])
	];
	if (!hasWho(b)) return html``;
	const words = [WHO_TEXT[b.who], ...(b.point === undefined ? [] : [POINT_TEXT[b.point]])];
	const pills = joinHtml(states.map((s) => html` <span class="wf-pill">${escape(s)}</span>`));
	return html`<p class="wf-box-who">${markIcon(b.who)}${escape(words.join(', '))}${pills}</p>`;
}

// One fact of a detail: its label and its words, and a "missing" mark after a prompt file the checkout does not hold.
function factHtml({ label, value, missing }: Fact): Html {
	const mark = missing === true ? ' <strong class="wm-missing">missing</strong>' : '';
	// a prompt runs long, so it takes the whole row
	const wide = /prompt/i.test(label) ? ' class="wf-wide"' : '';
	return html`<div${wide}><dt>${escape(label)}</dt><dd>${escape(value)}${mark}</dd></div>`;
}

// A fact that says nothing is set ("none", "none, one round") goes unsaid; one that is missing still says so.
const said = (f: Fact) => f.missing === true || !/^none\b/.test(f.value);

// The facts in their order, a prompt, which takes a whole row, after the rest so the short ones share rows.
const wideLast = (facts: readonly Fact[]) => [
	...facts.filter((f) => !/prompt/i.test(f.label)),
	...facts.filter((f) => /prompt/i.test(f.label))
];

// A box's detail, which its box in the drawing and its row in the table open: its name, who does it, its rounds, then its facts. Only the open one shows.
function boxPanel(b: MapBox, id: string, open: boolean): Html {
	const rounds =
		b.caps.length === 0
			? html``
			: joinHtml([
					html`<ul class="wf-rounds">`,
					joinHtml(
						b.caps.map(
							(c) =>
								html`<li><span class="wm-cap-label">${escape(c.label)}</span> <span class="wm-cap">${escape(c.text)}</span></li>`
						)
					),
					html`</ul>`
				]);
	return joinHtml([
		html`<section class="wf-box" id="${escape(id)}" aria-label="${escape(b.name)}"${open ? '' : ' hidden'}>`,
		html`<h3>${escape(b.name)}</h3>${stateHtml(b)}`,
		answersHtml(b.kind),
		aboutHtml(b),
		rounds,
		html`<dl class="wf-facts">${joinHtml(wideLast(b.detail.facts.filter(said)).map(factHtml))}</dl>`,
		b.promptMissing === null
			? html``
			: html`<p class="wf-fix">Add <code>${escape(b.promptMissing)}</code> to the repo, or change this Step's <code>prompt</code> in factory.json: until then the Step fails when it runs.</p>`,
		html`</section>`
	]);
}

// What a box does, under its name. A box that is off says so first, so its sentence never reads as if it runs; a Step with no description says how to give it one.
function aboutHtml(b: MapBox): Html {
	if (b.detail.about === null) {
		return b.kind === 'step'
			? html`<p class="wf-about wf-none">No description. Give this Step a <code>description</code> in factory.json to say what it does.</p>`
			: html``;
	}
	const off = b.off
		? html`<strong>Off in factory.json, so a build skips it.</strong> When on: `
		: html``;
	return html`<p class="wf-about">${off}${escape(b.detail.about)}</p>`;
}

// The loop as a table, a row per box, for a narrow page or a reader who wants it in rows.
function tableHtml(map: WorkflowMap): Html {
	const rows = joinHtml(
		map.boxes.map((b, i) => {
			// the check's fix rounds are said once, under the table, not on every row
			const rounds = b.caps
				.filter((c) => c.kind !== 'check')
				.map((c) => `${c.label}: ${c.text}`)
				.join('; ');
			const state = [
				...(b.off ? ['off'] : []),
				...(b.watchOnly ? ['under --watch only'] : []),
				...(b.promptMissing === null ? [] : [MISSING_TEXT])
			];
			const id = boxId(map, i);
			return joinHtml([
				html`<tr${b.off ? ' class="wf-row-off"' : ''}><td data-label="Stage">${b.stage === null ? html`` : escape(STAGE_TEXT[b.stage])}</td>`,
				html`<td data-label="Box">${factIcon(b.kind)}<a href="#${escape(id)}" data-box="${escape(id)}" aria-controls="${escape(id)}">${escape(b.name)}</a></td>`,
				html`<td data-label="Who">${hasWho(b) ? escape(WHO_TEXT[b.who]) : html``}</td><td data-label="Rounds">${escape(rounds)}</td><td data-label="State">${escape(state.join(', '))}</td></tr>`
			]);
		})
	);
	return joinHtml([
		html`<div class="scroll wf-table wf-stack"><table><thead><tr><th>Stage</th><th>Box</th><th>Who</th><th>Rounds</th><th>State</th></tr></thead>`,
		html`<tbody>${rows}</tbody></table></div>`
	]);
}

// The box a page opens on: the Workflow's first Step, else the first box.
const firstOpen = (map: WorkflowMap) =>
	Math.max(
		0,
		map.boxes.findIndex((b) => b.kind === 'step')
	);

// The build loop's panel: its heading with the Map and Table switch, the map (or the table), the line under it, then the open box's detail.
function loopHtml(map: WorkflowMap): Html {
	const open = firstOpen(map);
	const panels = joinHtml(map.boxes.map((b, i) => boxPanel(b, boxId(map, i), i === open)));
	return joinHtml([
		html`<section class="wf-card wf-loop" aria-labelledby="loop" data-view="map" data-first="${escape(boxId(map, open))}">`,
		viewSwitchHead(html`loop`, html`The build loop`, html`the loop`),
		mapRegion(mapSvg(map)),
		tableHtml(map),
		checkLineHtml(map),
		html`<div class="wf-boxes"><p class="sr" aria-live="polite" data-said></p>${panels}</div></section>`
	]);
}

// What the Workflow sets itself, the first section under the loop: its Steps (each opening its box), its prompt, its output and what it adds to the sandbox.
function ownCard(map: WorkflowMap): Html {
	const steps = map.boxes.flatMap((b, i) =>
		b.kind === 'step'
			? [
					html`<li><a href="#${escape(boxId(map, i))}" data-box="${escape(boxId(map, i))}" aria-controls="${escape(boxId(map, i))}">${escape(b.name)}</a> <span>${b.point === undefined ? '' : POINT_TEXT[b.point]}</span>${missingHtml(b)}</li>`
				]
			: []
	);
	const stepsHtml =
		steps.length === 0
			? html`<span class="wf-none">No Steps</span>`
			: html`<ol class="wf-steps">${joinHtml(steps)}</ol>`;
	const prompt =
		map.prompt === null
			? html`<span class="wf-none">none</span>`
			: html`<span class="wf-prompt">${escape(map.prompt)}</span>`;
	return joinHtml([
		html`<section class="wf-card" aria-labelledby="own"><h2 id="own">What it adds to the loop</h2>`,
		html`<dl class="wf-sum">`,
		field(html`Steps`, stepsHtml, 'wf-wide'),
		field(html`Prompt for each Ticket`, prompt, 'wf-wide'),
		field(html`Runs on`, runsOnHtml(map)),
		field(html`Output`, escape(map.output)),
		field(html`Adds to the sandbox`, addsHtml(map)),
		html`</dl></section>`
	]);
}

// Where a way in enters, in words: before the first stage, or at the box it names.
function whereIn(map: WorkflowMap, way: WayIn): string {
	if (way.enters === null) return 'before the first stage';
	const box = map.boxes.find((b) => b.kind === way.enters);
	return `at the ${box?.name ?? 'build'}`;
}

// Where a person comes in (each by its name; how, in its tooltip and for a screen reader) and where the build hands the Feature back, the second section under the loop, then the pause, which is no exit.
function peopleCard(map: WorkflowMap): Html {
	const ways = joinHtml(
		map.waysIn.map(
			(w) =>
				html`<li class="wf-way">${markIcon('person')}<span title="${escape(`${w.text}, entering ${whereIn(map, w)}`)}"><span class="wm-way">${escape(w.name)}</span> <span class="wm-way-note">${escape(`${w.text}, entering ${whereIn(map, w)}`)}</span></span></li>`
		)
	);
	const exits = joinHtml(
		map.exits.map((e) => {
			const causes = joinHtml(
				e.causes.map((c) =>
					c.off
						? html`<li class="wm-way-cause-off">${escape(c.text)}, off in factory.json</li>`
						: html`<li class="wm-way-cause">${escape(c.text)}</li>`
				)
			);
			return html`<li class="wf-way">${markIcon('person')}<span><span class="wm-way">${escape(e.name)}</span><ul class="wf-causes">${causes}</ul></span></li>`;
		})
	);
	return joinHtml([
		html`<section class="wf-card" aria-labelledby="people"><h2 id="people">Where a person comes in</h2>`,
		html`<ul class="wf-ways wf-ways-in" aria-label="Ways in">${ways}</ul>`,
		html`<h3>Where it hands the Feature back</h3>`,
		html`<ul class="wf-ways" aria-label="Exits">${exits}</ul>`,
		html`<p class="wf-pause"><span class="wm-pause-mark" aria-hidden="true"></span>${escape(map.pause)}</p>`,
		html`</section>`
	]);
}

// One Workflow's page, by its map's anchor: its name and how a Feature gets it, with the other Workflows to go to at the line's end, then the build loop across the page and, under it, what the Workflow adds and where a person comes in. Null when no map has the anchor.
export async function workflowMain(
	root: string,
	anchor: string
): Promise<{ title: string; main: Html; name?: string } | null> {
	const got = await mapsOf(root);
	if ('fault' in got) return { title: 'Workflows', main: joinHtml([HEADER, faultHtml(got.fault)]) };
	const map = got.maps.find((m) => m.anchor === anchor);
	if (map === undefined) return null;
	const name = escape(nameOf(map));
	return {
		title: nameOf(map),
		// the name the page's trail ends at; a page that shows no Workflow has none
		name: nameOf(map),
		main: joinHtml([
			html`<header><h1>${name}</h1>${defaultMark(map)} <span>${whoGetsIt(map)}</span>${switcherHtml(got.maps, map)}</header>`,
			descriptionHtml(map),
			html`<div class="wf-body wf-plan">`,
			loopHtml(map),
			html`<div class="wf-side">${ownCard(map)}${peopleCard(map)}</div>`,
			html`</div>`,
			scriptElement(MAP_SCRIPT)
		])
	};
}
// What a Feature gets this map by.
function whoGetsIt(map: WorkflowMap): Html {
	const noLine = 'a Feature with no <code>**Workflow:**</code> line';
	if (map.workflow === null) return html`what ${noLine} gets`;
	const line = html`<code>**Workflow:** ${escape(map.workflow)}</code>`;
	return map.isDefault ? html`a Feature with ${line}, and ${noLine}` : html`a Feature with ${line}`;
}

// A map's own page, under the Workflows page.
export const workflowHref = (map: WorkflowMap) =>
	`${WORKFLOWS_PATH}/${encodeURIComponent(map.anchor)}`;

const defaultMark = (map: WorkflowMap) =>
	map.isDefault ? html` <span class="wm-default">default</span>` : html``;

const field = (label: Html, value: Html, cls: '' | 'wf-wide' = '') =>
	html`<div${cls === '' ? html`` : html` class="${cls}"`}><dt>${label}</dt><dd>${value}</dd></div>`;

const NONE = html`<span class="wf-none">nothing</span>`;

// The Workflow's `description` as a line under its name; nothing for one with none, and for the "No Workflow" map.
const descriptionHtml = (map: WorkflowMap) =>
	map.description === null ? html`` : html`<p class="wf-desc">${escape(map.description)}</p>`;

// A Step's line in a list says when its prompt file is missing, as its box does.
const missingHtml = (b: MapBox) =>
	b.promptMissing === null ? html`` : html` <strong class="wm-fault">${MISSING_TEXT}</strong>`;

// The model and effort the Workflow sets, as `create --dry-run` says a Ticket's: "opus at high" or "opus"; "the repo's model, at low" for an effort alone; "the repo's model and effort" when it sets neither, as the "No Workflow" map does.
function runsOnHtml(map: WorkflowMap): Html {
	if (map.model === null && map.effort === null)
		return html`<span class="wf-none">the repo's model and effort</span>`;
	const model =
		map.model === null
			? html`<span class="wf-none">the repo's model,</span> `
			: html`<code>${escape(map.model)}</code>`;
	const effort =
		map.effort === null
			? html``
			: html`${map.model === null ? html`` : html` `}at <code>${escape(map.effort)}</code>`;
	return html`${model}${effort}`;
}

// What a Workflow adds to the sandbox, as a field's words.
const addsHtml = (map: WorkflowMap) =>
	map.adds.length === 0
		? NONE
		: joinHtml(
				map.adds.map((a) => escape(a)),
				html`, `
			);

// The map's Steps in the order a build reaches them, each with its point; "No Steps" when it has none.
function stepsHtml(map: WorkflowMap): Html {
	const steps = map.boxes.filter((b) => b.kind === 'step');
	if (steps.length === 0) return html`<span class="wf-none">No Steps</span>`;
	const item = (b: MapBox) =>
		html`<li>${escape(b.name)} <span>${b.point === undefined ? '' : POINT_TEXT[b.point]}</span>${missingHtml(b)}</li>`;
	return html`<ol class="wf-steps">${joinHtml(steps.map(item))}</ol>`;
}

// One line of the Workflows ledger: the Workflow's name, which opens its map, how a Feature gets it, then what sets it apart from the others: its Steps, its output and what it adds to the sandbox.
function ledgerRow(map: WorkflowMap): Html {
	return joinHtml([
		html`<li class="wf-row" id="${escape(map.anchor)}">`,
		html`<div><h2><a href="${escape(workflowHref(map))}">${escape(nameOf(map))}</a>${defaultMark(map)}</h2>`,
		descriptionHtml(map),
		html`<p class="wf-gets">${whoGetsIt(map)}</p></div>`,
		html`<dl class="wf-sum">`,
		field(html`Steps`, stepsHtml(map)),
		field(html`Runs on`, runsOnHtml(map)),
		field(html`Output`, escape(map.output)),
		field(html`Adds to the sandbox`, addsHtml(map)),
		html`</dl></li>`
	]);
}

const HEADER = html`<header><h1>Workflows</h1> <span>from factory.json</span></header>`;

// Why there are no maps: factory.json does not load.
const faultHtml = (fault: unknown) =>
	joinHtml([
		html`<p class="wm-fault" role="alert">Nightjar cannot draw the Workflow maps: factory.json does not load.</p>`,
		html`<pre>${escape(why(fault))}</pre>`
	]);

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

// The Workflows page's content: the lines for every Workflow, then the ledger, one line per map, each opening the map's own page, then the Workflow templates Nightjar ships; when factory.json does not load, its error in their place.
export async function workflowsMain(
	root: string,
	templates: readonly WorkflowTemplate[] = shippedTemplates()
): Promise<Html> {
	const got = await mapsOf(root);
	if ('fault' in got) return joinHtml([HEADER, faultHtml(got.fault)]);
	const shared = html`<p class="wm-line">Every Workflow keeps the sandbox's deny rules.</p>`;
	const none =
		Object.keys(got.config.workflows ?? {}).length === 0
			? html`<p class="wm-line">This repo has no Workflows: <code>workflows</code> in <code>factory.json</code> adds Steps to the build loop.</p>`
			: '';
	const rows = joinHtml(got.maps.map(ledgerRow));
	const shipped = await templatesHtml(root, got.config, got.maps, templates);
	return html`${HEADER}${shared}${none}<ol class="wf-ledger" aria-label="Workflows">${rows}</ol>${shipped}`;
}

// A template's map, on its own page under the Workflows page.
export const templateHref = (name: string) => `${TEMPLATES_PATH}/${encodeURIComponent(name)}`;

// The maps of shipped templates, each drawn on the repo's own factory.json as though the repo had it, with no defaultWorkflow: the repo's budgets, models and stages turned off, the template's Steps, prompt, model and sandbox. So a map says what a build on it would do in this repo.
async function templateMaps(
	root: string,
	config: Config,
	templates: readonly WorkflowTemplate[]
): Promise<Map<string, WorkflowMap>> {
	const { defaultWorkflow: _default, ...rest } = config;
	const workflows = Object.fromEntries(templates.map((t) => [t.name, t.workflow]));
	const maps = await workflowMaps({ ...rest, workflows }, (path) =>
		Promise.resolve(readInside(root, path))
	);
	return new Map(maps.flatMap((m) => (m.workflow === null ? [] : [[m.workflow, m] as const])));
}

// A template's page at its entry, where the JSON is shown to select.
const entryHref = (t: WorkflowTemplate) => `${templateHref(t.name)}#entry`;

// The Copy JSON button: it puts the template's entry, keyed by its name, on the clipboard, as the page's other copy buttons do (src/browser/shell.ts). Where the browser refuses, it selects the entry's `<code>` beside it; a button with none beside it (a line of the list) opens the template's page at its entry instead, `data-copy-else`. The accessible name starts with the visible words, so a person who says "click Copy JSON" reaches it.
const copyJson = (t: WorkflowTemplate, inList = false) =>
	html`<button type="button" class="copy" data-copy="${escape(t.entry)}" data-copy-what="the JSON"${inList ? html` data-copy-else="${escape(entryHref(t))}"` : html``} aria-label="Copy JSON of the ${escape(t.name)} template">Copy JSON</button>`;

// What a template that serves the app needs besides its entry: `ports`, without which factory.json refuses a Workflow with `serve`, named with the variables its command reads, when the repo has none; and a `serve` command that runs this repo's app. Nothing for a template with no `serve`.
function serveNeeds(t: WorkflowTemplate, config: Config, cls: 'wf-gets' | 'wm-line'): Html {
	const serve = t.workflow.serve;
	if (serve === undefined) return html``;
	const read = [...serve.matchAll(/\$\{?([A-Za-z_][A-Za-z0-9_]*)/g)].map((m) => m[1] ?? '');
	const env = read.length === 0 ? ['PORT'] : [...new Set(read)];
	const ports = `"ports": ${JSON.stringify({ count: env.length, env })}`;
	const needs =
		config.ports === undefined
			? html`, so <code>factory.json</code> needs <code>${escape(ports)}</code> beside it, or it does not load. Check`
			: html`. Check`;
	return html`<p class="${cls}">It serves the app${needs} that its <code>serve</code>, <code>${escape(serve)}</code>, runs this repo's app.</p>`;
}

// The repo's own map of a Workflow named as a template is, when factory.json has one.
const repoMapOf = (maps: readonly WorkflowMap[], name: string) =>
	maps.find((m) => m.workflow === name);

// One line of the Templates list. A template the repo lacks: its name opening its map, its description and the Copy JSON button; the facts of its Steps, model and sandbox are on its page, not repeated on fourteen lines. One the repo has: marked added, its name opening the repo's own map, as the repo's copy may differ from the template now.
function templateRow(
	t: WorkflowTemplate,
	config: Config,
	map: WorkflowMap | undefined,
	added: WorkflowMap | undefined
): Html {
	const about =
		t.workflow.description === undefined
			? html``
			: html`<p class="wf-desc">${escape(t.workflow.description)}</p>`;
	// a `:` no ledger anchor holds (safeId drops it), so a repo's Workflow named "template-qa" never shares a line's id
	const id = html`template:${escape(map?.anchor ?? t.name)}`;
	if (added !== undefined)
		return joinHtml([
			html`<li id="${id}" class="wf-row">`,
			html`<div><h3><a href="${escape(workflowHref(added))}">${escape(t.name)}</a> <span class="wf-pill">added</span></h3>`,
			about,
			html`<p class="wf-gets">In this repo's factory.json, so a Feature gets it with <code>**Workflow:** ${escape(t.name)}</code></p></div>`,
			html`</li>`
		]);
	return joinHtml([
		html`<li id="${id}" class="wf-row">`,
		html`<div><h3><a href="${escape(templateHref(t.name))}">${escape(t.name)}</a></h3>`,
		about,
		serveNeeds(t, config, 'wf-gets'),
		html`<p class="wf-act">${copyJson(t, true)}</p></div>`,
		html`</li>`
	]);
}

// The Templates section under the ledger: the Workflow templates the running Nightjar ships, those the repo lacks first, then those it has, each by name. It reads them from Nightjar's install and writes no file: a template reaches the repo only as a copy a person pastes into factory.json.
async function templatesHtml(
	root: string,
	config: Config,
	maps: readonly WorkflowMap[],
	templates: readonly WorkflowTemplate[]
): Promise<Html> {
	if (templates.length === 0) return html``;
	const drawn = await templateMaps(root, config, templates);
	const has = (t: WorkflowTemplate) => repoMapOf(maps, t.name) !== undefined;
	const ordered = [...templates.filter((t) => !has(t)), ...templates.filter(has)];
	const rows = ordered.map((t) =>
		templateRow(t, config, drawn.get(t.name), repoMapOf(maps, t.name))
	);
	return joinHtml([
		html`<section class="wf-templates" aria-labelledby="templates">`,
		html`<h2 id="templates">Templates</h2>`,
		html`<p class="wm-line">Workflows Nightjar ships. To add one, paste its JSON under <code>workflows</code> in <code>factory.json</code> through the repo's own pull request; a Feature then picks it with a <code>**Workflow:**</code> line. This page changes no file.</p>`,
		html`<ol class="wf-ledger" aria-label="Templates">${joinHtml(rows)}</ol>`,
		html`</section>`
	]);
}

// A shipped template's page, by its name: what it is, its map drawn on the repo's factory.json as a Workflow's page draws one, then its entry to paste, with the Copy JSON button. Null when Nightjar ships no template by that name.
export async function templateMain(
	root: string,
	name: string,
	templates: readonly WorkflowTemplate[] = shippedTemplates()
): Promise<{ title: string; main: Html; name?: string } | null> {
	const t = templates.find((x) => x.name === name);
	if (t === undefined) return null;
	const got = await mapsOf(root);
	if ('fault' in got) return { title: 'Workflows', main: joinHtml([HEADER, faultHtml(got.fault)]) };
	const map = (await templateMaps(root, got.config, [t])).get(t.name);
	if (map === undefined) return null;
	const added = repoMapOf(got.maps, t.name);
	const where =
		added === undefined
			? html`shipped with Nightjar, not in this repo's factory.json`
			: html`shipped with Nightjar, and added: <a href="${escape(workflowHref(added))}">this repo's ${escape(t.name)}</a>`;
	return {
		title: `${t.name} template`,
		name: t.name,
		main: joinHtml([
			html`<header><h1>${escape(t.name)}</h1> <span class="wf-pill">template</span> <span>${where}</span></header>`,
			descriptionHtml(map),
			html`<div class="wf-body wf-plan">`,
			loopHtml(map),
			html`<div class="wf-side">${ownCard(map)}${peopleCard(map)}</div>`,
			html`</div>`,
			entryCard(t, got.config),
			scriptElement(MAP_SCRIPT)
		])
	};
}

// A template's entry, as it pastes under `workflows`, readable and selectable with JavaScript off; the Copy JSON button beside it, so a refused copy selects it.
function entryCard(t: WorkflowTemplate, config: Config): Html {
	return joinHtml([
		html`<section class="wf-entry" aria-labelledby="entry"><h2 id="entry">Its entry for factory.json</h2>`,
		html`<p class="wm-line">Paste it under <code>workflows</code> in <code>factory.json</code>, through the repo's own pull request, then pick it in a Feature with <code>**Workflow:** ${escape(t.name)}</code>.</p>`,
		serveNeeds(t, config, 'wm-line'),
		html`<div class="wf-paste">${copyJson(t)}<pre><code>${escape(t.entry)}</code></pre></div>`,
		html`</section>`
	]);
}

// The page for a name no shipped template has, with the way to the ones there are.
export const NO_TEMPLATE_MAIN = joinHtml([
	html`<header><h1>No such template</h1></header>`,
	html`<p class="wm-line">Nightjar ships no Workflow template by this name. <a class="open" href="${TEMPLATES_HREF}">See every template</a></p>`
]);

// The other maps, to go to one without the ledger: shown when there is more than one, the open one marked as the page.
function switcherHtml(maps: readonly WorkflowMap[], open: WorkflowMap): Html {
	if (maps.length < 2) return html``;
	const link = (m: WorkflowMap) =>
		html`<a href="${escape(workflowHref(m))}"${m === open ? ' aria-current="page"' : ''}>${escape(nameOf(m))}</a>`;
	return html`<nav class="wf-nav" aria-label="Workflows">${joinHtml(maps.map(link))}</nav>`;
}

// The page for an anchor no map has, with the way to the ones there are.
export const NO_WORKFLOW_MAIN = joinHtml([
	html`<header><h1>No such Workflow</h1></header>`,
	html`<p class="wm-line">factory.json in this checkout has no Workflow at this address. <a class="open" href="${WORKFLOWS_PATH}">See every Workflow</a></p>`
]);
