// What the page reads of the Code host for Pull request and Merged, and what it says for it, over a fake Code host and a fake Tracker; only the last spec starts a server, as the Measures' do.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ownLogin } from './fakes/login.js';
import { featureMarker, markConflictsHandedOver, markHandedOver } from './build.js';
import type { OpenPull, Pull } from './code-host.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { FakeTestMerges } from './fakes/test-merges.js';
import { GitHubCodeHost, type GitRunner } from './github/code-host.js';
import { failed } from './github/fake-gh.js';
import { FakeGitHub } from './github/fake-github.js';
import { FakeTracker } from './fakes/tracker.js';
import { fileSpend, ledgerPath } from './ledger.js';
import { fileLogbook } from './logbook.js';
import { publishMark } from './publish.js';
import type { TestMergesOf } from './queue.js';
import type { TestMergeAnswer } from './test-merges.js';
import { readFactory } from './status-reader.js';
import { StatusFile } from './status.js';
import { renderPanels, startUi, type Ui } from './ui.js';
import { NO_LINKS } from './ui-links.js';
import {
	pullsPath,
	pullFacts,
	pullsView,
	readCodeHost,
	readPulls,
	watchPulls,
	type CodeHostReader,
	type PullsKnown
} from './ui-pulls.js';
import { readUpcoming, shareOpenPulls, TRACKER_EVERY_MS, type TrackerLists } from './ui-tracker.js';

// the machine's own Claude login and its Pause never reach a page
ownLogin();
let root: string;
let ui: Ui | null;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-pulls-'));
	ui = null;
});
afterEach(async () => {
	await ui?.close();
	rmSync(root, { recursive: true, force: true });
});

const at = new Date(Date.UTC(2026, 10, 10, 9, 0));
const ago = (days: number) => new Date(at.getTime() - days * 24 * 60 * 60_000).toISOString();

// Ann's Tracker: the Features she has open, and those she has closed
function tracker(open: Record<string, string>, closed: Record<string, string> = {}): FakeTracker {
	const t = new FakeTracker('ann', () => at);
	for (const [id, title] of Object.entries(open)) t.add({ id, title, assignees: ['ann'] });
	for (const [id, title] of Object.entries(closed)) {
		t.add({ id, title, assignees: ['ann'], open: false });
	}
	return t;
}

const read = async (t: FakeTracker): Promise<TrackerLists> => ({
	last: await readUpcoming({ tracker: t, person: 'ann' }, () => at),
	fault: null
});

// A Feature's draft pull request on the Code host; with `logged`, its Logbook shows it opened
async function drafted(host: FakeCodeHost, feature: string, logged = false): Promise<Pull> {
	const pull = await host.createDraft({
		title: `Feature ${feature}`,
		head: `factory/${feature}-x`,
		base: 'main',
		body: `Nightjar built #${feature}.\n\n${featureMarker(feature)}`
	});
	if (logged) {
		fileLogbook(root).write({
			at: ago(1),
			feature,
			kind: 'pullOpened',
			url: pull.url,
			created: true
		});
	}
	return pull;
}

// The Features the person has on their Tracker lists, unless a look says otherwise: the specs' own, 1 to 29
const MINE = Array.from({ length: 29 }, (_, i) => String(i + 1));

// One look of the watch at `now`, as the page makes one a minute; `onLists` are the Features on the person's Tracker lists, and `testMerges` stands in for git
async function look(
	host: CodeHostReader | undefined,
	now = at,
	onLists: readonly string[] = MINE,
	testMerges?: TestMergesOf
): Promise<PullsKnown> {
	const watch = watchPulls({
		root,
		codeHost: () => Promise.resolve(host),
		...(testMerges === undefined ? {} : { testMerges }),
		onLists: () => new Set(onLists),
		changed: () => {},
		every: () => () => {},
		now: () => now
	});
	await watch.looking();
	watch.stop();
	return watch.known();
}

function page(known: PullsKnown, lists?: TrackerLists): string {
	const view = readFactory(root, { now: () => at, alive: () => true });
	return renderPanels(root, view, NO_LINKS, lists, false, undefined, pullsView(root, known, at));
}

const mat = (html: string, state: string) =>
	(html.split('<div class="table">')[0] ?? '')
		.split(`<section class="mat" data-state="${state}"`)[1]
		?.split('<section')[0] ?? '';

// What the drawer holds of one Feature, which the page keeps out of sight
function drawerOf(html: string, id: string): string {
	const part = html.split('<div class="drawers" hidden>')[1]?.split(`<div data-drawer="${id}">`)[1];
	return part?.split('<div data-drawer=')[0] ?? '';
}

function cardOf(html: string, state: string, text: string): string {
	const cards = mat(html, state).split('<article').slice(1);
	return cards.find((c) => c.includes(text)) ?? '';
}

// the commit a Feedback round leaves on a branch
const FEEDBACK_ROUND =
	'Answer feedback on the pull request\n\nRenamed it.\n\nFactory-Feedback: review:1\nFactory-Session: s-1';

