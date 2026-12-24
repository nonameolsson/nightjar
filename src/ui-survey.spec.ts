import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defined } from './fakes/defined.js';
import { ownLogin } from './fakes/login.js';
import { FakeTracker } from './fakes/tracker.js';
import { plansPath } from './plan-file.js';
import { readFactory } from './status-reader.js';
import { readNewestSurvey, writeSurveyFile, type SurveyFile } from './survey-file.js';
import { renderPanels, startUi, type Ui } from './ui.js';
import { NO_LINKS, type Links } from './ui-links.js';
import { median, surveyTab, type SurveyMaking } from './ui-survey.js';
import { noPresses, type FeatureMaker } from './ui-survey-make.js';

// the machine's own Claude login and its Pause never reach a page
ownLogin();
let root: string;
let ui: Ui | null;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-survey-tab-'));
	ui = null;
});
afterEach(async () => {
	await ui?.close();
	rmSync(root, { recursive: true, force: true });
});

const at = new Date(2026, 11, 9, 14, 0);
const NAME = 'survey-2026-12-09';

const featureFile = (title: string, tickets: readonly string[]) =>
	[
		`# ${title}`,
		'',
		'Why it is worth a refactor.',
		'',
		...tickets.flatMap((t, i) => [
			`## Ticket ${String(i + 1)}: ${t}`,
			'',
			'Keep the check green.',
			'',
			'### Acceptance criteria',
			'',
			'- [ ] nothing else changes',
			''
		])
	].join('\n');

// Six files: two candidates share src/tax.ts; src/legacy.ts and README.md are named by no test and by no candidate.
const SURVEY: SurveyFile = {
	at: at.toISOString(),
	path: null,
	days: 90,
	costUsd: 2.41,
	summary: 'Tax is tangled into <i>invoices</i>.',
	perFile: [
		{ file: 'src/invoice.ts', lines: 1200, commits: 30, tested: true },
		{ file: 'src/tax.ts', lines: 400, commits: 18, tested: false },
		{ file: 'src/pdf.ts', lines: 900, commits: 4, tested: false },
		{ file: 'src/util.ts', lines: 50, commits: 2, tested: true },
		{ file: 'src/legacy.ts', lines: 300, commits: 0, tested: false },
		{ file: 'README.md', lines: 40, commits: 1, tested: false }
	],
	together: [{ files: ['src/invoice.ts', 'src/tax.ts'], count: 12, shares: [0.4, 0.67] }],
	candidates: [
		{
			title: 'Pull tax out of <b>invoice</b>',
			kind: 'logic split across files',
			files: ['src/invoice.ts', 'src/tax.ts'],
			why: 'They change together <script>alert(1)</script>',
			adr: 'Keeps <em>ADR 0007</em>',
			featureFile: featureFile('Pull tax out', ['Pin the totals', 'Move <img src=x> tax'])
		},
		{
			title: 'Test the PDF',
			kind: 'no tests at a boundary',
			files: ['src/pdf.ts', 'src/tax.ts'],
			why: 'No test names it.',
			adr: null,
			featureFile: featureFile('Test the PDF', ['Characterise the PDF'])
		}
	]
};

const tabOf = (survey: SurveyFile = SURVEY): string =>
	surveyTab({ kind: 'survey', name: NAME, survey });
const count = (text: string, part: string) => text.split(part).length - 1;
const group = (tab: string, name: string) =>
	tab.split(`<g class="${name}" aria-hidden="true">`)[1]?.split('</g>')[0] ?? '';

describe('median', () => {
	it('is the middle value, or the mean of the two middle ones, and null for none', () => {
		expect(median([3, 1, 2])).toBe(2);
		expect(median([4, 1, 3, 2])).toBe(2.5);
		expect(median([])).toBeNull();
	});
});

