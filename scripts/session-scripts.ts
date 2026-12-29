// What a package.json script runs, as scripts/session-scripts.spec.ts reads it.

// the scripts a command line runs through npm
export const named = (command: string): string[] =>
	[
		...command.matchAll(/\bnpm (?:-\S+ )*(?:(?:run|run-script) (?:-\S+ )*([\w:.-]+)|(test)\b)/g)
	].map((m) => m[1] ?? m[2] ?? '');

// every script `roots` run, themselves included, with the `pre` and `post` scripts npm runs around each
export function reached(scripts: Record<string, string>, roots: readonly string[]): string[] {
	const found = new Set<string>();
	const visit = (name: string): void => {
		const command = scripts[name];
		if (command === undefined || found.has(name)) return;
		found.add(name);
		for (const next of [`pre${name}`, `post${name}`, ...named(command)]) visit(next);
	};
	for (const root of roots) visit(root);
	return [...found];
}

// does any command of the line start the `tsx` command, through `npx` or `exec` too?
export const startsTsx = (command: string): boolean =>
	command
		// what is quoted or escaped starts no command and ends none
		.replace(/\\.|"(?:\\.|[^"\\])*"|'[^']*'/g, '_')

		.split(/[;&|()\n]/)
		.some((part) =>
			/^(?:\w+=\S*\s+)*(?:(?:npx|npm\s+exec|exec)(?:\s+-[\w-]*)*\s+)?(?:\S*\/)?tsx(?:\s|$)/.test(
				part.trim()
			)
		);
