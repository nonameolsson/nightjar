// The Logbook reader over mock .factory/ files: the Feature's decisions joined with its Sessions from the ledger.
import {
	appendFileSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ledgerPath, record } from './ledger.js';
import {
	buildsIn,
	featureTotals,
	isSessionId,
	listLogbooks,
	readLogbook,
	readSession,
	sessionsOfItems,
	sessionSummary,
	type LogbookItem
} from './logbook-reader.js';
import type { ReviewAxis } from './prompt.js';
import {
	fileLogbook,
	logbookPath,
	parseLogbook,
	parseLogbookCounted,
	type Decision,
	type LogbookEntry,
	type Place
} from './logbook.js';
import type { Entry } from './spend.js';

let root: string;
beforeEach(() => {
	root = join(mkdtempSync(join(tmpdir(), 'nightjar-logbook-reader-')), 'app');
});
afterEach(() => rmSync(join(root, '..'), { recursive: true, force: true }));

const at = (minute: number) => new Date(2026, 9, 30, 9, minute).toISOString();

const session = (minute: number, over: Partial<Entry>): Entry => ({
	at: at(minute),
	repo: 'o/r',
	feature: '1',
	ticket: '2',
	branch: 'factory/1-one-escape',
	step: 'build',
	session: 'session-1',
	costUsd: 3,
	outcome: 'built',
	durationMs: 60_000,
	...over
});

const decision = (minute: number, entry: Decision & Place): LogbookEntry => ({
	at: at(minute),
	feature: '1',
	...entry
});

// each item in one line: a Session as `session <kind> <id>`, a Review of axes as `review` and each axis with its Sessions, a decision by its kind
const line = (item: LogbookItem) => {
	if (item.kind === 'session') return `session ${item.session.kind} ${item.session.id}`;
	if (item.kind === 'review') {
		const axes = item.review.axes.map((a) => {
			const done = a.skipped ? 'skipped' : (a.entry?.verdict ?? 'none');
			return `${a.axis} ${done} [${a.sessions.map((s) => s.id).join(' ')}]`;
		});
		return `review ${axes.join(', ')}`;
	}
	return `${item.entry.kind}${item.entry.ticket ? ` #${item.entry.ticket}` : ''}`;
};

