import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Window } from 'happy-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ratio, type Rgba } from '../scripts/site/contrast.js';
import { CAUSE_FAMILIES, CAUSES } from './cause.js';
import { FakeTracker } from './fakes/tracker.js';
import { ownLogin } from './fakes/login.js';
import { escape } from './html.js';
import { fileSpend, ledgerPath, record } from './ledger.js';
import { measures } from './measures.js';
import { WINDOW_DAYS, windowMeasures } from './measures-window.js';
import type { Entry } from './spend.js';
import { readFactory } from './status-reader.js';
import { StatusFile } from './status.js';
import { noSessionPage, renderPanels } from './ui.js';
import { NO_LINKS, type Links } from './ui-links.js';
import { aboutCard } from './ui-logbook-map.js';
import { readUpcoming } from './ui-tracker.js';
import { workflowMain, workflowsMain } from './ui-workflows.js';

// the machine's own Claude login and its Pause never reach a page
ownLogin();
import { BUILD_STATE_WORDS } from './ui-fleet.js';
import { VIEWS } from './ui-views.js';
import { lookAnswer } from './ui-look.js';
import { SHEETS, STYLE } from './ui-style.js';

// a phone's shell, which has sizes and sheets of its own (ADR 0080)
const APP = readFileSync(new URL('./styles/app.css', import.meta.url), 'utf8');

// A `display` rule on a `tr` can outrank `tr[hidden] { display: none; }` and bring back a filtered row.
function rowDisplayFaults(css: string): string[] {
	const faults: string[] = [];
	for (const { selectorList, body } of styleRules(css)) {
		const display = /(?:^|[;\s{])display\s*:\s*([^;}]*)/.exec(body);
		// `display: none` hides a row, so it never brings one back
		if (!display || /^none\b/.test(display[1]?.trim() ?? '')) continue;
		for (const selector of splitTop(selectorList, /,/)) {
			if (hitsRow(selector)) faults.push(selector.replace(/\s+/g, ' ').trim());
		}
	}
	return faults;
}

// Two sRGB hexes mixed in Oklab as CSS `color-mix` does, `share` of the first.
function mixOklab(a = '#000000', b = '#000000', share = 0.5): string {
	const lab = (hex: string): number[] => {
		const [r = 0, g = 0, bl = 0] = [1, 3, 5].map((i) => {
			const c = parseInt(hex.slice(i, i + 2), 16) / 255;
			return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
		});
		const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * bl);
		const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * bl);
		const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * bl);
		return [
			0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
			1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
			0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
		];
	};
	const from = lab(b);
	const [L = 0, A = 0, B = 0] = lab(a).map((v, i) => v * share + (from[i] ?? 0) * (1 - share));
	const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
	const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
	const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
	return `#${[
		4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
		-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
		-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s
	]
		.map((c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055))
		.map((c) => Math.round(Math.min(1, Math.max(0, c)) * 255))
		.map((c) => c.toString(16).padStart(2, '0'))
		.join('')}`;
}