describe('Pull request, from what the Code host says of open pull requests', () => {
	it('stands an open draft with no Signal in Pull request, marked draft, and not on the Shelf', async () => {
		const host = new FakeCodeHost();
		const pull = await drafted(host, '1');
		host.setChecks(pull, { pending: false, failed: [] });
		const html = page(await look(host), await read(tracker({ '1': 'Reports' })));
		const pulls = mat(html, 'pull');
		expect(pulls).toContain('<h2>Pull request</h2><i class="tally">1</i>');
		expect(pulls).toContain('Reports');
		expect(pulls).toContain('<i class="prk draft"></i>draft</span>');
		expect(pulls).toContain('>Open pull request</a>');
		expect(pulls).toContain('Pull checks green');
		expect(mat(html, 'shelf')).not.toContain('Reports');
		// Nightjar is off, and the page still shows its pull requests
		expect(html).toContain('<span class="state" data-yours>off</span>');
	});

	it('keeps whether a draft conflicts, or merges, and nothing while the Code host cannot say', async () => {
		const host = new FakeCodeHost();
		const pull = await drafted(host, '1');
		for (const [said, kept] of [
			['yes', true],
			['no', false],
			['unknown', undefined]
		] as const) {
			host.setConflict(pull, said);
			await look(host);
			expect(readPulls(pullsPath(root))?.open[0]?.conflict, said).toBe(kept);
		}
	});

	it('keeps that a Conflict fix may take a draft’s conflict, until a person engages or that pass gave up', async () => {
		const host = new FakeCodeHost();
		const pull = await drafted(host, '1');
		const fixable = async () => {
			await look(host);
			return readPulls(pullsPath(root))?.open[0]?.fixable;
		};
		expect(await fixable()).toBeUndefined();
		host.setConflict(pull, 'yes');
		expect(await fixable()).toBe(true);
		const { body } = host.pulls[0] ?? { body: '' };
		await host.editBody(pull, markConflictsHandedOver(body));
		expect(await fixable()).toBeUndefined();
		// the Pull-check pass's own mark leaves the conflict to a Conflict fix
		await host.editBody(pull, markHandedOver(body));
		expect(await fixable()).toBe(true);
		host.engage(pull);
		expect(await fixable()).toBeUndefined();
	});

	it('keeps the same of a pull request the person marked ready, and asks nothing of another person’s', async () => {
		const host = new FakeCodeHost();
		const pull = await drafted(host, '1');
		const theirs = await drafted(host, '40');
		host.markReady(pull);
		host.markReady(theirs);
		const kept = () => readPulls(pullsPath(root))?.open.find((p) => p.url === pull.url);
		host.setConflict(pull, 'yes');
		await look(host);
		expect(kept()).toMatchObject({ draft: false, conflict: true, branch: 'factory/1-x' });
		host.setConflict(pull, 'no');
		await look(host);
		expect(kept()?.conflict).toBe(false);
		host.setConflict(pull, 'unknown');
		await look(host);
		expect(kept()?.conflict).toBeUndefined();
		expect(host.conflictReads.get(theirs.id)).toBeUndefined();
	});

	it('leaves the conflict of a pull request marked ready unknown where the read of it fails, or the Code host has none, and keeps the rest', async () => {
		const host = new FakeCodeHost();
		const pull = await drafted(host, '1');
		host.markReady(pull);
		host.setConflict(pull, 'no');
		await look({
			openPulls: host.openPulls,
			nightjarDrafts: host.nightjarDrafts,
			conflicts: () => Promise.reject(new Error('HTTP 502'))
		});
		const failed = readPulls(pullsPath(root));
		expect(failed?.open).toMatchObject([{ url: pull.url, draft: false }]);
		expect(failed?.open[0]?.conflict).toBeUndefined();
		expect(failed?.fault?.why).toBe(`${pull.url}: HTTP 502`);
		await look({ openPulls: host.openPulls, nightjarDrafts: host.nightjarDrafts });
		const without = readPulls(pullsPath(root));
		expect(without?.open[0]?.conflict).toBeUndefined();
		expect(without?.fault).toBeUndefined();
	});

	it('takes the oldest open pull request of a Feature that has two, whatever order the Code host lists them in', async () => {
		const host = new FakeCodeHost();
		const older = await drafted(host, '1');
		const newer = await drafted(host, '1');
		const real = host.openPulls.bind(host);
		// the Code host lists the newer one first
		host.openPulls = async (prefix) => [...(await real(prefix))].reverse();
		await look(host);
		const known = readPulls(pullsPath(root));
		expect(known?.open.map((p) => p.url)).toEqual([newer.url, older.url]);
		const facts = pullFacts(pullsView(root, { reader: 'full', fault: null }, at), new Map());
		expect(facts.get('1')).toMatchObject({ state: 'open', url: older.url });
	});

	it('says whether an open pull request is still a draft, as the Code host read it, so the Standing can say which', async () => {
		const host = new FakeCodeHost();
		await drafted(host, '1');
		await look(host);
		const facts = pullFacts(pullsView(root, { reader: 'full', fault: null }, at), new Map());
		expect(facts.get('1')).toMatchObject({ state: 'open', draft: true });
	});

	it("never shows another person's open pull request, though the repo lists everyone's and the Tracker lists are incomplete", async () => {
		const host = new FakeCodeHost();
		const his = await drafted(host, '40');
		// Feature 40 is on none of Ann's lists, and the Shelf was cut: the page cannot rule the Feature out by what it lists
		const lists = await read(tracker({ '1': 'Mine' }));
		const html = page(await look(host, at, []), lists);
		expect(html).not.toContain(his.url);
		expect(mat(html, 'pull')).toContain('<h2>Pull request</h2><i class="tally">0</i>');
		expect(readPulls(pullsPath(root))?.open[0]?.mine).toBeUndefined();
	});

	it('keeps a Feature in Pull request while its own pull request is open, though the whole lists hold it nowhere', async () => {
		const host = new FakeCodeHost();
		const pull = await drafted(host, '5');
		// the page saw it open while Feature 5 was on Ann's lists, so it is hers
		await look(host, at, ['5']);
		// then she closed Feature 5 and left the pull request open; the lists are whole and hold it nowhere
		const lists = await read(tracker({ '1': 'Mine' }, { '5': 'Reports' }));
		const html = page(await look(host, at, []), lists);
		expect(mat(html, 'pull')).toContain('<h2>Pull request</h2><i class="tally">1</i>');
		expect(mat(html, 'pull')).toContain(pull.url);
	});

	it('says a draft’s Publish is yet to come only when its mark says complete, approved and no Tripwire; one a Tripwire holds, or an old two-field mark, reads as it did', async () => {
		const host = new FakeCodeHost();
		const marked = async (feature: string, mark: string) => {
			const pull = await host.createDraft({
				title: `Feature ${feature}`,
				head: `factory/${feature}-x`,
				base: 'main',
				body: `Nightjar built #${feature}.\n\n${featureMarker(feature)}\n${mark}`
			});
			host.setChecks(pull, { pending: false, failed: [] });
			return pull;
		};
		const clear = await marked(
			'1',
			publishMark({ complete: true, approved: true, tripwire: false })
		);
		const held = await marked('2', publishMark({ complete: true, approved: true, tripwire: true }));
		const old = await marked('3', '<!-- nightjar-publish: complete=yes approved=yes -->');
		await look(host);
		const open = readPulls(pullsPath(root))?.open ?? [];
		const publishOf = (url: string) => open.find((p) => p.url === url)?.publish;
		expect(publishOf(clear.url)).toBe(true);
		expect(publishOf(held.url)).toBeUndefined();
		expect(publishOf(old.url)).toBe(true);
	});

	it('marks a published pull request published, and shows its Pull checks and a conflict', async () => {
		const host = new FakeCodeHost();
		const ready = await drafted(host, '2');
		host.markReady(ready);
		const red = await drafted(host, '3');
		const failed = { check: 'CI / test', job: 'test', step: 'Run', logTail: '' };
		host.setChecks(red, { pending: false, failed: [failed] });
		host.setConflict(red, 'yes');
		const busy = await drafted(host, '4');
		host.setChecks(busy, { pending: true, failed: [] });
		const lists = await read(tracker({ '2': 'Export', '3': 'Import', '4': 'Search' }));
		const html = page(await look(host), lists);
		const published = cardOf(html, 'pull', 'Export');
		expect(published).toContain('<i class="prk published"></i>published</span>');
		expect(published).toContain('>Open pull request</a>');
		expect(published).not.toContain('draft pull request');
		// a row says only the worst fact, a conflict before red Pull checks; the drawer says them all
		const failing = cardOf(html, 'pull', 'Import');
		// a row says only the worst fact, a conflict before red Pull checks; the drawer says each by its mark, the conflict beside the step that clears it
		expect(failing).toMatch(/<span class="pf cf"><svg class="fm"[^]*?<\/svg>conflict<\/span>/);
		expect(failing).not.toContain('Pull checks red');
		expect(drawerOf(html, '3')).toMatch(
			/<span class="pf chk red"><svg class="fm"[^]*?<\/svg>Pull checks red<\/span>[^]*<p class="dname">Resolve the conflict <span class="pf cf"><svg class="fm"[^]*?<\/svg>conflict<\/span>/
		);
		const running = cardOf(html, 'pull', 'Search');
		expect(running).toMatch(
			/<span class="pf chk running"><svg class="fm"[^]*?<\/svg>Pull checks running<\/span>/
		);
		expect(running).not.toContain('conflict');
	});

	it("lists the Table's pull requests to fix first, each fact by its mark, under a head row that counts them", async () => {
		const host = new FakeCodeHost();
		const green = await drafted(host, '2');
		host.setChecks(green, { pending: false, failed: [] });
		const busy = await drafted(host, '3');
		host.setChecks(busy, { pending: true, failed: [] });
		const clash = await drafted(host, '4');
		host.setConflict(clash, 'yes');
		const lists = await read(tracker({ '2': 'Export', '3': 'Import', '4': 'Search' }));
		const html = page(await look(host), lists);
		const table = html.split('<div class="table">')[1] ?? '';
		// the conflict, then the checks running, then the green ones, whatever the Queue order
		expect(
			[...table.matchAll(/<tr data-state="pull" data-health="(\w+)"[^>]*data-id="(\d+)"/g)].map(
				(m) => `${m[2] ?? ''} ${m[1] ?? ''}`
			)
		).toEqual(['4 fix', '3 running', '2 ready']);
		const head = /<tr class="group" data-group="pull"[^]*?<\/tr>/.exec(table)?.[0] ?? '';
		expect(head).toContain('Pull request <span class="gn" data-group-count>3</span>');
		expect(head).toMatch(/<span class="pf cf"><svg[^]*?<\/svg>1 conflict<\/span>/);
		expect(head).toMatch(
			/<span class="pf chk running"><svg[^]*?<\/svg>1 Pull checks running<\/span>/
		);
		expect(head).toMatch(/<span class="pf chk green"><svg[^]*?<\/svg>1 Pull checks green<\/span>/);
		// a row's facts by their marks; draft is left to its link, which says it
		const running = table.split('<tr ').find((r) => r.includes('data-id="3"')) ?? '';
		expect(running).toMatch(
			/<span class="pf chk running"><svg[^]*?<\/svg>Pull checks running<\/span>/
		);
		// the conflict is the person's move, so its row names it as its Cause
		const row = table.split('<tr ').find((r) => r.includes('data-id="4"')) ?? '';
		expect(row).toContain('<b class="causelabel">Merge conflict</b>');
		expect(row).not.toContain('class="kind"');
		expect(row).toContain('draft pull request');
	});

	it("lists the Board's pull requests to fix first, and counts each fact by its mark in the Mat's head", async () => {
		const host = new FakeCodeHost();
		const green = await drafted(host, '2');
		host.setChecks(green, { pending: false, failed: [] });
		const clash = await drafted(host, '3');
		host.setConflict(clash, 'yes');
		const lists = await read(tracker({ '2': 'Export', '3': 'Import' }));
		const html = page(await look(host), lists);
		const pulls = mat(html, 'pull');
		// the conflict first, whatever the order the Code host listed them in
		expect(pulls.indexOf('Import')).toBeLessThan(pulls.indexOf('Export'));
		const head = /<div class="tab">[^]*?<\/div>/.exec(pulls)?.[0] ?? '';
		expect(head).toMatch(
			/<span class="pf cf" title="1 conflict"><svg[^]*?<\/svg><span aria-hidden="true">1<\/span><span class="sr">1 conflict<\/span><\/span>/
		);
		expect(head).toContain('<span class="sr">1 Pull checks green</span>');
		expect(head).not.toContain('Pull checks red');
	});

	it("lists the Overview's pull requests to fix first, each fact by its mark at the row's end, under a head that counts them", async () => {
		const host = new FakeCodeHost();
		const green = await drafted(host, '2');
		host.setChecks(green, { pending: false, failed: [] });
		const clash = await drafted(host, '3');
		host.setConflict(clash, 'yes');
		const lists = await read(tracker({ '2': 'Export', '3': 'Import' }));
		const html = page(await look(host), lists);
		const section =
			(html.split('<div class="overview">')[1] ?? '')
				.split('<section id="pull"')[1]
				?.split('</section>')[0] ?? '';
		expect(section.indexOf('Import')).toBeLessThan(section.indexOf('Export'));
		const head = /<h2>[^]*?<\/h2>/.exec(section)?.[0] ?? '';
		expect(head).toMatch(/<span class="gt"><span class="pf cf"><svg[^]*?<\/svg>1 conflict<\/span>/);
		expect(head).toContain('1 Pull checks green</span>');
		const row = section.split('<li>').find((r) => r.includes('Import')) ?? '';
		expect(row).toMatch(
			/<span class="end"><span class="pf cf"><svg[^]*?<\/svg>conflict<\/span> <a class="act ext"/
		);
		// draft is left to the link, which says it
		expect(row).not.toContain('class="kind"');
	});

	it('says changes requested: give the Go for a trusted request nothing has answered', async () => {
		const host = new FakeCodeHost();
		const asked = await drafted(host, '5');
		host.requestChanges(asked, { author: 'bob', trusted: true });
		const stranger = await drafted(host, '6');
		host.requestChanges(stranger, { author: 'eve', trusted: false });
		const answered = await drafted(host, '7');
		host.requestChanges(answered, { author: 'bob', trusted: true });
		host.pushedByPerson(answered, FEEDBACK_ROUND);
		const lists = await read(tracker({ '5': 'Alpha', '6': 'Bravo', '7': 'Charlie' }));
		const known = await look(host);
		const html = page(known, lists);
		// the row says it short; the drawer says what to do
		expect(cardOf(html, 'pull', 'Alpha')).toContain('changes requested</span>');
		expect(drawerOf(html, '5')).toContain('changes requested: give the Go');
		// an account nobody trusts, and a request a Feedback round answered since
		expect(cardOf(html, 'pull', 'Bravo')).not.toContain('changes requested');
		expect(cardOf(html, 'pull', 'Charlie')).not.toContain('changes requested');
		// a run under --watch answers it by itself
		const file = new StatusFile({
			path: join(root, '.factory', 'status.json'),
			spend: fileSpend(ledgerPath(root)),
			now: () => at,
			pid: 42,
			dailyUsd: 8,
			watching: true
		});
		file.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		expect(cardOf(page(known, lists), 'pull', 'Alpha')).not.toContain('changes requested');
	});

	it("counts on the Table's Waiting on you head the pull requests that wait on the person", async () => {
		const host = new FakeCodeHost();
		const pull = await drafted(host, '3');
		host.setConflict(pull, 'yes');
		const t = new FakeTracker('ann', () => at)
			.add({ id: '3', title: 'Import', assignees: ['ann'], signals: [] })
			.add({ id: '5', title: 'Audit', assignees: ['ann'], signals: ['needsInfo'] });
		const html = page(await look(host), await read(t));
		const table = html.split('<div class="table">')[1] ?? '';
		const head = table.split('data-group="waiting"')[1]?.split('</tr>')[0] ?? '';
		expect(head).toContain(
			'<span class="gt"><span class="also">+1 waiting on you, in Pull request</span></span>'
		);
	});

	it('keeps the Go ahead of an open pull request', async () => {
		const host = new FakeCodeHost();
		await drafted(host, '8');
		const t = new FakeTracker('ann', () => at).add({
			id: '8',
			title: 'Eight',
			assignees: ['ann'],
			signals: ['go']
		});
		const html = page(await look(host), await read(t));
		expect(mat(html, 'queue')).toContain('Eight');
		expect(mat(html, 'pull')).not.toContain('Eight');
	});

	it('stands a Feature with needs info or needs a person and an open pull request in Pull request, its card saying the hand-back and waiting on the person', async () => {
		const host = new FakeCodeHost();
		await drafted(host, '9');
		await drafted(host, '10');
		const t = new FakeTracker('ann', () => at)
			.add({ id: '9', title: 'Nine', assignees: ['ann'], signals: ['needsInfo'] })
			.add({ id: '10', title: 'Ten', assignees: ['ann'], signals: ['human'] });
		const file = new StatusFile({
			path: join(root, '.factory', 'status.json'),
			spend: fileSpend(ledgerPath(root)),
			now: () => at,
			pid: 42,
			dailyUsd: 8
		});
		file.happened({
			kind: 'needs-info',
			feature: '10',
			ticket: null,
			why: 'its Review left 1 issue for a person to settle',
			cause: 'review'
		});
		const html = page(await look(host), await read(t));
		expect(mat(html, 'waiting')).not.toContain('Nine');
		expect(mat(html, 'waiting')).not.toContain('Ten');
		const ten = cardOf(html, 'pull', 'Ten');
		expect(ten).toContain('class="entry pull handed"');
		// its Cause beside Waiting on you's diamond (docs/adr/0042), its reason under it
		expect(ten).toContain(
			'<p class="causelabel"><i class="ask-mark" aria-hidden="true"></i>Review not satisfied</p>'
		);
		expect(ten).toContain('its Review left 1 issue for a person to settle');
		expect(ten).toContain('>Open pull request</a>');
		// the drawer says it is the person's move
		expect(drawerOf(html, '10')).toContain('<h3 class="mover you"');
		expect(cardOf(html, 'pull', 'Nine')).toContain('</i>Cause unknown</p>');
		// Waiting on you's head says the two stand in Pull request, so its count never reads as nothing waiting
		expect(mat(html, 'waiting')).toContain('+2 waiting on you, in Pull request</p>');
		// the Table's rows lead with the same Cause and why, and Answer
		const table = html.split('<div class="table">')[1] ?? '';
		const tenRow = table.split('data-id="10"')[1]?.split('</tr>')[0] ?? '';
		expect(tenRow).toContain(
			'<i class="ask-mark" aria-hidden="true"></i><b class="causelabel">Review not satisfied</b> its Review left 1 issue for a person to settle'
		);
	});

	it('marks a pull request that asks more of the person than a review as theirs, with its Cause and its move, and counts it in Waiting on you, as Today counts it in Your move', async () => {
		const host = new FakeCodeHost();
		const pull = await drafted(host, '3');
		host.setConflict(pull, 'yes');
		await drafted(host, '4');
		const html = page(await look(host), await read(tracker({ '3': 'Import', '4': 'Search' })));
		const row = cardOf(html, 'pull', 'Import');
		expect(row).toContain('class="entry pull handed"');
		expect(row).toContain(
			'<p class="causelabel"><i class="ask-mark" aria-hidden="true"></i>Merge conflict</p>'
		);
		expect(row).toContain('Resolve the conflict on the branch, then give the Go again.');
		// its move's button is Give the Go, which leads to the Tracker this page has no link to, so only its pull request is left
		expect(row).not.toContain('Open the Feature');
		// a pull request that asks only for a review is the person's as ever, with no Cause
		expect(cardOf(html, 'pull', 'Search')).toContain('class="entry pull"');
		expect(mat(html, 'waiting')).toContain('+1 waiting on you, in Pull request</p>');
		// the Table's Needs a person filter keeps it with Waiting on you's rows, so it shows every move the header counts
		const table = html.split('<div class="table">')[1] ?? '';
		expect(table).toMatch(/<tr data-state="pull"[^>]* data-yours="true"[^>]* data-id="3"/);
		expect(table).not.toMatch(/<tr data-state="pull"[^>]* data-yours="true"[^>]* data-id="4"/);
		// and its row says so as the Board's does: the diamond, its Cause and move, and its button
		const tableRow = table.split('data-id="3"')[1]?.split('</tr>')[0] ?? '';
		expect(tableRow).toContain(
			'<i class="ask-mark" aria-hidden="true"></i><b class="causelabel">Merge conflict</b> Resolve the conflict on the branch, then give the Go again.'
		);
		expect(table.split('data-id="4"')[1]?.split('</tr>')[0] ?? '').not.toContain('ask-mark');
	});
});

