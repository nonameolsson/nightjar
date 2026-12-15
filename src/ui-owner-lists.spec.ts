// The page's lists with `tracker.reach` "owner" (docs/adr/0026), over the GitHub Tracker the run uses and a fake GitHub with a repo for each; no server, so it runs where no port may be bound. `ui-owner.spec.ts` drives the same through `nightjar ui`.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ownLogin } from './fakes/login.js';
import { FakeGitHub } from './github/fake-github.js';
import { GitHubTracker } from './github/tracker.js';
import { fileLogbook } from './logbook.js';
import { readLogbook } from './logbook-reader.js';
import { repoOfItem } from './repo-line.js';
import { DEFAULT_SIGNAL_NAMES } from './signals.js';
import { readFactory } from './status-reader.js';
import { logbookSection, renderPanels } from './ui.js';
import { linksFor } from './ui-links.js';
import { STYLE } from './ui-style.js';
import { readFeature, readUpcoming } from './ui-tracker.js';

// the machine's own Claude login and its Pause never reach a page
ownLogin();
const at = new Date(Date.UTC(2026, 9, 30, 9, 0));
const CRITERIA = '### Acceptance criteria\n\n- [ ] it works\n';
const REPO_NAMED = '<small class="listrepo" title="o/other">o/other</small>';

// A Feature of ann's in the repo `on` is, with one Ticket; gives its number.
function feature(on: FakeGitHub, title: string, labels: string[], body = ''): number {
	const id = on.issue({ title, body, state: 'open', labels, assignees: ['ann'] });
	const ticket = on.issue({
		title: `Build ${title}`,
		body: CRITERIA,
		state: 'open',
		labels: ['ready-for-agent'],
		assignees: []
	});
	on.addSubIssue(id, ticket);
	return id;
}

// The Home repo o/app with one Feature in the Queue, and o/other beside it with one in the Queue, one waiting and one on the Shelf.
function owner() {
	const github = new FakeGitHub('o/app', 'ann');
	const other = github.other('o/other');
	feature(github, 'Saved filters', ['factory-go']);
	feature(other, 'Billing export', ['factory-go']);
	other.issue({
		title: 'Audit trail',
		body: '',
		state: 'open',
		labels: ['needs-info'],
		assignees: ['ann']
	});
	other.issue({ title: 'Old idea', body: '', state: 'open', labels: [], assignees: ['ann'] });
	return github;
}

const trackerOf = (github: FakeGitHub, reach: 'repo' | 'owner') =>
	new GitHubTracker(
		'o/app',
		github.gh,
		DEFAULT_SIGNAL_NAMES,
		undefined,
		undefined,
		undefined,
		undefined,
		reach
	);

