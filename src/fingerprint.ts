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
	readonly config: Pick<Config, 'model' | 'effort' | 'review' | 'rules' | 'plugins'>;
	// --model and --effort
	readonly flags?: { readonly model?: string | undefined; readonly effort?: string | undefined };
}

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

// The object id of each of `paths` that the base branch holds, by path; null when git cannot read it.
async function objectIds(
	setup: FingerprintSetup,
	paths: readonly string[]
): Promise<Map<string, string> | null> {
	const got = await run(
		'git',
		['ls-tree', '-z', `origin/${setup.baseBranch}`, '--', ...paths],
		setup.root,
		setup.env
	);
	if (!got.ok) return null;
	const ids = new Map<string, string>();
	for (const entry of got.out.split('\0')) {
		const [meta = '', path] = entry.split('\t');
		const id = meta.split(' ')[2];
		if (path !== undefined && id !== undefined) ids.set(path, id);
	}
	return ids;
}

export function fingerprinter(setup: FingerprintSetup): Fingerprinter {
	const { config, flags } = setup;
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
		return {
			model: flags?.model ?? config.model ?? 'default',
			effort: flags?.effort ?? config.effort ?? 'default',
			...(chosen == null
				? {}
				: {
						workflow: {
							name: chosen.name,
							// what factory.json says of it, and each prompt file it names
							hash: hashOf(
								[JSON.stringify(chosen.workflow), ...prompts.map((p) => ids?.get(p) ?? '')].join(
									'\n'
								)
							)
						}
					}),
			...(guidance === undefined ? {} : { guidance }),
			nightjar: packageVersion()
		};
	};
}
