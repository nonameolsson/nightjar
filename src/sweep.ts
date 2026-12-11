// `nightjar sweep ID [--go]`: makes one Feature under a Sweep for each repo its `**Repos:**` line lists that has none (docs/adr/0023). It never edits a Feature that exists and never builds.
import { makeAdapters, type Seams, type SweepChecks } from './adapters.js';
import { ConfigError, loadConfig } from './config.js';
import { run, type Env } from './git.js';
import { goFault } from './intake.js';
import { loadPersonConfig } from './person-config.js';
import { buildOrder } from './plan.js';
import { repoLine, repoOf, reposOf, sameRepo, withoutReposLine } from './repo-line.js';
import { say, why } from './say.js';
import type { FeatureWriter, ItemId, Sweep, SweepMaker, Tracker } from './tracker.js';

export const SWEEP_USAGE = `usage: nightjar sweep ID [--go]

  ID    the Sweep, with a **Repos:** line and the Tickets every repo gets: a work item one level above the Feature's type,
        or on GitHub any issue of the owner (owner/name#N outside the Home repo)
  --go  also assign each new Feature to you and give it the Go; without it no Feature gets the Go`;

export interface SweepArgs {
	readonly id: ItemId;
	readonly go: boolean;
}

// The Sweep and whether to give the Go, or the line that says what is wrong with the arguments.
export function parseSweepArgs(argv: readonly string[]): SweepArgs | string {
	let go = false;
	const named: string[] = [];
	for (const a of argv) {
		if (a === '--go') go = true;
		else if (/^#?[A-Za-z0-9][\w.-]*$/.test(a)) named.push(a.replace(/^#/, ''));
		// an issue of another repo of a GitHub owner (docs/adr/0026)
		else if (/^[A-Za-z0-9][\w.-]*\/[\w.-]+#\d+$/.test(a)) named.push(a);
		else return `unknown argument ${a}`;
	}
	const [id, ...rest] = named;
	if (id === undefined) return 'say which Sweep';
	if (rest.length > 0) return 'one Sweep at a time';
	return { id, go };
}

// Whether a Feature that stands under the Sweep builds in `repo`, as the Sweep's line names it.
const buildsIn = (body: string, repo: string): boolean => {
	const named = repoOf(body);
	return named !== null && 'repo' in named && sameRepo(named.repo, repo);
};

// A repo's Feature: the Sweep's spec under a `**Repo:**` line of its own.
export const featureText = (sweep: Sweep, repo: string) => ({
	title: `${sweep.title}: ${repo}`,
	body: `${repoLine(repo)}\n\n${withoutReposLine(sweep.body)}`.trim()
});

export interface SweepMade {
	readonly feature: ItemId;
	readonly tickets: readonly ItemId[];
}

// A write failed after the Feature was created: it stands under the Sweep, and this names it and says what it lacks. `cause` is the Tracker's own error.
export class HalfMadeFeatureError extends Error {
	constructor(
		readonly feature: ItemId,
		readonly lacks: string,
		readonly cause: unknown
	) {
		super(why(cause));
		this.name = 'HalfMadeFeatureError';
	}
}

// One Feature under the Sweep for `repo`, with copies of the Sweep's open Tickets in its Build order. Each copy is linked to the copies of its blockers before it is marked ready, so none is ready half made; the Go, when asked, comes last, so the Feature is whole before a run can take it. A write that fails once the Feature stands throws a HalfMadeFeatureError that names it.
export async function makeSweepFeature(
	tracker: Tracker & FeatureWriter & SweepMaker,
	sweep: Sweep,
	repo: string,
	go: string | null
): Promise<SweepMade> {
	const feature = await tracker.createFeatureUnder(sweep.id, featureText(sweep, repo));
	const open = buildOrder(sweep.tickets).filter((t) => t.open);
	const copies = new Map<ItemId, ItemId>();
	let lacks = '';
	try {
		lacks = `its Tickets: ${String(copies.size)} of ${String(open.length)} made`;
		for (const ticket of open) {
			const { title, body } = ticket;
			copies.set(ticket.id, await tracker.createTicket(feature, { title, body }));
			lacks = `its Tickets: ${String(copies.size)} of ${String(open.length)} made`;
		}
		lacks = 'the blocking links and ready signals of its Tickets, some of which may be missing';
		for (const ticket of open) {
			const copy = copies.get(ticket.id);
			if (copy === undefined) continue;
			for (const blocker of ticket.blockedBy) {
				const blockerCopy = copies.get(blocker.id);
				if (blockerCopy !== undefined) await tracker.block(copy, blockerCopy);
			}
			if (ticket.signals.includes('ready')) await tracker.addSignal(copy, 'ready');
		}
		if (go !== null) {
			lacks = 'the assignee and the Go';
			if (tracker.assign === undefined) throw new Error('the Tracker has no assign');
			await tracker.assign(feature, go);
			lacks = 'the Go';
			await tracker.addSignal(feature, 'go');
		}
	} catch (fault) {
		throw new HalfMadeFeatureError(feature, lacks, fault);
	}
	return { feature, tickets: [...copies.values()] };
}

// The repos the Sweep lists that have no Feature under it yet, a closed one counting as the repo's.
const missingRepos = (sweep: Sweep, repos: readonly string[]): string[] =>
	repos.filter((r) => !sweep.features.some((f) => buildsIn(f.body, r)));

// What keeps any of the Sweep's Features from being made, checked before the first is: the sub-issues it would then hold past the most the Tracker holds under one item, and each listed repo that cannot have its Feature (docs/adr/0026).
async function sweepFaults(
	checks: SweepChecks,
	sweep: Sweep,
	repos: readonly string[],
	ref: string
): Promise<string[]> {
	const faults: string[] = [];
	const features = sweep.features.length + missingRepos(sweep, repos).length;
	const held = sweep.tickets.length + features;
	const over = held - checks.subIssuesMax;
	if (over > 0) {
		faults.push(
			`${ref} would hold ${String(held)} sub-issues, its ${String(sweep.tickets.length)} Tickets and ${String(features)} Features, ${String(over)} more than the ${String(checks.subIssuesMax)} the Tracker holds under one issue: split it into Sweeps of fewer repos or Tickets`
		);
	}
	faults.push(...(await checks.repoFaults(repos)));
	return faults;
}

const refuse = (text: string) => {
	console.error(`nightjar: ${text}`);
	return 2;
};

// What the command reads of the machine it runs on; a spec passes its own.
export interface SweepHost extends Seams {
	readonly cwd: string;
	readonly env: Env;
}

// 0 when every missing Feature is made, or none was missing; 1 when the Tracker failed part way; 2 when nothing was tried.
export async function runSweepCommand(argv: readonly string[], host: SweepHost): Promise<number> {
	const args = parseSweepArgs(argv);
	if (typeof args === 'string') return refuse(`${args}\n\n${SWEEP_USAGE}`);
	const env: Env = { ...host.env, GIT_TERMINAL_PROMPT: '0' };
	const top = await run('git', ['rev-parse', '--show-toplevel'], host.cwd, env);
	if (!top.ok) return refuse('not inside a git checkout; run sweep in the repo.');
	const root = top.out.trim();
	try {
		const config = loadConfig(root);
		const seams = {
			...(host.request === undefined ? {} : { request: host.request }),
			...(host.gh === undefined ? {} : { gh: host.gh })
		};
		const adapters = await makeAdapters(config, root, env, seams);
		const tracker = adapters.sweeper;
		if (typeof tracker === 'string') return refuse(tracker);
		const ref = tracker.reference(args.id).text;
		const sweep = await tracker.sweep(args.id);
		if (typeof sweep === 'string') return refuse(sweep);
		const listed = reposOf(sweep.body);
		if (listed === null) {
			return refuse(
				`${ref} has no \`**Repos:**\` line, which a Sweep lists its repos in, such as \`**Repos:** app, api\`.`
			);
		}
		if ('fault' in listed) return refuse(`${ref}: ${listed.fault}`);
		if (!sweep.tickets.some((t) => t.open)) {
			return refuse(`${ref} has no open Ticket for its Features to copy.`);
		}
		if (adapters.sweepChecks !== undefined) {
			const faults = await sweepFaults(adapters.sweepChecks, sweep, listed.repos, ref);
			if (faults.length > 0) {
				return refuse(
					`nothing was made for ${ref}, which fails ${faults.length === 1 ? 'this check' : 'these checks'}:\n${faults.map((f) => `  ${f}`).join('\n')}`
				);
			}
		}
		let owner: string | null = null;
		if (args.go) {
			// the Go is given in the person's name, as the run builds the Features assigned to them
			owner = loadPersonConfig(env).assignee ?? (await tracker.me());
			const fault = await goFault(tracker, owner, config.trusted);
			if (fault !== null) return refuse(fault);
		}
		return await make(tracker, sweep, listed.repos, owner);
	} catch (fault) {
		if (fault instanceof ConfigError) return refuse(fault.message);
		console.error(`nightjar: ${why(fault)}`);
		return 1;
	}
}

async function make(
	tracker: Tracker & FeatureWriter & SweepMaker,
	sweep: Sweep,
	repos: readonly string[],
	owner: string | null
): Promise<number> {
	const ref = (id: ItemId) => tracker.reference(id).text;
	const made: ItemId[] = [];
	// the Features that stand under the Sweep stay as they are, and one whose repo is off the line is kept
	for (const f of sweep.features) {
		const named = repoOf(f.body);
		if (named !== null && 'repo' in named && !repos.some((r) => buildsIn(f.body, r))) {
			say(
				`${ref(f.id)} builds in ${named.repo}, which ${ref(sweep.id)} no longer lists: kept as it is`
			);
		}
	}
	const missing = missingRepos(sweep, repos);
	for (const repo of repos) {
		const own = sweep.features.find((f) => buildsIn(f.body, repo));
		if (own !== undefined) say(`${repo} has ${ref(own.id)} already: left as it is`);
	}
	let repoNow = '';
	try {
		for (const repo of missing) {
			repoNow = repo;
			const { feature, tickets } = await makeSweepFeature(tracker, sweep, repo, owner);
			made.push(feature);
			const given = owner === null ? '' : `, assigned to ${owner} and given the Go`;
			say(
				`made the Feature ${ref(feature)} for ${repo} with ${String(tickets.length)} ${tickets.length === 1 ? 'Ticket' : 'Tickets'}${given}`
			);
		}
	} catch (fault) {
		const before = made.length === 0 ? 'no Feature' : made.map(ref).join(', ');
		const half =
			fault instanceof HalfMadeFeatureError
				? `the Feature ${ref(fault.feature)} for ${repoNow} stands half made and lacks ${fault.lacks}; `
				: '';
		const advice =
			fault instanceof HalfMadeFeatureError
				? `finish or delete ${ref(fault.feature)}, which a new run leaves as it is`
				: 'finish or delete the one that failed';
		console.error(
			`nightjar: ${why(fault)}; ${half}made before it: ${before}. Nothing was undone, and a Feature that stands is never edited: ${advice}, then run the command again.`
		);
		return 1;
	}
	if (missing.length === 0) {
		say(`every repo ${ref(sweep.id)} lists has a Feature: nothing to make`);
	} else if (owner === null) {
		say(`no Feature carries the Go: give each the Go to build it, or run with --go`);
	}
	return 0;
}
