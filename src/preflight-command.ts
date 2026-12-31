// `nightjar preflight FEATURE`: the Preflight a build runs, on its own and before the Go, so a person learns whether a Feature's Sessions can build it while they are still writing it. It changes no Signal, posts no comment and writes no Status note.
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import type { Args } from './args.js';
import { baseOf } from './base-line.js';
import { ensureSetUp, featureBranch, limitsOf } from './build.js';
import { runCheck, type RunCheck } from './check.js';
import type { Ready } from './checks.js';
import { codingAgent, type CodingAgent } from './coding-agent.js';
import { DEFAULT_PREFLIGHT } from './config.js';
import { fingerprinter, type Fingerprinter } from './fingerprint.js';
import type { Env } from './git.js';
import { fileSpend, ledgerPath } from './ledger.js';
import { fileLogbook, noteFor, type Logbook } from './logbook.js';
import { buildOrder } from './plan.js';
import { leasePorts } from './ports.js';
import { OUT_OF_REACH_FIX, preflight } from './preflight.js';
import { say, why } from './say.js';
import { runSession } from './session.js';
import { ledgerWriter, sleepFor } from './session-runner.js';
import type { Spend } from './spend.js';
import { isStatusNote, type ItemId, type Tracker } from './tracker.js';
import { chooseWorkflow, type WorkflowSettings } from './workflow.js';
import { openWorktree, worktreesFor, type OpenWorktree } from './worktree.js';

export interface PreflightOnlyDeps {
	readonly tracker: Pick<Tracker, 'standing' | 'feature' | 'tickets' | 'comments'>;
	readonly codingAgent: Pick<CodingAgent, 'preflight'>;
	readonly openWorktree: OpenWorktree;
	readonly runSetup: RunCheck;
	// the ledger: the day's spend, and where the Session is recorded, so a build of the branch remembers a `buildable`
	readonly spend: Spend;
	readonly logbook: Logbook;
	readonly now: () => Date;
	readonly newId: () => string;
	readonly say: (line: string) => void;
	readonly error: (line: string) => void;
	// the wait before a Try after a Passing fault, which a person's Stop (`signal`) cuts short
	readonly sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
	readonly signal?: AbortSignal;
	// what the ledger line says the Session ran under
	readonly fingerprint?: Fingerprinter;
}

export interface PreflightOnlySetup extends WorkflowSettings {
	readonly root: string;
	readonly repo: string;
	readonly worktrees: string;
	readonly baseBranch: string;
	// factory.json's branchPrefix; `factory/` when left out
	readonly branchPrefix?: string;
	readonly env: Env;
	readonly portEnv?: Readonly<Record<string, string>>;
	readonly setupCommand?: string;
	// factory.json's preflight caps; it runs whether or not `enabled` is set, as a person asked for it
	readonly preflight?: { readonly usd?: number; readonly minutes?: number };
	readonly dailyUsd: number;
	// the Go's name, for the line that says how to build a buildable Feature
	readonly go: string;
}

// 0 when the Preflight says buildable; 1 when it says questions or out of reach, gives no answer, or setup or the day's limit stops it; 2 when the item is no Feature it may read.
export async function runPreflightOnly(
	d: PreflightOnlyDeps,
	s: PreflightOnlySetup,
	id: ItemId
): Promise<number> {
	const { signals, parent } = await d.tracker.standing(id);
	if (parent !== undefined) {
		d.error(`#${id} is a Ticket of #${parent}; run the Preflight on #${parent} instead.`);
		return 2;
	}
	// a build holds the worktree, and the Preflight throws away what it finds changed there
	if (signals.includes('working')) {
		d.error(
			`#${id} carries the working Signal: a run is building it, in the worktree the Preflight would read. Wait for that run to end.`
		);
		return 2;
	}
	const feature = await d.tracker.feature(id);
	const name = `#${id} ${feature.title}`;
	const chosen = chooseWorkflow(s, feature.body);
	if (chosen.kind === 'refused') {
		d.error(`${name}: ${chosen.why}`);
		return 1;
	}
	const base = baseOf(feature.body);
	if (base !== null && 'fault' in base) {
		d.error(`${name}: ${base.fault}`);
		return 1;
	}
	const now = d.now();
	const over = d.spend.dayOver(now, s.dailyUsd);
	if (over !== null) {
		d.error(`no Preflight: ${over}`);
		return 1;
	}
	const left = d.spend.allowance(s.dailyUsd, d.spend.today(now));
	if (!left.enough) {
		d.error(
			`no Preflight: $${left.usd.toFixed(2)} is left of the daily limit of $${s.dailyUsd.toFixed(2)}, too little for a Session`
		);
		return 1;
	}
	const tickets = await d.tracker.tickets(id);
	const comments = await d.tracker.comments(id);
	const tree = await d.openWorktree(
		s.root,
		s.worktrees,
		featureBranch(d.logbook, { id, title: feature.title }, s.branchPrefix),
		base?.branch ?? s.baseBranch,
		s.env,
		(line) => {
			d.say(`#${id}: ${line}`);
		}
	);
	const note = noteFor(d.logbook, id, d.now);
	const ran = await ensureSetUp(d, s, tree, id, note);
	if (ran !== null && !ran.ok) {
		d.error(`${name}: the setup command \`${ran.command}\` failed, so no Session started:`);
		d.error(ran.tail);
		return 1;
	}
	const fingerprint = await d.fingerprint?.(chosen.kind === 'workflow' ? chosen : null);
	const ledger = ledgerWriter(
		{ now: d.now, record: (entry) => d.spend.record(entry) },
		{ repo: s.repo, feature: id, branch: tree.at.branch, fingerprint }
	);
	const end = await preflight({
		codingAgent: d.codingAgent,
		newId: d.newId,
		say: d.say,
		sleep: d.sleep,
		now: d.now,
		allowance: (cap, spent) => d.spend.allowance(cap, spent),
		...(d.signal === undefined ? {} : { signal: d.signal }),
		caps: {
			usd: Math.min(s.preflight?.usd ?? DEFAULT_PREFLIGHT.usd, left.usd),
			...(s.preflight?.minutes === undefined ? {} : { minutes: s.preflight.minutes })
		},
		...(s.setupCommand === undefined ? {} : { setupCommand: s.setupCommand }),
		feature,
		tickets: buildOrder(tickets),
		featureComments: comments.filter((c) => c.trusted && !isStatusNote(c.body)),
		workflow: chosen.kind === 'workflow' ? { name: chosen.name, workflow: chosen.workflow } : null,
		tree,
		log: ledger.write,
		note,
		building: () => ledger.started()
	});
	switch (end.kind) {
		case 'paused':
			d.error(`${name}: the Preflight paused: ${end.why}`);
			return 1;
		case 'aborted':
			d.error(`${name}: the Preflight was stopped`);
			return 1;
		case 'none':
			d.error(`${name}: the Preflight gave no answer (${end.why}).`);
			return 1;
		case 'answered':
			break;
	}
	const { answer } = end;
	switch (answer.answer) {
		case 'buildable':
			d.say(
				`${name}: buildable. Its Sessions can build it in the sandbox: give it the Go (${s.go}) to build it, and a build on this machine will not run the Preflight again.`
			);
			return 0;
		case 'questions':
			d.error(`${name}: questions. Answer them on the Feature, then run the Preflight again:`);
			for (const [i, { question, recommendation }] of answer.questions.entries()) {
				const suggested = recommendation === undefined ? '' : ` Suggested: ${recommendation}`;
				d.error(`${String(i + 1)}. ${question}${suggested}`);
			}
			return 1;
		case 'out of reach':
			d.error(`${name}: out of reach. ${answer.reason}`);
			d.error(OUT_OF_REACH_FIX);
			return 1;
	}
}

