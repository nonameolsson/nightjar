// Give the Go in place and the row keys, on Today, the Board and the Table (src/browser/go.ts, src/browser/rows.ts), run over a stand-in page: two presses give the Go, what calls the ask off, what a refusal says and where, one press for every Feature of a Cause, where focus goes once a row has left, and which key does what.
import { runInNewContext } from 'node:vm';
import { Window } from 'happy-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { browserScript } from './browser-script.js';
import { FLEET_SCRIPT } from './ui-fleet.js';
import { ACTION_WORDS, TAKE_BACK_WORDS } from './ui-fleet-actions.js';

const windows: Window[] = [];
afterEach(async () => {
	await Promise.all(windows.splice(0).map((w) => w.happyDOM.close()));
});

const row = (id: string, title: string, go = true) =>
	`<article class="yrow" data-id="${id}"><button class="open" data-feature="${id}">${title}</button>${go ? `<span class="goact"><button class="act go" data-cgo="${id}" data-cnamed="#${id}, ${title}">Give the Go</button><span class="fresult" data-cgosaid="${id}" hidden></span></span>` : ''}</article>`;
const BATCH =
	'<button class="act go" data-cgoall="machine" data-ctargets="1 2" data-cnamed="#1, Audit log; #2, Exports" data-cwords="Give the Go to all 2: Machine problem">Give the Go to all 2: Machine problem</button><span class="fresult" data-cgosaid="machine" data-call="machine" hidden></span>';
const ROWS = `${BATCH}${row('1', 'Audit log')}${row('2', 'Exports')}${row('3', 'Search', false)}`;

function stage(answer: (feature: string) => { status: number; why?: string }, view = 'today') {
	const window = new Window({ url: 'http://127.0.0.1/' });
	windows.push(window);
	const { document } = window;
	document.body.innerHTML = `<button class="how-open">?</button><input id="find"><main id="panels" tabindex="-1" data-view="${view}">${ROWS}</main><p id="live"></p>`;
	// happy-dom lays nothing out, so every element it holds counts as shown
	Object.defineProperty(window.HTMLElement.prototype, 'offsetParent', {
		configurable: true,
		get: () => document.body
	});
	const posted: string[] = [];
	const timers: (() => void)[] = [];
	const context = {
		document,
		HTMLElement: window.HTMLElement,
		Element: window.Element,
		addEventListener: window.addEventListener.bind(window),
		// the live region's own short wait passes at once; every other one waits for `pass`
		setTimeout: (then: () => void, ms: number) => {
			if (ms !== 50) return timers.push(then);
			then();
			return 0;
		},
		clearTimeout: () => undefined,
		localStorage: { getItem: () => null, setItem: () => undefined },
		encodeURIComponent,
		fetch: (url: string) => {
			posted.push(url);
			const said = answer(/feature=(\d+)/.exec(url)?.[1] ?? '');
			return Promise.resolve({
				ok: said.status === 200,
				status: said.status,
				json: () => Promise.resolve({ ok: said.status === 200, why: said.why })
			});
		}
	};
	const code = [
		"const panels = document.getElementById('panels');",
		// the page's own script holds these two
		'const attr = (el, name, value) => el.setAttribute(name, value);',
		FLEET_SCRIPT.source,
		browserScript('rows').source,
		browserScript('go').source,
		'applyGo();'
	];
	runInNewContext(code.join('\n'), context);
	const find = (sel: string) => {
		const found = document.querySelector(sel);
		if (!(found instanceof window.HTMLElement)) throw new Error(`no ${sel}`);
		return found;
	};
	return {
		posted,
		// a click by pointer, the `detail`th of its run
		press: async (sel: string, detail: number) => {
			find(sel).dispatchEvent(new window.MouseEvent('click', { detail, bubbles: true }));
			for (let i = 0; i < 6; i++) await new Promise((done) => setImmediate(done));
		},
		find,
		click: async (sel: string) => {
			find(sel).click();
			for (let i = 0; i < 6; i++) await new Promise((done) => setImmediate(done));
		},
		key: (key: string) => {
			document.activeElement.dispatchEvent(
				new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
			);
		},
		count: (sel: string) => document.querySelectorAll(sel).length,
		// every wait the page set runs out
		pass: () => {
			for (const then of timers.splice(0)) then();
		},
		// the rows stand in Your move's band under its head, in the order named, as on Today
		band: (order = ['1', '2', '3']) => {
			const band = document.createElement('section');
			band.className = 'band';
			band.dataset.band = 'yours';
			band.innerHTML = '<div class="tab"></div>';
			band.append(...order.map((id) => find(`article[data-id="${id}"]`)));
			find('#panels').append(band);
		},
		// what stands in Your move, in order: each row by its Feature, each line by the one it speaks of
		stands: () =>
			Array.from(document.querySelectorAll('.yrow, .go-given')).map((e) =>
				e.classList.contains('go-given')
					? `line ${String(e.querySelector('[data-ctake]')?.getAttribute('data-ctake'))}`
					: e.getAttribute('data-id')
			),
		focused: () => document.activeElement.textContent,
		// a live event draws the view again without the rows named
		swap: (gone: string[]) => {
			for (const id of gone) document.querySelector(`article[data-id="${id}"]`)?.remove();
			runInNewContext('applyGo()', context);
		}
	};
}
const taken = () => ({ status: 200 });
const { button: GO, ask: ASK } = ACTION_WORDS.giveGo;

