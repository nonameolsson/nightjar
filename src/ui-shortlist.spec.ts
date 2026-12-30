// The Shortlist tab, from a Shortlist's file to its markup, over a stand-in Tracker and Code host.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Window } from 'happy-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { over, ratio, type Rgba } from '../scripts/site/contrast.js';
import { mockShortlist } from '../scripts/ui-dev-shortlist.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { ownLogin } from './fakes/login.js';
import { FakeTracker, type NewItem } from './fakes/tracker.js';
import { escape, html } from './html.js';
import {
	readNewestShortlist,
	writeShortlistFile,
	type ShortlistFile,
	type ShortlistRow
} from './shortlist-file.js';
import { readFactory } from './status-reader.js';
import { NO_LINKS, type Links } from './ui-links.js';
import type { PullsCache } from './ui-pulls.js';
import {
	buildableIssues,
	closeKey,
	issueChanges,
	noClosePresses,
	NOTHING_KNOWN,
	shortlistAsk,
	shortlistTab,
	type ShortlistNow
} from './ui-shortlist.js';
import { STYLE } from './ui-style.js';
import { readUpcoming } from './ui-tracker.js';
import { renderPanels } from './ui.js';

ownLogin();
const MADE = new Date(Date.UTC(2026, 10, 26, 9));
const NOW = new Date(Date.UTC(2026, 10, 26, 12));

let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-ui-shortlist-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const LINKS: Links = { ...NO_LINKS, issue: (id) => `https://tracker.example/${id}` };

const row = (issue: string, more: Partial<ShortlistRow> = {}): ShortlistRow => ({
	issue,
	title: `Issue ${issue}`,
	author: 'ann',
	trusted: true,
	state: { updatedAt: 'then', labels: [], signals: [], milestone: null, tickets: [] },
	evidence: null,
	...more
});

const pull = (
	number: number,
	feature: string | null,
	standing: ShortlistFile['pulls'][number]['standing'] = { kind: 'ready' },
	showed: ShortlistFile['pulls'][number]['showed'] = {}
): ShortlistFile['pulls'][number] => ({
	repo: 'o/app',
	number,
	url: `https://example.com/pull/${String(number)}`,
	title: `Pull ${String(number)}`,
	feature,
	signals: [],
	standing,
	// nothing in its way, but for what a spec says
	showed: { pullChecks: false, conflict: false, changes: false, ...showed }
});

const shortlist = (more: Partial<ShortlistFile> = {}): ShortlistFile => ({
	at: MADE.toISOString(),
	session: 's-1',
	costUsd: 1.5,
	summary: 'What failed most first.',
	pulls: [],
	pullsUnread: [],
	next: [],
	close: [],
	dropped: [],
	...more
});

// What a read of the Tracker makes of the Shortlist's issues, as the page reads them for `ann`.
async function readNow(tracker: FakeTracker, s: ShortlistFile, at = NOW) {
	const codeHost = new FakeCodeHost();
	const last = await readUpcoming(
		{ tracker, person: 'ann', hosts: { tracker, codeHost }, workflows: [] },
		() => at,
		[],
		[],
		shortlistAsk({ kind: 'read', name: 'shortlist-2026-11-26', plan: s })
	);
	return { last, fault: null };
}

const draw = (s: ShortlistFile, now: Partial<ShortlistNow> = {}) => {
	const { document } = new Window();
	document.body.innerHTML = String(
		shortlistTab(
			{ kind: 'read', name: 'shortlist-2026-11-26', plan: s },
			{
				...NOTHING_KNOWN,
				now: NOW,
				repoOf: () => 'o/app',
				links: LINKS,
				giveGo: ({ id }) => html`<button data-cgo="${escape(id)}">Give the Go</button>`,
				...now
			}
		)
	);
	return document;
};

type Doc = ReturnType<typeof draw>;
const rows = (doc: Doc, key: string) => [
	...doc.querySelectorAll(`[data-shortlist="${key}"] .slrow`)
];
const text = (doc: Doc, selector: string) =>
	(doc.querySelector(selector)?.textContent ?? '').replace(/\s+/g, ' ').trim();

// a Tracker whose issues say when they last changed, and the row of each as it stands
const tracked = async (...items: NewItem[]) => {
	const tracker = new FakeTracker('ann').answerMany();
	for (const item of items) tracker.add(item);
	const open = await tracker.openItems();
	const rowOf = (id: string): ShortlistRow => {
		const item = open.find((i) => i.id === id);
		if (item === undefined) throw new Error(`no item ${id}`);
		const { title, author, trusted, updatedAt, labels, signals, milestone } = item;
		const tickets = open
			.filter((t) => t.parent === id)
			.map((t) => ({ id: t.id, updatedAt: t.updatedAt }));
		return {
			...row(id),
			title,
			author,
			trusted,
			state: { updatedAt, labels, signals, milestone, tickets }
		};
	};
	return { tracker, rowOf };
};

