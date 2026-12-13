import { describe, expect, it } from 'vitest';
import { blockingSteps, type BlockedTicket } from './blocking-words.js';
import * as next from './next-step.js';
import { DEFAULT_SIGNAL_NAMES, type SignalNames } from './signals.js';

// each Next step as the Tracker comment lays it out
const text = next.nextStepText;
const ticketStep = (n: SignalNames, kind: next.TicketHandBack) => text(next.ticketStep(n, kind));
const featureStopStep = (n: SignalNames) => text(next.featureStopStep(n));
const featureAfterRunStep = (
	n: SignalNames,
	why: { waiting: boolean; red: boolean; broken?: boolean }
) => text(next.featureAfterRunStep(n, why));
const stoppedStep = (n: SignalNames) => text(next.stoppedStep(n));
const pullChecksStep = (n: SignalNames) => text(next.pullChecksStep(n));
const pushRejectedStep = (n: SignalNames, side: string) => text(next.pushRejectedStep(n, side));

const names = DEFAULT_SIGNAL_NAMES;
const renamed: SignalNames = { ...names, go: 'run-it', ready: 'build-me', needsInfo: 'stuck' };

describe('next steps', () => {
	it('tells a person to answer, hand the Ticket back and give the Go again', () => {
		const got = ticketStep(names, 'answer');
		expect(got).toMatch(/^\*\*Next step\*\*/);
		expect(got).toContain('1. Answer the questions above in a comment here.');
		expect(got).toContain(
			'2. Then hand it back: on this Ticket, remove `needs-info` and add `ready-for-agent`; then on its Feature, remove `needs-info` and add `factory-go`'
		);
	});

	it('names the Signals as factory.json renames them', () => {
		const got = ticketStep(renamed, 'answer');
		expect(got).toContain('remove `stuck` and add `build-me`');
		expect(got).toContain('remove `stuck` and add `run-it`');
		expect(got).not.toContain('factory-go');
	});

	it('tells a person to answer or clear up the feedback of a thrown-away Feedback round, then give the Go again', () => {
		const got = text(next.feedbackStep(renamed));
		expect(got).toContain('1. Read why above: answer the feedback yourself on the pull request');
		expect(got).toContain('2. Then hand it back: on this Feature, remove `stuck` and add `run-it`');
		expect(got).toContain('Nightjar goes on from the branch, and answers the feedback');
	});

	it('tells a person to fix the issues a Review left open, or hand the Feature back with the Go', () => {
		const got = text(next.reviewStep(renamed));
		expect(got).toContain('1. Read the issues above');
		expect(got).toContain('remove `ready-for-human` and add `run-it` on this Feature');
		expect(got).toContain('Review rounds again');
	});

	it('tells a person to fix what a failed Ticket names, then hand it back', () => {
		const got = ticketStep(names, 'retry');
		expect(got).toContain('Read the reason above');
		expect(got).toContain('remove `needs-info` and add `ready-for-agent`');
		expect(got).toContain('on its Feature, remove `needs-info` and add `factory-go`');
	});

	it('tells a person a Ticket after its question rounds is theirs to build or clear up', () => {
		const got = ticketStep(names, 'human');
		expect(got).toContain('Build it yourself');
		expect(got).toContain('remove `ready-for-human` and add `ready-for-agent`');
	});

	it('tells a person to clear needs-info on a stopped Feature and give the Go again', () => {
		const got = featureStopStep(names);
		expect(got).toContain('on this Feature, remove `needs-info` and add `factory-go`');
	});

	it('sends a person from a Feature whose Tickets all wait to each Blocking Feature first, then to the Go', () => {
		const got = next.blockedStep(names, [
			'Give #10 the Go.',
			'Merge #520, then give the Go again.'
		]);
		expect(got.slice(0, 2)).toEqual(['Give #10 the Go.', 'Merge #520, then give the Go again.']);
		expect(got[2]).toContain('on this Feature, remove `needs-info` and add `factory-go`');
		expect(got).toHaveLength(3);
	});

	it('sends a person from a Feature with waiting Tickets to those Tickets first', () => {
		const got = featureAfterRunStep(names, { waiting: true, red: false });
		expect(got).toContain('waiting Tickets');
		expect(got).not.toContain('failing check');
		expect(got).toContain('on this Feature, remove `needs-info` and add `factory-go`');
	});

	it('sends a person from a red check to the branch, naming no waiting Ticket', () => {
		const got = featureAfterRunStep(names, { waiting: false, red: true });
		expect(got).toContain('Fix the failing check on the branch');
		expect(got).not.toContain('waiting Tickets');
		expect(got).toContain('on this Feature, remove `needs-info` and add `factory-go`');
	});

	it('names the check command and the branch to run it on, and says the push is taken in', () => {
		const got = text(
			next.featureAfterRunStep(names, {
				waiting: false,
				red: true,
				check: { command: 'npm run check', branch: 'factory/7-retry' }
			})
		);
		expect(got).toContain(
			'1. Run `npm run check` on the branch `factory/7-retry`, fix what fails, and push the fix to that branch.'
		);
		expect(got).toContain('Nightjar takes in your push and goes on from the branch.');
	});

	it('sends a person from a check that could not run to the worktree, not to the code', () => {
		const got = featureAfterRunStep(names, { waiting: false, red: true, broken: true });
		expect(got).toContain("Make the check run in the Feature's worktree");
		expect(got).not.toContain('Fix the failing check');
		expect(got).toContain('on this Feature, remove `needs-info` and add `factory-go`');
	});

	it('asks for both when a check is red and Tickets wait', () => {
		const got = featureAfterRunStep(names, { waiting: true, red: true });
		expect(got).toContain('Fix the failing check on the branch');
		expect(got).toContain('waiting Tickets');
	});

	it('tells a person a Feature with nothing waiting and nothing red needs a Ticket or a close', () => {
		const got = featureAfterRunStep(names, { waiting: false, red: false });
		expect(got).toContain('Add a Ticket');
		expect(got).not.toContain('waiting Tickets');
	});

	it('tells a person a stopped Feature goes on with the Go', () => {
		expect(stoppedStep(names)).toContain('add `factory-go`');
	});

	describe('the order of every variant that hands back to Nightjar', () => {
		const variants: [string, next.NextStep, string][] = [
			['answer', next.ticketStep(names, 'answer'), 'Answer the questions above'],
			['retry', next.ticketStep(names, 'retry'), 'Read the reason above'],
			['human', next.ticketStep(names, 'human'), 'Build it yourself'],
			['a Feature stop', next.featureStopStep(names), 'Fix the cause named above'],
			[
				'a Feature with waiting Tickets',
				next.featureAfterRunStep(names, { waiting: true, red: false }),
				'Deal with the waiting Tickets'
			],
			[
				'a Feature with a red check',
				next.featureAfterRunStep(names, { waiting: false, red: true }),
				'Fix the failing check'
			],
			['Pull checks', next.pullChecksStep(names), 'Read the failing Pull checks above'],
			['conflicts', next.conflictsStep(names, 'main'), 'Merge `main` into the branch'],
			['Review left open', next.reviewStep(names), 'Read the issues above'],
			['a thrown-away Feedback round', next.feedbackStep(names), 'Read why above'],
			['the Feedback limit', next.feedbackLimitStep(names), 'Answer the requests for changes'],
			['a rejected push', next.pushRejectedStep(names, 'side'), 'Look at `side`'],
			[
				'a push refused for a secret',
				next.secretFoundStep(names, 'factory/4-x', 'factory/4-x-attempt-secret'),
				'Remove the secret from the history of `factory/4-x`'
			],
			['stopped by a person', next.stoppedStep(names), 'Settle whatever made you stop'],
			[
				'a lasting fault',
				next.faultStep(names, { passing: false }),
				'Fix what the fault above names first'
			],
			['a passing fault', next.faultStep(names, { passing: true }), 'Nothing to fix first'],
			[
				'a fault in a Pull-check fix',
				next.faultStep(names, { passing: false, place: 'pullFix' }),
				'Fix what the fault above names first'
			]
		];

		it.each(variants)('%s: task first, hand-back last', (_name, step, task) => {
			expect(step.length).toBeGreaterThanOrEqual(2);
			expect(step[0]).toContain(task);
			expect(step.at(-1)).toMatch(new RegExp(`^${next.HAND_BACK}`));
			// the Signal changes sit in the last step alone
			for (const line of step.slice(0, -1)) expect(line).not.toContain(`add \`${names.go}\``);
		});

		it('takes the Signal names in the last step from factory.json', () => {
			const last = next.ticketStep(renamed, 'answer').at(-1) ?? '';
			expect(last).toContain('remove `stuck` and add `build-me`');
			expect(last).toContain('add `run-it`');
			expect(next.stoppedStep(renamed).at(-1)).toContain('add `run-it`');
		});
	});

	it('gives the Go back after a fault in a build, and only takes needs-info off after one in a Pull-check fix', () => {
		const build = next.faultStep(renamed, { passing: true }).at(-1) ?? '';
		expect(build).toContain('remove `stuck` and add `run-it`');
		const pullFix = next.faultStep(renamed, { passing: true, place: 'pullFix' }).at(-1) ?? '';
		expect(pullFix).toContain('remove `stuck`');
		expect(pullFix).not.toContain('run-it');
		expect(pullFix).toContain('Nightjar tries a Pull-check fix again');
	});

	it('only takes needs-info off after a fault in a Conflict fix, which no Go starts either', () => {
		const step = next.faultStep(renamed, { passing: true, place: 'conflictFix' });
		const back = step.at(-1) ?? '';
		expect(back).toMatch(new RegExp(`^${next.HAND_BACK}`));
		expect(back).toContain('remove `stuck`');
		expect(back).not.toContain('run-it');
		expect(back).toContain('Nightjar tries a Conflict fix again');
	});

	it('tells a person a pause asks nothing of them, and when Nightjar goes on', () => {
		expect(next.pausedStep(true)).toEqual([
			'Nothing to do: the Go stays on this Feature, and Nightjar tries it again then, going on from the branch.'
		]);
		expect(next.pausedStep(false)[0]).toContain('the next time it runs');
	});

	it('tells a person a merged Feature asks nothing of anyone, and names no Signal to change', () => {
		const got = text(next.mergedStep());
		expect(got).toContain('Nothing left to do: the pull request is merged');
		expect(got).not.toContain(next.HAND_BACK);
		expect(got).not.toContain('`');
	});

	it('hands a person the red Pull checks, and says the Go builds the branch with its fix rounds still counted', () => {
		const got = pullChecksStep(renamed);
		expect(got).toMatch(/^\*\*Next step\*\*/);
		expect(got).toContain('1. Read the failing Pull checks above');
		expect(got).toContain('2. Then hand it back: to have Nightjar build the Feature');
		expect(got).toContain('remove `ready-for-human` and add `run-it` on this Feature');
		expect(got).toContain('still count');
	});

	it('points a person at the side branch, and says the Go builds on top of their commits', () => {
		const got = pushRejectedStep(renamed, 'factory/4-x-attempt-push');
		expect(got).toMatch(/^\*\*Next step\*\*/);
		expect(got).toContain('1. Look at `factory/4-x-attempt-push`');
		expect(got).toContain('remove `ready-for-human` and add `run-it` on this Feature');
		expect(got).not.toContain('factory-go');
	});
});

