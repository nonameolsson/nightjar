// What the two parts of the Settings page share (src/ui-settings.ts, src/ui-repo-settings.ts): who a request came from, how a value and a description are said, and the Save bar.
import type { IncomingHttpHeaders } from 'node:http';
import { escape, html, joinHtml, withCode, type Html } from './html.js';
import { why } from './say.js';

// Whether a request reached the page through the `--allow-host` name rather than on this machine. A proxy may put this machine's own address in Host, so what it adds, and the page the request came from, count too.
export function throughAllowHost(headers: IncomingHttpHeaders, port: number): boolean {
	const here = [`127.0.0.1:${String(port)}`, `localhost:${String(port)}`];
	return (
		!here.includes(headers.host ?? '') ||
		(headers.origin !== undefined && !here.some((h) => headers.origin === `http://${h}`)) ||
		['x-forwarded-for', 'x-forwarded-host', 'forwarded'].some((h) => headers[h] !== undefined)
	);
}

// A value as the page says it, with its unit: `$60`, `20%`, `10 minutes`, `on`. The browser runs it too, so it uses nothing from outside itself.
export function settingText(value: string | number | boolean, unit: string): string {
	if (typeof value === 'boolean') return value ? 'on' : 'off';
	if (typeof value === 'string' || unit === '') return String(value);
	if (unit === '$') return `$${String(value)}`;
	if (unit === '%') return `${String(value)}%`;
	return `${String(value)} ${value === 1 ? unit.replace(/s$/, '') : unit}`;
}

// A description as a schema writes it: its `backticked` words as code, and a `**Line:**` of a Feature or Ticket in bold. A glob's `**` is neither.
export function said(text: string): Html {
	return joinHtml(
		text
			.split(/\*\*([A-Za-z ]+:)\*\*/)
			.map((part, i) => (i % 2 === 1 ? html`<strong>${escape(part)}</strong>` : withCode(part)))
	);
}

export const codeText = (value: string): Html => html`<code>${escape(value)}</code>`;

// Why a part's file does not load, under what that means
export const fault = (lead: Html, caught: unknown): Html =>
	html`<p class="wm-fault" role="alert">${lead}</p><pre class="set-fault">${escape(why(caught))}</pre>`;

// Where a value comes from: the word for who set it, and what stands beside it
export const originHtml = (id: Html, set: boolean, by: Html, aside: string): Html =>
	html`<span class="set-by" id="${id}"><span class="set-origin" data-origin="${set ? 'set' : 'default'}">${by}</span> <span class="set-default">${escape(aside)}</span></span>`;

// A form's foot: what Save would change, what the last press did, and Save. `part` starts the ids. Beside Save, `undo` puts a save back and `discard` drops what is not saved.
export function saveBar(part: 'set' | 'repo', save: Html, beside: 'undo' | 'discard'): Html {
	const back =
		beside === 'undo'
			? html`<button type="button" class="fact" data-set-undo hidden>Undo</button>`
			: html`<button type="button" class="fact" data-set-discard hidden>Discard changes</button>`;
	return html`<div class="set-save"><div class="set-words"><div id="${part}-changes"><p data-set-none>No unsaved changes.</p><button type="button" class="fact" data-set-more aria-expanded="false" aria-controls="${part}-list" hidden></button><ul id="${part}-list" data-set-changes aria-label="What Save changes" hidden></ul></div><p class="set-said" role="status" data-set-said></p><button type="button" class="fact" data-set-reload hidden>Reload</button></div><div class="set-acts">${back}<button type="submit" class="fact" data-set-save aria-describedby="${part}-changes" disabled>${save}</button></div></div>`;
}
