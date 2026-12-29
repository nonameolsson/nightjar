// The Tracker makeAdapters builds speaks the trust factory.json gives it.
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { importModule } from './adapter-module.js';
import { makeAdapters } from './adapters.js';
import { FakeAzureDevOps } from './azure-devops/fake-azure-devops.js';
import { ConfigError, type Config } from './config.js';
import { appKey, FakeGitHubApp } from './github/fake-app.js';
import { FakeGitHub } from './github/fake-github.js';
import { GH_LIMIT_DEFAULT, ghSlotsPath } from './github/gh-limit.js';
import { DEFAULT_MARK, DEFAULT_SIGNAL_NAMES } from './signals.js';
let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'nightjar-adapters-'));
	// a gh whose only comment is by bob, who has write access
	const gh = join(dir, 'gh');
	writeFileSync(
		gh,
		`#!/usr/bin/env bash
case "$*" in
  *permission*) echo '{"permission":"write"}' ;;
  *comments*) echo '[{"body":"hi","user":{"login":"bob"},"created_at":"2026-10-30T09:00:00Z","author_association":"NONE"}]' ;;
  *) echo '[]' ;;
esac`
	);
	chmodSync(gh, 0o755);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const config = (over: Partial<Config>): Config => ({
	tracker: { type: 'github', repo: 'o/r' },
	codeHost: { type: 'github', repo: 'o/r' },
	check: 'make check',
	allowedCommands: [],
	signals: DEFAULT_SIGNAL_NAMES,
	mark: DEFAULT_MARK,
	issueStatus: false,
	...over
});

// HOME is the spec's own, so its gh waits on no gh slot (gh-limit.ts) and reads no config.json of another process on the machine
const env = () => {
	const { XDG_CONFIG_HOME: _x, ...rest } = process.env;
	return { ...rest, HOME: dir, PATH: `${dir}:${process.env.PATH ?? ''}` };
};

describe('makeAdapters', () => {
	it('trusts a writer by default', async () => {
		const { tracker } = await makeAdapters(config({}), dir, env());
		expect((await tracker.comments('1')).map((c) => c.trusted)).toEqual([true]);
	});

	it('reads through its own gh while every gh call on the machine is busy', async () => {
		// the person's HOME, whose gh slots a long gh call of another process holds
		const machine = join(dir, 'machine');
		const slots = ghSlotsPath(machine);
		mkdirSync(slots, { recursive: true });
		for (let n = 0; n < GH_LIMIT_DEFAULT; n++)
			writeFileSync(join(slots, String(n)), `${String(process.pid)} busy\n`);
		vi.stubEnv('HOME', machine);
		try {
			const { tracker } = await makeAdapters(config({}), dir, env());
			const late = new Promise<string>((done) =>
				setTimeout(() => done('waited on the machine'), 5000)
			);
			expect(await Promise.race([tracker.comments('1').then(() => 'read'), late])).toBe('read');
		} finally {
			vi.unstubAllEnvs();
		}
	});

	it('names the owner whose repos one run is for only where the GitHub Tracker has reach "owner"', async () => {
		const reach = async (tracker: Config['tracker']) =>
			(await makeAdapters(config({ tracker }), dir, env())).ownerReach;
		expect(await reach({ type: 'github', repo: 'o/r', reach: 'owner' })).toBe('o');
		expect(await reach({ type: 'github', repo: 'o/r', reach: 'repo' })).toBeUndefined();
		expect(await reach({ type: 'github', repo: 'o/r' })).toBeUndefined();
	});

	it('gives every other repo of the owner, and where an issue lives, only where the GitHub Tracker has reach "owner"', async () => {
		const owner = await makeAdapters(
			config({ tracker: { type: 'github', repo: 'o/r', reach: 'owner' } }),
			dir,
			env()
		);
		if (owner.sibling === undefined) throw new Error('reach "owner" reaches no other repo');
		const other = owner.sibling('other');
		expect([other.repo, other.repoName]).toEqual(['o/other', 'o/other']);
		expect(other.codeHost().branchPrefixes).toEqual(owner.codeHost.branchPrefixes);
		// with no GitHub origin, the address GitHub gives the repo
		expect(await other.remote()).toBe('https://github.com/o/other.git');
		// a build there names a Home repo issue in full and one of its own as #N
		expect(other.tracker?.reference('2').text).toBe('o/r#2');
		expect(other.tracker?.reference('o/other#3').text).toBe('#3');
		expect(owner.livesIn?.('o/other#3')).toBe('o/other');
		expect(owner.livesIn?.('3')).toBe('o/r');

		const alone = await makeAdapters(config({}), dir, env());
		expect(alone.sibling).toBeUndefined();
		expect(alone.livesIn).toBeUndefined();
	});

	it("trusts only the config's trusted list when it has one", async () => {
		const { tracker } = await makeAdapters(config({ trusted: ['ann'] }), dir, env());
		expect((await tracker.comments('1')).map((c) => c.trusted)).toEqual([false]);
	});

	it('builds Azure DevOps Boards as the Tracker, which says how to sign in when it cannot', async () => {
		// an az that is signed out, and no personal access token
		const az = join(dir, 'az');
		writeFileSync(
			az,
			`#!/usr/bin/env bash\necho "ERROR: Please run 'az login' to setup account." >&2\nexit 1`
		);
		chmodSync(az, 0o755);
		const noToken = { ...env(), AZURE_DEVOPS_EXT_PAT: undefined };
		const tracker = {
			type: 'azure-devops' as const,
			organization: 'contoso',
			project: 'Fabrikam',
			featureType: 'Feature'
		};
		const adapters = await makeAdapters(config({ tracker }), dir, noToken);
		expect(adapters.tracker.reference('7').text).toBe('AB#7');
		expect(adapters.checked('ann@contoso.com')).toBe(
			'Azure DevOps as ann@contoso.com on contoso/Fabrikam'
		);
		await expect(adapters.tracker.me()).rejects.toThrow(
			/cannot sign in to Azure DevOps: run `az login`, or set AZURE_DEVOPS_EXT_PAT/
		);
		// which needs no fix said beside it
		expect(adapters.trackerFix('cannot sign in.')).toBe('cannot sign in.');
	});

	it('says how to install gh or sign it in beside a GitHub failure', async () => {
		const adapters = await makeAdapters(config({}), dir, env());
		expect(adapters.trackerFix('gh is not on the PATH.')).toBe(
			'gh is not on the PATH. Install it from https://cli.github.com/, then run `gh auth login`.'
		);
		expect(adapters.codeHostFix('gh could not read the signed-in user: HTTP 401')).toBe(
			'gh could not read the signed-in user: HTTP 401 If gh is not signed in, run `gh auth login`.'
		);
	});

	it("gives the GitHub Tracker config.json's assignee as its owner under a Nightjar App, and none without one (docs/adr/0051)", async () => {
		const folder = join(dir, '.config', 'nightjar');
		mkdirSync(folder, { recursive: true });
		writeFileSync(join(folder, 'config.json'), JSON.stringify({ assignee: 'ann' }));
		const { keyFile, publicKey } = appKey(dir);
		const appClock = () => Date.UTC(2026, 10, 5, 9, 0);
		const app = new FakeGitHubApp(1234, publicKey, 'nightjar-ann', appClock);
		app.install('o/r');
		const github = new FakeGitHub('o/r', 'ann');
		const home = { HOME: dir, PATH: process.env.PATH };
		const withApp = { ...home, NIGHTJAR_APP_ID: '1234', NIGHTJAR_APP_KEY_FILE: keyFile };
		const seams = { gh: github.gh, request: app.request, appClock };
		const acting = await makeAdapters(config({}), dir, withApp, seams);
		expect(await acting.tracker.me()).toBe('nightjar-ann[bot]');
		expect(acting.tracker.owner).toBe('ann');
		const signedIn = await makeAdapters(config({}), dir, home, seams);
		expect(await signedIn.tracker.me()).toBe('ann');
		expect(signedIn.tracker.owner).toBeUndefined();
	});
});

