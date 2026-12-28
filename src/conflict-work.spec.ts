// Conflict work: what a pull request's Conflict fixes came to, as the fold gives it from a Feature's Logbook and the ledger, read through @nonameolsson/nightjar/run.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { aliveOf, foldBuilds } from './builds.js';
import { ledgerPath, record, type Spent } from './ledger.js';
import { fileLogbook, type LogbookEntry } from './logbook.js';
import {
	conflictedFiles,
	conflictWork,
	conflictWorkWords,
	latestPullBuilds,
	readRun
} from './run.js';

let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-conflict-work-'));
});
afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

const at = new Date(Date.UTC(2026, 10, 10, 12, 0));
const ago = (minutes: number) => new Date(at.getTime() - minutes * 60_000).toISOString();

const write = (entry: LogbookEntry) => {
	fileLogbook(root).write(entry);
};

const spent = (
	minutes: number,
	session: string,
	costUsd: number,
	step: 'build' | 'conflicts' = 'conflicts'
) =>
	record(ledgerPath(root), {
		at: ago(minutes),
		repo: 'o/app',
		feature: '5',
		ticket: null,
		branch: 'factory/5-x',
		step,
		session,
		costUsd,
		outcome: 'done'
	});

// #5 built and drafted
const built = () => {
	const url = 'https://github.com/o/app/pull/7';
	spent(300, 'b5', 3, 'build');
	write({
		at: ago(310),
		feature: '5',
		kind: 'buildStarted',
		by: 'go',
		branch: 'factory/5-x',
		workflow: null
	});
	write({ at: ago(299), feature: '5', kind: 'pullOpened', url, created: true, session: 'b5' });
};

const fixed = (
	minutes: number,
	round: number,
	end: 'pushed' | 'gaveUp' | 'paused',
	session: string,
	conflicting: string[]
) => {
	write({
		at: ago(minutes),
		feature: '5',
		kind: 'conflictFix',
		round,
		rounds: 3,
		conflicting,
		end,
		session
	});
};

const faulted = (minutes: number, round: number | null, session?: string) => {
	write({
		at: ago(minutes),
		feature: '5',
		kind: 'fault',
		place: round === null ? 'in a Conflict fix' : `in Conflict fix ${String(round)}`,
		why: 'it broke',
		passing: false,
		where: { kind: 'conflictFix', round },
		...(session === undefined ? {} : { session })
	});
};

// what a client of /run computes for the Feature
function work() {
	const read = readRun(root, { alive: () => true, now: () => at });
	if (!read.supported) throw new Error('unsupported');
	return conflictWork(latestPullBuilds(read.builds.filter((b) => b.feature.id === '5')));
}

const words = () => {
	const got = work();
	return got === null ? null : conflictWorkWords(got);
};

describe('conflictedFiles', () => {
	it('orders two names that read alike the same way however the work is listed', () => {
		// é as one character, and as e with an accent of its own: two files to git
		const one = { files: [{ file: '\u00e9.ts', fixes: 1 }] };
		const two = { files: [{ file: 'e\u0301.ts', fixes: 1 }] };
		expect(conflictedFiles([one, two])).toEqual(conflictedFiles([two, one]));
	});
});

