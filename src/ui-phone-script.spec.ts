import { type HTMLElement, Window } from 'happy-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { browserScript } from './browser-script.js';

// What a phone's page adds (src/browser/phone.ts), run by happy-dom over the few elements it works on. How a sheet looks as it moves is src/styles/app.css.

let opened: Window[] = [];
afterEach(async () => {
	await Promise.all(opened.map((w) => w.happyDOM.close()));
	opened = [];
});

const BODY = `<nav class="side"><ul class="side-quick"><li><a href="#today" data-view="today">Today</a></li><li><a href="#board" data-view="board">Board</a></li></ul></nav>
<div id="top"><header><button type="button" class="facts-open" aria-expanded="false"></button></header></div>
<main id="panels" data-view="today"></main>
<dialog id="feature"><p id="words">words</p><input id="field"></dialog>
<div class="how" id="how" popover><button class="sheet-close">Close</button></div>`;

function page({ width = 390 } = {}) {
	const window = new Window({
		url: 'http://127.0.0.1/#today',
		width,
		height: 844,
		settings: { enableJavaScriptEvaluation: true }
	});
	opened.push(window);
	const { document } = window;
	document.body.innerHTML = BODY;
	const scrolls: number[] = [];
	const at = { y: 0 };
	Object.defineProperty(window, 'scrollY', { get: () => at.y });
	Object.defineProperty(window, 'scrollTo', {
		value: (x: number | { top: number }, y?: number) => {
			at.y = typeof x === 'number' ? (y ?? 0) : x.top;
			scrolls.push(at.y);
		}
	});
	window.eval(browserScript('phone').source);
	const find = (selector: string): HTMLElement => {
		const el = document.querySelector(selector);
		if (!(el instanceof window.HTMLElement)) throw new Error(`no ${selector}`);
		return el;
	};
	const dialog = document.querySelector('dialog');
	if (dialog === null) throw new Error('no dialog');
	const touch = (type: string, on: string, x: number, y: number, ms: number) => {
		const e = new window.Event(type, { bubbles: true, cancelable: true });
		const touches =
			type === 'touchend' || type === 'touchcancel' ? [] : [{ clientX: x, clientY: y }];
		Object.defineProperty(e, 'touches', { value: touches });
		Object.defineProperty(e, 'timeStamp', { value: ms });
		find(on).dispatchEvent(e);
		return e;
	};
	return {
		window,
		find,
		dialog,
		at,
		scrolls,
		touch,
		// a finger down on `on`, moved by (x, y) and lifted after `ms`
		swipe: (on: string, x: number, y: number, ms = 1000, end = 'touchend') => {
			touch('touchstart', on, 100, 100, 0);
			touch('touchmove', on, 100 + x, 100 + y, ms / 2);
			touch(end, on, 0, 0, ms);
		},
		// what the page's own script does on a tab's press: the view, then the address
		show: (view: string) => {
			find(`a[data-view="${view}"]`).dispatchEvent(
				new window.MouseEvent('click', { bubbles: true, cancelable: true })
			);
			find('#panels').dataset.view = view;
			window.dispatchEvent(new window.Event('hashchange'));
		}
	};
}

