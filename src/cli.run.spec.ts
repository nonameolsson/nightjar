// `nightjar 1` end to end, the whole chain the other specs cut at the seams, over the machine of stand-ins in src/fakes/machine.ts.
// Each test runs a whole command and takes the suite's timeout (vitest.config.ts): under the full check a 30 s limit of its own timed out a different test each run.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { fakeGitHubApp, machine, recordPushes, type Machine } from './fakes/machine.js';
import { appKey } from './github/fake-app.js';
import { RetroRecordSchema } from './prompt.js';
import { packageVersion } from './version.js';

const PACKAGE = join(import.meta.dirname, '..');
const TSX = join(PACKAGE, 'node_modules', '.bin', 'tsx');
const CLI = join(PACKAGE, 'src', 'cli.ts');

let m: Machine;
afterEach(() => m.remove());

// green, or with FAKE_CHECK_RED red, with colour codes as a real check prints them
const CHECK = String.raw`[ -z "$FAKE_CHECK_RED" ] || { printf '\033[31mred: a failing check\033[0m\n'; exit 1; }`;

function world(withConfig = true, extraConfig: Record<string, unknown> = {}) {
	m = machine();
	const { base, root } = m;
	const env: Record<string, string> = {
		...Object.fromEntries(
			Object.entries(process.env).filter(
				(e): e is [string, string] => e[1] !== undefined && !e[0].startsWith('GIT_')
			)
		),
		...m.env,
		// the stand-ins first; the real PATH after them holds node and the commands a check runs
		PATH: `${m.env.PATH ?? ''}:${process.env.PATH ?? ''}`,
		GIT_AUTHOR_NAME: 'Test',
		GIT_AUTHOR_EMAIL: 'test@example.com',
		GIT_COMMITTER_NAME: 'Test',
		GIT_COMMITTER_EMAIL: 'test@example.com'
	};
	delete env.ANTHROPIC_API_KEY;
	// a login the spec run inherits, such as from a Nightjar Session, is the machine's and not the stand-in's
	delete env.CLAUDE_CONFIG_DIR;
	delete env.CLAUDE_CODE_OAUTH_TOKEN;
	// the person's own config.json is read under HOME alone
	delete env.XDG_CONFIG_HOME;
	const git = (cwd: string, ...args: string[]) =>
		spawnSync('git', args, { cwd, env, encoding: 'utf8' }).stdout.trim();
	// the machine's checkout pushes to a bare origin of its own
	const origin = join(base, 'origin.git');
	git(base, 'init', '-q', '--bare', '-b', 'main', origin);
	git(root, 'remote', 'set-url', 'origin', origin);
	writeFileSync(join(root, 'README.md'), 'hello\n');
	if (withConfig) {
		const config = {
			tracker: { type: 'github', repo: 'o/r' },
			codeHost: { type: 'github', repo: 'o/r' },
			check: CHECK,
			allowedCommands: ['make test'],
			...extraConfig
		};
		writeFileSync(join(root, 'factory.json'), JSON.stringify(config, null, '\t'));
	}
	git(root, 'add', '.');
	git(root, 'commit', '-q', '-m', 'first');
	git(root, 'push', '-q', 'origin', 'main');
	// as a clone would leave it, so the base branch is found
	git(root, 'remote', 'set-head', 'origin', 'main');
	const nightjar = (args: string[], extra: Record<string, string> = {}) =>
		spawnSync(TSX, [CLI, ...args], {
			cwd: root,
			env: { ...env, ...extra },
			encoding: 'utf8',
			timeout: 110_000
		});
	const calls = () => m.calls('gh');
	const sessions = () => m.calls('claude');
	return { root, env, git, origin, nightjar, calls, sessions };
}

// the folder of the one worktree a run made
const tree = (env: Record<string, string>) => {
	const trees = join(env.HOME ?? '', '.nightjar', 'worktrees');
	const [folder] = readdirSync(trees);
	return join(trees, folder ?? '', '1-one-escape');
};

// what a ledger line says it ran under in this world: its base branch, read from origin, holds no guidance file
const FINGERPRINT = {
	model: 'default',
	effort: 'default',
	own: {},
	guidance: {},
	nightjar: packageVersion()
};

