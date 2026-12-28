// How much a repo's check verifies, read from its files and never by running them: `init` and `doctor` warn about a check that can never fail, and `doctor` about a test, lint or typecheck command that nothing runs.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { detectGuards, scriptsOf } from './detect-check.js';

// `true` and `:` always exit zero.
export const neverFails = (command: string) => command === 'true' || command === ':';

// What a command line runs, as far as it can be read.
interface Reach {
	// the scripts and targets followed, such as `script lint` or `make lint`
	readonly names: Set<string>;
	// the scripts called by name, each followed once with its hooks; one that ran only as a hook is not among them
	readonly called: Set<string>;
	// the known tools run, such as `eslint` or `cargo test`
	readonly tools: Set<string>;
	// something runs that cannot be read through, such as a shell script
	opaque: boolean;
}

interface Repo {
	readonly scripts: ReadonlyMap<string, string>;
	readonly make: string | null;
	readonly just: string | null;
}

// Tools that run no other command of the repo, so a line that names one is read through.
const TOOLS = new Set(
	[
		'ava black cypress esbuild eslint flake8 golangci-lint isort jest mocha mypy oxlint',
		'phpstan phpunit playwright prettier pylint pyright pytest rollup rspec rubocop shellcheck',
		'standard stylelint svelte-check tap tsc tsup vite vitest vue-tsc webpack xo'
	].flatMap((line) => line.split(' '))
);

// Tools whose first argument says what they run.
const SUBCOMMANDS = new Map(
	Object.entries({
		biome: ['check', 'ci', 'format', 'lint'],
		cargo: ['build', 'check', 'clippy', 'fmt', 'nextest', 'test'],
		deno: ['check', 'fmt', 'lint', 'test'],
		go: ['build', 'fmt', 'test', 'vet'],
		next: ['build', 'lint'],
		ruff: ['check', 'format']
	})
);

// Tools that do the work of others too: `biome check` and `biome ci` both lint and check the format.
const COVERS = new Map([
	['biome check', ['biome ci', 'biome format', 'biome lint']],
	['biome ci', ['biome check', 'biome format', 'biome lint']]
]);

// Commands that verify nothing and run nothing else.
const INERT = new Set([
	':',
	'cp',
	'echo',
	'exit',
	'false',
	'mkdir',
	'printf',
	'rimraf',
	'rm',
	'true'
]);

// A flag that runs the command in another folder or package.
const ELSEWHERE =
	/^(-C|-F|-r|-w|-ws|--cwd|--dir|--directory|--file|--filter|--justfile|--prefix|--recursive|--workspaces?|-f)(=|$)/;

// an operator, a comment, or a word, whose quoted and bare parts run together, as in `CI="true"`
const TOKEN =
	/\$\(|&&|\|\||\d*>{1,2}&\d*|&>{1,2}|\d*>{1,2}|<|[;|&\n()`]|#[^\n]*|(?:"(?:\\.|[^"\\])*"|'[^']*'|[^\s"';|&<>()`]+)+/g;
