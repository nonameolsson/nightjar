// `nightjar ui` with `tracker.reach` "owner" (docs/adr/0026): the lists hold the Features of every repo of the owner, read as the run reads them, and a line of a Feature outside the Home repo names its repo. Driven through the command and a served page over a fake GitHub with a repo for each, the seam `ui-command.spec.ts` uses; `ui-owner-lists.spec.ts` holds the same without a port.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeGitHub } from './github/fake-github.js';
import { fileLogbook } from './logbook.js';
import { runNightjar } from './main.js';
import { recordRepo } from './repo-record.js';

const CRITERIA = '### Acceptance criteria\n\n- [ ] it works\n';

let dir: string;
let home: string;
let out: string[];
let err: string[];
let stop: AbortController;
let done: Promise<number> | null;
beforeEach(() => {
	dir = realpathSync(mkdtempSync(join(tmpdir(), 'nightjar-ui-owner-')));
	home = join(dir, 'home');
	mkdirSync(home);
	const checkout = join(dir, 'app');
	mkdirSync(checkout);
	spawnSync('git', ['init', '-q'], { cwd: checkout });
	out = [];
	stop = new AbortController();
	done = null;
	vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
	err = [];
	vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void err.push(a.join(' ')));
});
afterEach(async () => {
	stop.abort();
	await done;
	vi.restoreAllMocks();
	rmSync(dir, { recursive: true, force: true });
});

const checkout = () => join(dir, 'app');
const config = (reach: 'repo' | 'owner') => ({
	tracker: { type: 'github', repo: 'o/app', reach },
	codeHost: { type: 'github', repo: 'o/app' },
	check: 'npm test',
	allowedCommands: ['npm test']
});

// A Feature of ann's in the repo `on` is, with one Ticket; gives its number.
function feature(on: FakeGitHub, title: string, labels: string[]): number {
	const id = on.issue({ title, body: '', state: 'open', labels, assignees: ['ann'] });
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

// The owner's two repos: the Home repo with one Feature in the Queue, and o/other with one in the Queue, one waiting and one on the Shelf.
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
	other.issue({
		title: 'Old idea',
		body: '',
		state: 'open',
		labels: [],
		assignees: ['ann']
	});
	return { github, other };
}

// `nightjar ui` started on the Home repo, and its address
async function serve(github: FakeGitHub, reach: 'repo' | 'owner'): Promise<string> {
	writeFileSync(join(checkout(), 'factory.json'), JSON.stringify(config(reach)));
	done = runNightjar(['ui', '--port', '0'], {
		os: { platform: 'linux', kernel: '' },
		cwd: checkout(),
		env: { PATH: process.env.PATH, HOME: home, XDG_CONFIG_HOME: dir },
		gh: github.gh,
		stop: stop.signal
	});
	await vi.waitFor(() =>
		expect(
			out.some((l) => l.includes('http://127.0.0.1:')),
			err.join('\n')
		).toBe(true)
	);
	const port = /127\.0\.0\.1:(\d+)/.exec(
		out.find((l) => l.includes('http://127.0.0.1:')) ?? ''
	)?.[1];
	return `http://127.0.0.1:${port ?? ''}`;
}

const text = async (url: string) => (await fetch(url)).text();

// the Board's mat of one Standing, and its cards
const matOf = (html: string, state: string) =>
	(html.split('<div class="table">')[0] ?? '')
		.split(`<section class="mat" data-state="${state}"`)[1]
		?.split('<section')[0] ?? '';
const cardsOf = (mat: string) => mat.split('<article').slice(1);

const REPO_NAMED = '<small class="listrepo" title="o/other">o/other</small>';

describe('nightjar ui with tracker.reach "owner"', () => {
	it('lists the Queue, Waiting on you and the Shelf across the owner, each Feature of another repo naming its repo after its title', async () => {
		const { github } = owner();
		const url = await serve(github, 'owner');
		await vi.waitFor(async () => expect(await text(`${url}/`)).toContain('Billing export'), {
			timeout: 10_000
		});
		const html = await text(`${url}/`);
		const queue = cardsOf(matOf(html, 'queue'));
		expect(queue).toHaveLength(2);
		const home = queue.find((c) => c.includes('Saved filters')) ?? '';
		const away = queue.find((c) => c.includes('Billing export')) ?? '';
		// a Home repo line is as it was, and the other's names its repo, in the Tracker's own spelling
		expect(home).toContain('data-feature="1"');
		expect(home).not.toContain('listrepo');
		expect(away).toContain('data-feature="o/other#1"');
		expect(away).toContain(REPO_NAMED);
		expect(away.indexOf('Billing export')).toBeLessThan(away.indexOf(REPO_NAMED));
		const waiting = matOf(html, 'waiting');
		expect(waiting).toContain('Audit trail');
		expect(waiting).toContain(REPO_NAMED);
		const shelf = matOf(html, 'shelf');
		expect(shelf).toContain('Old idea');
		expect(shelf).toContain(REPO_NAMED);
		// the Overview and the Table name it as well
		expect(html.split('<div class="overview">')[1]).toContain(REPO_NAMED);
		expect(html.split('<div class="table">')[1]).toContain(REPO_NAMED);
		// the page only reads
		expect(github.calls.filter((c) => c.method !== 'GET')).toEqual([]);
	});

	it('links a Feature of another repo to its issue there', async () => {
		const { github } = owner();
		const url = await serve(github, 'owner');
		await vi.waitFor(async () => expect(await text(`${url}/`)).toContain('Billing export'), {
			timeout: 10_000
		});
		expect(await text(`${url}/`)).toContain('href="https://github.com/o/other/issues/1"');
	});

	it("opens a Feature of another repo's detail panel, and its Logbook from that repo's recorded root", async () => {
		const { github } = owner();
		const otherRoot = join(dir, 'other');
		mkdirSync(join(otherRoot, '.factory'), { recursive: true });
		fileLogbook(otherRoot).write({
			at: '2026-05-01T10:00:00.000Z',
			feature: 'o/other#1',
			kind: 'buildStarted',
			by: 'go',
			branch: 'factory/1-billing-export',
			workflow: null
		});
		recordRepo(home, { name: 'o/other', root: otherRoot });
		const url = await serve(github, 'owner');
		await vi.waitFor(async () => expect(await text(`${url}/`)).toContain('Billing export'), {
			timeout: 10_000
		});
		const panel = await fetch(`${url}/feature?id=${encodeURIComponent('o/other#1')}`);
		expect(panel.status).toBe(200);
		const body = await panel.text();
		expect(body).toContain('Billing export');
		expect(body).toContain('Build Billing export');
		expect(body).toContain('Tickets in Build order');
		// its Logbook is the other repo's: the section links to the page with the repo named
		expect(body).toContain(
			`/features/${encodeURIComponent('o/other#1')}?repo=${encodeURIComponent('o/other')}`
		);
		const book = await fetch(`${url}/features/${encodeURIComponent('o/other#1')}`);
		expect(book.status).toBe(200);
		const page = await book.text();
		expect(page).toContain('Logbook of');
		expect(page).toContain('factory/1-billing-export');
		expect(page).toContain(`?repo=${encodeURIComponent('o/other')}`);
	});

	it('reads the Home repo alone, and names no repo, without reach "owner"', async () => {
		const { github } = owner();
		const url = await serve(github, 'repo');
		await vi.waitFor(async () => expect(await text(`${url}/`)).toContain('Saved filters'), {
			timeout: 10_000
		});
		const html = await text(`${url}/`);
		expect(html).not.toContain('Billing export');
		expect(html).not.toContain('<small class="listrepo"');
	});
});
