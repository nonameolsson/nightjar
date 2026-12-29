// How a whole Feature stands and what the person does next: the summary's own answer (src/feature-summary.ts), so the Logbook page's status box and the rows of its Summary never disagree. A headline, one sentence that says why, the first move still open and what comes after it, and how many steps wait in the To settle tab. It takes how the last Build ended from the one fold (docs/adr/0030), and what only a page knows (the Go, the picks and calls made since, the draft as the Code host has it) from the page. It reads no file and draws nothing; `src/ui-logbook-status.ts` draws it.
import type { FoldedBuild } from './builds.js';
import { causeMove, causeWords, type Cause, type HandBackStep } from './cause.js';
import type { Figures, SmoothRow, StoryRow } from './feature-summary.js';
import type { LogbookEntry } from './logbook.js';
import { handedForReview } from './review-choices.js';
import { STOPPED_BY_A_PERSON } from './standing.js';
import type { OpenIssue, ReviewRounds } from './status-shape.js';
import {
	atFeedbackLimit,
	isPicked,
	picksAreEnough,
	stepsHolding,
	stepStands,
	type Settled
} from './step-state.js';
import { personsOf, stepFiles, stepName, stepWhy } from './step-words.js';
import { idText, ordinal } from './view-text.js';

// The person's next move, as the box's one button: open the To settle tab (`below` in its place while that tab is open), give the Go (`alone` where giving it is all that is left to do, not a fix first), open the pull request, settle its merge conflict on the Code host, go to the Tracker, to answer there or to change what it holds, read in Entries what failed, or start Nightjar, which is off with the Go on
export type Move =
	| { readonly kind: 'settle'; readonly words: string; readonly below: string }
	| { readonly kind: 'giveGo'; readonly alone: boolean }
	| { readonly kind: 'pull'; readonly words: string; readonly url: string }
	| { readonly kind: 'conflict'; readonly url: string }
	| { readonly kind: 'answer' | 'tracker' | 'failed' | 'start' };

export interface FeatureStatus {
	// each the mark of the same name on the Logbook's map
	readonly mark: 'done' | 'live' | 'handed' | 'failed' | 'neutral';
	// how it stands, in a few words
	readonly headline: string;
	// why, in one sentence, with `code spans`
	readonly why: string;
	readonly move: Move | null;
	// what comes after the move, or that nothing waits on the person
	readonly after: string;
	// the steps still open before the Go, which the To settle tab holds: 0 where it has nothing to hold
	readonly toSettle: number;
	// the answers those steps still need, which the tab's label counts: each question, and each guarded file with no call. A step that asks neither, as a note to read, adds none.
	readonly answers: number;
	// what became of the steps, for a person whose To settle tab emptied under them
	readonly settled: string;
	// what stands in the way of the open pull request, whose chip leads the sentence
	readonly fact?: 'conflict' | 'red' | 'changes';
	// what folds under the move of a hand-back for its Review: the Open issues a Session can fix, alone or with the other ways to finish it
	readonly folds?: 'issues' | 'ways';
	// the Go drawn outlined after the move, where the move is only to read what the person fixes before it
	readonly thenGo?: true;
	// the branch that holds the work a failed check stopped, for the person to copy
	readonly workOn?: string;
	// a merge conflict that is the person's comes after the steps of To settle and before the Go, so that tab lists it too
	readonly thenConflict?: true;
	// which Build is going on, where the Feature has had several: the sentence's end where the page shows the step it is on
	readonly place?: string;
}