describe('readLogbook', () => {
	it("joins the Feature's decisions with its Sessions, in the order they happened", () => {
		const book = fileLogbook(root);
		book.write(
			decision(0, {
				kind: 'buildStarted',
				by: 'go',
				branch: 'factory/1-one-escape',
				workflow: null
			})
		);
		book.write(decision(0, { kind: 'ticketStarted', ticket: '2' }));
		record(ledgerPath(root), session(4, {}));
		// at the moment the build ended: about that Session, so after it
		book.write(
			decision(4, {
				kind: 'checkRed',
				report: 'lint: 1 problem',
				round: 1,
				rounds: 3,
				ticket: '2',
				session: 'session-1'
			})
		);
		record(ledgerPath(root), session(6, { step: 'fix', outcome: 'round 1', costUsd: 1 }));
		book.write(decision(7, { kind: 'ticketBuilt', commit: 'abc1234', ticket: '2' }));
		// another Feature's Session is not this one's
		record(ledgerPath(root), session(8, { feature: '9', session: 'session-9' }));
		record(
			ledgerPath(root),
			session(9, { ticket: null, step: 'review', session: 'session-2', outcome: 'approve' })
		);
		book.write(
			decision(9, {
				kind: 'review',
				verdict: 'approve',
				summary: 'Reads well.',
				issues: [],
				session: 'session-2'
			})
		);
		const url = 'https://code.example/pull/1';
		book.write(decision(10, { kind: 'pullOpened', url, created: true }));

		const view = readLogbook(root, '1');
		expect(view.feature).toBe('1');
		expect(view.recorded).toBe(true);
		expect(view.items.map(line)).toEqual([
			'buildStarted',
			'ticketStarted #2',
			'session build session-1',
			'checkRed #2',
			'session fix session-1',
			'ticketBuilt #2',
			'session review session-2',
			'review',
			'pullOpened'
		]);
	});

	it('gives each Session the login of the pool it ran on, and a line from before it was recorded none', () => {
		record(ledgerPath(root), session(4, { login: 'work' }));
		record(ledgerPath(root), session(6, { step: 'fix', session: 'session-2' }));
		const sessions = readLogbook(root, '1').items.flatMap((i) =>
			i.kind === 'session' ? [i.session] : []
		);
		expect(sessions[0]).toMatchObject({ id: 'session-1', login: 'work' });
		expect(sessions[1]).not.toHaveProperty('login');
	});

	it("gives each Session its kind, Ticket, outcome, cost, duration and Transcript's path", () => {
		record(ledgerPath(root), session(4, {}));
		// a line written before durations were
		const { durationMs: _none, ...review } = session(9, {
			ticket: null,
			step: 'review',
			session: 'session-2',
			outcome: 'approve'
		});
		record(ledgerPath(root), review);
		const sessions = readLogbook(root, '1').items.flatMap((i) =>
			i.kind === 'session' ? [i.session] : []
		);
		expect(sessions).toEqual([
			{
				id: 'session-1',
				at: at(4),
				kind: 'build',
				ticket: '2',
				outcome: 'built',
				costUsd: 3,
				durationMs: 60_000,
				transcript: join(root, '.factory', 'logs', 'session-1.jsonl')
			},
			{
				id: 'session-2',
				at: at(9),
				kind: 'review',
				ticket: null,
				outcome: 'approve',
				costUsd: 3,
				transcript: join(root, '.factory', 'logs', 'session-2.jsonl')
			}
		]);
	});

	it('reads a Feature with ledger lines and no Logbook file as its Sessions only, with no decision recorded', () => {
		record(ledgerPath(root), session(4, {}));
		const view = readLogbook(root, '1');
		expect(view.recorded).toBe(false);
		expect(view.items.map(line)).toEqual(['session build session-1']);
	});

	it('reads a Feature nothing was recorded for as empty', () => {
		expect(readLogbook(root, '1')).toEqual({ feature: '1', recorded: false, items: [] });
	});

	it('skips a line of the Logbook that does not parse', () => {
		const book = fileLogbook(root);
		book.write(decision(0, { kind: 'paused', why: 'the day is over' }));
		appendFileSync(logbookPath(root, '1'), 'not json\n');
		book.write(decision(1, { kind: 'signal', signal: 'go', on: true }));
		expect(readLogbook(root, '1').items.map(line)).toEqual(['paused', 'signal']);
	});

	it('counts the lines it could not read: bad JSON and a schema failure', () => {
		const book = fileLogbook(root);
		book.write(decision(0, { kind: 'paused', why: 'the day is over' }));
		appendFileSync(logbookPath(root, '1'), 'not json\n');
		appendFileSync(logbookPath(root, '1'), `${JSON.stringify({ at: at(1), kind: 'nonsense' })}\n`);
		const view = readLogbook(root, '1');
		expect(view.unreadable).toBe(2);
		expect(parseLogbookCounted('{bad\n\n')).toEqual({ entries: [], unreadable: 1 });
		expect(parseLogbook('{bad')).toEqual([]);
		expect(readLogbook(root, '1').items.map(line)).toEqual(['paused']);
	});

	it('reads a hand-back note with what the Review left open, and one written before it', () => {
		const text = [
			{
				at: at(0),
				feature: '1',
				kind: 'handed',
				to: 'human',
				why: 'its Review still asks for changes',
				open: [
					{ axis: 'spec', text: 'It escapes twice.', path: 'src/a.ts', line: 3, fix: 'agent' }
				],
				rounds: { used: 2, limit: 2 },
				head: 'abc1234',
				reviewUsd: 5.5
			},
			{ at: at(1), feature: '1', kind: 'handed', to: 'human', why: 'a person has to look' }
		]
			.map((e) => JSON.stringify(e))
			.join('\n');
		const { entries, unreadable } = parseLogbookCounted(text);
		expect(unreadable).toBe(0);
		expect(entries[0]).toMatchObject({
			open: [{ axis: 'spec', text: 'It escapes twice.', path: 'src/a.ts', line: 3, fix: 'agent' }],
			rounds: { used: 2, limit: 2 },
			head: 'abc1234',
			reviewUsd: 5.5
		});
		expect(entries[1]).toMatchObject({ kind: 'handed', why: 'a person has to look' });
	});

	it('has no count when every line read', () => {
		fileLogbook(root).write(decision(0, { kind: 'paused', why: 'the day is over' }));
		expect(readLogbook(root, '1').unreadable).toBeUndefined();
	});
});

