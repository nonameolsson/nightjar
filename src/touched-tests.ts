// The tests and check files a Feature changed that no Ticket asked it to change (#463, decided in #374): flagged in the draft, never refused.
import { basename } from 'node:path';

// A test file by the names the common runners give one: `a.spec.ts`, `a.test.js`, `a_test.go`, `test_a.py`, or any file under a `__tests__`, `test`, `tests` or `spec` folder.
export function isTestFile(path: string): boolean {
	const name = basename(path);
	if (/\.(spec|test)\.[^/]+$/.test(name)) return true;
	if (/_(test|spec)\.[^/.]+$/.test(name) || /^test_.+\.py$/.test(name)) return true;
	return path
		.split('/')
		.slice(0, -1)
		.some((dir) => /^(__tests__|tests?|spec)$/.test(dir));
}

// The files a check reads to decide what it runs and how strictly: the scripts in `package.json`, and the config of the common test runners, linters, formatters and type checkers.
const CHECK_FILES = [
	/^package\.json$/,
	/^tsconfig(\..+)?\.json$/,
	/^(vitest|vite|jest|playwright|cypress|karma|eslint|prettier|babel|stylelint)\.config\.[^/]+$/,
	/^\.(eslintrc|prettierrc|stylelintrc|mocharc|babelrc)(\..+)?$/,
	/^\.(eslintignore|prettierignore)$/,
	/^(pytest\.ini|tox\.ini|setup\.cfg|conftest\.py|pyproject\.toml|ruff\.toml|\.ruff\.toml|mypy\.ini)$/,
	/^\.golangci\.(ya?ml|toml|json)$/,
	/^(Makefile|justfile|Taskfile\.ya?ml)$/
];

export function isCheckFile(path: string): boolean {
	const name = basename(path);
	return CHECK_FILES.some((re) => re.test(name));
}

// Whether a Ticket's text names the file: its path, or its name standing on its own, as `build.spec.ts` in a sentence.
function names(text: string, path: string): boolean {
	if (text.includes(path)) return true;
	const name = basename(path).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	return new RegExp(`(^|[^\\w./-])${name}($|[^\\w/-])`).test(text);
}

export interface Unasked {
	readonly file: string;
	readonly kind: 'test' | 'check';
}

// The files to flag, sorted: a test the branch changed or deleted that was on its base (a test the branch only adds weakens none), and a check file the branch changed in any way, added ones too; each unless a Ticket's text names it.
export function unaskedChanges(
	changed: readonly string[],
	edited: readonly string[],
	texts: readonly string[]
): Unasked[] {
	const before = new Set(edited);
	const asked = (file: string) => texts.some((t) => names(t, file));
	const found: Unasked[] = [];
	for (const file of [...new Set([...changed, ...edited])].sort()) {
		if (asked(file)) continue;
		if (isCheckFile(file)) found.push({ file, kind: 'check' });
		else if (before.has(file) && isTestFile(file)) found.push({ file, kind: 'test' });
	}
	return found;
}

// The draft's section for them; null when there are none.
export function unaskedSection(found: readonly Unasked[]): string | null {
	if (found.length === 0) return null;
	const lines = found.map(
		(u) => `- \`${u.file}\` (${u.kind === 'test' ? 'a test' : 'a file the check reads'})`
	);
	return `## Tests and check files no Ticket asked to change\n\nThe branch changes these, and no Ticket names them. Nothing was refused and the Review's verdict is unchanged: check that each still holds the code to what it did before.\n\n${lines.join('\n')}`;
}
