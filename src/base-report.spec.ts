// The report Feature: what the Tracker holds after the run's Base runs are recorded, over FakeTracker and FakeCodeHost.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { baseRuns, type BaseRun } from './base-run.js';
import {
	BASE_RED_MARKER,
	gitBaseBranch,
	reportBaseRuns,
	type BaseBranch,
	type BaseReport,
	type ReportSeams
} from './base-report.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { FakeTracker } from './fakes/tracker.js';
import type { Tracker } from './tracker.js';

const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
const C = 'c'.repeat(40);
const OTHER = 'f'.repeat(40);

// the base branch's history, oldest first: its head is the last commit, and a commit off it is a bot's
const history = (...commits: string[]): BaseBranch => ({
	head: () => Promise.resolve(commits.at(-1) ?? null),
	contains: (ancestor, of) => {
		const at = commits.indexOf(of);
		return Promise.resolve(
			at >= 0 && commits.indexOf(ancestor) >= 0 && commits.indexOf(ancestor) <= at
		);
	}
});

const red = (base: string, ...tests: string[]): BaseRun => ({ base, outcome: 'red', tests });
const green = (base: string): BaseRun => ({ base, outcome: 'green' });

function world(
	over: Partial<Pick<ReportSeams, 'tracker' | 'codeHost' | 'base' | 'repo'>> = {},
	said: string[] = []
) {
	const tracker = new FakeTracker();
	const host = new FakeCodeHost();
	const store = baseRuns();
	const report: BaseReport = reportBaseRuns(store, {
		tracker,
		codeHost: host,
		repo: 'o/app',
		branch: 'main',
		base: history(A, B, C),
		say: (line) => said.push(line),
		...over
	});
	// a Base run the store records, as a build's `of` does
	const record = async (run: BaseRun) => {
		await store.of(run.base, () => Promise.resolve(run));
		await report.settled();
	};
	return { tracker, host, store, record, said };
}

const reports = (tracker: FakeTracker) =>
	[...tracker.items.values()].filter((i) => i.body.includes(BASE_RED_MARKER));

describe('the report Feature of a red base', () => {
	it('is opened by a red Base run, with the marker, the base commit and the failing tests, and carries no Go and no assignee', async () => {
		const { tracker, record } = world();
		await record(red(C, 'src/a.spec.ts > a', 'src/b.spec.ts > b'));
		const [made] = reports(tracker);
		expect(reports(tracker)).toHaveLength(1);
		expect(made?.body.startsWith(BASE_RED_MARKER)).toBe(true);
		expect(made?.body).toContain(C);
		expect(made?.body).toContain('`src/a.spec.ts > a`');
		expect(made?.body).toContain('`src/b.spec.ts > b`');
		expect(made?.body).toContain('main');
		expect(made?.signals).toEqual([]);
		expect(made?.assignees).toEqual([]);
		expect(made?.open).toBe(true);
	});

	it('is rewritten, never made twice, when a later Base run is red on a new commit or on other tests', async () => {
		const { tracker, record } = world({ base: history(A, B, C) });
		await record(red(B, 'a'));
		const [first] = reports(tracker);
		await record(red(C, 'a', 'b'));
		expect(reports(tracker)).toHaveLength(1);
		const [only] = reports(tracker);
		expect(only?.id).toBe(first?.id);
		expect(only?.body).toContain(C);
		expect(only?.body).not.toContain(B);
		expect(only?.body).toContain('`b`');
	});

	it('is found again by its marker after the run that made it, and rewritten', async () => {
		const tracker = new FakeTracker();
		const earlier = world({ tracker });
		await earlier.record(red(B, 'a'));
		earlier.store.drop();
		const later = world({ tracker });
		await later.record(red(C, 'a'));
		expect(reports(tracker)).toHaveLength(1);
		expect(reports(tracker)[0]?.body).toContain(C);
	});

	it('keeps one report for each repo on a Tracker the repos share', async () => {
		const tracker = new FakeTracker();
		const one = world({ tracker });
		const two = world({ tracker });
		await one.record(red(C, 'a'));
		await two.record(red(C, 'a'));
		expect(reports(tracker)).toHaveLength(1);
	});

	it('is not made again while a search of the Tracker does not show the one just made', async () => {
		const tracker = new FakeTracker();
		let lagging = true;
		const lagged = Object.assign(Object.create(tracker) as FakeTracker, {
			featuresFrom: async (source: string) => (lagging ? [] : tracker.featuresFrom(source))
		});
		const { record } = world({ tracker: lagged });
		await record(red(B, 'a'));
		await record(red(C, 'a'));
		expect(reports(tracker)).toHaveLength(1);
		lagging = false;
	});

	it('ignores a red Base run on a commit the base branch does not hold, such as a bot branch', async () => {
		const { tracker, record } = world();
		await record(red(OTHER, 'a'));
		expect(reports(tracker)).toHaveLength(0);
	});

	it('is not rewritten to an older base than the one it names', async () => {
		const { tracker, record } = world();
		await record(red(C, 'a'));
		await record(red(A, 'z'));
		expect(reports(tracker)[0]?.body).toContain(C);
		expect(reports(tracker)[0]?.body).not.toContain('`z`');
	});

	it('changes nothing for a Base run that could not answer', async () => {
		const { tracker, record } = world();
		for (const reason of ['setup', 'broken', 'unnamed'] as const) {
			await record({ base: C, outcome: 'none', reason });
		}
		expect(tracker.items.size).toBe(0);
		await record(red(B, 'a'));
		const before = reports(tracker)[0];
		await record({ base: C, outcome: 'none', reason: 'broken' });
		expect(reports(tracker)[0]).toEqual(before);
	});

	it('says in its body that the cause is this machine when the Code host’s checks pass on the commit', async () => {
		const { tracker, host, record } = world();
		host.setCommitChecks(C, 'passed');
		await record(red(C, 'a'));
		expect(host.commitCheckReads).toEqual([C]);
		expect(reports(tracker)[0]?.body).toMatch(/checks pass on this commit.*this machine/);
	});

	it('says what the Code host’s checks say when they fail, are pending or are none', async () => {
		for (const [state, text] of [
			['failed', 'fail on this commit too'],
			['pending', 'have not finished'],
			['none', 'has no checks']
		] as const) {
			const { tracker, host, record } = world();
			host.setCommitChecks(C, state);
			await record(red(C, 'a'));
			const [made] = reports(tracker);
			expect(made?.body).toContain(text);
			expect(made?.body).not.toContain('this machine');
		}
	});

	it('claims nothing about the Code host’s checks on a Code host without the capability, or one that cannot read them', async () => {
		for (const codeHost of [
			{},
			{ commitChecks: () => Promise.reject(new Error('gh is not on the PATH')) }
		]) {
			const { tracker, record } = world({ codeHost });
			await record(red(C, 'a'));
			const [made] = reports(tracker);
			expect(made?.body).toContain('red');
			expect(made?.body).not.toMatch(/Code host/);
			expect(made?.body).not.toContain('this machine');
		}
	});

	it('rewrites the body once the Code host’s checks change, with the same commit and tests', async () => {
		const tracker = new FakeTracker();
		const host = new FakeCodeHost();
		host.setCommitChecks(C, 'pending');
		await world({ tracker, codeHost: host }).record(red(C, 'a'));
		host.setCommitChecks(C, 'passed');
		await world({ tracker, codeHost: host }).record(red(C, 'a'));
		expect(reports(tracker)).toHaveLength(1);
		expect(reports(tracker)[0]?.body).toContain('this machine');
	});
});

