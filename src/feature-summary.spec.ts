// The summary of a Feature: Logbook entries and ledger lines in, folded into Builds by the real fold, and the figures and the rows out, as a person would read them. How the page draws them is ui-logbook-summary.spec.ts's.
import { describe, expect, it } from 'vitest';
import { foldBuilds, type FeatureRecord } from './builds.js';
import {
	featureSummary,
	type FeatureSummary,
	type SmoothRow,
	type StoryRow,
	type SummaryInput
} from './feature-summary.js';
import { defined } from './fakes/defined.js';
import type { Spent } from './ledger.js';
import type { Decision, LogbookEntry } from './logbook.js';
import type { Building, OpenIssue } from './status-shape.js';

const PULL = 'https://github.com/o/app/pull/240';

type Place = Pick<LogbookEntry, 'ticket' | 'session' | 'whileHandedBack'>;
type Logged = Decision & Place;

const t = (minute: number) => new Date(Date.UTC(2026, 9, 30, 9, minute)).toISOString();

// entries a minute apart, in the order given
const logged = (...groups: readonly (readonly Logged[])[]): LogbookEntry[] =>
	groups.flat().map((d, i) => ({ at: t(i), feature: '231', ...d }));

const line = (step: Spent['step'], over: Partial<Spent> = {}): Spent => ({
	feature: '231',
	branch: 'factory/231',
	ticket: null,
	at: Date.parse(t(0)),
	costUsd: 1,
	built: false,
	step,
	session: `s-${step}`,
	outcome: 'ok',
	...over
});

interface Given {
	readonly entries: readonly LogbookEntry[];
	readonly lines?: readonly Spent[];
	readonly alive?: FeatureRecord['alive'];
	// the run's status of the build in flight, which holds the Feature as `kind`
	readonly live?: Building;
	readonly kind?: NonNullable<FeatureRecord['alive']>['kind'];
	readonly page?: SummaryInput['page'];
	// the sentence of a Stranded Feature, as the page knows it
	readonly stranded?: string;
}

const summary = (
	{ entries, lines = [], alive, live, kind = 'build', page, stranded }: Given,
	more: Pick<SummaryInput, 'titleOf' | 'tickets' | 'merged' | 'unreadable'> = {}
): FeatureSummary => {
	const held = alive ?? (live === undefined ? null : { kind, startedAt: live.startedAt });
	return featureSummary({
		builds: foldBuilds({ entries, lines, alive: held }),
		entries,
		lines,
		live,
		page: stranded === undefined ? page : { ...page, stranded },
		...more
	});
};

// a row as a person reads it: its name, how it stands, and what it tells
const read = (row: StoryRow | SmoothRow): string =>
	row.kind === 'smooth'
		? `${String(row.tickets.length)} smooth: ${row.tickets.map((r) => r.name).join(', ')}`
		: `${row.name}${row.title === undefined ? '' : ` ${row.title}`} [${row.said}]${row.told.map((s) => ` ${s.text}`).join('')}`;
const story = (s: FeatureSummary) => s.rows.map(read);
const problems = ({ figures }: FeatureSummary) => ({ left: figures.left, solved: figures.solved });

const go: Logged = {
	kind: 'buildStarted',
	by: 'go',
	branch: 'factory/231',
	base: 'main',
	workflow: null
};
const starts = (ticket: string, title?: string): Logged => ({
	kind: 'ticketStarted',
	ticket,
	...(title === undefined ? {} : { title })
});
const built = (ticket: string): Logged => ({ kind: 'ticketBuilt', commit: 'c1', ticket });
const smooth = (...tickets: readonly string[]): Logged[] =>
	tickets.flatMap((n) => [starts(n, `Title ${n}`), built(n)]);
const red = (ticket: string, round: number): Logged => ({
	kind: 'checkRed',
	report: 'boom',
	round,
	rounds: 3,
	ticket
});
const opened = (created = true): Logged => ({ kind: 'pullOpened', url: PULL, created });
const approved: Logged = { kind: 'review', verdict: 'approve', summary: 'Good', issues: [] };
const issue = { problem: 'Which currency rounds up?', file: 'src/bill.ts', fix: 'person' } as const;
const asked: Logged = {
	kind: 'review',
	verdict: 'changes',
	summary: 'One question',
	issues: [issue]
};
const question: OpenIssue = {
	text: issue.problem,
	path: issue.file,
	fix: 'person',
	decision: 1,
	choices: [
		{ letter: 'A', label: 'The buyer’s', consequence: 'Tax follows it.', recommended: true },
		{ letter: 'B', label: 'The seller’s', consequence: 'Tax stays.', recommended: false }
	]
};
const handedReview = (...open: readonly OpenIssue[]): Logged => ({
	kind: 'handed',
	to: 'human',
	cause: 'review',
	why: 'the Review asked for changes',
	open: [...open]
});
const handedTicket = (ticket: string): Logged => ({
	kind: 'handed',
	to: 'human',
	ticket,
	why: 'its check failed after 3 fix rounds.'
});
const conflictFix: Logged = {
	kind: 'conflictFix',
	round: 1,
	rounds: 2,
	conflicting: ['src/bill.ts'],
	end: 'pushed'
};
const pullFix = (end: 'pushed' | 'gaveUp' | 'diverged', why?: string): Logged => ({
	kind: 'pullFix',
	round: 1,
	rounds: 2,
	failing: [{ check: 'CI', job: 'test', step: 'npm test' }],
	end,
	...(why === undefined ? {} : { why })
});

// Four Builds: a Ticket handed back, a Review that asked, a draft approved, and a Conflict fix
const overFourBuilds: Given = {
	entries: logged(
		[go, ...smooth('1', '2'), starts('4', 'Prorate a plan change'), red('4', 1), red('4', 2)],
		[handedTicket('4')],
		[go, starts('4', 'Prorate a plan change'), built('4'), starts('7', 'Retry a payment')],
		[red('7', 1), red('7', 2), built('7'), asked, handedReview(question)],
		[
			{
				kind: 'buildStarted',
				by: 'feedback',
				branch: 'factory/231',
				base: 'main',
				workflow: null
			},
			{
				kind: 'feedbackRound',
				end: 'answered',
				answered: ['1'],
				feedback: [{ id: '1', author: 'ann', text: '1A' }],
				left: []
			},
			approved,
			opened(),
			conflictFix
		]
	),
	lines: [
		line('build', { ticket: '1', costUsd: 10, durationMs: 60 * 60_000 }),
		line('conflicts', { costUsd: 2.5, durationMs: 30 * 60_000 })
	]
};

