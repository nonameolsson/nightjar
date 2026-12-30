// The summary of a whole Feature, across every Build: how it stands (src/feature-status.ts), its figures and its story, one row for each Ticket, each Workflow Step that ran, the Review and the pull request, with what went wrong on the way and whether it was settled. A build in flight adds the part it works in and the parts it has not started; a stop, a Pause or a lost run, where it ended and the parts it never reached. Worked out on reading from the Builds the one fold gives (docs/adr/0030) and the Logbook entries and ledger lines behind them, and the run's status for a build in flight: it reads no file, draws nothing, and takes how a Build ended from the fold alone. The Logbook page's Summary tab draws it (src/ui-logbook-summary.ts).
import { standingBuild, type FoldedBuild } from './builds.js';
import { stepsOf, type Cause } from './cause.js';
import { because, closed, statusOf, type FeatureStatus, type PageKnows } from './feature-status.js';
import type { Spent } from './ledger.js';
import type { LogbookEntry } from './logbook.js';
import { readPick } from './review-threads.js';
import { sessionEndOf } from './spend.js';
import { isPicked, type Settled } from './step-state.js';
import { STOPPED_BY, STOPPED_BY_A_PERSON } from './standing.js';
import { noChangeClause } from './status-note.js';
import type { Building, OpenIssue, WorkflowShown } from './status-shape.js';
import type { ItemId } from './tracker.js';
import { idText, ordinal } from './view-text.js';

// One thing that happened on a row, in a sentence or two, and the problems it tells: `left` ones nothing has settled, and `solved` ones. Both are 0 for a thing that is no problem, as a draft opened.
export interface Told {
	readonly text: string;
	readonly left: number;
	readonly solved: number;
}

// How a row stands, each the mark of the same name on the Logbook's map: `handed` waits on a person, `live` is the part in flight.
export type RowState = 'done' | 'live' | 'handed' | 'failed' | 'neutral';

export interface StoryRow {
	readonly kind: 'start' | 'preflight' | 'ticket' | 'step' | 'review' | 'pull';
	// which part it is, as `ticket:<id>`, `step:<name>`, `review` or `pull`, by which the page links it to the map; left out where the row is of no one part
	readonly key?: string;
	readonly name: string;
	// a Ticket's title, as the Logbook recorded it, else as the page knows it; left out where neither does
	readonly title?: string;
	// the pull request's address
	readonly url?: string;
	readonly state: RowState;
	// how it stands, in a few words
	readonly said: string;
	// since when the part in flight has been worked on
	readonly since?: string;
	// what happened on the way, oldest first
	readonly told: readonly Told[];
}

// Two or more Tickets that went smoothly, as one row
export interface SmoothRow {
	readonly kind: 'smooth';
	readonly tickets: readonly StoryRow[];
}

export interface Figures {
	readonly built: number;
	// all the Feature's Tickets; null where neither the Logbook nor the page can say
	readonly of: number | null;
	// the problems the rows tell
	readonly left: number;
	readonly solved: number;
	// what its Sessions that ended cost; null where the ledger has no line
	readonly costUsd: number | null;
	// how long its Sessions ran; null where no ledger line says
	readonly ms: number | null;
	readonly builds: number;
	// a Build is going on, so none of these is final
	readonly soFar: boolean;
	// the counts may miss some: Logbook lines could not be read, or work was done before the Logbook recorded decisions
	readonly partial?: 'unreadable' | 'unrecorded';
}

export interface FeatureSummary {
	// how the Feature stands and the person's next move (src/feature-status.ts); null where nothing is known of a Build of it
	readonly status: FeatureStatus | null;
	readonly figures: Figures;
	readonly rows: readonly (StoryRow | SmoothRow)[];
}

export interface SummaryInput {
	// the Feature's Builds by the fold, in the order they began
	readonly builds: readonly FoldedBuild[];
	// every entry of its Logbook, those no Build holds among them, oldest first
	readonly entries: readonly LogbookEntry[];
	// every ledger line of it
	readonly lines: readonly Spent[];
	// a Ticket's title as the page knows it, for one whose start recorded none
	readonly titleOf?: (ticket: ItemId) => string | undefined;
	// how many Tickets the Feature has, where the page knows
	readonly tickets?: number | undefined;
	// the Code host says its pull request merged
	readonly merged?: boolean;
	// what else the page knows, which the status takes in
	readonly page?: PageKnows;
	// the Feature's build in flight, as the run's status has it: the part it works in, and the Tickets and Steps it will run
	readonly live?: Building | undefined;
	// how many lines of the Logbook could not be read
	readonly unreadable?: number | undefined;
}

// The Build a sentence names, as ` in the 2nd Build`: nothing where the Feature had one Build only, and a row names the word Build once.
type InBuild = (nth: number | null) => string;
type Say = (inBuild: InBuild) => string;

// What kind of trouble an item is, or `note` for none. The first five stop a part's work, and a part has one of them open at a time.
type Kind =
	| 'handed'
	| 'fault'
	| 'thrown'
	| 'failed'
	| 'lost'
	| 'red'
	| 'unmet'
	| 'undone'
	| 'asked'
	| 'conflict'
	| 'pullChecks'
	| 'feedback'
	| 'tripwire'
	| 'passing'
	| 'note';

const STOPS: readonly Kind[] = ['handed', 'fault', 'thrown', 'failed', 'lost'];

interface Item {
	kind: Kind;
	// the Build it last happened in, from 1; null in a Logbook that opens none
	nth: number | null;
	readonly says: Say[];
	// how many problems it is, and how many of them are settled
	count: number;
	solved: number;
	// a red check's fix rounds; the fixes a run of red Pull checks took
	rounds: number;
	// a red check the fix rounds ended on
	stuck?: true;
	// a red check that something other than its fix rounds settled, as a later Build
	late?: true;
	// it says no more than how the part stands, unless it names a Build
	plain?: true;
	// the Ticket a Step's verdict was about, or a Tripwire's file
	on?: string;
	// what a person called on a Tripwire, and what became of it
	call?: 'keep' | 'undo' | 'undone' | 'gone';
}

interface Part {
	readonly key: string;
	readonly kind: StoryRow['kind'];
	readonly name: string;
	readonly id: string;
	title?: string;
	items: Item[];
	// a Ticket's commit is on the branch
	built: boolean;
	// the run's status says its commit is on the branch, though the Logbook does not: built, and never said to be without problems
	listed?: true;
	// when its Ticket last started
	started?: string;
	// how the part last ended, where an entry said: a Step's verdict, a Review's outcome, a Preflight that passed
	ended: 'done' | 'unmet' | 'undone' | 'approved' | 'changes' | 'unfinished' | null;
	// what tells that its commits were set aside, as a person pushed first, until a build makes them again
	aside: Item | null;
}

// One pass of the Review: what each axis said, and the issues
interface Pass {
	readonly axes: Map<string, 'approve' | 'changes' | null>;
	readonly issues: OpenIssue[];
	// a Review round answered it, so its issues are no longer open
	answered: boolean;
}

// What a Review left open in one Build
interface Ask {
	readonly item: Item;
	open: OpenIssue[];
	readonly picks: string[];
	// how many of the person's the page knows are answered, though no build has read the answers yet
	answered: number;
}

const count = (n: number, one: string) => `${String(n)} ${one}${n === 1 ? '' : 's'}`;

