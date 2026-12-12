// `nightjar doctor FEATURE`: each open Ticket of a Feature against the Ticket contract, and the Feature's Tickets against each other, with no machine check and nothing written to the Tracker.
import { makeAdapters } from './adapters.js';
import type { AzureDevOpsRequest } from './azure-devops/index.js';
import { blockingFeatures } from './blocking-features.js';
import type { CodeHost } from './code-host.js';
import { ConfigError, loadConfig } from './config.js';
import type { GhRunner } from './github/api.js';
import { run, type Env } from './git.js';
import { oneRepo, otherRepo, repoOf, skipWhy, type RepoReach } from './repo-line.js';
import { checkTickets } from './feature-faults.js';
import { say, why } from './say.js';
import type { ItemId, Tracker } from './tracker.js';

// One line per open Ticket: its reference, then `ok` or each fault; then one line per fault of the Feature as a whole.
// `workflows` are the names of the Workflows factory.json defines. With `host`, a Ticket that waits on another Feature
// names that Blocking Feature, its pull request and where it stands (src/blocking-features.ts); without, only the blocker.
// Gives the number of lines that fail.
export async function checkFeatureTickets(
	tracker: Tracker,
	feature: ItemId,
	workflows: readonly string[],
	tell: (line: string) => void,
	host?: Pick<CodeHost, 'openPull' | 'mergedPulls' | 'branchPrefixes'>
): Promise<number> {
	const [item, tickets] = await Promise.all([tracker.feature(feature), tracker.tickets(feature)]);
	const ref = (id: ItemId) => tracker.reference(id).text;
	const blocking = host === undefined ? [] : await blockingFeatures(tickets, tracker, host);
	const across = checkTickets(item, tickets, workflows, ref, blocking);
	let failing = 0;
	for (const [id, faults] of across.tickets) {
		if (faults.length > 0) failing += 1;
		tell(`${ref(id)}: ${faults.length === 0 ? 'ok' : faults.join(' ')}`);
	}
	for (const fault of across.feature) {
		failing += 1;
		tell(`${ref(feature)}: ${fault}`);
	}
	return failing;
}

// The line that says which repo a Feature's `**Repo:**` line names, or that it names none; `failing` when the line names no repo. `reach` is the repos a run in this checkout builds in, null when its Code host names no repo.
export function repoNote(
	feature: ItemId,
	body: string,
	reach: RepoReach | null
): { readonly line: string; readonly failing: boolean } {
	const named = repoOf(body);
	if (named === null) {
		return {
			line: `#${feature}: names no repo (no \`**Repo:**\` line), so a run builds it in whichever repo it holds`,
			failing: false
		};
	}
	if ('fault' in named) return { line: `#${feature}: ${named.fault}`, failing: true };
	const skip = skipWhy(body, reach);
	const other = reach === null ? null : otherRepo(body, reach);
	return {
		line:
			skip !== null
				? `#${feature}: names the repo ${named.repo}, so a run in ${reach?.own ?? ''} skips it`
				: other !== null
					? `#${feature}: names the repo ${named.repo}, which a run in ${reach?.own ?? ''} fetches and builds in as ${other}`
					: `#${feature}: names the repo ${named.repo}`,
		failing: false
	};
}

export interface FeatureDoctorOptions {
	readonly feature: ItemId;
	readonly env: Env;
	readonly cwd: string;
	readonly request?: AzureDevOpsRequest;
	readonly gh?: GhRunner;
}

const refuse = (text: string) => {
	console.error(`nightjar: ${text}`);
	return 2;
};

// 0 when every open Ticket passes, 1 when any fails, 2 when the Feature could not be read.
export async function runFeatureDoctor(o: FeatureDoctorOptions): Promise<number> {
	const top = await run('git', ['rev-parse', '--show-toplevel'], o.cwd, o.env);
	if (!top.ok) return refuse('not inside a git checkout');
	const root = top.out.trim();
	let tracker: Tracker;
	let host: CodeHost;
	let reach: RepoReach | null;
	let workflows: string[];
	try {
		const config = loadConfig(root);
		workflows = Object.keys(config.workflows ?? {});
		const adapters = await makeAdapters(config, root, o.env, {
			...(o.request === undefined ? {} : { request: o.request }),
			...(o.gh === undefined ? {} : { gh: o.gh })
		});
		tracker = adapters.tracker;
		host = adapters.codeHost;
		const own = adapters.repoName;
		reach =
			own === null
				? null
				: adapters.sibling === undefined
					? oneRepo(own)
					: {
							own,
							others: true,
							recorded: [],
							...(adapters.ownerReach === undefined ? {} : { owner: true })
						};
	} catch (fault) {
		if (fault instanceof ConfigError) return refuse(fault.message);
		return refuse(why(fault));
	}
	let failing: number;
	try {
		const repo = repoNote(o.feature, (await tracker.feature(o.feature)).body, reach);
		say(repo.line);
		failing =
			(repo.failing ? 1 : 0) +
			(await checkFeatureTickets(tracker, o.feature, workflows, say, host));
	} catch (fault) {
		return refuse(`cannot read the Feature ${o.feature}: ${why(fault)}`);
	}
	return failing === 0 ? 0 : 1;
}