// What a page knows of the Feature beyond its Logbook. All of it may be left out: the status then says what was recorded.
export interface PageKnows {
	// the sentence of a Stranded Feature, as its Board card says it
	readonly stranded?: string | undefined;
	// the Go: the page offers it, links to where it is given, or it is on already; left out where it can be given nowhere now
	readonly go?: 'offered' | 'elsewhere' | 'on' | undefined;
	// a `--watch` run is on
	readonly watching?: boolean | undefined;
	// no run is on, so a Go is taken only once the person starts Nightjar; left out while one is on, and where the page cannot tell
	readonly halted?: 'off' | 'stopped' | undefined;
	// where the Board has the Feature, which is all that is known of one with no Build recorded here
	readonly stands?:
		| { readonly at: 'shelf' }
		| { readonly at: 'queue'; readonly place?: number | undefined }
		| { readonly at: 'waiting'; readonly why: string; readonly cause: Cause }
		| undefined;
	// the Feature waits on the person on the Tracker, which the page can link to
	readonly asks?: boolean | undefined;
	// what the person did on the last hand-back's steps
	readonly settled?: Settled | undefined;
	// the last Build was handed back for a merge conflict, and the Code host has since said the pull request no longer has it
	readonly conflictGone?: boolean | undefined;
	// the pull request, as the Code host was last read; left out while the page has not read its state
	readonly pull?:
		| {
				// it closed without merging
				readonly closed?: boolean | undefined;
				readonly published?: boolean | undefined;
				readonly conflict?: boolean | undefined;
				// a Conflict fix takes that conflict once the Feature waits on nobody, so it is not the person's
				readonly fixesConflict?: boolean | undefined;
				readonly red?: boolean | undefined;
				readonly changes?: boolean | undefined;
		  }
		| undefined;
}

export interface StatusInput {
	readonly builds: readonly FoldedBuild[];
	readonly figures: Figures;
	readonly rows: readonly (StoryRow | SmoothRow)[];
	readonly pullUrl: string | null;
	readonly merged: boolean;
	readonly page: PageKnows;
	// where a stop, a Pause or a lost run ended the last Build, as `at Ticket #2`; left out where no part of it is known
	readonly where?: string | undefined;
}

const REASON = 200;

// A recorded reason, to stand after a colon: one line, with no stop of its own, cut where it is long, as Entries holds it whole
export function because(why: string | null | undefined): string {
	const said = (why ?? '')
		.replace(/\s+/g, ' ')
		.trim()
		.replace(/[\s.]+$/, '');
	if (said === '') return '';
	if (said.length <= REASON) return `: ${said}`;
	const cut = said.slice(0, REASON).trimEnd();
	// a cut inside a code span leaves a backtick with no other
	return `: ${cut.split('`').length % 2 === 0 ? cut.replace(/`(?=[^`]*$)/, '') : cut}…`;
}

// A sentence with its closing stop: one that ends on a question or a cut has its own
export const closed = (sentence: string) => (/[?!…]$/.test(sentence) ? sentence : `${sentence}.`);

const count = (n: number, one: string) => `${String(n)} ${one}${n === 1 ? '' : 's'}`;

const lower = (words: string) => words.charAt(0).toLowerCase() + words.slice(1);

const NOTHING = 'Nothing waits on you.';

const ON = 'The Go is on: the next run builds it again.';

const TAB_EMPTY = {
	building: 'A build took the Feature, so nothing here waits on you now.',
	merged: 'The pull request merged, so nothing here waits on you now.',
	on: 'The Go is on, so nothing here waits on you now.',
	settled: 'Everything here is settled. The box at the top of the page says what comes next.'
} as const;

// What is left where the Go is on: nothing, or to start Nightjar, which is off
function onNext(page: PageKnows): Pick<FeatureStatus, 'move' | 'after'> {
	if (page.halted === undefined) return { move: null, after: NOTHING };
	return {
		move: { kind: 'start' },
		after:
			page.halted === 'off'
				? 'Nightjar is off, so it builds this only once you start it.'
				: 'Nightjar stopped, so it builds this only once you start it again.'
	};
}

// The Go as the person's next move, with what to say after it, or, where it is on already or can be given nowhere, no move
function goNext(
	page: PageKnows,
	after: string,
	alone = true
): Pick<FeatureStatus, 'move' | 'after'> {
	if (page.go === 'on') {
		const next = onNext(page);
		return { ...next, after: `${ON} ${next.after}` };
	}
	if (page.go === undefined) return { move: null, after };
	return { move: { kind: 'giveGo', alone }, after };
}

// What follows a stop or a Pause, which names no act where the Go can be given nowhere now
const goOnWords = (page: PageKnows) =>
	page.go === undefined
		? 'The Go cannot be given from here now.'
		: 'Give the Go when you want it to go on.';

