// The `wall` scenario of the dev page, as `npm run ui:dev -- wall --get /factory` serves it.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Window } from 'happy-dom';
import { beforeAll, describe, expect, it } from 'vitest';

const PACKAGE = join(import.meta.dirname, '..');
const TSX = join(PACKAGE, 'node_modules', '.bin', 'tsx');

describe('the wall scenario of the dev page', () => {
	let doc: Window['document'];
	beforeAll(() => {
		const got = spawnSync(
			TSX,
			[join(PACKAGE, 'scripts', 'ui-dev.ts'), 'wall', '--get', '/factory'],
			{ cwd: PACKAGE, encoding: 'utf8', timeout: 60_000 }
		);
		expect(got.status, got.stderr).toBe(0);
		doc = new Window({ url: 'http://127.0.0.1/factory' }).document;
		doc.write(got.stdout);
	}, 90_000);

	const groups = () =>
		[...doc.querySelectorAll('.fy-wall [data-group]')].map((g) => ({
			key: g.getAttribute('data-group'),
			count: Number(g.querySelector('h2 b')?.textContent),
			cut: g.querySelector('.fy-more') !== null
		}));

	it('serves 60 Features, some in every group, and more than a wall shows on the Shelf and merged alone', () => {
		expect(groups().reduce((sum, g) => sum + g.count, 0)).toBe(60);
		expect(groups().filter((g) => !(g.count > 0))).toEqual([]);
		expect(
			groups()
				.filter((g) => g.cut)
				.map((g) => g.key)
		).toEqual(['shelf', 'merged']);
	});

	it('serves a building Feature with no Ticket planned, and one each with none, some and all built', () => {
		const built = [...doc.querySelectorAll('[data-group="building"] .fy-win')].map(
			(w) => w.querySelector('.fy-built')?.textContent
		);
		expect(built).toEqual([undefined, '0/3', '1/3', '4/4']);
	});

	it('is a scenario the dev loop names', () => {
		expect(readFileSync(join(PACKAGE, 'docs', 'agents', 'dev-loop.md'), 'utf8')).toMatch(
			/npm run ui:dev \[[^\]]*\|wall\]/
		);
	});
});
