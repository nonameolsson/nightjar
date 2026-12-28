// The Repo settings a person may change on the Settings page, and the save of them as a draft pull request (docs/adr/0067). A save is made on the base branch as origin has it now, or on the open settings pull request's branch, in a throwaway worktree, so the person's checkout is never touched. What is read of a branch is read from git's objects, never checked out where the person works.
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import type { CodeHost, Pull } from './code-host.js';
import { CONFIG_FILE } from './config.js';
import { editConfigText, type ConfigChange, type ConfigFault } from './config-edit.js';
import { withFooter } from './footer.js';
import { firstLine, run, type Env } from './git.js';
import { why } from './say.js';
import {
	commitScratch,
	defaultBranch,
	GitFailure,
	openScratch,
	readInside,
	worktreesFor
} from './worktree.js';

// Every settings pull request's branch starts with it. Never the repo's branchPrefix: the passes over Nightjar's own drafts take each branch under that one as a Feature's.
export const SETTINGS_BRANCH_PREFIX = 'nightjar-settings/';

// On each commit of a save, the git tree the commit holds. A commit without it, or whose tree is another, as after a person's amend, is someone else's: Nightjar commits under the person's own git identity, so an author tells nothing.
export const SETTINGS_TRAILER = 'Factory-Settings';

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

export const RepoValueSchema = z.union([
	z.string(),
	z.number(),
	z.boolean(),
	z.null(),
	z.array(z.string())
]);

// One change of a save: the value the page showed, and the one to give it, null to take the key out.
export interface RepoChange {
	readonly key: RepoKey;
	readonly was: RepoValue;
	readonly value: RepoValue;
}

