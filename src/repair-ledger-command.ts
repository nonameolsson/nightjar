// `nightjar repair-ledger [--dry-run]`: sets each line of .factory/runs.jsonl that counted a resumed Session's earlier runs again to its run's own spend (src/ledger-repair.ts), keeping the ledger as it was beside it. It reads .factory/ alone and calls no Tracker, Code host or Coding agent.
import { copyFileSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { logsPath } from './coding-agent.js';
import { run, type Env } from './git.js';
import { ledgerPath } from './ledger.js';
import { repairLedger } from './ledger-repair.js';
import { readFactory } from './status-reader.js';
import { dollars, running } from './view-text.js';

export const REPAIR_LEDGER_USAGE = `usage: nightjar repair-ledger [--dry-run]

  Sets each line of .factory/runs.jsonl that counted a resumed Session's earlier runs again
  (a Quick round or fix round recorded before Nightjar took a resumed run's own spend) to
  what that round spent, read from the Session's Transcript in .factory/logs/. The ledger as
  it was is kept beside it. Run it in the repo, with no run going there.

  --dry-run  print the lines it would change, and change nothing`;

export interface RepairLedgerHost {
	readonly cwd: string;
	readonly env: Env;
	// whether a pid is alive; the machine's own answer unless a spec passes one
	readonly alive?: (pid: number) => boolean;
	// the time, for the name of the copy kept; the clock unless a spec passes one
	readonly now?: () => Date;
}

// The copy of the ledger kept before a repair: runs.jsonl.<UTC time>.bak, beside it.
export const keptPath = (root: string, now: Date) =>
	`${ledgerPath(root)}.${now.toISOString().replace(/[-:]/g, '').replace(/\..*/, '')}.bak`;

const sum = (text: string) =>
	text
		.split('\n')
		.flatMap((line) => {
			try {
				const value: unknown = JSON.parse(line);
				return typeof value === 'object' &&
					value !== null &&
					'costUsd' in value &&
					typeof value.costUsd === 'number'
					? [value.costUsd]
					: [];
			} catch {
				return [];
			}
		})
		.reduce((n, usd) => n + usd, 0);

export async function runRepairLedgerCommand(
	argv: readonly string[],
	host: RepairLedgerHost
): Promise<number> {
	const unknown = argv.find((a) => a !== '--dry-run');
	if (unknown !== undefined) {
		console.error(`nightjar: unknown argument ${unknown}\n\n${REPAIR_LEDGER_USAGE}`);
		return 2;
	}
	const dryRun = argv.includes('--dry-run');
	const top = await run('git', ['rev-parse', '--show-toplevel'], host.cwd, host.env);
	if (!top.ok) {
		console.error('nightjar: not inside a git checkout; run repair-ledger in the repo.');
		return 2;
	}
	const root = top.out.trim();
	// a run appends to the ledger, and a line it adds while the ledger is rewritten would be lost
	const view = readFactory(root, host.alive === undefined ? {} : { alive: host.alive });
	if (!dryRun && running(view)) {
		console.error(
			'nightjar: a run is going in this repo, and it writes to the ledger; stop it, then repair the ledger.'
		);
		return 1;
	}
	let text: string;
	try {
		text = readFileSync(ledgerPath(root), 'utf8');
	} catch {
		console.log('No ledger in .factory/runs.jsonl: nothing to repair.');
		return 0;
	}
	const got = repairLedger(text, (session) => {
		try {
			return readFileSync(join(logsPath(root), `${session}.jsonl`), 'utf8');
		} catch {
			return null;
		}
	});
	for (const r of got.repairs) {
		console.log(`${r.at}  ${r.step}  ${r.session}  ${dollars(r.was)} → ${dollars(r.now)}`);
	}
	if (got.unread.length > 0) {
		console.log(
			`${String(got.unread.length)} Session${got.unread.length === 1 ? '' : 's'} with more than one line ${got.unread.length === 1 ? 'has' : 'have'} no Transcript in .factory/logs/, so ${got.unread.length === 1 ? 'its' : 'their'} lines stay as they are: ${got.unread.join(', ')}`
		);
	}
	if (got.repairs.length === 0) {
		console.log('No line counts a resumed Session twice: nothing to repair.');
		return 0;
	}
	const before = sum(text);
	const after = sum(got.text);
	const lines = `${String(got.repairs.length)} line${got.repairs.length === 1 ? '' : 's'}`;
	if (dryRun) {
		console.log(
			`Would set ${lines} to the round's own spend: the ledger would sum ${dollars(after)}, not ${dollars(before)}. Nothing changed (--dry-run).`
		);
		return 0;
	}
	const kept = keptPath(root, (host.now ?? (() => new Date()))());
	copyFileSync(ledgerPath(root), kept);
	// written whole beside the ledger, then put in its place, so a ledger is never half written
	const next = `${ledgerPath(root)}.repairing`;
	writeFileSync(next, got.text);
	renameSync(next, ledgerPath(root));
	console.log(
		`Set ${lines} to the round's own spend: the ledger sums ${dollars(after)}, not ${dollars(before)}. The ledger as it was is ${kept}.`
	);
	return 0;
}
