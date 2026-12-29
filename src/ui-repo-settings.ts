// Repo settings on the Settings page (docs/adr/0067): a form over the simple keys of the checkout's factory.json, whose Save opens a draft pull request (src/repo-settings.ts), and the other keys the file sets, read-only. While a settings pull request is open, the form is over its branch's file and Save goes into it. Every key is read-only through the `--allow-host` name, and while that branch holds someone else's commit or cannot be read.
import { readFileSync } from 'node:fs';
import type { IncomingHttpHeaders } from 'node:http';
import { join } from 'node:path';
import { z } from 'zod';
import type { Pull } from './code-host.js';
import { CONFIG_FILE, configJsonSchema, DEFAULT_LIMITS, loadConfig } from './config.js';
import { escape, html, joinHtml, type Html } from './html.js';
import {
	isRepoKey,
	REPO_KEYS,
	RepoValueSchema,
	repoValueOf,
	type MergedSettings,
	type OpenSettings,
	type OurSettings,
	type RepoKey,
	type RepoSave,
	type RepoValue,
	type SettingsPulls,
	type SettingsStand
} from './repo-settings.js';
import { why } from './say.js';
import { fromAnotherSite } from './ui-fleet-actions.js';
import { EXTERNAL, safeUrl } from './ui-links.js';
import {
	codeText,
	docsLink,
	fault,
	groupHead,
	originHtml,
	said,
	saveBar,
	scopeFacts,
	settingText,
	throughAllowHost,
	type GroupDocs
} from './ui-settings-parts.js';
import { WORKFLOWS_PATH } from './ui-workflows.js';

// Where a save of Repo settings is posted
export const REPO_SETTINGS_PATH = '/settings/repo';

// The most a save's body may hold: both lists of a repo with many allowed commands
export const REPO_SETTINGS_MOST = 262_144;

type Kind = 'boolean' | 'number' | 'string' | 'command' | 'list';

interface Known {
	readonly label: string;
	readonly kind: Kind;
	readonly unit?: string;
	// what holds where the file is silent: the value a run takes, or words where there is none to show
	readonly base?: number | boolean;
	readonly words?: string;
	// values a field offers as the person types; the schema alone judges what is typed
	readonly suggest?: readonly string[];
	// said at the press, with nothing posted, when a key the file must set is cleared
	readonly needed?: string;
}

const CLAUDE_DEFAULT = "Claude Code's own default";

const KNOWN: Readonly<Record<RepoKey, Known>> = {
	check: { label: 'Check', kind: 'command', needed: 'Name the command that checks the work.' },
	quickCheck: { label: 'Quick check', kind: 'command', words: 'none' },
	setup: { label: 'Setup', kind: 'command', words: 'none' },
	allowedCommands: { label: 'Allowed commands', kind: 'list' },
	model: {
		label: 'Model',
		kind: 'string',
		words: CLAUDE_DEFAULT,
		suggest: ['opus', 'sonnet', 'haiku']
	},
	effort: {
		label: 'Effort',
		kind: 'string',
		words: CLAUDE_DEFAULT,
		suggest: ['low', 'medium', 'high', 'xhigh', 'max']
	},
	'limits.ticketUsd': {
		label: 'Most a Ticket may cost',
		kind: 'number',
		unit: '$',
		base: DEFAULT_LIMITS.ticketUsd
	},
	'limits.ticketMinutes': {
		label: 'Most a Ticket may run',
		kind: 'number',
		unit: 'minutes',
		base: DEFAULT_LIMITS.ticketMinutes
	},
	'limits.fixRounds': { label: 'Fix rounds', kind: 'number', base: DEFAULT_LIMITS.fixRounds },
	'limits.questionRounds': {
		label: 'Question rounds',
		kind: 'number',
		base: DEFAULT_LIMITS.questionRounds
	},
	'limits.quickRounds': { label: 'Quick rounds', kind: 'number', base: DEFAULT_LIMITS.quickRounds },
	'limits.feedbackRounds': {
		label: 'Feedback rounds',
		kind: 'number',
		base: DEFAULT_LIMITS.feedbackRounds
	},
	'review.enabled': { label: 'Review', kind: 'boolean', base: true },
	'preflight.enabled': { label: 'Preflight', kind: 'boolean', base: false },
	'verifier.enabled': { label: 'Verifier', kind: 'boolean', base: false },
	'pullChecks.enabled': { label: 'Pull-check fixes', kind: 'boolean', base: false },
	'conflicts.enabled': { label: 'Conflict fixes', kind: 'boolean', base: false },
	publish: { label: 'Publish', kind: 'boolean', base: false }
};