// The words for where a fault stopped a Build, after "Failed: "
function failedAt(e: LogbookEntry | undefined): string {
	if (e?.kind === 'setup') return ': its setup did not run';
	if (e?.kind !== 'fault' || e.where === undefined) return '';
	const { where } = e;
	switch (where.kind) {
		case 'setup':
			return ': its setup did not run';
		case 'preflight':
			return ': its Preflight did not finish';
		case 'ticket':
			return `: Ticket ${idText(where.ticket)} could not be built`;
		case 'step':
			return where.ticket === null
				? ': a Step of its Workflow did not finish'
				: `: a Step after Ticket ${idText(where.ticket)} did not finish`;
		case 'review':
		case 'reviewRound':
			return ': its Review did not finish';
		case 'feedback':
			return ': a Feedback round did not finish';
		case 'pull':
			return ': its pull request could not be updated';
		case 'pullFix':
			return ': a Pull-check fix did not finish';
		case 'conflictFix':
			return ': a Conflict fix did not finish';
	}
}

// A status without what concerns the To settle tab, which `statusOf` adds
type Said = Omit<FeatureStatus, 'toSettle' | 'answers' | 'settled'>;

// The red check to read, where a failed check stopped the Build: the last one whose output the Logbook holds
export const redCheckOf = (last: FoldedBuild | undefined): LogbookEntry | undefined =>
	last?.cause === 'check'
		? last.entries.findLast((e) => e.kind === 'checkRed' || e.kind === 'quickRed')
		: undefined;

// The branch that holds the work a failed check stopped: the one it was set aside on, else the Build's own; null where neither is recorded
export function workBranchOf(last: FoldedBuild): string | null {
	const aside = last.entries.findLast((e) => e.kind === 'thrownAway' && e.branch !== null);
	return aside?.kind === 'thrownAway' ? aside.branch : last.branch;
}

// A Build a failed check stopped: what failed comes first, then the Go. Null where the Logbook holds no output to read, or the Go is on.
function checkFailed(
	last: FoldedBuild,
	page: PageKnows
): Pick<FeatureStatus, 'move' | 'after' | 'thenGo' | 'workOn'> | null {
	if (redCheckOf(last) === undefined || page.go === 'on') return null;
	const workOn = workBranchOf(last);
	return {
		move: { kind: 'failed' },
		after: causeMove('check', last.pullUrl !== null),
		...(page.go === undefined ? {} : { thenGo: true }),
		...(workOn === null ? {} : { workOn })
	};
}

function failed(last: FoldedBuild, page: PageKnows): Said {
	const fault = last.entries.findLast((e) => e.kind === 'fault' || (e.kind === 'setup' && !e.ok));
	const passing = last.passingFault === true || last.cause === 'passing';
	const known = last.cause !== undefined && last.cause !== 'unknown';
	return {
		mark: 'failed',
		headline: `Failed${failedAt(fault)}`,
		why: closed(`Its last Build stopped${because(last.reason)}`),
		...(checkFailed(last, page) ??
			goNext(
				page,
				passing
					? causeMove('passing', false)
					: known
						? causeMove(last.cause, last.pullUrl !== null)
						: 'Fix what stopped it first, or the next build stops there again.',
				passing
			))
	};
}

// `Review pull request #240`, by the number its address ends in
const pullWords = (verb: string, url: string) => {
	const number = /(\d+)\/?$/.exec(url)?.[1];
	return `${verb} pull request${number === undefined ? '' : ` #${number}`}`;
};

const linkable = (url: string | null): url is string => url !== null && /^https:\/\//.test(url);

// What stands in the way of the open pull request, the worst first
function pullTrouble(pull: PageKnows['pull']) {
	if (pull?.conflict === true)
		return { fact: 'conflict', why: 'It conflicts with its base branch.' } as const;
	if (pull?.red === true) return { fact: 'red', why: 'Its Pull checks are red.' } as const;
	return pull?.changes === true
		? ({ fact: 'changes', why: 'A reviewer asked for changes.' } as const)
		: null;
}

const rowsLeft = (rows: StatusInput['rows']) =>
	rows.filter((r): r is StoryRow => r.kind !== 'smooth' && r.told.some((t) => t.left > 0));

