// `nightjar diagnose`: a Feature's Case file (src/case-file.ts), printed or written to a file, from this machine alone. Like `nightjar logbook` it needs no login, calls no Tracker or Code host, and posts nothing anywhere.
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gatherCaseFile, renderCaseFile } from './case-file.js';
import { run, type Env } from './git.js';
import { FEATURE_ID } from './logbook-command.js';
import { idText } from './view-text.js';

export const DIAGNOSE_USAGE = `usage: nightjar diagnose FEATURE [--out FILE]

  FEATURE     print that Feature's Case file: one Markdown document of what this machine knows of it (where it stands, its Logbook, the last gate report, refused calls, the end of its failed Sessions, faults, cost, its worktree and branch, versions), sized and cleaned to paste into a conversation
  --out FILE  write the Case file to FILE instead, and print the file's path`;

export interface DiagnoseHost {
	readonly cwd: string;
	readonly env: Env;
	// whether a pid is alive; the machine's own answer unless a spec passes one
	readonly alive?: (pid: number) => boolean;
	readonly now?: () => Date;
}

interface DiagnoseArgs {
	readonly feature: string;
	readonly out: string | null;
}

// The arguments, or the line that says what is wrong with them.
function parseDiagnoseArgs(argv: readonly string[]): DiagnoseArgs | string {
	let feature: string | undefined;
	let out: string | null = null;
	for (let i = 0; i < argv.length; i += 1) {
		const a = argv[i] ?? '';
		if (a === '--out') {
			const value = argv[i + 1];
			if (value === undefined || value.startsWith('--')) return '--out needs a file';
			if (out !== null) return 'choose one --out file';
			out = value;
			i += 1;
		} else if (FEATURE_ID.test(a)) {
			if (feature !== undefined) return 'choose one Feature';
			feature = a.replace(/^#/, '');
		} else return `unknown argument ${a}`;
	}
	if (feature === undefined) return 'say which Feature';
	return { feature, out };
}

export async function runDiagnoseCommand(
	argv: readonly string[],
	host: DiagnoseHost
): Promise<number> {
	const args = parseDiagnoseArgs(argv);
	if (typeof args === 'string') {
		console.error(`nightjar: ${args}\n\n${DIAGNOSE_USAGE}`);
		return 2;
	}
	const top = await run('git', ['rev-parse', '--show-toplevel'], host.cwd, host.env);
	if (!top.ok) {
		console.error('nightjar: not inside a git checkout; run diagnose in the repo.');
		return 2;
	}
	const root = top.out.trim();
	const found = await gatherCaseFile({
		root,
		feature: args.feature,
		env: host.env,
		...(host.alive === undefined ? {} : { alive: host.alive }),
		...(host.now === undefined ? {} : { now: host.now })
	});
	if (found === null) {
		console.error(
			`nightjar: nothing recorded for Feature ${idText(args.feature)} in .factory/; nothing was built for it on this machine.`
		);
		return 1;
	}
	const text = renderCaseFile(found);
	if (args.out === null) {
		console.log(text.trimEnd());
		return 0;
	}
	const path = resolve(host.cwd, args.out);
	try {
		writeFileSync(path, text);
	} catch (fault) {
		console.error(`nightjar: could not write ${path}: ${(fault as Error).message}`);
		return 1;
	}
	console.log(path);
	return 0;
}