// The form's groups, by what a person comes to change
const GROUPS: readonly {
	readonly name: string;
	readonly docs: GroupDocs;
	readonly keys: readonly RepoKey[];
}[] = [
	{
		name: 'Commands',
		docs: [
			['configure', 'decide-when-work-is-good', 'Choose a check'],
			['configure', 'set-up-the-agent', 'Set up the agent']
		],
		keys: ['check', 'quickCheck', 'setup', 'allowedCommands']
	},
	{
		name: 'Model and effort',
		docs: [['configure', 'model-and-effort-how-hard-the-agent-works', 'Choose a model and effort']],
		keys: ['model', 'effort']
	},
	{
		name: 'Limits of a Ticket',
		docs: [['limits', 'a-ticket', 'What each limit stops']],
		keys: [
			'limits.ticketUsd',
			'limits.ticketMinutes',
			'limits.fixRounds',
			'limits.questionRounds',
			'limits.quickRounds',
			'limits.feedbackRounds'
		]
	},
	{
		name: 'Parts of a build',
		docs: [
			['preflight', '', 'Preflight'],
			['verifier', '', 'Verifier'],
			['configure', 'review', 'Review']
		],
		keys: ['preflight.enabled', 'verifier.enabled', 'review.enabled']
	},
	{
		name: "Nightjar's own drafts",
		docs: [['configure', 'decide-what-happens-to-a-draft', 'What can happen to a draft']],
		keys: ['pullChecks.enabled', 'conflicts.enabled', 'publish']
	}
];

const Described = z.looseObject({ description: z.string().optional() });
const SchemaDescriptions = z.looseObject({
	properties: z.record(
		z.string(),
		Described.extend({ properties: z.record(z.string(), Described).optional() })
	)
});
type Descriptions = z.infer<typeof SchemaDescriptions>['properties'];

// What the schema says of a setting; of a switch, what the whole object is about
function aboutOf(properties: Descriptions, key: RepoKey): string {
	const [top = key, inner] = key.split('.');
	const about = properties[top];
	const of = inner === undefined || inner === 'enabled' ? about : about?.properties?.[inner];
	return of?.description ?? '';
}

const RepoFileSchema = z.record(z.string(), z.unknown());
type RepoFile = Readonly<z.infer<typeof RepoFileSchema>>;

// The checkout's file with no default filled in. Loaded as a run loads it first, so what it may not hold is said in Nightjar's own words.
function repoFile(root: string): RepoFile {
	loadConfig(root);
	return RepoFileSchema.parse(JSON.parse(readFileSync(join(root, CONFIG_FILE), 'utf8')));
}

// A value of factory.json as the page shows it: the Workflows by name, then one link to their page; an object or a list of them as its JSON
function shownValue(key: string, value: unknown): Html {
	if (key === 'workflows' && typeof value === 'object' && value !== null) {
		const names = Object.keys(value).map(codeText);
		return names.length === 0
			? codeText(JSON.stringify(value))
			: html`<span>${joinHtml(names, html`, `)}</span> <a href="${WORKFLOWS_PATH}">See the Workflows</a>`;
	}
	if (typeof value === 'string') return codeText(value);
	if (typeof value !== 'object' || value === null) return codeText(JSON.stringify(value));
	return html`<pre>${escape(JSON.stringify(value, null, 2))}</pre>`;
}