const listed = (words: readonly string[]) =>
	words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1) ?? ''}`;

const leftOf = (item: Item) => item.count - item.solved;

const redSay =
	(item: Item): Say =>
	(inBuild) => {
		const { rounds, nth, stuck, late } = item;
		if (stuck) return `Its check stayed red after ${count(rounds, 'fix round')}${inBuild(nth)}.`;
		if (late) return `Red check${inBuild(nth)}.`;
		return leftOf(item) === 0
			? `Red check${inBuild(nth)}, solved in ${count(rounds, 'fix round')}.`
			: `Red check${inBuild(nth)}, not solved yet.`;
	};

const FIX_NAME = { pullChecks: 'Pull-check fix', conflict: 'Conflict fix' } as const;

type FixEntry = Extract<LogbookEntry, { kind: 'pullFix' | 'conflictFix' }>;

// What a fix that pushed nothing came to
function fixStop(name: string, e: FixEntry, nth: number | null): Say {
	const why = because(e.why);
	switch (e.end) {
		case 'paused':
			return (inBuild) => closed(`The ${name} paused${inBuild(nth)}${why}`);
		case 'stopped':
			return (inBuild) => `A person stopped the ${name}${inBuild(nth)}.`;
		case 'diverged':
			return (inBuild) => closed(`The ${name} was set aside${inBuild(nth)}${why}`);
		case 'faulted':
			return (inBuild) => closed(`The ${name} could not push${inBuild(nth)}${why}`);
		default:
			return (inBuild) => closed(`The ${name} gave up${inBuild(nth)}${why}`);
	}
}

// The Causes of a hand-back that are about the branch or its pull request, whatever the build did last
const ON_THE_PULL: readonly Cause[] = ['changes', 'secretFound'];

// The Causes of a hand-back that asks something with every Ticket built
const ALL_BUILT: readonly Cause[] = ['review', 'tripwire', 'note', 'changes'];

// A Workflow Step's row says its kind, as every other row does; one no record names says that alone
const stepRowName = (step: string) => (step === '' ? 'Workflow Step' : `${step} Step`);

const startOf = (b: FoldedBuild | undefined) => {
	const e = b?.entries.find((x) => x.kind === 'buildStarted');
	return e?.kind === 'buildStarted' ? e : undefined;
};

// The Step a Step round's ledger line is of, whose outcome starts with `<workflow>/<step>: ` (src/workflow.ts): one of the Steps the Build recorded, else as the words give it; '' where they do not
function stepOfLine(line: Spent, b: FoldedBuild): string {
	const started = startOf(b);
	const known = started?.steps?.find((s) =>
		line.outcome.startsWith(`${started.workflow ?? ''}/${s.name}: `)
	);
	return known?.name ?? /^[^/:]+\/([^:]+): /.exec(line.outcome)?.[1] ?? '';
}

// The entries that another one, logged after them, tells whole, so what happened once is one problem: what a Feedback round, a Pull-check fix or a Conflict fix threw away, with the Stop or the hand-back that came with it, is the round's own entry's to say; what a push set aside, which names no Ticket and no Session, is the hand-back's or the fault's right after it; and a setup that failed as it ran again for a red check is the fault's it stopped the build on.
function toldByAnother(entries: readonly LogbookEntry[]): Set<LogbookEntry> {
	const told = new Set<LogbookEntry>();
	for (const [i, e] of entries.entries()) {
		const before = entries[i - 1];
		if (e.kind === 'setup' && !e.ok && e.again === 'check') {
			const next = entries
				.slice(i + 1)
				.find((x) => x.kind === 'fault' || x.kind === 'buildStarted');
			if (next?.kind === 'fault') told.add(e);
		}
		if ((e.kind === 'handed' && e.ticket === undefined) || e.kind === 'fault') {
			const aside =
				before?.kind === 'thrownAway' &&
				before.ticket === undefined &&
				before.session === undefined;
			if (aside) told.add(before);
		}
		const isFix = e.kind === 'pullFix' || e.kind === 'conflictFix';
		// how the round fell short, where its entry tells that as a problem
		const end = isFix || (e.kind === 'feedbackRound' && e.end === 'thrownAway') ? e.end : 'pushed';
		if (end === 'pushed') continue;
		for (let at = i - 1; at >= 0; at -= 1) {
			const b = entries[at];
			const beside =
				(b?.kind === 'stopped' && end === 'stopped') ||
				(b?.kind === 'handed' && b.ticket === undefined && end === 'diverged');
			const lost =
				b?.kind === 'thrownAway' &&
				b.ticket === undefined &&
				(b.session === undefined || e.session === undefined || b.session === e.session);
			if (b === undefined || !(beside || lost)) break;
			told.add(b);
			if (lost) break;
		}
	}
	return told;
}

// The hand-back of a push a person's push beat, which comes right after what it set aside, for the same reason. A push refused for a secret logs the same two, but leaves its commits on the branch.
function beatenPush(before: LogbookEntry | undefined, e: LogbookEntry) {
	const beaten =
		e.kind === 'handed' &&
		e.ticket === undefined &&
		e.cause !== 'secretFound' &&
		before?.kind === 'thrownAway' &&
		before.ticket === undefined &&
		before.session === undefined &&
		before.why === e.why;
	return beaten ? e : undefined;
}

const BUILD_NAMED = /\bin the \d+(?:st|nd|rd|th)\b/g;

// A row's one sentence, of one Build, without the state the row says just before it
function unrepeated(told: Told[], said: string): Told[] {
	const [only] = told;
	if (only === undefined || told.length > 1) return told;
	if ((only.text.match(BUILD_NAMED)?.length ?? 0) > 1) return told;
	const opening = said === 'Condition not met' ? 'Its condition was not met' : said;
	if (!only.text.startsWith(opening)) return told;
	const after = only.text.slice(opening.length);
	const joint = /^(?:: | (?=in the |after \d))/.exec(after)?.[0];
	if (joint === undefined) return told;
	const rest = after.slice(joint.length);
	// a branch's name or a path keeps its own case
	const word = /^[^\s/]+(?=\s|$)/.test(rest);
	return [{ ...only, text: word ? rest.charAt(0).toUpperCase() + rest.slice(1) : rest }];
}

// Reads the entries in order and keeps, for each part, what went wrong and what settled it. The Builds' ends are the fold's (`close`).
class Telling {
	readonly parts = new Map<string, Part>();
	// the parts the last Build worked on
	readonly reached = new Set<string>();
	private nth: number | null = null;
	// the part the Build worked on last
	current: Part | null = null;
	private pass: Pass | null = null;
	// the Review rounds of the Build that landed
	private fixes = 0;
	private readonly asks: Ask[] = [];
	// each Ticket's items of the Takes that ended, by their number, until one is picked; and where the Take now began
	private readonly takes = new Map<string, { from: number; ended: Map<number, Item[]> }>();
	private draft: string | null = null;
	private lastPullFix: { readonly item: Item; readonly nth: number | null } | null = null;
	// the part each Session of a Build worked on, where an entry or a ledger line says
	private readonly sessions = new Map<string, string>();
	// the Review's last approval told
	private approval: Item | null = null;
	// the last Build whose Stop or Pause is told
	private haltTold: number | null | undefined;
	// when the entry being read was logged, and when the last that named the part the Build works on was
	private readAt = Number.NEGATIVE_INFINITY;
	private reachedAt = Number.NEGATIVE_INFINITY;
	// how each Step last ended after each Ticket, or after them all, and in which Build
	private readonly stepEnds = new Map<
		string,
		{ readonly verdict: 'done' | 'unmet' | 'undone'; readonly nth: number | null }
	>();
	// the Tickets and Steps whose commits no push has taken to the Code host yet, each with its `stepEnds` keys
	private readonly unpushed = new Map<Part, string[]>();

	constructor(private readonly input: SummaryInput) {}

	tell(): void {
		const { builds, entries } = this.input;
		const elsewhere = toldByAnother(entries);
		const owner = new Map<LogbookEntry, number>();
		for (const [i, b] of builds.entries()) {
			for (const e of b.entries) owner.set(e, i + 1);
			this.sessionsOf(b, i + 1);
		}
		let closed = 0;
		for (const [i, e] of entries.entries()) {
			const nth = owner.get(e);
			// an entry no Build holds comes after the one before it, as the hand-back a Pull-check fix that gave up writes
			if (nth !== undefined && nth !== this.nth) {
				while (closed < nth - 1) this.close(closed++);
				this.open(nth);
			}
			this.readAt = Date.parse(e.at);
			const beaten = beatenPush(entries[i - 1], e);
			if (beaten !== undefined) this.setAside();
			if (elsewhere.has(e)) continue;
			// its Cause is a conflict's, though the branch need not conflict with its base, so the recorded reason says it
			if (beaten !== undefined)
				this.hit(this.at('pull'), 'handed', this.now('Handed back', because(beaten.why)));
			else this.read(e);
		}
		while (closed < builds.length) this.close(closed++);
		this.passingFaults();
		if (this.input.merged === true) this.merge();
	}

	private open(nth: number): void {
		this.nth = nth;
		this.current = null;
		this.reachedAt = Number.NEGATIVE_INFINITY;
		this.reached.clear();
		this.pass = null;
		this.fixes = 0;
	}

	private sessionsOf(b: FoldedBuild, nth: number): void {
		const put = (session: string | undefined, key: string) => {
			if (session !== undefined) this.sessions.set(`${String(nth)} ${session}`, key);
		};
		for (const s of b.lines) {
			if (s.step === 'review' || s.step === 'reviewRound') put(s.session, 'review');
			if (s.step === 'pullChecks' || s.step === 'conflicts' || s.step === 'feedback')
				put(s.session, 'pull');
			if (s.step === 'preflight') put(s.session, 'preflight');
			// a Step cut short or faulted logs no entry of its own, so its line alone says which it was
			if (s.step === 'step') put(s.session, `step:${stepOfLine(s, b)}`);
		}
		for (const e of b.entries) {
			if (e.kind === 'stepVerdict' || e.kind === 'stepRound') put(e.session, `step:${e.step}`);
			if (e.kind === 'review' || e.kind === 'reviewRound') put(e.session, 'review');
			if (e.kind === 'pullFix' || e.kind === 'conflictFix' || e.kind === 'feedbackRound')
				put(e.session, 'pull');
		}
	}

	part(key: string): Part {
		const had = this.parts.get(key);
		if (had !== undefined) return had;
		const at = key.indexOf(':');
		const id = at < 0 ? '' : key.slice(at + 1);
		const base = { key, id, items: [], built: false, ended: null, aside: null };
		let part: Part;
		if (key.startsWith('ticket:'))
			part = { ...base, kind: 'ticket', name: `Ticket ${idText(id)}`, items: [] };
		else if (key.startsWith('step:'))
			part = { ...base, kind: 'step', name: stepRowName(id), items: [] };
		else if (key === 'review') part = { ...base, kind: 'review', name: 'Review', items: [] };
		else if (key === 'preflight')
			part = { ...base, kind: 'preflight', name: 'Preflight', items: [] };
		else if (key === 'pull') part = { ...base, kind: 'pull', name: 'Pull request', items: [] };
		else part = { ...base, kind: 'start', name: key === 'setup' ? 'Setup' : 'Start', items: [] };
		this.parts.set(key, part);
		return part;
	}

	// The part an entry is about, which the Build then works on
	private at(key: string): Part {
		this.current = this.part(key);
		this.reachedAt = this.readAt;
		this.reached.add(key);
		return this.current;
	}

	// The part a Session worked on: as the Build being read has it, else the last one before, whose Session it goes on with or drops
	private partOfSession(session: string | undefined): string | undefined {
		if (session === undefined) return undefined;
		for (let nth = this.nth ?? 0; nth >= 0; nth -= 1) {
			const key = this.sessions.get(`${String(nth)} ${session}`);
			if (key !== undefined) return key;
		}
		return undefined;
	}

	// The part the Build's last Session worked on, where it ended after every entry that names a part: a Step or a Review cut short logs none. Undefined where the entries name the part themselves.
	lastWorked(): string | undefined {
		const keyOf = (s: Spent) =>
			this.partOfSession(s.session) ?? (s.ticket === null ? undefined : `ticket:${s.ticket}`);
		const lines = this.input.builds[(this.nth ?? 0) - 1]?.lines ?? [];
		const line = lines.findLast((s) => keyOf(s) !== undefined);
		if (line === undefined) return undefined;
		const key = keyOf(line);
		// an axis of the Review that paused leaves the Review unfinished, though the other logged its verdict after it
		const halfReviewed =
			this.current?.key === 'review' &&
			lines.some((s) => s.step === 'review' && sessionEndOf(s) === 'paused');
		return line.at > this.reachedAt || (key === 'review' && halfReviewed) ? key : undefined;
	}

	// The part the Build was in when something cut it short
	private cutIn(): Part {
		const key = this.lastWorked();
		if (key === undefined) return this.current ?? this.at('start');
		const part = this.at(key);
		// its Session ended with no verdict of it, so how it ended before is no longer how it stands
		part.ended = null;
		if (part.kind === 'step' || part.kind === 'review') this.goesOn();
		return part;
	}

	// Whether the part's work was over in the Build being read, so what cut that Build short came after it
	finished(part: Part): boolean {
		switch (part.kind) {
			case 'ticket':
				return part.built;
			case 'step':
				return part.ended === 'done';
			case 'review':
				return part.ended === 'approved';
			case 'pull': {
				const build = this.input.builds[(this.nth ?? 0) - 1];
				return build?.kind === 'build' && build.entries.some((e) => e.kind === 'pullOpened');
			}
			case 'start':
			case 'preflight':
				return false;
		}
	}

	// The part a check or thrown-away work belongs to: the Step whose Session it names, its Ticket, else the part its Session or the Build worked on
	private placeOf(e: LogbookEntry): Part {
		const own = this.partOfSession(e.session);
		if (own?.startsWith('step:')) return this.at(own);
		if (e.ticket !== undefined) return this.at(`ticket:${e.ticket}`);
		if (own !== undefined) return this.at(own);
		return this.current ?? this.at('start');
	}

	// The Step a fault happened in, after `ticket` or after them all: the one its Session worked on where that has not ended, else, as a fault can come before the Session's first line, the next the Build had to run.
	private stepOfFault(session: string | undefined, ticket: string | null): string {
		const own = this.partOfSession(session);
		const endOf = (key: string) => this.stepEnds.get(`${key} ${ticket ?? ''}`);
		const named = own?.startsWith('step:') === true ? own : undefined;
		if (named !== undefined && endOf(named)?.nth !== this.nth) return named;
		const point = ticket === null ? 'afterAllTickets' : 'afterEachTicket';
		const next = startOf(this.input.builds[(this.nth ?? 0) - 1])?.steps?.find((s) => {
			const end = endOf(`step:${s.name}`);
			// a Step the branch holds is not run again; one thrown away in an earlier Build is
			const over = end !== undefined && (end.verdict !== 'undone' || end.nth === this.nth);
			return s.point === point && !over;
		});
		return next === undefined ? (named ?? 'step:') : `step:${next.name}`;
	}

	private add(part: Part, kind: Kind, say: Say, n = 1): Item {
		const item: Item = { kind, nth: this.nth, says: [say], count: n, solved: 0, rounds: 0 };
		part.items.push(item);
		return item;
	}

	// A red check, said as it stands once every entry is read
	private addRed(part: Part): Item {
		const item = this.add(part, 'red', () => '');
		item.says.splice(0, 1, redSay(item));
		return item;
	}

	// Something went wrong on a part. What is still open of its kind is the same problem: said once in one Build, and once more for each later Build that ends on it. A red check that stopped the work is that stop, not a problem beside it.
	private hit(part: Part, kind: Kind, say: Say, on?: string): Item {
		const stops = STOPS.includes(kind);
		if (stops) part.items = part.items.filter((i) => !this.redNow(i));
		const open = part.items.find(
			(i) =>
				leftOf(i) > 0 &&
				i.on === on &&
				(i.kind === kind ||
					(stops && STOPS.includes(i.kind)) ||
					(kind === 'undone' && i.kind === 'unmet') ||
					(kind === 'unmet' && i.kind === 'undone'))
		);
		if (open === undefined) {
			const item = this.add(part, kind, say);
			if (on !== undefined) item.on = on;
			return item;
		}
		if (open.nth === this.nth) {
			// the hand-back or the fault says why its work was thrown away
			if (open.kind === 'thrown' && kind !== 'thrown') {
				open.says.splice(-1, 1, say);
				open.kind = kind;
			}
			return open;
		}
		open.says.push(say);
		open.kind = kind;
		open.nth = this.nth;
		return open;
	}

	private readonly redNow = (i: Item) => i.kind === 'red' && leftOf(i) > 0 && i.nth === this.nth;

	private settle(item: Item, say?: Say): void {
		if (leftOf(item) === 0) return;
		if (item.kind === 'red' && (say !== undefined || item.nth !== this.nth)) item.late = true;
		item.solved = item.count;
		if (say !== undefined) item.says.push(say);
	}

	private settleAll(part: Part | undefined, which: (i: Item) => boolean, say?: Say): void {
		for (const i of part?.items ?? []) if (leftOf(i) > 0 && which(i)) this.settle(i, say);
	}

	// A sentence for this Build, by its number when it was said
	private now(words: string, end = ''): Say {
		const { nth } = this;
		return (inBuild) => closed(`${words}${inBuild(nth)}${end}`);
	}

	// A person pushed first, so the branch went back to the Code host's head: the commits no push had taken there are off it, and the next build makes them again. The problem is the hand-back's to tell.
	private setAside(): void {
		for (const [part, ends] of this.unpushed) {
			part.built = false;
			if (part.ended === 'done') part.ended = null;
			for (const key of ends) this.stepEnds.delete(key);
			part.aside = this.add(
				part,
				'note',
				this.now('Its work was set aside', ', as the branch had moved'),
				0
			);
		}
		this.unpushed.clear();
	}

	// A part's commits are on the branch, again where they were set aside
	private committed(part: Part, say: Say, end?: string): void {
		this.unpushed.set(part, [
			...(this.unpushed.get(part) ?? []),
			...(end === undefined ? [] : [end])
		]);
		part.aside?.says.push(say);
		part.aside = null;
	}

	private read(e: LogbookEntry): void {
		switch (e.kind) {
			case 'setup':
				if (e.ok) {
					this.settleAll(this.parts.get('setup'), () => true, this.now('It then ran'));
				} else {
					this.hit(this.at('setup'), 'failed', this.now(`\`${e.command}\` failed`));
				}
				return;
			case 'baseMerge':
			case 'catchUp':
				if (e.end === 'undone' || e.end === 'conflicts')
					this.hit(this.part('pull'), 'conflict', this.now('Merging the base would conflict'));
				else if (e.end === 'merged') this.settlePull(['conflict']);
				return;
			case 'preflight':
				this.preflight(e);
				return;
			case 'ticketStarted':
			case 'ticketBuilt':
			case 'take':
			case 'picked':
				if (e.ticket !== undefined) this.ticket(e, e.ticket);
				return;
			case 'checkRed': {
				const part = this.placeOf(e);
				const red = part.items.find((i) => this.redNow(i) && !i.stuck) ?? this.addRed(part);
				red.rounds += 1;
				return;
			}
			case 'fixStopped': {
				const part = this.placeOf(e);
				const red = part.items.find((i) => this.redNow(i)) ?? this.addRed(part);
				red.stuck = true;
				red.rounds = e.rounds;
				return;
			}
			case 'thrownAway': {
				const lost = e.branch === null ? '' : ', and its work was thrown away';
				this.hit(
					this.placeOf(e),
					'thrown',
					e.why === STOPPED_BY_A_PERSON
						? this.now('A person stopped it', lost)
						: this.now('Its work was thrown away', because(e.why))
				);
				return;
			}
			case 'stepRound':
			case 'stepVerdict':
				this.step(e);
				return;
			case 'review':
			case 'reviewRound':
				this.review(e);
				return;
			case 'pullOpened':
				this.pullOpened(e.url, e.created);
				return;
			case 'feedbackRound':
				this.feedback(e);
				return;
			case 'pullFix':
			case 'conflictFix':
				this.fix(e);
				return;
			case 'tripwire':
				this.tripwire(e.file);
				return;
			case 'tripwireCall':
			case 'tripwireUndone': {
				const item = this.parts
					.get('pull')
					?.items.findLast((i) => i.kind === 'tripwire' && i.on === e.file && i.call !== 'gone');
				if (item === undefined) return;
				item.call = e.kind === 'tripwireUndone' ? 'undone' : e.call;
				// a call to undo waits for the next build, which does it
				item.solved = item.call === 'undo' ? 0 : item.count;
				if (e.kind === 'tripwireUndone') item.nth = this.nth;
				return;
			}
			case 'handed':
				if (e.ticket === undefined) this.handed(e);
				else
					this.hit(
						this.at(`ticket:${e.ticket}`),
						'handed',
						this.now('Handed back', because(e.why))
					);
				return;
			case 'fault':
				this.fault(e);
				return;
			case 'stopped':
				this.stopped(e.by);
				return;
			case 'stranded':
				if (e.pushed) this.unpushed.clear();
				this.lost(e.why);
				return;
			default:
				return;
		}
	}

	private preflight(e: Extract<LogbookEntry, { kind: 'preflight' }>): void {
		if (e.answer === 'buildable') {
			const had = this.parts.get('preflight');
			this.settleAll(had, () => true, this.now('Passed'));
			// one a Pause cut short in an earlier Build has a row, though nothing went wrong
			if (had !== undefined) had.ended = 'done';
			return;
		}
		const part = this.at('preflight');
		part.ended = null;
		if (e.answer === null) this.add(part, 'note', this.now('The build went on without it'), 0);
		else if (e.answer === 'questions') {
			const asked = e.questions?.length ?? 0;
			this.hit(
				part,
				'handed',
				this.now(asked === 0 ? 'Asked you questions' : `Asked you ${count(asked, 'question')}`)
			);
		} else {
			this.hit(part, 'handed', this.now('Found it out of reach', because(e.reason ?? e.why)));
		}
	}

	private ticket(
		e: Extract<LogbookEntry, { kind: 'ticketStarted' | 'ticketBuilt' | 'take' | 'picked' }>,
		id: string
	): void {
		const part = this.at(`ticket:${id}`);
		switch (e.kind) {
			case 'ticketStarted':
				part.started = e.at;
				if (e.title !== undefined && e.title.trim() !== '') part.title = e.title;
				this.takes.set(id, { from: part.items.length, ended: new Map() });
				this.goesOn();
				return;
			case 'take': {
				const takes = this.takes.get(id) ?? { from: 0, ended: new Map<number, Item[]>() };
				takes.ended.set(e.take, part.items.splice(takes.from));
				this.takes.set(id, takes);
				return;
			}
			case 'picked':
				// what went wrong in a Take that was not picked never reached the branch
				part.items.push(...(this.takes.get(id)?.ended.get(e.take) ?? []));
				return;
			case 'ticketBuilt': {
				part.built = true;
				this.goesOn();
				const { nth } = this;
				const go = this.goGiven() ? ', after your Go' : '';
				for (const i of part.items) {
					// a check that stayed red is committed as it stands, and stops the build
					if (i.stuck && i.nth === nth) continue;
					this.settle(
						i,
						i.kind === 'red' && i.nth === nth
							? undefined
							: this.now('Built', i.nth === nth ? '' : go)
					);
				}
				this.committed(part, this.now('Built', go));
				return;
			}
		}
	}

	// The Go that began this Build was given after the one before it ended: neither a retry the run made by itself nor the Go a Pause puts back
	private goGiven(): boolean {
		const { nth } = this;
		if (nth === null) return false;
		const before = standingBuild(this.input.builds.slice(0, nth - 1));
		return (
			this.input.builds[nth - 1]?.kind === 'build' &&
			before !== undefined &&
			['handedBack', 'failed', 'stopped'].includes(before.state) &&
			!before.entries.some((e) => e.kind === 'retry')
		);
	}

	// The build got on to a Ticket, a Step or the Review, which it does only past what stopped an earlier Build at its start, and on a green check
	private goesOn(): void {
		const say = this.now('Settled');
		for (const p of this.parts.values()) {
			if (p.kind === 'start' || p.kind === 'preflight')
				this.settleAll(p, (i) => i.nth !== this.nth, say);
			if (p.built) this.settleAll(p, (i) => i.stuck === true && i.nth !== this.nth, say);
		}
	}

	private step(e: Extract<LogbookEntry, { kind: 'stepRound' | 'stepVerdict' }>): void {
		const part = this.at(`step:${e.step}`);
		this.goesOn();
		if (e.kind === 'stepRound') {
			this.settleAll(part, (i) => i.kind === 'red' && !i.stuck);
			return;
		}
		part.ended = e.verdict;
		const on = e.ticket ?? '';
		this.stepEnds.set(`${part.key} ${on}`, { verdict: e.verdict, nth: this.nth });
		const stopped = (i: Item) => STOPS.includes(i.kind) || i.stuck === true;
		if (e.verdict === 'undone') {
			part.items = part.items.filter((i) => !this.redNow(i));
			this.hit(part, 'undone', this.now(this.after(e, 'Not done', 'not done'), because(e.why)), on);
			return;
		}
		this.settleAll(part, (i) => i.kind === 'red' && !i.stuck);
		this.committed(part, this.now(e.verdict === 'done' ? 'Done' : 'It ran'), `${part.key} ${on}`);
		if (e.verdict === 'done') {
			this.settleAll(part, (i) => i.on === on || stopped(i), this.now('Done'));
			return;
		}
		this.settleAll(part, stopped);
		const rounds = e.rounds === undefined ? '' : ` after ${count(e.rounds, 'round')}`;
		this.hit(
			part,
			'unmet',
			this.now(
				this.after(e, `Its condition was not met${rounds}`, `its condition was not met${rounds}`),
				because(e.why)
			),
			on
		);
	}

	// A Step that runs after each Ticket says after which one it went wrong
	private readonly after = (e: LogbookEntry, alone: string, words: string) =>
		e.ticket === undefined ? alone : `After Ticket ${idText(e.ticket)}, ${words}`;

	private review(e: Extract<LogbookEntry, { kind: 'review' | 'reviewRound' }>): void {
		const part = this.at('review');
		this.goesOn();
		if (e.kind === 'reviewRound') {
			if (e.end === 'thrownAway')
				this.hit(part, 'thrown', this.now('A Review round was thrown away', because(e.why)));
			if (e.end !== 'fixed') return;
			this.settleAll(part, (i) => i.kind === 'red');
			this.fixes += 1;
			if (this.pass !== null) this.pass.answered = true;
			return;
		}
		const axis = e.axis ?? '';
		// the two axes are one pass; an axis that comes again, or a Review after a fix, is the next
		if (this.pass === null || this.pass.answered || this.pass.axes.has(axis))
			this.pass = { axes: new Map(), issues: [], answered: false };
		this.pass.axes.set(axis, e.verdict);
		this.pass.issues.push(
			...e.issues.map((i): OpenIssue => ({
				text: i.problem,
				path: i.file,
				// an issue logged before issues said who fixes them went to a Session
				fix: i.fix ?? 'agent'
			}))
		);
		const said = [...this.pass.axes.values()];
		part.ended = said.every((v) => v === 'approve')
			? 'approved'
			: said.every((v) => v === null)
				? 'unfinished'
				: 'changes';
		this.settleAll(part, (i) => STOPS.includes(i.kind) || i.kind === 'red');
	}

	// What the Review came to in the Build that ends: approved, which settles every issue an earlier one left, or issues left open where the Build recorded no hand-back for them
	private reviewed(build: FoldedBuild): void {
		const part = this.parts.get('review');
		if (part === undefined || this.pass === null) return;
		if (part.ended === 'approved') {
			for (const ask of this.asks) this.answer(ask, ask.open);
			const { nth, fixes } = this;
			// of approvals in a row, the last says it
			if (this.approval !== null && part.items.at(-1) === this.approval) part.items.pop();
			const after = fixes === 0 ? '' : ` after ${count(fixes, 'Review round')}`;
			this.approval = this.add(part, 'note', (inBuild) => `Approved${after}${inBuild(nth)}.`, 0);
			if (fixes === 0) this.approval.plain = true;
			return;
		}
		if (part.ended !== 'changes' || this.pass.answered) return;
		if (build.state !== 'draftOpened' && build.state !== 'handedBack') return;
		if (this.asks.some((a) => a.item.nth === this.nth)) return;
		this.ask(this.pass.issues);
	}

	private answer(ask: Ask, issues: readonly OpenIssue[]): void {
		const gone = new Set(issues);
		const was = ask.open.length;
		ask.open = ask.open.filter((i) => !gone.has(i));
		ask.item.solved += was - ask.open.length;
	}

	// The issues a Review left open. One an earlier Build's Review left too is the same problem, told here; one it no longer raises was settled.
	private ask(issues: readonly OpenIssue[]): void {
		if (issues.length === 0) return;
		const part = this.at('review');
		const texts = new Set(issues.map((i) => i.text));
		for (const ask of this.asks) {
			const again = ask.open.filter((i) => texts.has(i.text));
			this.answer(ask, ask.open);
			ask.item.solved -= again.length;
			ask.item.count -= again.length;
		}
		const { nth } = this;
		const picks: string[] = [];
		const item = this.add(
			part,
			'asked',
			(inBuild) => {
				const yours = issues.filter((i) => i.fix === 'person').length;
				const rest = issues.length - yours;
				const left = `left ${count(rest, 'Open issue')}`;
				const did =
					yours === 0
						? `Left ${count(rest, 'Open issue')}`
						: `Asked you ${count(yours, 'question')}${rest === 0 ? '' : ` and ${left}`}`;
				const n = asked.answered;
				const you =
					picks.length > 0
						? `, and you picked ${listed(picks)}`
						: n === 0
							? ''
							: n === yours && rest === 0
								? ', answered'
								: `, ${String(n)} answered`;
				return `${did}${inBuild(nth)}${you}.`;
			},
			issues.length
		);
		const asked: Ask = { item, open: [...issues], picks, answered: 0 };
		this.asks.push(asked);
	}

	// The answers the page sent, or read back from the Code host, which no build has acted on yet: the question is no longer left to the person, as the status box and the To settle tab count it
	answersNow(picked: Settled['picked']): void {
		for (const ask of this.asks) {
			const given = ask.open.filter((i) => i.fix === 'person' && isPicked(i, picked));
			ask.answered = given.length;
			this.answer(ask, given);
		}
	}

	private pullOpened(url: string, created: boolean): void {
		const part = this.at('pull');
		this.unpushed.clear();
		const again = this.draft !== null && this.draft !== url;
		this.settleAll(part, (i) => STOPS.includes(i.kind) || i.kind === 'red');
		if (created || this.draft === null) {
			const told = this.add(
				part,
				'note',
				this.now(
					again
						? `A new draft opened, ${pullName(url).replace(/^P/, 'p')},`
						: created
							? 'Draft opened'
							: 'Draft updated'
				),
				0
			);
			told.plain = true;
		}
		this.draft = url;
	}

	private feedback(e: Extract<LogbookEntry, { kind: 'feedbackRound' }>): void {
		const part = this.at('pull');
		if (e.end === 'thrownAway') {
			this.hit(part, 'feedback', this.now('A Feedback round was thrown away', because(e.why)));
			return;
		}
		if (e.end !== 'answered' || e.answered.length === 0) return;
		this.settleAll(part, (i) => i.kind === 'red' || i.kind === 'feedback');
		this.add(
			part,
			'note',
			this.now(
				`A Feedback round answered ${count(e.answered.length, 'comment')}`,
				noChangeClause(e.answered.length, e.noChange?.length ?? 0)
			),
			0
		);
		const texts = (e.feedback ?? []).map((f) => f.text);
		// only a pick settles a question: the comments may be about anything else, so the next Review says what became of the rest
		for (const ask of this.asks) {
			const picked = picksIn(
				ask.open.filter((i) => i.fix === 'person'),
				texts
			);
			ask.picks.push(...picked.map((p) => p.letter));
			this.answer(
				ask,
				picked.map((p) => p.issue)
			);
		}
	}

	private fix(e: FixEntry): void {
		const part = this.at('pull');
		const { nth } = this;
		const kind = e.kind === 'pullFix' ? 'pullChecks' : 'conflict';
		if (e.end !== 'pushed') {
			part.items = part.items.filter((i) => !this.redNow(i));
			this.hit(part, kind, fixStop(FIX_NAME[kind], e, nth));
			if (e.end === 'stopped' || e.end === 'paused') this.haltTold = nth;
			return;
		}
		this.unpushed.clear();
		this.settleAll(part, (i) => i.kind === 'red');
		const open = part.items.find((i) => i.kind === kind && leftOf(i) > 0);
		if (kind === 'conflict') {
			if (open !== undefined) this.settle(open, this.now('The conflict was fixed'));
			// a merge with no conflict is routine
			else if (e.kind === 'conflictFix' && e.conflicting.length > 0)
				this.settle(this.add(part, kind, this.now('A conflict with the base was fixed')));
			return;
		}
		// a round right after one that pushed goes on with the same red Pull checks
		const last = this.lastPullFix;
		if (last !== null && last.nth !== null && nth === last.nth + 1) {
			last.item.rounds += 1;
			last.item.nth = nth;
			this.lastPullFix = { item: last.item, nth };
			return;
		}
		const fixed: Say = (inBuild) =>
			item.rounds > 1
				? `Red Pull checks took ${count(item.rounds, 'fix').replace(/s$/, 'es')}, the last${inBuild(item.nth)}.`
				: `Red Pull checks were fixed${inBuild(item.nth)}.`;
		const item = open ?? this.add(part, kind, fixed);
		if (open !== undefined) open.says.push(fixed);
		item.nth = nth;
		item.rounds = 1;
		this.settle(item);
		this.lastPullFix = { item, nth };
	}

	private tripwire(file: string): void {
		const part = this.part('pull');
		const open = part.items.find((i) => i.kind === 'tripwire' && i.on === file && leftOf(i) > 0);
		if (open !== undefined) {
			open.nth = this.nth;
			return;
		}
		this.add(part, 'tripwire', () => '').on = file;
	}

	private fault(e: Extract<LogbookEntry, { kind: 'fault' }>): void {
		const where = e.where?.kind;
		if (where === 'pullFix' || where === 'conflictFix') {
			const kind = where === 'pullFix' ? 'pullChecks' : 'conflict';
			this.hit(
				this.at('pull'),
				kind,
				this.now(`The ${FIX_NAME[kind]} stopped on a fault`, because(e.why))
			);
			return;
		}
		const key = (): string | null => {
			if (e.where?.kind === 'ticket') return `ticket:${e.where.ticket}`;
			if (e.where?.kind === 'step') return this.stepOfFault(e.session, e.where.ticket);
			if (where === 'setup') return 'setup';
			if (where === 'preflight') return 'preflight';
			if (where === 'review' || where === 'reviewRound') return 'review';
			if (where === 'feedback' || where === 'pull') return 'pull';
			return null;
		};
		const own = key();
		const part = own === null ? this.placeOf(e) : this.at(own);
		if (part.kind === 'step') {
			// it ran again, whatever it came to after an earlier Ticket or in an earlier Build
			part.ended = null;
			this.goesOn();
		}
		this.hit(part, 'fault', this.now('Stopped by a fault', because(e.why)));
	}

	// `by`: the merge or the close that ended the build, where no person stopped it
	private stopped(by?: keyof typeof STOPPED_BY): void {
		// said once a Build, by its entry or by how the fold ended it
		if (this.stopToldNow() || this.haltTold === this.nth) return;
		this.haltTold = this.nth;
		const part = this.cutIn();
		const say =
			by === undefined
				? this.now(
						this.finished(part) ? 'A person stopped the build after it' : 'A person stopped it'
					)
				: this.now('The build ended', `: ${STOPPED_BY[by]}`);
		// a red check it cut short goes on in that check's sentences, so what a later Build made of it comes after
		const red = part.items.find(this.redNow);
		if (red === undefined) this.add(part, 'note', say, 0);
		else red.says.push(say);
	}

	// `last` is the last thing the lost run recorded, where the run that took it in says
	private lost(last?: string): void {
		const item = this.hit(this.cutIn(), 'lost', this.now('The run ended here without an outcome'));
		const why = because(last);
		if (item.kind === 'lost' && item.says.length === 1 && why !== '')
			item.says.push(() => closed(`Last recorded${why}`));
	}

	// The Code host has since said the pull request no longer conflicts, so nothing on its row waits for that
	conflictGone(): void {
		this.settleAll(
			this.parts.get('pull'),
			(i) => i.kind === 'conflict',
			() => 'Its pull request no longer conflicts with its base branch.'
		);
	}

	// What the Code host says stands in the way of the open pull request now, where nothing on its row says it already
	pullNow(pull: PageKnows['pull']): void {
		if (this.pullUrl === null) return;
		const add = (kind: Kind, words: string) => {
			const part = this.part('pull');
			if (!part.items.some((i) => i.kind === kind && leftOf(i) > 0))
				this.add(part, kind, () => words);
		};
		if (pull?.conflict === true) add('conflict', 'It conflicts with its base branch now.');
		if (pull?.red === true) add('pullChecks', 'Its Pull checks are red now.');
	}

	// What stopped this Build is told already
	private stopToldNow(): boolean {
		return [...this.parts.values()].some((p) =>
			p.items.some(
				(i) => i.nth === this.nth && leftOf(i) > 0 && (STOPS.includes(i.kind) || i.stuck === true)
			)
		);
	}

	// The Feature handed to a person. What the Tickets, the Review and the Tripwires told is not told again.
	private handed(e: Extract<LogbookEntry, { kind: 'handed' }>): void {
		const steps = stepsOf(e);
		const asks = (cause: Cause) => steps.some((s) => s.cause === cause);
		if (e.open !== undefined || asks('review')) {
			const open = e.open ?? (this.pass?.answered === false ? this.pass.issues : []);
			const part = this.at('review');
			part.ended = 'changes';
			if (open.length > 0) this.ask(open);
			else if (!part.items.some((i) => i.nth === this.nth && leftOf(i) > 0))
				this.hit(part, 'handed', this.now('Handed back', because(e.why)));
		}
		for (const step of steps) {
			if (step.cause !== 'tripwire') continue;
			// a Tripwire told by its own entry stays as it is
			for (const t of step.tripwires ?? []) this.tripwire(t.file);
		}
		if (asks('note')) this.add(this.part('pull'), 'note', this.now('Left a note to read'), 0);
		const pullOpen = (kind: Kind) =>
			this.parts.get('pull')?.items.some((i) => i.kind === kind && leftOf(i) > 0) === true;
		if (asks('conflict') && !pullOpen('conflict'))
			this.hit(this.at('pull'), 'conflict', this.now('The branch conflicts with the base'));
		if (asks('pullChecks') && !pullOpen('pullChecks'))
			this.hit(this.at('pull'), 'pullChecks', this.now('The Pull checks are red'));
		const told: readonly Cause[] = ['review', 'tripwire', 'note', 'conflict', 'pullChecks'];
		const rest = steps.find((s) => !told.includes(s.cause));
		if (rest === undefined || this.stopToldNow()) return;
		// the Feedback round that was thrown away says why the changes asked for still wait
		if (rest.cause === 'changes' && pullOpen('feedback')) return;
		// a Ticket still open from an earlier Build is why the Feature waits
		if ([...this.parts.values()].some((p) => p.kind === 'ticket' && this.waits(p))) return;
		const part =
			rest.ticket !== undefined
				? this.at(`ticket:${rest.ticket}`)
				: ON_THE_PULL.includes(rest.cause)
					? this.at('pull')
					: (this.current ?? this.at('start'));
		const say = this.now('Handed back', because(e.why));
		// a wait for another Feature to merge is no problem of this one
		if (rest.blocking !== undefined || e.blocking !== undefined) this.add(part, 'note', say, 0);
		else this.hit(part, 'handed', say);
	}

	private readonly waits = (p: Part) => p.items.some((i) => leftOf(i) > 0);

	// A Build ended, as the fold says it did (`FoldedBuild.state`).
	private close(at: number): void {
		const build = this.input.builds[at];
		if (build === undefined) return;
		if (this.nth !== at + 1) this.open(at + 1);
		if (build.state === 'building') return;
		// a Review a Pause or a Stop cut short came to nothing, whatever one of its axes said
		if (build.state === 'stopped' || build.state === 'paused') this.cutIn();
		this.reviewed(build);
		if (build.state === 'stopped') this.stopped();
		if (build.state === 'paused' && this.haltTold !== this.nth) {
			const part = this.cutIn();
			const words = this.finished(part) ? 'Paused after it' : 'Paused';
			this.add(part, 'note', this.now(words, because(build.reason)), 0);
		}
		if (build.unended) this.lost();
		if (build.kind !== 'build' && build.kind !== 'feedbackRound') return;
		const drafted = build.entries.some((e) => e.kind === 'pullOpened');
		const pull = this.parts.get('pull');
		if (drafted) {
			// what the new draft no longer shows is gone
			for (const i of pull?.items ?? []) {
				if (i.kind !== 'tripwire' || leftOf(i) === 0 || i.nth === this.nth) continue;
				i.solved = i.count;
				i.call = 'gone';
				i.nth = this.nth;
			}
			// a build that found the branch behind a base it cannot take in says so, so one that says nothing had no conflict
			if (build.kind === 'build') this.settlePull(['conflict']);
		}
		if (build.state !== 'draftOpened') return;
		this.settlePull(['conflict', 'pullChecks', 'feedback', ...STOPS]);
		this.goesOn();
	}

	// What an earlier Build left on the pull request, which this one got past
	private settlePull(kinds: readonly Kind[]): void {
		this.settleAll(
			this.parts.get('pull'),
			(i) => kinds.includes(i.kind) && i.nth !== this.nth,
			this.now('Settled')
		);
	}

	// A Passing fault another try got past, which only the ledger holds: a Session that failed on one, and a later one of the same work in the same Build. One no try got past stopped the build, and its fault says so.
	private passingFaults(): void {
		for (const [i, build] of this.input.builds.entries()) {
			const same = (a: Spent, b: Spent) =>
				a.step === b.step && a.ticket === b.ticket && a.axis === b.axis;
			const told = new Set<string>();
			for (const [at, line] of build.lines.entries()) {
				if (line.failure !== 'passing') continue;
				const next = build.lines.slice(at + 1).find((l) => same(l, line));
				if (next === undefined || next.failure === 'passing') continue;
				const nth = i + 1;
				const key =
					this.sessions.get(`${String(nth)} ${next.session}`) ??
					(line.ticket === null ? null : `ticket:${line.ticket}`);
				const part = key === null ? undefined : this.parts.get(key);
				if (part === undefined || told.has(key ?? '')) continue;
				told.add(key ?? '');
				const item: Item = {
					kind: 'passing',
					nth,
					says: [(inBuild) => `A passing fault${inBuild(nth)}, got past on another try.`],
					count: 1,
					solved: 1,
					rounds: 0
				};
				const before = part.items.findIndex((o) => (o.nth ?? 0) >= nth);
				part.items.splice(before < 0 ? part.items.length : before, 0, item);
			}
		}
	}

	// The pull request merged: nothing on the branch waits any more. A Ticket that is not built still is not.
	private merge(): void {
		for (const part of this.parts.values()) {
			if (part.kind === 'ticket' && !part.built) continue;
			const open = part.items.filter((i) => leftOf(i) > 0);
			const settled = open.reduce((n, i) => n + leftOf(i), 0);
			for (const [at, i] of open.entries())
				this.settle(
					i,
					at === open.length - 1
						? () => `The merge settled ${settled === 1 ? 'it' : 'them'}.`
						: undefined
				);
		}
		for (const ask of this.asks) ask.open = [];
	}

	get pullUrl(): string | null {
		return this.draft ?? this.input.builds.findLast((b) => b.pullUrl !== null)?.pullUrl ?? null;
	}
}

