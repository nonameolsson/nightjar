// What `specs-beside.spec.ts` (every module has a spec) and `specs-changed.ts` (a changed module changes its spec) share.

// Modules that predate this check and are covered by another file's spec. Add one only with that reason; give a new module its own spec.
export const GRANDFATHERED = new Set([
	'src/adapter-module.ts',
	'src/ask.ts',
	'src/azure-devops/text.ts',
	'src/azure-devops/trust.ts',
	'src/check-output.ts',
	'src/feature-faults.ts',
	'src/github/api.ts',
	'src/github/trust.ts',
	'src/log-tail.ts',
	'src/main.ts',
	'src/signals.ts',
	'src/skills.ts'
]);

// Stand-ins, contract suites (run by each adapter's spec), barrels and fakes are tested through what uses them.
export const EXEMPT = /^src\/(fakes|contract)\/|\/index\.ts$|\/fake-[^/]*\.ts$/;

// Modules with behaviour whose change needs no change to their spec, each with the reason. An entry covers only the branch that writes or rewords it (`specs-changed.ts`), so an older one can be deleted. Add one only with a reason a reviewer would accept: a module with its own spec belongs here only when a change to it cannot change what the spec holds (a reworded string, a moved constant). A file that is merely hard to test does not.
export const NO_SPEC_CHANGE: Readonly<Record<string, string>> = {
	'src/config.ts':
		'#1601 only reworded the description of `conflicts`, which now says that a handed-back draft gets a Conflict fix too; what the schema takes is unchanged, and src/queue.spec.ts holds the rule it describes.',
	'src/mcp-command.ts':
		'#1601 only passes the recorded repos with their names, where it passed their folders alone, as the type of `McpDeps.repos` asks; src/mcp.spec.ts holds what a Take over does with the names.',
	'src/ui-links.ts':
		'only the optional `Links.otherRun` type, which this module never reads; src/ui.spec.ts holds what the status box says by it.'
};

// A source file a spec sits beside: a .ts under src/ that is not a spec, a stand-in, a contract suite or a barrel.
export const isSource = (path: string) =>
	path.startsWith('src/') &&
	path.endsWith('.ts') &&
	!path.endsWith('.spec.ts') &&
	!EXEMPT.test(path);

export const specOf = (path: string) => path.replace(/\.ts$/, '.spec.ts');

// A module whose exports are all types has no behaviour of its own to spec.
export const hasBehaviour = (text: string) =>
	text
		.split('\n')
		.some((line) => line.startsWith('export ') && !/^export (type|interface) /.test(line));
