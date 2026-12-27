// What a ledger line says it ran under, so the Measures can list each change to the setup and compare the Builds before and after it.
import { createHash } from 'node:crypto';
import { posix } from 'node:path';
import { reviewRuleFiles } from './base-rules.js';
import { promptFileOf, type Config } from './config.js';
import { run, type Env } from './git.js';
import type { Fingerprint } from './spend.js';
import { packageVersion } from './version.js';
import type { WorkflowConfig } from './workflow.js';

// The Feature's Workflow, as the build loop holds it.
export interface ChosenWorkflow {
	readonly name: string;
	readonly workflow: WorkflowConfig;
}

// The fingerprint of the setup as it stands now, for a piece of work on `workflow`; it never throws.
export type Fingerprinter = (workflow?: ChosenWorkflow | null) => Promise<Fingerprint>;

export interface FingerprintSetup {
	// the main checkout
	readonly root: string;
	readonly env: Env;
	// the base branch, whose files are read as origin holds them
	readonly baseBranch: string;
	readonly config: Pick<
		Config,
		'model' | 'effort' | 'review' | 'preflight' | 'verifier' | 'rules' | 'plugins'
	>;
	// --model and --effort
	readonly flags?: { readonly model?: string | undefined; readonly effort?: string | undefined };
}

// The version this process runs, read once as it starts: an upgrade under a `--watch` run rewrites package.json, and the run goes on with the code it loaded.
const RUNNING = packageVersion();

// The name the skills' folders go by among the guidance.
const SKILLS = 'skills';

const hashOf = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 12);

// A repo-relative path as git names it; null for one that leads out of the repo, which git refuses.
function inRepo(path: string): string | null {
	const plain = posix.normalize(path).replace(/\/+$/, '');
	return plain === '.' || plain === '..' || plain.startsWith('../') || plain.startsWith('/')
		? null
		: plain;
}

// git's mode for a symbolic link, whose content is the path it points at.
const LINK = '120000';
// how many links are followed from one path, so two that point at each other end
const MOST_HOPS = 4;

interface Held {
	readonly mode: string;
	readonly id: string;
	readonly path: string;
}

// What the base branch holds at `path`: its own entry, or with a trailing slash and `-r` each file and link under the folder; null when git cannot read it. One path a call, as git lists a folder's files in its place when it is asked for one of them too.
async function listed(
	setup: FingerprintSetup,
	path: string,
	...options: '-r'[]
): Promise<Held[] | null> {
	const got = await run(
		'git',
		['ls-tree', '-z', ...options, `origin/${setup.baseBranch}`, '--', path],
		setup.root,
		setup.env
	);
	if (!got.ok) return null;
	return got.out.split('\0').flatMap((entry) => {
		const [meta = '', name] = entry.split('\t');
		const [mode, , id] = meta.split(' ');
		return name === undefined || mode === undefined || id === undefined
			? []
			: [{ mode, id, path: name }];
	});
}

// Where `link` points, as a path in the repo; undefined for one that leads out of it, null when git cannot read it.
async function linked(setup: FingerprintSetup, link: Held): Promise<string | null | undefined> {
	const got = await run('git', ['cat-file', 'blob', link.id], setup.root, setup.env);
	if (!got.ok) return null;
	if (got.out.startsWith('/')) return undefined;
	return inRepo(posix.join(posix.dirname(link.path), got.out)) ?? undefined;
}

// The id of what the base branch holds at `path`; undefined when it holds nothing there, null when git cannot read it.
async function idAt(
	setup: FingerprintSetup,
	path: string,
	hops = 0
): Promise<string | null | undefined> {
	const found = await listed(setup, path);
	if (found === null) return null;
	const [entry] = found;
	return entry === undefined ? undefined : idOf(setup, entry, hops);
}