describe('a sheet on a phone', () => {
	it('closes when it is pulled down far enough, or flicked, and springs back otherwise', () => {
		const p = page();
		p.dialog.showModal();
		p.swipe('#words', 0, 60);
		expect(p.dialog.open).toBe(true);
		expect(p.dialog.style.transform).toBe('');
		expect(p.dialog.dataset.drag).toBeUndefined();
		p.swipe('#words', 0, 200);
		expect(p.dialog.open).toBe(false);
		p.dialog.showModal();
		p.swipe('#words', 0, 60, 80);
		expect(p.dialog.open).toBe(false);
	});

	it('moves with the finger, and keeps the page from scrolling under it', () => {
		const p = page();
		p.dialog.showModal();
		p.touch('touchstart', '#words', 100, 100, 0);
		const move = p.touch('touchmove', '#words', 100, 150, 100);
		expect(p.dialog.style.transform).toBe('translateY(50px)');
		expect(move.defaultPrevented).toBe(true);
	});

	it('leaves a swipe up or across, one in a scrolled sheet, one in a field and one the phone called off', () => {
		const p = page();
		p.dialog.showModal();
		p.swipe('#words', 0, -200);
		p.swipe('#words', 220, 200);
		p.swipe('#field', 0, 200);
		p.swipe('#words', 0, 200, 1000, 'touchcancel');
		p.dialog.scrollTop = 40;
		p.swipe('#words', 0, 200);
		expect(p.dialog.open).toBe(true);
		expect(p.dialog.style.transform).toBe('');
	});

	it('is not pulled on a wide window', () => {
		const p = page({ width: 1280 });
		p.dialog.showModal();
		p.swipe('#words', 0, 200);
		expect(p.dialog.open).toBe(true);
	});
});

describe('More and How this works on a phone', () => {
	const toggle = (p: ReturnType<typeof page>, type: string, newState: string) => {
		const e = new p.window.Event(type);
		Object.defineProperty(e, 'newState', { value: newState });
		p.find('#how').dispatchEvent(e);
	};
	const inert = (p: ReturnType<typeof page>) =>
		['.side', '#top', '#panels', '#how'].filter((s) => p.find(s).hasAttribute('inert'));

	it('cover the page while open, start the keyboard at Close, and uncover it before they go', () => {
		const p = page();
		toggle(p, 'toggle', 'open');
		expect(inert(p)).toEqual(['.side', '#top', '#panels']);
		expect(p.window.document.activeElement.className).toBe('sheet-close');
		toggle(p, 'beforetoggle', 'closed');
		expect(inert(p)).toEqual([]);
	});

	it('leave what was inert already as it was, and cover nothing on a wide window', () => {
		const p = page();
		p.find('#panels').setAttribute('inert', '');
		toggle(p, 'toggle', 'open');
		toggle(p, 'beforetoggle', 'closed');
		expect(inert(p)).toEqual(['#panels']);
		const wide = page({ width: 1280 });
		toggle(wide, 'toggle', 'open');
		expect(inert(wide)).toEqual([]);
	});
});

describe('the tabs on a phone', () => {
	it('keep each view’s place, start a new one at its top, and take the open one back to its top', () => {
		const p = page();
		p.at.y = 300;
		p.show('board');
		expect(p.at.y).toBe(0);
		p.at.y = 555;
		p.show('today');
		expect(p.at.y).toBe(300);
		p.show('board');
		expect(p.at.y).toBe(555);
		p.find('a[data-view="board"]').click();
		expect(p.at.y).toBe(0);
	});

	it('leave the scroll alone on Back, and on a wide window', () => {
		const p = page();
		p.at.y = 120;
		p.window.dispatchEvent(new p.window.Event('hashchange'));
		expect(p.scrolls).toEqual([]);
		const wide = page({ width: 1280 });
		wide.show('board');
		expect(wide.scrolls).toEqual([]);
	});
});

describe('the run header’s details on a phone', () => {
	it('open and close, and stay open when a live event draws the header again', async () => {
		const p = page();
		p.find('.facts-open').click();
		expect(p.find('.facts-open').getAttribute('aria-expanded')).toBe('true');
		expect(p.window.document.body.hasAttribute('data-facts')).toBe(true);
		p.find('#top').innerHTML =
			'<header><button type="button" class="facts-open" aria-expanded="false"></button></header>';
		await p.window.happyDOM.waitUntilComplete();
		expect(p.find('.facts-open').getAttribute('aria-expanded')).toBe('true');
		p.find('.facts-open').click();
		expect(p.window.document.body.hasAttribute('data-facts')).toBe(false);
		expect(p.find('.facts-open').getAttribute('aria-expanded')).toBe('false');
	});
});