describe('buildsIn', () => {
	const go = (minute: number) =>
		decision(minute, {
			kind: 'buildStarted',
			by: 'go',
			branch: 'factory/1-one-escape',
			workflow: null
		});

	it('folds a read Logbook into its Builds, in the order they began, each with how it ended and its cost', () => {
		const book = fileLogbook(root);
		book.write(go(0));
		record(ledgerPath(root), session(4, {}));
		book.write(decision(5, { kind: 'handed', to: 'human', why: 'its check failed' }));
		book.write(go(20));
		record(ledgerPath(root), session(24, { session: 'session-2', costUsd: 1 }));
		const read = readLogbook(root, '1');
		expect(buildsIn(read, null).map((b) => [b.kind, b.state, b.reason, b.costUsd])).toEqual([
			['build', 'handedBack', 'its check failed', 3],
			['build', 'failed', expect.stringContaining('without an outcome'), 1]
		]);
		// a live process holds the Feature, so its last Build is Building and has not ended
		const live = buildsIn(read, { kind: 'build', startedAt: at(20) });
		expect(live.map((b) => b.state)).toEqual(['handedBack', 'building']);
	});

	it('gives no Build for a Feature with nothing recorded', () => {
		const read = readLogbook(root, '1');
		expect(read.record).toBeUndefined();
		expect(buildsIn(read, null)).toEqual([]);
	});
});

