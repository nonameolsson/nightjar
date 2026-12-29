// Builds the Tracker and Code host factory.json names, paired so each Ticket reference is one the Code host can place.
import { codeHostFromModule, trackerFromModule, type AdapterContext } from './adapter-module.js';
import {
	AzureBoardsTracker,
	AzureReposCodeHost,
	azRunner,
	azureDevOpsSignIn,
	fetchRequest,
	openAzureDevOps,
	siblingRemote,
	type AzureDevOpsApi,
	type AzureDevOpsRequest,
	type AzureDevOpsSignIn,
	type ReferencesAs
} from './azure-devops/index.js';
import type { AlertmanagerFetch } from './alertmanager.js';
import type { CodeHost } from './code-host.js';
import { CONFIG_FILE, ConfigError, DEFAULT_REACH, type Config } from './config.js';
import { run, type Env } from './git.js';
import {
	GitHubApi,
	ghFix,
	ghRunner,
	repoFromRemote,
	siblingRemote as gitHubSiblingRemote,
	type GhRunner
} from './github/api.js';
import { appGh, AppTokens, tokenFor, type AppRequest } from './github/app-token.js';
import {
	appSetting,
	loadPersonConfig,
	personConfigPath,
	type AppSetting
} from './person-config.js';
import { conditionalGh } from './github/conditional.js';
import { GitHubCodeHost } from './github/code-host.js';
import { createSignalLabels } from './github/labels.js';
import {
	auditSignalLabels,
	committedFile,
	type LabelAudit as SignalAudit
} from './github/owner-labels.js';
import { requiresSignedCommits } from './github/signed-commits.js';
import { sweepRepoFaults } from './github/sweep-repos.js';
import { GitHubTracker } from './github/tracker.js';
import { oneRepo, type RepoReach } from './repo-line.js';
import type { SignalNames } from './signals.js';
import { branchPrefixesOf } from './worktree.js';
import {
	canCreate,
	canSweep,
	FEATURE_WRITER_METHODS,
	type FeatureWriter,
	type ItemId,
	type SweepMaker,
	type TicketReference,
	type Tracker
} from './tracker.js';

// The names a repo's Signals and Nightjar mark are made under.
export interface SignalSetup {
	readonly signals: SignalNames;
	readonly mark: string;
}

export interface Adapters {
	readonly tracker: Tracker;
	readonly codeHost: CodeHost;
	// what the ledger names the repo by
	readonly repo: string;
	// the repo as a Feature's `**Repo:**` line names it (`owner/name`, `organization/project/repo`); null for a Code host module, which names none
	readonly repoName: string | null;
	// how the preflight line names the Tracker it reached, as `person`, and the Code host
	readonly checked: (person: string) => string;
	// a failed `tracker.me` said with how to fix it on this Tracker
	readonly trackerFix: Fix;
	// reaches the Code host, so a run that cannot push stops before it builds anything
	readonly reachCodeHost: () => Promise<void>;
	// a failed `reachCodeHost` said with how to fix it on this Code host
	readonly codeHostFix: Fix;
	// makes the Tracker show the Signals (labels on GitHub), and says what it did; a label that exists is left as it is. Only `nightjar init` calls it, never a run. `like` names the Signals where they are not the repo's own factory.json's (docs/adr/0026)
	readonly prepareSignals: (like?: SignalSetup) => Promise<readonly string[]>;
	// the text of a file on the default branch of a repo of the Tracker's service, as committed, null where there is none; left out for a Tracker that keeps no files (GitHub has it)
	readonly committedFile?: (repo: string, path: string) => Promise<string | null>;
	// with `tracker.reach` "owner" (docs/adr/0026), the repos of the owner with a committed factory.json and the Signals each cannot show yet, for `doctor`; it makes none
	readonly auditSignals?: () => Promise<SignalAudit>;
	// the Tracker as one that makes Features and Tickets, or why it cannot
	readonly writer: (Tracker & FeatureWriter) | string;
	// reads the repo's issue statuses and throws what it lacks, for `doctor` when `issueStatus` is on; left out for a Tracker whose status Nightjar cannot check; resolves to the line `doctor` says when it has them
	readonly checkIssueStatuses?: () => Promise<string>;
	// the Tracker as one that also reads a Sweep and makes a Feature under it (docs/adr/0023), or why it cannot
	readonly sweeper: (Tracker & FeatureWriter & SweepMaker) | string;
	// another repo of the Code host's project, by its name alone, which a run builds in beside its Home repo (docs/adr/0022); left out where the Code host reaches no other repo: Azure Repos does, and GitHub with `tracker.reach` "owner" (docs/adr/0026)
	readonly sibling?: (repo: string) => SiblingRepo;
	// the GitHub owner whose repos one run is for, where the Home repo's `tracker.reach` is "owner" (docs/adr/0026); left out otherwise
	readonly ownerReach?: string;
	// the repo an item lives in, in full, where the Tracker reads the items of many repos (GitHub with `tracker.reach` "owner"); left out otherwise
	readonly livesIn?: (id: ItemId) => string;
	// what `nightjar sweep` checks before it makes anything, where the Tracker makes each Feature in its own repo (GitHub with `tracker.reach` "owner", docs/adr/0026); left out otherwise
	readonly sweepChecks?: SweepChecks;
	// the Nightjar App every GitHub call goes through (docs/adr/0051), for doctor to check; left out without one, or where no Adapter is GitHub's
	readonly app?: AppReach;
	// whether the Code host's rules require signed commits on a branch, for `doctor`; left out where the Adapter cannot read them: only GitHub's can
	readonly requiresSignedCommits?: (branch: string) => Promise<boolean>;
}

