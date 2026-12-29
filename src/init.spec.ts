// `nightjar init` over a machine of stand-ins and scripted answers, so it needs no terminal.
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { renderAgentSection, SECTION_END } from './agent-file.js';
import { AzureDevOpsApi } from './azure-devops/api.js';
import { FakeAzureDevOps, type FakeProcess } from './azure-devops/fake-azure-devops.js';
import { AzureBoardsTracker } from './azure-devops/tracker.js';
import { loadConfig } from './config.js';
import { oneEscape } from './fakes/github.js';
import { machine, type Machine } from './fakes/machine.js';
import type { GhRunner } from './github/api.js';
import type { GhCall } from './github/fake-gh.js';
import { FakeGitHub } from './github/fake-github.js';
import { GitHubTracker } from './github/tracker.js';
import { APP_OFFER } from './init.js';
import { runNightjar, type Host } from './main.js';
import { runLockPath } from './run-lock.js';
import type { Prompter } from './prompter.js';
import { QUESTIONS_MARK } from './prompt.js';
import { recap } from './recap.js';
import { DEFAULT_SIGNAL_NAMES } from './signals.js';
import { packageVersion, releaseOf } from './version.js';

// what init writes as the lowest Nightjar the file needs: the running version, never a literal
const RUNNING = releaseOf(packageVersion());

// the begin marker of the agent file's section, stamped with the release and a hash of its text
const BEGIN_MARKER_LINE = /<!-- nightjar:begin release=\d+\.\d+\.\d+ hash=[0-9a-f]{12} -->/;
// the same as init prints it, indented
const BEGIN_MARKER_SHOWN = new RegExp(`^  ${BEGIN_MARKER_LINE.source}$`);

let out: string[];
let err: string[];
let m: Machine;
let github: FakeGitHub;
let asked: string[];
// what the person sees: the lines said and the questions asked, in order
let transcript: string[];
beforeEach(() => {
	out = [];
	err = [];
	asked = [];
	transcript = [];
	m = machine();
	github = oneEscape();
	vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => {
		out.push(a.join(' '));
		transcript.push(a.join(' '));
	});
	vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void err.push(a.join(' ')));
});
afterEach(() => {
	vi.restoreAllMocks();
	m.remove();
});

// The answers in order; once they run out the input has ended.
function init(
	answers: string[],
	env: Record<string, string> = {},
	argv: string[] = ['init'],
	// a machine without gh has none to answer, so `realGh` leaves the fake GitHub out
	over: {
		kernel?: string;
		cwd?: string;
		realGh?: boolean;
		alive?: (pid: number) => boolean;
	} = {}
) {
	const left = [...answers];
	const ado = new FakeAzureDevOps('contoso', 'Fabrikam', 'ann@contoso.com');
	ado.repository('fabrikam-app');
	return runNightjar(argv, {
		os: { platform: 'linux', kernel: over.kernel ?? '' },
		cwd: over.cwd ?? m.root,
		env: { ...m.env, ...env },
		request: ado.request,
		...(over.realGh === true ? {} : { gh: github.gh }),
		...(over.alive === undefined ? {} : { alive: over.alive }),
		ask: (question) => {
			asked.push(question);
			const next = left.shift() ?? null;
			transcript.push(`${question}${next ?? '<end of input>'}`);
			return Promise.resolve(next);
		}
	});
}

const written = () => join(m.root, 'factory.json');

// what `nightjar doctor 1` says first of a Feature with no `**Repo:**` line
const NAMES_NO_REPO =
	'nightjar: #1: names no repo (no `**Repo:**` line), so a run builds it in whichever repo it holds';

// A module Tracker that has every method, and answers only who is signed in.
function writeTrackerModule() {
	const methods = [
		'me',
		'assignedFeatures',
		'feature',
		'standing',
		'tickets',
		'comments',
		'addSignal',
		'removeSignal',
		'comment',
		'reference'
	];
	const body = methods
		.map((name) => (name === 'me' ? "me: async () => 'zed'" : `${name}: () => {}`))
		.join(', ');
	writeFileSync(join(m.root, 'tracker.mjs'), `export const createTracker = () => ({ ${body} });`);
}

describe('nightjar init checks the machine before it writes', () => {
	const lacking = (without: Parameters<typeof machine>[0]) => {
		m.remove();
		m = machine(without);
	};
	const failed = () => err.filter((l) => l.startsWith('  FAIL  '));
	const expectNothingDone = () => {
		expect(asked).toEqual([]);
		expect(existsSync(written())).toBe(false);
		expect(existsSync(join(m.root, '.gitignore'))).toBe(false);
		expect(github.calls.filter((c) => c.method !== 'GET')).toEqual([]);
	};

	it.each([
		['with piped answers', ['init']],
		['under --yes', ['init', '--yes', '--check', 'make check']],
		['under --yes with a value missing', ['init', '--yes']]
	])('lists every failing check with its fix, and writes nothing, %s', async (_how, argv) => {
		lacking(['bwrap', 'socat']);
		github.signOut();
		const env = { ANTHROPIC_API_KEY: 'sk-test', FAKE_CLAUDE_SIGNED_OUT: '1' };
		expect(await init(['github', '', 'github', '', 'make check', '', ''], env, argv)).toBe(2);
		const said = failed().join('\n');
		expect(said).toMatch(/FAIL {2}API key: .*Unset it, or pass --use-api-key/);
		expect(said).toMatch(/FAIL {2}sandbox: bubblewrap and socat .*sudo apt-get install/);
		expect(said).toMatch(/FAIL {2}Tracker: .*run `gh auth login`/);
		expect(said).toMatch(/FAIL {2}Code host: .*run `gh auth login`/);
		expect(said).toMatch(/FAIL {2}claude: .*not signed in.*type \/login/);
		expect(failed()).toHaveLength(5);
		expect(err.at(-1)).toBe(
			'nightjar: 5 problems above, and nothing was written; fix it, then run `nightjar init` again.'
		);
		expectNothingDone();
	});

	it('puts no prompt on a terminal', async () => {
		lacking(['bwrap']);
		const prompted = () => Promise.reject(new Error('a prompt was shown'));
		const code = await runNightjar(['init'], {
			os: { platform: 'linux', kernel: '' },
			cwd: m.root,
			env: m.env,
			gh: github.gh,
			prompter: {
				text: prompted,
				select: prompted,
				multiselect: prompted,
				confirm: prompted,
				note: () => {
					throw new Error('a note was shown');
				}
			}
		});
		expect(code).toBe(2);
		expect(failed()).toHaveLength(1);
		expectNothingDone();
	});

	it('says where to get gh and claude when they are not installed', async () => {
		lacking(['gh', 'claude']);
		expect(await init([], {}, ['init'], { realGh: true })).toBe(2);
		const said = failed().join('\n');
		expect(said).toMatch(/FAIL {2}Tracker: gh is not on the PATH.*https:\/\/cli\.github\.com/);
		expect(said).toMatch(/FAIL {2}claude: claude is not on the PATH.*https:\/\/claude\.com/);
		expectNothingDone();
	});

	it('stops on WSL1, which cannot sandbox', async () => {
		expect(await init([], {}, ['init'], { kernel: '4.4.0-19041-Microsoft' })).toBe(2);
		expect(failed().join('\n')).toMatch(/FAIL {2}sandbox: .*move the distribution to WSL2/);
		expectNothingDone();
	});

	it('stops in a checkout with no origin, and says how to add one', async () => {
		spawnSync('git', ['remote', 'remove', 'origin'], { cwd: m.root, env: m.env });
		expect(await init([])).toBe(2);
		expect(failed().join('\n')).toMatch(/FAIL {2}git origin: .*git remote add origin/);
		expectNothingDone();
	});

	it('lists a missing checkout with whatever else is missing', async () => {
		const code = await init([], { FAKE_CLAUDE_SIGNED_OUT: '1' }, ['init'], { cwd: m.base });
		expect(code).toBe(2);
		const said = failed().join('\n');
		expect(said).toMatch(/FAIL {2}git checkout: not inside a git checkout; run Nightjar in/);
		expect(said).toMatch(/FAIL {2}claude: .*not signed in/);
		expectNothingDone();
	});

	it('says to install git when there is none', async () => {
		expect(await init([], { PATH: join(m.base, 'nothing') })).toBe(2);
		expect(failed().join('\n')).toMatch(/FAIL {2}git checkout: git is not on the PATH\. Install/);
		expectNothingDone();
	});

	it('checks the logins of the pair its flags name, under --yes', async () => {
		const argv = ['init', '--yes', '--check', 'make check', '--tracker', 'azure-devops'];
		const where = ['--tracker-organization', 'contoso', '--tracker-project', 'Fabrikam'];
		const repo = ['--code-host-repo', 'fabrikam-app'];
		const env = { FAKE_AZ_SIGNED_OUT: '1' };
		expect(await init([], env, [...argv, ...where, ...repo])).toBe(2);
		const said = failed().join('\n');
		expect(said).toMatch(/FAIL {2}Tracker: .*az login/);
		expect(said).toMatch(/FAIL {2}Code host: .*az login/);
		expectNothingDone();
	});

	it.each([
		['a new repo', false],
		['a repo that has a factory.json', true]
	])('reports what doctor reports on the same machine, in %s', async (_where, kept) => {
		lacking(['bwrap']);
		github.signOut();
		const env = { FAKE_CLAUDE_SIGNED_OUT: '1' };
		const config = {
			tracker: { type: 'github' },
			codeHost: { type: 'github' },
			check: 'make check',
			allowedCommands: []
		};
		if (kept) m.writeConfig(config);
		expect(await init([], env)).toBe(2);
		const fromInit = failed();
		expect(fromInit).toHaveLength(4);
		err.length = 0;
		m.writeConfig(config);
		expect(await init([], env, ['doctor'])).toBe(2);
		expect(failed()).toEqual(fromInit);
	});

	it('keeps a factory.json and creates no label when a check fails', async () => {
		m.writeConfig({
			tracker: { type: 'github' },
			codeHost: { type: 'github' },
			check: 'make check',
			allowedCommands: []
		});
		const before = readFileSync(written(), 'utf8');
		expect(await init([], { FAKE_CLAUDE_SIGNED_OUT: '1' })).toBe(2);
		expect(failed().join('\n')).toMatch(/FAIL {2}claude: .*not signed in/);
		expect(readFileSync(written(), 'utf8')).toBe(before);
		expect(github.repoLabelNames()).toEqual([]);
		expect(out.join('\n')).not.toContain('keeping it');
	});
});

describe('nightjar init on GitHub', () => {
	it('writes a factory.json that passes the schema, from the answers', async () => {
		expect(
			await init(['github', '', 'github', '', 'make check', 'make check, make test', ''])
		).toBe(0);
		expect(m.readConfig()).toEqual({
			$schema: 'https://unpkg.com/@nonameolsson/nightjar/schema/factory.schema.json',
			nightjar: RUNNING,
			tracker: { type: 'github' },
			codeHost: { type: 'github' },
			check: 'make check',
			allowedCommands: ['make check', 'make test']
		});
		expect(loadConfig(m.root).check).toBe('make check');
		expect(err).toEqual([]);
	});

	it('offers the repo origin names, and writes a repo only when it is another', async () => {
		await init(['github', 'acme/widgets', 'github', '', 'make check', '', '']);
		expect(asked[1]).toContain('[o/r]');
		expect(m.readConfig()).toMatchObject({
			tracker: { type: 'github', repo: 'acme/widgets' },
			codeHost: { type: 'github' }
		});
	});

	it('creates the Signal labels and says so', async () => {
		await init(['github', '', 'github', '', 'make check', '', '']);
		for (const name of [
			'factory-go',
			'ready-for-agent',
			'agent-working',
			'needs-info',
			'ready-for-human',
			'factory-explore'
		]) {
			expect(github.repoLabelNames()).toContain(name);
			expect(out).toContain(`nightjar: created the label ${name}`);
		}
		expect(github.repoLabelNames()).toContain('nightjar');
		expect(out).toContain('nightjar: created the label nightjar');
	});

	it('leaves a label that exists, and says so', async () => {
		github.addRepoLabel('factory-go');
		github.addRepoLabel('needs-info');
		github.addRepoLabel('nightjar');
		await init(['github', '', 'github', '', 'make check', '', '']);
		expect(out).toContain('nightjar: the label factory-go exists already');
		expect(out).toContain('nightjar: the label nightjar exists already');
		expect(out).toContain('nightjar: created the label agent-working');
	});

	it('checks every login, listing what it found', async () => {
		await init(['github', '', 'github', '', 'make check', '', '']);
		expect(out).toContain('  ok    Tracker: gh as ann on o/r');
		expect(out).toContain(
			`  ok    claude: 2.1.314 (Claude Code), ann@x.io (Acme), max plan, claude.ai login, config ${m.env.HOME}/.claude`
		);
	});

	it('says what to do when the labels cannot be created', async () => {
		github.refuseLabels();
		const code = await init(['github', '', 'github', '', 'make check', '', '']);
		expect(code).toBe(2);
		expect(err.join('\n')).toContain('FAIL  Signals: gh could not create the label factory-go');
	});

	it('creates the labels in a repo that has a factory.json, leaving the ones there as they are', async () => {
		m.writeConfig({
			tracker: { type: 'github' },
			codeHost: { type: 'github' },
			check: 'make check',
			allowedCommands: []
		});
		github.addRepoLabel('factory-go');
		expect(await init([])).toBe(0);
		expect(out).toContain('nightjar: the label factory-go exists already');
		expect(out).toContain('nightjar: created the label needs-info');
		expect(github.repoLabelNames()).toHaveLength(7);
		// a label that was there is read back, never changed or deleted
		expect(github.calls.filter((c) => c.method === 'PATCH' || c.method === 'DELETE')).toEqual([]);
	});
});