// What is still left on an open draft, to follow "are built": by name where it is one problem
function yetLeft(rows: StatusInput['rows'], left: number): string {
	const [row] = rowsLeft(rows);
	if (left > 1 || row === undefined) return `, with ${count(left, 'problem')} left`;
	const named =
		row.kind === 'ticket' ? row.name : row.kind === 'pull' ? 'the pull request' : `the ${row.name}`;
	if (row.kind === 'step' && row.said === 'Condition not met')
		return `, but ${named}'s condition was not met`;
	if (row.kind === 'step' && row.said === 'Not done') return `, but ${named} was not done`;
	return `, but 1 problem is left on ${named}`;
}

// What follows where the page has not read the pull request's state, in the words its cards have
const NOT_READ = "The pull request's state is not read yet.";

function drafted(o: StatusInput): Said {
	const { figures, page, pullUrl } = o;
	if (page.pull?.closed === true)
		return {
			mark: 'neutral',
			headline: 'Pull request closed',
			why: 'Its pull request closed without merging.',
			...(page.go === 'on'
				? goNext(page, '')
				: { move: null, after: `${NOTHING} Give the Go again if you want it built again.` })
		};
	const unread = page.pull === undefined;
	const trouble = pullTrouble(page.pull);
	const ready = trouble === null && !unread;
	const kind = page.pull?.published === true ? 'Pull request' : 'Draft pull request';
	const tickets =
		figures.of === null
			? figures.built === 0
				? null
				: `${count(figures.built, 'Ticket')} ${figures.built === 1 ? 'is' : 'are'} built`
			: figures.built === figures.of
				? figures.of === 1
					? 'Its Ticket is built'
					: figures.of === 2
						? 'Both Tickets are built'
						: `All ${String(figures.of)} Tickets are built`
				: `${String(figures.built)} of ${count(figures.of, 'Ticket')} ${figures.built === 1 ? 'is' : 'are'} built`;
	const approved = o.rows.some((r) => r.kind === 'review' && r.said === 'Approved');
	const yet = figures.left > 0 ? yetLeft(o.rows, figures.left) : '';
	const built =
		tickets === null
			? `${approved ? 'The Review approved it' : o.builds.length === 0 ? 'Nightjar has no Build of it on record here' : 'Its last Build ended with the pull request open'}${yet}.`
			: `${tickets}${approved ? `${yet === '' ? ',' : ''} and the Review approved it` : ''}${yet}.`;
	const after =
		page.go === 'on'
			? page.halted === undefined
				? ON
				: 'The Go is on. Start Nightjar to build it: run `nightjar --watch` in this repo.'
			: trouble !== null
				? rowsLeft(o.rows).some((r) => r.kind !== 'pull')
					? 'Settle that before you merge it. The Summary says what else is left.'
					: 'Settle that before you merge it.'
				: figures.left > 1
					? 'The Summary says where.'
					: unread
						? ''
						: 'Nothing else waits on you.';
	return {
		mark: ready ? 'done' : 'neutral',
		// unread, only that a draft was opened is known
		headline: `${kind} ${ready ? 'ready' : unread ? 'opened' : 'open'}`,
		why: trouble?.why ?? built,
		...(trouble === null ? {} : { fact: trouble.fact }),
		move: linkable(pullUrl)
			? {
					kind: 'pull',
					words: pullWords(ready ? 'Review' : 'Open', pullUrl),
					url: pullUrl
				}
			: null,
		after: unread ? `${after} ${NOT_READ}`.trim() : after
	};
}

// A merge conflict that no Conflict fix takes is the person's to settle before the Go
const conflictIsYours = (pull: PageKnows['pull']) =>
	pull?.conflict === true && pull.fixesConflict !== true;

const conflictFirst = (url: string, after: string) =>
	({
		headline: 'Waiting on you',
		why: 'The draft conflicts with its base branch, and Nightjar leaves that to you.',
		fact: 'conflict',
		move: { kind: 'conflict', url },
		after
	}) as const;

// `the 3 Open issues`, or `the Open issue` where there is one
const theIssues = (n: number, other = '') =>
	n === 1 ? `the ${other}Open issue` : `the ${String(n)} ${other}Open issues`;

const sessionFixes = (n: number) => `a Session can fix ${n === 1 ? 'it' : 'them all'}`;

// Why a Review's step asks: what it left that only the person can settle, and how much of it still waits
function reviewWhy(person: readonly OpenIssue[], settled: Settled): string {
	const left = person.filter((i) => !isPicked(i, settled.picked)).length;
	// in the word of the Review's row and of the button
	const all = count(person.length, 'question');
	return left < person.length
		? `The Review asked you ${all}, and ${String(left)} still ${left === 1 ? 'waits' : 'wait'} for you.`
		: `The Review asks you ${all}.`;
}