describe('nightjar FEATURE', () => {
	it("writes the tool calls a Session's settings refused on its ledger line", () => {
		const { root, nightjar } = world();
		const run = nightjar(['1'], { FAKE_CLAUDE_REFUSED: 'npm test -- src/a.spec.ts' });
		expect(run.status).toBe(0);
		const ledger = readFileSync(join(root, '.factory', 'runs.jsonl'), 'utf8')
			.trim()
			.split('\n')
			.map((l) =>
				z.object({ step: z.string(), refused: z.array(z.string()).optional() }).parse(JSON.parse(l))
			);
		expect(ledger.find((l) => l.step === 'build')?.refused).toEqual([
			'Bash: npm test -- src/a.spec.ts'
		]);
	});
	it('takes a Feature from the Go to a draft pull request', () => {
		const { root, env, git, origin, nightjar, calls } = world(true, { model: 'opus' });
		const run = nightjar(['1', '--effort', 'high']);
		expect(run.stderr).toBe('');
		expect(run.stdout).toContain('nightjar: #1: draft pull request https://github.com/o/r/pull/9');
		expect(run.status).toBe(0);

		const branch = 'factory/1-one-escape';
		expect(git(origin, 'log', '--format=%s', branch)).toContain('Share the escape (#2)');
		expect(calls()).toMatch(/-X POST repos\/o\/r\/pulls /);
		expect(calls()).toMatch(/-X PATCH repos\/o\/r\/pulls\/9 -f body=[\s\S]*Closes #2/);
		// the claim is taken back off at the end
		expect(calls()).toMatch(/-X DELETE repos\/o\/r\/issues\/1\/labels\/agent-working/);

		// the worktree sits under ~/.nightjar, out of the checkout
		const trees = join(env.HOME ?? '', '.nightjar', 'worktrees');
		const [folder] = readdirSync(trees);
		expect(folder).toMatch(/^app-[0-9a-f]{8}$/);
		expect(existsSync(join(trees, folder ?? '', '1-one-escape', 'built.txt'))).toBe(true);

		const ledger = readFileSync(join(root, '.factory', 'runs.jsonl'), 'utf8')
			.trim()
			.split('\n');
		expect(ledger).toHaveLength(2);
		const { session } = z.object({ session: z.string() }).parse(JSON.parse(ledger[0] ?? '{}'));
		expect(existsSync(join(root, '.factory', 'logs', `${session}.jsonl`))).toBe(true);
		// no call was refused, so no line names any
		for (const line of ledger) expect(JSON.parse(line)).not.toHaveProperty('refused');
		// each line says what it ran under, factory.json's model and the flag's effort, for the Measures to find a change in
		for (const line of ledger)
			expect(JSON.parse(line)).toHaveProperty('fingerprint', {
				...FINGERPRINT,
				model: 'opus',
				effort: 'high'
			});

		// the Logbook is written with no terminal attached, as the ledger is
		const logbook = readFileSync(join(root, '.factory', 'logbook', '1.jsonl'), 'utf8')
			.trim()
			.split('\n')
			.map((l) => z.object({ kind: z.string() }).parse(JSON.parse(l)).kind);
		expect(logbook[0]).toBe('buildStarted');
		expect(logbook).toContain('ticketBuilt');
		expect(logbook).toContain('pullOpened');

		const status = z
			.object({ doing: z.unknown(), spentTodayUsd: z.number(), recent: z.array(z.unknown()) })
			.parse(JSON.parse(readFileSync(join(root, '.factory', 'status.json'), 'utf8')));
		expect(status.doing).toEqual({ kind: 'off' });
		expect(status.spentTodayUsd).toBe(1);
		expect(status.recent).toMatchObject([
			{ kind: 'built', feature: '1', ticket: '2', seq: 1 },
			{ kind: 'pull', feature: '1', url: 'https://github.com/o/r/pull/9', seq: 2 }
		]);
	});

	it('hands the configured check output on, without colour codes, when it stays red', () => {
		const { nightjar, calls } = world();
		const run = nightjar(['1'], { FAKE_CHECK_RED: '1' });
		expect(run.status).toBe(0);
		const pull = calls().slice(calls().indexOf('-X POST repos/o/r/pulls '));
		expect(pull).toContain('## The check fails');
		expect(pull).toContain('red: a failing check');
		expect(pull).not.toContain('\u001b');
	});

	it('names every failing test in the pull request when the check stays red', () => {
		// the stage log holds two failing tests a hundred lines apart; the note is built in two pieces so the command's own text cannot match. The base is green, so the tests are the Feature's own and the check stays red
		const check = String.raw`case "$PWD" in */.base) exit 0;; esac; mkdir -p logs; { echo ' FAIL  a.spec > one'; i=0; while [ $i -lt 100 ]; do echo noise; i=$((i+1)); done; echo ' FAIL  b.spec > two'; } > logs/unit.log; printf 'types  green\n'; printf 'unit   \033[31mred\033[0m\n'; printf 'bud%s\n' 'get: slow'; echo 'check: red'; exit 1`;
		const { nightjar, calls } = world(true, {
			check,
			gate: { stages: { red: '^(\\S+)\\s+red\\b', log: 'logs/{stage}.log' }, ignore: '^budget: ' }
		});
		expect(nightjar(['1']).status).toBe(0);
		const pull = calls().slice(calls().indexOf('-X POST repos/o/r/pulls '));
		expect(pull).toContain('Red: unit');
		expect(pull).toContain('Failing tests (2):');
		expect(pull).toContain('- a.spec > one');
		expect(pull).toContain('- b.spec > two');
		expect(pull).not.toContain('budget: slow');
		expect(pull).not.toContain('\u001b');
	});

	it('pauses on a Session whose login has expired, changing no Signal and saying how to sign in again', () => {
		const { root, nightjar, calls } = world();
		const run = nightjar(['1'], { FAKE_CLAUDE_EXPIRED: '1' });
		expect(run.stdout + run.stderr).toContain('claude auth login');
		expect(run.stdout + run.stderr).not.toContain('ended with success');
		// the claim and the Go come off as the build starts, and the pause puts the Go back; no other label moves, but the Nightjar mark goes on the Feature the build took
		const labels = calls()
			.split('\n')
			.filter((l) => /-X (POST|DELETE) repos\/o\/r\/issues\/\d+\/labels/.test(l));
		expect(labels.filter((l) => !/agent-working|factory-go/.test(l))).toEqual([
			'api -X POST repos/o/r/issues/1/labels -f labels[]=nightjar'
		]);
		expect(labels.filter((l) => l.includes('factory-go')).at(-1)).toBe(
			'api -X POST repos/o/r/issues/1/labels -f labels[]=factory-go'
		);
		const logbook = readFileSync(join(root, '.factory', 'logbook', '1.jsonl'), 'utf8');
		expect(logbook).toContain('claude auth login');
		expect(logbook).not.toContain('needs-info');
		expect(logbook).not.toContain('ended with success');
	});

	// a 502 is a passing fault, so the first one is a Retry (docs/adr/0038), not a hand-back
	it('puts the Go back on, claim off and reason said, when a step fails on a passing fault', () => {
		const { root, nightjar, calls } = world();
		const run = nightjar(['1'], { FAKE_GH_FAIL_TICKETS: '1' });
		expect(run.stdout).toContain(
			'nightjar: #1 stopped on a passing fault (try 1 of 3): gh could not list the sub-issues of #1: gh: Bad Gateway (HTTP 502); the Go is back on'
		);
		expect(run.status).toBe(1);
		expect(calls()).toMatch(/-X DELETE repos\/o\/r\/issues\/1\/labels\/agent-working/);
		expect(calls()).toMatch(/-X POST repos\/o\/r\/issues\/1\/labels -f labels\[\]=factory-go/);
		expect(calls()).not.toMatch(/labels\[\]=needs-info/);
		// the Status note says it, and nothing else is posted (docs/adr/0073)
		expect(calls()).toMatch(
			/\*\*Paused\*\* until \w+ \d{1,2} \w+ \d\d:\d\d: Nightjar stopped on a passing fault while setting up the Feature \(try 1 of 3\): gh could not list the sub-issues/
		);
		expect(calls()).not.toMatch(/comments -f body=\*\*Paused\*\*/);
		const status = z
			.object({ recent: z.array(z.object({ kind: z.string() })) })
			.parse(JSON.parse(readFileSync(join(root, '.factory', 'status.json'), 'utf8')));
		expect(status.recent.filter((e) => e.kind === 'failed')).toEqual([]);
	});
});

describe("nightjar FEATURE on Claude's usage limit (docs/adr/0019)", () => {
	it('pauses and says which limit, whose and when, keeps the work, and a run started before the reset starts no Session', () => {
		const { root, env, nightjar, sessions } = world();
		const resetsAt = Math.floor(Date.now() / 1000) + 3 * 3600;
		const run = nightjar(['1'], { FAKE_CLAUDE_LIMIT: String(resetsAt) });
		expect(run.stderr).toBe('');
		expect(run.status).toBe(1);
		// which limit, whose, when in local time with how long from now, and the work in flight
		expect(run.stdout).toContain(
			"paused: Claude's five-hour usage limit was reached. It is your Claude login's, so your own use of Claude spends against it too. It resets at "
		);
		expect(run.stdout).toMatch(/\(in (3 h|2 h 59 min)\), and the run goes on then\./);
		expect(run.stdout).toContain('Feature #1, Ticket #2 was in flight; its work is kept.');

		// the Logbook says the same words
		const paused = readFileSync(join(root, '.factory', 'logbook', '1.jsonl'), 'utf8')
			.trim()
			.split('\n')
			.map((l) => z.object({ kind: z.string(), why: z.string().optional() }).parse(JSON.parse(l)))
			.find((e) => e.kind === 'paused');
		expect(paused?.why).toContain("Claude's five-hour usage limit was reached.");

		// the Pause is stored for the Claude login, until the limit's own reset
		const stored: unknown = JSON.parse(
			readFileSync(join(env.HOME ?? '', '.claude', 'nightjar-pause.json'), 'utf8')
		);
		expect(stored).toMatchObject({
			limit: 'usage',
			window: 'fiveHour',
			until: new Date(resetsAt * 1000).toISOString()
		});

		// a run started before the reset says it is paused and starts no Session
		const before = sessions()
			.split('\n')
			.filter((l) => l.startsWith('-p ')).length;
		const again = nightjar(['1']);
		expect(again.status).toBe(1);
		expect(again.stdout).toContain("paused: Claude's five-hour usage limit was reached.");
		expect(
			sessions()
				.split('\n')
				.filter((l) => l.startsWith('-p ')).length
		).toBe(before);
	});
});

// a Tracker module whose items are keyed as Jira or Linear keys them, held in the process
const KEYED_TRACKER = `const items = {
	'PROJ-1': { title: 'One escape', signals: ['go'], children: ['PROJ-2'] },
	'PROJ-2': { title: 'Share the escape', signals: ['ready'], children: [] }
};
const said = [];
export const createTracker = () => ({
	me: async () => 'ann',
	assignedFeatures: async () => [],
	feature: async (id) => ({ id, title: items[id].title, body: '' }),
	standing: async (id) => ({ assignees: ['ann'], signals: [...items[id].signals] }),
	tickets: async (id) => items[id].children.map((c) => ({
		id: c, title: items[c].title, body: '## Acceptance criteria\\n- [ ] It works', open: true, signals: [...items[c].signals], blockedBy: []
	})),
	comments: async () => [],
	addSignal: async (id, s) => { items[id].signals.push(s); },
	removeSignal: async (id, s) => { items[id].signals = items[id].signals.filter((x) => x !== s); },
	comment: async (id, body) => { said.push([id, body]); },
	reference: (id) => ({ id, text: id })
});`;

describe('nightjar FEATURE that may not be claimed', () => {
	it.each([
		['assigned to someone else', { FAKE_GH_FEATURE_ASSIGNEE: 'bob' }, /#1 is not assigned to ann/],
		['without the Go', { FAKE_GH_FEATURE_LABEL: 'ready-for-agent' }, /#1 does not carry the Go/],
		['already being worked on', { FAKE_GH_FEATURE_LABEL: 'agent-working' }, /#1 already carries/],
		[
			'whose Repo line names another repo',
			{ FAKE_GH_FEATURE_BODY: '**Repo:** o/other' },
			/#1 is skipped: its `\*\*Repo:\*\*` line names `o\/other`, and this run builds in `o\/r`/
		]
	])('refuses one %s, and touches nothing', (_name, extra, said) => {
		const { nightjar, calls, sessions } = world();
		const run = nightjar(['1'], extra);
		expect(run.stderr).toMatch(said);
		expect(run.status).toBe(2);
		expect(calls()).not.toMatch(/-X (POST|PATCH|DELETE)/);
		expect(sessions()).not.toContain('--session-id');
	});

	it('says so when the Feature cannot be read', () => {
		const { nightjar, calls } = world();
		const run = nightjar(['99']);
		expect(run.stderr).toContain('nightjar: gh could not read issue #99');
		expect(run.status).toBe(2);
		expect(calls()).not.toMatch(/-X (POST|PATCH|DELETE)/);
	});
});

describe('nightjar FEATURE on a Tracker module keyed by strings', () => {
	it('builds PROJ-1 and names its Tickets by their own keys', () => {
		const { root, git, origin, nightjar, calls } = world(true, {
			tracker: { type: 'module', path: './tracker.mjs' }
		});
		writeFileSync(join(root, 'tracker.mjs'), KEYED_TRACKER);
		git(root, 'add', '.');
		git(root, 'commit', '-q', '-m', 'tracker');
		const run = nightjar(['PROJ-1']);
		expect(run.stderr).toBe('');
		expect(run.stdout).toContain('nightjar: #PROJ-1: draft pull request');
		expect(run.status).toBe(0);
		const branch = 'factory/PROJ-1-one-escape';
		expect(git(origin, 'log', '--format=%B', branch)).toContain('Factory-Ticket: #PROJ-2');
		expect(calls()).toMatch(/-X PATCH repos\/o\/r\/pulls\/9 -f body=[\s\S]*PROJ-2/);
		const ledger = readFileSync(join(root, '.factory', 'runs.jsonl'), 'utf8');
		expect(JSON.parse(ledger.split('\n')[0] ?? '{}')).toMatchObject({
			feature: 'PROJ-1',
			ticket: 'PROJ-2'
		});
		const status = z
			.object({ recent: z.array(z.unknown()) })
			.parse(JSON.parse(readFileSync(join(root, '.factory', 'status.json'), 'utf8')));
		expect(status.recent).toMatchObject([
			{ kind: 'built', feature: 'PROJ-1', ticket: 'PROJ-2' },
			{ kind: 'pull', feature: 'PROJ-1' }
		]);
	});
});

// How the push authenticates, seen from the git the run calls, which the machine wraps to note each push (recordPushes) and to send the App's push to the bare origin. The process has no `request` seam, so a module it preloads answers GitHub's App endpoints (fakeGitHubApp).
describe('the push, with and without a Nightjar App', () => {
	function pushing() {
		const w = world();
		const pushes = recordPushes(m, w.origin);
		const config = w.env.GIT_CONFIG_GLOBAL ?? '';
		const { keyFile } = appKey(m.base);
		const folder = join(w.env.HOME ?? '', '.config', 'nightjar');
		mkdirSync(folder, { recursive: true });
		writeFileSync(join(folder, 'config.json'), JSON.stringify({ assignee: 'ann' }));
		const app = {
			NIGHTJAR_APP_ID: '1234',
			NIGHTJAR_APP_KEY_FILE: keyFile,
			NODE_OPTIONS: fakeGitHubApp(m)
		};
		return { ...w, config, pushes, app };
	}

	it("pushes the branch to the repo's https address with the App's token as a header for github.com alone", () => {
		const { root, env, git, origin, nightjar, config, pushes, app } = pushing();
		const run = nightjar(['1'], app);
		// the stderr rides along, so a refused start says why
		expect({ status: run.status, stderr: run.stderr }).toEqual({ status: 0, stderr: '' });
		expect(git(origin, 'log', '--format=%s', 'factory/1-one-escape')).toContain(
			'Share the escape (#2)'
		);
		const basic = Buffer.from('x-access-token:ghs_cli').toString('base64');
		const [first, ...more] = pushes();
		expect(more).toEqual([]);
		expect(first).toBe(
			`push -q https://github.com/o/r.git HEAD:refs/heads/factory/1-one-escape | http.https://github.com/.extraHeader=Authorization: Basic ${basic} | credential.helper=`
		);
		// no file git reads holds the token, in the checkout, its worktree or the origin
		const files = [join(root, '.git', 'config'), join(origin, 'config'), config];
		const worktrees = join(root, '.git', 'worktrees');
		if (existsSync(worktrees)) {
			for (const name of readdirSync(worktrees))
				files.push(join(worktrees, name, 'config.worktree'));
		}
		for (const file of files.filter((f) => existsSync(f))) {
			expect(readFileSync(file, 'utf8')).not.toMatch(/ghs_cli|x-access-token|Authorization|Basic/);
		}
		expect(git(tree(env), 'remote', 'get-url', 'origin')).toBe(origin);
	});

	it('pushes as today with no App: to origin, with git’s own credentials and no header', () => {
		const { origin, git, nightjar, pushes } = pushing();
		const run = nightjar(['1']);
		expect(run.stderr).toBe('');
		expect(run.status).toBe(0);
		expect(pushes()).toEqual(['push -q -u origin HEAD:refs/heads/factory/1-one-escape | = | =']);
		expect(git(origin, 'log', '--format=%s', 'factory/1-one-escape')).toContain(
			'Share the escape (#2)'
		);
	});
});

describe("the person's own config.json", () => {
	const own = (env: Record<string, string>, value: unknown) => {
		const folder = join(env.HOME ?? '', '.config', 'nightjar');
		mkdirSync(folder, { recursive: true });
		writeFileSync(join(folder, 'config.json'), JSON.stringify(value));
	};

	it('caps the day at its dailyUsd and builds the Features of its assignee', () => {
		const { root, env, nightjar, calls } = world();
		own(env, { dailyUsd: 25, assignee: 'zed' });
		expect(nightjar(['doctor']).status).toBe(0);
		expect(calls()).toMatch(/repos\/o\/r\/issues\?[^\n]*assignee=zed/);
		const run = nightjar(['--once']);
		expect(run.stdout).toContain('building the Features assigned to zed');
		const status = z
			.object({ dailyUsd: z.number() })
			.parse(JSON.parse(readFileSync(join(root, '.factory', 'status.json'), 'utf8')));
		expect(status.dailyUsd).toBe(25);
	});

	it('refuses to start when a field is wrong, naming it', () => {
		const { env, nightjar } = world();
		own(env, { dailyUsd: 'lots' });
		const run = nightjar(['doctor']);
		expect(run.status).toBe(2);
		expect(run.stderr).toContain('config.json: dailyUsd: ');
	});
});

describe('nightjar FEATURE with factory.json settings', () => {
	it('runs the sessions on the configured model, with the rules file, and no review when it is off', () => {
		const settings = {
			model: 'haiku',
			effort: 'low',
			rules: 'rules.md',
			review: { enabled: false }
		};
		const { root, git, nightjar, sessions } = world(true, settings);
		writeFileSync(join(root, 'rules.md'), 'Name every variable after a bird.\n');
		git(root, 'add', '.');
		git(root, 'commit', '-q', '-m', 'rules');
		const run = nightjar(['1']);
		expect(run.stderr).toBe('');
		expect(run.status).toBe(0);
		const calls = sessions();
		// one build and no review
		expect(calls.match(/--session-id/g)).toHaveLength(1);
		expect(calls).toContain('--model haiku --effort low');
		expect(calls).toContain('Name every variable after a bird.');
	});

	// the stand-in Session writes built.txt, a file no Ticket names: only the `tripwires` key makes it guarded
	it("guards the files factory.json's tripwires names, and hands the Feature back for one a Session changed", () => {
		const { root, nightjar, calls } = world(true, { tripwires: ['built.txt'] });
		const run = nightjar(['1']);
		expect(run.stderr).toBe('');
		expect(run.status).toBe(0);
		const pull = calls().slice(calls().indexOf('-X POST repos/o/r/pulls '));
		expect(pull).toContain('## Tripwires');
		expect(pull).toContain('built.txt');
		const logbook = readFileSync(join(root, '.factory', 'logbook', '1.jsonl'), 'utf8');
		expect(logbook).toContain('"kind":"tripwire"');
	});

	it('guards no such file when factory.json has no tripwires key', () => {
		const { nightjar, calls } = world();
		expect(nightjar(['1']).status).toBe(0);
		expect(calls()).not.toContain('## Tripwires');
	});

	it('refuses to start when the rules file named cannot be read', () => {
		const { nightjar } = world(true, { rules: 'missing.md' });
		const run = nightjar(['doctor']);
		expect(run.status).toBe(2);
		expect(run.stderr).toContain('factory.json: rules: cannot read missing.md');
	});
});

describe('nightjar FEATURE with a setup command and reserved ports', () => {
	it('runs the setup in the new worktree and gives the session the reserved ports, held until it ends', () => {
		const config = { setup: 'echo ready > setup.txt', ports: { count: 3, env: ['WEB_PORT'] } };
		const { env, nightjar } = world(true, config);
		const run = nightjar(['1']);
		expect(run.status).toBe(0);
		// the first block of three free ports: a machine that holds the first block (another run's ports) gets the next
		const [, first = '', last = ''] = /nightjar: ports (\d+) to (\d+)/.exec(run.stdout) ?? [];
		expect(Number(last)).toBe(Number(first) + 2);
		expect(Number(first)).toBeGreaterThanOrEqual(4477);
		expect(readFileSync(join(tree(env), 'setup.txt'), 'utf8')).toBe('ready\n');
		expect(readFileSync(join(tree(env), 'port.txt'), 'utf8')).toBe(`${first}\n`);
		// the locks are given back when the run ends
		expect(readdirSync(join(env.TMPDIR ?? '', 'nightjar-ports'))).toEqual([]);
	});

	it('stops the Feature with a comment when the setup fails, before any session', () => {
		const { env, nightjar, calls } = world(true, { setup: 'echo no network; exit 3' });
		nightjar(['1']);
		expect(calls()).toMatch(
			/-X POST repos\/o\/r\/issues\/1\/comments -f body=\*\*Fix `echo no network; exit 3` on the machine that runs Nightjar\*\*[\s\S]*<summary>Details<\/summary>[\s\S]*no network/
		);
		expect(existsSync(join(tree(env), 'built.txt'))).toBe(false);
	});

	it('holds no port and runs no setup when neither is configured', () => {
		const { env, nightjar } = world();
		const run = nightjar(['1']);
		expect(run.stdout).not.toContain('ports');
		expect(readFileSync(join(tree(env), 'port.txt'), 'utf8')).toBe('none\n');
		expect(existsSync(join(env.TMPDIR ?? '', 'nightjar-ports'))).toBe(false);
	});
});

describe('nightjar --once', () => {
	it('builds the oldest Feature assigned to the person with the Go, then exits', () => {
		const { nightjar } = world();
		const run = nightjar(['--once']);
		expect(run.stdout).toContain(
			`nightjar: checked: no ANTHROPIC_API_KEY, Node ${process.versions.node}, factory.json, gh as ann on o/r, claude 2.1.314 (Claude Code), commits unsigned`
		);
		expect(run.stdout).toContain('nightjar: o/r, GitHub: ann, Claude: ann@x.io (Acme)\n');
		expect(run.stdout).toContain('nightjar: #1: draft pull request https://github.com/o/r/pull/9');
		expect(run.status).toBe(0);
	});
});

describe('nightjar --once and the Repo line', () => {
	it('builds a Feature whose Repo line names the run’s repo, in any case, with or without the bold', () => {
		const { nightjar } = world();
		const run = nightjar(['--once'], { FAKE_GH_FEATURE_BODY: 'repo: O/R' });
		expect(run.stdout).toContain('nightjar: #1: draft pull request https://github.com/o/r/pull/9');
		expect(run.status).toBe(0);
	});

	it('skips a Feature that names another repo, with a reason naming both, and changes nothing', () => {
		const { root, nightjar, calls, sessions } = world();
		const run = nightjar(['--once'], { FAKE_GH_FEATURE_BODY: '**Repo:** o/other' });
		expect(run.stdout).toContain(
			'nightjar: skipped #1 One escape: its `**Repo:**` line names `o/other`, and this run builds in `o/r`'
		);
		expect(run.status).toBe(0);
		expect(calls()).not.toMatch(/-X (POST|PATCH|PUT|DELETE)/);
		expect(sessions()).not.toContain('--session-id');
		expect(readFileSync(join(root, '.factory', 'logbook', '1.jsonl'), 'utf8')).toMatch(
			/"kind":"skipped","why":"its `\*\*Repo:\*\*` line names `o\/other`, and this run builds in `o\/r`"/
		);
	});

	it('hands back a Feature whose Repo line names no repo, and says so', () => {
		const { nightjar, calls, sessions } = world();
		const run = nightjar(['--once'], { FAKE_GH_FEATURE_BODY: '**Repo:**' });
		expect(calls()).toContain('its `**Repo:**` line names no repo');
		expect(calls()).toMatch(/-X POST repos\/o\/r\/issues\/1\/labels[\s\S]*needs-info/);
		expect(sessions()).not.toContain('--session-id');
		expect(run.stdout).not.toContain('draft pull request');
	});
});

describe('nightjar --profile', () => {
	it("gives the sessions that profile's config folder, and no token", () => {
		const { env, nightjar } = world();
		const run = nightjar(['1', '--profile', 'work'], { CLAUDE_CODE_OAUTH_TOKEN: 'tok' });
		expect(run.stdout).toContain('draft pull request');
		expect(run.stdout).toContain('Claude: ann@work.example (Globex)\n');
		expect(readFileSync(join(tree(env), 'login.txt'), 'utf8')).toBe(
			`${join(env.HOME ?? '', '.claude-work')} notoken\n`
		);
	});

	it("leaves the terminal's login alone when no profile is named", () => {
		const { env, nightjar } = world();
		nightjar(['1'], { CLAUDE_CONFIG_DIR: '/from/terminal', CLAUDE_CODE_OAUTH_TOKEN: 'tok' });
		expect(readFileSync(join(tree(env), 'login.txt'), 'utf8')).toBe('/from/terminal tok\n');
	});
});

describe('nightjar retro', () => {
	// a ledger whose one line is a build of yesterday that failed, with its Transcript, and the file the Retro writes today
	function failedYesterday(root: string) {
		const factory = join(root, '.factory');
		mkdirSync(join(factory, 'logs'), { recursive: true });
		const at = new Date(Date.now() - 86_400_000).toISOString();
		const line = {
			at,
			repo: 'o/r',
			feature: '1',
			ticket: '2',
			branch: 'factory/1-one-escape',
			step: 'build',
			session: 's-failed',
			costUsd: 1.25,
			outcome: 'failed: it ran past 60 minutes',
			failure: 'budget'
		};
		writeFileSync(join(factory, 'runs.jsonl'), `${JSON.stringify(line)}\n`);
		const text = { type: 'text', text: 'No check.' };
		const said = { type: 'assistant', message: { content: [text] } };
		writeFileSync(join(factory, 'logs', 's-failed.jsonl'), `${JSON.stringify(said)}\n`);
		const now = new Date();
		const pad = (n: number) => String(n).padStart(2, '0');
		const day = `${String(now.getFullYear())}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
		return join('.factory', 'plans', `retro-${day}.md`);
	}

	function ledger(root: string) {
		const lines = readFileSync(join(root, '.factory', 'runs.jsonl'), 'utf8')
			.trim()
			.split('\n');
		return lines.map((l) => z.record(z.string(), z.unknown()).parse(JSON.parse(l)));
	}

	it('reads the failed Sessions in one read-only Session and writes a Feature file that nightjar create accepts', () => {
		const { root, nightjar, sessions, calls } = world();
		const file = failedYesterday(root);
		const run = nightjar(['retro']);
		expect(run.stderr).toBe('');
		expect(run.status).toBe(0);
		expect(run.stdout).toContain(`nightjar: wrote ${file}: Name the check in CLAUDE.md, 1 Ticket`);
		const written = readFileSync(join(root, file), 'utf8');
		expect(written).toContain('## Ticket 1: Name the check in CLAUDE.md');
		expect(written).toContain(
			'## For Nightjar\n\nThe skill asks for no criterion on the check (F1).'
		);

		// what it found is recorded beside the Feature file, its ref mapped to the Session
		const record = file.replace('plans', 'retros').replace(/\.md$/, '.json');
		expect(run.stdout).toContain(`nightjar: recorded what it found in ${record}`);
		expect(
			RetroRecordSchema.parse(JSON.parse(readFileSync(join(root, record), 'utf8')))
		).toMatchObject({
			outcome: 'proposed',
			summary: 'Name the check in CLAUDE.md.',
			evidence: [{ ref: 'F1', source: 'failure', id: 's-failed', category: 'navigation' }],
			plan: file
		});

		// the one Session got the failure and its Transcript's end, on the review's tools and settings, at $5
		const retro = sessions();
		expect(retro.match(/--session-id/g)).toHaveLength(1);
		expect(retro).toContain('featureFile');
		expect(retro).toContain('F1: Session s-failed');
		expect(retro).toContain('Outcome: failed: it ran past 60 minutes');
		expect(retro).toContain('No check.');
		expect(retro).toContain('--tools Read,Glob,Grep,Bash');
		expect(retro).toContain('"deny":["Bash(git commit *)"');
		expect(retro).toMatch(/"deny":\[[^\]]*"Edit","Write"\]/);
		expect(retro).toContain('--max-budget-usd 5.00');

		// its cost is a ledger line, so it counts against the day's limit
		const last = ledger(root).at(-1);
		expect(last).toMatchObject({ step: 'retro', feature: '', costUsd: 0.5, outcome: 'proposed' });
		expect(last?.['fingerprint']).toEqual(FINGERPRINT);
		// nothing made on the Tracker without --create
		expect(calls()).not.toMatch(/-X POST/);

		const dry = nightjar(['create', '--dry-run', file]);
		expect(dry.stderr).toBe('');
		expect(dry.status).toBe(0);
		expect(dry.stdout).toContain('nightjar: would make the Feature Name the check in CLAUDE.md');
	});

	it('with --create, makes the Feature on the Tracker and gives it no Signal', () => {
		const { root, nightjar, calls } = world();
		failedYesterday(root);
		const run = nightjar(['retro', '--create']);
		expect(run.stderr).toBe('');
		expect(run.status).toBe(0);
		expect(run.stdout).toContain('nightjar: made the Feature #7 Name the check in CLAUDE.md');
		expect(run.stdout).toContain(
			'nightjar: #7 carries no Signal: assign it to yourself and give it the Go (factory-go) to build it.'
		);
		expect(calls()).toMatch(/-X POST repos\/o\/r\/issues -f title=Name the check in CLAUDE.md/);
		// the Tickets get the ready Signal; nothing gives the Go
		expect(calls()).toMatch(/labels\[\]=ready-for-agent/);
		expect(calls()).not.toMatch(/labels\[\]=factory-go/);
	});

	it('says so and starts no Session when nothing failed in the last 30 days', () => {
		const { root, nightjar, sessions } = world();
		mkdirSync(join(root, '.factory'), { recursive: true });
		const old = {
			at: new Date(Date.now() - 31 * 86_400_000).toISOString(),
			repo: 'o/r',
			feature: '1',
			ticket: '2',
			branch: 'b',
			step: 'build',
			session: 's-old',
			costUsd: 1,
			outcome: 'failed: it ran past 60 minutes'
		};
		writeFileSync(join(root, '.factory', 'runs.jsonl'), `${JSON.stringify(old)}\n`);
		const run = nightjar(['retro']);
		expect(run.status).toBe(0);
		expect(run.stdout).toContain(
			"nightjar: no Session failed or was handed back, no Review raised an issue, no Preflight asked a question or said out of reach and no pull request of Nightjar's merged with a Correction in the last 30 days, so the retro has nothing to read and started no Session"
		);
		expect(sessions()).not.toContain('--session-id');
		expect(existsSync(join(root, '.factory', 'plans'))).toBe(false);
	});

	it('writes no file when the Session proposes nothing', () => {
		const { root, nightjar } = world();
		failedYesterday(root);
		const run = nightjar(['retro'], { FAKE_CLAUDE_RETRO_NOTHING: '1' });
		expect(run.status).toBe(0);
		expect(run.stdout).toContain(
			'nightjar: the retro proposes no change: Each failure was a network fault.'
		);
		expect(existsSync(join(root, '.factory', 'plans'))).toBe(false);
		expect(readdirSync(join(root, '.factory', 'retros'))).toHaveLength(1);
		expect(ledger(root).at(-1)).toMatchObject({ step: 'retro', outcome: 'nothing to propose' });
	});

	it('starts no Session once the day has reached its limit', () => {
		const { root, env, nightjar, sessions } = world();
		failedYesterday(root);
		const folder = join(env.HOME ?? '', '.config', 'nightjar');
		mkdirSync(folder, { recursive: true });
		writeFileSync(join(folder, 'config.json'), JSON.stringify({ dailyUsd: 1 }));
		const spent = {
			at: new Date().toISOString(),
			repo: 'o/r',
			feature: '3',
			ticket: '4',
			branch: 'b',
			step: 'build',
			session: 's-today',
			costUsd: 1,
			outcome: 'built'
		};
		writeFileSync(join(root, '.factory', 'runs.jsonl'), `${JSON.stringify(spent)}\n`, {
			flag: 'a'
		});
		const run = nightjar(['retro']);
		expect(run.status).toBe(1);
		expect(run.stderr).toContain("nightjar: no retro: today's estimated spend, $1.00");
		expect(sessions()).not.toContain('--session-id');
	});
});

describe('nightjar survey', () => {
	const today = () => {
		const now = new Date();
		const pad = (n: number) => String(n).padStart(2, '0');
		return `${String(now.getFullYear())}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
	};

	// the fields of a ledger line these tests read
	const LEDGER_LINE = z.object({
		step: z.string(),
		feature: z.string(),
		costUsd: z.number(),
		outcome: z.string(),
		fingerprint: z.unknown()
	});

	const lastLine = (root: string) =>
		LEDGER_LINE.parse(
			JSON.parse(
				readFileSync(join(root, '.factory', 'runs.jsonl'), 'utf8')
					.trim()
					.split('\n')
					.at(-1) ?? ''
			)
		);

	it('measures the repo, reads it in one read-only Session and writes a Feature file that nightjar create accepts', () => {
		const { root, nightjar, sessions, calls } = world();
		const file = join('.factory', 'plans', `survey-${today()}.md`);
		const run = nightjar(['survey']);
		expect(run.stderr).toBe('');
		expect(run.status).toBe(0);
		expect(run.stdout).toContain('nightjar: measured 2 tracked text files of the repo from git');
		expect(run.stdout).toContain(`nightjar: wrote ${file}: Split the README, 1 Ticket`);

		// the one Session got the measures, on the review's tools and settings, at $3
		const survey = sessions();
		expect(survey.match(/--session-id/g)).toHaveLength(1);
		expect(survey).toContain("You run Nightjar's Survey.");
		expect(survey).toContain('Measured from git over the whole repo: 2 tracked text files');
		expect(survey).toContain('`factory.json`');
		expect(survey).toContain('--tools Read,Glob,Grep,Bash');
		expect(survey).toMatch(/"deny":\[[^\]]*"Edit","Write"\]/);
		expect(survey).toContain('--max-budget-usd 3.00');

		expect(lastLine(root)).toMatchObject({
			step: 'survey',
			feature: '',
			costUsd: 0.5,
			outcome: 'proposed',
			fingerprint: FINGERPRINT
		});
		expect(calls()).not.toMatch(/-X POST/);
		const dry = nightjar(['create', '--dry-run', file]);
		expect(dry.status).toBe(0);
		expect(dry.stdout).toContain('nightjar: would make the Feature Split the README');
		const kept = z
			.object({ candidates: z.array(z.object({ title: z.string(), files: z.array(z.string()) })) })
			.parse(
				JSON.parse(readFileSync(join(root, '.factory', 'plans', `survey-${today()}.json`), 'utf8'))
			);
		expect(kept.candidates).toEqual([{ title: 'Split the README', files: ['README.md'] }]);
	});

	it('refuses a PATH outside the repo or with no tracked file, before any Session', () => {
		const { nightjar, sessions } = world();
		const outside = nightjar(['survey', '..']);
		expect(outside.status).toBe(2);
		expect(outside.stderr).toContain('nightjar: no survey: .. is outside the repo');
		const untracked = nightjar(['survey', 'src']);
		expect(untracked.status).toBe(2);
		expect(untracked.stderr).toContain('nightjar: no survey: git tracks no file under src');
		expect(sessions()).not.toContain('--session-id');
	});

	it('writes no Feature file, only the Survey file, when the Session proposes nothing', () => {
		const { root, nightjar } = world();
		const run = nightjar(['survey', 'README.md'], { FAKE_CLAUDE_RETRO_NOTHING: '1' });
		expect(run.status).toBe(0);
		expect(run.stdout).toContain('nightjar: measured 1 tracked text file of README.md from git');
		expect(run.stdout).toContain('nightjar: the survey proposes no refactor: The code is sound.');
		const written = readdirSync(join(root, '.factory', 'plans'));
		expect(written).toHaveLength(1);
		expect(written[0]).toMatch(/^survey-\d{4}-\d{2}-\d{2}\.json$/);
		expect(lastLine(root)).toMatchObject({ step: 'survey', outcome: 'nothing to propose' });
	});
});

describe('nightjar doctor', () => {
	it('names each check it passed, and what it would build', () => {
		const { nightjar, calls } = world();
		const run = nightjar(['doctor']);
		expect(run.stdout).toContain('  ok    Tracker: gh as ann on o/r');
		expect(run.stdout).toContain(
			'  ok    claude: 2.1.314 (Claude Code), ann@x.io (Acme), max plan, claude.ai login, config'
		);
		expect(run.stdout).toContain('nightjar: would build #1 One escape');
		expect(run.status).toBe(0);
		expect(calls()).not.toMatch(/-X (POST|PATCH|DELETE)/);
	});

	it('looks for the Go under the name factory.json gives it', () => {
		const { nightjar, calls } = world(true, { signals: { go: 'ship-it' } });
		const run = nightjar(['doctor']);
		expect(run.status).toBe(0);
		expect(calls()).toMatch(/repos\/o\/r\/issues\?[^\n]*labels=ship-it/);
	});

	it('looks for factory-go unless factory.json names the Go', () => {
		const { nightjar, calls } = world();
		nightjar(['doctor']);
		expect(calls()).toMatch(/repos\/o\/r\/issues\?[^\n]*labels=factory-go/);
	});

	it('refuses a Signal named needs-triage, naming the field', () => {
		const { nightjar } = world(true, { signals: { human: 'needs-triage' } });
		const run = nightjar(['doctor']);
		expect(run.status).toBe(2);
		expect(run.stderr).toContain('factory.json: signals.human: ');
	});

	it('refuses to start without a factory.json, and says why', () => {
		const { root, nightjar } = world(false);
		const run = nightjar(['doctor']);
		expect(run.status).toBe(2);
		expect(run.stderr).toContain(`FAIL  factory.json: no factory.json in ${root}`);
	});

	it("reads the Features from the Tracker module factory.json names, resolved from the repo's root", () => {
		const { root, nightjar } = world(true, {
			tracker: { type: 'module', path: './tools/tracker.mjs', options: { who: 'zed' } }
		});
		mkdirSync(join(root, 'tools'));
		writeFileSync(
			join(root, 'tools', 'tracker.mjs'),
			`export const createTracker = ({ options }) => ({
	me: async () => options.who,
	assignedFeatures: async (person) => [{ id: 7, title: 'Seen by ' + person, body: '' }],
	feature: async () => { throw new Error('unused'); },
	standing: async () => { throw new Error('unused'); },
	tickets: async () => [{ id: 8, title: 'Its Ticket', body: '## Acceptance criteria\\n- [ ] It works', open: true, signals: ['ready'], blockedBy: [] }],
	comments: async () => [],
	addSignal: async () => {},
	removeSignal: async () => {},
	comment: async () => {},
	reference: (id) => ({ id, text: '#' + id })
});`
		);
		const run = nightjar(['doctor']);
		expect(run.stderr).toBe('');
		expect(run.stdout).toContain('./tools/tracker.mjs as zed');
		expect(run.stdout).toContain('nightjar: would build #7 Seen by zed');
		expect(run.status).toBe(0);
	});

	it('refuses to start when the Tracker module lacks what it must export, naming it', () => {
		const { root, nightjar } = world(true, {
			tracker: { type: 'module', path: './tracker.mjs' }
		});
		writeFileSync(join(root, 'tracker.mjs'), 'export const createTracker = () => ({ me() {} });');
		const run = nightjar(['doctor']);
		expect(run.status).toBe(2);
		expect(run.stderr).toContain(
			'FAIL  Tracker: tracker: createTracker in ./tracker.mjs returned a Tracker without these methods: assignedFeatures, feature,'
		);
	});
});

describe('nightjar preflight', () => {
	function ledger(root: string) {
		return readFileSync(join(root, '.factory', 'runs.jsonl'), 'utf8')
			.trim()
			.split('\n')
			.map((l) => z.record(z.string(), z.unknown()).parse(JSON.parse(l)));
	}

	it('runs setup in the worktree a build would use, then one read-only Session, and changes nothing on the Tracker', () => {
		const { root, env, nightjar, calls, sessions } = world(true, {
			setup: 'echo ready > setup.txt'
		});
		const run = nightjar(['preflight', '1']);
		expect(run.stderr).toBe('');
		expect(run.status).toBe(0);
		expect(run.stdout).toContain('nightjar: #1 One escape: buildable.');
		expect(readFileSync(join(tree(env), 'setup.txt'), 'utf8')).toBe('ready\n');
		// nothing built: the Session read, and wrote nothing
		expect(existsSync(join(tree(env), 'built.txt'))).toBe(false);
		const asked = sessions();
		expect(asked.match(/--session-id/g)).toHaveLength(1);
		expect(asked).toContain('--tools Read,Glob,Grep');
		// no Signal, no comment, no Status note
		expect(calls()).not.toMatch(/-X (POST|PATCH|DELETE|PUT)/);
		expect(ledger(root).at(-1)).toMatchObject({
			step: 'preflight',
			feature: '1',
			branch: 'factory/1-one-escape',
			answer: 'buildable',
			fingerprint: FINGERPRINT
		});
	});

	it('exits 1 on out of reach, saying the reason and where a fix usually goes', () => {
		const { nightjar, calls } = world();
		const run = nightjar(['preflight', '1'], { FAKE_CLAUDE_OUT_OF_REACH: '1' });
		expect(run.status).toBe(1);
		expect(run.stderr).toContain(
			'nightjar: #1 One escape: out of reach. left-pad is not installed.'
		);
		expect(run.stderr).toContain('`setup`');
		expect(calls()).not.toMatch(/-X (POST|PATCH|DELETE|PUT)/);
	});
});
