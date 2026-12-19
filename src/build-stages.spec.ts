import { describe, expect, it } from 'vitest';
import { buildStages, neverRun, runningStage, stoppedAt, type StageLine } from './build-stages.js';
import type { Entry } from './spend.js';

// One ledger line of a build, as an older line has it: no models, no duration
const line = (
	step: Entry['step'],
	outcome: string,
	o: {
		readonly ticket?: string | null;
		readonly session?: string;
		readonly costUsd?: number;
		readonly failure?: Entry['failure'];
		readonly end?: Entry['end'];
		readonly answer?: Entry['answer'];
		readonly axis?: Entry['axis'];
	} = {}
): StageLine => ({
	step,
	outcome,
	...(o.end === undefined ? {} : { end: o.end }),
	ticket: o.ticket === undefined ? (step === 'build' || step === 'fix' ? '2' : null) : o.ticket,
	session: o.session ?? `s-${step}`,
	costUsd: o.costUsd ?? 1,
	...(o.failure === undefined ? {} : { failure: o.failure }),
	...(o.answer === undefined ? {} : { answer: o.answer }),
	...(o.axis === undefined ? {} : { axis: o.axis })
});

// each stage's state, by name, in the bar's order
const states = (...args: Parameters<typeof buildStages>) =>
	buildStages(...args).map((s) => [s.stage, s.state]);

