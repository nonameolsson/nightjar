import { revisitFix, type FaultPlace } from './fault.js';
import { termLink } from './footer.js';
import { needsAPerson, NOT_MARKED_READY, type Waiting } from './plan.js';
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

// The step of a note's Next step that settles the Feature: a note is never handed back to Nightjar, so this is its last word to the person.
const NOTE_SETTLES =
	'Close this Feature if the note settles it, or follow up: write a Feature for what the note recommends.';

// A Next step as one line, for a Feature whose pull request holds what the person does (its Your move box, at the top of the body): the pointer to the pull request, then the step that hands the Feature back, which the Signal changes live in, or for a note the step that settles it. Null when the Next step does neither, so it has no one line that says it all and stays as its numbered lines.
export function pullStepLine(url: string, next: NextStep): string | null {
	const pointer = `Your move is at the top of the pull request ${url}: do what it lists.`;
	const back = next.findLast((l) => l.startsWith(HAND_BACK));
	if (back !== undefined) return `${pointer} ${back} (${termLink('Go', 'the Go')})`;
	if (next.includes(NOTE_SETTLES))
		return `${pointer} Then close this Feature if the note settles it, or follow up: write a Feature for what the note recommends.`;
	return null;
}

// A handed-back Ticket leaves its Feature carrying needs-info, which only a person takes off.
const giveGo = (n: SignalNames) =>
	`on its Feature, remove ${tag(n.needsInfo)} and add ${tag(n.go)} ${KEEP}. Nightjar goes on from the branch.`;

const handBack = (n: SignalNames, from: string) =>
	`${HAND_BACK} on this Ticket, remove ${tag(from)} and add ${tag(n.ready)}; then ${giveGo(n)}`;

// The lines a Tracker comment words for its own layout: "above" for what it says over its Next step, "here" for the issue it is on.
const ANSWER_HERE = 'Answer the questions above in a comment here.';
const RETRY_TICKET = 'Read the reason above and fix what it names, or edit the Ticket.';
const BUILD_IT = 'Build it yourself, or answer the questions above and make the Ticket clear.';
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
// A Ticket or a Lone issue whose body fails the Ticket contract (docs/ticket-contract.md): nobody asked a question, so the fix is an edit of the body.
const FIX_TICKET_BODY = "Edit this Ticket's body to fix each fault above.";
const FIX_ISSUE_BODY = "Edit this issue's body to fix each fault above.";

// 'contract': the Ticket fails the Ticket contract, so its body is what to edit
export type TicketHandBack = 'answer' | 'retry' | 'human' | 'contract';

export function ticketStep(n: SignalNames, kind: TicketHandBack): NextStep {
	switch (kind) {
		case 'answer':
			return [ANSWER_HERE, handBack(n, n.needsInfo)];
		case 'retry':
			return [RETRY_TICKET, handBack(n, n.needsInfo)];
		case 'human':
			return [BUILD_IT, handBack(n, n.human)];
		case 'contract':
			return [FIX_TICKET_BODY, handBack(n, n.needsInfo)];
	}
}

const featureGo = (n: SignalNames) =>
	`on this Feature, remove ${tag(n.needsInfo)} and add ${tag(n.go)} ${KEEP}.`;

// A Lone issue that fails the Ticket contract: its body is its own Ticket, so one edit fixes it, and the Go on the issue is the one Signal to give: it needs no ready Signal (docs/ticket-contract.md).
export const loneContractStep = (n: SignalNames): NextStep => [
	FIX_ISSUE_BODY,
	`${HAND_BACK} ${featureGo(n)} Nightjar builds the issue from the branch.`
];

// A Feature whose Tickets fail the Ticket contract as a run takes it: each fault names what to fix, and the Tickets keep their Signals, so the Go on the Feature is the one Signal to give.
export const featureContractStep = (n: SignalNames): NextStep => [
	'Fix each fault above on the Ticket or Feature it names.',
	`${HAND_BACK} ${featureGo(n)} Nightjar builds the Feature from the branch.`
];

export const featureStopStep = (n: SignalNames): NextStep => [
	FIX_THE_CAUSE,
	`${HAND_BACK} ${featureGo(n)} Nightjar builds the Feature again.`
];