// Every method of the Tracker interface, as a module would write them; `over` adds or replaces one.
const trackerBody = (over = '') => `{
	me: async () => 'zed',
	assignedFeatures: async () => [],
	feature: async () => ({ id: '1', title: 't', body: '' }),
	standing: async () => ({ assignees: [], signals: [] }),
	tickets: async () => [],
	comments: async () => [],
	addSignal: async () => {},
	removeSignal: async () => {},
	comment: async () => {},
	reference: (id) => ({ id, text: '#' + id }),
	${over}
}`;

const HOST_BODY = `{
	push: async () => {},
	openPull: async () => null,
	createDraft: async () => ({ id: 1, url: 'u' }),
	editBody: async () => {},
	placeReferences: async () => {},
	comment: async () => {}
}`;

const moduleFile = (path: string, text: string) => {
	mkdirSync(dirname(join(dir, path)), { recursive: true });
	writeFileSync(join(dir, path), text);
};

const refusal = async (c: Config): Promise<string> => {
	try {
		await makeAdapters(c, dir, env());
	} catch (fault) {
		if (fault instanceof ConfigError) return fault.message;
		throw fault;
	}
	throw new Error('the adapters were built');
};

describe('makeAdapters with a module', () => {
	it('builds the Tracker and the Code host from modules in the repo, resolved from its root', async () => {
		moduleFile(
			'adapters/tracker.mjs',
			`export const createTracker = async () => (${trackerBody()});`
		);
		moduleFile('host.mjs', `export const createCodeHost = () => (${HOST_BODY});`);
		const { tracker, codeHost, repo } = await makeAdapters(
			config({
				tracker: { type: 'module', path: './adapters/tracker.mjs' },
				codeHost: { type: 'module', path: 'host.mjs' }
			}),
			dir,
			env()
		);
		expect(await tracker.me()).toBe('zed');
		expect(await codeHost.openPull('b')).toBeNull();
		expect(repo).toBe('host.mjs');
	});

	it("hands the module the repo's root, its options, the Signal names and the trusted logins", async () => {
		moduleFile(
			'tracker.mjs',
			`export const createTracker = async (context) => (${trackerBody('me: async () => JSON.stringify(context),')});`
		);
		const { tracker } = await makeAdapters(
			config({
				tracker: { type: 'module', path: './tracker.mjs', options: { project: 'p' } },
				trusted: ['ann']
			}),
			dir,
			env()
		);
		expect(JSON.parse(await tracker.me())).toEqual({
			root: dir,
			options: { project: 'p' },
			signals: DEFAULT_SIGNAL_NAMES,
			mark: 'nightjar',
			trusted: ['ann']
		});
	});

	it('hands the module the name factory.json gives the Nightjar mark', async () => {
		moduleFile(
			'tracker.mjs',
			`export const createTracker = async (context) => (${trackerBody('me: async () => context.mark,')});`
		);
		const { tracker } = await makeAdapters(
			config({
				tracker: { type: 'module', path: './tracker.mjs' },
				mark: 'built-by-nightjar'
			}),
			dir,
			env()
		);
		expect(await tracker.me()).toBe('built-by-nightjar');
	});

	it('refuses a module that is not there, naming the path', async () => {
		const said = await refusal(config({ tracker: { type: 'module', path: './nope.mjs' } }));
		expect(said).toContain('factory.json: tracker: cannot load ./nope.mjs');
	});

	it('refuses a module that does not export the function that builds the adapter', async () => {
		moduleFile('tracker.mjs', 'export const other = 1;');
		moduleFile('host.mjs', 'export const createCodeHost = 1;');
		expect(await refusal(config({ tracker: { type: 'module', path: './tracker.mjs' } }))).toBe(
			'factory.json: tracker: ./tracker.mjs does not export createTracker, a function that builds the Tracker'
		);
		expect(await refusal(config({ codeHost: { type: 'module', path: './host.mjs' } }))).toBe(
			'factory.json: codeHost: ./host.mjs does not export createCodeHost, a function that builds the Code host'
		);
	});

	it('refuses an adapter that lacks methods of the interface, naming each', async () => {
		moduleFile(
			'tracker.mjs',
			`export const createTracker = () => { const t = ${trackerBody()}; delete t.comments; t.reference = 1; return t; };`
		);
		moduleFile('host.mjs', 'export const createCodeHost = () => ({ push: async () => {} });');
		expect(await refusal(config({ tracker: { type: 'module', path: './tracker.mjs' } }))).toBe(
			'factory.json: tracker: createTracker in ./tracker.mjs returned a Tracker without these methods: comments, reference'
		);
		expect(await refusal(config({ codeHost: { type: 'module', path: './host.mjs' } }))).toBe(
			'factory.json: codeHost: createCodeHost in ./host.mjs returned a Code host without these methods: openPull, createDraft, editBody, placeReferences, comment'
		);
	});

	it('says why a module that throws while it builds the adapter could not', async () => {
		moduleFile(
			'tracker.mjs',
			"export const createTracker = () => { throw new Error('no token'); };"
		);
		expect(await refusal(config({ tracker: { type: 'module', path: './tracker.mjs' } }))).toBe(
			'factory.json: tracker: createTracker in ./tracker.mjs failed: no token'
		);
	});
});

