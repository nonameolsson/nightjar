// `npm run ui:dev [SCENARIO]`: the ui page over made-up .factory/ files in a temp dir kept per scenario, and a fake Tracker, to work on the page without a run.
// `npm run ui:dev -- SCENARIO --get PATH`: prints that route's HTML once the page has read the fake Tracker, and exits.
// `NIGHTJAR_UI_NOW=2026-11-02T09:30:00Z` holds the page's clock, and the made-up history it measures back from, at that instant.
import { spawn } from 'node:child_process';
import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	utimesSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { FakeTracker } from '../src/fakes/tracker.js';
import { FakeCodeHost } from '../src/fakes/code-host.js';
import { FakeTestMerges } from '../src/fakes/test-merges.js';
import { featureMarker } from '../src/build.js';
import { branchFor, ticketCommitMessage } from '../src/worktree.js';
import { fileSpend, record } from '../src/ledger.js';
import type { Entry } from '../src/spend.js';
import { promptLine } from '../src/session.js';
import { fileLogbook, type Decision, type Place } from '../src/logbook.js';
import { pauseWords } from '../src/limit.js';
import { fileLoginPauses } from '../src/login-pause.js';
import { writeRetroRecord } from '../src/retro-record.js';
import { writeSurveyFile } from '../src/survey-file.js';
import type { SurveyCandidate } from '../src/prompt.js';
import { StatusFile } from '../src/status.js';
import { repoLine, sameRepo } from '../src/repo-line.js';
import type { RecordedRepo } from '../src/repo-record.js';
import { SHELF_MAX } from '../src/tracker.js';
import {
	nextOf,
	noteWords,
	outOfReachWords,
	preflightQuestionWords,
	reviewWords,
	secretFoundWords,
	severalWords,
	tripwireWords,
	type BuiltFacts
} from '../src/hand-back.js';
import { DEFAULT_SIGNAL_NAMES } from '../src/signals.js';
import type { Cause, HandBackStep } from '../src/cause.js';
import type { OpenIssue } from '../src/status-shape.js';
import { statusNoteText } from '../src/status-note.js';
import { startUi, UI_PORT } from '../src/ui.js';
import { FakeGitHub } from '../src/github/fake-github.js';
import { ownerSweep } from '../src/github/fake-owner-sweep.js';
import { sweepsFrom, sweepsReader } from '../src/ui-sweeps.js';
import { detailFrom, listsFrom, openPageTracker, remoteFrom } from '../src/ui-tracker.js';
import { FINISHED, RUNNING, streamJson } from './ui-dev-stream.js';
import { MOCK_GATE_REPORT, MOCK_HOOK_REASON } from './ui-dev-logs.js';
import { uiDevClock } from './ui-dev-clock.js';
import { mockSettings, type MockSettings } from './ui-dev-settings.js';
import {
	BUILDING,
	DRAFTS,
	HANDED_BACK,
	MERGED,
	QUEUED,
	SHELVED,
	type WallFeature
} from './ui-dev-wall.js';

const SCENARIOS = [
	'building',
	'two-builds',
	'review-round',
	'conflict-fix',
	'review-handed',
	'review-many',
	'review-approved',
	'review-ran-out',
	'review-fix-failed',
	'many-builds',
	'step-rounds',
	'steps',
	'fleet',
	'many-repos',
	'sweep',
	'github-sweep',
	'idle',
	'paused',
	'stopped',
	'off',
	'shelf',
	'preflight-stopped',
	'long-session',
	'measures',
	'causes',
	'blocked',
	'merge-order',
	'survey',
	'not-building',
	'settings-open',
	'settings-theirs',
	'settings-merged',
	'settings-pulled',
	'wall'
] as const;

const usage = (): never => {
	console.error(`usage: npm run ui:dev -- [${SCENARIOS.join('|')}] [--get PATH]`);
	process.exit(2);
};
const parsed = (() => {
	try {
		return parseArgs({ allowPositionals: true, options: { get: { type: 'string' } } });
	} catch {
		return usage();
	}
})();
const [arg = 'building', ...extra] = parsed.positionals;
const get = parsed.values.get;
const scenario = SCENARIOS.find((s) => s === arg) ?? usage();
if (extra.length > 0 || get?.startsWith('/') === false) usage();

// Serving, the script runs again under `tsx watch`, which restarts it on each edit; `--get` runs once, as a watcher never exits.
if (get === undefined && process.env.NIGHTJAR_UI_DEV_WATCHED === undefined) {
	const child = spawn('tsx', ['watch', process.argv[1] ?? '', ...process.argv.slice(2)], {
		stdio: 'inherit',
		env: { ...process.env, NIGHTJAR_UI_DEV_WATCHED: '1' }
	});
	// Ctrl-C reaches the watcher too; wait for it to stop the page
	process.on('SIGINT', () => {});
	process.on('SIGTERM', () => child.kill('SIGTERM'));
	const code = await new Promise<number>((done) => {
		child.once('exit', (exited) => done(exited ?? 1));
		child.once('error', (fault) => {
			console.error(`tsx watch: ${fault.message}`);
			done(1);
		});
	});
	process.exit(code);
}

// Serving, the mock root is one folder per scenario, kept across restarts so a file added by hand under .factory/logs/ stays: each start empties the rest and writes it again, as the ledger and the Logbook only append. `--get` reads a fresh folder of its own and removes it.
const kept = get === undefined;
const root = kept
	? join(tmpdir(), 'nightjar-ui-dev', scenario)
	: mkdtempSync(join(tmpdir(), 'nightjar-ui-dev-'));
const logs = join(root, '.factory', 'logs');
mkdirSync(logs, { recursive: true });
// everything but the path down to .factory/logs/
const empty = (dir: string, keep: string) => {
	for (const name of readdirSync(dir)) {
		if (name !== keep) rmSync(join(dir, name), { recursive: true, force: true });
	}
};
if (kept) {
	empty(root, '.factory');
	empty(join(root, '.factory'), 'logs');
}
// placeholder repo names only: scripts/leak-check.ts rejects a real one
// three Workflows for the Workflows page (/workflows): one with Steps at both points, the default, one that writes a note, and the shipped bug template copied as is, so the page's Templates section marks it added and lists the rest to copy
const bug: unknown = JSON.parse(
	readFileSync(new URL('../templates/workflows/bug.json', import.meta.url), 'utf8')
);
writeFileSync(
	join(root, 'factory.json'),
	JSON.stringify({
		tracker: { type: 'github', repo: 'o/app' },
		codeHost: { type: 'github', repo: 'o/app' },
		check: 'npm test',
		allowedCommands: ['npm test'],
		workflows: {
			design: {
				prompt: 'Follow the design system in docs/design.md.',
				steps: [
					{
						name: 'Lint the styles',
						description: 'Runs the style lint on what the Ticket changed, and fixes what it finds.',
						prompt: 'Run the style lint and fix it.',
						point: 'afterEachTicket'
					},
					{
						name: 'Polish',
						prompt: '@factory/steps/polish.md',
						point: 'afterAllTickets',
						until: 'every screen matches the design system',
						maxRounds: 2
					}
				]
			},
			research: { output: 'note', prompt: 'Write what you find as a note.' },
			bug
		},
		defaultWorkflow: 'design',
		// in `merge-order` Nightjar resolves the conflicts of its drafts, those handed back included
		...(scenario === 'merge-order' ? { conflicts: { enabled: true } } : {})
	})
);

// folders beside the mock root, removed with it
const siblings: string[] = [];
// the machine's clock, or the instant NIGHTJAR_UI_NOW names, which holds the page and its made-up history still for the docs' pictures
const clock = uiDevClock();
const now = clock();
// `settings-*` (/settings): a settings pull request open, with someone else's commit, merged and not pulled, or pulled with the run not restarted (scripts/ui-dev-settings.ts)
let settings: MockSettings | null = null;
if (
	scenario === 'settings-open' ||
	scenario === 'settings-theirs' ||
	scenario === 'settings-merged' ||
	scenario === 'settings-pulled'
) {
	const place = mkdtempSync(join(tmpdir(), 'nightjar-ui-dev-settings-'));
	siblings.push(place);
	settings = await mockSettings(scenario, { root, place, env: process.env, now: clock });
}
const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString();
const ledger = join(root, '.factory', 'runs.jsonl');
// what a Session on two models records: most of its dollars on the stronger one
const models = (costUsd: number) => [
	{
		model: 'claude-opus-5-5',
		inputTokens: 18_000,
		outputTokens: 9_400,
		cacheReadTokens: 1_250_000,
		cacheWriteTokens: 64_000,
		costUsd: costUsd * 0.9
	},
	{
		model: 'claude-haiku-5-5',
		inputTokens: 4_100,
		outputTokens: 800,
		cacheReadTokens: 0,
		cacheWriteTokens: 0,
		costUsd: costUsd * 0.1
	}
];
// the setup a line says it ran under: CLAUDE.md changed an hour ago, so the Measures have a change to list
const under = (minutes: number): Entry['fingerprint'] => ({
	model: 'default',
	effort: 'medium',
	guidance: { 'CLAUDE.md': minutes > 60 ? 'a1' : 'b2' },
	nightjar: '0.0.0'
});
// a Session's ledger line; `recorded` lines name their models, as a line written since #337 does
const session = (
	feature: string,
	ticket: string | null,
	minutes: number,
	costUsd: number,
	recorded = true
) =>
	record(ledger, {
		...(recorded ? { models: models(costUsd), fingerprint: under(minutes) } : {}),
		at: ago(minutes),
		repo: 'o/app',
		feature,
		ticket,
		branch: `nightjar/${feature}`,
		step: ticket === null ? 'review' : 'build',
		session: `s-${feature}-${ticket ?? 'review'}`,
		costUsd,
		outcome: ticket === null ? 'approve' : 'built',
		durationMs: 6 * 60_000
	});

// any ledger line, for the builds the Steps bar draws
const ran = (
	feature: string,
	minutes: number,
	ticket: string | null,
	step: Entry['step'],
	session: string,
	costUsd: number,
	outcome: string,
	failure?: Entry['failure'],
	axis?: Entry['axis'],
	refused?: Entry['refused']
) =>
	record(ledger, {
		...(refused === undefined ? {} : { refused }),
		models: models(costUsd),
		// a review runs on Claude Code's default effort, the rest on the one factory.json names
		effort: step === 'review' ? 'default' : 'medium',
		fingerprint: under(minutes),
		at: ago(minutes),
		repo: 'o/app',
		feature,
		ticket,
		branch: `nightjar/${feature}`,
		step,
		session,
		costUsd,
		outcome,
		durationMs: 4 * 60_000,
		...(failure === undefined ? {} : { failure }),
		...(axis === undefined ? {} : { axis })
	});

// #268 was built before the Logbook and before the ledger named models: a clean build, its Sessions only, and the notes that say so
session('268', '1', 95, 1.4, false);
session('268', '2', 80, 2.1, false);
session('268', null, 70, 0.6, false);
// #270 went red: its fix rounds gave up, so its Tickets failed and the Review was not reached
session('270', '1', 50, 1.9);
ran('270', 49, '1', 'fix', 's-270-1', 0.4, 'round 1');
ran('270', 48, '1', 'fix', 's-270-1', 0.4, 'round 2');
ran('270', 47, '1', 'fix', 's-270-1', 0.5, 'round 3 gave up', 'lasting');
// #271 was a hard build: a retry after a passing fault, a fix round, a Step's second round and a Review round, each on its Steps bar
ran('271', 140, '1', 'build', 's-271-1a', 0.3, 'failed: overloaded', 'passing');
ran('271', 135, '1', 'build', 's-271-1', 1.6, 'built');
ran('271', 132, '1', 'fix', 's-271-1', 0.5, 'round 1');
ran('271', 125, '2', 'build', 's-271-2', 1.2, 'built', undefined, undefined, [
	'Bash: npm test -- src/bulk-form.spec.ts'
]);
ran('271', 117, null, 'step', 's-271-polish-1', 0.6, 'Polish: round 1');
ran('271', 114, null, 'step', 's-271-polish-2', 0.6, 'Polish: round 2');
ran('271', 110, null, 'review', 's-271-r1', 0.8, 'changes');
ran('271', 105, null, 'reviewRound', 's-271-rr', 1.1, 'fixed');
ran('271', 100, null, 'review', 's-271-r2', 0.7, 'approve');
if (scenario === 'review-round') {
	// the Review of two axes that asked for changes (Standards found two issues, Spec approved), then the Review round that is running
	ran('272', 12, null, 'review', 's-272-standards', 0.4, 'changes', undefined, 'standards');
	ran('272', 11, null, 'review', 's-272-spec', 0.3, 'approve', undefined, 'spec');
	record(ledger, {
		at: ago(3),
		repo: 'o/app',
		feature: '272',
		ticket: null,
		branch: 'nightjar/272',
		step: 'reviewRound',
		session: 's-272-review-round',
		costUsd: 1.2,
		models: models(1.2),
		outcome: 'fixed',
		durationMs: 3 * 60_000
	});
}

if (scenario === 'conflict-fix') {
	// the build that opened the pull request, then the Conflict fix that is running on it
	session('272', null, 30, 1.8);
	record(ledger, {
		at: ago(3),
		repo: 'o/app',
		feature: '272',
		ticket: null,
		branch: 'nightjar/272',
		step: 'conflicts',
		session: 's-272-conflicts',
		costUsd: 0.9,
		models: models(0.9),
		outcome: 'conflicts 1',
		durationMs: 2 * 60_000
	});
}

if (scenario === 'preflight-stopped') {
	// two Features the Preflight stopped before any Ticket was built, one with questions and one out of reach, and a third whose Preflight gave no answer, so its build went on; #286's line is one from before the ledger kept `answer`, which the page reads from its outcome
	const preflight = (
		feature: string,
		minutes: number,
		costUsd: number,
		outcome: string,
		extra: Pick<Entry, 'answer' | 'failure'> = {}
	) =>
		record(ledger, {
			at: ago(minutes),
			repo: 'o/app',
			feature,
			ticket: null,
			branch: `nightjar/${feature}`,
			step: 'preflight',
			session: `s-${feature}-preflight`,
			costUsd,
			models: models(costUsd),
			outcome,
			durationMs: 2 * 60_000,
			...extra
		});
	preflight('285', 25, 0.35, 'questions', { answer: 'questions' });
	preflight('286', 18, 0.28, 'out of reach');
	preflight('287', 70, 0.4, 'failed: it reached its budget', { failure: 'budget' });
	session('287', '1', 66, 1.2);
	session('287', null, 62, 0.5);
}

