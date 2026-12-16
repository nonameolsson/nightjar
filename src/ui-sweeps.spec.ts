// What the page reads of the Sweeps (docs/adr/0023): each open Sweep from a fake Tracker, and for each Feature under it the draft, Pull checks and release state from a fake Code host per repo. The grid they feed is specced at the page, in ui-fleet-sweeps.spec.ts.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { featureMarker } from './build.js';
import type { Pull } from './code-host.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { FakeTracker } from './fakes/tracker.js';
import { fileLogbook } from './logbook.js';
import { markPublished } from './publish.js';
import { repoLine, sameRepo } from './repo-line.js';
import { sweepsReader, watchSweeps, type SweepRead } from './ui-sweeps.js';
import type { SweepAccess } from './ui-tracker.js';

const HOME = 'contoso/Fabrikam/app';
const API = 'contoso/Fabrikam/api';
const WEB = 'contoso/Fabrikam/web';
const SHOP = 'contoso/Fabrikam/shop';

const at = new Date(Date.UTC(2026, 10, 10, 9, 0));

let roots: Map<string, string>;
let hosts: Map<string, FakeCodeHost>;
beforeEach(() => {
	roots = new Map();
	hosts = new Map();
	for (const repo of [HOME, API, WEB, SHOP]) {
		roots.set(repo, mkdtempSync(join(tmpdir(), 'nightjar-sweeps-')));
		hosts.set(repo, new FakeCodeHost());
	}
});
afterEach(() => {
	for (const root of roots.values()) rmSync(root, { recursive: true, force: true });
});

const host = (repo: string): FakeCodeHost => {
	const found = hosts.get(repo);
	if (found === undefined) throw new Error(`no host for ${repo}`);
	return found;
};

// the Feature's draft pull request in its repo; `logged` is a Logbook line of that repo's .factory/ that shows it opened, which a pull request that left the open list is found by
async function drafted(repo: string, feature: string): Promise<Pull> {
	const pull = await host(repo).createDraft({
		title: `Feature ${feature}`,
		head: `factory/${feature}-x`,
		base: 'main',
		body: `Nightjar built #${feature}.\n\n${featureMarker(feature)}`
	});
	const root = roots.get(repo);
	if (root === undefined) throw new Error(`no root for ${repo}`);
	fileLogbook(root).write({
		at: at.toISOString(),
		feature,
		kind: 'pullOpened',
		url: pull.url,
		created: true
	});
	return pull;
}

// A Sweep over the repos with a Feature in each, as `nightjar sweep` leaves it
function tracker(): FakeTracker {
	const t = new FakeTracker('ann', () => at);
	t.add({
		id: '40',
		title: 'Rename the header',
		body: '**Repos:** app, api, shop\n\nRename it.',
		children: ['41', '50', '51', '52', '53']
	});
	t.add({ id: '41', title: 'Rename it' });
	// the Features, each with its Repo line; web is no longer on the Sweep's line
	t.add({ id: '50', title: 'Rename the header: app', body: repoLine(HOME), children: ['54'] });
	t.add({ id: '51', title: 'Rename the header: api', body: repoLine(API), children: ['55'] });
	t.add({ id: '52', title: 'Rename the header: web', body: repoLine(WEB), children: ['56'] });
	t.add({ id: '53', title: 'Rename the header: shop', body: repoLine('shop'), children: ['57'] });
	for (const id of ['54', '55', '56', '57']) t.add({ id, title: `Ticket ${id}` });
	return t;
}

const sourceOf = (t: FakeTracker, reachable: readonly string[] = [HOME, API, WEB, SHOP]) => {
	const access: SweepAccess = {
		tracker: t,
		home: HOME,
		codeHostOf: (repo) => {
			const known = reachable.find((r) => sameRepo(r, repo));
			return known === undefined ? undefined : host(known);
		}
	};
	return {
		access,
		rootOf: (repo: string) => [...roots].find(([name]) => sameRepo(name, repo))?.[1] ?? null
	};
};

const rowOf = (sweep: SweepRead | undefined, feature: string) =>
	sweep?.rows.find((r) => r.feature === feature);