const WRITER = `createFeature: async () => 1, createTicket: async () => 2, block: async () => {},`;

describe('makeAdapters and creating Features', () => {
	it('gives GitHub Issues as the Tracker that makes Features and Tickets', async () => {
		const { tracker, writer } = await makeAdapters(config({}), dir, env());
		expect(writer).toBe(tracker);
	});

	it('gives Azure DevOps Boards as one only once factory.json names the type of a Ticket', async () => {
		const tracker = {
			type: 'azure-devops' as const,
			organization: 'contoso',
			project: 'Fabrikam',
			featureType: 'Feature'
		};
		const without = await makeAdapters(config({ tracker }), dir, env());
		expect(without.writer).toBe(
			'factory.json: tracker.ticketType: name the work item type each Ticket is made as, such as User Story'
		);
		const named = await makeAdapters(
			config({ tracker: { ...tracker, ticketType: 'User Story' } }),
			dir,
			env()
		);
		expect(named.writer).toBe(named.tracker);
	});

	it('gives a module that has every method of FeatureWriter, and says why not of one that has none', async () => {
		moduleFile('writes.mjs', `export const createTracker = () => (${trackerBody(WRITER)});`);
		moduleFile('reads.mjs', `export const createTracker = () => (${trackerBody()});`);
		const writes = await makeAdapters(
			config({ tracker: { type: 'module', path: './writes.mjs' } }),
			dir,
			env()
		);
		expect(writes.writer).toBe(writes.tracker);
		const reads = await makeAdapters(
			config({ tracker: { type: 'module', path: './reads.mjs' } }),
			dir,
			env()
		);
		expect(reads.writer).toBe(
			'factory.json: tracker: ./reads.mjs makes no Features; its Tracker needs createFeature, createTicket and block'
		);
	});

	it('refuses a module that has some methods of FeatureWriter and not all, naming the rest', async () => {
		moduleFile(
			'half.mjs',
			`export const createTracker = () => (${trackerBody('createFeature: async () => 1,')});`
		);
		expect(await refusal(config({ tracker: { type: 'module', path: './half.mjs' } }))).toBe(
			'factory.json: tracker: createTracker in ./half.mjs returned a Tracker that makes Features without these methods: createTicket, block'
		);
	});

	it('loads a Code host module without feedback and reply, and one with both', async () => {
		moduleFile('old.mjs', `export const createCodeHost = () => (${HOST_BODY});`);
		const answering = HOST_BODY.replace(
			/\}$/,
			', feedback: async () => [], reply: async () => {} }'
		);
		moduleFile('new.mjs', `export const createCodeHost = () => (${answering});`);
		for (const path of ['./old.mjs', './new.mjs']) {
			const { codeHost } = await makeAdapters(
				config({ codeHost: { type: 'module', path } }),
				dir,
				env()
			);
			const pull = { id: 1, url: 'u' };
			expect(codeHost.feedback === undefined).toBe(path === './old.mjs');
			if (codeHost.feedback) expect(await codeHost.feedback(pull)).toEqual([]);
		}
	});

	it('loads a Code host module without publish, and one with it, and refuses one whose publish is no function', async () => {
		moduleFile('old.mjs', `export const createCodeHost = () => (${HOST_BODY});`);
		moduleFile(
			'publishes.mjs',
			`export const createCodeHost = () => (${HOST_BODY.replace(/\}$/, ', publish: async () => {} }')});`
		);
		for (const path of ['./old.mjs', './publishes.mjs']) {
			const { codeHost } = await makeAdapters(
				config({ codeHost: { type: 'module', path } }),
				dir,
				env()
			);
			expect(typeof codeHost.publish).toBe(path === './old.mjs' ? 'undefined' : 'function');
		}
		moduleFile(
			'odd-publish.mjs',
			`export const createCodeHost = () => (${HOST_BODY.replace(/\}$/, ', publish: true }')});`
		);
		expect(await refusal(config({ codeHost: { type: 'module', path: './odd-publish.mjs' } }))).toBe(
			'factory.json: codeHost: createCodeHost in ./odd-publish.mjs returned a Code host whose publish is not a function'
		);
	});

	it('loads a Code host module without commitChecks, and one with it, and refuses one whose commitChecks is no function', async () => {
		moduleFile('old.mjs', `export const createCodeHost = () => (${HOST_BODY});`);
		moduleFile(
			'checks.mjs',
			`export const createCodeHost = () => (${HOST_BODY.replace(/\}$/, ", commitChecks: async () => 'none' }")});`
		);
		for (const path of ['./old.mjs', './checks.mjs']) {
			const { codeHost } = await makeAdapters(
				config({ codeHost: { type: 'module', path } }),
				dir,
				env()
			);
			expect(typeof codeHost.commitChecks).toBe(path === './old.mjs' ? 'undefined' : 'function');
		}
		moduleFile(
			'odd-checks.mjs',
			`export const createCodeHost = () => (${HOST_BODY.replace(/\}$/, ', commitChecks: true }')});`
		);
		expect(await refusal(config({ codeHost: { type: 'module', path: './odd-checks.mjs' } }))).toBe(
			'factory.json: codeHost: createCodeHost in ./odd-checks.mjs returned a Code host whose commitChecks is not a function'
		);
	});

	it('loads a Code host module without attachEvidence, and one with it, and refuses one whose attachEvidence is no function', async () => {
		moduleFile('old.mjs', `export const createCodeHost = () => (${HOST_BODY});`);
		moduleFile(
			'attaches.mjs',
			`export const createCodeHost = () => (${HOST_BODY.replace(/\}$/, ', attachEvidence: async () => [] }')});`
		);
		for (const path of ['./old.mjs', './attaches.mjs']) {
			const { codeHost } = await makeAdapters(
				config({ codeHost: { type: 'module', path } }),
				dir,
				env()
			);
			expect(typeof codeHost.attachEvidence).toBe(path === './old.mjs' ? 'undefined' : 'function');
		}
		moduleFile(
			'odd-evidence.mjs',
			`export const createCodeHost = () => (${HOST_BODY.replace(/\}$/, ', attachEvidence: [] }')});`
		);
		expect(
			await refusal(config({ codeHost: { type: 'module', path: './odd-evidence.mjs' } }))
		).toBe(
			'factory.json: codeHost: createCodeHost in ./odd-evidence.mjs returned a Code host whose attachEvidence is not a function'
		);
	});

	it('loads a Code host module without markPull, and one with it, and refuses one whose markPull is no function', async () => {
		moduleFile('old.mjs', `export const createCodeHost = () => (${HOST_BODY});`);
		moduleFile(
			'marks.mjs',
			`export const createCodeHost = () => (${HOST_BODY.replace(/\}$/, ', markPull: async () => {} }')});`
		);
		for (const path of ['./old.mjs', './marks.mjs']) {
			const { codeHost } = await makeAdapters(
				config({ codeHost: { type: 'module', path } }),
				dir,
				env()
			);
			expect(typeof codeHost.markPull).toBe(path === './old.mjs' ? 'undefined' : 'function');
		}
		moduleFile(
			'odd-mark.mjs',
			`export const createCodeHost = () => (${HOST_BODY.replace(/\}$/, ', markPull: 1 }')});`
		);
		expect(await refusal(config({ codeHost: { type: 'module', path: './odd-mark.mjs' } }))).toBe(
			'factory.json: codeHost: createCodeHost in ./odd-mark.mjs returned a Code host whose markPull is not a function'
		);
	});

	it('hands a Code host module the name factory.json gives the Nightjar mark', async () => {
		moduleFile(
			'named.mjs',
			`export const createCodeHost = (context) => (${HOST_BODY.replace(/\}$/, ', markPull: async () => { throw new Error(context.mark); } }')});`
		);
		const { codeHost } = await makeAdapters(
			config({ codeHost: { type: 'module', path: './named.mjs' }, mark: 'built-by-nightjar' }),
			dir,
			env()
		);
		// the module says the name it was given by refusing with it
		await expect(codeHost.markPull?.({ id: 1, url: 'u' })).rejects.toThrow('built-by-nightjar');
	});

	it('refuses a Code host module with only one of feedback and reply, or one that is no function', async () => {
		moduleFile(
			'half.mjs',
			`export const createCodeHost = () => (${HOST_BODY.replace(/\}$/, ', feedback: async () => [] }')});`
		);
		expect(await refusal(config({ codeHost: { type: 'module', path: './half.mjs' } }))).toBe(
			'factory.json: codeHost: createCodeHost in ./half.mjs returned a Code host with feedback but without reply'
		);
		moduleFile(
			'odd.mjs',
			`export const createCodeHost = () => (${HOST_BODY.replace(/\}$/, ', feedback: 1, reply: async () => {} }')});`
		);
		expect(await refusal(config({ codeHost: { type: 'module', path: './odd.mjs' } }))).toBe(
			'factory.json: codeHost: createCodeHost in ./odd.mjs returned a Code host whose feedback is not a function'
		);
		moduleFile(
			'conflicts.mjs',
			`export const createCodeHost = () => (${HOST_BODY.replace(/\}$/, ', conflicts: 1 }')});`
		);
		expect(await refusal(config({ codeHost: { type: 'module', path: './conflicts.mjs' } }))).toBe(
			'factory.json: codeHost: createCodeHost in ./conflicts.mjs returned a Code host whose conflicts is not a function'
		);
	});
});

