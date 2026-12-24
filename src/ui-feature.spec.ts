import { runInNewContext } from 'node:vm';
import { HTMLElement, Window } from 'happy-dom';
import { describe, expect, it, vi } from 'vitest';
import { browserScript, MORPH_SCRIPT } from './browser-script.js';
import { checkFeatureTickets } from './doctor-feature.js';
import { Idiomorph, STAND_IN_DOM } from './fakes/browser.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { FakeTracker } from './fakes/tracker.js';
import { DEFAULT_SIGNAL_NAMES, type Signal } from './signals.js';
import type { LatestBuild } from './builds.js';
import type { HandBackStep } from './cause.js';
import { html } from './html.js';
import type { HandedReview, OpenIssue } from './status-shape.js';
import {
	FEATURE_SCRIPT,
	featureAnswer,
	featurePanel,
	goWaitsFor,
	stepName,
	stepsLineHtml,
	FEATURE_DIALOG
} from './ui-feature.js';
import { noteStepsOf } from './step-ticks.js';
import { partsOf, standingLine } from './ui-logbook-map.js';
import { NO_LINKS, type Links } from './ui-links.js';
import type { SentReply } from './ui-reply.js';
import { detailFrom, readFeature } from './ui-tracker.js';
import { branchFor } from './worktree.js';

// An element the happy-dom page holds, as one a spec can click and focus; anything else, nothing included, fails the spec where it was looked for.
function element(found: unknown): HTMLElement {
	if (found instanceof HTMLElement) return found;
	throw new Error(`no HTML element: ${String(found)}`);
}

const links: Links = {
	...NO_LINKS,
	tracker: 'GitHub',
	issue: (id) => `https://github.com/o/app/issues/${id}`,
	signals: { ...DEFAULT_SIGNAL_NAMES, ready: 'agent-ready' }
};

const criteria = (text: string) => `Do it.\n\n### Acceptance criteria\n\n- [ ] ${text}`;

// #1 has four Tickets in its own order 2, 3, 4, 5: #2 waits for #4, #3 is closed, #5 waits for #99 of another Feature
const fakeTracker = () =>
	new FakeTracker('ann')
		.add({ id: '99', title: 'Elsewhere' })
		.add({
			id: '2',
			title: 'Share links',
			blockedBy: ['4'],
			signals: ['ready'],
			body: criteria('a link opens it')
		})
		.add({ id: '3', title: 'Model', open: false, body: criteria('it saves') })
		.add({ id: '4', title: 'Views list', signals: ['ready', 'needsInfo'], body: 'No criteria.' })
		.add({ id: '5', title: 'Export', blockedBy: ['99'], body: criteria('a CSV comes out') })
		.add({
			id: '1',
			title: 'Saved <views>',
			assignees: ['ann'],
			signals: ['go'],
			children: ['2', '3', '4', '5'],
			body: '## Problem\n\nA person sets the same filters **every day**.\n\n- one\n- two'
		})
		.add({ id: '7', title: 'Fix the typo', assignees: ['ann'], body: criteria('gone') });

// the parts of a panel: its spec, then each Ticket's item in the order shown
const spec = (html: string) =>
	html.split('<details class="fold spec"')[1]?.split('<details class="fold tickets"')[0];
