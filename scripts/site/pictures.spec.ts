import { spawnSync } from 'node:child_process';
import { closeSync, mkdtempSync, openSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { withStyles } from '../../src/fakes/page-style.js';
import { BUILD_STATE_WORDS } from '../../src/ui-fleet.js';
import { UI_NOW_ENV } from '../ui-dev-clock.js';
import { type Rgba, ratio } from './contrast.js';
import {
	PICTURES,
	PICTURES_URL,
	PICTURE_NOW,
	VIEWPORT,
	byScenario,
	pictureFiles
} from './pictures.js';
import { DRAWINGS, DRAWINGS_URL } from '../../src/handbook/pictures.js';

const PACKAGE = join(import.meta.dirname, '..', '..');
const TSX = join(PACKAGE, 'node_modules', '.bin', 'tsx');

// the scenarios `npm run ui:dev` knows, read from its SCENARIOS list
const scenarios = (() => {
	const source = readFileSync('scripts/ui-dev.ts', 'utf8');
	const list = /const SCENARIOS = \[([^\]]*)\]/.exec(source)?.[1] ?? '';
	return [...list.matchAll(/'([a-z-]+)'/g)].map((m) => m[1]);
})();

// What `ui:dev` serves at a route of a scenario, as the shots see it. The page goes to a file, written whole before the script exits, where a pipe on macOS may be cut at its buffer by the exit.
function pageOf(scenario: string, route: string): string {
	const dir = mkdtempSync(join(tmpdir(), 'nightjar-shot-page-'));
	const file = join(dir, 'page.html');
	const out = openSync(file, 'w');
	try {
		const got = spawnSync(TSX, [join(PACKAGE, 'scripts', 'ui-dev.ts'), scenario, '--get', route], {
			cwd: PACKAGE,
			encoding: 'utf8',
			// the instant and zone the shots stand at, so the page reads no clock of the machine's
			env: { ...process.env, [UI_NOW_ENV]: PICTURE_NOW, TZ: 'UTC' },
			stdio: ['ignore', out, 'pipe'],
			timeout: 60_000
		});
		expect(got.status, got.stderr).toBe(0);
		return readFileSync(file, 'utf8');
	} finally {
		closeSync(out);
		rmSync(dir, { recursive: true, force: true });
	}
}

// a theme's colour token, read from the block the theme switch holds in the page's sheet
function token(page: string, theme: 'light' | 'dark', name: string): Rgba | undefined {
	const block = new RegExp(`:root\\[data-theme="${theme}"\\] \\{([^}]*)\\}`).exec(page)?.[1];
	const hex = new RegExp(`--${name}: #([0-9a-f]{6});`).exec(block ?? '')?.[1];
	if (hex === undefined) return undefined;
	const [r = 0, g = 0, b = 0] = [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16));
	return [r, g, b, 1];
}

// how far a token stands from Paper in a theme, 0 where the sheet lacks either
function onPaper(page: string, theme: 'light' | 'dark', name: string): number {
	const [front, paper] = [token(page, theme, name), token(page, theme, 'bg')];
	return front === undefined || paper === undefined ? 0 : ratio(front, paper);
}

