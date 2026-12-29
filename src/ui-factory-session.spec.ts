// A Session open inside the factory's Feature: what the page has at its address, what the stream brings of it, and the page's script over both in a simulated DOM.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Window } from 'happy-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { MORPH_SCRIPT } from './browser-script.js';
import { defined } from './fakes/defined.js';
import { ownLogin } from './fakes/login.js';
import { withStyles } from './fakes/page-style.js';
import { FakeTracker } from './fakes/tracker.js';
import { fileSpend, ledgerPath, record } from './ledger.js';
import { fileLogbook } from './logbook.js';
import { sessionPassages } from './passages.js';
import { followSession } from './session-follow.js';
import { readFactory } from './status-reader.js';
import { StatusFile } from './status.js';
import type { HandBackStep, OpenIssue } from './status-shape.js';
import { drawFactory, factorySessionEvents, sessionPage, startUi } from './ui.js';
import { NO_LINKS, type Links } from './ui-links.js';
import { transcriptDetail } from './ui-transcript.js';
import { readUpcoming, type TrackerLists } from './ui-tracker.js';
import { factoryAsk } from './ui-wall.js';
import { folderFor, worktreesFor } from './worktree.js';

// the machine's own Claude login and its Pause never reach a page
ownLogin();
const at = new Date(Date.UTC(2026, 10, 10, 9, 0));
const minutesAgo = (m: number) => new Date(at.getTime() - m * 60_000).toISOString();
const links: Links = {
	...NO_LINKS,
	tracker: 'GitHub',
	issue: (id) => (/^\d+$/.test(id) ? `https://github.com/o/app/issues/${id}` : null)
};
let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-factory-session-'));
});
afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

const said = (content: object) =>
	JSON.stringify({ type: 'assistant', message: { content: [content] } });
const words = (text: string) => said({ type: 'text', text });
const reads = (id: string, file: string) =>
	said({ type: 'tool_use', id, name: 'Read', input: { file_path: file } });
const result = (id: string, content: string, failed = false) =>
	JSON.stringify({
		type: 'user',
		message: {
			content: [
				{ type: 'tool_result', tool_use_id: id, content, ...(failed ? { is_error: true } : {}) }
			]
		}
	});
const FIRST = [words('Reading the log'), reads('a', 'a.ts'), result('a', 'one')];

const transcribe = (id: string, lines: readonly string[], where = root) => {
	mkdirSync(join(where, '.factory', 'logs'), { recursive: true });
	writeFileSync(join(where, '.factory', 'logs', `${id}.jsonl`), `${lines.join('\n')}\n`);
};
// a ledger line of a Session that ended `ended` minutes ago after `took`
const spent = (
	session: string,
	ended: number,
	took: number,
	{
		feature = '1',
		step = 'build',
		outcome = 'done',
		where = root
	}: {
		feature?: string;
		step?: 'build' | 'fix' | 'retro';
		outcome?: string;
		where?: string;
	} = {}
) => {
	record(ledgerPath(where), {
		at: minutesAgo(ended),
		repo: 'o/app',
		feature,
		ticket: '71',
		branch: `factory/${feature}-x`,
		step,
		session,
		costUsd: 1.5,
		outcome,
		durationMs: took * 60_000
	});
};
const status = () =>
	new StatusFile({
		path: join(root, '.factory', 'status.json'),
		spend: fileSpend(ledgerPath(root)),
		now: () => at,
		pid: 42,
		dailyUsd: 8
	});
const began = (feature: string, minutes: number) => {
	fileLogbook(root).write({
		at: minutesAgo(minutes),
		feature,
		kind: 'buildStarted',
		by: 'go',
		branch: `factory/${feature}-x`,
		base: 'main',
		workflow: null
	});
};
// #1 as built: three Sessions that ended, `one` and `two` and `three` in the order they started
const built = () => {
	began('1', 90);
	spent('one', 70, 10);
	spent('two', 40, 25);
	spent('three', 45, 5, { step: 'fix', outcome: 'round 1' });
	for (const id of ['one', 'two', 'three']) transcribe(id, [...FIRST, words(`I am ${id}`)]);
};
// #7 as a run builds it now, with its Session `live`
const running = (session = 'live') => {
	began('7', 9);
	transcribe(session, FIRST);
	status().doing({
		kind: 'building',
		feature: '7',
		title: 'Imports',
		ticket: null,
		step: 'build',
		round: 0,
		rounds: 0,
		session,
		startedAt: minutesAgo(5),
		featureStartedAt: minutesAgo(9),
		tickets: [{ id: '71', title: 'Read a file', state: 'waiting' }]
	});
};
const ends = (session: string, outcome = 'done') => {
	spent(session, 0, 5, { feature: '7', outcome });
};

const tracker = () =>
	new FakeTracker('ann', () => at)
		.add({ id: '1', title: 'Audit log', assignees: ['ann'], signals: ['needsInfo'] })
		.add({ id: '2', title: 'Reports', assignees: ['ann'], signals: ['needsInfo'] })
		.add({ id: '5', title: 'Exports', assignees: ['ann'] });
type Fleet = Parameters<typeof drawFactory>[6];
const listed = async (): Promise<TrackerLists> => ({
	last: await readUpcoming({ tracker: tracker(), person: 'ann' }, () => at),
	fault: null
});
const drawer =
	(lists: TrackerLists, more: Partial<Fleet> = {}) =>
	(query: string, cursor: Parameters<typeof drawFactory>[8] = null) =>
		drawFactory(
			root,
			readFactory(root, { now: () => at, alive: () => true }),
			links,
			lists,
			true,
			undefined,
			{ repos: [], now: at, alive: () => true, actions: true, env: {}, ...more },
			factoryAsk(new URLSearchParams(query)),
			cursor
		);