describe('the Survey tab', () => {
	it('shows the head, the summary, the scatter, a card per candidate in rank order and the measures’ tables', () => {
		const tab = tabOf();
		expect(tab).toMatch(/^<div class="survey">/);
		expect(tab).toContain(
			'<h2><span class="sr">Survey </span><small>of the whole repo</small></h2>'
		);
		expect(tab).toContain('commits of the last <b>90 days</b>');
		expect(tab).toContain('cost <b>$2.41</b>');
		expect(tab).toContain('<b>6 files</b> measured');
		expect(tab).toContain('<b>2 candidates</b>');
		expect(tab).toContain(`from <code>.factory/plans/${NAME}.json</code>`);
		expect(tab).toContain(
			'<p class="ssummary">Tax is tangled into &#60;i&#62;invoices&#60;/i&#62;.</p>'
		);
		// the scatter, then the cards, then the tables
		const plot = tab.indexOf('<svg viewBox="0 0 720 320"');
		const one = tab.indexOf('<li class="scard" id="survey-1"');
		const two = tab.indexOf('<li class="scard" id="survey-2"');
		const tables = tab.indexOf('<section class="smeasures">');
		expect(plot).toBeGreaterThan(0);
		expect(one).toBeGreaterThan(plot);
		expect(two).toBeGreaterThan(one);
		expect(tables).toBeGreaterThan(two);
		for (const name of ['Large and busy', 'Change together', 'No test names them'])
			expect(tab).toContain(`<h4>${name} `);
	});

	it('draws a dashed line at each median and names both in its text alternative', () => {
		const tab = tabOf();
		expect(tab).toContain('median 350 lines');
		expect(tab).toContain('median 3 commits');
		const says = tab.split('<p class="sr" id="survey-plot-says">')[1]?.split('</p>')[0] ?? '';
		expect(says).toContain('Each of the 6 measured files as a dot');
		expect(says).toContain('the medians, 350 lines and 3 commits');
		expect(says).toContain('the 2 files no test names are hollow');
		expect(says).toContain('1 on src/invoice.ts, src/tax.ts; 2 on src/pdf.ts, src/tax.ts');
		expect(tab).toContain('aria-describedby="survey-plot-says"');
		// each box that can scroll sideways carries the name it takes as a region while it does (src/browser/scrollers.ts)
		const boxes = tab.match(/<div class="swide"[^>]*>/g) ?? [];
		expect(boxes).toContain('<div class="swide" data-scrolls="The scatter of measured files">');
		expect(boxes).toContain('<div class="swide" data-scrolls="The files of candidate 1">');
		expect(boxes.filter((box) => !box.includes('data-scrolls="'))).toEqual([]);
		// the key under the scatter names each mark; the text alternative says them to a screen reader
		expect(tab).toMatch(
			/<figcaption class="skey"><span aria-hidden="true">[^]*a test names the file[^]*no test does[^]*by its rank<\/span><p class="sr" id="survey-plot-says">/
		);
	});

	it('draws a file no test names hollow, and numbers each candidate’s files by its rank, each a link to its card', () => {
		const tab = tabOf();
		// src/legacy.ts and README.md hollow, src/util.ts solid; a candidate's files are in neither
		expect(count(group(tab, 'untested'), '<circle')).toBe(2);
		expect(count(group(tab, 'tested'), '<circle')).toBe(1);
		const picks = tab.split('<g class="pick">')[1]?.split('</svg>')[0] ?? '';
		// src/tax.ts is in both, so it carries both numbers
		expect(count(picks, 'href="#survey-1" data-to="survey-1"')).toBe(2);
		expect(count(picks, 'href="#survey-2" data-to="survey-2"')).toBe(2);
		expect(picks).toMatch(
			/<a href="#survey-2" data-to="survey-2" aria-label="Candidate 2, Test the PDF: src\/pdf\.ts">.*?<text [^>]*>2<\/text><\/a>/
		);
		// the card a number links to is there, and can take the focus the link gives it
		expect(tab).toContain('<li class="scard" id="survey-1" tabindex="-1">');
	});

	it('gives each card its rank, title, kind, why, ADR, a row per file with Nightjar’s measures, and its Tickets folded away', () => {
		const card =
			tabOf().split('<li class="scard" id="survey-2" tabindex="-1">')[1]?.split('</li>')[0] ?? '';
		expect(card).toContain(
			'<span class="srank"><span class="sr">Rank </span>2</span><h4>Test the PDF</h4><span class="skind">no tests at a boundary</span>'
		);
		expect(card).toContain('<p class="swhy">No test names it.</p>');
		expect(card).toContain('names no ADR');
		expect(card).toContain(
			'<tr><th scope="row"><code>src/pdf.ts</code></th><td class="n">900</td><td class="n">4</td><td>none names it</td><td class="with"><span class="meta">none in the pairs measured</span></td></tr>'
		);
		// the file it changed with most, and the share of its own commits that changed that one too
		expect(card).toContain(
			'<td class="with"><code>src/invoice.ts</code> <small>in 12 commits, 67% of this file\'s</small></td>'
		);
		const first = tabOf().split('id="survey-1"')[1] ?? '';
		expect(first).toContain(
			`<details class="stickets" data-key="${NAME}-1-tickets"><summary data-fold="${NAME}-1-tickets">2 Tickets</summary><ol><li>Pin the totals</li>`
		);
	});

	it('shows a title, a reason, an ADR, a summary or a Ticket holding markup as text', () => {
		const tab = tabOf();
		for (const markup of ['<b>invoice</b>', '<script>', '<img src=x>', '<em>', '<i>'])
			expect(tab).not.toContain(markup);
		expect(tab).toContain('<h4>Pull tax out of &#60;b&#62;invoice&#60;/b&#62;</h4>');
		expect(tab).toContain('They change together &#60;script&#62;alert(1)&#60;/script&#62;');
		expect(tab).toContain('<li>Move &#60;img src=x&#62; tax</li>');
		expect(tab).toContain('Keeps &#60;em&#62;ADR 0007&#60;/em&#62;');
		// and in the scatter's link names
		expect(tab).toContain(
			'aria-label="Candidate 1, Pull tax out of &#60;b&#62;invoice&#60;/b&#62;: src/invoice.ts"'
		);
	});

	it('lists the files over both medians, most commits first, and the ones no test names, largest first', () => {
		const tab = tabOf();
		const busy = tab.split('<h4>Large and busy ')[1]?.split('</table>')[0] ?? '';
		expect([...busy.matchAll(/<th scope="row"><code>([^<]*)<\/code>/g)].map((m) => m[1])).toEqual([
			'src/invoice.ts',
			'src/tax.ts',
			'src/pdf.ts'
		]);
		const none = tab.split('<h4>No test names them ')[1]?.split('</table>')[0] ?? '';
		expect([...none.matchAll(/<th scope="row"><code>([^<]*)<\/code>/g)].map((m) => m[1])).toEqual([
			'src/pdf.ts',
			'src/tax.ts',
			'src/legacy.ts',
			'README.md'
		]);
		expect(tab).toContain(
			'<tr><th scope="row"><code>src/invoice.ts</code></th><td><code>src/tax.ts</code></td><td class="n">12</td><td>40%, 67%</td></tr>'
		);
	});

	it('names the path surveyed, and says so when the Session proposed nothing', () => {
		const tab = tabOf({ ...SURVEY, path: 'src/billing', candidates: [] });
		expect(tab).toContain(
			'<h2><span class="sr">Survey </span><small>of <code>src/billing</code></small></h2>'
		);
		expect(tab).toContain('<b>0 candidates</b>');
		expect(tab).toContain('The Session proposed no refactor; its summary above says why.');
		expect(tab).not.toContain('<g class="pick"><a');
	});

	it('says so with no Survey, and names the command that makes one', () => {
		const tab = surveyTab(readNewestSurvey(root));
		expect(tab).toContain('No Survey yet. Run <code>nightjar survey</code>');
	});

	it('says why it cannot read the newest Survey', () => {
		mkdirSync(plansPath(root), { recursive: true });
		writeFileSync(join(plansPath(root), `${NAME}.json`), '{ not json');
		const tab = surveyTab(readNewestSurvey(root));
		expect(tab).toContain(
			`<p class="sfault"><span>The newest Survey cannot be read: .factory/plans/${NAME}.json could not be read as JSON: `
		);
		expect(tab).toContain('Run <code>nightjar survey</code> again');
		writeFileSync(join(plansPath(root), `${NAME}.json`), JSON.stringify({ at: 'now' }));
		expect(surveyTab(readNewestSurvey(root))).toContain(`${NAME}.json is not a Survey file: `);
	});
});