// A person's picks, in the order of their questions: each reply that starts with a Choice's letter, a Decision's after its number. A reply in a Review thread does not say which question it answers, so it is read only where one such question was open.
function picksIn(
	yours: readonly OpenIssue[],
	texts: readonly string[]
): { readonly issue: OpenIssue; readonly letter: string }[] {
	const threads = yours.filter((i) => i.decision === undefined);
	return yours.flatMap((issue) => {
		const { choices, decision } = issue;
		if (choices === undefined || (decision === undefined && threads.length > 1)) return [];
		for (const text of texts) {
			const [, number, rest = ''] = /^\s*(\d*)\s*([\s\S]*)$/.exec(text) ?? [];
			if (number !== (decision === undefined ? '' : String(decision))) continue;
			const pick = readPick(rest, choices);
			if (pick !== null) return [{ issue, letter: pick.letter }];
		}
		return [];
	});
}

// `Pull request #240`, by the number its address ends in
function pullName(url: string | null): string {
	const number = url === null ? undefined : /(\d+)\/?$/.exec(url)?.[1];
	return number === undefined ? 'Pull request' : `Pull request #${number}`;
}

// The Tripwires of one Build that came to the same end, in one sentence
function tripwiresTold(
	items: readonly Item[],
	merged: boolean
): { at: Item; told: Told; say: Say }[] {
	const groups = new Map<string, Item[]>();
	for (const i of items) {
		const key = `${String(i.nth)} ${i.call ?? ''} ${String(leftOf(i))}`;
		groups.set(key, [...(groups.get(key) ?? []), i]);
	}
	return [...groups.values()].flatMap((group) => {
		const [at] = group;
		if (at === undefined) return [];
		const one = group.length === 1;
		const files = group.slice(0, 3).map((i) => `\`${i.on ?? ''}\``);
		const names = one
			? files.join('')
			: listed([...files, ...(group.length > 3 ? [`${String(group.length - 3)} more`] : [])]);
		const word = one ? 'Tripwire' : 'Tripwires';
		const say: Say = (inBuild) => {
			const where = `${word} on ${names}`;
			switch (at.call) {
				case 'keep':
					return `${where}${inBuild(at.nth)}: you kept the ${one ? 'change' : 'changes'}.`;
				case 'undone':
					return `${where}: you had ${one ? 'it' : 'them'} undone${inBuild(at.nth)}.`;
				case 'gone':
					return `${where}, gone${inBuild(at.nth)}.`;
				case 'undo':
					return merged
						? `${where}${inBuild(at.nth)}, which the merge settled.`
						: `${where}${inBuild(at.nth)}: the next build undoes ${one ? 'it' : 'them'}, as you asked.`;
				case undefined:
					return merged
						? `${where}${inBuild(at.nth)}, which the merge settled.`
						: `${where}${inBuild(at.nth)}, waiting for your call.`;
			}
		};
		const left = group.reduce((n, i) => n + leftOf(i), 0);
		return [{ at, say, told: { text: '', left, solved: group.length - left } }];
	});
}

