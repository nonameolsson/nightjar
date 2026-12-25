// The Repo settings a person may change on the Settings page, and the save of them as a draft pull request (docs/adr/0067). A save is made on the base branch as origin has it now, in a throwaway worktree, so the person's checkout is never touched.
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import type { CodeHost, Pull } from './code-host.js';
import { CONFIG_FILE } from './config.js';
import { editConfigText, type ConfigChange, type ConfigFault } from './config-edit.js';
import { withFooter } from './footer.js';
import type { Env } from './git.js';
import { why } from './say.js';
import {
	commitScratch,
	defaultBranch,
	openScratch,
	readInside,
	worktreesFor,
	type Scratch
} from './worktree.js';

// Every settings pull request's branch starts with it. Never the repo's branchPrefix: the passes over Nightjar's own drafts take each branch under that one as a Feature's.
export const SETTINGS_BRANCH_PREFIX = 'nightjar-settings/';

// The save's folder under the worktrees. A Feature's folder never starts with a dot, so none is the same; one name for every save, so the next one removes what a killed page left.
export const SETTINGS_WORKTREE = '.settings';

// Each setting a person may change, by its place in factory.json. `publish` is a switch of its own: it is true, false or an object with `enabled`. The one list among them is last, so a Code host that cuts a long body cuts nothing else.
export const REPO_KEYS = [
	'check',
	'quickCheck',
	'setup',
	'model',
	'effort',
	'limits.ticketUsd',
	'limits.ticketMinutes',
	'limits.fixRounds',
	'limits.questionRounds',
	'limits.quickRounds',
	'limits.feedbackRounds',
	'review.enabled',
	'preflight.enabled',
	'verifier.enabled',
	'pullChecks.enabled',
	'conflicts.enabled',
	'publish',
	'allowedCommands'
] as const;
export type RepoKey = (typeof REPO_KEYS)[number];

export const isRepoKey = (key: string): key is RepoKey => REPO_KEYS.some((known) => known === key);

// A setting's value in the file; null where the file does not set it.
export type RepoValue = string | number | boolean | null | readonly string[];

// One change of a save: the value the page showed, and the one to give it, null to take the key out.
export interface RepoChange {
	readonly key: RepoKey;
	readonly was: RepoValue;
	readonly value: RepoValue;
}

const memberOf = (value: unknown, key: string): unknown =>
	typeof value === 'object' && value !== null && Object.hasOwn(value, key)
		? Reflect.get(value, key)
		: undefined;

const isRepoValue = (value: unknown): value is RepoValue =>
	['string', 'number', 'boolean'].includes(typeof value) ||
	(Array.isArray(value) && value.every((item) => typeof item === 'string'));

// What a parsed factory.json gives a setting, with no default filled in.
export function repoValueOf(file: unknown, key: RepoKey): RepoValue {
	let found = key.split('.').reduce(memberOf, file);
	if (key === 'publish' && typeof found === 'object') found = memberOf(found, 'enabled');
	return isRepoValue(found) ? found : null;
}

// Where a change of the setting goes in the file: `publish` as an object keeps its other keys, as every other switch does.
function pathOf(file: unknown, key: RepoKey): readonly [string, ...string[]] {
	const publish = memberOf(file, 'publish');
	if (key === 'publish' && typeof publish === 'object' && publish !== null)
		return ['publish', 'enabled'];
	const [first = key, ...rest] = key.split('.');
	return [first, ...rest];
}

// What a save asks of the Code host. One without `openPulls` cannot say whether a settings pull request is open, so a save never waits for one there.
export type SettingsHost = Pick<CodeHost, 'push' | 'createDraft' | 'openPulls'>;

export type RepoSave =
	| { readonly kind: 'opened'; readonly pull: Pull }
	// another settings pull request is open, or one is being opened now: nothing was done
	| { readonly kind: 'alreadyOpen'; readonly pull: Pull }
	| { readonly kind: 'busy' }
	// the base branch gives a changed key another value than the page showed
	| { readonly kind: 'moved'; readonly base: string; readonly keys: readonly RepoKey[] }
	// the base branch's own factory.json cannot be edited, whatever the change
	| { readonly kind: 'broken'; readonly base: string; readonly why: string }
	// the schema's words for each key it refused, and what it said of none of them
	| {
			readonly kind: 'refused';
			readonly faults: Readonly<Partial<Record<RepoKey, string>>>;
			readonly others: readonly string[];
	  }
	| { readonly kind: 'unchanged' };

interface RepoSaveOptions {
	readonly root: string;
	readonly env: Env;
	readonly host: SettingsHost;
	readonly changes: readonly RepoChange[];
	readonly now: () => Date;
}

const startsWith = (path: readonly string[], start: readonly string[]) =>
	start.every((key, i) => path[i] === key);

// A fault without the key it leads with, which the page says beside that key's field
const withoutKey = ({ path, text }: ConfigFault): string => {
	const lead = `${path.join('.')}: `;
	return text.startsWith(lead) ? text.slice(lead.length) : text;
};

function refused(
	faults: readonly ConfigFault[],
	edits: readonly { readonly key: RepoKey; readonly path: readonly string[] }[]
): RepoSave {
	const words: Partial<Record<RepoKey, string>> = {};
	const others: string[] = [];
	for (const fault of faults) {
		// a fault inside the value (one command of the list), or on the object the key is in
		const at =
			edits.find((e) => startsWith(fault.path, e.path)) ??
			(fault.path.length === 0 ? undefined : edits.find((e) => startsWith(e.path, fault.path)));
		if (at === undefined) others.push(fault.text);
		else words[at.key] ??= withoutKey(fault);
	}
	return { kind: 'refused', faults: words, others };
}

