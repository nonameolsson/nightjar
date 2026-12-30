// Where a Session sits, from hand-made Builds, ledger lines, a Logbook and a Transcript: which Build it belongs to, its try, its model and its commit, and nothing where no file says.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { defined } from './fakes/defined.js';
import { readBuilds, type Build } from './builds.js';
import { fileSpend, ledgerPath, readEntries, record } from './ledger.js';
import { readSession, type SessionView } from './logbook-reader.js';
import { fileLogbook, type Decision, type LogbookEntry } from './logbook.js';
import { sessionWhere, type WhereInput } from './session-where.js';
import type { Entry } from './spend.js';
import { readFactory } from './status-reader.js';
import type { Building } from './status-shape.js';
import { buildOfSession, readStatus, StatusFile, statusPath } from './status.js';

const t = (minute: number) => new Date(Date.UTC(2026, 9, 30, 9, minute)).toISOString();

const build = (nth: number, minute: number, over: Partial<Build> = {}): Build => ({
	feature: '261',
	title: null,
	kind: 'build',
	state: 'draftOpened',
	nth,
	startedAt: t(minute),
	durationMs: null,
	costUsd: 0,
	base: 'main',
	branch: 'factory/261-logbook',
	lastStep: null,
	reason: null,
	pullUrl: null,
	lastActivityAt: null,
	sessionUsd: null,
	capUsd: null,
	...over
});

const line = (minute: number, over: Partial<Entry> = {}): Entry => ({
	at: t(minute),
	repo: 'o/app',
	feature: '261',
	ticket: '266',
	branch: 'factory/261-logbook',
	step: 'build',
	session: 'sess-1',
	costUsd: 1,
	outcome: 'built',
	...over
});

// the ledger's line as the page's reader joins it
const run = (entry: Entry, models?: string[]): SessionView['runs'][number] => ({
	id: entry.session,
	at: entry.at,
	kind: entry.step,
	ticket: entry.ticket,
	outcome: entry.outcome,
	costUsd: entry.costUsd,
	transcript: '',
	feature: entry.feature,
	...(entry.failure === undefined ? {} : { failure: entry.failure }),
	...(models === undefined ? {} : { models })
});

const viewOf = (entries: Entry[], transcript: unknown[] = []): SessionView => ({
	id: 'sess-1',
	runs: entries.filter((e) => e.session === 'sess-1').map((e) => run(e)),
	lines: [],
	transcript: transcript.map((l) => JSON.stringify(l))
});

const where = (over: Partial<WhereInput> & { entries?: Entry[] } = {}) => {
	const entries = over.entries ?? [line(5)];
	return sessionWhere({
		session: viewOf(entries),
		entries,
		builds: () => [build(1, 0)],
		book: () => [],
		slot: null,
		repo: 'o/app',
		home: true,
		...over
	});
};

const slot = (over: Partial<Building> = {}): Building => ({
	kind: 'building',
	feature: '261',
	ticket: '266',
	step: 'build',
	round: null,
	rounds: null,
	session: 'sess-1',
	startedAt: t(10),
	...over
});