// What a row tells, with its Builds named: only where the Feature had more than one, and with the word Build once a row
function toldOf(part: Part, builds: number, merged: boolean): Told[] {
	let named = false;
	const inBuild: InBuild = (nth) => {
		if (nth === null || builds < 2) return '';
		const words = ` in the ${ordinal(nth)}${named ? '' : ' Build'}`;
		named = true;
		return words;
	};
	const tripwires = tripwiresTold(
		part.items.filter((i) => i.kind === 'tripwire'),
		merged
	);
	return part.items.flatMap((item): Told[] => {
		if (item.plain && builds < 2) return [];
		if (item.kind === 'tripwire')
			return tripwires
				.filter((t) => t.at === item)
				.map(({ say, told }) => ({ ...told, text: say(inBuild) }));
		return [
			{
				text: item.says.map((say) => say(inBuild)).join(' '),
				left: leftOf(item),
				solved: item.solved
			}
		];
	});
}

const STOP_SAID = {
	handed: { state: 'handed', said: 'Handed back' },
	fault: { state: 'failed', said: 'Stopped by a fault' },
	thrown: { state: 'failed', said: 'Thrown away' },
	failed: { state: 'failed', said: 'Failed' },
	lost: { state: 'failed', said: 'Not finished' }
} as const satisfies Partial<Record<Kind, { state: RowState; said: string }>>;

