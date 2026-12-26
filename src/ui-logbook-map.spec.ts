import { describe, expect, it } from 'vitest';
import type { LatestBuild } from './builds.js';
import type { LoggedSession, LogbookItem, LogbookView, ReviewAxisRun } from './logbook-reader.js';
import type { Decision, LogbookEntry, Place } from './logbook.js';
import type { ReviewAxis } from './prompt.js';
import type { Building } from './status.js';
import type { HandedReview, OpenIssue } from './status-shape.js';
import { escape, html, joinHtml } from './html.js';
import {
	callHtml,
	aboutCard,
	callsOf,
	conflictGoneLine,
	mergedLine,
	partsOf,
	reviewSaid,
	runCard,
	standingLine,
	standingOf,
	withMerge,
	yoursHtml,
	type GoAction
} from './ui-logbook-map.js';
import { reviewOf, stepsOf } from './ui-logbook-review.js';
import { fixSaid, fixWord, takenLine } from './ui-logbook-review-map.js';
import { reviewPanels, reviewStack } from './ui-logbook-review-open.js';
import { fromPartial } from '@total-typescript/shoehorn';

let minute = 0;
const at = () => new Date(Date.UTC(2026, 0, 1, 9, (minute += 1))).toISOString();
const decision = (entry: Decision & Place): LogbookItem => ({
	kind: 'decision',
	entry: { at: at(), feature: '9', ...entry }
});
const session = (over: Partial<LoggedSession> = {}): LogbookItem => ({
	kind: 'session',
	session: {
		id: `s${String(minute)}`,
		at: at(),
		kind: 'build',
		ticket: '1',
		outcome: 'built',
		costUsd: 1,
		durationMs: 60_000,
		transcript: '/dev/null',
		...over
	}
});
const book = (...items: LogbookItem[]): LogbookView => ({ feature: '9', recorded: true, items });
const shape = (b: LogbookView, live: Building | null = null) =>
	partsOf(b, live).map((p) => ({
		name: p.name,
		state: p.state,
		said: p.said,
		visits: p.visits,
		items: p.items.length
	}));

// a build of two Tickets, the first red once, a Step, the Review asking for changes and its round, then the pull request
const whole = () =>
	book(
		decision({ kind: 'buildStarted', by: 'go', branch: 'nightjar/9', workflow: 'design' }),
		decision({ kind: 'signal', signal: 'working', on: true }),
		decision({ kind: 'ticketStarted', ticket: '1' }),
		session(),
		decision({ kind: 'checkRed', report: 'x', round: 1, rounds: 3, ticket: '1' }),
		session({ kind: 'fix', outcome: 'round 1', costUsd: 0.5 }),
		decision({ kind: 'ticketBuilt', commit: 'abc', ticket: '1' }),
		decision({ kind: 'ticketStarted', ticket: '2' }),
		session({ ticket: '2' }),
		decision({ kind: 'ticketBuilt', commit: 'def', ticket: '2' }),
		session({ kind: 'step', ticket: null, outcome: 'round 1' }),
		session({ kind: 'step', ticket: null, outcome: 'round 2' }),
		decision({
			kind: 'stepVerdict',
			workflow: 'design',
			step: 'Polish',
			verdict: 'done',
			left: []
		}),
		session({ kind: 'review', ticket: null, outcome: 'changes' }),
		decision({ kind: 'review', verdict: 'changes', summary: 'Needs a test.', issues: [] }),
		session({ kind: 'fix', ticket: null, outcome: 'round 1' }),
		decision({ kind: 'pullOpened', url: 'https://example.test/pull/9', created: true })
	);

describe('a Ticket that needed a Quick round', () => {
	it('keeps the Quick round and its decision in the Ticket, and names the round on the map', () => {
		const quick = book(
			decision({ kind: 'ticketStarted', ticket: '1' }),
			session(),
			decision({
				kind: 'quickRed',
				command: 'npm run lint',
				report: 'x',
				round: 1,
				rounds: 2,
				ticket: '1'
			}),
			session({ kind: 'quick', outcome: 'quick round 1', costUsd: 0.5 }),
			session({ kind: 'fix', outcome: 'round 1', costUsd: 0.5 }),
			decision({ kind: 'ticketBuilt', commit: 'abc', ticket: '1' })
		);
		expect(shape(quick)).toEqual([
			{ name: 'Ticket #1', state: 'done', said: 'built', visits: 1, items: 6 }
		]);
		expect(runCard(partsOf(quick, null), () => html``)).toContain('1 Quick round, 1 fix round');
	});

	it('keeps a flake decision in its Ticket, which the check re-run left green', () => {
		const flaky = book(
			decision({ kind: 'ticketStarted', ticket: '1' }),
			session(),
			decision({ kind: 'flaky', tests: ['src/a.spec.ts > one'], ticket: '1' }),
			decision({ kind: 'ticketBuilt', commit: 'abc', ticket: '1' })
		);
		expect(shape(flaky)).toEqual([
			{ name: 'Ticket #1', state: 'done', said: 'built', visits: 1, items: 4 }
		]);
	});

	it('draws the map the same with each check logged, a Step’s check that names its Ticket too', () => {
		const check = (ticket: string) =>
			decision({ kind: 'check', run: 'work', end: 'green', durationMs: 60_000, ticket });
		const step = () => session({ kind: 'step', outcome: 'round 1' });
		const verdict = () =>
			decision({ kind: 'stepVerdict', workflow: 'w', step: 'Tidy', verdict: 'done', left: [] });
		const drawn = (checked: boolean) =>
			shape(
				book(
					decision({ kind: 'ticketStarted', ticket: '1' }),
					session(),
					...(checked ? [check('1')] : []),
					decision({ kind: 'ticketBuilt', commit: 'abc', ticket: '1' }),
					step(),
					...(checked ? [check('1')] : []),
					verdict(),
					decision({ kind: 'ticketStarted', ticket: '2' }),
					session({ ticket: '2' }),
					...(checked ? [check('2')] : []),
					decision({ kind: 'ticketBuilt', commit: 'def', ticket: '2' })
				)
			);
		const marks = (parts: ReturnType<typeof shape>) =>
			parts.map(({ name, state, said, visits }) => ({ name, state, said, visits }));
		expect(marks(drawn(true))).toEqual(marks(drawn(false)));
		// each check is an entry of the part it ran in
		expect(drawn(true).map((p) => p.items)).toEqual(drawn(false).map((p) => p.items + 1));
	});

	it('keeps a Base run decision in its Ticket, which goes on to be built', () => {
		const based = book(
			decision({ kind: 'ticketStarted', ticket: '1' }),
			session(),
			decision({
				kind: 'baseRun',
				base: 'abc',
				outcome: 'red',
				tests: ['src/a.spec.ts > one'],
				verdicts: [{ test: 'src/a.spec.ts > one', on: 'base' }],
				shared: false,
				ticket: '1'
			}),
			decision({ kind: 'ticketBuilt', commit: 'abc', ticket: '1' })
		);
		expect(shape(based)).toEqual([
			{ name: 'Ticket #1', state: 'done', said: 'built', visits: 1, items: 4 }
		]);
	});

	it('shows a running check re-run in its Ticket', () => {
		const live: Building = {
			kind: 'building',
			feature: '9',
			ticket: '1',
			step: 'rerun',
			round: null,
			rounds: null,
			session: 's',
			startedAt: at()
		};
		expect(shape(book(decision({ kind: 'ticketStarted', ticket: '1' })), live)).toEqual([
			{ name: 'Ticket #1', state: 'live', said: 'building now', visits: 1, items: 1 }
		]);
	});

	it('keeps a Proof round, its fix rounds and the Proof run in the Ticket, and counts the Proof round once on the map', () => {
		const proved = book(
			decision({ kind: 'ticketStarted', ticket: '1' }),
			session(),
			decision({
				kind: 'proof',
				base: 'abc',
				proven: 0,
				notProven: 1,
				notRun: 0,
				files: [{ file: 'src/a.spec.ts', verdict: 'not proven' }],
				ticket: '1'
			}),
			session({ kind: 'proof', outcome: 'proof round', costUsd: 0.5 }),
			session({ kind: 'proof', outcome: 'round 1', costUsd: 0.5 }),
			decision({
				kind: 'proof',
				base: 'abc',
				proven: 1,
				notProven: 0,
				notRun: 0,
				files: [{ file: 'src/a.spec.ts', verdict: 'proven' }],
				ticket: '1'
			}),
			decision({ kind: 'ticketBuilt', commit: 'abc', ticket: '1' })
		);
		expect(shape(proved)).toEqual([
			{ name: 'Ticket #1', state: 'done', said: 'built', visits: 1, items: 7 }
		]);
		const card = runCard(partsOf(proved, null), () => html``);
		expect(card).toContain('1 Proof round');
		expect(card).not.toContain('2 Proof rounds');
	});

	it('shows a running Proof round in its Ticket', () => {
		const live: Building = {
			kind: 'building',
			feature: '9',
			ticket: '1',
			step: 'proof',
			round: null,
			rounds: null,
			session: 's',
			startedAt: at()
		};
		expect(shape(book(decision({ kind: 'ticketStarted', ticket: '1' })), live)).toEqual([
			{ name: 'Ticket #1', state: 'live', said: 'building now', visits: 1, items: 1 }
		]);
	});

	it('names the part of a running Step by the Step, with its earlier rounds that wait for its verdict', () => {
		const live: Building = {
			kind: 'building',
			feature: '9',
			ticket: null,
			step: 'step',
			stepName: 'Polish',
			round: 2,
			rounds: 2,
			session: 's',
			startedAt: at()
		};
		expect(
			shape(
				book(
					decision({ kind: 'ticketBuilt', commit: 'abc', ticket: '1' }),
					session({ kind: 'step', ticket: null, outcome: 'round 1' })
				),
				live
			)
		).toEqual([
			{ name: 'Ticket #1', state: 'done', said: 'built', visits: 1, items: 1 },
			{ name: 'Polish', state: 'live', said: 'building now', visits: 1, items: 1 }
		]);
		// a status file from before builds named the Step calls it a Step
		const { stepName: _name, ...unnamed } = live;
		expect(shape(book(), unnamed).map((p) => p.name)).toEqual(['Step']);
	});

	it('shows a running Quick round in its Ticket', () => {
		const live: Building = {
			kind: 'building',
			feature: '9',
			ticket: '1',
			step: 'quick',
			round: 1,
			rounds: 2,
			session: 's',
			startedAt: at()
		};
		expect(shape(book(decision({ kind: 'ticketStarted', ticket: '1' })), live)).toEqual([
			{ name: 'Ticket #1', state: 'live', said: 'building now', visits: 1, items: 1 }
		]);
	});
});