// a Transcript as the Coding agent streams it, for a Session's summary and its page; a step's third part is what its command printed, its fourth that the command failed (left out, output that fails or errs is a failed result), and a fifth `true` a call the Session's settings refused, which the closing `result` line lists in `permission_denials`. A command `edit <file>` is an Edit of that file. Each list of steps after the id is a process of its own, as a resumed Session's fix rounds are.
type Step = readonly [string, string, string?, boolean?, boolean?];
function transcript(id: string, ...rounds: readonly (readonly Step[])[]) {
	let n = 0;
	const denials: object[] = [];
	const lines: object[] = rounds.flatMap((steps, round) => [
		// Nightjar's own line with the prompt each process was given, as runSession writes it
		promptLine(
			round === 0
				? `Build Ticket ${id} of this Feature.\n\nAcceptance criteria:\n- the specs pass`
				: 'The check is red. Fix what the gate report names.'
		),
		...(rounds.length > 1 ? [{ type: 'system', subtype: 'init', cwd: root }] : []),
		...steps.flatMap(([text, command, output = 'ok', failed, refused = false]) => {
			n += 1;
			const callId = `${id}-t${String(n)}`;
			const edit = command.startsWith('edit ') ? command.slice(5) : null;
			const call =
				edit === null
					? { type: 'tool_use', id: callId, name: 'Bash', input: { command } }
					: { type: 'tool_use', id: callId, name: 'Edit', input: { file_path: edit } };
			if (refused)
				denials.push({ tool_name: call.name, tool_use_id: callId, tool_input: call.input });
			const result = {
				type: 'tool_result',
				tool_use_id: callId,
				content: edit === null && !refused ? `$ ${command}\n${output}` : output,
				is_error: refused || (failed ?? /FAIL|error|fatal/.test(output))
			};
			return [
				{ type: 'assistant', message: { content: [{ type: 'text', text }] } },
				{ type: 'assistant', message: { content: [call] } },
				{ type: 'user', message: { content: [result] } }
			];
		})
	]);
	if (denials.length > 0) lines.push({ type: 'result', permission_denials: denials });
	const text = lines.map((l) => JSON.stringify(l)).join('\n');
	writeFileSync(join(root, '.factory', 'logs', `${id}.jsonl`), text);
}
// #270's build and its three fix rounds, each a resume of the one Session
const red =
	' FAIL  src/filters.spec.ts > keeps a saved filter\n  owner is undefined\n Tests  1 failed | 30 passed';
transcript(
	's-270-1',
	[
		['Reading the filter store.', 'npm test'],
		['The saved filter needs an owner; adding it.', 'npm run lint']
	],
	[['The check is red: a saved filter has no owner.', 'npm test', red, true]],
	[['Passing the owner through the store.', 'npm test', red, true]],
	[['The owner comes from the session; it is not there in the spec.', 'npm test', red, true]]
);
// a made-up token in a command's output, which the Session page hides
transcript('s-268-1', [
	[
		'Checking where the branch pushes.',
		'git remote -v',
		`origin  https://x-access-token:ghs_${'Zz09'.repeat(9)}@github.com/o/app.git (fetch)`
	],
	['Adding the retry queue.', 'npm test']
]);
// #271's Sessions, so each segment of its Steps bar opens a log with something in it
transcript('s-271-1', [
	['Reading the bulk edit spec and the table component.', 'cat src/table.ts'],
	[
		'The selection state lives in the table; adding a bulk bar.',
		'npm test -- table',
		' FAIL  src/table.spec.ts > selects every row\n  expected 12 rows, got 10\n Tests  1 failed | 41 passed'
	],
	[
		'The page size cut the selection; selecting across pages.',
		'edit src/table.ts',
		'The file src/table.ts has been updated.'
	],
	['Running the table specs again.', 'npm test -- table', ' Tests  42 passed'],
	['Committing Ticket 1.', 'git commit -m "Bulk edit: select rows"']
]);
// one call of #271's second Ticket was refused, as `allowedCommands` listed `npm test` alone; its ledger line lists it too
transcript('s-271-2', [
	['Adding the bulk edit form.', 'npm run lint'],
	[
		'Running the form spec alone.',
		'npm test -- src/bulk-form.spec.ts',
		"Claude requested permissions to use Bash, but you haven't granted it yet.",
		undefined,
		true
	],
	['Lint is clean; running the whole suite.', 'npm test', ' Tests  57 passed (57)']
]);
transcript('s-271-polish-1', [
	[
		'Comparing the bulk bar with docs/design.md.',
		'npm run lint:css',
		'2 problems: raw hex in bulk-bar.css'
	]
]);
transcript('s-271-polish-2', [
	['Swapping the raw hex for tokens.', 'npm run lint:css', '0 problems']
]);
transcript('s-271-r1', [
	[
		'Reviewing the diff against #271.',
		'git diff main...nightjar/271 --stat',
		' 9 files changed, 412 insertions(+), 38 deletions(-)'
	],
	['The undo path is missing; asking for changes.', 'npm test', ' Tests  57 passed (57)']
]);
transcript('s-271-rr', [['Adding undo to the bulk edit.', 'npm test', ' Tests  60 passed (60)']]);
transcript('s-271-r2', [
	['Undo is in and tested; approving.', 'npm test', ' Tests  60 passed (60)']
]);
// #272's Review, one Session for each of its two axes
transcript('s-272-standards', [
	[
		'Reading CODING_STANDARDS.md and the diff against the base branch.',
		'git diff main...nightjar/272 --stat',
		' 4 files changed, 96 insertions(+), 3 deletions(-)'
	],
	['Two files break the standards; asking for changes.', 'npm test', ' Tests  31 passed (31)']
]);
transcript('s-272-spec', [
	[
		'Reading the Feature and its Tickets, then the diff.',
		'git diff main...nightjar/272 --stat',
		' 4 files changed, 96 insertions(+), 3 deletions(-)'
	],
	[
		'The code does what the Tickets ask, and it is tested; approving.',
		'npm test',
		' Tests  31 passed (31)'
	]
]);
// #262's Session, whose commit failed on the signing agent
transcript('s-262-1', [
	['Adding the audit log table.', 'npm test', ' Tests  33 passed (33)'],
	[
		'Committing Ticket 1.',
		'git commit -m "Audit log: table"',
		'error: 1Password: agent returned an error\nfatal: failed to write commit object'
	]
]);
// #264's Review Sessions, which kept asking for changes
transcript('s-264-r1', [
	[
		'Reviewing the SSO flow.',
		'git diff main...nightjar/264 --stat',
		' 6 files changed, 220 insertions(+)'
	],
	['The callback trusts the state param; asking for changes.', 'npm test', ' Tests  48 passed (48)']
]);
transcript('s-264-rr', [
	['Checking the state param against the session.', 'npm test', ' Tests  50 passed (50)']
]);
transcript('s-264-r2', [
	[
		'The state check is in, but the token is still logged.',
		'grep -rn "logger.info(token" src',
		'src/sso/callback.ts:41:  logger.info(token)'
	]
]);
ran('262', 30, '1', 'build', 's-262-1', 0.9, 'failed: git commit failed', 'lasting');
ran('264', 64, '1', 'build', 's-264-1', 1.3, 'built');
ran('264', 58, null, 'review', 's-264-r1', 0.6, 'changes');
ran('264', 52, null, 'reviewRound', 's-264-rr', 0.9, 'fixed');
ran('264', 46, null, 'review', 's-264-r2', 0.6, 'changes');

// #270's Logbook: a build whose check stayed red, thrown away and handed to a person
const logbook = fileLogbook(root);
const note = (minutes: number, entry: Decision & Place) =>
	logbook.write({ at: ago(minutes), feature: '270', ...entry });
note(56, {
	kind: 'buildStarted',
	by: 'go',
	branch: 'nightjar/270',
	base: 'main',
	workflow: null
});
note(56, { kind: 'signal', signal: 'working', on: true });
note(55, { kind: 'setup', command: 'npm ci', ok: true });
note(55, { kind: 'ticketStarted', ticket: '1' });
note(50, {
	kind: 'check',
	run: 'work',
	end: 'red',
	durationMs: 74_000,
	ticket: '1',
	session: 's-270-1'
});
note(50, {
	kind: 'checkRed',
	report: 'src/filters.ts:12:3 error  owner is possibly undefined\n1 problem',
	round: 1,
	rounds: 3,
	ticket: '1',
	session: 's-270-1'
});
note(46, {
	kind: 'thrownAway',
	branch: 'nightjar/270-attempt-1',
	why: 'the check failed after 3 fix rounds',
	ticket: '1'
});
note(46, { kind: 'signal', signal: 'working', on: false });
note(46, {
	kind: 'handed',
	to: 'needsInfo',
	why: 'the check failed after 3 fix rounds',
	ticket: '1',
	cause: 'check'
});

// a Logbook entry on any Feature
const entry = (feature: string, minutes: number, e: Decision & Place) =>
	logbook.write({ at: ago(minutes), feature, ...e });

// #271's Logbook: the hard build, so every kind of entry the page draws shows once
entry('271', 141, {
	kind: 'buildStarted',
	by: 'go',
	branch: 'nightjar/271',
	base: 'main',
	workflow: 'design'
});
entry('271', 141, { kind: 'preflight', answer: 'buildable' });
entry('271', 141, { kind: 'setup', command: 'npm ci', ok: true });
entry('271', 140, { kind: 'ticketStarted', ticket: '1' });
entry('271', 140, {
	kind: 'fault',
	place: 'the Session for Ticket 1',
	why: 'API Error: 529 overloaded',
	passing: true,
	stack:
		'Error: API Error: 529 overloaded\n    at runSession (src/session.ts:241:11)\n    at buildTicket (src/build.ts:512:19)',
	ticket: '1',
	session: 's-271-1a'
});
entry('271', 133, {
	kind: 'checkRed',
	report: 'src/table.spec.ts > selects every row\n  expected 12 rows, got 10',
	round: 1,
	rounds: 3,
	ticket: '1',
	session: 's-271-1'
});
entry('271', 131, { kind: 'ticketBuilt', commit: '9f3e1a7', ticket: '1' });
entry('271', 126, { kind: 'ticketStarted', ticket: '2' });
entry('271', 121, { kind: 'ticketBuilt', commit: '4c8d2b0', ticket: '2' });
entry('271', 115, {
	kind: 'stepVerdict',
	workflow: 'design',
	step: 'Lint the styles',
	verdict: 'done',
	left: []
});
entry('271', 112, {
	kind: 'stepVerdict',
	workflow: 'design',
	step: 'Polish',
	verdict: 'unmet',
	rounds: 2,
	why: 'the bulk bar still uses a raw hex on hover',
	left: ['src/bulk-bar.css: hover colour is #e5e5e5, not a token']
});
entry('271', 108, {
	kind: 'review',
	verdict: 'changes',
	summary: 'Bulk edit works, but a person cannot undo it.',
	issues: [
		{ file: 'src/bulk.ts', line: 58, problem: 'no undo after a bulk edit', fix: 'agent' },
		{
			file: 'src/bulk-bar.ts',
			problem: 'the bar does not say how many rows are picked',
			fix: 'agent'
		}
	],
	session: 's-271-r1'
});
entry('271', 101, {
	kind: 'review',
	verdict: 'approve',
	summary: 'Undo is in.',
	issues: [],
	session: 's-271-r2'
});
entry('271', 100, { kind: 'pullOpened', url: 'https://github.com/o/app/pull/298', created: true });
entry('271', 60, {
	kind: 'pullFix',
	round: 1,
	rounds: 2,
	failing: [{ check: 'check', job: 'test', step: 'npm test' }],
	end: 'pushed'
});
entry('271', 30, {
	kind: 'conflictFix',
	round: 1,
	rounds: 2,
	conflicting: ['src/table.ts', 'package-lock.json'],
	end: 'pushed'
});
// a request for changes on the pull request starts a Feedback round, a Build of its own
entry('271', 21, {
	kind: 'buildStarted',
	by: 'feedback',
	asked: 'r-900',
	branch: 'nightjar/271',
	base: 'main',
	workflow: 'design'
});
entry('271', 20, {
	kind: 'feedbackRound',
	end: 'answered',
	commit: 'b7e0f19',
	answered: ['r-901', 'r-902'],
	left: [{ id: 'r-903', why: 'it asks for a new Feature, not a change to this one' }]
});
// the round pushed its answer and wrote the draft's body again, as a run does, which ends its Build as Draft opened
entry('271', 20, { kind: 'pullOpened', url: 'https://github.com/o/app/pull/298', created: false });

// #262's Logbook: the commit failed, so it waits on the person
entry('262', 31, {
	kind: 'buildStarted',
	by: 'go',
	branch: 'nightjar/262',
	base: 'main',
	workflow: null
});
entry('262', 31, { kind: 'signal', signal: 'working', on: true });
entry('262', 31, { kind: 'setup', command: 'npm ci', ok: true });
entry('262', 31, { kind: 'ticketStarted', ticket: '1' });
entry('262', 26, {
	kind: 'fault',
	place: 'the commit for Ticket 1',
	why: 'git commit failed: error: 1Password: agent returned an error',
	passing: false,
	cause: 'machine',
	stack:
		'Error: git commit failed\n    at commit (src/worktree.ts:188:9)\n    at buildTicket (src/build.ts:540:7)',
	ticket: '1',
	session: 's-262-1'
});
entry('262', 26, { kind: 'thrownAway', branch: null, why: 'the commit failed', ticket: '1' });
entry('262', 26, { kind: 'signal', signal: 'working', on: false });
entry('262', 26, {
	kind: 'handed',
	to: 'needsInfo',
	why: 'git commit failed: error: 1Password: agent returned an error',
	cause: 'machine'
});