describe('readLogbook: where a Build ended', () => {
	const call = (id: string, name: string, input: object, out: string, isError = false) =>
		[
			{ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } },
			{
				type: 'user',
				message: {
					content: [
						{
							type: 'tool_result',
							tool_use_id: id,
							content: out,
							...(isError ? { is_error: true } : {})
						}
					]
				}
			}
		] as const;
	const words = (text: string) => ({
		type: 'assistant',
		message: { content: [{ type: 'text', text }] }
	});
	const transcript = (id: string, lines: readonly unknown[]) => {
		mkdirSync(join(root, '.factory', 'logs'), { recursive: true });
		writeFileSync(
			join(root, '.factory', 'logs', `${id}.jsonl`),
			lines.map((l) => JSON.stringify(l)).join('\n')
		);
	};
	const factoryJson = () => {
		mkdirSync(root, { recursive: true });
		writeFileSync(
			join(root, 'factory.json'),
			JSON.stringify({
				tracker: { type: 'github', repo: 'o/app' },
				codeHost: { type: 'github', repo: 'o/app' },
				check: 'npm run check',
				allowedCommands: ['npm run check']
			})
		);
	};
	// a Build that Failed in a fix round whose Session is `id`
	const failedIn = (id: string) => {
		const book = fileLogbook(root);
		book.write(
			decision(0, { kind: 'buildStarted', by: 'go', branch: 'factory/1-one', workflow: null })
		);
		record(ledgerPath(root), session(6, { step: 'fix', session: id, outcome: 'round 3' }));
		book.write(
			decision(7, {
				kind: 'fault',
				place: 'in a fix round',
				why: 'the check stayed red after 3 fix rounds',
				passing: false,
				session: id
			})
		);
	};
	const endEntryOf = (book: ReturnType<typeof readLogbook>) =>
		book.items.flatMap((i) =>
			i.kind === 'decision' && i.entry.kind === 'fault' ? [i.entry] : []
		)[0];

	it("gives the decision that ended a Failed Build the Session it ended in and that Session's last unrecovered failure", () => {
		factoryJson();
		failedIn('fix-1');
		transcript('fix-1', [
			words('Reading'),
			...call('a', 'Read', { file_path: 'src/a.ts' }, 'File does not exist.', true),
			words('Reading again'),
			...call('b', 'Read', { file_path: 'src/a.ts' }, 'const a = 1;'),
			words('Checking'),
			...call('c', 'Bash', { command: 'npm run check' }, 'Exit code 1', true)
		]);

		const book = readLogbook(root, '1');
		const ended = endEntryOf(book);

		expect(ended).toBeDefined();
		expect(book.ends?.size).toBe(1);
		expect(ended === undefined ? undefined : book.ends?.get(ended)).toEqual({
			session: 'fix-1',
			step: 'fix',
			call: { kind: 'call', n: 3, class: 'check red' }
		});
	});

	it("reads a command as the check by the repo's factory.json, and as any other command without one", () => {
		failedIn('fix-1');
		transcript('fix-1', [
			words('Checking'),
			...call('c', 'Bash', { command: 'npm run check' }, 'Exit code 1', true)
		]);
		const without = readLogbook(root, '1');
		const ended = endEntryOf(without);
		expect(ended === undefined ? undefined : without.ends?.get(ended)?.call).toEqual({
			kind: 'call',
			n: 1,
			class: 'command failed'
		});

		factoryJson();
		const withConfig = readLogbook(root, '1');
		expect([...(withConfig.ends?.values() ?? [])].map((e) => e.call)).toEqual([
			{ kind: 'call', n: 1, class: 'check red' }
		]);
	});

	it('says there is no Tool call, and why, for a Session with no Transcript here or none that failed without recovering', () => {
		failedIn('fix-1');
		expect(readLogbook(root, '1').ends?.values().next().value).toEqual({
			session: 'fix-1',
			step: 'fix',
			call: { kind: 'none', why: 'transcript' }
		});

		transcript('fix-1', [words('Reading'), ...call('a', 'Read', { file_path: 'src/a.ts' }, 'x')]);
		expect(readLogbook(root, '1').ends?.values().next().value).toEqual({
			session: 'fix-1',
			step: 'fix',
			call: { kind: 'none', why: 'failure' }
		});
	});

	it('reads a Transcript again when it changed, and not otherwise', () => {
		failedIn('fix-1');
		transcript('fix-1', [words('Reading'), ...call('a', 'Read', { file_path: 'src/a.ts' }, 'x')]);
		expect(readLogbook(root, '1').ends?.values().next().value?.call).toEqual({
			kind: 'none',
			why: 'failure'
		});

		// a Session the fix round resumed, its Transcript grown by a failure in its last Passage
		transcript('fix-1', [
			words('Reading'),
			...call('a', 'Read', { file_path: 'src/a.ts' }, 'x'),
			words('Making'),
			...call('b', 'Bash', { command: 'make' }, 'Exit code 2', true)
		]);
		expect(readLogbook(root, '1').ends?.values().next().value?.call).toEqual({
			kind: 'call',
			n: 2,
			class: 'command failed'
		});
	});

	it('gives a Build handed back the Session its hand-back names', () => {
		const book = fileLogbook(root);
		book.write(
			decision(0, { kind: 'buildStarted', by: 'go', branch: 'factory/1-one', workflow: null })
		);
		book.write(
			decision(4, {
				kind: 'handed',
				to: 'human',
				why: 'its Review still asks for changes',
				session: 'rev-1'
			})
		);
		transcript('rev-1', [words('Reviewing')]);

		const read = readLogbook(root, '1');

		expect([...(read.ends?.values() ?? [])]).toEqual([
			{ session: 'rev-1', call: { kind: 'none', why: 'failure' } }
		]);
	});

	it('gives nothing for a Build no entry ended, one that opened its draft, or one whose entries name no Session', () => {
		const book = fileLogbook(root);
		book.write(
			decision(0, { kind: 'buildStarted', by: 'go', branch: 'factory/1-one', workflow: null })
		);
		book.write(
			decision(5, { kind: 'fault', place: 'in setup', why: 'out of disk', passing: false })
		);
		book.write(
			decision(10, { kind: 'buildStarted', by: 'go', branch: 'factory/1-one', workflow: null })
		);
		book.write(
			decision(20, { kind: 'pullOpened', url: 'https://github.com/o/app/pull/9', created: true })
		);
		// a Build in flight: nothing has ended it
		book.write(
			decision(30, {
				kind: 'buildStarted',
				by: 'feedback',
				branch: 'factory/1-one',
				workflow: null
			})
		);
		book.write(
			decision(31, { kind: 'checkRed', report: 'red', round: 1, rounds: 3, session: 'live-1' })
		);

		expect(readLogbook(root, '1').ends).toBeUndefined();
	});

	it('writes nothing to the Logbook or the ledger', () => {
		failedIn('fix-1');
		transcript('fix-1', [words('Reading')]);
		const files = [logbookPath(root, '1'), ledgerPath(root)];
		const before = files.map((f) => readFileSync(f, 'utf8'));

		readLogbook(root, '1');

		expect(files.map((f) => readFileSync(f, 'utf8'))).toEqual(before);
	});
});