describe('the parts of a build on its Logbook page', () => {
	it('splits the Logbook into the parts a build went through, in order, each with how it stands', () => {
		expect(shape(whole())).toEqual([
			{ name: 'Start', state: 'neutral', said: 'started', visits: 1, items: 2 },
			{ name: 'Ticket #1', state: 'done', said: 'built', visits: 1, items: 5 },
			{ name: 'Ticket #2', state: 'done', said: 'built', visits: 1, items: 3 },
			// a Step's rounds come before its verdict, which names them
			{ name: 'Polish', state: 'done', said: 'done', visits: 1, items: 3 },
			// a fix round on no Ticket after the Review is a fix inside the Review
			{ name: 'Review', state: 'neutral', said: 'asked for changes', visits: 1, items: 3 },
			{ name: 'Draft pull request', state: 'done', said: 'opened', visits: 1, items: 1 }
		]);
	});

	it('marks a part handed to a person, thrown away or stopped, and counts the visits of a part the build came back to', () => {
		const parts = shape(
			book(
				decision({ kind: 'ticketStarted', ticket: '1' }),
				session(),
				decision({ kind: 'thrownAway', branch: 'b', why: 'red', ticket: '1' }),
				decision({ kind: 'ticketStarted', ticket: '2' }),
				session({ ticket: '2' }),
				decision({ kind: 'ticketStarted', ticket: '1' }),
				decision({ kind: 'handed', to: 'human', why: 'blocked', ticket: '1' }),
				decision({ kind: 'fault', place: 'setup', why: 'no disk', passing: false })
			)
		);
		expect(parts.map((p) => [p.name, p.state, p.said, p.visits])).toEqual([
			['Ticket #1', 'failed', 'stopped by a fault', 2],
			['Ticket #2', 'neutral', 'started', 1]
		]);
	});

	it('leaves a part with a person when one stopped the Build, and with no one when a merge or a close ended it', () => {
		const stopped = (by?: 'merged' | 'closed') =>
			standingOf({ at: at(), feature: '9', kind: 'stopped', ...(by === undefined ? {} : { by }) });
		expect(stopped()).toEqual({ state: 'handed', said: 'stopped by a person' });
		expect(stopped('merged')).toEqual({ state: 'neutral', said: 'ended by the merge' });
		expect(stopped('closed')).toEqual({ state: 'neutral', said: 'ended: Feature closed' });
	});

	it('keeps a Feedback round answered, and says what the Review after it found when the Build is handed back', () => {
		const parts = shape(
			book(
				decision({ kind: 'feedbackRound', end: 'answered', answered: [], left: [] }),
				decision({ kind: 'review', verdict: 'changes', summary: null, issues: [] }),
				decision({
					kind: 'handed',
					to: 'needsInfo',
					why: 'its Review still asks for changes',
					open: [
						{ axis: 'spec', text: 'It escapes twice.', path: 'src/a.ts', line: 3, fix: 'agent' },
						{ text: 'Name it.', fix: 'person' }
					]
				})
			)
		);
		expect(parts.map((p) => [p.name, p.said])).toEqual([
			['Feedback round', 'answered'],
			['Review', 'changes: 2 Open issues']
		]);
	});

	it('keeps asked for changes where the hand-back recorded no Open issues', () => {
		const parts = shape(
			book(
				decision({ kind: 'review', verdict: 'changes', summary: null, issues: [] }),
				decision({ kind: 'handed', to: 'needsInfo', why: 'x' })
			)
		);
		expect(parts.map((p) => p.said)).toEqual(['with a person']);
	});

	it('marks the part building now, and adds it when the Logbook has nothing for it yet', () => {
		const live = fromPartial<Building>({ kind: 'building', ticket: '2', step: 'build' });
		const started = book(decision({ kind: 'ticketStarted', ticket: '1' }), session());
		expect(shape(started, live).at(-1)).toEqual({
			name: 'Ticket #2',
			state: 'live',
			said: 'building now',
			visits: 1,
			items: 0
		});
		const review = fromPartial<Building>({ kind: 'building', ticket: null, step: 'reviewRound' });
		expect(shape(started, review).at(-1)?.name).toBe('Review');
	});

	it('names a part for every kind of Session: a Review round inside the Review, a Ticketless build in the part before it', () => {
		const rounds = book(
			decision({ kind: 'buildStarted', by: 'go', branch: 'nightjar/9', workflow: 'design' }),
			session({ kind: 'build', ticket: null }),
			session({ kind: 'review', ticket: null, outcome: 'changes' }),
			session({ kind: 'reviewRound', ticket: null, outcome: 'round 1' }),
			session({ kind: 'reviewRound', ticket: null, outcome: 'round 2' })
		);
		const parts = shape(rounds);
		expect(parts.map((p) => p.name)).toEqual(['Start', 'Review']);
		expect(parts.find((p) => p.name === 'Review')?.items).toBe(3);
		// the cost card says the kind in words, never its code name
		const about = aboutCard(rounds, (at) => escape(at.slice(11, 16)));
		expect(about).toContain('Review round <span>× 2</span>');
		expect(about).not.toContain('reviewRound');
	});

	it('files a Review round’s entry in the Review, as a fix that settles nothing by itself unless it was thrown away', () => {
		const ended = (end: 'fixed' | 'thrownAway' | 'paused' | 'stopped') =>
			shape(
				book(
					session({ kind: 'review', ticket: null, outcome: 'changes' }),
					decision({ kind: 'review', verdict: 'changes', summary: null, issues: [] }),
					session({ kind: 'reviewRound', ticket: null, outcome: 'round 1' }),
					decision({
						kind: 'reviewRound',
						round: 1,
						end,
						declined: [{ file: 'src/a.ts', problem: 'bad', reason: 'it is right' }]
					})
				)
			).at(-1);
		expect(ended('fixed')).toEqual({
			name: 'Review',
			state: 'neutral',
			said: 'fix 1 done',
			visits: 1,
			items: 4
		});
		// a fix that failed, or one a person stopped, ends the Review handed back: the person's move
		expect(ended('thrownAway')).toMatchObject({ state: 'handed', said: 'fix 1 thrown away' });
		expect(ended('paused')).toMatchObject({ state: 'neutral', said: 'fix 1 paused' });
		expect(ended('stopped')).toMatchObject({ state: 'handed', said: 'fix 1 stopped' });
	});

	it('keeps a Ticket’s Takes, their judge Session and the pick in the Ticket’s part', () => {
		const take = (k: number): Decision & Place => ({
			kind: 'take',
			take: k,
			of: 2,
			model: null,
			outcome: 'green',
			rounds: 0,
			lines: 1,
			branch: `nightjar/9-take-1-${String(k)}`,
			ticket: '1'
		});
		const takes = book(
			decision({ kind: 'ticketStarted', ticket: '1' }),
			session(),
			decision(take(1)),
			session(),
			decision(take(2)),
			session({ kind: 'judge', outcome: 'picked take 2', costUsd: 0.5 }),
			decision({ kind: 'picked', take: 2, rule: 'judge', reason: 'It does it all.', ticket: '1' }),
			decision({ kind: 'ticketBuilt', commit: 'abc', ticket: '1' }),
			decision({ kind: 'ticketStarted', ticket: '2' }),
			session({ ticket: '2' })
		);
		expect(shape(takes)).toEqual([
			{ name: 'Ticket #1', state: 'done', said: 'built', visits: 1, items: 8 },
			{ name: 'Ticket #2', state: 'neutral', said: 'started', visits: 1, items: 2 }
		]);
	});

	describe('a Review of two axes', () => {
		const axisRun = (
			axis: ReviewAxis,
			how: 'approve' | 'changes' | 'unfinished' | 'skipped',
			costUsd = 0.5
		): ReviewAxisRun => {
			const id = `${axis}-${String(minute)}`;
			const logged: LoggedSession = {
				id,
				at: at(),
				kind: 'review',
				ticket: null,
				outcome: how === 'unfinished' ? 'failed: it broke' : how,
				costUsd,
				durationMs: 60_000,
				transcript: '/dev/null',
				axis
			};
			if (how === 'skipped') return { axis, sessions: [], skipped: true };
			return {
				axis,
				sessions: [logged],
				skipped: false,
				entry: {
					at: at(),
					feature: '9',
					kind: 'review',
					axis,
					verdict: how === 'unfinished' ? null : how,
					summary: null,
					issues:
						how === 'changes' ? [{ file: 'src/a.ts', problem: 'bad', fix: 'agent' as const }] : []
				}
			};
		};
		const review = (...axes: ReviewAxisRun[]): LogbookItem => ({
			kind: 'review',
			review: { at: at(), axes }
		});

		it('is one item of the Review part, standing as the Review as a whole does', () => {
			const standing = (...axes: ReviewAxisRun[]) =>
				shape(book(decision({ kind: 'ticketStarted', ticket: '1' }), review(...axes))).at(-1);
			expect(standing(axisRun('standards', 'approve'), axisRun('spec', 'approve'))).toEqual({
				name: 'Review',
				state: 'done',
				said: 'approved',
				visits: 1,
				items: 1
			});
			expect(standing(axisRun('standards', 'changes'), axisRun('spec', 'approve'))).toMatchObject({
				state: 'neutral',
				said: 'asked for changes'
			});
			// an axis that did not finish holds the Review back from approving, as Nightjar's verdict does
			expect(
				standing(axisRun('standards', 'unfinished'), axisRun('spec', 'approve'))
			).toMatchObject({ state: 'neutral', said: 'asked for changes' });
			expect(
				standing(axisRun('standards', 'unfinished'), axisRun('spec', 'unfinished'))
			).toMatchObject({ state: 'failed', said: 'did not finish' });
			// a skipped axis holds nothing back
			expect(standing(axisRun('standards', 'skipped'), axisRun('spec', 'approve'))).toMatchObject({
				state: 'done',
				said: 'approved'
			});
		});

		it('keeps a fix round after it inside the Review, and counts a Review that ran again as a round, not each axis', () => {
			const rounds = book(
				review(axisRun('standards', 'changes'), axisRun('spec', 'approve')),
				session({ kind: 'fix', ticket: null, outcome: 'round 1' }),
				review(axisRun('standards', 'approve'), axisRun('spec', 'approve'))
			);
			expect(shape(rounds).map((p) => [p.name, p.said])).toEqual([['Review', 'approved']]);
			const card = runCard(partsOf(rounds, null), () => html``);
			// two Reviews are two rounds, though five Sessions ran: four axes and the fix
			expect(card).toContain('2 rounds');
			expect(card).not.toContain('5 rounds');
			expect(card).toContain('5 Sessions');
		});

		it("puts the pull request's facts under its link, and nothing where none are known", () => {
			const withPull = book(
				review(axisRun('standards', 'changes', 0.25)),
				decision({ kind: 'pullOpened', url: 'https://example.test/o/app/pull/7', created: true })
			);
			const stamp = (at: string) => escape(at);
			const chip = html`<span class="pf chk red">red</span>`;
			expect(aboutCard(withPull, stamp, false, '', chip)).toContain(
				'pull/7</a><span class="pfs"><span class="pf chk red">red</span></span>'
			);
			expect(aboutCard(withPull, stamp)).not.toContain('class="pfs"');
		});

		it('counts the cost card once for each Review, and every Session in its time and dollars', () => {
			const about = aboutCard(
				book(review(axisRun('standards', 'changes', 0.25), axisRun('spec', 'approve', 0.5))),
				(at) => escape(at)
			);
			expect(about).toContain('Review <span>× 1</span>');
			expect(about).toContain('$0.75');
			expect(about).toContain('2m 00s in Sessions');
		});
	});

	it('shows a build before the Logbook kept decisions by its Sessions, each part standing as its last Session ended', () => {
		const old: LogbookView = {
			...book(session(), session({ kind: 'fix', outcome: 'round 1 gave up' })),
			recorded: false
		};
		expect(shape(old)).toEqual([
			{ name: 'Ticket #1', state: 'neutral', said: 'round 1 gave up', visits: 1, items: 2 }
		]);
	});
});

