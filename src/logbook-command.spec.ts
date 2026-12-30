// `nightjar logbook` through runNightjar, over mock .factory/ files in a git checkout: no Tracker, no login.
import { spawnSync } from 'node:child_process';
import {
	appendFileSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { USAGE } from './args.js';
import { ledgerPath, record } from './ledger.js';
import { fileLogbook, type Decision, type Place } from './logbook.js';
import { runNightjar } from './main.js';
import { copyCommand } from './session-copy.js';
import type { Entry } from './spend.js';
import { folderFor, worktreesFor } from './worktree.js';
import { statusFile } from './fakes/status.js';
import type { Building } from './status-shape.js';

let dir: string;
let out: string[];
let err: string[];
beforeEach(() => {
	dir = realpathSync(mkdtempSync(join(tmpdir(), 'nightjar-logbook-command-')));
	spawnSync('git', ['init', '-q'], { cwd: dir });
	out = [];
	err = [];
	vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
	vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void err.push(a.join(' ')));
});
afterEach(() => {
	vi.restoreAllMocks();
	rmSync(dir, { recursive: true, force: true });
});

// no login, no PATH beyond git's: the command reads .factory/ alone
const host = (cwd: string) => ({
	os: { platform: 'linux' as const, kernel: '' },
	env: { PATH: process.env.PATH },
	cwd
});

const at = (minute: number) => new Date(2026, 9, 30, 9, minute).toISOString();

const ran = (minute: number, over: Partial<Entry>): Entry => ({
	at: at(minute),
	repo: 'o/app',
	feature: '1',
	ticket: '2',
	branch: 'factory/1-one',
	step: 'build',
	session: 'session-1',
	costUsd: 3,
	outcome: 'built',
	durationMs: 62_000,
	...over
});

const decided = (minute: number, entry: Decision & Place) =>
	fileLogbook(dir).write({ at: at(minute), feature: '1', ...entry });

const transcript = (id: string, lines: unknown[]) => {
	mkdirSync(join(dir, '.factory', 'logs'), { recursive: true });
	writeFileSync(
		join(dir, '.factory', 'logs', `${id}.jsonl`),
		lines.map((l) => JSON.stringify(l)).join('\n')
	);
};

const assistant = (...content: unknown[]) => ({ type: 'assistant', message: { content } });
const results = (...content: unknown[]) => ({ type: 'user', message: { content } });

// a line without its time, which shows in the machine's own zone
const STAMP = /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d {2}/gm;
const untimed = (text: string) => text.replace(STAMP, '<time>  ');

