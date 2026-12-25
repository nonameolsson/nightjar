import { spawnSync } from 'node:child_process';
import { closeSync, mkdtempSync, openSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BUILD_STATE_WORDS } from '../../src/ui-fleet.js';
import { UI_NOW_ENV } from '../ui-dev-clock.js';
import { type Rgba, ratio } from './contrast.js';
import { PICTURES, PICTURES_URL, PICTURE_NOW, byScenario, pictureFiles } from './pictures.js';

const PACKAGE = join(import.meta.dirname, '..', '..');
const TSX = join(PACKAGE, 'node_modules', '.bin', 'tsx');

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
			'summary',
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
			expect(p.route).toMatch(/^\/(#[a-z]+|features\/\d+(#[a-z]+)?)$/);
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

	// the light and dark shots that show the Fleet's Build marks (line glyphs) with their words; the site job of CI shoots them on each pull request and keeps them as its `pictures` artifact
	it('shoots the Fleet from the fleet scenario, in light and dark, and CI keeps the shots for a reviewer', () => {
		expect(PICTURES.find((p) => p.name === 'fleet')).toEqual({
			name: 'fleet',
			scenario: 'fleet',
			route: '/#fleet'
		});
		expect(pictureFiles('fleet')).toEqual({ light: 'fleet.png', dark: 'fleet-dark.png' });
		const ci = readFileSync(join(PACKAGE, '.github', 'workflows', 'check.yml'), 'utf8');
		expect(ci).toMatch(
			/- run: npm run pictures -- --out site-dist\/pictures\n(?:\s*#.*\n)?\s*- uses: actions\/upload-artifact@v\d+\n\s*with:\n\s*name: pictures\n\s*path: site-dist\/pictures\n/
		);
	});

	// what the fleet shots are taken of: the page `ui:dev fleet` serves, which draws each Build's line glyph with its word beside it and inlines the glyphs for both schemes
	it('shoots a Fleet that draws each Build state it holds as its line glyph with its word', () => {
		// the page goes to a file, written whole before the script exits, where a pipe on macOS may be cut at its buffer by the exit
		const dir = mkdtempSync(join(tmpdir(), 'nightjar-fleet-page-'));
		const file = join(dir, 'page.html');
		const out = openSync(file, 'w');
		const got = (() => {
			try {
				return spawnSync(TSX, [join(PACKAGE, 'scripts', 'ui-dev.ts'), 'fleet', '--get', '/'], {
					cwd: PACKAGE,
					encoding: 'utf8',
					// the instant and zone the shots stand at, so the page reads no clock of the machine's
					env: { ...process.env, [UI_NOW_ENV]: PICTURE_NOW, TZ: 'UTC' },
					stdio: ['ignore', out, 'pipe'],
					timeout: 60_000
				});
			} finally {
				closeSync(out);
			}
		})();
		const page = readFileSync(file, 'utf8');
		rmSync(dir, { recursive: true, force: true });
		expect(got.status, got.stderr).toBe(0);
		expect(page).toContain('<tr class="fline" ');
		const drawn = [
			...page.matchAll(
				/<span class="bmark" data-bstate="(\w+)" aria-hidden="true"><\/span>([^<]*)/g
			)
		].map(([, state = '', word = '']) => [state, word.trim()] as const);
		const states = new Set(drawn.map(([state]) => state));
		// the scenario's Building lines (#272 Costly, #283 Stuck), a Stuck or Costly word after the state's, and its Handed back ones (#262, #270, each handed back for needs info), so the shot holds more than one line glyph
		expect(states).toContain('building');
		expect(states).toContain('handedBack');
		const words = new Map<string, string>(Object.entries(BUILD_STATE_WORDS));
		for (const [state, word] of drawn) expect(word, state).toBe(words.get(state));
		// a theme's colour token, read from the block the theme switch holds in the page's sheet
		const token = (theme: 'light' | 'dark', name: string): Rgba | undefined => {
			const block = new RegExp(`:root\\[data-theme="${theme}"\\] \\{([^}]*)\\}`).exec(page)?.[1];
			const hex = new RegExp(`--${name}: #([0-9a-f]{6});`).exec(block ?? '')?.[1];
			if (hex === undefined) return undefined;
			const [r = 0, g = 0, b = 0] = [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16));
			return [r, g, b, 1];
		};
		// the page's own sheet draws every state's glyph in one hue token, which the light and the dark shot each define, at AA's 3:1 for a mark against Paper (WCAG 1.4.11)
		for (const state of Object.keys(BUILD_STATE_WORDS)) {
			const hue = new RegExp(
				`\\.bmark\\[data-bstate="${state}"\\] \\{ --bh: var\\(--([a-z]+)\\); --glyph: url\\(`
			).exec(page)?.[1];
			expect(hue, state).toBeDefined();
			for (const theme of ['light', 'dark'] as const) {
				const mark = token(theme, hue ?? '');
				const paper = token(theme, 'bg');
				expect(mark, `${state} ${theme}`).toBeDefined();
				expect(paper, theme).toBeDefined();
				if (mark !== undefined && paper !== undefined)
					expect(ratio(mark, paper), `${state} ${theme}`).toBeGreaterThanOrEqual(3);
			}
		}
	}, 120_000);

	it('stands at a fixed instant', () => {
		expect(new Date(PICTURE_NOW).toISOString()).toBe(PICTURE_NOW);
	});

	it('groups the pictures by scenario in the list order, so each page starts once', () => {
		const groups = byScenario();
		expect([...groups.keys()]).toEqual([
			'building',
			'many-builds',
			'review-round',
			'conflict-fix',
			'fleet'
		]);
		expect(groups.get('building')?.map((p) => p.name)).toEqual(['today', 'board', 'drawer']);
	});

	it('writes a light and a dark file for each', () => {
		expect(pictureFiles('board')).toEqual({ light: 'board.png', dark: 'board-dark.png' });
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