describe('the Shortlist tab', () => {
	it('says there is none and the command that makes one, or why the newest cannot be read', () => {
		expect(String(shortlistTab(readNewestShortlist(root)))).toContain(
			'No Shortlist yet. Run <code>nightjar shortlist</code>'
		);
		const file = writeShortlistFile(root, MADE, shortlist());
		writeFileSync(join(root, file), '{"at":3}');
		const page = String(shortlistTab(readNewestShortlist(root)));
		expect(page).toContain('The newest Shortlist cannot be read:');
		expect(page).toContain('Run <code>nightjar shortlist</code> again');
	});

	it('shows finished work, then the ranked issues with their reason and evidence, then those to close', () => {
		const doc = draw(
			shortlist({
				pulls: [
					pull(3, null, { kind: 'building', why: 'Its Pull checks still run' }),
					pull(2, '20', { kind: 'waiting', for: ['Merge conflict', 'Pull checks red: lint'] }),
					pull(1, '10')
				],
				pullsUnread: ['o/lib'],
				next: [
					{
						...row('30', {
							evidence: {
								handedBack: 2,
								failed: 1,
								costUsd: 6.5,
								// local noon, so the page's local dates are these in any time zone
								since: new Date(2026, 10, 1, 12).toISOString(),
								until: new Date(2026, 10, 20, 12).toISOString()
							}
						}),
						state: { ...row('30').state, milestone: 'Stability' },
						reason: 'It failed most.'
					},
					{ ...row('31'), reason: 'It is small.' }
				],
				close: [{ ...row('40'), as: 'replaced', why: 'Issue 41 took its place.' }],
				dropped: [{ issue: '99', why: 'unknown <issue>' }]
			}),
			{
				pullsOf: () => ({
					readAt: NOW.toISOString(),
					open: [1, 2].map((id) => ({ url: pull(id, null).url, id })),
					unsettled: [],
					settled: {}
				})
			}
		);
		expect(
			[...doc.querySelectorAll('[data-shortlist]')].map((s) => s.getAttribute('data-shortlist'))
		).toEqual(['finished', 'next', 'close']);
		// ready first, and what is still Nightjar's only counted
		expect(rows(doc, 'finished').map((r) => r.querySelector('h4')?.textContent)).toEqual([
			'Pull 1',
			'Pull 2'
		]);
		expect(rows(doc, 'finished')[1]?.textContent).toContain(
			'Waits on you. Merge conflict; Pull checks red: lint.'
		);
		expect(text(doc, '[data-shortlist="finished"]')).toContain(
			"1 more pull request is still Nightjar's to work on. Not listed, as the Code host can't list their pull requests: o/lib."
		);
		const [first, second] = rows(doc, 'next');
		expect(first?.querySelector('.slrank')?.textContent).toBe('Rank 1');
		expect(first?.querySelector('.slwhy')?.textContent).toBe('It failed most.');
		expect(first?.querySelector('.slfacts')?.textContent).toContain(
			'2 Builds handed back, 1 failed, $6.50 spent, Nov 1, 2026 to Nov 20, 2026.'
		);
		expect(first?.querySelector('.slfacts')?.textContent).toContain('MilestoneStability');
		expect(second?.querySelector('.slfacts')?.textContent).toContain('No evidence.');
		expect(rows(doc, 'close')[0]?.querySelector('.slwhy')?.textContent).toBe(
			'Looks replaced. Issue 41 took its place.'
		);
		expect(text(doc, '.sldropped')).toBe('1 proposal left out99: unknown <issue>');
	});

	it('opens a finished row’s pull request from its title, and links no address that is not a page', () => {
		const odd = { ...pull(2, null), url: 'javascript:alert(1)' };
		const doc = draw(shortlist({ pulls: [pull(1, '10'), odd] }));
		const [link, ...more] = [...doc.querySelectorAll('.slopen')];
		expect(link?.getAttribute('href')).toBe('https://example.com/pull/1');
		expect(link?.getAttribute('target')).toBe('_blank');
		expect(more).toEqual([]);
	});

	it('says a finished pull request’s title is not known, rather than its number a second time', () => {
		const doc = draw(shortlist({ pulls: [{ ...pull(7, '10'), title: null }] }));
		const [r] = rows(doc, 'finished');
		expect(r?.querySelector('h4 a')?.textContent).toBe('Title not known');
		expect(r?.textContent.split('#7')).toHaveLength(2);
	});

	it('marks what an untrusted author wrote and escapes it, and says nothing of a trusted one', () => {
		const doc = draw(
			shortlist({
				next: [
					{
						...row('30', { title: '<img src=x>', author: 'eve', trusted: false }),
						reason: 'Why.'
					},
					{ ...row('31'), reason: 'Why.' }
				],
				close: [{ ...row('40', { author: '', trusted: false }), as: 'done', why: 'Built.' }]
			})
		);
		expect(doc.querySelector('img')).toBeNull();
		const strangers = [...doc.querySelectorAll('.slstranger')].map((p) => p.textContent);
		expect(strangers).toEqual([
			'Not trusted: The title is eve’s own text.',
			'Not trusted: The title is a deleted account’s own text.'
		]);
		expect(rows(doc, 'next')[1]?.querySelector('.slstranger')).toBeNull();
	});

	it('opens a ranked issue and one to close from its title, as a link', () => {
		const doc = draw(
			shortlist({
				next: [{ ...row('30'), reason: 'Why.' }],
				close: [{ ...row('40'), as: 'done', why: 'Built.' }]
			})
		);
		const links = [...doc.querySelectorAll('.slrow h4 a')];
		expect(links.map((a) => [a.getAttribute('href'), a.textContent])).toEqual([
			['https://tracker.example/30', '#30 Issue 30'],
			['https://tracker.example/40', '#40 Issue 40']
		]);
		// only a finished row's link covers its row, as the others hold buttons
		expect(doc.querySelector('.slopen')).toBeNull();
		const bare = draw(shortlist({ next: [{ ...row('30'), reason: 'Why.' }] }), { links: NO_LINKS });
		expect(bare.querySelector('h4')?.textContent).toBe('#30 Issue 30');
		expect(bare.querySelector('h4 a')).toBeNull();
	});

	it('says when it was made, how long ago, what it cost and its file', () => {
		const doc = draw(shortlist());
		expect(doc.querySelector('.slmade time')?.getAttribute('datetime')).toBe(MADE.toISOString());
		expect(text(doc, '.slmade')).toMatch(/2026.*, 3h ago.*\$1\.50/);
		// the file and whose the counts are stand under the last list, so the work comes first
		expect(doc.querySelector('.shortlist')?.lastElementChild.className).toContain('slfoot');
		expect(text(doc, '.slfoot')).toBe(
			"What stands under Recorded is Nightjar's own count; the reasons are the Session's. It is advice: you give the Go, and you close an issue. From .factory/plans/shortlist-2026-11-26.json."
		);
	});

	it('suggests a new Shortlist only once half its rows no longer stand', () => {
		const head = (merged: number) => {
			const pulls = [pull(1, null), pull(2, null), pull(3, null)];
			const settled = Object.fromEntries(
				pulls
					.slice(0, merged)
					.map((p) => [p.url, { state: 'merged' as const, at: NOW.toISOString(), feature: '1' }])
			);
			const cache = { readAt: '', open: [], unsettled: [], settled };
			return text(draw(shortlist({ pulls }), { pullsOf: () => cache }), '.slhead');
		};
		expect(head(1)).toContain('1 of 3 rows closed, merged or changed since.');
		expect(head(1)).not.toContain('nightjar shortlist');
		expect(head(2)).toContain('Run nightjar shortlist for a new one.');
	});
});