// How a part stands now, by what is still open on it and how it last ended
function standingOf(
	part: Part,
	o: {
		readonly last: FoldedBuild | undefined;
		readonly merged: boolean;
		readonly closed: boolean;
		readonly draft: boolean;
	}
): { readonly state: RowState; readonly said: string } {
	const open = part.items.filter((i) => leftOf(i) > 0);
	const stop = open.map((i) => i.kind).find((k): k is keyof typeof STOP_SAID => k in STOP_SAID);
	const has = (kind: Kind) => open.some((i) => i.kind === kind);
	switch (part.kind) {
		case 'ticket':
			if (part.built || part.listed)
				return open.length === 0
					? { state: 'done', said: 'Built' }
					: { state: 'failed', said: 'Built, its check red' };
			return stop === undefined
				? { state: 'neutral', said: 'Not built yet' }
				: stop === 'thrown'
					? { state: 'failed', said: 'Not built' }
					: STOP_SAID[stop];
		case 'step':
			if (stop !== undefined) return STOP_SAID[stop];
			if (has('unmet')) return { state: 'failed', said: 'Condition not met' };
			if (has('undone')) return { state: 'failed', said: 'Not done' };
			if (part.ended === 'unmet' || part.ended === 'undone')
				return {
					state: 'neutral',
					said: part.ended === 'unmet' ? 'Condition not met' : 'Not done'
				};
			return part.ended === null
				? { state: 'neutral', said: 'Not finished' }
				: { state: 'done', said: 'Done' };
		case 'review':
			if (stop !== undefined) return STOP_SAID[stop];
			if (has('asked'))
				return o.last?.state === 'handedBack'
					? STOP_SAID.handed
					: { state: 'neutral', said: 'Asked for changes' };
			if (part.ended === 'approved') return { state: 'done', said: 'Approved' };
			if (part.ended === 'changes')
				return part.items.some((i) => i.kind === 'asked' || i.kind === 'handed')
					? { state: 'done', said: 'Settled' }
					: { state: 'neutral', said: 'Asked for changes' };
			return part.ended === null
				? { state: 'neutral', said: 'Not finished' }
				: { state: 'neutral', said: 'Did not finish' };
		case 'pull':
			if (o.merged) return { state: 'done', said: 'Merged' };
			if (o.closed) return { state: 'neutral', said: 'Closed without merging' };
			if (!o.draft)
				return stop === undefined ? { state: 'neutral', said: 'No draft yet' } : STOP_SAID[stop];
			if (open.length === 0) return { state: 'done', said: 'Draft opened' };
			return {
				state: o.last?.state === 'handedBack' ? 'handed' : 'failed',
				said: 'Draft opened'
			};
		case 'preflight':
			if (stop !== undefined) return STOP_SAID[stop];
			return part.ended === 'done' || part.items.some((i) => i.kind !== 'note')
				? { state: 'done', said: 'Settled' }
				: { state: 'neutral', said: 'Gave no answer' };
		case 'start':
			if (stop !== undefined) return STOP_SAID[stop];
			return part.items.some((i) => i.kind !== 'note')
				? { state: 'done', said: 'Settled' }
				: { state: 'neutral', said: 'Not finished' };
	}
}

