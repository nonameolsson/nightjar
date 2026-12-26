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
	fault,
	originHtml,
	said,
	saveBar,
	settingText,
	throughAllowHost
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
}

const CLAUDE_DEFAULT = "Claude Code's own default";

const KNOWN: Readonly<Record<RepoKey, Known>> = {
	check: { label: 'Check', kind: 'command' },
	quickCheck: { label: 'Quick check', kind: 'command', words: 'none' },
	setup: { label: 'Setup', kind: 'command', words: 'none' },
	allowedCommands: { label: 'Allowed commands', kind: 'list' },
	model: { label: 'Model', kind: 'string', words: CLAUDE_DEFAULT },
	effort: { label: 'Effort', kind: 'string', words: CLAUDE_DEFAULT },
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
const GROUPS: readonly { readonly name: string; readonly keys: readonly RepoKey[] }[] = [
	{ name: 'Commands', keys: ['check', 'quickCheck', 'setup', 'allowedCommands'] },
	{ name: 'Model and effort', keys: ['model', 'effort'] },
	{
		name: 'Limits of a Ticket',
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
		keys: ['preflight.enabled', 'verifier.enabled', 'review.enabled']
	},
	{
		name: "Nightjar's own drafts",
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

const readRow = (key: string, value: unknown, about: string): Html =>
	html`<div class="set-row" data-key="${escape(key)}"><dt><code>${escape(key)}</code></dt><dd><div class="set-value">${shownValue(key, value)}</div><p class="set-about">${said(about)}</p></dd></div>`;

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

// The keys the file sets beside those with a field, in its own order
const readRows = (file: RepoFile, about: Descriptions, drawn: ReadonlySet<string>): Html[] =>
	Object.entries(file).flatMap(([key, value]) => {
		const left = restOf(key, value, drawn);
		return left === undefined ? [] : [readRow(key, left, about[key]?.description ?? '')];
	});

// Whether a field gives the value back as it is: a line break is lost in one line, and splits a command of the list in two
const fitsField = (value: RepoValue): boolean =>
	![value].flat().some((v) => typeof v === 'string' && /[\r\n]/.test(v));

const fieldId = (key: RepoKey) => escape(`repo-${key.replaceAll('.', '-')}`);

const defaultText = ({ base, words, unit = '' }: Known): string =>
	base === undefined ? (words ?? '') : settingText(base, unit);

// A setting's field, holding what the file sets and empty where the file is silent, with what the script needs to say a change stands on it (src/browser/settings.ts). `added` is a key the open pull request sets and the base branch does not.
function field(key: RepoKey, was: RepoValue, added: boolean): Html {
	const known = KNOWN[key];
	const { label, kind, unit = '', base } = known;
	const id = fieldId(key);
	const needed =
		kind === 'list' || defaultText(known) !== '' ? html`` : html` aria-required="true"`;
	const type = kind === 'command' ? 'string' : kind;
	const facts = html`id="${id}" name="${key}" data-kind="${type}" data-label="${escape(label)}" data-unit="${escape(unit)}" data-fallback="${escape(defaultText(known))}" data-was="${escape(JSON.stringify(was))}" aria-describedby="${id}-by ${id}-about"${needed}`;
	// a switch names no data-base: a shared file says on or off in so many words, not by a key that is gone; but one the pull request added goes out again when it is put back, as the base branch has none
	const back =
		added && typeof base === 'boolean' ? html` data-base="${escape(String(base))}"` : html``;
	if (kind === 'boolean')
		return html`<span class="set-field"><input type="checkbox" role="switch" ${facts}${back}${(was ?? base) === true ? ' checked' : ''}></span>`;
	const plain = html`autocomplete="off" autocapitalize="none" spellcheck="false"`;
	if (kind === 'list') {
		const lines = Array.isArray(was) ? was : [];
		return html`<span class="set-field set-wide"><textarea ${facts} ${plain} rows="${Math.min(lines.length + 1, 14)}">${escape(lines.join('\n'))}</textarea></span>`;
	}
	const typed = html`value="${escape(String(was ?? ''))}" ${plain}`;
	if (kind === 'command')
		return html`<span class="set-field set-wide"><input type="text" ${facts} ${typed}></span>`;
	if (kind === 'string')
		return html`<span class="set-field"><input type="text" ${facts} ${typed}></span>`;
	const hint = typeof base === 'number' ? html` placeholder="${base}"` : html``;
	const [before, after] =
		unit === '$'
			? [html`<span>$</span>`, html``]
			: [html``, unit === '' ? html`` : html`<span>${escape(unit)}</span>`];
	return html`<span class="set-field">${before}<input type="text" inputmode="decimal" ${facts} ${typed}${hint}>${after}</span>`;
}

function fieldRow(key: RepoKey, was: RepoValue, about: string, added: boolean): Html {
	const known = KNOWN[key];
	const id = fieldId(key);
	const set = was !== null;
	const usual = defaultText(known);
	// an empty number field shows its default as the placeholder, so the word beside it is enough
	let aside = known.kind === 'number' ? '' : usual;
	if (set) aside = usual === '' ? '' : `default: ${usual}`;
	let by = html`set by the repo`;
	if (!set) by = aside === '' ? html`default` : html`default:`;
	const lines =
		known.kind === 'list' ? html`<p class="set-note">One command on each line.</p>` : html``;
	return html`<div class="set-row" data-key="${key}"><dt><label for="${id}">${escape(known.label)}</label> <code>${key}</code></dt><dd><div class="set-value">${field(key, was, added)} ${originHtml(html`${id}-by`, set, by, aside)}${lines}</div><p class="set-wrong" id="${id}-wrong" hidden></p><p class="set-about" id="${id}-about">${said(about)}</p></dd></div>`;
}

// The form over a file: the checkout's, or that of the open pull request `ours`, which its Save goes into
function repoForm(file: RepoFile, about: Descriptions, ours: OurSettings | null): Html {
	const values = new Map(REPO_KEYS.map((key) => [key, repoValueOf(file, key)]));
	const drawn = new Set<string>(REPO_KEYS.filter((key) => fitsField(values.get(key) ?? null)));
	const groups = GROUPS.map(({ name, keys }) => {
		const rows = keys
			.filter((key) => drawn.has(key))
			.map((key) => {
				const was = values.get(key) ?? null;
				const added = ours !== null && was !== null && repoValueOf(ours.base, key) === null;
				return fieldRow(key, was, aboutOf(about, key), added);
			});
		return html`<div class="set-group"><h3>${escape(name)}</h3><dl class="set-list">${joinHtml(rows)}</dl></div>`;
	});
	const rest = readRows(file, about, drawn);
	const others =
		rest.length === 0
			? html``
			: html`<div class="set-group"><h3>Read-only here</h3><p class="wm-line">To change one of these, edit <code>factory.json</code> and commit it.</p><dl class="set-list">${joinHtml(rest)}</dl></div>`;
	const lead =
		ours === null
			? html`<p class="wm-line">Save opens a draft pull request, so your change is reviewed like any code, and leaves this checkout as it is. Once it is merged, pull, and restart a running Nightjar.</p>`
			: html``;
	const into = ours === null ? html`` : html` data-pull="${ours.pull.id}"`;
	const save =
		ours === null
			? html`Save as a draft pull request`
			: html`Save to pull request #${ours.pull.id}`;
	return html`${lead}<form class="set-form" method="post" action="${REPO_SETTINGS_PATH}" data-set-form="repo"${into}><div data-set-rows>${joinHtml(groups)}</div>${saveBar('repo', save, false)}</form>${others}`;
}

// A settings pull request by its number, linked where its address may be; `mark` is what the script finds the open one's link by
function pullLink(pull: Pull, mark: Html = html``): Html {
	const name = html`Pull request #${pull.id}`;
	return safeUrl(pull.url)
		? html`<a class="ext" href="${escape(pull.url)}" ${EXTERNAL} data-place="pull"${mark}>${name}<span class="sr"> (opens in a new tab)</span></a>`
		: name;
}

// What a save the page just made came to; `unlisted` is why the pull request's body does not list it
interface JustSaved {
	readonly unlisted?: string | undefined;
}

// Where the open settings pull request is, and what may be done with it from here
function openLine(open: OpenSettings, away: boolean, saved: JustSaved | null): Html {
	const link = pullLink(open.pull, html` data-set-pull`);
	const line = (words: Html) => html`<p class="wm-line set-open">${words}</p>`;
	const after = html`Once it is merged, pull, and restart a running Nightjar.`;
	if (open.kind === 'theirs')
		return line(
			html`Someone else pushed to the open settings pull request: ${link}. Nightjar never writes over their work, so go on there. Once it is merged or closed, you can change Repo settings here again.`
		);
	if (open.kind === 'unread')
		return html`${line(html`Changed Repo settings wait in an open pull request: ${link}. The page cannot read its branch, so you cannot add to it here now. Reload the page to try again.`)}<pre class="set-fault">${escape(open.why)}</pre>`;
	if (saved === null)
		return line(
			away
				? html`Changed Repo settings wait in an open pull request: ${link}. ${after}`
				: html`Changed Repo settings wait in an open pull request: ${link}. The fields show its values, and Save adds to it. ${after}`
		);
	const unlisted =
		saved.unlisted === undefined
			? html``
			: html` <span class="set-unlisted">Its list of changes is not up to date: ${escape(sentence(saved.unlisted))} The next save puts it right.</span>`;
	return line(
		html`Your changes are saved in a draft: ${link}.${unlisted} You can add more here. ${after}`
	);
}

// What is left to do once settings pull requests merged, until the checkout holds their values. The page does neither step: the checkout and the run are the person's.
function mergedSteps(merged: readonly Pull[]): Html {
	if (merged.length === 0) return html``;
	const links = joinHtml(
		merged.map((pull) => pullLink(pull)),
		html`, `
	);
	return html`<div class="set-merged"><p class="wm-line"><strong>Merged, not in use here yet:</strong> ${links}.</p><ol><li>Pull in this checkout.</li><li>Restart a running Nightjar.</li></ol></div>`;
}

// How the page stands on Repo settings as it is drawn, with the settings pull requests as far as the page knows them
export interface RepoState extends SettingsStand {
	// opened through the `--allow-host` name
	readonly away: boolean;
	// whether the page can save them at all
	readonly saves: boolean;
}

// The part's content, which a save's answer brings again once it is in its pull request
function repoPart(
	root: string,
	{ away, saves, open, merged }: RepoState,
	saved: JustSaved | null = null
): Html {
	const waiting = html`${mergedSteps(merged)}${open === null ? html`` : openLine(open, away, saved)}`;
	const ours = saves && !away && open?.kind === 'ours' ? open : null;
	const locked = away
		? html`<p class="wm-line">You opened this page through the <code>--allow-host</code> name, where Repo settings are read-only: they hold the commands Nightjar runs. Change them on the machine Nightjar runs on.</p>`
		: html``;
	let body: Html;
	try {
		const file = ours === null ? repoFile(root) : RepoFileSchema.parse(ours.file);
		const { properties } = SchemaDescriptions.parse(configJsonSchema());
		body =
			ours !== null || (saves && !away && open === null)
				? repoForm(file, properties, ours)
				: html`<dl class="set-list">${joinHtml(readRows(file, properties, new Set()))}</dl>`;
	} catch (caught) {
		body = fault(
			html`Nightjar cannot show the Repo settings: <code>factory.json</code> does not load.`,
			caught
		);
	}
	const from = ours === null ? html`in this checkout` : html`on the branch of an open pull request`;
	return html`<h2 id="repo-settings">Repo settings</h2><p class="wm-line">The repo's own, shared by everyone who works in it, from <code>factory.json</code> ${from}. A key it leaves out keeps its default.</p>${waiting}${locked}${body}`;
}

export const repoSettings = (root: string, state: RepoState): Html =>
	html`<section class="set-part" data-set-part aria-labelledby="repo-settings">${repoPart(root, state)}</section>`;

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
		// once saved: the pull request's address, and the part drawn again, which links to it
		readonly url?: string;
		readonly part?: string;
	};
}

const sentence = (words: string): string =>
	`${words.slice(0, 1).toUpperCase()}${words.slice(1).replace(/\.$/, '')}.`;

const named = (keys: readonly RepoKey[]): string =>
	new Intl.ListFormat('en-GB').format(keys.map((key) => KNOWN[key].label));

const no = (
	status: number,
	reason: string,
	faults?: Readonly<Record<string, string>>
): RepoSettingsAnswer => ({
	status,
	body: { ok: false, why: reason, ...(faults === undefined ? {} : { faults }) }
});

function answerOf(root: string, saved: RepoSave): RepoSettingsAnswer {
	switch (saved.kind) {
		case 'opened':
		case 'added': {
			const { open, merged, unlisted } = saved;
			return {
				status: 200,
				body: {
					ok: true,
					url: open.pull.url,
					part: repoPart(root, { away: false, saves: true, open, merged }, { unlisted })
				}
			};
		}
		case 'theirs':
			return no(
				409,
				`someone else pushed to the settings pull request, so nothing was pushed and its branch is as they left it: ${saved.pull.url}. Reload the page to go on from it`
			);
		case 'busy':
			return no(409, 'another save is opening its pull request now. Reload the page to see it');
		case 'moved':
			if (saved.pull !== null)
				return no(
					409,
					`the open pull request has another value than this page for ${named(saved.keys)}: ${saved.pull.url}. Reload the page, then make your change again`
				);
			return no(
				409,
				`${saved.base} has another value than this page for ${named(saved.keys)}. Pull ${saved.base} into this checkout first, then reload the page and make your change again`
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
			return no(
				422,
				words.join('; '),
				Object.fromEntries(wrong.map((key) => [key, sentence(saved.faults[key] ?? '')]))
			);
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
		return answerOf(o.root, await o.pulls.save(changes));
	} catch (caught) {
		return no(502, why(caught));
	}
}