describe('a Pull request row, two lines', () => {
	it('says only the worst fact the Code host gave, a conflict before red Pull checks before a request for changes before checks running', async () => {
		const host = new FakeCodeHost();
		const all = await drafted(host, '2');
		host.setChecks(all, {
			pending: false,
			failed: [{ check: 'CI', job: 'test', step: 'Run', logTail: '' }]
		});
		host.requestChanges(all, { author: 'bob', trusted: true });
		const asked = await drafted(host, '3');
		host.setChecks(asked, { pending: true, failed: [] });
		host.requestChanges(asked, { author: 'bob', trusted: true });
		const quiet = await drafted(host, '4');
		host.setChecks(quiet, { pending: true, failed: [] });
		const lists = await read(tracker({ '2': 'Red', '3': 'Asked', '4': 'Quiet' }));
		const html = page(await look(host), lists);
		const red = cardOf(html, 'pull', 'Red');
		expect(red).toMatch(
			/<span class="pf chk red"><svg class="fm"[^]*?<\/svg>Pull checks red<\/span>/
		);
		expect(red).not.toContain('changes requested');
		const asking = cardOf(html, 'pull', 'Asked');
		expect(asking).toMatch(
			/<span class="pf ask"><svg class="fm"[^]*?<\/svg>changes requested<\/span>/
		);
		expect(asking).not.toContain('Pull checks running');
		expect(cardOf(html, 'pull', 'Quiet')).toMatch(
			/<span class="pf chk running"><svg class="fm"[^]*?<\/svg>Pull checks running<\/span>/
		);
		// each row: its draft mark and how long ago it opened, the exact time in the tooltip, and the pull request as a link in its line
		expect(red).toContain('<i class="prk draft"></i>draft</span>');
		expect(red).toMatch(
			/<time class="in" data-since="[^"]+" data-ago datetime="[^"]+" title="opened [^"]+"><\/time>/
		);
		expect(red).toContain('<a class="act ext plain"');
	});

	it('counts the Open issues of a Review hand-back on its row, and lists them in the drawer', async () => {
		const host = new FakeCodeHost();
		await drafted(host, '10');
		const t = new FakeTracker('ann', () => at).add({
			id: '10',
			title: 'Ten',
			assignees: ['ann'],
			signals: ['human']
		});
		const file = new StatusFile({
			path: join(root, '.factory', 'status.json'),
			spend: fileSpend(ledgerPath(root)),
			now: () => at,
			pid: 42,
			dailyUsd: 8
		});
		file.happened({
			kind: 'needs-info',
			feature: '10',
			ticket: null,
			why: 'its Review left issues for a person to settle',
			cause: 'review',
			open: [
				{ axis: 'standards', text: 'Specs test behaviour: it asserts a call count', fix: 'person' },
				{ axis: 'spec', text: 'The note stays true after a merge', fix: 'person' }
			]
		});
		const html = page(await look(host), await read(t));
		const ten = cardOf(html, 'pull', 'Ten');
		expect(ten).toContain('<p class="cause">2 Open issues (Standards, Spec)</p>');
		expect(ten).not.toContain('it asserts a call count');
		const drawer = drawerOf(html, '10');
		expect(drawer).toContain('<section class="dissues"');
		expect(drawer).toContain('it asserts a call count');
		expect(drawer).toContain('The note stays true after a merge');
	});
});