describe('buildStages', () => {
	it('gives a clean build passed where it ran and not needed elsewhere, in the bar order, with Sessions and cost', () => {
		const lines = [
			line('build', 'built', { ticket: '2', session: 'a', costUsd: 2 }),
			line('build', 'built', { ticket: '3', session: 'b', costUsd: 3 }),
			line('step', 'Lint: round 1', { ticket: null, session: 'c', costUsd: 0.5 }),
			line('review', 'approve', { session: 'r', costUsd: 0.25 })
		];
		const stages = buildStages(lines, { end: 'pull' });
		expect(stages).toEqual([
			{ stage: 'tickets', state: 'passed', sessions: 2, usd: 5 },
			{ stage: 'steps', state: 'passed', sessions: 1, usd: 0.5 },
			{ stage: 'review', state: 'passed', sessions: 1, usd: 0.25 },
			{ stage: 'reviewRounds', state: 'notNeeded', sessions: 0, usd: 0 },
			{ stage: 'pullChecks', state: 'notNeeded', sessions: 0, usd: 0 },
			{ stage: 'feedback', state: 'notNeeded', sessions: 0, usd: 0 }
		]);
	});

	it('shows the Preflight first only on a build it ran in: passed when buildable, failed when it gave no answer', () => {
		const built = line('build', 'built', { ticket: '2', session: 'a' });
		const ran = [line('preflight', 'buildable', { costUsd: 0.4 }), built];
		expect(buildStages(ran, { end: 'pull' })[0]).toEqual({
			stage: 'preflight',
			state: 'passed',
			sessions: 1,
			usd: 0.4,
			answer: 'buildable'
		});
		const none = line('preflight', 'failed: it reached its budget', { failure: 'budget' });
		// no answer is failed, and names none, though the build went on to its pull request
		expect(buildStages([none, built], { end: 'pull' })[0]).toEqual({
			stage: 'preflight',
			state: 'failed',
			sessions: 1,
			usd: 1
		});
		expect(states([built], { end: 'pull' }).map(([stage]) => stage)).not.toContain('preflight');
		expect(states([], { end: 'building', running: 'preflight' })[0]).toEqual([
			'preflight',
			'running'
		]);
	});

	describe('the Preflight stage', () => {
		const built = line('build', 'built', { ticket: '2', session: 'a' });
		const first = (lines: StageLine[], how: Parameters<typeof buildStages>[1]) =>
			buildStages(lines, how)[0];

		it('maps each answer to a state and keeps the answer: buildable passed, questions and out of reach stopped the build', () => {
			const buildable = line('preflight', 'buildable', { answer: 'buildable' });
			expect(first([buildable, built], { end: 'pull' })).toMatchObject({
				state: 'passed',
				answer: 'buildable'
			});
			for (const answer of ['questions', 'out of reach'] as const) {
				const stopped = line('preflight', answer, { answer, costUsd: 0.3 });
				expect(first([stopped], { end: 'failed' })).toEqual({
					stage: 'preflight',
					state: 'stopped',
					sessions: 1,
					usd: 0.3,
					answer
				});
			}
		});

		it('puts the stage first and leaves every Ticket stage not reached after a stop', () => {
			const stopped = line('preflight', 'questions', { answer: 'questions' });
			expect(states([stopped], { end: 'failed' })).toEqual([
				['preflight', 'stopped'],
				['tickets', 'notReached'],
				['steps', 'notReached'],
				['review', 'notReached'],
				['reviewRounds', 'notReached'],
				['pullChecks', 'notReached'],
				['feedback', 'notReached']
			]);
		});

		it('reads an older line with no `answer` from its outcome, which was the answer', () => {
			expect(first([line('preflight', 'buildable'), built], { end: 'pull' })).toMatchObject({
				state: 'passed',
				answer: 'buildable'
			});
			expect(first([line('preflight', 'out of reach')], { end: 'failed' })).toMatchObject({
				state: 'stopped',
				answer: 'out of reach'
			});
			// an outcome that is no answer, with no `answer` either, gave none
			const odd = first([line('preflight', 'something else')], { end: 'failed' });
			expect(odd).toMatchObject({ state: 'failed' });
			expect(odd).not.toHaveProperty('answer');
		});

		it('counts a Preflight that gave no answer as failed, whether it failed, was paused or was stopped by a person', () => {
			for (const [outcome, failure] of [
				['failed: it reached its budget', 'budget'],
				['failed: it changed a file, which was thrown away', 'lasting'],
				['paused: the day is over $8.00', undefined],
				['stopped by a person', undefined]
			] as const) {
				const none = line('preflight', outcome, failure === undefined ? {} : { failure });
				const stage = first([none], { end: 'failed' });
				expect(stage).toMatchObject({ state: 'failed', sessions: 1 });
				expect(stage).not.toHaveProperty('answer');
			}
		});

		it('follows the last Preflight of the build: questions then buildable passed after a round, buildable then a later stop is stopped', () => {
			const asked = line('preflight', 'questions', { answer: 'questions', session: 'p1' });
			const ok = line('preflight', 'buildable', { answer: 'buildable', session: 'p2' });
			expect(first([asked, ok, built], { end: 'pull' })).toMatchObject({
				state: 'retried',
				sessions: 2,
				usd: 2,
				answer: 'buildable'
			});
			const failedOnce = line('preflight', 'failed: overloaded', {
				failure: 'passing',
				session: 'p1'
			});
			expect(first([failedOnce, ok, built], { end: 'pull' })).toMatchObject({ state: 'retried' });
			expect(first([ok, asked], { end: 'failed' })).toMatchObject({
				state: 'stopped',
				answer: 'questions'
			});
		});

		it('is running while the Preflight runs, whatever an earlier try answered', () => {
			const asked = line('preflight', 'questions', { answer: 'questions' });
			const running = first([asked], { end: 'building', running: 'preflight' });
			expect(running).toMatchObject({ state: 'running', sessions: 1 });
			expect(running).not.toHaveProperty('answer');
		});

		it('is not shown on a build that has no Preflight line, while it is not running', () => {
			const shown = (how: Parameters<typeof buildStages>[1]) =>
				buildStages([built], how).map((s) => s.stage);
			expect(shown({ end: 'failed' })).not.toContain('preflight');
			expect(shown({ end: 'building', running: 'tickets' })).not.toContain('preflight');
		});

		it('does not count a Ticket Session that asked questions as a Preflight stop', () => {
			const asked = line('build', 'questions', { ticket: '2' });
			expect(states([asked], { end: 'failed' })[0]).toEqual(['tickets', 'failed']);
		});
	});

	it('marks a Ticket that needed a fix round as passed after a retry or a round', () => {
		const lines = [
			line('build', 'built', { session: 'a' }),
			line('fix', 'round 1', { session: 'a' })
		];
		expect(buildStages(lines, { end: 'pull' })[0]).toMatchObject({
			stage: 'tickets',
			state: 'retried',
			sessions: 2
		});
	});

	it('marks a Ticket that needed a Quick round as passed after a round, and a running Quick round as its stage', () => {
		const built = line('build', 'built', { session: 'a' });
		const quick = (outcome: string) => line('quick', outcome, { ticket: '2', session: 'a' });
		expect(buildStages([built, quick('quick round 1')], { end: 'pull' })[0]).toMatchObject({
			stage: 'tickets',
			state: 'retried',
			sessions: 2
		});
		expect(runningStage({ step: 'quick', ticket: '2' })).toBe('tickets');
		const gaveUp = [built, quick('quick round 1 gave up')];
		expect(buildStages(gaveUp, { end: 'failed' })[0]?.state).toBe('failed');
	});

	it('marks a Ticket that had a Proof round as passed after a round, its fix rounds too, and a running Proof round as its stage', () => {
		const built = line('build', 'built', { session: 'a' });
		const proof = (outcome: string) => line('proof', outcome, { ticket: '2', session: 'a' });
		const lines = [built, proof('proof round'), proof('round 1')];
		expect(buildStages(lines, { end: 'pull' })[0]).toMatchObject({
			stage: 'tickets',
			state: 'retried',
			sessions: 3
		});
		expect(runningStage({ step: 'proof', ticket: '2' })).toBe('tickets');
	});

	it("shows the check's re-run before a fix round as the stage of the work it checks", () => {
		expect(runningStage({ step: 'rerun', ticket: '2' })).toBe('tickets');
		expect(runningStage({ step: 'rerun', ticket: null })).toBe('steps');
	});

	it('marks a Session tried again after a passing failure as passed after a retry', () => {
		const lines = [
			line('build', 'failed: overloaded', { session: 'a', failure: 'passing' }),
			line('build', 'built', { session: 'b' }),
			line('review', 'failed: overloaded', { session: 'r1', failure: 'passing' }),
			line('review', 'approve', { session: 'r2' })
		];
		expect(states(lines, { end: 'pull' }).slice(0, 3)).toEqual([
			['tickets', 'retried'],
			['steps', 'notNeeded'],
			['review', 'retried']
		]);
	});

	it('marks a Ticket paused or stopped, then built again, as passed after a retry, and failed when nothing came after', () => {
		const paused = [
			line('build', 'built', { ticket: '1', session: 'a' }),
			line('build', 'paused: the daily budget is spent', { ticket: '2', session: 'b' }),
			line('build', 'built', { ticket: '2', session: 'c' }),
			line('review', 'approve', { session: 'r' })
		];
		expect(states(paused, { end: 'pull' }).slice(0, 3)).toEqual([
			['tickets', 'retried'],
			['steps', 'notNeeded'],
			['review', 'passed']
		]);
		const stopped = [
			line('build', 'stopped by a person', { session: 'b' }),
			line('build', 'built', { session: 'c' })
		];
		expect(buildStages(stopped, { end: 'pull' })[0]?.state).toBe('retried');
		const last = [line('build', 'paused: the daily budget is spent')];
		expect(buildStages(last, { end: 'failed' })[0]?.state).toBe('failed');
	});

	it('reads an interrupted try by the line’s `end`, and an older line by its words, the same', () => {
		for (const [end, words] of [
			['stopped', 'stopped by a person'],
			['paused', 'paused: the daily budget is spent']
		] as const) {
			// the words of the line say nothing: only `end` does
			const structured = [
				line('build', 'odd', { session: 'b', end }),
				line('build', 'built', { session: 'c', end: 'done' })
			];
			const older = [
				line('build', words, { session: 'b' }),
				line('build', 'built', { session: 'c' })
			];
			expect(buildStages(structured, { end: 'pull' })[0]?.state).toBe('retried');
			expect(buildStages(older, { end: 'pull' })[0]?.state).toBe('retried');
		}
		// a line whose `end` is done is no interruption, whatever its words say
		const done = [line('build', 'stopped by a person', { session: 'b', end: 'done' })];
		expect(buildStages(done, { end: 'pull' })[0]?.state).toBe('passed');
	});

	it('fails a stage whose last try failed for a passing reason, with nothing after it', () => {
		const lines = [line('build', 'failed: overloaded', { failure: 'passing' })];
		expect(buildStages(lines, { end: 'failed' })[0]?.state).toBe('failed');
	});

	it('fails a stage with a Session that failed, gave up, was blocked or asked questions, older lines too', () => {
		const failed = (l: StageLine) =>
			buildStages([l], { end: 'failed' }).find((s) => s.sessions > 0);
		expect(failed(line('build', 'failed: budget', { failure: 'budget' }))?.state).toBe('failed');
		// an older line names the failure only in its outcome
		expect(failed(line('build', 'failed: the check stayed red'))?.state).toBe('failed');
		expect(failed(line('build', 'questions, round 1'))?.state).toBe('failed');
		expect(failed(line('step', 'Lint: blocked'))?.state).toBe('failed');
		expect(failed(line('pullChecks', 'pull checks 1 gave up'))?.state).toBe('failed');
		expect(failed(line('pullChecks', 'pull checks 2 failed: red'))?.state).toBe('failed');
		expect(failed(line('reviewRound', 'stopped by a person'))?.state).toBe('failed');
	});

	it('leaves a stage after the failure not reached, and one the build went past not needed', () => {
		const lines = [
			line('build', 'built', { ticket: '2', session: 'a' }),
			line('fix', 'round 1 gave up', { ticket: '2', session: 'a', failure: 'lasting' })
		];
		expect(states(lines, { end: 'failed' })).toEqual([
			['tickets', 'failed'],
			['steps', 'notReached'],
			['review', 'notReached'],
			['reviewRounds', 'notReached'],
			['pullChecks', 'notReached'],
			['feedback', 'notReached']
		]);
		const reviewed = [
			line('build', 'built'),
			line('review', 'failed: red', { failure: 'lasting' })
		];
		expect(states(reviewed, { end: 'failed' })).toEqual([
			['tickets', 'passed'],
			// the build went past the Steps and the Feedback round without running them
			['steps', 'notNeeded'],
			['review', 'failed'],
			['reviewRounds', 'notReached'],
			['pullChecks', 'notReached'],
			['feedback', 'notNeeded']
		]);
	});

	it('says not needed for a stage the config never runs, even before the build gets to it', () => {
		const never = neverRun({ review: { enabled: false } });
		const lines = [line('build', 'failed: x', { failure: 'lasting' })];
		expect(states(lines, { end: 'failed', neverRun: never })).toEqual([
			['tickets', 'failed'],
			['steps', 'notNeeded'],
			['review', 'notNeeded'],
			['reviewRounds', 'notNeeded'],
			['pullChecks', 'notNeeded'],
			['feedback', 'notReached']
		]);
	});

	it('marks a Review that ran again after a Review round, and a second round, as passed after a round', () => {
		const lines = [
			line('build', 'built'),
			line('review', 'changes', { session: 'r1' }),
			line('reviewRound', 'fixed', { session: 'rr1' }),
			line('review', 'approve', { session: 'r2' })
		];
		expect(states(lines, { end: 'pull' }).slice(2, 4)).toEqual([
			['review', 'retried'],
			['reviewRounds', 'passed']
		]);
		const twice = [...lines, line('reviewRound', 'fixed', { session: 'rr2' })];
		expect(buildStages(twice, { end: 'pull' })[3]?.state).toBe('retried');
	});

	describe('a Review of two axes', () => {
		const built = line('build', 'built');
		const axis = (
			which: 'standards' | 'spec',
			outcome: string,
			o: Parameters<typeof line>[2] = {}
		) => line('review', outcome, { session: `${which}-${outcome}`, axis: which, ...o });
		const review = (lines: StageLine[], how: Parameters<typeof buildStages>[1] = { end: 'pull' }) =>
			buildStages([built, ...lines], how)[2];

		it('counts as one Review, and as passed when both axes approved', () => {
			const got = review([axis('standards', 'approve', { costUsd: 2 }), axis('spec', 'approve')]);
			// two Sessions and their cost, as one Review, which did not need a round
			expect(got).toEqual({
				stage: 'review',
				state: 'passed',
				sessions: 2,
				usd: 3,
				reviews: 1
			});
		});

		it('is not passed when an axis asked for changes, and none of the rounds fixed it', () => {
			expect(review([axis('standards', 'changes'), axis('spec', 'approve')])?.state).toBe('failed');
			expect(review([axis('standards', 'approve'), axis('spec', 'changes')])?.state).toBe('failed');
		});

		it('is passed after a round when the next Review approved on both axes, and counts two Reviews', () => {
			const got = review([
				axis('standards', 'changes', { session: 's1' }),
				axis('spec', 'approve', { session: 'p1' }),
				line('reviewRound', 'fixed', { session: 'rr' }),
				axis('spec', 'approve', { session: 'p2' }),
				axis('standards', 'approve', { session: 's2' })
			]);
			// the round's own Session is in the Review rounds stage, so the Review's four Sessions make two Reviews
			expect(got).toMatchObject({ state: 'retried', sessions: 4, reviews: 2 });
		});

		it('is not passed when the Review after the last round still asked for changes', () => {
			const got = review([
				axis('standards', 'changes', { session: 's1' }),
				axis('spec', 'approve', { session: 'p1' }),
				line('reviewRound', 'fixed', { session: 'rr' }),
				axis('standards', 'approve', { session: 's2' }),
				axis('spec', 'changes', { session: 'p2' })
			]);
			expect(got).toMatchObject({ state: 'failed', reviews: 2 });
		});

		it('passes a Review that has Spec only, as Standards was skipped and ran no Session', () => {
			expect(review([axis('spec', 'approve')])).toMatchObject({
				state: 'passed',
				sessions: 1,
				reviews: 1
			});
		});

		it('counts an axis retried after a passing fault as the same Review, passed after a retry', () => {
			const got = review([
				axis('standards', 'failed: overloaded', { session: 's1', failure: 'passing' }),
				axis('spec', 'approve'),
				axis('standards', 'approve', { session: 's2' })
			]);
			expect(got).toMatchObject({ state: 'retried', sessions: 3, reviews: 1 });
		});

		it('fails when an axis did not finish, and when its last try was a passing fault with no retry', () => {
			const lost = axis('standards', 'failed: it broke', { failure: 'lasting' });
			expect(review([lost, axis('spec', 'approve')])?.state).toBe('failed');
			const gone = axis('standards', 'failed: overloaded', { session: 's1', failure: 'passing' });
			expect(review([gone, axis('spec', 'approve')])?.state).toBe('failed');
		});

		it('leaves a Review before the axes as it was: a line that asked for changes passed, and says no Reviews', () => {
			const got = review([line('review', 'changes', { session: 'old' })]);
			expect(got).toEqual({ stage: 'review', state: 'passed', sessions: 1, usd: 1 });
		});
	});

	it('marks a Step that took a second round, and a second Pull-check fix, as passed after a round', () => {
		const lines = [
			line('build', 'built'),
			line('step', 'Polish: round 1', { ticket: null, session: 'p1' }),
			line('step', 'Polish: round 2', { ticket: null, session: 'p2' }),
			line('pullChecks', 'pull checks 2', { session: 'pc' })
		];
		const stages = buildStages(lines, { end: 'pull' });
		expect(stages.find((s) => s.stage === 'steps')?.state).toBe('retried');
		expect(stages.find((s) => s.stage === 'pullChecks')?.state).toBe('retried');
	});

	it('gives a Step fix round to the Steps, through the Session it resumes', () => {
		const lines = [
			line('build', 'built', { session: 'a' }),
			line('step', 'Lint: round 1', { ticket: null, session: 'l' }),
			line('fix', 'round 1', { ticket: null, session: 'l' })
		];
		expect(states(lines, { end: 'pull' }).slice(0, 2)).toEqual([
			['tickets', 'passed'],
			['steps', 'retried']
		]);
	});

	it('marks the stage running now, those it went past not needed and those ahead not reached, for a build in flight', () => {
		const lines = [line('build', 'built', { session: 'a' })];
		const stages = buildStages(lines, { end: 'building', running: 'review' });
		expect(stages.map((s) => [s.stage, s.state])).toEqual([
			['tickets', 'passed'],
			['steps', 'notNeeded'],
			['review', 'running'],
			['reviewRounds', 'notReached'],
			['pullChecks', 'notReached'],
			['feedback', 'notNeeded']
		]);
		// its Session has no line until it ends
		expect(stages[2]).toMatchObject({ sessions: 0, usd: 0 });
		// a Ticket being built while earlier Tickets' lines are in
		expect(buildStages(lines, { end: 'building', running: 'tickets' })[0]?.state).toBe('running');
	});

	it('has every stage not reached while the build sets up', () => {
		expect(
			buildStages([], { end: 'building', running: null }).every((s) => s.state === 'notReached')
		).toBe(true);
	});
});