// Inline code that holds any text, fenced by more backticks than it has in a row
function code(text: string): string {
	const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
	const fence = '`'.repeat(longest + 1);
	const pad = longest === 0 ? '' : ' ';
	return `${fence}${pad}${text}${pad}${fence}`;
}

const valueText = (value: RepoValue): string =>
	value === null ? 'not set' : code(JSON.stringify(value));

// At most this many keys are named in the title, which a list of pull requests cuts
const TITLE_KEYS = 3;

function titleOf(changes: readonly RepoChange[]): string {
	const keys = changes.map((c) => c.key);
	return keys.length > TITLE_KEYS
		? `Change ${String(keys.length)} Repo settings`
		: `Change Repo settings: ${keys.join(', ')}`;
}

function bodyOf(changes: readonly RepoChange[]): string {
	const lines = changes.map(
		({ key, was, value }) => `- ${code(key)}: ${valueText(was)} → ${valueText(value)}`
	);
	return withFooter(
		`Changes \`${CONFIG_FILE}\`, saved from the Settings page of \`nightjar ui\`.\n\n${lines.join('\n')}\n\nOnce this is merged, pull it into the checkout Nightjar runs in, and restart a running Nightjar.`,
		'ui'
	);
}

// A name no save before it took: its branch may still be on the Code host after its pull request closed
const branchAt = (now: Date) =>
	`${SETTINGS_BRANCH_PREFIX}${now.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')}-${randomBytes(2).toString('hex')}`;

// Whatever happens, the worktree is gone after.
async function saveApart(o: RepoSaveOptions): Promise<RepoSave> {
	const base = (await defaultBranch(o.root, o.env)) ?? 'main';
	const folder = join(worktreesFor(o.env.HOME ?? homedir(), o.root), SETTINGS_WORKTREE);
	const scratch = await openScratch(o.root, folder, base, o.env);
	try {
		return await saveIn(scratch, base, o);
	} finally {
		await scratch.remove();
	}
}

async function saveIn(
	{ folder }: Scratch,
	base: string,
	{ host, changes: asked, now, env }: RepoSaveOptions
): Promise<RepoSave> {
	const text = readInside(folder, CONFIG_FILE);
	if (text === null) return { kind: 'broken', base, why: `it has no ${CONFIG_FILE}` };
	const asIs = editConfigText(text, []);
	if ('faults' in asIs)
		return { kind: 'broken', base, why: asIs.faults.map((f) => f.text).join('; ') };
	const file: unknown = JSON.parse(text);
	const moved = asked.filter((c) => !isDeepStrictEqual(repoValueOf(file, c.key), c.was));
	if (moved.length > 0) return { kind: 'moved', base, keys: moved.map((c) => c.key) };
	const changes = REPO_KEYS.flatMap((key) =>
		asked.filter((c) => c.key === key && !isDeepStrictEqual(c.was, c.value))
	);
	const edits = changes.map(({ key, value }) => ({ key, value, path: pathOf(file, key) }));
	const edited = editConfigText(
		text,
		edits.map(({ path, value }): ConfigChange =>
			value === null ? { path, remove: true } : { path, value }
		)
	);
	if ('faults' in edited) return refused(edited.faults, edits);
	if (edited.text === text) return { kind: 'unchanged' };
	writeFileSync(join(folder, CONFIG_FILE), edited.text);
	const title = titleOf(changes);
	await commitScratch(
		folder,
		CONFIG_FILE,
		`${title}\n\nSaved from the Settings page of \`nightjar ui\`.`,
		env
	);
	const branch = branchAt(now());
	await host.push(folder, branch);
	try {
		const pull = await host.createDraft({ title, head: branch, base, body: bodyOf(changes) });
		return { kind: 'opened', pull };
	} catch (fault) {
		throw new Error(
			`${why(fault)}. The change is pushed on the branch ${branch}, with no pull request`,
			{ cause: fault }
		);
	}
}

// How long the page goes by the pull request it opened while the Code host's list, which may be some seconds old, does not have it yet
const JUST_OPENED_MS = 30_000;

// The settings pull requests of one `nightjar ui`: which one is open, and one save at a time, as two would share the worktree.
export class SettingsPulls {
	private saving = false;
	private opened: { readonly pull: Pull; readonly at: number } | null = null;

	constructor(
		private readonly o: {
			readonly root: string;
			readonly env: Env;
			readonly host: () => Promise<SettingsHost>;
			readonly now: () => Date;
		}
	) {}

	// The open settings pull request, the oldest should there be two; null with none, and on a Code host that cannot list them.
	async open(): Promise<Pull | null> {
		const host = await this.o.host();
		if (host.openPulls === undefined) return null;
		const [first] = await host.openPulls(SETTINGS_BRANCH_PREFIX);
		if (first !== undefined) return first.pull;
		const { opened } = this;
		if (opened === null) return null;
		return this.o.now().getTime() - opened.at < JUST_OPENED_MS ? opened.pull : null;
	}

	// Saves the changes as one draft pull request on the base branch. A fault of git or of the Code host is thrown as it says it.
	async save(changes: readonly RepoChange[]): Promise<RepoSave> {
		if (this.saving) return { kind: 'busy' };
		this.saving = true;
		try {
			const open = await this.open();
			if (open !== null) return { kind: 'alreadyOpen', pull: open };
			const { root, env, now } = this.o;
			const saved = await saveApart({ root, env, host: await this.o.host(), changes, now });
			if (saved.kind === 'opened') this.opened = { pull: saved.pull, at: now().getTime() };
			return saved;
		} finally {
			this.saving = false;
		}
	}
}
