// The pieces of the run's repos a spec can reach alone; a run that builds in two repos end to end is in many-repos.spec.ts.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fromPartial } from '@total-typescript/shoehorn';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { NightjarDraft } from './code-host.js';
import type { Config } from './config.js';
import { DEFAULT_MARK, DEFAULT_SIGNAL_NAMES as DEFAULT_SIGNALS } from './signals.js';
import { ledgerPath, readEntries } from './ledger.js';
import { recordRepo } from './repo-record.js';
import { acrossRepos, disagreement, RunRepos, runLedgers, type RepoWork } from './repos.js';
import type { Entry } from './spend.js';

// the Home repo's Tracker, as its own type so a case can change one field of it
const BOARDS: Extract<NonNullable<Config['tracker']>, { type: 'azure-devops' }> = {
	type: 'azure-devops',
	organization: 'contoso',
	project: 'Fabrikam',
	featureType: 'Product Backlog Item'
};
const HOME: Config = {
	tracker: BOARDS,
	codeHost: { type: 'azure-devops', organization: 'contoso', project: 'Fabrikam', repo: 'app' },
	check: 'make check',
	allowedCommands: [],
	signals: DEFAULT_SIGNALS,
	mark: DEFAULT_MARK,
	issueStatus: false
};
const other = (change: Partial<Config> = {}): Config => ({
	...HOME,
	codeHost: { type: 'azure-devops', organization: 'contoso', project: 'Fabrikam', repo: 'other' },
	...change
});
const NAME = 'contoso/Fabrikam/other';

describe('whether a repo’s factory.json agrees with the Home repo’s', () => {
	it('agrees when it names the same Tracker and Signals, and itself as its Code host, whatever the case', () => {
		expect(disagreement(HOME, other(), NAME)).toBeNull();
		expect(disagreement(HOME, other(), 'Contoso/fabrikam/Other')).toBeNull();
	});

	it.each([
		[
			'another Tracker',
			other({ tracker: fromPartial<Config['tracker']>({ type: 'github' }) }),
			"its factory.json names the Tracker `github`, and the Home repo's names `azure-devops`"
		],
		[
			'another organization',
			other({ tracker: { ...BOARDS, organization: 'adatum' } }),
			"its factory.json names the organization `adatum`, and the Home repo's names `contoso`"
		],
		[
			'another project',
			other({ tracker: { ...BOARDS, project: 'Tailspin' } }),
			"its factory.json names the project `Tailspin`, and the Home repo's names `Fabrikam`"
		],
		[
			'another Signal name',
			other({ signals: { ...DEFAULT_SIGNALS, working: 'busy' } }),
			"its factory.json names the working Signal `busy`, and the Home repo's names `agent-working`"
		],
		[
			'another featureType',
			other({ tracker: { ...BOARDS, featureType: 'Epic' } }),
			"its factory.json names the featureType `Epic`, and the Home repo's names `Product Backlog Item`"
		],
		[
			'trusted logins where the Home repo keeps the Tracker’s default',
			other({ trusted: ['ann@contoso.com'] }),
			'its factory.json has `trusted` ["ann@contoso.com"], and the Home repo\'s has no `trusted`'
		],
		[
			'a Code host on another repo',
			other({ codeHost: { ...HOME.codeHost } }),
			"its factory.json's codeHost names `contoso/Fabrikam/app`, not this repo"
		]
	])('does not when it names %s', (_name, own, why) => {
		expect(disagreement(HOME, own, NAME)).toBe(why);
	});

	it('agrees on a featureType and trusted logins named in another case, and logins in another order', () => {
		const home: Config = { ...HOME, trusted: ['ann@contoso.com', 'bea@contoso.com'] };
		const own = other({
			tracker: { ...BOARDS, featureType: 'product backlog item' },
			trusted: ['BEA@contoso.com', 'ann@contoso.com']
		});
		expect(disagreement(home, own, NAME)).toBeNull();
	});

	it.each([
		[
			'a narrower list',
			['ann@contoso.com'],
			'its factory.json has `trusted` ["ann@contoso.com"], and the Home repo\'s has `trusted` ["ann@contoso.com","bea@contoso.com"]'
		],
		[
			'no list, which keeps the Tracker’s default',
			undefined,
			'its factory.json has no `trusted`, and the Home repo\'s has `trusted` ["ann@contoso.com","bea@contoso.com"]'
		],
		[
			'an empty list',
			[],
			'its factory.json has `trusted` [], and the Home repo\'s has `trusted` ["ann@contoso.com","bea@contoso.com"]'
		]
	])('does not when its trusted logins are %s', (_name, trusted, why) => {
		const home: Config = { ...HOME, trusted: ['ann@contoso.com', 'bea@contoso.com'] };
		const own: Config = { ...other(), ...(trusted === undefined ? {} : { trusted }) };
		expect(disagreement(home, own, NAME)).toBe(why);
	});

	it('lets each repo name its own trusted checks', () => {
		const own = other({
			codeHost: {
				type: 'azure-devops',
				organization: 'contoso',
				project: 'Fabrikam',
				repo: 'other',
				trustedChecks: ['sonar']
			}
		});
		expect(disagreement(HOME, own, NAME)).toBeNull();
	});
});

