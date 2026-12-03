// Test runners a Session would run on one file or one test, which an exact pattern refuses.
const RUNNERS: readonly (readonly string[])[] = [
	['npm', 'test'],
	['npm', 'run', 'test'],
	['pnpm', 'test'],
	['pnpm', 'run', 'test'],
	['yarn', 'test'],
	['yarn', 'run', 'test'],
	['bun', 'test'],
	['bun', 'run', 'test'],
	['npx', 'vitest'],
	['npx', 'jest'],
	['vitest'],
	['jest'],
	['pytest'],
	['python', '-m', 'pytest'],
	['uv', 'run', 'pytest'],
	['go', 'test'],
	['cargo', 'test'],
	['bundle', 'exec', 'rspec'],
	['rspec'],
	['mix', 'test'],
	['dotnet', 'test']
];

const wordsOf = (pattern: string) => pattern.trim().replace(/:\*$/, ' *').split(/\s+/);

const startsWith = (words: readonly string[], prefix: readonly string[]) =>
	prefix.every((word, i) => words[i] === word);

// npm passes arguments on to a script only after `--`
const widened = (runner: readonly string[]) =>
	`${runner.join(' ')}${runner[0] === 'npm' ? ' -- *' : ' *'}`;

// The pattern to suggest when `pattern` runs a test runner exactly as written and nothing in `all` lets a Session add arguments to it; else null.
export function narrowRunner(pattern: string, all: readonly string[]): string | null {
	const words = wordsOf(pattern);
	if (words.includes('*')) return null;
	const runner = RUNNERS.find((r) => startsWith(words, r));
	if (runner === undefined) return null;
	// `npm *` and `npm test -- *` both let a Session add arguments to `npm test`
	const widens = all.some((other) => {
		const w = wordsOf(other);
		const star = w.indexOf('*');
		if (star === -1) return false;
		const before = w.slice(0, star);
		return startsWith(runner, before) || startsWith(before, runner);
	});
	return widens ? null : widened(runner);
}
