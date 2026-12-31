// The Merge order on the Board and in the drawer, drawn from a look at a fake Code host with git's test merges kept in memory; no server.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { featureMarker } from './build.js';
import type { Cause } from './cause.js';
import type { Pull } from './code-host.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { ownLogin } from './fakes/login.js';
import { statusFile } from './fakes/status.js';
import { FakeTestMerges } from './fakes/test-merges.js';
import { FakeTracker } from './fakes/tracker.js';
import { fileLogbook } from './logbook.js';
import { fileSpend, ledgerPath } from './ledger.js';
import { readFactory } from './status-reader.js';
import { StatusFile, statusPath } from './status.js';
import type { TestMergeAnswer } from './test-merges.js';
import { NO_LINKS } from './ui-links.js';
import {
	conflictTurns,
	mergeOrderHtml,
	mergeOrderShown,
	mergePlaceHtml
} from './ui-merge-order.js';
import { pullsView, watchPulls } from './ui-pulls.js';
import { readUpcoming } from './ui-tracker.js';
import { renderPanels } from './ui.js';

// the machine's own Claude login and its Pause never reach a page
ownLogin();
let root: string;
let host: FakeCodeHost;
let git: FakeTestMerges;
let tracker: FakeTracker;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-merge-order-'));
	host = new FakeCodeHost();
	git = new FakeTestMerges();
	tracker = new FakeTracker('ann', () => at);
});
afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

const at = new Date(Date.UTC(2026, 11, 28, 9, 0));

// A Feature of ann's with an open draft
async function drafted(
	feature: string,
	title: string,
	signals: Parameters<FakeTracker['add']>[0]['signals'] = []
): Promise<Pull> {
	tracker.add({ id: feature, title, assignees: ['ann'], signals });
	return host.createDraft({
		title,
		head: `factory/${feature}-x`,
		base: 'main',
		body: `Nightjar built #${feature}.\n\n${featureMarker(feature)}`
	});
}

// Two of them clash, the one opened first given first
function clash(a: Pull, b: Pull, files: readonly string[]) {
	git.clashes.push([a.id, b.id]);
	git.clashFiles.set(`${String(a.id)}-${String(b.id)}`, files);
}

function conflict(pull: Pull, files: readonly string[]) {
	host.setConflict(pull, 'yes');
	git.conflicts.set(pull.id, files);
}

// The page after one look at the Tracker and the Code host
async function page(): Promise<string> {
	const last = await readUpcoming({ tracker, person: 'ann' }, () => at);
	const watch = watchPulls({
		root,
		codeHost: () => Promise.resolve(host),
		onLists: () => new Set(Array.from({ length: 30 }, (_, i) => String(i + 1))),
		testMerges: git.of,
		changed: () => {},
		every: () => () => {},
		now: () => at
	});
	await watch.looking();
	watch.stop();
	const view = readFactory(root, { now: () => at, alive: () => true });
	const code = pullsView(root, watch.known(), at);
	return renderPanels(root, view, NO_LINKS, { last, fault: null }, false, undefined, code);
}

const pullMat = (html: string) =>
	html.split('<section class="mat" data-state="pull"')[1]?.split('</section>')[0] ?? '';

// What the Mat says before its first card
const over = (html: string) => pullMat(html).split('<article')[0] ?? '';
const cards = (html: string) => pullMat(html).split('<article').slice(1);

const drawer = (html: string, id: string) =>
	html
		.split('<div class="drawers" hidden>')[1]
		?.split(`<div data-drawer="${id}">`)[1]
		?.split('<div data-drawer=')[0] ?? '';

const place = (html: string, id: string) =>
	words(/<section class="dorder">[^]*?<\/section>/.exec(drawer(html, id))?.[0] ?? '');

// The text a person reads, a line for each paragraph and list item
const words = (html: string) =>
	html
		.replace(/<svg[^]*?<\/svg>/g, '')
		.replace(/<\/(?:p|li|h3)>|<p[^>]*>/g, '\n')
		.replace(/<[^>]*>/g, '')
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => line !== '');

// The parts of the order by name, each with its lines
function parts(html: string): Record<string, string[]> {
	const found = over(html)
		.split('<p class="mo-part">')
		.slice(1)
		.map((part) => words(part));
	return Object.fromEntries(found.map(([name = '', ...lines]) => [name, lines]));
}

