// The Settings page of `nightjar ui` (`/settings`, docs/adr/0067): Your settings, a form over every key of the person's config.json, with what the run going says where it goes by another value, and Repo settings, the keys the checkout's factory.json sets. Both files are read on every request, and each part says why it cannot be drawn without taking the other with it. A save writes the person's config.json and nothing else, judged by its schema alone; the App's private key file is never read.
import { readFileSync } from 'node:fs';
import type { IncomingHttpHeaders } from 'node:http';
import { join } from 'node:path';
import { z } from 'zod';
import { browserScript, joinScripts, serverValues } from './browser-script.js';
import { CONFIG_FILE, ConfigError, configJsonSchema, loadConfig } from './config.js';
import type { Env } from './git.js';
import { escape, html, joinHtml, withCode, type Html } from './html.js';
import {
	APP_ID_VARIABLE,
	APP_KEY_VARIABLE,
	appSetting,
	DEFAULT_COSTLY_SHARE,
	DEFAULT_DAILY_USD,
	DEFAULT_PARALLEL,
	DEFAULT_POLL_SECONDS,
	DEFAULT_STUCK_MINUTES,
	PERSON_KEYS,
	personConfigMark,
	personConfigPath,
	readPersonConfig,
	savePersonConfig,
	type PersonKey
} from './person-config.js';
import { BACKOFF_MS, PAUSE_MS } from './queue.js';
import { why } from './say.js';
import { pidAlive } from './status-reader.js';
import { readStatus, statusPath, type Status } from './status.js';
import { fromAnotherSite } from './ui-fleet-actions.js';
import { WORKFLOWS_PATH } from './ui-workflows.js';

// The page's address on the server.
export const SETTINGS_PATH = '/settings';

// Where a save of Your settings is posted
export const PERSON_SETTINGS_PATH = '/settings/person';

// The most a save's body may hold: every key with a long value
export const SETTINGS_MOST = 16_384;

// The keys a person may change through the `--allow-host` name: limits and pace, and nothing that says who Nightjar acts as or what is billed past the plan. A key added to config.json is read-only there until it is put here.
const LIMITS_AND_PACE: ReadonlySet<PersonKey> = new Set<PersonKey>([
	'dailyUsd',
	'usageReserve',
	'parallel',
	'pollSeconds',
	'pauseMinutes',
	'backoffSeconds',
	'stuckMinutes',
	'costlyShare'
]);

// Whether a request reached the page through the `--allow-host` name rather than on this machine. A proxy may put this machine's own address in Host, so what it adds, and the page the request came from, count too.
export function throughAllowHost(headers: IncomingHttpHeaders, port: number): boolean {
	const here = [`127.0.0.1:${String(port)}`, `localhost:${String(port)}`];
	return (
		!here.includes(headers.host ?? '') ||
		(headers.origin !== undefined && !here.some((h) => headers.origin === `http://${h}`)) ||
		['x-forwarded-for', 'x-forwarded-host', 'forwarded'].some((h) => headers[h] !== undefined)
	);
}

// What the page calls each key, and the unit of its value
const NAMES: Readonly<Record<PersonKey, { readonly label: string; readonly unit: string }>> = {
	app: { label: 'Nightjar App', unit: '' },
	dailyUsd: { label: 'Daily limit', unit: '$' },
	pollSeconds: { label: 'Look for work every', unit: 'seconds' },
	parallel: { label: 'Slots', unit: 'at once' },
	stuckMinutes: { label: 'Stuck after', unit: 'minutes' },
	costlyShare: { label: 'Costly past', unit: 'of its cap' },
	assignee: { label: 'Assignee', unit: '' },
	profile: { label: 'Claude login', unit: '' },
	usageReserve: { label: 'Usage reserve', unit: '%' },
	useOverage: { label: 'Paid overage', unit: '' },
	pauseMinutes: { label: 'Pause with no reset time', unit: 'minutes' },
	backoffSeconds: { label: 'First Rate limit wait', unit: 'seconds' }
};

// A value as the page says it, with its unit: `$60`, `20%`, `10 minutes`, `on`. The browser runs it too, so it uses nothing from outside itself.
export function settingText(value: string | number | boolean, unit: string): string {
	if (typeof value === 'boolean') return value ? 'on' : 'off';
	if (typeof value === 'string' || unit === '') return String(value);
	if (unit === '$') return `$${String(value)}`;
	if (unit === '%') return `${String(value)}%`;
	return `${String(value)} ${value === 1 ? unit.replace(/s$/, '') : unit}`;
}