// The rows of a Feature built before the Logbook recorded decisions: each Ticket's and the Review's last Session, as the ledger has it
function ledgerRows(
	lines: readonly Spent[],
	known: ReadonlyMap<string, Part>,
	titleOf: SummaryInput['titleOf']
): StoryRow[] {
	const last = new Map<string, Spent>();
	for (const s of lines) {
		const key =
			s.ticket !== null ? `ticket:${s.ticket}` : s.step === 'review' ? 'review' : undefined;
		if (key !== undefined && !known.has(key)) last.set(key, s);
	}
	return [...last].map(([key, s]): StoryRow => {
		if (key === 'review') {
			const approved = s.outcome === 'approve';
			return {
				kind: 'review',
				key,
				name: 'Review',
				state: approved ? 'done' : 'neutral',
				said: approved
					? 'Approved'
					: s.outcome === 'changes'
						? 'Asked for changes'
						: `Last Session: ${s.outcome}`,
				told: []
			};
		}
		const id = key.slice('ticket:'.length);
		const title = titleOf?.(id);
		return {
			kind: 'ticket',
			key,
			name: `Ticket ${idText(id)}`,
			...(title === undefined || title === '' ? {} : { title }),
			state: s.built ? 'done' : 'neutral',
			said: s.built ? 'Built' : `Last Session: ${s.outcome}`,
			told: []
		};
	});
}

