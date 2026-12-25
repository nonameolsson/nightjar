// The summary of a whole Feature, across every Build: how it stands (src/feature-status.ts), its figures and its story, one row for each Ticket, each Workflow Step that ran, the Review and the pull request, with what went wrong on the way and whether it was settled. Worked out on reading from the Builds the one fold gives (docs/adr/0030) and the Logbook entries and ledger lines behind them: it reads no file, draws nothing, and takes how a Build ended from the fold alone. The Logbook page's Summary tab draws it (src/ui-logbook-summary.ts).
import type { FoldedBuild } from './builds.js';
import { stepsOf, type Cause } from './cause.js';
import { because, statusOf, type FeatureStatus, type PageKnows } from './feature-status.js';
import type { Spent } from './ledger.js';
import type { LogbookEntry } from './logbook.js';
import { readPick } from './review-threads.js';
import { STOPPED_BY_A_PERSON } from './standing.js';
import type { OpenIssue } from './status-shape.js';
import type { ItemId } from './tracker.js';
import { idText, ordinal } from './view-text.js';

// One thing that happened on a row, in a sentence or two, and the problems it tells: `left` ones nothing has settled, and `solved` ones. Both are 0 for a thing that is no problem, as a draft opened.
export interface Told {
	readonly text: string;
	readonly left: number;
	readonly solved: number;
}

// How a row stands, each the mark of the same name on the Logbook's map: `handed` waits on a person.
export type RowState = 'done' | 'handed' | 'failed' | 'neutral';

export interface StoryRow {
	readonly kind: 'start' | 'preflight' | 'ticket' | 'step' | 'review' | 'pull';
	readonly name: string;
	// a Ticket's title, as the Logbook recorded it, else as the page knows it; left out where neither does
	readonly title?: string;
	// the pull request's address
	readonly url?: string;
	readonly state: RowState;
	// how it stands, in a few words
	readonly said: string;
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
	readonly costUsd: number;
	// how long its Sessions ran; null where no ledger line says
	readonly ms: number | null;
	readonly builds: number;
	// a Build is going on, so none of these is final
	readonly soFar: boolean;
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
	readonly kind: StoryRow['kind'];
	readonly name: string;
	readonly id: string;
	title?: string;
	items: Item[];
	// a Ticket's commit is on the branch
	built: boolean;
	// how the part last ended, where an entry said: a Step's verdict, a Review's outcome
	ended: 'done' | 'unmet' | 'undone' | 'approved' | 'changes' | 'unfinished' | null;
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
	readonly issues: readonly OpenIssue[];
	open: OpenIssue[];
	readonly picks: string[];
	answered: boolean;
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
			return (inBuild) => `The ${name} paused${inBuild(nth)}${why}.`;
		case 'stopped':
			return (inBuild) => `A person stopped the ${name}${inBuild(nth)}.`;
		case 'diverged':
			return (inBuild) => `The ${name} was set aside${inBuild(nth)}${why}.`;
		case 'faulted':
			return (inBuild) => `The ${name} could not push${inBuild(nth)}${why}.`;
		default:
			return (inBuild) => `The ${name} gave up${inBuild(nth)}${why}.`;
	}
}

// The Causes of a hand-back that are about the branch or its pull request, whatever the build did last
const ON_THE_PULL: readonly Cause[] = ['changes', 'secretFound'];

// The Causes of a hand-back that asks something with every Ticket built
const ALL_BUILT: readonly Cause[] = ['review', 'tripwire', 'note', 'changes'];

// Reads the entries in order and keeps, for each part, what went wrong and what settled it. The Builds' ends are the fold's (`close`).
class Telling {
	readonly parts = new Map<string, Part>();
	private nth: number | null = null;
	// the part the Build worked on last
	private current: Part | null = null;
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
	// the last Build a person's stop is told of
	private stopTold: number | null | undefined;

	constructor(private readonly input: SummaryInput) {}

	tell(): void {
		const { builds, entries } = this.input;
		const owner = new Map<LogbookEntry, number>();
		for (const [i, b] of builds.entries()) {
			for (const e of b.entries) owner.set(e, i + 1);
			this.sessionsOf(b, i + 1);
		}
		let closed = 0;
		for (const e of entries) {
			const nth = owner.get(e);
			// an entry no Build holds comes after the one before it, as the hand-back a Pull-check fix that gave up writes
			if (nth !== undefined && nth !== this.nth) {
				while (closed < nth - 1) this.close(closed++);
				this.open(nth);
			}
			this.read(e);
		}
		while (closed < builds.length) this.close(closed++);
		this.passingFaults();
		if (this.input.merged === true) this.merge();
	}