describe('readLogbook, a Review of axes', () => {
	const axisSession = (minute: number, axis: ReviewAxis, id: string, over: Partial<Entry> = {}) =>
		record(
			ledgerPath(root),
			session(minute, {
				ticket: null,
				step: 'review',
				session: id,
				outcome: 'approve',
				axis,
				...over
			})
		);
	const verdict = (
		minute: number,
		axis: ReviewAxis,
		id: string,
		over: Partial<Extract<Decision, { kind: 'review' }>> = {}
	) =>
		fileLogbook(root).write(
			decision(minute, {
				kind: 'review',
				axis,
				verdict: 'approve',
				summary: 'Reads well.',
				issues: [],
				session: id,
				...over
			})
		);

	it('reads the Sessions and verdicts of two axes as one Review, in the order Standards, Spec', () => {
		// the axes ran at the same time, so Spec's Session ended first
		axisSession(3, 'spec', 'sp');
		axisSession(4, 'standards', 'st', { outcome: 'changes' });
		verdict(3, 'spec', 'sp');
		verdict(4, 'standards', 'st', {
			verdict: 'changes',
			issues: [{ file: 'src/a.ts', problem: 'two jobs', fix: 'agent', axis: 'standards' }]
		});
		const view = readLogbook(root, '1');
		expect(view.items.map(line)).toEqual(['review standards changes [st], spec approve [sp]']);
		const [item] = view.items;
		if (item?.kind !== 'review') throw new Error('no Review');
		expect(item.review.at).toBe(at(4));
		expect(item.review.axes.map((a) => a.sessions.map((s) => [s.id, s.axis]))).toEqual([
			[['st', 'standards']],
			[['sp', 'spec']]
		]);
	});

	it('reads a Review that ran again after a Review round as a pass of its own', () => {
		const pass = (minute: number, tag: string) => {
			axisSession(minute, 'standards', `st-${tag}`);
			axisSession(minute, 'spec', `sp-${tag}`);
			verdict(minute, 'standards', `st-${tag}`);
			verdict(minute, 'spec', `sp-${tag}`);
		};
		pass(1, 'a');
		record(
			ledgerPath(root),
			session(4, { ticket: null, step: 'reviewRound', session: 'rr', outcome: 'fixed' })
		);
		pass(6, 'b');
		expect(readLogbook(root, '1').items.map(line)).toEqual([
			'review standards approve [st-a], spec approve [sp-a]',
			'session reviewRound rr',
			'review standards approve [st-b], spec approve [sp-b]'
		]);
	});

	it('keeps an axis retried after a passing fault in its Review, the try that failed first', () => {
		axisSession(1, 'standards', 'st-1', {
			outcome: 'failed: overloaded',
			failure: 'passing',
			costUsd: 0.5
		});
		axisSession(2, 'standards', 'st-2');
		axisSession(2, 'spec', 'sp');
		verdict(2, 'standards', 'st-2');
		verdict(2, 'spec', 'sp');
		expect(readLogbook(root, '1').items.map(line)).toEqual([
			'review standards approve [st-1 st-2], spec approve [sp]'
		]);
	});

	it('shows an axis that ran no Session as skipped, in the Review its Spec Session is in', () => {
		fileLogbook(root).write(decision(1, { kind: 'reviewSkipped', axis: 'standards' }));
		axisSession(3, 'spec', 'sp');
		verdict(3, 'spec', 'sp');
		expect(readLogbook(root, '1').items.map(line)).toEqual([
			'review standards skipped [], spec approve [sp]'
		]);
	});

	it('starts a new Review after an axis that was paused, which logged no verdict', () => {
		axisSession(1, 'standards', 'st-1', { outcome: 'paused: the day is over' });
		axisSession(1, 'spec', 'sp-1', { outcome: 'paused: the day is over' });
		axisSession(5, 'standards', 'st-2');
		axisSession(5, 'spec', 'sp-2');
		verdict(5, 'standards', 'st-2');
		verdict(5, 'spec', 'sp-2');
		expect(readLogbook(root, '1').items.map(line)).toEqual([
			'review standards none [st-1], spec none [sp-1]',
			'review standards approve [st-2], spec approve [sp-2]'
		]);
	});

	it('leaves a Review from before the axes as the Session and the decision it was', () => {
		record(
			ledgerPath(root),
			session(4, { ticket: null, step: 'review', session: 'old', outcome: 'approve' })
		);
		fileLogbook(root).write(
			decision(4, {
				kind: 'review',
				verdict: 'approve',
				summary: 'Reads well.',
				issues: [],
				session: 'old'
			})
		);
		expect(readLogbook(root, '1').items.map(line)).toEqual(['session review old', 'review']);
	});

	it('counts every axis Session in sessionsOfItems', () => {
		axisSession(3, 'standards', 'st');
		axisSession(3, 'spec', 'sp');
		verdict(3, 'standards', 'st');
		verdict(3, 'spec', 'sp');
		expect(sessionsOfItems(readLogbook(root, '1').items).map((s) => s.id)).toEqual(['st', 'sp']);
	});
});