// The page reads a Session's place as the Fleet reads Builds: from the files a run writes to .factory/. This is that read, as the route makes it.
describe('where a Session sits, read from the files of a repo', () => {
	let root: string;
	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), 'nightjar-where-'));
	});
	afterEach(() => {
		rmSync(root, { recursive: true, force: true });
	});

	const now = new Date(Date.UTC(2026, 9, 30, 12, 0));
	const note = (minute: number, entry: Decision, ticket?: string) =>
		fileLogbook(root).write({
			at: t(minute),
			feature: '261',
			...(ticket === undefined ? {} : { ticket }),
			...entry
		});
	const started = (minute: number, branch = 'factory/261-logbook') =>
		note(minute, { kind: 'buildStarted', by: 'go', branch, base: 'main', workflow: null });
	const transcript = (id: string, lines: unknown[]) => {
		mkdirSync(join(root, '.factory', 'logs'), { recursive: true });
		writeFileSync(
			join(root, '.factory', 'logs', `${id}.jsonl`),
			lines.map((l) => JSON.stringify(l)).join('\n')
		);
	};
	const logged = (minute: number, over: Partial<Entry> = {}) =>
		record(ledgerPath(root), line(minute, over));

	// what the route does for a Session
	const read = (id: string, running = false) => {
		const session = readSession(root, id);
		if (session === null) throw new Error(`no Transcript for ${id}`);
		const slot = running ? (buildOfSession(readStatus(statusPath(root)), id) ?? null) : null;
		return sessionWhere({
			session,
			entries: readEntries(ledgerPath(root)),
			builds: () => readBuilds(root, readFactory(root, { now: () => now, alive: () => true }), {}),
			book: (feature) => fileLogbook(root).read(feature) ?? [],
			slot,
			repo: 'o/app',
			home: true
		});
	};

	it('finds the Build, its branches, its commit, its pull request and the model of an ended Session', () => {
		transcript('sess-1', [{ type: 'system', subtype: 'init', model: 'claude-sonnet-5-5' }]);
		started(0);
		note(3, { kind: 'ticketBuilt', commit: 'abcdef0123' }, '266');
		note(4, { kind: 'pullOpened', url: 'https://example.test/pull/9', created: true });
		logged(5);
		expect(read('sess-1')).toMatchObject({
			feature: '261',
			build: 1,
			building: false,
			base: 'main',
			branch: 'factory/261-logbook',
			commit: 'abcdef0123',
			pullUrl: 'https://example.test/pull/9',
			model: 'claude-sonnet-5-5',
			attempt: null
		});
		// what the Code host says of the draft is the page's live read, never the Logbook's
		expect(read('sess-1')).not.toHaveProperty('pullFacts');
	});

	it('names the effort of the latest ledger line, and says an older line has none', () => {
		transcript('sess-1', [{ type: 'assistant', message: { content: [] } }]);
		started(0);
		logged(5, { effort: 'low' });
		logged(9, { step: 'fix', effort: 'high' });
		expect(read('sess-1').effort).toEqual({ value: 'high' });
		transcript('sess-2', [{ type: 'assistant', message: { content: [] } }]);
		logged(10, { session: 'sess-2' });
		expect(read('sess-2').effort).toEqual({ value: null });
	});

	it('names the login of the Login pool a running Session is on, and none once it has ended', () => {
		expect(where({ slot: slot({ login: 'home' }) }).login).toBe('home');
		expect(where({ slot: slot() }).login).toBeNull();
		expect(where({ entries: [line(5, { login: 'work' })] }).login).toBeNull();
	});

	it('counts Builds in the order they began, as the Logbook page numbers them', () => {
		transcript('sess-0', [{ type: 'assistant', message: { content: [] } }]);
		transcript('sess-1', [{ type: 'assistant', message: { content: [] } }]);
		started(0, 'factory/261-first');
		started(20, 'factory/261-second');
		logged(10, { session: 'sess-0' });
		logged(25);
		expect(read('sess-0')).toMatchObject({ build: 1, branch: 'factory/261-first' });
		expect(read('sess-1')).toMatchObject({ build: 2, branch: 'factory/261-second' });
	});

	it('puts a running Session in the Build in flight, and names its work from its Slot', () => {
		transcript('sess-1', [{ type: 'system', subtype: 'init', model: 'claude-haiku-5-5' }]);
		started(0);
		new StatusFile({
			path: statusPath(root),
			spend: fileSpend(ledgerPath(root)),
			now: () => now,
			pid: 42,
			dailyUsd: 20
		}).doing({
			kind: 'building',
			feature: '261',
			ticket: '266',
			step: 'fix',
			round: 1,
			rounds: 3,
			session: 'sess-1',
			startedAt: t(30)
		});
		expect(read('sess-1', true)).toMatchObject({
			feature: '261',
			build: 1,
			building: true,
			branch: 'factory/261-logbook',
			model: 'claude-haiku-5-5',
			// a Session with no ledger line yet has no effort to say
			effort: null,
			running: { feature: '261', ticket: '266', kind: 'fix' }
		});
	});

	it('leaves out the Build for a Feature that has no Logbook, though the ledger has its line', () => {
		transcript('sess-1', [{ type: 'assistant', message: { content: [] } }]);
		logged(5);
		expect(read('sess-1')).toMatchObject({ feature: '261', build: null, base: null, branch: null });
	});
});

