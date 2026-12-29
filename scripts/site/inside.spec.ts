import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { DEFAULT_LIMITS, DEFAULT_REVIEW_FIX_ROUNDS } from '../../src/config.js';
import { DEFAULT_DAILY_USD } from '../../src/person-config.js';
import { UI_PORT } from '../../src/ui.js';

// The page says in its own words what the Articles and the code say, so what can go stale unseen is held here.
const page = readFileSync('website/inside/index.html', 'utf8');

const all = (pattern: RegExp): string[] => [...page.matchAll(pattern)].map((m) => m[1] ?? '');

describe('website/inside', () => {
	it('says the default limits the code has', () => {
		expect(all(/<dd>([^<]+)<\/dd>/g)).toEqual([
			`$${String(DEFAULT_LIMITS.ticketUsd)}`,
			String(DEFAULT_LIMITS.ticketMinutes),
			String(DEFAULT_LIMITS.fixRounds),
			String(DEFAULT_REVIEW_FIX_ROUNDS),
			`$${String(DEFAULT_DAILY_USD)}`
		]);
		expect(page).toContain(`after ${String(DEFAULT_LIMITS.fixRounds)} fix rounds`);
		expect(page).toContain(`127.0.0.1:${String(UI_PORT)}`);
	});

	it('names only files the repo has', () => {
		const files = all(/'((?:src|docs|schema)\/[^',]*)'/g);
		const adrs = all(/(\d{4,}-[a-z0-9-]+\.md)/g).map((name) => `docs/adr/${name}`);
		expect(files.length).toBeGreaterThan(30);
		expect(adrs.length).toBeGreaterThan(5);
		expect([...files, ...adrs].filter((f) => !existsSync(f))).toEqual([]);
	});

	it('links only to Articles the docs have', () => {
		const folders = [...all(/href="\.\.\/docs\/([^"#]+)\//g), ...all(/DOCS \+ '([^'#]+)\//g)];
		expect(folders.length).toBeGreaterThan(8);
		// a page's folder is its Article's name alone, also for one under learn/
		const pages = z
			.record(z.string(), z.unknown())
			.parse(JSON.parse(readFileSync('docs/pages.json', 'utf8')));
		expect(folders.filter((f) => !Object.hasOwn(pages, f))).toEqual([]);
	});
});