describe('nightjar logbook FEATURE', () => {
	it('is listed by nightjar --help', () => {
		expect(USAGE).toMatch(/nightjar logbook FEATURE/);
		expect(USAGE).toMatch(/nightjar logbook --session ID \[--full\] \[--follow\]/);
	});

	it("prints the Logbook in order, with each Session's Transcript path", async () => {
		decided(0, { kind: 'buildStarted', by: 'go', branch: 'factory/1-one', workflow: null });
		decided(0, { kind: 'ticketStarted', ticket: '2' });
		record(ledgerPath(dir), ran(4, {}));
		decided(4, {
			kind: 'checkRed',
			report: 'lint: 1 problem\nsrc/a.ts:3 unused',
			round: 1,
			rounds: 3,
			ticket: '2',
			session: 'session-1'
		});
		record(ledgerPath(dir), ran(6, { step: 'fix', outcome: 'round 1', costUsd: 1 }));
		decided(7, { kind: 'ticketBuilt', commit: 'abc1234', ticket: '2' });
		record(
			ledgerPath(dir),
			ran(9, { ticket: null, step: 'review', session: 'session-2', outcome: 'approve' })
		);
		// another Feature's Session is not this one's
		record(ledgerPath(dir), ran(10, { feature: '9', session: 'session-9' }));
		const sub = join(dir, 'packages', 'app');
		mkdirSync(sub, { recursive: true });

		const code = await runNightjar(['logbook', '#1'], host(sub));

		expect(code).toBe(0);
		expect(err).toEqual([]);
		expect(untimed(out.join('\n')).split('\n')).toEqual([
			'Logbook of #1: 3 Sessions, $7.00',
			'<time>  Build started by the Go on factory/1-one',
			'<time>  Ticket #2: Ticket started',
			'<time>  Session session-1: build, Ticket #2, built, $3.00, 1m 02s',
			`    transcript: ${join(dir, '.factory', 'logs', 'session-1.jsonl')}`,
			'<time>  Ticket #2: Check red, so fix round 1 of 3',
			'    Gate report:',
			'      lint: 1 problem',
			'      src/a.ts:3 unused',
			'<time>  Session session-1: fix round, Ticket #2, round 1, $1.00, 1m 02s',
			`    transcript: ${join(dir, '.factory', 'logs', 'session-1.jsonl')}`,
			'<time>  Ticket #2: Ticket built in commit abc1234',
			'<time>  Session session-2: Review, the whole Feature, approve, $3.00, 1m 02s',
			`    transcript: ${join(dir, '.factory', 'logs', 'session-2.jsonl')}`
		]);
	});

	it('prints each check as one line, with its Ticket, how it ended and how long it took', async () => {
		const place = { ticket: '2', session: 'session-1' };
		decided(4, { kind: 'check', run: 'work', end: 'red', durationMs: 401_000, ...place });
		decided(9, { kind: 'check', run: 'flakeRerun', end: 'green', durationMs: 395_000, ...place });
		decided(20, { kind: 'check', run: 'work', end: 'green', durationMs: 390_000 });

		expect(await runNightjar(['logbook', '1'], host(dir))).toBe(0);

		expect(untimed(out.join('\n')).split('\n').slice(1)).toEqual([
			'<time>  Ticket #2: Check: red, took 6m 41s',
			'<time>  Ticket #2: Flake re-run: green, took 6m 35s',
			'<time>  Check: green, took 6m 30s'
		]);
	});

	it('says how long a check waited for its Turn, and nothing for one that started at once', async () => {
		const check = { kind: 'check', run: 'work', end: 'green', durationMs: 390_000 } as const;
		decided(4, { ...check, waitedMs: 420_000 });
		decided(20, { ...check, waitedMs: 0 });

		expect(await runNightjar(['logbook', '1'], host(dir))).toBe(0);

		expect(untimed(out.join('\n')).split('\n').slice(1)).toEqual([
			'<time>  Check: green, took 6m 30s, after waiting 7m 00s for a Turn',
			'<time>  Check: green, took 6m 30s'
		]);
	});

	it("names a Ticket's title with its number where the start recorded one", async () => {
		decided(0, { kind: 'ticketStarted', ticket: '2', title: 'Retry a `failed` payment' });
		decided(1, { kind: 'ticketStarted', ticket: '3' });

		expect(await runNightjar(['logbook', '1'], host(dir))).toBe(0);

		expect(untimed(out.join('\n')).split('\n').slice(1)).toEqual([
			'<time>  Ticket #2: Ticket started: Retry a `failed` payment',
			'<time>  Ticket #3: Ticket started'
		]);
	});

	it("prints a Review of two axes as one Review with a line for each axis: its outcome and cost, its issues and its Sessions' Transcripts", async () => {
		const axis = (minute: number, which: 'standards' | 'spec', over: Partial<Entry>) =>
			record(
				ledgerPath(dir),
				ran(minute, { ticket: null, step: 'review', session: which, axis: which, ...over })
			);
		axis(9, 'spec', { outcome: 'approve', costUsd: 2 });
		axis(10, 'standards', { outcome: 'changes', costUsd: 1 });
		decided(9, {
			kind: 'review',
			axis: 'spec',
			verdict: 'approve',
			summary: 'Does what the Tickets ask.',
			issues: [],
			session: 'spec'
		});
		decided(10, {
			kind: 'review',
			axis: 'standards',
			verdict: 'changes',
			summary: 'Two jobs in one function.',
			issues: [{ file: 'src/a.ts', line: 3, problem: 'two jobs', fix: 'agent', axis: 'standards' }],
			session: 'standards'
		});

		expect(await runNightjar(['logbook', '1'], host(dir))).toBe(0);

		expect(untimed(out.join('\n')).split('\n')).toEqual([
			'Logbook of #1: 2 Sessions, $3.00',
			'<time>  Review asked for changes',
			'    Standards: 1 issue, $1.00',
			'      1 issue:',
			'        src/a.ts:3 two jobs',
			'      Session standards: changes, $1.00, 1m 02s',
			`        transcript: ${join(dir, '.factory', 'logs', 'standards.jsonl')}`,
			'    Spec: approved, $2.00',
			'      Session spec: approve, $2.00, 1m 02s',
			`        transcript: ${join(dir, '.factory', 'logs', 'spec.jsonl')}`
		]);
	});

	it('prints how the last Review’s issues came out, and what a Review also noticed, under its axis', async () => {
		const old = { file: 'a.ts', problem: 'twice', fix: 'agent' as const };
		decided(9, {
			kind: 'review',
			axis: 'spec',
			verdict: 'approve',
			summary: 'Fine.',
			issues: [],
			prior: [
				{ ...old, outcome: 'fixed' },
				{ ...old, problem: 'named', outcome: 'still there' }
			],
			advisory: [{ file: 'src/b.ts', line: 4, problem: 'a typo', fix: 'person' }],
			session: 'spec'
		});
		expect(await runNightjar(['logbook', '1'], host(dir))).toBe(0);
		const said = out.join('\n');
		expect(said).toContain("      last Review's issues: 1 fixed, 1 still there");
		// a person's too, with no mark that it is theirs to settle
		expect(said).toMatch(/ {6}also noticed:\n {8}src\/b\.ts:4 a typo$/m);
	});

	it('prints a skipped axis as skipped, under a Review the other axis approved', async () => {
		decided(8, { kind: 'reviewSkipped', axis: 'standards' });
		record(
			ledgerPath(dir),
			ran(9, { ticket: null, step: 'review', session: 'spec', axis: 'spec', outcome: 'approve' })
		);
		decided(9, {
			kind: 'review',
			axis: 'spec',
			verdict: 'approve',
			summary: 'Fine.',
			issues: [],
			session: 'spec'
		});
		expect(await runNightjar(['logbook', '1'], host(dir))).toBe(0);
		const lines = untimed(out.join('\n')).split('\n');
		expect(lines.slice(1, 4)).toEqual([
			'<time>  Review approved',
			'    Standards: skipped',
			'    Spec: approved, $3.00'
		]);
	});

	it('names the axis when it prints one Session of a Review', async () => {
		transcript('spec', [assistant({ type: 'text', text: 'Reading the Feature' })]);
		record(
			ledgerPath(dir),
			ran(9, { ticket: null, step: 'review', session: 'spec', axis: 'spec', outcome: 'approve' })
		);
		expect(await runNightjar(['logbook', '--session', 'spec'], host(dir))).toBe(0);
		expect(untimed(out.join('\n')).split('\n')[1]).toBe(
			'<time>  Feature #1: Review, Spec axis, the whole Feature, approve, $3.00, 1m 02s'
		);
	});

	it('prints a line under a Session for each tool call it had refused', async () => {
		record(ledgerPath(dir), ran(4, { refused: ['Bash: npm test -- src/a.spec.ts', 'Bash: date'] }));
		record(ledgerPath(dir), ran(6, { step: 'fix', session: 'session-2', outcome: 'round 1' }));
		expect(await runNightjar(['logbook', '1'], host(dir))).toBe(0);
		expect(untimed(out.join('\n')).split('\n').slice(2)).toEqual([
			'<time>  Session session-1: build, Ticket #2, built, $3.00, 1m 02s',
			`    transcript: ${join(dir, '.factory', 'logs', 'session-1.jsonl')}`,
			'    refused: Bash: npm test -- src/a.spec.ts',
			'    refused: Bash: date',
			'<time>  Session session-2: fix round, Ticket #2, round 1, $3.00, 1m 02s',
			`    transcript: ${join(dir, '.factory', 'logs', 'session-2.jsonl')}`
		]);
	});

	it('names the login of the Login pool each Session ran on, and nothing for a line without one', async () => {
		record(ledgerPath(dir), ran(4, { login: 'work' }));
		record(ledgerPath(dir), ran(6, { step: 'fix', outcome: 'round 1' }));
		expect(await runNightjar(['logbook', '1'], host(dir))).toBe(0);
		const said = untimed(out.join('\n')).split('\n');
		expect(said).toContain(
			'<time>  Session session-1: build, Ticket #2, built, $3.00, 1m 02s, login work'
		);
		expect(said).toContain(
			'<time>  Session session-1: fix round, Ticket #2, round 1, $3.00, 1m 02s'
		);
	});

	it('says a Feature built before the Logbook existed shows its Sessions only', async () => {
		record(ledgerPath(dir), ran(4, {}));
		expect(await runNightjar(['logbook', '1'], host(dir))).toBe(0);
		expect(out.join('\n')).toContain('did not record Nightjar');
		expect(out.join('\n')).toContain('Session session-1');
	});

	it('names Signals as factory.json does', async () => {
		writeFileSync(
			join(dir, 'factory.json'),
			JSON.stringify({
				tracker: { type: 'github', repo: 'o/app' },
				codeHost: { type: 'github', repo: 'o/app' },
				check: 'npm test',
				allowedCommands: ['npm test'],
				signals: { go: 'ship-it' }
			})
		);
		decided(0, { kind: 'signal', signal: 'go', on: false });
		expect(await runNightjar(['logbook', '1'], host(dir))).toBe(0);
		expect(out.join('\n')).toContain('Signal `ship-it` taken off');
	});

	it('prints a plain message and exits 1 for a Feature with nothing recorded', async () => {
		record(ledgerPath(dir), ran(4, {}));
		expect(await runNightjar(['logbook', '77'], host(dir))).toBe(1);
		expect(out).toEqual([]);
		expect(err.join('\n')).toContain('nothing recorded for Feature #77');
	});
});