describe('the "Waits on Feature" line on Pull request and Merged cards', () => {
	it('is on the Pull request card of a draft whose Feature waits on a Blocking Feature that is on the page, and never on a Merged card', async () => {
		const host = new FakeCodeHost();
		await drafted(host, '17', true);
		host.merge(await drafted(host, '18', true), ago(1));
		const read17 = await readUpcoming(
			{
				tracker: tracker({ '17': 'Seventeen', '21': 'Twenty-one' }, { '18': 'Eighteen' }),
				person: 'ann'
			},
			() => at
		);
		const blocking = new Map([
			['17', ['21']],
			['18', ['21']]
		]);
		const html = page(await look(host), { last: { ...read17, blocking }, fault: null });
		expect(cardOf(html, 'pull', 'Seventeen')).toMatch(
			/<p class="meta waits">Waits on Feature <button type="button" class="open" data-feature="21"[^>]*>#21<\/button><\/p>/
		);
		// the Merged card, which Nightjar titles as its pull request is
		expect(cardOf(html, 'merged', 'Feature 18')).toContain('merged');
		expect(cardOf(html, 'merged', 'Feature 18')).not.toContain('Waits on');
	});

	it('is on no card of a Feature with no open Ticket that waits', async () => {
		const host = new FakeCodeHost();
		await drafted(host, '17', true);
		const html = page(await look(host), await read(tracker({ '17': 'Seventeen' })));
		expect(html).not.toContain('Waits on');
	});
});