// A run's Nightjar App: its setting, its tokens, and the GitHub repos the run reaches through it, each needing the App installed.
export interface AppReach {
	readonly setting: AppSetting;
	readonly tokens: AppTokens;
	readonly repos: readonly string[];
}

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

// Why a Nightjar App with no `assignee` builds for nobody: its bot, `login`, is no person, and GitHub assigns no issue to it (docs/adr/0051).
export function noAssigneeText(login: string, env: Env): string {
	return `Nightjar acts on GitHub as ${login}, which is no person, so it cannot tell whose Features to build: set "assignee" in ${personConfigPath(env)} to your GitHub login.`;
}

// The person whose Features a run, `nightjar ui` or a Sweep's Go is for: config.json's assignee, else the login the Tracker acts as. A Tracker that acts as the Nightjar App's bot has no person to read, so the assignee alone, and none is a ConfigError; a Tracker that is not GitHub's still acts as its person beside a GitHub Code host's App.
export async function personOf(
	adapters: Pick<Adapters, 'tracker' | 'app'>,
	env: Env
): Promise<string> {
	const { assignee } = loadPersonConfig(env);
	if (assignee !== undefined) return assignee;
	const me = await adapters.tracker.me();
	if (adapters.app !== undefined && sameName(me, await adapters.app.tokens.login()))
		throw new ConfigError(noAssigneeText(me, env));
	return me;
}

// The repos a run in this checkout builds in (docs/adr/0022), as `nightjar doctor` and `nightjar ui` read them to tell which Features it skips; null when the Code host names no repo.
export function reachOf(
	adapters: Pick<Adapters, 'repoName' | 'sibling' | 'ownerReach'>
): RepoReach | null {
	const own = adapters.repoName;
	if (own === null) return null;
	if (adapters.sibling === undefined) return oneRepo(own);
	return { own, others: true, ...(adapters.ownerReach === undefined ? {} : { owner: true }) };
}

// The checks a Sweep must pass before any of its Features is made.
export interface SweepChecks {
	// one line for each listed repo that cannot have its Feature yet, naming it and why; empty when every one can
	readonly repoFaults: (repos: readonly string[]) => Promise<readonly string[]>;
	// the most sub-issues the Tracker holds under one item, the Sweep's Tickets and Features together
	readonly subIssuesMax: number;
}

// GitHub holds at most 100 sub-issues under one issue.
const GITHUB_SUB_ISSUES_MAX = 100;