describe('Give the Go on a ranked issue', () => {
	const moves = (doc: Doc) =>
		rows(doc, 'next').map((r) => ({
			go: r.querySelector('[data-cgo]')?.getAttribute('data-cgo') ?? null,
			said: r.querySelector('.sllacks')?.textContent ?? null
		}));

	it('is there on one a run would build, and one that a run would not says what it lacks', async () => {
		const { tracker, rowOf } = await tracked(
			{ id: '1', title: 'Ready', assignees: ['ann'] },
			{ id: '2', title: 'Nobody', body: 'No criteria.' },
			{ id: '3', title: 'Bare', body: 'No criteria.', assignees: ['ann'] },
			{ id: '4', title: 'Parent', assignees: ['ann'], children: ['5'] },
			{ id: '5', title: 'Child', assignees: ['ann'] }
		);
		const next = ['1', '2', '3', '5'].map((id) => ({ ...rowOf(id), reason: 'Why.' }));
		const s = shortlist({ next });
		const [ready, nobody, bare, child] = moves(draw(s, { tracker: await readNow(tracker, s) }));
		expect(ready).toEqual({ go: '1', said: null });
		expect(nobody?.go).toBeNull();
		expect(nobody?.said).toMatch(
			/^Can't be built yet\. It is assigned to nobody; assign it to yourself\. It would be handed back: .*[Aa]cceptance criteria/
		);
		expect(bare?.go).toBeNull();
		expect(bare?.said).toMatch(/^Can't be built yet\. It would be handed back: /);
		expect(child).toEqual({
			go: null,
			said: "Can't be built yet. It is a Ticket of Feature #4, and the Go goes on the whole Feature."
		});
	});

	it('gives way to what is so already: the Go, a run on it, or a closed issue', async () => {
		const { tracker, rowOf } = await tracked(
			{ id: '1', title: 'Go', assignees: ['ann'] },
			{ id: '2', title: 'Working', assignees: ['ann'] },
			{ id: '3', title: 'Closed', assignees: ['ann'] }
		);
		const s = shortlist({ next: ['1', '2', '3'].map((id) => ({ ...rowOf(id), reason: 'Why.' })) });
		await tracker.addSignal('1', 'go');
		await tracker.addSignal('2', 'working');
		tracker.close('3');
		// what changed since says it, so the row does not say it twice
		const changed = draw(s, { tracker: await readNow(tracker, s) });
		expect(moves(changed)).toEqual([
			{ go: null, said: null },
			{ go: null, said: null },
			{ go: null, said: null }
		]);
		expect(rows(changed, 'next')[0]?.textContent).toContain('It was given the Go.');
		// one that had the Go when the Shortlist was made has nothing above to say it
		const had = shortlist({
			next: ['1', '2'].map((id) => ({
				...rowOf(id),
				state: { ...rowOf(id).state, signals: [id === '1' ? 'go' : 'working'] },
				reason: 'Why.'
			}))
		});
		expect(moves(draw(had, { tracker: await readNow(tracker, had) }))).toEqual([
			{ go: null, said: 'It has the Go.' },
			{ go: null, said: 'A run builds it now.' }
		]);
	});

	it('says it did not check where the Tracker was not read, and leaves the Go to the person', () => {
		const s = shortlist({ next: [{ ...row('1'), reason: 'Why.' }] });
		expect(moves(draw(s))).toEqual([
			{ go: '1', said: 'The page has not checked whether a run would build it.' }
		]);
	});

	it('is the page’s own button, which its script answers wherever it stands', async () => {
		const { tracker, rowOf } = await tracked({ id: '1', title: 'Ready', assignees: ['ann'] });
		const s = shortlist({ next: [{ ...rowOf('1'), reason: 'Why.' }] });
		writeShortlistFile(root, MADE, s);
		const panels = renderPanels(
			root,
			readFactory(root),
			NO_LINKS,
			await readNow(tracker, s),
			false,
			undefined,
			undefined,
			{ repos: [{ name: 'o/app', root }], now: NOW, actions: true }
		);
		const { document } = new Window();
		document.body.innerHTML = String(panels);
		const button = document.querySelector('.shortlist button.act.go');
		expect(button?.getAttribute('data-cgo')).toBe('1');
		expect(button?.hasAttribute('data-alone')).toBe(false);
	});

	it('is on an issue a run would build that no list of the page holds, and not on one it would not', async () => {
		// 8 is a Feature under 7, so the Shelf leaves it out, and 10 is assigned to nobody
		const { tracker, rowOf } = await tracked(
			{ id: '7', title: 'Epic', assignees: ['ann'], children: ['8'] },
			{ id: '8', title: 'Child Feature', assignees: ['ann'], children: ['9'] },
			{ id: '9', title: 'Ticket', signals: ['ready'] },
			{ id: '10', title: 'Nobody’s' }
		);
		const s = shortlist({ next: ['8', '10'].map((id) => ({ ...rowOf(id), reason: 'Why.' })) });
		writeShortlistFile(root, MADE, s);
		const drawn = async () => {
			const { document } = new Window();
			document.body.innerHTML = String(
				renderPanels(
					root,
					readFactory(root),
					NO_LINKS,
					await readNow(tracker, s),
					false,
					undefined,
					undefined,
					{ repos: [{ name: 'o/app', root }], now: NOW, actions: true }
				)
			);
			return [...document.querySelectorAll('[data-cgo]')]
				.map((b) => b.getAttribute('data-cgo'))
				.filter((id) => id === '8' || id === '10');
		};
		expect(await drawn()).toEqual(['8']);
		await tracker.addSignal('8', 'go');
		expect(await drawn()).toEqual([]);
	});
});

describe('Close on an issue that looks done, replaced or doubled', () => {
	const NAME = 'shortlist-2026-11-26';
	const can = (presses = noClosePresses()) => ({ closing: { can: true as const, presses } });
	type Drawn = ReturnType<typeof rows>[number] | undefined;
	const said = (r: Drawn) =>
		(r?.querySelector('.sllacks')?.textContent ?? '').replace(/\s+/g, ' ').trim();
	const link = (r: Drawn) => r?.querySelector('.sllacks a')?.getAttribute('href');

	it('is a button whose form holds the comment it posts, says how the issue is closed, and starts hidden', async () => {
		const { tracker, rowOf } = await tracked(
			{ id: '1', title: 'Built' },
			{ id: '2', title: 'Old', children: ['4'] },
			{ id: '3', title: 'Twin' },
			{ id: '4', title: 'A Ticket' }
		);
		const s = shortlist({
			close: [
				{ ...rowOf('1'), as: 'done', why: 'Pull 9 built <it>' },
				{ ...rowOf('2'), as: 'replaced', why: 'See 3.' },
				{ ...rowOf('3'), as: 'doubled', why: 'See 2.' }
			]
		});
		const doc = draw(s, { tracker: await readNow(tracker, s), ...can() });
		const close = rows(doc, 'close');
		expect(close.map((r) => r.querySelector('[data-slask]')?.textContent)).toEqual([
			'Close',
			'Close',
			'Close'
		]);
		expect(close[0]?.querySelector('[data-slask]')?.getAttribute('aria-label')).toBe(
			'Close #1: Built'
		);
		const forms = close.map((r) => r.querySelector('form'));
		expect(forms.map((f) => f?.hasAttribute('hidden'))).toEqual([true, true, true]);
		expect(forms.map((f) => f?.getAttribute('data-issue'))).toEqual(['1', '2', '3']);
		expect(forms[0]?.querySelector('textarea')?.value).toBe(
			'Closing this as done. Pull 9 built <it>.'
		);
		expect(forms.map((f) => f?.querySelector('[type="submit"]')?.textContent)).toEqual([
			'Comment and close as done',
			'Comment and close as not planned',
			'Comment and close as not planned'
		]);
		expect(forms.map((f) => f?.querySelector('.meta')?.textContent)).toEqual([
			'Posts this comment, then closes #1 as done. Escape leaves it open.',
			'Posts this comment, then closes #2 as not planned. Its 1 open Ticket stays open. Escape leaves it open.',
			'Posts this comment, then closes #3 as not planned. Escape leaves it open.'
		]);
		// the button and the field name what they are for
		const [form] = forms;
		const id = form?.getAttribute('id') ?? '';
		expect(close[0]?.querySelector('[data-slask]')?.getAttribute('aria-controls')).toBe(id);
		expect(form?.querySelector('label')?.getAttribute('for')).toBe(
			form?.querySelector('textarea')?.getAttribute('id')
		);
	});

	it('gives way to a link to the issue on a Tracker that can’t close an item', async () => {
		const { tracker, rowOf } = await tracked({ id: '1', title: 'Built' });
		const s = shortlist({ close: [{ ...rowOf('1'), as: 'done', why: 'Built.' }] });
		const closing = { can: 'This Tracker can’t close it', presses: noClosePresses() };
		const [r] = rows(draw(s, { tracker: await readNow(tracker, s), closing }), 'close');
		expect(r?.querySelector('button')).toBeNull();
		expect(said(r)).toBe('This Tracker can’t close it. Close #1 on the Tracker if you agree.');
		expect(link(r)).toBe('https://tracker.example/1');
		// a Tracker with no page to link to is still named
		const [bare] = rows(draw(s, { closing, links: NO_LINKS }), 'close');
		expect(said(bare)).toContain('Close #1 on the Tracker if you agree.');
		expect(link(bare)).toBeUndefined();
	});

	it('is not there on a row that changed, closed, or that the page can’t tell of', async () => {
		const { tracker, rowOf } = await tracked(
			{ id: '1', title: 'Changed' },
			{ id: '2', title: 'Closed' }
		);
		const s = shortlist({
			close: [
				{ ...rowOf('1'), as: 'done', why: 'Built.' },
				{ ...rowOf('2'), as: 'done', why: 'Built.' },
				{ ...row('77'), as: 'done', why: 'Built.' }
			]
		});
		tracker.say('1', { author: 'bob', body: 'Not yet.', trusted: false }).close('2');
		const doc = draw(s, { tracker: await readNow(tracker, s), ...can() });
		expect(doc.querySelector('[data-slask]')).toBeNull();
		const [changed, closed, unread] = rows(doc, 'close');
		expect(changed?.querySelector('.slsince')?.textContent).toBe(
			'Changed since: It was edited or commented on.'
		);
		expect(said(changed)).toBe(
			'Read what changed before you close it. Close #1 on the Tracker if you agree.'
		);
		expect(said(closed)).toBe('');
		expect(said(unread)).toMatch(/^The page has not read how it stands now/);
		// before any read of the Tracker, and on one that says no time of a change
		expect(said(rows(draw(s, can()), 'close')[0])).toMatch(/^The page has not read/);
		const plain = new FakeTracker('ann').add({ id: '1', title: 'Changed' });
		const [stateless] = rows(draw(s, { tracker: await readNow(plain, s), ...can() }), 'close');
		expect(said(stateless)).toMatch(/^This Tracker does not say when an issue last changed/);
	});

	it('says of a close that failed half way what was written, with the link to finish it, until the issue is closed', async () => {
		const { tracker, rowOf } = await tracked({ id: '1', title: 'Built' });
		const s = shortlist({ close: [{ ...rowOf('1'), as: 'done', why: 'Built.' }] });
		const presses = noClosePresses();
		presses.half.set(closeKey(NAME, '1'), 'the comment is posted on #1, but it is open.');
		tracker.say('1', { author: 'ann', body: 'Built.', trusted: true });
		const drawn = async () =>
			rows(draw(s, { tracker: await readNow(tracker, s), ...can(presses) }), 'close')[0];
		const half = await drawn();
		expect(half?.querySelector('button')).toBeNull();
		expect(half?.querySelector('.fresult')?.textContent).toBe(
			'Not closed: the comment is posted on #1, but it is open.'
		);
		expect(link(half)).toBe('https://tracker.example/1');
		tracker.close('1');
		const over = await drawn();
		expect(over?.querySelector('.fresult')?.textContent).toBe('');
		expect(said(over)).toBe('');
	});

	it('says an issue the page closed is closed before the Tracker is read again, and goes by the read after that', async () => {
		const { tracker, rowOf } = await tracked({ id: '1', title: 'Built' });
		const s = shortlist({ close: [{ ...rowOf('1'), as: 'done', why: 'Built.' }] });
		const presses = noClosePresses();
		presses.closed.set(closeKey(NAME, '1'), new Date(NOW.getTime() + 1));
		const before = draw(s, { tracker: await readNow(tracker, s), ...can(presses) });
		expect(rows(before, 'close')[0]?.querySelector('.slsince')?.textContent).toBe('Closed since');
		expect(before.querySelector('[data-slask]')).toBeNull();
		// opened again by a person, as the later read says
		const later = await readNow(tracker, s, new Date(NOW.getTime() + 60_000));
		expect(
			draw(s, { tracker: later, ...can(presses) }).querySelector('[data-slask]')
		).not.toBeNull();
	});
});

describe('what changed since', () => {
	const UNREAD =
		'Not read: The page has not read its repo’s pull requests since, so it may have merged or changed.';
	const since = (doc: Doc, key: string) =>
		rows(doc, key).map((r) => r.querySelector('.slsince')?.textContent ?? null);

	it('marks an issue that closed or changed, and leaves one that did not', async () => {
		const { tracker, rowOf } = await tracked(
			{ id: '1', title: 'Same' },
			{ id: '2', title: 'Said' },
			{ id: '3', title: 'Closed' }
		);
		const s = shortlist({
			next: ['1', '2'].map((id) => ({ ...rowOf(id), reason: 'Why.' })),
			close: [{ ...rowOf('3'), as: 'done', why: 'Built.' }]
		});
		tracker.say('2', { author: 'bob', body: 'Hm.', trusted: false }).close('3');
		const doc = draw(s, { tracker: await readNow(tracker, s) });
		expect(since(doc, 'next')).toEqual([null, 'Changed since: It was edited or commented on.']);
		expect(since(doc, 'close')).toEqual(['Closed since']);
		expect(rows(doc, 'close')[0]?.hasAttribute('data-over')).toBe(true);
		expect(text(doc, '.slhead')).toContain('2 of 3 rows closed, merged or changed since.');
	});

	it('names each thing that changed of an issue', () => {
		const then = {
			updatedAt: '2026-11-26T09:00:00Z',
			labels: ['bug'],
			signals: ['needsInfo'],
			milestone: 'Next',
			tickets: [
				{ id: '5', updatedAt: 'a' },
				{ id: '6', updatedAt: 'a' }
			]
		};
		const as = (more: object, signals: ('needsInfo' | 'go')[] = ['needsInfo']) =>
			issueChanges(then, { closed: false, signals, state: { ...then, ...more } });
		expect(as({})).toEqual([]);
		// the same moment, written another way
		expect(as({ updatedAt: '2026-11-26T09:00:00.000Z' })).toEqual([]);
		expect(as({ labels: ['bug', 'ui'], updatedAt: 'later' })).toEqual(['its labels changed']);
		expect(as({ milestone: null })).toEqual(['it left its milestone']);
		expect(as({ milestone: 'Later' }, ['go'])).toEqual([
			'it was given the Go',
			'it moved to the milestone Later'
		]);
		expect(as({}, [])).toEqual(['a Signal was taken off it']);
		expect(
			as({
				tickets: [
					{ id: '6', updatedAt: 'b' },
					{ id: '7', updatedAt: 'a' }
				]
			})
		).toEqual(['1 Ticket closed or left it', '1 Ticket came to it', '1 Ticket changed']);
	});

	it('marks a pull request that merged, closed, or stands otherwise than it did', () => {
		const url = (n: number) => pull(n, null).url;
		const open = (n: number, more: Partial<PullsCache['open'][number]> = {}) => ({
			url: url(n),
			id: n,
			...more
		});
		const cache = (readAt: Date): PullsCache => ({
			readAt: readAt.toISOString(),
			open: [
				open(3),
				open(4, { conflict: true, checks: 'green' }),
				open(5, { conflict: false, checks: 'green' }),
				open(6, { checks: 'running' })
			],
			unsettled: [],
			settled: { [url(1)]: { state: 'merged', at: NOW.toISOString(), feature: '10' } }
		});
		const s = shortlist({
			pulls: [
				pull(1, '10'),
				pull(2, null),
				pull(3, null),
				pull(4, null),
				pull(5, null, { kind: 'waiting', for: ['Merge conflict'] }, { conflict: true }),
				pull(6, null, { kind: 'waiting', for: ['Pull checks red: lint'] }, { pullChecks: true }),
				{ ...pull(7, null, { kind: 'waiting', for: ['Merge conflict'] }), repo: 'o/lib' }
			],
			next: [{ ...row('10'), reason: 'Why.' }]
		});
		const homeAt = (at: Date) => ({
			pullsOf: (repo: string) => (repo === 'o/app' ? cache(at) : null)
		});
		const doc = draw(s, homeAt(NOW));
		expect(since(doc, 'finished')).toEqual([
			'Merged since',
			'Closed since',
			null,
			'Changed since: It conflicts with its base.',
			'Changed since: Its conflict is gone.',
			null,
			// a repo whose list is not read says so
			UNREAD
		]);
		expect(since(doc, 'next')).toEqual(['Merged since']);
		// a list read before the Shortlist says nothing of what changed since
		const early = draw(s, homeAt(new Date(MADE.getTime() - 1)));
		expect(since(early, 'finished')).toEqual([
			'Merged since',
			...new Array<string>(6).fill(UNREAD)
		]);
		expect(rows(early, 'finished')[2]?.querySelector('.slwhy')?.textContent).toBe(
			'When the Shortlist was made: ready to merge.'
		);
		// how it stood is left out of a row that is over, and put in the past on one that changed
		const stood = rows(doc, 'finished').map((r) => r.querySelector('.slwhy')?.textContent ?? null);
		expect(stood.slice(0, 5)).toEqual([
			null,
			null,
			'Ready to merge.',
			'When the Shortlist was made: ready to merge.',
			'When the Shortlist was made: waiting on you: Merge conflict.'
		]);
		// what changed stands straight under the title
		expect(rows(doc, 'finished')[3]?.querySelector('h4')?.nextElementSibling.className).toBe(
			'slsince'
		);
	});

	it('says nothing changed where the Code host shows what it did then, though the hand-back asked for it or it did not say', () => {
		const asks = { kind: 'waiting' as const, for: ['Merge conflict', 'Pull checks red'] };
		const s = shortlist({
			pulls: [
				// the hand-back's Causes, which the person had settled before the Shortlist was made
				pull(1, null, asks),
				// settled since
				pull(2, null, asks, { conflict: true, pullChecks: true }),
				pull(3, null, asks, { conflict: undefined, pullChecks: undefined })
			]
		});
		const cache: PullsCache = {
			readAt: NOW.toISOString(),
			open: [
				{ url: pull(1, null).url, id: 1, conflict: false, checks: 'green' },
				{ url: pull(2, null).url, id: 2, conflict: false, checks: 'green' },
				{ url: pull(3, null).url, id: 3, conflict: true, checks: 'red' }
			],
			unsettled: [],
			settled: {}
		};
		expect(since(draw(s, { pullsOf: () => cache }), 'finished')).toEqual([
			null,
			'Changed since: Its Pull checks are green, its conflict is gone.',
			null
		]);
	});

	it('marks a pull request whose Feature got the Go or was taken by a run since, and a Stranded one only once a run holds it again', async () => {
		const { tracker } = await tracked(
			{ id: '10', title: 'Stranded', signals: ['working'] },
			{ id: '11', title: 'Taken since', signals: ['working'] },
			{ id: '12', title: 'Given the Go since', signals: ['go'] }
		);
		const s = shortlist({
			pulls: [
				{ ...pull(1, '10', { kind: 'waiting', for: ['Stranded'] }), signals: ['working'] },
				pull(2, '11', { kind: 'waiting', for: ['Tripwire'] }),
				pull(3, '12', { kind: 'waiting', for: ['Tripwire'] })
			]
		});
		const last = await readNow(tracker, s);
		const drawn = (standingOf: ShortlistNow['standingOf']) =>
			since(
				draw(s, {
					tracker: last,
					standingOf,
					pullsOf: () => ({
						readAt: NOW.toISOString(),
						open: [1, 2, 3].map((id) => ({ url: pull(id, null).url, id })),
						unsettled: [],
						settled: {}
					})
				}),
				'finished'
			);
		const taken = 'Changed since: A run took its Feature.';
		const given = 'Changed since: Its Feature was given the Go.';
		expect(drawn(() => 'waiting')).toEqual([null, taken, given]);
		expect(drawn((id) => (id === '10' ? 'building' : 'waiting'))).toEqual([taken, taken, given]);
	});

	it('reads the pull request of another repo, and its Feature, from that repo’s Code host', async () => {
		const { tracker, rowOf } = await tracked(
			{ id: '20', title: 'In lib', body: '**Repo:** o/lib', assignees: ['ann'] },
			{ id: '21', title: 'In lib, on no list' },
			{ id: '22', title: 'Here', assignees: ['ann'] }
		);
		const inLib = (n: number, feature: string | null) => ({
			...pull(n, feature),
			repo: 'o/lib',
			url: `https://example.com/lib/pull/${String(n)}`
		});
		const s = shortlist({
			pulls: [inLib(1, '21'), inLib(2, null), inLib(3, null)],
			next: ['20', '21', '22'].map((id) => ({ ...rowOf(id), reason: 'Why.' }))
		});
		writeShortlistFile(root, MADE, s);
		const merged = (feature: string) => ({
			state: 'merged' as const,
			at: NOW.toISOString(),
			feature
		});
		const lib: PullsCache = {
			readAt: NOW.toISOString(),
			open: [
				{ url: inLib(2, null).url, id: 2, checks: 'red' },
				{ url: inLib(3, null).url, id: 3 }
			],
			unsettled: [],
			settled: {
				[inLib(1, '21').url]: merged('21'),
				'https://example.com/lib/pull/9': merged('20'),
				// lib's own issue 22, on a Tracker of its own
				'https://example.com/lib/pull/8': merged('22')
			}
		};
		const last = await readNow(tracker, s);
		const drawn = (cache: PullsCache | null) => {
			const { document } = new Window();
			document.body.innerHTML = String(
				renderPanels(root, readFactory(root), NO_LINKS, last, false, undefined, undefined, {
					repos: [
						{ name: 'o/app', root },
						{ name: 'o/lib', root: join(root, 'lib') }
					],
					now: NOW,
					pullsOf: (_root, name) =>
						name === 'o/lib'
							? { known: { reader: 'full', fault: null }, now: NOW, cache }
							: undefined
				})
			);
			return document;
		};
		const read = drawn(lib);
		expect(since(read, 'finished')).toEqual([
			'Merged since',
			'Changed since: Its Pull checks are red.',
			null
		]);
		expect(since(read, 'next')).toEqual(['Merged since', 'Merged since', null]);
		expect(rows(read, 'finished')[0]?.textContent).not.toContain('Ready to merge');
		const unread = drawn(null);
		expect(since(unread, 'finished')).toEqual([UNREAD, UNREAD, UNREAD]);
		expect(text(unread, '[data-shortlist="finished"]')).not.toContain('Ready to merge.');
	});

	it('says what the page could not tell, rather than show an issue as unchanged', async () => {
		const { tracker, rowOf } = await tracked({ id: '1', title: 'Kept' });
		const s = shortlist({
			next: [
				{ ...rowOf('1'), reason: 'Why.' },
				{ ...row('77'), reason: 'Why.' }
			]
		});
		const head = (now: Partial<ShortlistNow>) => text(draw(s, now), '.slhead');
		expect(since(draw(s, { tracker: await readNow(tracker, s) }), 'next')).toEqual([
			null,
			'Not read: The Tracker could not say how it stands now.'
		]);
		expect(head({})).toContain('This page reads no Tracker');
		expect(head({ tracker: { last: null, fault: null } })).toContain(
			'The Tracker has not been read since'
		);
		const early = await readNow(tracker, s, new Date(MADE.getTime() - 1));
		expect(
			head({ tracker: { ...early, fault: { at: NOW.toISOString(), why: 'down' } } })
		).toContain('The Tracker could not be read since');
		const plain = new FakeTracker('ann').add({ id: '1', title: 'Kept' });
		expect(head({ tracker: await readNow(plain, s) })).toContain(
			'This Tracker does not say when an issue last changed'
		);
	});
});

// happy-dom lays nothing out, so these hold the markup the tab draws and the rules it is drawn by: the tab of `npm run ui:dev -- shortlist`, which has a row in each state
describe('reading the tab at 1280 and 390 pixels wide, by keyboard, and in light and dark', () => {
	const whole = async (can = true) => {
		const tracker = new FakeTracker('ann', () => NOW)
			.add({ id: '302', title: 'Fix a typo', assignees: ['ann'], signals: ['ready'] })
			.add({ id: '281', title: 'Audit log', assignees: ['ann'], signals: ['go'] })
			.answerMany();
		const s = await mockShortlist(tracker, (minutes) =>
			new Date(NOW.getTime() - minutes * 60_000).toISOString()
		);
		return draw(s, {
			tracker: await readNow(tracker, s),
			closing: { can: can || 'This Tracker cannot close an issue.', presses: noClosePresses() }
		});
	};
	// each rule of the tab's own sheet, by its selector
	const RULES = readFileSync(new URL('./styles/shortlist.css', import.meta.url), 'utf8')
		.replace(/\/\*[\s\S]*?\*\//g, '')
		.split('\n')
		.flatMap((line) => {
			const [, selector, body] = /^(.*?) \{ (.*) \}$/.exec(line) ?? [];
			return selector === undefined || body === undefined ? [] : [{ selector, body }];
		});
	const bodyOf = (selector: string) => {
		const found = RULES.find((r) => r.selector === selector);
		if (found === undefined) throw new Error(`no rule ${selector}`);
		return found.body;
	};
	const TOUCH = STYLE.split('@media (pointer: coarse) {')[1]?.split('\n}')[0] ?? '';

	it('fits 390 pixels with no sideways scroll: nothing is given a width, rows wrap and long words break', () => {
		expect(RULES.length).toBeGreaterThan(40);
		for (const { selector, body } of RULES) {
			// marks and ranks alone have a size of their own, and only a chip's two words stay on one line
			for (const [, size] of body.matchAll(
				/(?<![-\w])(?:min-)?width: (\d+(?:\.\d+)?(?:px|rem|ch))/g
			))
				expect(['8px', '20px', '4px'], selector).toContain(size);
			if (body.includes('white-space: nowrap'))
				expect(selector).toBe('.shortlist :is(.slstranger, .slsince) b');
		}
		for (const row of ['.slmade', 'h3', '.slfacts', '.slform .act-row'])
			expect(bodyOf(`.shortlist ${row}`), row).toContain('flex-wrap: wrap');
		expect(bodyOf('.shortlist .slbody')).toContain('min-width: 0; overflow-wrap: anywhere;');
		for (const text of ['.slmade li', '.slsummary', '.slede', '.sldropped ul'])
			expect(bodyOf(`.shortlist ${text}`), text).toContain('overflow-wrap: anywhere');
		expect(bodyOf('.shortlist .slform textarea')).toContain('width: 100%');
	});

	it('gives a finger 44 pixels on the title’s link, the fold and the link that closes elsewhere, by rules that match what is drawn', async () => {
		// a row has the form or, where the page cannot close it, the link
		const docs = [await whole(), await whole(false)];
		const rules = TOUCH.split('\n').filter((l) => l.trimStart().startsWith('.shortlist'));
		expect(rules).toHaveLength(4);
		for (const rule of rules) {
			const selector = rule.trim().split(' {')[0] ?? '';
			expect(
				docs.some((d) => d.querySelector(selector) !== null),
				selector
			).toBe(true);
		}
		expect(TOUCH).toContain('.shortlist .slrow h4 a.ext { display: inline-block;');
	});

	it('keeps a line readable at 1280 pixels: one column of 60rem, no text over 75 characters', () => {
		expect(bodyOf('.shortlist')).toContain('max-width: 60rem');
		for (const [text, most] of [
			['.slsummary', '58ch'],
			['.slede', '75ch'],
			['.slbody > p', '75ch'],
			['.slform', '75ch'],
			['.slbody > .fresult', '75ch'],
			['.sldropped ul', '75ch']
		] as const)
			expect(bodyOf(`.shortlist ${text}`), text).toContain(`max-width: ${most}`);
	});

	it('is worked by Tab alone: each control is a native one with a name, in the order it is read, with a ring', async () => {
		const doc = await whole();
		const controls = [...doc.querySelectorAll('.shortlist :is(a, button, textarea, summary)')];
		for (const c of controls) {
			const label = doc.querySelector(`label[for="${c.id}"]`)?.textContent;
			const name = c.getAttribute('aria-label') ?? (label || c.textContent);
			expect(name.trim(), c.outerHTML).not.toBe('');
			expect(c.hasAttribute('tabindex'), c.outerHTML).toBe(false);
			if (c.tagName === 'A') expect(c.getAttribute('href')).toMatch(/^https:/);
		}
		// nothing else takes a press, and what is made focusable by hand is for the script to move to
		for (const n of doc.querySelectorAll('.shortlist [tabindex]'))
			expect(n.getAttribute('tabindex')).toBe('-1');
		// a row to close: its title, Close, then the form Close opens
		const row = doc.querySelector('.slrow:has(form)');
		expect(
			[...(row?.querySelectorAll('a, button, textarea') ?? [])].map((c) =>
				c.tagName === 'TEXTAREA' ? 'the comment' : c.textContent
			)
		).toEqual([
			expect.stringContaining('#702'),
			'Close',
			'the comment',
			'Comment and close as done',
			'Leave it open'
		]);
		expect(bodyOf('.shortlist :is(.slform, .slclose button)[hidden]')).toBe('display: none;');
		const ring = 'outline: 2px solid var(--accent)';
		expect(STYLE).toContain(`a:focus-visible, button:focus-visible { ${ring};`);
		for (const c of ['.slform textarea', '.sldropped > summary'])
			expect(bodyOf(`.shortlist ${c}:focus-visible`), c).toContain(ring);
		// the one link with no ring of its own draws it round its row
		expect(RULES.filter((r) => r.body.includes('outline: none')).map((r) => r.selector)).toEqual([
			'.shortlist .slopen:focus-visible'
		]);
		expect(bodyOf('.shortlist .slopen:focus-visible::after')).toContain(ring);
	});

	it('takes every colour from a token, and each meets WCAG AA in light and in dark, by the machine’s scheme or a held one', () => {
		for (const { selector, body } of RULES)
			expect(body, selector).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
		const inks = RULES.flatMap((r) => /(?<![-\w])color: ([^;]+);/.exec(r.body)?.[1] ?? []);
		expect([...new Set(inks)].sort()).toEqual([
			'inherit',
			'var(--bg)',
			'var(--ink)',
			'var(--muted)'
		]);
		const grounds = RULES.flatMap((r) => /(?<![-\w])background: ([^;]+);/.exec(r.body)?.[1] ?? []);
		expect([...new Set(grounds)].sort()).toEqual([
			'var(--ask)',
			'var(--bg)',
			'var(--ink)',
			'var(--muted)',
			'var(--surface-2)'
		]);
		for (const head of [
			':root { color-scheme: light;',
			':root { color-scheme: dark;',
			':root[data-theme="light"] { color-scheme: light;',
			':root[data-theme="dark"] { color-scheme: dark;'
		]) {
			const line = STYLE.split('\n').find((l) => l.startsWith(head)) ?? '';
			const token = (name: string, alpha = 1): Rgba => {
				const hex = new RegExp(`--${name}: #([0-9a-f]{6});`).exec(line)?.[1];
				if (hex === undefined) throw new Error(`no --${name} in ${head}`);
				const [r = 0, g = 0, b = 0] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
				return [r, g, b, alpha];
			};
			const least = (what: string, ink: Rgba, ground: Rgba, want: number) =>
				expect(ratio(ink, ground), `${what}, ${head}`).toBeGreaterThanOrEqual(want);
			// a row at rest, and a finished one under the pointer
			for (const ground of ['bg', 'surface-2'])
				for (const ink of ['ink', 'muted'])
					least(`${ink} on ${ground}`, token(ink), token(ground), 4.5);
			// a rank's disc, and that of a row that is over
			for (const disc of ['ink', 'muted']) least(`rank on ${disc}`, token('bg'), token(disc), 4.5);
			least('Give the Go', token('accent'), token('bg'), 4.5);
			least('why a press failed', token('fault'), token('bg'), 4.5);
			// the second press, on the wash the armed button takes
			const wash = Number(/--wash: (\d+)%;/.exec(line)?.[1]) / 100;
			least('the armed press', token('fault'), over(token('fault', wash), token('bg')), 4.5);
			// what is no text: the focus ring and the unreadable file's diamond
			for (const mark of ['accent', 'ask']) least(mark, token(mark), token('bg'), 3);
		}
	});
});

describe('the issues a run would build', () => {
	it('are the ranked ones the last read found nothing lacking of, and none before a read', async () => {
		expect([...buildableIssues(undefined)]).toEqual([]);
		expect([...buildableIssues({ last: null, fault: null })]).toEqual([]);
		const { tracker, rowOf } = await tracked(
			{ id: '1', title: 'Ready', assignees: ['ann'] },
			{ id: '2', title: 'Nobody' },
			{ id: '3', title: 'Working', assignees: ['ann'], signals: ['working'] },
			{ id: '4', title: 'Has the Go', assignees: ['ann'], signals: ['go'] },
			{ id: '5', title: 'To close', assignees: ['ann'] }
		);
		const s = shortlist({
			next: ['1', '2', '3', '4'].map((id) => ({ ...rowOf(id), reason: 'Why.' })),
			close: [{ ...rowOf('5'), as: 'done', why: 'Built.' }]
		});
		expect([...buildableIssues(await readNow(tracker, s))]).toEqual(['1']);
	});
});

describe('the issues the page asks the Tracker about', () => {
	it('are the ranked ones, those to close and the finished pull requests’ Features; none with no Shortlist', () => {
		expect(shortlistAsk({ kind: 'none' })).toBeUndefined();
		const s = shortlist({
			pulls: [pull(1, '10'), pull(2, null), pull(3, '12', { kind: 'building', why: 'x' })],
			next: [{ ...row('30'), reason: 'Why.' }],
			close: [{ ...row('40'), as: 'done', why: 'Built.' }]
		});
		expect(shortlistAsk({ kind: 'read', name: 'n', plan: s })).toEqual({
			next: ['30'],
			others: ['40', '10']
		});
	});
});