// #264's Logbook: the Review kept asking for changes after its rounds, so a person takes it
entry('264', 66, {
	kind: 'buildStarted',
	by: 'go',
	branch: 'nightjar/264',
	base: 'main',
	workflow: null
});
entry('264', 66, { kind: 'setup', command: 'npm ci', ok: false });
entry('264', 66, { kind: 'setup', command: 'npm ci', ok: true });
entry('264', 65, {
	kind: 'ticketStarted',
	title: 'Sign in through the company <IdP>',
	ticket: '1'
});
// a check with a flake: red, then green when it ran again
entry('264', 62, {
	kind: 'check',
	run: 'work',
	end: 'red',
	durationMs: 81_000,
	ticket: '1',
	session: 's-264-1'
});
entry('264', 61, {
	kind: 'check',
	run: 'flakeRerun',
	end: 'green',
	durationMs: 78_000,
	ticket: '1',
	session: 's-264-1'
});
entry('264', 61, {
	kind: 'flaky',
	tests: ['src/sso/login.spec.ts > login > waits for the provider'],
	ticket: '1',
	session: 's-264-1'
});
entry('264', 60, { kind: 'ticketBuilt', commit: 'e21a5c4', ticket: '1' });
entry('264', 57, {
	kind: 'review',
	verdict: 'changes',
	summary: 'The callback trusts the state param.',
	issues: [
		{ file: 'src/sso/callback.ts', line: 22, problem: 'state is not checked against the session' }
	],
	session: 's-264-r1'
});
// the Review round's check, and one skipped after a Session that changed no file since
entry('264', 50, {
	kind: 'check',
	run: 'work',
	end: 'green',
	durationMs: 80_000,
	session: 's-264-rr'
});
entry('264', 49, {
	kind: 'check',
	run: 'work',
	end: 'green',
	skipped: 'no file changed since it last passed',
	session: 's-264-rr'
});
entry('264', 45, {
	kind: 'review',
	verdict: 'changes',
	summary: 'The state check is in, but the token is still logged.',
	issues: [
		{
			file: 'src/sso/callback.ts',
			line: 41,
			problem: 'the access token is written to the log',
			fix: 'agent'
		},
		{
			file: 'src/sso/session.ts',
			problem: 'a session lasts 30 days: keep that, or sign people out sooner?',
			fix: 'person'
		}
	],
	session: 's-264-r2'
});
entry('264', 44, { kind: 'pullOpened', url: 'https://github.com/o/app/pull/305', created: true });
// What the build recorded when it handed #264 back, in `review-handed`: an Open issue a Session should fix and one a person must settle, with its two Choices, the Review rounds used, the draft's head commit and what the Review cost. The other scenarios keep a hand-back from before Nightjar recorded it.
const handedReview = {
	open: [
		{
			axis: 'standards',
			text: 'the access token is written to the log',
			path: 'src/sso/callback.ts',
			line: 41,
			fix: 'agent'
		},
		{
			axis: 'spec',
			text: 'a session lasts 30 days: keep that, or sign people out sooner?',
			path: 'src/sso/session.ts',
			fix: 'person',
			choices: [
				{
					letter: 'A',
					label: 'Keep 30 days',
					consequence: 'People stay signed in for a month, as the Ticket says.',
					recommended: true
				},
				{
					letter: 'B',
					label: 'Sign people out after 7 days',
					consequence: 'People sign in again each week; the Ticket changes to say so.',
					recommended: false
				}
			],
			// a person's issue with no line is asked in a Decision comment, picked by commenting its number and a letter
			decision: 1,
			replyUrl: 'https://github.com/o/app/pull/305#issuecomment-1',
			question: 'comment:1'
		}
	],
	rounds: { used: 2, limit: 2 },
	head: 'c0ffee1',
	// the map's Review ($1.20) and its Review rounds ($0.90)
	reviewUsd: 2.1
} as const;
// in `review-many` the Review left four issues for the person: two Review threads, a Decision and one with no Choices, and two a Session can fix
const choice = (letter: string, label: string, consequence: string, recommended = false) => ({
	letter,
	label,
	consequence,
	recommended
});
const manyReview = {
	...handedReview,
	open: [
		handedReview.open[0],
		{
			axis: 'spec',
			text: 'a failed sign-in shows the provider’s raw error: show it, or a plain message?',
			path: 'src/sso/callback.ts',
			line: 63,
			fix: 'person',
			choices: [
				choice(
					'A',
					'A plain message',
					'People read “Sign-in failed, try again”; the raw error goes to the log.',
					true
				),
				choice('B', 'The raw error', 'People see what the provider said, which may be cryptic.')
			],
			replyUrl: 'https://github.com/o/app/pull/305#discussion_r2',
			question: 'comment:2'
		},
		handedReview.open[1],
		{
			axis: 'standards',
			text: 'the provider list is hard-coded: keep it, or read it from settings?',
			path: 'src/sso/providers.ts',
			line: 8,
			fix: 'person',
			choices: [
				choice('A', 'Keep it hard-coded', 'Adding a provider stays a code change.', true),
				choice(
					'B',
					'Read it from settings',
					'An admin adds one; the settings page grows a section.'
				),
				choice('C', 'Both', 'Settings add to the built-in list.')
			],
			replyUrl: 'https://github.com/o/app/pull/305#discussion_r3',
			question: 'comment:3'
		},
		{
			axis: 'spec',
			text: 'the Ticket does not say who may turn SSO off for a team',
			path: 'src/sso/admin.ts',
			fix: 'person',
			replyUrl: 'https://github.com/o/app/pull/305#discussion_r4'
		},
		{
			axis: 'standards',
			text: 'the callback has no test for an expired state',
			path: 'src/sso/callback.spec.ts',
			fix: 'agent'
		}
	]
} as const;
const reviewing =
	scenario === 'review-handed' || scenario === 'review-many' || scenario === 'steps';
const handedNow = scenario === 'review-many' ? manyReview : handedReview;
// in `steps` the hand-back asks two moves (docs/adr/0066): the person's question first, then a Tripwire on `package.json`, which no Ticket named
const handBackSteps: HandBackStep[] = [
	{ cause: 'review', issues: [1] },
	{ cause: 'tripwire', tripwires: [{ file: 'package.json', content: 'a1b2c3d' }] }
];
const stepped = scenario === 'steps' ? { steps: handBackSteps } : {};
entry('264', 44, {
	kind: 'handed',
	to: 'human',
	why: 'Its Review still asks for changes.',
	cause: 'review',
	...(reviewing ? handedNow : {}),
	...stepped
});

// #280's Logbook: a person stopped its build, so the Fleet has a Build of each state
ran('280', 9, '1', 'build', 's-280-1', 0.4, 'stopped by a person');
entry('280', 12, {
	kind: 'buildStarted',
	by: 'go',
	branch: 'nightjar/280',
	base: 'main',
	workflow: null
});
entry('280', 9, { kind: 'thrownAway', branch: null, why: 'stopped by a person', ticket: '1' });
// #272's Logbook, in `review-round`: a Review of two axes that asked for changes, so a Review round is running
if (scenario === 'review-round') {
	entry('272', 14, { kind: 'buildStarted', by: 'go', branch: 'nightjar/272', workflow: null });
	entry('272', 13, { kind: 'ticketBuilt', commit: 'a41c0d2', ticket: '1' });
	entry('272', 12, {
		kind: 'review',
		axis: 'standards',
		verdict: 'changes',
		summary: 'Two files break the coding standards.',
		issues: [
			{
				file: 'src/export.ts',
				line: 31,
				problem: 'the function has two jobs; split it',
				fix: 'agent',
				axis: 'standards'
			},
			{
				file: 'src/export.ts',
				problem: 'a public name the glossary does not know: keep it, or rename it?',
				fix: 'person',
				axis: 'standards'
			}
		],
		session: 's-272-standards'
	});
	entry('272', 11, {
		kind: 'review',
		axis: 'spec',
		verdict: 'approve',
		summary: 'The export does what the Tickets ask and is tested.',
		issues: [],
		session: 's-272-spec'
	});
}
// `review-approved`, `review-ran-out` and `review-fix-failed`: a Feature of two built Tickets whose Review the Logbook map draws as one part with a column per round. #291 is approved in round 2, #292's three rounds keep asking (a person's issue among them) and it is handed back, and #293's fix 1 fails on a red check. Open /features/<id>.
interface DevIssue {
	readonly file: string;
	readonly line?: number;
	readonly problem: string;
	readonly fix: 'agent' | 'person';
}
const REVIEWED = {
	'review-approved': { feature: '291', title: 'Team invites', kind: 'approved' },
	'review-ran-out': { feature: '292', title: 'Audit export', kind: 'ranOut' },
	'review-fix-failed': { feature: '293', title: 'Slack digest', kind: 'fixFailed' }
} as const;
const reviewed =
	scenario === 'review-approved' ||
	scenario === 'review-ran-out' ||
	scenario === 'review-fix-failed'
		? REVIEWED[scenario]
		: null;
// the default scenario, which a Workflow's `serve` captures, holds all three Logbooks too (and nothing on the Tracker or in status, so Today and the Board stay as they are)
const reviewedLogbooks =
	scenario === 'building' ? Object.values(REVIEWED) : reviewed === null ? [] : [reviewed];
// what #292 and #293 leave open when they are handed back
const ranOutOpen = [
	{
		axis: 'standards',
		text: 'the CSV writer has no test for an empty log',
		path: 'src/audit/csv.ts',
		line: 18,
		fix: 'agent'
	},
	{
		axis: 'spec',
		text: 'export every field, or only the ones the Ticket lists?',
		path: 'src/audit/export.ts',
		fix: 'person'
	}
] as const;
const failedOpen = [
	{
		axis: 'standards',
		text: 'the digest is sent twice when the job retries',
		path: 'src/slack/digest.ts',
		line: 44,
		fix: 'agent'
	}
] as const;
for (const { feature: id, kind } of reviewedLogbooks) {
	let minute = 90;
	// each step a few minutes after the one before it
	const next = (gap = 4) => (minute -= gap);
	entry(id, minute, {
		kind: 'buildStarted',
		by: 'go',
		branch: `nightjar/${id}`,
		base: 'main',
		workflow: null,
		// the Review's round limit this run saw, as a real build records it: #292's run ends in round 3 of 3, so two fixes
		reviewFixRounds: kind === 'ranOut' ? 2 : 3
	});
	entry(id, minute, { kind: 'setup', command: 'npm ci', ok: true });
	for (const ticket of ['1', '2']) {
		entry(id, next(), { kind: 'ticketStarted', ticket });
		ran(id, next(6), ticket, 'build', `s-${id}-${ticket}`, 1.1, 'built');
		entry(id, minute, { kind: 'ticketBuilt', commit: `${id}${ticket}a0c1`, ticket });
	}
	// one round of the Review: each axis's Session and its verdict
	const round = (n: number, standards: DevIssue[], spec: DevIssue[]) => {
		for (const [axis, issues] of [
			['standards', standards],
			['spec', spec]
		] as const) {
			const session = `s-${id}-r${String(n)}-${axis}`;
			const verdict = issues.length === 0 ? 'approve' : 'changes';
			ran(id, next(), null, 'review', session, 0.4, verdict, undefined, axis);
			entry(id, minute, {
				kind: 'review',
				axis,
				verdict,
				summary: verdict === 'approve' ? 'It does what it should.' : 'It asks for changes.',
				issues: issues.map((i) => ({ ...i, axis })),
				session
			});
		}
	};
	// a fix between two rounds: its Session, and how it ended
	const fix = (n: number, end: 'fixed' | 'thrownAway', declined: DevIssue[] = []) => {
		const session = `s-${id}-fix${String(n)}`;
		ran(id, next(6), null, 'reviewRound', session, 1.3, end === 'fixed' ? 'fixed' : 'thrown away');
		if (end === 'thrownAway')
			entry(id, next(1), {
				kind: 'checkRed',
				report: 'src/slack/digest.spec.ts > sends once\n  expected 1 call, got 2',
				round: 3,
				rounds: 3,
				session
			});
		entry(id, minute, {
			kind: 'reviewRound',
			round: n,
			end,
			declined: declined.map((d) => ({ ...d, reason: 'The Ticket asks for it as it is.' })),
			...(end === 'fixed'
				? { commit: `${id}f${String(n)}0d` }
				: { why: 'the check stayed red after 3 fix rounds' }),
			session
		});
	};
	const opened = () =>
		entry(id, next(1), {
			kind: 'pullOpened',
			url: `https://github.com/o/app/pull/3${id.slice(1)}`,
			created: true
		});
	const csv = {
		file: 'src/audit/csv.ts',
		line: 18,
		problem: ranOutOpen[0].text,
		fix: 'agent'
	} as const;
	const fields = {
		file: 'src/audit/export.ts',
		problem: ranOutOpen[1].text,
		fix: 'person'
	} as const;
	const zone = {
		file: 'src/audit/csv.ts',
		line: 31,
		problem: 'the date column ignores the time zone',
		fix: 'agent'
	} as const;
	if (kind === 'approved') {
		round(
			1,
			[
				{
					file: 'src/invites.ts',
					line: 12,
					problem: 'the invite link never expires: give it seven days',
					fix: 'agent'
				}
			],
			[]
		);
		fix(1, 'fixed');
		round(2, [], []);
		opened();
	} else if (kind === 'ranOut') {
		round(1, [csv], [fields]);
		fix(1, 'fixed');
		round(2, [csv, zone], [fields]);
		fix(2, 'fixed', [zone]);
		round(3, [csv], [fields]);
		opened();
		entry(id, minute, {
			kind: 'handed',
			to: 'human',
			why: 'Its Review still asks for changes.',
			cause: 'review',
			open: [...ranOutOpen],
			rounds: { used: 2, limit: 2 }
		});
	} else {
		round(
			1,
			[{ file: failedOpen[0].path, line: 44, problem: failedOpen[0].text, fix: 'agent' }],
			[]
		);
		fix(1, 'thrownAway');
		opened();
		entry(id, minute, {
			kind: 'handed',
			to: 'human',
			why: 'Its Review round 1 was thrown away: the check stayed red.',
			cause: 'review',
			open: [...failedOpen],
			rounds: { used: 1, limit: 3 }
		});
	}
}
// `many-builds`: a Feature of eight Tickets built over four Builds, for the Summary of its Logbook page. Six Tickets go smoothly; #4 is handed back in the 1st Build and built in the 2nd, and #7 takes two fix rounds; the Polish Step's condition is never met; the Review asks the person one question, which a Feedback round answers, and approves; and a Conflict fix ends it. Open /features/294.
const MANY_BUILDS = { feature: '294', title: 'Team billing', pull: 394 } as const;
// the default scenario holds its Logbook too, as it does the three above, so a Workflow's capture shows it
if (scenario === 'many-builds' || scenario === 'building') {
	const { feature: id } = MANY_BUILDS;
	const titles: Record<string, string> = {
		'1': 'Plans and prices',
		'2': 'Add a card',
		'3': 'Invoice history',
		'4': 'Prorate a plan change',
		'5': 'Tax numbers',
		'6': 'Seats on the team page',
		'7': 'Retry a failed payment',
		'8': 'Cancel at the period’s end'
	};
	let minute = 26 * 60;
	const next = (gap = 6) => (minute -= gap);
	const begins = (by: 'go' | 'feedback') => {
		entry(id, next(90), {
			kind: 'buildStarted',
			by,
			branch: `nightjar/${id}`,
			base: 'main',
			workflow: 'design',
			steps: [{ name: 'Polish', point: 'afterAllTickets', rounds: 2 }],
			reviewFixRounds: 3
		});
		if (by === 'go') entry(id, minute, { kind: 'setup', command: 'npm ci', ok: true });
	};
	const start = (ticket: string) => {
		entry(id, next(1), { kind: 'ticketStarted', ticket, title: titles[ticket] ?? '' });
	};
	const reds = (ticket: string, build: number, times: number) => {
		for (let round = 1; round <= times; round += 1) {
			const session = `s-${id}-${ticket}-${String(build)}`;
			entry(id, next(1), {
				kind: 'checkRed',
				report: 'src/billing/charge.spec.ts > charges once\n  expected 1 charge, got 2',
				round,
				rounds: 3,
				ticket,
				session
			});
			ran(id, next(4), ticket, 'fix', session, 0.8, `round ${String(round)}`);
		}
	};
	const builds = (ticket: string, build: number, fixes = 0) => {
		start(ticket);
		ran(id, next(), ticket, 'build', `s-${id}-${ticket}-${String(build)}`, 1.9, 'built');
		reds(ticket, build, fixes);
		entry(id, minute, { kind: 'ticketBuilt', commit: `${id}${ticket}b0c1`, ticket });
	};
	const reviews = (verdict: 'approve' | 'changes', build: number) => {
		const session = `s-${id}-review-${String(build)}`;
		ran(id, next(), null, 'review', session, 0.9, verdict);
		entry(id, minute, {
			kind: 'review',
			verdict,
			summary: verdict === 'approve' ? 'It does what it should.' : 'One question is yours.',
			issues:
				verdict === 'approve'
					? []
					: [{ file: 'src/billing/round.ts', problem: whoRounds.text, fix: 'person' }],
			session
		});
	};
	const whoRounds = {
		text: 'Who gets the half cent when a prorated price is rounded?',
		path: 'src/billing/round.ts',
		fix: 'person',
		decision: 1,
		choices: [
			{
				letter: 'A',
				label: 'The customer',
				consequence: 'Every price is rounded down.',
				recommended: true
			},
			{
				letter: 'B',
				label: 'The team',
				consequence: 'Every price is rounded to the nearest cent.',
				recommended: false
			}
		]
	} as const;
	const url = `https://github.com/o/app/pull/${String(MANY_BUILDS.pull)}`;

	begins('go');
	for (const ticket of ['1', '2', '3']) builds(ticket, 1);
	start('4');
	ran(id, next(), '4', 'build', `s-${id}-4-1`, 2.2, 'built');
	reds('4', 1, 3);
	entry(id, next(1), {
		kind: 'handed',
		to: 'human',
		ticket: '4',
		why: 'its check failed after 3 fix rounds.',
		cause: 'check'
	});

	begins('go');
	builds('4', 2);
	for (const ticket of ['5', '6']) builds(ticket, 2);
	builds('7', 2, 2);
	builds('8', 2);
	ran(id, next(), null, 'step', `s-${id}-polish`, 1.4, 'design/Polish: round 2');
	entry(id, minute, {
		kind: 'stepVerdict',
		workflow: 'design',
		step: 'Polish',
		verdict: 'unmet',
		why: 'the invoice table still scrolls sideways on a phone.',
		rounds: 2,
		left: ['the invoice table at 390px'],
		session: `s-${id}-polish`
	});
	reviews('changes', 2);
	entry(id, next(1), { kind: 'pullOpened', url, created: true });
	entry(id, minute, {
		kind: 'handed',
		to: 'human',
		why: 'Its Review asks you one question.',
		cause: 'review',
		open: [{ ...whoRounds, choices: [...whoRounds.choices] }]
	});

	begins('feedback');
	ran(id, next(), null, 'feedback', `s-${id}-feedback`, 1.2, 'answered 1');
	entry(id, minute, {
		kind: 'feedbackRound',
		end: 'answered',
		answered: ['1'],
		feedback: [{ id: '1', author: 'ann', text: '1A' }],
		left: [],
		session: `s-${id}-feedback`
	});
	reviews('approve', 3);
	entry(id, next(1), { kind: 'pullOpened', url, created: false });

	ran(id, next(90), null, 'conflicts', `s-${id}-conflicts`, 0.7, 'conflicts 1');
	entry(id, minute, {
		kind: 'conflictFix',
		round: 1,
		rounds: 2,
		conflicting: ['src/billing/charge.ts'],
		end: 'pushed',
		session: `s-${id}-conflicts`
	});
}
// The drafts the Code host stand-in holds below, as each Feature's Logbook shows it opened: #268 and #266 merged since this morning, #260 two days ago, and #269 is open with a conflict
const DAY = 24 * 60;
entry('268', 70, { kind: 'pullOpened', url: 'https://github.com/o/app/pull/301', created: true });
entry('266', 6 * 60, {
	kind: 'buildStarted',
	by: 'go',
	branch: 'nightjar/266',
	workflow: null
});
entry('266', 5 * 60, {
	kind: 'pullOpened',
	url: 'https://github.com/o/app/pull/296',
	created: true
});
entry('260', 3 * DAY, {
	kind: 'pullOpened',
	url: 'https://github.com/o/app/pull/290',
	created: true
});
entry('269', 4 * 60, {
	kind: 'pullOpened',
	url: 'https://github.com/o/app/pull/303',
	created: true
});