// A Go on a Feature whose pull request merged was handed back, as its branch holds work the base has and cannot take the base in: close the Feature when the merged pull request is what it asked for, write a new Feature for what is left, or build from the base anyway by deleting the branch and its worktree and giving the Go again.
export const mergedClashStep = (n: SignalNames): NextStep => [
	'Close this Feature if the merged pull request holds what it asked for.',
	'Or write a new Feature for what is left.',
	`Or to build it from the base, delete this Feature's branch (on the remote, and its worktree), then ${featureGo(n)}`
];

// Every open Ticket waits on a Blocking Feature, so nothing was built: the person sees to each one, in `steps` (src/blocking-words.ts words them), then gives this Feature the Go again; Nightjar does not take it again by itself (docs/adr/0007).
export const blockedStep = (n: SignalNames, steps: readonly string[]): NextStep => [
	...steps,
	`${HAND_BACK} ${featureGo(n)} Nightjar builds the Feature again.`
];

// "#1", "#1 and #2", "#1, #2 and #3": Tickets named as a Tracker comment's waiting list names them
const ticketNames = (ws: readonly Waiting[]) => {
	const ids = ws.map((w) => `#${w.id}`);
	const last = ids.at(-1) ?? '';
	return ids.length < 2 ? last : `${ids.slice(0, -1).join(', ')} and ${last}`;
};

// The Tickets a run leaves, by what each waits on: a person's answer, a ready Signal, or nothing a person can give.
function leftTickets(left: readonly Waiting[]) {
	const person = left.filter(needsAPerson);
	const rest = left.filter((w) => !needsAPerson(w));
	const blocked = rest.filter((w) => w.blocker !== undefined);
	const unmarked = rest.filter((w) => w.blocker === undefined && w.why === NOT_MARKED_READY);
	const reached = rest.filter((w) => w.blocker === undefined && w.why !== NOT_MARKED_READY);
	return { person, unmarked, blocked, reached };
}

export function featureAfterRunStep(
	n: SignalNames,
	why: {
		// the Tickets the run left unbuilt, from `waiting()` (src/plan.ts)
		readonly waiting: readonly Waiting[];
		readonly red: boolean;
		readonly broken?: boolean;
		// the Tickets of `waiting` this run handed back for failing the Ticket contract: their fix is an edit of the body, not an answer
		readonly contract?: readonly string[];
		// the check command and the Feature's branch, so a red check's step says what to run where
		readonly check?: { readonly command: string; readonly branch: string };
	}
): NextStep {
	const fixRed =
		why.check === undefined
			? 'Fix the failing check on the branch.'
			: `Run ${tag(why.check.command)} on the branch ${tag(why.check.branch)}, fix what fails, and push the fix to that branch.`;
	const red = why.red && why.broken !== true;
	const { person: asked, unmarked, blocked, reached } = leftTickets(why.waiting);
	const fix = asked.filter((w) => why.contract?.includes(w.id) === true);
	const person = asked.filter((w) => !fix.includes(w));
	const todo = [
		...(why.red
			? [
					why.broken === true
						? "Make the check run in the Feature's worktree, such as installing its dependencies there."
						: fixRed
				]
			: []),
		...(fix.length > 0
			? [
					`Fix the ${fix.length === 1 ? 'body' : 'bodies'} of ${ticketNames(fix)} above: edit ${fix.length === 1 ? 'it' : 'each'} to meet the Ticket contract, as ${fix.length === 1 ? 'its comment names' : 'their comments name'}, then on ${fix.length === 1 ? 'it' : 'each'} remove ${tag(n.needsInfo)} or ${tag(n.human)} and add ${tag(n.ready)}.`
				]
			: []),
		...(person.length > 0
			? [
					`Deal with ${ticketNames(person)} above: answer ${person.length === 1 ? 'its' : 'their'} comments, then on each remove ${tag(n.needsInfo)} or ${tag(n.human)} and add ${tag(n.ready)}.`
				]
			: []),
		...(unmarked.length > 0
			? [
					`Add ${tag(n.ready)} to ${ticketNames(unmarked)} so Nightjar builds ${unmarked.length === 1 ? 'it' : 'them'}, or leave ${unmarked.length === 1 ? 'it' : 'them'} out of the Feature.`
				]
			: [])
	];
	// Tickets that need nothing from a person: the next Go builds them, or their blocker's closing does
	const nothing = [
		...(reached.length > 0
			? [
					`${ticketNames(reached)} ${reached.length === 1 ? 'is' : 'are'} built on the next Go; nothing to do for ${reached.length === 1 ? 'it' : 'them'}.`
				]
			: []),
		...(blocked.length > 0
			? [
					`${ticketNames(blocked)} ${blocked.length === 1 ? 'is' : 'are'} built once ${blocked.length === 1 ? 'its' : 'their'} blocker is built or closed; nothing to do for ${blocked.length === 1 ? 'it' : 'them'}.`
				]
			: [])
	];
	if (todo.length === 0 && nothing.length === 0) {
		return ['Add a Ticket to the Feature, or close the Feature if it is done.'];
	}
	// the next build takes in what a person pushed to the branch (src/worktree.ts)
	const goesOn =
		red && why.check !== undefined
			? 'Nightjar takes in your push and goes on from the branch.'
			: 'Nightjar goes on from the branch.';
	return [...todo, ...nothing, `${HAND_BACK} ${featureGo(n)} ${goesOn}`];
}

