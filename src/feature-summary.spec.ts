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
import type { OpenIssue } from './status-shape.js';

const PULL = 'https://github.com/o/app/pull/240';

type Place = Pick<LogbookEntry, 'ticket' | 'session'>;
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
}

const summary = (
	{ entries, lines = [], alive = null }: Given,
	page: Pick<SummaryInput, 'titleOf' | 'tickets' | 'merged'> = {}
): FeatureSummary =>
	featureSummary({ builds: foldBuilds({ entries, lines, alive }), entries, lines, ...page });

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
const pullFix = (end: 'pushed' | 'gaveUp', why?: string): Logged => ({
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
	it('tells a Ticket handed back in one Build and built in the next on one row, as one solved problem', () => {
		const s = summary({
			entries: logged(
				[go, starts('4', 'Prorate a plan change'), red('4', 1), handedTicket('4')],
				[go, starts('4', 'Prorate a plan change'), built('4'), approved, opened()]
			)
		});
		expect(story(s)).toEqual([
			'Ticket #4 Prorate a plan change [Built] Handed back in the 1st Build: its check failed after 3 fix rounds. Built in the 2nd, after your Go.',
			'Review [Approved] Approved in the 2nd Build.',
			'Pull request #240 [Draft opened] Draft opened in the 2nd Build.'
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
			'Critique [Condition not met] Its condition was not met after 2 rounds: the contrast is low.'
		);
		expect(problems(s)).toEqual({ left: 1, solved: 0 });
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
		expect(story(s)).toEqual([
			'Ticket #1 Bill [Stopped by a fault] Stopped by a fault: no credit.'
		]);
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
		expect(story(s)).toEqual(['Ticket #1 Bill [Not built yet] A person stopped it.']);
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
	});

	it('gives no row to a Feature with nothing recorded', () => {
		expect(summary({ entries: [] }).rows).toEqual([]);
	});
});