// The Settings page's own script: the list of what Save would change, Save and Undo (src/browser/settings.ts).
export const SETTINGS_SCRIPT = joinScripts(
	serverValues({ settingText }),
	browserScript('settings')
);

// The id of a key's field, which a link to the setting names
const fieldId = (key: PersonKey) => `set-${key}` as const;

// The address of one setting on the page, which opens it with the keyboard in the setting's field
export const settingPath = (key: PersonKey) => `${SETTINGS_PATH}#${fieldId(key)}` as const;

// A link to one setting, by the name the page gives it
export const settingLink = (key: PersonKey): Html =>
	html`<a href="${settingPath(key)}">Change the ${escape(NAMES[key].label)}</a>`;

// The status of the run going in this repo, null with no run going
function goingRun(root: string, alive: (pid: number) => boolean = pidAlive): Status | null {
	const status = readStatus(statusPath(root));
	return status !== null && status.doing.kind !== 'off' && alive(status.pid) ? status : null;
}

type SetByPerson = ReturnType<typeof readPersonConfig>;

// Whether the run goes by another value than the file's until it is started again: a setting it takes only at start, and, outside --watch, every one status.json says it goes by. A file from before Nightjar wrote what a run started with says nothing.
function waitsForRestart(key: PersonKey, set: SetByPerson, run: Status): boolean {
	const started = run.startedWith;
	if (started === undefined) return false;
	if (key === 'profile') return started.profile !== set.profile;
	if (key === 'assignee') return started.assignee !== set.assignee;
	if (key === 'app')
		return started.app?.id !== set.app?.id || started.app?.keyFile !== set.app?.keyFile;
	// --watch picks up the rest by itself
	if (run.watching === true) return false;
	if (key === 'dailyUsd') return run.dailyUsd !== (set.dailyUsd ?? DEFAULT_DAILY_USD);
	if (key === 'usageReserve') return run.usageReserve !== set.usageReserve;
	if (key === 'useOverage') return (run.useOverage === true) !== (set.useOverage === true);
	if (key === 'parallel')
		return run.slots !== undefined && run.slots !== (set.parallel ?? DEFAULT_PARALLEL);
	return false;
}

// Why the value the run goes by is not the file's, said beside the setting: the flag it was started with, which wins over the file, or that the file's counts after a restart. null where the two agree, and with no run going.
function runNote(key: PersonKey, set: SetByPerson, run: Status | null): Html | null {
	if (run === null) return null;
	const { parallel, poll, profile } = run.flags ?? {};
	type Flag = '--parallel' | '--poll' | '--profile';
	type Value = number | string | undefined;
	const flags: Partial<Record<PersonKey, readonly [Flag, Value, Value]>> = {
		parallel: ['--parallel', parallel, set.parallel ?? DEFAULT_PARALLEL],
		pollSeconds: ['--poll', poll, set.pollSeconds ?? DEFAULT_POLL_SECONDS],
		profile: ['--profile', profile, set.profile]
	};
	const [flag, given, filed] = flags[key] ?? [];
	let why: Html;
	if (flag !== undefined && given !== undefined) {
		if (given === filed) return null;
		why = html`This run was started with <code>${flag} ${escape(String(given))}</code>, which wins over this setting until the run ends.`;
	} else if (waitsForRestart(key, set, run)) why = html`Counts after a restart of this run.`;
	else return null;
	return html`<p class="set-note" id="${fieldId(key)}-run">${why}</p>`;
}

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

// One of Your settings, by its name and key; the ids are what its field is described by. `wrong` is where the field's fault is said, none for a key with no field.
const yourRow = (key: PersonKey, name: Html, value: Html, wrong: Html, about: Html): Html =>
	html`<div class="set-row" data-key="${key}"><dt>${name}</dt><dd><div class="set-value">${value}</div>${wrong}<p class="set-about" id="set-${key}-about">${about}</p></dd></div>`;

const fault = (lead: Html, caught: unknown): Html =>
	html`<p class="wm-fault" role="alert">${lead}</p><pre class="set-fault">${escape(why(caught))}</pre>`;

// What holds where the file is silent on a key: the value a run takes, or words where there is none to show
const DEFAULTS: Readonly<
	Record<PersonKey, number | boolean | { readonly words: string } | undefined>