// Another repo of the Home repo's project on its Code host.
export interface SiblingRepo {
	// the repo's Code host, trusting the checks the repo's own factory.json `own` names in codeHost.trustedChecks; left out, the Code host's default ones
	readonly codeHost: (own?: Config) => CodeHost;
	// what the ledger names the repo by
	readonly repo: string;
	// the repo as a Feature's `**Repo:**` line names it in full
	readonly repoName: string;
	// where git fetches the repo from, for a run that has not fetched it yet
	readonly remote: () => Promise<string>;
	// the run's Tracker as a build in this repo names its items, where that differs from the Home repo's: on GitHub an issue of the Home repo is `owner/name#N` here, and one of this repo `#N`
	readonly tracker?: Tracker;
	// the repo's name alone as the Code host spells it, which may differ in case from the name asked for; null when the project has no repo by that name
	readonly spelled: () => Promise<string | null>;
}

// How a check's failure is said with its fix; one whose message says it already is kept as it is.
export type Fix = (message: string) => string;

const asSaid: Fix = (message) => message;

const WRITER_LIST = `${FEATURE_WRITER_METHODS.slice(0, -1).join(', ')} and ${FEATURE_WRITER_METHODS.at(-1) ?? ''}`;

// The Tracker with its references rewritten for the Code host; every other call goes to it as it is.
function referencing(tracker: Tracker, fit: (r: TicketReference) => TicketReference): Tracker {
	const waitingOn = tracker.waitingOn?.bind(tracker);
	const featuresFrom = tracker.featuresFrom?.bind(tracker);
	const assign = tracker.assign?.bind(tracker);
	const trusts = tracker.trusts?.bind(tracker);
	const ticketCounts = tracker.ticketCounts?.bind(tracker);
	const shelf = tracker.shelf?.bind(tracker);
	const statusNote = tracker.statusNote?.bind(tracker);
	const closeFeature = tracker.closeFeature?.bind(tracker);
	const rewriteFeature = tracker.rewriteFeature?.bind(tracker);
	const account = tracker.account?.bind(tracker);
	const referenced = tracker.referenced?.bind(tracker);
	const explorations = tracker.explorations?.bind(tracker);
	const addMark = tracker.addMark?.bind(tracker);
	const mirrorStanding = tracker.mirrorStanding?.bind(tracker);
	const carryingGo = tracker.carryingGo?.bind(tracker);
	const goGivenBy = tracker.goGivenBy?.bind(tracker);
	const openItems = tracker.openItems?.bind(tracker);
	const closeItem = tracker.closeItem?.bind(tracker);
	return {
		me: () => tracker.me(),
		assignedFeatures: (person) => tracker.assignedFeatures(person),
		feature: (id) => tracker.feature(id),
		standing: (id) => tracker.standing(id),
		tickets: (featureId) => tracker.tickets(featureId),
		comments: (id) => tracker.comments(id),
		addSignal: (id, signal) => tracker.addSignal(id, signal),
		removeSignal: (id, signal) => tracker.removeSignal(id, signal),
		comment: (id, body) => tracker.comment(id, body),
		reference: (id) => fit(tracker.reference(id)),
		// optional, so only a Tracker that has it passes it on
		...(waitingOn === undefined ? {} : { waitingOn }),
		...(featuresFrom === undefined ? {} : { featuresFrom }),
		...(assign === undefined ? {} : { assign }),
		...(trusts === undefined ? {} : { trusts }),
		...(ticketCounts === undefined ? {} : { ticketCounts }),
		...(shelf === undefined ? {} : { shelf }),
		...(statusNote === undefined ? {} : { statusNote }),
		...(closeFeature === undefined ? {} : { closeFeature }),
		...(rewriteFeature === undefined ? {} : { rewriteFeature }),
		...(account === undefined ? {} : { account }),
		...(referenced === undefined ? {} : { referenced }),
		...(explorations === undefined ? {} : { explorations }),
		...(addMark === undefined ? {} : { addMark }),
		...(mirrorStanding === undefined ? {} : { mirrorStanding }),
		...(carryingGo === undefined ? {} : { carryingGo }),
		...(goGivenBy === undefined ? {} : { goGivenBy }),
		...(openItems === undefined ? {} : { openItems }),
		...(closeItem === undefined ? {} : { closeItem }),
		...(tracker.loneIssues === undefined ? {} : { loneIssues: tracker.loneIssues }),
		...(tracker.owner === undefined ? {} : { owner: tracker.owner })
	};
}