describe('Make this the Feature on a card', () => {
	const links: Links = {
		...NO_LINKS,
		tracker: 'GitHub',
		issue: (id) => `https://github.com/o/app/issues/${id}`
	};
	const making = (over: Partial<SurveyMaking> = {}): SurveyMaking => ({
		can: true,
		presses: noPresses(),
		links,
		...over
	});
	// a card's markup, up to the next card or the end of the list
	const cardOf = (tab: string, rank: number) =>
		(tab.split(`id="survey-${String(rank)}" tabindex="-1">`)[1] ?? '')
			.split('<li class="scard"')[0]
			?.split('</ol></section>')[0] ?? '';
	const tab = (m: SurveyMaking, survey: SurveyFile = SURVEY) =>
		surveyTab({ kind: 'survey', name: NAME, survey }, m);

	it('draws the button on each card, naming the Survey and the candidate’s rank, never a file', () => {
		const drawn = tab(making());
		expect(drawn).toContain(
			`<button type="button" class="fact" data-smake="2" data-survey="${NAME}" data-smkey="${NAME}#2" data-smask="Make 1 Feature and 1 Ticket?" title="Make this candidate's Feature and its Tickets on the Tracker, with no Signal">Make this the Feature</button><p class="fresult" data-smresult="${NAME}#2" role="status" hidden></p>`
		);
		expect(count(drawn, 'data-smake=')).toBe(2);
		// under the card's Tickets
		const card = cardOf(drawn, 1);
		expect(card.indexOf('data-smake')).toBeGreaterThan(card.indexOf('class="stickets"'));
	});

	it('links the Feature a candidate made in place of its button', () => {
		const made = { ...SURVEY, made: [{ rank: 2, feature: '12', at: at.toISOString() }] };
		const drawn = tab(making(), made);
		expect(count(drawn, 'data-smake=')).toBe(1);
		expect(drawn).not.toContain('data-smake="2"');
		expect(drawn).toContain(
			`<p class="smade" data-smade="${NAME}#2" tabindex="-1">Made the Feature <a class="ext" href="https://github.com/o/app/issues/12" target="_blank" rel="noreferrer noopener" title="Open #12 on GitHub">#12</a> on `
		);
		expect(drawn).toContain('It carries no Signal: give it the Go (<code>factory-go</code>)');
	});

	it('draws no button where the Tracker cannot make a Feature, and says why', () => {
		const drawn = tab(making({ can: 'factory.json: tracker: ./mine.js makes no Features' }));
		expect(drawn).not.toContain('data-smake=');
		expect(drawn).toContain(
			'<p class="meta">The page cannot make this the Feature: factory.json: tracker: ./mine.js makes no Features.</p>'
		);
		// a page that holds no Tracker draws none either
		expect(tabOf()).not.toContain('data-smake=');
		expect(tabOf()).toContain('The page cannot make this the Feature: this page holds no Tracker');
	});

	it('says on the card why the last press failed, in words', () => {
		const presses = noPresses();
		presses.failed.set(
			`${NAME}#1`,
			'gh: Bad <b>Gateway</b>; made before it: #3. Nothing was undone.'
		);
		const card = cardOf(tab(making({ presses })), 1);
		expect(card).toContain(
			`<p class="fresult" data-smresult="${NAME}#1" data-ok="false" role="status">Could not make the Feature: gh: Bad &#60;b&#62;Gateway&#60;/b&#62;; made before it: #3. Nothing was undone.</p>`
		);
		// the button stays, to press again
		expect(card).toContain('data-smake="1"');
	});

	it('draws a press in flight as a button that cannot be pressed again', () => {
		const presses = noPresses();
		presses.making.add(`${NAME}#1`);
		expect(cardOf(tab(making({ presses })), 1)).toMatch(
			/data-smake="1"[^>]* aria-disabled="true" [^>]*>Making the Feature<\/button>/
		);
	});

	it('draws no button where the candidate’s Feature file cannot be read', () => {
		const broken = {
			...SURVEY,
			candidates: [{ ...defined(SURVEY.candidates[0], 'a candidate'), featureFile: 'no title' }]
		};
		const drawn = tab(making(), broken);
		expect(drawn).toContain('Its Feature file cannot be read');
		expect(drawn).not.toContain('data-smake=');
	});
});