describe('Merged and a pull request closed unmerged, from asking the Code host once', () => {
	it('stands a pull request merged 3 days ago in Merged, newest first, and drops one merged 8 days ago', async () => {
		const host = new FakeCodeHost();
		for (const [feature, days] of [
			['10', 3],
			['11', 8],
			['12', 1]
		] as const) {
			host.merge(await drafted(host, feature, true), ago(days));
		}
		const lists = await read(tracker({}, { '10': 'Ten', '11': 'Eleven', '12': 'Twelve' }));
		const html = page(await look(host), lists);
		const merged = mat(html, 'merged');
		expect(merged).toContain('<h2>Merged</h2><i class="tally">2</i>');
		expect(merged).toContain(`merged <time datetime="${ago(3)}">`);
		expect(merged).not.toContain(ago(8));
		expect(merged).not.toContain('not available');
		expect(merged.indexOf(ago(1))).toBeGreaterThan(-1);
		expect(merged.indexOf(ago(1))).toBeLessThan(merged.indexOf(ago(3)));
		// the Table and the Overview say the same
		const [, rest = ''] = html.split('<div class="table">');
		const [table = '', overview = ''] = rest.split('<div class="overview">');
		expect(table).toMatch(/<tr data-state="merged"[^>]*data-id="12"/);
		expect(table).not.toContain('data-id="11"');
		const [, after = ''] = overview.split('<section id="merged"');
		// its count names its window, as every figure on the Overview does
		expect(after.split('</section>')[0]).toContain(
			'<h2>Merged <i class="tally">2</i> <small>last 7 days</small></h2>'
		);
		// its time and its pull request together at the row's end
		expect(after.split('</section>')[0]).toContain(
			`<span class="end"><small>merged <time datetime="${ago(1)}">`
		);
	});

	it('puts a Feature whose pull request closed unmerged back on the Shelf, saying so', async () => {
		const host = new FakeCodeHost();
		host.close(await drafted(host, '13', true));
		const html = page(await look(host), await read(tracker({ '13': 'Thirteen' })));
		expect(cardOf(html, 'shelf', 'Thirteen')).toContain('pull request closed');
		expect(mat(html, 'pull')).not.toContain('Thirteen');
		expect(mat(html, 'merged')).not.toContain('Thirteen');
	});

	it('asks once for a pull request that leaves the open list, and keeps the answer in .factory/', async () => {
		const host = new FakeCodeHost();
		const pull = await drafted(host, '14', true);
		await look(host);
		// still open: nothing to ask
		expect(host.stateReads.get(pull.id) ?? 0).toBe(0);
		host.merge(pull, ago(1));
		await look(host);
		expect(host.stateReads.get(pull.id)).toBe(1);
		// later looks, each a new watch as after a restart, ask nothing more
		await look(host);
		await look(host);
		expect(host.stateReads.get(pull.id)).toBe(1);
		const kept = readPulls(pullsPath(root));
		expect(kept?.settled[pull.url]).toEqual({
			feature: '14',
			title: 'Feature 14',
			mine: true,
			state: 'merged',
			at: ago(1)
		});
		expect(kept?.open).toEqual([]);
	});

	it('asks about a pull request its Logbook shows, that the page never saw open, once', async () => {
		const host = new FakeCodeHost();
		const pull = await drafted(host, '15', true);
		host.merge(pull, ago(2));
		await look(host);
		await look(host);
		expect(host.stateReads.get(pull.id)).toBe(1);
		const html = page(await look(host), await read(tracker({}, { '15': 'Fifteen' })));
		expect(mat(html, 'merged')).toContain(`datetime="${ago(2)}"`);
	});

	it('dates a merge by the read that found it where the Code host does not date it', async () => {
		const host = new FakeCodeHost();
		host.merge(await drafted(host, '16', true));
		await look(host);
		const [settled] = Object.values(readPulls(pullsPath(root))?.settled ?? {});
		expect(settled).toEqual({
			feature: '16',
			title: 'Feature 16',
			mine: true,
			state: 'merged',
			at: at.toISOString()
		});
	});

	it('names a merged Feature by its pull request once the Tracker no longer lists it, and never by its id twice', async () => {
		const host = new FakeCodeHost();
		// built on another machine: no Logbook and no run here gives its title
		const pull = await drafted(host, '17');
		await look(host, at, ['17']);
		host.merge(pull, ago(2));
		await look(host);
		const card = cardOf(page(await look(host), await read(tracker({}))), 'merged', '#17');
		expect(card).toContain('>Feature 17</button>');
		expect(card).not.toContain('title not read yet');
	});

	it('asks once more for the title of a recent merge kept before titles were', async () => {
		const host = new FakeCodeHost();
		const pull = await drafted(host, '18', true);
		host.merge(pull, ago(2));
		await look(host);
		// as a .factory/pulls.json from before titles were kept has it
		const path = pullsPath(root);
		const before = readPulls(path);
		const { title: _, ...untitled } = before?.settled[pull.url] ?? {};
		writeFileSync(path, JSON.stringify({ ...before, settled: { [pull.url]: untitled } }));
		await look(host);
		await look(host);
		expect(host.stateReads.get(pull.id)).toBe(2);
		expect(readPulls(path)?.settled[pull.url]?.title).toBe('Feature 18');
	});

	it("shows only the person's own pull requests under Merged, though the repo holds everyone's", async () => {
		const host = new FakeCodeHost();
		// built on another machine, so no Logbook here: the page knows it only from seeing it open on Ann's lists
		const hers = await drafted(host, '30');
		const his = await drafted(host, '31');
		await look(host, at, ['30']);
		host.merge(hers, ago(2));
		host.merge(his, ago(2));
		// both Features are closed now, and on no list
		const lists = await read(tracker({}, { '30': 'Thirty', '31': 'Thirty-one' }));
		const html = page(await look(host), lists);
		const merged = mat(html, 'merged');
		expect(merged).toContain(hers.url);
		expect(merged).not.toContain(his.url);
		expect(merged).toContain('<h2>Merged</h2><i class="tally">1</i>');
	});
});

