// The failed Pull checks of an open draft, as the drawer and the Logbook page list them from the page's last read of a fake Code host.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { featureMarker } from './build.js';
import type { FailedCheck, Pull } from './code-host.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { ownLogin } from './fakes/login.js';
import { FakeTracker } from './fakes/tracker.js';
import { readLogbook } from './logbook-reader.js';
import { fileLogbook } from './logbook.js';
import { readFactory } from './status-reader.js';
import { NO_LINKS } from './ui-links.js';
import { pullsPath, pullsView, readPulls, watchPulls, type PullsKnown } from './ui-pulls.js';
import { readUpcoming, type TrackerLists } from './ui-tracker.js';
import { logbookMain, renderPanels } from './ui.js';

ownLogin();
let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-failed-checks-'));
});
afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

const at = new Date(Date.UTC(2026, 10, 10, 9, 0));
const BUILT = 'Build #2 Share the function\n\nFactory-Ticket: 2\nFactory-Session: s-1';
const PERSON = 'Apply a suggestion from code review';
const BRANCH = 'factory/1-x';

const failed = (over: Partial<FailedCheck> = {}): FailedCheck => ({
	check: 'CI / test',
	job: 'test',
	step: 'npm test',
	logTail: 'three specs failed',
	...over
});

// a push that leaves the branch holding `messages`, the last one at `commit`
async function pushed(host: FakeCodeHost, commit: string, messages: readonly string[]) {
	host.commitAt = () => commit;
	host.commitsAt = () => messages;
	await host.push('here', BRANCH);
}

async function drafted(host: FakeCodeHost, messages: readonly string[]): Promise<Pull> {
	await pushed(host, 'abc1234def5678', messages);
	const pull = await host.createDraft({
		title: 'Reports',
		head: BRANCH,
		base: 'main',
		body: `Nightjar built #1.\n\n${featureMarker('1')}`
	});
	fileLogbook(root).write({
		at: at.toISOString(),
		feature: '1',
		kind: 'pullOpened',
		url: pull.url,
		created: true
	});
	return pull;
}

async function look(host: FakeCodeHost): Promise<PullsKnown> {
	const watch = watchPulls({
		root,
		codeHost: () => Promise.resolve(host),
		onLists: () => new Set(['1']),
		changed: () => {},
		every: () => () => {},
		now: () => at
	});
	await watch.looking();
	watch.stop();
	return watch.known();
}

async function lists(): Promise<TrackerLists> {
	const tracker = new FakeTracker('ann', () => at).add({
		id: '1',
		title: 'Reports',
		assignees: ['ann']
	});
	return { last: await readUpcoming({ tracker, person: 'ann' }, () => at), fault: null };
}

const section = (html: string) => /<section class="dfailed">[^]*?<\/section>/.exec(html)?.[0] ?? '';
const words = (html: string) =>
	html
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

// what the drawer and the Logbook page each say of the failed checks
async function shown(known: PullsKnown): Promise<{ drawer: string; logbook: string }> {
	const view = readFactory(root, { now: () => at, alive: () => true });
	const code = pullsView(root, known, at);
	const panels = renderPanels(root, view, NO_LINKS, await lists(), false, undefined, code);
	const drawer =
		panels
			.split('<div class="drawers" hidden>')[1]
			?.split('<div data-drawer="1">')[1]
			?.split('<div data-drawer=')[0] ?? '';
	const page = String(
		logbookMain(readLogbook(root, '1'), view, NO_LINKS, undefined, undefined, undefined, code)
	);
	return { drawer: section(drawer), logbook: section(page) };
}

async function both(host: FakeCodeHost): Promise<string> {
	const { drawer, logbook } = await shown(await look(host));
	expect(logbook).toBe(drawer);
	return words(drawer);
}

const NOT_NIGHTJARS =
	"Its head commit is not Nightjar's, so Nightjar will not fix these checks by itself: it leaves the draft to you.";

