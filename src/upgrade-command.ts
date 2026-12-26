// `nightjar upgrade [--dry-run]`: brings what an older release copied into the repo, the agent section (src/agent-file.ts) and the skills (src/skill-copies.ts), up to this release. It shows each diff, then rewrites each copy the person has not edited. It adds nothing, and calls no Tracker, Code host or Coding agent.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
	byHandLine,
	planSectionUpdate,
	sectionStanding,
	writeSectionUpdate
} from './agent-file.js';
import { CONFIG_FILE, ConfigError, loadConfig } from './config.js';
import { run, type Env } from './git.js';
import type { DiffLine } from './line-diff.js';
import { say } from './say.js';
import { planSkillUpdates, writeSkillUpdate } from './skill-copies.js';
import { runningRelease } from './stamp.js';

export const UPGRADE_USAGE = `usage: nightjar upgrade [--dry-run]

  Brings what an older release copied into this repo up to the running one: the Nightjar section
  in AGENTS.md or CLAUDE.md, and the skills in .claude/skills that init --skills copied. It shows
  each diff, then rewrites each copy you have not edited. A copy you edited, or one with no record
  of its release, is left as it is, with a line on how to update it by hand. A copy a newer release
  wrote is left as it is. It adds nothing the repo does not have.

  --dry-run  print what it would change, and change nothing`;

export interface UpgradeHost {
	readonly cwd: string;
	readonly env: Env;
}

const DIFF_MARK = { add: '+', remove: '-', same: ' ' } as const;
// how many unchanged lines are shown around a change
const CONTEXT = 3;

// The changed lines with a few around each, `…` standing for those left out: a skill is long, and most of it stays.
function printDiff(diff: readonly DiffLine[]): void {
	const near = (at: number) =>
		diff.slice(Math.max(0, at - CONTEXT), at + CONTEXT + 1).some((l) => l.op !== 'same');
	let gap = false;
	for (const [at, line] of diff.entries()) {
		if (!near(at)) {
			gap = true;
			continue;
		}
		if (gap) console.log('  …');
		gap = false;
		console.log(`  ${DIFF_MARK[line.op]} ${line.text}`);
	}
	if (gap) console.log('  …');
}

// One thing to do: a line, the diff under it, and the write that follows, none for a copy left alone.
interface Step {
	readonly line: string;
	readonly diff?: readonly DiffLine[];
	readonly apply?: { readonly what: string; readonly write: () => void };
}

function sectionSteps(root: string, dryRun: boolean): Step[] {
	const held = sectionStanding(root);
	if (held === null || held.standing.newer) return [];
	const left = dryRun ? 'would leave' : 'left';
	// the section is filled from factory.json's Tracker and Signals
	if (!existsSync(join(root, CONFIG_FILE))) {
		if (!held.standing.older) return [];
		return [
			{
				line: `${left} ${held.file} as it is: there is no ${CONFIG_FILE} to fill its Nightjar section from; to update it, run \`nightjar init\` to write one, then \`nightjar upgrade\` again`
			}
		];
	}
	const update = planSectionUpdate(root, loadConfig(root));
	if (update.kind === 'none') return [];
	if (update.kind === 'by-hand') {
		return [
			{
				line: byHandLine(
					update,
					left,
					'the current section, which `nightjar init --dry-run` prints'
				)
			}
		];
	}
	const what = `the Nightjar section in ${update.file}`;
	return [
		{
			line: `${dryRun ? 'would update' : 'updating'} ${what}, untouched since release ${update.standing.release ?? ''} wrote it, as follows:`,
			diff: update.diff,
			apply: { what, write: () => writeSectionUpdate(root, update) }
		}
	];
}

function skillSteps(root: string, dryRun: boolean): Step[] {
	return planSkillUpdates(root).map((update): Step => {
		const { file, standing } = update.copy;
		if (update.kind === 'by-hand') {
			return { line: `${dryRun ? 'would leave' : 'left'} ${file} as it is: ${update.why}` };
		}
		return {
			line: `${dryRun ? 'would update' : 'updating'} ${file}, untouched since release ${standing.release ?? ''} wrote it, as follows:`,
			diff: update.diff,
			apply: { what: file, write: () => writeSkillUpdate(root, update) }
		};
	});
}

export async function runUpgradeCommand(
	argv: readonly string[],
	host: UpgradeHost
): Promise<number> {
	const unknown = argv.find((a) => a !== '--dry-run');
	if (unknown !== undefined) {
		console.error(`nightjar: unknown argument ${unknown}\n\n${UPGRADE_USAGE}`);
		return 2;
	}
	const dryRun = argv.includes('--dry-run');
	const top = await run('git', ['rev-parse', '--show-toplevel'], host.cwd, host.env);
	if (!top.ok) {
		console.error('nightjar: not inside a git checkout; run upgrade in the repo.');
		return 2;
	}
	const root = top.out.trim();
	// every step is planned before any is written, so a factory.json that cannot be read changes nothing
	let steps: Step[];
	try {
		steps = [...sectionSteps(root, dryRun), ...skillSteps(root, dryRun)];
	} catch (fault) {
		if (!(fault instanceof ConfigError)) throw fault;
		console.error(`nightjar: ${fault.message}`);
		return 2;
	}
	if (steps.length === 0) say('nothing to upgrade');
	for (const step of steps) {
		say(step.line);
		if (step.diff !== undefined) printDiff(step.diff);
	}
	if (dryRun) return 0;
	for (const { apply } of steps) {
		if (apply === undefined) continue;
		apply.write();
		say(`updated ${apply.what} to release ${runningRelease()}`);
	}
	return 0;
}