> = {
	app: { words: 'none: Nightjar acts through your gh login' },
	dailyUsd: DEFAULT_DAILY_USD,
	pollSeconds: DEFAULT_POLL_SECONDS,
	parallel: DEFAULT_PARALLEL,
	stuckMinutes: DEFAULT_STUCK_MINUTES,
	costlyShare: DEFAULT_COSTLY_SHARE,
	assignee: { words: 'the person signed in to the Tracker' },
	profile: { words: "the terminal's own Claude login" },
	usageReserve: { words: 'none kept' },
	useOverage: false,
	pauseMinutes: PAUSE_MS / 60_000,
	backoffSeconds: BACKOFF_MS / 1000
};

function defaultText(key: PersonKey): string {
	const value = DEFAULTS[key];
	if (value === undefined) return 'not set';
	return typeof value === 'object' ? value.words : settingText(value, NAMES[key].unit);
}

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

// Whether the page has a field for the key: one whose value a field can hold, and through the `--allow-host` name one of the limits and pace
const hasField = ({ key, kind }: (typeof PERSON_KEYS)[number], away: boolean): boolean =>
	kind !== 'other' && (!away || LIMITS_AND_PACE.has(key));

// A key's field, holding what the file sets and empty where the file is silent. What the script needs to say a change stands on it: the value the file holds, the default in words, and a switch's default. `noted` is a field with the run's note beside it, which describes it too.
function field(
	{ key, kind }: (typeof PERSON_KEYS)[number],
	was: string | number | boolean | undefined,
	noted: boolean
): Html {
	const { label, unit } = NAMES[key];
	const base = DEFAULTS[key];
	const run = noted ? html` ${fieldId(key)}-run` : html``;
	const facts = html`id="${fieldId(key)}" name="${key}" data-kind="${kind}" data-label="${escape(label)}" data-unit="${escape(unit)}" data-fallback="${escape(defaultText(key))}" data-was="${escape(JSON.stringify(was ?? null))}" aria-describedby="set-${key}-by${run} set-${key}-about"`;
	if (kind === 'boolean') {
		const on = was ?? base === true;
		return html`<span class="set-field"><input type="checkbox" role="switch" ${facts} data-base="${base === true ? 'true' : 'false'}"${on === true ? ' checked' : ''}></span>`;
	}
	const typed = html`value="${escape(String(was ?? ''))}" autocomplete="off" autocapitalize="none" spellcheck="false"`;
	if (kind === 'string')
		return html`<span class="set-field"><input type="text" ${facts} ${typed}></span>`;
	// text, not type="number": a browser gives a number field's half-typed value as empty, which would read as cleared
	const hint = typeof base === 'number' ? html` placeholder="${base}"` : html``;
	const [before, after] =
		unit === '$' ? [html`<span>$</span>`, html``] : [html``, html`<span>${escape(unit)}</span>`];
	return html`<span class="set-field">${before}<input type="text" inputmode="decimal" ${facts} ${typed}${hint}>${after}</span>`;
}

// Your settings in the groups the page draws them in, by what a person comes to change. A key no group names is drawn in the last.
const GROUPS: readonly {
	readonly name: string;
	readonly about?: string;
	readonly keys: readonly PersonKey[];
}[] = [
	{
		name: 'Limits',
		about: 'A running Nightjar picks up a changed limit or pace by itself.',
		keys: ['dailyUsd', 'usageReserve', 'useOverage']
	},
	{ name: 'Pace', keys: ['parallel', 'pollSeconds', 'pauseMinutes', 'backoffSeconds'] },
	{ name: 'Fleet', keys: ['stuckMinutes', 'costlyShare'] },
	{
		name: 'Who Nightjar acts as',
		about: 'The App, the assignee and the Claude login count once you start Nightjar again.',
		keys: ['assignee', 'profile', 'app']
	}
];