describe('the failed Pull checks of an open draft', () => {
	it('lists each with its job and step, on the short commit, and says a person’s commit is left to them', async () => {
		const host = new FakeCodeHost();
		const pull = await drafted(host, [BUILT, PERSON]);
		host.setChecks(pull, {
			pending: false,
			failed: [failed(), failed({ check: 'lint', job: '', step: '' })]
		});
		const said = await both(host);
		expect(said).toBe(
			`Failed Pull checks on commit abc1234 ${NOT_NIGHTJARS} CI / test Job test · Step npm test lint`
		);
		expect(said).not.toContain('three specs failed');
	});

	it('lists them without that sentence where the head commit is Nightjar’s', async () => {
		const host = new FakeCodeHost();
		const pull = await drafted(host, [PERSON, BUILT]);
		host.setChecks(pull, { pending: false, failed: [failed({ step: '' })] });
		expect(await both(host)).toBe('Failed Pull checks on commit abc1234 CI / test Job test');
	});

	it('finds the head commit by its id, wherever the Code host lists it, and says whose it is is not known without one', async () => {
		const host = new FakeCodeHost();
		const pull = await drafted(host, [BUILT, PERSON]);
		host.setChecks(pull, { pending: false, failed: [failed()] });
		const listed = host.openPulls;
		// a tie in time can put an older commit last
		host.openPulls = async (prefix) =>
			(await listed(prefix)).map((p) => ({ ...p, commits: [...p.commits].reverse() }));
		expect(await both(host)).toContain(NOT_NIGHTJARS);

		// a Code host module written before the id
		host.openPulls = async (prefix) =>
			(await listed(prefix)).map((p) => ({
				...p,
				commits: p.commits.map(({ message, at }) => ({ message, at }))
			}));
		const said = await both(host);
		expect(said).toContain("It is not known whether its head commit is Nightjar's.");
		expect(said).not.toContain('will not fix');
	});

	it('drops what it showed once a read finds the checks green or running, and follows a new commit', async () => {
		const host = new FakeCodeHost();
		const pull = await drafted(host, [BUILT]);
		const red = () => host.setChecks(pull, { pending: false, failed: [failed()] });
		red();
		expect(await both(host)).toContain('abc1234');

		host.setChecks(pull, { pending: false, failed: [] });
		expect(await both(host)).toBe('');

		red();
		host.setChecks(pull, { pending: true, failed: [] });
		expect(await both(host)).toBe('');

		await pushed(host, 'fed9876cba5432', [BUILT, PERSON]);
		host.setChecks(pull, { pending: false, failed: [failed({ check: 'build' })] });
		const said = await both(host);
		expect(said).toContain('on commit fed9876');
		expect(said).toContain('build Job test');
		expect(said).not.toContain('abc1234');
		expect(said).not.toContain('CI / test');
	});

	it('lists them on both where another machine opened it after the one the Logbook records', async () => {
		const host = new FakeCodeHost();
		const pull = await drafted(host, [BUILT]);
		host.setChecks(pull, { pending: false, failed: [failed()] });
		fileLogbook(root).write({
			at: new Date(at.getTime() + 1000).toISOString(),
			feature: '1',
			kind: 'pullOpened',
			url: 'https://code.example/pull/7',
			created: true
		});
		expect(await both(host)).toContain('CI / test');
	});

	it('escapes the names of the check, the job and the step', async () => {
		const host = new FakeCodeHost();
		const pull = await drafted(host, [BUILT]);
		host.setChecks(pull, {
			pending: false,
			failed: [failed({ check: '<b>c</b>', job: '<i>j</i>', step: '<u>s</u>' })]
		});
		const { drawer, logbook } = await shown(await look(host));
		for (const html of [drawer, logbook]) {
			expect(html).toContain('&#60;b&#62;c&#60;/b&#62;');
			expect(html).toContain('Job &#60;i&#62;j&#60;/i&#62;');
			expect(html).toContain('Step &#60;u&#62;s&#60;/u&#62;');
			expect(html).not.toContain('<b>c');
		}
	});

	it('still reads a cache written before it kept them, and lists none', async () => {
		const host = new FakeCodeHost();
		const pull = await drafted(host, [BUILT]);
		host.setChecks(pull, { pending: false, failed: [failed()] });
		const known = await look(host);
		const cache = readPulls(pullsPath(root));
		writeFileSync(
			pullsPath(root),
			JSON.stringify({
				...cache,
				open: cache?.open.map(({ failed: _f, nightjarHead: _n, ...before }) => before)
			})
		);
		expect(readPulls(pullsPath(root))?.open[0]?.checks).toBe('red');
		expect(await shown(known)).toEqual({ drawer: '', logbook: '' });
	});
});
