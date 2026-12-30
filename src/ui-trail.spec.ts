// The trail in the head of a Logbook, Session or Workflow page, and the view each link to one of them names: Today, the Board, the Table, the Overview and the Fleet link to a Logbook with `?from=<view>`, and the page it opens starts its trail there (at the Board with none, or one the page does not have). Most specs draw the page in this process, over a fake Tracker, so no port opens; the last describe serves it.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ownLogin } from './fakes/login.js';
import { FakeTracker } from './fakes/tracker.js';
import { fileSpend, ledgerPath, record } from './ledger.js';
import { readLogbook } from './logbook-reader.js';
import type { SessionWhere } from './session-where.js';
import { readFactory } from './status-reader.js';
import { StatusFile } from './status.js';
import {
	comparePage,
	logbookPage,
	noSessionPage,
	renderPanels,
	sessionPage,
	startUi,
	templatePage,
	type Ui,
	workflowPage,
	workflowsPage
} from './ui.js';
import { inView, linksFor, namedIn, NO_LINKS, type Links } from './ui-links.js';
import { STYLE } from './ui-style.js';
import { compareTrail, sessionTrail, templateTrail, workflowTrail } from './ui-trail.js';
import { readUpcoming, type TrackerLists } from './ui-tracker.js';

// the machine's own Claude login and its Pause never reach a page
ownLogin();
let root: string;
let ui: Ui | null;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-ui-trail-'));
	ui = null;
	// placeholder repo names only: scripts/leak-check.ts rejects a real one
	writeFileSync(
		join(root, 'factory.json'),
		JSON.stringify({
			tracker: { type: 'github', repo: 'o/app' },
			codeHost: { type: 'github', repo: 'o/app' },
			check: 'npm test',
			allowedCommands: ['npm test'],
			workflows: { design: { prompt: 'Design it.' } },
			defaultWorkflow: 'design'
		})
	);
});
afterEach(async () => {
	await ui?.close();
	rmSync(root, { recursive: true, force: true });
});

const at = new Date(Date.UTC(2026, 10, 10, 9, 0));

// The trail a page draws: each part's words and where it goes, and which part is the page itself
const trailOf = (page: string) => {
	const nav = /<nav class="trail" aria-label="([^"]*)"><ol>(.*?)<\/ol><\/nav>/s.exec(page);
	const parts = [...(nav?.[2] ?? '').matchAll(/<li(?: data-up)?>(.*?)<\/li>/gs)].map(
		(m) => m[1] ?? ''
	);
	return {
		label: nav?.[1],
		words: parts.map((p) => /<(?:a|span)\b[^>]*>([^<]*)</.exec(p)?.[1]),
		hrefs: parts.map((p) => /<a href="([^"]*)"/.exec(p)?.[1]),
		current: parts.flatMap((p) =>
			p.startsWith('<span aria-current="page">') ? [/>([^<]*)</.exec(p)?.[1]] : []
		)
	};
};

// the one part a phone's bar shows, as its way back
const upOf = (page: string) =>
	[...page.matchAll(/<li data-up><a [^>]*>([^<]*)</g)].map((m) => m[1]);

const withFrom = (links: Links, from: Parameters<typeof inView>[1]) => inView(links, from);