describe('a Feature built over several Builds', () => {
	it('tells a Feedback round with no change needed from one with a change', () => {
		const s = summary({
			entries: logged(
				[go, ...smooth('1'), approved, opened()],
				[{ kind: 'feedbackRound', end: 'answered', answered: ['1'], noChange: ['1'], left: [] }]
			)
		});
		expect(story(s).at(-1)).toContain('A Feedback round answered 1 comment: no change was needed.');
	});

	it('tells a Ticket handed back in one Build and built in the next on one row, as one solved problem', () => {
		const s = summary({
			entries: logged(
				[go, starts('4', 'Prorate a plan change'), red('4', 1), handedTicket('4')],
				[go, starts('4', 'Prorate a plan change'), built('4'), approved, opened()]
			)
		});
		expect(story(s)).toEqual([
			'Ticket #4 Prorate a plan change [Built] Handed back in the 1st Build: its check failed after 3 fix rounds. Built in the 2nd, after your Go.',
			'Review [Approved] In the 2nd Build.',
			'Pull request #240 [Draft opened] In the 2nd Build.'
		]);
		expect(problems(s)).toEqual({ left: 0, solved: 1 });
	});

	it('tells a Review handed back and approved in a later Build on one row, with no problem left', () => {
		const s = summary({
			entries: logged(
				[go, ...smooth('1'), asked, opened(), handedReview(question)],
				[go, approved, opened(false)]
			)
		});
		expect(story(s)[1]).toBe(
			'Review [Approved] Asked you 1 question in the 1st Build. Approved in the 2nd.'
		);
		expect(problems(s)).toEqual({ left: 0, solved: 1 });
	});

	it('still shows the Tickets, the Review and the whole cost when the latest Build is a Conflict fix', () => {
		const s = summary(overFourBuilds);
		expect(story(s)).toEqual([
			'2 smooth: Ticket #1, Ticket #2',
			'Ticket #4 Prorate a plan change [Built] Handed back in the 1st Build: its check failed after 3 fix rounds. Built in the 2nd, after your Go.',
			'Ticket #7 Retry a payment [Built] Red check in the 2nd Build, solved in 2 fix rounds.',
			'Review [Approved] Asked you 1 question in the 2nd Build, and you picked A. Approved in the 3rd.',
			'Pull request #240 [Draft opened] A Feedback round answered 1 comment in the 3rd Build. Draft opened in the 3rd. A conflict with the base was fixed in the 4th.'
		]);
		expect(s.figures).toEqual({
			built: 4,
			of: 4,
			left: 0,
			solved: 4,
			costUsd: 12.5,
			ms: 90 * 60_000,
			builds: 4,
			soFar: false
		});
	});

	it('stands as handed back after a Conflict fix beside the hand-back, and credits the Go after it (docs/adr/1601)', () => {
		const beside: Logged = { ...conflictFix, whileHandedBack: true };
		const review = [go, ...smooth('1'), asked, opened(), handedReview(question)];
		const before = summary({ entries: logged(review) });
		const after = summary({ entries: logged(review, [beside]) });
		expect(before.status?.toSettle).toBe(1);
		expect(after.status).toEqual(before.status);
		// the question is still left; the conflict is the one solved
		expect(problems(after)).toEqual({ left: 1, solved: 1 });

		const ticket = [go, starts('4'), red('4', 1), handedTicket('4')];
		const again = summary({ entries: logged(ticket, [beside], [go, starts('4'), built('4')]) });
		expect(story(again)[0]).toContain('Built in the 3rd, after your Go.');
	});

	it('counts an issue the next Review raises again as the same problem, still left', () => {
		const s = summary({
			entries: logged(
				[go, ...smooth('1'), asked, opened(), handedReview(question)],
				[go, asked, opened(false), handedReview(question)]
			)
		});
		expect(problems(s)).toEqual({ left: 1, solved: 0 });
		expect(s.rows[1]).toMatchObject({ state: 'handed', said: 'Handed back' });
	});

	it('says how many of the questions the page knows are answered, and counts only the rest as left', () => {
		const second: OpenIssue = { ...question, text: 'Which day bills?', question: 'comment:2' };
		const first: OpenIssue = { ...question, question: 'comment:1' };
		const s = (...picked: string[]) =>
			summary({
				entries: logged([go, ...smooth('1'), asked, opened(), handedReview(first, second)]),
				page: { settled: { picked: new Set(picked) } }
			});
		expect(problems(s())).toEqual({ left: 2, solved: 0 });
		expect(problems(s('comment:1'))).toEqual({ left: 1, solved: 1 });
		expect(story(s('comment:1'))[1]).toContain('Asked you 2 questions, 1 answered.');
		expect(problems(s('comment:1', 'comment:2'))).toEqual({ left: 0, solved: 2 });
		expect(story(s('comment:1', 'comment:2'))[1]).toContain('Asked you 2 questions, answered.');
	});

	describe('a Feedback round that answered a comment but no pick', () => {
		const after = (...rest: readonly Logged[]) =>
			summary({
				entries: logged(
					[go, ...smooth('1'), asked, opened(), handedReview(question)],
					[
						{ kind: 'buildStarted', by: 'feedback', branch: 'factory/231', workflow: null },
						{
							kind: 'feedbackRound',
							end: 'answered',
							answered: ['1'],
							feedback: [{ id: '1', author: 'ann', text: 'Please rename the helper' }],
							left: []
						},
						...rest
					]
				)
			});

		it('leaves the question one problem where the next Review raises it again', () => {
			const s = after(asked, opened(false), handedReview(question));
			expect(problems(s)).toEqual({ left: 1, solved: 0 });
			expect(s.rows[1]).toMatchObject({ state: 'handed', said: 'Handed back' });
			expect(story(s)[1]).not.toContain('you answered');
		});

		it('counts the question solved once the next Review approves', () => {
			const s = after(approved, opened(false));
			expect(problems(s)).toEqual({ left: 0, solved: 1 });
			expect(story(s)[1]).toBe(
				'Review [Approved] Asked you 1 question in the 1st Build. Approved in the 2nd.'
			);
		});
	});

	it('settles only the question a Feedback round holds a pick for', () => {
		const second: OpenIssue = { ...question, text: 'Which day bills?', decision: 2 };
		const s = summary({
			entries: logged(
				[go, ...smooth('1'), asked, opened(), handedReview(question, second)],
				[
					{ kind: 'buildStarted', by: 'feedback', branch: 'factory/231', workflow: null },
					{
						kind: 'feedbackRound',
						end: 'answered',
						answered: ['1'],
						feedback: [{ id: '1', author: 'ann', text: '2B' }],
						left: []
					},
					asked,
					opened(false),
					handedReview(question)
				]
			)
		});
		expect(problems(s)).toEqual({ left: 1, solved: 1 });
		expect(story(s)[1]).toContain('and you picked B.');
	});

	it('leaves a Ticket handed back twice one problem, not two', () => {
		const attempt = [go, starts('4'), handedTicket('4')];
		const s = summary({ entries: logged(attempt, attempt) });
		expect(problems(s)).toEqual({ left: 1, solved: 0 });
		expect(s.rows).toHaveLength(1);
		expect(s.figures).toMatchObject({ built: 0, of: null, builds: 2 });
	});
});