describe('Give the Go in place', () => {
	it('asks on the first press, naming the Feature, and gives the Go on the second', async () => {
		const s = stage(taken);
		await s.click('[data-cgo="1"]');
		expect(s.posted).toEqual([]);
		expect(s.find('[data-cgo="1"]').textContent).toBe(ASK);
		expect(s.find('[data-cgo="1"]').getAttribute('aria-label')).toContain('#1, Audit log? ');
		await s.click('[data-cgo="1"]');
		expect(s.posted).toEqual(['/fleet/giveGo?feature=1']);
		expect(s.find('[data-cgo="1"]').getAttribute('aria-disabled')).toBe('true');
		// one press too many posts nothing more
		await s.click('[data-cgo="1"]');
		await s.click('[data-cgo="1"]');
		expect(s.posted).toHaveLength(1);
	});

	it('takes a double-click for one press, which leaves the button asking', async () => {
		const s = stage(taken);
		await s.press('[data-cgo="1"]', 1);
		await s.press('[data-cgo="1"]', 2);
		expect(s.posted).toEqual([]);
		expect(s.find('[data-cgo="1"]').textContent).toBe(ASK);
		// two quick taps a browser counts apart are one press too, on the button for several as well
		await s.press('[data-cgoall]', 1);
		await s.press('[data-cgoall]', 1);
		expect(s.posted).toEqual([]);
		// a press after the pause gives it
		await new Promise((done) => setTimeout(done, 550));
		await s.press('[data-cgoall]', 1);
		expect(s.posted).toHaveLength(2);
	});

	it('asks in the Cause’s own words where the button carries them', async () => {
		const s = stage(taken);
		s.find('[data-cgo="1"]').dataset.cask = 'Secret removed? Give the Go';
		await s.click('[data-cgo="1"]');
		expect(s.find('[data-cgo="1"]').textContent).toBe('Secret removed? Give the Go');
	});

	it('keeps the place of a row given the Go with a line that says so, and lets it go after a moment', async () => {
		const s = stage(taken);
		await s.click('[data-cgo="2"]');
		await s.click('[data-cgo="2"]');
		s.swap(['2']);
		const line = s.find('.go-given');
		expect(line.textContent).toContain(`${ACTION_WORDS.giveGo.done} to #2, Exports.`);
		// with no word of its place in the Queue, nothing says it can still be taken back
		expect(s.find('.go-given button').hidden).toBe(true);
		expect(line.nextElementSibling.getAttribute('data-id')).toBe('3');
		// a further live event draws it once
		s.swap([]);
		expect(s.count('.go-given')).toBe(1);
		s.pass();
		expect(s.count('.go-given')).toBe(0);
	});

	it.each([
		['before them', ['3', '1', '2'], ['3', 'line 1', 'line 2']],
		['after them', ['1', '2', '3'], ['line 1', 'line 2', '3']],
		['gone with them', ['1', '2'], ['line 1', 'line 2']]
	])(
		'keeps the lines of two neighbouring rows given the Go at once in their order, the rest of the family %s',
		async (_, order, stands) => {
			const s = stage(taken);
			s.band(order);
			if (!order.includes('3')) s.find('article[data-id="3"]').remove();
			await s.click('[data-cgoall]');
			await s.click('[data-cgoall]');
			s.swap(['1', '2']);
			expect(s.stands()).toEqual(stands);
			// a further live event moves none of them
			s.swap([]);
			expect(s.stands()).toEqual(stands);
		}
	);

	it('keeps a line for each Feature whose row a live event took before its press was answered', async () => {
		const s: ReturnType<typeof stage> = stage((id) => {
			s.swap(id === '1' ? ['1'] : ['2']);
			return taken();
		});
		s.band(['3', '1', '2']);
		await s.click('[data-cgoall]');
		await s.click('[data-cgoall]');
		expect(s.stands()).toEqual(['3', 'line 1', 'line 2']);
	});

	it('keeps that line while focus is in Your move, and lets it go once it has left', async () => {
		const s = stage(taken);
		s.band();
		await s.click('[data-cgo="2"]');
		await s.click('[data-cgo="2"]');
		s.swap(['2']);
		s.find('[data-feature="3"]').focus();
		s.pass();
		expect(s.count('.go-given')).toBe(1);
		s.find('#find').focus();
		s.pass();
		expect(s.count('.go-given')).toBe(0);
	});

	it('takes a Go back from that line in one press, while the Feature waits in the Queue', async () => {
		const s = stage(taken);
		s.band();
		await s.click('[data-cgo="2"]');
		await s.click('[data-cgo="2"]');
		s.find('#panels').insertAdjacentHTML('beforeend', '<i data-id="2">2nd in line</i>');
		s.swap(['2']);
		expect(s.find('.go-given').textContent).toContain('2nd in line.');
		const back = s.find('.go-given button');
		expect(back.hidden).toBe(false);
		back.focus();
		// a live event leaves the line, and the focus on its button, as they were
		s.swap([]);
		expect(s.focused()).toBe(TAKE_BACK_WORDS.button);
		await s.click('.go-given button');
		expect(s.posted.at(-1)).toBe('/fleet/takeBack?feature=2');
		expect(s.count('.go-given')).toBe(0);
		expect(s.find('#live').textContent).toBe('Go taken back from #2, Exports');
	});

	it('says why a Go could not be taken back, and offers it no more', async () => {
		let late = false;
		const s = stage(() => (late ? { status: 409, why: 'too late' } : { status: 200 }));
		await s.click('[data-cgo="2"]');
		await s.click('[data-cgo="2"]');
		s.find('#panels').insertAdjacentHTML('beforeend', '<i data-id="2">1st in line</i>');
		s.swap(['2']);
		late = true;
		await s.click('.go-given button');
		expect(s.find('.go-given').textContent).toContain(`${TAKE_BACK_WORDS.failed}: too late`);
		expect(s.find('.go-given button').hidden).toBe(true);
	});

	it('opens and folds the rows a long family keeps behind its button, across a live event', async () => {
		const s = stage(taken);
		s.find('#panels').insertAdjacentHTML(
			'beforeend',
			'<div class="cfam"><button data-cmore="decide" data-cwords="Show 3 more" aria-expanded="false">Show 3 more</button></div>'
		);
		await s.click('[data-cmore]');
		s.swap([]);
		expect(s.find('.cfam').dataset.open).toBe('true');
		expect(s.find('[data-cmore]').textContent).toBe('Show fewer');
		await s.click('[data-cmore]');
		expect(s.find('.cfam').dataset.open).toBe('false');
		expect(s.find('[data-cmore]').textContent).toBe('Show 3 more');
	});

	it('says that the Go was given in the open drawer, as what is outside a modal is not read out', async () => {
		const s = stage(taken);
		await s.click('[data-cgo="1"]');
		await s.click('[data-cgo="1"]');
		expect(s.find('#live').textContent).toBe('Go given to #1, Audit log');
		const inside = stage(taken);
		inside
			.find('body')
			.insertAdjacentHTML(
				'beforeend',
				'<dialog id="feature" open><p id="feature-said" role="status"></p></dialog>'
			);
		await inside.click('[data-cgo="2"]');
		await inside.click('[data-cgo="2"]');
		expect(inside.find('#feature-said').textContent).toBe('Go given to #2, Exports');
		expect(inside.find('#live').textContent).toBe('');
	});

	it('calls the ask off on Escape, on a click elsewhere, and on a press of another', async () => {
		const s = stage(taken);
		await s.click('[data-cgo="1"]');
		s.key('Escape');
		expect(s.find('[data-cgo="1"]').textContent).toBe(GO);
		await s.click('[data-cgo="1"]');
		await s.click('#panels');
		expect(s.find('[data-cgo="1"]').textContent).toBe(GO);
		await s.click('[data-cgo="1"]');
		await s.click('[data-cgo="2"]');
		expect(s.find('[data-cgo="1"]').textContent).toBe(GO);
		expect(s.find('[data-cgo="2"]').textContent).toBe(ASK);
		expect(s.posted).toEqual([]);
	});

	it('says a refusal beside its own button, keeps it over a live event, and takes the press again', async () => {
		const s = stage(() => ({ status: 502, why: 'the Tracker is down' }));
		await s.click('[data-cgo="1"]');
		await s.click('[data-cgo="1"]');
		s.swap([]);
		expect(s.find('[data-cgosaid="1"]').hidden).toBe(false);
		expect(s.find('[data-cgosaid="1"]').textContent).toContain('the Tracker is down');
		expect(s.find('[data-cgosaid="2"]').hidden).toBe(true);
		await s.click('[data-cgo="1"]');
		expect(s.find('[data-cgo="1"]').textContent).toBe(ASK);
		expect(s.find('[data-cgosaid="1"]').hidden).toBe(true);
	});

	it('gives the Go to every Feature of a Cause on two presses, and names each one refused', async () => {
		const s = stage((id) => (id === '2' ? { status: 409, why: 'it has the Go' } : taken()));
		await s.click('[data-cgoall]');
		expect(s.find('[data-cgoall]').textContent).toBe('Give the Go to 2 Features?');
		await s.click('[data-cgoall]');
		expect(s.posted).toEqual(['/fleet/giveGo?feature=1', '/fleet/giveGo?feature=2']);
		expect(s.find('[data-call]').textContent).toContain('#2, Exports: ');
		expect(s.find('[data-call]').textContent).not.toContain('#1');
	});

	it('moves focus to the row after the one that left, and never takes it from where the person went', async () => {
		const s = stage(taken);
		s.find('[data-cgo="1"]').focus();
		await s.click('[data-cgo="1"]');
		await s.click('[data-cgo="1"]');
		s.swap(['1']);
		expect(s.focused()).toBe('Exports');
		await s.click('[data-cgo="2"]');
		await s.click('[data-cgo="2"]');
		s.find('#find').focus();
		s.swap(['2']);
		expect(s.focused()).toBe('');
	});
});

describe('the row keys', () => {
	it('moves between the Features with j and k, opens one with o and asks for its Go with g', () => {
		const s = stage(taken);
		s.key('j');
		expect(s.focused()).toBe('Audit log');
		s.key('j');
		expect(s.focused()).toBe('Exports');
		s.key('k');
		expect(s.focused()).toBe('Audit log');
		let opened = 0;
		s.find('[data-feature="1"]').addEventListener('click', () => (opened += 1));
		s.key('o');
		expect(opened).toBe(1);
		s.key('g');
		expect(s.find('[data-cgo="1"]').textContent).toBe(ASK);
		expect(s.posted).toEqual([]);
	});

	it('leaves the keys to a field being typed in and to a view with no such rows, and opens How this works with ?', () => {
		const s = stage(taken);
		s.find('#find').focus();
		s.key('j');
		expect(s.focused()).toBe('');
		const measures = stage(taken, 'measures');
		measures.key('j');
		expect(measures.focused()).not.toBe('Audit log');
		let help = 0;
		measures.find('.how-open').addEventListener('click', () => (help += 1));
		measures.key('?');
		expect(help).toBe(1);
	});
});
