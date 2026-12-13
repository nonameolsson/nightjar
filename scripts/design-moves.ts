// Fails a branch that changes the stylesheet, src/ui-style.ts or a CSS file in src/styles/, and leaves DESIGN.md as it was. `src/ui-style.spec.ts` holds that the colours match; this holds that the rest of DESIGN.md moves with the stylesheet (CODING_STANDARDS.md).
import { execFileSync } from 'node:child_process';

export interface Verdict {
	readonly ok: boolean;
	readonly message: string;
}

const STYLE = 'src/ui-style.ts';
const SHEETS = 'src/styles/';
const DESIGN = 'DESIGN.md';

const git = (cwd: string, args: readonly string[]) =>
	execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

const tryGit = (cwd: string, args: readonly string[]): string | null => {
	try {
		return git(cwd, args);
	} catch {
		return null;
	}
};

// The base is the merge base of HEAD with origin/main, or with the branch DESIGN_BASE names; the diff runs from it to the working tree, so a change not yet committed counts.
export function designMoves(cwd: string, against = 'origin/main'): Verdict {
	const pass = (message: string): Verdict => ({ ok: true, message: `design check: ${message}` });
	if (tryGit(cwd, ['rev-parse', '--verify', '--quiet', `${against}^{commit}`]) === null) {
		return pass(`no ${against} to compare with, so there is no base and nothing to check.`);
	}
	const base = tryGit(cwd, ['merge-base', 'HEAD', against])?.trim();
	if (base === undefined || base === '') {
		return pass(`HEAD shares no commit with ${against}, so there is no base and nothing to check.`);
	}
	const touched = new Set(
		[
			...git(cwd, ['diff', '--name-only', '--no-renames', '-z', base, '--']).split('\0'),
			...git(cwd, ['ls-files', '--others', '--exclude-standard', '-z']).split('\0')
		].filter(Boolean)
	);
	const sheets = [...touched].filter((file) => file === STYLE || file.startsWith(SHEETS));
	if (sheets.length === 0 || touched.has(DESIGN)) {
		return pass(`the stylesheet (${STYLE}, ${SHEETS}) and ${DESIGN} move together.`);
	}
	return {
		ok: false,
		message: [
			`design check: this branch changes ${sheets.join(', ')} since ${base.slice(0, 7)} (its merge base with ${against}) and not ${DESIGN}.`,
			'',
			`Update ${DESIGN} for what the stylesheet change alters (its colours, type, spacing, components or rules).`,
			`If the change alters nothing ${DESIGN} describes, say so by making a small edit there that records it, or by changing the page it describes.`
		].join('\n')
	};
}

if (import.meta.filename === process.argv[1]) {
	const base = process.env['DESIGN_BASE'];
	const verdict = designMoves(process.cwd(), base === undefined || base === '' ? undefined : base);
	if (verdict.ok) console.log(verdict.message);
	else {
		console.error(verdict.message);
		process.exit(1);
	}
}