// The Preflight had questions: the Feature waits for needs-info to come off, and the Preflight runs again on the Go and reads the answer.
export const preflightQuestionsStep = (n: SignalNames): NextStep => [
	ANSWER_HERE,
	`${HAND_BACK} ${featureGo(n)} The Preflight runs again and reads your answer before any Ticket is built.`
];

// The Preflight says the Sessions cannot build the Feature: the person fixes what is missing, or overrules it in a comment.
export const preflightOutOfReachStep = (n: SignalNames): NextStep => [
	OUT_OF_REACH,
	`${HAND_BACK} on this Feature, remove ${tag(n.human)} and add ${tag(n.go)} ${KEEP}. The Preflight runs again and reads your comment before any Ticket is built.`
];

// A draft pull request that asks nothing more of Nightjar: it is the person's to review.
export const draftStep = (url: string): NextStep => [
	`Review the draft pull request ${url}. When it is right, mark it ready for review and merge it.`
];

// A Feature whose Workflow has `output: "note"` ends with the note in a draft pull request, for a person to read and act on.
export const noteStep = (url: string): NextStep => [
	`Read the note in ${url}.`,
	NOTE_SETTLES,
	'Merge the pull request to keep the note, or close it.'
];

// A draft pull request whose Pull checks Nightjar could not make green: the person's now, and its fix rounds still count.
export const pullChecksStep = (n: SignalNames): NextStep => [
	FAILING_CHECKS,
	`${HAND_BACK} to have Nightjar build the Feature on its branch again, remove ${tag(n.human)} and add ${tag(n.go)} on this Feature ${KEEP}. The Pull-check fix rounds it had still count.`
];

// A draft pull request whose conflicts with its base Nightjar could not resolve: the person's now, and its Conflict fixes still count.
export const conflictsStep = (n: SignalNames, base: string): NextStep => [
	`Merge ${tag(base)} into the branch and resolve the conflicts yourself, or review the pull request: Nightjar leaves a pull request alone for good once a person pushes to it, reviews it or comments on it.`,
	`${HAND_BACK} to have Nightjar build the Feature on its branch again, remove ${tag(n.human)} and add ${tag(n.go)} on this Feature ${KEEP}. The Conflict fixes it had still count.`
];

// A Feature whose Review still asks for changes after Nightjar's Review rounds: the issues are the person's now.
export const reviewStep = (n: SignalNames): NextStep => [
	REVIEW_ISSUES,
	`${HAND_BACK} to have Nightjar build the Feature on its branch again, remove ${tag(n.human)} and add ${tag(n.go)} on this Feature ${KEEP}. A new build gets its Review rounds again.`
];