describe('conflictWork', () => {
	it('counts the Conflict fixes, their cost with their check’s fix rounds, those that gave up, and the files', () => {
		built();
		spent(250, 'c1', 1);
		// the check's fix round resumes the fix's Session
		spent(245, 'c1', 0.5);
		fixed(244, 1, 'pushed', 'c1', ['src/a.ts', 'src/b.ts']);
		spent(200, 'c2', 0.7);
		fixed(199, 2, 'pushed', 'c2', ['src/a.ts']);
		spent(100, 'c3', 1.2);
		fixed(99, 3, 'gaveUp', 'c3', ['src/a.ts']);
		expect(work()).toMatchObject({
			fixes: 3,
			gaveUp: 1,
			files: [
				{ file: 'src/a.ts', fixes: 3 },
				{ file: 'src/b.ts', fixes: 1 }
			]
		});
		expect(work()?.costUsd).toBeCloseTo(3.4);
		expect(words()).toBe('3 Conflict fixes, $3.40, 1 gave up');
	});

	it('counts a Conflict fix that paused and then finished once, with its whole cost', () => {
		built();
		spent(200, 'c1', 0.7);
		fixed(199, 1, 'paused', 'c1', ['src/a.ts']);
		spent(150, 'c2', 0.8);
		fixed(149, 1, 'pushed', 'c2', ['src/a.ts']);
		expect(work()).toMatchObject({ fixes: 1, files: [{ file: 'src/a.ts', fixes: 1 }] });
		expect(words()).toBe('1 Conflict fix, $1.50');
	});

	it('leaves out the part about giving up when none did, and is nothing with no Conflict fix', () => {
		built();
		expect(work()).toBeNull();
		spent(250, 'c1', 1);
		fixed(249, 1, 'pushed', 'c1', ['src/a.ts']);
		expect(words()).toBe('1 Conflict fix, $1.00');
	});

	it('takes the cost of a fix a Rate limit cut off, which wrote no entry until it ran again', () => {
		built();
		spent(250, 'r1', 2);
		write({ at: ago(249), feature: '5', kind: 'paused', why: 'the usage limit' });
		spent(100, 'r2', 1);
		fixed(99, 1, 'pushed', 'r2', ['src/a.ts']);
		expect(work()).toMatchObject({ fixes: 1, costUsd: 3 });
	});

	it('leaves out the cost of a Conflict fix still running, as it leaves out the fix', () => {
		const running = { kind: 'conflictFix', state: 'building', conflictUsd: 2 } as const;
		const done = {
			kind: 'conflictFix',
			state: 'draftOpened',
			conflictUsd: 1.4,
			conflictFix: { gaveUp: false, conflicting: ['src/a.ts'] }
		} as const;
		expect(conflictWork([running])).toBeNull();
		expect(conflictWork([done, running])).toMatchObject({ fixes: 1, costUsd: 1.4 });
	});

	it('takes the cost of a running Conflict fix that goes on from a paused one, which is counted already', () => {
		const paused = {
			kind: 'conflictFix',
			state: 'paused',
			conflictUsd: 1,
			conflictFix: { gaveUp: false, conflicting: ['src/a.ts'] }
		} as const;
		const running = { kind: 'conflictFix', state: 'building', conflictUsd: 2 } as const;
		expect(conflictWork([paused, running])).toMatchObject({ fixes: 1, costUsd: 3 });
	});

	it.each(['pushed', 'gaveUp'] as const)(
		'counts a Conflict fix once when a fault follows its entry, which says it %s',
		(end) => {
			built();
			spent(250, 'c1', 1);
			fixed(249, 1, end, 'c1', ['src/a.ts']);
			faulted(248, 1, 'c1');
			expect(work()).toMatchObject({ fixes: 1, costUsd: 1, gaveUp: end === 'gaveUp' ? 1 : 0 });
		}
	);

	it('counts a Conflict fix that faulted in its Session, also after one that pushed', () => {
		built();
		spent(250, 'c1', 1);
		fixed(249, 1, 'pushed', 'c1', ['src/a.ts']);
		spent(200, 'c2', 0.5);
		faulted(199, 2, 'c2');
		expect(words()).toBe('2 Conflict fixes, $1.50');
	});

	it('counts no Conflict fix for a fault before one began', () => {
		built();
		faulted(250, null);
		expect(work()).toBeNull();
		spent(200, 'c1', 1);
		fixed(199, 1, 'pushed', 'c1', ['src/a.ts']);
		faulted(150, null);
		expect(words()).toBe('1 Conflict fix, $1.00');
	});

	it.each(['conflicts', 'quick', 'rerun'] as const)(
		'leaves out the cost of a running Conflict fix while its Slot is in the step %s',
		(step) => {
			const url = 'https://github.com/o/app/pull/7';
			const place = { feature: '1', at: ago(300) };
			const line = (minutes: number, session: string, costUsd: number): Spent => ({
				feature: '1',
				branch: 'factory/1-x',
				ticket: null,
				at: Date.parse(ago(minutes)),
				costUsd,
				built: false,
				step: 'conflicts',
				session,
				outcome: 'done'
			});
			const builds = foldBuilds({
				entries: [
					{ ...place, kind: 'buildStarted', by: 'go', branch: 'factory/1-x', workflow: null },
					{ ...place, at: ago(290), kind: 'pullOpened', url, created: true },
					{
						...place,
						at: ago(199),
						kind: 'conflictFix',
						round: 1,
						rounds: 3,
						conflicting: ['src/a.ts'],
						end: 'pushed',
						session: 'c1'
					}
				],
				lines: [line(200, 'c1', 1), line(5, 'c2', 2)],
				alive: aliveOf({
					kind: 'building',
					feature: '1',
					ticket: null,
					step,
					round: null,
					rounds: null,
					startedAt: ago(10),
					session: 'c2'
				})
			});
			expect(conflictWork(latestPullBuilds(builds))).toMatchObject({ fixes: 1, costUsd: 1 });
		}
	);

	it('is changed by no Base merge', () => {
		built();
		write({ at: ago(298), feature: '5', kind: 'baseMerge', end: 'merged', base: 'origin/main' });
		expect(work()).toBeNull();
		spent(250, 'c1', 1);
		fixed(249, 1, 'pushed', 'c1', []);
		expect(work()).toMatchObject({ fixes: 1, costUsd: 1, files: [] });
	});
});