describe('the report Feature of a base that runs green', () => {
	it('is closed by a green Base run on the head of the base branch', async () => {
		const { tracker, record } = world();
		await record(red(B, 'a'));
		const [made] = reports(tracker);
		await record(green(C));
		expect(tracker.items.get(made?.id ?? '')?.open).toBe(false);
		expect(tracker.items.get(made?.id ?? '')?.body).toContain('green');
		expect(tracker.items.get(made?.id ?? '')?.body).toContain(BASE_RED_MARKER);
	});

	it('is a new Feature when the base goes red again after it was closed', async () => {
		const { tracker, record } = world({ base: history(A, B, C) });
		await record(red(B, 'a'));
		await record(green(C));
		expect(reports(tracker).map((i) => i.open)).toEqual([false]);
		const again = world({ tracker, base: history(A, B, C, OTHER) });
		await again.record(red(OTHER, 'a'));
		expect(reports(tracker).map((i) => i.open)).toEqual([false, true]);
	});

	it('is left alone by a green Base run on a commit that is not the head', async () => {
		const { tracker, record } = world();
		await record(red(B, 'a'));
		await record(green(A));
		expect(reports(tracker)[0]?.open).toBe(true);
		expect(reports(tracker)[0]?.body).not.toContain('The base is green');
	});

	it('stays open, with a body that says the base is green, once it carries the Go', async () => {
		const { tracker, record } = world();
		await record(red(B, 'a'));
		const [made] = reports(tracker);
		await tracker.addSignal(made?.id ?? '', 'go');
		await record(green(C));
		const now = tracker.items.get(made?.id ?? '');
		expect(now?.open).toBe(true);
		expect(now?.body).toContain('The base is green');
		expect(now?.body).toContain('carries the Go');
		expect(now?.signals).toEqual(['go']);
	});

	it('is rewritten to say the base is green on a Tracker that cannot close', async () => {
		const tracker = new FakeTracker();
		const { closeFeature: _closes, ...cannot } = tracker;
		const lacks = Object.assign(Object.create(tracker) as FakeTracker, cannot, {
			closeFeature: undefined
		}) as Tracker;
		const { record } = world({ tracker: lacks });
		await record(red(B, 'a'));
		await record(green(C));
		const [made] = reports(tracker);
		expect(made?.open).toBe(true);
		expect(made?.body).toContain('The base is green');
		expect(made?.body).toContain('cannot close');
	});

	it('is left open, with the base said green, and the fault said, when the Tracker refuses to close it', async () => {
		const said: string[] = [];
		const tracker = new FakeTracker();
		const refusing = Object.assign(Object.create(tracker) as FakeTracker, {
			closeFeature: () => Promise.reject(new Error('the work item type has no completed state'))
		});
		const { record } = world({ tracker: refusing }, said);
		await record(red(B, 'a'));
		await record(green(C));
		expect(reports(tracker)[0]?.open).toBe(true);
		expect(reports(tracker)[0]?.body).toContain('refused to close');
		expect(said.join('\n')).toContain('no completed state');
	});

	it('does nothing when no report is open', async () => {
		const { tracker, record } = world();
		await record(green(C));
		expect(tracker.items.size).toBe(0);
	});

	it('closes only its own repo’s report, and no Feature that is no report', async () => {
		const tracker = new FakeTracker().add({ id: '1', title: 'Other' });
		await world({ tracker, repo: 'o/other' }).record(red(B, 'a'));
		const mine = world({ tracker });
		await mine.record(red(B, 'a'));
		await mine.record(green(C));
		const byRepo = reports(tracker).map((i) => [i.body.includes('key=o/app'), i.open]);
		expect(byRepo).toEqual([
			[false, true],
			[true, false]
		]);
		expect(tracker.items.get('1')?.open).toBe(true);
	});
});

