import type { SignalNames } from './signals.js';

const tag = (name: string) => `\`${name}\``;

// A Next step as its numbered lines, which a Tracker comment and a view each lay out their own way.
export type NextStep = readonly string[];

export const nextStepText = (lines: NextStep) =>
	`**Next step**\n\n${lines.map((l, i) => `${String(i + 1)}. ${l}`).join('\n')}`;

const KEEP = '(keep it assigned to you)';

// A Next step that hands a Feature or Ticket back to Nightjar puts the person's task first and ends with this step: the Signal changes come last.
export const HAND_BACK = 'Then hand it back:';

// How a Hand-back comment of several steps opens the sentence that hands the Feature back (src/hand-back.ts), by which a reader of the Next step tells it from the steps.
export const SWAP_BACK = 'Then swap the label';

// Whether a line of a Next step is the one that hands the Feature back.
export const handsBack = (line: string): boolean =>
	line.startsWith(HAND_BACK) || line.startsWith(SWAP_BACK);

// The lines an earlier release worded for its comment's own layout, which a status file may still hold: "above" for what it said over its Next step, "here" for the issue it was on. The Hand-back comment's own lines are src/hand-back.ts's.
const FIX_THE_CAUSE = 'Fix the cause named above.';
const OUT_OF_REACH =
	'Fix what the reason above names, or say in a comment here why the Feature is buildable.';
const FAILING_CHECKS =
	'Read the failing Pull checks above and fix them on the branch, or review the pull request: Nightjar leaves a pull request alone for good once a person pushes to it, reviews it or comments on it.';
const REVIEW_ISSUES =
	"Read the issues above and fix the ones that are right on the branch, or review the pull request: the Review is Nightjar's own and can be wrong.";
const FEEDBACK_WHY =
	'Read why above: answer the feedback yourself on the pull request, or make it clear enough to act on there.';
const FIX_THE_FAULT =
	'Fix what the fault above names first: in the repo, in its setup, or on the machine that ran Nightjar.';
const STRANDED_WHY =
	'Read what the run last recorded above, and settle it first if it names something to fix.';
const FIX_TICKET_BODY = "Edit this Ticket's body to fix each fault above.";
const FIX_ISSUE_BODY = "Edit this issue's body to fix each fault above.";
const ANSWER_HERE = 'Answer the questions above in a comment here.';
const BUILD_IT = 'Build it yourself, or answer the questions above and make the Ticket clear.';

// What a Status note adds to its sentence in each state that posts no Hand-back comment, so one look says whether the person has a move (docs/adr/0073).

// A draft pull request that asks nothing more of Nightjar: it is the person's to review.
export const DRAFT_NOTE = 'Review it, then mark it ready and merge it.';

export const MERGED_NOTE = 'Nothing is left to do.';

// A Feature a person closed while a run built it, so it got no draft: nothing is left to do, unless they want the work after all.
export const closedNote = (n: SignalNames): string =>
	`To have it built after all, reopen it and add the label ${tag(n.go)}.`;

// A run that paused for a reason of the machine or the plan: the Go stays on the Feature, so the person has nothing to do. `retries` when the run tries the Feature again on its own, at the time the note opens with.
export const pausedNote = (retries: boolean): string =>
	retries
		? 'Nightjar continues by itself, so you have nothing to do.'
		: 'Nightjar continues the next time it runs, so you have nothing to do.';

// A build a passing fault stopped, which the run tries again by itself (docs/adr/0038).
export const RETRY_NOTE = 'Nightjar tries again by itself, so you have nothing to do.';

// A build a person stopped, with Ctrl-C or, with `fleet`, from the Fleet (docs/adr/0021), which leaves the Feature with needs a person.
export const stoppedNote = (n: SignalNames, fleet: boolean): string =>
	`To go on, ${fleet ? `swap the label ${tag(n.human)} for ${tag(n.go)}` : `add the label ${tag(n.go)}`}. Nightjar then continues from the branch.`;

// Why a hand-back for a branch a person pushed to says it waits, and whether a recorded reason is that one: the page's only way to tell it from a pull request that conflicts with its base, as both carry the Cause Merge conflict.
const MOVED = 'moved on the Code host';
export const branchMovedWhy = (branch: string): string => `${branch} ${MOVED}`;
// a git branch name holds no space, so a Conflict fix that gave up with words ending the same way is not taken for one
export const saysBranchMoved = (why: string): boolean =>
	why.endsWith(` ${MOVED}`) && why.indexOf(' ') === why.length - MOVED.length - 1;

// An Exploration's write-up: the person has the fix built, or has the issue explored again, each option with what it leads to. `fix` when the write-up proposes one, as there is else none to build.
export const exploredStep = (n: SignalNames, fix: boolean): NextStep => [
	...(fix
		? [
				`**Have the fix built:** make this a Feature with Tickets, assign it to yourself and add the label ${tag(n.go)}. Nightjar then builds it and opens a draft pull request.`
			]
		: []),
	`**Explore again:** reply here with where to look, then add the label ${tag(n.explore)} again ${KEEP}. Nightjar then reads your reply and investigates again.`
];