// What is left of a top-level key once the settings with a field are taken from it; undefined for nothing. `$schema` is left out: it is for an editor, and says nothing of a run.
function restOf(key: string, value: unknown, drawn: ReadonlySet<string>): unknown {
	if (key === '$schema') return undefined;
	const whole = typeof value !== 'object' || value === null || Array.isArray(value);
	if (whole) return drawn.has(key) ? undefined : value;
	// the place in the object of each setting with a field
	const taken = [...drawn].flatMap((d) => {
		if (d === key) return ['enabled'];
		return d.startsWith(`${key}.`) ? [d.slice(key.length + 1)] : [];
	});
	if (taken.length === 0) return value;
	const left = Object.entries(value).filter(([inner]) => !taken.includes(inner));
	return left.length === 0 ? undefined : Object.fromEntries(left);
}

// The keys the file sets beside those drawn by name, in its own order. `unfit` are those that would have a field but for a line break.
const readRows = (
	file: RepoFile,
	about: Descriptions,
	drawn: ReadonlySet<string>,
	unfit: ReadonlySet<string>
): Html[] =>
	Object.entries(file).flatMap(([key, value]) => {
		const left = restOf(key, value, drawn);
		if (left === undefined) return [];
		const note = unfit.has(key)
			? html`<p class="set-note">It has a line break, which a field here would lose.</p>`
			: html``;
		const name = docsLink('repo-settings', 'factory-json', key.toLowerCase(), codeText(key));
		return [
			html`<div class="set-row" data-key="${escape(key)}"><dt>${name}</dt><dd><div class="set-value">${shownValue(key, left)}${note}</div><p class="set-about">${said(about[key]?.description ?? '')}</p></dd></div>`
		];
	});

// Whether a field gives the value back as it is: a line break is lost in one line, and splits a command of the list in two
const fitsField = (value: RepoValue): boolean =>
	![value].flat().some((v) => typeof v === 'string' && /[\r\n]/.test(v));

const fieldId = (key: RepoKey) => escape(`repo-${key.replaceAll('.', '-')}`);

const defaultText = ({ base, words, unit = '' }: Known): string =>
	base === undefined ? (words ?? '') : settingText(base, unit);

// How many characters of a command a line of its box holds, about: the rows of a browser that does not size a box by what it holds
const LINE_HOLDS = 64;

// A setting's field, holding what the file sets and empty where the file is silent, with what the script needs to say a change stands on it (src/browser/settings.ts). `added` is a key the open pull request sets and the base branch does not. A command is a box that wraps it whole and takes no line break.
function field(key: RepoKey, was: RepoValue, added: boolean): Html {
	const known = KNOWN[key];
	const { label, kind, unit = '', base, suggest } = known;
	const id = fieldId(key);
	const needed =
		known.needed === undefined
			? html``
			: html` aria-required="true" data-needed="${escape(known.needed)}"`;
	const type = kind === 'command' ? 'string' : kind;
	const code = kind === 'command' || kind === 'list' ? html` data-code` : html``;
	const facts = html`id="${id}" name="${key}" data-kind="${type}" data-label="${escape(label)}" data-unit="${escape(unit)}" data-fallback="${escape(defaultText(known))}" data-was="${escape(JSON.stringify(was))}" aria-describedby="${id}-by ${id}-about"${needed}${code}`;
	// a switch names no data-base: a shared file says on or off in so many words, not by a key that is gone; but one the pull request added goes out again when it is put back, as the base branch has none
	const back =
		added && typeof base === 'boolean' ? html` data-base="${escape(String(base))}"` : html``;
	if (kind === 'boolean')
		return html`<span class="set-field"><input type="checkbox" role="switch" ${facts}${back}${(was ?? base) === true ? ' checked' : ''}></span>`;
	const plain = html`autocomplete="off" autocapitalize="none" spellcheck="false"`;
	if (kind === 'list') {
		const lines = Array.isArray(was) ? was : [];
		return html`<span class="set-field set-wide"><textarea ${facts} ${plain} rows="${lines.length + 1}">${escape(lines.join('\n'))}</textarea></span>`;
	}
	const text = String(was ?? '');
	if (kind === 'command')
		return html`<span class="set-field set-wide"><textarea ${facts} ${plain} data-line rows="${Math.ceil((text.length + 1) / LINE_HOLDS)}">${escape(text)}</textarea></span>`;
	const typed = html`value="${escape(text)}" ${plain}`;
	if (suggest !== undefined) {
		const options = suggest.map((v) => html`<option value="${escape(v)}"></option>`);
		return html`<span class="set-field"><input type="text" ${facts} ${typed} list="${id}-list"><datalist id="${id}-list">${joinHtml(options)}</datalist></span>`;
	}
	if (kind === 'string')
		return html`<span class="set-field"><input type="text" ${facts} ${typed}></span>`;
	const hint = typeof base === 'number' ? html` placeholder="${base}"` : html``;
	const [before, after] =
		unit === '$'
			? [html`<span>$</span>`, html``]
			: [html``, unit === '' ? html`` : html`<span>${escape(unit)}</span>`];
	return html`<span class="set-field">${before}<input type="text" inputmode="decimal" ${facts} ${typed}${hint}>${after}</span>`;
}