describe('runningStage', () => {
	it('names the stage of the work status.json says is running, none while the build sets up', () => {
		expect(runningStage({ step: 'setup', ticket: null })).toBeNull();
		expect(runningStage({ step: 'build', ticket: '2' })).toBe('tickets');
		expect(runningStage({ step: 'fix', ticket: '2' })).toBe('tickets');
		expect(runningStage({ step: 'fix', ticket: null })).toBe('steps');
		expect(runningStage({ step: 'step', ticket: '2' })).toBe('steps');
		expect(runningStage({ step: 'review', ticket: null })).toBe('review');
		expect(runningStage({ step: 'reviewRound', ticket: null })).toBe('reviewRounds');
		expect(runningStage({ step: 'pullChecks', ticket: null })).toBe('pullChecks');
		expect(runningStage({ step: 'feedback', ticket: null })).toBe('feedback');
		expect(runningStage({ step: 'preflight', ticket: null })).toBe('preflight');
	});

	it('counts the Verifier’s Session as part of the Review', () => {
		expect(runningStage({ step: 'verify', ticket: null })).toBe('review');
	});
});

describe('stoppedAt', () => {
	const of = (l: StageLine[], end: 'pull' | 'failed') => stoppedAt(buildStages(l, { end }));
	const built = line('build', 'built');
	const approved = line('review', 'approve');

	it('names the stage that failed, else the furthest stage with a Session', () => {
		expect(of([built, line('review', 'failed: it broke')], 'failed')).toBe('review');
		// a stage that failed ahead of one that merely ran
		const lint = line('step', 'failed: lint', { ticket: null });
		expect(of([built, lint, approved], 'failed')).toBe('steps');
		expect(of([built, approved], 'pull')).toBe('review');
		expect(of([built], 'failed')).toBe('tickets');
	});

	it('names the Preflight for a build it stopped, and for none it only passed', () => {
		const asked = line('preflight', 'questions', { answer: 'questions' });
		expect(of([asked], 'failed')).toBe('preflight');
		expect(of([line('preflight', 'buildable', { answer: 'buildable' }), built], 'failed')).toBe(
			'tickets'
		);
	});

	it('puts a Feedback round before the Review, as the build loop does, and Pull checks last', () => {
		const feedback = line('feedback', 'answered 1', { ticket: null });
		expect(of([built, feedback], 'failed')).toBe('feedback');
		const fix = line('pullChecks', 'round 1');
		expect(of([built, feedback, approved, fix], 'pull')).toBe('pullChecks');
	});

	it('names none for a build with no Session', () => {
		expect(of([], 'failed')).toBeNull();
	});
});