// Another repo of the owner of a Home repo that runs owner-wide (docs/adr/0026): the repo o/r, the Home repo o/app, whose run holds the run lock, ~/.nightjar/run.lock.
describe('nightjar init in another repo of an owner-wide Home repo', () => {
	const HOME_CONFIG = {
		tracker: { type: 'github', reach: 'owner' },
		codeHost: { type: 'github' },
		check: 'make check',
		allowedCommands: [],
		signals: { go: 'ship-it', needsInfo: 'stuck' },
		mark: 'by-nightjar'
	};
	const lock = (pid: number, repo = 'o/app') => {
		const file = runLockPath(m.env.HOME ?? '');
		mkdirSync(dirname(file), { recursive: true });
		writeFileSync(file, JSON.stringify({ pid, repo }));
	};
	const argv = ['init', '--yes', '--check', 'make check'];

	it("creates the Signal labels under the Home repo's names while its run holds the owner", async () => {
		github.other('o/app').commitFile('factory.json', JSON.stringify(HOME_CONFIG));
		lock(4242);
		expect(await init([], {}, argv, { alive: (pid) => pid === 4242 })).toBe(0);
		expect(github.repoLabelNames()).toEqual([
			'ship-it',
			'ready-for-agent',
			'agent-working',
			'stuck',
			'ready-for-human',
			'factory-explore',
			'by-nightjar'
		]);
		expect(out).toContain(
			'nightjar: o/app holds o with an owner-wide run (pid 4242): creating the labels under its Signal names'
		);
		// the labels went to the repo init ran in, never to the Home repo
		expect(github.other('o/app').repoLabelNames()).toEqual([]);
		// the factory.json init wrote names the default Signals, which a run would hand back
		expect(out.join('\n')).toContain(
			'warning: the signals in factory.json here differ from those of o/app'
		);
	});

	it('says nothing of it when the Signal names agree', async () => {
		github
			.other('o/app')
			.commitFile('factory.json', JSON.stringify({ ...HOME_CONFIG, signals: {} }));
		lock(4242);
		expect(await init([], {}, argv, { alive: () => true })).toBe(0);
		expect(github.repoLabelNames()).toContain('factory-go');
		expect(out.join('\n')).not.toContain('warning: the signals');
	});

	it("makes the repo's own names when the run that held the owner is dead", async () => {
		github.other('o/app').commitFile('factory.json', JSON.stringify(HOME_CONFIG));
		lock(4242);
		expect(await init([], {}, argv, { alive: () => false })).toBe(0);
		expect(github.repoLabelNames()).toContain('factory-go');
		expect(github.repoLabelNames()).not.toContain('ship-it');
		expect(out.join('\n')).not.toContain('holds o with');
	});

	it("makes the repo's own names when no run holds the owner", async () => {
		expect(await init([], {}, argv, { alive: () => true })).toBe(0);
		expect(github.repoLabelNames()).toContain('factory-go');
	});

	it("makes the repo's own names when the running run's Home repo does not build owner-wide", async () => {
		github
			.other('o/app')
			.commitFile('factory.json', JSON.stringify({ ...HOME_CONFIG, tracker: { type: 'github' } }));
		lock(4242);
		expect(await init([], {}, argv, { alive: () => true })).toBe(0);
		expect(github.repoLabelNames()).toContain('factory-go');
		expect(out.join('\n')).not.toContain('holds o with');
	});

	it("makes the repo's own names when the running run is of another owner", async () => {
		github.other('p/app').commitFile('factory.json', JSON.stringify(HOME_CONFIG));
		lock(4242, 'p/app');
		expect(await init([], {}, argv, { alive: () => true })).toBe(0);
		expect(github.repoLabelNames()).toContain('factory-go');
		expect(out.join('\n')).not.toContain('holds');
	});

	it('makes the labels as they are when init runs in the Home repo itself', async () => {
		github.commitFile('factory.json', JSON.stringify(HOME_CONFIG));
		lock(4242, 'o/r');
		expect(await init([], {}, argv, { alive: () => true })).toBe(0);
		expect(github.repoLabelNames()).toContain('factory-go');
		expect(out.join('\n')).not.toContain('holds o with');
	});

	it("says so, and makes the repo's own names, when the Home repo's factory.json cannot be read", async () => {
		github.other('o/app');
		lock(4242);
		expect(await init([], {}, argv, { alive: () => true })).toBe(0);
		expect(out.join('\n')).toContain(
			'a run of o/app is building, but its Signal names could not be read (o/app has no committed factory.json); creating the labels under the names of factory.json here'
		);
		expect(github.repoLabelNames()).toContain('factory-go');
	});
});

describe('nightjar init asks, never guesses', () => {
	it('asks for the check command with no default, and asks again when it is left empty', async () => {
		expect(await init(['github', '', 'github', '', '', '  ', 'make check', '', ''])).toBe(0);
		const check = asked.filter((q) => q.includes('checks the work'));
		expect(check).toHaveLength(3);
		expect(check.every((q) => !q.includes('['))).toBe(true);
		expect(out).toContain('  name the command that checks the work');
		expect(m.readConfig()).toMatchObject({ check: 'make check' });
	});

	// the machine's PATH holds no sh, which the check runs through
	const withSh = () => ({ PATH: `${m.env.PATH ?? ''}:/bin` });

	it('warns about a check that can never fail, and reports that it passes on this checkout', async () => {
		await init(['github', '', 'github', '', 'true', '', ''], withSh());
		expect(out.join('\n')).toContain('`true` can never fail');
		expect(out).toContain('nightjar: running the check once on this checkout: true');
		expect(out.join('\n')).toContain('the check passes');
	});

	it('writes, under --yes, a config that doctor has no guardrail warning for', async () => {
		const scripts = { test: 'vitest run', lint: 'eslint .', typecheck: 'tsc --noEmit' };
		writeFileSync(join(m.root, 'package.json'), JSON.stringify({ scripts }));
		writeFileSync(join(m.root, 'CLAUDE.md'), 'Rules.\n');
		const git = (...args: string[]) =>
			spawnSync('git', ['-c', 'user.name=a', '-c', 'user.email=a@x.io', ...args], {
				cwd: m.root,
				env: m.env
			});
		git('add', '-A');
		git('commit', '-q', '-m', 'base');
		git('update-ref', 'refs/remotes/origin/main', 'HEAD');
		await init([], withSh(), ['init', '--yes']);
		expect(m.readConfig()).toMatchObject({
			check: 'npm test',
			quickCheck: 'npm run typecheck && npm run lint'
		});
		out = [];
		await init([], {}, ['doctor']);
		expect(out).toContain('  ok    factory.json: read');
		expect(out.filter((l) => /^ {2}warn {2}(check|Review):/.test(l))).toEqual([]);
		// the silence is init's quickCheck at work: without it, doctor names what goes unrun
		const config = z.record(z.string(), z.unknown()).parse(m.readConfig());
		delete config.quickCheck;
		m.writeConfig(config);
		out = [];
		await init([], {}, ['doctor']);
		expect(out.join('\n')).toContain(
			'warn  check: Nightjar never runs `npm run lint` and `npm run typecheck`'
		);
	});

	it('warns about `:`', async () => {
		await init(['github', '', 'github', '', ':', '', ''], withSh());
		expect(out.join('\n')).toContain('`:` can never fail');
		expect(out.join('\n')).toContain('the check passes');
	});

	it('shows the end of the output of a check that fails right now', async () => {
		writeFileSync(
			join(m.root, 'chk.sh'),
			`i=1; while [ $i -le 40 ]; do echo "line $i"; i=$((i+1)); done; exit 1\n`
		);
		await init(['github', '', 'github', '', 'sh chk.sh', '', ''], withSh());
		const said = out.join('\n');
		expect(said).toContain('fails right now, so every Ticket will stop');
		expect(said).toContain('line 40');
		expect(said).toContain('line 11');
		expect(said).not.toContain('line 10\n');
	});

	it('runs the setup command before the check', async () => {
		await init([], withSh(), [
			'init',
			'--yes',
			'--setup',
			'echo installed > ready.txt',
			'--check',
			'test -f ready.txt'
		]);
		const said = out.join('\n');
		expect(said).toContain('running the setup once on this checkout: echo installed > ready.txt');
		expect(said).toContain('the setup passes');
		expect(said).toContain('the check passes');
		expect(said).not.toContain('fails right now');
	});

	it('says a failed setup, shows its output and skips the check', async () => {
		await init([], withSh(), [
			'init',
			'--yes',
			'--setup',
			'echo no network; exit 1',
			'--check',
			'true'
		]);
		const said = out.join('\n');
		expect(said).toContain('the setup fails');
		expect(said).toContain('no network');
		expect(said).not.toContain('running the check once');
	});

	it('runs no setup under --setup none', async () => {
		writeFileSync(join(m.root, 'package-lock.json'), '{}');
		await init([], withSh(), ['init', '--yes', '--setup', 'none', '--check', 'true']);
		expect(out.join('\n')).not.toContain('running the setup');
		expect(out.join('\n')).toContain('running the check once');
	});

	describe("the repo's own Prettier", () => {
		// a stand-in for the repo's installed prettier: it logs its arguments and the file it was given
		const installPrettier = () => {
			const bin = join(m.root, 'node_modules', '.bin', 'prettier');
			mkdirSync(dirname(bin), { recursive: true });
			writeFileSync(bin, `#!/bin/sh\necho "$@" >> "${join(m.root, 'prettier.log')}"\n`);
			chmodSync(bin, 0o755);
		};
		const logged = () => {
			try {
				return readFileSync(join(m.root, 'prettier.log'), 'utf8');
			} catch {
				return '';
			}
		};
		const yes = ['init', '--yes', '--check', 'make check'];

		it('formats the factory.json it writes when the repo has a Prettier config and Prettier', async () => {
			writeFileSync(join(m.root, '.prettierrc'), '{"useTabs":false}');
			installPrettier();
			expect(await init([], {}, yes)).toBe(0);
			expect(logged()).toContain('--write factory.json');
		});

		it('leaves the file as written when the repo has no Prettier config', async () => {
			installPrettier();
			await init([], {}, yes);
			expect(logged()).toBe('');
		});

		it('leaves the file as written, and says to format it, when Prettier is not installed', async () => {
			writeFileSync(join(m.root, '.prettierrc'), '{}');
			expect(await init([], {}, yes)).toBe(0);
			expect(out.join('\n')).toContain('prettier --write factory.json');
		});

		it('does not format a factory.json that is there already', async () => {
			writeFileSync(join(m.root, '.prettierrc'), '{}');
			installPrettier();
			m.writeConfig({
				tracker: { type: 'github' },
				codeHost: { type: 'github' },
				check: 'make check',
				allowedCommands: []
			});
			await init([], {}, ['init', '--yes']);
			expect(logged()).toBe('');
		});
	});

	it('writes the setup command the --setup flag names', async () => {
		expect(
			await init([], {}, ['init', '--yes', '--check', 'make check', '--setup', 'make deps'])
		).toBe(0);
		expect(m.readConfig()).toMatchObject({ check: 'make check', setup: 'make deps' });
	});

	it('takes the install command of the lockfile under --yes', async () => {
		writeFileSync(join(m.root, 'package-lock.json'), '{}');
		expect(await init([], {}, ['init', '--yes', '--check', 'make check'])).toBe(0);
		expect(m.readConfig()).toMatchObject({ setup: 'npm ci' });
	});

	it.each([
		[{ 'uv.lock': '' }, 'uv sync'],
		[{ 'poetry.lock': '' }, 'poetry install'],
		[{ 'requirements.txt': '' }, 'pip install -r requirements.txt'],
		[{ 'package.json': '{"dependencies":{"left-pad":"1"}}' }, 'npm install'],
		[{ 'package-lock.json': '{}', 'uv.lock': '' }, 'npm ci && uv sync']
	])('takes the install the files %o name under --yes', async (files, setup) => {
		for (const [file, text] of Object.entries(files)) writeFileSync(join(m.root, file), text);
		expect(await init([], {}, ['init', '--yes', '--check', 'make check'])).toBe(0);
		expect(m.readConfig()).toMatchObject({ setup });
	});

	it('offers no editable install for a pyproject.toml', async () => {
		writeFileSync(join(m.root, 'pyproject.toml'), '[project]\ndependencies = ["requests"]\n');
		expect(await init([], {}, ['init', '--yes', '--check', 'make check'])).toBe(0);
		expect(m.readConfig()).not.toHaveProperty('setup');
	});

	it('asks for the setup command with the install of the lockfile as the default', async () => {
		writeFileSync(join(m.root, 'pnpm-lock.yaml'), '');
		expect(await init(['github', '', 'github', '', 'make check', '', '', ''])).toBe(0);
		expect(
			asked.some(
				(q) => q.includes('Command that sets up') && q.includes('[pnpm install --frozen-lockfile]')
			)
		).toBe(true);
		expect(m.readConfig()).toMatchObject({ setup: 'pnpm install --frozen-lockfile' });
	});

	it('takes the typecheck and lint scripts as the quick check under --yes', async () => {
		writeFileSync(
			join(m.root, 'package.json'),
			'{"scripts":{"typecheck":"tsc","lint":"eslint ."}}'
		);
		expect(await init([], {}, ['init', '--yes', '--check', 'make check'])).toBe(0);
		expect(m.readConfig()).toMatchObject({
			check: 'make check',
			quickCheck: 'npm run typecheck && npm run lint'
		});
	});

	it('puts the format script first in the quick check where a script checks the format', async () => {
		writeFileSync(
			join(m.root, 'package.json'),
			'{"scripts":{"format":"prettier --write .","format:check":"prettier --check .","typecheck":"tsc","lint":"eslint ."}}'
		);
		writeFileSync(join(m.root, 'pnpm-lock.yaml'), '');
		expect(await init([], {}, ['init', '--yes', '--check', 'make check'])).toBe(0);
		expect(m.readConfig()).toMatchObject({
			quickCheck: 'pnpm run format && pnpm run typecheck && pnpm run lint'
		});
	});

	it('asks for the quick check with the lint script as the default, and takes none', async () => {
		writeFileSync(join(m.root, 'package.json'), '{"scripts":{"lint":"eslint ."}}');
		expect(await init(['github', '', 'github', '', 'make check', 'none', '', ''])).toBe(0);
		expect(
			asked.some(
				(q) => q.includes('Fast command run before the check') && q.includes('[npm run lint]')
			)
		).toBe(true);
		expect(m.readConfig()).not.toHaveProperty('quickCheck');
	});

	it('writes the quick check the --quick-check flag names', async () => {
		expect(
			await init([], {}, ['init', '--yes', '--check', 'make check', '--quick-check', 'make lint'])
		).toBe(0);
		expect(m.readConfig()).toMatchObject({ quickCheck: 'make lint' });
	});

	it('writes no quick check where the repo has no typecheck or lint and none is given', async () => {
		writeFileSync(join(m.root, 'package.json'), '{"scripts":{"test":"vitest run"}}');
		expect(await init([], {}, ['init', '--yes', '--check', 'make check'])).toBe(0);
		expect(m.readConfig()).not.toHaveProperty('quickCheck');
	});

	it('writes no setup when the repo names none and none is given', async () => {
		expect(await init([], {}, ['init', '--yes', '--check', 'make check'])).toBe(0);
		expect(m.readConfig()).not.toHaveProperty('setup');
	});

	it('keeps a factory.json that is there, with every key it holds, and leaves no backup', async () => {
		const config = {
			tracker: { type: 'github' },
			codeHost: { type: 'github' },
			check: 'make check',
			allowedCommands: ['make check'],
			setup: 'npm ci',
			rules: 'RULES.md',
			workflows: { bug: { prompt: 'Reproduce it with a test first.' } },
			ports: { count: 1, env: ['PORT'] },
			signals: { go: 'build-me' }
		};
		writeFileSync(join(m.root, 'RULES.md'), 'be kind\n');
		m.writeConfig(config);
		const before = readFileSync(written(), 'utf8');
		const code = await init([], {}, ['init', '--yes']);
		expect(err.join('\n')).toBe('');
		expect(code).toBe(0);
		expect(readFileSync(written(), 'utf8')).toBe(before);
		expect(existsSync(`${written()}_backup`)).toBe(false);
		expect(out.join('\n')).toContain('factory.json is there already; keeping it');
	});

	it('reports a check that fails right now', async () => {
		await init(['github', '', 'github', '', 'false', '', ''], withSh());
		expect(out.join('\n')).not.toContain('can never fail');
		expect(out.join('\n')).toContain('fails right now, so every Ticket will stop');
	});

	it('says so and suggests a placeholder when no check command is detected', async () => {
		await init(['github', '', 'github', '', 'make check', '', '']);
		expect(out.join('\n')).toContain('no check command detected');
		expect(out.join('\n')).toContain('`make check`');
	});

	it('offers make check from a Makefile, naming where it came from', async () => {
		writeFileSync(join(m.root, 'Makefile'), 'check:\n\techo ok\n');
		await init(['github', '', 'github', '', '', '', '']);
		expect(out.join('\n')).toContain('detected `make check` from Makefile "check"');
		expect(asked.find((q) => q.includes('checks the work'))).toContain('[make check]');
		expect(m.readConfig()).toMatchObject({ check: 'make check' });
	});

	it('reads package.json scripts and picks the package manager from the lockfile', async () => {
		writeFileSync(join(m.root, 'package.json'), '{"scripts":{"test":"vitest"}}');
		writeFileSync(join(m.root, 'pnpm-lock.yaml'), '');
		await init(['github', '', 'github', '', '', '', '', '']);
		expect(out.join('\n')).toContain('detected `pnpm test` from package.json "test"');
		expect(m.readConfig()).toMatchObject({ check: 'pnpm test' });
	});

	it('lists several matches numbered, and takes a number', async () => {
		writeFileSync(join(m.root, 'Makefile'), 'test:\n\techo ok\n');
		writeFileSync(join(m.root, 'go.mod'), 'module x\n');
		await init(['github', '', 'github', '', '2', '', '']);
		expect(out.join('\n')).toContain('1. make test  (from Makefile "test")');
		expect(out.join('\n')).toContain('2. go test ./...  (from go.mod)');
		expect(m.readConfig()).toMatchObject({ check: 'go test ./...' });
	});

	it('refuses a list of numbers as the check command, and lists the choices indented', async () => {
		writeFileSync(join(m.root, 'Makefile'), 'test:\n\techo ok\n');
		writeFileSync(join(m.root, 'go.mod'), 'module x\n');
		await init(['github', '', 'github', '', '1,2', '2', '', '']);
		expect(out.join('\n')).toContain('pick one number');
		expect(out).toContain('  1. make test  (from Makefile "test")');
		expect(m.readConfig()).toMatchObject({ check: 'go test ./...' });
	});

	it('refuses a list of numbers as the check command when none is detected', async () => {
		await init(['github', '', 'github', '', '1,2', 'make check', '', '']);
		expect(out.join('\n')).toContain('the check is a single command');
		expect(m.readConfig()).toMatchObject({ check: 'make check' });
	});

	it('writes nothing when the input ends before the check command is given', async () => {
		expect(await init(['github', '', 'github', ''])).toBe(2);
		expect(err.join('\n')).toContain('the input ended before this was answered');
		expect(existsSync(written())).toBe(false);
	});

	it('asks again for a Tracker it does not know, and a repo that is not owner/name', async () => {
		await init(['svn', 'github', 'nope', 'acme/widgets', 'github', '', 'make check', '', '']);
		expect(out.join('\n')).toContain('  choose github, azure-devops or module');
		expect(out.join('\n')).toContain('  must be owner/name');
		expect(m.readConfig()).toMatchObject({ tracker: { repo: 'acme/widgets' } });
	});

	it('takes none for an empty list of commands the agent may run', async () => {
		await init(['github', '', 'github', '', 'make check', 'none', '']);
		expect(m.readConfig()).toMatchObject({ allowedCommands: [] });
	});

	it('offers detected test and lint commands besides the check command, and says what stays denied', async () => {
		writeFileSync(join(m.root, 'package.json'), '{"scripts":{"check":"x","test":"x","lint":"x"}}');
		await init(['github', '', 'github', '', '', '', '', '']);
		expect(asked.find((q) => q.includes('Commands the Coding agent may run'))).toContain(
			'[npm run check, npm test, npm run lint]'
		);
		expect(m.readConfig()).toMatchObject({
			allowedCommands: ['npm run check', 'npm test', 'npm run lint']
		});
		expect(out.join('\n')).toContain('Examples: `make lint *`, `npm test`');
		expect(out.join('\n')).toContain('Commit, push, network and `gh` stay denied');
	});

	it('offers the check command as the command the agent may run', async () => {
		await init(['github', '', 'github', '', 'make check', '', '']);
		expect(m.readConfig()).toMatchObject({ allowedCommands: ['make check'] });
	});
});