describe('the view a link to a Logbook names', () => {
	const tracker = () => new FakeTracker('ann', () => at);
	const read = async (t: FakeTracker): Promise<TrackerLists> => ({
		last: await readUpcoming({ tracker: t, person: 'ann' }, () => at),
		fault: null
	});
	// the page's views, each cut at the start of its own container
	const viewsOf = (page: string) => {
		const starts = ['today', 'board', 'table', 'overview'].map(
			(v) => [v, page.indexOf(`<div class="${v}">`)] as const
		);
		const end = page.indexOf('<div class="drawers" hidden>');
		return Object.fromEntries(
			starts.map(([v, from], i) => [v, page.slice(from, starts[i + 1]?.[1] ?? end)])
		);
	};

	it('is from=<view> on a card or a row of Today, the Board, the Table and the Overview', async () => {
		const t = tracker();
		t.add({ id: '2', title: 'Asked', assignees: ['ann'], signals: ['needsInfo'] });
		// the Overview lists every Feature with a Logbook, which this one has once a Session of it is in the ledger
		record(ledgerPath(root), {
			at: at.toISOString(),
			repo: 'o/app',
			feature: '2',
			ticket: '3',
			branch: 'factory/2-asked',
			step: 'build',
			session: 's-2',
			costUsd: 1,
			outcome: 'built',
			durationMs: 1000
		});
		const page = renderPanels(
			root,
			readFactory(root, { now: () => at, alive: () => true }),
			NO_LINKS,
			await read(t),
			false
		);
		const views = viewsOf(page);
		for (const view of ['today', 'board', 'table', 'overview']) {
			// Today's Your move row holds the Feature as a button for the drawer and no Logbook link
			if (view !== 'today') expect(views[view], view).toContain(`href="/features/2?from=${view}"`);
			// no link of a view names another view
			for (const other of ['today', 'board', 'table', 'overview'].filter((v) => v !== view))
				expect(views[view], `${view} names ${other}`).not.toContain(`?from=${other}`);
		}
	});

	it('is kept by the Logbook’s events, which bring its content again with its links to a Session', () => {
		const page = logbookPage(
			readLogbook(root, '1'),
			readFactory(root, { now: () => at, alive: () => true }),
			withFrom(NO_LINKS, 'today')
		);
		expect(page).toContain('data-events="/features/1/events?from=today"');
	});
});