// Each key of the person's file in its group, with a field where the page may change it and its value in words where it may not, and what the run going says of it, or a ConfigError
function yourGroups(env: Env, away: boolean, run: Status | null): Html {
	const set = readPersonConfig(env);
	const drawn = (known: (typeof PERSON_KEYS)[number]): Html => {
		const { key, kind, description } = known;
		const was = set[key];
		const mine = was !== undefined;
		const { label, unit } = NAMES[key];
		const editable = hasField(known, away) && typeof was !== 'object';
		// an empty number field shows its default as the placeholder, so the word beside it is enough
		const hinted = editable && kind === 'number' && typeof DEFAULTS[key] === 'number';
		let aside = hinted ? '' : defaultText(key);
		if (mine) aside = `default: ${defaultText(key)}`;
		let by: 'default' | 'default:' | 'set by you' = aside === '' ? 'default' : 'default:';
		if (mine) by = 'set by you';
		const origin = html`<span class="set-by" id="set-${key}-by"><span class="set-origin" data-origin="${mine ? 'set' : 'default'}">${by}</span> <span class="set-default">${escape(aside)}</span></span>`;
		const note = runNote(key, set, run);
		if (editable) {
			return yourRow(
				key,
				html`<label for="set-${key}">${escape(label)}</label> <code>${key}</code>`,
				html`${field(known, was, note !== null)} ${origin}${note ?? html``}`,
				html`<p class="set-wrong" id="set-${key}-wrong" hidden></p>`,
				said(description)
			);
		}
		let shown = html``;
		if (typeof was === 'object') shown = html`${appValue(was)} `;
		else if (was !== undefined) shown = html`${text(settingText(was, unit))} `;
		const locked = away ? html` <span class="set-locked">read-only here</span>` : html``;
		return yourRow(
			key,
			html`${escape(label)} <code>${key}</code>`,
			html`${shown}${origin}${locked}${key === 'app' ? appFromEnv(env) : html``}${note ?? html``}`,
			html``,
			said(description)
		);
	};
	const named = new Set(GROUPS.flatMap((group) => group.keys));
	return joinHtml(
		GROUPS.map(({ name, about, keys }, i) => {
			const known = keys.flatMap((key) => PERSON_KEYS.filter((k) => k.key === key));
			if (i === GROUPS.length - 1) known.push(...PERSON_KEYS.filter((k) => !named.has(k.key)));
			const line = about === undefined ? html`` : html`<p class="wm-line">${escape(about)}</p>`;
			return html`<div class="set-group"><h3>${escape(name)}</h3>${line}<dl class="set-list">${joinHtml(known.map(drawn))}</dl></div>`;
		})
	);
}

// The form over Your settings: its rows, then what Save would change, Save, what the last press did, and Undo. It carries the mark of the file it was drawn from, taken before the file is read, so a file that changes between the two only refuses the save.
function yourForm(env: Env, away: boolean, run: Status | null): Html {
	const held = personConfigMark(env);
	const rows = yourGroups(env, away, run);
	return html`<form class="set-form" method="post" action="${PERSON_SETTINGS_PATH}" data-held="${escape(held)}"><div data-set-rows>${rows}</div><div class="set-save"><div class="set-words"><div id="set-changes"><p data-set-none>No unsaved changes.</p><button type="button" class="fact" data-set-more aria-expanded="false" aria-controls="set-list" hidden></button><ul id="set-list" data-set-changes aria-label="What Save changes" hidden></ul></div><p class="set-said" role="status" data-set-said></p><button type="button" class="fact" data-set-reload hidden>Reload</button></div><div class="set-acts"><button type="button" class="fact" data-set-undo hidden>Undo</button><button type="submit" class="fact" data-set-save aria-describedby="set-changes" disabled>Save</button></div></div></form>`;
}

function yourSettings(env: Env, away: boolean, run: Status | null): Html {
	let body: Html;
	try {
		body = yourForm(env, away, run);
	} catch (caught) {
		body = fault(
			html`Nightjar cannot show your settings: the file does not load. A running Nightjar goes on with the last settings that did, and a new run does not start until the file is put right.`,
			caught
		);
	}
	const locked = away
		? html`<p class="wm-line">You opened this page through the <code>--allow-host</code> name, where only limits and pace can be changed. The other settings decide who Nightjar acts as and what is billed past your plan, so they are read-only here: change them on the machine Nightjar runs on.</p>`
		: html``;
	return html`<section class="set-part" aria-labelledby="your-settings"><h2 id="your-settings">Your settings</h2><p class="wm-line">Yours alone, for every repo, from <code>${escape(personConfigPath(env))}</code>; no repo can set them. Clear a field to go back to its default.</p>${locked}${body}</section>`;
}

const Save = z.strictObject({
	held: z.string(),
	changes: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]))
});

function saveIn(raw: string): z.infer<typeof Save> | null {
	try {
		return Save.safeParse(JSON.parse(raw)).data ?? null;
	} catch {
		return null;
	}
}

