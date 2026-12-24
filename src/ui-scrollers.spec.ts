import { describe, expect, it } from 'vitest';
import { SCROLLERS_SCRIPT } from './browser-script.js';
import { runInStandIn } from './fakes/browser.js';

// A box of code or a table as wide as what it holds, or narrower.
class Box {
	clientWidth = 300;
	tabIndex = -1;
	readonly attributes = new Map<string, string>();
	constructor(
		public scrollWidth: number,
		readonly dataset: Record<string, string> = {}
	) {}
	setAttribute(name: string, value: string) {
		this.attributes.set(name, value);
	}
	removeAttribute(name: string) {
		if (name === 'tabindex') this.tabIndex = -1;
		else this.attributes.delete(name);
	}
}

function open(boxes: readonly Box[]) {
	let seen: (entries: { target: Box }[]) => void = () => undefined;
	const document: { activeElement: Box | null; querySelectorAll: () => readonly Box[] } = {
		activeElement: null,
		querySelectorAll: () => boxes
	};
	runInStandIn(SCROLLERS_SCRIPT.source, {
		document,
		ResizeObserver: class {
			constructor(told: typeof seen) {
				seen = told;
			}
			observe() {
				return undefined;
			}
		}
	});
	return {
		document,
		resized: (box: Box, scrollWidth: number) => {
			box.scrollWidth = scrollWidth;
			seen([{ target: box }]);
		}
	};
}

describe('the boxes that scroll sideways', () => {
	it('gives a tab stop to one that scrolls and none to one that fits', () => {
		const wide = new Box(900);
		const fits = new Box(300);
		open([wide, fits]);
		expect(wide.tabIndex).toBe(0);
		expect(wide.attributes.size).toBe(0);
		expect(fits.tabIndex).toBe(-1);
	});

	it('names a Survey table as a region while it scrolls, and only then', () => {
		const table = new Box(900, { scrolls: 'The files of candidate 1' });
		const page = open([table]);
		expect(Object.fromEntries(table.attributes)).toEqual({
			role: 'region',
			'aria-label': 'The files of candidate 1'
		});
		page.resized(table, 300);
		expect(table.tabIndex).toBe(-1);
		expect(table.attributes.size).toBe(0);
	});

	it('leaves the tab stop of one with focus, so a window that widens does not drop the focus', () => {
		const code = new Box(900);
		const page = open([code]);
		page.document.activeElement = code;
		page.resized(code, 300);
		expect(code.tabIndex).toBe(0);
	});
});