describe('nightjar init on Azure DevOps', () => {
	const answers = [
		'azure-devops',
		'contoso',
		'Fabrikam',
		'',
		'User Story',
		'azure-devops',
		'',
		'',
		'fabrikam-app',
		'make check',
		'',
		''
	];

	it('asks for the organization, project and work item types and the repo, and takes the Tracker for the default', async () => {
		const code = await init(answers);
		expect(err).toEqual([]);
		expect(code).toBe(0);
		expect(m.readConfig()).toMatchObject({
			tracker: {
				type: 'azure-devops',
				organization: 'contoso',
				project: 'Fabrikam',
				featureType: 'Feature',
				ticketType: 'User Story'
			},
			codeHost: {
				type: 'azure-devops',
				organization: 'contoso',
				project: 'Fabrikam',
				repo: 'fabrikam-app'
			}
		});
	});

	it('says tags appear on first use, and creates no label', async () => {
		await init(answers);
		expect(out).toContain(
			'nightjar: Azure DevOps shows Signals as tags, which appear on first use: there is nothing to create.'
		);
		// the gh login origin points to is read before the first question; nothing is made there
		expect(github.calls.filter((c) => c.method !== 'GET')).toEqual([]);
		expect(out).toContain(
			'  ok    Tracker: Azure DevOps as ann@contoso.com on contoso/Fabrikam, Azure Repos contoso/Fabrikam/fabrikam-app'
		);
	});

	it('leaves ticketType out when it is not given', async () => {
		await init(answers.map((a) => (a === 'User Story' ? '' : a)));
		expect(m.readConfig()).toMatchObject({ tracker: { featureType: 'Feature' } });
		expect(JSON.stringify(m.readConfig())).not.toContain('ticketType');
	});

	it('checks the logins of the pair the answers choose before it writes', async () => {
		expect(await init(answers, { FAKE_AZ_SIGNED_OUT: '1' })).toBe(2);
		expect(err.join('\n')).toMatch(/FAIL {2}Tracker: .*az login/);
		expect(err.at(-1)).toContain('nothing was written');
		expect(out.join('\n')).not.toContain('this is what init will do');
		expect(existsSync(written())).toBe(false);
	});
});

describe('nightjar init with a module', () => {
	it('asks for the module path, and leaves the Signals to it', async () => {
		writeTrackerModule();
		await init(['module', './tracker.mjs', 'github', '', 'make check', '', '']);
		expect(m.readConfig()).toMatchObject({ tracker: { type: 'module', path: './tracker.mjs' } });
		expect(out).toContain(
			'nightjar: ./tracker.mjs shows Signals its own way: Nightjar creates nothing for it.'
		);
	});
});

describe('nightjar init explains each prompt', () => {
	// the interview, then each later prompt with the line printed just before it
	const promptsOnly = () => {
		const end = transcript.findIndex((line) => line.includes('this is what init will do'));
		const later = transcript.flatMap((line, i) =>
			i > end && asked.some((q) => line.startsWith(q)) ? [transcript[i - 1] ?? '', line] : []
		);
		return [...transcript.slice(0, end), ...later];
	};

	it('prints help before every prompt on GitHub, and shows longer help on ?', async () => {
		await init(['github', '', 'github', '', '?', 'make check', '?', '', '', 'n']);
		expect(promptsOnly().join('\n')).toMatchSnapshot();
	});

	it('prints help before every prompt on Azure DevOps', async () => {
		await init([
			'azure-devops',
			'contoso',
			'Fabrikam',
			'',
			'User Story',
			'azure-devops',
			'',
			'',
			'fabrikam-app',
			'make check',
			'',
			''
		]);
		expect(promptsOnly().join('\n')).toMatchSnapshot();
	});

	it('prints help before the module path prompt', async () => {
		writeTrackerModule();
		await init(['module', './tracker.mjs', 'github', '', 'make check', '', 'y', 'n']);
		expect(promptsOnly().join('\n')).toMatchSnapshot();
	});

	it('takes ? as a request for help, not as an answer', async () => {
		await init(['github', '', 'github', '', '?', 'make check', '', '']);
		expect(m.readConfig()).toMatchObject({ check: 'make check' });
		expect(out.join('\n')).toContain('No deploys and no network');
	});
});

describe('nightjar init shows what it will do, and asks before it writes', () => {
	const summary = () => {
		const start = transcript.findIndex((line) => line.includes('this is what init will do'));
		const end = transcript.findIndex((line) => line.startsWith('Write factory.json and go on'));
		return transcript.slice(start, end + 1).join('\n');
	};

	it('shows the factory.json, the Signal labels and the logins before it writes', async () => {
		await init(['github', 'acme/widgets', 'github', '', 'make check', '', '']);
		const shown = summary();
		expect(shown).toContain('  write factory.json:');
		expect(shown).toContain('    \t"check": "make check",');
		expect(shown).toContain('    \t\t"repo": "acme/widgets"');
		expect(shown).toContain(
			'  create the Signal labels on acme/widgets: factory-go, ready-for-agent, agent-working, needs-info, ready-for-human, factory-explore, and the Nightjar mark label nightjar'
		);
		expect(shown).toContain('    GitHub CLI for the Tracker, on acme/widgets');
		expect(shown).toContain('    GitHub CLI for the Code host, on o/r');
		expect(shown).toContain('    claude, signed in to your Claude plan');
		expect(shown).toContain('  Any answer can be edited later in factory.json.');
		expect(asked).toContain('Write factory.json and go on, y or n [y]: ');
		expect(transcript.indexOf('nightjar: wrote factory.json')).toBeGreaterThan(
			transcript.findIndex((line) => line.startsWith('Write factory.json and go on'))
		);
	});

	it('says Azure DevOps needs no labels, and names the projects and the API key', async () => {
		await init(
			[
				'azure-devops',
				'contoso',
				'Fabrikam',
				'',
				'',
				'azure-devops',
				'',
				'',
				'fabrikam-app',
				'make check',
				'',
				'y'
			],
			{ ANTHROPIC_API_KEY: 'sk-x' },
			['init', '--use-api-key']
		);
		const shown = summary();
		expect(shown).toContain(
			'create no Signal labels or mark label: Azure DevOps shows Signals and the Nightjar mark as tags'
		);
		expect(shown).toContain('    Azure CLI for the Tracker, on contoso/Fabrikam');
		expect(shown).toContain('    Azure CLI for the Code host, on contoso/Fabrikam/fabrikam-app');
		expect(shown).toContain('    claude, billing ANTHROPIC_API_KEY');
	});

	it('writes nothing and creates no label on no', async () => {
		expect(await init(['github', '', 'github', '', 'make check', '', 'n'])).toBe(1);
		expect(existsSync(written())).toBe(false);
		expect(github.calls.filter((c) => c.method !== 'GET')).toEqual([]);
		expect(out).toContain('nightjar: wrote nothing; run `nightjar init` again to start over');
		expect(out.join('\n')).not.toContain('Tracker: gh as');
	});

	it('asks again for an answer that is neither yes nor no', async () => {
		expect(await init(['github', '', 'github', '', 'make check', '', 'maybe', 'yes'])).toBe(0);
		expect(out).toContain('  answer y or n');
		expect(existsSync(written())).toBe(true);
	});

	it('writes nothing when the input ends at the confirmation', async () => {
		expect(await init(['github', '', 'github', '', 'make check', ''])).toBe(2);
		expect(existsSync(written())).toBe(false);
	});
});

// the recap as it is read where nothing draws bold
const markdownRecap = (go = 'factory-go') => recap({ go, bold: (words) => `**${words}**` });

describe('nightjar init ends with the recap', () => {
	const answers = ['github', '', 'github', '', 'make check', '', ''];

	it.each([
		['after piped answers', answers, ['init']],
		['under --yes', [], ['init', '--yes', '--check', 'make check']]
	])('prints it last, %s, and offers nothing more', async (_how, given, argv) => {
		expect(await init(given, {}, argv)).toBe(0);
		expect(out.at(-1)).toBe(markdownRecap());
		expect(asked.filter((q) => q.includes('nightjar doctor'))).toEqual([]);
		expect(out.join('\n')).not.toContain('would build #1');
		expect(out.join('\n')).not.toContain('Your draft pull request');
		// off a terminal, .gitignore is left to the person
		expect(existsSync(join(m.root, '.gitignore'))).toBe(false);
		expect(out).toContain(
			'nightjar: add `.factory/` to .gitignore: Nightjar keeps its status and logs there'
		);
	});

	it('offers nightjar app just before it on a GitHub repo with no Nightjar App', async () => {
		expect(await init(answers)).toBe(0);
		expect(out.indexOf(`nightjar: ${APP_OFFER}`)).toBe(out.length - 2);
		expect(out.at(-1)).toBe(markdownRecap());
	});

	it('prints it over a factory.json that is there, with the name that file gives the Go', async () => {
		m.writeConfig({
			tracker: { type: 'github' },
			codeHost: { type: 'github' },
			check: 'make check',
			allowedCommands: [],
			signals: { go: 'build-me' }
		});
		expect(await init([])).toBe(0);
		expect(out.at(-1)).toBe(markdownRecap('build-me'));
		expect(existsSync(join(m.root, '.gitignore'))).toBe(false);
	});

	it('prints none when something is left to fix', async () => {
		github.refuseLabels();
		expect(await init(answers)).toBe(2);
		expect(out.join('\n')).not.toContain('From here on');
	});

	it('names the optional settings once, in one line, with the factory.json Article link and the review.model recommendation', async () => {
		expect(await init(answers)).toBe(0);
		const lines = out.filter((l) => l.includes('optional settings'));
		expect(lines).toEqual([
			'nightjar: optional settings, left out by init: ports, trusted, rules, model, review and workflows; see https://github.com/nonameolsson/nightjar/blob/main/docs/articles/configure.md#every-key. Set review.model to a stronger model than model: https://github.com/nonameolsson/nightjar/blob/main/docs/articles/configure.md#review'
		]);
		// the recommendation is only named: init writes no review block
		expect(JSON.parse(readFileSync(written(), 'utf8'))).not.toHaveProperty('review');
	});

	it('names no optional settings when it keeps a factory.json', async () => {
		m.writeConfig({
			tracker: { type: 'github' },
			codeHost: { type: 'github' },
			check: 'make check',
			allowedCommands: []
		});
		expect(await init([])).toBe(0);
		expect(out.join('\n')).not.toContain('optional settings');
	});
});

describe('nightjar init in a repo that has a factory.json', () => {
	const config = {
		tracker: { type: 'github' },
		codeHost: { type: 'github' },
		check: 'make check',
		allowedCommands: []
	};

	it('asks nothing and keeps the file, creating the labels and checking the logins', async () => {
		m.writeConfig(config);
		const before = readFileSync(written(), 'utf8');
		expect(await init([])).toBe(0);
		expect(asked).toEqual([]);
		expect(readFileSync(written(), 'utf8')).toBe(before);
		expect(github.repoLabelNames()).toContain('factory-go');
		expect(out).toContain('  ok    Tracker: gh as ann on o/r');
	});

	it('runs no check: the check of a kept file was reported when it was written', async () => {
		m.writeConfig(config);
		expect(await init([])).toBe(0);
		expect(out.join('\n')).not.toContain('running the check');
	});

	it('refuses a factory.json that is wrong, naming the field', async () => {
		m.writeConfig({ ...config, check: '' });
		expect(await init([])).toBe(2);
		expect(err.join('\n')).toContain('factory.json: check: name the command that checks the work');
	});
});

describe('nightjar init arguments', () => {
	it('takes only its own flags', async () => {
		expect(await init([], {}, ['init', 'now'])).toBe(2);
		expect(err.join('\n')).toContain('unknown argument now');
		expect(err.join('\n')).toContain('usage: nightjar init [--yes]');
	});

	it('refuses a value flag with no value', async () => {
		expect(await init([], {}, ['init', '--yes', '--check'])).toBe(2);
		expect(err.join('\n')).toContain('--check needs a value');
	});
});