// A Feature a Tripwire holds (docs/adr/0050): its draft is open with the Review in it, and Nightjar will not Publish it while one holds.
export const tripwireStep = (n: SignalNames): NextStep => [
	'Read the Tripwires section of the pull request: each is a guarded file the branch changes, or a line it adds that skips a test or quiets a check, that no Ticket asked for.',
	'Undo on the branch each change you do not want. For one you want, name its file in the Feature or in a Ticket, or review and merge the pull request yourself.',
	`${HAND_BACK} to have Nightjar build the Feature on its branch again, remove ${tag(n.human)} and add ${tag(n.go)} on this Feature ${KEEP}. A Tripwire whose file is named no longer holds it.`
];

// A Feedback round that was thrown away: its feedback stays unanswered, so the next Go starts a round on it again.
export const feedbackStep = (n: SignalNames): NextStep => [
	FEEDBACK_WHY,
	`${HAND_BACK} ${featureGo(n)} Nightjar goes on from the branch, and answers the feedback no commit has answered yet.`
];

// A pull request that has had its automatic Feedback rounds: a request for changes starts no more, and only a Go starts another round.
export const feedbackLimitStep = (n: SignalNames): NextStep => [
	'Answer the requests for changes on the pull request yourself, on its branch.',
	`${HAND_BACK} to have Nightjar answer them, remove ${tag(n.human)} and add ${tag(n.go)} on this Feature ${KEEP}. Only a Go starts another Feedback round on this pull request.`
];

// Why a hand-back for a branch a person pushed to says it waits, and whether a recorded reason is that one: the page's only way to tell it from a pull request that conflicts with its base, as both carry the Cause Merge conflict.
const MOVED = 'moved on the Code host';
export const branchMovedWhy = (branch: string): string => `${branch} ${MOVED}`;
// a git branch name holds no space, so a Conflict fix that gave up with words ending the same way is not taken for one
export const saysBranchMoved = (why: string): boolean =>
	why.endsWith(` ${MOVED}`) && why.indexOf(' ') === why.length - MOVED.length - 1;

// A push the Code host rejected because a person pushed to the branch: the Feature is theirs, and Nightjar's work waits on a local side branch.
export const pushRejectedStep = (n: SignalNames, side: string): NextStep => [
	`Look at ${tag(side)}, a local branch in the checkout Nightjar runs in, and cherry-pick from it what you want.`,
	`${HAND_BACK} to have Nightjar build on top of your commits, remove ${tag(n.human)} and add ${tag(n.go)} on this Feature ${KEEP}. Or carry on by hand.`
];

// A push the Code host refused because it holds a secret (docs/adr/0050): the branch in Nightjar's checkout still holds the commits with it, unpushed, and `side` keeps a copy of the work. The person takes the secret out of the branch's history and gives the Go again.
export const secretFoundStep = (n: SignalNames, branch: string, side: string): NextStep => [
	`Remove the secret from the history of ${tag(branch)}, a local branch in the checkout Nightjar runs in, so no commit holds it; ${tag(side)} keeps a copy of the work. A secret that was committed is out of your hands: revoke it where it was issued.`,
	`${HAND_BACK} ${featureGo(n)} Nightjar pushes the branch again and goes on from it.`
];

// A Feature whose pull request a person merged (docs/adr/0048): its work is on the base, so nothing is left for anyone.
export const mergedStep = (): NextStep => [
	'Nothing left to do: the pull request is merged, and Nightjar leaves this Feature alone.'
];

// A Feature a person closed while a run built it, so it got no draft: nothing is left to do, unless they want the work after all.
export const closedStep = (n: SignalNames): NextStep => [
	'Nothing to do if you closed this Feature on purpose: Nightjar leaves it alone.',
	`To have it built after all, reopen it, then add ${tag(n.go)} to it ${KEEP}. Nightjar goes on from the branch.`
];

// A run that paused for a reason of the machine or the plan: the Go stays on the Feature, so the person has nothing to do. `retries` when the run tries the Feature again on its own, at the time the Status note gives.
export const pausedStep = (retries: boolean): NextStep => [
	retries
		? 'Nothing to do: the Go stays on this Feature, and Nightjar tries it again then, going on from the branch.'
		: 'Nothing to do now: the Go stays on this Feature, and Nightjar goes on from the branch the next time it runs.'
];

