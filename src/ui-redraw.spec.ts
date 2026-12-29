// When the live pages are drawn again (src/ui-redraw.ts): the pace, over a clock and timers of the spec's own, and the mark of what the page reads, over a temporary .factory/.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { statusFile } from './fakes/status.js';
import { pageMark, pacedRedraws, REDRAW_ANYWAY_MS, REST_MOST_MS } from './ui-redraw.js';

describe('pacedRedraws', () => {
	// a page whose drawing takes `takes` ms, and whose files stand at `mark`
	const paced = (takes: number) => {
		let now = 0;
		const timer: { due: { at: number; run: () => void } | null } = { due: null };
		const drawn: number[] = [];
		const page = { takes, mark: 'a', drawn };
		const redraws = pacedRedraws({
			draw: () => {
				page.drawn.push(now);
				now += page.takes;
			},
			mark: () => page.mark,
			clock: () => now,
			later: (ms, run) => {
				timer.due = { at: now + ms, run };
				return () => (timer.due = null);
			}
		});
		// time passes, and what falls due in it runs
		const pass = (ms: number) => {
			const until = now + ms;
			while (timer.due !== null && timer.due.at <= until) {
				const { at, run } = timer.due;
				timer.due = null;
				now = Math.max(now, at);
				run();
			}
			now = Math.max(now, until);
		};
		return { page, redraws, pass };
	};

	it('draws at once on a change after a quiet time', () => {
		const { page, redraws } = paced(500);
		redraws.changed();
		expect(page.drawn).toEqual([0]);
	});

	it('rests after a drawing for four times as long as it took, and draws the changes of the rest once', () => {
		const { page, redraws, pass } = paced(500);
		redraws.changed();
		for (let i = 0; i < 10; i++) {
			pass(100);
			redraws.changed();
		}
		expect(page.drawn).toEqual([0]);
		pass(5000);
		expect(page.drawn).toEqual([0, 2500]);
	});

	it('never rests longer than the most, however slow a drawing was', () => {
		const { page, redraws, pass } = paced(60_000);
		redraws.changed();
		redraws.changed();
		pass(REST_MOST_MS);
		expect(page.drawn).toEqual([0, 60_000 + REST_MOST_MS]);
	});

	it('draws nothing on a slow look that finds nothing changed, and draws on one that does', () => {
		const { page, redraws, pass } = paced(10);
		for (let i = 0; i < 5; i++) {
			pass(2000);
			redraws.slowLook();
		}
		expect(page.drawn).toEqual([]);
		page.mark = 'b';
		redraws.slowLook();
		expect(page.drawn).toHaveLength(1);
		pass(2000);
		redraws.slowLook();
		expect(page.drawn).toHaveLength(1);
	});

	it('draws on a slow look once the last drawing is old, as some of what the page says changes with the time alone', () => {
		const { page, redraws, pass } = paced(10);
		pass(REDRAW_ANYWAY_MS);
		redraws.slowLook();
		expect(page.drawn).toHaveLength(1);
	});

	it('draws no more once stopped', () => {
		const { page, redraws, pass } = paced(500);
		redraws.changed();
		redraws.changed();
		redraws.stop();
		pass(60_000);
		redraws.changed();
		redraws.slowLook();
		expect(page.drawn).toEqual([0]);
	});
});

describe('pageMark', () => {
	let root: string;
	let env: Record<string, string>;
	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), 'nightjar-redraw-'));
		env = { CLAUDE_CONFIG_DIR: join(root, 'claude'), XDG_CONFIG_HOME: join(root, 'config') };
		for (const folder of ['.factory/logbook', '.factory/logs', 'claude', 'config/nightjar'])
			mkdirSync(join(root, folder), { recursive: true });
	});
	afterEach(() => rmSync(root, { recursive: true, force: true }));

	const at = new Date('2026-11-02T12:00:00.000Z');
	const mark = (alive = true, now = at) => pageMark([root], { env, alive: () => alive, now });
	const put = (path: string, text: string) => writeFileSync(join(root, path), text);

	it('stands while nothing changed', () => {
		put('.factory/runs.jsonl', '1');
		expect(mark()).toBe(mark());
	});

	it.each([
		'factory.json',
		'.factory/runs.jsonl',
		'.factory/pulls.json',
		'.factory/logbook/1.jsonl'
	])('moves when %s changes', (path) => {
		const before = mark();
		put(path, '1');
		const written = mark();
		expect(written).not.toBe(before);
		put(path, '12');
		expect(mark()).not.toBe(written);
	});

	it('moves when the process of the run dies, which no file says', () => {
		statusFile(root, { pid: 77 });
		expect(mark(false)).not.toBe(mark(true));
	});

	it('moves when the reset of a Pause passes', () => {
		put(
			'claude/nightjar-pause.json',
			JSON.stringify({ until: '2026-11-02T12:30:00.000Z', limit: 'usage' })
		);
		expect(mark(true, new Date('2026-11-02T12:31:00.000Z'))).not.toBe(mark());
	});

	it('moves on a Login pool when the last free login is paused, and when the first is free again', () => {
		const account = { kind: 'unknown' } as const;
		const pool = ['work', 'home'].map((name) => ({
			name,
			paths: [join(root, 'claude', `${name}.json`)],
			account
		}));
		statusFile(root, { pool });
		const paused = (until: string) => JSON.stringify({ until, limit: 'usage' });
		const free = mark();
		put('claude/work.json', paused('2026-11-02T14:00:00.000Z'));
		expect(mark()).toBe(free);
		put('claude/home.json', paused('2026-11-02T12:30:00.000Z'));
		expect(mark()).not.toBe(free);
		expect(mark(true, new Date('2026-11-02T12:31:00.000Z'))).toBe(free);
	});

	it('stands with no .factory/ at all', () => {
		rmSync(join(root, '.factory'), { recursive: true });
		expect(mark()).toBe(mark());
	});
});