// An az signed in with the token the fake Azure DevOps takes, which notes each time it is asked.
function signedInAz() {
	const az = join(dir, 'az');
	writeFileSync(
		az,
		`#!/usr/bin/env bash\necho asked >> "${join(dir, 'az-asked')}"\necho '{"accessToken":"fake-azure-devops"}'`
	);
	chmodSync(az, 0o755);
	return () => readFileSync(join(dir, 'az-asked'), 'utf8').trim().split('\n').length;
}

const boards = (organization: string) => ({
	type: 'azure-devops' as const,
	organization,
	project: 'Fabrikam',
	featureType: 'Feature'
});

const repos = {
	type: 'azure-devops' as const,
	organization: 'contoso',
	project: 'Fabrikam',
	repo: 'app'
};

// The references a pull request on the fake Azure Repos shows: linked work items, and the body.
async function placed(c: Config, ticket: (ado: FakeAzureDevOps) => number) {
	const ado = new FakeAzureDevOps('contoso', 'Fabrikam', 'ann@contoso.com');
	ado.repository('app');
	const id = ticket(ado);
	const adapters = await makeAdapters(c, dir, env(), { request: ado.request });
	const pull = await adapters.codeHost.createDraft({
		title: 'A',
		head: 'factory/1-a',
		base: 'main',
		body: 'Built.'
	});
	await adapters.codeHost.placeReferences(pull, [adapters.tracker.reference(String(id))]);
	return {
		text: adapters.tracker.reference(String(id)).text,
		linked: ado.linkedWorkItems(pull.id),
		body: ado.pullRequestAt(pull.id).description,
		adapters
	};
}

const pbi = (ado: FakeAzureDevOps) => ado.workItem({ type: 'Product Backlog Item', title: 'A' });