// The command, after the machine's checks a build runs: one Session on the run's login, model and effort, stopped by Ctrl-C.
export async function runPreflightCommand(args: Args, ready: Ready): Promise<number> {
	const { root, config, adapters } = ready;
	const id = args.feature;
	if (id === undefined) {
		console.error('nightjar: preflight needs a Feature');
		return 2;
	}
	const error = (line: string) => console.error(`nightjar: ${line}`);
	const reserved = config.ports;
	const lease =
		reserved === undefined
			? null
			: await leasePorts({ count: reserved.count, names: reserved.env });
	if (reserved !== undefined && lease === null) {
		error(
			`no ${String(reserved.count)} free, unclaimed ports to reserve for setup; stop another run or lower ports.count in factory.json.`
		);
		return 2;
	}
	const stop = new AbortController();
	const abort = () => stop.abort();
	process.once('SIGINT', abort);
	process.once('SIGTERM', abort);
	const portEnv = lease === null ? {} : { portEnv: lease.env };
	const agent = codingAgent(
		{
			root,
			check: config.check,
			allowedCommands: config.allowedCommands,
			...(ready.rules === null ? {} : { rules: ready.rules }),
			allowApiKey: args.useApiKey,
			...(ready.person.useOverage === true ? { useOverage: true } : {}),
			env: ready.env,
			...portEnv,
			...(args.model === undefined ? {} : { model: args.model }),
			...(args.effort === undefined ? {} : { effort: args.effort }),
			defaults: { model: config.model, effort: config.effort },
			...(config.preflight === undefined ? {} : { preflight: config.preflight }),
			limits: limitsOf(config),
			signal: stop.signal
		},
		(req) => runSession(req)
	);
	try {
		return await runPreflightOnly(
			{
				tracker: adapters.tracker,
				codingAgent: agent,
				openWorktree,
				runSetup: runCheck,
				spend: fileSpend(ledgerPath(root)),
				logbook: fileLogbook(root),
				now: () => new Date(),
				newId: () => randomUUID(),
				say,
				error,
				sleep: sleepFor,
				signal: stop.signal,
				fingerprint: fingerprinter({
					root,
					env: ready.env,
					baseBranch: ready.baseBranch,
					config,
					flags: args
				})
			},
			{
				root,
				repo: adapters.repo,
				worktrees: worktreesFor(ready.env.HOME ?? homedir(), root),
				baseBranch: ready.baseBranch,
				...(config.branchPrefix === undefined ? {} : { branchPrefix: config.branchPrefix }),
				env: ready.env,
				...portEnv,
				...(config.setup === undefined ? {} : { setupCommand: config.setup }),
				...(config.preflight === undefined ? {} : { preflight: config.preflight }),
				...(config.workflows === undefined ? {} : { workflows: config.workflows }),
				...(config.defaultWorkflow === undefined
					? {}
					: { defaultWorkflow: config.defaultWorkflow }),
				brokenWorkflows: ready.workflowProblems,
				dailyUsd: ready.person.dailyUsd,
				go: config.signals.go
			},
			id
		);
	} catch (fault) {
		error(why(fault));
		return 2;
	} finally {
		lease?.release();
		process.off('SIGINT', abort);
		process.off('SIGTERM', abort);
	}
}
