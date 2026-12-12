// `nightjar create FILE`: the Feature gets no Signal, so nothing is built until a person gives it the Go.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { makeAdapters } from './adapters.js';
import { ticketLine } from './coding-agent.js';
import { ConfigError, loadConfig, type Config } from './config.js';
import { FeatureFileError, readFeatureFile, type FeaturePlan } from './feature-file.js';
import { run, type Env } from './git.js';
import { readRetroMarker, recordFeature } from './retro-record.js';
import type { FeatureWriter, ItemId, Tracker } from './tracker.js';
import { say, why } from './say.js';
import { takesOf } from './ticket-contract.js';
import { chooseWorkflow, workflowLine } from './workflow.js';

export const CREATE_USAGE = `usage: nightjar create [--dry-run] FILE

  FILE       a Feature and its Tickets as Markdown, in the shape of docs/ticket-contract.md
  --dry-run  read the file and say what it would make, making nothing`;

export interface Made {
	readonly feature: ItemId;
	// in the file's order
	readonly tickets: readonly ItemId[];
}

const listed = (texts: readonly string[]) =>
	texts.length < 2 ? texts.join('') : `${texts.slice(0, -1).join(', ')} and ${texts.at(-1) ?? ''}`;

// Each Ticket is linked to its blockers before it is marked ready, so it is never ready half made.
// With `root`, a Feature whose body carries a Retro's marker has its id written into that Retro's record under the repo at `root`; a record that is missing or unreadable is a warning, and the Feature is made all the same.
export async function makeFeature(
	tracker: Tracker & FeatureWriter,
	plan: FeaturePlan,
	say: (line: string) => void,
	root?: string
): Promise<Made> {
	const ref = (id: ItemId) => tracker.reference(id).text;
	const made: ItemId[] = [];
	try {
		const feature = await tracker.createFeature(plan.feature);
		made.push(feature);
		say(`made the Feature ${ref(feature)} ${plan.feature.title}`);
		const retro = root === undefined ? null : readRetroMarker(plan.feature.body);
		if (root !== undefined && retro !== null) {
			const warning = recordFeature(root, retro, feature);
			if (warning !== null)
				say(`warning: ${warning}, so the Retro is not linked to ${ref(feature)}`);
		}
		const ids = new Map<number, ItemId>();
		for (const ticket of plan.tickets) {
			const id = await tracker.createTicket(feature, ticket);
			made.push(id);
			ids.set(ticket.number, id);
			const blockers = ticket.blockedBy.flatMap((n) => ids.get(n) ?? []);
			for (const blocker of blockers) await tracker.block(id, blocker);
			await tracker.addSignal(id, 'ready');
			const blocked = blockers.length === 0 ? '' : `, blocked by ${listed(blockers.map(ref))}`;
			say(`made Ticket ${String(ticket.number)} as ${ref(id)} ${ticket.title}${blocked}, ready`);
		}
		return { feature, tickets: made.slice(1) };
	} catch (fault) {
		const before = made.length === 0 ? 'nothing' : made.map(ref).join(', ');
		throw new Error(`${why(fault)}; made before it: ${before}. Nothing was undone.`, {
			cause: fault
		});
	}
}

const refuse = (text: string) => {
	console.error(`nightjar: ${text}`);
	return 2;
};

// A Ticket's Takes as a dry run names them, as ", 3 takes" or ", takes on opus, sonnet"; empty without a Takes line, and for a count of 1, which builds once.
function takesNamed(body: string): string {
	const takes = takesOf(body);
	if (takes === null || 'fault' in takes || ('count' in takes && takes.count === 1)) return '';
	return 'count' in takes
		? `, ${String(takes.count)} takes`
		: `, takes on ${takes.models.join(', ')}`;
}

// What create says of the Feature's Workflow, after its title: "" for none; `fault` where its `**Workflow:**` line names no Workflow factory.json has, so nothing is made.
type WorkflowNote = { readonly named: string } | { readonly fault: string };