describe('the test merges kept beside the open pull requests', () => {
	const kept = () => readPulls(pullsPath(root));
	const lookMerging = (host: CodeHostReader, testMerges: TestMergesOf, now = at) =>
		look(host, now, MINE, testMerges);

	it('keeps which two open pull requests clash, and in which files', async () => {
		const host = new FakeCodeHost();
		const one = await drafted(host, '1');
		const two = await drafted(host, '2');
		const git = new FakeTestMerges();
		git.clashes.push([one.id, two.id]);
		await lookMerging(host, git.of);
		expect(git.asked.map((a) => a.numbers)).toEqual([[one.id, two.id]]);
		expect(kept()?.merges).toMatchObject({
			kind: 'merges',
			pulls: [
				{ number: one.id, branch: 'factory/1-x', conflicts: [] },
				{ number: two.id, branch: 'factory/2-x', conflicts: [] }
			],
			clashes: [{ pulls: [one.id, two.id], files: [`${String(one.id)}-${String(two.id)}.txt`] }]
		});
	});

	it('keeps none, and runs no git, with none or one open', async () => {
		const host = new FakeCodeHost();
		const git = new FakeTestMerges();
		await lookMerging(host, git.of);
		expect(kept()?.open).toEqual([]);
		expect(kept()?.merges).toBeUndefined();
		const one = await drafted(host, '1');
		await lookMerging(host, git.of);
		expect(kept()?.open).toHaveLength(1);
		expect(kept()?.merges).toBeUndefined();
		expect(git.asked).toEqual([]);
		// two were open, and one of them merged
		const two = await drafted(host, '2');
		await lookMerging(host, git.of);
		expect(kept()?.merges?.kind).toBe('merges');
		host.merge(two, ago(0));
		await lookMerging(host, git.of);
		expect(kept()?.open.map((p) => p.url)).toEqual([one.url]);
		expect(kept()?.merges).toBeUndefined();
		expect(git.asked).toHaveLength(1);
	});

	it('gives the last answer back, whole, and keeps it when git hands it back as no tip moved', async () => {
		const host = new FakeCodeHost();
		await drafted(host, '1');
		await drafted(host, '2');
		const answer: TestMergeAnswer = {
			kind: 'merges',
			tips: { base: 'b1', branches: { 'factory/1-x': 't1' } },
			pulls: [{ number: 1, branch: 'factory/1-x', conflicts: ['a.txt'] }],
			clashes: [{ pulls: [1, 2], files: ['shared.txt'] }],
			unread: [2]
		};
		const given: (TestMergeAnswer | undefined)[] = [];
		// as `testMerges` does while every tip stands as it did
		const still: TestMergesOf = (_, before) => {
			given.push(before);
			return Promise.resolve(before ?? answer);
		};
		await lookMerging(host, still);
		await lookMerging(host, still);
		expect(given).toStrictEqual([undefined, answer]);
		expect(kept()?.merges).toStrictEqual(answer);
	});

	it('keeps a fault of git’s with its reason and time in place of the earlier test merges, and the rest of the read', async () => {
		const host = new FakeCodeHost();
		const one = await drafted(host, '1');
		const two = await drafted(host, '2', true);
		const git = new FakeTestMerges();
		await lookMerging(host, git.of);
		expect(kept()?.merges?.kind).toBe('merges');
		host.merge(two, ago(0));
		const three = await drafted(host, '3');
		git.fault = 'git fetch failed: no route';
		const later = new Date(at.getTime() + 60_000);
		await lookMerging(host, git.of, later);
		expect(kept()?.merges).toStrictEqual({
			kind: 'fault',
			reason: 'git fetch failed: no route',
			at: later.toISOString()
		});
		expect(kept()?.readAt).toBe(later.toISOString());
		expect(kept()?.open.map((p) => p.url)).toEqual([one.url, three.url]);
		expect(kept()?.settled[two.url]?.state).toBe('merged');
		expect(kept()?.fault).toBeUndefined();
	});

	it('keeps a test merge that throws as a fault too, beside the fault of the read itself', async () => {
		const host = new FakeCodeHost();
		const one = await drafted(host, '1');
		await drafted(host, '2');
		host.markReady(one);
		await lookMerging(
			{
				openPulls: host.openPulls,
				nightjarDrafts: host.nightjarDrafts,
				conflicts: () => Promise.reject(new Error('HTTP 502'))
			},
			() => Promise.reject(new Error('spawn git EMFILE'))
		);
		expect(kept()?.open).toHaveLength(2);
		expect(kept()?.fault?.why).toBe(`${one.url}: HTTP 502`);
		expect(kept()?.merges).toMatchObject({ kind: 'fault', reason: 'spawn git EMFILE' });
	});

	it('keeps the test merges of the last read that went well over a failed one, and runs no git', async () => {
		const host = new FakeCodeHost();
		await drafted(host, '1');
		await drafted(host, '2');
		const git = new FakeTestMerges();
		await lookMerging(host, git.of);
		const before = kept()?.merges;
		await lookMerging({ openPulls: () => Promise.reject(new Error('rate limited')) }, git.of);
		expect(kept()?.merges).toStrictEqual(before);
		expect(git.asked).toHaveLength(1);
	});

	it('reads a pulls.json written before the test merges were kept, with everything it holds', () => {
		const url = 'https://github.com/o/app/pull/';
		const before = {
			readAt: ago(1),
			open: [{ url: `${url}1`, id: 1, feature: '1', title: 'Reports', mine: true, head: 'abc' }],
			unsettled: [{ url: `${url}2`, feature: '2' }],
			settled: { [`${url}3`]: { feature: '3', state: 'merged', at: ago(2) } },
			fault: { at: ago(0), why: 'rate limited' }
		};
		mkdirSync(join(root, '.factory'));
		writeFileSync(pullsPath(root), JSON.stringify(before));
		expect(readPulls(pullsPath(root))).toStrictEqual(before);
	});
});

