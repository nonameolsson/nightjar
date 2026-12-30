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
	'src/build.ts':
		'only the type of `Deps.codingAgent` leaves out the Shortlist, which a build never starts; what a build does is unchanged.',
	'src/build-cost.ts':
		'only the entry that keeps the table of stages total for the step `shortlist`; no line of a build holds one, and src/shortlist.spec.ts holds that its ledger line names no Feature.',
	'src/ui-logbook-map.ts':
		'only the case that keeps the switch over the steps whole for `shortlist`, beside `survey`; its line names no Feature, so no Logbook draws one.',
	'src/config.ts':
		'#1386 only reworded the description of `conflicts`, which says when a Conflict fix runs; what the schema takes is unchanged, and src/queue.spec.ts holds the rule it describes.',
	'src/tracker.ts':
		'only the types of the optional `openItems` and `closeItem` and of the `state` a `readMany` may give, none of which this module calls; src/contract/open-items.ts and src/contract/close-item.ts hold what a Tracker that has the first two does, and src/github/tracker.spec.ts what GitHub adds.',
	'src/survey-file.ts':
		'only moved how the newest file is found and read to `readNewestPlan` in src/plan-file.ts, which a Shortlist reads through too; src/survey-file.spec.ts still holds what a Survey gives.',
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