const file = new StatusFile({
	path: join(root, '.factory', 'status.json'),
	spend: fileSpend(ledger),
	now: clock,
	// a pid that is alive, except in `stopped`
	pid: scenario === 'stopped' ? 2 ** 22 : process.pid,
	dailyUsd: 8,
	watching: scenario === 'idle' || settings !== null,
	trackerAccount: { name: 'ann', id: '583231' },
	claudeAccount: { kind: 'known', email: 'ann@work.example', organization: 'Acme' },
	...(settings === null ? {} : { factoryAtStart: settings.factoryAtStart }),
	// the default scenario's run was started with a flag over the mock config.json's `parallel`, so Settings says so beside Slots
	...(scenario === 'building' ? { flags: { parallel: 3 } } : {})
});

file.happened({
	kind: 'pull',
	feature: '271',
	title: 'Bulk edit',
	url: 'https://github.com/o/app/pull/298',
	startedAt: ago(141),
	tickets: { built: 2, total: 2 }
});
file.happened({ kind: 'built', feature: '268', ticket: '1' });
file.happened({
	kind: 'pull',
	feature: '268',
	title: 'Webhook retries',
	url: 'https://github.com/o/app/pull/301',
	startedAt: ago(100),
	tickets: { built: 2, total: 2 }
});
// the runs that opened the drafts the Code host stand-in holds, which give the page their titles
file.happened({
	kind: 'pull',
	feature: '260',
	title: 'Rate limits',
	url: 'https://github.com/o/app/pull/290',
	startedAt: ago(3 * 24 * 60 + 40),
	tickets: { built: 3, total: 3 }
});
file.happened({
	kind: 'pull',
	feature: '266',
	title: 'Bulk import',
	url: 'https://github.com/o/app/pull/296',
	startedAt: ago(6 * 60),
	tickets: { built: 4, total: 4 }
});
file.happened({
	kind: 'pull',
	feature: '269',
	title: 'Slack alerts',
	url: 'https://github.com/o/app/pull/303',
	startedAt: ago(5 * 60),
	tickets: { built: 2, total: 2 }
});
if (reviewing) {
	file.happened({
		kind: 'needs-info',
		feature: '264',
		ticket: null,
		why: 'Its Review still asks for changes.',
		...handedNow,
		...(scenario === 'steps'
			? {
					cause: 'review' as const,
					...stepped,
					// each step's line of the comment, then how to restart
					next: [
						...nextOf(
							severalWords(
								{
									tickets: { built: 1, total: 1 },
									lone: false,
									pull: { id: 305, url: 'https://github.com/o/app/pull/305' },
									signals: DEFAULT_SIGNAL_NAMES,
									review: {
										issues: [
											{ fix: 'agent' },
											{ fix: 'person', choices: [...handedReview.open[1].choices] }
										],
										end: { kind: 'person' }
									}
								},
								handBackSteps,
								'human'
							)
						)
					]
				}
			: {})
	});
}
// the Feature of `review-approved`, `review-ran-out` and `review-fix-failed`: its draft opened, and, where the Review handed it back, what the build recorded
if (reviewed !== null) {
	const handedBack =
		scenario === 'review-ran-out'
			? { open: [...ranOutOpen], rounds: { used: 2, limit: 2 } }
			: scenario === 'review-fix-failed'
				? { open: [...failedOpen], rounds: { used: 1, limit: 3 } }
				: null;
	if (handedBack === null)
		file.happened({
			kind: 'pull',
			feature: reviewed.feature,
			title: reviewed.title,
			url: `https://github.com/o/app/pull/3${reviewed.feature.slice(1)}`,
			startedAt: ago(90),
			tickets: { built: 2, total: 2 }
		});
	else
		file.happened({
			kind: 'needs-info',
			feature: reviewed.feature,
			ticket: null,
			why: 'Its Review still asks for changes.',
			...handedBack
		});
}
file.happened({
	kind: 'failed',
	feature: '270',
	title: 'Saved filters',
	why: 'the check failed after 3 fix rounds',
	startedAt: ago(55)
});

// The Tracker the page reads, in memory: the Queue and Waiting on you come from it in every scenario, `off` too.
const tracker = new FakeTracker('ann');
const ticket = (id: string, open = true) =>
	tracker.add({ id, title: `Ticket ${id}`, open, signals: ['ready'] });
// what the Ticket contract asks of a lone issue's body
const CRITERIA = '### Acceptance criteria\n\n- [ ] it works';
for (const id of ['276', '277', '279']) ticket(id, id !== '276');
// #278 waits for #279 and for #999 of another Feature, so #275's panel lists it last; its body carries markup the panel strips
tracker.add({
	id: '278',
	title: 'Share a saved filter',
	signals: ['ready'],
	blockedBy: ['279', '999'],
	body: [
		'Share a filter by link. <img src=x onerror="alert(1)"><script>alert(2)</script>',
		'',
		'### Acceptance criteria',
		'',
		'- [ ] a link opens the filter',
		'- [x] the link names no account',
		'',
		'**Model:** sonnet'
	].join('\n')
});
tracker
	.add({
		id: '275',
		title: 'Saved filters v2',
		assignees: ['ann'],
		signals: ['go'],
		children: ['276', '277', '278', '279'],
		body: [
			'## Problem Statement',
			'',
			'A person sets the same filters **every day**. See [the ADR](https://example.com/adr).',
			'',
			'## Solution',
			'',
			'1. Save a filter by name.',
			'2. Share it by link.',
			'   - read-only for others',
			'',
			'```ts',
			'const filter = { tag: "<b>" };',
			'```'
		].join('\n')
	})
	.add({ id: '281', title: 'CSV <export>', assignees: ['ann'], signals: ['go'] })
	.add({ id: '262', title: 'Audit log', assignees: ['ann'], signals: ['needsInfo'] })
	.add({ id: '264', title: 'SSO', assignees: ['ann'], signals: ['human'] });
// Their Status notes: a long reason and a Next step, as a card on the Board shows them
const waitingNote = (feature: string, sentence: string, next: string[], cause?: Cause) =>
	statusNoteText({
		state: 'waiting',
		sentence,
		...(cause === undefined ? {} : { cause }),
		tickets: [],
		pull: null,
		next,
		earlier: [],
		logbook: { feature, session: null }
	});