const items = (html: string) =>
	(html.split('<details class="fold tickets"')[1] ?? '')
		.split(/<li class="(?=open|closed)/)
		.slice(1);

describe('the Feature detail panel', () => {
	it('lists the Tickets in Build order, each open or closed, with its Signals and what blocks it', async () => {
		const tracker = fakeTracker();
		const before = structuredClone([...tracker.items.values()]);
		const detail = await readFeature(tracker, '1', []);
		// #3 has no blocker, #4 then frees #2, and #5 waits on a Feature of another's, so it comes last
		expect(detail.tickets.map((t) => t.id)).toEqual(['3', '4', '2', '5']);
		const html = featurePanel(detail, links);
		const [model, views, share, exportTicket] = items(html);
		expect(model).toMatch(/^closed/);
		// the marks the Board's card draws: a closed Ticket is built, an open one waits its turn
		expect(model).toMatch(/^closed"><i class="egg built"><\/i>/);
		expect(views).toMatch(/^open"><i class="egg notStarted"><\/i>/);
		expect(model).toContain('Model');
		expect(model).toContain('no Signals');
		expect(views).toMatch(/^open/);
		// in the repo's own Signal names
		expect(views).toContain('<code>agent-ready</code> <code>needs-info</code>');
		expect(share).toContain('blocked by');
		expect(share).toContain('href="https://github.com/o/app/issues/4"');
		expect(share).toContain('<small>open</small>');
		expect(exportTicket).toContain('<small>open, of another Feature</small>');
		// read-only: nothing on the Tracker changed
		expect([...tracker.items.values()]).toEqual(before);
	});

	it('shows the spec as Markdown first, and a title as text', async () => {
		const html = featurePanel(await readFeature(fakeTracker(), '1', []), links);
		expect(html.indexOf('class="fold spec"')).toBeLessThan(html.indexOf('class="fold tickets"'));
		expect(spec(html)).toContain('<h4>Problem</h4>');
		expect(spec(html)).toContain('<strong>every day</strong>');
		expect(spec(html)).toContain('<ul><li>one</li><li>two</li></ul>');
		expect(html).toContain('Saved &#60;views&#62;');
		expect(html).toContain('Open #1 on GitHub');
		// the link takes the Tracker's icon and hue, as the sidebar's entry does
		expect(html).toMatch(
			/<a class="act ext" href="[^"]*" [^>]*data-place="tracker">Open #1 on GitHub<\/a>/
		);
	});

	it("folds each Ticket's acceptance criteria until the person opens them", async () => {
		const html = featurePanel(await readFeature(fakeTracker(), '1', []), links);
		const [model, views] = items(html);
		expect(model).toContain('<details class="criteria"><summary>Acceptance criteria</summary>');
		expect(model).toContain('<input type="checkbox" disabled> it saves');
		// a <details> left without `open` is folded
		expect(html).not.toMatch(/<details[^>]* open/);
		// only what is under the heading
		expect(model).not.toContain('Do it.');
		expect(views).toContain('no Acceptance criteria');
	});

	it("shows a lone issue's body as both its spec and its one Ticket", async () => {
		const html = featurePanel(await readFeature(fakeTracker(), '7', []), links);
		expect(html).toContain('Lone issue');
		expect(spec(html)).toContain('Do it.');
		expect(spec(html)).toContain('gone');
		const tickets = items(html);
		expect(tickets).toHaveLength(1);
		expect(tickets[0]).toContain('Fix the typo');
		expect(tickets[0]).toContain('<input type="checkbox" disabled> gone');
	});

	describe('the Ticket contract check', () => {
		// a panel's text for one item: tags gone, the faults of a list as one run of words
		const plain = (html: string) =>
			html
				.replace(/<\/li>/g, ' ')
				.replace(/<[^>]+>/g, '')
				.replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)))
				.replace(/\s+/g, ' ')
				.trim();

		it('says "would build" for a Ticket that meets the contract and what the others lack, and tallies them in the header', async () => {
			const html = featurePanel(await readFeature(fakeTracker(), '1', []), links);
			// Build order: #3 closed, #4, #2, #5
			const [model, views, share, exportTicket] = items(html);
			// a closed Ticket is not checked, as `nightjar doctor` skips it
			expect(model).not.toContain('would');
			expect(share).toContain('<p class="verdict ok">would build</p>');
			expect(views).toContain('would not build');
			expect(plain(views ?? '')).toContain('It has no "Acceptance criteria" heading');
			expect(exportTicket).toContain('would not build');
			expect(plain(exportTicket ?? '')).toContain('It does not carry the ready Signal');
			expect(plain(exportTicket ?? '')).toContain('It is blocked by #99, which is open');
			// 1 of the 3 open Tickets holds
			expect(html).toContain('1 of 3 open Tickets meet the Ticket contract');
			expect(html.indexOf('1 of 3')).toBeLessThan(html.indexOf('class="fold tickets"'));
			// the two at fault are named over the folds, each with what it lacks, and the one that holds is not
			const over = plain(html.split('<details class="fold spec"')[0] ?? '');
			expect(over).toContain('It has no "Acceptance criteria" heading');
			expect(over).toContain('It does not carry the ready Signal');
			expect(
				html
					.split('class="atfault"')[1]
					?.split('<details')[0]
					?.match(/<li><p><b>/g)
			).toHaveLength(2);
		});

		it('names a Model or Effort line with no value, and what is wrong with the Feature as a whole', async () => {
			const tracker = new FakeTracker('ann')
				.add({
					id: '2',
					title: 'One',
					signals: ['ready'],
					blockedBy: ['3'],
					body: `${criteria('a')}\n\n**Model:**\n**Effort:** \n`
				})
				.add({ id: '3', title: 'Two', signals: ['ready'], blockedBy: ['2'], body: criteria('b') })
				.add({
					id: '1',
					title: 'Looped',
					assignees: ['ann'],
					children: ['2', '3'],
					body: '**Workflow:** review'
				});
			const html = featurePanel(await readFeature(tracker, '1', ['audit']), links);
			const [one, two] = items(html);
			expect(plain(one ?? '')).toContain('Its Model: line has no value');
			expect(plain(one ?? '')).toContain('Its Effort: line has no value');
			expect(two).toContain('would build');
			expect(html).toContain('1 of 2 open Tickets meet the Ticket contract');
			// the Feature's own faults are in the header, before the Tickets
			const header = html.split('class="fold tickets"')[0] ?? '';
			expect(plain(header)).toContain('The Tickets #2, #3 block each other in a loop');
			expect(plain(header)).toContain(
				'Its Workflow: line names review, which factory.json does not have'
			);
			expect(plain(header)).toContain('The Workflows known: audit');
		});

		it('agrees with `nightjar doctor` on every Ticket of the same Feature', async () => {
			const tracker = new FakeTracker('ann')
				.add({ id: '99', title: 'Elsewhere' })
				.add({ id: '2', title: 'Holds', signals: ['ready'], body: criteria('a') })
				.add({ id: '3', title: 'Closed', open: false, body: 'no criteria' })
				.add({ id: '4', title: 'Bare', signals: ['ready'], body: 'No criteria.' })
				.add({ id: '5', title: 'Late', blockedBy: ['99'], body: criteria('b') })
				.add({
					id: '6',
					title: 'Empty',
					signals: ['ready'],
					body: `${criteria('c')}\n**Effort:**\n`
				})
				.add({ id: '1', title: 'Mixed', assignees: ['ann'], children: ['2', '3', '4', '5', '6'] });
			const lines: string[] = [];
			const failing = await checkFeatureTickets(tracker, '1', [], (line) => lines.push(line));
			const html = featurePanel(await readFeature(tracker, '1', []), links);
			expect(failing).toBeGreaterThan(0);
			const byId = new Map(
				(html.split('<details class="fold tickets"')[1] ?? '')
					.split(/<li class="(?=open|closed)/)
					.slice(1)
					.map((item) => [/<b><a[^>]*>#(\d+)/.exec(item)?.[1] ?? '', plain(item)] as const)
			);
			const tickets = lines.filter((l) => /^#\d+: /.test(l));
			// the four open Tickets; the closed one is not checked
			expect(tickets).toHaveLength(4);
			for (const line of tickets) {
				const [ref, said] = line.split(/: (.*)/s);
				const shown = byId.get((ref ?? '').slice(1)) ?? '';
				if (said === 'ok') expect(shown).toContain('would build');
				else expect(shown).toContain((said ?? '').replace(/\*\*/g, ''));
			}
			// and the same number holds
			const meeting = tickets.filter((l) => l.endsWith(': ok')).length;
			expect(html).toContain(`${String(meeting)} of ${String(tickets.length)} open Tickets meet`);
		});

		it('checks a lone issue as its own Ticket', async () => {
			const tracker = fakeTracker().add({
				id: '8',
				title: 'Vague',
				assignees: ['ann'],
				body: 'Do it.'
			});
			const good = featurePanel(await readFeature(tracker, '7', []), links);
			expect(items(good)[0]).toContain('would build');
			expect(good).toContain('1 of 1 open Ticket meets the Ticket contract');
			const bad = featurePanel(await readFeature(tracker, '8', []), links);
			expect(items(bad)[0]).toContain('would not build');
			expect(plain(items(bad)[0] ?? '')).toContain('It has no "Acceptance criteria" heading');
			expect(bad).toContain('0 of 1 open Ticket meets the Ticket contract');
			const lines: string[] = [];
			await checkFeatureTickets(tracker, '8', [], (line) => lines.push(line));
			expect(lines).toHaveLength(1);
			expect(lines[0]).toMatch(/^#8: It has no "Acceptance criteria"/);
		});

		it('says so when a Feature has no open Ticket to check', async () => {
			const tracker = new FakeTracker('ann')
				.add({ id: '2', title: 'Done', open: false, body: criteria('a') })
				.add({ id: '1', title: 'Finished', assignees: ['ann'], children: ['2'] });
			const html = featurePanel(await readFeature(tracker, '1', []), links);
			expect(html).toContain('no open Ticket to check against the Ticket contract');
			expect(plain(html)).toContain('It has no open Ticket, so a build has nothing to do.');
		});
	});

	describe('the Blocking Feature of a waiting Ticket', () => {
		// Feature #1, whose Ticket #2 waits on #11, a Ticket of Feature #10 that carries `signals`
		const world = (signals: readonly Signal[] = []) => ({
			tracker: new FakeTracker('ann')
				.add({ id: '11', title: 'Their Ticket' })
				.add({ id: '10', title: 'Other Feature', signals, children: ['11'] })
				.add({ id: '2', title: 'Ours', signals: ['ready'], blockedBy: ['11'], body: criteria('a') })
				.add({ id: '1', title: 'Our Feature', assignees: ['ann'], children: ['2'] }),
			host: new FakeCodeHost()
		});
		const draft = (host: FakeCodeHost) =>
			host.createDraft({
				title: 'Other Feature',
				head: branchFor('10', 'Other Feature'),
				base: 'main',
				body: 'Built.'
			});
		// the waiting Ticket's item of the panel, as text
		const panelOf = async (tracker: FakeTracker, host?: FakeCodeHost) => {
			const html = featurePanel(
				await readFeature(
					tracker,
					'1',
					[],
					host === undefined ? undefined : { tracker, codeHost: host }
				),
				links
			);
			const [item = ''] = items(html);
			return { html, item, line: /<p class="blockers wait">.*?<\/p>/.exec(item)?.[0] ?? '' };
		};
		const text = (markup: string) =>
			markup
				.replace(/<[^>]+>/g, '')
				.replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)))
				.replace(/\s+/g, ' ')
				.trim();

		it('names the blocking Ticket, its Feature, where it stands and the pull request, linked', async () => {
			const { tracker, host } = world(['go']);
			const pull = await draft(host);
			const { line, item } = await panelOf(tracker, host);
			expect(text(line)).toBe(
				`Waits on #11, a Ticket of Feature #10 · draft open · #${String(pull.id)}`
			);
			expect(line).toContain(`<a class="ext" href="${pull.url}"`);
			expect(line).toContain('href="https://github.com/o/app/issues/10"');
			expect(line).toContain('href="https://github.com/o/app/issues/11"');
			// in place of the blockers line, which would say the same of #11
			expect(item).not.toContain('<p class="blockers">');
		});

		it('says each of the six states in words', async () => {
			const said = async (
				signals: readonly Signal[],
				then?: (host: FakeCodeHost) => Promise<void>
			) => {
				const { tracker, host } = world(signals);
				await then?.(host);
				return text((await panelOf(tracker, host)).line);
			};
			expect(await said([])).toBe('Waits on #11, a Ticket of Feature #10 · no Go yet');
			expect(await said(['go'])).toBe('Waits on #11, a Ticket of Feature #10 · queued');
			expect(
				await said(['go'], async (host) => {
					await draft(host);
				})
			).toMatch(/^Waits on #11, a Ticket of Feature #10 · draft open · #\d+$/);
			expect(await said(['needsInfo'])).toBe(
				'Waits on #11, a Ticket of Feature #10 · waits on a person'
			);
			expect(await said(['human'])).toBe(
				'Waits on #11, a Ticket of Feature #10 · waits on a person'
			);
			expect(await said([], async (host) => host.merge(await draft(host)))).toBe(
				'Waits on #11, a Ticket of Feature #10 · merged but #11 still open'
			);
			// a Ticket with no parent has no Feature
			const lone = new FakeTracker('ann')
				.add({ id: '11', title: 'Nobody’s Ticket' })
				.add({ id: '2', title: 'Ours', signals: ['ready'], blockedBy: ['11'], body: criteria('a') })
				.add({ id: '1', title: 'Our Feature', assignees: ['ann'], children: ['2'] });
			expect(text((await panelOf(lone, new FakeCodeHost())).line)).toBe(
				'Waits on #11 · #11 has no Feature'
			);
		});

		it('names a Feature that blocks a Ticket directly as that Feature', async () => {
			const tracker = new FakeTracker('ann')
				.add({ id: '12', title: 'Their Ticket' })
				.add({ id: '10', title: 'Other Feature', signals: ['go'], children: ['12'] })
				.add({ id: '2', title: 'Ours', signals: ['ready'], blockedBy: ['10'], body: criteria('a') })
				.add({ id: '1', title: 'Our Feature', assignees: ['ann'], children: ['2'] });
			expect(text((await panelOf(tracker, new FakeCodeHost())).line)).toBe(
				'Waits on Feature #10 · queued'
			);
		});

		it('names the Blocking Feature in the Ticket contract tally’s fault too', async () => {
			const { tracker, host } = world(['go']);
			const pull = await draft(host);
			const { item } = await panelOf(tracker, host);
			expect(text(item)).toContain(
				`It waits on #11, a Ticket of Feature #10, whose pull request is #${String(pull.id)}`
			);
			expect(text(item)).toContain(`Next step: merge #${String(pull.id)}, then give the Go again.`);
		});

		it('is read through the page’s Tracker and Code host when the panel opens', async () => {
			const { tracker, host } = world(['go']);
			await draft(host);
			const answer = await featureAnswer(
				new URLSearchParams({ id: '1' }),
				detailFrom(() =>
					Promise.resolve({
						tracker,
						hosts: { tracker, codeHost: host },
						person: 'ann',
						workflows: []
					})
				),
				links
			);
			expect(answer.status).toBe(200);
			expect(answer.body).toContain('class="blockers wait"');
			expect(text(answer.body)).toContain('Waits on #11, a Ticket of Feature #10 · draft open');
		});

		it('reads as before with a Tracker without featureOf, or with no Code host', async () => {
			const { tracker, host } = world(['go']);
			const before = (await panelOf(tracker)).html;
			expect(before).toContain('<p class="blockers">blocked by');
			expect(before).toContain('<small>open, of another Feature</small>');
			expect(before).not.toContain('class="blockers wait"');
			// a Tracker module of an older kind, which cannot say a Ticket's Feature
			const older = {
				feature: tracker.feature,
				tickets: tracker.tickets,
				reference: tracker.reference,
				standing: tracker.standing
			};
			const noOwner = featurePanel(
				await readFeature(older, '1', [], { tracker: older, codeHost: host }),
				links
			);
			expect(noOwner).toBe(before);
			expect(text(noOwner)).toContain('It is blocked by #11, which is open');
		});
	});

	it('keeps raw HTML, scripts and event handlers in a body off the page', async () => {
		const hostile = [
			'# Plan <script>alert(1)</script>',
			'<img src=x onerror="alert(2)"> <a href="javascript:alert(3)" onclick="alert(4)">here</a>',
			'<<b>script>alert(5)<</b>/script> <div onmouseover="alert(6)">hover</div>',
			'<img alt=">" onerror=alert(7)> [click](javascript:alert(8)) <!-- <script>alert(9)</script> -->',
			'<svg><script>alert(10)</script></svg> <iframe src="https://evil.example"></iframe>',
			'',
			'### Acceptance criteria',
			'',
			'- [x] <style>body{display:none}</style>shown <b onclick="alert(11)">bold</b>'
		].join('\n');
		const tracker = fakeTracker()
			.add({ id: '20', title: 'Ticket <b>bold</b>', body: hostile })
			.add({ id: '21', title: 'Bad', assignees: ['ann'], children: ['20'], body: hostile });
		const html = featurePanel(await readFeature(tracker, '21', []), links);
		for (const bad of [
			'<script',
			'<img',
			'<svg',
			'<iframe',
			'<style',
			'onerror',
			'onclick',
			'onmouseover',
			'javascript:',
			'alert('
		])
			expect(html, bad).not.toContain(bad);
		// the panel's own wrapper is the only div
		expect(html).not.toMatch(/<div(?! class="md">)/);
		// what the Markdown says still shows, as text
		expect(spec(html)).toContain('<h3>Plan</h3>');
		expect(spec(html)).toContain('here');
		expect(spec(html)).toContain('click');
		expect(items(html)[0]).toContain('<input type="checkbox" disabled checked> shown bold');
		// a title is text, never markup
		expect(items(html)[0]).toContain('Ticket &#60;b&#62;bold&#60;/b&#62;');
	});

	it("ends the panel with the Feature's Logbook section, also when the Tracker cannot be read", async () => {
		const read = detailFrom(() =>
			Promise.resolve({ tracker: fakeTracker(), person: 'ann', workflows: [] })
		);
		const logbook = (id: string) => `<section class="logbook">Logbook of ${id}</section>`;
		const ok = await featureAnswer(new URLSearchParams('id=1'), read, links, logbook);
		// after the Tickets, with the way to the Tracker alone under it
		expect(ok.body.indexOf('Logbook of 1')).toBeGreaterThan(
			ok.body.indexOf('class="fold tickets"')
		);
		expect(ok.body.split('Logbook of 1</section>')[1]).toMatch(
			/^<p[^>]*><a class="act ext"[^]*<\/p>$/
		);
		const missing = await featureAnswer(new URLSearchParams('id=404'), read, links, logbook);
		expect(missing.status).toBe(502);
		expect(missing.body.endsWith('<section class="logbook">Logbook of 404</section>')).toBe(true);
		// with no section given, the panel is as it was
		expect((await featureAnswer(new URLSearchParams('id=1'), read, links)).body).not.toContain(
			'logbook'
		);
	});

	it('answers a GET with the panel, an error with a link to the Feature on a failed read, and nothing without an id', async () => {
		const tracker = fakeTracker();
		const read = detailFrom(() => Promise.resolve({ tracker, person: 'ann', workflows: [] }));
		const ok = await featureAnswer(new URLSearchParams('id=1'), read, links);
		expect(ok.status).toBe(200);
		expect(ok.body).toMatch(/<h3>Tickets<\/h3> <small>4, in Build order<\/small>/);
		const missing = await featureAnswer(new URLSearchParams('id=404'), read, links);
		expect(missing.status).toBe(502);
		expect(missing.body).toContain(
			'could not read #404 from the Tracker: the fake Tracker has no item #404'
		);
		expect(missing.body).toContain('href="https://github.com/o/app/issues/404"');
		const down = await featureAnswer(
			new URLSearchParams('id=1'),
			() => Promise.reject(new Error('gh: Bad <Gateway>')),
			links
		);
		expect(down.body).toContain('gh: Bad &#60;Gateway&#62;');
		expect(down.body).toContain('Open #1 on GitHub');
		const asked = async (query: string) =>
			(await featureAnswer(new URLSearchParams(query), read, links)).status;
		expect(await asked('')).toBe(400);
		expect(await asked(`id=${'x'.repeat(300)}`)).toBe(400);
	});
});

describe('the panel script', () => {
	// a stand-in page: one Feature title on the Board, the dialog, and a fetch that answers `answer`
	// `drawers`: what the page holds for each Feature's drawer, as [id, markup]; `read`: whether the title carries `data-read`
	const page = (
		answer: () => Promise<string>,
		drawers: ReadonlyArray<readonly [string, string]> = [],
		read = true
	) => {
		const on: Record<string, ((e: unknown) => void)[]> = {};
		const listen = (name: string) => (type: string, f: (e: unknown) => void) => {
			(on[`${name}:${type}`] ??= []).push(f);
		};
		const content = { innerHTML: '', textContent: '', appendChild: vi.fn() };
		const top = {
			innerHTML: '',
			contains: () => false,
			querySelector: () => null,
			querySelectorAll: () => []
		};
		const held = drawers.map(([id, innerHTML]) => ({ dataset: { drawer: id }, innerHTML }));
		const link = { getAttribute: () => 'https://github.com/o/app/issues/1' };
		const row = { querySelector: () => link };
		const title = {
			dataset: read ? { feature: '1', read: '' } : { feature: '1' },
			offsetParent: {},
			focus: vi.fn(),
			closest: (sel: string) => (sel.includes('data-feature') ? title : row)
		};
		const dialog = {
			dataset: {},
			open: false,
			showModal: vi.fn(() => {
				dialog.open = true;
			}),
			close: () => {
				dialog.open = false;
				for (const f of on['dialog:close'] ?? []) f({});
			},
			addEventListener: listen('dialog'),
			querySelector: (sel: string) =>
				sel === '[data-close]' ? { addEventListener: listen('close-button') } : null
		};
		const fetch = vi.fn(() => Promise.resolve({ text: answer }));
		const byId: Record<string, unknown> = {
			feature: dialog,
			'feature-body': content,
			'feature-top': top,
			panels: { dataset: {}, addEventListener: listen('panels') },
			top: { addEventListener: listen('top') }
		};
		// the timers the script set, run when a test says the time has passed
		const timers: (() => void)[] = [];
		const later = () => {
			for (const f of timers.splice(0)) f();
		};
		// one context for the three scripts, with the DOM's classes the drawer's checks name
		// the browser's history, one entry on: `entries` is what each holds, `at` the one shown
		const entries: unknown[] = [null];
		let at = 0;
		const go = (by: number) => {
			at += by;
			for (const f of on['window:popstate'] ?? []) f({ state: entries[at] });
		};
		const history = {
			get state() {
				return entries[at];
			},
			pushState: (state: unknown) => {
				at += 1;
				entries.splice(at, entries.length, state);
			},
			replaceState: (state: unknown) => {
				entries[at] = state;
			},
			back: () => go(-1)
		};
		const context: Record<string, unknown> = {
			...STAND_IN_DOM,
			history,
			addEventListener: listen('window'),
			document: {
				getElementById: (id: string) => byId[id],
				querySelectorAll: (sel: string) => (sel === '[data-drawer]' ? held : [title]),
				createElement: () => ({ setAttribute: () => {}, appendChild: () => {} })
			},
			fetch,
			encodeURIComponent,
			Idiomorph,
			setTimeout: (f: () => void) => {
				timers.push(f);
			}
		};
		// the Board runs the morph's script ahead of the drawer's, which swaps the top in with it
		runInNewContext(browserScript('morph').source, context);
		runInNewContext(FEATURE_SCRIPT.source, context);
		const fire = (name: string, type: string, e: unknown = {}) => {
			for (const f of on[`${name}:${type}`] ?? []) f(e);
		};
		// the page's script calls this after each event
		const refresh = () => {
			runInNewContext('refreshDrawer()', context);
		};
		return { fire, title, dialog, content, fetch, top, held, refresh, later, history, entries, go };
	};

	it('keeps the open drawer as an entry of the history: Back closes it, Forward opens it again, and closing it steps back', () => {
		const p = page(() => Promise.resolve('<h2>Saved views</h2>'));
		p.fire('panels', 'click', { target: p.title });
		expect(p.entries).toEqual([null, { drawer: '1' }]);
		p.go(-1);
		expect(p.dialog.open).toBe(false);
		expect(p.history.state).toBe(null);
		p.go(1);
		expect(p.dialog.open).toBe(true);
		expect(p.entries).toHaveLength(2);
		// closed on the page: the entry it added is left, so the next Back leaves the page's own way
		p.dialog.close();
		expect(p.history.state).toBe(null);
		expect(p.dialog.open).toBe(false);
	});

	it('opens the panel from a Feature title, reads it through the GET route, and closes it back to the title', async () => {
		const p = page(() => Promise.resolve('<h2 id="feature-title">Saved views</h2>'));
		// a click, or Enter or Space on the button, which the browser turns into a click
		p.fire('panels', 'click', { target: p.title });
		expect(p.dialog.showModal).toHaveBeenCalled();
		expect(p.fetch).toHaveBeenCalledWith('/feature?id=1', { cache: 'no-store' });
		await vi.waitFor(() => expect(p.content.innerHTML).toContain('Saved views'));
		// the Close button; Escape closes a modal dialog the same way
		p.fire('close-button', 'click');
		expect(p.dialog.open).toBe(false);
		expect(p.title.focus).toHaveBeenCalled();
	});

	it("copies the Feature's drawer content from the page into the top as it opens, and empties it on close", () => {
		const held = [
			['2', '<p>other</p>'],
			['1', '<p class="move">Your move</p>']
		] as const;
		const p = page(() => Promise.resolve('<h2>Saved views</h2>'), held);
		p.fire('panels', 'click', { target: p.title });
		// the drawer of the Feature opened, not another's
		expect(p.top.innerHTML).toBe('<p class="move">Your move</p>');
		p.fire('close-button', 'click');
		// it slides out still showing its Feature, and is emptied once it is gone
		expect(p.top.innerHTML).toBe('<p class="move">Your move</p>');
		p.later();
		expect(p.top.innerHTML).toBe('');
	});

	it('opens a title that carries no data-read without asking the Tracker', () => {
		const p = page(() => Promise.resolve('never'), [['1', '<p>where it is</p>']], false);
		p.fire('panels', 'click', { target: p.title });
		expect(p.dialog.showModal).toHaveBeenCalled();
		expect(p.top.innerHTML).toBe('<p>where it is</p>');
		expect(p.content.innerHTML).toBe('');
		expect(p.fetch).not.toHaveBeenCalled();
	});

	it('draws the open drawer again after an event, and leaves a shut one alone', () => {
		const p = page(() => Promise.resolve(''), [['1', '<p>Ticket 1 of 3</p>']], false);
		// shut: an event copies nothing
		p.refresh();
		expect(p.top.innerHTML).toBe('');
		p.fire('panels', 'click', { target: p.title });
		expect(p.top.innerHTML).toBe('<p>Ticket 1 of 3</p>');
		const [held] = p.held;
		if (held !== undefined) held.innerHTML = '<p>Ticket 2 of 3</p>';
		p.refresh();
		expect(p.top.innerHTML).toBe('<p>Ticket 2 of 3</p>');
	});

	it("opens a Your move row's drawer from a click anywhere on the row but its links and buttons", () => {
		const window = new Window({
			url: 'http://127.0.0.1/',
			settings: { enableJavaScriptEvaluation: true }
		});
		const doc = window.document;
		doc.body.innerHTML = `<main id="panels"><article class="yrow" data-id="1"><p class="who"><button type="button" class="open" data-feature="1">Saved views</button></p><p class="move"><b class="clabel">Stranded</b></p><div class="act"><a class="act" href="#go">Give the Go</a></div></article><div data-drawer="1" hidden><p class="now">Stranded</p></div></main><dialog id="feature"><button type="button" data-close>Close</button><div id="feature-top"></div><div id="feature-body"></div></dialog>`;
		const morph: unknown = window.eval(`${MORPH_SCRIPT.source};Idiomorph`);
		Object.assign(window, { Idiomorph: morph, FEATURE_PATH: '/feature' });
		window.eval(`${browserScript('morph').source};${browserScript('feature').source}`);
		const open = () => doc.getElementById('feature')?.hasAttribute('open');
		// its action is its own: a click on it opens no drawer
		element(doc.querySelector('.act a')).click();
		expect(open()).toBe(false);
		// the Cause's label, beside the title, opens it as the title does
		element(doc.querySelector('.clabel')).click();
		expect(open()).toBe(true);
		expect(doc.getElementById('feature-top')?.textContent).toContain('Stranded');
		window.close();
	});

	it('morphs the open drawer after an event, so the control with focus stays the same element and keeps its focus', () => {
		const drawer = (step: string) =>
			`<p class="now">${step}</p><a class="open" href="/features/1">Logbook</a><button type="button" class="ask">Answer</button>`;
		const window = new Window({
			url: 'http://127.0.0.1/',
			settings: { enableJavaScriptEvaluation: true }
		});
		const doc = window.document;
		doc.body.innerHTML = `<main id="panels"><button type="button" data-feature="1">Saved views</button><div data-drawer="1" hidden>${drawer('Ticket 1 of 3')}</div></main><dialog id="feature"><button type="button" data-close>Close</button><div id="feature-top"></div><div id="feature-body"></div></dialog>`;
		// happy-dom runs each script in a scope of its own, where a browser shares one, so the morph and the drawer run as one script here, with the page's Idiomorph on the window
		const morph: unknown = window.eval(`${MORPH_SCRIPT.source};Idiomorph`);
		Object.assign(window, { Idiomorph: morph, FEATURE_PATH: '/feature' });
		window.eval(`${browserScript('morph').source};${browserScript('feature').source}`);
		element(doc.querySelector('button[data-feature]')).click();
		const top = doc.getElementById('feature-top');
		const answer = element(top?.querySelector('button.ask'));
		answer.focus();
		const held = doc.querySelector('[data-drawer="1"]');
		if (held) held.innerHTML = drawer('Ticket 2 of 3');
		// the drawer's script sets `refreshDrawer` on the window, as page.ts calls it after a swap
		window.eval('refreshDrawer()');
		expect(top?.textContent).toContain('Ticket 2 of 3');
		expect(top?.querySelector('button.ask')).toBe(answer);
		expect(answer.isConnected).toBe(true);
		expect(doc.activeElement).toBe(answer);
		window.close();
	});

	it('names the view the drawer is open over in its links to a Logbook or a Session, and leaves any other link alone', async () => {
		const window = new Window({
			url: 'http://127.0.0.1/',
			settings: { enableJavaScriptEvaluation: true }
		});
		const doc = window.document;
		const links = [
			'<a id="book" href="/features/1">Open its Logbook</a>',
			'<a id="other" href="/features/2?repo=o%2Fother#build-2">Logbook</a>',
			'<a id="session" href="/sessions/s-1">Open this Session</a>',
			'<a id="away" href="https://github.com/o/app/issues/1">Open it</a>'
		].join('');
		doc.body.innerHTML = `<main id="panels" data-view="fleet"><button type="button" data-feature="1" data-read>Saved views</button><div data-drawer="1" hidden>${links}</div></main><dialog id="feature"><button type="button" data-close>Close</button><div id="feature-top"></div><div id="feature-body"></div></dialog>`;
		const fetch = () =>
			Promise.resolve({
				text: () => Promise.resolve('<a id="panel" href="/features/1">Logbook page</a>')
			});
		const morph: unknown = window.eval(`${MORPH_SCRIPT.source};Idiomorph`);
		Object.assign(window, { Idiomorph: morph, FEATURE_PATH: '/feature', fetch });
		window.eval(`${browserScript('morph').source};${browserScript('feature').source}`);
		element(doc.querySelector('button[data-feature]')).click();
		// the drawer's copy in the dialog; the page's own copy has the same ids
		const href = (id: string) => doc.querySelector(`#feature #${id}`)?.getAttribute('href');
		expect(href('book')).toBe('/features/1?from=fleet');
		expect(href('other')).toBe('/features/2?repo=o%2Fother&from=fleet#build-2');
		expect(href('session')).toBe('/sessions/s-1?from=fleet');
		expect(href('away')).toBe('https://github.com/o/app/issues/1');
		// the Tracker's answer in the panel, which holds a link to the Logbook page too
		await vi.waitFor(() => expect(href('panel')).toBe('/features/1?from=fleet'));
		// the page's own copy of the drawer is left as the server drew it
		expect(doc.querySelector('[data-drawer] #book')?.getAttribute('href')).toBe('/features/1');
		window.close();
	});

	it("morphs the Tracker's answer into the panel, and the next Feature's over it", async () => {
		const window = new Window({
			url: 'http://127.0.0.1/',
			settings: { enableJavaScriptEvaluation: true }
		});
		const doc = window.document;
		doc.body.innerHTML = `<main id="panels"><button type="button" data-feature="1" data-read>Saved views</button><button type="button" data-feature="2" data-read>Exports</button></main><dialog id="feature"><button type="button" data-close>Close</button><div id="feature-top"></div><div id="feature-body"></div></dialog>`;
		const answers: Record<string, string> = {
			'1': '<h2 id="feature-title">Saved views</h2><p>spec</p>',
			'2': '<h2 id="feature-title">Exports</h2><p>spec</p>'
		};
		const fetch = (url: string) =>
			Promise.resolve({ text: () => Promise.resolve(answers[url.slice(-1)] ?? '') });
		// as in the spec above, the morph and the drawer run as one script, with the page's Idiomorph on the window
		const morph: unknown = window.eval(`${MORPH_SCRIPT.source};Idiomorph`);
		Object.assign(window, { Idiomorph: morph, FEATURE_PATH: '/feature', fetch });
		window.eval(`${browserScript('morph').source};${browserScript('feature').source}`);
		const open = (id: string) => element(doc.querySelector(`button[data-feature="${id}"]`)).click();
		const body = doc.getElementById('feature-body');
		open('1');
		await vi.waitFor(() => expect(body?.textContent).toContain('Saved views'));
		element(doc.querySelector('[data-close]')).click();
		open('2');
		// the sections stand at once, under their names, while the Tracker answers
		expect(body?.textContent).toBe('SpecTicketsloading from the Tracker');
		await vi.waitFor(() => expect(body?.textContent).toContain('Exports'));
		expect(body?.textContent).not.toContain('Saved views');
		window.close();
	});

	it('steps through the list it was opened from: focus stays on the button, j and k do the same, and only the Feature rested on is read', async () => {
		vi.useFakeTimers();
		const window = new Window({
			url: 'http://127.0.0.1/',
			settings: { enableJavaScriptEvaluation: true }
		});
		const doc = window.document;
		const title = (id: string) =>
			`<button type="button" class="open" data-feature="${id}" data-read>F${id}</button>`;
		const held = ['1', '2', '3', '9']
			.map((id) => `<div data-drawer="${id}"><h2>#${id} F${id}</h2></div>`)
			.join('');
		// #2 is named once more on #3's card, as a Feature it waits on, which is no place in the list
		doc.body.innerHTML = `<main id="panels"><section data-list="Your move">${title('1')}${title('2')}<p class="waits">${title('2')}</p>${title('3')}</section><section data-list="Done">${title('9')}</section><div class="drawers" hidden>${held}</div></main>${FEATURE_DIALOG}`;
		// happy-dom lays nothing out, so each title says it shows
		for (const n of doc.querySelectorAll('[data-list], button.open'))
			Object.defineProperty(n, 'offsetParent', { value: doc.body });
		const fetch = vi.fn((url: string) =>
			Promise.resolve({ ok: true, text: () => Promise.resolve(`<p>read ${url.slice(-1)}</p>`) })
		);
		const morph: unknown = window.eval(`${MORPH_SCRIPT.source};Idiomorph`);
		Object.assign(window, {
			Idiomorph: morph,
			FEATURE_PATH: '/feature',
			fetch,
			setTimeout: globalThis.setTimeout
		});
		window.eval(`${browserScript('morph').source};${browserScript('feature').source}`);
		const by = (id: string) => element(doc.getElementById(id));
		const press = (key: string) =>
			by('feature').dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true }));

		element(doc.querySelector('button.open')).click();
		expect(by('feature-at').textContent).toBe('1 of 3 in Your move');
		expect(by('feature-name').textContent).toBe('#1 F1');
		expect(by('feature-previous').getAttribute('aria-disabled')).toBe('true');
		expect(fetch).toHaveBeenCalledTimes(1);

		by('feature-next').focus();
		by('feature-next').click();
		expect(by('feature-at').textContent).toBe('2 of 3 in Your move');
		expect(doc.activeElement.id).toBe('feature-next');
		press('j');
		expect(by('feature-said').textContent).toBe('#3 F3, 3 of 3 in Your move');
		expect(by('feature-next').getAttribute('aria-disabled')).toBe('true');
		// at the end of the list a further step stays where it is
		press('j');
		expect(by('feature-at').textContent).toBe('3 of 3 in Your move');
		expect(fetch).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(1000);
		expect(fetch).toHaveBeenCalledTimes(2);
		expect(fetch.mock.lastCall?.[0]).toBe('/feature?id=3');
		press('k');
		expect(by('feature-at').textContent).toBe('2 of 3 in Your move');
		window.close();
		vi.useRealTimers();
	});

	it('is named by the Feature in its bar, and puts the focus on Close as it opens', () => {
		expect(FEATURE_DIALOG).toMatch(/data-close[^>]* autofocus/);
		expect(FEATURE_DIALOG).toMatch(/<dialog id="feature"[^>]*aria-labelledby="feature-name"/);
	});

	it('leaves out what the contract check found once the Feature was built, unless it found a fault', async () => {
		const tracker = new FakeTracker('ann').add({
			id: '7',
			title: 'Fix the typo',
			assignees: ['ann'],
			body: criteria('gone')
		});
		const detail = await readFeature(tracker, '7', []);
		expect(featurePanel(detail, links, '', false)).toContain('would build');
		const built = featurePanel(detail, links, '', true);
		expect(built).not.toContain('would build');
		expect(built).not.toContain('Ticket contract');
		const faulty = await readFeature(fakeTracker(), '1', []);
		expect(featurePanel(faulty, links, '', true)).toContain('would not build');
	});

	it('says so in the panel, with a link to the Feature on the Tracker, when nightjar ui cannot be reached', async () => {
		const p = page(() => Promise.reject(new Error('offline')));
		p.fire('panels', 'click', { target: p.title });
		await vi.waitFor(() => expect(p.content.appendChild).toHaveBeenCalledTimes(2));
	});
});