describe('listLogbooks', () => {
	it('lists every Feature with a Logbook file or ledger lines, the one touched last first', () => {
		const book = fileLogbook(root);
		book.write(decision(0, { kind: 'paused', why: 'the day is over' }));
		record(ledgerPath(root), session(5, { costUsd: 2 }));
		record(ledgerPath(root), session(3, { feature: '7', session: 'session-7' }));
		book.write({ ...decision(9, { kind: 'madeBySource', source: 'sentry' }), feature: 'a/b' });
		expect(listLogbooks(root)).toEqual([
			{ feature: 'a/b', lastAt: at(9), sessions: 0, costUsd: 0, recorded: true },
			{ feature: '1', lastAt: at(5), sessions: 1, costUsd: 2, recorded: true },
			{ feature: '7', lastAt: at(3), sessions: 1, costUsd: 3, recorded: false }
		]);
	});

	it('lists nothing when nothing was recorded', () => {
		expect(listLogbooks(root)).toEqual([]);
	});

	it('lists no Feature for a Retro or a Survey, which work on none', () => {
		const none = { feature: '', ticket: null, branch: '', outcome: 'proposed' };
		record(ledgerPath(root), session(4, { ...none, step: 'retro' }));
		record(ledgerPath(root), session(5, { ...none, step: 'survey' }));
		expect(listLogbooks(root)).toEqual([]);
	});
});