describe('the Review as one part with its rounds', () => {
	interface Issue {
		readonly file: string;
		readonly line: number;
		readonly problem: string;
		readonly fix: 'agent' | 'person';
	}
	const issue = (problem: string, fix: 'agent' | 'person' = 'agent'): Issue => ({
		file: 'src/a.ts',
		line: 3,
		problem,
		fix
	});
	// one axis as the Logbook keeps it: its Session and its verdict entry; null issues for an axis that did not finish
	const axis = (a: ReviewAxis, issues: Issue[] | null): ReviewAxisRun => {
		const verdict = issues === null ? null : issues.length === 0 ? 'approve' : 'changes';
		return {
			axis: a,
			sessions: [
				{
					id: `${a}-${String(minute)}`,
					at: at(),
					kind: 'review',
					ticket: null,
					outcome: verdict ?? 'failed: it broke',
					costUsd: 0.5,
					durationMs: 60_000,
					transcript: '/dev/null',
					axis: a
				}
			],
			skipped: false,
			entry: {
				at: at(),
				feature: '9',
				kind: 'review',
				axis: a,
				verdict,
				summary: verdict === 'approve' ? 'Fine.' : 'Needs work.',
				issues: (issues ?? []).map((i) => ({ ...i, axis: a }))
			}
		};
	};
	const pass = (standards: Issue[], spec: Issue[]): LogbookItem => ({
		kind: 'review',
		review: { at: at(), axes: [axis('standards', standards), axis('spec', spec)] }
	});
	// a fix as the Logbook keeps it: the Review round's Session, and its entry
	const fix = (
		round: number,
		end: 'fixed' | 'thrownAway',
		declined: { file: string; problem: string; reason: string }[] = []
	): LogbookItem[] => [
		session({ kind: 'reviewRound', ticket: null, outcome: 'fixed', costUsd: 2 }),
		decision({
			kind: 'reviewRound',
			round,
			end,
			declined,
			...(end === 'fixed' ? { commit: `c${String(round)}` } : { why: 'the check stayed red' })
		})
	];
	// `rounds` is the run's `review.fixRounds` as its `buildStarted` records it; an older Logbook records none
	const started = (by: 'go' | 'feedback' = 'go', rounds?: number) =>
		decision({
			kind: 'buildStarted',
			by,
			branch: 'nightjar/9',
			workflow: null,
			...(rounds === undefined ? {} : { reviewFixRounds: rounds })
		});
	const built = () => [
		decision({ kind: 'ticketStarted', ticket: '1' }),
		session(),
		decision({ kind: 'ticketBuilt', commit: 'abc', ticket: '1' })
	];
	const opened = (created = true) =>
		decision({ kind: 'pullOpened', url: 'https://example.test/pull/9', created });
	const reviews = (b: LogbookView, live: Building | null = null, limit?: number) =>
		partsOf(b, live, limit).filter((p) => p.kind === 'review');
	const modelOf = (b: LogbookView, live: Building | null = null, limit?: number) =>
		reviews(b, live, limit)[0]?.review;
	const reading = fromPartial<Building>({
		kind: 'building',
		ticket: null,
		step: 'review',
		round: null,
		rounds: null,
		startedAt: '2026-01-01T10:00:00.000Z'
	});

	it('builds a Review approved in round 2: both rounds with both axes, and the fix between them', () => {
		const escapes = issue('It escapes twice.');
		const approved = book(
			started('go', 3),
			...built(),
			pass([escapes], []),
			...fix(1, 'fixed'),
			pass([], []),
			opened()
		);
		const model = modelOf(approved);
		// the run's own limit, as its `buildStarted` recorded it
		expect(model?.limit).toBe(3);
		// not today's factory.json: it changed since, and the recorded one wins
		expect(modelOf(approved, null, 5)?.limit).toBe(3);
		expect(model?.rounds.map((r) => [r.round, r.verdict])).toEqual([
			[1, 'changes'],
			[2, 'approve']
		]);
		const first = model?.rounds[0];
		expect(first?.axes.standards).toMatchObject({
			state: 'changes',
			verdict: 'changes',
			summary: 'Needs work.',
			issues: [
				{ axis: 'standards', problem: 'It escapes twice.', file: 'src/a.ts', line: 3, fix: 'agent' }
			]
		});
		expect(first?.axes.spec).toMatchObject({ state: 'approved', verdict: 'approve', issues: [] });
		expect(first?.costUsd).toBe(1);
		expect(model?.fixes).toEqual([
			expect.objectContaining({
				fix: 1,
				state: 'done',
				given: [expect.objectContaining({ problem: 'It escapes twice.' })],
				taken: 1,
				declined: [],
				commit: 'c1',
				costUsd: 2
			})
		]);
		expect(model?.fixes[0]?.sessions).toHaveLength(1);
		expect(model?.end).toEqual({ kind: 'approved' });
		// four axes at $0.50 and the fix at $2
		expect(model?.costUsd).toBe(4);
		// a finished run whose Logbook records no limit does not take today's factory.json's: its limit is not known, and the map says "Round N", not "of M"
		const older = book(
			started(),
			...built(),
			pass([escapes], []),
			...fix(1, 'fixed'),
			pass([], []),
			opened()
		);
		expect(modelOf(older, null, 3)?.limit).toBeNull();
		// the run building now, with none recorded, does: factory.json is what it is running on
		expect(modelOf(book(started(), ...built()), reading, 3)?.limit).toBe(3);
	});

	it('puts every Session of a Review round in the Review part, and draws no Review rounds part', () => {
		const approved = book(
			started(),
			...built(),
			pass([issue('It escapes twice.')], []),
			...fix(1, 'fixed'),
			pass([], []),
			opened()
		);
		const parts = partsOf(approved, null);
		expect(parts.map((p) => p.name)).toEqual([
			'Start',
			'Ticket #1',
			'Review',
			'Draft pull request'
		]);
		const review = parts.find((p) => p.kind === 'review');
		const roundSessions = review?.items.filter(
			({ item }) => item.kind === 'session' && item.session.kind === 'reviewRound'
		);
		expect(roundSessions).toHaveLength(1);
		// a running fix is in the Review too
		const fixing = fromPartial<Building>({
			kind: 'building',
			ticket: null,
			step: 'reviewRound',
			round: 1,
			rounds: 3,
			startedAt: '2026-01-01T10:00:00.000Z'
		});
		const live = partsOf(book(started(), ...built(), pass([issue('x')], [])), fixing);
		expect(live.map((p) => [p.name, p.state])).toEqual([
			['Start', 'neutral'],
			['Ticket #1', 'done'],
			['Review', 'live']
		]);
		expect(live.at(-1)?.review).toMatchObject({
			limit: 3,
			fixes: [{ fix: 1, state: 'running', taken: 1 }],
			end: { kind: 'inFlight' }
		});
	});

	it('keeps a Pull-check fix and a Conflict fix after an approved Review, and the check rounds they run, out of the Review', () => {
		// src/build.ts hands a Pull-check fix's check, and a Conflict fix's, to the fix rounds with no Ticket, after the draft opens
		const after = book(
			started(),
			...built(),
			pass([], []),
			opened(),
			session({ kind: 'pullChecks', ticket: null, outcome: 'pull checks 1', costUsd: 1 }),
			session({ kind: 'quick', ticket: null, outcome: 'quick round 1', costUsd: 0.5 }),
			session({ kind: 'fix', ticket: null, outcome: 'round 1', costUsd: 0.5 }),
			decision({ kind: 'pullFix', round: 1, rounds: 3, failing: [], end: 'pushed' }),
			session({ kind: 'conflicts', ticket: null, outcome: 'conflicts 1', costUsd: 1 }),
			session({ kind: 'fix', ticket: null, outcome: 'round 1', costUsd: 0.5 })
		);
		const parts = partsOf(after, null, 2);
		expect(parts.map((p) => p.name)).toEqual([
			'Start',
			'Ticket #1',
			'Review',
			'Draft pull request',
			'Pull-check fix',
			'Conflict fix'
		]);
		const sessionsIn = (name: string) =>
			parts
				.find((p) => p.name === name)
				?.items.flatMap(({ item }) => (item.kind === 'session' ? [item.session.kind] : []));
		expect(sessionsIn('Pull-check fix')).toEqual(['pullChecks', 'quick', 'fix']);
		expect(sessionsIn('Conflict fix')).toEqual(['conflicts', 'fix']);
		// the approved Review draws no fix chip, and stays approved
		const model = parts.find((p) => p.kind === 'review')?.review;
		expect(model?.fixes).toEqual([]);
		expect(model?.end).toEqual({ kind: 'approved' });
		// a check round of the Pull-check fix running now is that fix's, not the Review's
		const checking = fromPartial<Building>({
			kind: 'building',
			ticket: null,
			step: 'fix',
			round: 1,
			rounds: 3,
			startedAt: '2026-01-01T10:00:00.000Z'
		});
		const live = partsOf(book(...after.items.slice(0, 9)), checking, 2);
		expect(live.at(-1)).toMatchObject({ name: 'Pull-check fix', state: 'live' });
		expect(live.find((p) => p.kind === 'review')?.review?.end).toEqual({ kind: 'approved' });
		// and a Quick or fix round the Review model is given after its approval starts no fix
		const review = parts.find((p) => p.kind === 'review');
		expect(
			reviewOf([...(review?.items.map(({ item }) => item) ?? []), ...after.items.slice(7, 9)], {
				handed: null,
				live: null
			})
		).toMatchObject({ fixes: [], end: { kind: 'approved' } });
	});

	it('says what a fix was given is not known where the Logbook holds no round right before it, and never "took 0"', () => {
		// the usage limit cut a fix off in the run before: this run's Review part starts with the fix, as the build goes on with it
		const resumed = book(started(), ...fix(1, 'fixed'), pass([], []), opened());
		const model = modelOf(resumed, null, 2);
		expect(model?.fixes).toEqual([
			expect.objectContaining({ fix: 1, state: 'done', given: null, taken: null })
		]);
		const only = model?.fixes[0];
		if (model === undefined || only === undefined) throw new Error('no fix');
		expect(fixSaid(only).word).toBe('done');
		expect(fixWord(only)).toBe('done, its issues not logged');
		expect(takenLine(only)).toBe('the issues it was given are not in the Logbook');
		const panels = String(reviewPanels(model, { prefix: 'review', part: 'p-review' }));
		expect(panels).toContain('the issues it was given are not in the Logbook');
		expect(panels).not.toContain('took 0');
		// it is drawn where it ran, before round 1, with an arrow on into the round: on the map, in its Tab order, and on a phone
		expect(stepsOf(model).map((s) => s.kind)).toEqual(['fix', 'round']);
		const map = String(runCard(partsOf(resumed, null, 2), () => html``));
		const hit = /class="wm-hit" x="([\d.]+)"/.exec(map)?.[1];
		const round = /class="wm-round" x="([\d.]+)"/.exec(map)?.[1];
		expect(Number(hit)).toBeLessThan(Number(round));
		expect(map.indexOf('data-open="review-fix-1"')).toBeLessThan(
			map.indexOf('data-open="review-round-1"')
		);
		expect(map).toMatch(
			/data-open="review-fix-1"[^]*?class="wm-head"[^]*?data-open="review-round-1"/
		);
		const stack = String(reviewStack(model, { prefix: 'review', part: 'p-review' }));
		expect(stack.indexOf('data-open="review-fix-1"')).toBeLessThan(
			stack.indexOf('data-open="review-round-1"')
		);
	});

	it('shows a fix running while its check runs a Quick or fix round on no Ticket, and draws no part of that round', () => {
		// src/review-round.ts hands its check to the fix rounds with `ticket: null`: the status file says `quick` or `fix`, not `reviewRound`
		const asked = () =>
			book(
				started(),
				...built(),
				pass([issue('x')], []),
				session({ kind: 'reviewRound', ticket: null, outcome: 'fixed', costUsd: 2 })
			);
		for (const step of ['quick', 'fix'] as const) {
			const checking = fromPartial<Building>({
				kind: 'building',
				ticket: null,
				step,
				round: 2,
				rounds: 3,
				startedAt: '2026-01-01T10:00:00.000Z'
			});
			const parts = partsOf(asked(), checking, 2);
			expect(parts.map((p) => [p.name, p.state])).toEqual([
				['Start', 'neutral'],
				['Ticket #1', 'done'],
				['Review', 'live']
			]);
			// the fix keeps its own number, not the check's round, and the limit stays the Review's
			expect(parts.at(-1)?.review).toMatchObject({
				limit: 2,
				fixes: [{ fix: 1, state: 'running', taken: 1 }],
				end: { kind: 'inFlight' }
			});
		}
		// a Ticket's Quick round is still that Ticket's, and the Review ahead of it is drawn dashed
		const ticket = fromPartial<Building>({
			kind: 'building',
			ticket: '2',
			step: 'quick',
			round: 1,
			rounds: 3,
			startedAt: '2026-01-01T10:00:00.000Z'
		});
		expect(
			partsOf(book(started(), ...built()), ticket, 2).map((p) => [p.name, p.ahead === true])
		).toEqual([
			['Start', false],
			['Ticket #1', false],
			['Ticket #2', false],
			['Review', true]
		]);
	});

	it('builds three rounds then a hand-back with a person’s issue still open, split by who fixes them', () => {
		const settle = issue('Pick a cache size.', 'person');
		const stays = issue('It escapes twice.');
		const twice = issue('Name it once.');
		const handed = book(
			started(),
			...built(),
			pass([stays], [settle]),
			...fix(1, 'fixed'),
			pass([stays, twice], [settle]),
			...fix(2, 'fixed', [
				{ file: 'src/a.ts', problem: 'Name it once.', reason: 'It is named once.' }
			]),
			pass([stays], [settle]),
			opened(),
			decision({
				kind: 'handed',
				to: 'human',
				why: 'its Review still asks for changes',
				cause: 'review',
				open: [
					{ axis: 'standards', text: 'It escapes twice.', path: 'src/a.ts', line: 3, fix: 'agent' },
					{ axis: 'spec', text: 'Pick a cache size.', path: 'src/a.ts', line: 3, fix: 'person' }
				],
				rounds: { used: 2, limit: 2 }
			})
		);
		const model = modelOf(handed);
		expect(model?.limit).toBe(2);
		expect(model?.rounds).toHaveLength(3);
		expect(model?.rounds.map((r) => r.axes.spec.issues.map((i) => i.fix))).toEqual([
			['person'],
			['person'],
			['person']
		]);
		// each fix is given only the issues a Session should fix
		expect(model?.fixes.map((f) => [f.fix, f.state, f.given?.length, f.taken])).toEqual([
			[1, 'done', 1, 1],
			[2, 'done', 2, 1]
		]);
		expect(model?.fixes[1]?.declined).toEqual([
			{ axis: 'standards', problem: 'Name it once.', file: 'src/a.ts', reason: 'It is named once.' }
		]);
		expect(model?.end).toEqual({
			kind: 'handedBack',
			why: 'ranOut',
			person: [
				{ axis: 'spec', problem: 'Pick a cache size.', file: 'src/a.ts', line: 3, fix: 'person' }
			],
			rest: [
				{ axis: 'standards', problem: 'It escapes twice.', file: 'src/a.ts', line: 3, fix: 'agent' }
			]
		});
		// a hand-back whose Review left only a person's issues says so
		const yours = book(
			started(),
			...built(),
			pass([], [settle]),
			opened(),
			decision({
				kind: 'handed',
				to: 'human',
				why: 'its Review left issues for a person to settle',
				cause: 'review'
			})
		);
		expect(modelOf(yours)?.end).toMatchObject({
			kind: 'handedBack',
			why: 'person',
			person: [{ problem: 'Pick a cache size.' }],
			rest: []
		});
	});

	it('builds a fix that fails in round 1 as handed back, with its why and its check’s red in the Review', () => {
		const stays = issue('It escapes twice.');
		const failed = book(
			started(),
			...built(),
			pass([stays], []),
			session({ kind: 'reviewRound', ticket: null, outcome: 'fixed', costUsd: 1.5 }),
			decision({ kind: 'checkRed', report: 'x', round: 1, rounds: 3 }),
			session({ kind: 'reviewRound', ticket: null, outcome: 'round 1', costUsd: 0.5 }),
			decision({
				kind: 'reviewRound',
				round: 1,
				end: 'thrownAway',
				why: 'the check stayed red',
				declined: []
			}),
			opened(),
			decision({
				kind: 'handed',
				to: 'human',
				why: 'its Review round 1 was thrown away: the check stayed red',
				cause: 'review',
				rounds: { used: 1, limit: 3 }
			})
		);
		const [review] = reviews(failed);
		expect(review?.items.map(({ item }) => item.kind)).toEqual([
			'review',
			'session',
			'decision',
			'session',
			'decision'
		]);
		expect(review?.review?.fixes).toEqual([
			expect.objectContaining({
				fix: 1,
				state: 'failed',
				why: 'the check stayed red',
				taken: 1,
				costUsd: 2
			})
		]);
		expect(review?.review?.fixes[0]?.sessions).toHaveLength(2);
		// with no Open issues recorded, the last round's issues are the ones still open
		expect(review?.review?.end).toEqual({
			kind: 'handedBack',
			why: 'fixFailed',
			person: [],
			rest: [
				{ axis: 'standards', problem: 'It escapes twice.', file: 'src/a.ts', line: 3, fix: 'agent' }
			]
		});
		expect(review?.review?.rounds).toHaveLength(1);
	});

	it('builds a Review still reading round 2: its axes read, with no verdict, and the Review is in flight', () => {
		const second = book(
			started(),
			...built(),
			pass([issue('It escapes twice.')], []),
			...fix(1, 'fixed')
		);
		const [review] = reviews(second, reading);
		expect(review?.state).toBe('live');
		const model = review?.review;
		expect(model?.rounds).toHaveLength(2);
		expect(model?.rounds[1]).toMatchObject({
			round: 2,
			verdict: null,
			axes: {
				standards: { state: 'reading', verdict: null, issues: [] },
				spec: { state: 'reading', verdict: null, issues: [] }
			}
		});
		expect(model?.end).toEqual({ kind: 'inFlight' });
		// Standards has read round 2 and Spec reads it still
		const half = book(
			started(),
			...built(),
			pass([issue('It escapes twice.')], []),
			...fix(1, 'fixed'),
			{ kind: 'review', review: { at: at(), axes: [axis('standards', [])] } }
		);
		expect(modelOf(half, reading)?.rounds[1]).toMatchObject({
			verdict: null,
			axes: { standards: { state: 'approved', verdict: 'approve' }, spec: { state: 'reading' } }
		});
		// the first round reads before any is logged
		expect(modelOf(book(started(), ...built()), reading)?.rounds).toMatchObject([
			{ round: 1, verdict: null }
		]);
	});

	it('gives a Feature whose second run reviewed again two Review parts, the second after its Feedback round', () => {
		const settle = issue('Pick a cache size.', 'person');
		const twoRuns = book(
			started('go', 3),
			...built(),
			pass([], [settle]),
			opened(),
			decision({
				kind: 'handed',
				to: 'human',
				why: 'its Review left issues for a person to settle',
				cause: 'review',
				rounds: { used: 0, limit: 3 }
			}),
			started('feedback', 2),
			decision({ kind: 'feedbackRound', end: 'answered', answered: ['c1'], left: [] }),
			pass([issue('It escapes twice.')], []),
			...fix(1, 'fixed'),
			pass([], []),
			opened(false)
		);
		const parts = partsOf(twoRuns, null);
		expect(parts.map((p) => p.name)).toEqual([
			'Start',
			'Ticket #1',
			'Review',
			'Draft pull request',
			'Feedback round',
			'Review'
		]);
		const [first, second] = parts.filter((p) => p.kind === 'review');
		expect(first?.review).toMatchObject({
			limit: 3,
			rounds: [{ round: 1, verdict: 'changes' }],
			fixes: [],
			end: { kind: 'handedBack', why: 'person' }
		});
		// the second run's rounds start again from 1, with its own limit
		expect(second?.review).toMatchObject({
			limit: 2,
			rounds: [
				{ round: 1, verdict: 'changes' },
				{ round: 2, verdict: 'approve' }
			],
			fixes: [{ fix: 1, state: 'done' }],
			end: { kind: 'approved' }
		});
		expect(second?.key).not.toBe(first?.key);
		// the run building now reads its first round in a Review part of its own, after its Feedback round
		const live = partsOf(book(...twoRuns.items.slice(0, -5)), reading);
		expect(live.map((p) => [p.name, p.state]).slice(-2)).toEqual([
			['Feedback round', 'done'],
			['Review', 'live']
		]);
		expect(live.at(-1)?.review).toMatchObject({
			rounds: [{ round: 1, verdict: null }],
			end: { kind: 'inFlight' }
		});
		expect(live.find((p) => p.kind === 'review')?.review?.end).toMatchObject({
			kind: 'handedBack'
		});
	});

	it('draws nothing ahead while a later run’s Feedback round or its check runs, before that run has reviewed', () => {
		const run1 = [
			started('go', 3),
			...built(),
			pass([], [issue('Pick a cache size.', 'person')]),
			opened(),
			decision({
				kind: 'handed',
				to: 'human',
				why: 'its Review left issues for a person to settle',
				cause: 'review',
				rounds: { used: 0, limit: 3 }
			})
		];
		// run 2 has a Step that goes round after all Tickets, which a build before its Review draws dashed
		const run2 = decision({
			kind: 'buildStarted',
			by: 'feedback',
			branch: 'nightjar/9',
			workflow: 'design',
			steps: [{ name: 'polish', point: 'afterAllTickets', rounds: 3 }],
			reviewFixRounds: 2
		});
		const living = (step: Building['step'], ticket: string | null = null) =>
			fromPartial<Building>({
				kind: 'building',
				ticket,
				step,
				round: null,
				rounds: null,
				startedAt: '2026-01-01T10:00:00.000Z'
			});
		const ahead = (b: LogbookView, live: Building) =>
			partsOf(b, live, 2)
				.filter((p) => p.ahead === true)
				.map((p) => p.key);
		// the Feedback round's Session, then the Quick round that checks its work (`ticket: null`): both are in the Feedback round, so the map stays the same between them
		expect(ahead(book(...run1, run2), living('feedback'))).toEqual([]);
		const answered = book(
			...run1,
			run2,
			session({ kind: 'feedback', ticket: null, outcome: 'answered' })
		);
		for (const step of ['quick', 'fix', 'rerun'] as const)
			expect(ahead(answered, living(step))).toEqual([]);
		expect(partsOf(answered, living('quick'), 2).at(-1)).toMatchObject({
			key: 'feedback',
			state: 'live'
		});
		// a Ticket the run builds is before its Review: the Step and the Review are drawn ahead
		expect(ahead(book(...run1, run2), living('build', '2'))).toEqual(['step:polish', 'review:2']);
	});

	it('says "your move" only on the last Review handed back, never on an earlier run’s', () => {
		const settle = issue('Pick a cache size.', 'person');
		const handed = () =>
			decision({
				kind: 'handed',
				to: 'human',
				why: 'its Review left issues for a person to settle',
				cause: 'review',
				rounds: { used: 0, limit: 3 }
			});
		const twice = book(
			started(),
			...built(),
			pass([], [settle]),
			opened(),
			handed(),
			started('feedback'),
			decision({ kind: 'feedbackRound', end: 'answered', answered: ['c1'], left: [] }),
			pass([], [settle]),
			opened(false),
			handed()
		);
		const [first, second] = reviews(twice);
		if (first === undefined || second === undefined) throw new Error('two Review parts');
		// both runs' Reviews were handed back; only the second is still the person's move
		expect(first.review?.end.kind).toBe('handedBack');
		expect(first.state).not.toBe('handed');
		expect(reviewSaid(first)).toMatch(/^Handed back\. Round 1/);
		expect(reviewSaid(first)).not.toContain('your move');
		expect(second.state).toBe('handed');
		expect(reviewSaid(second)).toMatch(/^Handed back: your move\. Round 1/);
	});

	it('says "your move" on no Review when the run after a hand-back ended before its own Review', () => {
		const settle = issue('Pick a cache size.', 'person');
		const run1 = [
			started(),
			...built(),
			pass([], [settle]),
			opened(),
			decision({
				kind: 'handed',
				to: 'human',
				why: 'its Review left issues for a person to settle',
				cause: 'review',
				rounds: { used: 0, limit: 3 }
			})
		];
		// run 2, a Feedback round, fails or pauses before it reaches its Review
		for (const ending of [
			decision({
				kind: 'feedbackRound',
				end: 'thrownAway',
				why: 'the check stayed red',
				answered: [],
				left: []
			}),
			decision({ kind: 'fault', place: 'setup', why: 'no disk', passing: false }),
			decision({ kind: 'paused', why: 'the daily limit' })
		]) {
			const parts = partsOf(book(...run1, started('feedback'), ending), null, 2);
			const [first, ...later] = parts.filter((p) => p.kind === 'review');
			if (first === undefined) throw new Error('a Review part');
			expect(later).toEqual([]);
			expect(first.review?.end.kind).toBe('handedBack');
			expect(first.state).not.toBe('handed');
			expect(reviewSaid(first)).not.toContain('your move');
			const draft = parts.find((p) => p.kind === 'pull');
			expect(draft?.said).not.toContain('your move');
			expect(draft?.also).toBeUndefined();
		}
		// with the run itself the last, its Review handed back is still the person's move
		const still = partsOf(book(...run1), null, 2);
		expect(still.find((p) => p.kind === 'review')?.state).toBe('handed');
		expect(still.find((p) => p.kind === 'pull')).toMatchObject({
			said: 'opened: your move',
			also: '1 issue Still open'
		});
	});

	it('says a merge or a close ended the Review, and leaves it with no one', () => {
		const said = (by?: 'merged' | 'closed') => {
			const [review] = reviews(
				book(
					started(),
					...built(),
					pass([], [issue('Pick a cache size.', 'person')]),
					decision({ kind: 'stopped', ...(by === undefined ? {} : { by }) })
				)
			);
			if (review === undefined) throw new Error('a Review part');
			return [review.state, reviewSaid(review)];
		};
		expect(said('merged')).toEqual(['neutral', 'ended by the merge']);
		expect(said('closed')).toEqual(['neutral', 'ended: Feature closed']);
		expect(said()).toEqual(['handed', 'Handed back: your move. Stopped by a person.']);
	});

	it('settles a Review handed back and its draft once the pull request merged', () => {
		const settle = issue('Pick a cache size.', 'person');
		const handedBack = (open: boolean) =>
			book(
				started(),
				...built(),
				pass([issue('It escapes twice.')], [settle]),
				...fix(1, 'fixed'),
				pass([], [settle]),
				opened(),
				decision({
					kind: 'handed',
					to: 'human',
					why: 'its Review left issues for a person to settle',
					cause: 'review',
					// a hand-back that recorded no Open issues counts none Still open on its draft
					...(open
						? {
								open: [
									{
										axis: 'spec',
										text: 'Pick a cache size.',
										path: 'src/a.ts',
										line: 3,
										fix: 'person'
									}
								]
							}
						: { open: [] }),
					rounds: { used: 1, limit: 3 }
				})
			);
		const merged = { url: 'https://example.test/pull/9', at: '2026-01-02T09:00:00.000Z' };
		for (const open of [true, false]) {
			const before = partsOf(handedBack(open), null, 3);
			expect(before.find((p) => p.kind === 'review')?.state).toBe('handed');
			expect(before.find((p) => p.kind === 'pull')?.said).toBe('opened: your move');
			const after = withMerge(before, merged);
			const review = after.find((p) => p.kind === 'review');
			if (review === undefined) throw new Error('a Review part');
			expect(review.state).not.toBe('handed');
			expect(reviewSaid(review)).toMatch(/^Handed back\. /);
			expect(reviewSaid(review)).not.toContain('your move');
			const draft = after.find((p) => p.kind === 'pull');
			expect(draft).toMatchObject({ state: 'done', said: 'opened' });
			expect(draft?.also).toBeUndefined();
			expect(after.at(-1)?.kind).toBe('merged');
			// the drawn map says it too
			expect(runCard(after, () => html``)).not.toContain('your move');
		}
	});

	it('puts a Review logged before the axes under Standards', () => {
		const older = book(
			session({ kind: 'review', ticket: null, outcome: 'changes' }),
			decision({
				kind: 'review',
				verdict: 'changes',
				summary: 'Needs a test.',
				issues: [{ file: 'src/a.ts', problem: 'No test.' }]
			})
		);
		const round = modelOf(older)?.rounds[0];
		expect(round?.axes.standards).toMatchObject({
			state: 'changes',
			verdict: 'changes',
			summary: 'Needs a test.',
			issues: [{ axis: 'standards', problem: 'No test.', file: 'src/a.ts', fix: 'agent' }]
		});
		expect(round?.axes.standards.sessions).toHaveLength(1);
		expect(round?.axes.spec.state).toBe('none');
		expect(round?.verdict).toBe('changes');
		// a fix round from before the Logbook kept Review rounds has no entry, so it says nothing of how the Review ended
		const legacy = modelOf(whole());
		expect(legacy?.fixes).toMatchObject([{ fix: 1, state: 'stopped' }]);
		expect(legacy?.end).toEqual({ kind: 'unsettled', why: 'unknown' });
	});
});