describe('reading the Sweeps', () => {
	it('gives one row per Feature under a Sweep, with its repo and whether the Sweep still lists it', async () => {
		const [sweep, ...rest] = await sweepsReader(sourceOf(tracker()))();
		expect(rest).toEqual([]);
		expect(sweep?.id).toBe('40');
		expect(sweep?.title).toBe('Rename the header');
		expect(sweep?.rows.map((r) => [r.feature, r.repo, r.inSweep])).toEqual([
			['50', HOME, true],
			['51', API, true],
			['52', WEB, false],
			['53', 'shop', true]
		]);
		// the Sweep's own Ticket is no row
		expect(rowOf(sweep, '41')).toBeUndefined();
	});

	it('leaves out a closed Sweep and an item with no Repos line', async () => {
		const t = tracker();
		t.add({ id: '60', title: 'Done', body: '**Repos:** app', open: false });
		t.add({ id: '61', title: 'A Feature', body: repoLine(HOME), children: ['62'] });
		t.add({ id: '62', title: 'Its Ticket' });
		expect((await sweepsReader(sourceOf(t))()).map((s) => s.id)).toEqual(['40']);
	});

	it('says no draft, no checks and no release for a Feature with no pull request yet', async () => {
		const sweep = (await sweepsReader(sourceOf(tracker()))())[0];
		for (const row of sweep?.rows ?? []) {
			expect([row.draft, row.checks, row.release]).toEqual([null, null, null]);
		}
	});

	it('reads a draft whose Pull checks run, a draft whose checks are green, and a published one whose checks are red', async () => {
		const t = tracker();
		const pending = await drafted(HOME, '50');
		host(HOME).setChecks(pending, { pending: true, failed: [] });
		const green = await drafted(API, '51');
		host(API).setChecks(green, { pending: false, failed: [] });
		const red = await drafted(SHOP, '53');
		host(SHOP).setChecks(red, {
			pending: false,
			failed: [{ check: 'CI / test', job: 'test', step: 'run', logTail: 'boom' }]
		});
		// Nightjar published it: its body carries the mark, and it is out of draft
		await host(SHOP).editBody(red, markPublished(`Nightjar built #53.\n\n${featureMarker('53')}`));
		await host(SHOP).publish(red);
		const sweep = (await sweepsReader(sourceOf(t))())[0];
		expect(rowOf(sweep, '50')).toMatchObject({ draft: 'draft', checks: 'running', release: null });
		expect(rowOf(sweep, '51')).toMatchObject({ draft: 'draft', checks: 'green', release: null });
		expect(rowOf(sweep, '53')).toMatchObject({ draft: 'published', checks: 'red', release: null });
		// each with its address, so the grid links it whichever machine built it
		expect(rowOf(sweep, '50')?.url).toBe(pending.url);
		expect(rowOf(sweep, '53')?.url).toBe(red.url);
	});

	it('reads what else stands in an open draft’s way: a conflict with its base and a trusted request for changes', async () => {
		const t = tracker();
		const conflicting = await drafted(HOME, '50');
		host(HOME).setConflict(conflicting, 'yes');
		const asked = await drafted(API, '51');
		host(API).give(
			asked,
			{ kind: 'review', author: 'bea', trusted: true, body: 'Rename it.' },
			true
		);
		await drafted(SHOP, '53');
		const sweep = (await sweepsReader(sourceOf(t))())[0];
		expect(rowOf(sweep, '50')).toMatchObject({ conflict: true });
		expect(rowOf(sweep, '50')).not.toHaveProperty('changes');
		expect(rowOf(sweep, '51')).toMatchObject({ changes: true });
		expect(rowOf(sweep, '51')).not.toHaveProperty('conflict');
		// a draft with neither says neither
		expect(rowOf(sweep, '53')).not.toHaveProperty('conflict');
		expect(rowOf(sweep, '53')).not.toHaveProperty('changes');
	});

	it('reads a draft a person marked ready as published, its checks not known', async () => {
		const pull = await drafted(HOME, '50');
		host(HOME).markReady(pull);
		const sweep = (await sweepsReader(sourceOf(tracker()))())[0];
		expect(rowOf(sweep, '50')).toMatchObject({ draft: 'published', checks: null });
	});

	it('reads a merged pull request’s release: in release, not yet, or no release branch', async () => {
		const merged = await drafted(HOME, '50');
		host(HOME).merge(merged);
		host(HOME).setRelease(merged, 'in release');
		const waiting = await drafted(API, '51');
		host(API).merge(waiting);
		host(API).setRelease(waiting, 'not yet');
		const none = await drafted(SHOP, '53');
		host(SHOP).merge(none);
		const sweep = (await sweepsReader(sourceOf(tracker()))())[0];
		expect(rowOf(sweep, '50')).toMatchObject({
			draft: 'merged',
			checks: null,
			release: 'in release'
		});
		expect(rowOf(sweep, '51')).toMatchObject({ draft: 'merged', release: 'not yet' });
		expect(rowOf(sweep, '53')).toMatchObject({ draft: 'merged', release: 'no release branch' });
		// a merged one keeps the address its Logbook gave
		expect(rowOf(sweep, '50')?.url).toBe(merged.url);
	});

	it('reads a pull request closed without merging as closed, with no release to speak of', async () => {
		const pull = await drafted(WEB, '52');
		host(WEB).close(pull);
		const sweep = (await sweepsReader(sourceOf(tracker()))())[0];
		expect(rowOf(sweep, '52')).toMatchObject({ draft: 'closed', checks: null, release: null });
	});

	it('leaves a Feature’s cells blank where the page reaches no Code host for its repo', async () => {
		const pull = await drafted(API, '51');
		host(API).merge(pull);
		const sweep = (await sweepsReader(sourceOf(tracker(), [HOME]))())[0];
		expect(rowOf(sweep, '51')).toMatchObject({ draft: null, checks: null, release: null });
	});

	it('asks about a merged pull request once, and about a change in release never again, but asks again for one not yet in release', async () => {
		const done = await drafted(HOME, '50');
		host(HOME).merge(done);
		host(HOME).setRelease(done, 'in release');
		const later = await drafted(API, '51');
		host(API).merge(later);
		host(API).setRelease(later, 'not yet');
		const read = sweepsReader(sourceOf(tracker()));
		await read();
		host(API).setRelease(later, 'in release');
		const again = (await read())[0];
		expect(host(HOME).stateReads.get(done.id)).toBe(1);
		expect(host(HOME).releaseReads.get(done.id)).toBe(1);
		expect(host(API).stateReads.get(later.id)).toBe(1);
		expect(host(API).releaseReads.get(later.id)).toBe(2);
		expect(rowOf(again, '51')?.release).toBe('in release');
	});

	it('does not call a pull request closed when the open list could not be read', async () => {
		await drafted(HOME, '50');
		host(HOME).openPulls = () => Promise.reject(new Error('the Code host is down'));
		const sweep = (await sweepsReader(sourceOf(tracker()))())[0];
		expect(rowOf(sweep, '50')).toMatchObject({ draft: null, checks: null, release: null });
	});
});

describe('watching the Sweeps', () => {
	it('keeps the last grids and says why when a later read fails', async () => {
		let reading: () => Promise<SweepRead[]> = () =>
			Promise.resolve([{ id: '40', title: 'A', rows: [] }]);
		const changed = vi.fn();
		let tick: () => void = () => {};
		const watch = watchSweeps({
			read: () => reading(),
			changed,
			every: (_ms, run) => {
				tick = run;
				return () => {};
			},
			now: () => at
		});
		await watch.reading();
		expect(watch.known().reads.map((s) => s.id)).toEqual(['40']);
		expect(watch.known().fault).toBeNull();
		reading = () => Promise.reject(new Error('the Tracker is down'));
		tick();
		await watch.reading();
		expect(watch.known().reads.map((s) => s.id)).toEqual(['40']);
		expect(watch.known().fault).toEqual({ at: at.toISOString(), why: 'the Tracker is down' });
		expect(changed).toHaveBeenCalledTimes(2);
		watch.stop();
	});
});