const documentOf = (markup: string) => {
	const window = new Window({ url: 'http://127.0.0.1/factory' });
	window.document.write(withStyles(markup));
	return window.document;
};
const wordsOf = (el: { textContent: string } | null | undefined) =>
	(el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const pageAt = async (query: string, more: Partial<Fleet> = {}) =>
	documentOf(drawer(await listed(), more)(query).page());
const hrefOf = (doc: ReturnType<typeof documentOf>, id: string) =>
	doc.getElementById(id)?.getAttribute('href') ?? null;

describe('a Session open in the factory, at its address', () => {
	it('says of a Session what its own page says: its head, its results and its Transcript', async () => {
		built();
		fileLogbook(root).write({
			at: minutesAgo(60),
			feature: '1',
			ticket: '71',
			kind: 'checkRed',
			report: 'src/a.spec.ts is red',
			round: 1,
			rounds: 3
		});
		const followed = followSession(root, 'one', null, () => true);
		if (followed === null) throw new Error('no Transcript');
		const own = documentOf(sessionPage(followed.session, links, { live: false }));
		for (const tab of ['', '&tab=summary', '&tab=map', '&tab=entries', '&tab=details']) {
			const doc = await pageAt(`feature=1${tab}&session=one`);
			const place = doc.getElementById('session');
			expect(wordsOf(place?.querySelector('header > h2'))).toBe('Session one');
			for (const part of ['.tx-context', '.tx-timeline'])
				expect(wordsOf(place?.querySelector(part)), part).toBe(wordsOf(own.querySelector(part)));
			const head = wordsOf(place?.querySelector('#session-head'));
			for (const fact of ['Outcomedone', 'Cost$1.50', 'Duration10m', 'Build1st Build'])
				expect(head).toContain(fact);
			expect(place?.querySelector('.tx-results')).not.toBeNull();
			// the Feature stays named over it, and the tabs are gone
			expect(doc.getElementById('open')?.getAttribute('data-open')).toBe('1');
			expect(doc.querySelector('#open .fy-at, #open > h2')).not.toBeNull();
			expect(doc.getElementById('tabs')).toBeNull();
		}
	});

	it('leads every link to a Session in a tab to its place here, with the way back in its address', async () => {
		built();
		const doc = await pageAt('group=yours&feature=1&tab=entries&part=build-1');
		const hrefs = [...doc.querySelectorAll('#open [data-session]')].map((a) =>
			a.getAttribute('href')
		);
		expect(hrefs).toContain('/factory?group=yours&feature=1&tab=entries&part=build-1&session=one');
		expect(doc.querySelector('#open a[href^="/sessions/"]')).toBeNull();
	});

	it('names the tab it came from in the link back, and the Feature’s first tab where the address names none', async () => {
		built();
		const back = async (query: string) => {
			const doc = await pageAt(query);
			return [wordsOf(doc.getElementById('session-back')), hrefOf(doc, 'session-back')];
		};
		expect(await back('group=yours&feature=1&tab=entries&part=build-1&session=one')).toEqual([
			'Back to Entries',
			'/factory?group=yours&feature=1&tab=entries&part=build-1'
		]);
		expect(await back('group=yours&feature=1&tab=summary&session=one')).toEqual([
			'Back to Summary',
			'/factory?group=yours&feature=1&tab=summary'
		]);
		expect(await back('group=yours&feature=1&session=one')).toEqual([
			'Back to Your move',
			'/factory?group=yours&feature=1'
		]);
	});

	it('goes before and after in the order the Sessions started, and has no link past either end', async () => {
		built();
		const beside = async (id: string) => {
			const doc = await pageAt(`group=yours&feature=1&tab=map&session=${id}`);
			return ['session-before', 'session-after'].map(
				(link) => new URLSearchParams(hrefOf(doc, link)?.split('?')[1]).get('session') ?? null
			);
		};
		expect(await beside('one')).toEqual([null, 'two']);
		// `two` started before `three` and ended after it
		expect(await beside('two')).toEqual(['one', 'three']);
		expect(await beside('three')).toEqual(['two', null]);
	});

	it('says of an id with no Transcript, or of another Feature, what it is, with the way back', async () => {
		built();
		rmSync(join(root, '.factory', 'logs', 'two.jsonl'));
		transcribe('other', FIRST);
		spent('other', 20, 5, { feature: '2' });
		const gone = await pageAt('group=yours&feature=1&tab=map&session=two');
		expect(wordsOf(gone.getElementById('session'))).toBe(
			'Session not found twoThere is no Transcript for this Session on this machine.'
		);
		// it still stands between the ones beside it
		expect(hrefOf(gone, 'session-before')).toContain('session=one');
		for (const id of ['no-such', '../../secret']) {
			const doc = await pageAt(`feature=1&tab=map&session=${encodeURIComponent(id)}`);
			expect(wordsOf(doc.querySelector('#session h2'))).toBe(`Session not found ${id}`);
			expect(wordsOf(doc.getElementById('session-back'))).toBe('Back to Map');
		}
		const doc = await pageAt('feature=1&tab=map&session=other');
		expect(wordsOf(doc.getElementById('session'))).toBe(
			'Session otherIt worked on #2, not on this Feature. Open it in #2'
		);
		expect(doc.querySelector('#session a')?.getAttribute('href')).toBe(
			'/factory?feature=2&session=other'
		);
		expect(doc.querySelector('#session .tx-timeline')).toBeNull();
	});

	it('says that a Retro worked on no Feature, and of a Session nothing names a Feature for that it is not known', async () => {
		built();
		transcribe('looked-back', FIRST);
		spent('looked-back', 20, 5, { step: 'retro' });
		// its run was killed before the ledger had a line of it
		transcribe('killed', FIRST);
		for (const [id, why] of [
			['looked-back', 'It worked on no Feature.'],
			['killed', 'Which Feature it worked on is not known, as nothing on this machine recorded it.']
		] as const) {
			const place = (await pageAt(`feature=1&session=${id}`)).getElementById('session');
			expect(wordsOf(place)).toBe(`Session ${id}${why} Open it on its own page`);
			expect(place?.querySelector('a')?.getAttribute('href')).toBe(`/sessions/${id}`);
		}
	});

	it('reads a Session of a Feature built in another repo from there', async () => {
		const other = mkdtempSync(join(tmpdir(), 'nightjar-other-'));
		fileLogbook(other).write({
			at: minutesAgo(50),
			feature: 'o/other#12',
			kind: 'buildStarted',
			by: 'go',
			branch: 'factory/12-x',
			base: 'main',
			workflow: null
		});
		spent('far', 30, 5, { feature: 'o/other#12', where: other });
		transcribe('far', [words('Over here')], other);
		const repos = [{ name: 'o/other', root: other }];
		const doc = await pageAt(`feature=${encodeURIComponent('o/other#12')}&session=far`, { repos });
		expect(wordsOf(doc.getElementById('session'))).toContain('Over here');
		expect(wordsOf(doc.getElementById('session-back'))).toBe('Back to Summary');
		// under another Feature, the link to its own names the repo too
		const away = await pageAt('feature=1&session=far', { repos });
		expect(away.querySelector('#session a')?.getAttribute('href')).toBe(
			'/factory?feature=o%2Fother%2312&repo=o%2Fother&session=far'
		);
		rmSync(other, { recursive: true, force: true });
	});

	it('offers Take over and Stop on a running Session’s Build, and never the Go, whose tab a link names', async () => {
		running();
		const live = await pageAt('feature=7&session=live');
		expect(
			[...live.querySelectorAll('#session [data-saction]')].map((b) =>
				b.getAttribute('data-saction')
			)
		).toEqual(['takeOver', 'stop']);
		expect(wordsOf(live.querySelector('.fy-stands'))).toBe('running');

		began('5', 90);
		spent('done', 70, 10, { feature: '5' });
		transcribe('done', FIRST);
		fileLogbook(root).write({
			at: minutesAgo(60),
			feature: '5',
			kind: 'handed',
			to: 'human',
			why: 'x'
		});
		const away = await pageAt('feature=5&tab=details&session=done');
		expect(away.querySelector('#session [data-saction="giveGo"]')).toBeNull();
		expect(wordsOf(away.getElementById('session-go'))).toBe('Give the Go in Summary');
		// the way back leads there itself
		const there = await pageAt('feature=5&tab=summary&session=done');
		expect(there.getElementById('session-go')).toBeNull();
		// and no press at all on a page that writes nothing
		const reading = await pageAt('feature=7&session=live', { actions: false });
		expect(reading.querySelector('#session [data-saction]')).toBeNull();
	});

	it('links two tries compared with the way back to this Session, and has the command that opens a copy', async () => {
		built();
		spent('again', 20, 5);
		transcribe('again', FIRST);
		// Claude Code keeps the Session, and the Feature's worktree stands
		const home = join(root, 'home');
		const worktree = folderFor(worktreesFor(home, root), 'factory/1-x');
		mkdirSync(worktree, { recursive: true });
		mkdirSync(join(home, '.claude', 'projects', 'p'), { recursive: true });
		writeFileSync(join(home, '.claude', 'projects', 'p', 'again.jsonl'), '');
		const doc = await pageAt('group=yours&feature=1&tab=map&session=again', {
			env: { HOME: home }
		});
		expect(doc.querySelector('.tx-compare a')?.getAttribute('href')).toMatch(
			/^\/sessions\/again\?with=\w+&from=factory&group=yours&feature=1&tab=map$/
		);
		const command = `cd ${worktree} && claude --resume again --fork-session --permission-mode plan`;
		expect(wordsOf(doc.querySelector('#session .resume code'))).toBe(command);
		expect(doc.querySelector('#session .resume button')?.getAttribute('data-copy')).toBe(command);
	});
});

describe('the stream of an open Session', () => {
	const eventShape = z.object({
		main: z.string().nullable(),
		session: z
			.object({ view: z.array(z.union([z.number(), z.string()])), done: z.boolean() })
			.nullable()
	});
	const eventOf = (sent: string) => eventShape.parse(JSON.parse(sent));
	// the markup an event brings of the Transcript, without the numbers that stand for what the page has
	const broughtBy = (event: ReturnType<typeof eventOf>) =>
		(event.session?.view ?? []).filter((piece) => typeof piece === 'string').join('');

	it('brings the Session whole, then only what changed, and nothing more once it ended', async () => {
		running();
		const draw = drawer(await listed());
		const next = factorySessionEvents((cursor) => draw('feature=7&session=live', cursor));
		const first = eventOf(next());
		expect(first.main).toContain('<div id="session-view" class="live"></div>');
		expect(broughtBy(first)).toContain('a.ts');
		// the same again is not sent
		const still = next();
		expect(next()).toBe(still);

		transcribe('live', [...FIRST, words('Now the report')]);
		const second = eventOf(next());
		expect(second.main).toBeNull();
		expect(broughtBy(second)).toContain('Now the report');
		expect(broughtBy(second).length).toBeLessThan(broughtBy(first).length);

		ends('live');
		expect(eventOf(next()).session?.done).toBe(true);
		// what changes beside it later says nothing of the Session
		fileLogbook(root).write({ at: minutesAgo(0), feature: '7', kind: 'paused', why: 'spent' });
		transcribe('live', [...FIRST, words('Written after the end')]);
		status().doing({ kind: 'idle', nextPollAt: at.toISOString() });
		expect(eventOf(next()).session).toBeNull();
	});

	it('does not carry the Logbook’s Entries', async () => {
		running();
		for (let i = 0; i < 300; i++)
			fileLogbook(root).write({
				at: minutesAgo(8),
				feature: '7',
				kind: 'paused',
				why: `why ${String(i)}`
			});
		const draw = drawer(await listed());
		const event = factorySessionEvents((c) => draw('feature=7&tab=entries&session=live', c))();
		expect(event).not.toContain('why 250');
	});
});

// The page's stylesheet in a forced palette of its own, as happy-dom knows none of the system's colours
const PALETTE: Readonly<Record<string, string>> = {
	Canvas: 'white',
	CanvasText: 'black',
	Highlight: 'blue',
	HighlightText: 'yellow'
};
const inPalette = (page: string) =>
	page.replace(/(?<=: )(?:Canvas|Highlight)(?:Text)?\b/g, (word) => PALETTE[word] ?? word);

describe('the script over an open Session', () => {
	// The page at an address with its scripts run, each stream answered as the server answers it
	const open = async (
		query: string,
		{
			width = 1024,
			more = {},
			refuses,
			finger = false,
			device = {}
		}: {
			width?: number;
			more?: Partial<Fleet>;
			refuses?: string;
			// the page is used by touch
			finger?: boolean;
			// what the person asked their system for
			device?: { prefersReducedMotion?: string; forcedColors?: string };
		} = {}
	) => {
		const draw = drawer(await listed(), more);
		const window = new Window({
			width,
			url: `http://127.0.0.1/factory${query}`,
			settings: {
				enableJavaScriptEvaluation: true,
				suppressInsecureJavaScriptEnvironmentWarning: true,
				navigator: { maxTouchPoints: finger ? 5 : 0 },
				device
			}
		});
		const listens: EventSource[] = [];
		class EventSource {
			static readonly CLOSED = 2;
			readyState = 1;
			onmessage?: (e: { data: string }) => void;
			closed = false;
			last = '';
			readonly render: () => string;
			constructor(readonly url: string) {
				const asked = url.split('/events')[1] ?? '';
				this.render = new URLSearchParams(asked).has('session')
					? factorySessionEvents((cursor) => draw(asked, cursor))
					: () => JSON.stringify(draw(asked).main());
				listens.push(this);
			}
			close() {
				this.closed = true;
			}
		}
		const posts: string[] = [];
		const fetch = (url: string, init?: { method?: string }) => {
			if (init?.method === 'POST') {
				posts.push(url);
				const ok = refuses === undefined;
				return Promise.resolve({
					ok,
					status: ok ? 200 : 409,
					json: () => Promise.resolve({ ok, why: refuses })
				});
			}
			const [, id = '', line = ''] = /^\/sessions\/([^/]+)\/lines\/(.+)$/.exec(url) ?? [];
			const followed = followSession(root, id, null, () => true);
			const found = sessionPassages(followed?.session.transcript ?? [], { env: {}, check: [] });
			return Promise.resolve({
				ok: true,
				text: () => Promise.resolve(id === '' ? '' : String(transcriptDetail(found, [], id, line)))
			});
		};
		// happy-dom runs each script in a scope of its own, where a browser shares one
		const morph: unknown = window.eval(`${MORPH_SCRIPT.source};Idiomorph`);
		// the page scrolls as a browser's does, which happy-dom lays nothing out for
		let top = 0;
		let height = 5000;
		const scrolled = () => window.dispatchEvent(new window.Event('scroll'));
		const scroller = {
			get scrollTop() {
				return top;
			},
			set scrollTop(to: number) {
				top = Math.min(to, height - 800);
				scrolled();
			},
			get scrollHeight() {
				return height;
			},
			clientHeight: 800
		};
		Object.defineProperty(window.document, 'scrollingElement', { get: () => scroller });
		Object.defineProperty(window, 'scrollY', { get: () => top });
		Object.assign(window, {
			EventSource,
			Idiomorph: morph,
			fetch,
			Date,
			scrollTo: (_: number, to: number) => {
				top = to;
				scrolled();
			}
		});
		window.document.write(
			device.forcedColors === 'active'
				? inPalette(withStyles(draw(query).page()))
				: withStyles(draw(query).page())
		);
		window.dispatchEvent(new window.Event('resize'));
		const event = () => {
			const [now] = listens.filter((l) => !l.closed);
			if (now === undefined) throw new Error('the page has no stream');
			const data = now.render();
			if (data === now.last) return;
			now.last = data;
			now.onmessage?.({ data });
		};
		const one = (selector: string) => {
			const el = window.document.querySelector(selector);
			if (!(el instanceof window.HTMLElement)) throw new Error(`the page has no ${selector}`);
			return el;
		};
		const page = {
			doc: window.document,
			window,
			posts,
			one,
			event,
			click: (selector: string, detail = 1) => {
				const el = one(selector);
				el.focus();
				el.dispatchEvent(
					new window.MouseEvent('click', { bubbles: true, cancelable: true, detail })
				);
			},
			// a press on a link that asks for another drawing, which the stream then brings
			go: (selector: string) => {
				page.click(selector);
				event();
			},
			back: async () => {
				const from = window.location.href;
				window.history.back();
				await vi.waitFor(() => {
					expect(window.location.href).not.toBe(from);
				});
				event();
			},
			key: (key: string) =>
				window.document.activeElement.dispatchEvent(
					new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
				),
			scroll: (to: number) => {
				scroller.scrollTop = to;
			},
			grow: () => {
				height += 500;
			},
			top: () => top,
			address: () => window.location.search,
			steps: () => window.history.length,
			focused: () => window.document.activeElement.id,
			session: () =>
				window.document.getElementById('session')?.getAttribute('data-session-id') ?? null,
			tab: () => window.document.querySelector('#tabs [aria-selected="true"]')?.id ?? null,
			line: () => one('#session .tx-list a[aria-current="true"]').dataset.at,
			follows: () => one('#follow-said').textContent.startsWith('Following'),
			said: () => window.document.getElementById('fy-said')?.textContent,
			// which of a phone's two screens is shown
			screen: () => one('#factory').dataset.screen,
			// turns the phone, or resizes the window
			resize: (to: number) => {
				window.happyDOM.setViewport({ width: to });
			},
			style: (selector: string) => window.getComputedStyle(one(selector)),
			close: () => window.happyDOM.close()
		};
		page.event();
		return page;
	};
	const LINK = '#open [data-session="one"]';

	it.each([
		['the link back', 'link'],
		['Back', 'back']
	] as const)(
		'comes back by %s to the tab as it was: its folds, its scroll, and the focus on the link that opened it',
		async (_, by) => {
			built();
			for (let i = 0; i < 3; i++)
				fileLogbook(root).write({
					at: minutesAgo(30 - i),
					feature: '1',
					kind: 'checkRed',
					report: `lint\nred ${String(i)}`,
					round: i,
					rounds: 3
				});
			const page = await open('?group=yours&feature=1&tab=entries');
			const folds = () =>
				[...page.doc.querySelectorAll('#open details[data-key]')].map((d) =>
					d.hasAttribute('open')
				);
			const first = page.one('#open details[data-key]');
			first.toggleAttribute('open', !first.hasAttribute('open'));
			const were = folds();
			page.scroll(700);
			const steps = page.steps();
			page.go(LINK);
			expect(page.session()).toBe('one');
			expect(page.address()).toBe('?group=yours&feature=1&tab=entries&session=one');
			expect(page.steps()).toBe(steps + 1);
			expect(page.focused()).toBe('session-name');
			// from however many Sessions further
			page.go('#session-after');
			expect([page.session(), page.steps(), page.focused()]).toEqual([
				'two',
				steps + 1,
				'session-name'
			]);
			page.scroll(100);

			if (by === 'back') await page.back();
			else {
				page.click('#session-back');
				await vi.waitFor(() => {
					expect(page.address()).toBe('?group=yours&feature=1&tab=entries');
				});
				page.event();
			}
			expect([page.session(), page.tab(), page.top()]).toEqual([null, 'tab-entries', 700]);
			expect(folds()).toEqual(were);
			expect(page.doc.activeElement).toBe(page.one(LINK));
			expect(page.steps()).toBe(steps + 1);
			await page.close();
		}
	);

	it('opens again at its address on the chosen line, and leads from there to the Feature’s first tab', async () => {
		built();
		const page = await open('?group=yours&feature=1&session=one&line=call-1');
		expect([page.session(), page.line(), page.focused()]).toEqual([
			'one',
			'call-1',
			'session-name'
		]);
		await vi.waitFor(() => {
			expect(page.one('#tx-pane').textContent).toContain('a.ts');
		});
		// a line that is chosen is in the address, with no step for Back and no new drawing asked for
		const steps = page.steps();
		page.click('#session a[data-at="passage-2"]');
		expect(page.address()).toBe('?group=yours&feature=1&session=one&line=passage-2');
		expect(page.steps()).toBe(steps);
		page.event();
		expect(page.line()).toBe('passage-2');

		page.go('#session-back');
		expect([page.session(), page.tab(), page.address()]).toEqual([
			null,
			'tab-yours',
			'?group=yours&feature=1'
		]);
		await page.close();
	});

	it('follows a running Session, pauses on a scroll up or a chosen line, and goes on with Follow', async () => {
		running();
		const page = await open('?group=building&feature=7&tab=summary&session=live');
		expect([page.follows(), page.line(), page.top()]).toEqual([true, 'call-1', 4200]);
		const grows = (text: string) => {
			transcribe('live', [...FIRST, words('More'), words(text)]);
			page.grow();
			page.event();
		};
		grows('Now the report');
		expect([page.line(), page.top()]).toEqual(['passage-3', 4700]);

		page.scroll(1000);
		expect(page.follows()).toBe(false);
		const place = page.one('#session');
		grows('And its tests');
		expect([page.top(), page.one('#session')]).toEqual([1000, place]);
		page.click('#follow');
		expect([page.follows(), page.top()]).toEqual([true, 5200]);

		page.click('#session a[data-at="passage-1"]');
		expect(page.follows()).toBe(false);
		grows('And the docs');
		expect(page.line()).toBe('passage-1');
		page.click('#follow');
		// the address names no line any more
		expect(page.address()).toBe('?group=building&feature=7&tab=summary&session=live');

		ends('live', 'gave up');
		page.event();
		expect(page.said()).toBe('The Session ended: gave up.');
		expect(page.one('#follow-bar').hidden).toBe(true);
		expect(page.one('#session-head').textContent).toContain('gave up');
		expect(wordsOf(page.doc.querySelector('.fy-stands'))).toBe('gave up');
		await page.close();
	});

	it('stops the Build with a second press, and says why one was refused', async () => {
		running();
		const page = await open('?group=building&feature=7&session=live', { refuses: 'it ended' });
		const stop = '#session [data-saction="stop"]';
		page.click(stop);
		expect([page.one(stop).textContent, page.posts]).toEqual(['Stop it?', []]);
		// an event leaves the press waiting
		transcribe('live', [...FIRST, words('More')]);
		page.event();
		expect(page.one(stop).textContent).toBe('Stop it?');
		page.click(stop, 0);
		await vi.waitFor(() => {
			expect(page.one('#session [data-sresult]').textContent).toContain('it ended');
		});
		expect(page.posts).toEqual(['/fleet/stop?feature=7']);
		await page.close();
	});

	// hands #1 back with one Open issue to pick a Choice of
	const asks = () => {
		const issue: OpenIssue = {
			text: 'Pick a cache size.',
			fix: 'person',
			choices: [
				{ letter: 'A', label: 'Keep 1 MB', consequence: 'Slower.', recommended: true },
				{ letter: 'B', label: 'Use 8 MB', consequence: 'More memory.', recommended: false }
			],
			question: 'comment:1',
			replyUrl: 'https://github.com/o/app/pull/1#r1'
		};
		const why = 'its Review still asks for changes';
		const steps: HandBackStep[] = [{ cause: 'review', issues: [0] }];
		const handed = { why, cause: 'review' as const, steps, open: [issue] };
		fileLogbook(root).write({
			at: minutesAgo(5),
			feature: '1',
			kind: 'handed',
			to: 'human',
			...handed
		});
		status().happened({ kind: 'needs-info', feature: '1', ticket: null, ...handed });
	};
	const PICK = 'form[data-reply] input[value="B"]';
	const picked = (page: Awaited<ReturnType<typeof open>>) => {
		const radio = page.one(PICK);
		return radio instanceof page.window.HTMLInputElement && radio.checked;
	};

	it.each([1024, 390])(
		'keeps a pick that is not sent through the Map and a Session at %i px, and sends it on return',
		async (width) => {
			built();
			asks();
			const page = await open('?group=yours', { width, more: { replies: true } });
			page.go('#row-1');
			page.click(PICK);
			expect(page.one('[data-send-all]').textContent).toBe('Send 1 reply');
			page.go('#tab-map');
			page.go('#tab-entries');
			page.go(LINK);
			expect(page.session()).toBe('one');
			await page.back();
			page.go('#tab-yours');
			expect(picked(page)).toBe(true);
			page.click('[data-send-all]');
			await vi.waitFor(() => {
				expect(page.posts).toEqual(['/features/1/reply?question=comment%3A1']);
			});
			await page.close();
		}
	);

	it('moves in the Transcript with the arrows while the focus is there, and steps the list with j and k', async () => {
		built();
		const page = await open('?group=yours&feature=1&tab=map&session=one');
		page.click('#session a[data-at="passage-1"]');
		page.key('ArrowDown');
		expect([page.line(), page.session()]).toEqual(['call-1', 'one']);
		page.key('ArrowUp');
		expect(page.line()).toBe('passage-1');
		page.key('j');
		expect(page.focused()).toBe('row-2');
		await vi.waitFor(() => {
			expect(page.address()).toBe('?group=yours&feature=2');
		});
		page.event();
		expect([page.session(), page.focused()]).toEqual([null, 'row-2']);
		await page.close();
	});

	it('opens no line of its own, shuts one on a second press or Escape, and keeps a pressed line where it stood', async () => {
		built();
		const page = await open('?group=yours&feature=1&session=one');
		const line = () => page.one('#session a[data-at="passage-2"]');
		const said = () => [page.one('#tx-pane').hidden, line().getAttribute('aria-expanded')];
		expect(said()).toEqual([true, 'false']);
		// the line comes up the screen as what stood open over it goes, and the page follows it
		const tops = [300, 100];
		vi.spyOn(line(), 'getBoundingClientRect').mockImplementation(
			() => new page.window.DOMRect(0, tops.shift() ?? 100, 0, 0)
		);
		const scrolled = vi.spyOn(page.window, 'scrollBy').mockImplementation(() => undefined);
		page.click('#session a[data-at="passage-2"]');
		expect(said()).toEqual([false, 'true']);
		expect(scrolled.mock.calls).toEqual([[0, -200]]);
		page.click('#session a[data-at="passage-2"]');
		expect(said()).toEqual([true, 'false']);
		expect(page.address()).toBe('?group=yours&feature=1&session=one');
		page.click('#session a[data-at="passage-2"]');
		line().focus();
		page.key('Escape');
		expect(said()).toEqual([true, 'false']);
		await page.close();
	});

	it('says in the row what the Session worked on, which one it is and its failures, and names them in the title', async () => {
		built();
		// `two` misses a file, and goes on to no other of that name
		transcribe('two', [
			...FIRST,
			reads('b', 'gone.ts'),
			result('b', '<tool_use_error>File does not exist.</tool_use_error>', true),
			words('I am two')
		]);
		const page = await open('?group=yours&feature=1&session=two');
		const row = () =>
			['.fy-work-of', '.fy-nth', '.fy-failed'].map((part) =>
				wordsOf(page.doc.querySelector(`.fy-sbar ${part}`))
			);
		expect(row()).toEqual(['Ticket #71', '2 of 3', '1 Tool call failed, 1 not recovered']);
		expect(page.doc.title).toContain(', Ticket #71 · nightjar · ');
		// one with no failed Tool call says nothing of failures
		page.go('#session-before');
		expect(row()).toEqual(['Ticket #71', '1 of 3', '']);
		page.go('#session-back');
		expect(page.doc.title).toContain(', Your move · nightjar · ');
		// a pressed tab says what stands under it is on its way out until the drawing comes
		const busy = () => page.doc.querySelector('.lb-panel')?.getAttribute('aria-busy') ?? null;
		page.click('#tab-map');
		expect(busy()).toBe('true');
		page.event();
		expect(busy()).toBeNull();
		await page.close();
	});

	it('keeps the Session open while another group is listed, and as the same element', async () => {
		built();
		const page = await open('?group=yours&feature=1&tab=map&session=one');
		const place = page.one('#session');
		page.go('#name-shelf');
		expect(page.address()).toBe('?group=shelf&feature=1&tab=map&session=one');
		expect(page.one('#session')).toBe(place);
		page.go('#session-back');
		expect([page.session(), page.tab()]).toEqual([null, 'tab-map']);
		await page.close();
	});

	it('is a screen of its own on a phone, one Back from its Feature and two from the list', async () => {
		built();
		const page = await open('?group=yours', { width: 390 });
		const screen = () => page.one('#factory').dataset.screen;
		page.go('#row-1');
		page.go('#tab-entries');
		page.go(LINK);
		expect([screen(), page.session(), page.top(), page.focused()]).toEqual([
			'open',
			'one',
			0,
			'session-name'
		]);
		await page.back();
		expect([screen(), page.session(), page.tab()]).toEqual(['open', null, 'tab-entries']);
		await page.back();
		expect(screen()).toBe('list');
		await page.close();

		// one opened at its own address has both under it
		const direct = await open('?group=yours&feature=1&tab=map&session=one', { width: 390 });
		await direct.back();
		expect([direct.session(), direct.tab()]).toEqual([null, 'tab-map']);
		await direct.back();
		expect(direct.one('#factory').dataset.screen).toBe('list');
		await direct.close();
	});

	it('leads a phone’s Back to the tab and to the same place in the list, after several tabs and several Sessions', async () => {
		built();
		const page = await open('?group=yours', { width: 390 });
		page.scroll(420);
		page.go('#row-1');
		for (const tab of ['summary', 'details', 'map', 'entries']) page.go(`#tab-${tab}`);
		for (const _ of [1, 2]) {
			page.scroll(300);
			page.go(LINK);
			page.go('#session-after');
			page.go('#session-after');
			page.go('#session-before');
			expect([page.session(), page.top()]).toEqual(['two', 0]);
			await page.back();
			expect([page.session(), page.tab(), page.top()]).toEqual([null, 'tab-entries', 300]);
		}
		await page.back();
		expect([page.screen(), page.address()]).toEqual(['list', '?group=yours']);
		expect([page.top(), page.focused()]).toEqual([420, 'row-1']);
		await page.close();
	});

	it.each([
		['j', 'one', '1', '2'],
		['k', 'other', '2', '1']
	])(
		'leads a phone’s Back to the list after %s over an open Session went on to another Feature',
		async (key, session, from, to) => {
			built();
			transcribe('other', FIRST);
			spent('other', 20, 5, { feature: '2' });
			const page = await open('?group=yours', { width: 390 });
			page.go(`#row-${from}`);
			page.go('#tab-entries');
			page.go(`#open [data-session="${session}"]`);
			expect(page.session()).toBe(session);
			page.key(key);
			await vi.waitFor(() => {
				expect(page.address()).toBe(`?group=yours&feature=${to}`);
			});
			page.event();
			expect([page.screen(), page.session()]).toEqual(['open', null]);
			expect(page.one('#open').dataset.open).toBe(to);
			await page.back();
			expect([page.screen(), page.address()]).toEqual(['list', '?group=yours']);
			await page.close();
		}
	);

	it('leaves a person who goes back twice at once where they were in the list', async () => {
		built();
		const page = await open('?group=yours', { width: 390 });
		page.scroll(420);
		page.go('#row-1');
		page.go('#tab-entries');
		page.scroll(300);
		page.go(LINK);
		page.window.history.back();
		page.window.history.back();
		await vi.waitFor(() => {
			expect(page.screen()).toBe('list');
		});
		// the tab they passed is drawn only now
		page.event();
		expect(page.tab()).toBe('tab-entries');
		expect([page.top(), page.focused()]).toEqual([420, 'row-1']);
		await page.close();
	});

	it('leads from a Session opened in a wide window to its tab and the list, once the window is a phone’s', async () => {
		built();
		const page = await open('?group=yours&feature=1&tab=entries');
		page.go(LINK);
		page.resize(390);
		expect([page.screen(), page.session()]).toEqual(['open', 'one']);
		await page.back();
		expect([page.screen(), page.session(), page.tab()]).toEqual(['open', null, 'tab-entries']);
		await page.back();
		expect([page.screen(), page.address()]).toEqual(['list', '?group=yours']);
		await page.close();
	});

	it('leads from another Feature’s Session back to the tab the person came from', async () => {
		built();
		transcribe('other', FIRST);
		spent('other', 20, 5, { feature: '2' });
		const page = await open('?group=yours&feature=1&tab=map&session=other', { width: 390 });
		page.go('#session a[data-go]');
		expect([page.address(), page.session()]).toEqual([
			'?group=yours&feature=2&session=other',
			'other'
		]);
		await page.back();
		expect([page.screen(), page.address(), page.session()]).toEqual([
			'open',
			'?group=yours&feature=1&tab=map',
			null
		]);
		await page.back();
		expect(page.screen()).toBe('list');
		await page.close();
	});

	it('keeps the tab, the Session, the chosen line and a pick as the phone is turned', async () => {
		built();
		asks();
		const page = await open('?group=yours', { width: 390, more: { replies: true } });
		const turn = () => {
			page.resize(844);
			page.resize(390);
		};
		page.go('#row-1');
		page.click(PICK);
		turn();
		expect([page.screen(), page.tab(), picked(page)]).toEqual(['open', 'tab-yours', true]);
		page.go('#tab-entries');
		turn();
		expect([page.screen(), page.tab()]).toEqual(['open', 'tab-entries']);
		page.go(LINK);
		page.click('#session a[data-at="call-1"]');
		const place = page.one('#session');
		const seen = vi.spyOn(page.one('#session a[data-at="call-1"]'), 'scrollIntoView');
		turn();
		expect([page.one('#session'), page.line(), page.address()]).toEqual([
			place,
			'call-1',
			'?group=yours&feature=1&tab=entries&session=one&line=call-1'
		]);
		expect(seen).toHaveBeenCalledTimes(2);
		// and the way back is as it was
		await page.back();
		page.go('#tab-yours');
		expect(picked(page)).toBe(true);
		await page.back();
		expect(page.screen()).toBe('list');
		await page.close();
	});

	it('goes on following a running Session as the phone is turned, and moves nobody who paused it', async () => {
		running();
		const page = await open('?group=building&feature=7&session=live', { width: 390 });
		// the lines wrap elsewhere, so the end is further down
		page.grow();
		page.resize(844);
		expect([page.follows(), page.top()]).toEqual([true, 4700]);
		page.grow();
		page.resize(900);
		expect([page.follows(), page.top()]).toEqual([true, 5200]);
		page.scroll(1000);
		const heading = vi.spyOn(page.one('#session-name'), 'scrollIntoView');
		page.resize(390);
		expect([page.follows(), page.top()]).toEqual([false, 1000]);
		expect(heading).not.toHaveBeenCalled();
		await page.close();
	});

	it('gives the tabs, the links back, Before, After and Follow 44px to a finger', async () => {
		built();
		fileLogbook(root).write({
			at: minutesAgo(30),
			feature: '1',
			kind: 'review',
			axis: 'standards',
			verdict: 'approve',
			summary: null,
			issues: []
		});
		running();
		for (const width of [320, 390, 1024]) {
			const tall = async (query: string, selectors: readonly string[]) => {
				const page = await open(query, { width, finger: true });
				for (const selector of selectors) {
					const found = [...page.doc.querySelectorAll(selector)];
					expect(found.length, selector).toBeGreaterThan(0);
					for (const el of found)
						expect(page.window.getComputedStyle(el).minHeight, selector).toBe('44px');
				}
				await page.close();
			};
			await tall('?group=yours&feature=1&tab=map', [
				'#tabs [role="tab"]',
				'.fy-tolist',
				'#panel-map .lb-back a'
			]);
			await tall('?group=yours&feature=1&tab=map&session=two', [
				'#session-back',
				'#session-before',
				'#session-after',
				'#session .tx-results [role="tab"]'
			]);
			await tall('?group=building&feature=7&session=live', ['#follow']);
		}
	});

	it('gives a Session a phone’s screen under its Feature’s title and state, with the links left to the Feature', async () => {
		built();
		for (const [width, display] of [
			[390, 'none'],
			[1024, 'flex']
		] as const) {
			const page = await open('?group=yours&feature=1&tab=map', { width });
			expect(page.style('#open-name').display).not.toBe('none');
			expect(page.style('#open > .fy-links').display).toBe('flex');
			page.go('[data-session]');
			expect(page.one('#open > .fy-links a').getAttribute('href')).toBe(
				'https://github.com/o/app/issues/1'
			);
			expect(page.style('#open > .fy-links').display).toBe(display);
			expect(page.style('.fy-at').display).not.toBe('none');
			// one way back at a time
			expect(page.style('.fy-tolist').display).toBe('none');
			expect(page.style('.fy-sbar').position).toBe('sticky');
			await page.close();
		}
	});

	it('leaves motion out for a person who asked for less of it, in every tab and a Session', async () => {
		running();
		for (const at of [
			'&tab=summary',
			'&tab=map',
			'&tab=entries',
			'&tab=details',
			'&session=live'
		]) {
			const moving = async (prefersReducedMotion: string) => {
				const page = await open(`?group=building&feature=7${at}`, {
					width: 390,
					device: { prefersReducedMotion }
				});
				const moves = [...page.doc.querySelectorAll('#open, #open *')].filter((el) => {
					const { animation } = page.window.getComputedStyle(el);
					return animation !== '' && !animation.startsWith('none');
				});
				await page.close();
				return moves.length;
			};
			expect(await moving('reduce'), at).toBe(0);
			// the build in flight turns its mark on the Map for anyone else, so the check sees motion
			if (at === '&tab=map') expect(await moving('no-preference')).toBeGreaterThan(0);
		}
	});

	it('tells the open tab by its line in forced colours, and what Your move asks by its shape', async () => {
		built();
		asks();
		const page = await open('?group=yours&feature=1&tab=entries', {
			width: 390,
			device: { forcedColors: 'active' }
		});
		const line = (el: Parameters<typeof page.window.getComputedStyle>[0]) =>
			page.window.getComputedStyle(el).borderBottomColor;
		for (const tab of page.doc.querySelectorAll('#tabs [role="tab"]'))
			expect(line(tab), tab.id).toBe(tab.id === 'tab-entries' ? PALETTE.Highlight : PALETTE.Canvas);
		expect(page.style('.fy-asks').backgroundColor).toBe(PALETTE.CanvasText);
		page.go(LINK);
		const results = page.one('#session .tx-results [role="tab"]');
		expect(line(results)).toBe(PALETTE.Highlight);
		results.setAttribute('aria-selected', 'false');
		expect(line(results)).toBe(PALETTE.Canvas);
		await page.close();
	});

	it.each([1440, 960, 390, 320])(
		'has nothing at %i px that scrolls the page sideways',
		async (width) => {
			running();
			transcribe('live', [
				...FIRST,
				words('x'.repeat(400)),
				reads('b', `src/${'y'.repeat(400)}.ts`)
			]);
			const page = await open('?group=building&feature=7&session=live', { width });
			const style = (selector: string) => page.window.getComputedStyle(page.one(selector));
			// one column, in which a word of any length breaks, and output scrolls in its own box
			expect(style('#session .tx-view').display).toBe('block');
			expect(style('#open').overflowWrap).toBe('anywhere');
			expect([style('#open').minWidth, style('#session').minWidth]).toEqual(['0', '0']);
			expect(style('#session .tx-pane').position).toBe('static');
			expect(style('.fy-sbar').flexWrap).toBe('wrap');
			// how a Tool call came out goes under its target where a phone has no room beside it
			if (width <= 760) expect(style('#session .tx-call a').flexWrap).toBe('wrap');
			await page.close();
		}
	);
});

describe('nightjar ui serving an open Session', () => {
	it('serves it at its address and on its stream, and leads two tries compared back to it', async () => {
		built();
		spent('again', 20, 5);
		transcribe('again', FIRST);
		const ui = await startUi({ root, port: 0, env: {} });
		try {
			const base = `http://127.0.0.1:${String(ui.port)}`;
			const page = await (await fetch(`${base}/factory?feature=1&tab=map&session=one`)).text();
			expect(page).toContain('I am one');
			const stream = await fetch(`${base}/factory/events?feature=1&tab=map&session=one`);
			const reader = defined(stream.body, 'event stream')
				.pipeThrough(new TextDecoderStream())
				.getReader();
			let text = '';
			while (!text.endsWith('\n\n')) {
				const { value, done } = await reader.read();
				if (done) break;
				text += value;
			}
			await reader.cancel();
			expect(text).toContain('"session":{"head"');
			const both = documentOf(
				await (await fetch(`${base}/sessions/one?with=again&from=factory&feature=1&tab=map`)).text()
			);
			const crumb = both.querySelector('.trail a');
			expect([wordsOf(crumb), crumb?.getAttribute('href')]).toEqual([
				'Factory',
				'/factory?feature=1&tab=map&session=one'
			]);
		} finally {
			await ui.close();
		}
	});
});