	private open(nth: number): void {
		this.nth = nth;
		this.current = null;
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
		}
		for (const e of b.entries) {
			if (e.kind === 'stepVerdict' || e.kind === 'stepRound') put(e.session, `step:${e.step}`);
			if (e.kind === 'review' || e.kind === 'reviewRound') put(e.session, 'review');
			if (e.kind === 'pullFix' || e.kind === 'conflictFix' || e.kind === 'feedbackRound')
				put(e.session, 'pull');
		}
	}

	private part(key: string): Part {
		const had = this.parts.get(key);
		if (had !== undefined) return had;
		const at = key.indexOf(':');
		const id = at < 0 ? '' : key.slice(at + 1);
		const base = { id, items: [], built: false, ended: null };
		let part: Part;
		if (key.startsWith('ticket:'))
			part = { ...base, kind: 'ticket', name: `Ticket ${idText(id)}`, items: [] };
		else if (key.startsWith('step:')) part = { ...base, kind: 'step', name: id, items: [] };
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
		return this.current;
	}

	// The part a check or thrown-away work belongs to: the Step whose Session it names, its Ticket, else the part its Session or the Build worked on
	private placeOf(e: LogbookEntry): Part {
		const own =
			e.session === undefined
				? undefined
				: this.sessions.get(`${String(this.nth ?? 0)} ${e.session}`);
		if (own?.startsWith('step:')) return this.at(own);
		if (e.ticket !== undefined) return this.at(`ticket:${e.ticket}`);
		if (own !== undefined) return this.at(own);
		return this.current ?? this.at('start');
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
		return (inBuild) => `${words}${inBuild(nth)}${end}.`;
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
				this.stopped();
				return;
			case 'stranded':
				this.lost();
				return;
			default:
				return;
		}
	}

	private preflight(e: Extract<LogbookEntry, { kind: 'preflight' }>): void {
		if (e.answer === 'buildable') {
			this.settleAll(this.parts.get('preflight'), () => true, this.now('Passed'));
			return;
		}
		const part = this.at('preflight');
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
				return;
			}
		}
	}

	// The Go that began this Build was given after the one before it ended: neither a retry the run made by itself nor the Go a Pause puts back
	private goGiven(): boolean {
		const { nth } = this;
		if (nth === null) return false;
		const before = this.input.builds[nth - 2];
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
		const stopped = (i: Item) => STOPS.includes(i.kind) || i.stuck === true;
		if (e.verdict === 'undone') {
			part.items = part.items.filter((i) => !this.redNow(i));
			this.hit(part, 'undone', this.now(this.after(e, 'Not done', 'not done'), because(e.why)), on);
			return;
		}
		this.settleAll(part, (i) => i.kind === 'red' && !i.stuck);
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
				const you =
					picks.length > 0
						? `, and you picked ${listed(picks)}`
						: ask.answered
							? ', and you answered'
							: '';
				return `${did}${inBuild(nth)}${you}.`;
			},
			issues.length
		);
		const ask: Ask = { item, issues, open: [...issues], picks, answered: false };
		this.asks.push(ask);
	}

	private pullOpened(url: string, created: boolean): void {
		const part = this.at('pull');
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
			this.now(`A Feedback round answered ${count(e.answered.length, 'comment')}`),
			0
		);
		const texts = (e.feedback ?? []).map((f) => f.text);
		for (const ask of this.asks) {
			const yours = ask.open.filter((i) => i.fix === 'person');
			if (yours.length === 0) continue;
			ask.answered = true;
			ask.picks.push(...picksIn(yours, texts));
			this.answer(ask, yours);
		}
	}

	private fix(e: FixEntry): void {
		const part = this.at('pull');
		const { nth } = this;
		const kind = e.kind === 'pullFix' ? 'pullChecks' : 'conflict';
		if (e.end !== 'pushed') {
			part.items = part.items.filter((i) => !this.redNow(i));
			this.hit(part, kind, fixStop(FIX_NAME[kind], e, nth));
			return;
		}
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
			if (where === 'setup') return 'setup';
			if (where === 'preflight') return 'preflight';
			if (where === 'review' || where === 'reviewRound') return 'review';
			if (where === 'feedback' || where === 'pull') return 'pull';
			return null;
		};
		const own = key();
		const part = own === null ? this.placeOf(e) : this.at(own);
		this.hit(part, 'fault', this.now('Stopped by a fault', because(e.why)));
	}

	private stopped(): void {
		// said once a Build, by its entry or by how the fold ended it
		if (this.stopToldNow() || this.stopTold === this.nth) return;
		this.stopTold = this.nth;
		const part = this.current ?? this.at('start');
		const say = this.now('A person stopped it');
		// a red check it cut short goes on in that check's sentences, so what a later Build made of it comes after
		const red = part.items.find(this.redNow);
		if (red === undefined) this.add(part, 'note', say, 0);
		else red.says.push(say);
	}

	private lost(): void {
		this.hit(
			this.current ?? this.at('start'),
			'lost',
			this.now('The run ended here without an outcome')
		);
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
		this.reviewed(build);
		if (build.state === 'stopped') this.stopped();
		if (build.state === 'paused')
			this.add(
				this.current ?? this.at('start'),
				'note',
				this.now('Paused', because(build.reason ?? '')),
				0
			);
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
function picksIn(yours: readonly OpenIssue[], texts: readonly string[]): string[] {
	const threads = yours.filter((i) => i.decision === undefined);
	return yours.flatMap((issue) => {
		const { choices, decision } = issue;
		if (choices === undefined || (decision === undefined && threads.length > 1)) return [];
		for (const text of texts) {
			const [, number, rest = ''] = /^\s*(\d*)\s*([\s\S]*)$/.exec(text) ?? [];
			if (number !== (decision === undefined ? '' : String(decision))) continue;
			const pick = readPick(rest, choices);
			if (pick !== null) return [pick.letter];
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
	o: { readonly last: FoldedBuild | undefined; readonly merged: boolean; readonly draft: boolean }
): { readonly state: RowState; readonly said: string } {
	const open = part.items.filter((i) => leftOf(i) > 0);
	const stop = open.map((i) => i.kind).find((k): k is keyof typeof STOP_SAID => k in STOP_SAID);
	const has = (kind: Kind) => open.some((i) => i.kind === kind);
	switch (part.kind) {
		case 'ticket':
			if (part.built)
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
			if (!o.draft)
				return stop === undefined ? { state: 'neutral', said: 'No draft yet' } : STOP_SAID[stop];
			if (open.length === 0) return { state: 'done', said: 'Draft opened' };
			return {
				state: o.last?.state === 'handedBack' ? 'handed' : 'failed',
				said: 'Draft opened'
			};
		case 'preflight':
			if (stop !== undefined) return STOP_SAID[stop];
			return part.items.some((i) => i.kind !== 'note')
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

/** The summary of one Feature: how it stands and the person's next move, its figures, and its story as rows in the order of the work. */
export function featureSummary(input: SummaryInput): FeatureSummary {
	const { builds, lines, titleOf } = input;
	const merged = input.merged === true;
	const telling = new Telling(input);
	telling.tell();
	const { parts, pullUrl } = telling;
	const last = builds.at(-1);
	const rowOf = (part: Part): StoryRow => {
		const title = part.title ?? (part.kind === 'ticket' ? titleOf?.(part.id) : undefined);
		const told = toldOf(part, builds.length, merged);
		return {
			kind: part.kind,
			name: part.kind === 'pull' ? pullName(pullUrl) : part.name,
			...(title === undefined || title === '' ? {} : { title }),
			...(part.kind === 'pull' && pullUrl !== null ? { url: pullUrl } : {}),
			...standingOf(part, { last, merged, draft: pullUrl !== null }),
			told
		};
	};
	// a Ticket is smooth when its commit is on the branch and the Logbook tells no problem of it, which a ledger alone cannot say
	const smooth: StoryRow[] = [];
	const told: StoryRow[] = [];
	for (const part of parts.values()) {
		const row = rowOf(part);
		if (part.kind === 'ticket' && part.built && row.told.length === 0) smooth.push(row);
		else told.push(row);
	}
	const older = ledgerRows(lines, parts, titleOf);
	const folded: (StoryRow | SmoothRow)[] =
		smooth.length > 1 ? [{ kind: 'smooth', tickets: smooth }] : [];
	const singles = smooth.length > 1 ? [...older, ...told] : [...older, ...smooth, ...told];
	// one smooth Ticket keeps its place among the others
	const placed = [...parts.values()].map((p) => (p.kind === 'ticket' ? p.name : ''));
	const place = (r: StoryRow) => (r.kind === 'ticket' ? placed.indexOf(r.name) : 0);
	const rows = ORDER.flatMap((kind): (StoryRow | SmoothRow)[] => [
		...(kind === 'ticket' ? folded : []),
		...singles.filter((r) => r.kind === kind).sort((a, b) => place(a) - place(b))
	]);
	const all = [...singles, ...smooth.filter(() => smooth.length > 1)];
	const tickets = all.filter((r) => r.kind === 'ticket');
	const sum = (of: (t: Told) => number) =>
		all.reduce((n, r) => n + r.told.reduce((m, t) => m + of(t), 0), 0);
	const timed = lines.flatMap((s) => (s.durationMs === undefined ? [] : [s.durationMs]));
	const figures: Figures = {
		built: tickets.filter((r) => r.said.startsWith('Built')).length,
		of:
			input.tickets !== undefined || sawEveryTicket(builds)
				? Math.max(tickets.length, input.tickets ?? 0)
				: null,
		left: sum((t) => t.left),
		solved: sum((t) => t.solved),
		costUsd: lines.reduce((n, s) => n + s.costUsd, 0),
		ms: timed.length === 0 ? null : timed.reduce((n, ms) => n + ms, 0),
		builds: builds.length,
		soFar: last?.state === 'building'
	};
	const status = statusOf({ builds, figures, rows, pullUrl, merged, page: input.page ?? {} });
	return { status, figures, rows };
}