describe('the trail of a Logbook', () => {
	const alive = () => readFactory(root, { now: () => at, alive: () => true });

	it('starts at the view the link came from, then the Feature by its id and title, then the Logbook as the page itself', async () => {
		const t = new FakeTracker('ann', () => at);
		t.add({ id: '264', title: 'SSO', assignees: ['ann'], signals: ['needsInfo'] });
		const lists: TrackerLists = {
			last: await readUpcoming({ tracker: t, person: 'ann' }, () => at),
			fault: null
		};
		const page = logbookPage(
			readLogbook(root, '264'),
			alive(),
			withFrom(NO_LINKS, 'today'),
			undefined,
			lists
		);
		expect(trailOf(page)).toEqual({
			label: 'Breadcrumb',
			words: ['Today', '#264 SSO', 'Logbook'],
			hrefs: ['/#today', '/features/264?from=today', undefined],
			current: ['Logbook']
		});
	});

	it('marks the one page a phone’s bar leads back to: the view for a Logbook, the Logbook for a Session, the Workflows or their Templates for one of them', () => {
		const from = withFrom(NO_LINKS, 'today');
		expect(upOf(logbookPage(readLogbook(root, '264'), alive(), from))).toEqual(['Today']);
		const where: SessionWhere = {
			feature: '264',
			repo: null,
			home: true,
			base: null,
			branch: null,
			build: null,
			building: false,
			attempt: null,
			model: null,
			effort: null,
			commit: null,
			pullUrl: null,
			running: null,
			review: false
		};
		expect(upOf(String(sessionTrail(where, 'SSO', from)))).toEqual(['Logbook']);
		expect(upOf(String(sessionTrail(null, undefined, from)))).toEqual(['Today']);
		expect(upOf(String(compareTrail(where, 'SSO', from, 's-1')))).toEqual(['Session']);
		expect(upOf(String(workflowTrail('design')))).toEqual(['Workflows']);
		expect(upOf(String(templateTrail('qa')))).toEqual(['Templates']);
	});

	it('starts at the Board when the link named no view', () => {
		const trail = trailOf(logbookPage(readLogbook(root, '264'), alive()));
		expect(trail.words).toEqual(['Board', '#264', 'Logbook']);
		expect(trail.hrefs).toEqual(['/#board', '/features/264', undefined]);
		// its start takes the Board's icon and hue, as the sidebar's entry does; the parts after it name no place
		const page = logbookPage(readLogbook(root, '264'), alive());
		expect(page).toContain('<li data-up><a href="/#board" data-place="board">Board</a></li>');
		expect(page.match(/<nav class="trail".*?<\/nav>/s)?.[0].match(/data-place/g)).toHaveLength(1);
	});

	it('names the Feature’s repo as the page’s lists do, where they span repos', () => {
		const links: Links = { ...NO_LINKS, named: namedIn('o/app') };
		const words = (feature: string) =>
			trailOf(logbookPage(readLogbook(root, feature), alive(), links)).words[1];
		expect(words('264')).toBe('app#264');
		expect(words('o/other#264')).toBe('other#264');
	});

	it('keeps the repo of a Logbook another repo holds on the link to it', () => {
		const page = logbookPage(
			readLogbook(root, '264'),
			alive(),
			withFrom(NO_LINKS, 'fleet'),
			undefined,
			undefined,
			'o/other'
		);
		expect(trailOf(page).hrefs).toEqual([
			'/#fleet',
			'/features/264?repo=o%2Fother&#38;from=fleet',
			undefined
		]);
		expect(page).toContain('data-events="/features/264/events?repo=o%2Fother&#38;from=fleet"');
	});

	it('is in the head of the page, outside the sidebar and outside what an event draws again', () => {
		const page = logbookPage(readLogbook(root, '264'), alive(), withFrom(NO_LINKS, 'table'));
		const side = /<nav class="side".*?<\/nav>/s.exec(page)?.[0] ?? '';
		expect(side).not.toContain('class="trail"');
		const body = page.split('<body>')[1] ?? '';
		expect(body.indexOf('<nav class="side"')).toBeLessThan(body.indexOf('<nav class="trail"'));
		expect(body.indexOf('<nav class="trail"')).toBeLessThan(body.indexOf('id="panels"'));
		expect(page.match(/<nav class="trail"/g)).toHaveLength(1);
		// no "Back to the Board" in its place
		expect(page).not.toContain('Back to the Board');
	});

	it('keeps the view in the links from a Logbook to the Session being built', () => {
		const file = new StatusFile({
			path: join(root, '.factory', 'status.json'),
			spend: fileSpend(ledgerPath(root)),
			now: () => at,
			pid: 42,
			dailyUsd: 8,
			watching: false
		});
		file.doing({
			kind: 'building',
			feature: '264',
			title: 'SSO',
			ticket: null,
			step: 'build',
			round: null,
			rounds: null,
			session: 's-1',
			startedAt: at.toISOString()
		});
		const page = logbookPage(readLogbook(root, '264'), alive(), withFrom(NO_LINKS, 'overview'));
		expect(page).toContain(
			'<a class="open" href="/sessions/s-1?from=overview">Open this Session</a>'
		);
		const none = logbookPage(readLogbook(root, '264'), alive());
		expect(none).toContain('<a class="open" href="/sessions/s-1">Open this Session</a>');
	});
});

