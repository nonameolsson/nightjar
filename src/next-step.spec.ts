import { describe, expect, it } from 'vitest';
import * as next from './next-step.js';
import { DEFAULT_SIGNAL_NAMES, type SignalNames } from './signals.js';

const names = DEFAULT_SIGNAL_NAMES;
const renamed: SignalNames = { ...names, go: 'run-it', ready: 'build-me', needsInfo: 'stuck' };

describe('what a Status note adds where no comment asks', () => {
	it('tells a person a pause asks nothing of them, and when Nightjar goes on', () => {
		expect(next.pausedNote(true)).toBe('Nightjar continues by itself, so you have nothing to do.');
		expect(next.pausedNote(false)).toContain('the next time it runs, so you have nothing to do');
	});

	it('tells a person how to have a Feature they closed built after all', () => {
		expect(next.closedNote(renamed)).toContain('reopen it and add the label `run-it`');
	});

	it('tells a person how a stopped Feature goes on, in the repo’s own names', () => {
		expect(next.stoppedNote(renamed, false)).toContain('add the label `run-it`');
		expect(next.stoppedNote({ ...renamed, human: 'mine' }, true)).toContain(
			'swap the label `mine` for `run-it`'
		);
	});
});

describe('the Next step of an Exploration', () => {
	it('offers to have the fix built or to explore again, each with what it leads to', () => {
		const [build, again, ...more] = next.exploredStep(renamed, true);
		expect(build).toMatch(/^\*\*Have the fix built:\*\* .*add the label `run-it`\. Nightjar then /);
		expect(again).toMatch(/^\*\*Explore again:\*\* reply here .*`factory-explore`.*Nightjar then /);
		expect(more).toEqual([]);
	});

	it('offers no fix to build when the write-up proposes none', () => {
		expect(next.exploredStep(names, false)).toEqual([next.exploredStep(names, true)[1]]);
	});

	it('says what to fix and how to explore again after no answer', () => {
		const [fix, again] = next.exploreFailedStep(names);
		expect(fix).toContain('Fix what the reason above names');
		expect(again).toMatch(/^Add the label `factory-explore` again .*Nightjar then /);
	});
});

describe('the reason of a hand-back for a branch someone pushed to', () => {
	it('is known again from its words, and no other reason is taken for it', () => {
		expect(next.saysBranchMoved(next.branchMovedWhy('factory/4-x'))).toBe(true);
		expect(next.saysBranchMoved('it has had its 3 Conflict fixes')).toBe(false);
	});

	it('takes no Conflict fix that gave up for it, though its Session’s words end the same way', () => {
		expect(next.saysBranchMoved('Conflict fix 1 gave up:  moved on the Code host')).toBe(false);
	});
});