// The Workflow the Feature would build on, as the build picks it: its own `**Workflow:**` line, else the repo's `defaultWorkflow`.
export function featureWorkflow(
	config: Pick<Config, 'workflows' | 'defaultWorkflow'>,
	body: string
): WorkflowNote {
	const chosen = chooseWorkflow(config, body);
	if (chosen.kind === 'refused') return { fault: chosen.why.replace(/^its /, "the Feature's ") };
	if (chosen.kind === 'none') return { named: '' };
	const own = workflowLine(body) !== undefined;
	const { model, effort } = chosen.workflow;
	const runs = [model && `on ${model}`, effort && `at ${effort}`].filter(Boolean).join(' ');
	return {
		named: `, on the ${own ? '' : 'default '}Workflow ${chosen.name}${runs ? `, ${runs}` : ''}`
	};
}

// The dry run's note, from the factory.json of the checkout at `cwd`; with none read, a `**Workflow:**` line is named as written, unchecked.
async function dryWorkflow(body: string, cwd: string): Promise<WorkflowNote> {
	const env: Env = { ...process.env, GIT_TERMINAL_PROMPT: '0' };
	const top = await run('git', ['rev-parse', '--show-toplevel'], cwd, env);
	try {
		if (top.ok) return featureWorkflow(loadConfig(top.out.trim()), body);
	} catch (fault) {
		if (!(fault instanceof ConfigError)) throw fault;
	}
	const asked = workflowLine(body);
	return {
		named: asked === undefined ? '' : `, on the Workflow ${asked}, unchecked with no factory.json`
	};
}

function dryRun(plan: FeaturePlan, workflow: string): void {
	say(`would make the Feature ${plan.feature.title}${workflow}`);
	for (const t of plan.tickets) {
		const model = ticketLine(t.body, 'Model');
		const effort = ticketLine(t.body, 'Effort');
		const runs = [model && `on ${model}`, effort && `at ${effort}`].filter(Boolean).join(' ');
		const blockers = t.blockedBy.map((n) => `Ticket ${String(n)}`);
		const blocked = blockers.length === 0 ? '' : `, blocked by ${listed(blockers)}`;
		say(
			`would make Ticket ${String(t.number)} ${t.title}${blocked}${runs ? `, ${runs}` : ''}${takesNamed(t.body)}, ready`
		);
	}
}

// 0 when all is made, 1 when the Tracker failed part way, 2 when nothing was tried.
export async function runCreateCommand(
	argv: readonly string[],
	cwd: string = process.cwd()
): Promise<number> {
	const dry = argv.includes('--dry-run');
	const rest = argv.filter((a) => a !== '--dry-run');
	const [path] = rest;
	if (path === undefined || rest.length > 1 || path.startsWith('-')) {
		const why = path === undefined ? 'say which file' : 'one file at a time';
		return refuse(`${why}\n\n${CREATE_USAGE}`);
	}
	let plan: FeaturePlan;
	try {
		plan = readFeatureFile(readFileSync(resolve(cwd, path), 'utf8'));
	} catch (fault) {
		if (!(fault instanceof FeatureFileError)) return refuse(`cannot read ${path}`);
		const lines = fault.message.split('\n').map((line) => `${path}: ${line}`);
		return refuse(lines.join('\nnightjar: '));
	}
	if (dry) {
		const workflow = await dryWorkflow(plan.feature.body, cwd);
		if ('fault' in workflow) return refuse(`${path}: ${workflow.fault}`);
		dryRun(plan, workflow.named);
		return 0;
	}
	const env: Env = { ...process.env, GIT_TERMINAL_PROMPT: '0' };
	const top = await run('git', ['rev-parse', '--show-toplevel'], cwd, env);
	if (!top.ok) return refuse('not inside a git checkout');
	const root = top.out.trim();
	let writer: (Tracker & FeatureWriter) | string;
	let go: string;
	try {
		const config = loadConfig(root);
		const workflow = featureWorkflow(config, plan.feature.body);
		if ('fault' in workflow) return refuse(`${path}: ${workflow.fault}`);
		go = config.signals.go;
		writer = (await makeAdapters(config, root, env)).writer;
	} catch (fault) {
		if (fault instanceof ConfigError) return refuse(fault.message);
		throw fault;
	}
	if (typeof writer === 'string') return refuse(writer);
	try {
		const made = await makeFeature(writer, plan, say, root);
		const ref = writer.reference(made.feature).text;
		say(`${ref} carries no Signal: assign it to yourself and give it the Go (${go}) to build it.`);
		return 0;
	} catch (fault) {
		console.error(`nightjar: ${why(fault)}`);
		return 1;
	}
}