describe('reading the Code host', () => {
	const reader = (host: FakeCodeHost): CodeHostReader => ({
		openPulls: host.openPulls,
		pullState: host.pullState,
		nightjarDrafts: host.nightjarDrafts
	});

	it('reads it with the Tracker, once a minute and one look at a time, and never when the page is drawn', async () => {
		const host = new FakeCodeHost();
		let reads = 0;
		const counting: CodeHostReader = {
			...reader(host),
			openPulls: (prefix) => {
				reads += 1;
				return host.openPulls(prefix);
			}
		};
		const ticks: (() => void)[] = [];
		const every: number[] = [];
		const watch = watchPulls({
			root,
			codeHost: () => Promise.resolve(counting),
			changed: () => {},
			every: (ms, tick) => {
				every.push(ms);
				ticks.push(tick);
				return () => {};
			},
			now: () => at
		});
		await watch.looking();
		expect(every).toEqual([TRACKER_EVERY_MS]);
		expect(reads).toBe(1);
		for (let drawn = 0; drawn < 3; drawn += 1) page(watch.known());
		expect(reads).toBe(1);
		ticks[0]?.();
		await watch.looking();
		expect(reads).toBe(2);
		// a tick while a look is in flight starts no second one
		ticks[0]?.();
		ticks[0]?.();
		await watch.looking();
		expect(reads).toBe(3);
		watch.stop();
	});

	it('lists the open pull requests once for the Tracker read and the look that begin together', async () => {
		const host = new FakeCodeHost();
		const original = host.openPulls;
		let listed = 0;
		let failing = false;
		host.openPulls = (prefix) => {
			listed += 1;
			return failing ? Promise.reject(new Error('rate limited')) : original(prefix);
		};
		let clock = 0;
		const shared = shareOpenPulls(host, 20_000, () => clock);
		const list = (): Promise<OpenPull[]> =>
			shared.openPulls?.('factory/') ?? Promise.reject(new Error('no list'));
		const [one, other] = await Promise.all([list(), list()]);
		expect(listed).toBe(1);
		expect(one).toBe(other);
		// a minute on, it is listed again
		clock = 60_000;
		await list();
		expect(listed).toBe(2);
		// a failed list is not kept
		clock = 120_000;
		failing = true;
		await expect(list()).rejects.toThrow('rate limited');
		failing = false;
		clock = 120_001;
		await expect(list()).resolves.toEqual([]);
		expect(listed).toBe(4);
	});

	it("reads a pick made on the pull request for a hand-back's question, until it has one, and frees the card's Go", async () => {
		const host = new FakeCodeHost();
		const pull = await drafted(host, '17');
		const open = [
			{
				text: 'Keep or delete the spec',
				fix: 'person' as const,
				choices: [{ letter: 'A', label: 'Keep it', consequence: '.', recommended: true }],
				question: 'comment:1'
			}
		];
		const steps = [{ cause: 'review' as const, issues: [0] }, { cause: 'note' as const }];
		const handed = { why: 'its Review left an issue', cause: 'review' as const, open, steps };
		const book = fileLogbook(root);
		book.write({ at: ago(1), feature: '17', kind: 'handed', to: 'human', ...handed });
		new StatusFile({
			path: join(root, '.factory', 'status.json'),
			spend: fileSpend(ledgerPath(root)),
			now: () => at,
			pid: 42,
			dailyUsd: 8,
			watching: false
		}).happened({ kind: 'needs-info', feature: '17', ticket: null, ...handed });
		const lists = await read(
			new FakeTracker('ann', () => at).add({
				id: '17',
				title: 'Seventeen',
				assignees: ['ann'],
				signals: ['human']
			})
		);
		let asked = 0;
		let picked = false;
		const watching: CodeHostReader = {
			...reader(host),
			questions: () => {
				asked += 1;
				const pick = { id: 'comment:2', author: 'ann', body: 'A', at: ago(0), trusted: true };
				return Promise.resolve([
					{
						id: 'comment:1',
						problem: 'Keep or delete the spec',
						choices: [],
						...(picked ? { pick: { ...pick, kind: 'comment' as const } } : {})
					}
				]);
			}
		};
		const before = page(await look(watching), lists);
		expect(before).toContain('<small class="go-why">Pick a Choice first</small>');
		picked = true;
		const after = page(await look(watching), lists);
		expect(readPulls(pullsPath(root))?.open).toMatchObject([
			{ url: pull.url, picked: ['comment:1'] }
		]);
		expect(after).not.toContain('go-held');
		// a pick found is kept, and the pull request is not asked again
		await look(watching);
		expect(asked).toBe(2);
	});

	it('keeps the last answers over a failed read, and marks their age', async () => {
		const host = new FakeCodeHost();
		await drafted(host, '17', true);
		const lists = await read(tracker({ '17': 'Seventeen' }));
		await look(host);
		const broken: CodeHostReader = {
			...reader(host),
			openPulls: () => Promise.reject(new Error('rate limited'))
		};
		const later = new Date(at.getTime() + 5 * 60_000);
		const html = page(await look(broken, later), lists);
		// the Feature stays where the last read put it
		expect(cardOf(html, 'pull', 'Seventeen')).not.toBe('');
		expect(html).toContain(
			`Could not read the Code host since <time datetime="${at.toISOString()}">`
		);
		expect(html).toContain('class="read stale"');
		expect(html).toContain('<p>rate limited</p></details>');
		// the next read that goes well clears it
		expect(page(await look(host, later), lists)).not.toContain('rate limited');
	});

	it('says a read that failed in one sentence, which opens to a lost connection in a few words', async () => {
		const host = new FakeCodeHost();
		await drafted(host, '17', true);
		const lists = await read(tracker({ '17': 'Seventeen' }));
		await look(host);
		const lost =
			'gh could not list draft pull requests: Get "https://api.github.com/repos/o/app/pulls": dial tcp 4.225.11.201:443: connect: network is unreachable';
		const broken: CodeHostReader = {
			...reader(host),
			openPulls: () => Promise.reject(new Error(lost))
		};
		const html = page(await look(broken, new Date(at.getTime() + 60_000)), lists);
		const stale =
			/<details class="read stale" data-key="read-code">.*?<\/details>/.exec(html)?.[0] ?? '';
		expect(stale).toContain('<summary>Could not read the Code host since <time');
		expect(stale).toContain(
			'</summary><p>gh could not list draft pull requests: no connection to api.github.com</p>'
		);
		expect(html).not.toContain('api.github.com/repos');
	});

	it('says so when the first read fails, and that Merged is not read yet', async () => {
		const host = new FakeCodeHost();
		await drafted(host, '18', true);
		const broken: CodeHostReader = {
			...reader(host),
			openPulls: () => Promise.reject(new Error('rate limited'))
		};
		const html = page(await look(broken), await read(tracker({ '18': 'Eighteen' })));
		expect(html).toContain('<summary>Could not read the Code host</summary><p>rate limited</p>');
		expect(mat(html, 'merged')).toContain('not read yet');
		// the Logbook's draft stands in Pull request, its state unknown
		expect(cardOf(html, 'pull', 'Eighteen')).toContain('state unknown');
	});

	it('keeps the first Ticket fallback over a Code host without openPulls or pullState', async () => {
		const host = new FakeCodeHost();
		host.close(await drafted(host, '19', true));
		const lists = await read(tracker({ '19': 'Nineteen' }));
		const readers: (CodeHostReader | undefined)[] = [
			{},
			{ pullState: host.pullState },
			{ openPulls: host.openPulls },
			undefined
		];
		for (const code of readers) {
			const html = page(await look(code), lists);
			const said = (c: CodeHostReader | undefined) =>
				c?.openPulls !== undefined && c.pullState === undefined
					? 'state unknown: this Code host lists pull requests but does not say which merged'
					: 'state unknown: this Code host does not list pull requests';
			expect(cardOf(html, 'pull', 'Nineteen')).toContain(said(code));
			expect(mat(html, 'merged')).toContain('not available from this Code host');
			expect(mat(html, 'shelf')).not.toContain('Nineteen');
		}
	});
});