describe('the Survey tab as the page draws it', () => {
	const panels = () =>
		renderPanels(root, readFactory(root, { alive: () => true, now: () => at }), NO_LINKS);

	it('is a view of the page after Measures, drawn from the newest Survey at each drawing', () => {
		expect(panels()).toContain(
			'<div class="survey"><div class="shead"><h2 class="sr">Survey</h2></div><p class="empty">No Survey yet.'
		);
		writeSurveyFile(root, NAME, SURVEY);
		expect(panels()).toContain('<h4>Pull tax out of &#60;b&#62;invoice&#60;/b&#62;</h4>');
		// a later Survey the same day is the newest
		writeSurveyFile(root, `${NAME}-2`, { ...SURVEY, candidates: [], summary: 'Nothing worth it.' });
		const drawn = panels();
		expect(drawn).toContain('Nothing worth it.');
		expect(drawn).not.toContain('Pull tax out');
	});

	// a large event arrives in several chunks: read until its blank line ends it
	async function nextPanels(reader: ReadableStreamDefaultReader<Uint8Array>): Promise<string> {
		const decoder = new TextDecoder();
		let text = '';
		while (!text.endsWith('\n\n')) {
			const { value, done } = await reader.read();
			if (done) break;
			text += decoder.decode(value, { stream: true });
		}
		const panels: unknown = JSON.parse(text.slice('data: '.length));
		if (typeof panels !== 'string') throw new Error('an event carries its panels as text');
		return panels;
	}

	it('shows the newest Survey after one is written while the page is open', async () => {
		mkdirSync(plansPath(root), { recursive: true });
		ui = await startUi({ root, port: 0, now: () => at, alive: () => true });
		const page = await (await fetch(`http://127.0.0.1:${String(ui.port)}/`)).text();
		expect(page).toContain('<a href="#survey" data-view="survey">Survey</a>');
		expect(page).toContain('No Survey yet.');
		const events = await fetch(`http://127.0.0.1:${String(ui.port)}/events`);
		const reader = defined(events.body, 'event stream').getReader();
		expect(await nextPanels(reader)).toContain('No Survey yet.');
		writeSurveyFile(root, NAME, SURVEY);
		let drawn = await nextPanels(reader);
		while (!drawn.includes('id="survey-1"')) drawn = await nextPanels(reader);
		expect(drawn).toContain('<h4>Test the PDF</h4>');
		await reader.cancel();
	});
});

