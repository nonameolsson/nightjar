import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
	PICTURES,
	PICTURES_URL,
	PICTURE_NOW,
	byScenario,
	pictureAt,
	pictureFiles,
	type Picture
} from './pictures.js';

// the scenarios `npm run ui:dev` knows, read from its SCENARIOS list
const scenarios = (() => {
	const source = readFileSync('scripts/ui-dev.ts', 'utf8');
	const list = /const SCENARIOS = \[([^\]]*)\]/.exec(source)?.[1] ?? '';
	return [...list.matchAll(/'([a-z-]+)'/g)].map((m) => m[1]);
})();

describe('the pictures list', () => {
	it('names the views the Articles show, each once', () => {
		expect(PICTURES.map((p) => p.name)).toEqual([
			'today',
			'board',
			'drawer',
			'review-round',
			'conflict-fix',
			'fleet'
		]);
		expect(new Set(PICTURES.map((p) => p.name)).size).toBe(PICTURES.length);
	});

	it('shoots each from a ui:dev scenario, at a route of the page', () => {
		expect(scenarios).toContain('building');
		for (const p of PICTURES) {
			expect(scenarios).toContain(p.scenario);
			expect(p.route).toMatch(/^\/(#[a-z]+|features\/\d+)$/);
			expect(p.name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
			expect(p.name.endsWith('-dark')).toBe(false);
		}
	});

	it('opens the drawer of a building Feature for the drawer picture', () => {
		expect(PICTURES.find((p) => p.name === 'drawer')).toEqual({
			name: 'drawer',
			scenario: 'building',
			route: '/#board',
			drawer: '272'
		});
	});

	it('stands at a fixed instant', () => {
		expect(new Date(PICTURE_NOW).toISOString()).toBe(PICTURE_NOW);
	});

	it('groups the pictures by scenario in the list order, so each page starts once', () => {
		const groups = byScenario();
		expect([...groups.keys()]).toEqual(['building', 'review-round', 'conflict-fix', 'fleet']);
		expect(groups.get('building')?.map((p) => p.name)).toEqual(['today', 'board', 'drawer']);
	});

	it('writes a light and a dark file for each', () => {
		expect(pictureFiles('board')).toEqual({ light: 'board.png', dark: 'board-dark.png' });
	});
});

describe('pictureAt', () => {
	const list: Picture[] = [{ name: 'board', scenario: 'building', route: '/#board' }];

	it('finds a listed picture by its address on the site', () => {
		expect(pictureAt(`${PICTURES_URL}board.png`, list)).toEqual({ picture: list[0] });
	});

	it('says why a name the list lacks is none, naming the list', () => {
		expect(pictureAt(`${PICTURES_URL}gone.png`, list)).toEqual({
			unlisted:
				'a picture gone.png that scripts/site/pictures.ts does not list: name one of board.png'
		});
		expect(pictureAt(`${PICTURES_URL}board-dark.png`, list)).toHaveProperty('unlisted');
		expect(pictureAt(`${PICTURES_URL}board.jpg`, list)).toHaveProperty('unlisted');
	});

	it('leaves any other address alone', () => {
		expect(pictureAt('https://example.com/board.png', list)).toBeNull();
		expect(pictureAt('board.png', list)).toBeNull();
	});
});

describe('docs/articles', () => {
	it('shows every picture of the list in an Article', () => {
		const articles = readdirSync('docs/articles')
			.filter((f) => f.endsWith('.md'))
			.map((f) => readFileSync(`docs/articles/${f}`, 'utf8'))
			.join('\n');
		for (const p of PICTURES) expect(articles).toContain(`](${PICTURES_URL}${p.name}.png)`);
	});
});
