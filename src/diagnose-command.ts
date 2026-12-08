// `nightjar diagnose`: a Feature's Case file (src/case-file.ts), printed or written to a file. It reads this machine (.factory/ and git) with no login, and the Tracker and the Code host through their Adapters, which `--offline` skips. Like `nightjar logbook` it posts nothing anywhere.
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { makeAdapters } from './adapters.js';
import type { AzureDevOpsRequest } from './azure-devops/index.js';
import type { Remote } from './case-file-remote.js';
import { gatherCaseFile, renderCaseFile } from './case-file.js';
import { loadConfig } from './config.js';
import { run, type Env } from './git.js';
import type { GhRunner } from './github/api.js';
import { FEATURE_ID } from './logbook-command.js';
import { why } from './say.js';
import { idText } from './view-text.js';

export const DIAGNOSE_USAGE = `usage: nightjar diagnose FEATURE [--out FILE] [--offline]

  FEATURE     print that Feature's Case file: one Markdown document of what Nightjar knows of it (where it stands, its Logbook, the last gate report, refused calls, the end of its failed Sessions, faults, cost, its worktree and branch, what the Tracker and the Code host say, versions), sized and cleaned to paste into a conversation
  --out FILE  write the Case file to FILE instead, and print the file's path
  --offline   make no Tracker or Code host call: the Case file holds this machine alone, and says so in those sections`;

export interface DiagnoseHost {
	readonly cwd: string;
	readonly env: Env;
	// answers every Azure DevOps call; a spec passes a fake Azure DevOps
	readonly request?: AzureDevOpsRequest;
	// runs every `gh` call; a spec passes a fake GitHub
	readonly gh?: GhRunner;
	// whether a pid is alive; the machine's own answer unless a spec passes one
	readonly alive?: (pid: number) => boolean;
	readonly now?: () => Date;
}

interface DiagnoseArgs {
	readonly feature: string;
	readonly out: string | null;
	readonly offline: boolean;
}

// The arguments, or the line that says what is wrong with them.
function parseDiagnoseArgs(argv: readonly string[]): DiagnoseArgs | string {
	let feature: string | undefined;
	let out: string | null = null;
	let offline = false;
	for (let i = 0; i < argv.length; i += 1) {
		const a = argv[i] ?? '';
		if (a === '--out') {
			const value = argv[i + 1];
			if (value === undefined || value.startsWith('--')) return '--out needs a file';
			if (out !== null) return 'choose one --out file';
			out = value;
			i += 1;
		} else if (a === '--offline') {
			offline = true;
		} else if (FEATURE_ID.test(a)) {
			if (feature !== undefined) return 'choose one Feature';
			feature = a.replace(/^#/, '');
		} else return `unknown argument ${a}`;
	}
	if (feature === undefined) return 'say which Feature';
	return { feature, out, offline };
}

// The Adapters that answer the Tracker and Code host reads (`nightjar diagnose`'s and `nightjar mcp`'s), or why there are none: a missing or broken factory.json, or a login the Adapters need to be made. A fault here is no reason to lose the rest of the Case file.
export async function remoteOf(
	root: string,
	host: Omit<DiagnoseHost, 'cwd' | 'alive' | 'now'>
): Promise<Remote> {
	try {
		const config = loadConfig(root);
		const adapters = await makeAdapters(
			config,
			root,
			{ ...host.env, GIT_TERMINAL_PROMPT: '0' },
			{
				...(host.request === undefined ? {} : { request: host.request }),
				...(host.gh === undefined ? {} : { gh: host.gh })
			}
		);
		return { kind: 'hosts', tracker: adapters.tracker, codeHost: adapters.codeHost };
	} catch (fault) {
		return { kind: 'failed', reason: why(fault) };
	}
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
		remote: args.offline ? { kind: 'offline' } : await remoteOf(root, host),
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
		console.error(
			`nightjar: could not write ${path}: ${fault instanceof Error ? fault.message : String(fault)}`
		);
		return 1;
	}
	console.log(path);
	return 0;
}