await tracker.statusNote(
	'262',
	// the Cause its Logbook's hand-back records, as the build writes both
	waitingNote(
		'262',
		'git commit failed: error: 1Password: agent returned an error',
		[
			'Fix the cause named above.',
			'On this Feature, remove `needs-info` and add `factory-go` (keep it assigned to you).',
			'Nightjar builds the Feature again.'
		],
		'machine'
	)
);
// what a hand-back's comment says of the build behind the draft `id`
const builtInto = (id: number): BuiltFacts => ({
	tickets: { built: 1, total: 1 },
	lone: false,
	pull: { id, url: `https://github.com/o/app/pull/${String(id)}` },
	signals: DEFAULT_SIGNAL_NAMES
});
// the Next step of a Review that still asks for changes after its rounds
const reviewNext = (id: number) => [
	...nextOf(
		reviewWords(builtInto(id), {
			issues: [{ fix: 'agent' }, { fix: 'agent' }],
			end: { kind: 'exhausted', rounds: 3 },
			atLimit: false
		})
	)
];
await tracker.statusNote(
	'264',
	waitingNote('264', 'Its Review still asks for changes.', reviewNext(305))
);
// the Next step of a Feature the Preflight had a question about, in its comment's own sentences
const questionsNext = () => [
	...nextOf(
		preflightQuestionWords({
			lone: false,
			signals: DEFAULT_SIGNAL_NAMES,
			questions: [{ question: 'Which CRM is meant?', recommendation: 'The one sales uses' }]
		})
	)
];
// the Next step of a Feature the Preflight found out of reach, in its comment's own sentences
const outOfReachNext = () => [
	...nextOf(
		outOfReachWords({
			lone: false,
			signals: DEFAULT_SIGNAL_NAMES,
			reason: 'It needs a paid API key that the build has no access to.'
		})
	)
];
if (scenario === 'preflight-stopped') {
	// the Preflight's Status notes and Tracker Signals: questions give needs info, out of reach gives needs a person
	tracker
		.add({ id: '285', title: 'Sync with the CRM', assignees: ['ann'], signals: ['needsInfo'] })
		.add({ id: '286', title: 'Live chat widget', assignees: ['ann'], signals: ['human'] });
	// the Next steps a run writes, whose "above" and "here" the card words for itself
	const questions = questionsNext();
	const asks = 'Preflight: questions. Nightjar built nothing, as the Feature leaves these open.';
	const reach =
		'Preflight: out of reach. Nightjar built nothing, as its Sessions cannot build this Feature.';
	const fixes = outOfReachNext();
	await tracker.statusNote('285', waitingNote('285', asks, questions));
	await tracker.statusNote('286', waitingNote('286', reach, fixes));
	file.happened({
		kind: 'needs-info',
		feature: '285',
		ticket: null,
		why: 'the Preflight has questions',
		next: questions
	});
	file.happened({
		kind: 'needs-info',
		feature: '286',
		ticket: null,
		why: 'the Preflight says it is out of reach',
		next: fixes
	});
	file.happened({
		kind: 'pull',
		feature: '287',
		title: 'Export to CSV',
		url: 'https://github.com/o/app/pull/310',
		startedAt: ago(71),
		tickets: { built: 1, total: 1 }
	});
}
// `causes`: Your move with one Feature for each Cause. The ones handed back carry a Signal and a Status note that names the Cause; #262 (unknown: its note names none, as one from before Causes were) and #269 (a pull request with a conflict) are in every scenario; the pull requests that ask for red Pull checks and for changes, and the Stranded Feature, follow below, where the Code host stand-in and the Logbook are.
if (scenario === 'causes') {
	const handBack = async (
		id: string,
		title: string,
		signal: 'needsInfo' | 'human',
		cause: Cause,
		sentence: string,
		next: string[]
	) => {
		tracker.add({ id, title, assignees: ['ann'], signals: [signal] });
		await tracker.statusNote(id, waitingNote(id, sentence, next, cause));
	};
	await handBack(
		'510',
		'Sync with the CRM',
		'needsInfo',
		'question',
		'Preflight: questions. Nightjar built nothing, as the Feature leaves these open.',
		questionsNext()
	);
	await handBack(
		'511',
		'Live chat widget',
		'human',
		'outOfReach',
		'Preflight: out of reach. Nightjar built nothing, as its Sessions cannot build this Feature.',
		outOfReachNext()
	);
	await handBack(
		'512',
		'Team invites',
		'human',
		'review',
		'Its Review still asks for changes.',
		reviewNext(612)
	);
	await handBack(
		'513',
		'Saved views',
		'human',
		'check',
		'The check fails after #5131: the same failure twice in a row ended the fix rounds after 2 of 3.',
		['Fix the failing check on the branch.', 'Then give the Go again.']
	);
	// its Status note could not be written, so its reason is the run's own, which holds the whole log
	tracker.add({ id: '514', title: 'Webhook log', assignees: ['ann'], signals: ['needsInfo'] });
	file.happened({
		kind: 'needs-info',
		feature: '514',
		ticket: null,
		why: MOCK_HOOK_REASON,
		next: ['Fix what failed on this machine.', 'Then give the Go again.'],
		cause: 'machine'
	});
	await handBack(
		'515',
		'Audit export',
		'needsInfo',
		'passing',
		'gh could not read issue #776: dial tcp 192.0.2.1:443: connect: network is unreachable.',
		['Give the Go again once the network is back.']
	);
	await handBack(
		'516',
		'Dark charts',
		'human',
		'note',
		'The Feature is a note: Nightjar wrote its findings, not code.',
		[...nextOf(noteWords(builtInto(616)))]
	);
	await handBack(
		'518',
		'Faster search',
		'human',
		'tripwire',
		'1 Tripwire holds it for a person: its branch changes a guarded file or adds a guarded line that neither the Feature nor its Tickets name.',
		[
			...nextOf(
				tripwireWords(
					builtInto(618),
					[{ kind: 'path', file: 'package.json', content: null, guard: 'check' }],
					null
				)
			)
		]
	);
	await handBack(
		'519',
		'Export API',
		'human',
		'secretFound',
		"Nightjar could not push `factory/519-export-api`: the Code host's push protection found a secret in `src/export/client.ts:12`.",
		[
			...nextOf(
				secretFoundWords({
					host: 'GitHub',
					spots: [{ file: 'src/export/client.ts', line: 12 }],
					branch: 'factory/519-export-api',
					signals: DEFAULT_SIGNAL_NAMES
				})
			)
		]
	);
	// Stranded: a run took the Feature (working on, a pid no process holds) and ended without an outcome
	tracker.add({ id: '517', title: 'Bulk archive', assignees: ['ann'], signals: ['working'] });
	entry('517', 40, {
		kind: 'buildStarted',
		by: 'go',
		branch: 'nightjar/517',
		base: 'main',
		workflow: null
	});
	entry('517', 40, { kind: 'signal', signal: 'working', on: true, pid: 2 ** 22 });
}
// `blocked`: Feature #530 is on the Shelf, and its Ticket #531 waits on #472, a Ticket of Feature #471, whose draft pull request is open (it is made below, with the Code host stand-in); so the drawer of #530 (`--get '/feature?id=530'`) names #471 and its pull request. One card of each kind that carries "Waits on Feature #N" stands on the Board: #530 on the Shelf, #540 in the Queue, #550 in Waiting on you (it waits on #471, which is on the page, and on #480, Bob's, which is not: its id links to the Tracker), and #560 in Pull request, a draft with a Ticket built and one that waits; #471 itself is in Pull request and waits on none.
if (scenario === 'blocked') {
	tracker
		.add({ id: '472', title: 'Save a view' })
		.add({ id: '471', title: 'Saved views', assignees: ['ann'], children: ['472'] })
		.add({
			id: '531',
			title: 'Export a view as CSV',
			signals: ['ready'],
			blockedBy: ['472'],
			body: '### Acceptance criteria\n\n- [ ] a view downloads as a CSV'
		})
		.add({ id: '530', title: 'Export views', assignees: ['ann'], children: ['531'] })
		.add({ id: '541', title: 'Copy a link to a view', signals: ['ready'], blockedBy: ['472'] })
		.add({
			id: '540',
			title: 'Share views',
			assignees: ['ann'],
			signals: ['go'],
			children: ['541']
		})
		.add({ id: '481', title: 'Chart a view' })
		.add({ id: '480', title: 'Team reports', assignees: ['bob'], children: ['481'] })
		.add({ id: '551', title: 'Print a view', signals: ['ready'], blockedBy: ['472'] })
		.add({ id: '552', title: 'Print a chart', signals: ['ready'], blockedBy: ['481'] })
		.add({
			id: '550',
			title: 'Print views',
			assignees: ['ann'],
			signals: ['needsInfo'],
			children: ['551', '552']
		})
		.add({ id: '561', title: 'Rename a view', open: false })
		.add({ id: '562', title: 'Rename a view in a link', signals: ['ready'], blockedBy: ['472'] })
		.add({ id: '560', title: 'Rename views', assignees: ['ann'], children: ['561', '562'] });
	await tracker.statusNote(
		'550',
		waitingNote(
			'550',
			'Waits on Features #471, whose draft pull request #340 is open, and #480, which has no Go and no pull request yet. Nightjar built nothing for this Feature.',
			[
				'Review and merge #340.',
				'Add the label `go` to Feature #480. Review and merge what Nightjar then opens.'
			]
		)
	);
	// what the hand-back recorded, so its Waiting on you card says "Another Feature has to merge first" (and not "answer what it asked"), its Next step worded for the card
	file.happened({
		kind: 'needs-info',
		feature: '550',
		ticket: null,
		why: 'its Tickets wait on other Features: #471, #480',
		next: [
			'Review and merge #340.',
			'Add the label `go` to Feature #480. Review and merge what Nightjar then opens.',
			'Swap the label `needs-info` for `go` here. Nightjar then builds both Tickets.'
		],
		cause: 'question',
		blocking: ['471', '480']
	});
}
// `not-building`: Your move names each item that carries the Go and that a run will not build, as `nightjar doctor` lists them under Not building: a Feature assigned to nobody (#610), one assigned to bob (#620), the Go on a Ticket (#640) of ann's Feature #641, which eve, who is not trusted, gave and a run leaves, and ann's Feature #650, which a run would hand back, as its Ticket #651 has no ready Signal. The Go on Ticket #630 of ann's Feature #631, which a trusted person gave, is not named: a run moves it by itself.
if (scenario === 'not-building') {
	ticket('611');
	ticket('621');
	tracker
		.add({ id: '610', title: 'Audit trail', signals: ['go'], children: ['611'] })
		.add({
			id: '620',
			title: 'Team dashboards',
			assignees: ['bob'],
			signals: ['go'],
			children: ['621']
		})
		.add({
			id: '630',
			title: 'Add the export button',
			assignees: ['ann'],
			signals: ['go', 'ready']
		})
		.add({ id: '631', title: 'Export to PDF', assignees: ['ann'], children: ['630'] })
		.add({ id: '640', title: 'Add the share link', signals: ['go', 'ready'] })
		.add({ id: '641', title: 'Share a view', assignees: ['ann'], children: ['640'] })
		.add({ id: '651', title: 'Pick a date range' })
		.add({
			id: '650',
			title: 'Filter by date',
			assignees: ['ann'],
			signals: ['go'],
			children: ['651']
		});
	// ann, who is trusted, gave #630 the Go, so a run moves it to #631; eve, who is not, gave #640 the Go, which stays
	tracker.giveGo('630', 'ann').giveGo('640', 'eve');
}
// The Shelf: Features of ann's that carry no Signal. One has a Ticket; the rest are lone issues. Bob's is on no Shelf of hers.
ticket('301');
tracker
	.add({ id: '300', title: 'Dark <mode>', assignees: ['ann'], children: ['301'] })
	.add({ id: '302', title: 'Fix the typo on the pricing page', assignees: ['ann'] })
	.add({ id: '303', title: 'Theirs', assignees: ['bob'] })
	// open, with no Signal, while their drafts wait for review on the Code host stand-in: the page puts them in Pull request
	.add({ id: '271', title: 'Bulk edit', assignees: ['ann'] })
	.add({ id: '269', title: 'Slack alerts', assignees: ['ann'] });
if (scenario === 'preflight-stopped')
	tracker.add({ id: '287', title: 'Export to CSV', assignees: ['ann'] });
if (reviewed !== null)
	tracker.add({
		id: reviewed.feature,
		title: reviewed.title,
		assignees: ['ann'],
		...(scenario === 'review-approved' ? {} : { signals: ['human' as const] })
	});
if (scenario === 'many-builds')
	tracker.add({ id: MANY_BUILDS.feature, title: MANY_BUILDS.title, assignees: ['ann'] });
// the Feature a run is building carries the working Signal. In `stopped` its run is gone and nothing took the Signal off, so the page finds it Stranded and shows it in Waiting on you.
if (
	scenario === 'building' ||
	scenario === 'two-builds' ||
	scenario === 'stopped' ||
	scenario === 'review-round' ||
	scenario === 'step-rounds' ||
	scenario === 'conflict-fix' ||
	scenario === 'long-session'
)
	tracker.add({ id: '272', title: 'Custom <views>', assignees: ['ann'], signals: ['working'] });
// `wall`: 60 Features for the factory (`/factory`), in every group of its wall
if (scenario === 'wall') {
	for (const { id, title, cause } of HANDED_BACK) {
		tracker.add({ id, title, assignees: ['ann'], signals: ['human'] });
		await tracker.statusNote(
			id,
			waitingNote(id, 'Nightjar stopped and needs you.', ['Read why, then give the Go.'], cause)
		);
	}
	for (const { id, title } of BUILDING)
		tracker.add({ id, title, assignees: ['ann'], signals: ['working'] });
	for (const { id, title } of QUEUED)
		tracker.add({ id, title, assignees: ['ann'], signals: ['go'] });
	for (const { id, title } of [...DRAFTS, ...SHELVED])
		tracker.add({ id, title, assignees: ['ann'] });
}
// `shelf` has more than a Shelf lists, so the page ends it with "and N more in the Tracker"
if (scenario === 'shelf') {
	for (let i = 1; i <= SHELF_MAX + 7; i += 1) {
		const id = `4${String(i).padStart(2, '0')}`;
		tracker.add({ id, title: `Idea ${String(i)}`, assignees: ['ann'] });
	}
}