// An entry's id, with each link followed: a folder's takes in what every link under it points at, as a skill is often a link into another folder.
async function idOf(setup: FingerprintSetup, entry: Held, hops: number): Promise<string | null> {
	if (hops >= MOST_HOPS) return entry.id;
	if (entry.mode === LINK) {
		const to = await linked(setup, entry);
		const id = to == null ? to : await idAt(setup, to, hops + 1);
		return id === undefined ? entry.id : id;
	}
	// a folder's mode; a file holds no links
	if (entry.mode !== '040000') return entry.id;
	const under = await listed(setup, `${entry.path}/`, '-r');
	if (under === null) return null;
	const links = under.filter((e) => e.mode === LINK);
	if (links.length === 0) return entry.id;
	const ids = await Promise.all(links.map((l) => idOf(setup, l, hops)));
	return ids.includes(null) ? null : hashOf([entry.id, ...ids].join('\n'));
}

// The id of each of `paths` that the base branch holds, by path; null when git cannot read it.
async function objectIds(
	setup: FingerprintSetup,
	paths: readonly string[]
): Promise<Map<string, string> | null> {
	const ids = new Map<string, string>();
	for (const path of paths) {
		const id = await idAt(setup, path);
		if (id === null) return null;
		if (id !== undefined) ids.set(path, id);
	}
	return ids;
}

// The model and effort factory.json gives a kind of Session of its own, by key; a flag wins over each.
function ownSettings({ config, flags }: FingerprintSetup): Record<string, string> {
	const own: Record<string, string> = {};
	for (const kind of ['review', 'preflight', 'verifier'] as const)
		for (const key of ['model', 'effort'] as const) {
			const value = config[kind]?.[key];
			if (value !== undefined && flags?.[key] === undefined) own[`${kind}.${key}`] = value;
		}
	return own;
}

// The Workflow's name, with a hash of what factory.json says of it and of each prompt file it names; undefined when git could not read those files, as a hash without them would read as a change.
function workflowOf(
	chosen: ChosenWorkflow,
	prompts: readonly string[],
	ids: ReadonlyMap<string, string> | null
): Fingerprint['workflow'] {
	if (ids === null && prompts.length > 0) return undefined;
	const files = prompts.map((p) => ids?.get(p) ?? '');
	return {
		name: chosen.name,
		hash: hashOf([JSON.stringify(chosen.workflow), ...files].join('\n'))
	};
}

export function fingerprinter(setup: FingerprintSetup): Fingerprinter {
	const { config, flags } = setup;
	const own = ownSettings(setup);
	const rules = reviewRuleFiles({
		...(config.review?.standards === undefined ? {} : { standards: config.review.standards }),
		...(config.rules === undefined ? {} : { rules: config.rules })
	}).flatMap((p) => inRepo(p) ?? []);
	const skills = ['.claude', ...(config.plugins ?? [])].flatMap(
		(p) => inRepo(posix.join(p, 'skills')) ?? []
	);
	return async (chosen) => {
		const prompts =
			chosen == null
				? []
				: [chosen.workflow.prompt, ...chosen.workflow.steps.map((s) => s.prompt)].flatMap(
						(p) => inRepo(promptFileOf(p ?? '') ?? '') ?? []
					);
		const ids = await objectIds(setup, [...new Set([...rules, ...skills, ...prompts])]);
		let guidance: Record<string, string> | undefined;
		if (ids !== null) {
			guidance = {};
			for (const path of rules) {
				const id = ids.get(path);
				if (id !== undefined) guidance[path] = id.slice(0, 12);
			}
			const held = [...new Set(skills)].sort().flatMap((p) => ids.get(p) ?? []);
			if (held.length > 0) guidance[SKILLS] = hashOf(held.join('\n'));
		}
		const workflow = chosen == null ? undefined : workflowOf(chosen, prompts, ids);
		return {
			model: flags?.model ?? config.model ?? 'default',
			effort: flags?.effort ?? config.effort ?? 'default',
			own,
			...(workflow === undefined ? {} : { workflow }),
			...(guidance === undefined ? {} : { guidance }),
			nightjar: RUNNING
		};
	};
}