describe('reading GitHub', () => {
	const noGit: GitRunner = () => Promise.resolve(failed('no git here'));
	// n draft pull requests of Nightjar's, each with a commit, a green check and a request for changes by Bob, a writer
	const github = async (n: number) => {
		const fake = new FakeGitHub('o/app', 'ann');
		fake.grant('bob', 'write');
		const host = new GitHubCodeHost('o/app', fake.gh, noGit);
		for (let i = 1; i <= n; i += 1) {
			const head = `factory/${String(i)}-x`;
			const sha = `${String(i).padStart(8, '0')}${'ab'.repeat(16)}`;
			fake.pushed(head, sha, [{ sha, message: `Its Ticket\n\nNightjar-Ticket: #${String(i)}` }]);
			const pull = await host.createDraft({
				title: `Feature ${String(i)}`,
				head,
				base: 'main',
				body: `Built.\n\n${featureMarker(String(100 + i))}`
			});
			fake.checkRun(sha, { name: 'check', conclusion: 'success' });
			fake.review(pull.id, { login: 'bob', body: 'Not yet.', state: 'CHANGES_REQUESTED' });
		}
		return { fake, host };
	};

	// the calls of the first read, which reads each pull request whole
	const firstRead = async (n: number) => {
		const { fake, host } = await github(n);
		const from = fake.calls.length;
		const got = await readCodeHost({
			codeHost: host,
			before: null,
			logged: new Map(),
			onLists: new Set(),
			now: new Date()
		});
		return { got, calls: fake.calls.slice(from) };
	};

	it('makes as many calls for many pull requests as for few', async () => {
		const few = await firstRead(2);
		const many = await firstRead(6);
		expect(many.calls.length).toBe(few.calls.length);
	});

	it('still says of each what reading it alone says', async () => {
		const { got } = await firstRead(3);
		expect(got.cache.open.map((p) => [p.id, p.feature, p.checks, p.changes])).toEqual([
			[1, '101', 'green', true],
			[2, '102', 'green', true],
			[3, '103', 'green', true]
		]);
	});
});

describe('the in-process server', () => {
	it('shows Pull request from the Code host it was given', async () => {
		const host = new FakeCodeHost();
		await drafted(host, '20', true);
		ui = await startUi({
			root,
			port: 0,
			now: () => at,
			alive: () => true,
			every: () => () => {},
			codeHost: () => Promise.resolve(host)
		});
		const get = async () => (await fetch(`http://127.0.0.1:${String(ui?.port)}/`)).text();
		await vi.waitFor(async () => {
			expect(await get()).toContain('<i class="prk draft"></i>draft</span>');
		});
		expect(readPulls(pullsPath(root))?.open).toHaveLength(1);
	});

	// a Code host with two open pull requests, served for the Home repo and whatever else `extra` adds
	const serveTwo = async (extra: Partial<Parameters<typeof startUi>[0]>) => {
		const host = new FakeCodeHost();
		await drafted(host, '20');
		await drafted(host, '21');
		ui = await startUi({
			root,
			port: 0,
			now: () => at,
			alive: () => true,
			every: () => () => {},
			codeHost: () => Promise.resolve(host),
			codeHostOf: () => Promise.resolve(host),
			...extra
		});
		return async () => (await fetch(`http://127.0.0.1:${String(ui?.port)}/`)).text();
	};

	it('test-merges the Home repo and each other repo the Fleet reads, each by its own folder', async () => {
		const other = mkdtempSync(join(tmpdir(), 'nightjar-pulls-other-'));
		try {
			const asked = new Set<string>();
			const get = await serveTwo({
				repos: () => [
					{ name: 'o/app', root },
					{ name: 'o/api', root: other }
				],
				testMergesIn: (at) => (pulls, before) => {
					asked.add(at);
					return new FakeTestMerges().of(pulls, before);
				}
			});
			await vi.waitFor(async () => {
				await get();
				expect(asked).toEqual(new Set([root, other]));
				expect(readPulls(pullsPath(other))?.merges?.kind).toBe('merges');
			});
			await ui?.close();
			ui = null;
		} finally {
			rmSync(other, { recursive: true, force: true });
		}
	});

	it('runs git’s own test merges when it is given no stand-in', async () => {
		// the folder is no git checkout, so git's answer is a fault
		await serveTwo({ env: { PATH: process.env.PATH ?? '', HOME: root, XDG_CONFIG_HOME: root } });
		await vi.waitFor(() => {
			const merges = readPulls(pullsPath(root))?.merges;
			expect(merges?.kind === 'fault' ? merges.reason : '').toContain('git ls-remote failed');
		});
	});
});
