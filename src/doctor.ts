// `nightjar doctor`: runs every check, says how to fix each that fails, and lists what it would build.
import { homedir } from 'node:os';
import { checkMachine, type CheckOptions, type Line, type Ready } from './checks.js';
import type { Env } from './git.js';
import { conflictsPass, dryRun, publishPass } from './queue.js';
import { oneRepo, type RepoReach } from './repo-line.js';
import { recordedRepos } from './repo-record.js';
import { say, why } from './say.js';

const MARKS = { ok: 'ok  ', fail: 'FAIL', skip: 'skip', warn: 'warn' } as const;

// Failures go to stderr, the rest to stdout; a line that wraps is indented under its name.
export function printLines(lines: readonly Line[]): void {
	for (const line of lines) {
		const text = line.detail.split('\n').join('\n        ');
		const out = `  ${MARKS[line.status]}  ${line.name}: ${text}`;
		if (line.status === 'fail') console.error(out);
		else console.log(out);
	}
}

export const failures = (lines: readonly Line[]) => lines.filter((l) => l.status === 'fail').length;

// What it would build, answer feedback on, resolve conflicts on and publish, over the Adapters the checks made ready.
export async function dryRunReady(
	ready: Pick<Ready, 'adapters' | 'assignee' | 'config'> & { readonly env?: Env }
) {
	const { adapters, assignee, config } = ready;
	const own = adapters.repoName;
	// the repos the run would build in, read as the run reads them (docs/adr/0022)
	const reach = (): RepoReach =>
		own === null || adapters.sibling === undefined
			? oneRepo(own ?? '')
			: {
					own,
					others: true,
					recorded: recordedRepos(ready.env?.HOME ?? homedir()).map((r) => r.name),
					...(adapters.ownerReach === undefined ? {} : { owner: true })
				};
	const publish = publishPass(config.publish, adapters.codeHost, config.conflicts);
	// the pass's own fix never runs in a dry run; only its drafts are listed
	const conflicts = conflictsPass(config.conflicts, adapters.codeHost, () =>
		Promise.reject(new Error('a dry run resolves nothing'))
	);
	await dryRun({
		tracker: adapters.tracker,
		codeHost: adapters.codeHost,
		person: assignee,
		...(own === null ? {} : { reach }),
		say,
		...(conflicts === null ? {} : { conflicts }),
		...(publish === null ? {} : { publish })
	});
}

export async function runDoctor(options: Omit<CheckOptions, 'failFast'>): Promise<number> {
	const checked = await checkMachine({ ...options, failFast: false });
	printLines(checked.lines);
	const failed = failures(checked.lines);
	if (checked.ready === null) {
		const count = failed === 1 ? '1 check' : `${String(failed)} checks`;
		console.error(`nightjar: ${count} failed; fix it, then run \`nightjar doctor\` again.`);
		return 2;
	}
	try {
		await dryRunReady(checked.ready);
	} catch (fault) {
		console.error(`  FAIL  Features: ${why(fault)}`);
		return 2;
	}
	// a broken Workflow or Source stops no build, but doctor says so in its code
	if (failed > 0) {
		const broken = checked.lines.filter((l) => l.status === 'fail');
		// a line of neither a Workflow nor a Source is `issueStatus`'s: its write fails, and no build stops
		const own = broken.filter((l) => l.only === undefined && l.source === undefined);
		if (own.length === broken.length) {
			console.error(
				'nightjar: issueStatus cannot be written; fix it, then run `nightjar doctor` again.'
			);
			return 2;
		}
		const sources = broken.filter((l) => l.source !== undefined).length;
		const what =
			sources === 0
				? 'a Workflow'
				: sources === broken.length - own.length
					? 'a Source'
					: 'a Workflow or Source';
		console.error(`nightjar: ${what} cannot run; fix it, then run \`nightjar doctor\` again.`);
		return 2;
	}
	return 0;
}