describe('the Merge order over the Board’s Pull request cards', () => {
	it('says which can go in any order, which to merge next, and why each of the rest waits, by number, clash and file', async () => {
		const free = await drafted('1', 'Bulk edit');
		const month = await drafted('2', 'Reports by month');
		const team = await drafted('3', 'Reports by team');
		const slack = await drafted('4', 'Slack alerts');
		const sounds = await drafted('5', 'Alert sounds');
		clash(month, team, ['docs/architecture.md']);
		clash(slack, sounds, ['src/rules.ts']);
		conflict(slack, ['src/send.ts']);
		conflict(sounds, ['package.json', 'src/send.ts', 'src/settings.ts', 'src/ui.ts']);
		const html = await page();
		expect(parts(html)).toEqual({
			'In any order': [`Bulk edit pull request #${String(free.id)}`],
			'Merge next': [
				`Reports by month pull request #${String(month.id)}`,
				`clashes with #${String(team.id)} in docs/architecture.md`
			],
			Then: [
				`Reports by team pull request #${String(team.id)}`,
				`clashes with #${String(month.id)} in docs/architecture.md`,
				`Slack alerts pull request #${String(slack.id)}`,
				`conflicts with the base in src/send.ts; clashes with #${String(sounds.id)} in src/rules.ts`,
				`Alert sounds pull request #${String(sounds.id)}`,
				`conflicts with the base in package.json, src/send.ts and 2 more; clashes with #${String(slack.id)} in src/rules.ts`
			]
		});
		// each links its pull request, and those that wait are numbered by their place among all five
		for (const pull of [free, month, team, slack, sounds])
			expect(over(html)).toContain(`<a class="ext" href="${pull.url}"`);
		expect(over(html)).toContain('<ol class="mo-list" start="3">');
	});

	it('has two that clash each name the other and the file, on the Board and in both drawers', async () => {
		const a = await drafted('1', 'Alpha');
		const b = await drafted('2', 'Bravo');
		clash(a, b, ['src/shared.ts']);
		const html = await page();
		const [toB, toA] = [b, a].map((p) => `clashes with #${String(p.id)} in src/shared.ts`);
		expect(parts(html)).toEqual({
			'Merge next': [`Alpha pull request #${String(a.id)}`, toB],
			Then: [`Bravo pull request #${String(b.id)}`, toA]
		});
		expect(place(html, '1')).toEqual(['Merge order', 'Merge this one next.', toB]);
		expect(place(html, '2')).toEqual(['Merge order', 'Number 2 of 2 in the order.', toA]);
	});

	it('leaves out a Feature handed back, one that builds and one whose last Build failed, and a clash with any of them', async () => {
		const free = await drafted('1', 'Alpha');
		const also = await drafted('2', 'Bravo');
		const handed = await drafted('3', 'Handed', ['human']);
		const building = await drafted('4', 'Building', ['working']);
		const failed = await drafted('5', 'Failed');
		// one whose issue is closed keeps its card in Pull request though its Build failed
		const closed = await drafted('6', 'Failed and closed');
		tracker.add({ id: '6', title: 'Failed and closed', assignees: ['ann'], open: false });
		for (const other of [handed, building, failed, closed]) clash(free, other, ['src/shared.ts']);
		const book = fileLogbook(root);
		for (const { feature, url } of [
			{ feature: '5', url: failed.url },
			{ feature: '6', url: closed.url }
		]) {
			const entry = { at: at.toISOString(), feature };
			book.write({ ...entry, kind: 'buildStarted', by: 'go', branch: 'x', workflow: null });
			book.write({ ...entry, kind: 'pullOpened', url, created: true });
			book.write({ ...entry, kind: 'buildStarted', by: 'feedback', branch: 'x', workflow: null });
			book.write({ ...entry, kind: 'fault', place: 'in setup', why: 'disk full', passing: false });
		}
		statusFile(root, {
			doing: {
				kind: 'building',
				feature: '4',
				ticket: null,
				step: 'build',
				round: 1,
				rounds: 3,
				session: null,
				startedAt: at.toISOString(),
				featureStartedAt: at.toISOString()
			}
		});
		const html = await page();
		// each of them is still on the page, two on a Pull request card
		for (const title of ['Handed', 'Failed and closed'])
			expect(cards(html).filter((c) => c.includes(title))).toHaveLength(1);
		for (const id of ['3', '4', '5', '6']) expect(html).toContain(`data-drawer="${id}"`);
		expect(parts(html)).toEqual({
			'In any order': [
				`Alpha pull request #${String(free.id)}`,
				`Bravo pull request #${String(also.id)}`
			]
		});
		for (const id of ['3', '4', '5', '6']) expect(place(html, id)).toEqual([]);
	});

	it('shows nothing with one pull request in line, or none, even while git cannot answer', async () => {
		expect(over(await page())).not.toContain('Merge order');
		await drafted('1', 'Alpha');
		await drafted('2', 'Handed', ['human']);
		git.fault = 'git is not on the PATH.';
		const html = await page();
		expect(cards(html)).toHaveLength(2);
		expect(html).not.toContain('Merge order');
	});

	it('calls none Merge next while every one in line conflicts with the base, and names the first to resolve', async () => {
		const a = await drafted('1', 'Alpha');
		const b = await drafted('2', 'Bravo');
		conflict(a, ['src/a.ts']);
		conflict(b, ['src/b.ts']);
		const html = await page();
		expect(html).not.toContain('Merge next');
		expect(parts(html)).toEqual({
			'Next in line': [
				`Alpha pull request #${String(a.id)}`,
				'once its conflicts with the base in src/a.ts are resolved'
			],
			Then: [`Bravo pull request #${String(b.id)}`, 'conflicts with the base in src/b.ts']
		});
		expect(place(html, '1')).toEqual([
			'Merge order',
			'Next in line, once its conflicts with the base are resolved.',
			'conflicts with the base in src/a.ts'
		]);
	});

	it('says a conflict only the Code host knows of, with no file', async () => {
		await drafted('1', 'Alpha');
		host.setConflict(await drafted('2', 'Bravo'), 'yes');
		expect(parts(await page()).Then?.[1]).toBe('conflicts with the base');
	});

	it('says in one line why the order is not known when git could not answer, over the same cards', async () => {
		await drafted('1', 'Alpha');
		await drafted('2', 'Bravo');
		const before = await page();
		git.fault = 'git merge-tree failed: <b>unknown</b> option';
		const html = await page();
		expect(words(over(html).split('<div class="lines"')[1] ?? '')).toContain(
			'Merge order not known: git merge-tree failed: &#60;b&#62;unknown&#60;/b&#62; option'
		);
		expect(over(html)).not.toContain('In any order');
		expect(cards(html)).toEqual(cards(before));
		expect(place(html, '1')).toEqual([]);
	});

	it('shows markup in a title and in a file’s name as text', async () => {
		const a = await drafted('1', 'Alpha <b>bold</b>');
		const b = await drafted('2', 'Bravo');
		clash(a, b, ['src/<b>.ts']);
		const html = await page();
		expect(over(html)).toContain('Alpha &#60;b&#62;bold&#60;/b&#62;');
		expect(over(html)).toContain('<code>src/&#60;b&#62;.ts</code>');
		expect(over(html)).not.toContain('<b>');
		expect(drawer(html, '1')).toContain('<code>src/&#60;b&#62;.ts</code>');
	});

	it('lists every file of a clash in the drawer, where the Board names two', async () => {
		const a = await drafted('1', 'Alpha');
		const b = await drafted('2', 'Bravo');
		clash(a, b, ['a.ts', 'b.ts', 'c.ts', 'd.ts']);
		const html = await page();
		const other = `clashes with #${String(b.id)} in`;
		expect(parts(html)['Merge next']?.[1]).toBe(`${other} a.ts, b.ts and 2 more`);
		expect(place(html, '1')[2]).toBe(`${other} a.ts, b.ts, c.ts and d.ts`);
	});

	it('marks a conflict with the mark the cards use, beside its words, and a clash by words alone', async () => {
		await drafted('1', 'Alpha');
		conflict(await drafted('2', 'Bravo'), ['a.ts']);
		expect(over(await page())).toMatch(
			/<p class="mo-why"><span class="cf"><svg class="fm"[^]*?<\/svg><\/span> conflicts with the base/
		);
	});
});