if (
	scenario === 'building' ||
	scenario === 'two-builds' ||
	scenario === 'stopped' ||
	scenario === 'review-round' ||
	scenario === 'step-rounds' ||
	scenario === 'conflict-fix' ||
	scenario === 'fleet' ||
	scenario === 'many-repos' ||
	scenario === 'sweep' ||
	scenario === 'long-session'
) {
	const log = (name: string, texts: readonly string[]) =>
		writeFileSync(
			join(root, '.factory', 'logs', `${name}.jsonl`),
			texts
				.map((text) =>
					JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text }] } })
				)
				.join('\n')
		);
	// the Session in flight: its text, its Tool calls and what they printed
	transcript('dev', [
		['Reading the views list and its spec.', 'cat src/views.ts'],
		[
			'Rendering the saved views as a list.',
			'npm test -- views',
			' FAIL  src/views.spec.ts > lists views by name\n  expected "Mine" before "Team"\n Tests  1 failed | 18 passed'
		],
		[
			'Sorting by name, not by date.',
			'edit src/views.ts',
			'The file src/views.ts has been updated.'
		],
		['Running the views specs again.', 'npm test -- views', ' Tests  19 passed (19)'],
		['The list renders; now the share links.', 'npm run lint', '0 problems']
	]);
	transcript('s-272-1', [
		['Adding the view model.', 'npm run typecheck', 'src/models.ts(30,5): error TS18048'],
		['Guarding the owner.', 'npm run typecheck', 'ok'],
		[
			'Committing Ticket 1.',
			'git commit -m "Custom views: models"',
			'[nightjar/272 a1b2c3d] Custom views: models'
		]
	]);
	// `long-session`: the same two Sessions as Claude Code writes them, the running one and Ticket 1's, ended
	if (scenario === 'long-session') {
		writeFileSync(join(logs, 'dev.jsonl'), streamJson('dev', RUNNING, false));
		writeFileSync(join(logs, 's-272-1.jsonl'), streamJson('s-272-1', FINISHED, true));
	}
	// the build in flight writes its Logbook as it goes: open /features/272 to watch it
	const building = (minutes: number, entry: Decision & Place) =>
		logbook.write({ at: ago(minutes), feature: '272', ...entry });
	building(20, {
		kind: 'buildStarted',
		by: 'go',
		branch: 'nightjar/272',
		base: 'main',
		workflow: 'default'
	});
	building(20, { kind: 'signal', signal: 'working', on: true });
	building(20, { kind: 'preflight', answer: 'buildable' });
	building(20, { kind: 'setup', command: 'npm ci', ok: true });
	building(20, { kind: 'ticketStarted', ticket: '1' });
	building(15, {
		kind: 'checkRed',
		report: MOCK_GATE_REPORT,
		round: 1,
		rounds: 3,
		ticket: '1',
		session: 's-272-1'
	});
	session('272', '1', 12, 1.2);
	building(11, { kind: 'ticketBuilt', commit: 'a1b2c3d', ticket: '1' });
	// its Workflow's Step after each Ticket, done on the first, which the card marks done
	building(11, {
		kind: 'stepVerdict',
		workflow: 'default',
		step: 'lint-fix',
		verdict: 'done',
		left: [],
		ticket: '1'
	});
	building(11, { kind: 'ticketStarted', ticket: '3' });
	// `step-rounds`: the Workflow's Polish Step, which goes round up to 3 times, is in its second round. Its first round left two items; Audit, which may go round twice, has not started, and lint-fix, with no until, ran once on each Ticket
	const rounding = scenario === 'step-rounds';
	if (rounding) {
		ran('272', 10.5, '3', 'build', 's-272-3', 1.1, 'built');
		building(10, { kind: 'ticketBuilt', commit: 'c3d4e5f', ticket: '3' });
		building(9.5, {
			kind: 'stepVerdict',
			workflow: 'default',
			step: 'lint-fix',
			verdict: 'done',
			left: [],
			ticket: '3'
		});
		ran('272', 8, null, 'step', 's-272-polish', 0.6, 'default/polish: round 1');
		building(7, {
			kind: 'stepRound',
			workflow: 'default',
			step: 'polish',
			round: 1,
			rounds: 3,
			holds: false,
			left: [
				'src/views.css: the hover colour is a raw hex',
				'src/views-list.ts: the empty state has no heading'
			],
			session: 's-272-polish'
		});
	}
	const reviewing = scenario === 'review-round';
	// a Conflict fix works on the pull request, so it has no Ticket either
	const conflicting = scenario === 'conflict-fix';
	const wholeFeature = reviewing || conflicting || rounding;
	file.doing({
		kind: 'building',
		feature: '272',
		title: 'Custom <views>',
		// a Review round, or a Step after all Tickets, works on the whole Feature, so it has no Ticket
		ticket: wholeFeature ? null : '3',
		step: reviewing ? 'reviewRound' : conflicting ? 'conflicts' : rounding ? 'step' : 'build',
		...(rounding ? { stepName: 'polish' } : {}),
		round: reviewing ? 2 : rounding ? 2 : 1,
		rounds: reviewing ? 2 : 3,
		session: 'dev',
		startedAt: ago(4),
		featureStartedAt: ago(20),
		// its Workflow, whose Steps the card names under its Steps bar; a Step with an `until` says how many rounds it may run
		workflow: {
			name: 'default',
			steps: rounding
				? [
						{ name: 'lint-fix', point: 'afterEachTicket' },
						{ name: 'polish', point: 'afterAllTickets', rounds: 3 },
						{ name: 'audit', point: 'afterAllTickets', rounds: 2 }
					]
				: [
						{ name: 'lint-fix', point: 'afterEachTicket' },
						{ name: 'critique', point: 'afterAllTickets' },
						{ name: 'polish', point: 'afterAllTickets', rounds: 3 }
					]
		},
		tickets: wholeFeature
			? [
					{ id: '1', title: 'Models', state: 'built' },
					{ id: '3', title: 'Views list', state: 'built' },
					{ id: '4', title: 'Share links', state: 'built' }
				]
			: [
					{ id: '1', title: 'Models', state: 'built' },
					{ id: '3', title: 'Views list', state: 'building' },
					{ id: '4', title: 'Share links', state: 'waiting', why: 'waits for #3' }
				]
	});
	// the default scenario's run is on a Login pool: the first login is paused on the five-hour limit, so the Session is on the next
	if (scenario === 'building') {
		const paths = (name: string) => [join(root, name, 'nightjar-pause.json')];
		const [work, home] = [paths('login-work'), paths('login-default')];
		const held = { limit: 'usage', window: 'fiveHour', until: ago(-95) } as const;
		for (const path of work)
			fileLoginPauses(path).write({ ...held, fill: null, reset: held.until, at: ago(9) }, now);
		file.poolRead([
			{
				name: 'work',
				paths: work,
				account: { kind: 'known', email: 'ann@work.example', organization: 'Acme' },
				pause: held
			},
			{
				name: 'default',
				paths: home,
				account: { kind: 'known', email: 'ann@home.example', organization: null },
				pause: null
			}
		]);
		file.sessionOn('272', 'dev', 'default');
	}
	if (scenario === 'two-builds') {
		// the second Slot's build, newer than the first, with its own Session
		log('dev-2', [
			'Reading src/digest.ts',
			'Bash npm run check',
			'Lint is clean; now the digest model.'
		]);
		file.doing({
			kind: 'building',
			feature: '276',
			title: 'Weekly digest',
			ticket: '1',
			// a Step's round, after its first Ticket's build, which the card names
			step: 'step',
			stepName: 'changelog',
			round: 1,
			rounds: 1,
			session: 'dev-2',
			workflow: {
				name: 'docs',
				steps: [
					{ name: 'changelog', point: 'afterEachTicket' },
					{ name: 'docs-check', point: 'afterAllTickets' }
				]
			},
			startedAt: ago(2),
			featureStartedAt: ago(2),
			tickets: [
				{ id: '1', title: 'Digest model', state: 'building' },
				{ id: '2', title: 'Digest email', state: 'waiting', why: 'waits for #1' }
			]
		});
	}
	// `fleet`: each trouble the Fleet names, so its words and marks show. #272 is Costly, its Ticket's try in flight past 80% of its cap after an earlier try's spend, and #283 in a second Slot is Stuck, its Session and Logbook quiet for longer than the Stuck time
	if (scenario === 'fleet') {
		ran('272', 6, '3', 'build', 's-272-3a', 12.6, 'failed: overloaded', 'passing');
		tracker.add({ id: '283', title: 'Invoice PDFs', assignees: ['ann'], signals: ['working'] });
		log('dev-3', ['Reading src/invoice.ts', 'Bash npm run render-pdf']);
		const quiet = new Date(now.getTime() - 16 * 60_000);
		utimesSync(join(logs, 'dev-3.jsonl'), quiet, quiet);
		logbook.write({
			at: ago(19),
			feature: '283',
			kind: 'buildStarted',
			by: 'go',
			branch: 'nightjar/283',
			base: 'main',
			workflow: 'default'
		});
		file.doing({
			kind: 'building',
			feature: '283',
			title: 'Invoice PDFs',
			ticket: '1',
			step: 'build',
			round: 1,
			rounds: 3,
			session: 'dev-3',
			startedAt: ago(19),
			featureStartedAt: ago(19),
			tickets: [{ id: '1', title: 'Render an invoice', state: 'building' }]
		});
	}
} else if (scenario === 'wall') {
	for (const { id, title, built, of } of BUILDING)
		file.doing({
			kind: 'building',
			feature: id,
			title,
			ticket: built < of ? `${id}-${String(built + 1)}` : null,
			step: of === 0 ? 'preflight' : built < of ? 'build' : 'reviewRound',
			round: 1,
			rounds: 3,
			session: `dev-${id}`,
			startedAt: ago(4),
			featureStartedAt: ago(20),
			tickets: Array.from({ length: of }, (_, i) => ({
				id: `${id}-${String(i + 1)}`,
				title: `Ticket ${String(i + 1)}`,
				state: i < built ? 'built' : i === built ? 'building' : 'waiting'
			}))
		});
} else if (
	settings !== null ||
	scenario === 'idle' ||
	scenario === 'preflight-stopped' ||
	scenario === 'causes' ||
	scenario === 'blocked' ||
	scenario === 'merge-order' ||
	scenario === 'survey'
) {
	file.doing({ kind: 'idle', nextPollAt: new Date(now.getTime() + 120_000).toISOString() });
} else if (scenario === 'paused') {
	// Claude's five-hour usage limit, reached three hours before it resets, with the weekly window warning beneath it
	const pause = {
		limit: 'usage',
		window: 'fiveHour',
		fill: null,
		reset: ago(-180),
		work: { feature: '275', ticket: '277', kept: true }
	} as const;
	file.doing({ kind: 'paused', why: pauseWords(pause, now), until: pause.reset, ...pause });
	// whose limit it is, with one account to go on with and one that is Paused too
	file.pausedOn({
		account: { kind: 'known', email: 'ann@work.example', organization: 'Acme' },
		profiles: [
			{
				name: 'personal',
				account: { kind: 'known', email: 'ann@home.example', organization: null },
				pausedUntil: null
			},
			{
				name: 'side',
				account: { kind: 'known', email: 'ann@side.example', organization: null },
				pausedUntil: ago(-26 * 60)
			}
		]
	});
	file.limitRead({
		window: 'weekly',
		fill: 82,
		resetsAt: Math.floor(now.getTime() / 1000) + 2 * 86_400
	});
} else {
	file.doing({ kind: 'off' });
}

// `many-repos`: the Fleet over several repos. The run's Home repo is this folder; each other repo has a folder of its own with its .factory/, as a run that fetched it leaves, and one is recorded though its folder is gone. Queued Features name their repos in a Repo line, one a repo the run has not fetched yet. `sweep` is the same world with a Sweep over it, drawn as a grid.
const repos: RecordedRepo[] = [];
if (scenario === 'many-repos' || scenario === 'sweep') {
	const home = 'contoso/Fabrikam/app';
	const api = 'contoso/Fabrikam/api';
	const web = 'contoso/Fabrikam/web';
	const gone = 'contoso/Fabrikam/legacy';
	const folder = () => {
		const dir = mkdtempSync(join(tmpdir(), 'nightjar-ui-dev-repo-'));
		siblings.push(dir);
		mkdirSync(join(dir, '.factory'), { recursive: true });
		return dir;
	};
	// a build that began `minutes` ago in the repo and, with `lasted`, ended in a fault that long after; its Session cost `costUsd`
	const buildIn = (
		dir: string,
		name: string,
		feature: string,
		minutes: number,
		lasted: number | null,
		costUsd: number
	) => {
		const book = fileLogbook(dir);
		book.write({
			at: ago(minutes),
			feature,
			kind: 'buildStarted',
			by: 'go',
			branch: `factory/${feature}`,
			base: 'main',
			workflow: null
		});
		if (lasted !== null) {
			book.write({
				at: ago(minutes - lasted),
				feature,
				kind: 'fault',
				place: 'while building Ticket #1',
				why: 'the check failed after 3 fix rounds',
				passing: false
			});
		}
		record(join(dir, '.factory', 'runs.jsonl'), {
			at: ago(minutes - (lasted ?? 0)),
			repo: name,
			feature,
			ticket: null,
			branch: `factory/${feature}`,
			step: 'build',
			session: `s-${name}-${feature}`,
			costUsd,
			outcome: lasted === null ? 'built' : 'failed',
			durationMs: (lasted ?? 5) * 60_000
		});
	};
	const apiDir = folder();
	const webDir = folder();
	const goneDir = folder();
	rmSync(goneDir, { recursive: true, force: true });
	buildIn(apiDir, api, '502', 7, null, 0.8);
	buildIn(apiDir, api, '503', 300, 12, 3.4);
	buildIn(webDir, web, '504', 180, 25, 5.1);
	// the api repo's run has a Build in a Slot; the web repo's run is off
	new StatusFile({
		path: join(apiDir, '.factory', 'status.json'),
		spend: fileSpend(join(apiDir, '.factory', 'runs.jsonl')),
		now: clock,
		pid: process.pid,
		dailyUsd: 8
	}).doing({
		kind: 'building',
		feature: '502',
		title: 'Rate limit the API',
		ticket: '1',
		step: 'build',
		round: 1,
		rounds: 3,
		session: null,
		startedAt: ago(7),
		featureStartedAt: ago(7),
		// its Workflow, whose Steps the Fleet names on its Build's row
		workflow: {
			name: 'api',
			steps: [
				{ name: 'lint-fix', point: 'afterEachTicket' },
				{ name: 'openapi-check', point: 'afterAllTickets' }
			]
		}
	});
	tracker
		.add({
			id: '505',
			title: 'Rate limit the web client',
			assignees: ['ann'],
			signals: ['go'],
			body: `${repoLine(web)}\n\n${CRITERIA}`
		})
		.add({
			id: '506',
			title: 'Rate limit the mobile client',
			assignees: ['ann'],
			signals: ['go'],
			body: `${repoLine('mobile')}\n\n${CRITERIA}`
		})
		.add({
			id: '507',
			title: 'Retire the legacy login',
			assignees: ['ann'],
			signals: ['go'],
			body: `${repoLine(gone)}\n\n${CRITERIA}`
		});
	repos.push(
		{ name: home, root },
		{ name: api, root: apiDir },
		{ name: web, root: webDir },
		{ name: gone, root: goneDir }
	);
}

// `measures`: six months of past Features for the Measures tab, the last 30 days cheaper than the 30 before, each built, reworked, failed, handed back or stopped, its ledger lines and Logbook as a run writes them, and what the Code host said of its draft already in .factory/measures.json, read a minute ago
// the drafts it opened, which the Code host stand-in holds below
const pastPulls: { feature: string; title: string; id: number; opened: number; merged?: number }[] =
	[];
