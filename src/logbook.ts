// The Logbook (GLOSSARY.md): each decision Nightjar made on a Feature between its Sessions, one append-only file per Feature under .factory/logbook/. The Sessions themselves stay in the ledger; `logbook-reader.ts` joins the two.
import { appendFileSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import { CAUSES } from './cause.js';
import { STOP_CAUSES } from './fix-stop.js';
import { handedBlockedShape, handedReviewShape, handedStepsShape } from './handed-review.js';
import { MOVE_REASONS } from './login-moves.js';
import { ISSUE_FIXERS, PREFLIGHT_ANSWERS, PRIOR_OUTCOMES, REVIEW_AXES } from './prompt.js';
import { PROOF_VERDICTS } from './proof.js';
import { SIGNALS } from './signals.js';
import type { NoteState } from './status-note.js';
import { PICK_RULES, TAKE_OUTCOMES } from './takes.js';
import type { ItemId } from './tracker.js';
import { GUARDS, TRIPWIRE_CALLS } from './tripwires.js';

// `fix` is left out of the entries logged before issues said who fixes them, and `axis` of those logged before the Review had axes
const Issue = z.object({
	file: z.string(),
	line: z.number().optional(),
	problem: z.string(),
	fix: z.enum(ISSUE_FIXERS).optional(),
	axis: z.enum(REVIEW_AXES).optional(),
	// why the Review after a round calls it still there
	why: z.string().optional()
});

// The writes a run owes a Feature when the Tracker refuses them while it lets the Feature go, in the order it makes them.
export const OWED_WRITES = ['note', 'signal', 'comment', 'working'] as const;
export type OwedWrite = (typeof OWED_WRITES)[number];

const NOTE_STATES = [
	'shelf',
	'queue',
	'building',
	'waiting',
	'paused',
	'pull',
	'merged',
	'stopped'
] as const satisfies readonly NoteState[];

// Why a Feature was handed back (cause.ts): left out of entries logged before Causes were, and a Cause this code does not know, as a newer Nightjar's, reads as none rather than losing the entry
const CauseField = z.enum(CAUSES).optional().catch(undefined);

// A Status note as the run meant to write it (`NoteWrite`), kept so the note owed can be written again whole.
const OwedNote = z.object({
	state: z.enum(NOTE_STATES).optional(),
	until: z.string().optional(),
	sentence: z.string(),
	shown: z.string().optional(),
	mergedAt: z.string().optional(),
	tickets: z
		.array(
			z.object({
				id: z.string(),
				title: z.string(),
				state: z.enum(['built', 'building', 'waiting']),
				why: z.string().optional(),
				handBack: z.string().optional()
			})
		)
		.readonly(),
	pull: z.object({ url: z.string() }).nullable(),
	next: z.array(z.string()).readonly().nullable(),
	session: z.string().nullable(),
	// the commit the note names (`StatusNote.commit`)
	commit: z.string().optional(),
	cause: CauseField,
	// the Hand-back steps the note lists (`NoteStep`)
	steps: z
		.array(
			z.object({
				cause: z.enum(CAUSES),
				title: z.string(),
				why: z.string(),
				said: z.string().optional(),
				act: z.string(),
				read: z.array(z.object({ text: z.string(), url: z.string() })).readonly(),
				done: z.literal(true).optional()
			})
		)
		.readonly()
		.optional()
});

// Where a fault happened, as structure: a `FaultPlace` (src/fault.ts) as is, so a reader never has to take it from the fault's sentence.
const FaultWhere = z.discriminatedUnion('kind', [
	z.object({ kind: z.literal('setup') }),
	z.object({ kind: z.literal('preflight') }),
	z.object({ kind: z.literal('ticket'), ticket: z.string() }),
	z.object({
		kind: z.literal('step'),
		workflow: z.string().nullable(),
		ticket: z.string().nullable()
	}),
	z.object({ kind: z.literal('review') }),
	z.object({ kind: z.literal('reviewRound'), round: z.number() }),
	z.object({ kind: z.literal('feedback') }),
	z.object({ kind: z.literal('pull') }),
	z.object({ kind: z.literal('pullFix'), round: z.number().nullable() }),
	z.object({ kind: z.literal('conflictFix'), round: z.number().nullable() })
]);

// What Nightjar decided, by kind; each kind's own fields beside it.
const DecisionSchema = z.discriminatedUnion('kind', [
	// the build began: by the Go, or by a request for changes on its pull request, whose id is `asked`
	z.object({
		kind: z.literal('buildStarted'),
		by: z.enum(['go', 'feedback']),
		asked: z.string().optional(),
		branch: z.string(),
		// the branch `branch` is cut from; older entries lack it
		base: z.string().optional(),
		// the Feature's Workflow, null with none
		workflow: z.string().nullable(),
		// the Workflow's Steps, each at its point, and for a Step with an `until` the most rounds it may run; older entries lack it
		steps: z
			.array(
				z.object({
					name: z.string(),
					point: z.enum(['afterEachTicket', 'afterAllTickets']),
					rounds: z.number().optional()
				})
			)
			.optional(),
		// `review.fixRounds` as this run saw it: the fixes its Review may make, so at most one more round than that; left out where the Review is off, and in an entry from before builds recorded it
		reviewFixRounds: z.number().optional()
	}),
	// factory.json's setup command ran in a new worktree; with `again: 'check'` it ran again in the Feature's worktree because a red check named no failing test, at most once in a build, and `checkAfter` says whether the check then passed (`green`) or was still red; `checkAfter` is left out when the setup failed and no check ran, or a person stopped the run before the check ended
	z.object({
		kind: z.literal('setup'),
		command: z.string(),
		ok: z.boolean(),
		again: z.literal('check').optional(),
		checkAfter: z.enum(['green', 'red']).optional()
	}),
	// the Base merge a build run makes before its first Ticket (docs/adr/0034): `base`, the ref it merged in, was taken into the branch as one commit (`merged`), or the merge would have conflicted and was undone, the branch left as it stood (`undone`). `handedBack` marks an undone merge on a branch whose pull request merged and whose merged work is not taken in: the Go was handed back, and the build did not go on (docs/adr/0062); left out otherwise. A run whose branch holds the base writes none.
	z.object({
		kind: z.literal('baseMerge'),
		end: z.enum(['merged', 'undone']),
		base: z.string(),
		handedBack: z.literal(true).optional()
	}),
	// the catch-up a build run makes for a branch whose pull request a person merged: the base `base` that holds the merge was taken into the branch (`merged`), the branch's later work clashed with it and the branch was left as it stood (`conflicts`), or there was nothing to take in (`none`). A branch with no merged pull request writes none.
	z.object({
		kind: z.literal('catchUp'),
		end: z.enum(['merged', 'conflicts', 'none']),
		base: z.string()
	}),
	// a Ticket's build began; `title` is the Ticket's as the Tracker gave it then, left out of entries logged before titles were
	z.object({ kind: z.literal('ticketStarted'), title: z.string().optional() }),
	// the Ticket's one commit on the branch; `alreadyDone` when that commit has no change in it, because the branch already did the Ticket's work and the check was green on it
	z.object({
		kind: z.literal('ticketBuilt'),
		commit: z.string(),
		alreadyDone: z.literal(true).optional()
	}),
	// one Take of a Ticket with a Takes line, the `take`th of `of`: the model it ran on (null when nothing named one), how it ended, its fix rounds, the lines its commit changes against the commit the Takes started from, and the side branch its commit is kept on (null for a Take that left none). The winner's side branch is deleted once `picked` names it. `workflow` names the Workflow whose `takes` gave the Ticket its Takes; left out when the Ticket's own line did.
	z.object({
		kind: z.literal('take'),
		take: z.number(),
		of: z.number(),
		workflow: z.string().optional(),
		model: z.string().nullable(),
		outcome: z.enum(TAKE_OUTCOMES),
		why: z.string().optional(),
		rounds: z.number(),
		lines: z.number(),
		branch: z.string().nullable()
	}),
	// the Take whose commit became the Ticket's, and the rule that picked it: `judge` with the judge's `reason`, else the fixed rule's, with `unjudged`, why the judge left the pick to it, when a judge ran
	z.object({
		kind: z.literal('picked'),
		take: z.number(),
		rule: z.enum(PICK_RULES),
		reason: z.string().optional(),
		unjudged: z.string().optional()
	}),
	// one run of the check on the Feature's branch (src/branch-check.ts), whatever came of it: `run` says whether it was a check of the work, the repeat after `setup` ran again (`afterSetup`) or a Flake re-run, `end` how it ended (`broken` for a check that could not run), `durationMs` how long it took, and `waitedMs` how long it waited for its Turn before that, 0 when it started at once (entries from before the wait was recorded lack it). One that was skipped counts as `green`, and has why in `skipped` in place of both. One a person's stop cut short writes none, and neither did a run from before checks were logged.
	z.object({
		kind: z.literal('check'),
		run: z.enum(['work', 'afterSetup', 'flakeRerun']),
		end: z.enum(['green', 'red', 'broken']),
		durationMs: z.number().optional(),
		waitedMs: z.number().optional(),
		skipped: z.string().optional()
	}),
	// the check failed, and `report`, the gate report as handed over, starts fix round `round` of `rounds`
	z.object({
		kind: z.literal('checkRed'),
		report: z.string(),
		round: z.number(),
		rounds: z.number()
	}),
	// factory.json's quickCheck, `command`, failed before the check ran, and `report`, its output as handed over, starts Quick round `round` of `rounds`
	z.object({
		kind: z.literal('quickRed'),
		command: z.string(),
		report: z.string(),
		round: z.number(),
		rounds: z.number()
	}),
	// the check was red on failing tests none in a file the Feature changed, and its re-run on the same commit was green: `tests` are the flaky ones, and no fix round was spent
	z.object({ kind: z.literal('flaky'), tests: z.array(z.string()) }),
	// the check on the base commit the branch holds, `base`, as a red check on the Feature's work was first judged by it (docs/adr/0029): one on record judges any red check that names failing tests, and one is run when a Flake re-run or a fix round leaves only tests outside the Feature's change red. `tests` are the tests it failed, whichever files they are in; `reason` says why it gave no answer; `verdicts` judge each failing test the base's (red on the base too, outside the Feature's change, no fix round) or the Feature's own (one the base passes, or any inside its change); `shared` when another Ticket or Feature on that commit ran it; `durationMs` is how long it took, its `setup` too, left out of a shared one and of entries logged before it was kept
	z.object({
		kind: z.literal('baseRun'),
		base: z.string(),
		outcome: z.enum(['red', 'green', 'none']),
		reason: z.enum(['setup', 'broken', 'unnamed']).optional(),
		tests: z.array(z.string()),
		verdicts: z.array(z.object({ test: z.string(), on: z.enum(['base', 'feature']) })),
		shared: z.boolean(),
		durationMs: z.number().optional()
	}),
	// the entry's Ticket's Proof run on the base commit `base`: how many of its test files were proven, not proven and not run, and each file's verdict, with why one was not run. With `round` it is a Review round's run, whose entry holds that round's files alone, and names the Feature for a file no Ticket is named for
	z.object({
		kind: z.literal('proof'),
		base: z.string(),
		round: z.number().optional(),
		proven: z.number(),
		notProven: z.number(),
		notRun: z.number(),
		files: z.array(
			z.object({
				file: z.string(),
				verdict: z.enum(PROOF_VERDICTS),
				reason: z.string().optional()
			})
		)
	}),
	// the fix rounds ended with the check still red: `cause` is the limit that ended them, after `rounds` of the `limit` rounds, with `spent` of the `cap` dollars
	z.object({
		kind: z.literal('fixStopped'),
		cause: z.enum(STOP_CAUSES),
		rounds: z.number(),
		limit: z.number(),
		spent: z.number(),
		cap: z.number()
	}),
	// the work was not kept: on the attempt branch `branch`, or on none when it left nothing
	z.object({ kind: z.literal('thrownAway'), branch: z.string().nullable(), why: z.string() }),
	// how one Step of the Workflow ended: done, ran every round with its condition unmet, or not done
	z.object({
		kind: z.literal('stepVerdict'),
		workflow: z.string(),
		step: z.string(),
		verdict: z.enum(['done', 'unmet', 'undone']),
		why: z.string().optional(),
		rounds: z.number().optional(),
		left: z.array(z.string())
	}),
	// a round of a Step with an `until` ended: round `round` of the `rounds` the Step may run, whether its condition `holds` after it, and what is `left` to do (the Step's own list). The Step's last round is followed by its stepVerdict.
	z.object({
		kind: z.literal('stepRound'),
		workflow: z.string(),
		step: z.string(),
		round: z.number(),
		rounds: z.number(),
		holds: z.boolean(),
		left: z.array(z.string())
	}),
	// the build's capture of the Feature's pages before its Review: the screenshots `taken` and `notTaken`; `skipped`, with `why`, when no file the branch changes matches the Workflow's capture.changed, so nothing was served or taken
	z.object({
		kind: z.literal('capture'),
		taken: z.number(),
		notTaken: z.number(),
		skipped: z.boolean().optional(),
		why: z.string().optional()
	}),
	// what the Preflight answered; a null answer is one that gave none, with `why`, and the build went on. `questions` (each cut to 500 characters) are the questions of a `questions` answer, and `reason` is the reason of an `out of reach` one; entries logged before the Logbook kept them lack both.
	z.object({
		kind: z.literal('preflight'),
		answer: z.enum(PREFLIGHT_ANSWERS).nullable(),
		why: z.string().optional(),
		questions: z.array(z.string()).optional(),
		reason: z.string().optional()
	}),
	// one axis of the Review: its verdict, which Nightjar decides from its issues, and the issues; a null verdict is an axis that did not finish. An entry logged before the Review had axes has no axis.
	z.object({
		kind: z.literal('review'),
		axis: z.enum(REVIEW_AXES).optional(),
		verdict: z.enum(['approve', 'changes']).nullable(),
		summary: z.string().nullable(),
		issues: z.array(Issue),
		// on a Review after a Review round: the last Review's issues, each fixed or still there, and its Advisory issues; left out of a Review of the whole branch, and of older entries
		prior: z.array(Issue.extend({ outcome: z.enum(PRIOR_OUTCOMES) })).optional(),
		advisory: z.array(Issue).optional()
	}),
	// a Review round `round` of the build, in the Session of the entry: how it ended, `why` for one thrown away, paused or stopped, and the issues it `declined`, each with the round's reason (empty when it declined none, or ended before it said). The issues it fixed are not listed: one missing from the next Review was fixed.
	z.object({
		kind: z.literal('reviewRound'),
		round: z.number(),
		end: z.enum(['fixed', 'thrownAway', 'paused', 'stopped']),
		// the round's commit, on a `fixed` end that changed a file; left out of a round that declined every issue, and of entries logged before it was kept
		commit: z.string().optional(),
		why: z.string().optional(),
		declined: z.array(
			z.object({
				file: z.string(),
				line: z.number().optional(),
				problem: z.string(),
				axis: z.enum(REVIEW_AXES).optional(),
				reason: z.string()
			})
		)
	}),
	// an axis of the Review that ran no Session: Standards, when the base branch has none of the files it reviews against. It has no ledger line, so this entry is all the views have of it.
	z.object({ kind: z.literal('reviewSkipped'), axis: z.enum(REVIEW_AXES) }),
	// a Signal put on (`on`) or taken off the Feature, or off the entry's Ticket; `pid`, on working put on the Feature, is the process of the run that took it, so a later run can tell whether it still runs (left out of the entries logged before it was kept)
	z.object({
		kind: z.literal('signal'),
		signal: z.enum(SIGNALS),
		on: z.boolean(),
		pid: z.int().optional()
	}),
	// the Tracker refused to put the Nightjar mark on the Feature, or with `on` set to `pull` the Code host refused it on the Feature's draft pull request, `why`; the build went on, and the next touch tries it again. It is no owed write.
	z.object({ kind: z.literal('markFailed'), why: z.string(), on: z.literal('pull').optional() }),
	// the Code host refused to ask the owner `reviewer` for a review of the Feature's draft pull request, `why`, when the draft opened or when Publish took it out of draft (docs/adr/0051); the build went on. It is no owed write and no fault.
	z.object({
		kind: z.literal('reviewRequestFailed'),
		reviewer: z.string(),
		when: z.enum(['opened', 'published']),
		why: z.string()
	}),
	// the Tracker refused to write the Feature's Standing, or the entry's Ticket's, `standing`, to its own status (factory.json's `issueStatus`, docs/adr/0043), `why`; the build went on, and the next change of Standing writes it again. It is no owed write.
	z.object({
		kind: z.literal('mirrorFailed'),
		standing: z.enum(['queue', 'building', 'waiting', 'pull']),
		why: z.string()
	}),
	// the Feature's draft pull request: a new one, or the branch's open one with a new body
	z.object({ kind: z.literal('pullOpened'), url: z.string(), created: z.boolean() }),
	// the run paused; `until`, as an ISO date, is when it goes on, for a pause on a Rate limit, which the run waits out; with the entry's Session, that Session was cut off by Claude's usage limit and its work kept for it to go on
	z.object({ kind: z.literal('paused'), why: z.string(), until: z.string().optional() }),
	// the entry's Session, which Claude's usage limit cut off, goes on after the reset as the same piece of work: the Logbook's Pause stands between its two halves
	z.object({ kind: z.literal('sessionResumed') }),
	// the Feature's work moved on the person's Login pool as the entry's Session started, from the login `from` to `to`, each by its entry in the pool and never its account; `why` is what holds the login left (src/login-moves.ts), with its Pause's usage window and end where a Pause does
	z.object({
		kind: z.literal('loginMoved'),
		from: z.string(),
		to: z.string(),
		why: z.enum(MOVE_REASONS),
		window: z.enum(['fiveHour', 'weekly']).nullable().optional(),
		until: z.string().optional()
	}),
	// a Feedback round of the Session in the entry: the Feedback ids it answered, and those it left with the reason for each
	z.object({
		kind: z.literal('feedbackRound'),
		end: z.enum(['answered', 'thrownAway', 'paused', 'stopped']),
		// the commit that answers, on an `answered` end
		commit: z.string().optional(),
		// why the round was thrown away, paused or stopped
		why: z.string().optional(),
		answered: z.array(z.string()),
		// the ids among `answered` whose piece the Session said needed no change; left out when none did
		noChange: z.array(z.string()).optional(),
		// what each answered piece said, so a person and the Retro can read it after the pull request is gone: its id, author and text cut to 500 characters; left out of an entry logged before it was kept, and of a round that answered nothing
		feedback: z
			.array(z.object({ id: z.string(), author: z.string(), text: z.string() }))
			.optional(),
		left: z.array(z.object({ id: z.string(), why: z.string() }))
	}),
	// a Pull-check fix round `round` of `rounds` on the draft pull request, started by the Pull checks `failing`; `why` is what stopped it short of a push, for `diverged` where its fix was set aside because a person pushed first, or for `faulted` the fault its push failed on
	z.object({
		kind: z.literal('pullFix'),
		round: z.number(),
		rounds: z.number(),
		failing: z.array(z.object({ check: z.string(), job: z.string(), step: z.string() })),
		end: z.enum(['pushed', 'gaveUp', 'paused', 'stopped', 'diverged', 'faulted']),
		why: z.string().optional(),
		// the commit a `pushed` round pushed, so the Retro counts it as Nightjar's; left out of an entry logged before it was kept
		commit: z.string().optional()
	}),
	// Conflict fix `round` of `rounds` on the draft pull request, its merge stopped on the files `conflicting` (none for a merge with no conflict), ending as a Pull-check fix round does
	z.object({
		kind: z.literal('conflictFix'),
		round: z.number(),
		rounds: z.number(),
		conflicting: z.array(z.string()),
		end: z.enum(['pushed', 'gaveUp', 'paused', 'stopped', 'diverged', 'faulted']),
		why: z.string().optional(),
		// the merge commit a `pushed` round pushed, as a Pull-check fix round's
		commit: z.string().optional()
	}),
	// the Feature was made by the Source `source` through `nightjar intake`; `key` is what the Source calls the event, when it has one
	z.object({ kind: z.literal('madeBySource'), source: z.string(), key: z.string().optional() }),
	// the Source's event came again while the Feature was open, and intake said so on it: the count of events since its last comment
	z.object({ kind: z.literal('happenedAgain'), source: z.string(), times: z.number() }),
	// the alert group of an alertmanager Source's open Feature was gone from a poll that read, and intake said it resolved on the Feature; no Signal changed and nothing closed
	z.object({ kind: z.literal('resolved'), source: z.string() }),
	// the Source assigned the Feature to `owner` and gave it the Go
	z.object({ kind: z.literal('standingGo'), source: z.string(), owner: z.string() }),
	// a run left the Feature alone: its `**Repo:**` line names another repo than the run builds in; its Signals and Tracker stay as they were
	z.object({ kind: z.literal('skipped'), why: z.string() }),
	// a run took the Go that `by`, a trusted person, gave the Ticket `from` off it, and put it on this Feature, which it builds; `already` when the Feature carried the Go, so the Ticket's was only taken off
	z.object({
		kind: z.literal('goMoved'),
		from: z.string(),
		by: z.string(),
		already: z.boolean().optional()
	}),
	// the Feature, or the entry's Ticket, handed to a person with needs info or needs a person, and its Cause. A Feature handed back for its Review also records what the Review left (`HandedReview`, src/status-shape.ts), one with Tickets that wait on Blocking Features their ids (`HandedBlocked`), and one a build's end handed back every move it asks, in order, the first of them its Cause (`HandedSteps`); older entries lack them, and an entry without steps reads as one step of its Cause (`stepsOf`, src/cause.ts).
	z.object({
		kind: z.literal('handed'),
		to: z.enum(['needsInfo', 'human']),
		why: z.string(),
		cause: CauseField,
		...handedReviewShape,
		...handedBlockedShape,
		...handedStepsShape
	}),
	// a Go given while steps of the last hand-back still waited, which started no build (docs/adr/0066): `steps` names each open one, in their order. No `buildStarted` goes with it, so the hand-back stays the Feature's last.
	z.object({ kind: z.literal('goRefused'), steps: z.array(z.string()).readonly() }),
	// a Tripwire (docs/adr/0050) the build found on the branch it pushed, and showed a person as it handed the Feature back: its file, the file's content id at that commit (git's blob id; null for a file the branch deleted), whether a guarded path or an added line `tripped` it, and why the path is guarded or which pattern the added line, `line`, holds
	z.object({
		kind: z.literal('tripwire'),
		file: z.string(),
		content: z.string().nullable(),
		tripped: z.enum(['path', 'pattern']),
		guard: z.enum(GUARDS).optional(),
		line: z.number().optional(),
		pattern: z.string().optional()
	}),
	// a person's call on a Tripwire, made on the Feature page of `nightjar ui` (docs/adr/0066): `keep` the change to `file`, whose content id was `content` (null for a file the branch deleted), which lifts its Tripwire while the file has that content, or `undo` it, which the next build does as a commit of its own; `by` is who made the call, and the entry's `at` when
	z.object({
		kind: z.literal('tripwireCall'),
		file: z.string(),
		content: z.string().nullable(),
		call: z.enum(TRIPWIRE_CALLS),
		by: z.string()
	}),
	// a person, `by`, took the Feature over with Take over in `nightjar ui` or over `nightjar mcp`: needs a person on, the Go off. It holds until the next `buildStarted`, whatever a build that still ran then handed back for (docs/adr/1601). One taken over by hand on the Tracker writes none.
	z.object({ kind: z.literal('takenOver'), by: z.string() }),
	// the build reverted `file` to its base on the branch, as a person's call to undo it asked, before anything else it did: `commit` is the short id of the commit that did it, left out where the file already stood as its base
	z.object({
		kind: z.literal('tripwireUndone'),
		file: z.string(),
		commit: z.string().optional()
	}),
	// a person stopped the Build, from the Fleet (docs/adr/0021) or with Ctrl-C (docs/adr/0030): its Session ended, the Tickets committed before it stayed on the branch, and the Feature waits on them with needs a person. With `by`, a person merged the Feature's pull request, or closed the Feature, while the Build ran, whether or not they stopped it after, so it opened no draft and waits on no one
	z.object({ kind: z.literal('stopped'), by: z.enum(['merged', 'closed']).optional() }),
	// a fault stopped the build: where, as the comment says it (and as `where`, structure), its message, whether it looks like one that goes away by itself, its Cause, and its stack trace, which stays here and never goes to the Tracker
	z.object({
		kind: z.literal('fault'),
		place: z.string(),
		// the same place as structure (the kind of work and its round); entries logged before it lack it
		where: FaultWhere.optional(),
		why: z.string(),
		passing: z.boolean(),
		cause: CauseField,
		stack: z.string().optional()
	}),
	// the build stopped on a passing fault, and the run tries it again on its own (docs/adr/0038): it was try `attempt` of `of`, the Go is back on, and the run takes the Feature again no sooner than `until`, an ISO date; `why` is the fault's message
	z.object({
		kind: z.literal('retry'),
		why: z.string(),
		attempt: z.number(),
		of: z.number(),
		until: z.string()
	}),
	// the Tracker refused a write the run makes as it lets the Feature go, so the run owes it and makes it on its next tick: `what` is the write, `why` the Tracker's refusal, and the one of `note` (the Status note), `signal` (the Signal the Feature ends on) or `comment` (its text) that matches `what` is what to write again; `working` carries nothing
	z.object({
		kind: z.literal('owed'),
		what: z.enum(OWED_WRITES),
		why: z.string(),
		note: OwedNote.optional(),
		signal: z.enum(['go', 'needsInfo', 'human']).optional(),
		comment: z.string().optional()
	}),
	// the run made a write the Logbook says it owed
	z.object({ kind: z.literal('paid'), what: z.enum(OWED_WRITES) }),
	// a later run took in the Feature the run that put working on it at `started` left Stranded (docs/adr/0024): needs info on, the Status note and a comment saying `why`, the last thing that run recorded, and whether its branch's head was `pushed`. It ends that run.
	z.object({
		kind: z.literal('stranded'),
		started: z.string(),
		why: z.string(),
		pushed: z.boolean()
	})
]);

export type Decision = z.infer<typeof DecisionSchema>;

// Where an entry belongs: the Ticket and the Session it is about, where it has them.
export interface Place {
	readonly ticket?: ItemId;
	readonly session?: string;
	// written by a Conflict fix of a draft whose Feature was handed back (docs/adr/1601), so it is no end of that hand-back
	readonly whileHandedBack?: true;
}

// One line of a Feature's Logbook file.
export type LogbookEntry = Decision & Place & { readonly at: string; readonly feature: ItemId };

const EntrySchema = DecisionSchema.and(
	z.object({
		at: z.string(),
		// a number in a hand-written line
		feature: z.union([z.string(), z.int()]).transform(String),
		ticket: z.union([z.string(), z.int()]).transform(String).optional(),
		session: z.string().optional(),
		whileHandedBack: z.literal(true).optional().catch(undefined)
	})
);

export interface Logbook {
	// adds one entry to its Feature's Logbook
	write(entry: LogbookEntry): void;
	// the Feature's entries, oldest first; null when the Feature has no Logbook at all
	read(feature: ItemId): readonly LogbookEntry[] | null;
	// the Features that have a Logbook; a run reads them at its start for the writes an earlier run owed
	features?(): readonly ItemId[];
}

export const logbookFolder = (root: string) => join(root, '.factory', 'logbook');

// One file per Feature; an id is made safe as a file name, so a key like `PROJ-1` or `a/b` stays one file.
export const logbookPath = (root: string, feature: ItemId) =>
	join(logbookFolder(root), `${encodeURIComponent(feature)}.jsonl`);

// The entries of a Logbook file's text that parse, and how many lines were dropped (not JSON, or failing the schema). Never throws.
export function parseLogbookCounted(text: string): {
	entries: LogbookEntry[];
	unreadable: number;
} {
	const entries: LogbookEntry[] = [];
	let unreadable = 0;
	for (const line of text.split('\n')) {
		if (line.trim() === '') continue;
		let value: unknown;
		try {
			value = JSON.parse(line);
		} catch {
			unreadable++;
			continue;
		}
		const parsed = EntrySchema.safeParse(value);
		if (parsed.success) entries.push(parsed.data);
		else unreadable++;
	}
	return { entries, unreadable };
}

// The entries of a Logbook file's text that parse; a line that does not is skipped.
export function parseLogbook(text: string): LogbookEntry[] {
	return parseLogbookCounted(text).entries;
}

// A Feature's Logbook file, parsed with its dropped-line count; null when it has no file.
export function readLogbookCounted(
	root: string,
	feature: ItemId
): { entries: LogbookEntry[]; unreadable: number } | null {
	try {
		return parseLogbookCounted(readFileSync(logbookPath(root, feature), 'utf8'));
	} catch {
		return null;
	}
}

// The Logbook over the files under .factory/logbook/, written whether or not a terminal is attached.
export function fileLogbook(root: string): Logbook {
	return {
		write: (entry) => {
			const path = logbookPath(root, entry.feature);
			mkdirSync(dirname(path), { recursive: true });
			appendFileSync(path, `${JSON.stringify(entry)}\n`);
		},
		read: (feature) => {
			let text: string;
			try {
				text = readFileSync(logbookPath(root, feature), 'utf8');
			} catch {
				return null;
			}
			return parseLogbook(text);
		},
		features: () => {
			try {
				return readdirSync(logbookFolder(root))
					.filter((name) => name.endsWith('.jsonl'))
					.map((name) => decodeURIComponent(name.slice(0, -'.jsonl'.length)));
			} catch {
				return [];
			}
		}
	};
}

// the last parse of each Logbook file, so `nightjar ui` does not parse every file again on each poll
const parsed = new Map<
	string,
	{ readonly mtimeMs: number; readonly size: number; readonly entries: readonly LogbookEntry[] }
>();

function unchangedOrParsed(path: string): readonly LogbookEntry[] {
	try {
		const { mtimeMs, size } = statSync(path);
		const known = parsed.get(path);
		if (known?.mtimeMs === mtimeMs && known.size === size) return known.entries;
		const entries = parseLogbook(readFileSync(path, 'utf8'));
		parsed.set(path, { mtimeMs, size, entries });
		return entries;
	} catch {
		return [];
	}
}

// Every Logbook file under .factory/logbook/, by Feature: its entries, oldest first. A file whose name does not decode is skipped.
export function everyLogbook(root: string): Map<ItemId, readonly LogbookEntry[]> {
	const books = new Map<ItemId, readonly LogbookEntry[]>();
	let files: string[];
	try {
		files = readdirSync(logbookFolder(root));
	} catch {
		files = [];
	}
	for (const name of files) {
		if (!name.endsWith('.jsonl')) continue;
		let feature: string;
		try {
			feature = decodeURIComponent(name.slice(0, -'.jsonl'.length));
		} catch {
			continue;
		}
		books.set(feature, unchangedOrParsed(logbookPath(root, feature)));
	}
	return books;
}

// Writes one Feature's entries, dated by `now`.
export type Note = (entry: Decision & Place) => void;

export const noteFor =
	(logbook: Logbook, feature: ItemId, now: () => Date): Note =>
	(entry) => {
		logbook.write({ at: now().toISOString(), feature, ...entry });
	};