// GitHub with tracker.reach "owner" (docs/adr/0026)
describe('whether a GitHub repo’s factory.json agrees with the Home repo’s', () => {
	const GH_HOME: Config = {
		...HOME,
		tracker: { type: 'github', repo: 'o/r', reach: 'owner' },
		codeHost: { type: 'github', repo: 'o/r' }
	};
	const mine = (change: Partial<Config> = {}): Config => ({
		...GH_HOME,
		tracker: { type: 'github' },
		codeHost: { type: 'github' },
		...change
	});

	it('agrees when it names the same Signals and itself, or no repo, as its Code host; its tracker.repo of the owner and its reach are its own', () => {
		expect(disagreement(GH_HOME, mine(), 'o/other')).toBeNull();
		expect(
			disagreement(GH_HOME, mine({ codeHost: { type: 'github', repo: 'O/Other' } }), 'o/other')
		).toBeNull();
		expect(
			disagreement(
				GH_HOME,
				mine({ tracker: { type: 'github', repo: 'o/issues', reach: 'repo' } }),
				'o/other'
			)
		).toBeNull();
	});

	it.each([
		[
			'a Tracker of another owner',
			mine({ tracker: { type: 'github', repo: 'p/issues' } }),
			"its factory.json's tracker.repo names the owner `p`, and the run builds in the repos of `o`"
		],
		[
			'a Code host on another repo',
			mine({ codeHost: { type: 'github', repo: 'o/r' } }),
			"its factory.json's codeHost names `o/r`, not this repo"
		],
		[
			'Azure Repos as its Code host',
			mine({ codeHost: { ...HOME.codeHost } }),
			"its factory.json's codeHost is `azure-devops`, not GitHub"
		],
		[
			'another Signal name',
			mine({ signals: { ...DEFAULT_SIGNALS, go: 'build-it' } }),
			"its factory.json names the go Signal `build-it`, and the Home repo's names `factory-go`"
		]
	])('does not when it names %s', (_name, own, why) => {
		expect(disagreement(GH_HOME, own, 'o/other')).toBe(why);
	});
});

describe('the ledgers of every repo a run builds in', () => {
	let home: string;
	beforeEach(() => {
		home = mkdtempSync(join(tmpdir(), 'nightjar-ledgers-'));
	});
	afterEach(() => rmSync(home, { recursive: true, force: true }));

	const line = (repo: string, at: string, costUsd: number): Entry => ({
		at,
		repo,
		feature: '1',
		ticket: null,
		branch: 'factory/1-x',
		step: 'build',
		session: at,
		costUsd,
		outcome: 'built'
	});

	it('writes each line to its own repo’s ledger, and reads every repo’s, the recorded ones too, oldest first', () => {
		const app = join(home, 'app');
		const otherRoot = join(home, 'other');
		const earlier = join(home, 'earlier');
		mkdirSync(earlier);
		const store = runLedgers({
			homeRoot: app,
			homeDir: home,
			roots: new Map([
				['o/app', app],
				['o/other', otherRoot]
			])
		});
		store.append(line('o/other', '2026-12-02T10:00:00.000Z', 2));
		store.append(line('o/app', '2026-12-02T09:00:00.000Z', 1));
		// a repo no map names goes to the Home repo's
		store.append(line('o/unknown', '2026-12-02T11:00:00.000Z', 4));
		// a repo an earlier run built in, which only the record names
		recordRepo(home, { name: 'o/earlier', root: earlier });
		runLedgers({ homeRoot: earlier, homeDir: home, roots: new Map() }).append(
			line('o/earlier', '2026-12-02T08:00:00.000Z', 8)
		);
		expect(readEntries(ledgerPath(otherRoot)).map((e) => e.costUsd)).toEqual([2]);
		expect(readEntries(ledgerPath(app)).map((e) => e.costUsd)).toEqual([1, 4]);
		expect(store.read().map((e) => e.costUsd)).toEqual([8, 1, 2, 4]);
	});
});