describe('a conflict on a draft handed back', () => {
	type Causes = readonly [Cause, ...Cause[]];

	const conflictsSetTo = (enabled: boolean) => {
		writeFileSync(
			join(root, 'factory.json'),
			JSON.stringify({
				tracker: { type: 'github', repo: 'o/app' },
				codeHost: { type: 'github', repo: 'o/app' },
				check: 'npm test',
				allowedCommands: ['npm test'],
				conflicts: { enabled }
			})
		);
	};

	// A draft handed back with a step for each of `causes`, which conflicts with the base
	async function handedBack(feature: string, title: string, causes: Causes): Promise<Pull> {
		const pull = await drafted(feature, title, ['human']);
		conflict(pull, ['src/a.ts']);
		const back = {
			why: 'it stopped',
			cause: causes[0],
			...(causes.length === 1 ? {} : { steps: causes.map((cause) => ({ cause })) })
		};
		const entry = { at: at.toISOString(), feature };
		const book = fileLogbook(root);
		book.write({ ...entry, kind: 'buildStarted', by: 'go', branch: 'x', workflow: null });
		book.write({ ...entry, kind: 'pullOpened', url: pull.url, created: true });
		book.write({ ...entry, kind: 'handed', to: 'human', ...back });
		new StatusFile({
			path: statusPath(root),
			spend: fileSpend(ledgerPath(root)),
			now: () => at,
			pid: 42,
			dailyUsd: 8
		}).happened({ kind: 'needs-info', feature, ticket: null, ...back });
		return pull;
	}

	const cardOf = (html: string, title: string) => cards(html).find((c) => c.includes(title)) ?? '';
	const steps = (html: string, id: string) =>
		[...drawer(html, id).matchAll(/<p class="dname">([^]*?)<\/p>/g)].map((m) =>
			words(m[1] ?? '').join(' ')
		);
	const THEIRS = 'Merge the base branch in conflict';
	const RESOLVES = 'Nightjar resolves the conflict';

	it('is Nightjar’s to resolve once the one in line is merged, and no step of its own steps', async () => {
		conflictsSetTo(true);
		const free = await drafted('1', 'Alpha');
		await handedBack('2', 'Handed', ['tripwire']);
		const html = await page();
		const line = `${RESOLVES} once pull request #${String(free.id)} is merged`;
		const card = cardOf(html, 'Handed');
		expect(words(card)).toContain(line);
		expect(card).toContain(`data-waits-for="${String(free.id)}"`);
		// the conflict's own mark stays, on the card and among the drawer's facts
		expect(card).toContain('conflict</span>');
		expect(drawer(html, '2').split('<ol class="dsteps"')[0]).toContain('conflict</span>');
		expect(words(drawer(html, '2')).join('\n')).toContain(line);
		expect(drawer(html, '2')).toContain('Your move:');
		expect(steps(html, '2')).not.toContain(THEIRS);
		expect(steps(html, '2').at(-1)).toBe('Give the Go');
	});

	it('takes the handed-back ones one at a time where none in line comes first', async () => {
		conflictsSetTo(true);
		const first = await handedBack('1', 'First', ['pullChecks']);
		await handedBack('2', 'Second', ['question', 'review']);
		const html = await page();
		expect(words(cardOf(html, 'First'))).toContain(RESOLVES);
		expect(cardOf(html, 'First')).not.toContain('data-waits-for');
		const line = `${RESOLVES} after that of pull request #${String(first.id)}`;
		expect(words(cardOf(html, 'Second'))).toContain(line);
		expect(words(drawer(html, '2')).join('\n')).toContain(line);
	});

	it('is not in the Merge order, whoever resolves it', async () => {
		conflictsSetTo(true);
		await drafted('1', 'Alpha');
		await drafted('2', 'Bravo');
		await handedBack('3', 'Handed', ['review']);
		const html = await page();
		expect(over(html)).toContain('Bravo');
		expect(over(html)).not.toContain('Handed');
		expect(place(html, '3')).toEqual([]);
	});

	it.each<{ causes: Causes }>([
		{ causes: ['conflict'] },
		{ causes: ['check'] },
		{ causes: ['review', 'check'] },
		{ causes: ['machine'] },
		{ causes: ['changes'] },
		{ causes: ['secretFound'] }
	])('is the person’s after a hand-back for $causes', async ({ causes }) => {
		conflictsSetTo(true);
		await handedBack('1', 'Handed', causes);
		const html = await page();
		expect(html).not.toContain(RESOLVES);
		expect(steps(html, '1').filter((s) => s.endsWith('conflict'))).toHaveLength(1);
	});

	it('is the person’s where no hand-back is on record here, and with conflicts off', async () => {
		conflictsSetTo(true);
		conflict(await drafted('1', 'Unrecorded', ['human']), ['src/a.ts']);
		const unrecorded = await page();
		expect(unrecorded).not.toContain(RESOLVES);
		expect(steps(unrecorded, '1').filter((s) => s.endsWith('conflict'))).toHaveLength(1);
		conflictsSetTo(false);
		await handedBack('2', 'Handed', ['review']);
		const off = await page();
		expect(off).not.toContain(RESOLVES);
		expect(steps(off, '2')).toContain(THEIRS);
	});
});

