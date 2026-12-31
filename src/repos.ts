// The repos one run builds in (docs/adr/0022): its Home repo, the checkout it was started in, and each other repo of the Home repo's project that a Feature's `**Repo:**` line names, fetched into ~/.nightjar/repos/ and built under that repo's own committed factory.json.
import { appendFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { SiblingRepo } from './adapters.js';
import type { Deps, Setup } from './build.js';
import type { CodeHost, NightjarDraft } from './code-host.js';
import { CONFIG_FILE, ConfigError, loadConfig, loadRules, type Config } from './config.js';
import type { Unusable } from './hand-back.js';
import { firstLine, run, type Env } from './git.js';
import { SIGNALS } from './signals.js';
import { BRANCH_PREFIX } from './worktree.js';
import { ledgerPath, readEntries, record } from './ledger.js';
import { awayRepo, inProject, namesRepo, type RepoReach } from './repo-line.js';
import { cloneFolder, recordedRepos, recordRepo } from './repo-record.js';
import { why } from './say.js';
import type { SpendStore } from './spend.js';
import type { Tracker } from './tracker.js';
import { defaultBranch } from './worktree.js';

// What a repo's work is made of: its checkout, its own factory.json and its Code host.
export interface RepoParts {
	readonly root: string;
	readonly config: Config;
	readonly codeHost: CodeHost;
	// what the ledger names the repo by
	readonly repo: string;
	readonly baseBranch: string;
	readonly rules: string | null;
	// the Workflows that cannot run in this repo, by name, with the reason
	readonly workflowProblems: Readonly<Record<string, string>>;
	// the run's Tracker as a build here names its items, where that differs from the Home repo's (SiblingRepo.tracker); left out, the run's own
	readonly tracker?: Tracker;
}

// The work of one repo: its Setup and the Deps a build there runs on.
export interface RepoWork extends RepoParts {
	// the repo in full, as a `**Repo:**` line names it
	readonly name: string;
	readonly setup: Setup;
	readonly deps: Deps;
}

export interface RunReposOptions {
	readonly home: RepoParts & { readonly name: string };
	// the person's home folder, which holds ~/.nightjar/
	readonly homeDir: string;
	// git's environment
	readonly env: Env;
	// another repo of the Home repo's project; left out, the run builds in its Home repo alone
	readonly sibling?: (repo: string) => SiblingRepo;
	// GitHub with `tracker.reach` "owner" (docs/adr/0026): the other repos are those of the Home repo's owner, and a Feature builds in the repo it lives in unless its `**Repo:**` line names another
	readonly owner?: boolean;
	// a repo's Setup and Deps, the run's own with the repo's parts in them
	readonly make: (parts: RepoParts) => Pick<RepoWork, 'setup' | 'deps'>;
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

const ownerOf = (repo: string) => repo.split('/')[0] ?? repo;

// A `trusted` list as it is read: without regard to case or order, and left out apart from any list, even an empty one.
const loginsOf = (trusted: readonly string[] | undefined) =>
	trusted === undefined ? null : [...new Set(trusted.map((t) => t.toLowerCase()))].sort();

const listed = (trusted: readonly string[] | undefined) =>
	trusted === undefined ? 'no `trusted`' : `\`trusted\` ${JSON.stringify(trusted)}`;

// Why a repo's own factory.json cannot be built under the Home repo's: the run takes its Tracker, featureType, trusted logins and Signal names from the Home repo, and the repo's Code host must be the repo itself. Its codeHost.trustedChecks is its own, so it may differ. Null when they agree.
export function disagreement(home: Config, own: Config, name: string): string | null {
	const theirs = `the Home repo's names`;
	const ht = home.tracker;
	const ot = own.tracker;
	if (ot.type !== ht.type) {
		return `its factory.json names the Tracker \`${ot.type}\`, and ${theirs} \`${ht.type}\``;
	}
	if (ot.type === 'azure-devops' && ht.type === 'azure-devops') {
		if (!same(ot.organization, ht.organization)) {
			return `its factory.json names the organization \`${ot.organization}\`, and ${theirs} \`${ht.organization}\``;
		}
		if (!same(ot.project, ht.project)) {
			return `its factory.json names the project \`${ot.project}\`, and ${theirs} \`${ht.project}\``;
		}
		// Azure DevOps keeps a work item type's name without regard to case, as the Tracker reads it
		if (!same(ot.featureType, ht.featureType)) {
			return `its factory.json names the featureType \`${ot.featureType}\`, and ${theirs} \`${ht.featureType}\``;
		}
	}
	// on GitHub the repo's tracker.repo and tracker.reach are its own (docs/adr/0026): only its owner must be the run's, the owner of `name`
	if (ot.type === 'github' && ot.repo !== undefined && !same(ownerOf(ot.repo), ownerOf(name))) {
		return `its factory.json's tracker.repo names the owner \`${ownerOf(ot.repo)}\`, and the run builds in the repos of \`${ownerOf(name)}\``;
	}
	if (JSON.stringify(loginsOf(own.trusted)) !== JSON.stringify(loginsOf(home.trusted))) {
		return `its factory.json has ${listed(own.trusted)}, and the Home repo's has ${listed(home.trusted)}`;
	}
	for (const signal of SIGNALS) {
		const named = home.signals[signal];
		const mine = own.signals[signal];
		if (mine !== named) {
			return `its factory.json names the ${signal} Signal \`${mine}\`, and ${theirs} \`${named}\``;
		}
	}
	if ((own.branchPrefix ?? BRANCH_PREFIX) !== (home.branchPrefix ?? BRANCH_PREFIX)) {
		return `its factory.json names the branchPrefix \`${own.branchPrefix ?? BRANCH_PREFIX}\`, and ${theirs} \`${home.branchPrefix ?? BRANCH_PREFIX}\``;
	}
	const host = own.codeHost;
	if (ht.type === 'github') {
		if (host.type !== 'github')
			return `its factory.json's codeHost is \`${host.type}\`, not GitHub`;
		// left out, the codeHost is the repo's own origin, which is this repo
		if (host.repo !== undefined && !same(host.repo, name)) {
			return `its factory.json's codeHost names \`${host.repo}\`, not this repo`;
		}
		return null;
	}
	if (host.type !== 'azure-devops') {
		return `its factory.json's codeHost is \`${host.type}\`, not Azure Repos`;
	}
	const hostName = `${host.organization}/${host.project}/${host.repo}`;
	if (!same(hostName, name)) {
		return `its factory.json's codeHost names \`${hostName}\`, not this repo`;
	}
	return null;
}

export class RunRepos {
	readonly home: RepoWork;
	// the other repos' work, by their full name, each made once its repo is fetched
	private readonly works = new Map<string, Promise<RepoWork>>();
	// each other repo's name alone as the Code host spells it, by that name in lower case
	private readonly spellings = new Map<string, string>();

	constructor(private readonly o: RunReposOptions) {
		this.home = { ...o.home, ...o.make(o.home) };
	}

	// Which repos the run reaches: the Home repo, and the others of its project or owner where the Code host reaches them.
	readonly reach = (): RepoReach => ({
		own: this.o.home.name,
		others: this.o.sibling !== undefined,
		...(this.o.owner === true ? { owner: true } : {})
	});

	// The work of the repo a Feature with this body builds in: the Home repo's, or another repo's, fetched afresh. With `livesIn`, the repo the Feature lives in, a Feature with no `**Repo:**` line builds there (docs/adr/0026). A repo the Code host does not have, or whose factory.json is missing, cannot be read or disagrees with the Home repo's gives the Home repo's work with the reason as its refusal. A fault in git is thrown.
	async forFeature(body: string, livesIn: string | null = null): Promise<RepoWork> {
		const away = awayRepo(body, livesIn, this.reach());
		return away === null ? this.home : this.open(away, true);
	}

	// The repos the run builds in that it can read now, the Home repo first: each other repo of the Home repo's project that is recorded and fetched already, as last fetched; one that cannot be built is left out.
	async known(): Promise<RepoWork[]> {
		const found = [this.home];
		if (this.o.sibling === undefined) return found;
		const own = this.o.home.name;
		for (const { name } of recordedRepos(this.o.homeDir)) {
			const full = inProject(name, own);
			if (full === null || namesRepo(full, own)) continue;
			if (!existsSync(join(cloneFolder(this.o.homeDir, full), '.git'))) continue;
			try {
				const work = await this.open(full, false);
				if (work.setup.refused === undefined && !found.includes(work)) found.push(work);
			} catch {
				// a repo that cannot be read now is looked at again on the next pass
			}
		}
		return found;
	}

	// The work of the other repo `full`, fetched first when `fetch` holds or it was never fetched. One repo is fetched once at a time.
	private open(full: string, fetch: boolean): Promise<RepoWork> {
		const key = full.toLowerCase();
		const before = this.works.get(key);
		if (before !== undefined && !fetch) return before;
		const next = (before ?? Promise.resolve(null)).catch(() => null).then(() => this.fetched(full));
		this.works.set(key, next);
		return next;
	}

	// The repo's name alone as the Code host spells it, read once per repo for the run; null when its project has no such repo, which is read again the next time, as the repo may be made meanwhile.
	private async spelling(typed: string): Promise<string | null> {
		const key = typed.toLowerCase();
		const known = this.spellings.get(key);
		if (known !== undefined) return known;
		const sibling = this.o.sibling;
		if (sibling === undefined) throw new Error(`this run builds in ${this.o.home.name} alone`);
		const spelled = await sibling(typed).spelled();
		if (spelled !== null) this.spellings.set(key, spelled);
		return spelled;
	}

	private async fetched(full: string): Promise<RepoWork> {
		const sibling = this.o.sibling;
		if (sibling === undefined) throw new Error(`this run builds in ${this.o.home.name} alone`);
		const refused = (why: string, unusable: Unusable): RepoWork => ({
			...this.home,
			setup: { ...this.home.setup, refused: { why, unusable } }
		});
		const typed = full.split('/').at(-1) ?? full;
		// the Code host's own spelling names the clone, the record and the ledger's lines, so two lines that differ in case name one repo
		const spelled = await this.spelling(typed);
		if (spelled === null) {
			const project = full.split('/').slice(0, -1).join('/');
			const unseen: Unusable = { kind: 'unseenRepo', named: full };
			if (this.home.config.codeHost.type === 'github') {
				return refused(
					`its \`**Repo:**\` line names \`${full}\`, and GitHub has no repo \`${typed}\` of \`${project}\` that gh's login can see; name a repo of that owner`,
					unseen
				);
			}
			return refused(
				`its \`**Repo:**\` line names \`${full}\`, and Azure Repos has no repo \`${typed}\` in \`${project}\`; name a repo of that project`,
				unseen
			);
		}
		const repo = sibling(spelled);
		const root = cloneFolder(this.o.homeDir, repo.repoName);
		await this.fetch(repo, root);
		if (!existsSync(join(root, CONFIG_FILE))) {
			return refused(
				`its repo \`${repo.repoName}\` has no committed ${CONFIG_FILE}, which says how a build there is checked and set up; commit one to that repo (\`nightjar init\` in a clone of it writes one)`,
				{ kind: 'repoWithoutConfig', repo: repo.repoName }
			);
		}
		let config: Config;
		let rules: string | null;
		try {
			config = loadConfig(root);
			rules = loadRules(root, config);
		} catch (fault) {
			if (!(fault instanceof ConfigError)) throw fault;
			return refused(
				`the ${CONFIG_FILE} of its repo \`${repo.repoName}\` cannot be used: ${why(fault)}`,
				{ kind: 'repoConfig', repo: repo.repoName, said: why(fault) }
			);
		}
		const differs = disagreement(this.o.home.config, config, repo.repoName);
		if (differs !== null) {
			return refused(
				`its repo \`${repo.repoName}\` does not agree with the Home repo \`${this.o.home.name}\`: ${differs}. A run takes its Tracker, featureType, trusted logins and Signal names from its Home repo, so every repo it builds in must name the same`,
				{ kind: 'repoDiffers', repo: repo.repoName, home: this.o.home.name, said: differs }
			);
		}
		recordRepo(this.o.homeDir, { name: repo.repoName, root });
		const parts: RepoParts = {
			root,
			config,
			// the checks it trusts are the repo's own, as its factory.json names them
			codeHost: repo.codeHost(config),
			repo: repo.repo,
			baseBranch: (await defaultBranch(root, this.o.env)) ?? 'main',
			rules,
			workflowProblems: {},
			...(repo.tracker === undefined ? {} : { tracker: repo.tracker })
		};
		return { ...parts, name: repo.repoName, ...this.o.make(parts) };
	}

	// Clones the repo into `root` the first time, then brings its default branch up to the Code host's, so its committed factory.json is the one read.
	private async fetch(repo: SiblingRepo, root: string): Promise<void> {
		const git = async (args: readonly string[], cwd: string) => {
			const got = await run('git', args, cwd, this.o.env);
			if (got.missing) throw new Error('git is not on the PATH.');
			if (!got.ok) {
				throw new Error(
					`git could not fetch the repo ${repo.repoName}: ${firstLine(got.err) || firstLine(got.out)}`
				);
			}
		};
		if (!existsSync(join(root, '.git'))) {
			mkdirSync(dirname(root), { recursive: true });
			await git(['clone', '-q', await repo.remote(), root], dirname(root));
			// the run's own files sit in the clone, as they do in the Home repo's checkout
			appendFileSync(join(root, '.git', 'info', 'exclude'), '\n.factory/\n');
			return;
		}
		const base = (await defaultBranch(root, this.o.env)) ?? 'main';
		await git(['fetch', '-q', 'origin', base], root);
		await git(['checkout', '-q', '-f', '-B', base, `origin/${base}`], root);
	}
}

// A pass over Nightjar's drafts in every repo the run builds in: each repo's own pass, as that repo's factory.json sets it, lists its drafts, `owner` gives back the pass of the repo a listed draft is in, to fix or publish it there, and `repo` gives back that repo's work.
export function acrossRepos<P extends { readonly drafts: () => Promise<NightjarDraft[]> }>(
	repos: Pick<RunRepos, 'known'>,
	passOf: (work: RepoWork) => P | null,
	// which of a pass's drafts it lists; all of them when left out
	keep: (pass: P, draft: NightjarDraft) => boolean = () => true
): {
	readonly drafts: () => Promise<NightjarDraft[]>;
	readonly owner: (draft: NightjarDraft) => P;
	readonly repo: (draft: NightjarDraft) => RepoWork;
} {
	const owners = new WeakMap<NightjarDraft, { readonly pass: P; readonly work: RepoWork }>();
	const ownerOf = (draft: NightjarDraft) => {
		const owner = owners.get(draft);
		if (owner === undefined) throw new Error(`no repo of this run lists ${draft.pull.url}`);
		return owner;
	};
	return {
		drafts: async () => {
			const all: NightjarDraft[] = [];
			for (const work of await repos.known()) {
				const pass = passOf(work);
				if (pass === null) continue;
				for (const draft of await pass.drafts()) {
					if (!keep(pass, draft)) continue;
					owners.set(draft, { pass, work });
					all.push(draft);
				}
			}
			return all;
		},
		owner: (draft) => ownerOf(draft).pass,
		repo: (draft) => ownerOf(draft).work
	};
}

// The ledgers of every repo a run builds in, as one store, so one dailyUsd holds across them: a Session's line goes to its own repo's ledger, by the repo the line names (`roots`, the Home repo's where none matches), and the day's spend is read from all of them, the repos recorded under `homeDir` too.
export function runLedgers(o: {
	readonly homeRoot: string;
	readonly homeDir: string;
	readonly roots: ReadonlyMap<string, string>;
}): SpendStore {
	const all = () => [
		...new Set([o.homeRoot, ...o.roots.values(), ...recordedRepos(o.homeDir).map((r) => r.root)])
	];
	return {
		append: (entry) => record(ledgerPath(o.roots.get(entry.repo) ?? o.homeRoot), entry),
		read: () =>
			all()
				.flatMap((root) => readEntries(ledgerPath(root)))
				.sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
	};
}