// Where the value comes from: the file, or the default where it is silent
function originOf(key: RepoKey, value: RepoValue, hinted: boolean): Html {
	const usual = defaultText(KNOWN[key]);
	const set = value !== null;
	let aside = hinted ? '' : usual;
	if (set) aside = usual === '' ? '' : `default: ${usual}`;
	let by = html`set by the repo`;
	if (!set) by = aside === '' ? html`default` : html`default:`;
	return originHtml(html`${fieldId(key)}-by`, set, by, aside);
}

// The same for a key the open pull request changes: its number, and what the base branch holds until it merges, undefined where its file cannot be read
function changedOrigin(key: RepoKey, ours: OurSettings, on: RepoValue | undefined): Html {
	const { kind, unit = '' } = KNOWN[key];
	let there = '';
	if (on === undefined) there = `${ours.baseName}: not known`;
	// a list twice over would hide the lines that differ
	else if (kind !== 'list')
		there = `${ours.baseName}: ${on === null || typeof on === 'object' ? 'not set' : settingText(on, unit)}`;
	return originHtml(html`${fieldId(key)}-by`, true, html`changed in #${ours.pull.id}`, there);
}

function fieldRow(key: RepoKey, was: RepoValue, about: string, ours: OurSettings | null): Html {
	const known = KNOWN[key];
	const id = fieldId(key);
	// a base branch whose file cannot be read is not known to lack the key
	const base = ours?.base;
	const added = base !== undefined && was !== null && repoValueOf(base, key) === null;
	const change = ours?.changes.find((c) => c.key === key);
	// an empty number field shows its default as the placeholder, so the word beside it is enough
	const origin =
		ours === null || change === undefined
			? originOf(key, was, known.kind === 'number')
			: changedOrigin(key, ours, change.was);
	const lines =
		known.kind === 'list' ? html`<p class="set-note">One command on each line.</p>` : html``;
	return html`<div class="set-row" data-key="${key}"><dt><label for="${id}">${escape(known.label)}</label> <code>${key}</code></dt><dd><div class="set-value">${field(key, was, added)} ${origin}${lines}</div><p class="set-wrong" id="${id}-wrong" hidden></p><p class="set-about" id="${id}-about">${said(about)}</p></dd></div>`;
}

// A setting's value in words, where the page has no field for it
function inWords(key: RepoKey, value: RepoValue): Html {
	if (value === null) return html``;
	if (typeof value === 'object') {
		if (value.length === 0) return html`<span>none</span> `;
		const items = value.map((command) => html`<li>${codeText(command)}</li>`);
		return html`<ul class="set-commands">${joinHtml(items)}</ul>`;
	}
	if (typeof value === 'string' && !fitsField(value)) return html`<pre>${escape(value)}</pre>`;
	return html`${codeText(settingText(value, KNOWN[key].unit ?? ''))} `;
}