describe('the page over the owner’s repos', () => {
	let root: string;
	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), 'nightjar-ui-owner-lists-'));
	});
	afterEach(() => {
		rmSync(root, { recursive: true, force: true });
	});
	const panels = (last: Awaited<ReturnType<typeof readUpcoming>>) =>
		renderPanels(root, readFactory(root, { now: () => at, alive: () => true }), undefined, {
			last,
			fault: null
		});
	const board = (html: string) => html.split('<div class="table">')[0] ?? '';
	const mat = (html: string, state: string) =>
		board(html).split(`<section class="mat" data-state="${state}"`)[1]?.split('<section')[0] ?? '';
	const cardsOf = (text: string) => text.split('<article').slice(1);

	it('reads the Queue, Waiting on you and the Shelf across the owner through the run’s listing', async () => {
		const github = owner();
		const got = await readUpcoming(
			{ tracker: trackerOf(github, 'owner'), person: 'ann' },
			() => at
		);
		expect(got.queue.map((q) => q.id)).toEqual(['1', 'o/other#1']);
		expect(got.waiting.map((w) => w.id)).toEqual(['o/other#3']);
		expect(got.shelf?.features.map((f) => f.id)).toEqual(['o/other#4']);
		// one call across repos, not one per repo
		expect(
			github.calls.filter((c) => c.method === 'GET' && c.path === 'issues').length
		).toBeGreaterThan(0);
		expect(github.calls.filter((c) => c.method !== 'GET')).toEqual([]);
	});

	it('names the repo of a Feature that lives outside the Home repo in Muted after its title, on every list', async () => {
		const github = owner();
		const html = panels(
			await readUpcoming({ tracker: trackerOf(github, 'owner'), person: 'ann' }, () => at)
		);
		const queue = cardsOf(mat(html, 'queue'));
		expect(queue).toHaveLength(2);
		const home = queue.find((c) => c.includes('Saved filters')) ?? '';
		const away = queue.find((c) => c.includes('Billing export')) ?? '';
		// a Home repo line is as it was
		expect(home).not.toContain('listrepo');
		expect(away).toContain(REPO_NAMED);
		expect(away.indexOf('Billing export')).toBeLessThan(away.indexOf(REPO_NAMED));
		expect(mat(html, 'waiting')).toContain('Audit trail');
		expect(mat(html, 'waiting')).toContain(REPO_NAMED);
		expect(mat(html, 'shelf')).toContain('Old idea');
		expect(mat(html, 'shelf')).toContain(REPO_NAMED);
		expect(html.split('<div class="overview">')[1]).toContain(REPO_NAMED);
		expect(html.split('<div class="table">')[1]).toContain(REPO_NAMED);
		// its title still opens the drawer for the Feature by its id in the Tracker
		expect(away).toContain('data-feature="o/other#1"');
	});

	it('cuts a long repo name with an ellipsis and holds it whole in its title', async () => {
		const github = new FakeGitHub('o/app', 'ann');
		const long = 'a-very-long-repository-name-for-a-service-of-the-billing-team';
		feature(github.other(`o/${long}`), 'Billing export', ['factory-go']);
		const html = panels(
			await readUpcoming({ tracker: trackerOf(github, 'owner'), person: 'ann' }, () => at)
		);
		expect(mat(html, 'queue')).toContain(
			`<small class="listrepo" title="o/${long}">o/${long}</small>`
		);
		// the cut is the stylesheet's: one line, ended by an ellipsis
		expect(STYLE).toMatch(
			/\.listrepo \{[^}]*overflow: hidden;[^}]*text-overflow: ellipsis;[^}]*white-space: nowrap/
		);
	});

	it('shows the page as before without reach "owner": the Home repo’s Features alone, naming no repo', async () => {
		const github = owner();
		const html = panels(
			await readUpcoming({ tracker: trackerOf(github, 'repo'), person: 'ann' }, () => at)
		);
		expect(mat(html, 'queue')).toContain('Saved filters');
		expect(html).not.toContain('Billing export');
		expect(html).not.toContain('<small class="listrepo"');
	});

	it('places a Feature of another repo on that repo, as a `**Repo:**` line would', async () => {
		const github = owner();
		const got = await readUpcoming(
			{ tracker: trackerOf(github, 'owner'), person: 'ann' },
			() => at
		);
		expect(got.queue.find((q) => q.id === 'o/other#1')?.repo).toBe('o/other');
		expect(got.queue.find((q) => q.id === '1')?.repo).toBeUndefined();
	});

	it('lists a Queued Feature of another repo on that repo’s shelf in the Fleet', async () => {
		const github = owner();
		const other = join(root, 'other');
		mkdirSync(join(other, '.factory'), { recursive: true });
		const last = await readUpcoming(
			{ tracker: trackerOf(github, 'owner'), person: 'ann' },
			() => at
		);
		const html = renderPanels(
			root,
			readFactory(root, { now: () => at, alive: () => true }),
			undefined,
			{ last, fault: null },
			false,
			undefined,
			undefined,
			{
				repos: [
					{ name: 'o/app', root },
					{ name: 'o/other', root: other }
				],
				now: at
			}
		);
		expect(html).toMatch(
			/<tr class="fline"[^>]*data-repo="o\/other"[^>]*data-feature="o\/other#1"/
		);
		expect(html).toMatch(/<tr class="fline"[^>]*data-repo="o\/app"[^>]*data-feature="1"/);
	});

	it('links the Logbook section of a Feature built in another repo to that repo’s Logbook page', () => {
		fileLogbook(root).write({
			at: at.toISOString(),
			feature: 'o/other#1',
			kind: 'buildStarted',
			by: 'go',
			branch: 'factory/1-billing-export',
			workflow: null
		});
		const html = logbookSection(readLogbook(root, 'o/other#1'), undefined, false, 'o/other');
		expect(html).toContain(
			`href="/features/${encodeURIComponent('o/other#1')}?repo=${encodeURIComponent('o/other')}"`
		);
	});

	it('reads a Feature of another repo for its detail panel, with its Tickets in that repo', async () => {
		const github = owner();
		const got = await readFeature(trackerOf(github, 'owner'), 'o/other#1', []);
		expect(got.feature.title).toBe('Billing export');
		expect(got.tickets.map((t) => [t.id, t.title])).toEqual([
			['o/other#2', 'Build Billing export']
		]);
	});

	it('keeps the `**Repo:**` line of a Feature over the repo it lives in', async () => {
		const github = new FakeGitHub('o/app', 'ann');
		feature(github.other('o/other'), 'Billing export', ['factory-go'], '**Repo:** o/third');
		const got = await readUpcoming(
			{ tracker: trackerOf(github, 'owner'), person: 'ann' },
			() => at
		);
		expect(got.queue.map((q) => [q.id, q.repo])).toEqual([['o/other#1', 'o/third']]);
	});

	it('links a Feature of another repo to its issue there', () => {
		writeFileSync(
			join(root, 'factory.json'),
			JSON.stringify({
				tracker: { type: 'github', repo: 'o/app', reach: 'owner' },
				codeHost: { type: 'github', repo: 'o/app' },
				check: 'npm test',
				allowedCommands: ['npm test']
			})
		);
		const links = linksFor(root, null);
		expect(links.issue('o/other#7')).toBe('https://github.com/o/other/issues/7');
		expect(links.issue('7')).toBe('https://github.com/o/app/issues/7');
		expect(links.issue('a/b/c#4')).toBeNull();
		expect(repoOfItem('o/other#1')).toBe('o/other');
		expect(repoOfItem('12')).toBeNull();
		expect(repoOfItem('o/other')).toBeNull();
		expect(repoOfItem('a/b/c#4')).toBeNull();
	});
});