export interface SettingsAnswer {
	readonly status: number;
	readonly body: {
		readonly ok: boolean;
		readonly why?: string;
		// the schema's words for each key it refused
		readonly faults?: Readonly<Record<string, string>>;
		// once saved: the file's new mark, what to post to undo the save, and the rows drawn again
		readonly held?: string;
		readonly undo?: Readonly<Record<string, unknown>>;
		readonly rows?: string;
	};
}

// The answer to `POST /settings/person` with `{ held, changes }`: the changed keys saved to the person's config.json, null for one to take out. An Undo is the same post with the values from before the save. It is refused, and writes nothing, when it comes from another site (403), changes a key the page may not change there (403), was made from a file changed since (409), or gives a value the schema refuses (422). `raw` is null for a body over `SETTINGS_MOST`.
export function settingsAnswer(o: {
	readonly env: Env;
	readonly headers: IncomingHttpHeaders;
	readonly port: number;
	readonly allowHost?: string | undefined;
	readonly raw: string | null;
	// the repo whose run the redrawn rows speak of; left out, they speak of none
	readonly root?: string;
	readonly alive?: ((pid: number) => boolean) | undefined;
}): SettingsAnswer {
	const no = (status: number, reason: string, faults?: Readonly<Record<string, string>>) => ({
		status,
		body: { ok: false, why: reason, ...(faults === undefined ? {} : { faults }) }
	});
	if (fromAnotherSite(o.headers, o.port, o.allowHost))
		return no(403, 'the request came from another site');
	const input = o.raw === null ? null : saveIn(o.raw);
	if (input === null || Object.keys(input.changes).length === 0)
		return no(400, 'not a change to your settings');
	const away = throughAllowHost(o.headers, o.port);
	const barred = Object.keys(input.changes).filter(
		(key) => !PERSON_KEYS.some((known) => known.key === key && hasField(known, away))
	);
	if (barred.length > 0)
		return no(
			403,
			away
				? `${barred.join(', ')} cannot be changed through the --allow-host name, only limits and pace: change it on the machine Nightjar runs on`
				: `${barred.join(', ')} cannot be changed from the page`
		);
	const file = personConfigPath(o.env);
	try {
		const saved = savePersonConfig(o.env, input.held, input.changes);
		if (saved.kind === 'moved')
			return no(
				409,
				`${file} changed after this page was drawn. Reload the page to see what it holds now, then make your change again`
			);
		if (saved.kind === 'refused') {
			const names = PERSON_KEYS.filter(({ key }) => key in saved.faults).map(
				({ key }) => NAMES[key].label
			);
			const which = new Intl.ListFormat('en-GB').format(names);
			return no(422, `give ${which} another value`, saved.faults);
		}
		return {
			status: 200,
			body: {
				ok: true,
				held: saved.held,
				undo: saved.undo,
				rows: yourGroups(o.env, away, o.root === undefined ? null : goingRun(o.root, o.alive))
			}
		};
	} catch (caught) {
		return caught instanceof ConfigError
			? no(409, `the file has a fault to put right by hand first: ${caught.message}`)
			: no(500, `${file} could not be written: ${why(caught)}`);
	}
}

const SchemaDescriptions = z.looseObject({
	properties: z.record(z.string(), z.looseObject({ description: z.string().optional() }))
});

// A value of factory.json as the page shows it: the Workflows by name, then one link to their page; an object or a list of them as its JSON
function repoValue(key: string, value: unknown): Html {
	if (key === 'workflows' && typeof value === 'object' && value !== null) {
		const names = Object.keys(value).map(text);
		return names.length === 0
			? code(value)
			: html`<span>${joinHtml(names, html`, `)}</span> <a href="${WORKFLOWS_PATH}">See the Workflows</a>`;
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

/** The Settings page's content: Your settings, then Repo settings, each read on this request. `away` is a page opened through the `--allow-host` name, whose form changes limits and pace only; `alive` says whether the run that wrote status.json still lives. */
export function settingsMain(
	root: string,
	env: Env,
	away = false,
	alive?: (pid: number) => boolean
): Html {
	return html`<header><h1>Settings</h1></header><p class="wm-line set-lead">To change a <a href="#repo-settings">Repo setting</a>, edit <code>factory.json</code> and commit it.</p>${yourSettings(env, away, goingRun(root, alive))}${repoSettings(root)}`;
}