// Every style rule of the stylesheet, however many lines it takes, with those inside @media, @supports, @layer and @container; other at-rule blocks (@font-face, @keyframes) hold no selector a row can match.
function styleRules(css: string): { selectorList: string; body: string }[] {
	const rules: { selectorList: string; body: string }[] = [];
	const walk = (text: string): void => {
		let start = 0;
		let i = 0;
		while (i < text.length) {
			const c = text[i];
			if (c === '"' || c === "'") {
				i = endOfString(text, i);
			} else if (c === ';') {
				start = ++i; // an at-rule with no block, such as @import
			} else if (c === '{') {
				const close = matchingBrace(text, i);
				const prelude = text.slice(start, i).trim();
				const inner = text.slice(i + 1, close);
				if (!prelude.startsWith('@')) rules.push({ selectorList: prelude, body: inner });
				else if (/^@(?:media|supports|layer|container)\b/.test(prelude)) walk(inner);
				start = i = close + 1;
			} else {
				i++;
			}
		}
	};
	walk(css.replace(/\/\*[\s\S]*?\*\//g, ''));
	return rules;
}

// The index just past the string that opens at `open`.
function endOfString(text: string, open: number): number {
	let i = open + 1;
	while (i < text.length && text[i] !== text[open]) i += text[i] === '\\' ? 2 : 1;
	return i + 1;
}

// The index of the `}` that closes the `{` at `open`, or the end of the text when none does.
function matchingBrace(text: string, open: number): number {
	let depth = 0;
	let i = open;
	while (i < text.length) {
		const c = text[i];
		if (c === '"' || c === "'") {
			i = endOfString(text, i);
			continue;
		}
		if (c === '{') depth++;
		else if (c === '}' && --depth === 0) return i;
		i++;
	}
	return text.length;
}

// Whether the selector's last compound is a `tr` without `:not([hidden])`, or an `:is()`/`:where()` list holding one.
function hitsRow(selector: string): boolean {
	const compound = lastCompound(selector);
	if (/^tr(?![\w-])/.test(compound) && !compound.includes(':not([hidden])')) return true;
	for (const match of compound.matchAll(/:(?:is|where)\(/g)) {
		const open = match.index + match[0].length;
		let depth = 1;
		let end = open;
		while (end < compound.length && depth > 0) {
			if (compound[end] === '(') depth++;
			else if (compound[end] === ')') depth--;
			end++;
		}
		if (splitTop(compound.slice(open, end - 1), /,/).some(hitsRow)) return true;
	}
	return false;
}

// Split at the characters `sep` matches, outside parentheses and brackets.
function splitTop(text: string, sep: RegExp): string[] {
	const parts: string[] = [];
	let depth = 0;
	let start = 0;
	for (let i = 0; i < text.length; i++) {
		const c = text[i] ?? '';
		if (c === '(' || c === '[') depth++;
		else if (c === ')' || c === ']') depth--;
		else if (depth === 0 && sep.test(c)) {
			parts.push(text.slice(start, i));
			start = i + 1;
		}
	}
	parts.push(text.slice(start));
	return parts;
}

function lastCompound(selector: string): string {
	const compounds = splitTop(selector, /[\s>+~]/).filter((part) => part !== '');
	return compounds[compounds.length - 1] ?? '';
}

// The classes, ids and attributes the stylesheet's selectors name that no code draws, given that code: each as the selector writes it (`.wf-old`, `#gone`, `[data-old`). A name counts as drawn where the code holds it as a word, as a `dataset` property (`data-armed` as `dataset.armed`), or as a template's prefix and the rest of its name (`.tk-keyword` from `tk-${kind}` and a `'keyword'`). Element names, pseudo-classes and what an attribute holds are not checked.
function undrawnSelectors(css: string, code: string): string[] {
	const names = new Set<string>();
	for (const { selectorList } of styleRules(css)) {
		const selectors = selectorList.replace(/"[^"]*"|'[^']*'/g, '""');
		for (const [, mark = '', name = ''] of selectors.matchAll(/([.#[])(-?[_a-zA-Z][\w-]*)/g)) {
			// a keyframe's from and to, and a number such as 0.5, are no names
			if (mark !== '.' || !/^\d/.test(name)) names.add(mark + name);
		}
	}
	const word = (name: string) =>
		new RegExp(`(?<![\\w-])${name.replace(/-/g, '\\-')}(?![\\w-])`).test(code);
	const prefixes = [...new Set([...code.matchAll(/([a-z][\w-]*-)\$\{/g)].map(([, p = '']) => p))];
	const dataset = (name: string) => {
		const key = name.slice('data-'.length).replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
		return new RegExp(`dataset(?:\\.${key}\\b|\\[['"]${key}['"]\\])`).test(code);
	};
	return [...names].filter((selector) => {
		const name = selector.slice(1);
		if (word(name)) return false;
		if (prefixes.some((p) => name.startsWith(p) && word(name.slice(p.length)))) return false;
		return !(name.startsWith('data-') && dataset(name));
	});
}

// The code that draws `nightjar ui`: every module under src/ but the specs, the fakes and the stylesheet's own, with whole-line comments left out, so a name a comment mentions is not drawn.
function drawingCode(): string {
	return readdirSync(new URL('./', import.meta.url), { recursive: true, encoding: 'utf8' })
		.filter(
			(file) =>
				file.endsWith('.ts') &&
				!file.includes('.spec.') &&
				!file.startsWith('fakes/') &&
				file !== 'ui-style.ts'
		)
		.map((file) =>
			readFileSync(new URL(`./${file}`, import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, '')
		)
		.join('\n');
}

// The page-level checks (hit areas, the type ramp, Hue-Plus-Shape) read the stylesheet as served, in ui.spec.ts.
describe('the page stylesheet', () => {
	it('gives every place an icon and a hue of its own, drawn once, which any element that names the place takes', () => {
		const places = [
			'today',
			'board',
			'table',
			'overview',
			'fleet',
			'measures',
			'survey',
			'workflows',
			'changelog',
			'tracker',
			'pull'
		];
		for (const place of places) {
			expect(STYLE).toMatch(new RegExp(`--ico-${place}: url\\("data:image/svg\\+xml,`));
			expect(STYLE).toMatch(
				new RegExp(
					`\\[data-place="${place}"\\]\\) \\{ --ico: var\\(--ico-${place}\\); --nav: var\\(--(nav-\\w+|accent)\\); \\}`
				)
			);
		}
		expect(STYLE).toContain(':is(a, .how-title)[data-place]::before { background: var(--nav);');
	});

	it('lets no rule set display on a table row without :not([hidden]), which would bring back a filtered row', () => {
		expect(rowDisplayFaults('.table tbody tr { display: grid; }')).toEqual(['.table tbody tr']);
		expect(rowDisplayFaults('.table tbody tr:not([hidden]) { display: grid; }')).toEqual([]);
		expect(rowDisplayFaults('tr[hidden] { display: none; }')).toEqual([]);
		expect(rowDisplayFaults('.a td, .b > tr.x { display: flex; }')).toEqual(['.b > tr.x']);
		expect(rowDisplayFaults('.fleet tbody > tr.fwhy { display: none; }')).toEqual([]);
		expect(rowDisplayFaults('tr > td { display: block; }')).toEqual([]);
		expect(rowDisplayFaults('.t tr { color: red; }')).toEqual([]);
		expect(rowDisplayFaults('@media (max-width: 600px) {\n\t.t tr { display: grid; }\n}')).toEqual([
			'.t tr'
		]);
		expect(
			rowDisplayFaults('@media (max-width: 600px) {\n\t.t tr:not([hidden]) { display: grid; }\n}')
		).toEqual([]);
		expect(rowDisplayFaults('.w :is(table, tr, td) { display: block; }')).toEqual([
			'.w :is(table, tr, td)'
		]);
		expect(rowDisplayFaults('.w :is(table, tr:not([hidden]), td) { display: block; }')).toEqual([]);
		// a rule over several lines, in a block over several lines, and one after a string holding a brace
		expect(rowDisplayFaults('.t td,\n.t tr {\n\tcolor: red;\n\tdisplay: grid;\n}')).toEqual([
			'.t tr'
		]);
		expect(
			rowDisplayFaults('@media (max-width: 600px) {\n\t.t tr\n\t{\n\t\tdisplay: flex\n\t}\n}')
		).toEqual(['.t tr']);
		expect(rowDisplayFaults('.q::before { content: "}"; }\n.t tr { display: grid; }')).toEqual([
			'.t tr'
		]);
		expect(rowDisplayFaults('@font-face { font-family: x; }\n.t tr { display: grid; }')).toEqual([
			'.t tr'
		]);
		expect(rowDisplayFaults(STYLE)).toEqual([]);
	});

	it('holds light tokens on :root and dark ones under the machine’s dark scheme, and the same two under a theme the switch holds', () => {
		expect(STYLE).toMatch(/^:root \{ color-scheme: light;/m);
		expect(STYLE).toContain('@media (prefers-color-scheme: dark) {\n:root { color-scheme: dark;');
		// a held theme's tokens are the scheme's, word for word, so the two never drift
		const block = (re: RegExp) => re.exec(STYLE)?.[1] ?? 'missing';
		const light = block(/^:root \{ color-scheme: light; (--canvas.*?) --sans:/m);
		expect(block(/^:root\[data-theme="light"\] \{ color-scheme: light; (.*) \}$/m)).toBe(light);
		expect(block(/^:root\[data-theme="dark"\] \{ color-scheme: dark; (.*) \}$/m)).toBe(
			block(/^:root \{ color-scheme: dark; (.*) \}$/m)
		);
	});

	it('has no banner and draws no image but the data: icon mask, and asks for a file only for the Dusk look', () => {
		expect(STYLE).not.toContain('.banner');
		expect(STYLE).not.toContain('background-image');
		const files = [...STYLE.matchAll(/url\("(?!data:)([^"]*)"\)/g)].map((m) => m[1] ?? '');
		expect(STYLE).not.toMatch(/url\((?!")/);
		expect(new Set(files)).toEqual(
			new Set([
				'/look/schibsted-grotesk-latin.woff2',
				'/look/fragment-mono-400-latin.woff2',
				'/look/bird.svg',
				'/look/bird-asleep.svg'
			])
		);
		// each is one the page serves
		for (const file of files) expect(lookAnswer(file), file).not.toBeNull();
	});

	it("sets a Helper's Moves apart with a tint, not a side stripe", () => {
		expect(STYLE).toMatch(/^\.tx-helper \{[^}]*background: color-mix/m);
		expect(STYLE).toMatch(/^\.log \.call > \.helper \{[^}]*background: color-mix/m);
		expect(STYLE).not.toMatch(/\.(tx-)?helper[^{]*\{[^}]*border-(left|inline-start)/);
	});

	it('sets a Workflow’s description in Ink under its name, and clear of the header on its own page', () => {
		expect(STYLE).toMatch(/^\.wf-desc \{[^}]*max-width: 75ch;/m);
		expect(STYLE).not.toMatch(/^\.wf-desc \{[^}]*color: var\(--muted\)/m);
		expect(STYLE).toMatch(/^header \+ \.wf-desc \{ margin: 0 0 var\(--space-4\); \}/m);
	});

	it('sets the Workflow templates apart under their own heading, a template’s name as large as a Workflow’s, and its entry in Ink with no box round it', () => {
		expect(STYLE).toMatch(/^\.wf-templates \{ margin-top: var\(--space-8\); \}/m);
		expect(STYLE).toMatch(/^\.wf-row :is\(h2, h3\) \{[^}]*font-size: var\(--text-lg\);/m);
		expect(STYLE).toMatch(/^\.wf-entry \{ border-top: 1px solid var\(--line\);/m);
		expect(STYLE).not.toMatch(/^\.wf-entry \{[^}]*border-radius/m);
		// the heading stands above the rows' names, and the entry keeps its 12px under its heading as a card's content does
		expect(STYLE).toMatch(/^\.wf-templates > h2 \{[^}]*font-size: var\(--text-xl\);/m);
		expect(STYLE).toMatch(/^\.wf-entry > h2 \+ \* \{ margin-top: var\(--space-3\); \}/m);
		// the pill an "added" and a "template" mark wears
		expect(STYLE).toMatch(/^\.wf-pill \{/m);
		expect(STYLE).toMatch(/^\.wf-paste pre \{ color: var\(--ink\);[^}]*tab-size: 2;/m);
	});

	it('has no theme switch', () => {
		expect(STYLE).not.toContain('#themes');
	});

	it('keeps the mark in the sidebar of every page at every width but a phone’s, whose tab bar has no room for it', () => {
		expect(STYLE).toMatch(/^\.mark \{/m);
		expect(STYLE.replace(APP, '')).not.toMatch(/\.mark[^{]*\{[^}]*display: none/);
	});

	it('keeps the trail to one line, its second part ellipsized in a block box (a flex box drops text-overflow), and the rest unshrunk', () => {
		const rule = (selector: string) =>
			new RegExp(`^${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`, 'm').exec(
				STYLE
			)?.[1] ?? '';
		expect(rule('.trail ol')).not.toContain('flex-wrap: wrap');
		expect(rule('.trail a')).toContain('display: block;');
		expect(rule('.trail a')).toContain('text-overflow: ellipsis;');
		expect(rule('.trail li')).toContain('flex: none;');
		expect(rule('.trail li:nth-child(2)')).toContain('flex: 0 1 auto;');
	});

	it('wraps the long values of a Session’s head anywhere rather than cutting them: the resume command, each refused call, a pane’s output', () => {
		expect(STYLE).toMatch(
			/^\.resume code \{[^}]*overflow-wrap: anywhere;[^}]*white-space: pre-wrap;/m
		);
		expect(STYLE).toMatch(
			/^\.run \.refused dd > code \{ display: block;[^}]*overflow-wrap: anywhere;/m
		);
		expect(STYLE).toMatch(/^\.tx-detail pre \{[^}]*overflow-wrap: anywhere;/m);
		// the Code host's links in the head are underlined, as the Logbook's is
		expect(STYLE).toMatch(/^\.run \.more a\.ext \{ text-decoration: underline;/m);
	});

	it('marks a Session’s end beside its Outcome, names Refused as the timeline’s tag does, and fills its Give the Go as the page’s one filled button', () => {
		expect(STYLE).toContain('.run dd[data-end="done"]::before { background: var(--built); }');
		expect(STYLE).toMatch(/^\.run dd\[data-end="failed"\]::before \{[^}]*var\(--fault\)/m);
		expect(STYLE).toMatch(/^\.run \.refused dt \{ background: var\(--ask-bg\);/m);
		expect(STYLE).toMatch(/^\.sactions button\.fact\.go \{ background: var\(--accent\);/m);
		expect(STYLE).toMatch(
			/^\.tx-results-list > li:is\(\[data-result="check"\], \[data-result="quick"\]\) > h3::before \{/m
		);
	});

	it('keeps one meaning per mark: green for done alone, a changed file a Muted square, the head’s red lead Failed’s ring', () => {
		expect(STYLE).toContain('.log > li.say.changed, .tx-passage.changed { --mk: var(--muted); }');
		expect(STYLE).toMatch(
			/^\.log > li\.say\.changed::before, \.tx-passage\.changed::before \{ border-radius: 1\.5px;/m
		);
		expect(STYLE).not.toMatch(/\.change[d]?\b[^{]*\{[^}]*var\(--built\)/);
		expect(STYLE).toMatch(/^\.verdict a \{[^}]*color: var\(--fault\);/m);
		expect(STYLE).toMatch(
			/^\.verdict a::before \{[^}]*box-shadow: inset 0 0 0 1\.5px var\(--fault\);/m
		);
		// a running Session's times do not jump as they tick, and Stuck takes no room until it is
		expect(STYLE).toContain('header .alive time { font-variant-numeric: tabular-nums; }');
		expect(STYLE).toContain('header span.stuck:empty { display: none; }');
	});

	it('underlines a link in a spec, as the page’s other text links are', () => {
		expect(STYLE).toMatch(/[,{]?\s?\.md a\.ext[^{]*\{ text-decoration: underline; \}/);
	});

	it('underlines the id in a card’s "Waits on Feature" line as a title’s is, and keeps the line’s ink as the Muted facts', () => {
		expect(STYLE).toContain(
			':is(.who, .col-title, .waits) button.open { font-weight: 500; text-decoration: underline 1px transparent;'
		);
		expect(STYLE).toContain(
			':is(.who, .col-title, .waits) button.open:hover { text-decoration-color: currentColor; }'
		);
		// the line is a Muted fact among the others: no rule of its own sets its ink
		expect(STYLE).not.toMatch(/^\.waits\b/m);
		expect(STYLE).not.toMatch(/^p\.waits\b/m);
	});

	it('sets a Shelf card’s date apart from its Give the Go, a Waiting on you card’s actions apart from each other, and a Pull request card’s link apart from its time, on the Board and on Today', () => {
		expect(STYLE).toContain(
			'.mat:is([data-state="shelf"], [data-state="waiting"], [data-state="pull"]) .clock, .band .entry.pull .clock { align-items: center; display: flex; flex-wrap: wrap; gap: var(--space-1) var(--space-3);'
		);
		// the time and cost stay together when they wrap under the link
		expect(STYLE).toContain(
			'.entry.pull .clock > span, .mat .clock > span:not(.goact) { white-space: nowrap; }'
		);
		expect(STYLE).toContain(
			'.now p.merged-pr { align-items: center; display: flex; flex-wrap: wrap; gap: var(--space-1) var(--space-3); }'
		);
	});

	it('draws a Build’s state as a line glyph and Merged as a bare check, so a filled shape says a Standing and no Standing wears the “you” disc', () => {
		const rule = (selector: string) =>
			STYLE.split('\n').find((l) => l.startsWith(`${selector} {`)) ?? '';
		// the glyph is a mask on the mark's ::before, so the box keeps the latest Build's underline on its ::after
		expect(rule('.bmark::before')).toContain('mask: var(--glyph) center / 100% 100% no-repeat;');
		const glyphs = Object.keys(BUILD_STATE_WORDS).map((state) => {
			const line = rule(`.bmark[data-bstate="${state}"]`);
			// a Standing is told by a gradient, a clip or a turn; a Build's mark by its stroke
			expect(line, state).not.toMatch(/gradient|clip-path|rotate\(|border/);
			return /--glyph: (url\("data:image\/svg\+xml,[^"]*"\))/.exec(line)?.[1];
		});
		expect(glyphs.every((g) => g !== undefined)).toBe(true);
		expect(new Set(glyphs).size).toBe(Object.keys(BUILD_STATE_WORDS).length);
		// the latest Build's mark is underlined in Ink, never ringed: a ringed cross is the red Pull checks fact's silhouette
		expect(STYLE).not.toMatch(/\[data-last\][^{]*\.bmark \{[^}]*outline/);
		expect(STYLE).toMatch(
			/\.fleet \.buildrun \[data-last\] \.bmark::after, [^{]*\{[^}]*background: var\(--ink\);[^}]*height: 1\.5px;/
		);
		// Merged's mark everywhere a Standing is drawn is one check in Ink, not a disc: each in its own page's sheet, after that sheet's disc, so it outranks the disc at equal weight
		const merged: [check: string, disc: string, sheet: string][] = [
			['.mat[data-state="merged"] .tab::before', '.tab::before', 'cards'],
			['tr:is([data-group="merged"], [data-state="merged"]) .gm', '.gm', 'cards'],
			[
				'.band .entry.merged .now .label::before',
				'.band .entry:is(.pull, .merged) .now .label::before',
				'today'
			],
			[
				'.overview section#merged > h2::before',
				'.overview section:is(#current, #shelf, #queue, #waiting, #pull, #merged) > h2::before',
				'overview'
			],
			['.stage[data-shape="merged"] .shape', '.shape', 'measures'],
			['.track .here.merged .tm', '.track .here .tm', 'drawer'],
			['.prk.merged', '.prk', 'fleet']
		];
		for (const [selector, disc, sheet] of merged) {
			const css = readFileSync(new URL(`./styles/${sheet}.css`, import.meta.url), 'utf8');
			const check = css.split('\n').find((l) => l.startsWith(`${selector} {`)) ?? '';
			expect(check, selector).toContain(
				'background: var(--ink); border: 0; border-radius: 0; mask: url("data:image/svg+xml,'
			);
			expect(check, selector).toContain("%3Cpath d='M1.5 5.4 4 8l4.5-6'/%3E");
			expect(check, selector).not.toContain('circle');
			const at = STYLE.indexOf(`\n${disc} {`);
			expect(at, disc).toBeGreaterThanOrEqual(0);
			expect(STYLE.indexOf(check), selector).toBeGreaterThan(at);
		}
		expect(STYLE).not.toMatch(/\.prk\.merged \{[^}]*border-radius: 50%/);
		// a draft is a folded page and a published pull request a flag, each a mask of its own, never a dashed ring or a rounded square
		const draft = rule('.prk.draft');
		const published = rule('.prk.published');
		expect(draft).toContain('background: var(--gray); border: 0; border-radius: 0; mask: url(');
		expect(published).toContain(
			'background: var(--built); border: 0; border-radius: 0; mask: url('
		);
		expect(draft).not.toMatch(/dashed|50%/);
		expect(draft).not.toBe(published);
		expect(rule('.mover.you .mv')).toContain('background: var(--ink); border-radius: 50%;');
	});

	it('lists every Build state once in DESIGN.md’s Marks table, with a shape that no other mark has, and Merged’s check apart from the “you” disc', () => {
		const design = readFileSync(new URL('../DESIGN.md', import.meta.url), 'utf8');
		const rows = design
			.split('\n')
			.filter((l) => /^\| .* \|$/.test(l) && !l.startsWith('| ---') && !l.startsWith('| Mark |'))
			.map((l) =>
				l
					.split('|')
					.slice(1, -1)
					.map((c) => c.trim())
			);
		const shape = (mark: string, kind: string) =>
			rows.filter(([m, k]) => m === mark && k === kind).map(([, , s]) => s);
		const others = (kind: string) => rows.filter(([, k]) => k !== kind).map(([, , s]) => s);
		const builds = Object.values(BUILD_STATE_WORDS).map((word) => shape(word, 'Build'));
		for (const found of builds) expect(found).toHaveLength(1);
		const buildShapes = builds.map(([s]) => s);
		expect(new Set(buildShapes).size).toBe(buildShapes.length);
		// each Build state's shape differs from every Standing, mover, Ticket, trouble and pull request mark
		for (const s of buildShapes) expect(others('Build')).not.toContain(s);
		expect(shape('Merged', 'Standing')).toEqual(['bare check']);
		expect(shape('you', 'Mover')).toEqual(['filled disc']);
		expect(shape('Merged', 'Pull request')).toEqual(shape('Merged', 'Standing'));
		// a draft and a published pull request share no shape with any other mark: not Queue's rounded square, not a Ticket not started's dashed ring
		for (const kind of ['Draft', 'Published']) {
			const [own] = shape(kind, 'Pull request');
			expect(own, kind).toBeDefined();
			expect(
				rows.filter(([m, k]) => !(m === kind && k === 'Pull request')).map(([, , s]) => s),
				kind
			).not.toContain(own);
		}
		// every Standing has its row
		for (const word of ['Shelf', 'Queue', 'Building', 'Waiting on you', 'Pull request', 'Merged'])
			expect(shape(word, 'Standing'), word).toHaveLength(1);
	});

	it('sets a pull request’s facts that stand in the way on their hue’s wash in Ink, the mark in the hue, and gives each Standing’s head row in the Table its own mark', () => {
		expect(STYLE).toMatch(
			/^\.pf:is\(\.cf, \.red, \.ask\) \{ --f: var\(--fault\); background: color-mix\(in oklab, var\(--f\) var\(--wash-strong\), var\(--bg\)\);[^}]*color: var\(--ink\);/m
		);
		expect(STYLE).toContain('.pf.ask { --f: var(--ask); }');
		expect(STYLE).toContain('.pf:is(.cf, .red) .fm { color: var(--fault); }');
		// a head row's mark differs in shape for each Standing, as the Overview's do
		for (const state of ['shelf', 'queue', 'building', 'waiting', 'pull'])
			expect(STYLE).toContain(`tr:is([data-group="${state}"], [data-state="${state}"]) .gm {`);
		expect(STYLE).toContain(
			'tr:is([data-state="pull"], [data-group="pull"]) { --h: var(--built); }'
		);
		// on a phone a head row is a line of its own, not a grid of cells
		const phone = STYLE.split('@media (max-width: 760px) {')[1]?.split('\n}')[0] ?? '';
		expect(phone).toContain(
			'.table tbody tr.group:not([hidden]) { display: block; height: auto; }'
		);
		expect(phone).toContain('.table tbody tr[data-state]:not([hidden]) {');
	});

	it('puts Pull request’s tally on a line of its own where the Board’s Mats are columns, and hides it on a folded Mat', () => {
		const columns = STYLE.split('@container board (min-width: 1080px) {')[1]?.split('\n}')[0] ?? '';
		expect(columns).toContain('.mat .facts-tally { order: 1; width: 100%; }');
		expect(STYLE).toContain('.mat[data-folded="true"] .facts-tally { display: none; }');
		// a card’s facts wrap inside a narrow Mat
		expect(STYLE).toContain('.facts .pf { white-space: normal; }');
	});

	it('draws the Fleet’s pull request facts with the one set of marks, set off from the Standing and the draft’s word', () => {
		// the Sweep grid's own check marks gave way to the facts' marks every view draws
		expect(STYLE).not.toContain('.cmark');
		expect(STYLE).toContain('.fleet td.col-state .pfs { margin-left: var(--space-1_5); }');
		expect(STYLE).toContain('.fleet td.col-draft .prk { margin-right: var(--space-1_5);');
	});

	it('sets the Logbook’s pull request facts on a wrapping line under its link, and spaces the conflict chip from its sentence', () => {
		expect(STYLE).toContain(
			'.lb-body .wf-sum .pfs { display: flex; flex-wrap: wrap; gap: var(--space-1_5); margin-top: var(--space-1_5); }'
		);
		expect(STYLE).toContain('.lb-body .wf-sum .pfs .pf + .pf { margin-left: 0; }');
		expect(STYLE).toContain('.lb-note .pf { margin-right: var(--space-1); }');
	});

	it('draws the failed Pull checks’ heading on the Feature page as in the drawer', () => {
		expect(STYLE).toMatch(/^:is\(#feature, \.fy-open, \.dfailed\) h3 \{[^}]*var\(--text-md\)/m);
		expect(STYLE).toMatch(/^:is\(#feature, \.fy-open, \.dfailed\) h3 small,/m);
		expect(STYLE).toContain('[data-look="dusk2"] :is(#feature, .fy-open, .dfailed) h3 {');
		expect(STYLE).toMatch(/section, \.dfailed \{ margin-top: var\(--space-5\); \}/);
	});

	it('marks a Lost row that answered a pull request’s fact in Fault Red, set off from its name', () => {
		expect(STYLE).toContain(
			'.lost .what .fm { color: var(--fault); margin-right: var(--space-1_5); vertical-align: -2px; }'
		);
	});

	it('leaves Done’s Tickets and cost split to the Board, so Building starts sooner', () => {
		expect(STYLE).toContain(
			'.band:is([data-band="yours"], [data-band="done"]) .eggcell, .band[data-band="done"] .entry > details.cost { display: none; }'
		);
	});

	it('draws the Measures bars, columns and baseline in one Ink mix strong enough for a graphic on Paper in both schemes', () => {
		// 55% Ink measures 3.49:1 on light Paper and 4.03:1 on dark, over WCAG 1.4.11's 3:1
		expect(STYLE).toContain('--bar: color-mix(in oklab, var(--ink) 55%, var(--bg));');
		expect(STYLE).toContain('.lostbar i, .meter i { background: var(--bar);');
		expect(STYLE).toContain('.columns li i { background: var(--bar);');
		expect(STYLE).toMatch(/\.columns \{[^}]*border-bottom: 1px solid var\(--bar\);/);
		expect(STYLE).not.toMatch(/color-mix\(in oklab, var\(--ink\) 45%/);
	});

	it('reaches a figure’s definition by a box around its name, so the figure does not move and the focus ring keeps to the name', () => {
		expect(STYLE).toContain(
			'.define > summary::after { content: ""; inset: -4px 0; position: absolute; }'
		);
		const touch = STYLE.split('@media (pointer: coarse) {')[1]?.split('\n}')[0] ?? '';
		expect(touch).toContain('.define > summary::after { inset-block: -14px; }');
	});

	it('marks the picked period as the Table’s chips mark a pressed one, with an edge of at least 3:1 and no outline that would hide the focus ring', () => {
		// Muted on Surface 3 measures 5.0:1 light and 5.5:1 dark; on the switch's Surface 2, 5.5:1 and 6.1:1
		const pressed = STYLE.match(/^\.windows button\[aria-pressed="true"\] \{([^}]*)\}/m)?.[1] ?? '';
		expect(pressed).toContain('background: var(--surface-3);');
		expect(pressed).toContain('border-color: var(--muted);');
		expect(pressed).not.toContain('outline');
		// every period button keeps a 1px edge, so pressing one does not move the others
		expect(STYLE).toMatch(/^\.windows button \{[^}]*border: 1px solid transparent;/m);
		expect(STYLE).not.toMatch(/\.windows button[^{]*\{[^}]*outline/);
	});

	it('runs every Measures section to one right edge, its prose at a readable measure inside it', () => {
		expect(STYLE).toMatch(/^\.measures \{[^}]*max-width: 76rem;/m);
		const measures = STYLE.slice(STYLE.indexOf('.measures {'), STYLE.indexOf('.entry > .who {'));
		expect(measures).not.toContain('60rem');
		// about 75 characters a line: a ch is the width of a 0, wider than Inter's average letter
		expect(measures).toMatch(/\.measures \.lede \{[^}]*max-width: 58ch;/);
		expect(measures).toMatch(/\.lost \.fix \{[^}]*max-width: 58ch;/);
	});

	it('caps a Lost row’s name, and ends its items’ dollars where its amount ends', () => {
		expect(STYLE).toContain(
			'grid-template-columns: 12px minmax(0, 25rem) 6rem 9.5rem 6.5rem minmax(9rem, 1fr);'
		);
		expect(STYLE).toContain(
			'.lost .body > .items, .lost .rest { max-width: min(calc(40.5rem + 32px), calc(100% - 15.5rem - 32px)); }'
		);
		const phone = STYLE.split('@media (max-width: 760px) {')[1]?.split('\n}')[0] ?? '';
		// a phone has no amount column to end under, so the items take the row's width rather than a few letters of it
		expect(phone).toContain('.lost .body > .items, .lost .rest { max-width: none; }');
		// a phone drops a bar under 5% rather than draw a stray tick
		expect(phone).toContain('.lostbar[data-small], .meter i[data-small] { display: none; }');
		// and a ranked bar goes under its name, as wide as the name's column, not a 40px track beside it
		expect(phone).toContain('.ranked .meter { align-self: start; grid-column: 1; grid-row: 2; }');
	});

	it('keeps the money’s dollars down one edge and a Retro’s table off the side of a phone', () => {
		// one list over the other, each sharing its columns, so the dollars line up and a long note does not squeeze the bar
		expect(STYLE).toContain(
			'.mspend { display: grid; gap: var(--space-1); grid-template-columns: minmax(0, 1fr); }'
		);
		expect(STYLE).toContain('.ranked li { grid-column: 1 / -1; grid-template-columns: subgrid; }');
		// a Retro's side is one line where the page is wide
		expect(STYLE).toContain('.retros td small { float: left; margin-right: var(--space-3); }');
		// the global 40px row height does not hold a Retro's row
		expect(STYLE).toContain(
			'.retros tbody tr { border-top: 1px solid var(--line); height: auto; }'
		);
		const phone = STYLE.split('@media (max-width: 760px) {')[1]?.split('\n}')[0] ?? '';
		// and on a phone the table stacks, each measure's name over its Before, After and change
		expect(phone).toContain('.retros :is(table, thead, tbody) { display: block; }');
		expect(phone).toContain('.retros tbody th { grid-column: 1 / -1; min-width: 0; }');
	});

	it('draws the Logbook page without boxes, its rules held to .lb-body so the Workflows pages keep theirs', () => {
		// the cards lose their border, and on Details one follows another under a Hairline
		expect(STYLE).toContain('.lb-body .wf-card { border: 0; border-radius: 0; padding: 0; }');
		expect(STYLE).toMatch(
			/^\.lb-body \.wf-card \+ \.wf-card \{ border-top: 1px solid var\(--line\);/m
		);
		// nothing is left of the side card
		expect(STYLE).not.toMatch(/\.lb-body[^{]*\.wf-side/);
		// the open part's facts are one Muted line, and its panel lays out only while shown, so `hidden` still hides it
		expect(STYLE).toMatch(/^\.lb-body \.wf-facts \{[^}]*color: var\(--muted\); display: flex;/m);
		expect(STYLE).toContain('.lb-body .wf-box:not([hidden]) {');
		expect(STYLE).not.toMatch(/^\.lb-body \.wf-box \{[^}]*display:/m);
		// every rule of the page's names .lb-body, never a bare .wf- class the Workflows pages share
		const rules =
			STYLE.split('/* The Logbook page has no boxes')[1]?.split('\n.wf-box .book {')[0] ?? '';
		const selectors = rules
			.split('\n')
			.map((line) => line.trim())
			.filter((line) => line.endsWith('}') && line.includes('{') && !line.startsWith('@'));
		expect(selectors.length).toBeGreaterThan(10);
		for (const rule of selectors) expect(rule, rule).toMatch(/^\.lb-body\b/);
		// on a phone the parts' table stacks rather than scrolls sideways
		const phone = STYLE.split('@media (max-width: 760px) {')[1]?.split('\n}')[0] ?? '';
		expect(phone).toContain('.lb-body .lb-table { overflow: visible; }');
		expect(phone).toContain(
			'.lb-body .lb-table :is(table, tbody) { display: block; min-width: 0; }'
		);
	});

	it('marks the open tab of a Logbook by its underline and weight, not by a hue alone, and makes each tab and a Build’s line fit a phone', () => {
		const line = (start: string) => STYLE.split('\n').find((l) => l.startsWith(start)) ?? '';
		const open = line('.lb-body .lb-tabs [role="tab"][aria-selected="true"] {');
		expect(open).toContain('border-bottom-color: var(--accent);');
		expect(open).toContain('font-weight: 600;');
		// every tab keeps the edge's room, so opening one moves nothing under it
		expect(line('.lb-body .lb-tabs [role="tab"] {')).toContain(
			'border-bottom: 2px solid transparent;'
		);
		// forced colours draw a transparent edge, so there every other tab takes the page's own colour
		const forced = STYLE.split('@media (forced-colors: active) {').join('\n');
		expect(forced).toContain('.lb-body .lb-tabs [role="tab"] { border-bottom-color: Canvas; }');
		// a phone: 44px tall, and a Build's line wraps rather than run off the side
		const phone = STYLE.split('@media (max-width: 760px) {')[1]?.split('\n}')[0] ?? '';
		expect(phone).toContain(
			'.lb-body .lb-tabs [role="tab"], .lb-body .wf-views button, .lb-folds summary { min-height: 44px; }'
		);
		expect(phone).toMatch(/\.lb-body \.lb-builds a\.lb-nth \{[^}]*min-height: 44px;/);
		expect(phone).toMatch(/\.lb-body \.lb-builds > li \{[^}]*flex-wrap: wrap;/);
		// and a touch screen of any width
		const touch = STYLE.split('@media (pointer: coarse) {')[1]?.split('\n}')[0] ?? '';
		expect(touch).toMatch(/\.lb-body \.lb-tabs \[role="tab"\],[^{]*\{ min-height: 44px; \}/);
	});

	it('fits the Logbook’s Summary to a phone: a long title or reason breaks in its row, the figures wrap between them, and the smooth Tickets’ line is a finger tall', () => {
		const line = (start: string) => STYLE.split('\n').find((l) => l.startsWith(start)) ?? '';
		expect(line('.lb-body .lb-story .lb-row {')).toContain(
			'min-width: 0; overflow-wrap: anywhere;'
		);
		expect(line('.lb-body .lb-figures > span {')).toContain('white-space: nowrap;');
		// a problem left is told from one solved by its weight as by its ink
		expect(line('.lb-body .lb-told strong {')).toContain('color: var(--ink); font-weight: 600;');
		for (const media of ['(max-width: 760px)', '(pointer: coarse)'])
			expect(STYLE.split(`@media ${media} {`)[1]?.split('\n}')[0]).toMatch(
				/\.lb-body \.lb-smooth > summary \{[^}]*min-height: 44px;/
			);
	});

	it('lines up every figure’s value and change across the headline, though a name wraps to two lines', () => {
		expect(STYLE).toMatch(/^\.figure \{[^}]*grid-row: span 4; grid-template-rows: subgrid;/m);
		expect(STYLE).toMatch(/^\.figure dt \{[^}]*align-self: end;/m);
	});

	it('keeps Change first’s rules to the Measures, so Today’s next step keeps its own margins', () => {
		// Today's next step is a p.first too; a bare .first rule reached it
		expect(STYLE).not.toMatch(/^\.first[ {]/m);
		expect(STYLE).toMatch(/^\.measures \.first \{[^}]*margin: 0 0 var\(--space-4\);/m);
	});

	it('keeps the Survey tab’s rules to the Survey, and hides it on every other view as it hides the others on it', () => {
		const block = STYLE.split('/* The Survey tab:')[1]?.split('\n.entry > .who {')[0] ?? '';
		const rules = block
			.split('\n')
			.filter((line) => line.includes('{'))
			.map((line) => line.split('{')[0]?.trim() ?? '');
		expect(rules.length).toBeGreaterThan(10);
		for (const selector of rules)
			// a comma inside :is() is not a selector of its own
			for (const part of selector.split(/,\s*(?![^(]*\))/))
				expect(part, selector).toMatch(/^\.survey\b/);
		expect(STYLE).toContain(
			'#panels[data-view="survey"] :is(.today, .board, .table, .overview, .fleet, .measures)'
		);
		expect(STYLE).toContain(
			'#panels[data-view="measures"] :is(.today, .board, .table, .overview, .fleet, .survey)'
		);
	});

	it('draws the Survey’s scatter in Ink alone, a file no test names hollow and a candidate’s a numbered disc, with Focus Blue only on a hovered or focused number', () => {
		expect(STYLE).toContain('.survey .tested circle { fill: var(--bar); }');
		expect(STYLE).toContain(
			'.survey .untested circle { fill: var(--bg); stroke: var(--bar); stroke-width: 1.5; }'
		);
		expect(STYLE).toMatch(/^\.survey \.pick circle \{ fill: var\(--ink\);/m);
		expect(STYLE).toContain('.survey .medians line { stroke: var(--muted); stroke-dasharray: 4 4;');
		const block = STYLE.split('/* The Survey tab:')[1]?.split('\n.entry > .who {')[0] ?? '';
		const hues = [...block.matchAll(/var\(--(fault|built|ask|blue|purple|gray|accent)\)/g)];
		expect(
			hues.every(
				(h) =>
					h[1] === 'accent' ||
					// the unreadable Survey's diamond, Waiting on you's, as a fault the person acts on
					h[1] === 'ask'
			)
		).toBe(true);
		expect(block).toContain('.survey .pick a:focus-visible circle { stroke: var(--accent);');
	});

	it('shows a figure’s definition under its change, so opening it leaves the value in place', () => {
		expect(STYLE).toMatch(/^\.figure > \.def \{[^}]*display: none;/m);
		expect(STYLE).toContain('.figure:has(.define[open]) > .def { display: block; }');
	});

	it('reaches a Lost item’s short link 44px wide to a finger, and the daily table’s fold 44px tall', () => {
		const touch = STYLE.split('@media (pointer: coarse) {')[1]?.split('\n}')[0] ?? '';
		expect(touch).toContain(
			'.lost .items a.open::after { content: ""; inset-block: 0; left: 50%; min-width: 44px; position: absolute; transform: translateX(-50%); width: 100%; }'
		);
		expect(touch).toMatch(/\.days > summary, button\.why \{ min-height: 44px; \}/);
		expect(STYLE).toMatch(/^\.days > summary \{[^}]*min-height: 28px;/m);
	});

	it('breaks a long name inside the Merge order, marks the one to act on by weight, and gives an item 44px to a finger', () => {
		const touch = STYLE.split('@media (pointer: coarse) {')[1]?.split('\n}')[0] ?? '';
		expect(STYLE).toMatch(/^\.morder \{[^}]*overflow-wrap: anywhere;/m);
		expect(STYLE).toMatch(/^\.dorder \{[^}]*overflow-wrap: anywhere;/m);
		expect(STYLE).toContain(
			'li:is([data-place-in-order="next"], [data-place-in-order="resolve"]) .mo-title { font-weight: 600; }'
		);
		expect(touch).toContain('.mo-list > li { min-height: 44px; }');
	});

	it('draws a change picked in the Measures’ Since switch in the period’s place, the switch 44px tall to a finger', () => {
		const touch = STYLE.split('@media (pointer: coarse) {')[1]?.split('\n}')[0] ?? '';
		expect(touch).toMatch(/\.windows button, \.mpick select, [^{]*\{ min-height: 44px; \}/);
		expect(STYLE).toContain(
			'#panels[data-compared] .mwin[data-window]:not([data-on]) { display: none; }'
		);
		expect(STYLE).toContain('#panels[data-compared] .mwin[data-on] { display: grid; }');
	});

	it('draws the Fleet’s More filters as a chip with a chevron that turns when it opens, 44px tall to a finger, and a later shelf’s column heads at no height', () => {
		expect(STYLE).toMatch(
			/^\.fleet \.fleetfilters > summary \{[^}]*border-radius: 9999px;[^}]*min-height: 24px;/m
		);
		expect(STYLE).toMatch(
			/^\.fleet \.fleetfilters\[open\] > summary::after \{[^}]*rotate\(-135deg\)/m
		);
		// it is the count row's last item and takes what is left of it, so its menus open beneath it and nothing before it moves
		expect(STYLE).toMatch(/^\.fleet \.fleetfilters \{ flex: 1 1 12rem; min-width: 0; \}/m);
		expect(STYLE).not.toMatch(/\.fleetfilters\[open\] \{ flex-basis/);
		expect(STYLE).toMatch(/^\.fleet \.fleetcount \{ align-items: baseline;/m);
		const touch = STYLE.split('@media (pointer: coarse) {')[1]?.split('\n}')[0] ?? '';
		expect(touch).toContain('.fleet .fleetfilters > summary,');
		expect(STYLE).toMatch(
			/^\.fleet \.shelf:not\(\[hidden\]\) ~ \.shelf > \.scroll > table > thead th \{[^}]*height: 0;/m
		);
	});

	it('draws the Fleet’s strip switches as chips at rest, the facts beside them as plain text, and opens the spend below the strip', () => {
		expect(STYLE).toMatch(
			/^button\.stat \{[^}]*border: 1px solid var\(--line\);[^}]*border-radius: 9999px;/m
		);
		expect(STYLE).not.toMatch(/button\.stat b \{[^}]*underline/);
		expect(STYLE).toMatch(/^button\.stat\.look b \{[^}]*font-size: var\(--text-xl\);/m);
		expect(STYLE).toMatch(/^\.fleetstrip \.spend ul \{[^}]*position: absolute;/m);
		const touch = STYLE.split('@media (pointer: coarse) {')[1]?.split('\n}')[0] ?? '';
		expect(touch).toContain('button.stat,');
		// a line's open button and its marks are 44px tall to a finger, as are its id and its Pull request link
		expect(touch).toMatch(/button\.fopen, \.fleet \.buildrun \.bhit \{[^}]*height: 44px;/);
		expect(touch).toMatch(
			/\.fleet td:is\(\.col-id, \.col-state\) a\.ext, \.fleet button\.fbatch, [^{]*\{ min-height: 44px; \}/
		);
		// every action one width, Stop as wide as the rest
		expect(STYLE).not.toMatch(/\.fleet td\.col-act button\.fact\.stop \{[^}]*width: auto/);
		// Clear filters keeps its Focus Blue on Paper when hovered among the chips
		expect(STYLE).toMatch(/^\.chips button\.fclear:hover \{ background: none;/m);
	});

	it('draws the opens-elsewhere arrow only on a link that opens elsewhere, and opens the compact bar’s entries as a sheet no taller than the window', () => {
		expect(STYLE).toMatch(/^a\.act\.ext::after, /m);
		expect(STYLE).not.toMatch(/^a\.act::after/m);
		const compact = STYLE.split('@media (max-width: 1099px) {')[1]?.split('\n}')[0] ?? '';
		expect(compact).toMatch(
			/\.side-in\[popover\]:popover-open \{[^}]*overflow-y: auto;[^}]*position: fixed;/
		);
	});

	it('stacks a Fleet line on a narrow shelf, a phone among them, with its id and title on one line and why it ended before its buttons', () => {
		const phone = STYLE.split('@container shelf (max-width: ')[1]?.split('\n}')[0] ?? '';
		expect(phone).toContain(
			'grid-template-areas: "state state time cost" "id title title title" "steps steps steps steps" "sub sub sub sub" "run run run run" "stand stand stand stand" "act act act act";'
		);
		expect(phone).toContain('.fleet .scroll > table > tbody > tr.fwhy { display: none; }');
		expect(STYLE).toMatch(/^\.fleet tr\.fline td\.col-title \.whys \{ display: none; \}/m);
	});

	it('draws no coloured left edge on a Board, Building or Done row, as DESIGN.md forbids one', () => {
		expect(STYLE).not.toMatch(/inset \d+px 0 0 var\(--h\)/);
		expect(STYLE).toMatch(
			/^\.mat\[data-state\] \.entry, [^{]*\{[^}]*border: 1px solid var\(--line\);/m
		);
	});

	it('eases on the Quiet Motion curves alone: one for a layout, one for an arrival, and the quicker ones for leaving', () => {
		const allowed = [
			'cubic-bezier(0.2, 0, 0, 1)', // a layout: a Mat folding, a card gliding between Mats
			'cubic-bezier(0.16, 1, 0.3, 1)', // every arrival: a card landing, the drawer, a fold, a chevron, a row's links
			'cubic-bezier(0.4, 0, 1, 1)', // the drawer leaving
			'cubic-bezier(0.5, 0, 0.75, 0)' // a Table row a folded group hides
		];
		const used = [...new Set(STYLE.match(/cubic-bezier\([^)]*\)/g) ?? [])];
		expect(used.filter((curve) => !allowed.includes(curve))).toEqual([]);
	});

	// the Dusk look's tokens in a scheme: its light block, its dark one under the machine's scheme, or the one a held dark theme takes
	const dusk = (selector: string) =>
		STYLE.split('\n').find((l) => l.startsWith(`${selector} { color-scheme: `)) ?? 'missing';
	const DUSK_LIGHT = ':root[data-look^="dusk"]';
	const DUSK_DARK = ':root[data-look^="dusk"]:not([data-theme="light"])';
	const DUSK_HELD = ':root[data-look^="dusk"][data-theme="dark"]';
	const hexes = (line: string): Record<string, string> =>
		Object.fromEntries(
			[...line.matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)].map(([, k = '', v = '']) => [k, v])
		);

	// Dusk 2's own tokens, laid over Dusk's: dusk2.css's lines that open with the selector
	const DUSK2 = readFileSync(new URL('./styles/dusk2.css', import.meta.url), 'utf8');
	const dusk2 = (selector: string) =>
		DUSK2.split('\n').find((l) => l.startsWith(`${selector} { --surface-2: `)) ?? 'missing';
	const DUSK2_LIGHT = ':root[data-look="dusk2"]';
	const DUSK2_DARK = ':root[data-look="dusk2"]:not([data-theme="light"])';
	const DUSK2_HELD = ':root[data-look="dusk2"][data-theme="dark"]';
	const rgba = (hex = '#000000'): Rgba => [
		parseInt(hex.slice(1, 3), 16),
		parseInt(hex.slice(3, 5), 16),
		parseInt(hex.slice(5, 7), 16),
		1
	];
	const least = (t: Record<string, string>, ink: string, ground: string, want: number) => {
		expect(t[ink], ink).toBeDefined();
		expect(t[ground], ground).toBeDefined();
		expect(ratio(rgba(t[ink]), rgba(t[ground])), `${ink} on ${ground}`).toBeGreaterThanOrEqual(
			want
		);
	};

	it('gives the Dusk look every colour token Quiet has, light and dark, and the same dark ones under a held theme', () => {
		const names = (line: string) =>
			Object.keys(hexes(line)).filter((k) => !['moon', 'side-ask'].includes(k));
		const quiet = names(STYLE.split('\n').find((l) => l.startsWith(':root {')) ?? '');
		expect(quiet.length).toBeGreaterThan(10);
		expect(names(dusk(DUSK_LIGHT))).toEqual(quiet);
		expect(names(dusk(DUSK_DARK))).toEqual(quiet);
		expect(dusk(DUSK_LIGHT)).toContain('color-scheme: light;');
		expect(STYLE).toContain(
			`@media (prefers-color-scheme: dark) {\n${DUSK_DARK} { color-scheme: dark;`
		);
		expect(dusk(DUSK_HELD).slice(DUSK_HELD.length)).toBe(dusk(DUSK_DARK).slice(DUSK_DARK.length));
	});

	it('meets WCAG AA contrast in the Dusk look, on the page, the sidebar, the lit window and the factory', () => {
		const shared = hexes(
			STYLE.split('\n').find((l) => l.startsWith(':root[data-look^="dusk"] { --sans:')) ?? ''
		);
		for (const line of [dusk(DUSK_LIGHT), dusk(DUSK_DARK)]) {
			const t = { ...hexes(line), ...shared };
			for (const ink of ['ink', 'muted', 'accent', 'ask', 'blue-ink', 'built', 'fault'])
				for (const ground of ['bg', 'surface-2', 'surface-3']) least(t, ink, ground, 4.5);
			for (const ink of ['ink', 'muted'])
				for (const ground of ['canvas', 'side-hover']) least(t, ink, ground, 4.5);
			for (const code of ['code-keyword', 'code-string', 'code-number', 'code-comment'])
				for (const ground of ['bg', 'surface-2']) least(t, code, ground, 4.5);
			for (const mark of ['blue', 'purple', 'gray', 'nav-orange', 'pending'])
				for (const ground of ['bg', 'surface-2']) least(t, mark, ground, 3);
			for (const mark of ['side-ask', 'fault', 'nav-orange']) least(t, mark, 'canvas', 3);
			for (const text of ['on-lit', 'lit-muted', 'lit-accent']) least(t, text, 'lit', 4.5);
			for (const mark of ['lit-ask', 'lit-fault']) least(t, mark, 'lit', 3);
			for (const text of ['on-pen', 'on-pen-soft'])
				for (const ground of ['pen', 'pen-down']) least(t, text, ground, 4.5);
		}
	});

	it('gives Dusk 2 the same tokens in light and dark, the same dark ones under a held theme, and WCAG AA on Paper, the sky and the lit field', () => {
		expect(Object.keys(hexes(dusk2(DUSK2_LIGHT))).length).toBeGreaterThan(10);
		expect(Object.keys(hexes(dusk2(DUSK2_DARK)))).toEqual(Object.keys(hexes(dusk2(DUSK2_LIGHT))));
		expect(DUSK2).toContain(`@media (prefers-color-scheme: dark) {\n${DUSK2_DARK} {`);
		expect(dusk2(DUSK2_HELD).slice(DUSK2_HELD.length)).toBe(
			dusk2(DUSK2_DARK).slice(DUSK2_DARK.length)
		);
		// the half-lit wash: --lit-field at the share the stylesheet gives it, over Paper, in Oklab
		const share = Number(
			/--half-lit: color-mix\(in oklab, var\(--lit-field\) (\d+)%, var\(--bg\)\)/.exec(DUSK2)?.[1]
		);
		expect(share).toBeGreaterThan(0);
		for (const [base, own] of [
			[DUSK_LIGHT, DUSK2_LIGHT],
			[DUSK_DARK, DUSK2_DARK]
		] as const) {
			const t = { ...hexes(dusk(base)), ...hexes(dusk2(own)) };
			t['half-lit'] = mixOklab(t['lit-field'], t.bg, share / 100);
			for (const ink of ['ink', 'muted', 'accent', 'ask', 'blue-ink', 'built', 'fault'])
				for (const ground of ['bg', 'surface-2', 'surface-3']) least(t, ink, ground, 4.5);
			for (const code of ['code-keyword', 'code-string', 'code-number', 'code-comment'])
				for (const ground of ['bg', 'surface-2']) least(t, code, ground, 4.5);
			for (const mark of ['blue', 'purple', 'gray', 'pending'])
				for (const ground of ['bg', 'surface-2']) least(t, mark, ground, 3);
			for (const ink of ['ink', 'muted', 'sky-ask', 'sky-fault', 'sky-built', 'sky-accent'])
				least(t, ink, 'canvas', 4.5);
			for (const ink of ['on-field', 'field-muted', 'field-ask', 'field-fault', 'field-accent'])
				least(t, ink, 'lit-field', 4.5);
			for (const ink of ['ink', 'muted', 'accent', 'fault']) least(t, ink, 'half-lit', 4.5);
			least(t, 'ask', 'half-lit', 3);
		}
	});

	it('draws the Dusk look’s focus ring in the ink of what is around a control, never the lit window’s, so it shows beside every one', () => {
		const rules = STYLE.split('\n').filter((l) => l.includes('[data-look^="dusk"]'));
		const ring = rules.filter((l) => l.includes(':focus-visible'));
		expect(ring).toHaveLength(1);
		expect(ring[0]).toContain('{ outline-color: var(--ring); }');
		// the page's ink, which the test above holds to 4.5:1 on Paper, the surfaces and the Canvas; white on the factory's wall, held on both blues; and on butter only where a repo's entry draws the ring inside itself
		const set = rules.flatMap((l) => {
			const value = /--ring: ([^;]+);/.exec(l)?.[1];
			return value === undefined ? [] : [[l.trim().split(' {')[0], value]];
		});
		expect(set).toEqual([
			[':root[data-look^="dusk"]', 'var(--ink)'],
			['[data-look^="dusk"] .side-repos a[aria-current="page"]', 'var(--on-lit)'],
			['[data-look^="dusk"] .side-foot:not(.hb-foot)', 'var(--on-pen)']
		]);
		// Dusk 2 draws the same ring thicker, and in the lit field's own ink on the lit field
		expect(DUSK2).toMatch(/:focus-visible \{ outline-width: 3px; \}/);
		expect(DUSK2.match(/--ring: [^;]+;/g)).toEqual(['--ring: var(--on-field);']);
	});

	it('gives a finger the 44px target in Dusk 2, whose buttons and chips are taller than Quiet’s to a mouse', () => {
		expect(DUSK2).toMatch(/--press: 32px;/);
		expect(DUSK2).toMatch(
			/@media \(pointer: coarse\) \{\n\t:root\[data-look="dusk2"\] \{ --press: 44px; \}/
		);
	});

	it('draws the nightjar awake only while the run builds, and leaves the roof out where it would take an entry’s room', () => {
		expect(STYLE).toContain('.side-foot:has([data-building]) { --bird: url("/look/bird.svg"); }');
		expect(STYLE.match(/--bird: url/g)).toHaveLength(2);
		for (const [look, query] of [
			['^="dusk"', '(max-height: 939px)'],
			['^="dusk"', '(pointer: coarse) and (max-height: 999px)'],
			['^="dusk"', '(pointer: coarse) and (max-height: 1219px)'],
			['^="dusk"', '(forced-colors: active)'],
			['="dusk2"', '(max-height: 869px)'],
			['="dusk2"', '(max-height: 1049px)'],
			['="dusk2"', '(pointer: coarse) and (max-height: 1059px)'],
			['="dusk2"', '(pointer: coarse) and (max-height: 1299px)']
		] as const)
			expect(STYLE, `${look} ${query}`).toMatch(
				new RegExp(
					`@media ${query.replace(/[()]/g, '\\$&')} \\{\\n\\t\\[data-look${look.replace('^', '\\^')}\\] \\.side[^\\n]*::before \\{ content: none; \\}`
				)
			);
	});

	it('holds every rule of the factory to that page, and butter to a window in Your move', () => {
		const css = readFileSync(new URL('./styles/factory.css', import.meta.url), 'utf8').replace(
			/\/\*[\s\S]*?\*\//g,
			''
		);
		for (const { selectorList } of styleRules(css))
			for (const selector of splitTop(selectorList, /,/))
				expect(selector.trim(), selector).toMatch(/^(?:body)?\.(?:factory|fy-)/);
		const butter = css.split('\n').filter((l) => l.includes('var(--lit)'));
		expect(butter.map((l) => l.split(' {')[0])).toEqual([
			'.fy-win[data-window="yours"] > .fy-pane'
		]);
	});

	it('meets WCAG AA on the factory in both schemes: its sky, its wall, a butter window and the list on Paper', () => {
		const shared = hexes(
			STYLE.split('\n').find((l) => l.startsWith(':root[data-look^="dusk"] { --sans:')) ?? ''
		);
		for (const [base, own] of [
			[DUSK_LIGHT, DUSK2_LIGHT],
			[DUSK_DARK, DUSK2_DARK]
		] as const) {
			const t = { ...hexes(dusk(base)), ...shared, ...hexes(dusk2(own)) };
			for (const ink of ['ink', 'muted', 'sky-ask']) least(t, ink, 'canvas', 4.5);
			for (const ink of ['on-pen', 'on-pen-soft']) least(t, ink, 'pen', 4.5);
			// a row of the list on Paper, under the pointer, and open, where its muted words take the ink
			for (const ink of ['ink', 'muted'])
				for (const ground of ['bg', 'surface-2']) least(t, ink, ground, 4.5);
			least(t, 'ink', 'surface-3', 4.5);
			// what tells a window apart: butter on the wall, its diamond on butter, a pane's edge, and the fill of a building one against its empty part
			for (const [mark, ground] of [
				['lit', 'pen'],
				['on-lit', 'lit'],
				['on-pen-soft', 'pen'],
				['on-pen', 'pen-down'],
				['on-pen-soft', 'pen-down']
			] as const)
				least(t, mark, ground, 3);
		}
	});

	it('lets nothing on the factory scroll sideways: its bar, wall, groups and windows wrap, a group is no wider than the page, and a title is cut', () => {
		for (const selector of ['.fy-bar', '.fy-groups', '.fy-windows', '.fy-reads', '.fy-links'])
			expect(STYLE, selector).toMatch(
				new RegExp(`^\\${selector} \\{[^}]*display: flex; flex-wrap: wrap;`, 'm')
			);
		expect(STYLE).toContain('.fy-group { max-width: 100%; min-width: 0; }');
		expect(STYLE).toMatch(
			/^\.fy-win:is\(:hover, :focus-visible\) > \.fy-cap \{[^}]*text-overflow: ellipsis;/m
		);
		for (const selector of ['.fy-row', '.fy-open'])
			expect(STYLE, selector).toMatch(
				new RegExp(`^\\${selector} \\{[^}]*overflow-wrap: anywhere;`, 'm')
			);
		expect(STYLE).toMatch(
			/^\.fy-work \{[^}]*grid-template-columns: clamp\(17rem, 30vw, 24rem\) minmax\(0, 1fr\);/m
		);
		// a phone has the list over the open Feature, and the pages behind one Menu button
		const own = STYLE.slice(STYLE.indexOf('body.factory {'));
		const phone = own.split('@media (max-width: 760px) {')[1]?.split('\n}')[0] ?? '';
		expect(phone).toMatch(/\.fy-work \{[^}]*grid-template-columns: minmax\(0, 1fr\);/);
		expect(phone).toMatch(/\.fy-menu \{ display: inline-flex;/);
		expect(phone).toContain('.fy-pages[popover]:not(:popover-open) { display: none; }');
		// the Menu stands on the bar's first line at every width, so its pages never open over it, and they scroll in a short window
		expect(phone).toMatch(/\.fy-bar \{[^}]*grid-template-columns: minmax\(0, 1fr\) auto auto;/);
		expect(phone).toMatch(/\.fy-bar \{ align-items: start;/);
		// the bar is seen in the order it is read: nothing in it is placed out of its source order
		const bar = phone.split('\n').filter((l) => /^\t\.fy-(?:bar|whose|menu|pages)/.test(l));
		expect(bar.length).toBeGreaterThan(3);
		expect(bar.join('\n')).not.toMatch(/grid-row|grid-column|(?<![-\w])order:/);
		expect(phone).toMatch(
			/\.fy-pages\[popover\]:popover-open \{[^}]*max-height: calc\(100dvh - 76px\);[^}]*overflow-y: auto;/
		);
		// the list and the open Feature are a screen each once the script says which
		expect(phone).toMatch(
			/main\[data-screen="open"\] > :is\(\.fy-head, \.fy-wall\), [^{]*main\[data-screen="open"\] \.fy-side, [^{]*main\[data-screen="list"\] \.fy-open \{ display: none; \}/
		);
	});

	it('takes the quiet groups’ windows off the factory’s wall on a phone alone, and gives their names 44px there', () => {
		const own = STYLE.slice(STYLE.indexOf('body.factory {'));
		const phone = own.split('@media (max-width: 760px) {')[1]?.split('\n}')[0] ?? '';
		// gone from the Tab order and from a screen reader too, which a clip or an opacity would not do
		const rules = [
			'.fy-group[data-quiet] > :is(.fy-windows, .fy-more) { display: none; }',
			'.fy-group[data-quiet] > h2 > a { min-height: 44px; text-decoration-line: underline; }',
			// the wall's foot tells of no window where none is in sight
			'.fy-groups:not(:has(> :not([data-quiet]) .fy-win)) + .fy-hint { display: none; }'
		];
		for (const rule of rules) expect(phone).toContain(rule);
		// a wider window hides none of them: a mouse only has them closer
		const wider = own.replace(phone, '').split('\n');
		expect(wider.filter((l) => l.includes('data-quiet')).map((l) => l.trim())).toEqual([
			'.fy-group[data-quiet] > .fy-windows { column-gap: var(--space-0_5); }'
		]);
	});

	// The factory's own rules, and what a width is worked out from: Dusk 2's spacing steps and the page's gutter, which has a value for each width of window
	const FACTORY = STYLE.slice(STYLE.indexOf('body.factory {'));
	const step = (name: string) =>
		Number(new RegExp(`--space-${name}: ([\\d.]+)px;`).exec(DUSK2)?.[1]);
	const gutter = (window: number) => {
		const gut = (css: string, rule: RegExp) => Number(rule.exec(css)?.[1]);
		if (window <= 760) return gut(STYLE, /^\tbody \{ --gut: (12)px; \}/m);
		return window < 1100
			? gut(STYLE, /^body \{[^}]*--gut: (\d+)px;/m)
			: gut(DUSK2, /body \{ --gut: (\d+)px;/);
	};
	// the list's column and the open Feature's, side by side in a window this wide
	const columns = (window: number): [number, number] => {
		const [, least, share, most] = (
			/^\.fy-work \{[^}]*gap: 0 var\(--space-8\); grid-template-columns: clamp\((\d+)rem, (\d+)vw, (\d+)rem\) minmax\(0, 1fr\);/m.exec(
				FACTORY
			) ?? []
		).map(Number);
		const list = Math.min(
			Math.max((least ?? NaN) * 16, (window * (share ?? NaN)) / 100),
			(most ?? NaN) * 16
		);
		return [list, window - 2 * gutter(window) - step('8') - list];
	};

	it('gives the open Feature at least 390px beside the list from 761px of window, and the list 24rem in a wide one', () => {
		expect(columns(768)).toEqual([272, 400]);
		expect(columns(1440)[0]).toBe(24 * 16);
		for (const window of [761, 768, 850, 960, 1100, 1440])
			expect(columns(window)[1], String(window)).toBeGreaterThanOrEqual(390);
	});

	it('stacks the five stages by the width of their own section, which never takes it from what it holds', () => {
		expect(FACTORY).toMatch(/^\.fy-open \.where \{ container: stages \/ inline-size; \}$/m);
		expect(FACTORY).toMatch(
			/^@container stages \(max-width: 336px\) \{\n\t\.fy-open \.track \{ grid-template-columns: minmax\(0, 1fr\);/m
		);
		// a section is a block of the pane, whose column is the page's to size
		expect(STYLE).not.toMatch(/\.where \{[^}]*(?:display|float|position|width):/);
		expect(FACTORY).not.toContain('(max-width: 360px)');
		// the drawer's stages stay in line, as they were
		expect(STYLE.match(/\.track \{[^}]*grid-template-columns: minmax\(0, 1fr\)/g)).toHaveLength(1);
	});

	it('fits 12 Shelf windows and 12 Merged ones in one row at 960px for a fine pointer', () => {
		const fine = FACTORY.split('@media (pointer: fine) {')[1]?.split('\n}')[0] ?? '';
		const quiet =
			'.fy-win:is([data-window="pull"], [data-window="queue"], [data-window="shelf"], [data-window="merged"])';
		const width = Number(fine.split(`${quiet} { min-width: `)[1]?.split('px')[0]);
		expect(width).toBe(32);
		expect(fine).toContain('.fy-group[data-quiet] > .fy-windows { column-gap: var(--space-0_5); }');
		const group = 12 * width + 11 * step('0_5');
		expect(FACTORY).toMatch(/^\.fy-groups \{[^}]*gap: var\(--space-5\) var\(--space-8\);/m);
		expect(2 * group + step('8')).toBeLessThanOrEqual(960 - 2 * gutter(960));
	});

	it('lets another repo’s name under a window be 64px wide for a mouse and a finger, so acme-web and acme-api are told apart', () => {
		expect(FACTORY).toMatch(/^\.fy-short \{[^}]*max-width: 64px;/m);
		// no pointer has it narrower
		expect(FACTORY.match(/\.fy-short \{[^}]*max-width/g)).toHaveLength(1);
	});

	it('shows a question whole on a phone, with where it stands on a line of its own under it, on every page', () => {
		const phone =
			STYLE.split('@media (max-width: 760px) {').find((s) =>
				s.includes('.lb-list > li > details > summary')
			) ?? '';
		const summary = '.lb-list > li > details > summary';
		expect(phone).toMatch(
			/\.lb-list > li > details > summary \{ display: grid;[^}]*grid-template-columns: auto minmax\(0, 1fr\) auto; \}/
		);
		// the row is the same whatever the issue's state, so a pick moves nothing
		expect(phone).toContain(
			`${summary} > .lb-st { grid-column: 2; grid-row: 2; max-width: none; overflow: visible; white-space: normal; }`
		);
		expect(phone).toContain(`${summary} .lb-q,`);
		expect(STYLE).not.toMatch(/\.lb-q \{[^}]*line-clamp/);
		// wider, it stands at the question's right
		expect(STYLE).toMatch(
			/^\.lb-st \{[^}]*flex: none;[^}]*max-width: 40%;[^}]*white-space: nowrap; \}$/m
		);
		expect(STYLE.match(/\.lb-st \{[^}]*grid-row/g)).toHaveLength(1);
	});

	it('draws the note’s edge at 3:1 or more in both schemes, on the factory alone', () => {
		expect(FACTORY).toMatch(
			/^\.fy-open \.lb-note-field textarea \{ border: 2px solid var\(--ink\); \}$/m
		);
		expect(STYLE).toMatch(
			/^\.lb-note-field textarea \{[^}]*border: 1px solid var\(--line-strong\);/m
		);
		// the open issue's ground is the accent over Paper, at the share the stylesheet gives it
		const share = Number(
			/^\.lb-list details\[open\] \{ background: color-mix\(in oklab, var\(--accent\) (\d+)%, var\(--bg\)\); \}$/m.exec(
				STYLE
			)?.[1]
		);
		expect(share).toBeGreaterThan(0);
		for (const [base, own] of [
			[DUSK_LIGHT, DUSK2_LIGHT],
			[DUSK_DARK, DUSK2_DARK]
		] as const) {
			const t = { ...hexes(dusk(base)), ...hexes(dusk2(own)) };
			t['open-issue'] = mixOklab(t.accent, t.bg, share / 100);
			for (const ground of ['bg', 'open-issue'])
				for (const edge of ['ink', 'accent']) least(t, edge, ground, 3);
		}
	});

	it('asks for no weight or letter spacing on the open Feature’s heading that the look overrides', () => {
		const heading = /^\.fy-open > h2 \{([^}]*)\}$/m.exec(FACTORY)?.[1] ?? '';
		expect(heading).toContain('font-size: var(--text-2xl);');
		expect(heading).not.toMatch(/font-weight|letter-spacing/);
	});

	it('scrolls a long reason in its own box on the factory alone, with a ring for the keyboard', () => {
		expect(STYLE).toMatch(/^\.fy-open \.cause\.whole \{[^}]*max-height: 16rem; overflow-y: auto;/m);
		expect(STYLE).toMatch(/^\.fy-open \.cause\.whole:focus-visible \{ outline: 2px solid/m);
		expect(STYLE.match(/\.cause\.whole/g)).toHaveLength(2);
	});

	it('gives every control of the factory 44px to a finger', () => {
		const own = STYLE.slice(STYLE.indexOf('body.factory {'));
		const finger = own.split('@media (pointer: coarse) {')[1]?.split('\n}')[0] ?? '';
		// what the bar, the wall and the links are measured by
		expect(STYLE).toContain(':root[data-look="dusk2"] { --press: 44px; }');
		for (const selector of [
			'.fy-bar a',
			'.fy-menu',
			'.fy-group h2 > a',
			'.fy-more',
			'.fy-links a',
			'.fy-rest a'
		])
			expect(
				own.split('\n').find((l) => l.startsWith(`${selector} {`)),
				selector
			).toContain('min-height: var(--press);');
		expect(own).toMatch(/^\.fy-tolist \{[^}]*min-height: 44px;/m);
		expect(own).toMatch(/^\.fy-win \{[^}]*min-width: 44px;/m);
		expect(own).toMatch(/^\.fy-pane \{[^}]*height: 44px;[^}]*width: 44px;/m);
		expect(finger).toMatch(/^\t\.fy-row, [^{]*\.fy-find > input \{ min-height: 44px; \}/m);
		// a short link in a line of the open Feature, and not one in a spec's prose
		expect(finger).toMatch(
			/\.fy-open :is\(\.dfacts, \.dline, \.fy-did, \.more, \.tickets, \.lb-via\) a:any-link:not\(\.act\), \.fy-read a:any-link:not\(\.act, \.endat, \.md a\) \{[^}]*min-height: 44px; min-width: 44px;/
		);
		// the fold of a waiting Ticket's later steps
		expect(finger).toMatch(/\.fy-open \.next > summary \{ min-height: 44px; \}/);
	});

	it('moves nothing on the factory by itself, and keeps what it marks in a forced palette', () => {
		const own = STYLE.slice(
			STYLE.indexOf('body.factory {'),
			STYLE.indexOf('@media (prefers-reduced-motion: reduce)')
		);
		expect(own).not.toMatch(/transition|animation|(?<!over)scroll-behavior|@keyframes/);
		const script = readFileSync(new URL('./browser/factory.ts', import.meta.url), 'utf8');
		expect(script).not.toMatch(/smooth|animate\(|startViewTransition/);
		const forced = own.split('@media (forced-colors: active) {')[1] ?? '';
		// a window keeps its edge and its shape, the open one its ring, and Your move's the highlight
		for (const rule of [
			'.fy-pane { background: Canvas; border-color: CanvasText; }',
			'.fy-mark, .fy-fill { background: CanvasText; }',
			'.fy-win[aria-current] > .fy-pane { outline-color: CanvasText; }',
			'.fy-row[aria-current] { outline: 2px solid CanvasText;',
			'.fy-win[data-window="yours"] > .fy-pane { background: Highlight;',
			'.lb-calls button.fact[aria-pressed="true"] { background: Highlight; color: HighlightText;'
		])
			expect(forced).toContain(rule);
	});

	it('marks a switch’s pressed button in forced colors, which drop its fill', () => {
		expect(STYLE).toContain(
			'.theme button[aria-pressed="true"] { background: Highlight; color: HighlightText; }'
		);
	});

	it('holds the same colours as DESIGN.md, which is derived from it', () => {
		// a colour token on :root: a hex or rgba value, not a mix, a share, a shadow or a font
		const tokens = (scheme: 'light' | 'dark'): Record<string, string> =>
			colorsOf(
				STYLE.match(new RegExp(`^:root \\{ color-scheme: ${scheme};(.*)\\}$`, 'm'))?.[1] ?? ''
			);
		const colorsOf = (root: string): Record<string, string> =>
			Object.fromEntries(
				[...root.matchAll(/--([\w-]+): (#[0-9a-f]+|rgba\([^)]*\));/gi)].map(
					([, k = '', v = '']) => [k, v]
				)
			);
		// DESIGN.md's frontmatter `colors:`, by scheme: `    key: "value"` under `  light:` and `  dark:`
		const front =
			readFileSync(new URL('../DESIGN.md', import.meta.url), 'utf8').split('\n---')[0] ?? '';
		const colors = (
			scheme: 'light' | 'dark' | 'dusk-light' | 'dusk-dark' | 'dusk2-light' | 'dusk2-dark'
		): Record<string, string> => {
			const block = front.split(`\n  ${scheme}:\n`)[1]?.split(/\n(?! {4})/)[0] ?? '';
			return Object.fromEntries(
				[...block.matchAll(/^ {4}([\w-]+): "([^"]+)"$/gm)].map(([, k = '', v = '']) => [k, v])
			);
		};
		expect(colors('light')).toEqual(tokens('light'));
		expect(colors('dark')).toEqual(tokens('dark'));
		expect(colors('dusk-light')).toEqual(colorsOf(dusk(DUSK_LIGHT)));
		expect(colors('dusk-dark')).toEqual(colorsOf(dusk(DUSK_DARK)));
		// Dusk 2's hold only what it sets over Dusk's
		expect(colors('dusk2-light')).toEqual(colorsOf(dusk2(DUSK2_LIGHT)));
		expect(colors('dusk2-dark')).toEqual(colorsOf(dusk2(DUSK2_DARK)));
		expect(Object.keys(tokens('light')).length).toBeGreaterThan(10);
	});

	it('puts a handed-back Pull request row’s actions where a Waiting on you row has them, and leaves no separator in its status line', () => {
		const areas =
			/\.mat\[data-state="pull"\] \.entry\.handed[^{]*\{[^}]*grid-template-areas: "who" "now" "under" "clock"/g;
		// the wide Board's columns and the narrow screen put them under its Cause, as a Waiting on you row's; the stacked Board keeps them at the end of its first line, as a Waiting on you row does (Laws of UX: Law of Similarity)
		expect(STYLE.match(areas)?.length).toBe(2);
		expect(STYLE).not.toMatch(/\.facts\.status[^{]*::before/);
		expect(STYLE).toMatch(/\.ask-mark \{[^}]*background: var\(--ask\)[^}]*rotate\(45deg\)/);
	});

	it('gives an empty Mat half a column on the wide Board, so the Mats that hold Features get the room', () => {
		expect(STYLE).toContain(
			'.mat:not([data-folded="true"]):not(:has(.entry)) { flex-grow: 0.5; max-width: 16rem; min-width: 9rem; }'
		);
	});

	it('stops a Mat at a reading width on the wide Board, so one or two open Mats do not stretch across the panel', () => {
		expect(STYLE).toMatch(
			/\.mat \{ flex: 1 1 0; margin-bottom: 0; max-width: 32rem; min-width: 15rem; \}/
		);
	});

	it("slides the drawer out faster than in, and leaves a Mat's fold to the page script, with no view transition", () => {
		const ms = (rule: RegExp) => Number(rule.exec(STYLE)?.[1]);
		const out = ms(/^#feature \{[^}]*transform (\d+)ms/m);
		const into = ms(/^#feature\[open\] \{[^}]*transform (\d+)ms/m);
		expect(out).toBeGreaterThan(0);
		expect(out).toBeLessThan(into);
		expect(STYLE).toContain(
			'@starting-style {\n\t#feature[open] { opacity: 0; transform: translateX(32px); }'
		);
		// a Mat's fold moves the Mats themselves (foldInPlace in src/browser/page.ts); no view transition snapshots the page, which froze it and drew reflowed words twice
		expect(STYLE).not.toContain('view-transition');
	});

	it('makes a phone’s page an app: a tab bar at the foot, a bar held at the top, sheets that rise from the foot, and what sticks to the foot standing on the tab bar', () => {
		const phone = APP.split('@media (max-width: 760px) {')[1]?.split('\n}')[0] ?? '';
		const bar = '.side:has(.side-quick):not(.hb-side)';
		expect(phone).toContain(`${bar} { --tab-ask`);
		expect(phone.split('\n').find((l) => l.includes(`${bar} { --tab-ask`))).toMatch(
			/grid-template-columns: repeat\(5, minmax\(0, 1fr\)\); inset: auto 0 0;[^}]*env\(safe-area-inset-bottom\); position: fixed;/
		);
		// four places and More; the other three views are in its sheet, where the four are not listed again
		for (const v of ['table', 'overview', 'survey'])
			expect(phone).toMatch(
				new RegExp(
					`ul\\.side-quick > li:has\\([^)]*\\[data-view="${v}"\\][^{]*\\{ display: none; \\}`
				)
			);
		for (const v of ['today', 'board', 'fleet', 'measures'])
			expect(phone).toMatch(
				new RegExp(
					`\\.side-in #views li:has\\([^)]*\\[data-view="${v}"\\][^{]*\\{ display: none; \\}`
				)
			);
		expect(phone).toMatch(/#top header \{[^}]*position: sticky; top: 0;/);
		// a read that failed is said with the details closed
		expect(phone).toContain('.reads:not(:has(.stale))');
		expect(phone).toMatch(/#feature, \.how, \.side-in\[popover\][^{]*\{[^}]*inset: auto 0 0;/);
		expect(phone).toContain(':is(.set-save, .tx-follow) { bottom: var(--dock, 0px); }');
		// the drawer's content is emptied 200ms after it closes (src/browser/feature.ts), so its sheet is gone by then
		const out = Number(/\t#feature \{[^}]*transition: transform (\d+)ms/.exec(phone)?.[1]);
		expect(out).toBeLessThanOrEqual(200);
		// a wide window has no button for the run's details, as it shows them
		expect(STYLE).toMatch(/^\.facts-open, \.sheet-close, \.sheet-title \{ display: none; \}$/m);
	});

	it('gives a short phone window its room back: the bar at the top scrolls away and the tab bar is 44px', () => {
		const short = /@media \(max-width: 760px\) and \(max-height: 480px\) \{\n[\s\S]*?\n\}/.exec(
			STYLE
		)?.[0];
		expect(short).toContain('--dock: calc(44px + env(safe-area-inset-bottom));');
		expect(short).toContain('#top header, .pagebar:has(.trail, .pagebar-do) { position: static; }');
	});

	it('keeps a link’s touch area clear and the open tab’s icon drawn in a forced palette', () => {
		const forced = /the icons and the marks[^\n]*\n([^\n]*)/.exec(STYLE)?.[1] ?? '';
		// an id's ::after is a finger's reach (src/styles/touch.css), so painting every link's hides the id
		expect(forced).toContain('.side-menu::before');
		expect(forced).not.toMatch(/, a\.ext::(?:before|after)/);
		expect(STYLE).toContain('background-color: var(--tab-open, CanvasText) !important;');
	});

	it('writes a running Session’s chip in the pen’s own ink in Dusk 2', () => {
		expect(STYLE).toContain(
			'[data-look="dusk2"] header span.state[role="status"] { color: var(--on-pen); }'
		);
	});

	it("draws Today's lists as flat rows, Linear's way: no box round a list, each row split from the next by a Hairline", () => {
		expect(STYLE).toContain('.causes:has(.yrow) { margin-top: var(--space-3); padding: 0; }');
		expect(STYLE).toMatch(
			/^\.yrow \{[^}]*border-bottom: 1px solid var\(--line\);[^}]*grid-template-areas: "ico who move act";/m
		);
		expect(STYLE).toMatch(
			/^\.cfam h3 \{[^}]*border-bottom: 1px solid var\(--line\);[^}]*color: var\(--ink\);[^}]*font-weight: 600;/m
		);
		// a row's Cause label is in its family's hue drawn toward Ink, as a count pill's figure is, and the move itself is Ink
		expect(STYLE).toMatch(
			/^\.yrow \.clabel \{[^}]*color: color-mix\(in oklab, var\(--h\) 62%, var\(--ink\)\);/m
		);
		expect(STYLE).toMatch(/^\.yrow \.move \{[^}]*color: var\(--ink\);/m);
		const lists =
			/^\.band:is\(\[data-band="done"\], \[data-band="running"\]\) \.lines \{([^}]*)\}/m.exec(
				STYLE
			)?.[1] ?? '';
		expect(lists).not.toMatch(/border-radius|box-shadow|background/);
	});

	it('draws a merged Feature’s status box as nobody’s move: no wash, the Hairline its edge', () => {
		// it comes after the box's wash, so the plain Paper wins
		const wash = STYLE.indexOf('.lb-standing { background: color-mix(');
		const plain = STYLE.indexOf(
			'.lb-standing.lb-merged { background: var(--bg); border-color: var(--line); }'
		);
		expect(wash).toBeGreaterThan(-1);
		expect(plain).toBeGreaterThan(wash);
	});

	it('gives the status box’s button and the five tabs a finger’s height on a phone, and room on one row at 390px', () => {
		const phone = STYLE.slice(STYLE.indexOf('@media (max-width: 760px)'));
		expect(phone).toMatch(
			/\.lb-standing \.lb-do :is\(a, button\)\.act, \.lb-standing \.lb-do button\.fact, \.lb-body \.lb-tabs \[role="tab"\][^{]*\{ min-height: 44px; \}/
		);
		const small = STYLE.slice(STYLE.indexOf('@media (max-width: 480px)'));
		expect(small).toMatch(/\.lb-body \.lb-tabs \{ flex-wrap: wrap; gap: 0; \}/);
	});

	it('gives every view’s sidebar entry a drawn icon, so none falls back to a filled square', () => {
		// each drawing is a token, drawn once, which the entry and every other place that names the view take
		for (const [view] of VIEWS) {
			const drawing = new RegExp(`--ico-${view}: url\\("data:image/svg\\+xml,([^"]*)"\\)`).exec(
				STYLE
			);
			expect(drawing, `no --ico-${view} drawing`).not.toBeNull();
			// a line drawing on the sidebar's one 1.5 stroke
			const svg = decodeURIComponent(drawing?.[1] ?? '');
			for (const attr of [
				"viewBox='0 0 16 16'",
				"fill='none'",
				"stroke-width='1.5'",
				"stroke-linecap='round'",
				"stroke-linejoin='round'"
			])
				expect(svg).toContain(attr);
			expect(STYLE).toContain(
				`.side a[data-view="${view}"], [data-place="${view}"]) { --ico: var(--ico-${view});`
			);
		}
	});

	it('gives each Cause family a hue of the state set and an icon, and each Cause an icon of its own', () => {
		const hues = { decide: 'ask', code: 'fault', machine: 'blue', held: 'purple', unknown: 'gray' };
		for (const { family } of CAUSE_FAMILIES) {
			expect(STYLE).toContain(`.cfam[data-family="${family}"] { --h: var(--${hues[family]}); }`);
			expect(STYLE).toContain(
				`.cfam[data-family="${family}"] .fico { --ico: url("data:image/svg+xml,`
			);
		}
		for (const cause of CAUSES)
			expect(STYLE).toContain(
				`.yrow[data-cause="${cause}"] .cico { --ico: url("data:image/svg+xml,`
			);
	});

	it("shows a Your move row's actions at rest, says why it stopped in Muted, and makes the whole row the target", () => {
		// no button is found only by pointing at its row
		expect(STYLE).not.toContain('.yrow .act { opacity: 0;');
		// a Go that is all that is left stays filled, also beside a link to its pull request
		expect(STYLE).toContain(
			'.yrow .act > :not(:first-child) .act.go:not([data-alone], [data-armed="true"])'
		);
		expect(STYLE).toContain('.yrow .move .cdo + .cwhy { color: var(--muted);');
		// a class the drawer's move box shares lays a row's words out as one sentence, not one line each
		expect(STYLE).toMatch(/^\.yrow \.move \{[^}]*display: block;/m);
		expect(STYLE).toContain('.yrow { cursor: pointer; }');
		// on a phone the icon and title take a line, then the Cause, then its actions under it
		expect(STYLE).toContain('.yrow { grid-template-areas: "ico who" ". move" ". act";');
	});

	it('puts the actions of a Your move row under its words where they would squeeze them out, and a fault under the row', () => {
		const under = 'grid-template-areas: "ico who move move" ". . act act";';
		const at = (query: string) =>
			STYLE.split(`@media ${query} {`)
				.slice(1)
				.map((s) => s.split('\n}')[0] ?? '')
				.join('\n');
		// two actions or more, in a window with no room for them beside the words
		expect(
			at('(min-width: 761px) and (max-width: 1279px)')
				.split('\n')
				.find((l) => l.trim().startsWith('.yrow:has(> .act > :nth-child(2)) {'))
		).toContain(under);
		// a held Go says why it waits beside itself, so it is never in the words' line
		expect(
			at('(min-width: 761px)')
				.split('\n')
				.find((l) => l.trim().startsWith('.yrow:has(.go-wait) {'))
		).toContain(under);
		// the fault spans the row, and the one in the button's column stays out of it
		expect(STYLE).toContain('.yrow .goact .fresult { display: none; }');
		expect(STYLE).toContain('.yrow > .fresult { grid-column: 2 / -1; max-width: none; }');
	});

	it('sizes the titles of Your move to the longest one, keeps five rows of a long family, and scrolls inside its own box', () => {
		expect(STYLE).toContain('fit-content(var(--who))');
		expect(STYLE).toContain('grid-template-columns: subgrid;');
		expect(STYLE).toContain(
			'.cfam:not([data-open="true"]) .rows[data-long] > .yrow:nth-of-type(n + 6) { display: none; }'
		);
		expect(STYLE).toMatch(/^#scroll \{[^}]*position: relative;/m);
		expect(STYLE).toMatch(/^\.notice p \{[^}]*max-width: 75ch;/m);
	});

	it("shows only the open view's ? button, and draws no Key or legend any more", () => {
		expect(STYLE).toMatch(/^\.how-open\[data-how\] \{ display: none; \}$/m);
		for (const v of ['today', 'board', 'table', 'overview', 'fleet', 'measures', 'survey'])
			expect(STYLE).toContain(`body:has(#panels[data-view="${v}"]) .how-open[data-how="${v}"]`);
		// How this works is a box over the page, in the panel's paper
		expect(STYLE).toMatch(/^\.how \{[^}]*background: var\(--bg\);[^}]*position: fixed;/m);
		expect(STYLE).not.toMatch(/\.(legend|fleetkey|wf-legend)\b/);
		expect(STYLE).not.toMatch(/(^|[\s,(])\.key\b/m);
	});

	it("keeps the Handbook's Contents in the sidebar beside a column, a sheet under its button where the sidebar is a top bar, rising from the foot on a phone, and an Article's code and tables whole", () => {
		expect(STYLE).toContain(
			'@media (min-width: 1100px) {\n\t.hb-toc::details-content { content-visibility: visible; }\n}'
		);
		const bar =
			STYLE.split(
				'@media (max-width: 1099px) {\n\t.side a.hb-back, .side a.hb-home { flex: none; }'
			)[1]?.split('\n}')[0] ?? '';
		expect(bar).toMatch(/\.hb-sheet \{[^}]*position: absolute;/);
		expect(bar).toMatch(/\.hb-toc > summary \{[^}]*display: flex;/);
		const phone = STYLE.split('@media (max-width: 480px) {')[1]?.split('\n}')[0] ?? '';
		expect(phone).toMatch(/\.hb-side \.hb-toc \.hb-sheet \{[^}]*bottom: 0;[^}]*position: fixed;/);
		expect(phone).toContain('.hb-toc[open] > summary::after { background: var(--scrim);');
		expect(STYLE).toMatch(/^\.prose pre \{[^}]*max-height: none;[^}]*white-space: pre;/m);
		expect(STYLE).toMatch(/^\.prose :is\(th, td\) \{[^}]*white-space: normal;/m);
		expect(STYLE).toContain('.prose :is(p, ul, ol, blockquote) { max-width: 60ch; }');
	});

	it('sets a Workflow map’s words at 12px or more, and gives the map the system’s colours in a forced palette', () => {
		expect(STYLE).toContain('.wm-loop { fill: var(--muted); font: var(--text-xs) var(--sans); }');
		expect(STYLE).toContain(
			'.wm-state { fill: var(--ink); font: 500 var(--text-xs) var(--sans); }'
		);
		expect(STYLE).not.toMatch(/\.wm-[\w-]+ \{[^}]*font: (?:\d+ )?var\(--text-2xs\)/);
		const forced =
			/@media \(forced-colors: active\) \{\n\t\.wm-svg[^]*?\n\}/.exec(STYLE)?.[0] ?? '';
		expect(forced).toContain('fill: Canvas; stroke: CanvasText;');
		expect(forced).toContain('> a.wm-on > .wm-box { stroke: Highlight; }');
		expect(forced).toMatch(/\.wm-name[^{]*\{ fill: CanvasText; \}/);
		expect(forced).toMatch(/\.wm-note[^{]*\{ fill: GrayText; \}/);
	});

	it('keeps a phone’s stacked Workflow table cell one value, a fact’s mark beside its link', () => {
		expect(STYLE).toMatch(
			/@media \(max-width: 760px\) \{[^@]*\.wf-stack \.wf-cell \{ min-width: 0; \}/
		);
	});

	it('keeps the Session head’s end marks and the red Result’s ring in a forced palette, in the system’s text colour', () => {
		const forced =
			/@media \(forced-colors: active\) \{\n\t\.run dd\[data-end\]::before[^]*?\n\}/.exec(
				STYLE
			)?.[0] ?? '';
		expect(forced).toContain('.verdict a::before');
		expect(forced).toContain('--fault: CanvasText;');
		expect(forced).toContain('--built: CanvasText;');
		expect(forced).toContain('forced-color-adjust: none;');
	});

	it('draws Compare’s timelines as flat rows that scroll with the page, and a heading’s id in the muted ink', () => {
		expect(STYLE).toMatch(/^\.cmp-tl \{[^}]*border-top: 1px solid var\(--line\);/m);
		expect(STYLE).not.toMatch(/\.cmp-tl \{[^}]*(overflow|max-height|border-radius)/);
		expect(STYLE).not.toContain('.cmp-scroll');
		expect(STYLE).toContain(
			'header :is(h1, h2) > :is(span, a) { color: var(--muted); font-size: var(--text-xs); font-weight: 400;'
		);
	});

	it('spaces by the --space steps and sizes type by the --text steps, which DESIGN.md lists (ADR 0052)', () => {
		// Dusk 2 sets the same steps to sizes of its own on one line, so each scale is read from its own sheets
		const quiet = STYLE.replace(DUSK2, '').replace(APP, '');
		const own = DUSK2.split('\n').find((l) => l.startsWith(`${DUSK2_LIGHT} { --space-`)) ?? '';
		const scale = (name: string, css = quiet): Record<string, string> =>
			Object.fromEntries(
				[...css.matchAll(new RegExp(`--${name}-([\\w-]+): (\\d*\\.?\\d+px);`, 'g'))].map(
					([, k = '', v = '']) => [k, v]
				)
			);
		// the stylesheet's declarations, its comments left out
		const declarations = (props: string, css = STYLE): string[] =>
			[
				...css
					.replace(/\/\*[\s\S]*?\*\//g, '')
					.matchAll(new RegExp(`(?:^|[\\s;{])(?:${props})\\s*:\\s*([^;}]*)`, 'g'))
			].map(([, value = '']) => value);
		const space = scale('space');
		expect(Object.keys(space).length).toBeGreaterThan(8);
		// a padding, margin or gap in pixels is a step, unless it is a Hairline or a nudge of 3px that sets a mark on a line
		const literalsIn = (css: string) =>
			declarations('(?:padding|margin|gap|row-gap|column-gap)(?:-[a-z-]+)?', css)
				.flatMap((value) => value.match(/-?\d*\.?\d+px/g) ?? [])
				.filter((px) => !['1px', '3px', '-3px'].includes(px));
		const literals = literalsIn(quiet);
		expect(literalsIn(DUSK2)).toEqual([]);
		expect(literalsIn(APP)).toEqual([]);
		const onScale = Object.values(space);
		expect(literals.filter((px) => onScale.includes(px.replace('-', '')))).toEqual([]);
		// the values off the scale the page held when the scale came in: each count may only fall, so lower it when a rule moves onto a step
		const count = (values: string[]) =>
			values.reduce<Record<string, number>>((n, v) => ({ ...n, [v]: (n[v] ?? 0) + 1 }), {});
		expect(count(literals)).toEqual({
			'5px': 16,
			'18px': 8,
			'7px': 5,
			'28px': 5,
			'22px': 4,
			'9px': 2,
			'13px': 2,
			'36px': 2,
			'64px': 2,
			'70px': 2,
			'17px': 1,
			'38px': 1,
			'44px': 1,
			'-22px': 1,
			'-7px': 1,
			'-5px': 1,
			'-9px': 1
		});
		// every font size is a --text step
		expect(declarations('font|font-size').filter((value) => /\d+px/.test(value))).toEqual([]);
		// DESIGN.md's frontmatter `spacing:` and `type-scale:` are the two scales, key for key
		const front =
			readFileSync(new URL('../DESIGN.md', import.meta.url), 'utf8').split('\n---')[0] ?? '';
		const listed = (key: string): Record<string, string> => {
			const block = front.split(`\n${key}:\n`)[1]?.split(/\n(?! {2})/)[0] ?? '';
			return Object.fromEntries(
				[...block.matchAll(/^ {2}"?([\w.-]+)"?: "([^"]+)"$/gm)].map(([, k = '', v = '']) => [k, v])
			);
		};
		expect(listed('spacing')).toEqual(space);
		expect(listed('type-scale')).toEqual(scale('text'));
		expect(Object.keys(scale('space', own))).toEqual(Object.keys(space));
		expect(Object.keys(scale('text', own)).sort()).toEqual(Object.keys(scale('text')).sort());
		expect(listed('spacing-dusk2')).toEqual(scale('space', own));
		expect(listed('type-scale-dusk2')).toEqual(scale('text', own));
		// a phone's larger type is the same steps, for the two looks that are not Dusk 2
		const phone = APP.split('\n').find((l) => l.includes('{ --text-2xs')) ?? '';
		expect(listed('type-scale-phone')).toEqual(scale('text', phone));
	});

	it('stacks a Fleet line where its shelf, not the window, is too narrow for the columns, and gives a Survey card no more than its column', () => {
		expect(STYLE).toContain('.fleet .shelf, .sweepgrid { container: shelf / inline-size; }');
		// the fixed columns beside the title, at their narrow widths, in rem: with the title's 14ch and its cell's padding they fit a shelf from the width where the lines stop stacking
		const stacks = Number(/@container shelf \(max-width: (\d+)px\)/.exec(STYLE)?.[1]);
		const fixed = 9.5 + 4.25 + 6.5 + 9.5 + 5.5 + 4 + 13.5;
		expect(stacks + 1 - fixed * 16).toBeGreaterThanOrEqual(130);
		expect(STYLE).toMatch(/^\.survey \.scards \{[^}]*grid-template-columns: minmax\(0, 1fr\);/m);
	});

	it('draws marks and what is chosen in the system’s colours in a forced palette, and scrolls a focused line clear of the Follow bar', () => {
		const forced = STYLE.slice(STYLE.indexOf('/* A forced palette'));
		expect(forced).toMatch(/\.bmark::before[^{]*\{ background-color: CanvasText !important; \}/);
		expect(forced).toMatch(
			/\.side a\[aria-current="page"\][^{]*\{ background: Highlight !important;/
		);
		expect(STYLE).toMatch(
			/^#scroll:has\(\.tx-follow:not\(\[hidden\]\)\)[^{]*\{ scroll-padding-bottom:/m
		);
	});

	it('is the CSS files in src/styles/, each named once in SHEETS, in the cascade’s order, each a whole number of rules', () => {
		const files = readdirSync(new URL('./styles/', import.meta.url))
			.filter((name) => name.endsWith('.css'))
			.map((name) => name.slice(0, -'.css'.length));
		expect([...SHEETS].sort()).toEqual(files.sort());
		expect(new Set(SHEETS).size).toBe(SHEETS.length);
		for (const name of SHEETS) {
			const css = readFileSync(new URL(`./styles/${name}.css`, import.meta.url), 'utf8');
			expect(css.endsWith('\n'), name).toBe(true);
			expect(css.match(/\{/g)?.length ?? 0, name).toBe(css.match(/\}/g)?.length ?? 0);
		}
		expect(
			STYLE.startsWith(`\n${readFileSync(new URL('./styles/tokens.css', import.meta.url), 'utf8')}`)
		).toBe(true);
	});

	it('names no class, id or attribute that no code of the page draws', () => {
		const code = `const a = html\`<li class="tx-call \${kind}" data-end="\${end}">\`; el.dataset.armed = '1'; const k = \`tk-\${'keyword'}\`;`;
		expect(
			undrawnSelectors(
				'.tx-call, .tk-keyword { color: red; }\n[data-end], [data-armed="1"] { gap: 0; }\n@keyframes f { from { opacity: 0; } }\n@media (x) { .tx-gone, #old { color: red; } }',
				code
			)
		).toEqual(['.tx-gone', '#old']);
		// a selector of the page whose class, id or attribute nothing draws styles nothing: take it out with its rule
		expect(undrawnSelectors(STYLE, drawingCode())).toEqual([]);
	});
});

describe('the Settings page', () => {
	it('gives Settings an icon and a hue of its own, and stacks a setting’s key over its value on a phone', () => {
		expect(STYLE).toContain(
			':is(.side .side-pages a[href="/settings"], [data-place="settings"]) { --ico: var(--ico-settings); --nav: var(--nav-blue); }'
		);
		expect(STYLE).toContain('--ico-settings: url(');
		expect(STYLE).toMatch(/^\.set-row \{[^}]*grid-template-columns: minmax\(0, 12rem\)/m);
		expect(STYLE).toContain('\t.set-row { grid-template-columns: minmax(0, 1fr); }');
	});

	it('gives a field an edge that shows, a finger’s reach and a switch the system draws in a forced palette', () => {
		// the edge every control takes, at least 3:1 on the page in both schemes
		for (const kind of ['input\\[type="text"\\]', 'input\\[role="switch"\\]', 'textarea'])
			expect(STYLE).toMatch(
				new RegExp(`^\\.set-field ${kind} \\{[^}]*border: 1px solid var\\(--line-control\\)`, 'm')
			);
		expect(STYLE).toContain(
			'\t.set-field input[type="text"] { font-size: var(--text-xl); height: 44px; }'
		);
		expect(STYLE.slice(STYLE.indexOf('/* A forced palette'))).toMatch(
			/\.set-field input\[role="switch"\] \{ appearance: auto;/
		);
	});
});

describe('the tabs of the Settings page', () => {
	it('stay in sight as the page scrolls, but not in a short window, where they would cover the field', () => {
		expect(STYLE).toMatch(/^\.set-tabs \{[^}]*position: sticky; top: 0/m);
		expect(STYLE).toMatch(/@media \(max-height: 480px\) \{[^@]*\.set-tabs \{ position: static/);
	});

	it('mark the open one by an edge, in a forced palette too', () => {
		expect(STYLE).toContain(
			'.set-tabs [role="tab"][aria-selected="true"] { border-bottom-color: var(--accent);'
		);
		expect(STYLE).toContain(
			'.set-tabs [role="tab"][aria-selected="true"] { border-bottom-color: Highlight; }'
		);
	});
});

describe('the Save bar of the Settings page', () => {
	it('leaves the window’s foot in a short window, so it never covers the field being typed in', () => {
		expect(STYLE).toMatch(/^\.set-save \{[^}]*position: sticky/m);
		expect(STYLE).toMatch(/@media \(max-height: 480px\) \{\s*\.set-save \{ position: static; \}/);
	});
});

describe('the Entries of a Logbook', () => {
	it('centres a Session’s mark on its first line, which a finger’s link makes taller', () => {
		expect(STYLE).toMatch(/^\.book \{ --row: 24px;/m);
		expect(STYLE).toMatch(/^\t\.book \{ --row: 44px; \}$/m);
		// a Session's ring is 10px, the running one's 14px
		for (const half of [5, 7])
			expect(STYLE).toContain(
				`top: calc(var(--space-2) + var(--row) / 2 - ${String(half)}px); width: ${String(half * 2)}px; }`
			);
	});

	it('wraps where a Build ended, a finger tall on a phone, and keeps a paragraph to a readable line', () => {
		const rule = STYLE.split('\n').find((l) => l.startsWith('.book .endat {')) ?? '';
		expect(rule).not.toMatch(/nowrap|ellipsis/);
		expect(STYLE).toMatch(/^\t\.book \.endat \{[^}]*min-height: 44px; \}$/m);
		expect(STYLE).toMatch(/^\.book > li > p \{[^}]*max-width: 75ch; \}$/m);
	});
});

describe('a page’s bar on a phone', () => {
	it('keeps the page’s button and its ? on the trail’s row, but on the narrowest', () => {
		expect(STYLE).toMatch(
			/@media \(min-width: 361px\) and \(max-width: 760px\) \{\n\t\.pagebar:has\(> \.pagebar-do\) \{ flex-wrap: nowrap; \}/
		);
	});

	it('underlines the link to a question’s thread, as it stands among words of its own colour', () => {
		expect(STYLE).toMatch(/^\.lb-via a\.ext \{[^}]*text-decoration: underline/m);
	});
});

describe('the marks of a failure the Session recovered from', () => {
	it('draws the recovered mark and the Failure class in the muted ink, with no fault hue', () => {
		const rules = (name: string) =>
			[...STYLE.matchAll(new RegExp(`\\${name}[^{]*\\{[^}]*\\}`, 'g'))].map((m) => m[0]).join('\n');
		expect(rules('.tx-mended')).toContain('var(--muted)');
		expect(rules('.tx-mended')).not.toContain('--fault');
		expect(rules('.tx-class')).toContain('var(--muted)');
		expect(STYLE).toContain(
			'.tx-failures .tx-unrecovered { color: var(--ink); font-weight: 500; }'
		);
	});
});

// The elements a rule may not reach as a bare descendant. A span is a generic inline container: `.tx-diff span` also styles a span the markup later nests inside one, as `header span.state` once reached the run header's pill. The Review raised it on three Features (R44, R45, R53; #1007).
const BARE_ELEMENTS = ['span'];

// a compound that is the element alone, with no class or id, and at most attributes and pseudo-classes or -elements: `span`, `span[data-end]`, `span::before`
const BARE = new RegExp(
	`^(?:${BARE_ELEMENTS.join('|')})(?:\\[[^\\]]*\\]|::?[\\w-]+(?:\\([^)]*\\))?)*$`
);

// The text up to each top-level comma, one selector of a list
function splitList(list: string): string[] {
	const parts: string[] = [];
	let depth = 0;
	let quote = '';
	let part = '';
	for (const ch of list) {
		if (quote !== '') {
			if (ch === quote) quote = '';
		} else if (ch === '"' || ch === "'") quote = ch;
		else if (ch === '(' || ch === '[') depth++;
		else if (ch === ')' || ch === ']') depth--;
		else if (ch === ',' && depth === 0) {
			parts.push(part);
			part = '';
			continue;
		}
		part += ch;
	}
	return [...parts, part].map((p) => p.trim()).filter((p) => p !== '');
}

// A selector's compounds, each with the combinator before it: ' ' (descendant), '>', '+', '~', or '' for the first
function compoundsOf(selector: string): { combinator: string; text: string }[] {
	const out: { combinator: string; text: string }[] = [];
	let depth = 0;
	let quote = '';
	let text = '';
	let combinator = '';
	const push = () => {
		if (text === '') return;
		out.push({ combinator, text });
		text = '';
		combinator = '';
	};
	for (const ch of selector.trim()) {
		if (quote !== '') {
			if (ch === quote) quote = '';
		} else if (ch === '"' || ch === "'") quote = ch;
		else if (ch === '(' || ch === '[') depth++;
		else if (ch === ')' || ch === ']') depth--;
		else if (depth === 0 && /[\s>+~]/.test(ch)) {
			push();
			combinator = /\s/.test(ch) ? combinator || ' ' : ch;
			continue;
		}
		text += ch;
	}
	push();
	return out;
}

// The selector lists inside a compound's :is(), :where(), :not() and :has()
function argumentsOf(compound: string): string[] {
	return [...compound.matchAll(/:(?:is|where|not|has)\(/g)].map((m) => {
		const start = m.index + m[0].length;
		let depth = 1;
		let end = start;
		while (end < compound.length && depth > 0) {
			if (compound[end] === '(') depth++;
			if (compound[end] === ')') depth--;
			end++;
		}
		return compound.slice(start, end - 1);
	});
}

// Whether a selector, or one inside its :is() and the like, ends in a bare element after a descendant combinator
function hasBareDescendant(selector: string): boolean {
	return compoundsOf(selector).some(
		(c) =>
			(c.combinator === ' ' && BARE.test(c.text)) ||
			argumentsOf(c.text).some((list) => splitList(list).some(hasBareDescendant))
	);
}

// Each rule's selectors, the comments off and the @media and @keyframes preludes left out
function selectorsOf(css: string): string[] {
	return [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{/g)]
		.map((m) => m[1] ?? '')
		.filter((prelude) => !prelude.trim().startsWith('@'))
		.flatMap(splitList);
}

describe('a rule that styles a span', () => {
	it('fails a bare descendant span, and passes a direct child', () => {
		expect(hasBareDescendant('.tx-diff span')).toBe(true);
		expect(hasBareDescendant('.tx-diff > span')).toBe(false);
	});

	it('fails a span with only an attribute, a pseudo-class or a pseudo-element, and one inside :is() or :not()', () => {
		expect(hasBareDescendant('.ticks span[data-end]')).toBe(true);
		expect(hasBareDescendant('.row span:first-child')).toBe(true);
		expect(hasBareDescendant('.row span::before')).toBe(true);
		expect(hasBareDescendant('.band:is([data-band="done"], .x) span')).toBe(true);
		expect(hasBareDescendant('.row:is(.a span, .b)')).toBe(true);
		expect(hasBareDescendant('.row:not(.a span)')).toBe(true);
	});

	it('passes a span with a class, one under `>`, and a descendant that is not a span', () => {
		expect(hasBareDescendant('.ticks > span[data-end]')).toBe(false);
		expect(hasBareDescendant('header span.state[role="status"]')).toBe(false);
		expect(hasBareDescendant('.log .out > span small::before')).toBe(false);
		expect(hasBareDescendant('.row:has(> span)')).toBe(false);
		expect(hasBareDescendant('.row:is(.a > span, .b)')).toBe(false);
		expect(hasBareDescendant('.wf-steps > li > span')).toBe(false);
		expect(hasBareDescendant('.lb-cost td > span')).toBe(false);
		expect(hasBareDescendant('.span-name b')).toBe(false);
	});

	it('is never a bare descendant in the page stylesheet: it is `>` for a direct child, or the span has a class', () => {
		const selectors = selectorsOf(STYLE);
		// a parse that lost the rules would pass for the wrong reason
		expect(selectors.length).toBeGreaterThan(500);
		expect(selectors).toContain('.tx-diff > span');
		expect(
			selectors
				.filter(hasBareDescendant)
				.map(
					(s) =>
						`${s}: write \`>\` between the span and its parent where it is a direct child, or give the span a class`
				)
		).toEqual([]);
	});
});

// Each rule that once ended in a bare `span` descendant, as it was and as it is now
const MOVED: readonly (readonly [string, string])[] = [
	['.scale span', '.scale > span'],
	['.scale span[data-place="above"]', '.scale > span[data-place="above"]'],
	['.scale span[data-place="below"]', '.scale > span[data-place="below"]'],
	['.ticks span', '.ticks > span'],
	['.ticks span[data-end]', '.ticks > span[data-end]'],
	['.ticks span[data-minor]', '.ticks > span[data-minor]'],
	['button.why span', 'button.why > span'],
	['button.why[aria-expanded="true"] span', 'button.why[aria-expanded="true"] > span'],
	['.wf-steps span', '.wf-steps > li > span'],
	['.lb-cost td span', '.lb-cost td > span'],
	['.mat .now button.why span', '.mat .now button.why > span'],
	['#cards .stat.limit span', '#cards .stat.limit > span'],
	['.survey .sadr span', '.survey .sadr > span'],
	['.lb-picks span', '.lb-picks :is(li, label) > span'],
	[
		'.lb-list li[data-state="sent"]:not([data-pending="true"]) .lb-ix span',
		'.lb-list li[data-state="sent"]:not([data-pending="true"]) .lb-ix > span'
	],
	['.table .ffold span', '.table .ffold > span']
];

describe('a rule moved from a bare `span` descendant to `>`', () => {
	const at = new Date(Date.UTC(2026, 10, 10, 9, 0));
	let root: string;
	let windows: Window[];
	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), 'nightjar-ui-style-'));
		windows = [];
	});
	afterEach(async () => {
		await Promise.all(windows.map((w) => w.happyDOM.close()));
		rmSync(root, { recursive: true, force: true });
	});

	// The pages that draw what the moved rules style, as the page draws them: the Board and the other views over a run past its Daily limit with a Feature waiting on the person, the Measures with a day's spend, the Fleet, the Workflows and one Workflow's page, a Logbook's cost table and a Session's header
	async function pages(): Promise<string[]> {
		// placeholder repo names only: scripts/leak-check.ts rejects a real one
		writeFileSync(
			join(root, 'factory.json'),
			JSON.stringify({
				tracker: { type: 'github', repo: 'o/app' },
				codeHost: { type: 'github', repo: 'o/app' },
				check: 'npm test',
				allowedCommands: ['npm test'],
				workflows: {
					design: { steps: [{ name: 'Polish', prompt: 'Polish it.', point: 'afterAllTickets' }] }
				}
			})
		);
		const spent: Entry = {
			at: new Date(at.getTime() - 60 * 60_000).toISOString(),
			repo: 'o/app',
			feature: '4',
			ticket: '1',
			branch: 'factory/4',
			step: 'build',
			session: 's-4',
			costUsd: 9,
			outcome: 'built',
			durationMs: 10 * 60_000
		};
		record(ledgerPath(root), spent);
		new StatusFile({
			path: join(root, '.factory', 'status.json'),
			spend: fileSpend(ledgerPath(root)),
			now: () => at,
			pid: 42,
			dailyUsd: 8,
			watching: true
		}).doing({ kind: 'idle', nextPollAt: at.toISOString() });
		const tracker = new FakeTracker('ann', () => at);
		tracker.add({ id: '2', title: 'Asked', assignees: ['ann'], signals: ['needsInfo'] });
		const links: Links = {
			...NO_LINKS,
			tracker: 'GitHub',
			issue: (id) => `https://github.com/o/app/issues/${id}`
		};
		const windowsOf = WINDOW_DAYS.map((days) =>
			windowMeasures({
				entries: [spent],
				logbooks: new Map(),
				builds: [],
				pullStates: new Map(),
				now: at,
				days
			})
		);
		const board = renderPanels(
			root,
			readFactory(root, { now: () => at, alive: () => true }),
			links,
			{ last: await readUpcoming({ tracker, person: 'ann' }, () => at), fault: null },
			true,
			{
				measures: measures({
					entries: [spent],
					logbooks: new Map(),
					pullStates: new Map(),
					now: at
				}),
				windows: windowsOf,
				changes: [],
				note: null,
				fault: null,
				readAt: at.toISOString(),
				retros: { merged: [], unlinked: [] }
			},
			undefined,
			{ repos: [], now: at }
		);
		const workflow = await workflowMain(root, 'design');
		const cost = aboutCard(
			{
				feature: '4',
				recorded: true,
				items: [
					{
						kind: 'session',
						session: {
							id: 's-4',
							at: spent.at,
							kind: 'build',
							ticket: '1',
							outcome: 'built',
							costUsd: 9,
							durationMs: 60_000,
							transcript: '/dev/null'
						}
					}
				]
			},
			escape
		);
		return [board, await workflowsMain(root), workflow?.main ?? '', cost, noSessionPage('s-4')];
	}

	function documentOf(markup: string) {
		const window = new Window();
		windows.push(window);
		window.document.body.innerHTML = markup;
		return window.document;
	}

	it('styles the same elements as before on every page that draws them', async () => {
		const docs = (await pages()).map(documentOf);
		const reached = new Map<string, number>();
		const apart: string[] = [];
		for (const [was, is] of MOVED) {
			for (const doc of docs) {
				const before = [...doc.querySelectorAll(was)];
				const after = [...doc.querySelectorAll(is)];
				reached.set(is, (reached.get(is) ?? 0) + after.length);
				for (const e of before.filter((b) => !after.includes(b)))
					apart.push(`${was} reached, ${is} does not: ${e.outerHTML}`);
				for (const e of after.filter((a) => !before.includes(a)))
					apart.push(`${is} reaches, ${was} did not: ${e.outerHTML}`);
			}
		}
		expect(apart).toEqual([]);
		// each rule that styles a span on a page as drawn here reaches one, so none passes for want of markup; the rest style a span only a script marks (`aria-expanded="true"`) or only some data draws
		for (const is of [
			'.scale > span',
			'.ticks > span',
			'.ticks > span[data-end]',
			'.ticks > span[data-minor]',
			'button.why > span',
			'.wf-steps > li > span',
			'.lb-cost td > span',
			'#cards .stat.limit > span',
			'.table .ffold > span'
		])
			expect([is, reached.get(is) ?? 0]).not.toEqual([is, 0]);
	});
});