describe('smooth Tickets', () => {
	const drawn = (...tickets: readonly string[]) =>
		summary({ entries: logged([go, ...smooth(...tickets), approved, opened()]) });

	it('folds none when every Ticket had trouble', () => {
		const s = summary({ entries: logged([go, starts('1'), red('1', 1), built('1'), opened()]) });
		expect(story(s)).toEqual([
			'Ticket #1 [Built] Red check, solved in 1 fix round.',
			'Pull request #240 [Draft opened]'
		]);
	});

	it('gives one alone its own row', () => {
		expect(story(drawn('1'))[0]).toBe('Ticket #1 Title 1 [Built]');
	});

	it('folds several into one row that lists them', () => {
		expect(story(drawn('1', '2', '3'))[0]).toBe('3 smooth: Ticket #1, Ticket #2, Ticket #3');
	});
});

describe('what counts as a problem', () => {
	it('counts none for a history with only routine events', () => {
		const s = summary({
			entries: logged([
				go,
				{ kind: 'setup', command: 'npm ci', ok: true },
				{ kind: 'preflight', answer: 'buildable' },
				starts('1', 'Bill'),
				{ kind: 'flaky', tests: ['a.spec.ts'], ticket: '1' },
				{
					kind: 'baseRun',
					base: 'main',
					outcome: 'red',
					tests: ['b.spec.ts'],
					verdicts: [{ test: 'b.spec.ts', on: 'base' }],
					shared: true,
					ticket: '1'
				},
				{ kind: 'baseMerge', end: 'merged', base: 'main' },
				built('1'),
				approved,
				opened(),
				{ ...conflictFix, conflicting: [] }
			])
		});
		expect(problems(s)).toEqual({ left: 0, solved: 0 });
		expect(s.rows.map((r) => r.kind)).toEqual(['ticket', 'review', 'pull']);
	});

	it('leaves out what went wrong in a Take that was not picked', () => {
		const take = (n: number): Logged => ({
			kind: 'take',
			take: n,
			of: 2,
			model: null,
			outcome: 'green',
			rounds: 1,
			lines: 10,
			branch: null,
			ticket: '1'
		});
		const s = summary({
			entries: logged([
				go,
				starts('1', 'Bill'),
				red('1', 1),
				take(1),
				take(2),
				{ kind: 'picked', take: 2, rule: 'lines', ticket: '1' },
				built('1'),
				opened()
			])
		});
		expect(problems(s)).toEqual({ left: 0, solved: 0 });
	});

	it('leaves a Step whose condition was not met as a problem, though the build went on', () => {
		const s = summary({
			entries: logged([
				go,
				...smooth('1'),
				{
					kind: 'stepVerdict',
					workflow: 'design-review',
					step: 'Critique',
					verdict: 'unmet',
					why: 'the contrast is low.',
					rounds: 2,
					left: []
				},
				approved,
				opened()
			])
		});
		expect(story(s)[1]).toBe(
			'Critique Step [Condition not met] After 2 rounds: the contrast is low.'
		);
		expect(problems(s)).toEqual({ left: 1, solved: 0 });
		expect(s.status?.why).toBe(
			"Its Ticket is built and the Review approved it, but the Critique Step's condition was not met."
		);
	});

	it.each([
		{ pull: { conflict: true }, row: 'It conflicts with its base branch now.', fact: 'conflict' },
		{ pull: { red: true }, row: 'Its Pull checks are red now.', fact: 'red' }
	])(
		'has the box, the figures and the pull request’s row agree on a draft: $fact',
		({ pull, row, fact }) => {
			const s = summary({
				entries: logged([go, ...smooth('1'), approved, opened()]),
				page: { pull }
			});
			expect(s.status).toMatchObject({ headline: 'Draft pull request open', fact });
			expect(problems(s)).toEqual({ left: 1, solved: 0 });
			expect(s.rows.at(-1)).toMatchObject({ state: 'failed', said: 'Draft opened' });
			expect(story(s).at(-1)).toBe(`Pull request #240 [Draft opened] ${row}`);
		}
	);

	it('has the box and the pull request’s row agree that it closed without merging', () => {
		const s = summary({
			entries: logged([go, ...smooth('1'), approved, opened()]),
			page: { pull: { closed: true } }
		});
		expect(s.status?.headline).toBe('Pull request closed');
		expect(story(s).at(-1)).toBe('Pull request #240 [Closed without merging]');
		expect(problems(s)).toEqual({ left: 0, solved: 0 });
	});

	it('counts a passing fault another try got past as solved', () => {
		const s = summary({
			entries: logged([go, ...smooth('1', '2'), opened()]),
			lines: [
				line('build', { ticket: '1', session: 'a', outcome: 'fault', failure: 'passing' }),
				line('build', { ticket: '1', session: 'b', built: true })
			].map((l, i) => ({ ...l, at: Date.parse(t(1)) + i }))
		});
		expect(story(s)).toContain(
			'Ticket #1 Title 1 [Built] A passing fault, got past on another try.'
		);
		expect(problems(s)).toEqual({ left: 0, solved: 1 });
	});

	it('keeps a check that stayed red a problem, though its Ticket was committed', () => {
		const s = summary({
			entries: logged([
				go,
				starts('1', 'Bill'),
				red('1', 1),
				{
					kind: 'fixStopped',
					cause: 'round count',
					rounds: 3,
					limit: 3,
					spent: 1,
					cap: 5,
					ticket: '1'
				},
				built('1'),
				{
					kind: 'handed',
					to: 'human',
					cause: 'check',
					why: 'the check is red',
					steps: [{ cause: 'check', ticket: '1' }]
				}
			])
		});
		expect(story(s)).toEqual([
			'Ticket #1 Bill [Built, its check red] Its check stayed red after 3 fix rounds.'
		]);
		expect(problems(s)).toEqual({ left: 1, solved: 0 });
	});

	it('tells red Pull checks on the pull request, left where the fix gave up', () => {
		const ran = [go, ...smooth('1'), approved, opened()];
		const fixed = summary({ entries: logged(ran, [pullFix('pushed'), pullFix('pushed')]) });
		expect(story(fixed).at(-1)).toBe(
			'Pull request #240 [Draft opened] Draft opened in the 1st Build. Red Pull checks took 2 fixes, the last in the 3rd.'
		);
		expect(problems(fixed)).toEqual({ left: 0, solved: 1 });
		const gaveUp = summary({
			entries: logged(ran, [
				pullFix('gaveUp', 'the browser is missing'),
				{ kind: 'handed', to: 'human', cause: 'pullChecks', why: 'the Pull checks are red' }
			])
		});
		expect(story(gaveUp).at(-1)).toContain(
			'The Pull-check fix gave up in the 2nd: the browser is missing.'
		);
		expect(problems(gaveUp)).toEqual({ left: 1, solved: 0 });
	});

	describe('a round that was discarded, which logs what it threw away and then its own end', () => {
		const ran = [go, ...smooth('1'), approved, opened()];
		const thrown = (why: string, session?: string): Logged => ({
			kind: 'thrownAway',
			branch: 'factory/231-attempt',
			why,
			...(session === undefined ? {} : { session })
		});
		const why = 'the check stayed red';
		const noPush: Logged = { ...conflictFix, end: 'gaveUp', why };
		const byFeedback: Logged = {
			kind: 'buildStarted',
			by: 'feedback',
			branch: 'factory/231',
			workflow: null
		};
		const moved = 'factory/231 moved on the Code host';

		it.each<[string, readonly Logged[], string]>([
			[
				'a Feedback round',
				[
					byFeedback,
					thrown(why, 's-r'),
					{ kind: 'feedbackRound', end: 'thrownAway', why, answered: [], left: [], session: 's-r' },
					{
						kind: 'handed',
						to: 'needsInfo',
						cause: 'changes',
						why: `its Feedback round was thrown away: ${why}`
					},
					opened(false)
				],
				'A Feedback round was thrown away in the 2nd: the check stayed red.'
			],
			[
				'a Pull-check fix',
				[
					thrown(why, 's-r'),
					{ ...pullFix('gaveUp', why), session: 's-r' },
					{ kind: 'handed', to: 'human', cause: 'pullChecks', why: `Pull-check fix 1: ${why}` }
				],
				'The Pull-check fix gave up in the 2nd: the check stayed red.'
			],
			[
				'a Conflict fix',
				[
					thrown(why, 's-r'),
					{ ...noPush, session: 's-r' },
					{ kind: 'handed', to: 'human', cause: 'conflict', why: `Conflict fix 1: ${why}` }
				],
				'The Conflict fix gave up in the 2nd: the check stayed red.'
			],
			[
				'a fix a person stopped',
				[
					thrown('stopped by a person', 's-r'),
					{ kind: 'stopped' },
					{ ...conflictFix, end: 'stopped', session: 's-r' }
				],
				'A person stopped the Conflict fix in the 2nd.'
			],
			[
				'a fix a person’s push beat',
				[
					thrown(moved),
					{ kind: 'handed', to: 'human', cause: 'conflict', why: moved },
					{ ...pullFix('diverged', 'a person pushed first'), session: 's-r' }
				],
				'The Pull-check fix was set aside in the 2nd: a person pushed first.'
			]
		])('is one problem, told once: %s', (_name, round, text) => {
			// the round's Session, which ran from after the draft opened to its first entry
			const step = round.some((e) => e.kind === 'pullFix')
				? 'pullChecks'
				: round.some((e) => e.kind === 'conflictFix')
					? 'conflicts'
					: 'feedback';
			const at = Date.parse(t(ran.length + 1)) - 60_000;
			const s = summary({
				entries: logged(ran, round),
				lines: [line(step, { session: 's-r', at, durationMs: 30_000 })]
			});
			expect(problems(s)).toEqual({ left: 1, solved: 0 });
			expect(story(s).at(-1)).toMatch(/^Pull request #240 \[(Draft opened|Stopped)\] /);
			expect(
				story(s)
					.at(-1)
					?.replace(/^.*?\] /, '')
			).toBe(`Draft opened in the 1st Build. ${text}`);
			expect(s.rows.map((r) => r.kind)).toEqual(['ticket', 'review', 'pull']);
		});

		it('is one solved problem once a later round pushed', () => {
			const s = summary({
				entries: logged(ran, [thrown(why, 's-r'), { ...noPush, session: 's-r' }], [conflictFix])
			});
			expect(problems(s)).toEqual({ left: 0, solved: 1 });
		});

		it('counts work a push set aside once, with the hand-back or the fault that followed', () => {
			const handed: Logged = { kind: 'handed', to: 'human', cause: 'conflict', why: moved };
			const fault: Logged = {
				kind: 'fault',
				place: 'the pull request',
				where: { kind: 'pull' },
				why: 'no route to host',
				passing: false
			};
			for (const end of [handed, fault])
				expect(
					problems(summary({ entries: logged([go, ...smooth('1'), approved, thrown(moved), end]) }))
				).toEqual({ left: 1, solved: 0 });
		});
	});

	describe('a push a person’s push beat, which takes the branch back to the Code host’s head', () => {
		const moved = 'factory/231 moved on the Code host';
		const beaten: readonly Logged[] = [
			{ kind: 'thrownAway', branch: 'factory/231-attempt-push', why: moved },
			{ kind: 'handed', to: 'human', cause: 'conflict', why: moved }
		];
		const step = { name: 'Critique', point: 'afterAllTickets' as const };
		const started: Logged = { ...go, workflow: 'design-review', steps: [step] };
		const critique: Logged = {
			kind: 'stepVerdict',
			workflow: 'design-review',
			step: 'Critique',
			verdict: 'done',
			left: []
		};

		it('says why the Feature was handed back, and no longer calls the work it set aside built', () => {
			const s = summary({ entries: logged([started, ...smooth('1', '2'), critique, ...beaten]) });
			expect(story(s)).toEqual([
				'Ticket #1 Title 1 [Not built yet] Its work was set aside, as the branch had moved.',
				'Ticket #2 Title 2 [Not built yet] Its work was set aside, as the branch had moved.',
				'Critique Step [Not finished] Its work was set aside, as the branch had moved.',
				'Pull request [Handed back] factory/231 moved on the Code host.'
			]);
			expect(s.figures).toMatchObject({ built: 0, left: 1, solved: 0 });
		});

		it('says Building now as the next Build makes a Ticket again', () => {
			const s = summary({
				entries: logged([go, ...smooth('1', '2'), ...beaten], [go, starts('1')]),
				live: doing({ ticket: '1', tickets: tickets(['1', 'building'], ['2', 'waiting']) })
			});
			expect(story(s).slice(0, 2)).toEqual([
				'Ticket #1 Title 1 [Building now] Its work was set aside in the 1st Build, as the branch had moved.',
				'Ticket #2 Title 2 [Not started again yet] Its work was set aside in the 1st Build, as the branch had moved.'
			]);
			expect(s.figures).toMatchObject({ built: 0, of: 2 });
		});

		it('tells both Builds on one row once it is built again, and folds none as without problems', () => {
			const s = summary({
				entries: logged(
					[started, ...smooth('1', '2'), critique, ...beaten],
					[started, ...smooth('1', '2'), critique, opened()]
				)
			});
			expect(story(s).slice(0, 3)).toEqual([
				'Ticket #1 Title 1 [Built] Its work was set aside in the 1st Build, as the branch had moved. Built in the 2nd, after your Go.',
				'Ticket #2 Title 2 [Built] Its work was set aside in the 1st Build, as the branch had moved. Built in the 2nd, after your Go.',
				'Critique Step [Done] Its work was set aside in the 1st Build, as the branch had moved. Done in the 2nd.'
			]);
			expect(problems(s)).toEqual({ left: 0, solved: 1 });
		});

		it('leaves a Ticket an earlier push took to the Code host built', () => {
			const s = summary({
				entries: logged([go, ...smooth('1'), opened()], [go, ...smooth('2'), ...beaten])
			});
			expect(story(s).slice(0, 2)).toEqual([
				'Ticket #1 Title 1 [Built]',
				'Ticket #2 Title 2 [Not built yet] Its work was set aside in the 2nd Build, as the branch had moved.'
			]);
		});

		it('leaves the Tickets built where the Code host refused the push for a secret, which keeps the branch', () => {
			const why = 'the Code host refused the push: it found a secret in .env';
			const s = summary({
				entries: logged([
					go,
					...smooth('1', '2'),
					{ kind: 'thrownAway', branch: 'factory/231-attempt-secret', why },
					{ kind: 'handed', to: 'human', cause: 'secretFound', why }
				])
			});
			expect(story(s)[0]).toBe('2 smooth: Ticket #1, Ticket #2');
			expect(problems(s)).toEqual({ left: 1, solved: 0 });
		});
	});

	it('tells a setup that failed as it ran again for a red check once, on the part it stopped', () => {
		const why = 'the setup command `npm ci` could not run again';
		const rerun: Logged = { kind: 'setup', command: 'npm ci', ok: false, again: 'check' };
		const s = summary({
			entries: logged([
				go,
				{ kind: 'setup', command: 'npm ci', ok: true },
				starts('1', 'Bill'),
				{ ...rerun, ticket: '1', session: 's-1' },
				{
					kind: 'fault',
					place: 'Ticket 1',
					where: { kind: 'ticket', ticket: '1' },
					why,
					passing: false
				}
			])
		});
		expect(story(s)).toEqual([
			'Ticket #1 Bill [Stopped by a fault] The setup command `npm ci` could not run again.'
		]);
		expect(problems(s)).toEqual({ left: 1, solved: 0 });
	});

	describe('trouble in a Workflow Step', () => {
		const steps = [
			{ name: 'Lint', point: 'afterEachTicket' as const },
			{ name: 'Critique', point: 'afterAllTickets' as const },
			{ name: 'Polish', point: 'afterAllTickets' as const }
		];
		const started: Logged = { ...go, workflow: 'design-review', steps };
		const verdict = (step: string, ticket?: string): Logged => ({
			kind: 'stepVerdict',
			workflow: 'design-review',
			step,
			verdict: 'done',
			left: [],
			...(ticket === undefined ? {} : { ticket })
		});
		const fault = (ticket: string | null, session?: string): Logged => ({
			kind: 'fault',
			place: 'a Step',
			where: { kind: 'step', workflow: 'design-review', ticket },
			why: 'no credit',
			passing: false,
			...(session === undefined ? {} : { session })
		});

		it('tells a fault on the Step its Session ran, and leaves the Ticket before it as it was', () => {
			const s = summary({
				entries: logged([started, ...smooth('1'), verdict('Lint', '1'), fault(null, 's-p')]),
				lines: [line('step', { session: 's-p', outcome: 'design-review/Polish: round 1' })]
			});
			expect(story(s)).toEqual([
				'Ticket #1 Title 1 [Built]',
				'Lint Step [Done]',
				'Polish Step [Stopped by a fault] No credit.'
			]);
			expect(problems(s)).toEqual({ left: 1, solved: 0 });
		});

		it('tells a fault before the Session’s first line on the Step the Build had come to', () => {
			const at = (...entries: readonly Logged[]) =>
				story(summary({ entries: logged([started, ...entries]) })).at(-1);
			expect(at(...smooth('1'), fault('1', 's-build'))).toBe(
				'Lint Step [Stopped by a fault] No credit.'
			);
			expect(at(...smooth('1'), verdict('Lint', '1'), verdict('Critique'), fault(null))).toBe(
				'Polish Step [Stopped by a fault] No credit.'
			);
			expect(story(summary({ entries: logged([go, ...smooth('1'), fault(null)]) })).at(-1)).toBe(
				'Workflow Step [Stopped by a fault] No credit.'
			);
		});

		it('is one solved problem once a later Build gets the Step done', () => {
			const s = summary({
				entries: logged(
					[started, ...smooth('1'), verdict('Lint', '1'), fault(null)],
					[started, verdict('Critique'), verdict('Polish'), approved, opened()]
				)
			});
			expect(story(s)[2]).toBe(
				'Critique Step [Done] Stopped by a fault in the 1st Build: no credit. Done in the 2nd.'
			);
			expect(problems(s)).toEqual({ left: 0, solved: 1 });
		});

		it('tells a running Step’s red check on the Step, not on the Ticket it runs after', () => {
			const s = summary({
				entries: logged([
					started,
					...smooth('1'),
					{ ...red('1', 1), session: 's-lint' },
					{ kind: 'signal', signal: 'working', on: true }
				]),
				lines: [
					line('step', { ticket: '1', session: 's-lint', outcome: 'design-review/Lint: round 1' })
				],
				live: doing({
					step: 'fix',
					ticket: '1',
					tickets: tickets(['1', 'built']),
					workflow: { name: 'design-review', steps }
				})
			});
			expect(story(s).slice(0, 2)).toEqual([
				'Ticket #1 Title 1 [Built]',
				'Lint Step [Running now] Red check, not solved yet.'
			]);
		});
	});

	it('leaves a Tripwire that waits for its call, and solves one a person kept', () => {
		const trip: Logged = {
			kind: 'tripwire',
			file: 'package.json',
			content: 'c1',
			tripped: 'path'
		};
		const waits = [go, ...smooth('1'), approved, trip, opened()];
		const left = summary({ entries: logged(waits) });
		expect(problems(left)).toEqual({ left: 1, solved: 0 });
		expect(story(left).at(-1)).toContain('Tripwire on `package.json`, waiting for your call.');
		const kept = summary({
			entries: logged(waits, [
				{ kind: 'tripwireCall', file: 'package.json', content: 'c1', call: 'keep', by: 'ann' }
			])
		});
		expect(problems(kept)).toEqual({ left: 0, solved: 1 });
	});

	it('gives the setup a row only when it failed', () => {
		const s = summary({
			entries: logged(
				[go, { kind: 'setup', command: 'npm ci', ok: false }],
				[
					{
						kind: 'fault',
						place: 'the setup',
						where: { kind: 'setup' },
						why: 'npm ci failed',
						passing: false
					}
				]
			)
		});
		expect(s.rows).toHaveLength(1);
		expect(s.rows[0]).toMatchObject({ name: 'Setup', state: 'failed' });
		expect(problems(s)).toEqual({ left: 1, solved: 0 });
	});
});

