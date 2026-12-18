import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Window } from 'happy-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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
import { STYLE } from './ui-style.js';
import { readUpcoming } from './ui-tracker.js';
import { workflowMain, workflowsMain } from './ui-workflows.js';

// the machine's own Claude login and its Pause never reach a page
ownLogin();

// The page-level checks (hit areas, the type ramp, Hue-Plus-Shape) read the stylesheet as served, in ui.spec.ts.
describe('the page stylesheet', () => {
	it('holds light tokens on :root and dark ones under the machine’s dark scheme, and nothing else decides', () => {
		expect(STYLE).toMatch(/^:root \{ color-scheme: light;/m);
		expect(STYLE).toContain('@media (prefers-color-scheme: dark) {\n:root { color-scheme: dark;');
		expect(STYLE).not.toContain('data-theme');
	});

	it('has no banner and draws no image but the data: icon mask', () => {
		expect(STYLE).not.toContain('.banner');
		expect(STYLE).not.toContain('background-image');
		expect(STYLE).not.toMatch(/url\((?!"data:)/);
	});

	it('has no theme switch', () => {
		expect(STYLE).not.toContain('#themes');
	});

	it('keeps the mark in the sidebar of every page at every width', () => {
		expect(STYLE).toMatch(/^\.mark \{/m);
		expect(STYLE).not.toMatch(/\.mark[^{]*\{[^}]*display: none/);
	});

	it('underlines a link in a spec, as the page’s other text links are', () => {
		expect(STYLE).toMatch(/[,{]?\s?\.md a\.ext[^{]*\{ text-decoration: underline; \}/);
	});

	it('sets a Shelf card’s date apart from its Give the Go, and a Pull request card’s link apart from its time, on the Board and on Today', () => {
		expect(STYLE).toContain(
			'.mat:is([data-state="shelf"], [data-state="pull"]) .clock, .band .entry.pull .clock { align-items: center; display: flex; flex-wrap: wrap; gap: 4px 12px;'
		);
		// the time and cost stay together when they wrap under the link
		expect(STYLE).toContain('.entry.pull .clock > span { white-space: nowrap; }');
		expect(STYLE).toContain(
			'.now p.merged-pr { align-items: center; display: flex; flex-wrap: wrap; gap: 4px 12px; }'
		);
	});

	it('leaves Done’s Tickets and cost split to the Board, so Running starts sooner', () => {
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
		// about 70 characters a line
		expect(measures).toMatch(/\.measures \.lede \{[^}]*max-width: 70ch;/);
		expect(measures).toMatch(/\.lost \.fix \{[^}]*max-width: 70ch;/);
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
			'.mspend { display: grid; gap: 4px; grid-template-columns: minmax(0, 1fr); }'
		);
		expect(STYLE).toContain('.ranked li { grid-column: 1 / -1; grid-template-columns: subgrid; }');
		// a Retro's side is one line where the page is wide
		expect(STYLE).toContain('.retros td small { float: left; margin-right: 12px; }');
		// the global 40px row height does not hold a Retro's row
		expect(STYLE).toContain(
			'.retros tbody tr { border-top: 1px solid var(--line); height: auto; }'
		);
		const phone = STYLE.split('@media (max-width: 760px) {')[1]?.split('\n}')[0] ?? '';
		// and on a phone the table stacks, each measure's name over its Before, After and change
		expect(phone).toContain('.retros :is(table, thead, tbody) { display: block; }');
		expect(phone).toContain('.retros tbody th { grid-column: 1 / -1; min-width: 0; }');
	});

	it('lines up every figure’s value and change across the headline, though a name wraps to two lines', () => {
		expect(STYLE).toMatch(/^\.figure \{[^}]*grid-row: span 4; grid-template-rows: subgrid;/m);
		expect(STYLE).toMatch(/^\.figure dt \{[^}]*align-self: end;/m);
	});

	it('keeps Change first’s rules to the Measures, so Today’s next step keeps its own margins', () => {
		// Today's next step is a p.first too; a bare .first rule reached it
		expect(STYLE).not.toMatch(/^\.first[ {]/m);
		expect(STYLE).toMatch(/^\.measures \.first \{[^}]*margin: 0 0 16px;/m);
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
		expect(touch).toMatch(/\.days > summary \{ min-height: 44px; \}/);
		expect(STYLE).toMatch(/^\.days > summary \{[^}]*min-height: 28px;/m);
	});

	it('holds the same colours as DESIGN.md, which is derived from it', () => {
		// a colour token on :root: a hex or rgba value, not a mix, a share, a shadow or a font
		const tokens = (scheme: 'light' | 'dark'): Record<string, string> => {
			const root =
				STYLE.match(new RegExp(`^:root \\{ color-scheme: ${scheme};(.*)\\}$`, 'm'))?.[1] ?? '';
			return Object.fromEntries(
				[...root.matchAll(/--([\w-]+): (#[0-9a-f]+|rgba\([^)]*\));/gi)].map(
					([, k = '', v = '']) => [k, v]
				)
			);
		};
		// DESIGN.md's frontmatter `colors:`, by scheme: `    key: "value"` under `  light:` and `  dark:`
		const front =
			readFileSync(new URL('../DESIGN.md', import.meta.url), 'utf8').split('\n---')[0] ?? '';
		const colors = (scheme: 'light' | 'dark'): Record<string, string> => {
			const block = front.split(`\n  ${scheme}:\n`)[1]?.split(/\n(?! {4})/)[0] ?? '';
			return Object.fromEntries(
				[...block.matchAll(/^ {4}([\w-]+): "([^"]+)"$/gm)].map(([, k = '', v = '']) => [k, v])
			);
		};
		expect(colors('light')).toEqual(tokens('light'));
		expect(colors('dark')).toEqual(tokens('dark'));
		expect(Object.keys(tokens('light')).length).toBeGreaterThan(10);
	});
});

// The elements a rule may not reach as a bare descendant. A span is a generic inline container: `.tx-diff span` also styles a span the markup later nests inside one, as `header span.state` once reached the run header's pill. The Review raised it on three Features (R44, R45, R53).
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
	['header span', 'header > span'],
	['.legend span', '.legend > span'],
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
	['#cards .stat.limit span', '#cards .stat.limit > span']
];

// The declarations of the rule with exactly this selector, one per entry
const declarationsOf = (selector: string): string[] =>
	(
		STYLE.split('\n')
			.find((line) => line.startsWith(`${selector} { `))
			?.slice(selector.length + 3, -2) ?? ''
	)
		.split(';')
		.map((d) => d.trim())
		.filter((d) => d !== '');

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

	it('styles the same elements as before on every page that draws them, but for the Key’s mover marks, which `.mover` styles alike', async () => {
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
		// the Key's "you move next" and "Nightjar moves next" marks sit one span deeper, in a span.mover whose own rule sets what `.legend span` did
		const mover = (line: string) =>
			line.startsWith('.legend span reached, .legend > span does not: <span class="mover ');
		expect(apart.filter((line) => !mover(line))).toEqual([]);
		expect(apart.filter(mover)).toHaveLength(2);
		expect(declarationsOf('.mover')).toEqual(
			expect.arrayContaining(declarationsOf('.legend > span'))
		);
		expect(declarationsOf('.legend > span').length).toBeGreaterThan(0);
		// each rule that styles a span on a page as drawn here reaches one, so none passes for want of markup; the rest style a span only a script marks (`aria-expanded="true"`) or only some data draws
		for (const is of [
			'header > span',
			'.legend > span',
			'.scale > span',
			'.ticks > span',
			'.ticks > span[data-end]',
			'.ticks > span[data-minor]',
			'button.why > span',
			'.wf-steps > li > span',
			'.lb-cost td > span',
			'#cards .stat.limit > span'
		])
			expect([is, reached.get(is) ?? 0]).not.toEqual([is, 0]);
	});
});