if (scenario === 'measures') {
	let seed = 7;
	// the same history on every start
	const random = () => {
		seed = (seed * 16807) % 2147483647;
		return (seed - 1) / 2147483646;
	};
	const chance = (p: number) => random() < p;
	const between = (low: number, high: number) => low + random() * (high - low);
	const TITLES = [
		'Saved views',
		'Audit export',
		'Team invites',
		'Dark charts',
		'CSV import',
		'Billing page',
		'Search filters',
		'Webhook log',
		'Bulk archive',
		'Usage alerts',
		'API tokens',
		'Weekly digest'
	];
	const REFUSED = [
		'Bash: curl https://registry.example.com/pkg',
		'Bash: npm run e2e',
		'Bash: docker compose up -d',
		'Bash: git push'
	];
	const states: Record<
		string,
		{ merged: boolean; mergedAt?: string; commits: { message: string; at: string }[] }
	> = {};
	const DAY_MIN = 24 * 60;
	for (let i = 0; i < 64; i += 1) {
		const feature = String(100 + i);
		// more Features lately, none in the last few hours
		const start = Math.round(DAY_MIN * (2 + 174 * random() ** 1.3));
		const recent = start < 30 * DAY_MIN;
		const thrift = recent ? 0.75 : 1;
		const title = `${TITLES[i % TITLES.length] ?? 'Feature'} ${String(Math.floor(i / TITLES.length) + 1)}`;
		const branch = `nightjar/${feature}`;
		let t = start;
		const line = (
			step: Entry['step'],
			costUsd: number,
			outcome: string,
			more: Partial<Entry> = {}
		) => {
			t -= Math.round(between(4, 14));
			const usd = Math.round(costUsd * thrift * 100) / 100;
			record(ledger, {
				at: ago(t),
				repo: 'o/app',
				feature,
				ticket: step === 'build' || step === 'fix' || step === 'quick' ? '1' : null,
				branch,
				step,
				session: `h-${feature}-${String(t)}`,
				costUsd: usd,
				models: models(usd),
				outcome,
				durationMs: Math.round(between(2, 12) * 60_000),
				...more
			});
		};
		const log = (e: Decision & Place) => logbook.write({ at: ago(t), feature, ...e });
		log({ kind: 'buildStarted', by: 'go', branch, base: 'main', workflow: null });
		const setupFails = chance(0.03);
		log({ kind: 'setup', command: 'npm ci', ok: !setupFails });
		if (setupFails) {
			log({ kind: 'fault', place: 'in setup', why: 'npm ci exited with 1', passing: false });
			continue;
		}
		const tickets = 1 + Math.floor(random() * 3);
		for (let k = 0; k < tickets; k += 1) {
			if (chance(0.06))
				line('build', between(0.2, 0.5), 'failed: overloaded', { failure: 'passing' });
			line(
				'build',
				between(0.6, 2.4),
				'built',
				chance(0.12)
					? { refused: [REFUSED[Math.floor(random() * REFUSED.length)] ?? 'Bash: npm run e2e'] }
					: {}
			);
			if (chance(0.15)) line('quick', between(0.1, 0.3), 'round 1');
			if (chance(0.3)) line('fix', between(0.3, 0.9), 'round 1');
			if (chance(0.08))
				log({ kind: 'flaky', tests: ['src/sync.spec.ts > retries after a timeout'] });
		}
		const end = random();
		if (end < 0.1) {
			line('fix', between(0.4, 1), 'round 3 gave up', { failure: 'lasting' });
			log({ kind: 'handed', to: 'human', why: 'the check stayed red after 3 fix rounds' });
			continue;
		}
		if (end < 0.18) {
			log({
				kind: 'fault',
				place: 'in the build',
				why: 'git commit failed: the index is locked',
				passing: false
			});
			continue;
		}
		if (end < 0.23) {
			log({ kind: 'stopped' });
			continue;
		}
		line('review', between(0.4, 0.9), chance(0.3) ? 'changes' : 'approve');
		if (chance(0.25)) line('reviewRound', between(0.6, 1.4), 'fixed');
		t -= 3;
		const url = `https://github.com/o/app/pull/${String(500 + i)}`;
		log({ kind: 'pullOpened', url, created: true });
		if (chance(0.1)) line('pullChecks', between(0.3, 0.8), 'pushed');
		if (chance(0.06)) line('conflicts', between(0.3, 0.7), 'pushed');
		if (chance(0.15)) line('feedback', between(0.5, 1.2), 'answered');
		if (chance(0.05))
			log({ kind: 'paused', why: 'Rate limit: the model resets at 4:00 PM', until: ago(t - 60) });
		const ours = { message: ticketCommitMessage(feature, title, 'Built it.', 'dev'), at: ago(t) };
		const merges = t > 2 * DAY_MIN && chance(0.85);
		const mergedAt = t - Math.round(between(3 * 60, 3 * DAY_MIN));
		states[url] = {
			merged: merges,
			...(merges ? { mergedAt: ago(mergedAt) } : {}),
			commits: chance(recent ? 0.9 : 0.75)
				? [ours]
				: [ours, { message: 'Tidy the copy', at: ago(t - 60) }]
		};
		pastPulls.push({
			feature,
			title,
			id: 500 + i,
			opened: t,
			...(merges ? { merged: mergedAt } : {})
		});
	}
	writeFileSync(
		join(root, '.factory', 'measures.json'),
		JSON.stringify({ readAt: ago(1), states }, null, '\t')
	);
	// three Retros for the tab's Retros section: one whose Feature merged about 40 days ago, both sides full; one about 12 days ago, its after side so far and short of five Builds; and one whose Feature is not made yet
	const merged = pastPulls.flatMap((p) =>
		p.merged === undefined ? [] : [{ ...p, merged: p.merged }]
	);
	const mergedNear = (days: number) =>
		[...merged].sort(
			(a, b) => Math.abs(a.merged / DAY_MIN - days) - Math.abs(b.merged / DAY_MIN - days)
		)[0];
	const retro = (minutes: number, feature?: string) => {
		const at = ago(minutes);
		const name = `retro-${at.slice(0, 10)}`;
		writeRetroRecord(root, name, {
			at,
			session: `retro-${String(minutes)}`,
			window: { from: ago(minutes + 30 * DAY_MIN), to: at, days: 30 },
			outcome: 'proposed',
			summary: 'Review rounds keep fixing the same lint findings.',
			evidence: [],
			proposals: [],
			forNightjar: '',
			plan: `.factory/plans/${name}.md`,
			...(feature === undefined ? {} : { feature })
		});
	};
	for (const days of [40, 12]) {
		const p = mergedNear(days);
		if (p !== undefined) retro(p.opened + DAY_MIN, p.feature);
	}
	retro(3 * DAY_MIN);
}

// `survey`: the newest Survey of an invoicing app for the Survey tab (/#survey): 119 measured files, the pairs that change together, and five candidates, each with a Feature file of its own
if (scenario === 'survey') {
	let seed = 11;
	// the same files on every start
	const random = () => {
		seed = (seed * 16807) % 2147483647;
		return (seed - 1) / 2147483646;
	};
	const between = (low: number, high: number) => Math.round(low + random() * (high - low));
	// the candidates' files: large, busy, and some no test names
	const hot = [
		{ file: 'src/invoices/service.ts', lines: 2140, commits: 41, tested: true },
		{ file: 'src/invoices/totals.ts', lines: 610, commits: 33, tested: true },
		{ file: 'src/tax/rates.ts', lines: 480, commits: 27, tested: false },
		{ file: 'src/tax/vat.ts', lines: 350, commits: 22, tested: false },
		{ file: 'src/pdf/render.ts', lines: 1320, commits: 14, tested: false },
		{ file: 'src/pdf/layout.ts', lines: 870, commits: 11, tested: false },
		{ file: 'src/payments/client.ts', lines: 290, commits: 19, tested: true },
		{ file: 'src/payments/stripe.ts', lines: 760, commits: 17, tested: true },
		{ file: 'src/payments/retry.ts', lines: 140, commits: 12, tested: false },
		{ file: 'src/reminders/schedule.ts', lines: 520, commits: 9, tested: false },
		{ file: 'src/jobs/cron.ts', lines: 230, commits: 8, tested: true }
	];
	const folders = ['customers', 'invoices', 'api', 'ui', 'db', 'auth', 'reports', 'email', 'util'];
	const names = [
		'index',
		'routes',
		'model',
		'view',
		'form',
		'query',
		'format',
		'errors',
		'types',
		'list',
		'export',
		'import'
	];
	// each folder and name once
	const rest = Array.from({ length: folders.length * names.length }, (_, i) => {
		const folder = folders[i % folders.length] ?? 'util';
		const name = names[Math.floor(i / folders.length) % names.length] ?? 'index';
		const big = random() < 0.15;
		return {
			file: `src/${folder}/${name}.ts`,
			lines: big ? between(400, 1500) : between(12, 380),
			commits: random() < 0.35 ? 0 : between(1, big ? 16 : 7),
			tested: random() < 0.6
		};
	});
	const plan = (title: string, why: string, tickets: readonly string[]) =>
		[
			`# ${title}`,
			'',
			why,
			'',
			...tickets.flatMap((t, i) => [
				`## Ticket ${String(i + 1)}: ${t}`,
				'',
				'**Model:** sonnet',
				'**Effort:** medium',
				...(i === 0 ? [] : ['', `**Blocked by:** ${String(i)}`]),
				'',
				'Keep the check green and change no behaviour.',
				'',
				'### Acceptance criteria',
				'',
				'- [ ] the check passes',
				'- [ ] no behaviour changes',
				''
			])
		].join('\n');
	const candidate = (
		title: string,
		kind: SurveyCandidate['kind'],
		files: readonly string[],
		why: string,
		adr: string | null,
		tickets: readonly string[]
	) => ({ title, kind, files, why, adr, featureFile: plan(title, why, tickets) });
	writeSurveyFile(root, `survey-${ago(0).slice(0, 10)}`, {
		at: ago(42),
		path: null,
		days: 90,
		costUsd: 2.38,
		summary:
			'Tax is worked out in three places that change together in most invoice commits, and the invoice service has grown to hold drafting, sending and crediting. The PDF renderer is large and no test names it. I ranked the tax rules first: they change most, and every later candidate touches them less once they sit in one module.',
		perFile: [...hot, ...rest],
		together: [
			{ files: ['src/invoices/totals.ts', 'src/tax/rates.ts'], count: 19, shares: [0.58, 0.7] },
			{ files: ['src/tax/rates.ts', 'src/tax/vat.ts'], count: 16, shares: [0.59, 0.73] },
			{
				files: ['src/invoices/service.ts', 'src/invoices/totals.ts'],
				count: 14,
				shares: [0.34, 0.42]
			},
			{ files: ['src/pdf/layout.ts', 'src/pdf/render.ts'], count: 9, shares: [0.82, 0.64] },
			{
				files: ['src/payments/client.ts', 'src/payments/stripe.ts'],
				count: 8,
				shares: [0.42, 0.47]
			},
			{ files: ['src/jobs/cron.ts', 'src/reminders/schedule.ts'], count: 5, shares: [0.63, 0.56] }
		],
		candidates: [
			candidate(
				'Gather the tax rules into one module',
				'logic split across files',
				['src/invoices/totals.ts', 'src/tax/rates.ts', 'src/tax/vat.ts'],
				'Totals, rates and VAT change together in 19 of 33 commits to totals.ts; a rate change today edits three files and rounding is done twice.',
				'Keeps the app’s ADR 4, Money is integer cents: every amount stays in integer cents.',
				[
					'Pin today’s totals with characterising tests',
					'Move rate lookup into src/tax/rules.ts',
					'Round once, in the tax module'
				]
			),
			candidate(
				'Split the invoice service by what it does',
				'large file',
				['src/invoices/service.ts'],
				'At 2,140 lines and 41 commits it is the largest and busiest file; drafting, sending and crediting share one class and most Features touch it.',
				null,
				['Move crediting into its own module', 'Move sending into its own module']
			),
			candidate(
				'Pin the PDF renderer before changing it',
				'no tests at a boundary',
				['src/pdf/render.ts', 'src/pdf/layout.ts'],
				'1,320 and 870 lines that no test names, changed together in 9 commits; every invoice a customer sees goes through them.',
				'The app’s ADR 9, PDFs on the server, still holds; the tests render on the server as it does.',
				['Snapshot three invoices as the renderer draws them now', 'Name the layout steps']
			),
			candidate(
				'Deepen the payments client',
				'shallow module',
				['src/payments/client.ts', 'src/payments/stripe.ts', 'src/payments/retry.ts'],
				'The client passes every call straight through to stripe.ts, and retry.ts, which no test names, is called from both.',
				null,
				['Test retry on its own', 'Fold the pass-through calls into the client']
			),
			candidate(
				'Give reminders one schedule',
				'other',
				['src/reminders/schedule.ts', 'src/jobs/cron.ts'],
				'Reminder times are worked out in the schedule and again in the cron job; the two changed together in 5 commits.',
				null,
				['Read reminder times from the schedule alone']
			)
		]
	});
}

// #275's open pull request, whose branch built #277: its Tracker issue stays open until the pull request merges
const codeHost = new FakeCodeHost();
codeHost.commitsAt = () => [ticketCommitMessage('277', 'Ticket 277', 'Built it.', 'dev')];
await codeHost.push('/dev/275', 'factory/275-saved-filters-v2');
await codeHost.createDraft({
	title: 'Saved filters v2',
	head: 'factory/275-saved-filters-v2',
	base: 'main',
	body: `Nightjar built part of #275.\n\n${featureMarker('275')}`
});
// The Code host stand-in's other pull requests, at the addresses the Logbooks and status.json name, so Pull request and Merged show: open drafts, one with a conflict, and the ones a person merged, when
const pull = async (
	feature: string,
	title: string,
	id: number,
	openedMinutes: number,
	more: {
		readonly mergedMinutes?: number;
		readonly conflict?: true;
		readonly draft?: false;
		// the branch, where it is not `factory/<id>`: a Blocking Feature's is found by the name src/worktree.ts's `branchFor` gives it
		readonly head?: string;
	} = {}
) => {
	const head = more.head ?? `factory/${feature}`;
	await codeHost.push(`/dev/${feature}`, head);
	const made = await codeHost.createDraft({
		title,
		head,
		base: 'main',
		body: `Nightjar built #${feature}.\n\n${featureMarker(feature)}`
	});
	const url = `https://github.com/o/app/pull/${String(id)}`;
	codeHost.pulls = codeHost.pulls.map((p) =>
		p.id === made.id
			? {
					...p,
					id,
					url,
					openedAt: ago(openedMinutes),
					...(more.conflict === true ? { conflict: 'yes' as const } : {}),
					...(more.draft === false ? { draft: false } : {})
				}
			: p
	);
	if (more.mergedMinutes !== undefined) codeHost.merge({ id, url }, ago(more.mergedMinutes));
};
await pull('271', 'Bulk edit', 298, 100);
// in `review-handed` #264's draft conflicts with main, as a draft handed back for its Review may
await pull('264', 'SSO', 305, 44, reviewing ? { conflict: true } : {});
await pull('269', 'Slack alerts', 303, 4 * 60, { conflict: true });
await pull('268', 'Webhook retries', 301, 70, { mergedMinutes: 25 });
await pull('266', 'Bulk import', 296, 5 * 60, { mergedMinutes: 3 * 60, draft: false });
await pull('260', 'Rate limits', 290, 3 * DAY, { mergedMinutes: 2 * DAY });
for (const p of pastPulls) {
	await pull(
		p.feature,
		p.title,
		p.id,
		p.opened,
		p.merged === undefined ? {} : { mergedMinutes: p.merged }
	);
}
if (scenario === 'preflight-stopped') await pull('287', 'Export to CSV', 310, 60);
if (scenario === 'many-builds')
	await pull(MANY_BUILDS.feature, MANY_BUILDS.title, MANY_BUILDS.pull, 16 * 60);