// What building the adapters needs from this machine, shared by every kind.
interface Machine {
	readonly config: Config;
	readonly context: Omit<AdapterContext, 'options'>;
	// the gh every call about GitHub repo `repo` runs through: as the Nightjar App, with that repo's token, when one is set up
	readonly ghFor: (repo: string) => GhRunner;
	// the Nightjar App's bot login, for the GitHub Adapters to read in place of `user`; undefined without an App
	readonly actingLogin: () => (() => Promise<string>) | undefined;
	// the person the Nightjar App acts for, config.json's assignee, whose own Status notes from before the App are still the Features' (docs/adr/0051); undefined without an App, or with no assignee, which doctor refuses
	readonly owner: () => string | undefined;
	// the Nightjar App's token for GitHub repo `repo`, which the push carries as a header; undefined without an App, when git pushes with its own credentials
	readonly pushToken: (repo: string) => (() => Promise<string>) | undefined;
	// how a failed gh call is said with its fix: with an App, not with `gh auth login`
	readonly ghFix: () => Fix;
	// Seams.listShareMs
	readonly listShareMs: number | undefined;
	readonly env: Env;
	readonly fromOrigin: (field: string) => Promise<string>;
	// origin's URL, or null when the checkout has no origin
	readonly origin: () => Promise<string | null>;
	readonly azureDevOps: (organization: string) => AzureDevOpsApi;
}

interface TrackerBundle {
	readonly tracker: Tracker;
	readonly checked: (person: string) => string;
	readonly fix: Fix;
	readonly prepareSignals: (like?: SignalSetup) => Promise<readonly string[]>;
	// set for GitHub: reads a committed file of a repo
	readonly committedFile?: (repo: string, path: string) => Promise<string | null>;
	// set for GitHub with `reach: "owner"`: the owner's repos and the Signals each cannot show yet
	readonly auditSignals?: () => Promise<SignalAudit>;
	// why this Tracker makes no Features though it may have the methods; null when it may
	readonly cannotCreate: string | null;
	// why this Tracker reads no Sweeps though it may have the methods; null when it may
	readonly cannotSweep: string | null;
	// reads the repo's issue statuses and throws what it lacks; set for GitHub, whose `mirrorStanding` writes them; resolves to what `doctor` says when it has them
	readonly checkIssueStatuses?: () => Promise<string>;
	// set for Azure DevOps Boards, whose work items Azure Repos of the same organization links
	readonly organization?: string;
	// the link to an item's page, for a Code host that cannot read the Tracker's own reference
	readonly page?: (id: string) => string;
	// set for GitHub with `reach: "owner"`: the owner of the Tracker's repo
	readonly ownerReach?: string;
	// set for GitHub with `reach: "owner"`: the repo an issue lives in
	readonly livesIn?: (id: ItemId) => string;
	// set for GitHub: the repo whose issues `#N` names
	readonly issuesRepo?: string;
	// set for GitHub with `reach: "owner"`: what `nightjar sweep` checks first
	readonly sweepChecks?: SweepChecks;
}

type TrackerSpec<K extends TrackerKind> = Extract<Config['tracker'], { type: K }>;
type TrackerKind = Config['tracker']['type'];