// The same setting where nothing may be changed: by the same name, its value in words
function wordRow(key: RepoKey, value: RepoValue, about: string, away: boolean): Html {
	const locked = away ? html` <span class="set-locked">read-only here</span>` : html``;
	return html`<div class="set-row" data-key="${key}"><dt>${escape(KNOWN[key].label)} <code>${key}</code></dt><dd><div class="set-value">${inWords(key, value)}${originOf(key, value, false)}${locked}</div><p class="set-about" id="${fieldId(key)}-about">${said(about)}</p></dd></div>`;
}

const grouped = (row: (key: RepoKey) => Html | null): Html =>
	joinHtml(
		GROUPS.map(({ name, docs, keys }) => {
			const rows = keys.flatMap((key) => row(key) ?? []);
			return html`<div class="set-group">${groupHead('repo-settings', name, docs)}<dl class="set-list">${joinHtml(rows)}</dl></div>`;
		})
	);

// The keys with no name of their own, under a head and, where the rest can be changed here, a line on how these are
const otherKeys = (head: string, line: Html, rows: Html[]): Html =>
	rows.length === 0
		? html``
		: html`<div class="set-group">${groupHead('repo-settings', head)}${line}<dl class="set-list">${joinHtml(rows)}</dl></div>`;

// Every key in words, in the form's groups
function repoWords(file: RepoFile, about: Descriptions, away: boolean): Html {
	const groups = grouped((key) => wordRow(key, repoValueOf(file, key), aboutOf(about, key), away));
	const rest = readRows(file, about, new Set(REPO_KEYS), new Set());
	return html`<div class="set-read">${groups}${otherKeys('Other keys', html``, rest)}</div>`;
}

// The form over a file: the checkout's, or that of the open pull request `ours`, which its Save goes into
function repoForm(file: RepoFile, about: Descriptions, ours: OurSettings | null): Html {
	const values = new Map(REPO_KEYS.map((key) => [key, repoValueOf(file, key)]));
	const drawn = new Set<string>(REPO_KEYS.filter((key) => fitsField(values.get(key) ?? null)));
	const groups = grouped((key) =>
		drawn.has(key) ? fieldRow(key, values.get(key) ?? null, aboutOf(about, key), ours) : null
	);
	const unfit = new Set<string>(REPO_KEYS.filter((key) => !drawn.has(key)));
	const others = otherKeys(
		'Read-only here',
		html`<p class="wm-line">To change one of these, edit <code>factory.json</code> and commit it.</p>`,
		readRows(file, about, drawn, unfit)
	);
	const into = ours === null ? html`` : html` data-pull="${ours.pull.id}"`;
	const save =
		ours === null
			? html`Save as a draft pull request`
			: html`Save to pull request #${ours.pull.id}`;
	return html`<p class="wm-line">Clear a field to go back to its default.</p><form class="set-form" method="post" action="${REPO_SETTINGS_PATH}" data-set-form="repo"${into}><div data-set-rows>${groups}</div>${saveBar('repo', save, 'discard')}</form>${others}`;
}

// A settings pull request by its number, linked where its address may be; `mark` is what the script finds the open one's link by
function pullLink(pull: Pull, mark: Html = html``): Html {
	const name = html`Pull request #${pull.id}`;
	return safeUrl(pull.url)
		? html`<a class="ext" href="${escape(pull.url)}" ${EXTERNAL} data-place="pull"${mark}>${name}<span class="sr"> (opens in a new tab)</span></a>`
		: name;
}

const sentence = (words: string): string =>
	`${words.slice(0, 1).toUpperCase()}${words.slice(1).replace(/\.$/, '')}.`;

const named = (keys: readonly RepoKey[]): string =>
	new Intl.ListFormat('en-GB').format(keys.map((key) => KNOWN[key].label));

// A line the person must see before they go on: in Ink, led by Waiting on you's mark
const blockedLine = (words: Html, open = false): Html =>
	html`<p class="wm-line set-blocked${open ? ' set-open' : ''}"><span>${words}</span></p>`;

// What a save the page just made came to: the keys it saved, and `unlisted`, why the pull request's body does not list it
interface JustSaved {
	readonly keys: readonly RepoKey[];
	readonly unlisted?: string | undefined;
}