describe('conflictTurns', () => {
	const pull = (
		number: number,
		place: 'inLine' | 'handedBack',
		more: { conflicting?: boolean; fixable?: boolean } = {}
	) => ({
		number,
		url: `u${String(number)}`,
		place,
		conflicting: true,
		fixable: true,
		...more
	});
	const waits = (pulls: Parameters<typeof conflictTurns>[0], answer?: TestMergeAnswer) =>
		Object.fromEntries(
			[...conflictTurns(pulls, answer)].map(([url, t]) => [url, t.waitsFor?.number ?? null])
		);

	it('puts one in line that can be fixed before every handed-back one, and passes over one that cannot', () => {
		expect(waits([pull(1, 'handedBack'), pull(2, 'inLine')])).toEqual({ u1: 2, u2: null });
		const stuck = pull(2, 'inLine', { fixable: false });
		expect(waits([pull(1, 'handedBack'), stuck])).toEqual({ u1: null });
	});

	it('orders the handed-back ones by their clashes among themselves alone', () => {
		const answer: TestMergeAnswer = {
			kind: 'merges',
			tips: { base: 'b', branches: {} },
			pulls: [],
			clashes: [
				{ pulls: [1, 2], files: ['a.ts'] },
				{ pulls: [1, 3], files: ['a.ts'] },
				{ pulls: [2, 9], files: ['a.ts'] }
			],
			unread: []
		};
		const three = [pull(1, 'handedBack'), pull(2, 'handedBack'), pull(3, 'handedBack')];
		expect(waits([...three, pull(9, 'inLine', { fixable: false })], answer)).toEqual({
			u1: 2,
			u2: null,
			u3: 2
		});
	});
});