describe('nightjar logbook FEATURE: where a Build ended', () => {
	const tool = (id: string, name: string, input: object) => ({
		type: 'tool_use',
		id,
		name,
		input
	});
	const said = (text: string) => assistant({ type: 'text', text });
	const back = (id: string, content: string, isError = false) =>
		results({
			type: 'tool_result',
			tool_use_id: id,
			content,
			...(isError ? { is_error: true } : {})
		});

	// a Failed Build whose fix round's Session `session` ran, and whose fault names it
	const failedIn = (session: string) => {
		writeFileSync(
			join(dir, 'factory.json'),
			JSON.stringify({
				tracker: { type: 'github', repo: 'o/app' },
				codeHost: { type: 'github', repo: 'o/app' },
				check: 'npm run check',
				allowedCommands: ['npm run check']
			})
		);
		decided(0, { kind: 'buildStarted', by: 'go', branch: 'factory/1-one', workflow: null });
		record(
			ledgerPath(dir),
			ran(6, { step: 'fix', session, outcome: 'round 3', costUsd: 1, durationMs: 62_000 })
		);
		decided(7, {
			kind: 'fault',
			place: 'in a fix round',
			why: 'the check stayed red after 3 fix rounds',
			passing: false,
			session
		});
	};
	const endedLine = (text: string) =>
		untimed(text)
			.split('\n')
			.find((l) => l.includes('Ended in'));

	it("prints, under the decision that ended a Failed Build, the Session that ended it and that Session's last unrecovered failure with its class", async () => {
		failedIn('fix-1');
		transcript('fix-1', [
			said('Looking'),
			assistant(tool('a', 'Read', { file_path: 'src/a.ts' })),
			back('a', 'File does not exist.', true),
			said('Reading again'),
			assistant(tool('b', 'Read', { file_path: 'src/a.ts' })),
			back('b', 'const a = 1;'),
			said('Checking'),
			assistant(tool('c', 'Bash', { command: 'npm run check' })),
			back('c', 'Exit code 1\nsrc/x.ts(3,7): error TS2322', true)
		]);

		const code = await runNightjar(['logbook', '1'], host(dir));

		expect(code).toBe(0);
		const lines = untimed(out.join('\n')).split('\n');
		const fault = lines.findIndex((l) => l.includes('the check stayed red after 3 fix rounds'));
		expect(fault).toBeGreaterThan(0);
		// the read of src/a.ts that failed was recovered by the one after it, so the check is the failure that ended it
		expect(lines[fault + 1]).toBe(
			'    Ended in Session fix-1, a fix round, at Tool call 3 (check red)'
		);
		expect(lines.filter((l) => l.includes('Ended in'))).toHaveLength(1);
	});

	it('names the Session alone and says why it has no Tool call: its Transcript is not on this machine, or it recovered from every failure', async () => {
		failedIn('gone-1');
		await runNightjar(['logbook', '1'], host(dir));
		expect(endedLine(out.join('\n'))).toBe(
			'    Ended in Session gone-1, a fix round; its Transcript is not on this machine'
		);

		out.length = 0;
		transcript('gone-1', [
			said('Looking'),
			assistant(tool('a', 'Read', { file_path: 'src/a.ts' })),
			back('a', 'File does not exist.', true),
			said('Reading again'),
			assistant(tool('b', 'Read', { file_path: 'src/a.ts' })),
			back('b', 'const a = 1;'),
			said('Done')
		]);
		await runNightjar(['logbook', '1'], host(dir));
		expect(endedLine(out.join('\n'))).toBe(
			'    Ended in Session gone-1, a fix round; none of its Tool calls failed without recovering'
		);
	});

	it('prints nothing of the kind for a Build no entry names a Session in, a Build that ended well, or one that is still going', async () => {
		decided(0, { kind: 'buildStarted', by: 'go', branch: 'factory/1-one', workflow: null });
		decided(5, {
			kind: 'fault',
			place: 'while building Ticket #2',
			why: 'out of budget',
			passing: false
		});
		decided(10, { kind: 'buildStarted', by: 'go', branch: 'factory/1-one', workflow: null });
		decided(20, { kind: 'pullOpened', url: 'https://github.com/o/app/pull/9', created: true });
		decided(30, { kind: 'buildStarted', by: 'feedback', branch: 'factory/1-one', workflow: null });

		const code = await runNightjar(['logbook', '1'], host(dir));

		expect(code).toBe(0);
		expect(out.join('\n')).not.toContain('Ended in');
	});

	it('writes nothing to the Logbook for it', async () => {
		failedIn('fix-1');
		transcript('fix-1', [
			said('Checking'),
			assistant(tool('c', 'Bash', { command: 'npm run check' })),
			back('c', 'Exit code 1', true)
		]);
		const file = join(dir, '.factory', 'logbook', '1.jsonl');
		const before = readFileSync(file, 'utf8');

		await runNightjar(['logbook', '1'], host(dir));

		expect(readFileSync(file, 'utf8')).toBe(before);
	});
});