describe('a Next step as a page words it', () => {
	// every line a comment points "above" or "here" with, from every step that has one
	const pointing = [
		next.ticketStep(names, 'answer')[0],
		next.ticketStep(names, 'human')[0],
		next.featureStopStep(names)[0],
		next.preflightQuestionsStep(names)[0],
		next.preflightOutOfReachStep(names)[0],
		next.pullChecksStep(names)[0],
		next.reviewStep(names)[0],
		next.feedbackStep(names)[0],
		next.faultStep(names, { passing: false })[0],
		next.strandedStep(names)[0]
	].map((l) => l ?? '');

	it.each(pointing)('words "%s" for where it is shown, with no "above" or "here"', (line) => {
		for (const shown of [true, false]) {
			const said = next.pageStepLine(line, { shown });
			expect(said).not.toBe(line);
			expect(said).not.toMatch(/\babove\b|\bhere\b/);
		}
	});

	it('points at the reason where the page shows it over the step, else at the comment on the Tracker, and never into a fold', () => {
		const cause = next.featureStopStep(names)[0] ?? '';
		expect(next.pageStepLine(cause, { shown: true })).toBe('Fix the cause it stopped on.');
		expect(next.pageStepLine(cause, { shown: false })).toBe(
			"Fix the cause named in Nightjar's comment on the Tracker."
		);
		const fault = next.faultStep(names, { passing: false })[0] ?? '';
		expect(next.pageStepLine(fault, { shown: true })).toMatch(/^Fix what the fault names first/);
		expect(next.pageStepLine(fault, { shown: false })).toMatch(
			/^Fix what the fault in Nightjar's comment on the Tracker/
		);
	});

	it('points the reason a Stranded run last recorded at the page that shows it, else at the comment on the Tracker', () => {
		const stranded = next.strandedStep(names)[0] ?? '';
		expect(next.pageStepLine(stranded, { shown: true })).toBe(
			'Read what the run last recorded, and settle it first if it names something to fix.'
		);
		expect(next.pageStepLine(stranded, { shown: false })).toBe(
			"Read what the run last recorded, in Nightjar's comment on the Tracker, and settle it first if it names something to fix."
		);
	});

	it("points the Review's issues and the failing Pull checks at the pull request that holds them", () => {
		expect(next.pageStepLine(next.reviewStep(names)[0] ?? '', { shown: true })).toMatch(
			/^Read the Review's issues in the pull request and fix/
		);
		expect(next.pageStepLine(next.pullChecksStep(names)[0] ?? '', { shown: true })).toMatch(
			/^Read the failing Pull checks on the pull request and fix/
		);
	});

	it('words each Next step line of a Feature handed back for a Blocking Feature so it says what each id is on a card', () => {
		const wait: BlockedTicket = {
			ticket: { id: '511', title: 'Ours' },
			blocker: '472',
			feature: { id: '471', title: 'Theirs' },
			pull: { reference: '#520', url: 'https://code.example/pull/520' },
			state: 'no-go'
		};
		const on = (b: Partial<BlockedTicket>) => {
			const [line = ''] = blockingSteps([{ ...wait, ...b }], (id) => `#${id}`);
			return next.pageStepLine(line, { shown: true });
		};
		expect(on({ state: 'no-go' })).toBe('Give Feature #471 the Go.');
		expect(on({ state: 'queued' })).toBe('Wait for the Blocking Feature, then give the Go again.');
		expect(on({ state: 'draft' })).toBe('Merge pull request #520, then give the Go again.');
		expect(on({ state: 'waiting' })).toBe('See to Feature #471, which waits on a person.');
		expect(on({ state: 'merged-open' })).toBe('Close #472, then give the Go again.');
		expect(on({ state: 'no-feature', feature: null })).toBe('Close #472, then give the Go again.');
		expect(on({ state: 'no-go', feature: null })).toBe('Give its Feature the Go.');
		expect(on({ state: 'draft', pull: null })).toBe(
			'Merge its pull request, then give the Go again.'
		);
		// the line that hands the Feature back is the Signals' own, and stays
		const back = next.blockedStep(names, [])[0] ?? '';
		expect(next.pageStepLine(back, { shown: true })).toBe(back);
	});

	it('keeps a line that is true on the page too, and any line it does not know, as it is', () => {
		const kept = [
			// the card lists a Ticket's reason and the waiting Tickets above the Next step
			next.ticketStep(names, 'retry')[0] ?? '',
			next.featureAfterRunStep(names, { waiting: true, red: false })[0] ?? '',
			next.ticketStep(names, 'answer')[1] ?? '',
			'A line an older Nightjar wrote.'
		];
		for (const line of kept) expect(next.pageStepLine(line, { shown: true })).toBe(line);
	});
});
