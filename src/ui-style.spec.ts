import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { STYLE } from './ui-style.js';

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

// The page-level checks (hit areas, the type ramp, Hue-Plus-Shape) read the stylesheet as served, in ui.spec.ts.
describe('the page stylesheet', () => {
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

	it('draws the Logbook page without boxes, its rules held to .lb-body so the Workflows pages keep theirs', () => {
		// the cards lose their border, and This build sits beside the build across a Hairline where the page is wide
		expect(STYLE).toContain('.lb-body .wf-card { border: 0; border-radius: 0; padding: 0; }');
		expect(STYLE).toMatch(
			/@media \(min-width: 1100px\) \{\n\t\.lb-body \{[^}]*\}\n\t\.lb-body > \.wf-side \{[^}]*border-left: 1px solid var\(--line\);/
		);
		// the open part's facts are one Muted line, and its panel lays out only while shown, so `hidden` still hides it
		expect(STYLE).toMatch(/^\.lb-body \.wf-facts \{[^}]*color: var\(--muted\); display: flex;/m);
		expect(STYLE).toContain('.lb-body .wf-box:not([hidden]) {');
		expect(STYLE).not.toMatch(/^\.lb-body \.wf-box \{[^}]*display:/m);
		// every rule of the page's names .lb-body, never a bare .wf- class the Workflows pages share
		const rules =
			STYLE.split('/* The Logbook page has no boxes')[1]?.split('.lb-all .book {')[0] ?? '';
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

	it('draws the Fleet’s More filters as a chip with a chevron that turns when it opens, 44px tall to a finger, and a later shelf’s column heads at no height', () => {
		expect(STYLE).toMatch(
			/^\.fleet \.fleetfilters > summary \{[^}]*border-radius: 9999px;[^}]*min-height: 24px;/m
		);
		expect(STYLE).toMatch(
			/^\.fleet \.fleetfilters\[open\] > summary::after \{[^}]*rotate\(-135deg\)/m
		);
		expect(STYLE).toMatch(/^\.fleet \.fleetfilters\[open\] \{ flex-basis: 100%; \}/m);
		const touch = STYLE.split('@media (pointer: coarse) {')[1]?.split('\n}')[0] ?? '';
		expect(touch).toContain('.fleet .fleetfilters > summary,');
		expect(STYLE).toMatch(
			/^\.fleet \.shelf:not\(\[hidden\]\) ~ \.shelf > \.scroll > table > thead th \{[^}]*height: 0;/m
		);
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