describe('makeAdapters pairs each Tracker with Azure Repos as the Code host', () => {
	it('links a work item of the same organization to the pull request, and names it #N', async () => {
		signedInAz();
		const got = await placed(config({ tracker: boards('Contoso'), codeHost: repos }), pbi);
		expect(got.text).toBe('#1');
		expect(got.linked).toEqual([1]);
		expect(got.body).toBe('Built.');
		expect(got.adapters.repo).toBe('contoso/Fabrikam/app');
		expect(got.adapters.checked('ann@contoso.com')).toBe(
			'Azure DevOps as ann@contoso.com on Contoso/Fabrikam, Azure Repos contoso/Fabrikam/app'
		);
	});

	it('signs in once for the Tracker and the Code host', async () => {
		const asked = signedInAz();
		const got = await placed(config({ tracker: boards('contoso'), codeHost: repos }), pbi);
		await got.adapters.tracker.me();
		await got.adapters.reachCodeHost();
		expect(asked()).toBe(1);
	});

	it('names a work item of another organization by its page, in the body', async () => {
		signedInAz();
		const got = await placed(config({ tracker: boards('northwind'), codeHost: repos }), () => 7);
		expect(got.text).toBe(
			'[work item 7](https://dev.azure.com/northwind/Fabrikam/_workitems/edit/7)'
		);
		expect(got.linked).toEqual([]);
		expect(got.body).toContain(`- ${got.text}`);
	});

	it('names a GitHub issue by its page, never as #N, which Azure Repos reads as a work item', async () => {
		signedInAz();
		const got = await placed(config({ codeHost: repos }), () => 7);
		expect(got.text).toBe('[issue 7](https://github.com/o/r/issues/7)');
		expect(got.linked).toEqual([]);
		expect(got.body).toContain(`- ${got.text}`);
	});

	it("places a module Tracker's own reference in the body", async () => {
		signedInAz();
		moduleFile('tracker.mjs', `export const createTracker = async () => (${trackerBody()});`);
		const got = await placed(
			config({ tracker: { type: 'module', path: './tracker.mjs' }, codeHost: repos }),
			() => 7
		);
		expect(got.text).toBe('#7');
		expect(got.linked).toEqual([]);
		expect(got.body).toContain('- #7');
	});

	it('keeps the references GitHub as the Code host places: #N, and AB#N for a work item', async () => {
		expect((await makeAdapters(config({}), dir, env())).tracker.reference('7').text).toBe('#7');
		const adapters = await makeAdapters(config({ tracker: boards('contoso') }), dir, env());
		expect(adapters.tracker.reference('7').text).toBe('AB#7');
	});

	it('stops before a build when the Azure Repos repo cannot be read', async () => {
		signedInAz();
		const ado = new FakeAzureDevOps('contoso', 'Fabrikam', 'ann@contoso.com');
		const adapters = await makeAdapters(config({ codeHost: repos }), dir, env(), {
			request: ado.request
		});
		await expect(adapters.reachCodeHost()).rejects.toThrow(/could not read the repo app: HTTP 404/);
	});

	it('still makes Features through the Tracker whose references it rewrites for Azure Repos', async () => {
		const ado = new FakeAzureDevOps('contoso', 'Fabrikam', 'ann@contoso.com');
		const tracker = { ...boards('contoso'), ticketType: 'Product Backlog Item' };
		const adapters = await makeAdapters(config({ tracker, codeHost: repos }), dir, env(), {
			request: ado.request
		});
		signedInAz();
		if (typeof adapters.writer === 'string') throw new Error(adapters.writer);
		const feature = await adapters.writer.createFeature({ title: 'A', body: 'The spec.' });
		expect((await adapters.tracker.feature(feature)).title).toBe('A');
	});
});

describe('makeAdapters and another repo of the project', () => {
	// the failed checks on a draft in the repo `other`, each with whether it is trusted, by the Code host `sibling` makes from that repo's factory.json `own`
	async function checksOn(home: Config, own?: Config) {
		signedInAz();
		const ado = new FakeAzureDevOps('contoso', 'Fabrikam', 'ann@contoso.com');
		ado.repository('app');
		ado.repository('other');
		const adapters = await makeAdapters(home, dir, env(), { request: ado.request });
		if (adapters.sibling === undefined) throw new Error('Azure Repos reaches no other repo');
		const host = adapters.sibling('other').codeHost(own);
		ado.pushed('factory/1-a', 'a'.repeat(40));
		const pull = await host.createDraft({
			title: 'A',
			head: 'factory/1-a',
			base: 'main',
			body: 'Built.'
		});
		ado.status(pull.id, { name: 'ci', genre: 'Azure Pipelines', state: 'failed' });
		ado.status(pull.id, { name: 'lint', genre: 'lint-bot', state: 'failed' });
		ado.status(pull.id, { name: 'quality', genre: 'sonar', state: 'failed' });
		if (host.feedback === undefined) throw new Error('Azure Repos reads no feedback');
		return (await host.feedback(pull)).map((f) => `${f.author} ${String(f.trusted)}`);
	}

	const home = config({
		tracker: boards('contoso'),
		codeHost: { ...repos, trustedChecks: ['lint-bot'] }
	});

	it('spells another repo as Azure Repos does, whatever case it was asked by, and none for a repo the project lacks', async () => {
		signedInAz();
		const ado = new FakeAzureDevOps('contoso', 'Fabrikam', 'ann@contoso.com');
		ado.repository('app');
		ado.repository('Other-App');
		const adapters = await makeAdapters(home, dir, env(), { request: ado.request });
		if (adapters.sibling === undefined) throw new Error('Azure Repos reaches no other repo');
		expect(await adapters.sibling('other-app').spelled()).toBe('Other-App');
		expect(await adapters.sibling('OTHER-APP').spelled()).toBe('Other-App');
		expect(await adapters.sibling('missing-app').spelled()).toBeNull();
	});

	it("trusts the checks the repo's own factory.json names, not the Home repo's", async () => {
		const own = config({
			tracker: boards('contoso'),
			codeHost: { ...repos, repo: 'other', trustedChecks: ['sonar'] }
		});
		expect(await checksOn(home, own)).toEqual([
			'Azure Pipelines false',
			'lint-bot false',
			'sonar true'
		]);
	});

	it("trusts Azure Pipelines alone where the repo's own factory.json names no trusted checks", async () => {
		const own = config({ tracker: boards('contoso'), codeHost: { ...repos, repo: 'other' } });
		expect(await checksOn(home, own)).toEqual([
			'Azure Pipelines true',
			'lint-bot false',
			'sonar false'
		]);
	});
});