describe('the pictures list', () => {
	it('names the views the Articles show, each once', () => {
		expect(PICTURES.map((p) => p.name)).toEqual([
			'today',
			'board',
			'drawer',
			'table',
			'to-settle',
			'factory',
			'settings',
			'summary',
			'summary-phone',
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
			expect(p.route).toMatch(/^\/(#[a-z]+|factory|settings|features\/\d+(#[a-z]+)?)$/);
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
		const page = withStyles(pageOf('fleet', '/'));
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
		// the page's own sheet draws every state's glyph in one hue token, which the light and the dark shot each define, at AA's 3:1 for a mark against Paper (WCAG 1.4.11)
		for (const state of Object.keys(BUILD_STATE_WORDS)) {
			const hue = new RegExp(
				`\\.bmark\\[data-bstate="${state}"\\] \\{ --bh: var\\(--([a-z]+)\\); --glyph: url\\(`
			).exec(page)?.[1];
			expect(hue, state).toBeDefined();
			for (const theme of ['light', 'dark'] as const)
				expect(onPaper(page, theme, hue ?? ''), `${state} ${theme}`).toBeGreaterThanOrEqual(3);
		}
	}, 120_000);

	it('keeps a light and a dark shot of the Summary at 1280px and at 390px', () => {
		const shots = PICTURES.filter((p) => p.scenario === 'many-builds');
		expect(shots.map((p) => [p.route, (p.viewport ?? VIEWPORT).width])).toEqual([
			['/features/294', 1280],
			['/features/294', 390]
		]);
		expect(pictureFiles('summary-phone')).toEqual({
			light: 'summary-phone.png',
			dark: 'summary-phone-dark.png'
		});
	});

	// what the summary shots are taken of: a Feature built over four Builds, with smooth and troubled Tickets
	it('shoots a Summary that tells four Builds in six rows, and fits a desktop and a phone in light and dark', () => {
		const page = withStyles(pageOf('many-builds', '/features/294'));
		// as a person sees it: the marks and the words for a screen reader only left out
		const seen = (html: string) =>
			html
				.replace(/<svg.*?<\/svg>|<span class="sr">.*?<\/span>/g, '')
				.replace(/<[^>]*>/g, ' ')
				.replace(/\s+/g, ' ')
				.trim();
		expect(page).toMatch(/data-tab="summary"[^>]*aria-selected="true"/);
		expect(seen(/<h2 class="lb-head".*?<\/h2>/.exec(page)?.[0] ?? '')).toBe(
			'Draft pull request ready'
		);
		expect(seen(/<p class="lb-figures">.*?<\/p>/.exec(page)?.[0] ?? '')).toBe(
			'8 of 8 Tickets built · 1 problem left , 4 solved · $26.50, 1h 16m in Sessions · 4 Builds'
		);
		const story = /<ol class="lb-story".*?<\/ol>/.exec(page)?.[0] ?? '';
		const rows = story.split(/<\/(?:div|details)><\/li>/).map(seen);
		expect(rows.filter((row) => row !== '')).toEqual([
			'6 Tickets built without problems Ticket #1 Plans and prices Ticket #2 Add a card Ticket #3 Invoice history Ticket #5 Tax numbers Ticket #6 Seats on the team page Ticket #8 Cancel at the period’s end',
			'Ticket #4 Prorate a plan change Built Handed back in the 1st Build: its check failed after 3 fix rounds. Built in the 2nd, after your Go.',
			'Ticket #7 Retry a failed payment Built Red check in the 2nd Build, solved in 2 fix rounds.',
			'Polish Step Condition not met After 2 rounds in the 2nd Build: the invoice table still scrolls sideways on a phone.',
			'Review Approved Asked you 1 question in the 2nd Build, and you picked A. Approved in the 3rd.',
			'Pull request #394 on the map Draft opened Draft opened in the 2nd Build. A Feedback round answered 1 comment in the 3rd. A conflict with the base was fixed in the 4th.'
		]);

		// at 1280px how a part stands is a column at the row's right edge
		expect(page).toMatch(/\n\.lb-body \.lb-part \{[^}]*justify-content: space-between/);
		// at 390px it goes under the name, the tabs wrap and are a finger tall, and a long word breaks
		const within = (px: number) =>
			new RegExp(`\\n@media \\(max-width: ${String(px)}px\\) \\{\\n([\\s\\S]*?)\\n\\}`).exec(
				page
			)?.[1] ?? '';
		expect(within(760)).toMatch(/\.lb-body \.lb-part \{[^}]*flex-direction: column/);
		expect(within(760)).toMatch(/\.lb-body \.lb-tabs \[role="tab"\][^{}]*\{ min-height: 44px; \}/);
		expect(within(480)).toMatch(/\.lb-body \.lb-tabs \{[^}]*flex-wrap: wrap/);
		expect(page).toMatch(/\.lb-story \.lb-row \{[^}]*overflow-wrap: anywhere/);

		// in both themes its words hold AA's 4.5:1 on Paper, and its marks 3:1
		for (const theme of ['light', 'dark'] as const) {
			for (const words of ['ink', 'muted'])
				expect(onPaper(page, theme, words), `${words} ${theme}`).toBeGreaterThanOrEqual(4.5);
			for (const mark of ['built', 'fault', 'accent'])
				expect(onPaper(page, theme, mark), `${mark} ${theme}`).toBeGreaterThanOrEqual(3);
		}
	}, 120_000);

	it('stands at a fixed instant', () => {
		expect(new Date(PICTURE_NOW).toISOString()).toBe(PICTURE_NOW);
	});

	it('groups the pictures by scenario in the list order, so each page starts once', () => {
		const groups = byScenario();
		expect([...groups.keys()]).toEqual([
			'building',
			'causes',
			'steps',
			'wall',
			'many-builds',
			'review-round',
			'conflict-fix',
			'fleet'
		]);
		expect(groups.get('building')?.map((p) => p.name)).toEqual([
			'today',
			'board',
			'drawer',
			'settings'
		]);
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

	it('shows every listed drawing, whose file has the listed size and loads nothing', () => {
		const articles = readdirSync('docs/articles', { recursive: true, encoding: 'utf8' })
			.filter((f) => f.endsWith('.md'))
			.map((f) => readFileSync(`docs/articles/${f}`, 'utf8'))
			.join('\n');
		expect(readdirSync('website/drawings')).toEqual(DRAWINGS.map((d) => `${d.drawing}.svg`));
		for (const { drawing, viewport } of DRAWINGS) {
			expect(articles).toContain(`](${DRAWINGS_URL}${drawing}.svg)`);
			const svg = readFileSync(`website/drawings/${drawing}.svg`, 'utf8');
			expect(svg).toContain(
				`width="${String(viewport.width)}" height="${String(viewport.height)}"`
			);
			expect(svg).toContain('prefers-color-scheme: dark');
			expect(svg).not.toMatch(/(?:href=|url\()["']?(?:https?:|\.)/);
		}
	});
});
