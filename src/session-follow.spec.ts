// followSession over a tmp .factory/ (ledger, status.json, a Transcript) and an injected `alive`: the one rule that says which lines are new and whether a Session goes on.
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ledgerPath, record } from './ledger.js';
import { followSession } from './session-follow.js';
import type { Entry } from './spend.js';
import { statusFile } from './fakes/status.js';
import type { Building } from './status-shape.js';

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'nightjar-session-follow-'));
});
afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

const PID = 4242;
const at = (minute: number) => new Date(2026, 9, 30, 9, minute).toISOString();
const yes = () => true;

const ran = (minute: number, over: Partial<Entry> = {}): Entry => ({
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

// a run whose build's step, begun at `minute`, runs `session`; null for no build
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

const text = (words: string) => ({
	type: 'assistant',
	message: { content: [{ type: 'text', text: words }] }
});
const transcript = (id: string, ...lines: unknown[]) => {
	mkdirSync(join(dir, '.factory', 'logs'), { recursive: true });
	writeFileSync(
		join(dir, '.factory', 'logs', `${id}.jsonl`),
		lines.map((l) => JSON.stringify(l)).join('\n')
	);
};
const grow = (id: string, ...lines: unknown[]) =>
	appendFileSync(
		join(dir, '.factory', 'logs', `${id}.jsonl`),
		lines.map((l) => `\n${JSON.stringify(l)}`).join('')
	);
const words = (lines: readonly { text: string }[] | undefined) => lines?.map((l) => l.text);

describe('followSession', () => {
	it('is null for a Session with no Transcript on this machine, and for an id that is no file name', () => {
		status();
		expect(followSession(dir, 'session-1', null, yes)).toBeNull();
		expect(followSession(dir, '../runs', null, yes)).toBeNull();
	});

	it('gives every line at a first look, then only the lines added since, and ends when the ledger gains its line', () => {
		transcript('session-1', text('one'), text('two'));
		status();
		const first = followSession(dir, 'session-1', null, yes);
		expect(first?.state).toBe('going');
		expect(words(first?.lines)).toEqual(['one', 'two']);
		expect(words(first?.session.lines)).toEqual(['one', 'two']);
		expect(first?.session.runs).toEqual([]);

		// nothing new
		const quiet = followSession(dir, 'session-1', first?.cursor ?? null, yes);
		expect(quiet?.state).toBe('going');
		expect(quiet?.lines).toEqual([]);

		// the Session's last lines and the ledger's line for it land together
		grow('session-1', text('three'), text('four'));
		record(ledgerPath(dir), ran(4));
		const last = followSession(dir, 'session-1', quiet?.cursor ?? null, yes);
		expect(last?.state).toBe('ended');
		expect(words(last?.lines)).toEqual(['three', 'four']);
		expect(words(last?.session.lines)).toEqual(['one', 'two', 'three', 'four']);
		expect(last?.session.runs.map((r) => r.outcome)).toEqual(['built']);
		expect(last?.cursor.given).toBe(4);
	});

	it('leaves a line still being written for the next look', () => {
		transcript('session-1', text('one'));
		status();
		const first = followSession(dir, 'session-1', null, yes);
		const whole = JSON.stringify(text('half done'));
		appendFileSync(join(dir, '.factory', 'logs', 'session-1.jsonl'), `\n${whole.slice(0, 20)}`);
		const partial = followSession(dir, 'session-1', first?.cursor ?? null, yes);
		expect(partial?.lines).toEqual([]);
		appendFileSync(join(dir, '.factory', 'logs', 'session-1.jsonl'), whole.slice(20));
		const done = followSession(dir, 'session-1', partial?.cursor ?? null, yes);
		expect(words(done?.lines)).toEqual(['half done']);
	});

	it('goes on from the line a page has drawn, which is a cursor with no step start yet', () => {
		transcript('session-1', text('one'), text('two'));
		status();
		const got = followSession(dir, 'session-1', { start: null, given: 1 }, yes);
		expect(words(got?.lines)).toEqual(['two']);
		expect(got?.state).toBe('going');
		expect(got?.cursor).toEqual({ start: Date.parse(at(0)), given: 2 });
	});

	it('is stopped when the run’s process is gone and the ledger has no line from the step’s start', () => {
		transcript('session-1', text('one'));
		status();
		const first = followSession(dir, 'session-1', null, yes);
		expect(followSession(dir, 'session-1', first?.cursor ?? null, () => false)?.state).toBe(
			'stopped'
		);
		// the process asked is the one status.json names
		const asked: number[] = [];
		followSession(dir, 'session-1', null, (pid) => {
			asked.push(pid);
			return true;
		});
		expect(asked).toEqual([PID]);
	});

	it('is stopped when status.json is missing', () => {
		transcript('session-1', text('one'));
		expect(followSession(dir, 'session-1', null, yes)?.state).toBe('stopped');
	});

	it('is ended, not stopped, once the ledger has its line, whatever the process does', () => {
		transcript('session-1', text('one'));
		status();
		record(ledgerPath(dir), ran(4));
		// no build step to start from: any line of the ledger's for it ends it
		expect(followSession(dir, 'session-1', null, () => false)?.state).toBe('ended');
		rmSync(join(dir, '.factory', 'status.json'));
		expect(followSession(dir, 'session-1', null, yes)?.state).toBe('ended');
	});

	it('is ended when status.json no longer names the Session, though the ledger has no line for it', () => {
		transcript('session-1', text('one'));
		status();
		const first = followSession(dir, 'session-1', null, yes);
		expect(first?.state).toBe('going');
		status('session-9');
		expect(followSession(dir, 'session-1', first?.cursor ?? null, yes)?.state).toBe('ended');
		status(null);
		expect(followSession(dir, 'session-1', first?.cursor ?? null, yes)?.state).toBe('ended');
	});

	it('is going while a fix round that resumes the Session has no ledger line of its own', () => {
		transcript('session-1', text('one'));
		// the first run's line, then a fix round that began two minutes later
		record(ledgerPath(dir), ran(4));
		status('session-1', 6, 'fix');
		const first = followSession(dir, 'session-1', null, yes);
		expect(first?.state).toBe('going');
		expect(first?.session.runs).toHaveLength(1);
		grow('session-1', text('fixing'));
		expect(followSession(dir, 'session-1', first?.cursor ?? null, yes)?.state).toBe('going');
		// the fix round's own line ends it
		record(ledgerPath(dir), ran(8, { step: 'fix', outcome: 'round 1' }));
		const last = followSession(dir, 'session-1', first?.cursor ?? null, yes);
		expect(last?.state).toBe('ended');
		expect(words(last?.lines)).toEqual(['fixing']);
	});

	it('keeps the step’s start of the first look, though a newer step resumes the Session', () => {
		transcript('session-1', text('one'));
		status('session-1', 0);
		const first = followSession(dir, 'session-1', null, yes);
		// the ledger line of this run, then a newer step that resumes the Session
		record(ledgerPath(dir), ran(4));
		status('session-1', 6, 'fix');
		expect(followSession(dir, 'session-1', first?.cursor ?? null, yes)?.state).toBe('ended');
		// a follow of the newer step is a new one, which is going
		expect(followSession(dir, 'session-1', null, yes)?.state).toBe('going');
	});
});