const TRACKERS: {
	readonly [K in TrackerKind]: (spec: TrackerSpec<K>, m: Machine) => Promise<TrackerBundle>;
} = {
	module: async (spec, m) => {
		const tracker = await trackerFromModule(spec, m.context);
		return {
			tracker,
			checked: (person) => `${spec.path} as ${person}`,
			fix: asSaid,
			prepareSignals: () =>
				Promise.resolve([
					`${spec.path} shows Signals its own way: Nightjar creates nothing for it.`
				]),
			cannotCreate: canCreate(tracker)
				? null
				: `${CONFIG_FILE}: tracker: ${spec.path} makes no Features; its Tracker needs ${WRITER_LIST}`,
			cannotSweep: canSweep(tracker)
				? null
				: `${CONFIG_FILE}: tracker: ${spec.path} reads no Sweeps; its Tracker needs sweep and createFeatureUnder`
		};
	},
	'azure-devops': (spec, m) => {
		const { organization, project } = spec;
		const api = m.azureDevOps(organization);
		const items = `https://dev.azure.com/${encodeURIComponent(organization)}/${encodeURIComponent(project)}/_workitems/edit/`;
		return Promise.resolve({
			tracker: new AzureBoardsTracker(api, spec, m.config.signals, m.config.trusted, m.config.mark),
			checked: (person) => `Azure DevOps as ${person} on ${organization}/${project}`,
			// the sign-in's own refusal names `az login` and the token
			fix: asSaid,
			prepareSignals: () =>
				Promise.resolve([
					'Azure DevOps shows Signals as tags, which appear on first use: there is nothing to create.'
				]),
			cannotCreate:
				spec.ticketType === undefined
					? `${CONFIG_FILE}: tracker.ticketType: name the work item type each Ticket is made as, such as User Story`
					: null,
			cannotSweep: null,
			organization,
			page: (id) => `[work item ${id}](${items}${id})`
		});
	},
	github: async (spec, m) => {
		const named = spec.repo ?? (await m.fromOrigin('tracker.repo'));
		const reach = spec.reach ?? DEFAULT_REACH;
		const gh = m.ghFor(named);
		const acting = m.actingLogin();
		const tracker = new GitHubTracker(
			named,
			gh,
			m.config.signals,
			m.config.trusted,
			m.config.mark,
			acting,
			m.owner(),
			reach
		);
		return {
			tracker,
			issuesRepo: named,
			checkIssueStatuses: async () => {
				await tracker.issueStatuses();
				return `${named} has the issue statuses Todo, In progress and In review`;
			},
			checked: (person) =>
				acting === undefined
					? `gh as ${person} on ${named}`
					: `the Nightjar App as ${person} on ${named}`,
			fix: m.ghFix(),
			prepareSignals: (like) =>
				createSignalLabels(
					gh,
					named,
					like?.signals ?? m.config.signals,
					like?.mark ?? m.config.mark
				),
			committedFile: (repo, path) => committedFile(gh, repo, path),
			cannotCreate: null,
			// a Sweep's Features are made in the repos it lists, which only a run for the owner reaches (docs/adr/0026)
			cannotSweep:
				reach === 'owner'
					? null
					: `${CONFIG_FILE}: tracker.reach: on GitHub a Sweep makes each repo's Feature in that repo, so \`nightjar sweep\` needs "reach": "owner"`,
			page: (id) => `[issue ${id}](https://github.com/${named}/issues/${id})`,
			...(reach === 'owner'
				? {
						ownerReach: named.split('/')[0] ?? named,
						livesIn: (id: ItemId) => tracker.livesIn(id),
						sweepChecks: {
							repoFaults: (repos: readonly string[]) =>
								sweepRepoFaults(gh, named, m.config.signals, CONFIG_FILE, repos),
							subIssuesMax: GITHUB_SUB_ISSUES_MAX
						},
						auditSignals: async () =>
							auditSignalLabels(
								gh,
								named.split('/')[0] ?? named,
								acting === undefined ? await tracker.me() : null,
								m.config.signals,
								CONFIG_FILE
							)
					}
				: {})
		};
	}
};