// What merging the open pull request does to a setting: `was` is its value on the base branch, undefined where that branch's file cannot be read, which is not known rather than not set.
export interface PullChange {
	readonly key: RepoKey;
	readonly was: RepoValue | undefined;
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

// What factory.json gave each setting when a run read it, a key it did not set left out
export type RepoStart = Readonly<Record<string, Exclude<RepoValue, null>>>;

// The settings of the checkout's file, which a run keeps in status.json as it starts, as it reads the file only then; undefined when the file cannot be read
export function repoStart(root: string): RepoStart | undefined {
	const file = parsed(readInside(root, CONFIG_FILE));
	if (file === undefined) return undefined;
	return Object.fromEntries(
		REPO_KEYS.flatMap((key) => {
			const value = repoValueOf(file, key);
			return value === null ? [] : [[key, value] as const];
		})
	);
}

// Where a change of the setting goes in the file: `publish` as an object keeps its other keys, as every other switch does.
function pathOf(file: unknown, key: RepoKey): readonly [string, ...string[]] {
	const publish = memberOf(file, 'publish');
	if (key === 'publish' && typeof publish === 'object' && publish !== null)
		return ['publish', 'enabled'];
	const [first = key, ...rest] = key.split('.');
	return [first, ...rest];
}

// What the settings pull requests ask of the Code host. One without `openPulls` cannot say whether one is open, so each save opens a new one there; one without `pullState` cannot say whether one merged, so the page never says what to do after it.
export type SettingsHost = Pick<
	CodeHost,
	'push' | 'createDraft' | 'openPull' | 'editBody' | 'openPulls' | 'pullState'
>;

// The open settings pull request, whose branch holds saves of the page alone, so the next save goes into it.
export interface OurSettings {
	readonly kind: 'ours';
	readonly pull: Pull;
	// factory.json as parsed on its branch, and on the base branch, undefined where that one cannot be read
	readonly file: unknown;
	readonly base: unknown;
	// the base branch's name, and what merging the pull request changes on it
	readonly baseName: string;
	readonly changes: readonly PullChange[];
}

// The open settings pull request as the page draws it: `theirs` holds a commit someone else pushed, and `unread` could not be read from git, so neither is saved to.
export type OpenSettings =
	| OurSettings
	| { readonly kind: 'theirs'; readonly pull: Pull }
	| { readonly kind: 'unread'; readonly pull: Pull; readonly why: string };

// A merged settings pull request that is not in use here yet. `pulled` once the checkout holds its values, so only a run that started before that is left to restart.
export interface MergedSettings extends Pull {
	readonly pulled?: true;
}

// How the settings pull requests stand: the open one, and those that merged whose values this checkout does not hold yet, or a run going in it does not go by.
export interface SettingsStand {
	readonly open: OpenSettings | null;
	readonly merged: readonly MergedSettings[];
}

// A save that is on the Code host: in a new pull request, or as a commit added to the open one.
interface Saved {
	readonly kind: 'opened' | 'added';
	readonly open: OurSettings;
	readonly merged: readonly MergedSettings[];
	// why the open one's body does not list the change, which is pushed all the same
	readonly unlisted?: string;
}

export type RepoSave = Saved | NotSaved;

type NotSaved =
	// someone else pushed to the open pull request's branch, before the save or during it: nothing was pushed
	| { readonly kind: 'theirs'; readonly pull: Pull }
	| { readonly kind: 'busy' }
	// the branch the save is made on gives a changed key another value than the page showed: the open pull request's, else the base branch
	| {
			readonly kind: 'moved';
			readonly base: string;
			readonly keys: readonly RepoKey[];
			readonly pull: Pull | null;
	  }
	// that branch's own factory.json cannot be edited, whatever the change
	| { readonly kind: 'broken'; readonly base: string; readonly why: string }
	// the schema's words for each key it refused, and what it said of none of them
	| {
			readonly kind: 'refused';
			readonly faults: Readonly<Partial<Record<RepoKey, string>>>;
			readonly others: readonly string[];
	  }
	| { readonly kind: 'unchanged' };

// A settings pull request the Code host lists as open
interface Listed {
	readonly pull: Pull;
	readonly branch: string;
	readonly body: string;
}

interface RepoSaveOptions {
	readonly root: string;
	readonly env: Env;
	readonly host: SettingsHost;
	readonly changes: readonly RepoChange[];
	readonly now: () => Date;
	// the open settings pull request the save goes into; null opens a new one
	readonly into: Listed | null;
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
): NotSaved {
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

function valueText(value: RepoValue | undefined): string {
	if (value === undefined) return 'not known';
	return value === null ? 'not set' : code(JSON.stringify(value));
}

// At most this many keys are named in a commit's subject, which a list of commits cuts
const SUBJECT_KEYS = 3;

function subjectOf(changes: readonly RepoChange[]): string {
	const keys = changes.map((c) => c.key);
	return keys.length > SUBJECT_KEYS
		? `Change ${String(keys.length)} Repo settings`
		: `Change Repo settings: ${keys.join(', ')}`;
}

// The title of every settings pull request: the Code host can change its body and not its title, so it names no key a later save may add or put back.
const PULL_TITLE = 'Change Repo settings';

// The list of changes stands between these in the body, so a later save rewrites it and nothing a person wrote beside it.
const LIST_START = '<!-- nightjar-settings -->';
const LIST_END = '<!-- /nightjar-settings -->';

function listOf(changes: readonly PullChange[], base: string): string {
	const lines = changes.map(
		({ key, was, value }) => `- ${code(key)}: ${valueText(was)} → ${valueText(value)}`
	);
	const none = `Nothing: each Repo setting is as ${code(base)} has it, so this pull request can be closed.`;
	return `${LIST_START}\n${lines.length === 0 ? none : lines.join('\n')}\n${LIST_END}`;
}

const bodyFrom = (lead: string, list: string): string =>
	withFooter(
		`${lead}${list}\n\nOnce this is merged, pull it into the checkout Nightjar runs in, and restart a running Nightjar.`,
		'ui'
	);

const bodyOf = (list: string): string =>
	bodyFrom(
		`Changes \`${CONFIG_FILE}\`, saved from the Settings page of \`nightjar ui\`.\n\n`,
		list
	);

// The body with its list of changes replaced. A person who took the marks out gets the list above what they wrote.
function relisted(body: string, list: string): string {
	const start = body.indexOf(LIST_START);
	if (start < 0) return `${list}\n\n${body}`;
	// the last one, as a value in the list may hold the same words
	const end = body.lastIndexOf(LIST_END);
	// a Code host that cuts a long body cut the list's end and all that follows it
	if (end < start) return bodyFrom(body.slice(0, start), list);
	return `${body.slice(0, start)}${list}${body.slice(end + LIST_END.length)}`;
}

// A name no save before it took: its branch may still be on the Code host after its pull request closed
const branchAt = (now: Date) =>
	`${SETTINGS_BRANCH_PREFIX}${now.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')}-${randomBytes(2).toString('hex')}`;

// What git prints, trimmed. It never asks for a password in the terminal, as the page may run it with nobody there.
async function git(cwd: string, args: readonly string[], env: Env): Promise<string> {
	const got = await run('git', args, cwd, { ...env, GIT_TERMINAL_PROMPT: '0' });
	if (got.missing) throw new GitFailure('git is not on the PATH.');
	if (!got.ok) throw new GitFailure(`git ${args[0] ?? ''} failed: ${firstLine(got.err)}`);
	return got.out.trim();
}

const baseOf = async (root: string, env: Env): Promise<string> =>
	(await defaultBranch(root, env)) ?? 'main';

const originRef = (branch: string) => `refs/remotes/origin/${branch}`;

// Fetches each branch to its ref of origin, by name, as a checkout cloned for one branch maps no other.
const fetchBranches = (root: string, branches: readonly string[], env: Env) =>
	git(
		root,
		['fetch', '-q', 'origin', ...branches.map((b) => `+refs/heads/${b}:${originRef(b)}`)],
		env
	);

function parsed(text: string | null): unknown {
	try {
		return text === null ? undefined : JSON.parse(text);
	} catch {
		return undefined;
	}
}

// The file as a commit holds it, null where git cannot give it
const fileAt = (root: string, commit: string, env: Env): Promise<string | null> =>
	git(root, ['show', `${commit}:${CONFIG_FILE}`], env).catch(() => null);

// A settings pull request's branch as origin has it now
interface BranchRead {
	readonly head: string;
	// whether every commit of its own is a save of the page's
	readonly ours: boolean;
	readonly text: string | null;
	// the file where the branch left the base branch, and on the base branch now, each undefined where it cannot be read
	readonly fork: unknown;
	readonly tip: unknown;
}

async function readBranch(
	root: string,
	base: string,
	branch: string,
	env: Env
): Promise<BranchRead> {
	await fetchBranches(root, [base, branch], env);
	const head = await git(root, ['rev-parse', originRef(branch)], env);
	const fork = await git(root, ['merge-base', originRef(base), head], env);
	const trailer = `%(trailers:key=${SETTINGS_TRAILER},valueonly,separator=%x2C)`;
	const commits = await git(root, ['log', `--format=%T ${trailer}`, `${fork}..${head}`], env);
	return {
		head,
		ours: commits.split('\n').every((line) => {
			const [tree = '', named] = line.split(' ');
			return tree !== '' && named === tree;
		}),
		text: await fileAt(root, head, env),
		fork: parsed(await fileAt(root, fork, env)),
		tip: parsed(await fileAt(root, originRef(base), env))
	};
}

// What merging the branch changes on the base branch: each key the branch gives another value than where it left the base, unless the base is known to have that value by now.
const changesOf = (fork: unknown, tip: unknown, file: unknown): PullChange[] =>
	REPO_KEYS.flatMap((key) => {
		const value = repoValueOf(file, key);
		const was = tip === undefined ? undefined : repoValueOf(tip, key);
		return isDeepStrictEqual(value, repoValueOf(fork, key)) || isDeepStrictEqual(value, was)
			? []
			: [{ key, was, value }];
	});

interface Edit {
	readonly key: RepoKey;
	readonly value: RepoValue;
	readonly path: readonly [string, ...string[]];
}

// Where each change goes. An object the pull request itself added goes whole once a save takes out all it holds and sets nothing else in it, as the base branch has none.
function editsOf(changes: readonly RepoChange[], file: unknown, fork: unknown): Edit[] {
	const edits = changes.map(({ key, value }) => ({ key, value, path: pathOf(file, key) }));
	return edits.map((edit) => {
		const [top] = edit.path;
		const object = memberOf(file, top);
		if (edit.value !== null || typeof object !== 'object' || object === null) return edit;
		if (memberOf(fork, top) !== undefined) return edit;
		const inside = edits.filter((e) => e.path[0] === top);
		const emptied =
			inside.every((e) => e.value === null) &&
			Object.keys(object).every((inner) => inside.some((e) => e.path[1] === inner));
		return emptied ? { ...edit, path: [top] as const } : edit;
	});
}

// Pushes the folder's commit to the branch, never forced; false when the branch holds a commit the push lacks, which leaves it as it was. Sorted by git's view of the two heads, not by what the push said, so it reads alike on every Code host.
async function pushOnto(
	host: SettingsHost,
	folder: string,
	branch: string,
	env: Env
): Promise<boolean> {
	try {
		await host.push(folder, branch);
		return true;
	} catch (fault) {
		const within = async (commit: string, of: string) =>
			(await run('git', ['merge-base', '--is-ancestor', commit, of], folder, env)).ok;
		const fetched = await fetchBranches(folder, [branch], env).then(
			() => true,
			() => false
		);
		if (!fetched) throw fault;
		if (await within('HEAD', originRef(branch))) return true;
		if (await within(originRef(branch), 'HEAD')) throw fault;
		return false;
	}
}

// A save that reached the Code host, with what the page remembers of it
interface Landed extends Omit<Saved, 'merged'> {
	readonly branch: string;
	readonly body: string;
	readonly changes: readonly PullChange[];
}

// Whatever happens, the worktree is gone after.
async function saveApart(o: RepoSaveOptions): Promise<Landed | NotSaved> {
	const { root, env, into } = o;
	const base = await baseOf(root, env);
	const read = into === null ? null : await readBranch(root, base, into.branch, env);
	if (into !== null && read?.ours === false) return { kind: 'theirs', pull: into.pull };
	const folder = join(worktreesFor(env.HOME ?? homedir(), root), SETTINGS_WORKTREE);
	const scratch = await openScratch(root, folder, base, env);
	try {
		if (read !== null) await git(folder, ['checkout', '-q', '--detach', read.head], env);
		return await saveIn(folder, base, read, o);
	} finally {
		await scratch.remove();
	}
}

async function saveIn(
	folder: string,
	base: string,
	read: BranchRead | null,
	{ host, changes: asked, now, env, into }: RepoSaveOptions
): Promise<Landed | NotSaved> {
	const on = into?.branch ?? base;
	const text = readInside(folder, CONFIG_FILE);
	if (text === null) return { kind: 'broken', base: on, why: `it has no ${CONFIG_FILE}` };
	const asIs = editConfigText(text, []);
	if ('faults' in asIs)
		return { kind: 'broken', base: on, why: asIs.faults.map((f) => f.text).join('; ') };
	const file: unknown = JSON.parse(text);
	const moved = asked.filter((c) => !isDeepStrictEqual(repoValueOf(file, c.key), c.was));
	if (moved.length > 0)
		return { kind: 'moved', base, keys: moved.map((c) => c.key), pull: into?.pull ?? null };
	const changes = REPO_KEYS.flatMap((key) =>
		asked.filter((c) => c.key === key && !isDeepStrictEqual(c.was, c.value))
	);
	const { fork, tip } = read ?? { fork: file, tip: file };
	const edits = editsOf(changes, file, fork);
	const edited = editConfigText(
		text,
		edits.map(({ path, value }): ConfigChange =>
			value === null ? { path, remove: true } : { path, value }
		)
	);
	if ('faults' in edited) return refused(edited.faults, edits);
	if (edited.text === text) return { kind: 'unchanged' };
	writeFileSync(join(folder, CONFIG_FILE), edited.text);
	await git(folder, ['--literal-pathspecs', 'add', '--', CONFIG_FILE], env);
	const tree = await git(folder, ['write-tree'], env);
	await commitScratch(
		folder,
		CONFIG_FILE,
		`${subjectOf(changes)}\n\nSaved from the Settings page of \`nightjar ui\`.\n\n${SETTINGS_TRAILER}: ${tree}`,
		env
	);
	const after: unknown = JSON.parse(edited.text);
	const listed = changesOf(fork, tip, after);
	const list = listOf(listed, base);
	const landed = { changes: listed, branch: into?.branch ?? branchAt(now()) };
	const ours = (pull: Pull): OurSettings => ({
		kind: 'ours',
		pull,
		file: after,
		base: tip,
		baseName: base,
		changes: listed
	});
	if (into !== null) {
		const { pull, branch } = into;
		if (!(await pushOnto(host, folder, branch, env))) return { kind: 'theirs', pull };
		const body = relisted(into.body, list);
		const added = { ...landed, kind: 'added' as const, open: ours(pull), body };
		try {
			await host.editBody(pull, body);
			return added;
		} catch (fault) {
			return { ...added, unlisted: why(fault) };
		}
	}
	const { branch } = landed;
	const body = bodyOf(list);
	await host.push(folder, branch);
	try {
		const pull = await host.createDraft({ title: PULL_TITLE, head: branch, base, body });
		return { ...landed, kind: 'opened', open: ours(pull), body };
	} catch (fault) {
		throw new Error(
			`${why(fault)}. The change is pushed on the branch ${branch}, with no pull request`,
			{ cause: fault }
		);
	}
}

// How long the page goes by the pull request it opened while the Code host's list, which may be some seconds old, does not have it yet
const JUST_OPENED_MS = 30_000;

// The settings pull requests this checkout still waits for, kept beside its worktrees so a restart of the page forgets none: the values each gives, and whether it was found merged.
export const SETTINGS_WAITING = '.settings-pulls.json';
const Waiting = z.array(
	z.object({
		id: z.int(),
		url: z.string(),
		values: z.record(z.string(), RepoValueSchema),
		merged: z.boolean()
	})
);
type Waiting = z.infer<typeof Waiting>;

const waitingFor = ({ id, url }: Pull, changes: readonly PullChange[]): Waiting[number] => ({
	id,
	url,
	values: Object.fromEntries(
		changes.map(({ key, value }) => [key, typeof value === 'object' && value ? [...value] : value])
	),
	merged: false
});

const pullOf = ({ id, url }: Pull): Pull => ({ id, url });

// The settings pull requests of one `nightjar ui`: which one is open, which merged and are not in the checkout yet, and one save at a time, as two would share the worktree.
export class SettingsPulls {
	private saving = false;
	private recent: (Listed & { readonly at: number }) | null = null;
	private looking: Promise<SettingsStand> | null = null;
	// the last save or look, which the next one waits for, as two fetches of one branch refuse each other
	private last: Promise<unknown> = Promise.resolve();

	// How they stood when last read, for a page drawn while the Code host does not answer
	seen: SettingsStand = { open: null, merged: [] };

	constructor(
		private readonly o: {
			readonly root: string;
			readonly env: Env;
			readonly host: () => Promise<SettingsHost>;
			readonly now: () => Date;
			// what the run going in this checkout started with, null with no run going or one that does not say; left out, no run is going
			readonly running?: () => RepoStart | null;
		}
	) {}

	private inTurn<T>(work: () => Promise<T>): Promise<T> {
		const turn = this.last.then(work);
		this.last = turn.catch(() => undefined);
		return turn;
	}

	// How the settings pull requests stand now, read once for all who ask meanwhile: the open one, the oldest should there be two, with its branch's file, and those merged that the checkout waits for. None on a Code host that cannot list them. A fault of the Code host is thrown.
	stand(): Promise<SettingsStand> {
		this.looking ??= this.inTurn(() => this.look()).finally(() => {
			this.looking = null;
		});
		return this.looking;
	}

	// Saves the changes as one commit on the open settings pull request's branch, else as a new draft pull request on the base branch. A fault of git or of the Code host is thrown as it says it.
	async save(changes: readonly RepoChange[]): Promise<RepoSave> {
		if (this.saving) return { kind: 'busy' };
		this.saving = true;
		try {
			return await this.inTurn(() => this.saveNow(changes));
		} finally {
			this.saving = false;
		}
	}

	private async listed(host: SettingsHost): Promise<Listed[]> {
		if (host.openPulls === undefined) return [];
		const listed: Listed[] = await host.openPulls(SETTINGS_BRANCH_PREFIX);
		const { recent } = this;
		return recent !== null &&
			this.o.now().getTime() - recent.at < JUST_OPENED_MS &&
			!listed.some((p) => p.pull.id === recent.pull.id)
			? [...listed, recent]
			: listed;
	}

	private async saveNow(changes: readonly RepoChange[]): Promise<RepoSave> {
		const { root, env, now } = this.o;
		const host = await this.o.host();
		let into: Listed | null = null;
		for (const found of await this.listed(host)) {
			// the list may be some seconds old, and a push to a branch whose pull request closed meanwhile would be lost
			if ((await host.openPull(found.branch)) !== null) {
				into = found;
				break;
			}
			// just opened, so it is closed again or not listed yet, and only a moment tells which
			if (found === this.recent) return { kind: 'busy' };
		}
		const saved = await saveApart({ root, env, host, changes, now, into });
		if (!('open' in saved)) return saved;
		const { kind, open, branch, body, unlisted } = saved;
		if (kind === 'opened') this.recent = { pull: open.pull, branch, body, at: now().getTime() };
		else if (this.recent?.pull.id === open.pull.id) this.recent = { ...this.recent, body };
		if (host.openPulls !== undefined && host.pullState !== undefined)
			this.keep(open.pull, saved.changes);
		const { merged } = this.seen;
		this.seen = { open, merged };
		return { kind, open, merged, ...(unlisted === undefined ? {} : { unlisted }) };
	}

	private async look(): Promise<SettingsStand> {
		const host = await this.o.host();
		const listed = await this.listed(host);
		const [first] = listed;
		const open = first === undefined ? null : await this.read(first, host);
		this.seen = { open, merged: await this.merged(host, new Set(listed.map((p) => p.pull.id))) };
		return this.seen;
	}

	private async read({ pull, branch }: Listed, host: SettingsHost): Promise<OpenSettings> {
		const { root, env } = this.o;
		try {
			const baseName = await baseOf(root, env);
			const read = await readBranch(root, baseName, branch, env);
			const file = parsed(read.text);
			const changes = file === undefined ? [] : changesOf(read.fork, read.tip, file);
			if (file !== undefined && host.pullState !== undefined) this.keep(pull, changes);
			if (!read.ours) return { kind: 'theirs', pull };
			const edit = editConfigText(read.text ?? '', []);
			return 'faults' in edit
				? { kind: 'unread', pull, why: edit.faults.map((f) => f.text).join('; ') }
				: { kind: 'ours', pull, file, base: read.tip, baseName, changes };
		} catch (fault) {
			return { kind: 'unread', pull, why: why(fault) };
		}
	}

	private get waitingPath(): string {
		const { root, env } = this.o;
		return join(worktreesFor(env.HOME ?? homedir(), root), SETTINGS_WAITING);
	}

	private waiting(): Waiting {
		try {
			return Waiting.parse(JSON.parse(readFileSync(this.waitingPath, 'utf8')));
		} catch {
			return [];
		}
	}

	private setWaiting(next: Waiting): void {
		if (isDeepStrictEqual(next, this.waiting())) return;
		const temp = `${this.waitingPath}.${String(process.pid)}.tmp`;
		try {
			mkdirSync(dirname(temp), { recursive: true });
			writeFileSync(temp, `${JSON.stringify(next, null, '\t')}\n`);
			renameSync(temp, this.waitingPath);
		} catch {
			// a full disk costs the reminder after the merge, and never the save or the page
		}
	}

	private keep(pull: Pull, changes: readonly PullChange[]): void {
		const others = this.waiting().filter((w) => w.id !== pull.id);
		this.setWaiting([...others, waitingFor(pull, changes)]);
	}

	// The settings pull requests that merged and are not in use here: the checkout's file lacks their values, or a run going started before it held them. One closed without merging, and one that is in use, is forgotten.
	private async merged(host: SettingsHost, open: ReadonlySet<number>): Promise<MergedSettings[]> {
		const next: Waiting = [];
		const pulled = new Set<number>();
		let asked: Promise<unknown> | undefined;
		const tip = () => (asked ??= this.tip());
		const mine = parsed(readInside(this.o.root, CONFIG_FILE));
		const run = this.o.running?.() ?? null;
		for (const w of this.waiting()) {
			let { merged } = w;
			if (!merged && !open.has(w.id)) {
				// a Code host that does not answer is asked again by the next look
				const state = await host.pullState?.(pullOf(w)).catch(() => null);
				if (state?.merged === false) continue;
				merged = state?.merged === true;
			}
			if (
				merged &&
				mine !== undefined &&
				(await this.holds((key) => repoValueOf(mine, key), w.values, tip))
			) {
				if (run === null || (await this.holds((key) => run[key] ?? null, w.values, tip))) continue;
				pulled.add(w.id);
			}
			next.push({ ...w, merged });
		}
		this.setWaiting(next);
		return next
			.filter((w) => w.merged)
			.map((w) => (pulled.has(w.id) ? { ...pullOf(w), pulled: true } : pullOf(w)));
	}

	// Whether `has` gives each key the pull request's value, or the one the base branch has now, as a later change there may have replaced it. The base branch is read only for a key that differs.
	private async holds(
		has: (key: RepoKey) => RepoValue,
		values: Waiting[number]['values'],
		tip: () => Promise<unknown>
	): Promise<boolean> {
		const off = REPO_KEYS.filter(
			(key) => Object.hasOwn(values, key) && !isDeepStrictEqual(has(key), values[key])
		);
		if (off.length === 0) return true;
		const base = await tip();
		return (
			base !== undefined && off.every((key) => isDeepStrictEqual(has(key), repoValueOf(base, key)))
		);
	}

	// The base branch's file as origin has it now; undefined when it cannot be read
	private async tip(): Promise<unknown> {
		const { root, env } = this.o;
		try {
			const base = await baseOf(root, env);
			await fetchBranches(root, [base], env);
			return parsed(await fileAt(root, originRef(base), env));
		} catch {
			return undefined;
		}
	}
}
