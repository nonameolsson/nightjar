// The tabs of a Feature's Logbook page, under its heading and its status box (src/ui-logbook-status.ts): one row of tabs, and a panel for each with one of them shown. The server draws the first one open; the page's script (src/browser/tabs.ts) opens the one a person picks, the status box's button leads to (`data-opens-tab`) or the address names.
import { browserScript } from './browser-script.js';
import { escape, html, joinHtml, type Html } from './html.js';

export interface LogbookTab {
	// what the address calls it, `#entries`, and what its ids are made of
	readonly name: 'summary' | 'settle' | 'map' | 'entries' | 'details';
	readonly label: string;
	// how many things it holds, said after its label: the answers still needed on To settle, else the entries
	readonly count?: number;
	readonly body: Html;
}

// The row of tabs and their panels. A panel is `lb-<name>` and its tab `lb-<name>-tab`, never the bare name, so the browser finds nothing to scroll to at an address that names a tab.
export function tabsHtml(tabs: readonly LogbookTab[]): Html {
	const tab = (t: LogbookTab, i: number) => {
		// a screen reader hears what the number counts
		const [one, many] =
			t.name === 'settle' ? ['answer needed', 'answers needed'] : ['entry', 'entries'];
		const count =
			t.count === undefined
				? ''
				: html` <small>${t.count}<span class="sr"> ${escape(t.count === 1 ? one : many)}</span></small>`;
		// `data-text` holds the label's semibold width, so opening a tab moves no other
		return html`<button type="button" role="tab" id="lb-${escape(t.name)}-tab" data-tab="${escape(t.name)}" aria-controls="lb-${escape(t.name)}" aria-selected="${i === 0 ? html`true` : html`false`}" tabindex="${i === 0 ? html`0` : html`-1`}"><span data-text="${escape(t.label)}">${escape(t.label)}</span>${count}</button>`;
	};
	const panel = (t: LogbookTab, i: number) =>
		html`<div class="lb-panel" role="tabpanel" id="lb-${escape(t.name)}" aria-labelledby="lb-${escape(t.name)}-tab" tabindex="0"${i === 0 ? html`` : html` hidden`}>${t.body}</div>`;
	return html`<div class="lb-body"><div class="lb-tabs" role="tablist" aria-label="The Logbook">${joinHtml(tabs.map(tab))}</div>${joinHtml(tabs.map(panel))}</div>`;
}

// Opens a tab on a press or a key and names it in the address, opens the one that holds what the address names, and keeps it open across a live event, also one that takes To settle away. It runs after the map's script, whose open part it reads and whose map it scrolls.
export const TABS_SCRIPT = browserScript('tabs');