// The Tracker as a build in the GitHub repo `repo` names its items: `#N`, an issue of `issuesRepo`, in full, and one of `repo` itself as `#N`, so the draft's text and its `Closes` lines name each issue where it lives.
function namedFrom(tracker: Tracker, issuesRepo: string, repo: string): Tracker {
	return referencing(tracker, (r) => {
		const own = /^#(\d+)$/.exec(r.text);
		if (own !== null) return { ...r, text: `${issuesRepo}#${own[1] ?? ''}` };
		const full = /^([^/\s#]+\/[^/\s#]+)#(\d+)$/.exec(r.text);
		return full !== null && sameName(full[1] ?? '', repo) ? { ...r, text: `#${full[2] ?? ''}` } : r;
	});
}

type HostBundle = Pick<
	Adapters,
	| 'codeHost'
	| 'repo'
	| 'repoName'
	| 'reachCodeHost'
	| 'codeHostFix'
	| 'sibling'
	| 'requiresSignedCommits'
> & {
	// what the preflight line adds after the Tracker
	readonly checkedTail: string;
	// how a Ticket's reference is rewritten for this Code host; null keeps the Tracker's own
	readonly fit: ((r: TicketReference) => TicketReference) | null;
};

type HostKind = Config['codeHost']['type'];
type HostSpec<K extends HostKind> = Extract<Config['codeHost'], { type: K }>;

const CODE_HOSTS: {
	readonly [K in HostKind]: (
		spec: HostSpec<K>,
		m: Machine,
		tracker: TrackerBundle
	) => Promise<HostBundle>;
} = {
	module: async (spec, m) => ({
		codeHost: await codeHostFromModule(spec, m.context),
		repo: spec.path,
		repoName: null,
		reachCodeHost: () => Promise.resolve(),
		codeHostFix: asSaid,
		checkedTail: '',
		fit: null
	}),
	github: async (spec, m, t) => {
		const repo = spec.repo ?? (await m.fromOrigin('codeHost.repo'));
		const acting = m.actingLogin();
		const owner = m.owner();
		// trustedChecks is each repo's own; trusted agrees across them, as the Tracker they share reads it (docs/adr/0026); each repo's calls and push carry its own App token, where there is an App
		const hostOf = (name: string, trustedChecks: readonly string[] | undefined) => {
			const pushToken = m.pushToken(name);
			return new GitHubCodeHost(
				name,
				m.ghFor(name),
				(args, cwd, input, env) =>
					run('git', args, cwd, { ...m.env, ...env }, input === undefined ? {} : { input }),
				{
					trusted: m.config.trusted,
					trustedChecks,
					branchPrefixes: branchPrefixesOf(m.config.branchPrefix),
					mark: m.config.mark,
					...(acting === undefined ? {} : { actingLogin: acting }),
					...(owner === undefined ? {} : { owner }),
					...(pushToken === undefined ? {} : { pushToken }),
					...(m.listShareMs === undefined ? {} : { listShareMs: m.listShareMs })
				}
			);
		};
		const gh = m.ghFor(repo);
		const { ownerReach, issuesRepo } = t;
		// with `tracker.reach` "owner", every other repo of the owner (docs/adr/0026)
		const sibling =
			ownerReach === undefined || issuesRepo === undefined
				? undefined
				: (name: string): SiblingRepo => {
						const full = `${ownerReach}/${name}`;
						return {
							codeHost: (own) => {
								const theirs = own?.codeHost;
								return hostOf(full, theirs?.type === 'github' ? theirs.trustedChecks : undefined);
							},
							repo: full,
							repoName: full,
							// in the form origin is in, so the login that fetches the Home repo fetches this one
							remote: async () => {
								const origin = await m.origin();
								return (
									(origin === null ? null : gitHubSiblingRemote(origin, name)) ??
									`https://github.com/${full}.git`
								);
							},
							tracker: namedFrom(t.tracker, issuesRepo, full),
							spelled: () => hostOf(full, undefined).spelledName()
						};
					};
		return {
			codeHost: hostOf(repo, spec.trustedChecks),
			repo,
			repoName: repo,
			...(sibling === undefined ? {} : { sibling }),
			requiresSignedCommits: (branch) => requiresSignedCommits(repo, gh, branch),
			// the pull request is opened as the person gh is signed in as, or as the Nightjar App, whose token reads the repo but not `user`
			reachCodeHost: async () => {
				const api = new GitHubApi(repo, gh);
				if (acting === undefined) await api.call('read the signed-in user', ['user']);
				else await api.call(`read ${repo}`, [`repos/${repo}`]);
			},
			codeHostFix: m.ghFix(),
			checkedTail: '',
			fit: null
		};
	},
	'azure-devops': (spec, m, t) => {
		const { organization, project, repo } = spec;
		const linked = t.organization !== undefined && sameName(t.organization, organization);
		const referencesAs: ReferencesAs = linked ? 'work items' : 'text';
		const api = m.azureDevOps(organization);
		// trustedChecks is each repo's own; trusted agrees across them, as the Tracker they share reads it (docs/adr/0022)
		const hostOf = (name: string, trustedChecks: readonly string[] | undefined) =>
			new AzureReposCodeHost(
				api,
				{
					project,
					repo: name,
					referencesAs,
					trusted: m.config.trusted,
					trustedChecks,
					branchPrefixes: branchPrefixesOf(m.config.branchPrefix),
					mark: m.config.mark
				},
				(args, cwd, extra) => run('git', args, cwd, { ...m.env, ...extra })
			);
		const codeHost = hostOf(repo, spec.trustedChecks);
		// Azure Repos reads #N as a work item of its own organization, so any other Ticket is named by its page
		const page = t.page;
		const fit = linked
			? (r: TicketReference) => ({ ...r, text: `#${r.id}` })
			: page === undefined
				? null
				: (r: TicketReference) => ({ ...r, text: page(r.id) });
		const sibling = (name: string): SiblingRepo => ({
			codeHost: (own) => {
				const theirs = own?.codeHost;
				return hostOf(name, theirs?.type === 'azure-devops' ? theirs.trustedChecks : undefined);
			},
			repo: `${organization}/${project}/${name}`,
			repoName: `${organization}/${project}/${name}`,
			// in the form origin is in, so the login that fetches the Home repo fetches this one; else where the Code host pushes
			remote: async () => {
				const origin = await m.origin();
				return (
					(origin === null ? null : siblingRemote(origin, name)) ??
					api.at(`${encodeURIComponent(project)}/_git/${encodeURIComponent(name)}`)
				);
			},
			spelled: () => hostOf(name, undefined).spelledName()
		});
		return Promise.resolve({
			codeHost,
			repo: `${organization}/${project}/${repo}`,
			repoName: `${organization}/${project}/${repo}`,
			sibling,
			reachCodeHost: () => codeHost.check(),
			codeHostFix: asSaid,
			checkedTail: `, Azure Repos ${organization}/${project}/${repo}`,
			fit
		});
	}
};

// Calls the bundle maker of `spec`'s own kind: the kind is passed apart from the spec, so TypeScript pairs the maker with its spec through `K`.
function trackerFor<K extends TrackerKind>(kind: K, spec: TrackerSpec<K>, m: Machine) {
	const make: (spec: TrackerSpec<K>, m: Machine) => Promise<TrackerBundle> = TRACKERS[kind];
	return make(spec, m);
}

function codeHostFor<K extends HostKind>(kind: K, spec: HostSpec<K>, m: Machine, t: TrackerBundle) {
	const make: (spec: HostSpec<K>, m: Machine, t: TrackerBundle) => Promise<HostBundle> =
		CODE_HOSTS[kind];
	return make(spec, m, t);
}

// A gh failure said with its fix under a Nightjar App: how to install gh when it is missing, else as said, as no `gh auth login` would mend it.
const appFix: Fix = (message) =>
	message.includes('is not on the PATH') ? ghFix(message) : message;

// One token source per Nightjar App and seam in this process, so `nightjar ui`, which makes its Adapters again, keeps the installations and tokens it has.
const SHARED_TOKENS = new WeakMap<AppRequest, Map<string, AppTokens>>();

function sharedTokens(
	setting: AppSetting,
	request: AppRequest,
	now: (() => number) | undefined
): AppTokens {
	const key = `${String(setting.id)}\n${setting.keyFile}`;
	let kept = SHARED_TOKENS.get(request);
	if (kept === undefined) {
		kept = new Map();
		SHARED_TOKENS.set(request, kept);
	}
	const known = kept.get(key);
	if (known !== undefined) return known;
	const made = new AppTokens(setting, request, now);
	kept.set(key, made);
	return made;
}

// What reaches outside this process: `request` answers every Azure DevOps call and the Nightjar App's token exchange, `gh` every other GitHub call, and `alertmanager` an alertmanager Source's read, which only intake and doctor make.
export interface Seams {
	readonly request?: AzureDevOpsRequest;
	readonly gh?: GhRunner;
	readonly alertmanager?: AlertmanagerFetch;
	// the clock the Nightjar App's JWT and its tokens' expiry are read by, in epoch milliseconds; the machine's own by default
	readonly appClock?: () => number;
	// how long a GitHub Code host shares one list of the open pull requests among its calls: `nightjar ui` shares it for one poll (LIST_SHARE_MS); left out, as a run, each call lists them
	readonly listShareMs?: number;
}

export async function makeAdapters(
	config: Config,
	root: string,
	env: Env,
	seams: Seams = {}
): Promise<Adapters> {
	const request = seams.request ?? fetchRequest;
	const gh = seams.gh ?? conditionalGh(ghRunner(root, env));
	// the Nightjar App, read when the first GitHub Adapter needs it, so an Azure DevOps run never reads it; null without one
	let tokens: AppTokens | null | undefined;
	const appTokens = (): AppTokens | null => {
		if (tokens === undefined) {
			const setting = appSetting(env);
			tokens = setting === null ? null : sharedTokens(setting, request, seams.appClock);
		}
		return tokens;
	};
	// the GitHub repos the Adapters reach, each through its own installation of the App
	const githubRepos = new Set<string>();
	let url: string | null | undefined;
	const originUrl = async () => {
		if (url === undefined) {
			const got = await run('git', ['remote', 'get-url', 'origin'], root, env);
			url = got.ok ? got.out.trim() : null;
		}
		return url;
	};
	// one sign-in for every Azure DevOps Adapter, made when the first needs it
	let signIn: AzureDevOpsSignIn | undefined;
	const machine: Machine = {
		config,
		env,
		ghFor: (repo) => {
			githubRepos.add(repo);
			const app = appTokens();
			return app === null ? gh : appGh(gh, app, repo);
		},
		actingLogin: () => {
			const app = appTokens();
			return app === null ? undefined : () => app.login();
		},
		owner: () => (appTokens() === null ? undefined : loadPersonConfig(env).assignee),
		pushToken: (repo) => {
			const app = appTokens();
			return app === null ? undefined : tokenFor(app, repo);
		},
		ghFix: () => (appTokens() === null ? ghFix : appFix),
		listShareMs: seams.listShareMs,
		context: {
			root,
			signals: config.signals,
			mark: config.mark,
			...(config.trusted === undefined ? {} : { trusted: config.trusted })
		},
		origin: originUrl,
		fromOrigin: async (field) => {
			const got = await originUrl();
			const origin = got === null ? null : repoFromRemote(got);
			if (origin === null) {
				throw new ConfigError(
					`origin is not a GitHub repo; set ${field} to owner/name in factory.json`
				);
			}
			return origin;
		},
		azureDevOps: (organization) => {
			signIn ??= azureDevOpsSignIn(azRunner(root, env), env);
			return openAzureDevOps(organization, root, env, signIn, request);
		}
	};

	const t = await trackerFor(config.tracker.type, config.tracker, machine);
	// taken before any wrapping for the Code host, which keeps only the Tracker's own methods
	const writer =
		t.cannotCreate === null && canCreate(t.tracker)
			? t.tracker
			: (t.cannotCreate ?? `${CONFIG_FILE}: tracker: this Tracker makes no Features`);
	const sweeper =
		typeof writer === 'string'
			? writer
			: (t.cannotSweep ??
				(canSweep(writer) ? writer : `${CONFIG_FILE}: tracker: this Tracker reads no Sweeps`));
	const host = await codeHostFor(config.codeHost.type, config.codeHost, machine, t);
	// read already when a GitHub Adapter was made, and never read for a run with none
	const appTokensMade = githubRepos.size === 0 ? null : appTokens();
	const app =
		appTokensMade === null
			? undefined
			: { setting: appTokensMade.setting, tokens: appTokensMade, repos: [...githubRepos] };
	return {
		...(app === undefined ? {} : { app }),
		tracker: host.fit === null ? t.tracker : referencing(t.tracker, host.fit),
		codeHost: host.codeHost,
		repo: host.repo,
		repoName: host.repoName,
		checked: (person) => `${t.checked(person)}${host.checkedTail}`,
		trackerFix: t.fix,
		reachCodeHost: host.reachCodeHost,
		codeHostFix: host.codeHostFix,
		prepareSignals: t.prepareSignals,
		...(t.committedFile === undefined ? {} : { committedFile: t.committedFile }),
		...(t.auditSignals === undefined ? {} : { auditSignals: t.auditSignals }),
		writer,
		sweeper,
		...(t.checkIssueStatuses === undefined ? {} : { checkIssueStatuses: t.checkIssueStatuses }),
		...(host.sibling === undefined ? {} : { sibling: host.sibling }),
		...(t.ownerReach === undefined ? {} : { ownerReach: t.ownerReach }),
		...(t.livesIn === undefined ? {} : { livesIn: t.livesIn }),
		...(t.sweepChecks === undefined ? {} : { sweepChecks: t.sweepChecks }),
		...(host.requiresSignedCommits === undefined
			? {}
			: { requiresSignedCommits: host.requiresSignedCommits })
	};
}
