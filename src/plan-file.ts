// The Feature file a Retro or a Survey proposes: written to .factory/plans/, checked as `nightjar create` would, and with --create made on the Tracker with no Signal. Also what the two commands share: the ledger's words for how their Session ended, and the Coding agent they run it on.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Args } from './args.js';
import { limitsOf } from './build.js';
import type { Ready } from './checks.js';
import { codingAgent, type CodingAgent, type PlanOutcome } from './coding-agent.js';
import { makeFeature } from './create.js';
import { FeatureFileError, readFeatureFile, type FeaturePlan } from './feature-file.js';
import type { Fingerprinter } from './fingerprint.js';
import { why } from './say.js';
import { runSession } from './session.js';
import type { LogEntry } from './spend.js';
import type { FeatureWriter, Tracker } from './tracker.js';

export const plansPath = (root: string) => join(root, '.factory', 'plans');

// What wrote the file, and so the first word of its name.
export type PlanPrefix = 'retro' | 'survey' | 'shortlist';

const pad = (n: number) => String(n).padStart(2, '0');

// .factory/plans/<prefix>-<local date>.md, from the repo's root, or .json for a Shortlist, which proposes no Feature; a later one on the same day gets -2, -3, so a file a person may have edited is never written over.
export function planFile(root: string, prefix: PlanPrefix, now: Date): string {
	const day = `${String(now.getFullYear())}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
	const end = prefix === 'shortlist' ? 'json' : 'md';
	for (let n = 1; ; n += 1) {
		const name = `.factory/plans/${prefix}-${day}${n === 1 ? '' : `-${String(n)}`}.${end}`;
		if (!existsSync(join(root, name))) return name;
	}
}

// How the Session ended, in the ledger's words.
export function planLedgerLine(got: PlanOutcome): Pick<LogEntry, 'outcome' | 'end' | 'failure'> {
	switch (got.kind) {
		case 'proposed':
			return { outcome: 'proposed', end: 'done' };
		case 'nothing':
			return { outcome: 'nothing to propose', end: 'done' };
		case 'failed':
			return { outcome: `failed: ${got.why}`, end: 'failed', failure: got.failure };
		case 'paused':
			return { outcome: `paused: ${got.why}`, end: 'paused' };
		case 'aborted':
			return { outcome: 'stopped by a person', end: 'stopped' };
	}
}

// with --create: the Tracker that makes the Feature, and the Go's name, for the line that says how to build it
export interface PlanCreate {
	readonly writer: Tracker & FeatureWriter;
	readonly go: string;
}

export interface PlanDeps {
	readonly root: string;
	readonly say: (line: string) => void;
	readonly error: (line: string) => void;
	readonly create?: PlanCreate;
	// what the ledger line says the Session ran under
	readonly fingerprint?: Fingerprinter;
}

// Writes the Session's Feature file, checks it as `nightjar create` would, and makes it with --create. 0 when it is written (and made), 1 when `nightjar create` would refuse it or the Tracker fails.
export function writePlan(
	d: PlanDeps,
	prefix: PlanPrefix,
	text: string,
	now: Date
): Promise<number> {
	return writePlanAt(d, planFile(d.root, prefix, now), text);
}

// Writes `text` to `file`, from the repo's root, checks it as `nightjar create` would, and makes it with --create, as `writePlan` does; for a Retro, whose file's name its record shares.
export async function writePlanAt(d: PlanDeps, file: string, text: string): Promise<number> {
	let plan: FeaturePlan | null = null;
	let faults: string[] = [];
	try {
		plan = readFeatureFile(text);
	} catch (fault) {
		if (!(fault instanceof FeatureFileError)) throw fault;
		faults = fault.message.split('\n');
	}
	mkdirSync(plansPath(d.root), { recursive: true });
	writeFileSync(join(d.root, file), text.endsWith('\n') ? text : `${text}\n`);
	if (plan === null) {
		d.error(`wrote ${file}, but nightjar create would refuse it:`);
		for (const line of faults) d.error(`${file}: ${line}`);
		return 1;
	}
	const tickets = plan.tickets.length;
	d.say(
		`wrote ${file}: ${plan.feature.title}, ${String(tickets)} Ticket${tickets === 1 ? '' : 's'}`
	);
	if (d.create === undefined) {
		d.say(`read it, then make it with: nightjar create ${file}`);
		return 0;
	}
	const { writer, go } = d.create;
	try {
		const made = await makeFeature(writer, plan, d.say, d.root);
		const ref = writer.reference(made.feature).text;
		d.say(
			`${ref} carries no Signal: assign it to yourself and give it the Go (${go}) to build it.`
		);
		return 0;
	} catch (fault) {
		d.error(why(fault));
		return 1;
	}
}

// With --create, the Tracker that makes the Feature, or the line that refuses it before the Session, which would spend for nothing; undefined without --create.
export function planCreate(args: Args, ready: Ready): PlanCreate | string | undefined {
	if (args.create !== true) return undefined;
	const { writer } = ready.adapters;
	return typeof writer === 'string' ? writer : { writer, go: ready.config.signals.go };
}

// Runs `work` with a Coding agent on the run's login, model and effort, which Ctrl-C stops: `signal` is that Stop, for a wait between Tries.
export async function withPlanAgent(
	args: Args,
	ready: Ready,
	work: (agent: CodingAgent, signal: AbortSignal) => Promise<number>
): Promise<number> {
	const { root, config } = ready;
	const stop = new AbortController();
	const abort = () => stop.abort();
	process.once('SIGINT', abort);
	process.once('SIGTERM', abort);
	const agent = codingAgent(
		{
			root,
			check: config.check,
			allowedCommands: config.allowedCommands,
			allowApiKey: args.useApiKey,
			...(ready.person.useOverage === true ? { useOverage: true } : {}),
			env: ready.env,
			...(args.model === undefined ? {} : { model: args.model }),
			...(args.effort === undefined ? {} : { effort: args.effort }),
			defaults: { model: config.model, effort: config.effort },
			limits: limitsOf(config),
			signal: stop.signal
		},
		(req) => runSession(req)
	);
	try {
		return await work(agent, stop.signal);
	} finally {
		process.off('SIGINT', abort);
		process.off('SIGTERM', abort);
	}
}