// Whether the last build took in every Ticket, so those it names are all there are: it ended with its draft and nothing cut it short, or handed the Feature back over the finished work alone
function sawEveryTicket(builds: readonly FoldedBuild[]): boolean {
	const last = builds.findLast((b) => b.kind === 'build' || b.kind === 'feedbackRound');
	if (last === undefined || last.entries.some((e) => e.kind === 'paused')) return false;
	if (last.state === 'draftOpened') return true;
	return (
		last.state === 'handedBack' &&
		last.entries.some((e) => e.kind === 'pullOpened') &&
		(last.handBackSteps ?? []).length > 0 &&
		(last.handBackSteps ?? []).every((s) => ALL_BUILT.includes(s.cause))
	);
}

const ORDER = [
	'start',
	'preflight',
	'ticket',
	'step',
	'review',
	'pull'
] as const satisfies readonly StoryRow['kind'][];

// The part the build in flight works in, by its step and Ticket. `before` is the part it last logged, which a Step with no name or a check on no unbuilt Ticket belongs to.
function inFlight(doing: Building, parts: ReadonlyMap<string, Part>, before: string): string {
	switch (doing.step) {
		case 'setup':
		case 'preflight':
			return doing.step;
		case 'review':
		case 'reviewRound':
			return 'review';
		case 'pullChecks':
		case 'conflicts':
		case 'feedback':
			return 'pull';
		case 'step':
			return doing.stepName === undefined ? before : `step:${doing.stepName}`;
		default: {
			const key = doing.ticket === null ? null : `ticket:${doing.ticket}`;
			return key === null || parts.get(key)?.built === true ? before : key;
		}
	}
}

const RUNNING: Partial<Record<Building['step'], string>> = {
	review: 'Reviewing now',
	reviewRound: 'Review round running',
	pullChecks: 'Pull-check fix running',
	conflicts: 'Conflict fix running',
	feedback: 'Feedback round running'
};

type Steps = WorkflowShown['steps'];

// A Workflow's Steps by name, in the order a build runs them: those after each Ticket first
const inRunOrder = (steps: Steps = []): string[] =>
	[
		...steps.filter((s) => s.point === 'afterEachTicket'),
		...steps.filter((s) => s.point === 'afterAllTickets')
	].map((s) => s.name);

// The parts a build runs after its Tickets, as far as it recorded them: its Workflow's Steps, the Review where it makes one, and the pull request where no draft is open
function partsAfterTickets(build: FoldedBuild, steps: readonly string[], draft: boolean): string[] {
	const started = startOf(build);
	return [
		...steps.map((name) => `step:${name}`),
		...(started?.reviewFixRounds === undefined ? [] : ['review']),
		...(!draft && started !== undefined ? ['pull'] : [])
	];
}

// What cut a Feature's last Build short, where a stop, a Pause or a lost run did
type Ending = 'stopped' | 'paused' | 'stranded';

function endingOf(input: SummaryInput, last: FoldedBuild | undefined): Ending | null {
	if (input.merged === true || last === undefined || last.state === 'building') return null;
	const lost = last.state === 'handedBack' && last.cause === 'stranded';
	if (input.page?.stranded !== undefined || lost) return 'stranded';
	return last.state === 'stopped' || last.state === 'paused' ? last.state : null;
}

const ENDED = {
	stopped: { state: 'handed', said: 'Stopped' },
	paused: { state: 'neutral', said: 'Paused' },
	stranded: { state: 'handed', said: 'Stranded' }
} as const satisfies Record<Ending, { state: RowState; said: string }>;