describe('nightjar logbook --session ID', () => {
	const build = () => {
		transcript('session-1', [
			assistant({ type: 'text', text: 'Reading the code' }),
			assistant({ type: 'tool_use', name: 'Bash', input: { command: 'npm test' } }),
			results({ type: 'tool_result', tool_use_id: 't', content: 'all green' }),
			assistant({ type: 'tool_use', name: 'Edit', input: { file_path: 'src/x.ts' } })
		]);
		record(ledgerPath(dir), ran(4, {}));
	};

	it("prints the Session's summary: its text and a line per Tool call, with no tool result", async () => {
		build();
		expect(await runNightjar(['logbook', '--session', 'session-1'], host(dir))).toBe(0);
		expect(untimed(out.join('\n')).split('\n')).toEqual([
			'Session session-1',
			'<time>  Feature #1: build, Ticket #2, built, $3.00, 1m 02s',
			'',
			'Reading the code',
			'  Bash: npm test',
			'  Edit: src/x.ts'
		]);
	});

	it("indents a Helper's Moves under the Agent call that started them", async () => {
		transcript('session-1', [
			assistant({ type: 'tool_use', id: 'a1', name: 'Agent', input: { description: 'read log' } }),
			{
				type: 'assistant',
				parent_tool_use_id: 'a1',
				message: { content: [{ type: 'text', text: 'Reading the log' }] }
			}
		]);
		record(ledgerPath(dir), ran(4, {}));
		expect(await runNightjar(['logbook', '--session', 'session-1'], host(dir))).toBe(0);
		expect(untimed(out.join('\n')).split('\n').slice(3)).toEqual([
			'  Agent: read log',
			'    Reading the log'
		]);
	});

	it("ends a tool call the transcript's result line lists as refused with (refused), and the ledger's refused calls under its line", async () => {
		transcript('session-1', [
			assistant({ type: 'tool_use', id: 'a', name: 'Bash', input: { command: 'npm test' } }),
			assistant({ type: 'tool_use', id: 'b', name: 'Edit', input: { file_path: 'src/x.ts' } }),
			{ type: 'result', permission_denials: [{ tool_name: 'Bash', tool_use_id: 'a' }] }
		]);
		record(ledgerPath(dir), ran(4, { refused: ['Bash: npm test'] }));
		expect(await runNightjar(['logbook', '--session', 'session-1'], host(dir))).toBe(0);
		expect(untimed(out.join('\n')).split('\n')).toEqual([
			'Session session-1',
			'<time>  Feature #1: build, Ticket #2, built, $3.00, 1m 02s',
			'    refused: Bash: npm test',
			'',
			'  Bash: npm test (refused)',
			'  Edit: src/x.ts'
		]);
	});

	it('names no Feature for a Retro, which works on none', async () => {
		transcript('retro-1', [assistant({ type: 'text', text: 'Reading the failures' })]);
		const retro = { feature: '', ticket: null, branch: '', step: 'retro' as const };
		record(ledgerPath(dir), ran(4, { ...retro, session: 'retro-1', outcome: 'proposed' }));
		expect(await runNightjar(['logbook', '--session', 'retro-1'], host(dir))).toBe(0);
		expect(untimed(out.join('\n')).split('\n')).toEqual([
			'Session retro-1',
			'<time>  Retro, proposed, $3.00, 1m 02s',
			'',
			'Reading the failures'
		]);
	});

	it('names no Feature for a Survey, which works on none', async () => {
		transcript('survey-1', [assistant({ type: 'text', text: 'Reading the measures' })]);
		const survey = { feature: '', ticket: null, branch: '', step: 'survey' as const };
		record(ledgerPath(dir), ran(4, { ...survey, session: 'survey-1', outcome: 'proposed' }));
		expect(await runNightjar(['logbook', '--session', 'survey-1'], host(dir))).toBe(0);
		expect(untimed(out.join('\n')).split('\n')).toEqual([
			'Session survey-1',
			'<time>  Survey, proposed, $3.00, 1m 02s',
			'',
			'Reading the measures'
		]);
	});

	it('adds each tool result with --full', async () => {
		build();
		expect(await runNightjar(['logbook', '--session', 'session-1', '--full'], host(dir))).toBe(0);
		const said = out.join('\n');
		expect(said).toContain('  Bash: npm test\n  Result:\n    all green\n  Edit: src/x.ts');
	});

	it('says Failed for a tool result the tool reported as an error, even an empty one', async () => {
		transcript('session-1', [
			assistant({ type: 'tool_use', name: 'Bash', input: { command: 'npm test' } }),
			results({ type: 'tool_result', tool_use_id: 't', content: '1 failed', is_error: true }),
			assistant({ type: 'tool_use', name: 'Bash', input: { command: 'npm run lint' } }),
			results({ type: 'tool_result', tool_use_id: 't', content: '', is_error: true })
		]);
		record(ledgerPath(dir), ran(4, {}));
		expect(await runNightjar(['logbook', '--session', 'session-1', '--full'], host(dir))).toBe(0);
		expect(out.join('\n')).toContain(
			'  Bash: npm test\n  Failed:\n    1 failed\n  Bash: npm run lint\n  Failed:'
		);
	});

	it('prints a plain message and exits 1 for a Session with no Transcript, or no Session id', async () => {
		expect(await runNightjar(['logbook', '--session', 'nope'], host(dir))).toBe(1);
		expect(err.join('\n')).toContain('no Transcript for Session nope');
		err = [];
		expect(await runNightjar(['logbook', '--session', '../runs'], host(dir))).toBe(1);
		expect(err.join('\n')).toContain('no Transcript for Session ../runs');
		expect(out).toEqual([]);
	});
});

