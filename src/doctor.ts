// `nightjar doctor`: runs every check, says how to fix each that fails, and lists what it would build.
import { reachOf, type Adapters } from './adapters.js';
import { handBackWhy } from './claim.js';
import { CONFIG_FILE } from './config.js';
import { checkMachine, type CheckOptions, type Line, type Ready } from './checks.js';
import { fileLogbook } from './logbook.js';
import { conflictsPass, dryRun, publishPass, type TestMergesOf } from './queue.js';
import { say, why } from './say.js';
import { testMerges } from './test-merges.js';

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

// What it would build, answer feedback on, resolve conflicts on and publish, over the Adapters the checks made ready; `merges` gives the test merges, git's own when left out.
export async function dryRunReady(
	ready: Pick<Ready, 'root' | 'baseBranch' | 'env' | 'adapters' | 'assignee' | 'config'>,
	merges: TestMergesOf = (pulls, before) =>
		testMerges(ready.root, ready.baseBranch, pulls, ready.env, before)
) {
	const { adapters, assignee, config } = ready;
	const { tracker, codeHost } = adapters;
	const reach = reachOf(adapters);
	const workflows = Object.keys(config.workflows ?? {});
	const publish = publishPass(config.publish, adapters.codeHost, config.conflicts);
	// the pass's own fix never runs in a dry run; only its drafts are listed
	const conflicts = conflictsPass(
		config.conflicts,
		adapters.codeHost,
		() => Promise.reject(new Error('a dry run resolves nothing')),
		{ name: adapters.repoName ?? adapters.repo, testMerges: merges }
	);
	await dryRun({
		tracker,
		codeHost,
		person: assignee,
		logbook: fileLogbook(ready.root),
		...(reach === null ? {} : { reach: () => reach }),
		handBack: (feature) =>
			handBackWhy({ tracker, codeHost, workflows, reach: reach ?? undefined }, feature),
		say,
		...(conflicts === null ? {} : { conflicts }),
		...(publish === null ? {} : { publish })
	});
}

const countOf = (n: number, what: string) => `${String(n)} ${what}${n === 1 ? '' : 's'}`;

// With `tracker.reach` "owner", the line on the Signal labels of each repo of the owner that holds Features (docs/adr/0026): GitHub keeps labels per repo, and a run creates none, so a repo lacking one is where the Go cannot be given yet. A warning, which `nightjar init` run in that repo clears; reading is all this does.
export async function signalLines(adapters: Adapters): Promise<readonly Line[]> {
	const { auditSignals, ownerReach } = adapters;
	if (auditSignals === undefined || ownerReach === undefined) return [];
	const name = 'Signal labels';
	try {
		const { checked, gaps } = await auditSignals();
		if (gaps.length === 0) {
			const detail =
				checked.length === 0
					? `no repo of ${ownerReach} has a committed ${CONFIG_FILE} yet, so there is none to check`
					: `every Signal label is on ${countOf(checked.length, 'repo')} of ${ownerReach} with a ${CONFIG_FILE}: ${checked.join(', ')}`;
			return [{ name, status: 'ok', detail, summary: null }];
		}
		const lacking = gaps.map((g) => `${g.repo}: ${g.missing.join(', ')}`).join('\n');
		return [
			{
				name,
				status: 'warn',
				detail: `${countOf(gaps.length, 'repo')} of ${ownerReach} with a ${CONFIG_FILE} lack${gaps.length === 1 ? 's' : ''} a Signal label, so the Go cannot be given there yet; run \`nightjar init\` in each to create them:\n${lacking}`,
				summary: null
			}
		];
	} catch (fault) {
		return [
			{
				name,
				status: 'warn',
				detail: `could not read the repos of ${ownerReach}: ${why(fault)}`,
				summary: null
			}
		];
	}
}

export async function runDoctor(options: Omit<CheckOptions, 'failFast'>): Promise<number> {
	// doctor alone reads each alertmanager Source, to list the groups it takes now, and asks each profile for its account
	const checked = await checkMachine({
		...options,
		failFast: false,
		readsSources: true,
		listsProfiles: true
	});
	printLines(checked.lines);
	if (checked.adapters !== null && checked.trackerOk) {
		printLines(await signalLines(checked.adapters));
	}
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
