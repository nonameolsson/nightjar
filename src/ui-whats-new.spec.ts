// What's new (src/browser/whats-new.ts): the script every page runs, over the markup the server draws, with a stubbed localStorage, as the Fleet's filters are run in src/ui-fleet-filters.spec.ts.
import { Window } from 'happy-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { browserScript } from './browser-script.js';
import { runInStandIn } from './fakes/browser.js';
import { changelogPage, noSessionPage } from './ui.js';
import { NO_LINKS } from './ui-links.js';
import { isOlder, packageVersion } from './version.js';

const KEY = 'nightjar-seen-version';
const SCRIPT = browserScript('whats-new').source;

// Unreleased, then 0.11.0 and 0.10.3
const LOG = `# Changelog

What each release added.

## 2026-12-14 — Fixed — Quiet retries

A retry no longer posts a second comment.

You see one comment per retry.

## 2026-12-11 — Added — The Changelog

Version: 0.11.0

See what each release of Nightjar added.

You open it from the sidebar.

## 2026-12-10 — Added — Second thing

Version: 0.11.0

You can do a second thing.

It works.

## 2026-12-01 — Improved — Faster checks

Version: 0.10.3

The check runs in half the time.

You wait less.
`;

const windows: Window[] = [];
afterEach(async () => {
	await Promise.all(windows.splice(0).map((w) => w.happyDOM.close()));
});

// A page as the server draws it, with `running` in place of the version that runs here, put in a DOM; then the script run over it with a localStorage holding `stored`. What it leaves: the marks shown and what is stored.
function visit(page: string, running: string, stored: string | null) {
	const window = new Window();
	windows.push(window);
	const doc = window.document;
	doc.body.innerHTML = page.replace(
		`data-running="${packageVersion()}"`,
		`data-running="${running}"`
	);
	const store: Record<string, string> = stored === null ? {} : { [KEY]: stored };
	runInStandIn(SCRIPT, {
		document: doc,
		HTMLElement: window.HTMLElement,
		Element: window.Element,
		localStorage: {
			getItem: (k: string) => store[k] ?? null,
			setItem: (k: string, v: string) => {
				store[k] = v;
			}
		}
	});
	const shown = (scope: string) =>
		[...doc.querySelectorAll(`${scope} [data-new]`)].filter((m) => !m.hasAttribute('hidden'));
	return {
		sidebar: shown('.side-pages').length > 0,
		entries: shown('[data-changelog]').map(
			(m) => m.closest('[data-version]')?.getAttribute('data-version') ?? null
		),
		stored: store[KEY] ?? null
	};
}

const anyPage = () => noSessionPage('s-1');
const changelog = () => changelogPage(NO_LINKS, undefined, LOG);

describe("What's new", () => {
	it('stores the running version and shows no mark in a browser that has stored none', () => {
		expect(visit(anyPage(), '0.11.0', null)).toEqual({
			sidebar: false,
			entries: [],
			stored: '0.11.0'
		});
		expect(visit(changelog(), '0.11.0', null)).toEqual({
			sidebar: false,
			entries: [],
			stored: '0.11.0'
		});
	});

	it('marks the sidebar link New on any page while an older version is stored, and stores nothing there', () => {
		expect(visit(anyPage(), '0.11.0', '0.10.3')).toEqual({
			sidebar: true,
			entries: [],
			stored: '0.10.3'
		});
	});

	it('marks the entries newer than the stored version New on /changelog, never an Unreleased one, and then stores the running version', () => {
		expect(visit(changelog(), '0.11.0', '0.10.3')).toEqual({
			sidebar: false,
			entries: ['0.11.0', '0.11.0'],
			stored: '0.11.0'
		});
		// the next visit, with 0.11.0 stored, marks nothing
		expect(visit(changelog(), '0.11.0', '0.11.0')).toEqual({
			sidebar: false,
			entries: [],
			stored: '0.11.0'
		});
	});

	it('shows no mark with the running version stored, or a newer one', () => {
		expect(visit(anyPage(), '0.11.0', '0.11.0')).toMatchObject({ sidebar: false });
		expect(visit(anyPage(), '0.11.0', '0.12.0')).toMatchObject({ sidebar: false });
		expect(visit(anyPage(), '0.11.0', 'not a version')).toMatchObject({ sidebar: false });
	});

	it('reads versions by the rule of isOlder: X.Y.Z as numbers', () => {
		expect(visit(anyPage(), '0.10.0', '0.9.9')).toMatchObject({
			sidebar: isOlder('0.9.9', '0.10.0')
		});
		expect(visit(anyPage(), '1.0.0', '0.99.99')).toMatchObject({ sidebar: true });
		expect(visit(anyPage(), '0.9.3', '0.9.3-rc.1')).toMatchObject({
			sidebar: isOlder('0.9.3-rc.1', '0.9.3')
		});
	});

	it('does nothing where the browser keeps nothing', () => {
		const window = new Window();
		windows.push(window);
		window.document.body.innerHTML = anyPage();
		expect(() =>
			runInStandIn(SCRIPT, {
				document: window.document,
				HTMLElement: window.HTMLElement,
				localStorage: {
					getItem: () => {
						throw new Error('storage is off');
					}
				}
			})
		).not.toThrow();
		expect(window.document.querySelector('.side-pages [data-new]')?.hasAttribute('hidden')).toBe(
			true
		);
	});
});
