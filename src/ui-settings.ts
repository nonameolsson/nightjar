// The Settings page of `nightjar ui` (`/settings`, docs/adr/0067): Your settings, every key of the person's config.json with its value and whether they set it, and Repo settings, the keys the checkout's factory.json sets. Both files are read on every request, and each part says why it cannot be drawn without taking the other with it. It writes nothing, and never reads the App's private key file.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { CONFIG_FILE, configJsonSchema, loadConfig } from './config.js';
import type { Env } from './git.js';
import { escape, html, joinHtml, withCode, type Html } from './html.js';
import {
	APP_ID_VARIABLE,
	APP_KEY_VARIABLE,
	appSetting,
	loadPersonConfig,
	PERSON_KEYS,
	personConfigPath,
	readPersonConfig,
	type PersonKey
} from './person-config.js';
import { BACKOFF_MS, PAUSE_MS } from './queue.js';
import { why } from './say.js';
import { WORKFLOWS_PATH } from './ui-workflows.js';

// The page's address on the server.
export const SETTINGS_PATH = '/settings';

// A description as a schema writes it: its `backticked` words as code, and a `**Line:**` of a Feature or Ticket in bold. A glob's `**` is neither.
function said(text: string): Html {
	return joinHtml(
		text
			.split(/\*\*([A-Za-z ]+:)\*\*/)
			.map((part, i) => (i % 2 === 1 ? html`<strong>${escape(part)}</strong>` : withCode(part)))
	);
}

const code = (value: unknown): Html => html`<code>${escape(JSON.stringify(value))}</code>`;
const text = (value: string): Html => html`<code>${escape(value)}</code>`;

// One setting: its key, its value with what stands beside it, and its description
const row = (key: string, value: Html, description: string): Html =>
	html`<div class="set-row" data-key="${escape(key)}"><dt><code>${escape(key)}</code></dt><dd><div class="set-value">${value}</div><p class="set-about">${said(description)}</p></dd></div>`;

const fault = (lead: Html, caught: unknown): Html =>
	html`<p class="wm-fault" role="alert">${lead}</p><pre class="set-fault">${escape(why(caught))}</pre>`;

// What holds where the file is silent on a key that has no value of its own to show
const UNSET: Partial<Record<PersonKey, string>> = {
	app: 'none: Nightjar acts through your gh login',
	assignee: 'the person signed in to the Tracker',
	profile: "the terminal's own Claude login",
	usageReserve: 'none kept'
};

const appValue = (app: { readonly id: number; readonly keyFile: string }): Html =>
	html`<span>ID ${text(String(app.id))}</span> <span>key file ${text(app.keyFile)}</span>`;

// What the page says of the App when the environment names one, which wins over the file; nothing when it does not
function appFromEnv(env: Env): Html {
	if (!env[APP_ID_VARIABLE] && !env[APP_KEY_VARIABLE]) return html``;
	const names = html`<code>${APP_ID_VARIABLE}</code> and <code>${APP_KEY_VARIABLE}</code>`;
	try {
		const app = appSetting(env);
		return app === null
			? html``
			: html`<p class="set-note">${names} are set, and win over <code>config.json</code>: ${appValue(app)}</p>`;
	} catch (caught) {
		return html`<p class="set-note wm-fault">${escape(why(caught))}</p>`;
	}
}

// Each key of the person's file with the value a run takes from it, or a ConfigError
function yourRows(env: Env): Html[] {
	const set = readPersonConfig(env);
	const values: Partial<Record<PersonKey, unknown>> = {
		useOverage: false,
		pauseMinutes: PAUSE_MS / 60_000,
		backoffSeconds: BACKOFF_MS / 1000,
		...loadPersonConfig(env)
	};
	return PERSON_KEYS.map(({ key, description }) => {
		const value = values[key];
		let shown: Html;
		if (value === undefined)
			shown = html`<span class="wf-none">${escape(UNSET[key] ?? 'not set')}</span>`;
		else if (key === 'app' && set.app !== undefined) shown = appValue(set.app);
		else shown = typeof value === 'string' ? text(value) : code(value);
		const mine = set[key] !== undefined;
		const origin = html`<span class="set-origin" data-origin="${mine ? 'set' : 'default'}">${mine ? 'set by you' : 'default'}</span>`;
		const beside = key === 'app' ? appFromEnv(env) : html``;
		return row(key, html`${shown} ${origin}${beside}`, description);
	});
}

function yourSettings(env: Env): Html {
	let body: Html;
	try {
		body = html`<dl class="set-list">${joinHtml(yourRows(env))}</dl>`;
	} catch (caught) {
		body = fault(html`Nightjar cannot show your settings: the file does not load.`, caught);
	}
	return html`<section class="set-part" aria-labelledby="your-settings"><h2 id="your-settings">Your settings</h2><p class="wm-line">Yours alone, for every repo, from <code>${escape(personConfigPath(env))}</code>. No repo can set them.</p>${body}</section>`;
}

const SchemaDescriptions = z.looseObject({
	properties: z.record(z.string(), z.looseObject({ description: z.string().optional() }))
});

// A value of factory.json as the page shows it: a Workflow by its name, linking to the Workflows page; an object or a list of them as its JSON
function repoValue(key: string, value: unknown): Html {
	if (key === 'workflows' && typeof value === 'object' && value !== null) {
		const names = Object.keys(value).map(
			(name) => html`<a href="${WORKFLOWS_PATH}">${escape(name)}</a>`
		);
		return names.length === 0 ? code(value) : joinHtml(names, html`, `);
	}
	if (typeof value === 'string') return text(value);
	if (typeof value !== 'object' || value === null) return code(value);
	return html`<pre>${escape(JSON.stringify(value, null, 2))}</pre>`;
}

// The keys factory.json sets, in its own order, or why it does not load. `$schema` is left out: it is for an editor, and says nothing of a run.
function repoRows(root: string): Html[] {
	// loaded first, so what the file may not hold is said in Nightjar's own words; the values shown are the file's own, with no default filled in
	loadConfig(root);
	const file = z
		.record(z.string(), z.unknown())
		.parse(JSON.parse(readFileSync(join(root, CONFIG_FILE), 'utf8')));
	const { properties } = SchemaDescriptions.parse(configJsonSchema());
	return Object.entries(file)
		.filter(([key]) => key !== '$schema')
		.map(([key, value]) => row(key, repoValue(key, value), properties[key]?.description ?? ''));
}

function repoSettings(root: string): Html {
	let body: Html;
	try {
		body = html`<dl class="set-list">${joinHtml(repoRows(root))}</dl>`;
	} catch (caught) {
		body = fault(
			html`Nightjar cannot show the Repo settings: <code>factory.json</code> does not load.`,
			caught
		);
	}
	return html`<section class="set-part" aria-labelledby="repo-settings"><h2 id="repo-settings">Repo settings</h2><p class="wm-line">The repo's own, shared by everyone who works in it, from <code>factory.json</code> in this checkout. A key it leaves out keeps its default.</p>${body}</section>`;
}

/** The Settings page's content: Your settings, then Repo settings, each read on this request. */
export function settingsMain(root: string, env: Env): Html {
	return html`<header><h1>Settings</h1></header><p class="wm-line">This page shows the settings. To change one, edit its file.</p>${yourSettings(env)}${repoSettings(root)}`;
}