// `blocked`: Feature #471's draft, which the Tickets of #530, #540, #550 and #560 wait on; and #560's own draft, partial as its Ticket #562 waits
if (scenario === 'blocked') {
	await pull('471', 'Saved views', 340, 90, { head: branchFor('471', 'Saved views') });
	await pull('560', 'Rename views', 341, 50);
}
// what git's test merges would say of the mock pull requests, as the mock repos have no branches to merge: #269's draft conflicts with main, in this file
const testMerges = new FakeTestMerges();
testMerges.conflicts.set(303, ['src/alerts/send.ts']);
// `merge-order`: five pull requests in line for the Board's Merge order. #271's can go in any order, #570's and #571's clash with each other in three files, and #269's and #572's conflict with main, and with each other. #264's and #275's are open too and not in line, as one was handed back and the other has the Go. Neither are #573's and #574's, two handed-back drafts that conflict: Nightjar resolves #573's, which its Review handed back, once #271's is merged, and leaves #574's, whose check failed, to the person.
if (scenario === 'merge-order') {
	for (const [id, title, number, minutes] of [
		['570', 'Reports by month', 350, 90],
		['571', 'Reports by team', 351, 70],
		['572', 'Alert sounds', 352, 50]
	] as const) {
		tracker.add({ id, title, assignees: ['ann'] });
		await pull(id, title, number, minutes, id === '572' ? { conflict: true } : {});
	}
	testMerges.conflicts.set(352, ['package.json', 'src/alerts/send.ts', 'src/settings/index.ts']);
	testMerges.clashes.push([350, 351], [303, 352]);
	testMerges.clashFiles
		.set('350-351', ['docs/architecture.md', 'src/reports/list.ts', 'src/reports/query.ts'])
		.set('303-352', ['src/alerts/rules.ts']);
	const handedBack = async (
		id: string,
		title: string,
		number: number,
		minutes: number,
		back: { readonly cause: Cause; readonly why: string; readonly open?: OpenIssue[] }
	) => {
		tracker.add({ id, title, assignees: ['ann'], signals: ['human'] });
		await pull(id, title, number, minutes, { conflict: true });
		testMerges.conflicts.set(number, ['src/notes/editor.ts']);
		const url = `https://github.com/o/app/pull/${String(number)}`;
		entry(id, minutes + 30, {
			kind: 'buildStarted',
			by: 'go',
			branch: `factory/${id}`,
			base: 'main',
			workflow: null
		});
		entry(id, minutes, { kind: 'pullOpened', url, created: true });
		entry(id, minutes, { kind: 'handed', to: 'human', ...back });
		file.happened({ kind: 'needs-info', feature: id, ticket: null, ...back });
	};
	await handedBack('573', 'Shared notes', 353, 40, {
		cause: 'review',
		why: 'its Review still asks for changes',
		open: [
			{ text: 'Should a note keep its author when it is shared?', fix: 'person', axis: 'spec' }
		]
	});
	await handedBack('574', 'Pinned notes', 354, 30, {
		cause: 'check',
		why: 'the check failed after 3 fix rounds'
	});
}
// `wall`: its open drafts, and the Features merged over the last days, each with the Logbook line that names its pull request
if (scenario === 'wall') {
	const drafted = async (
		{ id, title }: WallFeature,
		opened: number,
		more: { readonly mergedMinutes?: number } = {}
	) => {
		const number = Number(id) + 200;
		await pull(id, title, number, opened, more);
		entry(id, opened, {
			kind: 'pullOpened',
			url: `https://github.com/o/app/pull/${String(number)}`,
			created: true
		});
	};
	for (const [i, f] of DRAFTS.entries()) await drafted(f, 60 * (i + 1));
	for (const [i, f] of MERGED.entries())
		await drafted(f, 60 * (i + 10), { mergedMinutes: 60 * (i + 3) });
}
// `causes`: two more drafts that ask of the person, one with red Pull checks and one with a request for changes (#269's conflict is above); no run watches, so the person moves next
if (scenario === 'causes') {
	const asking = async (
		feature: string,
		title: string,
		id: number,
		minutes: number,
		ask: (pull: (typeof codeHost.pulls)[number]) => void
	) => {
		await pull(feature, title, id, minutes);
		tracker.add({ id: feature, title, assignees: ['ann'] });
		const url = `https://github.com/o/app/pull/${String(id)}`;
		entry(feature, minutes, { kind: 'pullOpened', url, created: true });
		file.happened({
			kind: 'pull',
			feature,
			title,
			url,
			startedAt: ago(minutes + 30),
			tickets: { built: 2, total: 2 }
		});
		const made = codeHost.pulls.find((p) => p.id === id);
		if (made === undefined) throw new Error(`no pull request ${String(id)}`);
		ask(made);
	};
	await asking('520', 'Usage alerts', 320, 3 * 60, (made) =>
		codeHost.setChecks(made, {
			pending: false,
			failed: [{ check: 'CI / test', job: 'test', step: 'run', logTail: 'expected 200, got 500' }]
		})
	);
	await asking('521', 'API tokens', 321, 2 * 60, (made) => {
		codeHost.setChecks(made, { pending: false, failed: [] });
		codeHost.requestChanges(made, { author: 'bob', trusted: true });
	});
}

// `sweep`: a Sweep, Epic 600, over app, api, mobile and lib, with a Feature in each repo that has one, in the states a Sweep is in across repos: app merged and in release; api failed, its draft's Pull checks red and in conflict with main; web merged and not yet in release, its repo taken off the Sweep's line; mobile and lib none yet. Each repo has a Code host of its own, as a run in each would read.
let sweeps: Parameters<typeof startUi>[0]['sweeps'];
if (scenario === 'sweep') {
	const names = {
		app: 'contoso/Fabrikam/app',
		api: 'contoso/Fabrikam/api',
		web: 'contoso/Fabrikam/web',
		mobile: 'contoso/Fabrikam/mobile',
		lib: 'contoso/Fabrikam/lib'
	};
	const hosts = new Map<string, FakeCodeHost>([
		[names.app, codeHost],
		[names.api, new FakeCodeHost()],
		[names.web, new FakeCodeHost()],
		[names.mobile, new FakeCodeHost()],
		[names.lib, new FakeCodeHost()]
	]);
	const hostOf = (repo: string): FakeCodeHost => {
		const found = hosts.get(repo);
		if (found === undefined) throw new Error(`no Code host for ${repo}`);
		return found;
	};
	const rootOf = (repo: string): string => {
		const found = repos.find((r) => r.name === repo);
		if (found === undefined) throw new Error(`no folder for ${repo}`);
		return found.root;
	};
	// a Feature's Build in the repo, begun `minutes` ago, with the draft pull request it opened `opened` minutes ago
	const built = async (repo: string, feature: string, minutes: number, opened: number | null) => {
		const book = fileLogbook(rootOf(repo));
		book.write({
			at: ago(minutes),
			feature,
			kind: 'buildStarted',
			by: 'go',
			branch: `factory/${feature}-sweep`,
			base: 'main',
			workflow: null
		});
		if (opened === null) return null;
		const pull = await hostOf(repo).createDraft({
			title: `Feature ${feature}`,
			head: `factory/${feature}-sweep`,
			base: 'main',
			body: `Nightjar built #${feature}.\n\n${featureMarker(feature)}`
		});
		book.write({ at: ago(opened), feature, kind: 'pullOpened', url: pull.url, created: true });
		return pull;
	};
	const appPull = await built(names.app, '601', 200, 190);
	if (appPull !== null) {
		hostOf(names.app).merge(appPull);
		hostOf(names.app).setRelease(appPull, 'in release');
	}
	const apiPull = await built(names.api, '602', 90, 80);
	if (apiPull !== null) {
		hostOf(names.api).setChecks(apiPull, {
			pending: false,
			failed: [{ check: 'CI / test', job: 'test', step: 'run', logTail: 'expected 200, got 500' }]
		});
		hostOf(names.api).setConflict(apiPull, 'yes');
		fileLogbook(rootOf(names.api)).write({
			at: ago(70),
			feature: '602',
			kind: 'fault',
			place: 'while building Ticket #6021',
			why: 'the check failed after 3 fix rounds',
			passing: false
		});
	}
	const webPull = await built(names.web, '603', 60, 50);
	if (webPull !== null) {
		hostOf(names.web).merge(webPull);
		hostOf(names.web).setRelease(webPull, 'not yet');
	}
	const feature = (id: string, title: string, repo: string) => {
		tracker.add({ id, title, body: repoLine(repo), children: [`${id}1`] });
		tracker.add({ id: `${id}1`, title: `Ticket of ${id}` });
	};
	tracker.add({
		id: '600',
		title: 'Move to the new logger',
		body: '**Repos:** app, api, mobile, lib\n\nReplace the print calls with the logger.',
		children: ['6000', '601', '602', '603', '604', '605']
	});
	tracker.add({ id: '6000', title: 'Add the logger' });
	feature('601', 'Move to the new logger: app', names.app);
	feature('602', 'Move to the new logger: api', names.api);
	feature('603', 'Move to the new logger: web', names.web);
	feature('604', 'Move to the new logger: mobile', names.mobile);
	feature('605', 'Move to the new logger: lib', names.lib);
	sweeps = sweepsReader({
		access: {
			tracker,
			home: names.app,
			codeHostOf: (repo) => [...hosts].find(([name]) => sameRepo(name, repo))?.[1]
		},
		rootOf: (repo) => repos.find((r) => sameRepo(r.name, repo))?.root ?? null
	});
}

// `github-sweep`: the Fleet's Sweep grid on GitHub with `tracker.reach` "owner" (docs/adr/0026): one Sweep of the owner `acme` over six repos, read through the run's own GitHub adapters over a fake GitHub with a repo for each, in the states a row can show (no draft, red Pull checks, merged and in release by its merge commit or by a `-x` line, merged and not yet, merged with no release branch).
if (scenario === 'github-sweep') {
	const github = new FakeGitHub('acme/app', 'ann');
	const made = await ownerSweep(
		github,
		() => {
			const dir = mkdtempSync(join(tmpdir(), 'nightjar-ui-dev-repo-'));
			siblings.push(dir);
			return dir;
		},
		new Date(now.getTime() - 3 * 60 * 60_000)
	);
	repos.push(...made.repos);
	writeFileSync(
		join(root, 'factory.json'),
		JSON.stringify({
			tracker: { type: 'github', repo: 'acme/app', reach: 'owner' },
			codeHost: { type: 'github', repo: 'acme/app' },
			check: 'npm test',
			allowedCommands: ['npm test']
		})
	);
	const opened = await openPageTracker(
		root,
		{ PATH: process.env.PATH, HOME: root, XDG_CONFIG_HOME: root },
		{ gh: github.gh }
	);
	sweeps = sweepsFrom(() => Promise.resolve(opened), { root, repos: () => repos });
}

const page = () =>
	Promise.resolve({
		tracker,
		codeHost,
		hosts: { tracker, codeHost },
		person: 'ann',
		workflows: []
	});
// a stand-in's wait, as long as a call to the Code host takes
const slowly = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
// Settings (/settings) reads a mock config.json, never the developer's own
mkdirSync(join(root, 'nightjar'), { recursive: true });
writeFileSync(
	join(root, 'nightjar', 'config.json'),
	JSON.stringify({
		app: { id: 123456, keyFile: '/home/ann/.config/nightjar/app.pem' },
		dailyUsd: 25,
		parallel: 2,
		profiles: ['work', 'default'],
		usageReserve: 20
	})
);

const ui = await startUi({
	root,
	now: clock,
	env: { ...(settings?.env ?? process.env), XDG_CONFIG_HOME: root },
	// a one-shot read takes any free port, beside a dev server on its own
	port: get === undefined ? Number(process.env.PORT ?? UI_PORT) : 0,
	// the Code host, read-only, as `nightjar ui` opens it from factory.json's codeHost
	codeHost: () => Promise.resolve(codeHost),
	testMergesIn: () => testMerges.of,
	// Settings draws Repo settings as its form. Only the `settings-*` scenarios give the mock repo an origin: in the others a save says git's fault and opens nothing.
	repoSettings: () => Promise.resolve(settings?.host ?? codeHost),
	tracker: listsFrom(page),
	feature: detailFrom(page),
	// a Feature's Case file reads the same fake Tracker and Code host
	remote: remoteFrom(page),
	repos: () => repos,
	// the scenarios that ask for the Go write their Signals to the fake Tracker, so their lines offer Stop, Give the Go and Take over and a press changes what the page shows
	...(scenario === 'fleet' ||
	scenario === 'causes' ||
	scenario === 'blocked' ||
	scenario === 'many-repos' ||
	scenario === 'sweep' ||
	scenario === 'github-sweep'
		? { signals: () => Promise.resolve(tracker) }
		: {}),
	// a person's pick on #264's Open issue is posted to a stand-in that says what it would post, so Send reply is drawn and a press shows what went; it takes about as long as GitHub does (its three listings, then the read and the post), so the page's Sending is seen
	...(reviewing
		? {
				signals: () => Promise.resolve(tracker),
				replies: () =>
					Promise.resolve({
						questions: () =>
							slowly(1500).then(() =>
								handedNow.open.flatMap((i) =>
									'question' in i && 'choices' in i
										? [
												{
													id: i.question,
													problem: i.text,
													choices: i.choices,
													...('decision' in i ? { decision: i.decision } : {})
												}
											]
										: []
								)
							),
						answer: (_pull: unknown, _question: string, body: string) =>
							slowly(1000).then(() => {
								console.log(`posted on the pull request: ${body}`);
							}),
						comment: (_pull: unknown, body: string) =>
							slowly(1000).then(() => {
								console.log(`commented on the pull request: ${body}`);
							})
					})
			}
		: {}),
	// the Survey's cards make their Feature on the fake Tracker, so Make this the Feature is drawn and a press links the Feature it made
	...(scenario === 'survey' ? { features: () => Promise.resolve(tracker) } : {}),
	...(sweeps === undefined ? {} : { sweeps })
});
const stop = async (code: number) => {
	await ui.close();
	if (!kept) rmSync(root, { recursive: true, force: true });
	for (const dir of siblings) rmSync(dir, { recursive: true, force: true });
	process.exit(code);
};

if (get !== undefined) {
	// before the first read ends, a Feature only the Tracker names shows by its id
	await ui.trackerRead();
	const res = await fetch(`http://127.0.0.1:${String(ui.port)}${get}`);
	const body = await res.text();
	// a pipe on macOS is written in the background, so the exit waits for the page to be written whole
	if (res.status === 200)
		await new Promise<void>((done) => process.stdout.write(body, () => done()));
	else console.error(`GET ${get}: ${String(res.status)}${body === '' ? '' : ` ${body.trim()}`}`);
	await stop(res.status === 200 ? 0 : 1);
}

// the address is printed once the page has read the fake Tracker, so a script that waits for it (scripts/site/pictures.ts) opens a page that holds it
await ui.trackerRead();
console.log(`${scenario}: http://127.0.0.1:${String(ui.port)}  (Ctrl-C to stop)`);
console.log(`mock .factory/ in ${root}; edit it by hand and the page follows`);
process.once('SIGINT', () => void stop(0));
process.once('SIGTERM', () => void stop(0));