interface Asked {
	readonly name: string;
	readonly why: string;
	readonly answers: number;
}

// How many answers an open step still needs: a Review's questions with no pick, the guarded files of a Tripwire with no call, or a Ticket's question, answered on the Tracker. A wait on Blocking Features asks nothing.
function answersOf(
	step: HandBackStep,
	open: readonly OpenIssue[],
	{ picked, calls }: Settled
): number {
	if (step.cause === 'review')
		return personsOf(step, open).filter((i) => !isPicked(i, picked)).length;
	if (step.cause === 'tripwire') return stepFiles(step).filter((f) => !calls?.has(f)).length;
	return step.cause === 'question' && step.blocking === undefined ? 1 : 0;
}

// The steps of a hand-back still open before the Go, in their order (docs/adr/0066), as far as the page can tell. A hand-back of one step has one only where it is settled here: a Review's question or a Tripwire. Where the Go is on, only a step that holds it is still open: the person said by it that the rest is done.
function openSteps(
	last: FoldedBuild,
	steps: readonly HandBackStep[],
	person: readonly OpenIssue[],
	page: PageKnows
): Asked[] {
	const open = last.handed?.open ?? [];
	const settled = page.settled ?? {};
	const listed = steps.length > 1;
	const holding = stepsHolding(steps, open, settled);
	return steps
		.filter((s) => stepStands(s, open, settled) === 'todo')
		.filter((s) => listed || stepFiles(s).length > 0 || (s.cause === 'review' && person.length > 0))
		.filter((s) => page.go !== 'on' || holding.includes(s))
		.map((s) => ({
			name:
				!listed && s.cause === 'review'
					? `Answer the question${person.length === 1 ? '' : 's'}`
					: stepName(s, open),
			why:
				s.cause === 'review' && person.length > 0 ? reviewWhy(person, settled) : stepWhy(s, open),
			answers: answersOf(s, open, settled)
		}));
}

// What comes after the first open step
function afterSteps(rest: readonly string[], enough: boolean, on: boolean): string {
	if (on)
		return 'The Go is on already: the next run builds it and acts on what you settle by then.';
	const then = rest.length > 2 ? [`${String(rest.length)} more steps`] : rest.map(lower);
	return `Then ${[...then, enough ? 'Nightjar goes on by itself, with no Go' : 'give the Go'].join(', then ')}.`;
}

// What a new build does with what the Review left: its first Review round takes the Open issues a Session can fix (docs/adr/0077), where the build has Review rounds at all
function goDoes(answers: number, issues: number, used: ReviewRounds | undefined): string {
	const does = [
		...(answers === 0 ? [] : [`acts on your ${answers === 1 ? 'answer' : 'answers'}`]),
		...(issues === 0 || used?.limit === 0 ? [] : [`fixes ${theIssues(issues)}`])
	];
	return does.length === 0
		? 'A new build runs the Review again.'
		: `A new build ${does.join(' and ')}, then the Review runs again.`;
}

// How many questions the Review that handed the Build back asked the person, by its own entries, one for each axis: those after its last Review round. For a hand-back that did not record its Open issues.
export function askedIn(last: FoldedBuild): number {
	const at = last.entries.findLastIndex((e) => e.kind === 'reviewRound');
	const issues = last.entries
		.slice(at + 1)
		.flatMap((e) => (e.kind === 'review' ? e.issues : []))
		.filter((i) => i.fix === 'person');
	return new Set(issues.map((i) => i.problem)).size;
}

