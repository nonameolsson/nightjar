// `nightjar repair-ledger` through runNightjar, over mock .factory/ files in a git checkout: no Tracker, no login.
import { spawnSync } from 'node:child_process';
import {
	existsSync,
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
import { fileSpend, ledgerPath, readEntries } from './ledger.js';
import { runNightjar } from './main.js';
import { keptPath } from './repair-ledger-command.js';
import type { Entry } from './spend.js';
import { StatusFile } from './status.js';

let dir: string;
let out: string[];
let err: string[];
beforeEach(() => {
	dir = realpathSync(mkdtempSync(join(tmpdir(), 'nightjar-repair-ledger-')));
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

const now = new Date('2026-12-07T10:30:00.000Z');
// no login, no PATH beyond git's: the command reads .factory/ alone
const host = { os: { platform: 'linux' as const, kernel: '' }, env: { PATH: process.env.PATH } };
const repair = (...argv: string[]) =>
	runNightjar(['repair-ledger', ...argv], { ...host, cwd: dir, now: () => now, alive: () => true });

const line = (step: Entry['step'], costUsd: number): Entry => ({
	at: '2026-11-30T09:00:00.000Z',
	repo: 'o/app',
	feature: '1',
	ticket: '2',
	branch: 'factory/1-one',
	step,
	session: 's-1',
	costUsd,
	outcome: 'built'
});

// a build and a fix round that resumed its Session, the fix's line holding the whole Session's $5 as an earlier Nightjar wrote it
function earlierLedger(): string {
	mkdirSync(join(dir, '.factory', 'logs'), { recursive: true });
	const text = [line('build', 2), line('fix', 5)].map((l) => `${JSON.stringify(l)}\n`).join('');
	writeFileSync(ledgerPath(dir), text);
	writeFileSync(
		join(dir, '.factory', 'logs', 's-1.jsonl'),
		[
			{ type: 'result', total_cost_usd: 2 },
			{ type: 'result', total_cost_usd: 5 }
		]
			.map((l) => `${JSON.stringify(l)}\n`)
			.join('')
	);
	return text;
}

describe('nightjar repair-ledger', () => {
	it('is listed by nightjar --help', () => {
		expect(USAGE).toContain('nightjar repair-ledger [--dry-run]');
	});

	it("sets a resumed run's line to its own spend, and keeps the ledger as it was beside it", async () => {
		const text = earlierLedger();
		expect(await repair()).toBe(0);
		expect(readEntries(ledgerPath(dir)).map((e) => e.costUsd)).toEqual([2, 3]);
		expect(readFileSync(keptPath(dir, now), 'utf8')).toBe(text);
		expect(keptPath(dir, now)).toBe(`${ledgerPath(dir)}.20261207T103000.bak`);
		expect(out).toEqual([
			'2026-11-30T09:00:00.000Z  fix  s-1  $5.00 → $3.00',
			`Set 1 line to the round's own spend: the ledger sums $5.00, not $7.00. The ledger as it was is ${keptPath(dir, now)}.`
		]);
		// the dollars the day's limit counts are the repaired ones
		expect(
			fileSpend(ledgerPath(dir))
				.entries()
				.reduce((n, e) => n + e.costUsd, 0)
		).toBe(5);
	});

	it('with --dry-run prints what it would change and changes nothing', async () => {
		const text = earlierLedger();
		expect(await repair('--dry-run')).toBe(0);
		expect(readFileSync(ledgerPath(dir), 'utf8')).toBe(text);
		expect(existsSync(keptPath(dir, now))).toBe(false);
		expect(out.at(-1)).toBe(
			"Would set 1 line to the round's own spend: the ledger would sum $5.00, not $7.00. Nothing changed (--dry-run)."
		);
	});

	it('says so, and keeps no copy, when no line needs it', async () => {
		earlierLedger();
		await repair();
		out = [];
		expect(await repair()).toBe(0);
		expect(out).toEqual(['No line counts a resumed Session twice: nothing to repair.']);
	});

	it('refuses while a run is going in the repo, which writes to the ledger', async () => {
		const text = earlierLedger();
		new StatusFile({
			path: join(dir, '.factory', 'status.json'),
			spend: fileSpend(ledgerPath(dir)),
			now: () => now,
			pid: 42,
			dailyUsd: 20
		}).doing({ kind: 'idle', nextPollAt: now.toISOString() });
		expect(await repair()).toBe(1);
		expect(err.join('\n')).toContain('a run is going in this repo');
		expect(readFileSync(ledgerPath(dir), 'utf8')).toBe(text);
	});

	it('refuses an argument it does not know', async () => {
		expect(await repair('--yes')).toBe(2);
		expect(err.join('\n')).toContain('unknown argument --yes');
	});
});