// A build a passing fault stopped, which the run tries again by itself (docs/adr/0038): nothing to do, and when the Feature comes back to the person. `at` is the time of the next try as the note says it; it was try `attempt` of `of`.
export function retryStep(
	n: SignalNames,
	o: { readonly at: string; readonly attempt: number; readonly of: number }
): NextStep {
	const left = o.of - o.attempt;
	const more = left === 1 ? 'that try also stops' : `its next ${String(left)} tries also stop`;
	return [
		`Nothing to do: the Go stays on this Feature, and Nightjar tries it again by itself at ${o.at}, going on from the branch.`,
		`If ${more} on a passing fault, Nightjar hands it back to you with ${tag(n.needsInfo)}. To keep Nightjar off it meanwhile, remove ${tag(n.go)}.`
	];
}

// A run that stopped on a fault: when the fault is a passing one there is nothing to fix first, else the person fixes what it names; a setup rerun that failed (`repair`) names the worktree to run setup in, as no change to the branch mends it. A fault in a Pull-check fix or a Conflict fix is handed back by taking needs-info off alone, as no Go starts those passes.
export function faultStep(
	n: SignalNames,
	// `place`: where the fault happened, when it is known; `repair`: the setup command that failed when run again, and the worktree it ran in
	o: {
		readonly passing: boolean;
		readonly place?: FaultPlace['kind'];
		readonly repair?: { readonly command: string; readonly folder: string };
	}
): NextStep {
	const task =
		o.repair !== undefined
			? `Repair the Feature's worktree, ${tag(o.repair.folder)}: run ${tag(o.repair.command)} there yourself, with the network up, until it ends cleanly. No change to the branch mends it.`
			: o.passing
				? 'Nothing to fix first: this kind of fault usually goes away by itself.'
				: FIX_THE_FAULT;
	const fix = revisitFix(o.place);
	const back =
		fix !== null
			? `${HAND_BACK} on this Feature, remove ${tag(n.needsInfo)} ${KEEP}. Nightjar tries a ${fix} again the next time it runs.`
			: `${HAND_BACK} ${featureGo(n)} Nightjar builds the Feature again, going on from the branch.`;
	return [task, back];
}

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

// A person stopped the run with Ctrl-C: whatever made them stop is theirs to settle before the Go.
export const stoppedStep = (n: SignalNames): NextStep => [
	'Settle whatever made you stop the run, on the branch or in the Tickets.',
	`${HAND_BACK} add ${tag(n.go)} to this Feature ${KEEP}. Nightjar goes on from the branch.`
];

// A person stopped this one Build from the Fleet (docs/adr/0021), which leaves the Feature with needs a person: that comes off as the Go goes on.
export const fleetStoppedStep = (n: SignalNames): NextStep => [
	'Settle whatever made you stop the Build, on the branch or in the Tickets.',
	`${HAND_BACK} on this Feature, remove ${tag(n.human)} and add ${tag(n.go)} ${KEEP}. Nightjar goes on from the branch.`
];

// A run ended without an outcome and a later run took the Feature in (docs/adr/0024): the reason it recorded may name something to settle, and the Go builds it again from the branch.
export const strandedStep = (n: SignalNames): NextStep => [
	STRANDED_WHY,
	`${HAND_BACK} ${featureGo(n)} Nightjar builds the Feature again, going on from the branch.`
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

// A Next step's line as a page words it; `shown` when the page shows the recorded reason over the step.
export function pageStepLine(line: string, o: { readonly shown: boolean }): string {
	const worded = ON_PAGE.get(line);
	if (worded !== undefined) return worded(o.shown);
	for (const [pattern, said] of BLOCKING_ON_PAGE) {
		if (pattern.test(line)) return line.replace(pattern, said);
	}
	// a line an older or newer Nightjar worded for its comment: what it calls "above" is over it there, never on the page, but for the reason, which the page shows over the step
	if (o.shown && line.startsWith('Read the reason above')) return line;
	return line.replace(/^(Read|Answer|Fix) (the [\w -]+?|why) above\b/, `$1 $2 ${IN_COMMENT}`);
}