// A hand-back for its Review with no question of the person's left in it
function reviewed(
	last: FoldedBuild,
	person: readonly OpenIssue[],
	page: PageKnows
): Pick<FeatureStatus, 'headline' | 'why' | 'move' | 'after' | 'fact' | 'thenGo'> {
	const { open = [], rounds: used, feedback } = last.handed ?? {};
	const issues = open.length - person.length;
	const enough = picksAreEnough(
		person,
		{ watching: page.watching, on: page.go === 'on' },
		feedback
	);
	if (conflictIsYours(page.pull) && page.go !== 'on' && linkable(last.pullUrl))
		return conflictFirst(last.pullUrl, enough ? afterSteps([], true, false) : 'Then give the Go.');
	if (enough)
		return {
			headline: 'Your picks are in',
			why: 'The running `--watch` starts a Feedback round from them by itself.',
			move: null,
			after: NOTHING
		};
	const later =
		page.pull?.conflict === true
			? ' The conflict with the base branch can wait: `nightjar --watch` resolves it next, if the build leaves nothing for you.'
			: '';
	if (person.length > 0) {
		const also =
			issues === 0
				? ''
				: ` The Review also left ${count(issues, 'Open issue')}, and ${sessionFixes(issues)}.`;
		const limited =
			page.watching === true && atFeedbackLimit(feedback)
				? ` Its pull request has had its ${String(feedback?.limit ?? 0)} automatic Feedback rounds, so your answers start none by themselves.`
				: '';
		return {
			headline: 'Ready for the Go',
			why: `${person.length === 1 ? 'Your answer is' : 'Your answers are'} in.${also}`,
			...goNext(page, `${goDoes(person.length, issues, used)}${limited}${later}`)
		};
	}
	// a hand-back from before Open issues were recorded holds its questions in the Review's own entry: the page cannot take the answer, and a Go before it only raises them again
	const asked = last.handed?.open === undefined ? askedIn(last) : 0;
	if (asked > 0 && page.go !== 'on' && linkable(last.pullUrl))
		return {
			headline: 'Waiting on you',
			why: `The Review asks you ${count(asked, 'question')}.`,
			move: { kind: 'pull', words: pullWords('Reply on', last.pullUrl), url: last.pullUrl },
			after:
				page.go === undefined
					? 'Then fix it there, or mark the pull request ready as it is.'
					: 'Give the Go once you have replied: before that, the next Review only asks again.',
			...(page.go === undefined ? {} : { thenGo: true })
		};
	if (open.length === 0) {
		const other =
			last.handed?.open === undefined
				? 'reply in its Review thread first, or fix it on the branch yourself.'
				: 'fix it on the branch yourself, or mark the pull request ready as it is.';
		return {
			headline: 'Waiting on you',
			why: closed(`Its last Build was handed back${because(last.reason)}`),
			// "Or" only where it follows a button
			...goNext(
				page,
				page.go === undefined ? other.charAt(0).toUpperCase() + other.slice(1) : `Or ${other}`
			)
		};
	}
	const left = `The Review left ${count(issues, 'Open issue')}, and ${sessionFixes(issues)}.`;
	// where the Go can be given nowhere, being ready for it is no use to the person
	return page.go === undefined
		? {
				headline: 'Waiting on you',
				why: left,
				move: null,
				after: 'Fix it on the branch yourself, or mark the pull request ready as it is.'
			}
		: {
				headline: 'Ready for the Go',
				why: `Nothing here needs an answer from you. ${left}`,
				...goNext(page, `${goDoes(0, issues, used)}${later}`)
			};
}

// A hand-back of one step made somewhere else than on this page: on the Tracker, on the pull request or on the machine
function elsewhere(
	last: Pick<FoldedBuild, 'reason' | 'pullUrl'>,
	step: HandBackStep,
	page: PageKnows
): Pick<FeatureStatus, 'headline' | 'why' | 'move' | 'after'> {
	const { cause } = step;
	const said = {
		headline: 'Waiting on you',
		why:
			page.stranded ??
			(last.reason === null
				? stepWhy(step)
				: closed(`Its last Build was handed back${because(last.reason)}`))
	};
	if (step.blocking !== undefined)
		return { ...said, ...goNext(page, `${stepName(step)}, then give the Go.`, false) };
	const after = causeMove(cause, last.pullUrl !== null);
	const [act] = causeWords(cause).acts;
	if (page.go !== 'on') {
		if ((act === 'answer' || act === 'tracker') && page.asks === true)
			return { ...said, move: { kind: act }, after };
		// a Signal asks the person, though nothing recorded why
		if (cause === 'unknown' && page.asks === true)
			return { ...said, move: { kind: 'answer' }, after: 'Then give the Go.' };
		if (act === 'pull' && linkable(last.pullUrl))
			return {
				...said,
				move: {
					kind: 'pull',
					words: cause === 'note' ? 'Read the note' : pullWords('Open', last.pullUrl),
					url: last.pullUrl
				},
				after
			};
	}
	return { ...said, ...goNext(page, after, cause === 'passing') };
}