describe('a repo a Feature names that the run cannot build in', () => {
	let home: string;
	beforeEach(() => {
		home = mkdtempSync(join(tmpdir(), 'nightjar-refused-'));
	});
	afterEach(() => rmSync(home, { recursive: true, force: true }));

	// what the run refuses the repo for, whose one commit holds `config` as its factory.json; `spelled` null is a repo the Code host does not have
	async function refusal(config: string | null, spelled: string | null = 'other') {
		const origin = join(home, 'origin');
		mkdirSync(origin);
		writeFileSync(join(origin, config === null ? 'README.md' : 'factory.json'), config ?? 'x');
		const git = (...args: string[]) => execFileSync('git', args, { cwd: origin, stdio: 'pipe' });
		git('init', '-q', '-b', 'main');
		git('add', '-A');
		const as = ['-c', 'user.name=t', '-c', 'user.email=t@example.test'];
		git(...as, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'one');
		const repos = new RunRepos({
			home: fromPartial({ config: HOME, name: 'contoso/Fabrikam/app' }),
			homeDir: home,
			env: process.env,
			sibling: () =>
				fromPartial({
					repoName: NAME,
					remote: () => Promise.resolve(origin),
					spelled: () => Promise.resolve(spelled)
				}),
			make: () => fromPartial({ setup: {} })
		});
		return (await repos.forFeature('**Repo:** other')).setup.refused;
	}

	it('says which of the lines that cannot be used it is, so the comment has the words for it', async () => {
		expect((await refusal(null, null))?.unusable).toEqual({ kind: 'unseenRepo', named: NAME });
	});

	it('tells a repo with no factory.json from one whose factory.json cannot be read', async () => {
		expect((await refusal(null))?.unusable).toEqual({ kind: 'repoWithoutConfig', repo: NAME });
		rmSync(home, { recursive: true, force: true });
		mkdirSync(home);
		expect((await refusal('{'))?.unusable).toMatchObject({ kind: 'repoConfig', repo: NAME });
	});

	it('says where its factory.json differs from the Home repo’s', async () => {
		const own = other({ signals: { ...DEFAULT_SIGNALS, go: 'go-now' } });
		const { mark: _, ...written } = own;
		const got = await refusal(JSON.stringify(written));
		expect(got?.unusable).toMatchObject({
			kind: 'repoDiffers',
			repo: NAME,
			home: 'contoso/Fabrikam/app'
		});
		expect(got?.why).toContain('go-now');
	});
});

describe('a pass over the drafts of every repo', () => {
	const draft = (id: number) =>
		fromPartial<NightjarDraft>({ pull: { id, url: `u/${String(id)}` } });
	const work = (root: string) => fromPartial<RepoWork>({ root });

	it('lists each repo’s drafts that its pass keeps, and gives back the pass and the work of the repo a draft is in', async () => {
		const passes = new Map([
			['/app', { drafts: () => Promise.resolve([draft(1), draft(2)]), name: 'app' }],
			['/other', { drafts: () => Promise.resolve([draft(3)]), name: 'other' }]
		]);
		const across = acrossRepos(
			{ known: () => Promise.resolve([work('/app'), work('/off'), work('/other')]) },
			(w) => passes.get(w.root) ?? null,
			(_pass, d) => d.pull.id !== 2
		);
		const listed = await across.drafts();
		expect(listed.map((d) => d.pull.id)).toEqual([1, 3]);
		expect(listed.map((d) => across.owner(d).name)).toEqual(['app', 'other']);
		expect(listed.map((d) => across.repo(d).root)).toEqual(['/app', '/other']);
		expect(() => across.owner(draft(9))).toThrow('no repo of this run lists u/9');
		expect(() => across.repo(draft(9))).toThrow('no repo of this run lists u/9');
	});
});