describe('makeAdapters and waitingOn', () => {
	it('keeps it on a Tracker whose references it rewrites for Azure Repos', async () => {
		const ado = new FakeAzureDevOps('contoso', 'Fabrikam', 'ann@contoso.com');
		const adapters = await makeAdapters(
			config({ tracker: boards('contoso'), codeHost: { ...repos, organization: 'other' } }),
			dir,
			env(),
			{ request: ado.request }
		);
		signedInAz();
		expect(await adapters.tracker.waitingOn?.('ann@contoso.com')).toEqual([]);
	});

	it('leaves it off a module Tracker that lacks it', async () => {
		moduleFile('reads.mjs', `export const createTracker = () => (${trackerBody()});`);
		const adapters = await makeAdapters(
			config({ tracker: { type: 'module', path: './reads.mjs' }, codeHost: repos }),
			dir,
			env()
		);
		expect('waitingOn' in adapters.tracker).toBe(false);
	});

	it('refuses a module whose waitingOn is not a function', async () => {
		moduleFile('bad.mjs', `export const createTracker = () => (${trackerBody('waitingOn: 1,')});`);
		expect(await refusal(config({ tracker: { type: 'module', path: './bad.mjs' } }))).toBe(
			'factory.json: tracker: createTracker in ./bad.mjs returned a Tracker whose waitingOn is not a function'
		);
	});
});

describe('makeAdapters and shelf', () => {
	it('keeps it on a Tracker whose references it rewrites for Azure Repos', async () => {
		const ado = new FakeAzureDevOps('contoso', 'Fabrikam', 'ann@contoso.com');
		const adapters = await makeAdapters(
			config({ tracker: boards('contoso'), codeHost: { ...repos, organization: 'other' } }),
			dir,
			env(),
			{ request: ado.request }
		);
		signedInAz();
		expect(await adapters.tracker.shelf?.('ann@contoso.com', 50)).toEqual({
			features: [],
			total: 0
		});
	});

	it('loads a module Tracker that lacks it, and leaves it off', async () => {
		moduleFile('reads.mjs', `export const createTracker = () => (${trackerBody()});`);
		const adapters = await makeAdapters(
			config({ tracker: { type: 'module', path: './reads.mjs' }, codeHost: repos }),
			dir,
			env()
		);
		expect('shelf' in adapters.tracker).toBe(false);
	});

	it('refuses a module whose shelf is not a function', async () => {
		moduleFile('bad.mjs', `export const createTracker = () => (${trackerBody('shelf: 1,')});`);
		expect(await refusal(config({ tracker: { type: 'module', path: './bad.mjs' } }))).toBe(
			'factory.json: tracker: createTracker in ./bad.mjs returned a Tracker whose shelf is not a function'
		);
	});
});

describe('makeAdapters and account', () => {
	it('keeps it on a Tracker whose references it rewrites for Azure Repos', async () => {
		const ado = new FakeAzureDevOps('contoso', 'Fabrikam', 'ann@contoso.com');
		const adapters = await makeAdapters(
			config({ tracker: boards('contoso'), codeHost: { ...repos, organization: 'other' } }),
			dir,
			env(),
			{ request: ado.request }
		);
		signedInAz();
		expect(await adapters.tracker.account?.()).toEqual({
			name: 'ann@contoso.com',
			id: '00000000-0000-0000-0000-000000000001'
		});
	});

	it('loads a module Tracker that lacks it, and leaves it off, so the run records `me`', async () => {
		moduleFile('reads.mjs', `export const createTracker = () => (${trackerBody()});`);
		const adapters = await makeAdapters(
			config({ tracker: { type: 'module', path: './reads.mjs' }, codeHost: repos }),
			dir,
			env()
		);
		expect('account' in adapters.tracker).toBe(false);
	});

	it('refuses a module whose account is not a function', async () => {
		moduleFile('bad.mjs', `export const createTracker = () => (${trackerBody('account: 1,')});`);
		expect(await refusal(config({ tracker: { type: 'module', path: './bad.mjs' } }))).toBe(
			'factory.json: tracker: createTracker in ./bad.mjs returned a Tracker whose account is not a function'
		);
	});
});

describe('makeAdapters and referenced', () => {
	it('keeps it on a Tracker whose references it rewrites for Azure Repos', async () => {
		moduleFile(
			'refers.mjs',
			`export const createTracker = () => (${trackerBody('referenced: async () => [],')});`
		);
		signedInAz();
		const adapters = await makeAdapters(
			config({
				tracker: { type: 'module', path: './refers.mjs' },
				codeHost: { ...repos, organization: 'other' }
			}),
			dir,
			env()
		);
		expect(typeof adapters.tracker.referenced).toBe('function');
	});

	it('loads a module Tracker that lacks it, and leaves it off', async () => {
		moduleFile('reads.mjs', `export const createTracker = () => (${trackerBody()});`);
		const adapters = await makeAdapters(
			config({ tracker: { type: 'module', path: './reads.mjs' }, codeHost: repos }),
			dir,
			env()
		);
		expect('referenced' in adapters.tracker).toBe(false);
	});

	it('refuses a module whose referenced is not a function', async () => {
		moduleFile('bad.mjs', `export const createTracker = () => (${trackerBody('referenced: 1,')});`);
		expect(await refusal(config({ tracker: { type: 'module', path: './bad.mjs' } }))).toBe(
			'factory.json: tracker: createTracker in ./bad.mjs returned a Tracker whose referenced is not a function'
		);
	});
});

describe('makeAdapters and explorations', () => {
	it('keeps it on a Tracker whose references it rewrites for Azure Repos', async () => {
		moduleFile(
			'explores.mjs',
			`export const createTracker = () => (${trackerBody('explorations: async () => [],')});`
		);
		signedInAz();
		const adapters = await makeAdapters(
			config({
				tracker: { type: 'module', path: './explores.mjs' },
				codeHost: { ...repos, organization: 'other' }
			}),
			dir,
			env()
		);
		expect(typeof adapters.tracker.explorations).toBe('function');
	});

	it('loads a module Tracker that lacks it, and leaves it off', async () => {
		moduleFile('reads.mjs', `export const createTracker = () => (${trackerBody()});`);
		const adapters = await makeAdapters(
			config({ tracker: { type: 'module', path: './reads.mjs' }, codeHost: repos }),
			dir,
			env()
		);
		expect('explorations' in adapters.tracker).toBe(false);
	});

	it('refuses a module whose explorations is not a function', async () => {
		moduleFile(
			'bad.mjs',
			`export const createTracker = () => (${trackerBody('explorations: 1,')});`
		);
		expect(await refusal(config({ tracker: { type: 'module', path: './bad.mjs' } }))).toBe(
			'factory.json: tracker: createTracker in ./bad.mjs returned a Tracker whose explorations is not a function'
		);
	});
});