// Where the open settings pull request is, and what may be done with it from here. `merged` is whether the steps after a merge stand above it with a pull among them, which say to pull and restart. Only the line a save brings says so itself, as the keyboard goes to it.
function openLine(
	open: OpenSettings,
	away: boolean,
	merged: boolean,
	saved: JustSaved | null
): Html {
	const link = pullLink(open.pull, html` data-set-pull`);
	const after = merged ? html`` : html` Once it is merged, pull, and restart a running Nightjar.`;
	if (open.kind === 'theirs') {
		const again = away
			? html``
			: html` Once it is merged or closed, you can change Repo settings here again.`;
		return blockedLine(
			html`Someone else pushed to the open settings pull request: ${link}. Nightjar never writes over their work, so go on there.${again}`,
			true
		);
	}
	if (away)
		return html`<p class="wm-line set-open">Changed Repo settings wait in an open pull request: ${link}.</p>`;
	if (open.kind === 'unread')
		return html`${blockedLine(html`Changed Repo settings wait in an open pull request: ${link}. The page cannot read its branch, so you cannot add to it here now. Reload the page to try again.`, true)}<pre class="set-fault">${escape(open.why)}</pre>`;
	if (saved === null)
		return html`<p class="wm-line set-open">Changed Repo settings wait in an open pull request: ${link}. The fields show its values, and Save adds to it.</p>`;
	const unlisted =
		saved.unlisted === undefined
			? html``
			: html` <span class="set-unlisted">Its list of changes is not up to date: ${escape(sentence(saved.unlisted))} The next save puts it right.</span>`;
	// the script moves the keyboard here, so a screen reader says it
	return html`<p class="wm-line set-open set-saved" tabindex="-1" data-set-saved>Saved your change to ${escape(named(saved.keys))} in a draft: ${link}.${unlisted} You can add more here.${after}</p>`;
}

// Whether a merged pull request's values are still to be pulled into the checkout
const toPull = (merged: readonly MergedSettings[]): boolean => merged.some((m) => !m.pulled);

// What is left to do once settings pull requests merged, until the checkout holds their values and no run going started before that. The page does neither step: the checkout and the run are the person's. `below` is what stands under them over the checkout's file, which has the old values until it is pulled.
function mergedSteps(merged: readonly MergedSettings[], below: 'fields' | 'values' | null): Html {
	if (merged.length === 0) return html``;
	const links = joinHtml(
		merged.map((pull) => pullLink(pull)),
		html`, `
	);
	const head = html`<p class="wm-line"><strong>Merged, not in use here yet:</strong> ${links}.</p>`;
	if (!toPull(merged))
		return html`<div class="set-merged">${head}<p class="wm-line">This checkout has the new values. Restart the running Nightjar, which still goes by the old ones.</p></div>`;
	let old = html``;
	if (below !== null) {
		const next = below === 'fields' ? html` Pull before you change one again.` : html``;
		old = html`<p class="wm-line">The ${below} below still show this checkout's values, not the merged ones.${next}</p>`;
	}
	return html`<div class="set-merged">${head}<ol><li>Pull in this checkout.</li><li>Restart a running Nightjar.</li></ol>${old}</div>`;
}

// How the page stands on Repo settings as it is drawn, with the settings pull requests as far as the page knows them
export interface RepoState extends SettingsStand {
	// opened through the `--allow-host` name
	readonly away: boolean;
	// whether the page can save them at all
	readonly saves: boolean;
	// the Code host or origin failed, with its words, or was too slow: `open` and `merged` are as last read, none where never
	readonly unasked?: { readonly why?: string } | undefined;
}

function unaskedLine({ unasked, open, merged, away }: RepoState): Html {
	if (unasked === undefined) return html``;
	const what =
		open === null && merged.length === 0
			? html`Nightjar could not ask the Code host whether a settings pull request is open.`
			: html`Nightjar could not ask the Code host just now, so what it says here of settings pull requests is as it last read it.`;
	const checks =
		away || (open !== null && open.kind !== 'ours') ? html`` : html` A save checks again.`;
	const words =
		unasked.why === undefined ? html`` : html`<pre class="set-fault">${escape(unasked.why)}</pre>`;
	return html`${blockedLine(html`${what} Reload the page to try again.${checks}`)}${words}`;
}