describe('where a Session sits', () => {
	it('belongs to the latest Build that had begun when its ledger line was written, and takes that Build’s base, branch and pull request', () => {
		const found = where({
			entries: [line(25)],
			builds: () => [
				build(1, 0, { pullUrl: 'https://example.test/pull/1' }),
				build(2, 20, {
					base: 'develop',
					branch: 'factory/261-b',
					pullUrl: 'https://example.test/pull/2'
				}),
				build(3, 40)
			]
		});
		expect(found).toMatchObject({
			feature: '261',
			repo: 'o/app',
			home: true,
			build: 2,
			building: false,
			base: 'develop',
			branch: 'factory/261-b',
			pullUrl: 'https://example.test/pull/2'
		});
	});

	it('belongs to the Build in flight while it runs, and says what it is from the Slot when the ledger has no line for it', () => {
		const found = where({
			entries: [],
			builds: () => [build(1, 0), build(2, 20, { state: 'building', pullUrl: null })],
			slot: slot()
		});
		expect(found).toMatchObject({
			feature: '261',
			build: 2,
			building: true,
			running: { feature: '261', ticket: '266', kind: 'build' }
		});
	});

	it('says while it runs since when, when it last wrote and the person’s Stuck limit, and nothing once it ends', () => {
		expect(where({ entries: [], slot: slot(), readAt: t(13) }).alive).toEqual({
			startedAt: t(10),
			wroteAt: null,
			stuckMs: 600_000,
			readAt: t(13)
		});
		expect(
			where({ entries: [], slot: slot(), wroteAt: t(12), stuckMs: 300_000, readAt: t(13) }).alive
		).toEqual({
			startedAt: t(10),
			wroteAt: t(12),
			stuckMs: 300_000,
			readAt: t(13)
		});
		expect(where({ wroteAt: t(12) }).alive).toBeNull();
	});

	it('says what its Build waits for before a command runs, and when it last ended such a wait', () => {
		const words = 'Waiting to run the check, 2 ahead';
		const wait = { run: 'check', on: 'turn', ahead: 2, since: t(11), words } as const;
		expect(where({ entries: [], slot: slot({ step: 'rerun', wait }) }).alive).toMatchObject({
			wait: words
		});
		const after = where({ entries: [], slot: slot({ step: 'rerun', waitedUntil: t(12) }) }).alive;
		expect(after).toMatchObject({ waitedUntil: t(12) });
		expect(after).not.toHaveProperty('wait');
	});

	it('names no kind for the setup or the flake re-run, which are no Session’s kind', () => {
		expect(where({ entries: [], slot: slot({ step: 'setup' }) }).running?.kind).toBeNull();
		expect(where({ entries: [], slot: slot({ step: 'rerun' }) }).running?.kind).toBeNull();
		expect(where({ entries: [], slot: slot({ step: 'quick' }) }).running?.kind).toBe('quick');
	});

	it('leaves out the Build and everything from it where the Logbook names none', () => {
		const found = where({ builds: () => [] });
		expect(found).toMatchObject({
			build: null,
			building: false,
			base: null,
			branch: null,
			commit: null,
			pullUrl: null,
			attempt: null,
			model: null
		});
	});

	it('leaves out a Build that began after the ledger line was written', () => {
		expect(where({ entries: [line(5)], builds: () => [build(1, 30)] }).build).toBeNull();
	});

	it('reads no Builds for a Retro, which works on no Feature', () => {
		const read = () => {
			throw new Error('a Retro reads no Builds');
		};
		const found = where({
			entries: [line(5, { step: 'retro', feature: '', ticket: null })],
			builds: read
		});
		expect(found.feature).toBeNull();
		expect(found.build).toBeNull();
	});

	describe('its try', () => {
		const retried = [
			line(5, { session: 'a', outcome: 'stopped', failure: 'passing' }),
			line(8, { session: 'b', outcome: 'stopped', failure: 'passing' }),
			line(11, { session: 'sess-1' })
		];

		it('counts the lines before it for the same work that failed with a passing fault', () => {
			expect(where({ entries: retried }).attempt).toBe(3);
			expect(
				sessionWhere({
					session: { ...viewOf(retried), runs: [run(defined(retried[1], 'line'))] },
					entries: retried,
					builds: () => [build(1, 0)],
					book: () => [],
					slot: null,
					repo: null,
					home: true
				}).attempt
			).toBe(2);
		});

		it('says the first try too when a retry followed it, and none for a first try that stood', () => {
			const first = [
				line(5, { failure: 'passing', outcome: 'stopped' }),
				line(8, { session: 'b' })
			];
			expect(where({ entries: first }).attempt).toBe(1);
			expect(where({ entries: [line(5)] }).attempt).toBeNull();
		});

		it('is not counted across different work: a failure that was not passing, another Ticket or another kind ends the run', () => {
			const lasting = [
				line(5, { session: 'a', failure: 'lasting', outcome: 'stopped' }),
				line(8, { session: 'sess-1' })
			];
			expect(where({ entries: lasting }).attempt).toBeNull();
			const other = [
				line(5, { session: 'a', ticket: '999', failure: 'passing', outcome: 'stopped' }),
				line(8, { session: 'sess-1' })
			];
			expect(where({ entries: other }).attempt).toBeNull();
			const kind = [
				line(5, { session: 'a', step: 'fix', failure: 'passing', outcome: 'stopped' }),
				line(8, { session: 'sess-1' })
			];
			expect(where({ entries: kind }).attempt).toBeNull();
		});

		it('is the Slot’s retry while it runs, and none for its first try', () => {
			const going = (attempt: number) =>
				where({ entries: [], slot: slot({ retry: { attempt, of: 3 } }) }).attempt;
			expect(going(2)).toBe(2);
			expect(going(1)).toBeNull();
		});
	});

	describe('its model', () => {
		const init = { type: 'system', subtype: 'init', model: 'claude-sonnet-5-5' };

		it('is the ledger line’s, every model it ran on', () => {
			const entries = [line(5)];
			const found = sessionWhere({
				session: {
					...viewOf(entries, [init]),
					runs: [run(line(5), ['claude-opus-5-5', 'claude-haiku-5-5'])]
				},
				entries,
				builds: () => [],
				book: () => [],
				slot: null,
				repo: null,
				home: false
			});
			expect(found.model).toBe('claude-opus-5-5, claude-haiku-5-5');
			expect(found.home).toBe(false);
		});

		it('is the Transcript’s latest start where the ledger has no line yet', () => {
			const session = viewOf(
				[],
				[
					{ type: 'system', subtype: 'init', model: 'claude-haiku-5-5' },
					{ type: 'assistant', message: { content: [] } },
					init
				]
			);
			expect(where({ session, entries: [], slot: slot() }).model).toBe('claude-sonnet-5-5');
		});

		it('is left out where neither says, and a half-written line is skipped', () => {
			const session = { ...viewOf([], [{ type: 'system', subtype: 'init' }]) };
			expect(where({ session, entries: [] }).model).toBeNull();
			const broken: SessionView = { ...session, transcript: ['{"type":"system","subtype":"init"'] };
			expect(where({ session: broken, entries: [] }).model).toBeNull();
		});
	});

	describe('its commit', () => {
		const built = (minute: number, commit: string, ticket = '266'): LogbookEntry => ({
			at: t(minute),
			feature: '261',
			ticket,
			kind: 'ticketBuilt',
			commit
		});

		it('is the one its Ticket built in its own Build’s stretch of the Logbook', () => {
			const book = [
				built(3, 'aaaaaaa1'),
				built(7, 'bbbbbbb2', '999'),
				built(12, 'ccccccc3'),
				built(26, 'ddddddd4')
			];
			const builds = () => [build(1, 0), build(2, 20)];
			expect(where({ entries: [line(15)], builds, book: () => book }).commit).toBe('ccccccc3');
			expect(where({ entries: [line(30)], builds, book: () => book }).commit).toBe('ddddddd4');
		});

		it('is left out for a Session of no Ticket, and where the Logbook has no commit for the Ticket', () => {
			const book = [built(3, 'aaaaaaa1')];
			expect(where({ entries: [line(5, { ticket: null })], book: () => book }).commit).toBeNull();
			expect(where({ entries: [line(5, { ticket: '5' })], book: () => book }).commit).toBeNull();
		});
	});
});