describe('the run card', () => {
	const entries = (items: readonly { at: number }[], key: string) =>
		joinHtml(items.map((i) => html`<li data-key="${escape(key)}-${i.at}"></li>`));

	it('draws a box per part left to right, a loop over a Step that went round, the built Tickets folded with their rounds, a row per part in the table, and opens the last part', () => {
		const parts = partsOf(whole(), null);
		const card = runCard(parts, entries);
		const titles = [...card.matchAll(/<title>([^<]*)<\/title>/g)].map((m) => m[1]);
		expect(titles).toEqual(parts.map((p) => p.name));
		const xs = [...card.matchAll(/<rect class="wm-box" x="([\d.]+)"/g)].map((m) => Number(m[1]));
		expect([...xs].sort((a, b) => a - b)).toEqual(xs);
		const loops = [...card.matchAll(/<text class="wm-loop"[^>]*>([^<]*)<\/text>/g)].map(
			(m) => m[1]
		);
		expect(loops).toEqual(['2 rounds']);
		// both Tickets are built and the build went on: one stacked box, each Ticket a line that opens its own detail
		expect(card.match(/<g class="lb-is-done lb-fold">/g)).toHaveLength(1);
		expect(card).toContain('>2 of 2 built</text>');
		expect(card).toContain('<a href="#part-2" data-box="part-2"><title>Ticket #1</title>');
		expect(card).toContain('>#1 took 1 fix round</text>');
		expect(card).toContain('>#2</text>');
		expect([...card.matchAll(/<td><a href="#(part-\d+)"/g)].map((m) => m[1])).toEqual(
			parts.map((_, i) => `part-${String(i + 1)}`)
		);
		// one detail shows, the last part's, with its entries keyed apart from the whole list
		expect(card.match(/<section class="wf-box" id="part-\d+" aria-label="[^"]+">/g)).toEqual([
			'<section class="wf-box" id="part-6" aria-label="Draft pull request">'
		]);
		expect(card).toContain('data-first="part-6"');
		expect(card).toContain('<li data-key="m1-2"></li>');
		expect(runCard([], entries)).toBe('');
	});

	it('rings the part building now and no other, and tags each row with how its part stands', () => {
		const live = fromPartial<Building>({ kind: 'building', ticket: '2', step: 'build' });
		const failed = book(
			decision({ kind: 'ticketStarted', ticket: '1' }),
			decision({ kind: 'fault', ticket: '1', place: 'commit', why: 'boom', passing: false })
		);
		const card = runCard(partsOf(failed, live), entries);
		expect(card.match(/<rect class="wm-run"/g)).toHaveLength(1);
		expect(card).toMatch(
			/<g class="lb-is-live lb-now"><a [^>]*><title>Ticket #2<\/title><rect class="wm-run"/
		);
		// the build went on to Ticket #2, so Ticket #1's failure is one it got past
		expect(card).toContain('<tr class="lb-is-failed lb-past"><td><a href="#part-1"');
		expect(card).toContain('<tr class="lb-is-live"><td><a href="#part-2"');
		const stopped = runCard(partsOf(failed, null), entries);
		expect(stopped).not.toContain('wm-run');
		expect(stopped).toContain('<tr class="lb-is-failed"><td><a href="#part-1"');
	});

	it('quiets a failure the build got past, keeps a failure that ended it loud, and opens on the one that ended it', () => {
		// Start's setup failed, then the Ticket was built and the pull request opened
		const recovered = book(
			decision({ kind: 'buildStarted', by: 'go', branch: 'nightjar/9', workflow: null }),
			decision({ kind: 'setup', command: 'npm ci', ok: false }),
			decision({ kind: 'ticketStarted', ticket: '1' }),
			session(),
			decision({ kind: 'ticketBuilt', commit: 'abc', ticket: '1' }),
			decision({ kind: 'pullOpened', url: 'https://example.test/pull/9', created: true })
		);
		const parts = partsOf(recovered, null);
		expect(parts.map((p) => [p.name, p.state, p.past])).toEqual([
			['Start', 'failed', true],
			['Ticket #1', 'done', false],
			['Draft pull request', 'done', false]
		]);
		const card = runCard(parts, entries);
		expect(card).toContain('<g class="lb-is-failed lb-past"><a href="#part-1"');
		expect(card).toContain('<tr class="lb-is-failed lb-past"><td><a href="#part-1"');
		expect(card).toContain('data-first="part-3"');
		// a part done before the failure does not get the build past it: Ticket #1 was thrown away after Ticket #2 was built, and nothing moved on
		const ended = book(
			decision({ kind: 'ticketStarted', ticket: '2' }),
			decision({ kind: 'ticketBuilt', commit: 'abc', ticket: '2' }),
			decision({ kind: 'ticketStarted', ticket: '1' }),
			decision({ kind: 'thrownAway', branch: 'b', why: 'red', ticket: '1' }),
			decision({ kind: 'ticketStarted', ticket: '3' })
		);
		const endedParts = partsOf(ended, null);
		expect(endedParts.map((p) => [p.name, p.state, p.past])).toEqual([
			['Ticket #2', 'done', false],
			['Ticket #1', 'failed', false],
			['Ticket #3', 'neutral', false]
		]);
		const endedCard = runCard(endedParts, entries);
		expect(endedCard).toContain('<g class="lb-is-failed"><a href="#part-2"');
		expect(endedCard).toContain('<tr class="lb-is-failed"><td><a href="#part-2"');
		expect(endedCard).toContain('data-first="part-2"');
	});

	it('puts a catch-up and a Base merge in the Start part, which they neither fail nor start a part of their own', () => {
		const parts = partsOf(
			book(
				decision({ kind: 'buildStarted', by: 'go', branch: 'nightjar/9', workflow: null }),
				decision({ kind: 'catchUp', end: 'conflicts', base: 'origin/main' }),
				decision({ kind: 'catchUp', end: 'merged', base: 'origin/main' }),
				decision({ kind: 'baseMerge', end: 'merged', base: 'origin/main' }),
				decision({ kind: 'baseMerge', end: 'undone', base: 'origin/main' }),
				decision({ kind: 'ticketStarted', ticket: '1' }),
				session()
			),
			null
		);
		expect(parts.map((p) => [p.name, p.state])).toEqual([
			['Start', 'neutral'],
			['Ticket #1', 'neutral']
		]);
	});

	it('keeps a catch-up and a Base merge in the Start part, not in the part the build is in when it is read', () => {
		const parts = partsOf(
			book(
				decision({ kind: 'buildStarted', by: 'go', branch: 'nightjar/9', workflow: null }),
				decision({ kind: 'ticketStarted', ticket: '1' }),
				decision({ kind: 'catchUp', end: 'none', base: 'origin/main' }),
				decision({ kind: 'baseMerge', end: 'merged', base: 'origin/main' })
			),
			null
		);
		const kindsIn = (name: string) =>
			parts
				.find((p) => p.name === name)
				?.items.map(({ item }) => (item.kind === 'decision' ? item.entry.kind : item.kind));
		expect(kindsIn('Start')).toEqual(['buildStarted', 'catchUp', 'baseMerge']);
		expect(kindsIn('Ticket #1')).toEqual(['ticketStarted']);
	});

	it('puts a setup run again for a red check in its Ticket’s part, and a first setup in Start', () => {
		const parts = partsOf(
			book(
				decision({ kind: 'buildStarted', by: 'go', branch: 'nightjar/9', workflow: null }),
				decision({ kind: 'setup', command: 'npm ci', ok: true }),
				decision({ kind: 'ticketStarted', ticket: '1' }),
				decision({
					kind: 'setup',
					command: 'npm ci',
					ok: false,
					again: 'check',
					ticket: '1'
				})
			),
			null
		);
		// the failed rerun is the Ticket's, so Start is not marked failed
		expect(parts.map((p) => [p.name, p.state])).toEqual([
			['Start', 'neutral'],
			['Ticket #1', 'failed']
		]);
	});

	it('says in words what came of a failure the build got past: passed when the Logbook shows it ran again, else went on', () => {
		// the Start's own setup ran again and passed
		const rerun = book(
			decision({ kind: 'buildStarted', by: 'go', branch: 'nightjar/9', workflow: null }),
			decision({ kind: 'setup', command: 'npm ci', ok: false }),
			decision({ kind: 'setup', command: 'npm ci', ok: true }),
			decision({ kind: 'ticketStarted', ticket: '1' }),
			session(),
			decision({ kind: 'ticketBuilt', commit: 'abc', ticket: '1' })
		);
		const passed = partsOf(rerun, null);
		expect(passed[0]?.then).toBe('then passed');
		expect(passed[1]?.then).toBeNull();
		const card = runCard(passed, entries);
		// the box says it on a line of its own, the row and the panel in one
		expect(card).toContain('>setup failed, </tspan><tspan class="wm-who wm-then" x="');
		expect(card).toContain('>then passed </tspan>');
		expect(card).toContain('</svg> setup failed, then passed</td>');
		const opened = card.replace(
			' id="part-1" aria-label="Start" hidden',
			' id="part-1" aria-label="Start"'
		);
		expect(opened).toContain('<p class="wf-box-who">');
		expect(opened).toMatch(/<p class="wf-box-who"><svg[^]*?<\/svg>setup failed, then passed<\/p>/);
		// a Ticket thrown away which the build went on past, with no run of its own again
		const onward = book(
			decision({ kind: 'ticketStarted', ticket: '1' }),
			decision({ kind: 'thrownAway', branch: 'b', why: 'red', ticket: '1' }),
			decision({ kind: 'ticketStarted', ticket: '2' }),
			decision({ kind: 'ticketBuilt', commit: 'abc', ticket: '2' })
		);
		const went = partsOf(onward, null);
		expect(went[0]?.then).toBe('then went on');
		expect(runCard(went, entries)).toContain('</svg> thrown away, then went on</td>');
		// a failure that ended the build says nothing more
		const ended = book(
			decision({ kind: 'ticketStarted', ticket: '1' }),
			decision({ kind: 'thrownAway', branch: 'b', why: 'red', ticket: '1' })
		);
		expect(partsOf(ended, null)[0]?.then).toBeNull();
		expect(runCard(partsOf(ended, null), entries)).not.toContain('then ');
	});

	it('shows the running Session of the part building now, never a zero: running, its ticking time, and its cost when it ends', () => {
		const live = fromPartial<Building>({
			kind: 'building',
			ticket: '2',
			step: 'build',
			startedAt: '2026-01-01T10:00:00.000Z'
		});
		const started = book(
			decision({ kind: 'ticketStarted', ticket: '1' }),
			session(),
			decision({ kind: 'ticketBuilt', commit: 'abc', ticket: '1' }),
			decision({ kind: 'ticketStarted', ticket: '2' })
		);
		const card = runCard(partsOf(started, live), entries);
		const panel = card.split('id="part-2"')[1] ?? '';
		expect(panel).toContain('<dt>Sessions</dt><dd>1 running</dd>');
		expect(panel).toContain('<dt>Cost</dt><dd>known when it ends</dd>');
		expect(panel).toContain(
			'<dt>Time in Sessions</dt><dd><time data-since="2026-01-01T10:00:00.000Z"></time> running</dd>'
		);
		expect(panel).toContain('<dt>Rounds</dt><dd>1</dd>');
		expect(panel).not.toContain('$0.00');
		expect(panel).not.toContain('<dd>0</dd>');
		expect(panel).not.toContain('<dd>none</dd>');
		expect(card).toContain('>Session running</tspan>');
		const row = card.match(/<tr class="lb-is-live">.*?<\/tr>/)?.[0] ?? '';
		expect(row).toContain('<td>1 running</td><td>known when it ends</td>');
		expect(row).toContain('<time data-since="2026-01-01T10:00:00.000Z"></time> running');
		// with Sessions done in it already, it counts them and their cost, and the running one beside them
		const again = book(
			decision({ kind: 'ticketStarted', ticket: '2' }),
			session({ ticket: '2', costUsd: 1.2, durationMs: 360_000 }),
			decision({ kind: 'checkRed', report: 'x', round: 1, rounds: 3, ticket: '2' })
		);
		const fixing: Building = { ...live, step: 'fix' };
		const more = runCard(partsOf(again, fixing), entries);
		expect(more).toContain('<dt>Sessions</dt><dd>1 done, 1 running</dd>');
		expect(more).toContain('<dt>Cost</dt><dd>$1.20, more when it ends</dd>');
		expect(more).toContain(
			'<dt>Time in Sessions</dt><dd>6m 00s done, <time data-since="2026-01-01T10:00:00.000Z"></time> running</dd>'
		);
		expect(more).toContain('>1 done, 1 running</tspan>');
	});

	it('writes every figure in a part as a digit', () => {
		const card = runCard(partsOf(whole(), null), entries);
		expect(card).toContain('<dt>Rounds</dt><dd>1</dd>');
		expect(card).not.toContain('<dd>one</dd>');
	});

	it('draws each state with a mark of its own shape, and says it in words', () => {
		const card = runCard(partsOf(whole(), null), entries);
		expect(card).toMatch(/<circle class="lb-done"/);
		expect(card).toMatch(/<circle class="lb-neutral"/);
		expect(card).toContain('<tspan class="wm-who" x="');
		expect(card).toContain('>started </tspan>');
		expect(card).not.toContain('wf-legend');
	});

	// how the Feature's latest Build stands by the fold, which the Fleet shows too
	const latest = (state: LatestBuild['state'], reason: string | null = null): LatestBuild => ({
		kind: 'build',
		state,
		startedAt: '2026-01-01T10:00:00.000Z',
		endedAt: '2026-01-01T10:30:00.000Z',
		reason,
		pullUrl: 'https://example.test/pull/9',
		unended: false
	});

	it('says where the build stands: building now, or how its latest Build ended', () => {
		const parts = partsOf(whole(), null);
		const line = standingLine(parts, latest('draftOpened'), null);
		expect(line).toContain('<strong>Draft opened</strong> <span><a class="act ext" ');
		expect(line).toContain('href="https://example.test/pull/9"');
		expect(standingLine(parts, latest('draftOpened'), html`Ticket 2 of 3`)).toContain(
			'<strong>Building now</strong> <span>Ticket 2 of 3'
		);
		expect(standingLine([], latest('draftOpened'), null)).toBe('');
		expect(standingLine(parts, null, null)).toBe('');
	});

	it('says each end by the Fleet’s words, with its reason, and never says Thrown away', () => {
		// a Ticket thrown away which the build went on past does not end it: the Build says how it did
		const parts = partsOf(
			book(
				decision({ kind: 'ticketStarted', ticket: '1' }),
				decision({ kind: 'thrownAway', branch: null, why: 'the check stayed red', ticket: '1' })
			),
			null
		);
		for (const [state, words, reason] of [
			['handedBack', 'Handed back', 'blocked'],
			['failed', 'Failed', 'it broke'],
			['stopped', 'Stopped', 'stopped by a person'],
			['paused', 'Paused', 'the limit']
		] as const) {
			const line = standingLine(parts, latest(state, reason), null);
			expect(line).toContain(`<strong>${words}</strong> <span>${reason}</span>`);
			expect(line).not.toContain('Thrown away');
		}
	});

	it('ends a Build handed back with the Answer its Board card gives, and no other line with it', () => {
		const answer = html`<a class="act ext" href="https://example.test/issues/1">Answer</a>`;
		const parts = partsOf(whole(), null);
		const line = standingLine(parts, latest('handedBack', 'asked'), null, '', answer);
		expect(line).toMatch(
			/Handed back<\/strong> <span>asked<\/span><a class="act ext"[^>]*>Answer<\/a><\/p>$/
		);
		// a build still going, or one whose pull request opened, has no Answer to give
		expect(standingLine(parts, latest('draftOpened'), null, '', answer)).not.toContain('Answer');
		expect(standingLine(parts, latest('handedBack'), html`Ticket 1`, '', answer)).not.toContain(
			'Answer'
		);
	});

	it('lists the steps of a hand-back that asks more than one move, each by its Cause, and leaves the Go free where no question holds it', () => {
		const parts = partsOf(whole(), null);
		const line = standingLine(
			parts,
			{
				...latest('handedBack', 'its branch trips 1 Tripwire'),
				handBackSteps: [
					{ cause: 'tripwire', tripwires: [{ file: 'package.json', content: null }] },
					{ cause: 'note', workflow: 'audit' }
				]
			},
			null,
			'',
			'',
			'',
			null,
			{ tracker: { url: 'https://example.test/issues/9', name: 'GitHub' } }
		);
		expect(line).toContain('<strong class="lb-task">Waiting on you: 2 steps, then the Go</strong>');
		expect(line).toContain('<span class="lb-q">Keep or undo <code>package.json</code></span>');
		// a pull request whose address names no file: its link goes to the pull request
		expect(line).toContain(
			'<a class="ext" href="https://example.test/pull/9" target="_blank" rel="noopener noreferrer" data-place="pull">See the change to <code>package.json</code>'
		);
		// a step the page has no place for says its Cause's move
		expect(line).toContain(
			'<span class="lb-q">Read the note</span><span class="lb-st">Note to read</span></summary><div class="lb-row"><p class="lb-reply">Read the note on the pull request; it holds findings, not code.</p>'
		);
		// neither step is a question, so the Go is offered, here on the Tracker
		expect(line).not.toContain('go-held');
		expect(line).toContain(
			'>Give the Go on GitHub<span class="sr"> (opens in a new tab)</span></a>'
		);
		expect(line.indexOf('Then the Go')).toBeGreaterThan(line.indexOf('Read the note'));
	});

	// Keep this change and Undo it on a Tripwire's step (docs/adr/0066)
	describe("a Tripwire's step", () => {
		const parts = partsOf(whole(), null);
		const POST = '/features/1/tripwire';
		const tripped = {
			...latest('handedBack', 'its branch trips 1 Tripwire'),
			handBackSteps: [
				{ cause: 'tripwire' as const, tripwires: [{ file: 'package.json', content: 'blob-1' }] }
			]
		};
		const lineWith = (go: GoAction) => standingLine(parts, tripped, null, '', '', '', null, go);
		const called = (call: 'keep' | 'undo') =>
			new Map([['package.json', { call, by: 'ann', at: '2026-01-02T09:00:00.000Z' }]]);

		it('lists a lone Tripwire as a step, with Keep this change and Undo it where the page posts calls', () => {
			const line = lineWith({ tripwire: POST });
			expect(line).toContain(
				'<strong class="lb-task">Waiting on you: 1 step, then the Go</strong>'
			);
			expect(line).toContain('data-step="todo" data-cause="tripwire"');
			expect(line).toContain(
				'<button type="button" class="fact" data-tripwire-call="keep" data-file="package.json" data-post="/features/1/tripwire" aria-pressed="false" aria-label="Keep this change: package.json">Keep this change</button> <button type="button" class="fact" data-tripwire-call="undo" data-file="package.json" data-post="/features/1/tripwire" aria-pressed="false" aria-label="Undo it: package.json">Undo it</button>'
			);
			expect(line).toContain('data-call-said');
			// a page that posts no calls says how to lift it on the branch, and draws no button
			const words = lineWith({});
			expect(words).not.toContain('data-tripwire-call');
			expect(words).toContain('Undo the change on the branch if you do not want it');
		});

		it('marks the step done once the person kept the change, and says who kept it', () => {
			const line = lineWith({ tripwire: POST, calls: called('keep') });
			expect(line).toContain('data-step="done" data-cause="tripwire"');
			expect(line).toContain('<span class="lb-st">Done</span>');
			expect(line).toContain('aria-pressed="true" aria-label="Keep this change: package.json"');
			expect(line).toContain('Kept by ann');
			expect(line).toContain('<strong class="lb-task">Ready for the Go</strong>');
		});

		it('leaves the step to the next build once the person asked to undo it', () => {
			const line = lineWith({ tripwire: POST, calls: called('undo') });
			expect(line).toContain('data-step="asked" data-cause="tripwire"');
			expect(line).toContain('<span class="lb-st">Undo on the next build</span>');
			expect(line).toContain('Undo asked by ann');
			expect(line).toContain('<strong class="lb-task">Ready for the Go</strong>');
		});

		it('takes the calls made since the last Build started, the latest of each file', () => {
			const at = '2026-01-02T09:00:00.000Z';
			const entry = (call: 'keep' | 'undo', file = 'package.json'): LogbookEntry => ({
				kind: 'tripwireCall',
				file,
				content: 'blob-1',
				call,
				by: 'ann',
				at,
				feature: '1'
			});
			const startedEntry: LogbookEntry = {
				kind: 'buildStarted',
				by: 'go',
				branch: 'factory/1-a',
				workflow: null,
				at,
				feature: '1'
			};
			expect([
				...callsOf([entry('undo', 'factory.json'), startedEntry, entry('keep'), entry('undo')])
			]).toEqual([['package.json', { call: 'undo', by: 'ann', at }]]);
			expect(callsOf([entry('keep'), startedEntry]).size).toBe(0);
		});

		it('ends a Keep when a later fix hands the Feature back again, and leaves an Undo to the next build', () => {
			const at = '2026-01-02T09:00:00.000Z';
			const entry = (call: 'keep' | 'undo', file: string): LogbookEntry => ({
				kind: 'tripwireCall',
				file,
				content: 'blob-1',
				call,
				by: 'ann',
				at,
				feature: '1'
			});
			const again: LogbookEntry = {
				kind: 'handed',
				to: 'human',
				why: 'its branch trips 1 Tripwire',
				cause: 'tripwire',
				at,
				feature: '1'
			};
			expect([
				...callsOf([entry('keep', 'package.json'), entry('undo', 'factory.json'), again]).keys()
			]).toEqual(['factory.json']);
			// a Ticket's own hand-back is about no guarded file
			expect(callsOf([entry('keep', 'package.json'), { ...again, ticket: '2' }]).size).toBe(1);
		});

		it('says why a step on Blocking Features waits, as it asks no question', () => {
			const line = standingLine(
				parts,
				{
					...latest('handedBack', 'its branch trips 1 Tripwire'),
					handBackSteps: [
						{ cause: 'question', blocking: ['471'] },
						{ cause: 'tripwire', tripwires: [{ file: 'package.json', content: 'blob-1' }] }
					]
				},
				null
			);
			expect(line).toContain('<span class="lb-q">See to Feature #471 first</span>');
			expect(line).toContain(
				'<p class="lb-reply">Tickets here wait until another Feature merges.</p>'
			);
		});
	});

	describe('a Feature whose pull request merged', () => {
		const merged = { url: 'https://example.test/pull/9', at: '2026-01-02T09:00:00.000Z' };

		it('leads with Merged, when, and the pull request, and says nothing more after a draft opened', () => {
			const line = mergedLine(merged, latest('draftOpened'));
			expect(line).toMatch(
				/^<div class="lb-standing lb-merged lb-is-done"><p class="lb-head">.*<strong>Merged<\/strong> <span><time datetime="2026-01-02T09:00:00.000Z">/
			);
			expect(line).toContain('href="https://example.test/pull/9"');
			expect(line).not.toContain('Before it merged');
			expect(mergedLine(merged, null)).not.toContain('Before it merged');
		});

		it('says how the last build ended as history, by the words for each end', () => {
			for (const [state, words] of [
				['handedBack', 'was handed back'],
				['failed', 'failed'],
				['stopped', 'was stopped'],
				['paused', 'paused']
			] as const)
				expect(mergedLine(merged, latest(state, 'why'))).toContain(
					`<p class="lb-note">Before it merged, its last build ${words}: why.</p>`
				);
		});

		it('folds the Open issues of a hand-back for its Review, and offers no choice', () => {
			const handed: HandedReview = {
				open: [
					{ axis: 'spec', text: 'Pick a scope.', fix: 'person' },
					{ text: 'Name it.', fix: 'agent' }
				],
				rounds: { used: 2, limit: 3 },
				reviewUsd: 1.5
			};
			const line = mergedLine(
				merged,
				latest('handedBack', 'its Review still asks for changes'),
				handed
			);
			expect(line).toContain(
				'<details class="lb-was"><summary>The 2 Open issues it left</summary>'
			);
			expect(line).toContain('<b>Spec</b> Pick a scope.');
			expect(line).not.toContain('lb-choices');
			expect(line).not.toContain('Review rounds used');
			expect(line).not.toContain('Last run');
		});

		it('ends the map with a Merged part, and draws none before a merge', () => {
			const parts = partsOf(whole(), null);
			const ended = withMerge(parts, merged);
			expect(ended).toHaveLength(parts.length + 1);
			expect(ended.at(-1)).toMatchObject({ kind: 'merged', name: 'Merged', state: 'done' });
			expect(withMerge(parts, null)).toHaveLength(parts.length);
			expect(withMerge([], merged)).toHaveLength(0);
			const card = runCard(ended, entries);
			expect(card).toContain('The pull request merged <time datetime="2026-01-02T09:00:00.000Z">');
		});
	});

	describe('a Build handed back for its Review', () => {
		const parts = partsOf(whole(), null);
		const reason = 'its Review still asks for changes';
		const handed: HandedReview = {
			open: [
				{ axis: 'spec', text: 'It escapes twice.', path: 'src/marks.ts', line: 3, fix: 'agent' },
				{ axis: 'standards', text: 'Pick a cache size.', path: 'src/cache.ts', fix: 'person' },
				{ text: 'No file, no axis.', fix: 'agent' }
			],
			rounds: { used: 2, limit: 2 },
			head: 'abc1234',
			reviewUsd: 5.5
		};
		const banner = standingLine(parts, latest('handedBack', reason), null, '', '', '', handed);
		const choice = (letter: string, recommended = false) => ({
			letter,
			label: letter,
			consequence: '',
			recommended
		});
		// one person's issue with two Choices, and where to reply to it where the hand-back recorded that
		const choosing = (
			place: Pick<OpenIssue, 'replyUrl' | 'decision' | 'question'> = {}
		): HandedReview => ({
			open: [
				{
					text: 'Pick a session length.',
					fix: 'person',
					choices: [
						{
							letter: 'A',
							label: 'Keep 30 days.',
							consequence: 'Nothing changes.',
							recommended: true
						},
						{
							letter: 'B',
							label: 'Seven days',
							consequence: 'People sign in weekly.',
							recommended: false
						}
					],
					...place
				}
			]
		});

		it('says in the headline what is the person’s to do: the Open issues that are theirs to settle', () => {
			expect(banner).toContain(
				'<div class="lb-standing lb-has-open lb-is-handed"><h2 class="lb-head"><svg class="wf-mark"'
			);
			expect(banner).toContain(
				'<span class="lb-state">Handed back</span> <strong class="lb-task">Settle 1 Open issue in its Review thread</strong></h2>'
			);
			const two: HandedReview = {
				open: [
					{ text: 'a', fix: 'person', choices: [choice('A', true)] },
					{ text: 'b', fix: 'person', choices: [choice('A', true)] }
				]
			};
			expect(standingLine(parts, latest('handedBack', reason), null, '', '', '', two)).toContain(
				'<strong class="lb-task">Pick a Choice for 2 Open issues</strong>'
			);
			// some to pick and some to answer in words: each counted
			const mixed: HandedReview = {
				open: [...(two.open ?? []), { text: 'c', fix: 'person' }]
			};
			expect(standingLine(parts, latest('handedBack', reason), null, '', '', '', mixed)).toContain(
				'<strong class="lb-task">Settle 3 Open issues: 2 to pick, 1 to answer</strong>'
			);
			const words: HandedReview = {
				open: [
					{ text: 'c', fix: 'person' },
					{ text: 'd', fix: 'person' }
				]
			};
			expect(standingLine(parts, latest('handedBack', reason), null, '', '', '', words)).toContain(
				'<strong class="lb-task">Settle 2 Open issues in their Review threads</strong>'
			);
		});

		it('says in the headline that the Go lets a Session fix the rest where every Open issue is a Session’s, whatever ended the rounds', () => {
			const ran: HandedReview = {
				open: [{ text: 'It escapes twice.', fix: 'agent' }],
				rounds: { used: 2, limit: 2 }
			};
			for (const why of [reason, 'its Review round 1 was thrown away: the check stayed red'])
				expect(standingLine(parts, latest('handedBack', why), null, '', '', '', ran)).toContain(
					'<strong class="lb-task">Give the Go so a Session fixes 1 Open issue</strong>'
				);
			expect(
				standingLine(parts, latest('handedBack', reason), null, '', '', '', ran, { on: true })
			).toContain(
				'<strong class="lb-task">The next build takes 1 Open issue: the Go is on</strong>'
			);
		});

		it('leaves the Answer link out of a hand-back for its Review, as the move links where to reply', () => {
			const answer = html`<a class="act" href="https://example.test/issues/9">Answer</a>`;
			const shown = standingLine(parts, latest('handedBack', reason), null, '', answer, '', handed);
			expect(shown).not.toContain('>Answer<');
		});

		it('lists each Open issue by who clears it, in the Review’s order, with its axis, text, file and line', () => {
			// a person's issues lead, as a numbered checklist under their heading, the first one open, each with its file and where to reply
			expect(banner).toContain(
				'<section class="lb-issues" aria-labelledby="lb-yours"><h3 class="lb-label" id="lb-yours">For you to settle</h3><ol class="lb-list" aria-label="Open issues for you to settle"><li data-state="words"><details name="lb-yours" data-key="lb-yours-1" open><summary><span class="lb-ix" aria-hidden="true"><span>1</span>'
			);
			expect(banner).toContain(
				'<span class="lb-q"><b>Standards</b> Pick a cache size.</span><span class="lb-st" data-st>Reply in its thread</span></summary><div class="lb-row"><code>src/cache.ts</code><p class="lb-reply">'
			);
			// a Session's issues wait in a fold, in the Review's order; a file and line read as one
			expect(banner).toContain(
				'<details class="lb-issues lb-more" data-key="lb-agent"><summary>And 2 Open issues a Session can fix</summary>'
			);
			expect(banner).toContain(
				'<li><b>Spec</b> It escapes twice. <code>src/marks.ts:3</code></li>'
			);
			// an issue with no axis or file says neither
			expect(banner).toContain('<li>No file, no axis.</li>');
			expect(banner.indexOf('Pick a cache size.')).toBeLessThan(
				banner.indexOf('It escapes twice.')
			);
			expect(banner.indexOf('It escapes twice.')).toBeLessThan(banner.indexOf('No file, no axis.'));
		});

		it('folds a Session’s issues under what the Review still asks for when no issue is a person’s', () => {
			const all: HandedReview = { open: [{ text: 'It escapes twice.', fix: 'agent' }] };
			const line = standingLine(parts, latest('handedBack', reason), null, '', '', '', all);
			expect(line).toContain('<summary>What the Review still asks for: 1 Open issue</summary>');
			expect(line).not.toContain('For you to settle');
		});

		it('lists every one of a person’s issues as a numbered row, folding none, with only the first open', () => {
			const many: HandedReview = {
				open: ['one', 'two', 'three', 'four'].map((text) => ({ text, fix: 'person' as const }))
			};
			const line = standingLine(parts, latest('handedBack', reason), null, '', '', '', many);
			for (const [at, text] of ['one', 'two', 'three', 'four'].entries()) {
				expect(line).toContain(`<span>${String(at + 1)}</span>`);
				expect(line).toContain(`<span class="lb-q">${text}</span>`);
			}
			// one open at a time: the rows share a name
			expect(line.match(/<details name="lb-yours"/g)).toHaveLength(4);
			expect(line.match(/data-key="lb-yours-\d" open>/g)).toEqual(['data-key="lb-yours-1" open>']);
			expect(line).not.toContain('more for you to settle');
		});

		it('lists a person’s issue’s Choices under it, its letter, label, the recommended one marked, and what follows', () => {
			const line = standingLine(parts, latest('handedBack', reason), null, '', '', '', choosing());
			expect(line).toContain(
				'<span class="lb-q">Pick a session length.</span><span class="lb-st" data-st>Reply with A or B</span></summary><div class="lb-row"><ol class="lb-picks" aria-label="Choices"><li><b>A</b><span class="sr">:</span> Keep 30 days <small class="lb-rec">recommended</small><span class="sr">.</span> <span>Nothing changes.</span></li><li><b>B</b><span class="sr">:</span> Seven days<span class="sr">.</span> <span>People sign in weekly.</span></li></ol>'
			);
			// a person's issue the Review offered no Choices on lists none
			expect(banner).not.toContain('lb-picks');
		});

		describe('where to reply', () => {
			const reply = (h: HandedReview) =>
				/<p class="lb-reply">([^]*?)<\/p>/.exec(
					standingLine(parts, latest('handedBack', reason), null, '', '', '', h)
				)?.[1];

			it('says to reply in the issue’s own thread with a Choice’s letter, linked to it', () => {
				expect(reply(choosing({ replyUrl: 'https://example.test/pull/9#r1' }))).toBe(
					'<a class="ext" href="https://example.test/pull/9#r1" target="_blank" rel="noopener noreferrer" data-place="pull">Reply in its thread<span class="sr"> (opens in a new tab)</span></a>, starting with <code>A</code> or <code>B</code><span class="sr">.</span>'
				);
			});

			it('says to comment a Decision’s number and letter on the pull request, with the recommended one to copy', () => {
				expect(reply(choosing({ decision: 2, replyUrl: 'https://example.test/pull/9#c2' }))).toBe(
					'<a class="ext" href="https://example.test/pull/9#c2" target="_blank" rel="noopener noreferrer" data-place="pull">Comment on the pull request<span class="sr"> (opens in a new tab)</span></a> with <code>2A</code> or <code>2B</code><span class="sr">.</span> <button type="button" class="copy" data-copy="2A" data-copy-what="the reply" aria-label="Copy 2A">copy 2A</button>'
				);
			});

			it('links the pull request where the hand-back recorded no thread, and asks for own words where the issue has no Choices', () => {
				expect(reply(choosing())).toContain('href="https://example.test/pull/9"');
				expect(reply(choosing())).toContain('Reply in its Review thread');
				expect(reply(handed)).toContain(
					'Reply in its Review thread<span class="sr"> (opens in a new tab)</span></a>, in your own words'
				);
			});
		});

		describe('the form a page that posts draws', () => {
			const post = '/features/9/reply';
			const drawn = (h: HandedReview) =>
				standingLine(parts, latest('handedBack', reason), null, '', '', '', h, { post });

			it('draws each Choice as a radio, none picked, with a note and one Send for them all, posting to the issue’s question', () => {
				const line = drawn(choosing({ question: 'comment:12' }));
				expect(line).toContain(
					'<form class="lb-answer" data-reply="/features/9/reply?question=comment%3A12"><fieldset><legend class="sr">Your Choice</legend><ol class="lb-picks"><li><label><input type="radio" name="pick" value="A"> <b>A</b>'
				);
				expect(line).not.toContain('checked');
				expect(line).toContain(
					'<textarea name="note" rows="2" maxlength="2000" placeholder="Why, or what the next build should know"></textarea>'
				);
				// the way to write it by hand sits under the form
				expect(line).toContain(
					'<p class="lb-via"><span>Or <a class="ext" href="https://example.test/pull/9"'
				);
				expect(line).toContain('<span class="lb-st" data-st>To pick</span>');
				// one Send under the list posts every pick; the page arms it once a pick is made
				expect(line).toContain(
					'<div class="lb-sendall"><button type="button" class="fact go" data-send-all disabled>Send replies</button> <span class="lb-said" role="status" data-said></span></div>'
				);
				expect(line).not.toContain('type="submit"');
				// the account it posts as is said once, in the move, not under each issue
				expect(line).toContain('<strong>Pick a Choice above and send it</strong>');
				expect(line).toContain(
					'Send posts it as your reply, through the account Nightjar signs in with.'
				);
				expect(line).not.toContain('class="lb-reply"');
			});

			const sent = (question: string, said = 'B, sooner') =>
				new Map([[question, { said, letter: 'B', note: 'sooner', at: '2026-01-01T00:00:00Z' }]]);

			it('draws a reply it sent with its pick checked, its note in, and its row marked Sent', () => {
				const line = standingLine(
					parts,
					latest('handedBack', reason),
					null,
					'',
					'',
					'',
					choosing({ question: 'comment:12' }),
					{ post, sent: sent('comment:12') }
				);
				expect(line).toContain('data-sent="true"');
				expect(line).toContain('<input type="radio" name="pick" value="B" checked data-was>');
				// the row itself is marked Sent with what it said, so which are done reads down the list
				expect(line).toContain(
					'<li data-state="sent"><details name="lb-yours" data-key="lb-yours-1">'
				);
				expect(line).toContain('<span class="lb-st" data-st>Sent: B, sooner</span>');
				expect(line).not.toContain('value="A" checked');
				// the note sent is kept, so the page tells a changed one from it
				expect(line).toContain('data-was="sooner">sooner</textarea>');
				// the step and the headline say it is sent, and what moves it on now
				expect(line).toContain(
					'<li class="lb-sent"><span class="lb-step"><strong>Your reply is sent</strong>'
				);
				expect(line).toContain('<strong class="lb-task">Replies sent: give the Go</strong>');
				expect(line).toContain(
					'<span class="lb-line">A new build acts on your reply, then runs the Review again.</span>'
				);
				expect(line).toContain('Pick again and send to change it.');
				const watched = standingLine(
					parts,
					latest('handedBack', reason),
					null,
					'',
					'',
					'',
					choosing({ question: 'comment:12' }),
					{ post, sent: sent('comment:12'), watching: true }
				);
				expect(watched).toContain(
					'<strong class="lb-task">Replies sent: a Feedback round starts next</strong>'
				);
				// a reply to a question of an earlier Review is not this one's
				expect(
					standingLine(
						parts,
						latest('handedBack', reason),
						null,
						'',
						'',
						'',
						choosing({ question: 'comment:12' }),
						{ post, sent: sent('comment:7') }
					)
				).not.toContain('Sent:');
			});

			it('counts what is sent, and says where the ones with no form are answered', () => {
				const issue = (n: number, question?: string): OpenIssue => ({
					text: `Issue ${String(n)}.`,
					fix: 'person',
					choices: [choice('A', true), choice('B', false)],
					...(question === undefined ? {} : { question })
				});
				const three: HandedReview = {
					open: [issue(1, 'comment:1'), issue(2, 'comment:2'), issue(3, 'comment:3')]
				};
				const shown = drawn(three);
				expect(shown).toContain('<strong>Pick a Choice on each of the 3 above, then send</strong>');
				expect(shown).toContain('Send posts every pick at once as your reply');
				expect(shown).not.toContain('data-key="lb-later"');
				const some = standingLine(parts, latest('handedBack', reason), null, '', '', '', three, {
					post,
					sent: sent('comment:2')
				});
				expect(some).toContain('1 of 3 sent.');
				// the headline counts down as picks are sent
				expect(shown).toContain('<strong class="lb-task">Pick a Choice for 3 Open issues</strong>');
				expect(some).toContain('<strong class="lb-task">Pick a Choice for 2 Open issues</strong>');
				// the first one still to pick is the open one, the sent one is not
				expect(some).toContain('data-key="lb-yours-1" open>');
				expect(some).toContain(
					'<li data-state="sent"><details name="lb-yours" data-key="lb-yours-2">'
				);
				// every one sent: the first one with no Choices opens, else none
				const words: HandedReview = {
					open: [issue(1, 'comment:1'), { text: 'Say why.', fix: 'person' }]
				};
				const allSent = standingLine(parts, latest('handedBack', reason), null, '', '', '', words, {
					post,
					sent: new Map([
						['comment:1', { said: 'A', letter: 'A', note: '', at: '2026-01-01T00:00:00Z' }]
					])
				});
				expect(allSent).toContain(
					'<strong class="lb-task">Settle 1 Open issue in its Review thread</strong>'
				);
				expect(allSent).toContain(
					'<li data-state="words"><details name="lb-yours" data-key="lb-yours-2" open>'
				);
				const mixed: HandedReview = { open: [issue(1, 'comment:1'), issue(2)] };
				const both = drawn(mixed);
				expect(both).toContain('<strong>Settle each of the 2 above</strong>');
				expect(both).toContain(
					'Send a pick on the one with Choices, and reply to the other in its thread.'
				);
			});

			it('links a Decision’s reply to the pull request, to write it there by hand', () => {
				expect(drawn(choosing({ question: 'comment:3', decision: 1 }))).toContain(
					'comment on the pull request<span class="sr"> (opens in a new tab)</span></a> yourself.'
				);
			});

			it('draws no form for an issue with no Choices or no recorded question, nor on a page that posts none', () => {
				expect(drawn(choosing())).not.toContain('<form');
				expect(drawn(handed)).not.toContain('<form');
				expect(
					standingLine(
						parts,
						latest('handedBack', reason),
						null,
						'',
						'',
						'',
						choosing({ question: 'comment:12' })
					)
				).not.toContain('<form');
			});
		});

		it('says the pull request, the Review rounds, this run’s Review cost and How this works on one line under the headline', () => {
			expect(banner).toContain(
				'</h2><p class="lb-facts"><a class="ext" href="https://example.test/pull/9" target="_blank" rel="noopener noreferrer" data-place="pull">Pull request #9<span class="sr"> (opens in a new tab)</span></a><span>Review rounds: 2 of 2</span><span>Review cost $5.50</span><a href="/handbook/logbook#when-a-build-hands-a-feature-back-and-when-it-merges">How this works</a></p>'
			);
			expect(banner.indexOf('lb-facts')).toBeLessThan(banner.indexOf('lb-open'));
			expect(banner).not.toMatch(/forecast|will cost|estimate/i);
			const sessions: HandedReview = { open: [{ text: 'a', fix: 'agent' }] };
			expect(
				standingLine(parts, latest('handedBack', reason), null, '', '', '', sessions)
			).not.toContain('Review cost');
		});

		describe('the conflict and the stale lines', () => {
			const shown = (h: HandedReview | null, draft: { conflict?: true; head?: string } | null) =>
				standingLine(parts, latest('handedBack', reason), null, '', '', '', h, {}, draft);
			const conflict = 'Merge the base branch into the branch';
			const stale =
				"The branch changed after this Review, so some of these Open issues may be fixed already: the next build's Review says which.";

			it('makes merging the base in a step of the move, after the reply and before the Go', () => {
				const line = shown(handed, { conflict: true, head: 'abc1234' });
				expect(line).toMatch(
					/<li><span class="lb-step"><span class="pf cf"><svg[^]*?<\/svg>conflict<\/span> <strong>Merge the base branch into the branch<\/strong><\/span><span class="lb-line">The draft conflicts with its base branch, so it cannot merge as it is. Nightjar does not merge it in while the Feature waits on you.<\/span><\/li>/
				);
				expect(line.indexOf('Reply to your Open issue')).toBeLessThan(line.indexOf(conflict));
				expect(line.indexOf(conflict)).toBeLessThan(line.indexOf('Give the Go'));
				expect(line).not.toContain(stale);
				// it promises no Conflict fix, which never runs while the Feature waits on the person
				expect(line).not.toContain('Conflict fix');
			});

			it('says nothing of a conflict when the draft has none, or the Code host cannot tell', () => {
				expect(shown(handed, { head: 'abc1234' })).not.toContain(conflict);
				expect(shown(handed, null)).not.toContain(conflict);
			});

			it('says the branch changed when its head is not the recorded one, under the Open issues it may have fixed', () => {
				const line = shown(handed, { conflict: true, head: 'def5678' });
				expect(line).toContain(stale);
				expect(line.indexOf('lb-open')).toBeLessThan(line.indexOf(stale));
				expect(line.indexOf(stale)).toBeLessThan(line.indexOf('lb-move'));
			});

			it('says nothing of a change where no Open issue is listed', () => {
				expect(shown({ head: 'abc1234' }, { head: 'def5678' })).not.toContain(stale);
			});

			it('says nothing of a change when the head matches, none is recorded or none is read', () => {
				expect(shown(handed, { head: 'abc1234' })).not.toContain(stale);
				expect(shown({ ...handed, head: undefined }, { head: 'def5678' })).not.toContain(stale);
				expect(shown(handed, {})).not.toContain(stale);
			});

			it('shows the conflict on a hand-back that recorded no Open issues', () => {
				expect(shown({}, { conflict: true })).toContain(conflict);
			});
		});

		it('escapes what the Review wrote', () => {
			const hostile: HandedReview = { open: [{ text: '<img src=x onerror=1>', fix: 'agent' }] };
			const line = standingLine(parts, latest('handedBack', reason), null, '', '', '', hostile);
			expect(line).toContain('&#60;img src=x onerror=1&#62;');
			expect(line).not.toContain('<img');
		});

		it('keeps today’s headline for a hand-back that recorded no Open issues, with no list and no rounds', () => {
			const plain = standingLine(parts, latest('handedBack', reason), null);
			for (const recorded of [null, {}, { open: [] }]) {
				expect(standingLine(parts, latest('handedBack', reason), null, '', '', '', recorded)).toBe(
					plain
				);
			}
			expect(plain).toContain(`<strong>Handed back</strong> <span>${reason}</span>`);
			expect(plain).not.toContain('lb-open');
			expect(plain).not.toContain('Review rounds:');
		});

		it('keeps one line for a hand-back that is not for its Review', () => {
			const asked = standingLine(parts, latest('handedBack', 'asked'), null);
			expect(asked).toMatch(/^<p class="lb-standing lb-is-handed">/);
			expect(asked).not.toContain('lb-move');
		});

		// each step's name: its words, its link or its button
		const steps = (shown: string) =>
			[
				...shown.matchAll(
					/<li(?: class="lb-(?:after|sent)")?><span class="lb-step">(?:(?:<span class="pf[^]*?<\/span> )?<strong>(.*?)<\/strong>|<a class="ext lb-to"[^>]*>(.*?)<span|<div[^>]*><button[^>]*>(.*?)<\/button>)/g
				)
			].map((m) => m[1] ?? m[2] ?? m[3]);
		const lineOf = (shown: string, name: string) =>
			new RegExp(`${name}[^]*?<span class="lb-line">([^]*?)</span></li>`).exec(shown)?.[1];
		const GO = 'Give the Go';
		const GO_LINE =
			'A Session fixes what it can: a new build acts on any replies, then runs the Review again with fresh Review rounds.';
		const AFTER =
			'Once you have replied: a new build acts on your reply, then runs the Review again.';

		describe('the move', () => {
			const sessions: HandedReview = {
				open: [{ axis: 'spec', text: 'It escapes twice.', fix: 'agent' }],
				rounds: { used: 2, limit: 2 }
			};
			const button = html`<div class="sactions"><button type="button" data-saction="giveGo">Give the Go</button></div>`;
			const move = (h: HandedReview | null, go = {}, draft: { conflict?: true } | null = null) =>
				standingLine(parts, latest('handedBack', reason), null, '', '', '', h, go, draft);

			it('is the one step Give the Go when every Open issue is a Session’s, with the other ways folded', () => {
				const shown = move(sessions);
				expect(steps(shown)).toEqual([GO]);
				expect(lineOf(shown, GO)).toBe(GO_LINE);
				expect(shown).toMatch(
					/<section class="lb-move" aria-labelledby="lb-move"><h3 class="lb-label" id="lb-move">Your move<\/h3><ul class="lb-steps lb-one" aria-label="Your move">/
				);
				const folded = shown.slice(shown.indexOf('<summary>Other ways to finish it</summary>'));
				expect(folded).toContain('<ul class="lb-choices" aria-label="Other ways to finish it">');
				expect(folded).toContain(
					'<li><strong>Fix it by hand</strong><span class="sr">: </span> <span>Push your fix to the branch, then mark the pull request ready.</span></li>'
				);
				expect(folded).toContain(
					'<span>Mark the pull request ready as it is; its Open issues stay listed on it.</span>'
				);
				expect(folded).not.toContain('Reply in the Review thread');
				expect(shown.endsWith('</details></section></div>')).toBe(true);
			});

			it('numbers the steps, the reply first, when any Open issue is a person’s', () => {
				const shown = move(handed);
				expect(shown).toContain('<ol class="lb-steps" aria-label="Your move, in order">');
				expect(steps(shown)).toEqual(['Reply to your Open issue', GO]);
				expect(lineOf(shown, GO)).toBe(AFTER);
			});

			it('says where each issue’s reply goes once the hand-back recorded each one’s place, and links the pull request where it did not', () => {
				const placed = move(choosing({ replyUrl: 'https://example.test/pull/9#r1' }));
				expect(lineOf(placed, 'Reply to your Open issue')).toBe(
					'Each one above says where to reply and what to write.'
				);
				const unplaced = move(choosing());
				expect(unplaced).toContain(
					'<li><span class="lb-step"><a class="ext lb-to" href="https://example.test/pull/9" target="_blank" rel="noopener noreferrer" data-place="pull">Reply to your Open issue<span class="sr"> (opens the pull request in a new tab)</span></a></span><span class="lb-line">In each Review thread, start your reply with the letter of your Choice.</span></li>'
				);
				expect(lineOf(move(handed), 'Reply to your Open issue')).toBe(
					'Reply in each Review thread, in your own words.'
				);
			});

			it('says a running --watch takes it from the reply, with no Go, where every person’s issue has Choices', () => {
				const shown = move(choosing(), { watching: true, button });
				expect(steps(shown)).toEqual(['Reply to your Open issue', 'Nightjar takes it from there']);
				expect(shown).not.toContain('<button');
				expect(lineOf(shown, 'Nightjar takes it from there')).toBe(
					'The running <code>--watch</code> starts a Feedback round by itself once each of your Open issues has its pick: no Go needed.'
				);
				// an issue with no Choices has no pick to make, so its reply still waits for a Go
				expect(steps(move(handed, { watching: true, button }))).toEqual([
					'Reply to your Open issue',
					GO
				]);
				// nor does a watch fix a Session's issues without the Go
				expect(steps(move(sessions, { watching: true, button }))).toEqual([GO]);
			});

			it('says only a Go acts on the picks once the pull request has had its automatic Feedback rounds', () => {
				const spent: HandedReview = { ...choosing(), feedback: { used: 5, limit: 5 } };
				const shown = move(spent, { watching: true, button });
				expect(steps(shown)).toEqual(['Reply to your Open issue', GO]);
				expect(shown).not.toContain('Nightjar takes it from there');
				expect(lineOf(shown, GO)).toBe(
					`${AFTER} Its pull request has had its 5 automatic Feedback rounds, so your picks start none by themselves.`
				);
				// below the limit the watch still takes it
				expect(
					steps(
						move({ ...choosing(), feedback: { used: 4, limit: 5 } }, { watching: true, button })
					)
				).toEqual(['Reply to your Open issue', 'Nightjar takes it from there']);
			});

			it('shows an older hand-back, which recorded nothing, the Go, with the reply among the other ways', () => {
				const shown = standingLine(parts, latest('handedBack', reason), null);
				expect(steps(shown)).toEqual([GO]);
				expect(shown.slice(shown.indexOf('Other ways'))).toContain('Reply in the Review thread');
				// a thrown-away round and a person's issues are Review hand-backs as well
				for (const why of [
					'its Review left issues for a person to settle',
					'its Review round 2 was thrown away: the check stayed red'
				])
					expect(standingLine(parts, latest('handedBack', why), null)).toContain('lb-move');
			});

			it('makes Give the Go the one button, in its step', () => {
				const shown = move(sessions, { button, result: html`<p data-sresult hidden></p>` });
				expect([...shown.matchAll(/<button/g)]).toHaveLength(1);
				expect(shown).toContain(
					`<li><span class="lb-step">${button}</span><span class="lb-line">${GO_LINE}</span></li>`
				);
				expect(shown).toContain('<p data-sresult hidden></p>');
			});

			it('draws the button quiet and says it comes after the reply while a person’s issue waits for it', () => {
				expect(move(handed, { button })).toContain(
					`<li class="lb-after"><span class="lb-step">${button}</span><span class="lb-line">${AFTER}</span></li>`
				);
			});

			it('says the Go is on already, with no button, where the Feature has it', () => {
				const shown = move(sessions, { on: true, button });
				expect(shown).not.toContain('<button');
				expect(shown).toContain(
					`<li><span class="lb-step"><strong>${GO}</strong> <small class="lb-given">on</small></span><span class="lb-line">The Go is on already: the next run builds it again.</span></li>`
				);
				expect(lineOf(move(handed, { on: true }), GO)).toBe(
					'The Go is on already: the next run builds it again and acts on the replies in by then.'
				);
			});

			it('links Give the Go to the Feature on the Tracker where the page cannot write to it', () => {
				const shown = move(sessions, {
					tracker: { url: 'https://example.test/issues/9', name: 'GitHub' }
				});
				expect(shown).toContain(
					'<a class="ext lb-to" href="https://example.test/issues/9" target="_blank" rel="noopener noreferrer" data-place="tracker">Give the Go on GitHub<span class="sr"> (opens in a new tab)</span></a>'
				);
				// with no page for it, the name is words
				expect(move(sessions)).toContain(`<strong>${GO}</strong>`);
			});

			it('links nothing where the Build has no draft pull request url', () => {
				const noUrl = { ...latest('handedBack', reason), pullUrl: null };
				const shown = standingLine(parts, noUrl, null, '', '', '', handed);
				expect(shown).not.toContain('Pull request #');
				expect(shown).not.toContain('data-place="pull"');
				expect(shown).toContain('<strong>Reply to your Open issue</strong>');
			});
		});

		it('lists them on a Build handed back, and on no other', () => {
			expect(standingLine(parts, latest('draftOpened'), null, '', '', '', handed)).not.toContain(
				'It escapes twice.'
			);
		});
	});

	it('says what the build is and what its Sessions cost, by kind', () => {
		const about = aboutCard(whole(), (at) => escape(at.slice(11, 16)));
		expect(about).toContain('<dt>Branch</dt><dd><code>nightjar/9</code></dd>');
		expect(about).toContain('<dt>By</dt><dd>the Go</dd>');
		expect(about).toContain('href="https://example.test/pull/9"');
		expect(about).toContain('<td>build <span>× 2</span></td><td>$2.00</td>');
		expect(about).toContain('<td>fix round <span>× 2</span></td><td>$1.50</td>');
		expect(about).toMatch(/Total, 7m 00s in Sessions<\/th><td>\$6\.50<\/td>/);
		expect(about).not.toContain('running');
	});

	it("names the Workflow of the last build, as its Steps are that build's", () => {
		const started = (workflow: string | null) =>
			decision({ kind: 'buildStarted', by: 'go', branch: 'nightjar/9', workflow });
		const stamp = (at: string) => escape(at);
		expect(aboutCard(book(started('design')), stamp)).toContain('>design</a>');
		const again = aboutCard(book(started('design'), started('docs')), stamp);
		expect(again).toContain('>docs</a>');
		expect(again).not.toContain('>design</a>');
		expect(aboutCard(book(started('design'), started(null)), stamp)).toContain(
			'<span class="wf-none">none</span>'
		);
	});

	it('totals only the Sessions done while the Feature builds, and says the running one costs what it costs when it ends', () => {
		const about = aboutCard(whole(), (at) => escape(at.slice(11, 16)), true);
		expect(about).toMatch(/Total so far, 7m 00s in Sessions done<\/th><td>\$6\.50<\/td>/);
		expect(about).toContain(
			'<p class="wm-line">1 Session running: its cost is known when it ends.</p>'
		);
		// before any Session has ended, the running one is all there is
		const started = book(decision({ kind: 'ticketStarted', ticket: '1' }));
		expect(aboutCard(started, (at) => escape(at), true)).toContain(
			'<p class="wm-line">No Session has ended yet: 1 is running, and its cost is known when it ends.</p>'
		);
		expect(aboutCard(started, (at) => escape(at))).toContain(
			'<p class="wm-line">No Session has ended yet.</p>'
		);
	});

	it('gives a part that ran no Session no empty Session figures', () => {
		const card = runCard(partsOf(whole(), null), entries);
		// a part's id counts from 1
		const pull = partsOf(whole(), null).findIndex((p) => p.name === 'Draft pull request') + 1;
		expect(pull).toBeGreaterThan(0);
		const panel =
			card.split(`<section class="wf-box" id="part-${String(pull)}"`)[1]?.split('</section>')[0] ??
			'';
		expect(panel).toContain('<dt>Sessions</dt><dd>none, so no cost</dd>');
		expect(panel).not.toContain('<dt>Cost</dt>');
		expect(panel).not.toContain('<dt>Time in Sessions</dt>');
		expect(panel).not.toContain('<dd>0</dd>');
		expect(panel).not.toContain('$0.00');
		const row =
			card.match(
				new RegExp(`<tr class="[^"]*"><td><a href="#part-${String(pull)}".*?</tr>`)
			)?.[0] ?? '';
		expect(row).toContain('<td>none</td><td></td><td></td>');
		// a part with Sessions keeps every figure
		expect(card).toContain('<dt>Cost</dt>');
	});

	it('puts the move of a Go from a Ticket in the Start part, as the Source’s standing Go is', () => {
		const parts = partsOf(
			book(
				decision({ kind: 'goMoved', from: '41', by: 'cat' }),
				decision({ kind: 'ticketStarted', ticket: '1' })
			),
			null
		);
		expect(parts[0]?.name).toBe(parts.find((p) => p.items.length > 0 && p.kind === 'start')?.name);
		expect(parts.some((p) => p.kind === 'start' && p.items.length === 1)).toBe(true);
	});
});

describe('the checklist of the person’s Open issues, as another page draws it', () => {
	const issue = {
		text: 'Pick a cache size.',
		fix: 'person',
		choices: [{ letter: 'A', label: 'Keep 1 MB', consequence: 'Slower.', recommended: true }],
		question: 'comment:1',
		replyUrl: 'https://github.com/o/app/pull/8#r1'
	} as const;

	it('posts each pick where the page takes one, and says the one it sent', () => {
		const at = '2026-11-10T09:00:00.000Z';
		const sent = new Map([['comment:1', { said: 'A', letter: 'A', note: '', at }]]);
		const drawn = yoursHtml([issue], 'Yours', null, { post: '/features/8/reply', sent });
		expect(drawn).toContain('data-reply="/features/8/reply?question=comment%3A1"');
		expect(drawn).toContain('data-send-all');
		expect(drawn).toContain('Sent: A');
	});

	it('gives the Choices to read and the link to answer at, where it takes none', () => {
		const drawn = yoursHtml([issue], 'Yours', null, {});
		expect(drawn).toContain('Keep 1 MB');
		expect(drawn).toContain(`href="${issue.replyUrl}"`);
		expect(drawn).not.toMatch(/<form|data-send-all/);
	});
});

describe('the standing line of a Feature whose merge conflict is gone', () => {
	it('says so with its pull request, and asks for nothing', () => {
		const line = String(conflictGoneLine('https://example.test/pull/9'));
		expect(line).toContain('Its pull request no longer conflicts with its base branch.');
		expect(line).toContain('href="https://example.test/pull/9"');
		expect(line).not.toContain('Give the Go');
		expect(String(conflictGoneLine('javascript:alert(1)'))).not.toContain('href');
	});
});

describe('a call on a Tripwire', () => {
	it('offers Keep and Undo where the page takes one, the one made pressed, and says who made it', () => {
		const calls = new Map([
			['package.json', { call: 'undo', by: 'ann', at: '2026-11-10T09:00:00.000Z' }] as const
		]);
		const taken = callHtml('package.json', { tripwire: '/features/8/tripwire', calls });
		expect(taken).toContain('data-post="/features/8/tripwire" aria-pressed="false"');
		expect(taken).toMatch(/data-tripwire-call="undo"[^>]*aria-pressed="true"/);
		expect(taken).toContain('Undo asked by ann');
		// a page that posts none still says the call
		const read = callHtml('package.json', { calls });
		expect(read).toContain('Undo asked by ann');
		expect(read).not.toContain('<button');
		expect(callHtml('package.json', {})).toBe('');
	});
});