// The part's content, which a save's answer brings again once it is in its pull request
function repoPart(root: string, state: RepoState, saved: JustSaved | null = null): Html {
	const { away, saves, open, merged } = state;
	const ours = saves && !away && open?.kind === 'ours' ? open : null;
	const fields = ours !== null || (saves && !away && open === null);
	const locked = away
		? html`<p class="wm-line">You opened this page through the <code>--allow-host</code> name, where Repo settings are read-only: they hold the commands Nightjar runs. Change them on the machine Nightjar runs on.</p>`
		: html``;
	let body: Html;
	let shown: 'fields' | 'values' | null = null;
	try {
		const file = ours === null ? repoFile(root) : RepoFileSchema.parse(ours.file);
		const { properties } = SchemaDescriptions.parse(configJsonSchema());
		body = fields ? repoForm(file, properties, ours) : repoWords(file, properties, away);
		if (ours === null) shown = fields ? 'fields' : 'values';
	} catch (caught) {
		body = fault(
			html`Nightjar cannot show the Repo settings: <code>factory.json</code> does not load.`,
			caught
		);
	}
	const line = open === null ? html`` : openLine(open, away, toPull(merged), saved);
	const waiting = html`${unaskedLine(state)}${mergedSteps(merged, shown)}${line}`;
	const from = ours === null ? html`in this checkout` : html`on the branch of an open pull request`;
	let change = html``;
	if (shown === 'fields')
		change = html` <strong>Save</strong> opens a draft pull request, so your change is reviewed like any code, and leaves this checkout as it is.`;
	else if (!saves && !away) change = html` To change one, edit it and commit.`;
	const scope = scopeFacts(
		html`<code>factory.json</code> ${from}.${change} ${docsLink('repo-settings', 'factory-json', '', html`See every key`)}`,
		html`${toPull(merged) ? html`After the two steps below.` : html`Once it is merged, pull, and restart a running Nightjar.`} ${docsLink('repo-settings', 'settings-page', 'change-repo-settings', html`See each step`)}`
	);
	return html`<h2 class="sr" data-note="${escape(repoNote(state))}">Repo settings</h2>${scope}${waiting}${locked}${body}`;
}

// What waits in Repo settings, in the few words its tab has room for; '' for nothing
export function repoNote({ open, merged }: Pick<RepoState, 'open' | 'merged'>): string {
	if (open !== null) return `#${String(open.pull.id)} open`;
	return merged.length === 0 ? '' : 'merged, not in use yet';
}

export const repoSettings = (root: string, state: RepoState): Html =>
	html`<section class="set-part" data-set-part role="tabpanel" id="repo-settings-panel" aria-labelledby="repo-settings-tab" hidden>${repoPart(root, state)}</section>`;

const Save = z.strictObject({
	changes: z.record(z.string(), z.strictObject({ was: RepoValueSchema, value: RepoValueSchema }))
});

function saveIn(raw: string): z.infer<typeof Save>['changes'] | null {
	try {
		return Save.safeParse(JSON.parse(raw)).data?.changes ?? null;
	} catch {
		return null;
	}
}

export interface RepoSettingsAnswer {
	readonly status: number;
	readonly body: {
		readonly ok: boolean;
		readonly why?: string;
		// what the schema says of each key it refused, a whole sentence each
		readonly faults?: Readonly<Record<string, string>>;
		// the pull request's address: the one saved to, or the one a refusal speaks of
		readonly url?: string;
		// a refusal that only a page drawn again gets past
		readonly reload?: boolean;
		// once saved: the part drawn again, which links to the pull request
		readonly part?: string;
	};
}