// a Review left a person one question with Choices, and the branch changed `package.json`, which no Ticket named
const choices = [
	{ letter: 'A', label: 'Keep it', consequence: 'Nothing changes.', recommended: true },
	{ letter: 'B', label: 'Delete it', consequence: 'The spec goes.', recommended: false }
];
const question: OpenIssue = {
	axis: 'spec',
	text: 'Keep, loosen or delete the quick spec',
	fix: 'person',
	choices,
	question: 'q1'
};
const steps: HandBackStep[] = [
	{ cause: 'review', issues: [0] },
	{ cause: 'tripwire', tripwires: [{ file: 'package.json', content: 'abc' }] }
];
// the person's pick on that question, which the page sent
const picked: ReadonlyMap<string, SentReply> = new Map([
	['q1', { said: 'A', letter: 'A', note: '', at: '2026-01-01T11:00:00.000Z' }]
]);

describe("a hand-back's steps", () => {
	it('names each step in a few words, a Review question as Pick a Choice and a Tripwire by its file', () => {
		expect(stepName(steps[0] ?? { cause: 'review' }, [question])).toBe('Pick a Choice');
		expect(stepName(steps[1] ?? { cause: 'tripwire' }, [question])).toBe(
			'Keep or undo `package.json`'
		);
		// a person's issue with no Choices is settled in words; a Review that left a person none is the Review's
		expect(stepName({ cause: 'review' }, [{ text: 'Say why', fix: 'person' }])).toBe(
			'Settle your Open issues'
		);
		expect(stepName({ cause: 'review' }, [{ text: 'Fix it', fix: 'agent' }])).toBe(
			'Settle the Review'
		);
		const files = (...names: string[]): HandBackStep => ({
			cause: 'tripwire',
			tripwires: names.map((file) => ({ file, content: null }))
		});
		expect(stepName(files('a', 'b'))).toBe('Keep or undo `a` and `b`');
		expect(stepName(files('a', 'b', 'c'))).toBe('Keep or undo 3 guarded files');
		expect(stepName({ cause: 'check' })).toBe('Make the check pass');
	});

	it('names a step on a card as the Status note names it', () => {
		for (const step of noteStepsOf(steps, { feature: '4', pull: 'x', open: [question] })) {
			expect(stepsLineHtml(steps, [question])).toContain(
				step.title.replace(/`([^`]*)`/, '<code>$1</code>')
			);
		}
	});

	it('draws the steps as one numbered line, the question first, and nothing for one step', () => {
		expect(stepsLineHtml(steps, [question])).toBe(
			'<p class="hsteps"><span class="hstep"><b class="hn">1</b> Pick a Choice</span><span class="hsep" aria-hidden="true"> · </span><span class="hstep"><b class="hn">2</b> Keep or undo <code>package.json</code></span></p>'
		);
		expect(stepsLineHtml([{ cause: 'tripwire' }], [question])).toBe('');
	});

	it('holds the Go while a question or a Tripwire is open, says why, and lets it go once each is done', () => {
		const answered = new Set(picked.keys());
		expect(goWaitsFor(steps, [question])).toBe('Pick a Choice first');
		expect(goWaitsFor(steps, [question], { picked: answered })).toBe(
			'Keep or undo package.json first'
		);
		expect(
			goWaitsFor(steps, [question], { picked: answered, called: new Set(['package.json']) })
		).toBe(null);
		// a lone question holds it too, until it has its pick
		expect(goWaitsFor([{ cause: 'review' }], [question])).toBe('Pick a Choice first');
		expect(goWaitsFor([{ cause: 'review' }], [question], { picked: answered })).toBe(null);
		// a lone Tripwire does not: the Go is one of the ways to lift it
		expect(goWaitsFor(steps.slice(1), [question])).toBe(null);
		// a step only a build can settle does not hold it
		expect(goWaitsFor([{ cause: 'check' }, { cause: 'note' }], [])).toBe(null);
		// nor does a Ticket's question, which the person answers on the Tracker, where the page can't see it done
		expect(goWaitsFor([{ cause: 'question' }, { cause: 'note' }], [])).toBe(null);
		// nor does an issue with no question to pick on, which nothing could show as settled
		expect(
			goWaitsFor([{ cause: 'review' }, { cause: 'note' }], [{ text: 'Say why', fix: 'person' }])
		).toBe(null);
		// nor a step the page cannot learn of or take a call on
		expect(goWaitsFor(steps, [question], { picked: null, called: null })).toBe(null);
	});

	describe('on the Feature page', () => {
		const parts = partsOf(
			{
				feature: '4',
				recorded: true,
				items: [
					{
						kind: 'decision',
						entry: {
							at: '2026-01-01T10:00:00.000Z',
							feature: '4',
							kind: 'buildStarted',
							by: 'go',
							branch: 'nightjar/4',
							workflow: null
						}
					}
				]
			},
			null
		);
		const reason = 'its Review left issues for a person to settle';
		const latest = (handBackSteps?: readonly HandBackStep[]): LatestBuild => ({
			kind: 'build',
			state: 'handedBack',
			startedAt: '2026-01-01T10:00:00.000Z',
			endedAt: '2026-01-01T10:30:00.000Z',
			reason,
			pullUrl: 'https://github.com/o/app/pull/9',
			unended: false,
			cause: 'review',
			...(handBackSteps === undefined ? {} : { handBackSteps })
		});
		const handed: HandedReview = { open: [question], rounds: { used: 2, limit: 2 } };
		const button = html`<button type="button" class="fact go" data-act="giveGo">Give the Go</button>`;
		const banner = (
			s?: readonly HandBackStep[],
			sent: ReadonlyMap<string, SentReply> = new Map()
		) =>
			standingLine(parts, latest(s), null, '', '', '', handed, {
				button,
				post: '/features/4/reply',
				sent
			});

		it('lists both steps at the top, the question first, each opening where it is acted on, and the Go after them, held', () => {
			const page = banner(steps);
			expect(page).toContain(
				'<strong class="lb-task">Waiting on you: 2 steps, then the Go</strong>'
			);
			const [review = '', tripwire = ''] =
				page.split('<ol class="lb-list lb-hsteps"')[1]?.split('<li data-step=').slice(1) ?? [];
			// the question first, open, with its Choices as the form the page posts
			expect(review).toMatch(
				/^"todo" data-cause="review"><details name="lb-hsteps" data-key="lb-hstep-1" open>/
			);
			expect(review).toContain(
				'<span class="lb-q">Pick a Choice</span><span class="lb-st">Review not satisfied</span>'
			);
			expect(review).toContain(
				'<form class="lb-answer" data-reply="/features/4/reply?question=q1"'
			);
			expect(review).toContain('Keep, loosen or delete the quick spec');
			// then the Tripwire, its file a link to its change on the pull request
			expect(tripwire).toMatch(
				/^"todo" data-cause="tripwire"><details name="lb-hsteps" data-key="lb-hstep-2">/
			);
			expect(tripwire).toContain(
				'<span class="lb-q">Keep or undo <code>package.json</code></span><span class="lb-st">Tripwire</span>'
			);
			expect(tripwire).toContain(
				'<a class="ext" href="https://github.com/o/app/pull/9/files#diff-7ae45ad102eab3b6d7e7896acd08c427a9b25b346470d7bc6507b6481575d519"'
			);
			// the Go comes after the steps, drawn and held, with why in words; its own button is not offered
			const move = page.split('<h3 class="lb-label" id="lb-move">Then the Go</h3>')[1] ?? '';
			expect(page.indexOf('Then the Go')).toBeGreaterThan(page.indexOf('data-cause="tripwire"'));
			expect(move).toContain(
				'<button type="button" class="act go-held" disabled>Give the Go</button> <small class="go-why">Pick a Choice first</small>'
			);
			expect(page).not.toContain('data-act="giveGo"');
		});

		it('ticks the question once its pick is sent, counts down, and offers the Go', () => {
			const page = banner(steps, picked);
			expect(page).toContain(
				'<strong class="lb-task">Waiting on you: 1 step, then the Go</strong>'
			);
			expect(page).toContain('<li data-step="done" data-cause="review">');
			expect(page).toContain('<span class="lb-st">Done</span>');
			// the Tripwire, the first still to do, is the one open
			expect(page).toContain('data-key="lb-hstep-2" open>');
			expect(page).toContain('data-act="giveGo"');
			expect(page).not.toContain('go-held');
		});

		it('counts a pick read back from the pull request as sent, and holds the Go until the Tripwire has its call', () => {
			const drawn = (calls: readonly string[]) =>
				standingLine(parts, latest(steps), null, '', '', '', handed, {
					button,
					post: '/features/4/reply',
					picked: new Set(['q1']),
					tripwire: '/features/4/tripwire',
					calls: new Map(
						calls.map((f) => [f, { call: 'keep', by: 'ann', at: '2026-01-01T11:00:00.000Z' }])
					)
				});
			const before = drawn([]);
			expect(before).toContain('<li data-step="done" data-cause="review">');
			expect(before).toContain('<span class="lb-st" data-st>Picked on the pull request</span>');
			expect(before).toContain(
				'<button type="button" class="act go-held" disabled>Give the Go</button> <small class="go-why">Keep or undo package.json first</small>'
			);
			const after = drawn(['package.json']);
			expect(after).toContain('<strong class="lb-task">Ready for the Go</strong>');
			expect(after).toContain('data-act="giveGo"');
			expect(after).not.toContain('go-held');
		});

		it('looks as it did before with one step', () => {
			expect(banner([{ cause: 'review', issues: [0] }])).toBe(banner());
			expect(banner()).not.toContain('lb-hsteps');
			expect(banner()).toContain('<strong class="lb-task">Pick a Choice for 1 Open issue</strong>');
		});
	});
});