describe('nightjar init with --yes and flags', () => {
	it('writes a valid factory.json from --yes and --check, asking nothing', async () => {
		expect(await init([], {}, ['init', '--yes', '--check', 'make check'])).toBe(0);
		expect(asked).toEqual([]);
		expect(m.readConfig()).toEqual({
			$schema: 'https://unpkg.com/@nonameolsson/nightjar/schema/factory.schema.json',
			nightjar: RUNNING,
			tracker: { type: 'github' },
			codeHost: { type: 'github' },
			check: 'make check',
			allowedCommands: ['make check']
		});
		expect(loadConfig(m.root).check).toBe('make check');
		expect(out).toContain('nightjar: wrote factory.json');
	});

	it('takes the detected check command under --yes', async () => {
		writeFileSync(join(m.root, 'Makefile'), 'test:\n\techo ok\n');
		writeFileSync(join(m.root, 'go.mod'), 'module x\n');
		expect(await init([], {}, ['init', '-y'])).toBe(0);
		expect(asked).toEqual([]);
		expect(out).toContain(
			'nightjar: detected several check commands; taking the first, `make test`'
		);
		expect(m.readConfig()).toMatchObject({ check: 'make test' });
	});

	it('refuses, naming the flag, when a required value has no default', async () => {
		expect(await init([], {}, ['init', '--yes'])).toBe(2);
		expect(err.join('\n')).toContain(
			'--yes found no default for: Command that checks the work, run after each Ticket; pass --check'
		);
		expect(existsSync(written())).toBe(false);
	});

	it('sets the Tracker and Code host from their flags', async () => {
		const code = await init([], {}, [
			'init',
			'--yes',
			'--check',
			'make check',
			'--tracker',
			'azure-devops',
			'--tracker-organization',
			'contoso',
			'--tracker-project',
			'Fabrikam',
			'--tracker-ticket-type',
			'User Story',
			'--code-host',
			'azure-devops',
			'--code-host-repo',
			'fabrikam-app',
			'--allowed-commands',
			'make check, make lint *'
		]);
		expect(err).toEqual([]);
		expect(code).toBe(0);
		expect(asked).toEqual([]);
		expect(m.readConfig()).toMatchObject({
			tracker: {
				type: 'azure-devops',
				organization: 'contoso',
				project: 'Fabrikam',
				featureType: 'Feature',
				ticketType: 'User Story'
			},
			codeHost: {
				type: 'azure-devops',
				organization: 'contoso',
				project: 'Fabrikam',
				repo: 'fabrikam-app'
			},
			allowedCommands: ['make check', 'make lint *']
		});
	});

	it('refuses the Azure Repos repo under --yes when no flag names it', async () => {
		const argv = ['init', '--yes', '--check', 'make check', '--tracker', 'azure-devops'];
		const where = ['--tracker-organization', 'contoso', '--tracker-project', 'F'];
		expect(await init([], {}, [...argv, ...where])).toBe(2);
		expect(err.join('\n')).toContain('pass --code-host-repo');
		expect(existsSync(written())).toBe(false);
	});

	it('refuses a flag whose value the schema does not take', async () => {
		const argv = ['init', '--yes', '--tracker-repo', 'nope', '--check', 'make check'];
		expect(await init([], {}, argv)).toBe(2);
		expect(err.join('\n')).toContain('--tracker-repo nope: must be owner/name');
		expect(existsSync(written())).toBe(false);
	});

	it('asks only what no flag answers, when --yes is not given', async () => {
		github = new FakeGitHub('acme/widgets', 'ann');
		const argv = ['init', '--tracker', 'github', '--code-host', 'github', '--check', 'make check'];
		expect(await init(['', '', ''], {}, [...argv, '--tracker-repo', 'acme/widgets'])).toBe(0);
		// piped answers are no terminal, so nothing is guessed
		expect(asked).toEqual([
			'GitHub repo the branch is pushed to, owner/name [o/r]: ',
			'Commands the Coding agent may run, separated by commas, or none (? for more) [make check]: ',
			'Write factory.json and go on, y or n [y]: '
		]);
		expect(m.readConfig()).toMatchObject({
			tracker: { repo: 'acme/widgets' },
			check: 'make check'
		});
	});
});

describe('nightjar init --dry-run', () => {
	const OPENING =
		'nightjar: dry run, so nothing is written or created; this is what init would do:';
	const expectNothingMade = () => {
		expect(asked).toEqual([]);
		expect(existsSync(written())).toBe(false);
		expect(existsSync(join(m.root, '.gitignore'))).toBe(false);
		expect(github.calls.filter((c) => c.method !== 'GET')).toEqual([]);
		expect(out.join('\n')).not.toContain('running the check');
		expect(out.join('\n')).not.toContain('From here on');
	};

	it('prints the summary and the preview, asks nothing and writes nothing', async () => {
		writeFileSync(join(m.root, 'Makefile'), 'check:\n\techo ok\n');
		expect(await init([], {}, ['init', '--dry-run'])).toBe(0);
		expect(err).toEqual([]);
		// the agent file's section follows the summary
		const section = out.indexOf(
			'nightjar: would create AGENTS.md with a Nightjar section, as follows:'
		);
		expect(section).toBeGreaterThan(-1);
		expect(out.at(section + 1)).toMatch(BEGIN_MARKER_SHOWN);
		expect(out.at(-1)).toBe('  <!-- nightjar:end -->');
		expect(out.slice(0, section)).toEqual([
			'nightjar: detected `make check` from Makefile "check"',
			OPENING,
			'  GitHub Issues + GitHub, repo o/r',
			'  check: make check',
			'  commands the Coding agent may run: make check',
			'  write:',
			'    factory.json:',
			'      {',
			'      \t"$schema": "https://unpkg.com/@nonameolsson/nightjar/schema/factory.schema.json",',
			`      \t"nightjar": "${RUNNING}",`,
			'      \t"tracker": {',
			'      \t\t"type": "github"',
			'      \t},',
			'      \t"codeHost": {',
			'      \t\t"type": "github"',
			'      \t},',
			'      \t"check": "make check",',
			'      \t"allowedCommands": [',
			'      \t\t"make check"',
			'      \t]',
			'      }',
			'  create the Signal labels on o/r: factory-go, ready-for-agent, agent-working, needs-info, ready-for-human, factory-explore, and the Nightjar mark label nightjar',
			'  logins checked:',
			'    GitHub CLI for the Tracker, on o/r',
			'    GitHub CLI for the Code host, on o/r',
			'    claude, signed in to your Claude plan',
			'nightjar: add `.factory/` to .gitignore: Nightjar keeps its status and logs there'
		]);
		expectNothingMade();
	});

	it('shows the values its flags set, under --yes', async () => {
		const argv = [
			'init',
			'--dry-run',
			'--yes',
			'--check',
			'make verify',
			'--allowed-commands',
			'make verify, make lint *',
			'--tracker',
			'azure-devops',
			'--tracker-organization',
			'contoso',
			'--tracker-project',
			'Fabrikam',
			'--tracker-feature-type',
			'Epic',
			'--tracker-ticket-type',
			'Issue',
			'--code-host-repo',
			'fabrikam-app'
		];
		expect(await init([], {}, argv)).toBe(0);
		expect(err).toEqual([]);
		const shown = out.join('\n');
		expect(shown).toContain(
			'  Azure DevOps Boards + Azure Repos, repo contoso/Fabrikam/fabrikam-app'
		);
		expect(shown).toContain('  check: make verify');
		expect(shown).toContain('  commands the Coding agent may run: make verify, make lint *');
		expect(shown).toContain('"featureType": "Epic"');
		expect(shown).toContain('"ticketType": "Issue"');
		expect(shown).toContain('create no Signal labels');
		expect(shown).toContain('  logins checked:');
		expect(shown).not.toContain('<missing>');
		expectNothingMade();
	});

	it('names each value that has no default and no flag, and shows the rest', async () => {
		const argv = ['init', '--dry-run', '--tracker', 'azure-devops'];
		expect(await init([], {}, [...argv, '--tracker-organization', 'contoso'])).toBe(0);
		expect(err).toEqual([]);
		const shown = out.join('\n');
		expect(shown).toContain(
			'  Azure DevOps Boards + Azure Repos, repo contoso/<missing>/<missing>'
		);
		expect(shown).toContain('  check: <missing>');
		expect(shown).toContain('"featureType": "Feature"');
		expect(shown).toContain(
			'logins (only claude is checked until the Tracker and Code host lack no value):'
		);
		expect(out.filter((l) => l.includes('found no default for'))).toEqual([
			'nightjar: --yes found no default for: Project that holds the Features; pass --tracker-project',
			'nightjar: --yes found no default for: Git repo on Azure Repos, by name; pass --code-host-repo',
			'nightjar: --yes found no default for: Command that checks the work, run after each Ticket; pass --check'
		]);
		expect(out.at(-1)).toBe(
			'nightjar: `init --yes` would write nothing until each of these is given'
		);
		expectNothingMade();
	});

	it('goes on past a GitHub repo that origin does not name', async () => {
		spawnSync('git', ['remote', 'set-url', 'origin', 'https://example.com/o/app.git'], {
			cwd: m.root,
			env: m.env
		});
		expect(await init([], {}, ['init', '--dry-run', '--check', 'make check'])).toBe(0);
		expect(out).toContain('  GitHub Issues + GitHub, repo <missing>');
		expect(out.filter((l) => l.includes('pass --tracker-repo'))).toHaveLength(1);
		expect(out.filter((l) => l.includes('pass --code-host-repo'))).toHaveLength(1);
		expectNothingMade();
	});

	it('refuses a flag whose value the schema does not take, as --yes does', async () => {
		const argv = ['init', '--dry-run', '--tracker-repo', 'nope', '--check', 'make check'];
		expect(await init([], {}, argv)).toBe(2);
		expect(err.join('\n')).toContain('--tracker-repo nope: must be owner/name');
		expectNothingMade();
	});

	it('exits 2 and lists the failures of the machine check', async () => {
		github.signOut();
		const env = { FAKE_CLAUDE_SIGNED_OUT: '1' };
		expect(await init([], env, ['init', '--dry-run'])).toBe(2);
		expect(err.join('\n')).toMatch(/FAIL {2}Tracker: .*run `gh auth login`/);
		expect(err.join('\n')).toMatch(/FAIL {2}claude: .*not signed in/);
		expect(err.at(-1)).toContain('3 problems above, and nothing was written');
		expect(out.join('\n')).not.toContain(OPENING);
		expectNothingMade();
	});

	it('shows a factory.json that is there, with its Signal names, and creates no label', async () => {
		m.writeConfig({
			tracker: { type: 'github' },
			codeHost: { type: 'github' },
			check: 'make check',
			allowedCommands: [],
			signals: { go: 'build-me' }
		});
		const before = readFileSync(written(), 'utf8');
		expect(await init([], {}, ['init', '--dry-run'])).toBe(0);
		expect(out).toContain('nightjar: factory.json is there already; init would keep it');
		expect(out).toContain('  commands the Coding agent may run: none');
		expect(out.join('\n')).toContain('create the Signal labels on o/r: build-me, ');
		expect(out).not.toContain('  write:');
		expect(out.join('\n')).not.toContain('From here on');
		expect(readFileSync(written(), 'utf8')).toBe(before);
		expect(github.repoLabelNames()).toEqual([]);
	});

	it('is listed in the usage, with --no-tour', async () => {
		expect(await init([], {}, ['init', 'now'])).toBe(2);
		expect(err.join('\n')).toContain('usage: nightjar init [--yes] [--dry-run] [--no-tour]');
	});
});