const cases: Record<string, Given> = {
	'over four Builds': overFourBuilds,
	'handed back with several steps': {
		entries: logged([
			go,
			...smooth('1', '2'),
			asked,
			opened(),
			{
				kind: 'handed',
				to: 'human',
				cause: 'review',
				why: 'two things wait',
				open: [question],
				steps: [{ cause: 'review' }, { cause: 'conflict' }]
			}
		])
	},
	failed: {
		entries: logged([
			go,
			starts('1'),
			{
				kind: 'fault',
				place: 'Ticket 1',
				where: { kind: 'ticket', ticket: '1' },
				why: 'no credit',
				passing: false
			}
		])
	}
};
describe('the figures and the rows agree', () => {
	it.each(Object.entries(cases))('%s', (_name, given) => {
		const s = summary(given);
		const told = s.rows.flatMap((r) =>
			(r.kind === 'smooth' ? r.tickets : [r]).flatMap((x) => x.told)
		);
		expect(s.figures.left).toBe(told.reduce((n, x) => n + x.left, 0));
		expect(s.figures.solved).toBe(told.reduce((n, x) => n + x.solved, 0));
		expect(s.figures.left + s.figures.solved).toBeGreaterThan(0);
	});
});

describe('how the last Build ended', () => {
	it('tells each step of a hand-back that asks for several, on the row it is about', () => {
		const s = summary(defined(cases['handed back with several steps'], 'case'));
		expect(story(s)).toEqual([
			'2 smooth: Ticket #1, Ticket #2',
			'Review [Handed back] Asked you 1 question.',
			'Pull request #240 [Draft opened] The branch conflicts with the base.'
		]);
		expect(problems(s)).toEqual({ left: 2, solved: 0 });
	});

	it('says a person stopped the Build though a Step before it was left unmet, and who it is about', () => {
		const s = summary({
			entries: logged(
				[
					go,
					...smooth('1'),
					{
						kind: 'stepVerdict',
						workflow: 'design-review',
						step: 'Critique',
						verdict: 'unmet',
						left: []
					},
					{ kind: 'review', verdict: null, summary: null, issues: [] },
					{ kind: 'stopped' }
				],
				[go, approved, opened()]
			)
		});
		expect(story(s)[2]).toBe(
			'Review [Approved] A person stopped it in the 1st Build. Approved in the 2nd.'
		);
	});

	it('does not say a fix round solved a red check that a later Build got past', () => {
		const s = summary({
			entries: logged(
				[go, starts('1', 'Bill'), red('1', 1), { kind: 'stopped' }],
				[go, starts('1', 'Bill'), built('1'), opened()]
			)
		});
		expect(story(s)[0]).toBe(
			'Ticket #1 Bill [Built] Red check in the 1st Build. A person stopped it in the 1st. Built in the 2nd, after your Go.'
		);
		expect(problems(s)).toEqual({ left: 0, solved: 1 });
	});

	it('names what a failed Build stopped on', () => {
		const s = summary({
			entries: logged([
				go,
				starts('1', 'Bill'),
				{
					kind: 'fault',
					place: 'Ticket 1',
					where: { kind: 'ticket', ticket: '1' },
					why: 'no credit',
					passing: false
				}
			])
		});
		expect(story(s)).toEqual(['Ticket #1 Bill [Stopped by a fault] No credit.']);
	});

	it('says Merged, and leaves nothing on the branch open', () => {
		const s = summary(
			{ entries: logged([go, ...smooth('1'), asked, opened(), handedReview(question)]) },
			{ merged: true }
		);
		expect(story(s)).toEqual([
			'Ticket #1 Title 1 [Built]',
			'Review [Settled] Asked you 1 question. The merge settled it.',
			'Pull request #240 [Merged]'
		]);
		expect(problems(s)).toEqual({ left: 0, solved: 1 });
	});

	it('claims nothing of the rest while a build is going on', () => {
		const s = summary({
			entries: logged([go, ...smooth('1'), starts('2', 'Next')]),
			alive: { kind: 'build', startedAt: t(0) }
		});
		expect(story(s)).toEqual(['Ticket #1 Title 1 [Built]', 'Ticket #2 Next [Not built yet]']);
		expect(s.figures).toMatchObject({ built: 1, of: null, soFar: true });
	});

	it('says who stopped a stopped Build, and counts no problem for it', () => {
		const s = summary({
			entries: logged([go, starts('1', 'Bill'), { kind: 'stopped' }])
		});
		expect(story(s)).toEqual([
			'Ticket #1 Bill [Stopped] A person stopped it.',
			'Pull request [Not reached]'
		]);
		expect(problems(s)).toEqual({ left: 0, solved: 0 });
	});

	it('says so where the run ended without an outcome', () => {
		const s = summary({ entries: logged([go, starts('1', 'Bill')]) });
		expect(story(s)).toEqual([
			'Ticket #1 Bill [Not finished] The run ended here without an outcome.'
		]);
		expect(problems(s)).toEqual({ left: 1, solved: 0 });
	});
});

