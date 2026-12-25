import { readFileSync } from 'node:fs';
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { browserScript } from './browser-script.js';
import { lookAnswer } from './ui-look.js';

describe('the files of the Dusk look', () => {
	it('answers the two typefaces and the bird awake and asleep, and nothing else', () => {
		for (const font of ['schibsted-grotesk-latin', 'fragment-mono-400-latin']) {
			const got = lookAnswer(`/look/${font}.woff2`);
			expect(got?.type).toBe('font/woff2');
			expect(got?.body.subarray(0, 4).toString('latin1')).toBe('wOF2');
		}
		const awake = lookAnswer('/look/bird.svg');
		const asleep = lookAnswer('/look/bird-asleep.svg');
		expect(awake?.type).toBe('image/svg+xml');
		expect(awake?.body.toString('utf8')).toContain('class="lid" display="none"');
		expect(awake?.body.toString('utf8')).not.toContain('class="eye" display="none"');
		expect(asleep?.body.toString('utf8')).toContain('class="eye" display="none"');
		for (const path of ['/look/', '/look/../ui.ts', '/look/toString', '/bird.svg', '/'])
			expect(lookAnswer(path), path).toBeNull();
	});

	it('are all in the package the build writes', () => {
		const pack = readFileSync(new URL('../package.json', import.meta.url), 'utf8');
		expect(pack).toContain("['website/fonts', 'look']");
		expect(pack).toContain("['scripts/site/bird.svg', 'look/bird.svg']");
	});
});

describe('the look and theme switches', () => {
	const BUTTONS =
		'<button data-look-set="quiet" aria-pressed="true">Quiet</button><button data-look-set="dusk" aria-pressed="false">Dusk</button><button data-look-set="dusk2" aria-pressed="false">Dusk 2</button><button data-theme-set="system" aria-pressed="true"></button><button data-theme-set="dark" aria-pressed="false"></button>';
	// a page whose head runs the script, with what the browser kept before it opened
	function open(kept: Readonly<Record<string, string>> = {}) {
		const window = new Window({
			url: 'http://127.0.0.1:4545/',
			settings: {
				enableJavaScriptEvaluation: true,
				suppressInsecureJavaScriptEnvironmentWarning: true
			}
		});
		for (const [k, v] of Object.entries(kept)) window.localStorage.setItem(k, v);
		window.eval(browserScript('theme').source);
		window.document.body.innerHTML = BUTTONS;
		window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
		const root = window.document.documentElement;
		return {
			window,
			held: () => [root.getAttribute('data-look'), root.getAttribute('data-theme')],
			pressed: () =>
				[...window.document.querySelectorAll('[aria-pressed="true"]')].map(
					(b) => b.getAttribute('data-look-set') ?? b.getAttribute('data-theme-set')
				),
			press: (selector: string) => {
				window.document
					.querySelector(selector)
					?.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
			}
		};
	}

	it('opens Quiet on the machine’s scheme, and keeps each choice apart from the other', () => {
		const page = open();
		expect(page.held()).toEqual([null, null]);
		page.press('[data-look-set="dusk"]');
		expect(page.held()).toEqual(['dusk', null]);
		expect(page.pressed()).toEqual(['dusk', 'system']);
		page.press('[data-theme-set="dark"]');
		expect(page.held()).toEqual(['dusk', 'dark']);
		expect(page.window.localStorage.getItem('nightjar-look')).toBe('dusk');
		page.press('[data-look-set="quiet"]');
		expect(page.held()).toEqual([null, 'dark']);
		expect(page.window.localStorage.getItem('nightjar-look')).toBeNull();
	});

	it('holds Dusk 2 as a look of its own, and keeps it for the next page', () => {
		const page = open();
		page.press('[data-look-set="dusk2"]');
		expect(page.held()).toEqual(['dusk2', null]);
		expect(page.pressed()).toEqual(['dusk2', 'system']);
		expect(page.window.localStorage.getItem('nightjar-look')).toBe('dusk2');
		expect(open({ 'nightjar-look': 'dusk2' }).held()).toEqual(['dusk2', null]);
	});

	it('follows a choice another tab of the page made, and leaves any other key alone', () => {
		const page = open();
		const tell = (key: string | null) =>
			page.window.dispatchEvent(
				new page.window.StorageEvent('storage', key === null ? {} : { key })
			);
		page.window.localStorage.setItem('nightjar-look', 'dusk');
		tell('nightjar-read');
		expect(page.held()).toEqual([null, null]);
		tell('nightjar-look');
		expect(page.held()).toEqual(['dusk', null]);
		expect(page.pressed()).toEqual(['dusk', 'system']);
		page.window.localStorage.clear();
		tell(null);
		expect(page.held()).toEqual([null, null]);
	});

	it('opens in the look the browser kept, and in Quiet for a look it does not know', () => {
		const page = open({ 'nightjar-look': 'dusk', 'nightjar-theme': 'dark' });
		expect(page.held()).toEqual(['dusk', 'dark']);
		expect(page.pressed()).toEqual(['dusk', 'dark']);
		expect(open({ 'nightjar-look': 'neon' }).held()).toEqual([null, null]);
	});
});
