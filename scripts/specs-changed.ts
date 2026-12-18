// Fails a branch that adds or changes a module under src/ with behaviour and leaves the *.spec.ts beside it as it was (CODING_STANDARDS.md, "Specs beside code"). `specs-beside.spec.ts` holds that each module has a spec; this holds that they change together.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GRANDFATHERED, hasBehaviour, isSource, NO_SPEC_CHANGE, specOf } from './specs-beside.js';

export interface Verdict {
	readonly ok: boolean;
	readonly message: string;
}

const git = (cwd: string, args: readonly string[]) =>
	execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

const tryGit = (cwd: string, args: readonly string[]): string | null => {
	try {
		return git(cwd, args);
	} catch {
		return null;
	}
};

// The base is the merge base of HEAD with origin/main, or with the branch SPECS_BASE names; the diff runs from it to the working tree, so a change not yet committed counts. `noSpecChange` is the allowlist, NO_SPEC_CHANGE unless a spec passes its own.
export function specsChanged(
	cwd: string,
	against = 'origin/main',
	noSpecChange: Readonly<Record<string, string>> = NO_SPEC_CHANGE
): Verdict {
	const pass = (message: string): Verdict => ({ ok: true, message: `specs check: ${message}` });
	if (tryGit(cwd, ['rev-parse', '--verify', '--quiet', `${against}^{commit}`]) === null) {
		const shallow = tryGit(cwd, ['rev-parse', '--is-shallow-repository'])?.trim() === 'true';
		return pass(
			`no ${against} to compare with${shallow ? ' in this shallow clone' : ''}, so there is no base and nothing to check.`
		);
	}
	const base = tryGit(cwd, ['merge-base', 'HEAD', against])?.trim();
	if (base === undefined || base === '') {
		return pass(
			`HEAD shares no commit with ${against} in this clone (a shallow one?), so there is no base and nothing to check.`
		);
	}
	// every path the branch touched, a deleted one included: a spec that was deleted changed
	const touched = new Set(
		[
			...git(cwd, ['diff', '--name-only', '--no-renames', '-z', base, '--']).split('\0'),
			...git(cwd, ['ls-files', '--others', '--exclude-standard', '-z']).split('\0')
		].filter(Boolean)
	);
	const missing = [...touched]
		.filter(
			(path) => isSource(path) && !GRANDFATHERED.has(path) && !Object.hasOwn(noSpecChange, path)
		)
		.filter((path) => existsSync(join(cwd, path)))
		.filter((path) => hasBehaviour(readFileSync(join(cwd, path), 'utf8')))
		.filter((path) => !touched.has(specOf(path)))
		.sort();
	if (missing.length === 0) {
		return pass('every module this branch changes has its spec changed beside it.');
	}
	const lines = [
		`specs check: this branch changes ${missing.length === 1 ? 'a module' : 'modules'} under src/ since ${base.slice(0, 7)} (its merge base with ${against}) and not the spec beside ${missing.length === 1 ? 'it' : 'each'}:`,
		''
	];
	for (const path of missing) {
		lines.push(
			`  ${path}`,
			`    expects ${specOf(path)}${existsSync(join(cwd, specOf(path))) ? '' : ' (it does not exist yet)'}`
		);
	}
	lines.push(
		'',
		'Pay for it in one of two ways:',
		'  1. Add or change a spec in the *.spec.ts beside the module, for the behaviour the change adds or alters.',
		'  2. Or, when the change cannot alter what the spec holds, add the module to NO_SPEC_CHANGE in scripts/specs-beside.ts with the reason.'
	);
	return { ok: false, message: lines.join('\n') };
}

if (import.meta.filename === process.argv[1]) {
	const base = process.env['SPECS_BASE'];
	const verdict = specsChanged(process.cwd(), base === undefined || base === '' ? undefined : base);
	if (verdict.ok) console.log(verdict.message);
	else {
		console.error(verdict.message);
		process.exit(1);
	}
}