const REDIRECT = /^(\d*|&)[<>]/;
const QUOTED = /"(?:\\.|[^"\\])*"|'[^']*'/g;
// a substitution inside double quotes still runs
const substitutes = (word: string) =>
	(word.match(QUOTED) ?? []).some((q) => q.startsWith('"') && /\$\(|`/.test(q));

// The simple commands of a line, each as its words; a subshell or a substitution cannot be read.
function commandsIn(line: string, reach: Reach): string[][] {
	const commands: string[][] = [[]];
	let redirected = false;
	for (const [token] of line.replace(/\\\r?\n/g, ' ').matchAll(TOKEN)) {
		if (token.startsWith('#')) continue;
		if (['&&', '||', ';', '|', '&', '\n'].includes(token)) {
			commands.push([]);
		} else if (['(', ')', '`', '$('].includes(token) || substitutes(token)) {
			reach.opaque = true;
		} else if (/^\d*>{1,2}&\d+$/.test(token)) {
			continue;
		} else if (REDIRECT.test(token)) {
			redirected = true;
		} else if (redirected) {
			redirected = false;
		} else {
			commands.at(-1)?.push(token.replace(/^(["'])(.*)\1$/s, '$2'));
		}
	}
	return commands;
}

function followLine(repo: Repo, line: string, reach: Reach): void {
	for (const words of commandsIn(line, reach)) follow(repo, words, reach);
}

function follow(repo: Repo, words: readonly string[], reach: Reach): void {
	const start = words.findIndex((w) => !/^[A-Za-z_]\w*=/.test(w));
	if (start === -1) return;
	const [first = '', ...args] = words.slice(start);
	const head = first.replace(/^(\.\/)?node_modules\/\.bin\//, '');
	const sub = args[0] ?? '';
	if (head === 'npm' || head === 'pnpm' || head === 'yarn' || head === 'bun') {
		packageCommand(repo, head, args, reach);
	} else if (head === 'npx' || head === 'bunx') {
		const at = args.findIndex((a) => !a.startsWith('-'));
		// `-p` names a package and leaves which of its commands runs to the next word
		if (at === -1 || args.slice(0, at).some((a) => /^(-p|--package|-c|--call)/.test(a)))
			reach.opaque = true;
		else follow(repo, args.slice(at), reach);
	} else if (head === 'cross-env' || head === 'env' || head === 'time') {
		follow(repo, args, reach);
	} else if (
		(['pipenv', 'poetry', 'uv'].includes(head) && sub === 'run') ||
		(head === 'bundle' && sub === 'exec') ||
		((head === 'python' || head === 'python3') && sub === '-m')
	) {
		follow(repo, args.slice(1), reach);
	} else if (head === 'make' || head === 'just') {
		targets(repo, head, args, reach);
	} else if (head === 'run-s' || head === 'run-p' || head === 'npm-run-all') {
		matching(repo, args, reach);
	} else if (head === 'node') {
		if (args.includes('--test')) reach.tools.add('node --test');
		else reach.opaque = true;
	} else if (TOOLS.has(head)) {
		reach.tools.add(head);
	} else if (SUBCOMMANDS.get(head)?.includes(sub) === true) {
		reach.tools.add(`${head} ${sub}`);
	} else if (!INERT.has(head)) {
		reach.opaque = true;
	}
}

function packageCommand(
	repo: Repo,
	pm: 'npm' | 'pnpm' | 'yarn' | 'bun',
	args: readonly string[],
	reach: Reach
): void {
	const end = args.indexOf('--');
	if ((end === -1 ? args : args.slice(0, end)).some((a) => ELSEWHERE.test(a))) {
		reach.opaque = true;
		return;
	}
	const at = args.findIndex((a) => !a.startsWith('-'));
	// `yarn` alone installs
	if (at === -1) return;
	const [sub = '', ...more] = args.slice(at);
	// under pnpm and yarn, `ci` names a script
	if (sub === 'install' || sub === 'i' || (sub === 'ci' && (pm === 'npm' || pm === 'bun'))) return;
	if (sub === 'exec' || sub === 'x') {
		follow(
			repo,
			more.filter((a, i) => i > 0 || a !== '--'),
			reach
		);
	} else if (pm === 'bun' && sub === 'test') {
		reach.tools.add('bun test');
	} else if (sub === 'run' || sub === 'run-script') {
		const name = more.find((a) => !a.startsWith('-'));
		if (name === undefined) return;
		if (repo.scripts.has(name)) script(repo, name, reach);
		else if (pm === 'npm') reach.opaque = true;
		else follow(repo, more.slice(more.indexOf(name)), reach);
	} else if (pm === 'npm') {
		const name = sub === 't' || sub === 'tst' ? 'test' : sub;
		if (name === 'test' || name === 'start') script(repo, name, reach);
		else reach.opaque = true;
	} else if (repo.scripts.has(sub)) {
		script(repo, sub, reach);
	} else {
		// pnpm, yarn and bun run a package's binary by its name
		follow(repo, [sub, ...more], reach);
	}
}

// A script of package.json, with the `pre` and `post` scripts a package manager runs around it.
function script(repo: Repo, name: string, reach: Reach): void {
	if (!repo.scripts.has(name)) {
		reach.opaque = true;
		return;
	}
	if (reach.called.has(name)) return;
	reach.called.add(name);
	for (const each of [name, `pre${name}`, `post${name}`]) {
		const body = repo.scripts.get(each);
		if (body === undefined) continue;
		reach.names.add(`script ${each}`);
		followLine(repo, body, reach);
	}
}

// The scripts `run-s` and its like name, where `*` stands for one part between colons and `**` for any.
function matching(repo: Repo, args: readonly string[], reach: Reach): void {
	for (const pattern of args.filter((a) => !a.startsWith('-'))) {
		const source = pattern
			.replace(/[.+?^${}()|[\]\\]/g, '\\$&')
			.replace(/\*\*|\*/g, (stars) => (stars === '*' ? '[^:]*' : '.*'));
		const found = [...repo.scripts.keys()].filter((n) => new RegExp(`^${source}$`).test(n));
		if (found.length === 0) reach.opaque = true;
		for (const name of found) script(repo, name, reach);
	}
}

function targets(repo: Repo, tool: 'make' | 'just', args: readonly string[], reach: Reach): void {
	const names = args.filter((a) => !a.startsWith('-') && !a.includes('='));
	// the default target goes unread
	if (names.length === 0 || args.some((a) => ELSEWHERE.test(a))) reach.opaque = true;
	else for (const name of names) targetNamed(repo, tool, name, reach);
}

function targetNamed(repo: Repo, tool: 'make' | 'just', name: string, reach: Reach): void {
	if (reach.names.has(`${tool} ${name}`)) return;
	const rule = ruleOf(repo[tool], name);
	if (rule === null) {
		reach.opaque = true;
		return;
	}
	reach.names.add(`${tool} ${name}`);
	for (const need of rule.needs) targetNamed(repo, tool, need, reach);
	for (const raw of rule.recipe) {
		const line = raw.replace(/^\s*[@+-]*/, '').replace(/\$[({]MAKE[)}]/g, 'make');
		// a variable or a shebang recipe may run anything
		if (/\$[({]|\$[A-Za-z@<^*]|\{\{|^#!/.test(line)) reach.opaque = true;
		else followLine(repo, line, reach);
	}
}

// The prerequisites and recipe lines of every rule for `name`; null when the file has none.
function ruleOf(text: string | null, name: string) {
	if (text === null) return null;
	const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const head = new RegExp(`^${escaped}\\s*::?(?!:?=)([^#;]*)(?:;(.*))?`);
	const lines = text.replace(/\\\r?\n/g, ' ').split(/\r?\n/);
	const needs: string[] = [];
	const recipe: string[] = [];
	let found = false;
	let within = false;
	for (const line of lines) {
		const rule = head.exec(line);
		if (rule !== null) {
			found = within = true;
			needs.push(...(rule[1] ?? '').split(/\s+/).filter((w) => w !== '' && w !== '|'));
			if (rule[2] !== undefined) recipe.push(rule[2]);
		} else if (within && /^(\s|(ifn?(eq|def)|else|endif)\b)/.test(line)) {
			// a conditional is kept as a line, which cannot be read through
			recipe.push(line);
		} else if (line !== '' && !line.startsWith('#')) {
			within = false;
		}
	}
	return found ? { needs, recipe } : null;
}

function reachOf(repo: Repo, commands: readonly string[]): Reach {
	const reach: Reach = { names: new Set(), called: new Set(), tools: new Set(), opaque: false };
	for (const command of commands) followLine(repo, command, reach);
	return reach;
}

const covered = (tools: ReadonlySet<string>) =>
	[...tools].flatMap((t) => [t, ...(COVERS.get(t) ?? [])]);

// The commands of one name, each from its own file, that `reached` does not run. One is run when `reached` holds its script or target, or runs every tool it runs or one that covers it. One that cannot be read through may do the work of another, so it is named only when nothing of its name runs or can be read.
function unrunOf(repo: Repo, reached: Reach, commands: readonly string[]): string[] {
	const done = new Set(covered(reached.tools));
	const unrun: string[] = [];
	let anyRun = false;
	for (const command of commands) {
		const own = reachOf(repo, [command]);
		const [name] = own.names;
		const readable = !own.opaque && own.tools.size > 0;
		if (
			(name !== undefined && reached.names.has(name)) ||
			(readable && [...own.tools].every((t) => done.has(t)))
		) {
			anyRun = true;
		} else if (readable) {
			unrun.push(command);
			// a later command that only does the same work is not named too
			for (const tool of covered(own.tools)) done.add(tool);
		}
	}
	return unrun.length > 0 || anyRun ? unrun : commands.slice(0, 1);
}

function readRepo(root: string): Repo {
	const read = (file: string) => {
		try {
			return readFileSync(join(root, file), 'utf8');
		} catch {
			return null;
		}
	};
	return {
		scripts: scriptsOf(root),
		make: read('Makefile'),
		just: read('justfile') ?? read('Justfile')
	};
}

// The repo's test, lint and typecheck commands that none of `commands` runs; none when one of them runs something that cannot be read through, as that may run anything.
export function unrunGuards(root: string, commands: readonly string[]): string[] {
	const repo = readRepo(root);
	const reached = reachOf(repo, commands);
	if (reached.opaque) return [];
	return detectGuards(root).flatMap((forms) =>
		unrunOf(
			repo,
			reached,
			forms.map((form) => form.command)
		)
	);
}
