// The tests a Feature edited or deleted that no Ticket asked it to change (#463, decided in #374): flagged in the draft, never refused. A check file no Ticket asked to change is a Tripwire now (`tripwires.ts`, docs/adr/0050).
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
export function namesFile(text: string, path: string): boolean {
	if (text.includes(path)) return true;
	const name = basename(path).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	return new RegExp(`(^|[^\\w./-])${name}($|[^\\w/-])`).test(text);
}

export interface Unasked {
	readonly file: string;
}

// The tests to flag, sorted: a test the branch changed or deleted that was on its base (a test the branch only adds weakens none), unless a Ticket's text names it.
export function unaskedChanges(edited: readonly string[], texts: readonly string[]): Unasked[] {
	return [...new Set(edited)]
		.sort()
		.filter((file) => isTestFile(file) && !texts.some((t) => namesFile(t, file)))
		.map((file) => ({ file }));
}

// The draft's section for them; null when there are none.
export function unaskedSection(found: readonly Unasked[]): string | null {
	if (found.length === 0) return null;
	const lines = found.map((u) => `- \`${u.file}\``);
	return `## Tests no Ticket asked to change\n\nThe branch edits or deletes these tests, and no Ticket names them. Nothing was refused and the Review's verdict is unchanged: check that each still holds the code to what it did before.\n\n${lines.join('\n')}`;
}