describe('Make this the Feature as the page takes it', () => {
	const config = () =>
		writeFileSync(
			join(root, 'factory.json'),
			JSON.stringify({
				tracker: { type: 'github', repo: 'o/app' },
				codeHost: { type: 'github', repo: 'o/app' },
				check: 'make check',
				allowedCommands: []
			})
		);
	const open = async (maker: FeatureMaker | string | null) => {
		config();
		writeSurveyFile(root, NAME, SURVEY);
		ui = await startUi({
			root,
			port: 0,
			now: () => at,
			alive: () => true,
			...(maker === null ? {} : { features: () => Promise.resolve(maker) })
		});
		return ui;
	};
	const address = () => `http://127.0.0.1:${String(ui?.port)}`;
	const page = async () => (await fetch(`${address()}/`)).text();
	// a POST as a browser or another program sends it, with the headers it chooses
	const post = (
		path: string,
		headers: Record<string, string> = {}
	): Promise<{ status: number; body: string }> =>
		new Promise((done, fail) => {
			const req = request(
				{ host: '127.0.0.1', port: ui?.port ?? 0, path, method: 'POST', headers },
				(res) => {
					let body = '';
					res.setEncoding('utf8');
					res.on('data', (chunk: string) => (body += chunk));
					res.on('end', () => done({ status: res.statusCode ?? 0, body }));
				}
			);
			req.on('error', fail);
			req.end();
		});
	const own = () => ({ origin: address(), 'sec-fetch-site': 'same-origin' });
	// what the Survey file records the candidates made
	const madeNow = () => {
		const read = readNewestSurvey(root);
		return read.kind === 'survey' ? read.survey.made : read.kind;
	};
	const make = (rank: string, headers: Record<string, string> = own()) =>
		post(`/survey/make?survey=${NAME}&rank=${rank}`, headers);

	it('makes the candidate’s Feature and its Tickets with no Signal, then links it on the card in place of the button, and refuses a second press', async () => {
		const tracker = new FakeTracker('ann', () => at);
		await open(tracker);
		await vi.waitFor(async () => expect(await page()).toContain('data-smake="1"'));
		const answer = await make('1');
		expect(answer.status).toBe(200);
		expect(JSON.parse(answer.body)).toEqual({ ok: true, feature: '1' });
		expect(tracker.items.get('1')).toMatchObject({ title: 'Pull tax out', signals: [] });
		expect([...tracker.items.values()].map((i) => i.title)).toEqual([
			'Pull tax out',
			'Pin the totals',
			'Move <img src=x> tax'
		]);
		const drawn = await page();
		// linked to the Tracker factory.json names
		expect(drawn).toContain(
			`<p class="smade" data-smade="${NAME}#1" tabindex="-1">Made the Feature <a class="ext" href="https://github.com/o/app/issues/1" `
		);
		expect(madeNow()).toEqual([{ rank: 1, feature: '1', at: at.toISOString() }]);
		expect(drawn).not.toContain('data-smake="1"');
		expect(drawn).toContain('data-smake="2"');
		const again = await make('1');
		expect(again.status).toBe(409);
		expect(tracker.items.size).toBe(3);
	});

	it('refuses a press from another site, or of a rank the Survey does not hold, and makes nothing', async () => {
		const tracker = new FakeTracker('ann', () => at);
		await open(tracker);
		const others: Record<string, string>[] = [
			{ origin: 'https://evil.example' },
			{ 'sec-fetch-site': 'cross-site' },
			{ origin: 'http://127.0.0.1:1' }
		];
		for (const headers of others) expect((await make('1', headers)).status).toBe(403);
		expect((await make('3')).status).toBe(404);
		expect((await make('0')).status).toBe(404);
		expect((await post(`/survey/make?survey=${NAME}`, own())).status).toBe(404);
		// only a POST makes anything
		expect((await fetch(`${address()}/survey/make?survey=${NAME}&rank=1`)).status).toBe(404);
		expect(tracker.items.size).toBe(0);
		expect(madeNow()).toBeUndefined();
	});

	it('draws no button with a Tracker that cannot make a Feature, says why, and refuses a press', async () => {
		await open('factory.json: tracker: ./mine.js makes no Features');
		await vi.waitFor(async () =>
			expect(await page()).toContain(
				'The page cannot make this the Feature: factory.json: tracker: ./mine.js makes no Features.'
			)
		);
		expect(await page()).not.toContain('data-smake=');
		expect((await make('1')).status).toBe(409);
	});

	it('draws no button on a page that holds no Tracker, and makes nothing', async () => {
		await open(null);
		expect(await page()).not.toContain('data-smake=');
		expect((await make('1')).status).toBe(404);
	});

	it('shows a failed Tracker write on the card, in words, and records nothing', async () => {
		const tracker = new FakeTracker('ann', () => at);
		tracker.createFeature = () => Promise.reject(new Error('gh: Bad Gateway (HTTP 502)'));
		await open(tracker);
		const answer = await make('2');
		expect(answer.status).toBe(502);
		expect(await page()).toContain(
			'Could not make the Feature: gh: Bad Gateway (HTTP 502); made before it: nothing. Nothing was undone.</p>'
		);
		expect(madeNow()).toBeUndefined();
	});
});