describe('what the Logbook does not say', () => {
	it('names a Ticket by its recorded title, else the page’s, else its number alone', () => {
		const s = summary(
			{ entries: logged([go, starts('1', 'Recorded'), starts('2'), starts('3')]) },
			{ titleOf: (id) => (id === '3' ? undefined : `Tracker ${id}`) }
		);
		expect(s.rows.map((r) => (r.kind === 'smooth' ? '' : r.title))).toEqual([
			'Recorded',
			'Tracker 2',
			undefined
		]);
	});

	it('takes all the Tickets from the page where the last build did not get to them', () => {
		const s = summary({ entries: logged([go, ...smooth('1'), handedTicket('2')]) }, { tickets: 5 });
		expect(s.figures).toMatchObject({ built: 1, of: 5 });
	});

	it('reads a Logbook from before decisions were recorded off its ledger, and calls no Ticket smooth', () => {
		const s = summary({
			entries: [],
			lines: [
				line('build', { ticket: '1', built: true }),
				line('build', { ticket: '2', outcome: 'handed back' }),
				line('review', { outcome: 'approve' })
			]
		});
		expect(story(s)).toEqual([
			'Ticket #1 [Built]',
			'Ticket #2 [Last Session: handed back]',
			'Review [Approved]'
		]);
		expect(s.figures).toMatchObject({ built: 1, of: null, builds: 0, costUsd: 3 });
		expect(s.figures.partial).toBe('unrecorded');
	});

	it('does not call a Ticket smooth where its Sessions ran before the Logbook recorded them', () => {
		const s = summary({
			entries: logged([go, ...smooth('1', '2', '3'), opened()]),
			lines: [line('build', { ticket: '1', at: Date.parse(t(0)) - 60_000 })]
		});
		expect(story(s).slice(0, 2)).toEqual([
			'2 smooth: Ticket #2, Ticket #3',
			'Ticket #1 Title 1 [Built]'
		]);
		expect(s.figures.partial).toBe('unrecorded');
	});

	it('folds no Ticket as without problems, and claims no count is complete, where lines are unreadable', () => {
		const s = summary({ entries: logged([go, ...smooth('1', '2'), opened()]) }, { unreadable: 2 });
		expect(story(s).slice(0, 2)).toEqual([
			'Ticket #1 Title 1 [Built]',
			'Ticket #2 Title 2 [Built]'
		]);
		expect(s.figures.partial).toBe('unreadable');
	});

	it('names no part as never reached where lines are unreadable, as one of them may tell of it', () => {
		const s = summary(
			{ entries: logged([go, starts('1', 'Bill'), { kind: 'stopped' }]) },
			{ unreadable: 1, tickets: 3 }
		);
		expect(story(s)).toEqual(['Ticket #1 Bill [Stopped] A person stopped it.']);
	});

	it('gives no cost where the ledger has no line', () => {
		expect(summary({ entries: logged([go, starts('1')]) }).figures.costUsd).toBeNull();
	});

	it('gives no row to a Feature with nothing recorded', () => {
		expect(summary({ entries: [] }).rows).toEqual([]);
	});
});

