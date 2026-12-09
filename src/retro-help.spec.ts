// "Did the last Retro help?" over records and Logbooks: which Retro is the last merged, what it counts, and where its section goes.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { PullState } from './code-host.js';
import type { LogbookEntry } from './logbook.js';
import type { RetroHelp, RetroLast, RetroRecord } from './prompt.js';
import { helpSection, lastMergedRetro, retroHelp, withHelp } from './retro-help.js';
import { writeRetroRecord } from './retro-record.js';

const NOW = new Date('2026-11-26T12:00:00Z');
const days = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();

let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-retro-help-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const record = (over: Partial<RetroRecord> = {}): RetroRecord => ({
	at: days(20),
	session: 's-old',
	window: { from: days(50), to: days(20), days: 30 },
	outcome: 'proposed',
	summary: 'S.',
	evidence: [],
	proposals: [{ title: 'Name the check', category: 'navigation', severity: 'high', evidence: [] }],
	forNightjar: '',
	feature: '12',
	...over
});

const opened = (feature: string, url: string, n: number): LogbookEntry => ({
	at: days(n),
	feature,
	kind: 'pullOpened',
	url,
	created: true
});
const started = (n: number): LogbookEntry => ({
	at: days(n),
	feature: '4',
	kind: 'buildStarted',
	by: 'go',
	branch: 'factory/4-x',
	workflow: null
});
const merged = (n: number): PullState => ({ merged: true, mergedAt: days(n), commits: [] });

describe('the last merged Retro', () => {
	it("takes the first of a Feature's pull requests to merge after the Retro ran", () => {
		writeRetroRecord(root, 'retro-2026-11-06', record());
		const books = new Map([
			['12', [opened('12', 'u/1', 25), opened('12', 'u/2', 18), opened('12', 'u/3', 17)]]
		]);
		const states = new Map([
			// merged before the Retro ran
			['u/1', merged(22)],
			['u/2', merged(10)],
			['u/3', merged(15)]
		]);
		expect(lastMergedRetro(root, books, states, NOW)).toMatchObject({
			name: 'retro-2026-11-06',
			url: 'u/3',
			mergedAt: days(15)
		});
	});

	it('skips a file that is not a record, and gives none from a Code host that cannot say what merged', () => {
		writeRetroRecord(root, 'retro-2026-11-06', record());
		mkdirSync(join(root, '.factory', 'retros'), { recursive: true });
		writeFileSync(join(root, '.factory', 'retros', 'retro-2026-11-07.json'), '{');
		writeFileSync(join(root, '.factory', 'retros', 'notes.json'), '{}');
		const books = new Map([['12', [opened('12', 'u/1', 18)]]]);
		const states = new Map([['u/1', merged(15)]]);
		expect(lastMergedRetro(root, books, states, NOW)?.name).toBe('retro-2026-11-06');
		expect(lastMergedRetro(root, books, null, NOW)).toBeNull();
	});
});

describe('the counts', () => {
	const last = (r: RetroRecord, mergedAt: string): RetroLast => ({
		name: 'retro-2026-11-06',
		file: '.factory/retros/retro-2026-11-06.json',
		record: r,
		feature: '12',
		url: 'u/1',
		mergedAt
	});

	it("starts the after window at this Retro's window when the merge is older than it", () => {
		const earlier = record({
			at: days(70),
			window: { from: days(100), to: days(70), days: 30 },
			evidence: [{ ref: 'F1', source: 'failure', id: 's', at: days(80), category: 'navigation' }]
		});
		const now = record({
			at: NOW.toISOString(),
			window: { from: days(30), to: NOW.toISOString(), days: 30 },
			evidence: [
				{ ref: 'F1', source: 'failure', id: 'a', at: days(10), category: 'navigation' },
				{ ref: 'R1', source: 'review', id: 'b', at: days(9), category: 'navigation' },
				{ ref: 'P1', source: 'preflight', id: 'c', at: days(8), category: null }
			]
		});
		const books = new Map([['4', [started(90), started(40), started(20), started(1)]]]);
		expect(retroHelp(last(earlier, days(60)), now, books)).toEqual({
			retro: 'retro-2026-11-06',
			feature: '12',
			url: 'u/1',
			mergedAt: days(60),
			before: { from: days(100), to: days(70), builds: 1 },
			after: { from: days(30), to: NOW.toISOString(), builds: 2 },
			categories: [{ category: 'navigation', before: 1, after: 2 }]
		});
	});
});

describe('the section', () => {
	const help: RetroHelp = {
		retro: 'retro-2026-11-06',
		feature: '12',
		url: 'u/1',
		mergedAt: days(15),
		before: { from: days(50), to: days(20), builds: 1 },
		after: { from: days(15), to: NOW.toISOString(), builds: 0 },
		categories: []
	};

	it('says there is nothing to count when the last Retro proposed in no category', () => {
		expect(helpSection(help)).toEqual([
			'## Did the last Retro help?',
			'',
			'The last Retro, `retro-2026-11-06`, made Feature #12, whose pull request merged on 2026-11-11 (u/1). It proposed in no category, so there is nothing to count.'
		]);
	});

	it('goes at the very top of a file with no title', () => {
		expect(withHelp('\nNo title.\n', help)).toBe(`${helpSection(help).join('\n')}\n\nNo title.\n`);
	});
});
