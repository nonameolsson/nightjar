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

// Modules with behaviour whose change needs no change to their spec, each with the reason. Add one only with a reason a reviewer would accept: a module with its own spec belongs here only when a change to it cannot change what the spec holds (a reworded string, a moved constant). A file that is merely hard to test does not.
export const NO_SPEC_CHANGE: Readonly<Record<string, string>> = {
	'src/plan-file.ts':
		'#970 added only the optional `PlanDeps.fingerprint` type, which this module never calls; src/retro.spec.ts and src/survey.spec.ts hold what their ledger lines carry.',
	'src/ui-style.ts':
		'only the comment on how a page gets the stylesheet; src/stylesheet.spec.ts holds its address and src/ui.spec.ts that the page serves it.',
	'src/azure-devops/api.ts':
		'only a doc comment above an export, which the package’s Reference shows; scripts/site/reference.spec.ts holds that every export has one.',
	'src/azure-devops/code-host.ts':
		'only a doc comment above an export, which the package’s Reference shows; scripts/site/reference.spec.ts holds that every export has one.',
	'src/azure-devops/sign-in.ts':
		'only a doc comment above an export, which the package’s Reference shows; scripts/site/reference.spec.ts holds that every export has one.',
	'src/azure-devops/tracker.ts':
		'only a doc comment above an export, which the package’s Reference shows; scripts/site/reference.spec.ts holds that every export has one.',
	'src/config.ts':
		'only a doc comment above an export, which the package’s Reference shows; scripts/site/reference.spec.ts holds that every export has one.',
	'src/github/code-host.ts':
		'only a doc comment above an export, which the package’s Reference shows; scripts/site/reference.spec.ts holds that every export has one.',
	'src/github/tracker.ts':
		'only a doc comment above an export, which the package’s Reference shows; scripts/site/reference.spec.ts holds that every export has one.',
	'src/prompt.ts':
		'only a doc comment above an export, which the package’s Reference shows; scripts/site/reference.spec.ts holds that every export has one.',
	'src/review-choices.ts':
		'only a doc comment above an export, which the package’s Reference shows; scripts/site/reference.spec.ts holds that every export has one.',
	'src/tracker.ts':
		'only a doc comment above an export, which the package’s Reference shows; scripts/site/reference.spec.ts holds that every export has one.',
	'src/code-host.ts':
		'#1067 added only the optional `FailedCheck.log` type, and #587 only types (the Choice re-export, Feedback’s pick, ChoiceQuestion) and the optional `questions` method on the CodeHost interface, and #1146/#1147 only the optional `NightjarDraft.author` field and the optional `requestReview` method; `nightjarPulls`, the one behaviour its spec holds, is unchanged by any of them. The adapters’ specs, the Pull-check specs in build.spec.ts, src/prompt.spec.ts, src/review-threads.spec.ts, the Review threads contract, and the build, queue and GitHub Code host specs of review requests cover what uses them.',
	'src/doctor-feature.ts':
		'#612 only dropped the `recorded` field from the RepoReach it builds; the decision moved to manyRepos, which src/repo-line.spec.ts, src/queue.spec.ts and src/many-repos.spec.ts hold.',
	'src/repos.ts':
		'#612 only dropped the `recorded` field from RunRepos.reach; recordedRepos still serves known() and the ledger read, and the decision moved to manyRepos, held by src/repo-line.spec.ts and src/many-repos.spec.ts.',
	'src/limit.ts':
		'#1214 added only the optional `LimitWarning.login` type; the wording and the standing of a reading are unchanged, and src/status.spec.ts (a run keeps only its own login’s readings) and src/run-banner.spec.ts (a Pause hides its window’s warning) hold the new behaviour.',
	'src/adapters.ts':
		'#768 added only the optional `Seams.alertmanager` type, which makeAdapters never reads: intake passes it to the alertmanager module, and src/intake.spec.ts and src/alertmanager.spec.ts hold what it carries.',
	'src/ledger.ts':
		'#462 added only `verify` to the step names the ledger’s zod enum takes; no other behaviour changed, and src/build.spec.ts (the Verifier) writes and reads a `verify` line through it.',
	'src/status.ts':
		'#462 added only `verify` to the step names status.json’s zod enum takes; no other behaviour changed, and src/build.spec.ts (the Verifier) marks the run building in that step.',
	'src/spend.ts':
		'#462 added only `verify` to the BuildStep type and its comment; no behaviour changed, and src/build.spec.ts (the Verifier) holds the cost of its Session. #970 added only the `Fingerprint` type and the optional `Entry.fingerprint` that `LogEntry` leaves out, which nothing in this module reads; src/fingerprint.spec.ts holds what one says, src/session-runner.spec.ts that each ledger line carries it, src/ledger.spec.ts and src/ledger.properties.spec.ts that it reads back, an older line as none, and src/cli.run.spec.ts that a real run writes it.',
	'src/run.ts':
		'a doc comment above an export, which the package’s Reference shows (scripts/site/reference.spec.ts holds that every export has one), and #462 added only `verify` to the SlotKind type and its KINDS list, so a Slot can say it is in the Verifier; src/run-status.spec.ts and src/ui.spec.ts hold how a Slot’s kind reads.',
	'src/ui-measures-tab.ts':
		'#462 added only the word `Verifier`, the glossary’s name, for the `verify` step in a table of step names; no behaviour changed.',
	'src/proof.ts':
		'#1142 moved `criterionKey` to src/prompt.ts, where the unverified-criterion rule shares it, and imports it back; behaviour is unchanged, `keptTests` in proof.spec.ts holds the matching (spacing, list marker, checkbox ignored) through it, and prompt.spec.ts holds the helper. #462 only exported `entryOf` and `didNotLoad` for src/verifier.ts: `entryOf` picks the `tests` entry that runs a spec, and `didNotLoad` tells a spec that failed to load from one that ran red. Their behaviour is unchanged: `testsToProve` in proof.spec.ts holds `entryOf` and `verdictsOf` (a file that did not load) holds `didNotLoad`, and src/verifier.spec.ts holds the Verifier’s use of each, in `planSpecs` and in `verifyRun` (a spec that failed to load is not called not met).',
	'src/ui.ts':
		'one added call to shippedHandbook() as the server starts, so the first page does not wait while every Article is parsed; what each page shows is unchanged, and handbook.spec.ts holds that shippedHandbook() reads once and gives the same Handbook on every later call. #1374 moved the live streams (`listen`, `refresh`) out of `startUi` into src/ui-streams.ts, called through `pageStreams()`; what each stream sends a client that reads is unchanged, the ui specs that open `/events`, a Feature’s and a Session’s stream hold it unchanged, and src/ui-streams.spec.ts holds the streams, a client that stops reading included.',
	'src/workflow.ts':
		'#1506 added only the optional `FixEnd.ownOnBase` type, which no Step reads; src/fix-rounds.spec.ts holds when the fix rounds set it, and src/build.spec.ts what the draft says of it.',
	'src/cause.ts':
		'only the number of ADR 0066 in a comment, when it moved from 0065; scripts/adr.spec.ts holds that a cited ADR exists.',
	'src/next-step.ts':
		'only the number of ADR 0066 in a comment, when it moved from 0065; scripts/adr.spec.ts holds that a cited ADR exists.',
	'src/status-note.ts':
		'only the number of ADR 0066 in a comment, when it moved from 0065; scripts/adr.spec.ts holds that a cited ADR exists.',
	'src/step-ticks.ts':
		'only the number of ADR 0066 in a comment, when it moved from 0065; scripts/adr.spec.ts holds that a cited ADR exists.',
	'src/step-words.ts':
		'only the number of ADR 0066 in a comment, when it moved from 0065; scripts/adr.spec.ts holds that a cited ADR exists.',
	'src/ui-command.ts':
		'only the number of ADR 0066 in a comment, when it moved from 0065; scripts/adr.spec.ts holds that a cited ADR exists.',
	'src/ui-feature.ts':
		'only the number of ADR 0066 in a comment, when it moved from 0065; scripts/adr.spec.ts holds that a cited ADR exists.',
	'src/ui-pulls.ts':
		'only the number of ADR 0066 in a comment, when it moved from 0065; scripts/adr.spec.ts holds that a cited ADR exists.',
	'src/ui-tracker.ts':
		'only the number of ADR 0066 in a comment, when it moved from 0065; scripts/adr.spec.ts holds that a cited ADR exists.',
	'src/ui-tripwire.ts':
		'only the number of ADR 0066 in a comment, when it moved from 0065; scripts/adr.spec.ts holds that a cited ADR exists.'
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