const planned: Logged = {
	kind: 'buildStarted',
	by: 'go',
	branch: 'factory/231',
	base: 'main',
	workflow: 'design-review',
	steps: [{ name: 'Critique', point: 'afterAllTickets' }],
	reviewFixRounds: 2
};

const doing = (over: Partial<Building> = {}): Building => ({
	kind: 'building',
	feature: '231',
	ticket: null,
	step: 'build',
	round: null,
	rounds: null,
	session: null,
	startedAt: t(50),
	...over
});

const tickets = (
	...of: readonly (readonly [string, 'built' | 'building' | 'waiting'])[]
): NonNullable<Building['tickets']> =>
	of.map(([id, state]) => ({ id, state, title: `Title ${id}` }));

describe('while a build runs', () => {
	const live = doing({
		ticket: '2',
		tickets: tickets(['1', 'built'], ['2', 'building'], ['3', 'waiting']),
		workflow: { name: 'design-review', steps: [{ name: 'Critique', point: 'afterAllTickets' }] }
	});
	const s = summary({ entries: logged([planned, ...smooth('1'), starts('2', 'Next')]), live });

	it('marks and names the part in flight, and gives each part not started a row', () => {
		expect(story(s)).toEqual([
			'Ticket #1 Title 1 [Built]',
			'Ticket #2 Next [Building now]',
			'Ticket #3 Title 3 [Not started]',
			'Critique Step [Not started]',
			'Review [Not started]',
			'Pull request [No draft yet]'
		]);
		expect(s.rows[1]).toMatchObject({ state: 'live', since: t(3) });
		expect(s.figures).toMatchObject({ built: 1, of: 3, soFar: true });
	});

	it('marks a Workflow Step and the Review while they run, since the step began', () => {
		const run = (over: Partial<Building>) =>
			summary({
				entries: logged([planned, ...smooth('1')]),
				live: doing({ tickets: tickets(['1', 'built']), ...over })
			}).rows.find((r) => r.kind !== 'smooth' && r.state === 'live');
		expect(run({ step: 'step', stepName: 'Critique' })).toMatchObject({
			name: 'Critique Step',
			said: 'Running now',
			since: t(50)
		});
		expect(run({ step: 'review' })).toMatchObject({ name: 'Review', said: 'Reviewing now' });
	});

	it('keeps what earlier Builds did where it builds again after a hand-back', () => {
		const again = summary({
			entries: logged(
				[planned, ...smooth('1'), starts('4', 'Prorate'), red('4', 1), handedTicket('4')],
				[planned, starts('7', 'Retry')]
			),
			lines: [line('build', { ticket: '1', costUsd: 10 })],
			live: doing({ ticket: '7', tickets: tickets(['4', 'waiting'], ['7', 'building']) })
		});
		expect(story(again).slice(0, 3)).toEqual([
			'Ticket #1 Title 1 [Built]',
			'Ticket #4 Prorate [Not started again yet] Handed back in the 1st Build: its check failed after 3 fix rounds.',
			'Ticket #7 Retry [Building now]'
		]);
		expect(again.figures).toMatchObject({ builds: 2, costUsd: 10, left: 1, soFar: true });
	});

	it('says a Review that asked for changes before has not started again', () => {
		const again = summary({
			entries: logged(
				[planned, ...smooth('1'), asked, opened(), handedReview(question)],
				[planned, starts('2', 'Next')]
			),
			live: doing({ ticket: '2', tickets: tickets(['1', 'built'], ['2', 'building']) })
		});
		expect(story(again)).toContain(
			'Review [Not started again yet] Asked you 1 question in the 1st Build.'
		);
	});

	it('names a Conflict fix on the pull request, with the Tickets still there', () => {
		const fixing = summary({
			entries: logged([planned, ...smooth('1', '2'), approved, opened()]),
			alive: { kind: 'conflictFix', startedAt: t(50) },
			page: {}
		});
		expect(fixing.rows[0]).toMatchObject({ kind: 'smooth' });
		const run = summary({
			entries: logged([planned, ...smooth('1'), approved, opened()]),
			live: doing({ step: 'conflicts' }),
			kind: 'conflictFix'
		});
		expect(story(run).at(-1)).toBe(
			'Pull request #240 [Conflict fix running] Draft opened in the 1st Build.'
		);
	});

	it('says a Ticket the status has as built is built, but not that it went without problems', () => {
		const older = summary({
			entries: logged([planned, ...smooth('2'), starts('3')]),
			live: doing({
				ticket: '3',
				tickets: tickets(['1', 'built'], ['2', 'built'], ['3', 'building'])
			})
		});
		expect(older.rows.some((r) => r.kind === 'smooth')).toBe(false);
		expect(story(older)).toContain('Ticket #1 Title 1 [Built]');
	});
});