describe('makeAdapters and carryingGo', () => {
	it('keeps it on a Tracker whose references it rewrites for Azure Repos', async () => {
		moduleFile(
			'carries.mjs',
			`export const createTracker = () => (${trackerBody('carryingGo: async () => [],')});`
		);
		signedInAz();
		const adapters = await makeAdapters(
			config({
				tracker: { type: 'module', path: './carries.mjs' },
				codeHost: { ...repos, organization: 'other' }
			}),
			dir,
			env()
		);
		expect(typeof adapters.tracker.carryingGo).toBe('function');
	});

	it('loads a module Tracker that lacks it, and leaves it off', async () => {
		moduleFile('reads-go.mjs', `export const createTracker = () => (${trackerBody()});`);
		const adapters = await makeAdapters(
			config({ tracker: { type: 'module', path: './reads-go.mjs' }, codeHost: repos }),
			dir,
			env()
		);
		expect('carryingGo' in adapters.tracker).toBe(false);
	});

	it('refuses a module whose carryingGo is not a function', async () => {
		moduleFile(
			'bad-go.mjs',
			`export const createTracker = () => (${trackerBody('carryingGo: 1,')});`
		);
		expect(await refusal(config({ tracker: { type: 'module', path: './bad-go.mjs' } }))).toBe(
			'factory.json: tracker: createTracker in ./bad-go.mjs returned a Tracker whose carryingGo is not a function'
		);
	});
});

describe('makeAdapters and openItems', () => {
	it('keeps it on a Tracker whose references it rewrites for Azure Repos', async () => {
		moduleFile(
			'lists.mjs',
			`export const createTracker = () => (${trackerBody('openItems: async () => [],')});`
		);
		signedInAz();
		const adapters = await makeAdapters(
			config({
				tracker: { type: 'module', path: './lists.mjs' },
				codeHost: { ...repos, organization: 'other' }
			}),
			dir,
			env()
		);
		expect(typeof adapters.tracker.openItems).toBe('function');
	});

	it('loads a module Tracker that lacks it, and leaves it off', async () => {
		moduleFile('reads.mjs', `export const createTracker = () => (${trackerBody()});`);
		const adapters = await makeAdapters(
			config({ tracker: { type: 'module', path: './reads.mjs' }, codeHost: repos }),
			dir,
			env()
		);
		expect('openItems' in adapters.tracker).toBe(false);
	});

	it('refuses a module whose openItems is not a function', async () => {
		moduleFile('bad.mjs', `export const createTracker = () => (${trackerBody('openItems: 1,')});`);
		expect(await refusal(config({ tracker: { type: 'module', path: './bad.mjs' } }))).toBe(
			'factory.json: tracker: createTracker in ./bad.mjs returned a Tracker whose openItems is not a function'
		);
	});
});

describe('makeAdapters and closeItem', () => {
	it('keeps it on a Tracker whose references it rewrites for Azure Repos', async () => {
		moduleFile(
			'closes.mjs',
			`export const createTracker = () => (${trackerBody('closeItem: async () => {},')});`
		);
		signedInAz();
		const adapters = await makeAdapters(
			config({
				tracker: { type: 'module', path: './closes.mjs' },
				codeHost: { ...repos, organization: 'other' }
			}),
			dir,
			env()
		);
		expect(typeof adapters.tracker.closeItem).toBe('function');
	});

	it('loads a module Tracker that lacks it, and leaves it off', async () => {
		moduleFile('reads.mjs', `export const createTracker = () => (${trackerBody()});`);
		const adapters = await makeAdapters(
			config({ tracker: { type: 'module', path: './reads.mjs' }, codeHost: repos }),
			dir,
			env()
		);
		expect('closeItem' in adapters.tracker).toBe(false);
	});

	it('refuses a module whose closeItem is not a function', async () => {
		moduleFile('bad.mjs', `export const createTracker = () => (${trackerBody('closeItem: 1,')});`);
		expect(await refusal(config({ tracker: { type: 'module', path: './bad.mjs' } }))).toBe(
			'factory.json: tracker: createTracker in ./bad.mjs returned a Tracker whose closeItem is not a function'
		);
	});
});

describe('makeAdapters and addMark', () => {
	it('keeps it on a Tracker whose references it rewrites for Azure Repos', async () => {
		moduleFile(
			'marks.mjs',
			`export const createTracker = () => (${trackerBody('addMark: async () => {},')});`
		);
		signedInAz();
		const adapters = await makeAdapters(
			config({
				tracker: { type: 'module', path: './marks.mjs' },
				codeHost: { ...repos, organization: 'other' }
			}),
			dir,
			env()
		);
		expect(typeof adapters.tracker.addMark).toBe('function');
	});

	it('marks on Azure DevOps under the name factory.json gives: a tag on the work item, a label on the pull request', async () => {
		const ado = new FakeAzureDevOps('contoso', 'Fabrikam', 'ann@contoso.com');
		ado.repository('app');
		signedInAz();
		const feature = ado.workItem({ type: 'Feature', title: 'A Feature' });
		const { tracker, codeHost } = await makeAdapters(
			config({ tracker: boards('contoso'), codeHost: repos, mark: 'built-by-nightjar' }),
			dir,
			env(),
			{ request: ado.request }
		);
		const pull = await codeHost.createDraft({
			title: 'A Feature',
			head: 'factory/1-a',
			base: 'main',
			body: 'b'
		});
		await tracker.addMark?.(String(feature));
		await codeHost.markPull?.(pull);
		expect(ado.tagsOf(feature)).toEqual(['built-by-nightjar']);
		expect(ado.labelsOf(pull.id)).toEqual(['built-by-nightjar']);
	});

	it('loads a module Tracker that lacks it, and leaves it off, so it never marks', async () => {
		moduleFile('reads.mjs', `export const createTracker = () => (${trackerBody()});`);
		const adapters = await makeAdapters(
			config({ tracker: { type: 'module', path: './reads.mjs' }, codeHost: repos }),
			dir,
			env()
		);
		expect('addMark' in adapters.tracker).toBe(false);
	});

	it('refuses a module whose addMark is not a function', async () => {
		moduleFile('bad.mjs', `export const createTracker = () => (${trackerBody('addMark: 1,')});`);
		expect(await refusal(config({ tracker: { type: 'module', path: './bad.mjs' } }))).toBe(
			'factory.json: tracker: createTracker in ./bad.mjs returned a Tracker whose addMark is not a function'
		);
	});
});