function handedBack(last: FoldedBuild, page: PageKnows): Omit<FeatureStatus, 'settled'> {
	const cause: Cause = handedForReview(last.reason, last.handed ?? null)
		? 'review'
		: (last.cause ?? 'unknown');
	const recorded = last.handBackSteps ?? [];
	// one step of an unknown Cause is a hand-back from before Causes were recorded, whose reason may still say its Review
	const steps: readonly HandBackStep[] =
		recorded.length === 0 || (recorded.length === 1 && recorded[0]?.cause === 'unknown')
			? [{ cause }]
			: recorded;
	const open = last.handed?.open ?? [];
	const person = open.filter((i) => i.fix === 'person');
	const todo = openSteps(last, steps, person, page);
	const [first, ...rest] = todo;
	const [lone] = steps;
	const settledHere = steps.length > 1 || (lone !== undefined && stepFiles(lone).length > 0);
	const on = page.go === 'on';
	const issues = open.length - person.length;
	const forReview = !settledHere && cause === 'review';
	// a conflict of the person's that no step says already
	const clash = !on && conflictIsYours(page.pull) && !steps.some((s) => s.cause === 'conflict');
	const folds = forReview
		? !on
			? ({ folds: 'ways' } as const)
			: issues > 0
				? ({ folds: 'issues' } as const)
				: {}
		: {};
	if (first !== undefined) {
		const enough =
			!settledHere &&
			picksAreEnough(person, { watching: page.watching, on }, last.handed?.feedback);
		const also =
			!forReview || on || enough || issues === 0 || last.handed?.rounds?.limit === 0
				? ''
				: ` A new build also fixes ${theIssues(issues, 'other ')}.`;
		return {
			mark: 'handed',
			headline: 'Waiting on you',
			why: first.why,
			move: {
				kind: 'settle',
				words: first.name,
				below: !forReview
					? 'Settle it below.'
					: first.answers === 1
						? 'Answer it below.'
						: 'Answer them below.'
			},
			after: `${afterSteps(
				[...rest.map((s) => s.name), ...(clash ? ['Resolve the conflict'] : [])],
				enough,
				on
			)}${also}`,
			...(clash ? { thenConflict: true } : {}),
			...folds,
			toSettle: todo.length,
			answers: todo.reduce((n, s) => n + s.answers, 0)
		};
	}
	const said = settledHere
		? clash && linkable(last.pullUrl)
			? conflictFirst(last.pullUrl, 'Then give the Go.')
			: {
					headline: 'Ready for the Go',
					why: 'You settled what its last Build asked: a new build goes on from there.',
					...goNext(page, 'Nothing else waits on you.')
				}
		: cause === 'review' || lone === undefined
			? reviewed(last, person, page)
			: {
					...elsewhere(last, lone, page),
					...(cause === 'check' ? checkFailed(last, page) : null)
				};
	return {
		mark: on && page.halted === undefined ? 'neutral' : 'handed',
		toSettle: 0,
		answers: 0,
		...said,
		...folds,
		...(on
			? {
					headline: 'The Go is on',
					...onNext(page),
					why:
						forReview && issues > 0 && last.handed?.rounds?.limit !== 0
							? `The next run builds it, and starts with ${theIssues(issues)}.`
							: 'The next run builds it again.'
				}
			: {})
	};
}