describe('a Feature cut short', () => {
	const cut = (end: Logged, page: Parameters<typeof summary>[1] = {}) =>
		summary({ entries: logged([planned, ...smooth('1'), starts('2', 'Next'), end]) }, page);
	const rest = [
		'Critique Step [Not reached]',
		'Review [Not reached]',
		'Pull request [Not reached]'
	];

	it('says where a stopped one ended, and what it never reached', () => {
		const s = cut({ kind: 'stopped' }, { tickets: 3 });
		expect(story(s)).toEqual([
			'Ticket #1 Title 1 [Built]',
			'Ticket #2 Next [Stopped] A person stopped it.',
			'1 other Ticket [Not reached]',
			...rest
		]);
		expect(s.status?.headline).toBe('Stopped at Ticket #2');
		expect(s.figures).toMatchObject({ built: 1, of: 3 });
	});

	it('says where a paused one ended, and why', () => {
		const s = cut({ kind: 'paused', why: 'the day is over $8.00' });
		expect(story(s)).toEqual([
			'Ticket #1 Title 1 [Built]',
			'Ticket #2 Next [Paused] The day is over $8.00.',
			...rest
		]);
		expect(s.status?.headline).toBe('Paused at Ticket #2');
	});

	it('says it ended after a part whose work was over', () => {
		const s = summary({
			entries: logged([planned, ...smooth('1'), { kind: 'paused', why: 'the day is over' }])
		});
		expect(story(s)[0]).toBe('Ticket #1 Title 1 [Built] Paused after it: the day is over.');
		expect(s.status?.headline).toBe('Paused after Ticket #1');
	});

	it('says where a Stranded one ended, and what its run recorded last', () => {
		const s = cut({ kind: 'stranded', started: t(0), why: 'it ran `npm test`', pushed: false });
		expect(story(s)[1]).toBe(
			'Ticket #2 Next [Stranded] The run ended here without an outcome. Last recorded: it ran `npm test`.'
		);
		expect(story(s).slice(2)).toEqual(rest);
		expect(s.status?.headline).toBe('Stranded at Ticket #2');
	});

	// A Step and a Review log nothing when a Stop or a Pause cuts them short: only their Session's ledger line, written after the last entry, says it was them
	describe('in a Step or the Review, which log no entry of it', () => {
		const done = [planned, ...smooth('1')];
		const polished: Logged = {
			kind: 'stepVerdict',
			workflow: 'design-review',
			step: 'Critique',
			verdict: 'done',
			left: []
		};
		const cutShort = (before: readonly Logged[], end: Logged, by: Partial<Spent>) =>
			summary({
				entries: [...logged(before), { at: t(before.length + 5), feature: '231', ...end }],
				lines: [line('step', { at: Date.parse(t(before.length + 4)), ...by })]
			});
		const paused: Logged = { kind: 'paused', why: 'the day is over $8.00' };

		it('says a Stop ended it at the Step, not after the Ticket before it', () => {
			const s = cutShort(
				done,
				{ kind: 'stopped' },
				{ outcome: 'design-review/Critique: stopped by a person', end: 'stopped' }
			);
			expect(story(s)).toEqual([
				'Ticket #1 Title 1 [Built]',
				'Critique Step [Stopped] A person stopped it.',
				'Review [Not reached]',
				'Pull request [Not reached]'
			]);
			expect(s.status?.headline).toBe('Stopped at the Critique Step');
		});

		it('says a Pause ended it at the Step', () => {
			const s = cutShort(done, paused, {
				outcome: 'design-review/Critique: paused: the day is over $8.00',
				end: 'paused'
			});
			expect(story(s)[1]).toBe('Critique Step [Paused] The day is over $8.00.');
			expect(s.status?.headline).toBe('Paused at the Critique Step');
		});

		it('says a Pause ended it at a Step that was done after an earlier Ticket', () => {
			const after = { ...planned, steps: [{ name: 'Lint', point: 'afterEachTicket' as const }] };
			const lint: Logged = { ...polished, step: 'Lint', ticket: '1' };
			const s = cutShort([after, ...smooth('1'), lint, ...smooth('2')], paused, {
				ticket: '2',
				outcome: 'design-review/Lint: paused: the day is over $8.00',
				end: 'paused'
			});
			expect(story(s).slice(0, 2)).toEqual([
				'2 smooth: Ticket #1, Ticket #2',
				'Lint Step [Paused] The day is over $8.00.'
			]);
			expect(s.status?.headline).toBe('Paused at the Lint Step');
		});

		it('says a Pause ended it at the Review, though one axis had approved', () => {
			const halves: readonly Logged[][] = [[], [{ ...approved, axis: 'standards' }]];
			for (const half of halves) {
				const s = cutShort([...done, polished, ...half], paused, {
					step: 'review',
					axis: 'spec',
					outcome: 'paused: the day is over $8.00',
					end: 'paused'
				});
				expect(story(s).slice(1, 3)).toEqual([
					'Critique Step [Done]',
					'Review [Paused] The day is over $8.00.'
				]);
				expect(s.status?.headline).toBe('Paused at the Review');
			}
		});

		it('still says after the Ticket where no Session of the Step had begun', () => {
			const s = cutShort(done, paused, { step: 'build', ticket: '1', at: Date.parse(t(2)) });
			expect(s.status?.headline).toBe('Paused after Ticket #1');
		});
	});

	it('says so on the row where only the Tracker knows the run was lost', () => {
		const s = summary({
			entries: logged([planned, ...smooth('1'), approved, opened()]),
			page: {},
			stranded: 'The run that took it ended without an outcome.'
		});
		expect(story(s).at(-1)).toBe(
			'Pull request #240 [Draft opened] A run took it and ended without an outcome.'
		);
		expect(s.status?.headline).toBe('Stranded after the pull request');
	});

	it('calls nothing never reached where the last Build had opened its draft', () => {
		const s = summary(
			{ entries: logged([planned, ...smooth('1'), approved, opened()]), stranded: 'Lost.' },
			{ tickets: 3 }
		);
		expect(s.rows.map((r) => r.kind)).toEqual(['ticket', 'review', 'pull']);
	});
});