// An Exploration that gave no answer: its Signals are off, so a person puts the explore Signal back once the reason is dealt with.
export const exploreFailedStep = (n: SignalNames): NextStep => [
	'Fix what the reason above names, if it is in the repo or on the machine that runs Nightjar.',
	`Add the label ${tag(n.explore)} again ${KEEP}. Nightjar then investigates the issue again.`
];

// Where Nightjar's comment on the Tracker holds what a line points "above" or "here" at
const IN_COMMENT = "in Nightjar's comment on the Tracker";

// How a page that shows a Next step without its comment words each line that points at the comment's own layout: at what the page shows (the reason it shows over the step, when `shown`; the waiting Tickets and a Ticket's reason sit above its Next step on a card too, so those lines stay), else at the comment on the Tracker or the pull request that holds it. Keyed by the comment's own words, so a status file written before this reads the same.
const ON_PAGE: ReadonlyMap<string, (shown: boolean) => string> = new Map([
	[ANSWER_HERE, () => "Reply on the Tracker to the questions in Nightjar's comment."],
	[
		FIX_TICKET_BODY,
		(shown: boolean) =>
			`Edit the Ticket's body to fix each fault ${shown ? 'it names' : `named ${IN_COMMENT}`}.`
	],
	[
		FIX_ISSUE_BODY,
		(shown: boolean) =>
			`Edit the issue's body to fix each fault ${shown ? 'it names' : `named ${IN_COMMENT}`}.`
	],
	[
		BUILD_IT,
		() => `Build it yourself, or answer the questions ${IN_COMMENT} and make the Ticket clear.`
	],
	[
		FIX_THE_CAUSE,
		(shown: boolean) =>
			shown ? 'Fix the cause it stopped on.' : `Fix the cause named ${IN_COMMENT}.`
	],
	[
		OUT_OF_REACH,
		() =>
			`Read the Preflight's reason ${IN_COMMENT}: fix what it names, or say in a comment there why the Feature is buildable.`
	],
	[
		FAILING_CHECKS,
		() => FAILING_CHECKS.replace('Pull checks above', 'Pull checks on the pull request')
	],
	[
		REVIEW_ISSUES,
		() => REVIEW_ISSUES.replace('the issues above', "the Review's issues in the pull request")
	],
	[
		FEEDBACK_WHY,
		(shown: boolean) =>
			FEEDBACK_WHY.replace('Read why above', shown ? 'Read why' : `Read why ${IN_COMMENT}`)
	],
	[
		FIX_THE_FAULT,
		(shown: boolean) =>
			FIX_THE_FAULT.replace('the fault above', shown ? 'the fault' : `the fault ${IN_COMMENT}`)
	],
	[
		STRANDED_WHY,
		(shown: boolean) =>
			STRANDED_WHY.replace('recorded above', shown ? 'recorded' : `recorded, ${IN_COMMENT}`)
	]
]);

// The Next step lines of a Feature handed back for its Blocking Features (src/blocking-words.ts words them, with an id spelled #N or !N), as a card words them: on its own, "#471" is no Feature, "#520" no pull request and "it" nothing, so each says what it is.
const BLOCKING_ON_PAGE: readonly (readonly [RegExp, string])[] = [
	[/^Give ([#!]\S+) the Go\.$/, 'Give Feature $1 the Go.'],
	[/^See to ([#!]\S+), which waits on a person\.$/, 'See to Feature $1, which waits on a person.'],
	[/^Merge ([#!]\S+), then give the Go again\.$/, 'Merge pull request $1, then give the Go again.'],
	[
		/^Wait for it, then give the Go again\.$/,
		'Wait for the Blocking Feature, then give the Go again.'
	]
];

// How a page words what a Hand-back comment says "here", or of what it says over its Next step, in a line of it (src/hand-back.ts): the page is not the issue the line is on.
const HERE_ON_PAGE: readonly (readonly [RegExp, string])[] = [
	[/ from that branch\.$/, " from the local branch that Nightjar's comment on the Tracker names."],
	[/^(Run .+) there and fix what it reports\.$/, '$1 on that machine and fix what it reports.'],
	[/^Reply here\.$/, "Reply on the Tracker to the questions in Nightjar's comment."],
	[/^Reply here, then /, "Reply on the Tracker to the questions in Nightjar's comment, then "],
	[/ to answer the questions\./, " to answer the questions in Nightjar's comment on the Tracker."],
	[/, or reply here if Nightjar is wrong\./, ', or reply on the Tracker if Nightjar is wrong.'],
	[/^(Swap the label `[^`]+` for `[^`]+`) here\./, '$1.'],
	[/^Here, swap the label /, 'On the Feature, swap the label ']
];

// A Next step's line as a page words it; `shown` when the page shows the recorded reason over the step.
export function pageStepLine(line: string, o: { readonly shown: boolean }): string {
	const worded = ON_PAGE.get(line);
	if (worded !== undefined) return worded(o.shown);
	for (const [pattern, said] of [...HERE_ON_PAGE, ...BLOCKING_ON_PAGE]) {
		if (pattern.test(line)) return line.replace(pattern, said);
	}
	// a line an older or newer Nightjar worded for its comment: what it calls "above" is over it there, never on the page, but for the reason, which the page shows over the step
	if (o.shown && line.startsWith('Read the reason above')) return line;
	return line.replace(/^(Read|Answer|Fix) (the [\w -]+?|why) above\b/, `$1 $2 ${IN_COMMENT}`);
}