describe('a Tracker that cannot hold the report', () => {
	it('makes nothing, and says so once, on a Tracker without createFeature or featuresFrom', async () => {
		const said: string[] = [];
		const tracker = new FakeTracker();
		const bare = Object.assign(Object.create(tracker) as FakeTracker, {
			featuresFrom: undefined
		}) as Tracker;
		const { record } = world({ tracker: bare }, said);
		await record(red(B, 'a'));
		await record(red(B, 'a'));
		expect(tracker.items.size).toBe(0);
		expect(said.filter((l) => l.includes('cannot make the report Feature'))).toHaveLength(1);
	});

	it('says a fault of the Tracker and goes on, so the build that recorded the Base run is not stopped', async () => {
		const said: string[] = [];
		const tracker = new FakeTracker();
		let broken = true;
		const failing = Object.assign(Object.create(tracker) as FakeTracker, {
			createFeature: (text: { title: string; body: string }) =>
				broken ? Promise.reject(new Error('API rate limit exceeded')) : tracker.createFeature(text)
		});
		const { record, store } = world({ tracker: failing }, said);
		await expect(record(red(B, 'a'))).resolves.toBeUndefined();
		expect(said.join('\n')).toContain('API rate limit exceeded');
		broken = false;
		await store.of(C, () => Promise.resolve(red(C, 'a')));
		expect(store.recorded(C)?.outcome).toBe('red');
	});
});

describe('the base branch of a real checkout', () => {
	const dir = mkdtempSync(join(tmpdir(), 'nightjar-base-report-'));
	afterAll(() => rmSync(dir, { recursive: true, force: true }));
	const config = join(dir, 'gitconfig');
	writeFileSync(config, '[gc]\n\tauto = 0\n[maintenance]\n\tauto = false\n');
	const env = {
		...process.env,
		GIT_CONFIG_GLOBAL: config,
		GIT_CONFIG_NOSYSTEM: '1',
		GIT_AUTHOR_NAME: 'Test',
		GIT_AUTHOR_EMAIL: 'test@example.com',
		GIT_COMMITTER_NAME: 'Test',
		GIT_COMMITTER_EMAIL: 'test@example.com'
	};
	const sh = (...args: string[]) =>
		execFileSync('git', args, { env, encoding: 'utf8', stdio: 'pipe' }).trim();
	const commit = (where: string, message: string) => {
		sh('-C', where, 'commit', '-q', '--allow-empty', '-m', message);
		return sh('-C', where, 'rev-parse', 'HEAD');
	};

	it('reads the head of the remote branch as fetched now, and tells which commits it holds', async () => {
		sh('init', '-q', '--bare', '-b', 'main', join(dir, 'origin.git'));
		sh('clone', '-q', join(dir, 'origin.git'), join(dir, 'app'));
		sh('clone', '-q', join(dir, 'origin.git'), join(dir, 'other'));
		const app = join(dir, 'app');
		const first = commit(app, 'first');
		sh('-C', app, 'push', '-q', 'origin', 'main');
		const branch = gitBaseBranch(app, 'main', env);
		expect(await branch.head()).toBe(first);

		// another checkout pushes, and the head is the one fetched now
		const other = join(dir, 'other');
		sh('-C', other, 'pull', '-q', 'origin', 'main');
		const second = commit(other, 'second');
		sh('-C', other, 'push', '-q', 'origin', 'main');
		expect(await branch.head()).toBe(second);
		expect(await branch.contains(first, second)).toBe(true);
		expect(await branch.contains(second, first)).toBe(false);

		// a commit on a side branch is not on the base branch
		sh('-C', app, 'checkout', '-q', '-b', 'bot', first);
		const side = commit(app, 'side');
		expect(await branch.contains(side, second)).toBe(false);
	});

	it('has no head for a branch the remote does not have', async () => {
		expect(await gitBaseBranch(join(dir, 'app'), 'nowhere', env).head()).toBeNull();
	});
});