// Where a part is, in words that follow how the Feature stands: `at Ticket #2`, `after the Review`; undefined for the build's start, which is no place to name
function whereOf(part: Part, finished: boolean): string | undefined {
	const names = {
		ticket: part.name,
		step: `the ${part.name}`,
		review: 'the Review',
		pull: 'the pull request',
		preflight: 'the Preflight',
		start: part.key === 'setup' ? 'the setup' : undefined
	};
	const name = names[part.kind];
	return name === undefined ? undefined : `${finished ? 'after' : 'at'} ${name}`;
}

/** The summary of one Feature: how it stands and the person's next move, its figures, and its story as rows in the order of the work. */
export function featureSummary(input: SummaryInput): FeatureSummary {
	const { builds, entries, lines, titleOf } = input;
	const merged = input.merged === true;
	const telling = new Telling(input);
	telling.tell();
	const last = standingBuild(builds);
	if (!merged && last !== undefined && last.state !== 'building') telling.pullNow(input.page?.pull);
	if (!merged) telling.answersNow(input.page?.settled?.picked);
	if (!merged && input.page?.conflictGone === true) telling.conflictGone();
	const { parts, pullUrl, current, reached } = telling;
	const draft = pullUrl !== null;
	// a build in flight opens it again, or another in its place
	const closed = last?.state !== 'building' && input.page?.pull?.closed === true;
	const live = last?.state === 'building' ? input.live : undefined;
	const unreadable = (input.unreadable ?? 0) > 0;
	// the Sessions that ran before the Logbook recorded anything, which it can say nothing of
	const from = Date.parse(entries[0]?.at ?? '');
	const early = lines.filter(
		(s) => (s.ticket !== null || s.step === 'review') && (entries.length === 0 || s.at < from)
	);
	const before = new Set(early.map((s) => s.ticket));
	const inLedger = new Set<string>(
		lines.map((s) => (s.ticket === null ? s.step : `ticket:${s.ticket}`))
	);
	// a part nothing tells of yet, unless the ledger has a row of its own for it
	const unreached = new Set<string>();
	const expect = (key: string) => {
		if (parts.has(key) || inLedger.has(key)) return;
		telling.part(key);
		unreached.add(key);
	};

	// the parts the build in flight will run, and the one it works in
	const stepNames = inRunOrder(live?.workflow?.steps);
	const ahead = new Set<string>();
	let working: string | undefined;
	if (live !== undefined && last !== undefined) {
		for (const t of live.tickets ?? []) {
			const key = `ticket:${t.id}`;
			if (t.state !== 'built') ahead.add(key);
			else if (!parts.has(key) && !inLedger.has(key)) telling.part(key).listed = true;
		}
		for (const key of partsAfterTickets(last, stepNames, draft)) ahead.add(key);
		for (const key of ahead) expect(key);
		const logged =
			telling.lastWorked() ?? current?.key ?? (last.kind === 'build' ? 'start' : 'pull');
		working = inFlight(live, parts, logged);
		// the setup and the Preflight get a row only when they went wrong, so one in flight makes none
		if (/^(ticket:|step:|review$|pull$)/.test(working)) telling.part(working);
	}

	// where a stop, a Pause or a lost run ended it, and what it never got to
	const ending = endingOf(input, last);
	const finished = current !== null && telling.finished(current);
	const partial = unreadable
		? 'unreadable'
		: early.length > 0 || (entries.length === 0 && lines.length > 0)
			? 'unrecorded'
			: undefined;
	// a build that opened its draft got to everything, and a gap in the record may hide that a part was reached
	const short = ending !== null && partial === undefined && last?.state !== 'draftOpened';
	if (short && last !== undefined) {
		const steps = inRunOrder(startOf(last)?.steps);
		for (const key of partsAfterTickets(last, steps, draft)) expect(key);
	}

	const standing = (part: Part): Pick<StoryRow, 'state' | 'said' | 'since'> => {
		const stands = standingOf(part, { last, merged, closed, draft });
		const built = part.kind === 'ticket' && (part.built || part.listed === true);
		if (live !== undefined && part.key === working && !built)
			return {
				state: 'live',
				said: part.kind === 'ticket' ? 'Building now' : (RUNNING[live.step] ?? 'Running now'),
				since: part.kind === 'ticket' ? (part.started ?? live.startedAt) : live.startedAt
			};
		// what an earlier Build left unfinished, which this one has not got to
		const waits = ahead.has(part.key) && !reached.has(part.key);
		if (waits && !built && (unreached.has(part.key) || stands.state !== 'done')) {
			if (part.kind === 'pull' && !draft) return { state: 'neutral', said: 'No draft yet' };
			// one an earlier Build worked on was started, so it says "again"
			const untouched = part.items.length === 0 && part.started === undefined;
			return { state: 'neutral', said: untouched ? 'Not started' : 'Not started again yet' };
		}
		if (ending === null) return stands;
		if (unreached.has(part.key)) return { state: 'neutral', said: 'Not reached' };
		return part === current && !finished ? ENDED[ending] : stands;
	};
	const rowOf = (part: Part): StoryRow => {
		const title =
			part.title ??
			(part.kind === 'ticket'
				? (titleOf?.(part.id) ?? live?.tickets?.find((t) => t.id === part.id)?.title)
				: undefined);
		const told = toldOf(part, builds.length, merged);
		// a run lost with nothing recorded of it says so where the work stood
		const recorded = part.items.some(
			(i) => i.nth === builds.length && (i.kind === 'lost' || i.kind === 'handed')
		);
		if (ending === 'stranded' && part === current && !recorded)
			told.push({ text: 'A run took it and ended without an outcome.', left: 0, solved: 0 });
		const stands = standing(part);
		return {
			kind: part.kind,
			key: part.key,
			name: part.kind === 'pull' ? pullName(pullUrl) : part.name,
			...(title === undefined || title === '' ? {} : { title }),
			...(part.kind === 'pull' && pullUrl !== null ? { url: pullUrl } : {}),
			...stands,
			told: unrepeated(told, stands.said)
		};
	};
	// a Ticket is smooth when its commit is on the branch and the Logbook tells no problem of it, which neither a ledger alone can say, nor a Logbook with lines nobody can read
	const smooth: StoryRow[] = [];
	const told: StoryRow[] = [];
	for (const part of parts.values()) {
		const row = rowOf(part);
		const clean = part.built && row.told.length === 0 && !unreadable && !before.has(part.id);
		if (part.kind === 'ticket' && clean) smooth.push(row);
		else told.push(row);
	}
	const older = ledgerRows(lines, parts, titleOf);
	const folded: (StoryRow | SmoothRow)[] =
		smooth.length > 1 ? [{ kind: 'smooth', tickets: smooth }] : [];
	const singles = smooth.length > 1 ? [...older, ...told] : [...older, ...smooth, ...told];
	// one smooth Ticket keeps its place among the others
	const placed = [...parts.values()].map((p) => (p.kind === 'ticket' ? p.name : ''));
	const place = (r: StoryRow) => {
		if (r.kind === 'ticket') return placed.indexOf(r.name);
		return r.kind === 'step' ? stepNames.map(stepRowName).indexOf(r.name) : 0;
	};
	const all = [...singles, ...smooth.filter(() => smooth.length > 1)];
	const tickets = all.filter((r) => r.kind === 'ticket');
	// the Tickets a build cut short never started, which only their number is known of
	const others = short && last?.kind === 'build' ? (input.tickets ?? 0) - tickets.length : 0;
	const rest: StoryRow[] =
		others > 0
			? [
					{
						kind: 'ticket',
						name: `${String(others)} other Ticket${others === 1 ? '' : 's'}`,
						state: 'neutral',
						said: 'Not reached',
						told: []
					}
				]
			: [];
	const rows = ORDER.flatMap((kind): (StoryRow | SmoothRow)[] => [
		...(kind === 'ticket' ? folded : []),
		...singles.filter((r) => r.kind === kind).sort((a, b) => place(a) - place(b)),
		...(kind === 'ticket' ? rest : [])
	]);
	const sum = (of: (t: Told) => number) =>
		all.reduce((n, r) => n + r.told.reduce((m, t) => m + of(t), 0), 0);
	const timed = lines.flatMap((s) => (s.durationMs === undefined ? [] : [s.durationMs]));
	const figures: Figures = {
		built: tickets.filter((r) => r.said.startsWith('Built')).length,
		of:
			input.tickets !== undefined || live?.tickets !== undefined || sawEveryTicket(builds)
				? Math.max(tickets.length, input.tickets ?? 0)
				: null,
		left: sum((t) => t.left),
		solved: sum((t) => t.solved),
		costUsd: lines.length === 0 ? null : lines.reduce((n, s) => n + s.costUsd, 0),
		ms: timed.length === 0 ? null : timed.reduce((n, ms) => n + ms, 0),
		builds: builds.length,
		soFar: last?.state === 'building',
		...(partial === undefined ? {} : { partial })
	};
	const where = ending === null || current === null ? undefined : whereOf(current, finished);
	const status = statusOf({
		builds,
		figures,
		rows,
		pullUrl,
		merged,
		page: input.page ?? {},
		where
	});
	return { status, figures, rows };
}