describe('makeAdapters and mirrorStanding', () => {
	it('keeps it on a Tracker whose references it rewrites for Azure Repos, calling the module with what it was given', async () => {
		moduleFile(
			'mirrors.mjs',
			`export const written = []; export const createTracker = () => (${trackerBody('mirrorStanding: async (id, standing) => { written.push([id, standing]); },')});`
		);
		signedInAz();
		const adapters = await makeAdapters(
			config({
				tracker: { type: 'module', path: './mirrors.mjs' },
				codeHost: { ...repos, organization: 'other' }
			}),
			dir,
			env()
		);
		await adapters.tracker.mirrorStanding?.('7', 'building');
		const loaded = await importModule('./mirrors.mjs', dir);
		expect(loaded.written).toEqual([['7', 'building']]);
	});

	it('loads a module Tracker that lacks it, and leaves it off, so it never writes a status', async () => {
		moduleFile('reads.mjs', `export const createTracker = () => (${trackerBody()});`);
		const adapters = await makeAdapters(
			config({ tracker: { type: 'module', path: './reads.mjs' }, codeHost: repos }),
			dir,
			env()
		);
		expect('mirrorStanding' in adapters.tracker).toBe(false);
	});

	it('refuses a module whose mirrorStanding is not a function', async () => {
		moduleFile(
			'bad.mjs',
			`export const createTracker = () => (${trackerBody('mirrorStanding: 1,')});`
		);
		expect(await refusal(config({ tracker: { type: 'module', path: './bad.mjs' } }))).toBe(
			'factory.json: tracker: createTracker in ./bad.mjs returned a Tracker whose mirrorStanding is not a function'
		);
	});
});

describe('makeAdapters and statusNote', () => {
	it('keeps it on a Tracker whose references it rewrites for Azure Repos', async () => {
		const ado = new FakeAzureDevOps('contoso', 'Fabrikam', 'ann@contoso.com');
		const adapters = await makeAdapters(
			config({ tracker: boards('contoso'), codeHost: { ...repos, organization: 'other' } }),
			dir,
			env(),
			{ request: ado.request }
		);
		signedInAz();
		expect(typeof adapters.tracker.statusNote).toBe('function');
	});

	it('loads a module Tracker that lacks it, and leaves it off', async () => {
		moduleFile('reads.mjs', `export const createTracker = () => (${trackerBody()});`);
		const adapters = await makeAdapters(
			config({ tracker: { type: 'module', path: './reads.mjs' }, codeHost: repos }),
			dir,
			env()
		);
		expect('statusNote' in adapters.tracker).toBe(false);
	});

	it('refuses a module whose statusNote is not a function', async () => {
		moduleFile('bad.mjs', `export const createTracker = () => (${trackerBody('statusNote: 1,')});`);
		expect(await refusal(config({ tracker: { type: 'module', path: './bad.mjs' } }))).toBe(
			'factory.json: tracker: createTracker in ./bad.mjs returned a Tracker whose statusNote is not a function'
		);
	});
});

describe('makeAdapters and closeFeature', () => {
	it('keeps it on a Tracker whose references it rewrites for Azure Repos', async () => {
		const ado = new FakeAzureDevOps('contoso', 'Fabrikam', 'ann@contoso.com');
		const adapters = await makeAdapters(
			config({ tracker: boards('contoso'), codeHost: { ...repos, organization: 'other' } }),
			dir,
			env(),
			{ request: ado.request }
		);
		signedInAz();
		expect(typeof adapters.tracker.closeFeature).toBe('function');
	});

	it('loads a module Tracker that lacks it, and leaves it off', async () => {
		moduleFile('reads.mjs', `export const createTracker = () => (${trackerBody()});`);
		const adapters = await makeAdapters(
			config({ tracker: { type: 'module', path: './reads.mjs' }, codeHost: repos }),
			dir,
			env()
		);
		expect('closeFeature' in adapters.tracker).toBe(false);
	});

	it('refuses a module whose closeFeature is not a function', async () => {
		moduleFile(
			'bad.mjs',
			`export const createTracker = () => (${trackerBody('closeFeature: 1,')});`
		);
		expect(await refusal(config({ tracker: { type: 'module', path: './bad.mjs' } }))).toBe(
			'factory.json: tracker: createTracker in ./bad.mjs returned a Tracker whose closeFeature is not a function'
		);
	});
});

describe('makeAdapters and rewriteFeature', () => {
	it('keeps it on a Tracker whose references it rewrites for Azure Repos', async () => {
		const ado = new FakeAzureDevOps('contoso', 'Fabrikam', 'ann@contoso.com');
		const adapters = await makeAdapters(
			config({ tracker: boards('contoso'), codeHost: { ...repos, organization: 'other' } }),
			dir,
			env(),
			{ request: ado.request }
		);
		signedInAz();
		expect(typeof adapters.tracker.rewriteFeature).toBe('function');
	});

	it('loads a module Tracker that lacks it, and leaves it off', async () => {
		moduleFile('reads.mjs', `export const createTracker = () => (${trackerBody()});`);
		const adapters = await makeAdapters(
			config({ tracker: { type: 'module', path: './reads.mjs' }, codeHost: repos }),
			dir,
			env()
		);
		expect('rewriteFeature' in adapters.tracker).toBe(false);
	});

	it('refuses a module whose rewriteFeature is not a function', async () => {
		moduleFile(
			'bad.mjs',
			`export const createTracker = () => (${trackerBody('rewriteFeature: 1,')});`
		);
		expect(await refusal(config({ tracker: { type: 'module', path: './bad.mjs' } }))).toBe(
			'factory.json: tracker: createTracker in ./bad.mjs returned a Tracker whose rewriteFeature is not a function'
		);
	});
});
