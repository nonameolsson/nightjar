import { appendFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { builtOn, fileSpend, loginOfSession, readEntries, record, spends } from './ledger.js';
import type { Entry } from './spend.js';

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'nightjar-ledger-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const entry = (at: Date, costUsd: number): Entry => ({
	at: at.toISOString(),
	repo: 'o/r',
	feature: '1',
	ticket: '2',
	branch: 'factory/1-a',
	step: 'build',
	session: 's',
	costUsd,
	outcome: 'built'
});

// What the Spend module's contract does not hold: the file's own format and how it reads a damaged one.
describe('fileSpend', () => {
	it('writes one JSON line per entry, and makes the folder', () => {
		const path = join(dir, 'nested', 'runs.jsonl');
		const first = entry(new Date(2026, 9, 30, 8), 4.5);
		const second = entry(new Date(2026, 9, 30, 9), 1);
		const spend = fileSpend(path);
		spend.record(first);
		spend.record(second);
		const lines = [first, second].map((e) => `${JSON.stringify(e)}\n`);
		expect(readFileSync(path, 'utf8')).toBe(lines.join(''));
	});

	it('skips broken lines', () => {
		const path = join(dir, 'runs.jsonl');
		const morning = new Date(2026, 9, 30, 8, 0);
		record(path, entry(morning, 4.5));
		appendFileSync(path, 'not json\n{"at":"x"}\n');
		record(path, entry(morning, 1.25));
		expect(fileSpend(path).today(morning)).toBe(5.75);
		expect(fileSpend(path).entries()).toHaveLength(2);
	});

	it('reads a line written before fingerprints, or with one in another shape, as one with none', () => {
		const path = join(dir, 'runs.jsonl');
		const older = entry(new Date(2026, 9, 30, 8), 1);
		const fingerprint = { model: 'opus', effort: 'high', nightjar: '1.0.0' };
		appendFileSync(
			path,
			[older, { ...older, fingerprint: { model: 1 } }, { ...older, fingerprint }]
				.map((e) => `${JSON.stringify(e)}\n`)
				.join('')
		);
		expect(readEntries(path).map((e) => e.fingerprint)).toEqual([
			undefined,
			undefined,
			fingerprint
		]);
	});

	it('reads back a Pull-check fix round as its own kind of work, with its session and cost', () => {
		const path = join(dir, 'runs.jsonl');
		const morning = new Date(2026, 9, 30, 8, 0);
		const round: Entry = {
			...entry(morning, 2.5),
			ticket: null,
			step: 'pullChecks',
			session: 'session-2',
			outcome: 'pull checks 1'
		};
		fileSpend(path).record(round);
		expect(fileSpend(path).entries()).toEqual([round]);
		expect(builtOn(path, morning)).toBe(0);
	});

	it('reads back a Conflict fix as its own kind of work, and counts it in the day', () => {
		const path = join(dir, 'runs.jsonl');
		const morning = new Date(2026, 9, 30, 8, 0);
		const fix: Entry = {
			...entry(morning, 2.5),
			ticket: null,
			step: 'conflicts',
			session: 'session-4',
			outcome: 'conflicts 1'
		};
		fileSpend(path).record(fix);
		expect(fileSpend(path).entries()).toEqual([fix]);
		expect(fileSpend(path).today(morning)).toBe(2.5);
		expect(builtOn(path, morning)).toBe(0);
	});

	it('reads back a Feedback round as its own kind of work, and counts it in the day', () => {
		const path = join(dir, 'runs.jsonl');
		const morning = new Date(2026, 9, 30, 8, 0);
		const round: Entry = {
			...entry(morning, 2.5),
			ticket: null,
			step: 'feedback',
			session: 'session-3',
			outcome: 'answered 1 of 2'
		};
		fileSpend(path).record(round);
		expect(fileSpend(path).entries()).toEqual([round]);
		expect(fileSpend(path).today(morning)).toBe(2.5);
	});

	it('reads back a Shortlist as its own kind of work, on no Feature, and counts it in the day', () => {
		const path = join(dir, 'runs.jsonl');
		const morning = new Date(2026, 9, 30, 8, 0);
		const line: Entry = {
			...entry(morning, 1.5),
			feature: '',
			ticket: null,
			branch: '',
			step: 'shortlist',
			outcome: 'ranked'
		};
		fileSpend(path).record(line);
		expect(fileSpend(path).entries()).toEqual([line]);
		expect(fileSpend(path).today(morning)).toBe(1.5);
	});

	it('reads back a line with its models, and one without', () => {
		const path = join(dir, 'runs.jsonl');
		const morning = new Date(2026, 9, 30, 8, 0);
		const models = [
			{
				model: 'model-a',
				inputTokens: 120,
				outputTokens: 40,
				cacheReadTokens: 900,
				cacheWriteTokens: 300,
				costUsd: 0.4
			}
		];
		const withModels: Entry = { ...entry(morning, 2.5), models };
		const older = entry(morning, 1);
		fileSpend(path).record(withModels);
		fileSpend(path).record(older);
		expect(fileSpend(path).entries()).toEqual([withModels, older]);
		expect(fileSpend(path).entries()[1]?.models).toBeUndefined();
		expect(fileSpend(path).today(morning)).toBe(3.5);
	});

	it("passes a Preflight line's answer on to the sessions the Steps bar reads, and none from an older line", () => {
		const path = join(dir, 'runs.jsonl');
		const morning = new Date(2026, 9, 30, 8, 0);
		const base: Entry = {
			...entry(morning, 0.4),
			ticket: null,
			step: 'preflight',
			outcome: 'buildable'
		};
		record(path, { ...base, outcome: 'questions', answer: 'questions' });
		// a line from before the ledger kept `answer`, and one with a word it does not know
		record(path, base);
		appendFileSync(path, `${JSON.stringify({ ...base, answer: 'maybe' })}\n`);
		const [asked, older, unknown] = spends(path);
		expect(asked?.answer).toBe('questions');
		expect(older?.answer).toBeUndefined();
		expect(older).not.toHaveProperty('answer');
		expect(unknown).not.toHaveProperty('answer');
		expect(unknown?.step).toBe('preflight');
	});

	it("reads back a Review line's axis, and counts an older line without one and one with an axis it does not know", () => {
		const path = join(dir, 'runs.jsonl');
		const base: Entry = {
			...entry(new Date(2026, 9, 30, 8, 0), 0.5),
			ticket: null,
			step: 'review',
			outcome: 'approve'
		};
		record(path, { ...base, axis: 'standards' });
		record(path, base);
		appendFileSync(path, `${JSON.stringify({ ...base, axis: 'style' })}\n`);
		const [standards, older, unknown] = spends(path);
		expect(standards?.axis).toBe('standards');
		expect(older).not.toHaveProperty('axis');
		expect(unknown?.axis).toBeUndefined();
		expect(unknown?.costUsd).toBe(0.5);
	});

	it('reads back how a line ended, each of the six kinds, and counts an older line without one and one with an end it does not know', () => {
		const path = join(dir, 'runs.jsonl');
		const base = entry(new Date(2026, 9, 30, 8, 0), 0.5);
		const ends = ['done', 'failed', 'paused', 'stopped', 'questions', 'gaveUp'] as const;
		for (const end of ends) record(path, { ...base, end });
		record(path, base);
		appendFileSync(path, `${JSON.stringify({ ...base, end: 'over' })}\n`);
		const read = fileSpend(path).entries();
		expect(read.slice(0, ends.length).map((e) => e.end)).toEqual(ends);
		expect(read).toHaveLength(ends.length + 2);
		expect(read.at(-2)?.end).toBeUndefined();
		expect(read.at(-1)?.end).toBeUndefined();
		expect(read.at(-1)?.costUsd).toBe(0.5);
	});

	it('still counts a line whose models are not in the shape', () => {
		const path = join(dir, 'runs.jsonl');
		const morning = new Date(2026, 9, 30, 8, 0);
		appendFileSync(path, `${JSON.stringify({ ...entry(morning, 2), models: 'many' })}\n`);
		const [read] = fileSpend(path).entries();
		expect(read?.costUsd).toBe(2);
		expect(read?.models).toBeUndefined();
	});

	it('reads back a line with its refused calls, one without, and still counts one whose refused calls are not in the shape', () => {
		const path = join(dir, 'runs.jsonl');
		const morning = new Date(2026, 9, 30, 8, 0);
		const refused: Entry = { ...entry(morning, 2), refused: ['Bash: npm test -- src/a.spec.ts'] };
		const older = entry(morning, 1);
		record(path, refused);
		record(path, older);
		appendFileSync(path, `${JSON.stringify({ ...entry(morning, 0.5), refused: [3] })}\n`);
		const [withRefused, without, malformed] = readEntries(path);
		expect(withRefused).toEqual(refused);
		expect(without).toEqual(older);
		expect(without).not.toHaveProperty('refused');
		expect(malformed?.refused).toBeUndefined();
		expect(malformed?.costUsd).toBe(0.5);
		expect(fileSpend(path).today(morning)).toBe(3.5);
	});

	it('reads back a line with its effort, and one whose effort is not a string as one without', () => {
		const path = join(dir, 'runs.jsonl');
		const morning = new Date(2026, 9, 30, 8, 0);
		const high: Entry = { ...entry(morning, 2), effort: 'high' };
		record(path, high);
		appendFileSync(path, `${JSON.stringify({ ...entry(morning, 1), effort: 3 })}\n`);
		const [withEffort, malformed] = readEntries(path);
		expect(withEffort).toEqual(high);
		expect(malformed?.effort).toBeUndefined();
		expect(malformed?.costUsd).toBe(1);
	});

	it('reads back a line with its login, an older one as without, and says the login a Session ran on last', () => {
		const path = join(dir, 'runs.jsonl');
		const morning = new Date(2026, 9, 30, 8, 0);
		const older = { ...entry(morning, 1), session: 'older' };
		record(path, older);
		record(path, { ...entry(morning, 2), session: 'a', login: 'work' });
		record(path, { ...entry(morning, 2), session: 'a', login: 'home' });
		record(path, { ...entry(morning, 2), session: 'a' });
		appendFileSync(path, `${JSON.stringify({ ...older, login: 3 })}\n`);
		const read = readEntries(path);
		expect(read[0]).toEqual(older);
		expect(read[1]?.login).toBe('work');
		expect(read[4]?.login).toBeUndefined();
		expect(read[4]?.costUsd).toBe(1);
		expect(loginOfSession(path, 'a')).toBe('home');
		expect(loginOfSession(path, 'older')).toBeNull();
	});

	it('counts a line written when ids were numbers', () => {
		const path = join(dir, 'runs.jsonl');
		const now = new Date(2026, 9, 30, 8, 0);
		appendFileSync(path, `${JSON.stringify({ ...entry(now, 2), feature: 1, ticket: 2 })}\n`);
		record(path, entry(now, 1));
		const spend = fileSpend(path);
		expect(spend.today(now)).toBe(3);
		expect(spend.entries()[0]).toMatchObject({ feature: '1', ticket: '2' });
	});

	it('does not parse the ledger again while its file is unchanged, and does once it grows', () => {
		const path = join(dir, 'runs.jsonl');
		const morning = new Date(2026, 9, 30, 8, 0);
		record(path, entry(morning, 4.5));
		const first = readEntries(path);
		expect(readEntries(path)).toBe(first);
		record(path, entry(morning, 1.25));
		expect(readEntries(path).map((e) => e.costUsd)).toEqual([4.5, 1.25]);
		// what an earlier reader holds stays as it was
		expect(first).toHaveLength(1);
	});

	it('reads a ledger that is gone as nothing spent, whatever it held before', () => {
		const path = join(dir, 'runs.jsonl');
		record(path, entry(new Date(2026, 9, 30, 8, 0), 4.5));
		expect(readEntries(path)).toHaveLength(1);
		rmSync(path);
		expect(readEntries(path)).toEqual([]);
	});

	it('reads no file as nothing spent', () => {
		expect(fileSpend(join(dir, 'none.jsonl')).today(new Date())).toBe(0);
	});
});

describe('builtOn', () => {
	it('counts the Tickets built on the local day, not fix rounds, other outcomes or other days', () => {
		const path = join(dir, 'runs.jsonl');
		const now = new Date(2026, 9, 30, 8, 0);
		record(path, entry(now, 1));
		record(path, entry(new Date(2026, 9, 30, 9, 0), 1));
		record(path, { ...entry(now, 1), outcome: 'questions, round 1' });
		record(path, { ...entry(now, 1), step: 'fix', outcome: 'built' });
		record(path, entry(new Date(2026, 9, 29, 9, 0), 1));
		expect(builtOn(path, now)).toBe(2);
		expect(builtOn(join(dir, 'none.jsonl'), now)).toBe(0);
	});
});