describe('neverRun', () => {
	const steps = (n: number) => ({ steps: Array.from({ length: n }, () => ({})) });

	it('names Steps when no Workflow has one, and Pull checks unless they are on', () => {
		expect([...neverRun({})]).toEqual(['steps', 'pullChecks']);
		expect([...neverRun({ workflows: { bug: steps(0) } })]).toContain('steps');
		const both = { workflows: { bug: steps(0), ui: steps(1) }, pullChecks: { enabled: true } };
		expect([...neverRun(both)]).toEqual([]);
	});

	it("names Steps by the build's own Workflow when it is known", () => {
		const config = { workflows: { bug: steps(0), ui: steps(1) }, pullChecks: { enabled: true } };
		expect([...neverRun(config, 'bug')]).toEqual(['steps']);
		expect([...neverRun(config, 'ui')]).toEqual([]);
		// a build with no Workflow, or one factory.json no longer names, runs no Steps
		expect([...neverRun(config, null)]).toEqual(['steps']);
		expect([...neverRun(config, 'gone')]).toEqual(['steps']);
		expect([...neverRun(config, undefined)]).toEqual([]);
	});

	it('names the Review and its rounds when the Review is off, and its rounds when it has none', () => {
		const on = { workflows: { ui: steps(1) }, pullChecks: { enabled: true } };
		const off = neverRun({ ...on, review: { enabled: false } });
		expect([...off]).toEqual(['review', 'reviewRounds']);
		expect([...neverRun({ ...on, review: { fixRounds: 0 } })]).toEqual(['reviewRounds']);
		expect([...neverRun({ ...on, review: { enabled: true, fixRounds: 2 } })]).toEqual([]);
	});
});