// A Feature with no Build recorded here, by what else the page knows of it: where the Board has it, else its pull request; null where it knows neither
function unbuilt(o: StatusInput, lost: <T extends { readonly headline: string }>(said: T) => T) {
	const { page, pullUrl } = o;
	const { stands } = page;
	const rest = { toSettle: 0, answers: 0, settled: TAB_EMPTY.settled };
	if (stands?.at === 'waiting' && page.go !== 'on') {
		const step = { cause: stands.cause };
		const clash = stands.cause === 'conflict' && linkable(pullUrl);
		return {
			mark: 'handed',
			...lost(
				clash
					? conflictFirst(pullUrl, 'Then give the Go.')
					: elsewhere({ reason: null, pullUrl }, step, { ...page, stranded: stands.why })
			),
			...rest
		} as const;
	}
	if (stands?.at === 'queue' || page.go === 'on') {
		const place = stands?.at === 'queue' ? stands.place : undefined;
		return {
			mark: page.halted === undefined ? 'neutral' : 'handed',
			headline: 'In the Queue',
			why: `It has the Go${place === undefined ? '' : `, and is ${ordinal(place)} in the Queue`}.`,
			...(page.halted === undefined
				? { move: null, after: `Nightjar builds it when its turn comes. ${NOTHING}` }
				: onNext(page)),
			...rest
		} as const;
	}
	if (stands?.at === 'shelf')
		return {
			mark: 'neutral',
			headline: 'Yours to start',
			why: 'Nothing builds until you give it the Go.',
			...goNext(page, 'Then it waits in the Queue, and Nightjar builds it when its turn comes.'),
			...rest
		} as const;
	return pullUrl === null && page.pull === undefined ? null : { ...drafted(o), ...rest };
}

// How the Feature stands; null where nothing is known of it but its id
export function statusOf(o: StatusInput): FeatureStatus | null {
	const { builds, merged, page, where } = o;
	const last = builds.at(-1);
	const at = where === undefined ? '' : ` ${where}`;
	const none = { toSettle: 0, answers: 0 };
	// a lost run's headline says where it ended, in place of the plain wait
	const lost = <T extends { readonly headline: string }>(said: T): T =>
		where !== undefined && said.headline === 'Waiting on you'
			? { ...said, headline: `Stranded${at}` }
			: said;
	if (merged)
		return {
			mark: 'done',
			headline: 'Merged',
			why: 'Its pull request merged.',
			move: null,
			after: NOTHING,
			...none,
			settled: TAB_EMPTY.merged
		};
	if (last === undefined) return unbuilt(o, lost);
	const settled = page.go === 'on' ? TAB_EMPTY.on : TAB_EMPTY.settled;
	// the hand-back asked for a conflict that is gone, so it says that in the hand-back's place, with no move to make on the conflict
	if (page.conflictGone === true && last.state === 'handedBack')
		return {
			mark: 'done',
			headline: 'No conflict now',
			why: 'Its pull request no longer conflicts with its base branch.',
			move: linkable(o.pullUrl)
				? { kind: 'pull', words: pullWords('Open', o.pullUrl), url: o.pullUrl }
				: null,
			after: NOTHING,
			...none,
			settled
		};
	// a run that took it ended without an outcome: it waits on the person, whatever its last entry says
	if (page.stranded !== undefined && last.state !== 'building')
		return {
			mark: 'handed',
			...none,
			settled,
			...lost(elsewhere(last, { cause: 'stranded' }, page))
		};
	switch (last.state) {
		case 'building':
			return {
				mark: 'live',
				headline: 'Building now',
				why:
					builds.length === 1
						? 'Nightjar is working on it.'
						: `Nightjar is working on its ${ordinal(builds.length)} Build.`,
				move: null,
				after: NOTHING,
				...none,
				settled: TAB_EMPTY.building,
				...(builds.length === 1 ? {} : { place: `In its ${ordinal(builds.length)} Build.` })
			};
		case 'draftOpened':
			return { ...drafted(o), ...none, settled };
		case 'failed':
			return { ...failed(last, page), ...none, settled };
		case 'stopped':
			return {
				mark: 'handed',
				headline: `Stopped${at}`,
				// a merge or a close that ended the Build is its reason, and no person stopped it
				why:
					last.reason === null || last.reason === STOPPED_BY_A_PERSON
						? 'A person stopped its last Build.'
						: closed(`Its last Build ended${because(last.reason)}`),
				...goNext(page, goOnWords(page)),
				...none,
				settled
			};
		case 'paused':
			return {
				mark: 'neutral',
				headline: `Paused${at}`,
				why: closed(`Its last Build paused${because(last.reason)}`),
				...(page.go === 'on'
					? page.halted === undefined
						? { move: null, after: `The run goes on with it by itself. ${NOTHING}` }
						: onNext(page)
					: goNext(page, goOnWords(page))),
				...none,
				settled
			};
		case 'handedBack': {
			const said = handedBack(last, page);
			return { ...(last.cause === 'stranded' ? lost(said) : said), settled };
		}
	}
}