describe('nightjar logbook: a copy in Claude Code', () => {
	let home: string;
	beforeEach(() => {
		home = realpathSync(mkdtempSync(join(tmpdir(), 'nightjar-logbook-home-')));
	});
	afterEach(() => {
		rmSync(home, { recursive: true, force: true });
	});
	// a machine whose home is `home`, so Claude Code's Sessions and the worktrees are read from it
	const atHome = () => ({ ...host(dir), env: { PATH: process.env.PATH, HOME: home } });
	const worktree = () => folderFor(worktreesFor(home, dir), 'factory/1-one');
	const kept = (id: string) => {
		mkdirSync(join(home, '.claude', 'projects', 'p'), { recursive: true });
		writeFileSync(join(home, '.claude', 'projects', 'p', `${id}.jsonl`), '');
	};
	const built = () => {
		decided(0, { kind: 'buildStarted', by: 'go', branch: 'factory/1-one', workflow: null });
		transcript('session-1', [assistant({ type: 'text', text: 'Reading the code' })]);
		record(ledgerPath(dir), ran(4, {}));
	};
	const line = () => `    a copy in Claude Code: ${copyCommand(worktree(), 'session-1')}`;

	it('prints the command under each Session of the Logbook while Claude Code and the worktree have it', async () => {
		built();
		kept('session-1');
		mkdirSync(worktree(), { recursive: true });
		expect(await runNightjar(['logbook', '1'], atHome())).toBe(0);
		expect(out.join('\n').split('\n')).toEqual([
			expect.stringMatching(/^Logbook of #1/),
			expect.stringContaining('Build started'),
			expect.stringContaining('Session session-1: build'),
			`    transcript: ${join(dir, '.factory', 'logs', 'session-1.jsonl')}`,
			line()
		]);
	});

	it('prints the command under the ledger lines of one Session', async () => {
		built();
		kept('session-1');
		mkdirSync(worktree(), { recursive: true });
		expect(await runNightjar(['logbook', '--session', 'session-1'], atHome())).toBe(0);
		expect(untimed(out.join('\n')).split('\n')).toEqual([
			'Session session-1',
			'<time>  Feature #1: build, Ticket #2, built, $3.00, 1m 02s',
			line(),
			'',
			'Reading the code'
		]);
	});

	it('leaves the command out when the worktree is gone, or Claude Code no longer has the Session', async () => {
		built();
		kept('session-1');
		expect(await runNightjar(['logbook', '1'], atHome())).toBe(0);
		expect(await runNightjar(['logbook', '--session', 'session-1'], atHome())).toBe(0);
		rmSync(join(home, '.claude'), { recursive: true });
		mkdirSync(worktree(), { recursive: true });
		expect(await runNightjar(['logbook', '1'], atHome())).toBe(0);
		expect(await runNightjar(['logbook', '--session', 'session-1'], atHome())).toBe(0);
		expect(out.join('\n')).not.toContain('a copy in Claude Code');
	});
});

describe('nightjar logbook --session ID --follow', () => {
	const PID = 4242;
	// a run whose build's step, begun at `minute`, runs `session`; null for none
	const status = (
		session: string | null = 'session-1',
		minute = 0,
		step: Building['step'] = 'build'
	) => {
		mkdirSync(join(dir, '.factory'), { recursive: true });
		const builds: Building[] =
			session === null
				? []
				: [
						{
							kind: 'building',
							feature: '1',
							ticket: '2',
							step,
							round: null,
							rounds: null,
							session,
							startedAt: at(minute)
						}
					];
		statusFile(dir, {
			at: at(0),
			spentTodayUsd: 0,
			dailyUsd: 60,
			pid: PID,
			recent: [],
			run: session === null ? 'idle' : 'building',
			doing: builds[0] ?? { kind: 'idle', nextPollAt: at(0) },
			builds
		});
	};
	const grow = (id: string, ...lines: unknown[]) =>
		appendFileSync(
			join(dir, '.factory', 'logs', `${id}.jsonl`),
			lines.map((l) => `\n${JSON.stringify(l)}`).join('')
		);
	// each poll runs the next step, as the clock would let time pass
	const follow = (
		steps: (() => void)[],
		argv: string[] = [],
		alive: () => boolean = () => true
	) => {
		let polls = 0;
		return runNightjar(['logbook', '--session', 'session-1', '--follow', ...argv], {
			...host(dir),
			alive,
			followPoll: () => {
				const step = steps[polls];
				polls += 1;
				if (step === undefined) throw new Error('followed past the last step');
				step();
				return Promise.resolve();
			}
		});
	};
	const first = () =>
		transcript('session-1', [
			assistant({ type: 'text', text: 'Reading the code' }),
			assistant({ type: 'tool_use', name: 'Bash', input: { command: 'npm test' } })
		]);

	it('prints the Session so far, then each new line, and exits when the ledger has its line', async () => {
		first();
		status();
		const code = await follow([
			() => {
				grow(
					'session-1',
					results({ type: 'tool_result', tool_use_id: 't', content: 'all green' }),
					assistant({ type: 'text', text: 'Done' })
				);
			},
			() => {
				grow('session-1', assistant({ type: 'tool_use', name: 'Edit', input: { file_path: 'a' } }));
				record(ledgerPath(dir), ran(4, {}));
			}
		]);
		expect(code).toBe(0);
		expect(err).toEqual([]);
		expect(untimed(out.join('\n')).split('\n')).toEqual([
			'Session session-1',
			'No outcome or cost was recorded for this Session.',
			'',
			'Reading the code',
			'  Bash: npm test',
			'Done',
			'  Edit: a'
		]);
	});

	it('adds each tool result with --full', async () => {
		first();
		status();
		const code = await follow(
			[
				() => {
					grow(
						'session-1',
						results({ type: 'tool_result', tool_use_id: 't', content: 'all green' })
					);
					record(ledgerPath(dir), ran(4, {}));
				}
			],
			['--full']
		);
		expect(code).toBe(0);
		expect(out.join('\n')).toContain('  Bash: npm test\n  Result:\n    all green');
	});

	it('leaves a line still being written for the next read', async () => {
		first();
		status();
		const path = join(dir, '.factory', 'logs', 'session-1.jsonl');
		const whole = JSON.stringify(assistant({ type: 'text', text: 'Half done' }));
		const code = await follow([
			() => appendFileSync(path, `\n${whole.slice(0, 20)}`),
			() => {
				appendFileSync(path, whole.slice(20));
				record(ledgerPath(dir), ran(4, {}));
			}
		]);
		expect(code).toBe(0);
		expect(out.filter((l) => l.includes('Half done'))).toHaveLength(1);
	});

	it('follows a fix round that resumes a Session the ledger already has a line for, until its own line', async () => {
		first();
		record(ledgerPath(dir), ran(4, {}));
		status('session-1', 6, 'fix');
		const code = await follow([
			() => {
				grow('session-1', assistant({ type: 'text', text: 'Fixing' }));
			},
			() => {
				record(ledgerPath(dir), ran(8, { step: 'fix', outcome: 'round 1' }));
			}
		]);
		expect(code).toBe(0);
		expect(out.filter((l) => l === 'Fixing')).toHaveLength(1);
	});

	it('ends when status.json names the Session no more, though the ledger has no line for it', async () => {
		first();
		status();
		const code = await follow([
			() => {
				status('session-9');
			}
		]);
		expect(code).toBe(0);
		expect(out.join('\n')).not.toContain('The run stopped');
	});

	it('says the run stopped, without waiting, for a Session no build runs and the ledger has no line for', async () => {
		first();
		status('session-9');
		expect(await follow([])).toBe(1);
		expect(out.at(-1)).toContain('The run stopped');
	});

	it('exits with a line saying the run stopped when its process is gone', async () => {
		first();
		status();
		let running = true;
		const code = await follow(
			[
				() => {
					grow('session-1', assistant({ type: 'text', text: 'Last words' }));
				},
				() => {
					running = false;
				}
			],
			[],
			() => running
		);
		expect(code).toBe(1);
		expect(out.join('\n')).toContain('Last words');
		expect(out.at(-1)).toContain('The run stopped');
	});

	it('says the run stopped when there is no status file at all', async () => {
		first();
		expect(await follow([() => undefined])).toBe(1);
		expect(out.at(-1)).toContain('The run stopped');
	});

	it('prints an ended Session once and exits without waiting', async () => {
		first();
		record(ledgerPath(dir), ran(4, {}));
		expect(await follow([])).toBe(0);
		expect(untimed(out.join('\n')).split('\n')).toEqual([
			'Session session-1',
			'<time>  Feature #1: build, Ticket #2, built, $3.00, 1m 02s',
			'',
			'Reading the code',
			'  Bash: npm test'
		]);
	});

	it('names --follow in the usage', async () => {
		expect(await runNightjar(['logbook'], host(dir))).toBe(2);
		expect(err.join('\n')).toContain('nightjar logbook FEATURE [--follow]');
		expect(err.join('\n')).toContain('nightjar logbook --session ID [--full] [--follow]');
	});
});

describe('nightjar logbook FEATURE --follow', () => {
	const PID = 4242;
	const status = (feature: string | null, session: string | null) => {
		mkdirSync(join(dir, '.factory'), { recursive: true });
		const builds: Building[] =
			feature === null
				? []
				: [
						{
							kind: 'building',
							feature,
							ticket: '2',
							step: 'build',
							round: null,
							rounds: null,
							session,
							startedAt: at(0)
						}
					];
		statusFile(dir, {
			at: at(0),
			spentTodayUsd: 0,
			dailyUsd: 60,
			pid: PID,
			recent: [],
			run: feature === null ? 'idle' : 'building',
			doing: builds[0] ?? { kind: 'idle', nextPollAt: at(0) },
			builds
		});
	};
	const grow = (id: string, ...lines: unknown[]) =>
		appendFileSync(
			join(dir, '.factory', 'logs', `${id}.jsonl`),
			lines.map((l) => `\n${JSON.stringify(l)}`).join('')
		);
	// each poll runs the next step, as the clock would let time pass
	const follow = (steps: (() => void)[], alive: () => boolean = () => true) => {
		let polls = 0;
		return runNightjar(['logbook', '1', '--follow'], {
			...host(dir),
			alive,
			followPoll: () => {
				const step = steps[polls];
				polls += 1;
				if (step === undefined) throw new Error('followed past the last step');
				step();
				return Promise.resolve();
			}
		});
	};
	const started = () => {
		decided(0, { kind: 'buildStarted', by: 'go', branch: 'factory/1-one', workflow: null });
		decided(0, { kind: 'ticketStarted', ticket: '2' });
	};
	const reading = () =>
		transcript('session-1', [
			assistant({ type: 'text', text: 'Reading the code' }),
			assistant({ type: 'tool_use', name: 'Bash', input: { command: 'npm test' } })
		]);

	it('prints the Logbook, then the new decisions and the Sessions of a build of two Sessions, and exits when it ends', async () => {
		started();
		reading();
		status('1', 'session-1');
		const code = await follow([
			() => {
				// the first Session ends, a decision follows it, and the second begins
				grow('session-1', assistant({ type: 'text', text: 'Done' }));
				record(ledgerPath(dir), ran(4, {}));
				decided(5, { kind: 'ticketBuilt', commit: 'abc1234', ticket: '2' });
				transcript('session-2', [assistant({ type: 'text', text: 'Reviewing' })]);
				status('1', 'session-2');
			},
			() => {
				grow(
					'session-2',
					results({ type: 'tool_result', tool_use_id: 't', content: 'all green' }),
					assistant({ type: 'text', text: 'Looks fine' })
				);
				record(
					ledgerPath(dir),
					ran(7, { ticket: null, step: 'review', session: 'session-2', outcome: 'approve' })
				);
				decided(8, { kind: 'ticketBuilt', commit: 'def5678', ticket: '3' });
				status(null, null);
			}
		]);
		expect(code).toBe(0);
		expect(err).toEqual([]);
		expect(untimed(out.join('\n')).split('\n')).toEqual([
			'Logbook of #1: 0 Sessions, $0.00',
			'<time>  Build started by the Go on factory/1-one',
			'<time>  Ticket #2: Ticket started',
			'Session session-1:',
			'Reading the code',
			'  Bash: npm test',
			'Done',
			'Session session-2:',
			'Reviewing',
			'<time>  Session session-1: build, Ticket #2, built, $3.00, 1m 02s',
			`    transcript: ${join(dir, '.factory', 'logs', 'session-1.jsonl')}`,
			'<time>  Ticket #2: Ticket built in commit abc1234',
			'Looks fine',
			'<time>  Session session-2: Review, the whole Feature, approve, $3.00, 1m 02s',
			`    transcript: ${join(dir, '.factory', 'logs', 'session-2.jsonl')}`,
			'<time>  Ticket #3: Ticket built in commit def5678',
			'The build of #1 ended.'
		]);
	});

	it('prints the lines of a Session that began and ended between two reads', async () => {
		started();
		reading();
		status('1', 'session-1');
		const code = await follow([
			() => {
				record(ledgerPath(dir), ran(4, {}));
				transcript('session-2', [assistant({ type: 'text', text: 'In and out' })]);
				record(ledgerPath(dir), ran(5, { session: 'session-2', step: 'fix', outcome: 'round 1' }));
				status(null, null);
			}
		]);
		expect(code).toBe(0);
		const said = out.join('\n');
		expect(said).toContain('Session session-2:\nIn and out');
		expect(said).toContain('Session session-2: fix round');
		expect(out.at(-1)).toBe('The build of #1 ended.');
	});

	it('prints only the lines a resumed Session gains, not the ones it had', async () => {
		started();
		reading();
		record(ledgerPath(dir), ran(4, {}));
		status('1', 'session-1');
		const code = await follow([
			() => {
				grow('session-1', assistant({ type: 'text', text: 'Fixing' }));
				record(ledgerPath(dir), ran(6, { step: 'fix', outcome: 'round 1' }));
				status(null, null);
			}
		]);
		expect(code).toBe(0);
		expect(out.join('\n')).not.toContain('Reading the code');
		expect(out.filter((l) => l === 'Fixing')).toHaveLength(1);
		expect(out.join('\n')).toContain('Session session-1: fix round');
	});

	it("prints a line saying the Feature is not building now, and exits, when another Feature's build is the one going", async () => {
		started();
		record(ledgerPath(dir), ran(4, {}));
		status('9', 'session-9');
		expect(await follow([])).toBe(0);
		expect(err).toEqual([]);
		expect(untimed(out.join('\n')).split('\n')).toEqual([
			'Logbook of #1: 1 Session, $3.00',
			'<time>  Build started by the Go on factory/1-one',
			'<time>  Ticket #2: Ticket started',
			'<time>  Session session-1: build, Ticket #2, built, $3.00, 1m 02s',
			`    transcript: ${join(dir, '.factory', 'logs', 'session-1.jsonl')}`,
			'#1 is not building now.'
		]);
	});

	it('says the Feature is not building now when there is no status file', async () => {
		started();
		expect(await follow([])).toBe(0);
		expect(out.at(-1)).toBe('#1 is not building now.');
	});

	it('prints the plain message and exits 1 for a Feature with nothing recorded that is not building', async () => {
		status(null, null);
		expect(await follow([])).toBe(1);
		expect(out).toEqual([]);
		expect(err.join('\n')).toContain('nothing recorded for Feature #1');
	});

	it('exits with a line saying the run stopped when its process is gone mid-build', async () => {
		started();
		reading();
		status('1', 'session-1');
		let running = true;
		const code = await follow(
			[
				() => {
					grow('session-1', assistant({ type: 'text', text: 'Last words' }));
				},
				() => {
					running = false;
				}
			],
			() => running
		);
		expect(code).toBe(1);
		expect(out.join('\n')).toContain('Last words');
		expect(out.at(-1)).toContain('The run stopped');
	});

	it('exits at once with that line when the process was already gone at the start', async () => {
		started();
		reading();
		status('1', 'session-1');
		expect(await follow([], () => false)).toBe(1);
		expect(out[0]).toMatch(/^Logbook of #1: 0 Sessions, \$0\.00\n/);
		expect(out.at(-1)).toContain('The run stopped');
	});
});

describe('nightjar logbook arguments', () => {
	it.each([
		[[], 'say which Feature'],
		[['--full'], '--full goes with --session only'],
		[['1', '--full'], '--full goes with --session only'],
		[['--session'], '--session needs a Session id'],
		[['--session', '--full'], '--session needs a Session id'],
		[['1', '--session', 'a'], 'not both'],
		[['1', '2'], 'choose one Feature'],
		[['--session', 'a', '--session', 'b'], 'choose one Session'],
		[['--bogus'], 'unknown argument --bogus']
	])('refuses %j, exiting 2 with the usage', async (argv, said) => {
		expect(await runNightjar(['logbook', ...argv], host(dir))).toBe(2);
		expect(err.join('\n')).toContain(said);
		expect(err.join('\n')).toContain('usage: nightjar logbook FEATURE');
	});

	it('refuses outside a git checkout', async () => {
		const loose = realpathSync(mkdtempSync(join(tmpdir(), 'nightjar-logbook-loose-')));
		try {
			const code = await runNightjar(['logbook', '1'], {
				...host(loose),
				env: { PATH: process.env.PATH, GIT_CEILING_DIRECTORIES: tmpdir() }
			});
			expect(code).toBe(2);
			expect(err.join('\n')).toContain('not inside a git checkout');
		} finally {
			rmSync(loose, { recursive: true, force: true });
		}
	});
});