describe('mergeOrderShown', () => {
	const pull = (number: number, conflicting = false) => ({
		number,
		conflicting,
		url: `https://example.test/pull/${String(number)}`,
		feature: String(number)
	});
	const merges = (
		numbers: readonly number[],
		clashes: readonly (readonly [number, number])[] = []
	): TestMergeAnswer => ({
		kind: 'merges',
		tips: { base: 'b', branches: {} },
		pulls: numbers.map((number) => ({ number, branch: `x/${String(number)}`, conflicts: [] })),
		clashes: clashes.map((pulls) => ({ pulls, files: ['a.ts'] })),
		unread: []
	});

	it('is nothing before the first test merges', () => {
		expect(mergeOrderShown([pull(1), pull(2)], undefined)).toBeUndefined();
	});

	it('does not say to merge next one whose branch git could not read, but that nothing is known of its clashes', () => {
		const shown = mergeOrderShown([pull(1), pull(2), pull(3)], merges([2, 3], [[2, 3]]));
		expect(shown).toMatchObject({
			pulls: [
				{ number: 2, place: 'next', at: 1, of: 3 },
				{ number: 1, place: 'then', at: 2, of: 3 },
				{ number: 3, place: 'then', at: 3, of: 3 }
			]
		});
		expect(words(mergeOrderHtml(shown))).toContain(
			'its branch could not be read, so what it clashes with is not known'
		);
	});

	it('says a title is not read yet, and links no address that is not http', () => {
		const odd = { ...pull(1), url: 'javascript:alert(1)' };
		const html = mergeOrderHtml(mergeOrderShown([odd, pull(2)], merges([1, 2])));
		expect(html).toContain('title not read yet');
		expect(html).not.toContain('javascript:');
	});

	it('gives a pull request that is not in line no lines in its drawer', () => {
		expect(mergePlaceHtml(undefined)).toBe('');
	});
});