describe('nightjar init on a terminal', () => {
	type Picks = (string | string[] | boolean | null)[];
	const SUMMARY_QUESTION = 'Set up Nightjar like this?';
	// each prompt shown, with the answer it offered
	let offered: [string, unknown][];
	// each time the person was asked to add the Nightjar section: the question, the answer offered, and whether factory.json was written by then
	let sections: [string, unknown, boolean][];
	beforeEach(() => {
		offered = [];
		sections = [];
	});

	// the answer to "Add this section to AGENTS.md?", which is not one of the picks: most specs take the section
	let sectionAnswer: boolean | null;
	beforeEach(() => {
		sectionAnswer = true;
	});

	// each time the person was asked to update an older Nightjar section: the question, the answer offered, and how many lines had been printed by then; and the answer given
	let updates: [string, unknown, number][];
	let updateAnswer: boolean | null;
	beforeEach(() => {
		updates = [];
		updateAnswer = true;
	});

	// the tour's offer of the skills, which is not one of the picks: each time it was asked with the answer offered, and the answer given (most specs decline)
	let skillOffers: [string, unknown][];
	let skillsAnswer: boolean | null;
	beforeEach(() => {
		skillOffers = [];
		skillsAnswer = false;
	});

	// scripted picks; a pick is a value, or a list of values for a multi-select
	function withUi(picks: Picks): Prompter {
		const left = [...picks];
		const next = (message: string, initial: unknown) => {
			if (left.length === 0) throw new Error(`no pick left for: ${message}`);
			transcript.push(message);
			offered.push([message, initial]);
			return left.shift();
		};
		// a pick of the kind the prompt asks for, or the spec fails naming the prompt
		const wrong = (message: string, pick: unknown) =>
			new Error(`the pick for ${message} is the wrong kind: ${JSON.stringify(pick)}`);
		const nextText = (message: string, initial: unknown): string | null => {
			const pick = next(message, initial);
			if (typeof pick === 'string' || pick === null) return pick;
			throw wrong(message, pick);
		};
		return {
			// like a terminal, a refused answer is shown and asked again
			text: (message, fallback, accept) => {
				for (;;) {
					const got = nextText(message, fallback) || (fallback ?? '');
					const printed = out.length;
					const problem = accept(got);
					// a line printed while a prompt is drawn garbles it
					if (out.length !== printed) transcript.push('<printed during a prompt>');
					if (problem === null) return Promise.resolve(got);
					transcript.push(problem);
				}
			},
			select: (message, _choices, initial) => {
				const pick = nextText(message, initial);
				if (pick === null) throw wrong(message, pick);
				return Promise.resolve(pick);
			},
			multiselect: (message, choices, initial) => {
				transcript.push(`${message} [${choices.map((c) => c.value).join(' | ')}]`);
				offered.push([message, initial]);
				const pick = left.shift();
				if (!Array.isArray(pick)) throw wrong(message, pick);
				return Promise.resolve(pick);
			},
			confirm: (message, initial) => {
				if (message.startsWith('Copy the Nightjar skills')) {
					skillOffers.push([message, initial]);
					return Promise.resolve(skillsAnswer);
				}
				if (message.startsWith('Add this section to ')) {
					sections.push([message, initial, existsSync(written())]);
					return Promise.resolve(sectionAnswer);
				}
				if (message.startsWith('Update the Nightjar section in ')) {
					updates.push([message, initial, out.length]);
					return Promise.resolve(updateAnswer);
				}
				const pick = next(message, initial);
				if (typeof pick !== 'boolean' && pick !== null) throw wrong(message, pick);
				return Promise.resolve(pick);
			},
			note: (text) => void transcript.push(text)
		};
	}
	// the wait for the Go is stopped at once, as by Ctrl-C, unless `wait` waits its own way
	const tourUi = (
		picks: Picks,
		argv: string[] = ['init'],
		prompter = withUi(picks),
		ado = new FakeAzureDevOps('contoso', 'Fabrikam', 'ann@contoso.com'),
		wait: Partial<Pick<Host, 'stop' | 'tourPoll' | 'env'>> = {}
	) => {
		return runNightjar(argv, {
			os: { platform: 'linux', kernel: '' },
			cwd: m.root,
			env: m.env,
			gh: github.gh,
			request: ado.request,
			prompter,
			stop: AbortSignal.abort(),
			...wait
		});
	};
	// the setup alone, which stops before the tour's first Feature; that has specs of its own
	const initUi = (
		picks: Picks,
		argv: string[] = ['init'],
		prompter?: Prompter,
		ado?: FakeAzureDevOps
	) => tourUi(picks, [...argv, '--no-tour'], prompter, ado);

	const gitignore = () => join(m.root, '.gitignore');
	const makefile = (...targets: string[]) =>
		writeFileSync(join(m.root, 'Makefile'), targets.map((t) => `${t}:\n\techo ok\n`).join(''));
	const twoChecks = () => {
		makefile('test');
		writeFileSync(join(m.root, 'go.mod'), 'module x\n');
	};
	const summary = () => {
		const start = transcript.indexOf('nightjar: this is what init will do:');
		return transcript.slice(start, transcript.indexOf(SUMMARY_QUESTION) + 1);
	};
	const ansiRecap = () => recap({ go: 'factory-go', bold: (words) => `\x1b[1m${words}\x1b[22m` });
	const issuesOpened = () =>
		github.calls.filter((c) => c.method === 'POST' && c.path === 'repos/o/r/issues');
	// the Tracker and Code host questions on GitHub, taking the repo each offers
	const github4 = ['github', '', 'github', ''];

	it('asks one yes or no when the repo names one check, then writes and ends with the recap', async () => {
		makefile('check');
		expect(await initUi([true])).toBe(0);
		expect(err).toEqual([]);
		expect(offered).toEqual([[SUMMARY_QUESTION, true]]);
		expect(m.readConfig()).toEqual({
			$schema: 'https://unpkg.com/@nonameolsson/nightjar/schema/factory.schema.json',
			nightjar: RUNNING,
			tracker: { type: 'github' },
			codeHost: { type: 'github' },
			check: 'make check',
			allowedCommands: ['make check']
		});
		expect(readFileSync(gitignore(), 'utf8')).toBe('.factory/\n');
		expect(out).toContain('nightjar: added `.factory/` to .gitignore');
		expect(out.join('\n')).not.toContain('add `.factory/` to .gitignore: Nightjar');
		expect(github.repoLabelNames()).toContain('factory-go');
		expect(out).toContain('nightjar: running the check once on this checkout: make check');
		expect(out.at(-1)).toBe(ansiRecap());
		expect(out.join('\n')).not.toContain('Your draft pull request');
		const commits = spawnSync('git', ['rev-list', '--all', '--count'], {
			cwd: m.root,
			env: m.env,
			encoding: 'utf8'
		});
		expect(commits.stdout.trim()).toBe('0');
	});

	it('shows the Nightjar section and its file before it writes anything, and adds it on a yes', async () => {
		makefile('check');
		expect(await initUi([true])).toBe(0);
		// asked once, with factory.json not yet written
		expect(sections).toEqual([['Add this section to AGENTS.md?', true, false]]);
		const shown = out.indexOf(
			'nightjar: init would create AGENTS.md with a Nightjar section, as follows:'
		);
		expect(shown).toBeGreaterThan(-1);
		expect(out.at(shown + 1)).toMatch(BEGIN_MARKER_SHOWN);
		expect(out.at(shown + 2)).toBe('  ## Nightjar');
		expect(out).toContain('  <!-- nightjar:end -->');
		const written = readFileSync(join(m.root, 'AGENTS.md'), 'utf8');
		expect(written).toMatch(BEGIN_MARKER_LINE);
		expect(out).toContain(
			'nightjar: added a Nightjar section to AGENTS.md, on how to file work Nightjar can build'
		);
	});

	it('names the existing file it adds the section to', async () => {
		makefile('check');
		writeFileSync(join(m.root, 'CLAUDE.md'), '# Mine\n');
		expect(await initUi([true])).toBe(0);
		expect(sections.map(([question]) => question)).toEqual(['Add this section to CLAUDE.md?']);
		expect(out).toContain('nightjar: init would add a Nightjar section to CLAUDE.md, as follows:');
	});

	it('leaves the agent file alone on a no, and still sets up the rest', async () => {
		makefile('check');
		writeFileSync(join(m.root, 'AGENTS.md'), '# Mine\n');
		sectionAnswer = false;
		expect(await initUi([true])).toBe(0);
		expect(readFileSync(join(m.root, 'AGENTS.md'), 'utf8')).toBe('# Mine\n');
		expect(out).toContain('nightjar: left AGENTS.md as it is: no Nightjar section was added');
		expect(m.readConfig()).toMatchObject({ check: 'make check' });
		expect(readFileSync(gitignore(), 'utf8')).toBe('.factory/\n');
		expect(github.repoLabelNames()).toContain('factory-go');
		expect(out.at(-1)).toBe(ansiRecap());
	});

	describe('with a factory.json there already, and an untouched section an older release wrote', () => {
		const older = {
			tracker: { type: 'github' as const },
			signals: { ...DEFAULT_SIGNAL_NAMES, go: 'nj-go' }
		};
		const wrapped = (section: string) => `# Mine\n\n${section}\nMore of mine.\n`;
		const oldFile = wrapped(renderAgentSection(older, '0.0.1'));
		const agents = () => join(m.root, 'AGENTS.md');
		const diffShown =
			'nightjar: init would update the Nightjar section in AGENTS.md, untouched since release 0.0.1 wrote it, as follows:';
		beforeEach(() => {
			makefile('check');
			m.writeConfig({
				tracker: { type: 'github' },
				codeHost: { type: 'github' },
				check: 'make check',
				allowedCommands: ['make check']
			});
			writeFileSync(agents(), oldFile);
		});

		it('shows the diff, then asks, and updates the section on a yes', async () => {
			expect(await initUi([])).toBe(0);
			expect(updates.map(([q, initial]) => [q, initial])).toEqual([
				['Update the Nightjar section in AGENTS.md?', true]
			]);
			// the diff and its lines were printed before the question
			const shown = out.indexOf(diffShown);
			expect(shown).toBeGreaterThan(-1);
			const asked = updates[0]?.[2] ?? -1;
			expect(shown).toBeLessThan(asked);
			expect(out.slice(shown, asked).some((l) => /^ {2}- .*nj-go/.test(l))).toBe(true);
			expect(readFileSync(agents(), 'utf8')).toBe(
				wrapped(renderAgentSection({ ...older, signals: DEFAULT_SIGNAL_NAMES }))
			);
			expect(
				out.some((l) => l.startsWith('nightjar: updated the Nightjar section in AGENTS.md'))
			).toBe(true);
		});

		it('leaves the file as it is on a no', async () => {
			updateAnswer = false;
			expect(await initUi([])).toBe(0);
			expect(updates).toHaveLength(1);
			const shown = out.indexOf(diffShown);
			expect(shown).toBeGreaterThan(-1);
			expect(shown).toBeLessThan(updates[0]?.[2] ?? -1);
			expect(readFileSync(agents(), 'utf8')).toBe(oldFile);
			expect(out).toContain(
				'nightjar: left AGENTS.md as it is: the Nightjar section was not updated'
			);
			expect(out.join('\n')).not.toContain('nightjar: updated the Nightjar section');
		});
	});

	it('makes no agent file on a no where there is none', async () => {
		makefile('check');
		sectionAnswer = false;
		expect(await initUi([true])).toBe(0);
		expect(existsSync(join(m.root, 'AGENTS.md'))).toBe(false);
		expect(existsSync(join(m.root, 'CLAUDE.md'))).toBe(false);
	});

	it('writes nothing when the person cancels at the section', async () => {
		makefile('check');
		sectionAnswer = null;
		expect(await initUi([true])).toBe(2);
		expect(err).toContain('nightjar: cancelled at: Add this section to AGENTS.md?');
		expect(existsSync(written())).toBe(false);
		expect(existsSync(join(m.root, 'AGENTS.md'))).toBe(false);
		expect(existsSync(gitignore())).toBe(false);
	});

	it('does not ask about a file that holds Nightjar guidance already', async () => {
		makefile('check');
		const own = '# Mine\n\n## Nightjar\n\nFile work with nightjar create.\n';
		writeFileSync(join(m.root, 'AGENTS.md'), own);
		expect(await initUi([true])).toBe(0);
		expect(sections).toEqual([]);
		expect(readFileSync(join(m.root, 'AGENTS.md'), 'utf8')).toBe(own);
		expect(out).toContain(
			'nightjar: kept AGENTS.md: it has a Nightjar heading of its own, so no section was added'
		);
	});

	it('--yes takes the section with no prompt on a terminal', async () => {
		const argv = ['init', '--yes', '--check', 'make check', '--no-tour'];
		expect(await tourUi([], argv)).toBe(0);
		expect(sections).toEqual([]);
		expect(readFileSync(join(m.root, 'AGENTS.md'), 'utf8')).toMatch(BEGIN_MARKER_LINE);
	});

	describe('offering the Nightjar skills', () => {
		const skillFile = (name: string) => join(m.root, '.claude', 'skills', name, 'SKILL.md');
		const SKILLS_ASKED = [['Copy the Nightjar skills into .claude/skills?', true]];

		beforeEach(() => {
			github = new FakeGitHub('o/r', 'ann');
			makefile('check');
		});

		it('asks once in the tour, and on a yes installs the four skills as --skills does', async () => {
			skillsAnswer = true;
			expect(await tourUi([true, '', true])).toBe(0);
			expect(skillOffers).toEqual(SKILLS_ASKED);
			for (const name of [
				'nightjar-setup',
				'nightjar-feature',
				'nightjar-diagnose',
				'nightjar-today'
			])
				expect(readFileSync(skillFile(name), 'utf8')).toMatch(
					new RegExp(`^---\\nname: ${name}\\n`)
				);
			expect(out).toContain('nightjar: installed the skill nightjar-diagnose in .claude/skills');
			expect(out).toContain('nightjar: installed the skill nightjar-setup in .claude/skills');
			expect(out).toContain('nightjar: installed the skill nightjar-feature in .claude/skills');
			// the tour goes on to the first Feature
			expect(issuesOpened()).toHaveLength(2);
		});

		it('keeps a skill that is there already, and says so', async () => {
			skillsAnswer = true;
			const kept = skillFile('nightjar-feature');
			mkdirSync(join(m.root, '.claude', 'skills', 'nightjar-feature'), { recursive: true });
			writeFileSync(kept, 'mine');
			expect(await tourUi([true, '', true])).toBe(0);
			expect(readFileSync(kept, 'utf8')).toBe('mine');
			expect(out).toContain(
				'nightjar: kept the skill nightjar-feature: it is in .claude/skills already'
			);
			expect(existsSync(skillFile('nightjar-setup'))).toBe(true);
		});

		it('copies nothing on a no, and the tour goes on', async () => {
			skillsAnswer = false;
			expect(await tourUi([true, '', true])).toBe(0);
			expect(skillOffers).toEqual(SKILLS_ASKED);
			expect(existsSync(join(m.root, '.claude'))).toBe(false);
			expect(out.join('\n')).toContain('left .claude/skills as it is');
			expect(issuesOpened()).toHaveLength(2);
		});

		it('ends init at a cancel, naming the question', async () => {
			skillsAnswer = null;
			expect(await tourUi([true])).toBe(2);
			expect(err.join('\n')).toContain(
				'cancelled at: Copy the Nightjar skills into .claude/skills?'
			);
			expect(existsSync(join(m.root, '.claude'))).toBe(false);
		});

		it.each([
			['under --yes', ['init', '--yes', '--check', 'make check']],
			['under --no-tour', ['init', '--no-tour']],
			['under --dry-run', ['init', '--dry-run']]
		])('does not ask, %s', async (_how, argv) => {
			skillsAnswer = true;
			await tourUi([true], argv);
			expect(skillOffers).toEqual([]);
			expect(existsSync(join(m.root, '.claude'))).toBe(false);
		});

		const WOULD_OFFER =
			'nightjar: the tour would offer to copy the skills nightjar-setup, nightjar-feature, nightjar-diagnose and nightjar-today into .claude/skills, keeping one that is there already';

		it('names the skills it would offer under --dry-run at a terminal', async () => {
			expect(await tourUi([], ['init', '--dry-run'])).toBe(0);
			expect(out).toContain(WOULD_OFFER);
		});

		it.each([
			['with --yes', ['init', '--dry-run', '--yes']],
			['with --no-tour', ['init', '--dry-run', '--no-tour']]
		])('names no skills offer under --dry-run %s, which would not ask', async (_how, argv) => {
			expect(await tourUi([], argv)).toBe(0);
			expect(out).not.toContain(WOULD_OFFER);
		});

		it('does not ask piped answers, which copy nothing', async () => {
			expect(await init(['github', '', 'github', '', 'make check', '', ''], {}, ['init'])).toBe(0);
			expect(existsSync(join(m.root, '.claude'))).toBe(false);
		});

		it('does not ask where factory.json is there already', async () => {
			skillsAnswer = true;
			m.writeConfig({
				tracker: { type: 'github' },
				codeHost: { type: 'github' },
				check: 'make check',
				allowedCommands: []
			});
			expect(await tourUi([])).toBe(0);
			expect(skillOffers).toEqual([]);
			expect(existsSync(join(m.root, '.claude'))).toBe(false);
		});
	});

	it('shows one summary of the guesses and of what it will do, before it writes', async () => {
		makefile('check');
		writeFileSync(join(m.root, 'package.json'), '{"scripts":{"lint":"x"}}');
		await initUi([true]);
		expect(summary()).toEqual([
			'nightjar: this is what init will do:',
			'  GitHub Issues + GitHub, repo o/r',
			'  check: make check',
			'  quick check: npm run lint',
			'  commands the Coding agent may run: make check, npm run lint',
			'  write:',
			'    factory.json',
			'    .gitignore, adding the line .factory/',
			'  create the Signal labels on o/r: factory-go, ready-for-agent, agent-working, needs-info, ready-for-human, factory-explore, and the Nightjar mark label nightjar',
			'  logins checked:',
			'    GitHub CLI for the Tracker, on o/r',
			'    GitHub CLI for the Code host, on o/r',
			'    claude, signed in to your Claude plan',
			'No asks each question, with these as the defaults. Any answer can be edited later in factory.json.',
			SUMMARY_QUESTION
		]);
		expect(transcript.indexOf('nightjar: wrote factory.json')).toBeGreaterThan(
			transcript.indexOf(SUMMARY_QUESTION)
		);
	});

	it.each([
		['appends to one that lacks it', 'node_modules', 'node_modules\n.factory/\n'],
		['leaves one that has it', 'node_modules\n.factory/\n', null],
		['leaves one that has it from the root', '/.factory\n', null],
		['leaves one that has it at any depth', '**/.factory/\n', null],
		['leaves one that ignores what it holds', '.factory/*\n', null]
	])('.gitignore: %s', async (_what, before, after) => {
		makefile('check');
		writeFileSync(gitignore(), before);
		expect(await initUi([true])).toBe(0);
		expect(readFileSync(gitignore(), 'utf8')).toBe(after ?? before);
		expect(summary().some((l) => l.includes('.gitignore'))).toBe(after !== null);
	});

	it('takes the commands of --allowed-commands over its guess', async () => {
		makefile('check');
		expect(await initUi([true], ['init', '--allowed-commands', 'make lint *'])).toBe(0);
		expect(m.readConfig()).toMatchObject({ allowedCommands: ['make lint *'] });
	});

	it('asks which check when the repo names several, then the one yes or no', async () => {
		twoChecks();
		expect(await initUi(['go test ./...', true])).toBe(0);
		expect(offered.map(([q]) => q)).toEqual([
			'Command that checks the work, run after each Ticket',
			SUMMARY_QUESTION
		]);
		expect(m.readConfig()).toMatchObject({ check: 'go test ./...' });
	});

	it('asks for the check when the repo names none, then the one yes or no', async () => {
		expect(await initUi(['make verify', true])).toBe(0);
		expect(out.join('\n')).toContain('no check command detected');
		expect(offered.map(([q]) => q)).toEqual([
			'Command that checks the work, run after each Ticket (? for more)',
			SUMMARY_QUESTION
		]);
		expect(m.readConfig()).toMatchObject({ check: 'make verify' });
	});

	it('asks each question on no, offering the guesses, then asks again before it writes', async () => {
		makefile('check');
		const picks = [false, ...github4, '', ['make check'], '', true];
		expect(await initUi(picks)).toBe(0);
		expect(offered).toEqual([
			[SUMMARY_QUESTION, true],
			['Tracker', 'github'],
			['GitHub repo whose issues are the Features, owner/name', 'o/r'],
			['Code host', 'github'],
			['GitHub repo the branch is pushed to, owner/name', 'o/r'],
			['Command that checks the work, run after each Ticket (? for more)', 'make check'],
			['Commands the Coding agent may run', ['make check']],
			['Others, separated by commas (empty for none)', ''],
			[SUMMARY_QUESTION, true]
		]);
		expect(transcript).toContain(
			'No writes nothing. Any answer can be edited later in factory.json.'
		);
		expect(readFileSync(gitignore(), 'utf8')).toBe('.factory/\n');
	});

	it.each([
		['a picked check', ['go test ./...'], 'go test ./...', [['go test ./...']]],
		['a typed check', ['\0own', 'make verify'], 'make verify', [['\0own'], ['make verify']]]
	])('offers %s again after no, among several', async (_what, first, check, defaults) => {
		twoChecks();
		const again = first.map(() => '');
		again[0] = first[0] ?? '';
		const picks = [...first, false, ...github4, ...again, [check], '', true];
		expect(await initUi(picks)).toBe(0);
		const start = offered.findIndex(([q]) => q === 'Code host') + 2;
		expect(offered.slice(start, start + defaults.length).map(([, d]) => [d])).toEqual(defaults);
		expect(m.readConfig()).toMatchObject({ check });
	});

	it('offers a typed check again after no, when the repo names none', async () => {
		const picks = ['make verify', false, ...github4, '', ['make verify'], '', true];
		expect(await initUi(picks)).toBe(0);
		expect(offered).toContainEqual([
			'Command that checks the work, run after each Ticket (? for more)',
			'make verify'
		]);
		expect(m.readConfig()).toMatchObject({ check: 'make verify' });
	});

	it('writes nothing on no to what the questions came to', async () => {
		makefile('check');
		expect(await initUi([false, ...github4, '', ['make check'], '', false])).toBe(1);
		expect(existsSync(written())).toBe(false);
		expect(existsSync(gitignore())).toBe(false);
		expect(github.repoLabelNames()).toEqual([]);
		expect(out).toContain('nightjar: wrote nothing; run `nightjar init` again to start over');
		expect(out.join('\n')).not.toContain('From here on');
	});

	it('writes nothing when the person cancels at the summary', async () => {
		makefile('check');
		expect(await initUi([null])).toBe(2);
		expect(err.join('\n')).toContain(`cancelled at: ${SUMMARY_QUESTION}`);
		expect(existsSync(written())).toBe(false);
		expect(existsSync(gitignore())).toBe(false);
	});

	it('asks the questions at once when a flag names another pair', async () => {
		const argv = [
			'init',
			'--tracker',
			'azure-devops',
			'--tracker-organization',
			'contoso',
			'--tracker-project',
			'Fabrikam',
			'--code-host',
			'github',
			'--check',
			'make check'
		];
		expect(await initUi(['', '', '', ['make check'], '', true], argv)).toBe(0);
		expect(offered[0]?.[0]).toContain('Work item type that plays the Feature');
		expect(offered.filter(([q]) => q === SUMMARY_QUESTION)).toHaveLength(1);
		expect(summary()).toContain(
			'  Azure DevOps Boards + GitHub, Tracker on contoso/Fabrikam, repo o/r'
		);
		expect(readFileSync(gitignore(), 'utf8')).toBe('.factory/\n');
	});

	it('asks the questions at once when origin is not on GitHub', async () => {
		spawnSync('git', ['remote', 'set-url', 'origin', 'https://example.com/o/app.git'], {
			cwd: m.root,
			env: m.env
		});
		const picks = ['github', 'o/r', 'github', 'o/r', 'make check', ['make check'], '', true];
		expect(await initUi(picks)).toBe(0);
		expect(offered[0]?.[0]).toBe('Tracker');
		expect(summary()).toContain('  GitHub Issues + GitHub, repo o/r');
	});

	it('stops after the writes under --no-tour, with the recap', async () => {
		makefile('check');
		expect(await tourUi([true], ['init', '--no-tour'])).toBe(0);
		expect(offered).toEqual([[SUMMARY_QUESTION, true]]);
		expect(existsSync(written())).toBe(true);
		expect(readFileSync(gitignore(), 'utf8')).toBe('.factory/\n');
		expect(issuesOpened()).toEqual([]);
		expect(out.at(-1)).toBe(ansiRecap());
	});

	it('guesses nothing and leaves .gitignore alone under --yes', async () => {
		expect(await initUi([], ['init', '--yes', '--check', 'make check'])).toBe(0);
		expect(offered).toEqual([]);
		expect(existsSync(gitignore())).toBe(false);
		expect(out.at(-1)).toBe(markdownRecap());
	});

	it.each([
		['the .gitignore line the tour would write', ['init', '--dry-run'], true],
		['no .gitignore write under --yes, which makes none', ['init', '--dry-run', '--yes'], false]
	])('shows %s in a dry run, prompting for nothing', async (_what, argv, writes) => {
		twoChecks();
		expect(await initUi([], argv)).toBe(0);
		expect(offered).toEqual([]);
		expect(out).toContain(
			'nightjar: detected several check commands; taking the first, `make test`'
		);
		expect(out.includes('    .gitignore, adding the line .factory/')).toBe(writes);
		expect(out.some((l) => l.startsWith('nightjar: add `.factory/`'))).toBe(!writes);
		expect(existsSync(written())).toBe(false);
		expect(existsSync(gitignore())).toBe(false);
	});

	it('takes a picked check and the ticked allowed commands', async () => {
		twoChecks();
		const code = await initUi([
			'go test ./...',
			false,
			...github4,
			'go test ./...',
			['make test'],
			'make lint',
			true
		]);
		expect(code).toBe(0);
		expect(m.readConfig()).toMatchObject({
			check: 'go test ./...',
			allowedCommands: ['make test', 'make lint']
		});
		expect(transcript.join('\n')).toMatch(/Commands the Coding agent may run \[.*make test/);
	});

	it('refuses a list of numbers typed as my own check', async () => {
		twoChecks();
		expect(await initUi(['\0own', '1,2', 'make check', true])).toBe(0);
		expect(transcript.join('\n')).toContain('the check is a single command');
		expect(m.readConfig()).toMatchObject({ check: 'make check' });
	});

	it('shows the longer help for ?, and takes the answer after it', async () => {
		expect(await initUi(['?', 'make check', true])).toBe(0);
		expect(transcript.join('\n')).toContain('Keep it fast and deterministic');
		expect(m.readConfig()).toMatchObject({ check: 'make check' });
	});

	it('warns about a check that can never fail after the prompt, not inside it', async () => {
		expect(await initUi(['true', true])).toBe(0);
		expect(out.join('\n')).toContain('`true` can never fail');
		expect(transcript).not.toContain('<printed during a prompt>');
	});

	it('writes nothing when the person cancels a question', async () => {
		const prompter = { ...withUi([]), text: () => Promise.resolve(null) };
		expect(await initUi([], ['init'], prompter)).toBe(2);
		expect(err.join('\n')).toContain('cancelled');
		expect(existsSync(written())).toBe(false);
	});

	describe('with an Azure DevOps origin', () => {
		const FEATURE_QUESTION =
			'Work item type that plays the Feature, such as Feature, Epic or Product Backlog Item';
		const TICKET_QUESTION = 'Work item type of a Ticket, for `nightjar create`';
		let ado: FakeAzureDevOps;
		beforeEach(() => {
			ado = azureProject();
			setOrigin('https://dev.azure.com/contoso/Fabrikam/_git/fabrikam-app');
			makefile('check');
		});

		it('asks one yes or no, and writes a factory.json with ticketType', async () => {
			expect(await initUi([true], ['init'], undefined, ado)).toBe(0);
			expect(err).toEqual([]);
			expect(offered).toEqual([[SUMMARY_QUESTION, true]]);
			expect(summary()).toEqual([
				'nightjar: this is what init will do:',
				'  Azure DevOps Boards + Azure Repos, repo contoso/Fabrikam/fabrikam-app',
				'  check: make check',
				'  commands the Coding agent may run: make check',
				'  write:',
				'    factory.json',
				'    .gitignore, adding the line .factory/',
				'  create no Signal labels or mark label: Azure DevOps shows Signals and the Nightjar mark as tags on first use',
				'  logins checked:',
				'    Azure CLI for the Tracker, on contoso/Fabrikam',
				'    Azure CLI for the Code host, on contoso/Fabrikam/fabrikam-app',
				'    claude, signed in to your Claude plan',
				'No asks each question, with these as the defaults. Any answer can be edited later in factory.json.',
				SUMMARY_QUESTION
			]);
			expect(m.readConfig()).toEqual({
				$schema: 'https://unpkg.com/@nonameolsson/nightjar/schema/factory.schema.json',
				nightjar: RUNNING,
				...azurePair('Feature', 'User Story'),
				check: 'make check',
				allowedCommands: ['make check']
			});
		});

		it('asks for the two types of a custom process, then the one yes or no', async () => {
			ado.process = { custom: 'Contoso XML' };
			expect(await initUi(['Epic', 'Task', true], ['init'], undefined, ado)).toBe(0);
			expect(offered).toEqual([
				[FEATURE_QUESTION, 'Feature'],
				[TICKET_QUESTION, undefined],
				[SUMMARY_QUESTION, true]
			]);
			expect(out.join('\n')).toContain('the process of contoso/Fabrikam, Contoso XML, is not');
			expect(m.readConfig()).toMatchObject(azurePair('Epic', 'Task'));
		});

		it('takes no empty Ticket type where the process names none', async () => {
			ado.process = { custom: 'Contoso XML' };
			expect(await initUi(['', '', 'Task', true], ['init'], undefined, ado)).toBe(0);
			expect(transcript).toContain('name the work item type of a Ticket, such as User Story');
			expect(m.readConfig()).toMatchObject(azurePair('Feature', 'Task'));
		});

		it('asks each question on no, with the guesses as the defaults', async () => {
			ado.process = { system: 'Scrum' };
			const azure = ['azure-devops', '', ''];
			const picks = [false, ...azure, '', '', ...azure, '', '', ['make check'], '', true];
			expect(await initUi(picks, ['init'], undefined, ado)).toBe(0);
			expect(offered.slice(1, 10)).toEqual([
				['Tracker', 'azure-devops'],
				['Azure DevOps organization, as in dev.azure.com/<organization>', 'contoso'],
				['Project that holds the Features', 'Fabrikam'],
				[FEATURE_QUESTION, 'Feature'],
				[TICKET_QUESTION, 'Product Backlog Item'],
				['Code host', 'azure-devops'],
				['Azure DevOps organization, as in dev.azure.com/<organization>', 'contoso'],
				['Project that holds the repo', 'Fabrikam'],
				['Git repo on Azure Repos, by name', 'fabrikam-app']
			]);
			expect(m.readConfig()).toMatchObject(azurePair('Feature', 'Product Backlog Item'));
		});
	});

	describe('the tour makes the first Feature', () => {
		const SENTENCE_QUESTION = 'What should your first Feature do, in one sentence?';
		const MAKE_QUESTION = 'Make this Feature and its Ticket on the Tracker?';
		const NOTE = "Add a short 'Built with Nightjar' note to the README";
		const CREATE = 'Create a README with one line about this repo';
		const bodyOf = (sentence: string) =>
			`${sentence}\n\n## Acceptance criteria\n\n- [ ] ${sentence}\n- [ ] the check passes`;
		const tracked = () => new GitHubTracker('o/r', github.gh, DEFAULT_SIGNAL_NAMES);
		const doctor = (ado?: FakeAzureDevOps) =>
			runNightjar(['doctor', '1'], {
				os: { platform: 'linux', kernel: '' },
				cwd: m.root,
				env: m.env,
				gh: github.gh,
				...(ado === undefined ? {} : { request: ado.request })
			});
		// what is shown between the line that introduces the Feature and the question to make it
		const shown = () =>
			transcript.slice(
				transcript.indexOf('nightjar: this is your first Feature and its one Ticket:') + 1,
				transcript.indexOf(MAKE_QUESTION)
			);

		beforeEach(() => {
			// no issue yet, so the Feature is #1 and its Ticket #2
			github = new FakeGitHub('o/r', 'ann');
			makefile('check');
		});

		it.each([
			['the README note in a repo with a README', 'README.md', NOTE],
			['a README of any extension', 'readme.rst', NOTE],
			['a new README in a repo without one', null, CREATE]
		])('offers %s, and takes it with Enter', async (_what, readme, sentence) => {
			if (readme !== null) writeFileSync(join(m.root, readme), 'hello\n');
			expect(await tourUi([true, '', true])).toBe(0);
			expect(offered).toEqual([
				[SUMMARY_QUESTION, true],
				[SENTENCE_QUESTION, sentence],
				[MAKE_QUESTION, true]
			]);
			expect((await tracked().feature('1')).title).toBe(sentence);
		});

		it('makes a Feature with no Signal and its one Ticket ready, as shown, then the recap', async () => {
			const sentence = 'Say hello in the README';
			expect(await tourUi([true, sentence, true])).toBe(0);
			expect(err).toEqual([]);
			expect(shown()).toEqual([
				`  Feature: ${sentence}`,
				`    ${sentence}`,
				`  Ticket: ${sentence}`,
				`    ${sentence}`,
				'',
				'    ## Acceptance criteria',
				'',
				`    - [ ] ${sentence}`,
				'    - [ ] the check passes'
			]);
			expect(await tracked().feature('1')).toEqual({
				id: '1',
				title: sentence,
				body: sentence
			});
			expect((await tracked().standing('1')).signals).toEqual([]);
			const tickets = await tracked().tickets('1');
			expect(tickets).toMatchObject([
				{ id: '2', title: sentence, body: bodyOf(sentence), signals: ['ready'] }
			]);
			expect(out).toContain(`nightjar: made the Feature #1 ${sentence}`);
			expect(out).toContain(`nightjar: made Ticket 1 as #2 ${sentence}, ready`);
			expect(out.at(-2)).toBe(ansiRecap());

			out.length = 0;
			expect(await doctor()).toBe(0);
			expect(out).toEqual([NAMES_NO_REPO, 'nightjar: #2: ok']);
		});

		it('creates nothing on no, and ends with the recap', async () => {
			expect(await tourUi([true, '', false])).toBe(0);
			expect(issuesOpened()).toEqual([]);
			expect(out).toContain('nightjar: made nothing on the Tracker');
			expect(out.at(-1)).toBe(ansiRecap());
		});

		it.each([
			['the sentence', [true, null], SENTENCE_QUESTION],
			['the yes or no', [true, '', null], MAKE_QUESTION]
		])('ends on a cancel at %s, keeping the setup', async (_what, picks, question) => {
			// a cancelled text prompt answers null, which the scripted one would read as Enter
			const scripted = withUi(picks);
			const prompter: Prompter = {
				...scripted,
				text: (message, fallback, accept) =>
					picks[1] === null ? Promise.resolve(null) : scripted.text(message, fallback, accept)
			};
			expect(await tourUi(picks, ['init'], prompter)).toBe(2);
			expect(err.join('\n')).toContain(`cancelled at: ${question}`);
			expect(existsSync(written())).toBe(true);
			expect(issuesOpened()).toEqual([]);
		});

		it.each([
			['that opens a code block', '```'],
			['that reads as a Model line', 'Model: opus'],
			['too long for a title', 'a'.repeat(256)]
		])('asks again for a sentence %s', async (_what, refused) => {
			expect(await tourUi([true, refused, 'Say hello', true])).toBe(0);
			expect((await tracked().feature('1')).title).toBe('Say hello');
		});

		it('says what it made before a fault of the Tracker, and exits 1', async () => {
			const real = github.gh;
			const failing: GhRunner = (args) =>
				args.some((a) => a.endsWith('/sub_issues'))
					? Promise.resolve({
							ok: false,
							out: '',
							err: 'gh: Server Error (HTTP 500)',
							missing: false
						})
					: real(args);
			Object.assign(github, { gh: failing });
			expect(await tourUi([true, '', true])).toBe(1);
			expect(err.join('\n')).toContain('made before it: #1. Nothing was undone.');
			expect(err.join('\n')).toContain('nightjar create');
			expect(out.join('\n')).toContain('From here on');
		});

		it('says why a Tracker without a Ticket type makes none, and ends with the recap', async () => {
			const argv = [
				'init',
				'--tracker',
				'azure-devops',
				'--tracker-organization',
				'contoso',
				'--tracker-project',
				'Fabrikam',
				'--code-host',
				'github',
				'--check',
				'make check'
			];
			expect(await tourUi(['', '', '', ['make check'], '', true], argv)).toBe(0);
			expect(out.join('\n')).toContain(
				'nightjar: no first Feature made: factory.json: tracker.ticketType: name the work item type'
			);
			expect(offered.map(([q]) => q)).not.toContain(SENTENCE_QUESTION);
			expect(out.at(-1)).toBe(ansiRecap());
		});

		it('makes a Feature and a child Ticket with the ready tag on Azure DevOps', async () => {
			const ado = azureProject();
			setOrigin('https://dev.azure.com/contoso/Fabrikam/_git/fabrikam-app');
			expect(await tourUi([true, '', true], ['init'], undefined, ado)).toBe(0);
			expect(err).toEqual([]);
			const made = ado.asked.filter((c) => c.url.includes('/_apis/wit/workitems/$'));
			expect(made.map((c) => /workitems\/\$([^?]+)/.exec(c.url)?.[1])).toEqual([
				'Feature',
				'User%20Story'
			]);
			const api = new AzureDevOpsApi('contoso', ado.signIn(), ado.request);
			const settings = { project: 'Fabrikam', featureType: 'Feature', ticketType: 'User Story' };
			const boards = new AzureBoardsTracker(api, settings, DEFAULT_SIGNAL_NAMES);
			expect(await boards.tickets('1')).toMatchObject([
				{ id: '2', title: CREATE, body: bodyOf(CREATE), signals: ['ready'] }
			]);
			expect(ado.tagsOf(1)).toEqual([]);
			expect(ado.tagsOf(2)).toEqual(['ready-for-agent']);
			// the Nightjar App is GitHub's alone
			expect(out).not.toContain(`nightjar: ${APP_OFFER}`);

			out.length = 0;
			expect(await doctor(ado)).toBe(0);
			// Azure Repos of the same organization links a work item as #N
			expect(out).toEqual([NAMES_NO_REPO, 'nightjar: #2: ok']);
		});

		it.each([
			['under --yes', ['init', '--yes', '--check', 'make check']],
			['in a dry run', ['init', '--dry-run']]
		])('is not taken %s', async (_how, argv) => {
			expect(await tourUi([], argv)).toBe(0);
			expect(offered).toEqual([]);
			expect(issuesOpened()).toEqual([]);
		});

		it('is not taken over a factory.json that is there', async () => {
			m.writeConfig({
				tracker: { type: 'github' },
				codeHost: { type: 'github' },
				check: 'make check',
				allowedCommands: []
			});
			expect(await tourUi([])).toBe(0);
			expect(offered).toEqual([]);
			expect(out.at(-1)).toBe(ansiRecap());
		});
	});

	describe('the tour waits for the Go, then builds the first Feature', () => {
		const SENTENCE = 'Say hello in the README';
		const BRANCH = 'factory/1-say-hello-in-the-readme';
		const tracked = () => new GitHubTracker('o/r', github.gh, DEFAULT_SIGNAL_NAMES);
		let env: Record<string, string>;
		let origin: string;
		const git = (cwd: string, ...args: string[]) =>
			spawnSync('git', args, { cwd, env, encoding: 'utf8' }).stdout.trim();
		// the calls the person made on the Tracker between two polls, as against init's own
		let byPerson: Set<GhCall>;
		const asPerson = async (act: () => Promise<void>) => {
			const before = github.calls.length;
			await act();
			for (const call of github.calls.slice(before)) byPerson.add(call);
		};
		const initCalls = () => github.calls.filter((c) => !byPerson.has(c));
		const pullsOpened = () =>
			initCalls().filter((c) => c.method === 'POST' && c.path === 'repos/o/r/pulls');
		const assign = () => asPerson(() => tracked().assign('1', 'ann'));
		const giveGo = (id = '1') => asPerson(() => tracked().addSignal(id, 'go'));
		// each poll does what the person does by then, the first poll's at [0]
		const polls = (...steps: ((() => Promise<void>) | null)[]) => {
			let n = 0;
			const stop = new AbortController();
			return {
				count: () => n,
				stop,
				tourPoll: async () => {
					n += 1;
					const step = steps[n - 1];
					if (step === undefined) stop.abort();
					else if (step !== null) await step();
				}
			};
		};
		const tour = (wait: ReturnType<typeof polls>, extra: Record<string, string> = {}) =>
			tourUi([true, SENTENCE, true], ['init'], undefined, undefined, {
				env: { ...env, ...extra },
				tourPoll: wait.tourPoll,
				stop: wait.stop.signal
			});
		const goLine = 'nightjar: #1 is assigned and carries the Go: building it';
		const readyLine = 'nightjar: your Feature #1 is ready; add the Go and run `nightjar --once`';

		beforeEach(() => {
			github = new FakeGitHub('o/r', 'ann');
			byPerson = new Set();
			env = {
				...m.env,
				// the stand-ins first; the real PATH after them holds make, which the check runs
				PATH: `${m.env.PATH ?? ''}:${process.env.PATH ?? ''}`,
				GIT_AUTHOR_NAME: 'Test',
				GIT_AUTHOR_EMAIL: 'test@example.com',
				GIT_COMMITTER_NAME: 'Test',
				GIT_COMMITTER_EMAIL: 'test@example.com'
			};
			// a bare origin on a path that names github.com/o/r, so init guesses the repo and the build pushes there
			origin = join(m.base, 'github.com', 'o', 'r.git');
			mkdirSync(dirname(origin), { recursive: true });
			git(m.base, 'init', '-q', '--bare', '-b', 'main', origin);
			git(m.root, 'remote', 'set-url', 'origin', origin);
			makefile('check');
			writeFileSync(join(m.root, 'README.md'), 'hello\n');
			git(m.root, 'add', '.');
			git(m.root, 'commit', '-q', '-m', 'first');
			git(m.root, 'push', '-q', 'origin', 'main');
			git(m.root, 'remote', 'set-head', 'origin', 'main');
		});

		it('builds the Feature once it is assigned and carries the Go, and the recap opens with the draft pull request', async () => {
			const wait = polls(null, assign, giveGo);
			expect(await tour(wait)).toBe(0);
			expect(err).toEqual([]);
			expect(wait.count()).toBe(3);
			expect(out).toContain('nightjar: your first Feature: https://github.com/o/r/issues/1');
			expect(out).toContain(
				'nightjar: to build it, assign it to yourself and add `factory-go` on the Tracker'
			);
			expect(out).toContain('nightjar: the build takes a few minutes and bills your Claude plan');
			expect(out).toContain(
				'nightjar: it works in a worktree of its own, outside this checkout, which it leaves as it is'
			);
			expect(out.indexOf(goLine)).toBeGreaterThan(-1);
			const [opening] = (out.at(-1) ?? '').split('\n');
			expect(opening).toMatch(/^Your draft pull request: https:\/\/github\.com\/o\/r\/pull\/\d+$/);
			const pull = opening?.replace('Your draft pull request: ', '') ?? '';
			expect(out.at(-1)).toBe(
				recap({ go: 'factory-go', pullRequest: pull, bold: (w) => `\x1b[1m${w}\x1b[22m` })
			);

			// the build `nightjar 1` makes: its branch and commit, its pull request, its records
			expect(git(origin, 'log', '--format=%s', BRANCH)).toContain(`${SENTENCE} (#2)`);
			expect(pullsOpened()).toHaveLength(1);
			expect(out).toContain(`nightjar: #1: draft pull request ${pull}`);
			const factory = join(m.root, '.factory');
			const ledger = readFileSync(join(factory, 'runs.jsonl'), 'utf8');
			expect(ledger.trim().split('\n')).toHaveLength(2);
			const logbook = readFileSync(join(factory, 'logbook', '1.jsonl'), 'utf8')
				.trim()
				.split('\n')
				.map((l) => z.object({ kind: z.string() }).parse(JSON.parse(l)).kind);
			expect(logbook[0]).toBe('buildStarted');
			expect(logbook).toContain('pullOpened');
			const status = z
				.object({ doing: z.unknown(), recent: z.array(z.unknown()) })
				.parse(JSON.parse(readFileSync(join(factory, 'status.json'), 'utf8')));
			expect(status.doing).toEqual({ kind: 'off' });
			expect(status.recent).toMatchObject([
				{ kind: 'built', feature: '1', ticket: '2' },
				{ kind: 'pull', feature: '1', url: pull }
			]);
			// the checkout holds only what init wrote; the work is on the branch
			expect(git(m.root, 'status', '--porcelain')).toBe(
				'?? .gitignore\n?? AGENTS.md\n?? factory.json'
			);
		});

		it('never gives the Go or assigns the Feature itself', async () => {
			expect(await tour(polls(assign, giveGo))).toBe(0);
			// creating the Signal labels on the repo is no Go given to an issue
			const onIssues = initCalls().filter(
				(c) => c.method !== 'GET' && /^repos\/o\/r\/issues\/\d+\//.test(c.path)
			);
			expect(onIssues.length).toBeGreaterThan(0);
			const given = onIssues.filter(
				(c) => c.path.endsWith('/assignees') || JSON.stringify(c.fields).includes('factory-go')
			);
			expect(given).toEqual([]);
		});

		it('says once each that the Go lacks the assignment and that it is on the Ticket, and waits on', async () => {
			const wait = polls(() => giveGo('2'), null, giveGo, null, null);
			expect(await tour(wait)).toBe(0);
			expect(wait.count()).toBe(6);
			const onTicket =
				'nightjar: the Go is on the Ticket #2, not on the Feature; take it off #2 and add it to #1';
			const unassigned = 'nightjar: #1 carries the Go but is not assigned to you; assign it to you';
			expect(out.filter((l) => l === onTicket)).toHaveLength(1);
			expect(out.filter((l) => l === unassigned)).toHaveLength(1);
			expect(out.indexOf(onTicket)).toBeLessThan(out.indexOf(unassigned));
			expect(out).not.toContain(goLine);
			expect(out.at(-1)).toBe(readyLine);
		});

		it('ends on Ctrl-C with exit 0, naming the Feature and `nightjar --once`, and builds nothing', async () => {
			const wait = polls(assign);
			expect(await tour(wait)).toBe(0);
			expect(err).toEqual([]);
			expect(out.at(-2)).toBe(ansiRecap());
			expect(out.at(-1)).toBe(readyLine);
			expect(m.calls('claude')).not.toContain('--session-id');
			expect(git(origin, 'branch', '--list', BRANCH)).toBe('');
			expect(pullsOpened()).toEqual([]);
			expect((await tracked().standing('1')).signals).toEqual([]);
		});

		it('ends with the Next step of a Ticket handed back, and how to give the Go again', async () => {
			// `nightjar 1` exits 0 on a Feature that built nothing, and so does the tour
			expect(await tour(polls(assign, giveGo), { FAKE_CLAUDE_QUESTIONS: '1' })).toBe(0);
			expect((await tracked().standing('2')).signals).toContain('needsInfo');
			const said = github.said(2).at(-1) ?? '';
			// the mark that counts the question rounds is hidden on the Tracker, so the terminal leaves it out
			expect(said.startsWith(`${QUESTIONS_MARK}\n`)).toBe(true);
			const step = said.slice(QUESTIONS_MARK.length + 1, said.indexOf('\n\n---\n_Built by '));
			expect(step).toContain('**Answer 1 question about this Ticket**');
			const at = out.indexOf('nightjar: Nightjar handed back the Ticket #2, and said on it:');
			expect(at).toBeGreaterThan(out.indexOf(ansiRecap()));
			expect(out.slice(at + 1, -1)).toEqual(
				step.split('\n').map((line) => (line === '' ? '' : `  ${line}`))
			);
			expect(out.at(-1)).toBe(
				'nightjar: to build it again, give the Go again: on #1, remove `needs-info` and add `factory-go` (keep it assigned to you), then run `nightjar --once`'
			);
			expect(out.join('\n')).not.toContain('Your draft pull request');
		});
	});
});

// a project as the origins below name it, with its repo
function azureProject() {
	const ado = new FakeAzureDevOps('contoso', 'Fabrikam', 'ann@contoso.com');
	ado.repository('fabrikam-app');
	return ado;
}

const setOrigin = (url: string) =>
	spawnSync('git', ['remote', 'set-url', 'origin', url], { cwd: m.root, env: m.env });

const azurePair = (featureType: string, ticketType: string) => {
	const where = { type: 'azure-devops', organization: 'contoso', project: 'Fabrikam' };
	return {
		tracker: { ...where, featureType, ticketType },
		codeHost: { ...where, repo: 'fabrikam-app' }
	};
};

describe('nightjar init from an Azure DevOps origin', () => {
	let ado: FakeAzureDevOps;
	beforeEach(() => {
		ado = azureProject();
		setOrigin('https://dev.azure.com/contoso/Fabrikam/_git/fabrikam-app');
	});

	const yes = (...flags: string[]) =>
		runNightjar(['init', '--yes', '--check', 'make check', ...flags], {
			os: { platform: 'linux', kernel: '' },
			cwd: m.root,
			env: m.env,
			gh: github.gh,
			request: ado.request
		});
	const dryRun = () =>
		runNightjar(['init', '--dry-run', '--check', 'make check'], {
			os: { platform: 'linux', kernel: '' },
			cwd: m.root,
			env: m.env,
			gh: github.gh,
			request: ado.request
		});
	const processReads = () => ado.asked.filter((c) => c.url.includes('/_apis/projects/'));

	it.each([
		'https://dev.azure.com/contoso/Fabrikam/_git/fabrikam-app',
		'git@ssh.dev.azure.com:v3/contoso/Fabrikam/fabrikam-app',
		'contoso@vs-ssh.visualstudio.com:v3/contoso/Fabrikam/fabrikam-app',
		'https://contoso.visualstudio.com/Fabrikam/_git/fabrikam-app'
	])('takes the organization, project and repo from %s', async (url) => {
		setOrigin(url);
		expect(await yes()).toBe(0);
		expect(err).toEqual([]);
		expect(m.readConfig()).toMatchObject(azurePair('Feature', 'User Story'));
	});

	it.each<[string, FakeProcess, string, string]>([
		['Agile', { system: 'Agile' }, 'Feature', 'User Story'],
		['Scrum', { system: 'Scrum' }, 'Feature', 'Product Backlog Item'],
		['Basic', { system: 'Basic' }, 'Epic', 'Issue'],
		['CMMI', { system: 'CMMI' }, 'Feature', 'Requirement'],
		[
			'one that inherits from Scrum',
			{ inherited: 'Contoso Scrum', from: 'Scrum' },
			'Feature',
			'Product Backlog Item'
		]
	])('takes the types of the process: %s', async (_name, process, feature, ticket) => {
		ado.process = process;
		expect(await yes()).toBe(0);
		expect(m.readConfig()).toMatchObject(azurePair(feature, ticket));
	});

	it('names both types as missing under --yes on a custom process, and writes nothing', async () => {
		ado.process = { custom: 'Contoso XML' };
		expect(await yes()).toBe(2);
		expect(err.join('\n')).toContain('pass --tracker-feature-type');
		expect(err.join('\n')).toContain('pass --tracker-ticket-type');
		expect(existsSync(written())).toBe(false);
	});

	it('names only the type no flag gives on a custom process', async () => {
		ado.process = { custom: 'Contoso XML' };
		expect(await yes('--tracker-feature-type', 'Epic')).toBe(2);
		expect(err.join('\n')).not.toContain('pass --tracker-feature-type');
		expect(err.join('\n')).toContain('pass --tracker-ticket-type');
	});

	it('reads no process when flags name both types', async () => {
		ado.process = { custom: 'Contoso XML' };
		const types = ['--tracker-feature-type', 'Epic', '--tracker-ticket-type', 'Task'];
		expect(await yes(...types)).toBe(0);
		expect(m.readConfig()).toMatchObject(azurePair('Epic', 'Task'));
		expect(processReads()).toEqual([]);
	});

	it('says why a process cannot be read, and takes it as one that names no types', async () => {
		ado.failNext(/_apis\/projects\//, 403);
		expect(await yes()).toBe(2);
		expect(out.join('\n')).toContain('could not read the process of contoso/Fabrikam: ');
		expect(err.join('\n')).toContain('pass --tracker-ticket-type');
		expect(existsSync(written())).toBe(false);
	});

	it('lets field flags win over the guesses', async () => {
		ado.repository('other-app');
		const flags = ['--tracker-ticket-type', 'Bug', '--code-host-repo', 'other-app'];
		expect(await yes(...flags)).toBe(0);
		expect(m.readConfig()).toMatchObject({
			tracker: { featureType: 'Feature', ticketType: 'Bug' },
			codeHost: { repo: 'other-app' }
		});
	});

	it('refuses an empty Ticket type, which is always written here', async () => {
		expect(await yes('--tracker-ticket-type', '')).toBe(2);
		expect(err.join('\n')).toContain('name the work item type of a Ticket');
		expect(existsSync(written())).toBe(false);
	});

	it('keeps the mixed pair a flag names, with the other half from origin', async () => {
		expect(await yes('--code-host', 'github', '--code-host-repo', 'o/r')).toBe(0);
		expect(m.readConfig()).toMatchObject({
			tracker: { organization: 'contoso', project: 'Fabrikam', featureType: 'Feature' },
			codeHost: { type: 'github', repo: 'o/r' }
		});
		expect(JSON.stringify(m.readConfig())).not.toContain('ticketType');
		expect(processReads()).toEqual([]);
	});

	it('reads no process before the sign-in is checked', async () => {
		m.env.FAKE_AZ_SIGNED_OUT = '1';
		expect(await yes()).toBe(2);
		expect(err.join('\n')).toMatch(/FAIL {2}Tracker: .*az login/);
		expect(processReads()).toEqual([]);
	});

	it('shows the guesses in a dry run, and writes nothing', async () => {
		ado.process = { system: 'Basic' };
		expect(await dryRun()).toBe(0);
		const shown = out.join('\n');
		expect(shown).toContain(
			'  Azure DevOps Boards + Azure Repos, repo contoso/Fabrikam/fabrikam-app'
		);
		expect(shown).toContain('"featureType": "Epic"');
		expect(shown).toContain('"ticketType": "Issue"');
		expect(shown).not.toContain('<missing>');
		expect(existsSync(written())).toBe(false);
	});

	it('shows both types as missing in a dry run on a custom process', async () => {
		ado.process = { custom: 'Contoso XML' };
		expect(await dryRun()).toBe(0);
		const shown = out.join('\n');
		expect(shown).toContain('"featureType": "<missing>"');
		expect(shown).toContain('"ticketType": "<missing>"');
		expect(shown).toContain('pass --tracker-feature-type');
		expect(shown).toContain('pass --tracker-ticket-type');
	});

	it('guesses nothing from it for piped answers', async () => {
		expect(await init([])).toBe(2);
		expect(asked).toEqual(['Tracker: github, azure-devops, module [github]: ']);
		expect(processReads()).toEqual([]);
	});
});

describe('nightjar init adds a Nightjar section to the agent file', () => {
	const piped = ['github', '', 'github', '', 'make check', '', ''];
	const file = (name: string) => join(m.root, name);
	const read = (name: string) => readFileSync(file(name), 'utf8');
	const added = (name: string) => `nightjar: added a Nightjar section to ${name}`;
	const said = () =>
		out.filter((l) => l.startsWith('nightjar: ') && l.includes('Nightjar section'));

	it('creates AGENTS.md with the section where neither file is there', async () => {
		expect(await init(piped)).toBe(0);
		const section = read('AGENTS.md');
		expect(section).toMatch(new RegExp(`^${BEGIN_MARKER_LINE.source}\n## Nightjar\n`));
		expect(section).toContain('GitHub Issues');
		expect(section).toContain('`ready-for-agent`');
		expect(section).toContain('`factory-go`');
		expect(existsSync(file('CLAUDE.md'))).toBe(false);
		expect(said()).toEqual([`${added('AGENTS.md')}, on how to file work Nightjar can build`]);
	});

	it('appends to an existing CLAUDE.md, leaving its text as it is', async () => {
		writeFileSync(file('CLAUDE.md'), '# Mine\n\nUse tabs.\n');
		expect(await init(piped)).toBe(0);
		const text = read('CLAUDE.md');
		expect(text).toMatch(
			new RegExp(`^# Mine\n\nUse tabs.\n\n${BEGIN_MARKER_LINE.source}\n## Nightjar\n`)
		);
		expect(existsSync(file('AGENTS.md'))).toBe(false);
	});

	it('adds it to AGENTS.md alone when both files are there', async () => {
		writeFileSync(file('AGENTS.md'), '# Agents\n');
		writeFileSync(file('CLAUDE.md'), '# Claude\n');
		expect(await init(piped)).toBe(0);
		expect(read('AGENTS.md')).toMatch(BEGIN_MARKER_LINE);
		expect(read('AGENTS.md').startsWith('# Agents\n\n')).toBe(true);
		expect(read('CLAUDE.md')).toBe('# Claude\n');
	});

	it('adds it under --yes, which asks nothing', async () => {
		expect(await init([], {}, ['init', '--yes', '--check', 'make check'])).toBe(0);
		expect(asked).toEqual([]);
		expect(read('AGENTS.md')).toContain('<!-- nightjar:end -->');
	});

	it('adds nothing a second time, and says it is there', async () => {
		await init(piped);
		const once = read('AGENTS.md');
		// a lost factory.json is a new setup again; the marker keeps the file as it is
		rmSync(written());
		expect(await init(piped)).toBe(0);
		expect(read('AGENTS.md')).toBe(once);
		expect(out).toContain('nightjar: kept AGENTS.md: it holds the Nightjar section already');
	});

	it('leaves a file that has a Nightjar heading of its own, and says so', async () => {
		const own = '# Mine\n\n## Nightjar\n\nFile work with nightjar create.\n';
		writeFileSync(file('AGENTS.md'), own);
		expect(await init(piped)).toBe(0);
		expect(read('AGENTS.md')).toBe(own);
		expect(out).toContain(
			'nightjar: kept AGENTS.md: it has a Nightjar heading of its own, so no section was added'
		);
	});

	it('touches no agent file when factory.json is already there', async () => {
		m.writeConfig({
			tracker: { type: 'github' },
			codeHost: { type: 'github' },
			check: 'make check',
			allowedCommands: []
		});
		writeFileSync(file('CLAUDE.md'), '# Mine\n');
		expect(await init([])).toBe(0);
		expect(read('CLAUDE.md')).toBe('# Mine\n');
		expect(existsSync(file('AGENTS.md'))).toBe(false);
		expect(said()).toEqual([]);
	});

	describe('with a factory.json there already, and a section an older release wrote', () => {
		const settings = {
			tracker: { type: 'github' as const },
			signals: { ...DEFAULT_SIGNAL_NAMES, go: 'nj-go' }
		};
		const current = renderAgentSection({ ...settings, signals: DEFAULT_SIGNAL_NAMES });
		const wrapped = (section: string) => `# Mine\n\nUse tabs.\n\n${section}\nMore of mine.\n`;
		const oldFile = () => wrapped(renderAgentSection(settings, '0.0.1'));
		const configure = () =>
			m.writeConfig({
				tracker: { type: 'github' },
				codeHost: { type: 'github' },
				check: 'make check',
				allowedCommands: []
			});

		it('rewrites an untouched section to the current text, showing the diff first', async () => {
			configure();
			writeFileSync(file('AGENTS.md'), oldFile());
			expect(await init([])).toBe(0);
			expect(read('AGENTS.md')).toBe(wrapped(current));
			const shown = out.indexOf(
				'nightjar: init would update the Nightjar section in AGENTS.md, untouched since release 0.0.1 wrote it, as follows:'
			);
			expect(shown).toBeGreaterThan(-1);
			expect(out.filter((l) => /^ {2}[+-] /.test(l)).some((l) => l.includes('nj-go'))).toBe(true);
			const wroteAt = out.findIndex((l) => l.startsWith('nightjar: updated the Nightjar section'));
			expect(wroteAt).toBeGreaterThan(shown);
			expect(asked).toEqual([]);
		});

		it('says nothing the second time, as the section is current', async () => {
			configure();
			writeFileSync(file('AGENTS.md'), oldFile());
			await init([]);
			out.length = 0;
			expect(await init([])).toBe(0);
			expect(said()).toEqual([]);
			expect(read('AGENTS.md')).toBe(wrapped(current));
		});

		it('leaves a section a person edited, and says how to update it by hand', async () => {
			configure();
			const edited = oldFile().replace('Never add Signals by hand.', 'Do not add Signals.');
			writeFileSync(file('AGENTS.md'), edited);
			expect(await init([])).toBe(0);
			expect(read('AGENTS.md')).toBe(edited);
			expect(out).toContain(
				'nightjar: left AGENTS.md as it is: its Nightjar section was edited since release 0.0.1 wrote it; to update it by hand, replace the text from the begin marker to the end marker with the current section, which `nightjar init --dry-run` prints'
			);
		});

		it('leaves a section with no release or hash, which it cannot tell from an edited one', async () => {
			configure();
			const legacy = '# Mine\n\n<!-- nightjar:begin -->\n## Nightjar\nold\n<!-- nightjar:end -->\n';
			writeFileSync(file('AGENTS.md'), legacy);
			expect(await init([])).toBe(0);
			expect(read('AGENTS.md')).toBe(legacy);
			expect(out.join('\n')).toContain('records no release or hash');
		});

		it('says a stamped section has lost its end marker, rather than that it has no stamp', async () => {
			configure();
			const cut = oldFile().replace(SECTION_END, '');
			writeFileSync(file('AGENTS.md'), cut);
			expect(await init([])).toBe(0);
			expect(read('AGENTS.md')).toBe(cut);
			const said = out.join('\n');
			expect(said).toContain('has lost its end marker');
			expect(said).toContain('from the begin marker to where it ends');
			expect(said).not.toContain('records no release or hash');
		});

		it('shows the diff under --dry-run and writes nothing', async () => {
			configure();
			writeFileSync(file('AGENTS.md'), oldFile());
			expect(await init([], {}, ['init', '--dry-run'])).toBe(0);
			expect(read('AGENTS.md')).toBe(oldFile());
			expect(out).toContain(
				'nightjar: would update the Nightjar section in AGENTS.md, untouched since release 0.0.1 wrote it, as follows:'
			);
		});

		it('prints the current section under --dry-run where it would leave an edited one', async () => {
			configure();
			writeFileSync(file('AGENTS.md'), oldFile().replace('Never add', 'Do not add'));
			expect(await init([], {}, ['init', '--dry-run'])).toBe(0);
			expect(out.join('\n')).toContain('would leave AGENTS.md as it is');
			expect(out).toContain('## Nightjar');
			expect(out.join('\n')).toContain('`factory-go`');
		});

		it('prints a section that, pasted over an edited one, is untouched and current', async () => {
			configure();
			writeFileSync(file('AGENTS.md'), oldFile().replace('Never add', 'Do not add'));
			expect(await init([], {}, ['init', '--dry-run'])).toBe(0);
			const from = out.findIndex((l) => BEGIN_MARKER_LINE.test(l));
			const to = out.indexOf(SECTION_END);
			expect(from).toBeGreaterThan(-1);
			expect(to).toBeGreaterThan(from);
			// the person replaces their section, markers included, with the lines printed
			writeFileSync(file('AGENTS.md'), wrapped(`${out.slice(from, to + 1).join('\n')}\n`));
			out.length = 0;
			expect(await init([])).toBe(0);
			expect(said()).toEqual([]);
			expect(read('AGENTS.md')).toBe(wrapped(current));
		});

		it('adds no section to a file that holds none', async () => {
			configure();
			writeFileSync(file('AGENTS.md'), '# Mine\n');
			expect(await init([])).toBe(0);
			expect(read('AGENTS.md')).toBe('# Mine\n');
		});
	});

	it('names the file and the section under --dry-run, and writes none', async () => {
		writeFileSync(file('AGENTS.md'), '# Mine\n');
		expect(await init([], {}, ['init', '--dry-run', '--yes', '--check', 'make check'])).toBe(0);
		expect(read('AGENTS.md')).toBe('# Mine\n');
		expect(said()).toEqual(['nightjar: would add a Nightjar section to AGENTS.md, as follows:']);
		expect(out).toContain('  ## Nightjar');
		expect(out.join('\n')).toContain('`factory-go`');
		expect(asked).toEqual([]);
	});

	it('says under --dry-run that it would make the file where there is none', async () => {
		expect(await init([], {}, ['init', '--dry-run', '--yes', '--check', 'make check'])).toBe(0);
		expect(existsSync(file('AGENTS.md'))).toBe(false);
		expect(said()).toEqual([
			'nightjar: would create AGENTS.md with a Nightjar section, as follows:'
		]);
	});

	it('says under --dry-run that it would keep a file with a section already', async () => {
		writeFileSync(file('CLAUDE.md'), '# Mine\n\n<!-- nightjar:begin -->\nold\n');
		expect(await init([], {}, ['init', '--dry-run', '--yes', '--check', 'make check'])).toBe(0);
		expect(said()).toEqual([
			'nightjar: would keep CLAUDE.md: it holds the Nightjar section already'
		]);
		expect(out).not.toContain('  ## Nightjar');
	});

	it('says nothing of the agent file under --dry-run when factory.json is there', async () => {
		m.writeConfig({
			tracker: { type: 'github' },
			codeHost: { type: 'github' },
			check: 'make check',
			allowedCommands: []
		});
		expect(await init([], {}, ['init', '--dry-run'])).toBe(0);
		expect(said()).toEqual([]);
	});

	it('shows tags and the Ticket type on Azure DevOps', async () => {
		const answers = [
			'azure-devops',
			'contoso',
			'Fabrikam',
			'',
			'User Story',
			'azure-devops',
			'',
			'',
			'fabrikam-app',
			'make check',
			'',
			''
		];
		expect(await init(answers)).toBe(0);
		const section = read('AGENTS.md');
		expect(section).toContain('Azure DevOps Boards');
		expect(section).toContain('shown as tags');
		expect(section).toContain('as a `User Story` work item');
		expect(section).not.toContain('labels');
	});
});

describe('nightjar init --skills', () => {
	const skillFile = (name: string) => join(m.root, '.claude', 'skills', name, 'SKILL.md');

	it('copies the four shipped skills into .claude/skills and stops before the interview', async () => {
		expect(await init([], {}, ['init', '--skills'])).toBe(0);
		expect(existsSync(skillFile('nightjar-setup'))).toBe(true);
		expect(existsSync(skillFile('nightjar-feature'))).toBe(true);
		expect(existsSync(skillFile('nightjar-diagnose'))).toBe(true);
		expect(existsSync(skillFile('nightjar-today'))).toBe(true);
		expect(readFileSync(skillFile('nightjar-diagnose'), 'utf8')).toMatch(
			/^---\nname: nightjar-diagnose\n/
		);
		expect(out.join('\n')).toContain('installed the skill nightjar-diagnose');
		// the nightjar plugin's skills, each renamed as the folder it is copied to
		expect(readFileSync(skillFile('nightjar-setup'), 'utf8')).toMatch(
			/^---\nname: nightjar-setup\n/
		);
		expect(readFileSync(skillFile('nightjar-feature'), 'utf8')).toMatch(
			/^---\nname: nightjar-feature\n/
		);
		expect(asked).toEqual([]);
		expect(existsSync(written())).toBe(false);
		expect(out.join('\n')).toContain('installed the skill nightjar-setup');
	});

	it('records in each copy the release that wrote it and a hash of its text', async () => {
		expect(await init([], {}, ['init', '--skills'])).toBe(0);
		const release = releaseOf(packageVersion()) ?? '';
		for (const name of [
			'nightjar-setup',
			'nightjar-feature',
			'nightjar-diagnose',
			'nightjar-today'
		]) {
			expect(readFileSync(skillFile(name), 'utf8')).toMatch(
				new RegExp(`\n<!-- nightjar:skill release=${release} hash=[0-9a-f]{12} -->\n`)
			);
		}
	});

	it('keeps a skill that is there already', async () => {
		const kept = skillFile('nightjar-setup');
		mkdirSync(join(m.root, '.claude', 'skills', 'nightjar-setup'), { recursive: true });
		writeFileSync(kept, 'mine');
		expect(await init([], {}, ['init', '--skills'])).toBe(0);
		expect(readFileSync(kept, 'utf8')).toBe('mine');
		expect(out.join('\n')).toContain('kept the skill nightjar-setup');
		expect(existsSync(skillFile('nightjar-feature'))).toBe(true);
	});
});