describe('a Next step as a page words it', () => {
	// lines an earlier release wrote, which a status file may still hold
	const loneFix = "Edit this issue's body to fix each fault above.";
	const outOfReach =
		'Fix what the reason above names, or say in a comment here why the Feature is buildable.';
	const answerHere = 'Answer the questions above in a comment here.';
	const buildIt = 'Build it yourself, or answer the questions above and make the Ticket clear.';
	const failingChecks =
		'Read the failing Pull checks above and fix them on the branch, or review the pull request: Nightjar leaves a pull request alone for good once a person pushes to it, reviews it or comments on it.';
	const feedbackWhy =
		'Read why above: answer the feedback yourself on the pull request, or make it clear enough to act on there.';
	const fixCause = 'Fix the cause named above.';
	const fixFault =
		'Fix what the fault above names first: in the repo, in its setup, or on the machine that ran Nightjar.';
	const strandedWhy =
		'Read what the run last recorded above, and settle it first if it names something to fix.';

	const ticketFix = "Edit this Ticket's body to fix each fault above.";
	const reviewIssues =
		"Read the issues above and fix the ones that are right on the branch, or review the pull request: the Review is Nightjar's own and can be wrong.";

	// every line a comment pointed "above" or "here" with
	const pointing = [
		answerHere,
		buildIt,
		ticketFix,
		loneFix,
		fixCause,
		outOfReach,
		failingChecks,
		reviewIssues,
		feedbackWhy,
		fixFault,
		strandedWhy,
		'Here, swap the label `needs-info` for `factory-go`. Nightjar then continues.'
	];

	it.each(pointing)('words "%s" for where it is shown, with no "above" or "here"', (line) => {
		for (const shown of [true, false]) {
			const said = next.pageStepLine(line, { shown });
			expect(said).not.toBe(line);
			expect(said).not.toMatch(/\babove\b|\bhere\b/);
		}
	});

	it('points at the reason where the page shows it over the step, else at the comment on the Tracker, and never into a fold', () => {
		expect(next.pageStepLine(fixCause, { shown: true })).toBe('Fix the cause it stopped on.');
		expect(next.pageStepLine(fixCause, { shown: false })).toBe(
			"Fix the cause named in Nightjar's comment on the Tracker."
		);
		expect(next.pageStepLine(fixFault, { shown: true })).toMatch(/^Fix what the fault names first/);
		expect(next.pageStepLine(fixFault, { shown: false })).toMatch(
			/^Fix what the fault in Nightjar's comment on the Tracker/
		);
	});

	it("points a Ticket's or a Lone issue's contract faults at the reason the page shows, else at the comment on the Tracker", () => {
		expect(next.pageStepLine(ticketFix, { shown: true })).toBe(
			"Edit the Ticket's body to fix each fault it names."
		);
		expect(next.pageStepLine(ticketFix, { shown: false })).toBe(
			"Edit the Ticket's body to fix each fault named in Nightjar's comment on the Tracker."
		);
		expect(next.pageStepLine(loneFix, { shown: true })).toBe(
			"Edit the issue's body to fix each fault it names."
		);
		expect(next.pageStepLine(loneFix, { shown: false })).toBe(
			"Edit the issue's body to fix each fault named in Nightjar's comment on the Tracker."
		);
	});

	it('points the reason a Stranded run last recorded at the page that shows it, else at the comment on the Tracker', () => {
		expect(next.pageStepLine(strandedWhy, { shown: true })).toBe(
			'Read what the run last recorded, and settle it first if it names something to fix.'
		);
		expect(next.pageStepLine(strandedWhy, { shown: false })).toBe(
			"Read what the run last recorded, in Nightjar's comment on the Tracker, and settle it first if it names something to fix."
		);
	});

	it("points the Review's issues and the failing Pull checks at the pull request that holds them", () => {
		expect(next.pageStepLine(reviewIssues, { shown: true })).toMatch(
			/^Read the Review's issues in the pull request and fix/
		);
		expect(next.pageStepLine(failingChecks, { shown: true })).toMatch(
			/^Read the failing Pull checks on the pull request and fix/
		);
	});

	it('names where to read the branch a comment calls "that branch", which its Next step does not', () => {
		expect(
			next.pageStepLine('**Continue by hand:** copy over what you want from that branch.', {
				shown: true
			})
		).toBe(
			"**Continue by hand:** copy over what you want from the local branch that Nightjar's comment on the Tracker names."
		);
	});

	it('names the machine a setup step calls "there", which its headline does on the comment alone', () => {
		expect(next.pageStepLine('Run `npm ci` there and fix what it reports.', { shown: true })).toBe(
			'Run `npm ci` on that machine and fix what it reports.'
		);
	});

	it('words each Next step line an earlier release wrote for a Blocking Feature so it says what each id is on a card', () => {
		const said = (line: string) => next.pageStepLine(line, { shown: true });
		expect(said('Give #471 the Go.')).toBe('Give Feature #471 the Go.');
		expect(said('Wait for it, then give the Go again.')).toBe(
			'Wait for the Blocking Feature, then give the Go again.'
		);
		expect(said('Merge #520, then give the Go again.')).toBe(
			'Merge pull request #520, then give the Go again.'
		);
		expect(said('See to #471, which waits on a person.')).toBe(
			'See to Feature #471, which waits on a person.'
		);
		for (const kept of [
			'Close #472, then give the Go again.',
			'Give its Feature the Go.',
			'Merge its pull request, then give the Go again.'
		]) {
			expect(said(kept)).toBe(kept);
		}
	});

	it('drops the "here" of a Hand-back comment’s own lines, which the page is not', () => {
		expect(
			next.pageStepLine(
				'Swap the label `needs-info` for `factory-go` here. Nightjar then builds all 4 Tickets.',
				{ shown: true }
			)
		).toBe('Swap the label `needs-info` for `factory-go`. Nightjar then builds all 4 Tickets.');
		expect(
			next.pageStepLine('**Change it:** edit the Feature, or reply here if Nightjar is wrong.', {
				shown: true
			})
		).toBe('**Change it:** edit the Feature, or reply on the Tracker if Nightjar is wrong.');
	});

	it('points the reply a question comment asks for at the Tracker, which the page is not', () => {
		const said = (line: string) => next.pageStepLine(line, { shown: true });
		expect(said('Reply here.')).toBe(
			"Reply on the Tracker to the questions in Nightjar's comment."
		);
		expect(said('Reply here, then swap the label `needs-info` for `factory-go`.')).toBe(
			"Reply on the Tracker to the questions in Nightjar's comment, then swap the label `needs-info` for `factory-go`."
		);
		expect(said('**Make it clear:** edit the Ticket to answer the questions. Then swap.')).toBe(
			"**Make it clear:** edit the Ticket to answer the questions in Nightjar's comment on the Tracker. Then swap."
		);
	});

	it('keeps a line that is true on the page too, and a line it does not know but for what that line calls above', () => {
		const kept = [
			// the card shows a Ticket's reason above the Next step
			'Read the reason above and fix what it names, or edit the Ticket.',
			'A line an older Nightjar wrote.'
		];
		for (const line of kept) expect(next.pageStepLine(line, { shown: true })).toBe(line);
		// the page shows no issues over the step, so an older line's "above" says where they are
		expect(
			next.pageStepLine('Read the issues above and fix them on the branch.', { shown: true })
		).toBe("Read the issues in Nightjar's comment on the Tracker and fix them on the branch.");
		expect(next.pageStepLine(kept[0] ?? '', { shown: false })).toContain(
			"Read the reason in Nightjar's comment on the Tracker"
		);
	});
});