describe('featureTotals', () => {
	it("adds up each Feature's dollars and the time its Sessions ran, and leaves a Retro out", () => {
		record(ledgerPath(root), session(1, { costUsd: 1.5, durationMs: 60_000 }));
		record(ledgerPath(root), session(2, { costUsd: 2, durationMs: 120_000 }));
		// an older line, which says nothing of how long its Session ran
		record(ledgerPath(root), {
			at: at(3),
			repo: 'o/r',
			feature: '7',
			ticket: '2',
			branch: 'factory/7-seven',
			step: 'build',
			session: 'session-7',
			costUsd: 3,
			outcome: 'built'
		});
		const retro = { feature: '', ticket: null, branch: '', step: 'retro' as const };
		record(ledgerPath(root), session(4, { ...retro, outcome: 'proposed' }));
		const totals = featureTotals(root);
		expect(totals.get('1')).toEqual({ costUsd: 3.5, ms: 180_000 });
		// no line of Feature 7 gives a duration, so its time is not known
		expect(totals.get('7')).toEqual({ costUsd: 3, ms: null });
		expect([...totals.keys()]).toEqual(['1', '7']);
	});

	it('has none when nothing was recorded', () => {
		expect(featureTotals(root).size).toBe(0);
	});
});

describe('sessionSummary', () => {
	it("reads a Session's Transcript as its text and Tool calls, and nothing when it has none here", () => {
		record(ledgerPath(root), session(4, {}));
		const [item] = readLogbook(root, '1').items;
		if (item?.kind !== 'session') throw new Error('no Session');
		expect(sessionSummary(item.session)).toEqual([]);
		mkdirSync(join(root, '.factory', 'logs'), { recursive: true });
		const call = { type: 'tool_use', name: 'Bash', input: { command: 'npm test' } };
		const result = { type: 'tool_result', tool_use_id: 't', content: 'ok' };
		const lines = [
			{ type: 'assistant', message: { content: [{ type: 'text', text: 'Reading' }] } },
			{ type: 'assistant', message: { content: [call] } },
			{ type: 'user', message: { content: [result] } }
		];
		writeFileSync(item.session.transcript, lines.map((l) => JSON.stringify(l)).join('\n'));
		expect(sessionSummary(item.session)).toEqual([
			{ kind: 'text', text: 'Reading' },
			{ kind: 'tool', text: 'Bash: npm test' }
		]);
	});
});

describe('readSession', () => {
	const transcript = (id: string, lines: unknown[]) => {
		mkdirSync(join(root, '.factory', 'logs'), { recursive: true });
		writeFileSync(
			join(root, '.factory', 'logs', `${id}.jsonl`),
			lines.map((l) => JSON.stringify(l)).join('\n')
		);
	};
	const assistant = (...content: unknown[]) => ({ type: 'assistant', message: { content } });

	it('reads the Transcript in full, tool results included, with the ledger lines of the Session', () => {
		transcript('session-1', [
			assistant({ type: 'tool_use', name: 'Bash', input: { command: 'npm test' } }),
			{
				type: 'user',
				message: { content: [{ type: 'tool_result', tool_use_id: 't', content: 'ok' }] }
			}
		]);
		record(ledgerPath(root), session(4, {}));
		record(ledgerPath(root), session(6, { step: 'fix', outcome: 'round 1' }));
		record(ledgerPath(root), session(8, { session: 'session-2' }));
		const read = readSession(root, 'session-1');
		expect(read?.lines).toEqual([
			{ kind: 'tool', text: 'Bash: npm test' },
			{ kind: 'result', text: 'ok' }
		]);
		expect(read?.runs.map((r) => [r.feature, r.kind, r.outcome])).toEqual([
			['1', 'build', 'built'],
			['1', 'fix', 'round 1']
		]);
	});

	it('has no runs for a Session the ledger does not know, and none at all without a Transcript', () => {
		transcript('session-1', [assistant({ type: 'text', text: 'hi' })]);
		expect(readSession(root, 'session-1')?.runs).toEqual([]);
		record(ledgerPath(root), session(4, { session: 'session-3' }));
		expect(readSession(root, 'session-3')).toBeNull();
	});

	it('opens only a file named by a Session id', () => {
		expect(['a', 'A-1_b', 'a'.repeat(128)].map(isSessionId)).toEqual([true, true, true]);
		for (const id of ['', '..', 'a/b', 'a.b', '../logs/x', 'a b', 'a\n', 'a'.repeat(129)])
			expect([id, isSessionId(id)]).toEqual([id, false]);
		expect(readSession(root, '../runs')).toBeNull();
	});
});