const no = (
	status: number,
	reason: string,
	more: Pick<RepoSettingsAnswer['body'], 'faults' | 'url' | 'reload'> = {}
): RepoSettingsAnswer => ({ status, body: { ok: false, why: reason, ...more } });

function answerOf(root: string, saved: RepoSave, keys: readonly RepoKey[]): RepoSettingsAnswer {
	switch (saved.kind) {
		case 'opened':
		case 'added': {
			const { open, merged, unlisted } = saved;
			const state: RepoState = { away: false, saves: true, open, merged };
			return {
				status: 200,
				body: {
					ok: true,
					url: open.pull.url,
					part: repoPart(root, state, { keys, unlisted })
				}
			};
		}
		case 'theirs':
			return no(
				409,
				'someone else pushed to the settings pull request, so nothing was pushed and its branch is as they left it. Reload the page to go on from it, which drops the changes listed here',
				{ url: saved.pull.url, reload: true }
			);
		case 'busy':
			return no(409, 'another save is opening its pull request now. Press Save again in a moment');
		case 'moved':
			if (saved.pull !== null)
				return no(
					409,
					`the open pull request has another value than this page for ${named(saved.keys)}. Reload the page, which drops the changes listed here, then make your change again`,
					{ url: saved.pull.url, reload: true }
				);
			return no(
				409,
				`${saved.base} has another value than this page for ${named(saved.keys)}. Pull ${saved.base} into this checkout first, then reload the page, which drops the changes listed here, and make your change again`,
				{ reload: true }
			);
		case 'broken':
			return no(
				409,
				`${CONFIG_FILE} on ${saved.base} has a fault to put right by hand first: ${saved.why}`
			);
		case 'unchanged':
			return no(400, 'that changes nothing in the file');
		case 'refused': {
			const wrong = REPO_KEYS.filter((key) => saved.faults[key] !== undefined);
			const words = [
				...(wrong.length === 0 ? [] : [`give ${named(wrong)} another value`]),
				...saved.others
			];
			return no(422, words.join('; '), {
				faults: Object.fromEntries(wrong.map((key) => [key, sentence(saved.faults[key] ?? '')]))
			});
		}
	}
}

// The answer to `POST /settings/repo` with `{ changes: { <key>: { was, value } } }`, `was` being the value the page showed and null a key to take out: the changes saved to the open settings pull request, else as a new draft one. It is refused, and pushes nothing, when it comes from another site or through the `--allow-host` name (403), changes a key the page has no field for (403), cannot be made on that branch as it is now, or the branch holds someone else's commit (409), or gives a value the schema refuses (422). A fault of git or the Code host is answered in its own words (502). `raw` is null for a body over `REPO_SETTINGS_MOST`; `pulls` is null for a page that saves none.
export async function repoSettingsAnswer(o: {
	readonly root: string;
	readonly headers: IncomingHttpHeaders;
	readonly port: number;
	readonly allowHost?: string | undefined;
	readonly raw: string | null;
	readonly pulls: Pick<SettingsPulls, 'save'> | null;
}): Promise<RepoSettingsAnswer> {
	if (fromAnotherSite(o.headers, o.port, o.allowHost))
		return no(403, 'the request came from another site');
	if (throughAllowHost(o.headers, o.port))
		return no(
			403,
			'Repo settings cannot be changed through the --allow-host name: change them on the machine Nightjar runs on'
		);
	if (o.pulls === null) return no(404, 'this page opens no pull request');
	const input = o.raw === null ? null : saveIn(o.raw);
	if (input === null || Object.keys(input).length === 0)
		return no(400, 'not a change to the Repo settings');
	const barred = Object.keys(input).filter((key) => !isRepoKey(key));
	if (barred.length > 0) return no(403, `${barred.join(', ')} cannot be changed from the page`);
	const changes = REPO_KEYS.flatMap((key) => {
		const change = input[key];
		return change === undefined ? [] : [{ key, ...change }];
	});
	try {
		const saved = await o.pulls.save(changes);
		return answerOf(
			o.root,
			saved,
			changes.map((c) => c.key)
		);
	} catch (caught) {
		return no(502, why(caught));
	}
}