describe('the trail of a Session', () => {
	const session = { id: 's-1', runs: [], lines: [], transcript: [] };
	const where = (over: Partial<SessionWhere> = {}): SessionWhere => ({
		feature: '264',
		repo: null,
		home: true,
		base: null,
		branch: null,
		build: 2,
		building: false,
		attempt: null,
		model: null,
		effort: null,
		commit: null,
		pullUrl: null,
		running: null,
		review: false,
		...over
	});

	it('goes through its Feature’s Logbook, at the Build it belongs to, keeping the view the Logbook was opened from', () => {
		const page = sessionPage(session, withFrom(NO_LINKS, 'fleet'), {
			where: where(),
			title: 'SSO'
		});
		expect(trailOf(page)).toEqual({
			label: 'Breadcrumb',
			words: ['Fleet', '#264 SSO', 'Logbook', 'Session'],
			hrefs: ['/#fleet', '/features/264?from=fleet', '/features/264?from=fleet#build-2', undefined],
			current: ['Session']
		});
	});

	it('starts at the Board without a view, and goes through the Logbook of another repo', () => {
		const page = sessionPage(session, NO_LINKS, {
			where: where({ home: false, repo: 'o/other' })
		});
		expect(trailOf(page).words).toEqual(['Board', '#264', 'Logbook', 'Session']);
		expect(trailOf(page).hrefs).toEqual([
			'/#board',
			'/features/264?repo=o%2Fother',
			'/features/264?repo=o%2Fother#build-2',
			undefined
		]);
	});

	it('is in the head of a live Session’s page, outside what its events bring again', () => {
		const ran = {
			...session,
			runs: [
				{
					id: 's-1',
					at: at.toISOString(),
					kind: 'build' as const,
					ticket: null,
					outcome: 'built',
					costUsd: 1,
					transcript: 's-1.jsonl',
					feature: '264'
				}
			]
		};
		const page = sessionPage(ran, withFrom(NO_LINKS, 'today'), { live: true, where: where() });
		expect(trailOf(page).words).toEqual(['Today', '#264', 'Logbook', 'Session']);
		const head = page.split('<div id="session-head">')[1] ?? '';
		expect(page.indexOf('<nav class="trail"')).toBeLessThan(
			page.indexOf('<div id="session-head">')
		);
		// the trail's link to the Logbook keeps the view and opens its Build, so the head holds no second one
		expect(trailOf(page).hrefs).toContain('/features/264?from=today#build-2');
		expect(head).not.toContain('Open the Logbook of');
		expect(page.match(/<nav class="trail"/g)).toHaveLength(1);
	});

	it('has only the view and itself for a Session of no Feature', () => {
		const page = sessionPage(session, withFrom(NO_LINKS, 'table'), {
			where: where({ feature: null })
		});
		expect(trailOf(page).words).toEqual(['Table', 'Session']);
		expect(trailOf(page).current).toEqual(['Session']);
	});

	it('is left off the page of a Session that is not found, and of the Workflows', async () => {
		expect(noSessionPage('s-404', NO_LINKS)).not.toContain('class="trail"');
		expect(await workflowsPage(root, linksFor(root, null))).not.toContain('class="trail"');
	});
});

describe('the trail of two tries compared', () => {
	const where: SessionWhere = {
		feature: '264',
		repo: null,
		home: true,
		base: null,
		branch: null,
		build: 2,
		building: false,
		attempt: null,
		model: null,
		effort: null,
		commit: null,
		pullUrl: null,
		running: null,
		review: false
	};
	const tried = (id: string) => ({
		session: { id, runs: [], lines: [], transcript: [] },
		live: false
	});

	it('goes back through the first try’s page, keeping the view, and ends at Compare', () => {
		const page = comparePage(
			[{ ...tried('s-1'), where }, tried('s-2')],
			withFrom(NO_LINKS, 'fleet'),
			undefined,
			undefined,
			'SSO'
		);
		expect(trailOf(page)).toEqual({
			label: 'Breadcrumb',
			words: ['Fleet', '#264 SSO', 'Logbook', 'Session', 'Compare'],
			hrefs: [
				'/#fleet',
				'/features/264?from=fleet',
				'/features/264?from=fleet#build-2',
				'/sessions/s-1?from=fleet',
				undefined
			],
			current: ['Compare']
		});
	});

	it('has only the view, the first try and itself where neither names a Feature', () => {
		const page = comparePage([tried('s-1'), tried('s-2')], NO_LINKS);
		expect(trailOf(page).words).toEqual(['Board', 'Session', 'Compare']);
	});
});

