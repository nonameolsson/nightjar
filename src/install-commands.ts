// The install commands that cannot fetch anything in a sandboxed Session, so they belong in `setup`.
const INSTALLS: readonly (readonly string[])[] = [
	['npm', 'install'],
	['npm', 'ci'],
	['pnpm', 'install'],
	['bun', 'install'],
	['pip', 'install'],
	['uv', 'sync'],
	['uv', 'pip'],
	['poetry', 'install'],
	['bundle', 'install'],
	['go', 'mod', 'download'],
	['cargo', 'fetch'],
	['composer', 'install']
];

// flags that make `yarn` say something about itself instead of installing
const YARN_LOOK_ALIKES = ['--version', '-v', '--help', '-h'];

// `yarn` alone installs, and so does `yarn` with install flags; `yarn test` runs a script
function yarnInstalls(args: readonly string[]): boolean {
	const first = args[0];
	if (first === undefined || first === 'install') return true;
	return first.startsWith('-') && !args.some((arg) => YARN_LOOK_ALIKES.includes(arg));
}

// Whether an allowedCommands pattern runs an install command, bare or with arguments.
export function installs(pattern: string): boolean {
	// the legacy `npm install:*` spells the same as `npm install *`
	const words = pattern.trim().replace(/:\*$/, ' *').split(/\s+/);
	if (words[0] === 'yarn') return yarnInstalls(words.slice(1));
	return INSTALLS.some((install) => install.every((word, i) => words[i] === word));
}

export type Stack = 'node' | 'python';

// the stacks that install nothing on demand, by the word their commands start with
const STACKS: Readonly<Record<string, Stack>> = {
	npm: 'node',
	pnpm: 'node',
	yarn: 'node',
	bun: 'node',
	pip: 'python',
	uv: 'python',
	poetry: 'python'
};

// The stacks a check installs for itself: by an install command among its parts, or by `uv run`, which installs before it runs.
export function installedByCheck(check: string): ReadonlySet<Stack> {
	const found = new Set<Stack>();
	// quoted text and an escaped character stay with their command, so a `;` inside them starts no other
	const parts = check.match(
		/(?:\\[\s\S]|"(?:\\[\s\S]|[^"\\])*"|'[^']*'|(?<!&)&(?!&)|[^\\"'&;|\n()])+/g
	);
	for (const part of parts ?? []) {
		const command = part
			.trim()
			// the variables set for this one command, quoted values and all, and the other ways to call pip
			.replace(/^(?:\w+=(?:"(?:\\.|[^"\\])*"|'[^']*'|[^\s"'])*\s+)+/, '')
			.replace(/^(?:python3?\s+-m\s+pip|pip3)(?=\s)/, 'pip');
		const [first = '', second] = command.split(/\s+/);
		const stack = STACKS[first];
		if (stack !== undefined && (installs(command) || (first === 'uv' && second === 'run')))
			found.add(stack);
	}
	return found;
}