describe('the trail of a Workflow', () => {
	it('starts at Workflows and ends at the Workflow, as the page itself', async () => {
		const { status, page } = await workflowPage(root, 'design', linksFor(root, null));
		expect(status).toBe(200);
		expect(trailOf(page)).toEqual({
			label: 'Breadcrumb',
			words: ['Workflows', 'design'],
			hrefs: ['/workflows', undefined],
			current: ['design']
		});
	});

	it('is not on the Workflows page, nor on the page of a Workflow there is none of', async () => {
		const missing = await workflowPage(root, 'no-such', linksFor(root, null));
		expect(missing.status).toBe(404);
		expect(missing.page).not.toContain('class="trail"');
	});

	it('goes through Templates on the page of a shipped Workflow template, and is not on the page of a name no template has', async () => {
		const { status, page } = await templatePage(root, 'qa', linksFor(root, null));
		expect(status).toBe(200);
		expect(trailOf(page)).toEqual({
			label: 'Breadcrumb',
			words: ['Workflows', 'Templates', 'qa'],
			hrefs: ['/workflows', '/workflows#templates', undefined],
			current: ['qa']
		});
		const missing = await templatePage(root, 'no-such', linksFor(root, null));
		expect(missing.status).toBe(404);
		expect(missing.page).not.toContain('class="trail"');
	});
});

describe('the look of the trail', () => {
	it('sits at the left of the head strip beside the page’s actions, in the page’s own colours, with a 24px hit area and 44px on touch', () => {
		expect(STYLE).toMatch(/^\.pagebar \{[^}]*justify-content: space-between;/m);
		expect(STYLE).toMatch(/^\.trail a \{[^}]*min-height: 24px;/m);
		const coarse = STYLE.split('@media (pointer: coarse) {')[1]?.split('\n}')[0] ?? '';
		expect(coarse).toContain('.trail a');
		// Muted for the way back, Ink for the page itself, and no colour of its own or shadow
		expect(STYLE).toMatch(/^\.trail \[aria-current="page"\] \{[^}]*color: var\(--ink\);/m);
		expect(STYLE).not.toMatch(/\.trail[^{]*\{[^}]*(box-shadow|#[0-9a-f]{3,6}\b)/);
	});
});

describe('nightjar ui serving the trail', () => {
	const get = async (path: string) => {
		ui ??= await startUi({ root, port: 0, env: {} });
		const got = await fetch(`http://127.0.0.1:${String(ui.port)}${path}`);
		return got.text();
	};

	it('starts a Logbook’s trail at the view in the address, and at the Board for none or one it does not have', async () => {
		expect(trailOf(await get('/features/1?from=today')).words).toEqual(['Today', '#1', 'Logbook']);
		expect(trailOf(await get('/features/1?from=fleet')).words[0]).toBe('Fleet');
		expect(trailOf(await get('/features/1')).words[0]).toBe('Board');
		expect(trailOf(await get('/features/1?from=nope')).words[0]).toBe('Board');
		expect(trailOf(await get('/features/1?from=%3Cscript%3E')).words[0]).toBe('Board');
	});

	it('shows a Workflow’s trail', async () => {
		expect(trailOf(await get('/workflows/design')).words).toEqual(['Workflows', 'design']);
	});

	it('starts a Logbook’s trail at the factory, for a link the factory made', async () => {
		const trail = trailOf(await get('/features/1?from=factory'));
		expect(trail.words).toEqual(['Factory', '#1', 'Logbook']);
		expect(trail.hrefs[0]).toBe('/factory?feature=1');
	});

	it('goes through the Logbook from a Session, keeping the view', async () => {
		mkdirSync(join(root, '.factory', 'logs'), { recursive: true });
		writeFileSync(
			join(root, '.factory', 'logs', 'sess-1.jsonl'),
			`${JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'Hello' }] } })}\n`
		);
		record(ledgerPath(root), {
			at: at.toISOString(),
			repo: 'o/app',
			feature: '261',
			ticket: '266',
			branch: 'factory/261-logbook',
			step: 'fix',
			session: 'sess-1',
			costUsd: 1.5,
			outcome: 'round 2',
			durationMs: 125_000
		});
		const trail = trailOf(await get('/sessions/sess-1?from=overview'));
		expect(trail.words).toEqual(['Overview', '#261', 'Logbook', 'Session']);
		expect(trail.hrefs[1]).toBe('/features/261?from=overview');
		expect(trailOf(await get('/sessions/sess-1')).words[0]).toBe('Board');
	});
});
