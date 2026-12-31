import { execFileSync } from 'node:child_process';
import {
	appendFileSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync
} from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createContext, runInContext, Script } from 'node:vm';
import { fromPartial } from '@total-typescript/shoehorn';
import { HTMLElement, Window } from 'happy-dom';
import { MORPH_SCRIPT } from './browser-script.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ownLogin } from './fakes/login.js';
import { escape } from './html.js';
import { fileSpend, record } from './ledger.js';
import { readLogbook, readSession } from './logbook-reader.js';
import { fileLogbook, type Decision, type Place } from './logbook.js';
import { recordSent, type SentReply } from './ui-reply.js';
import { copyCommand } from './session-copy.js';
import type { SessionWhere } from './session-where.js';
import { folderFor, worktreesFor } from './worktree.js';
import { nextOf, ticketQuestionWords } from './hand-back.js';
import { FakeTracker } from './fakes/tracker.js';
import { styleOf } from './fakes/page-style.js';
import { DEFAULT_SIGNAL_NAMES } from './signals.js';
import { StatusFile, type Building } from './status.js';
import type { HandBack, OpenIssue, Status } from './status-shape.js';
import { answerKey } from './step-state.js';
import { statusNoteText } from './status-note.js';
import { noteStepsOf } from './step-ticks.js';
import { readFactory } from './status-reader.js';
import {
	changelogPage,
	conflictsTaken,
	drawFactory,
	gitTestMerges,
	logbookMain,
	logbookPage,
	logbookSection,
	renderPanels,
	sessionPage,
	startUi,
	templatePage,
	type Ui
} from './ui.js';
import { stampText } from './ui-fleet.js';
import { NO_LINKS, type Links } from './ui-links.js';
import { pullsView, watchPulls, type PullsView } from './ui-pulls.js';
import { featureMarker } from './build.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { TRANSCRIPT_SCRIPT, transcriptDetail } from './ui-transcript.js';
import { sessionPassages } from './passages.js';
import { STYLE } from './ui-style.js';
import {
	detailFrom,
	listsFrom,
	readUpcoming,
	TRACKER_EVERY_MS,
	type ReadingTracker,
	type NotBuildingRead,
	type TrackerLists,
	type Upcoming
} from './ui-tracker.js';
import { Idiomorph, runInStandIn } from './fakes/browser.js';
import { defined } from './fakes/defined.js';
import { z } from 'zod';
import { viewPatched } from './view-patch.js';
import { factoryAsk } from './ui-wall.js';
import { statusFile } from './fakes/status.js';

// An element the happy-dom page holds, as one a spec can click and focus; anything else, nothing included, fails the spec where it was looked for.
function element(found: unknown): HTMLElement {
	if (found instanceof HTMLElement) return found;
	throw new Error(`no HTML element: ${String(found)}`);
}

// the machine's own Claude login and its Pause never reach a page
ownLogin();
let root: string;
let ui: Ui | null;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-ui-'));
	ui = null;
});
afterEach(async () => {
	await ui?.close();
	rmSync(root, { recursive: true, force: true });
});

const at = new Date(2026, 9, 30, 9, 0);
const ledgerFile = () => join(root, '.factory', 'runs.jsonl');
const status = (watching = false) =>
	new StatusFile({
		path: join(root, '.factory', 'status.json'),
		spend: fileSpend(ledgerFile()),
		now: () => at,
		pid: 42,
		dailyUsd: 8,
		watching
	});

let alive = true;
beforeEach(() => {
	alive = true;
});
const open = async () => {
	ui = await startUi({ root, port: 0, now: () => at, alive: () => alive, env: {} });
	return ui;
};
const get = async (path: string, method = 'GET') => {
	const got = await fetch(`http://127.0.0.1:${String(ui?.port)}${path}`, { method });
	return { status: got.status, text: await got.text() };
};

// the page asks the browser whether it is in reflow mode; the specs say it is not
const noMedia = () => ({ matches: false, addEventListener: () => {} });
// The page cut where the Table starts, Today's band left out: what is before the Table is the Board, and Today shows the same Features again
const atTable = (html: string) =>
	html
		.replace(/<div class="today">[\s\S]*?(?=<div class="board">)/, '')
		.split('<div class="table">');

describe('nightjar ui page', () => {
	it('binds 127.0.0.1 only and, with no .factory/, shows the run as off with nothing else', async () => {
		const { address } = await open();
		expect(address).toBe('127.0.0.1');
		const page = await get('/');
		expect(page.status).toBe(200);
		expect(page.text).toContain('off');
		expect(page.text).toContain('<h2>Merged</h2>');
		expect(page.text).toContain('not available from this Code host');
	});

	it('shows a watching run: next poll, spend against the limit, built today, and the Queue', async () => {
		record(ledgerFile(), {
			at: at.toISOString(),
			repo: 'o/falcon',
			feature: '7',
			ticket: '8',
			branch: 'b',
			step: 'build',
			session: 's',
			costUsd: 3.5,
			outcome: 'built'
		});
		const file = status();
		file.doing({ kind: 'idle', nextPollAt: '2026-10-30T07:02:00.000Z' });
		file.refreshed(
			[
				{ id: '275', title: 'Saved filters' },
				{ id: '281', title: 'CSV <export>' }
			],
			{ items: [], trackerCannotList: false }
		);
		await open();
		const page = (await get('/')).text;
		expect(page).toContain('o/falcon');
		expect(page).toContain('<span class="state">idle</span>');
		expect(page).toContain('data-until="2026-10-30T07:02:00.000Z"');
		expect(page).toContain('$3.50');
		expect(page).toContain('$8.00');
		expect(page).toMatch(/built today[^]*?<b>1<\/b>/);
		expect(page).toContain('#275');
		expect(page).toContain('Saved filters');
		// a title is text, never markup
		expect(page).toContain('CSV &#60;export&#62;');
		expect(page).not.toContain('<export>');
	});

	it.each([
		[7.99, false, '$7.99 of $8.00'],
		[8, true, '$8.00</b>, <i class="over-mark" aria-hidden="true"></i>at the Daily limit of $8.00'],
		[
			20.2,
			true,
			'$20.20</b>, <i class="over-mark" aria-hidden="true"></i>over the Daily limit of $8.00'
		]
	])(
		'marks the spend stat in amber, with a shape and a word, once spend reaches the limit (%s)',
		async (spent, limit, text) => {
			const stats = async () => {
				record(ledgerFile(), {
					at: at.toISOString(),
					repo: 'o/falcon',
					feature: '7',
					ticket: '8',
					branch: 'b',
					step: 'build',
					session: 's',
					costUsd: spent,
					outcome: 'built'
				});
				status().doing({ kind: 'idle', nextPollAt: at.toISOString() });
				await open();
				const page = (await get('/')).text;
				return page.split('<section id="cards">')[1]?.split('</div>')[0] ?? '';
			};
			const stat = await stats();
			expect(stat).toContain(text);
			expect(stat.includes('class="stat limit"')).toBe(limit);
			expect(stat.includes('class="over-mark" aria-hidden="true"')).toBe(limit);
			expect(stat.includes('the Daily limit of $8.00')).toBe(limit);
		}
	);

	describe('the accounts in the header', () => {
		// each account the header shows, as its markup holds it, for a run that wrote `accounts`
		const shown = (accounts: Pick<Status, 'trackerAccount' | 'claudeAccount'>) => {
			new StatusFile({
				path: join(root, '.factory', 'status.json'),
				spend: fileSpend(ledgerFile()),
				now: () => at,
				pid: 42,
				dailyUsd: 8,
				...accounts
			}).doing({ kind: 'idle', nextPollAt: at.toISOString() });
			const page = renderPanels(root, readFactory(root, { alive: () => true, now: () => at }));
			const header = page.split('<header>')[1]?.split('</header>')[0] ?? '';
			return [...header.matchAll(/<span class="account">(.*?)<\/span>/g)].map((found) => found[1]);
		};
		const tracker = (type: Record<string, string>) =>
			writeFileSync(
				join(root, 'factory.json'),
				JSON.stringify({
					tracker: type,
					codeHost: { type: 'github' },
					check: 'make check',
					allowedCommands: ['make check']
				})
			);
		const trackerAccount = { name: 'ann <bot>', id: '583231' };
		const known = { kind: 'known', email: 'ann@work.example', organization: 'A & B' } as const;

		it('names the Tracker account and the Claude account, each by what it is, as text', () => {
			tracker({ type: 'github' });
			expect(shown({ trackerAccount, claudeAccount: known })).toEqual([
				'GitHub: ann &#60;bot&#62;',
				'Claude: ann@work.example (A &#38; B)'
			]);
			tracker({
				type: 'azure-devops',
				organization: 'contoso',
				project: 'Fabrikam',
				featureType: 'Feature'
			});
			expect(shown({ trackerAccount: { name: 'ann@contoso.com', id: null } })).toEqual([
				'Azure DevOps Boards: ann@contoso.com'
			]);
		});

		it('says a token’s account is not known', () => {
			tracker({ type: 'github' });
			expect(shown({ trackerAccount, claudeAccount: { kind: 'token' } })[1]).toBe(
				'Claude: a saved token, account not known'
			);
		});

		it('shows only what a file from an older Nightjar holds: the Tracker account, or neither', () => {
			tracker({ type: 'github' });
			expect(shown({ trackerAccount })).toEqual(['GitHub: ann &#60;bot&#62;']);
			expect(shown({})).toEqual([]);
		});
	});

	it('shows a queued Feature with its Ticket count, its closed Tickets built, and its eggs', async () => {
		const file = status();
		file.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		file.refreshed(
			[
				{ id: '275', title: 'Saved filters', ticketCounts: { total: 4, closed: 1 } },
				{ id: '281', title: 'Exports', ticketCounts: null },
				{ id: '290', title: 'Reports' }
			],
			{ items: [], trackerCannotList: false }
		);
		await open();
		const board = atTable((await get('/')).text)[0] ?? '';
		const card = (title: string) =>
			board
				.split('<article')
				.slice(1)
				.find((a) => a.includes(title)) ?? '';
		// the eggs and their count say how many Tickets; no line says it again
		expect(card('Saved filters')).not.toMatch(/(?<!of )4 Tickets/);
		expect(card('Saved filters')).toContain('1 of 4 Tickets built');
		expect(card('Saved filters')).toContain('class="eggs"');
		expect(card('Exports')).toContain('? Tickets');
		expect(card('Exports')).not.toContain('class="eggs"');
		expect(card('Reports')).not.toContain('Tickets');
		expect(card('Reports')).not.toContain('class="eggs"');
	});

	describe('estimate', () => {
		const built = (
			ticket: string | null,
			durationMs: number | undefined,
			minute: number,
			step: 'build' | 'fix' | 'review' = 'build'
		) =>
			record(ledgerFile(), {
				at: new Date(2026, 9, 30, 8, minute).toISOString(),
				repo: 'o/r',
				feature: '1',
				ticket,
				branch: 'b',
				step,
				session: 's',
				costUsd: 1,
				outcome: step === 'build' ? 'built' : 'approve',
				...(durationMs === undefined ? {} : { durationMs })
			});
		const queue = (closed = 0) => {
			const file = status();
			file.doing({ kind: 'idle', nextPollAt: at.toISOString() });
			file.refreshed(
				[
					{ id: '275', title: 'Saved filters', ticketCounts: { total: 4, closed } },
					{ id: '281', title: 'Exports', ticketCounts: null },
					{ id: '290', title: 'Reports' }
				],
				{ items: [], trackerCannotList: false }
			);
		};
		const cardOf = (page: string, title: string) =>
			(atTable(page)[0] ?? '')
				.split('<article')
				.slice(1)
				.find((a) => a.includes(title)) ?? '';

		it('shows the median Ticket duration times the Ticket count, marked est., on a queued card and row', async () => {
			built('11', 60_000, 1);
			built('12', 300_000, 2);
			built('13', 120_000, 3);
			built('14', undefined, 4);
			built('13', 60_000, 5, 'fix');
			built(null, 90_000, 6, 'review');
			queue();
			await open();
			const page = (await get('/')).text;
			// a Ticket's build and fix rounds, plus its share of the review over the 4 built: 1m22.5s, 5m22.5s, 3m22.5s
			// median 3m22.5s x 4 Tickets
			expect(cardOf(page, 'Saved filters')).toMatch(/13m 30s<\/time> <small>est\./);
			expect(cardOf(page, 'Exports')).not.toContain('est.');
			expect(cardOf(page, 'Reports')).not.toContain('est.');
			const rows = (page.split('<tbody>')[1] ?? '').split('<tr');
			// the Table's row says it by a "~" and words for a screen reader, so its figure lines up with the run times
			expect(rows.find((r) => r.includes('Saved filters'))).toContain(
				'<time class="est" title="estimated"><span aria-hidden="true">~</span>13m 30s</time><span class="sr">, estimated</span>'
			);
			expect(rows.find((r) => r.includes('Exports'))).not.toContain('estimated');
		});

		it('counts only the Tickets not built yet, and gives none when all are', async () => {
			built('11', 60_000, 1);
			queue(2);
			await open();
			// 1m x the 2 Tickets left
			expect(cardOf((await get('/')).text, 'Saved filters')).toMatch(/2m 00s<\/time> <small>est\./);
			queue(4);
			expect(cardOf((await get('/')).text, 'Saved filters')).not.toContain('est.');
		});

		it('shows no estimate while no duration is recorded', async () => {
			built('11', undefined, 1);
			queue();
			await open();
			expect((await get('/')).text).not.toContain('est.');
		});
	});

	it('shows progress on Waiting on you and Pull request, in the Board and the Table', async () => {
		const built = (feature: string, ticket: string, minute: number) =>
			record(ledgerFile(), {
				at: new Date(2026, 9, 30, 8, minute).toISOString(),
				repo: 'o/r',
				feature,
				ticket,
				branch: 'b',
				step: 'build',
				session: 's',
				costUsd: 1,
				outcome: 'built'
			});
		built('9', '91', 1);
		built('9', '92', 2);
		built('9', '93', 3);
		built('8', '81', 4);
		const file = status();
		file.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		const queued = [{ id: '8', title: 'Retry', ticketCounts: { total: 5, closed: 0 } }];
		const items = [
			{
				kind: 'feature' as const,
				id: '7',
				title: 'Billing',
				why: 'needs info',
				ticketCounts: { total: 6, closed: 2 }
			},
			{
				kind: 'feature' as const,
				id: '6',
				title: 'Unknown',
				why: 'needs a person',
				ticketCounts: null
			}
		];
		file.refreshed(queued, { items, trackerCannotList: false });
		const url = 'https://example.test/pull/9';
		file.happened({
			kind: 'pull',
			feature: '9',
			title: 'Done one',
			url,
			tickets: { built: 3, total: 4 }
		});
		// an older status file: no Tickets on the event
		file.happened({ kind: 'pull', feature: '5', title: 'Old one', url });
		file.happened({ kind: 'failed', feature: '8', title: 'Retry', why: 'it broke' });
		await open();
		const page = (await get('/')).text;
		const [board = '', rest = ''] = atTable(page);
		const table = rest.split('<div class="overview">')[0] ?? '';
		const card = (html: string, title: string) =>
			html
				.split('<article')
				.slice(1)
				.find((a) => a.includes(title)) ?? '';
		const row = (title: string) => table.split('<tr ').find((a) => a.includes(title)) ?? '';
		// each bar says what it counts: what is built now, or what a past run built
		expect(card(board, 'Billing')).toContain('2 of 6 Tickets built');
		expect(card(board, 'Billing')).toContain('aria-label="2 of 6 Tickets built"');
		expect(card(board, 'Billing')).toContain('class="eggs"');
		expect(card(board, 'Unknown')).toContain('>count unknown<');
		expect(card(board, 'Unknown')).not.toContain('class="eggs"');
		// the ledger holds 3 built sessions, but the branch is 3 of the Feature's 4; a Pull request row leaves its Tickets to the drawer
		const drawer = (id: string) =>
			page.split(`<div data-drawer="${id}">`)[1]?.split('<div data-drawer=')[0] ?? '';
		expect(card(board, 'Done one')).not.toContain('Tickets built');
		expect(drawer('9')).toContain('3 of 4 Tickets built by the end of this run');
		expect(drawer('5')).toContain('>count unknown<');
		// each row holds its Tickets built for the glance to compare, and nothing when the count is unknown
		expect(row('Billing')).toContain('data-built="2"');
		expect(row('Unknown')).toContain('data-built=""');
		// #8 failed and is queued again: it sits in the Queue, its failed run on its card
		expect(card(board, 'Retry')).toContain('entry queue');
		expect(card(board, 'Retry')).toContain(
			'1 earlier run, the latest failed (1 of 5 Tickets built in this run)'
		);
		expect(row('Billing')).toContain('2 of 6 Tickets built');
		expect(row('Done one')).toContain('3 of 4 Tickets built by the end of this run');
		expect(row('Unknown')).not.toContain('class="eggs"');
	});

	it('says stopped when the pid is gone, and shows no Queue then, only history', async () => {
		const file = status();
		file.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		file.refreshed([{ id: '275', title: 'Saved filters' }], {
			items: [],
			trackerCannotList: false
		});
		file.happened({ kind: 'pull', feature: '9', url: 'https://example.test/pull/9' });
		alive = false;
		await open();
		const page = (await get('/')).text;
		expect(page).toContain('<span class="state" data-yours>stopped</span>');
		// as loud as Waiting on you, since nothing moves until the person starts it again
		expect(page).toContain(
			'<p class="held"><i class="held-mark" aria-hidden="true"></i><span><b>Nightjar stopped, so nothing is built until you start it again.</b> In this repo, run <code>nightjar --watch</code>'
		);
		expect(page).not.toContain('Saved filters');
		expect(page).toContain('href="https://example.test/pull/9"');
	});

	it('shows the current build: Ticket progress, step and round, its clock, cost and the session tail', async () => {
		record(ledgerFile(), {
			at: at.toISOString(),
			repo: 'o/r',
			feature: '272',
			ticket: '1',
			branch: 'b',
			step: 'build',
			session: 'sess',
			costUsd: 1.18,
			outcome: 'built'
		});
		const lines = Array.from({ length: 25 }, (_, i) => ({
			type: 'assistant',
			message: { content: [{ type: 'text', text: `line ${String(i + 1)}` }] }
		}));
		mkdirSync(join(root, '.factory', 'logs'), { recursive: true });
		writeFileSync(
			join(root, '.factory', 'logs', 'sess.jsonl'),
			lines.map((l) => JSON.stringify(l)).join('\n')
		);
		status().doing({
			kind: 'building',
			feature: '272',
			title: 'Custom <views>',
			ticket: '3',
			step: 'build',
			round: 1,
			rounds: 3,
			session: 'sess',
			startedAt: '2026-10-30T06:48:00.000Z',
			tickets: [
				{ id: '1', title: 'Models', state: 'built' },
				{ id: '3', title: 'Views list', state: 'building' },
				{ id: '4', title: 'Share links', state: 'waiting', why: 'waits for #3' }
			]
		});
		await open();
		const page = (await get('/')).text;
		expect(page).toContain('<span class="state">watching</span>');
		expect(page).toContain('#272');
		expect(page).toContain('Custom &#60;views&#62;');
		expect(page).toContain('data-since="2026-10-30T06:48:00.000Z"');
		// the Ticket leads by its id, as the list beside it names it, and its place follows in brackets
		expect(page).toContain('Ticket #3 (2 of 3), build, round 1 of 3');
		expect(page).not.toContain('Ticket 2 of 3');
		// and its card names the Ticket by its title, as its id says nothing of what it is
		expect(page).toContain('<p class="ticket-title">Views list</p>');
		expect(page).toContain('$1.18');
		expect(page).toContain('Views list');
		expect(page).toContain('waits for #3');
		// the newest 20 session lines, not the first five
		expect(page).toContain('line 25');
		expect(page).toContain('>line 6</span>');
		expect(page).not.toContain('>line 5</span>');
	});

	it('shows a Feedback round while it runs, and what it has cost so far', async () => {
		record(ledgerFile(), {
			at: at.toISOString(),
			repo: 'o/r',
			feature: '272',
			ticket: null,
			branch: 'b',
			step: 'feedback',
			session: 'sess',
			costUsd: 2.25,
			outcome: 'answered 1 of 1'
		});
		status().doing({
			kind: 'building',
			feature: '272',
			title: 'Custom views',
			ticket: null,
			step: 'feedback',
			round: 1,
			rounds: 3,
			session: 'sess',
			startedAt: '2026-10-30T06:48:00.000Z'
		});
		await open();
		const page = (await get('/')).text;
		expect(page).toContain('Feedback round, round 1 of 3');
		expect(page).toContain('$2.25');
	});

	it('shows a Review round while it runs, and what it has cost so far', async () => {
		record(ledgerFile(), {
			at: at.toISOString(),
			repo: 'o/r',
			feature: '272',
			ticket: null,
			branch: 'b',
			step: 'reviewRound',
			session: 'sess',
			costUsd: 1.75,
			outcome: 'fixed'
		});
		status().doing({
			kind: 'building',
			feature: '272',
			title: 'Custom views',
			ticket: null,
			step: 'reviewRound',
			round: 2,
			rounds: 2,
			session: 'sess',
			startedAt: '2026-10-30T06:48:00.000Z'
		});
		await open();
		const page = (await get('/')).text;
		expect(page).toContain('Review round, round 2 of 2');
		expect(page).not.toContain('reviewRound');
		expect(page).toContain('$1.75');
	});

	it('shows a Pull-check fix round while it runs, and what it has cost so far', async () => {
		record(ledgerFile(), {
			at: at.toISOString(),
			repo: 'o/r',
			feature: '272',
			ticket: null,
			branch: 'b',
			step: 'pullChecks',
			session: 'sess',
			costUsd: 1.5,
			outcome: 'pull checks 1'
		});
		status().doing({
			kind: 'building',
			feature: '272',
			title: 'Custom views',
			ticket: null,
			step: 'pullChecks',
			round: 1,
			rounds: 2,
			session: 'sess',
			startedAt: '2026-10-30T06:48:00.000Z'
		});
		await open();
		const page = (await get('/')).text;
		expect(page).toContain('<span class="state">watching</span>');
		expect(page).toContain('Pull-check fix, round 1 of 2');
		// the Step's key is no word the page says (a Your move row's icon rule names the Cause of that key in the stylesheet)
		expect(page).not.toContain('pullChecks');
		expect(page).toContain('$1.50');
	});

	it('shows a Conflict fix while it runs, and what it has cost so far', async () => {
		record(ledgerFile(), {
			at: at.toISOString(),
			repo: 'o/r',
			feature: '272',
			ticket: null,
			branch: 'b',
			step: 'conflicts',
			session: 'sess',
			costUsd: 1.25,
			outcome: 'conflicts 1'
		});
		status().doing({
			kind: 'building',
			feature: '272',
			title: 'Custom views',
			ticket: null,
			step: 'conflicts',
			round: 1,
			rounds: 3,
			session: 'sess',
			startedAt: '2026-10-30T06:48:00.000Z'
		});
		await open();
		const page = (await get('/')).text;
		expect(page).toContain('Conflict fix, round 1 of 3');
		expect(page).not.toContain('>conflicts<');
		expect(page).toContain('$1.25');
	});

	it("counts the Feature's elapsed time from its start, not the step's", async () => {
		status().doing({
			kind: 'building',
			feature: '272',
			ticket: null,
			step: 'review',
			round: null,
			rounds: null,
			session: null,
			featureStartedAt: '2026-10-30T06:00:00.000Z',
			startedAt: '2026-10-30T06:40:00.000Z'
		});
		await open();
		expect((await get('/')).text).toContain('data-since="2026-10-30T06:00:00.000Z"');
	});

	it('says under --watch that the next poll comes after the Feature being built', async () => {
		const building = {
			kind: 'building',
			feature: '272',
			ticket: null,
			step: 'setup',
			round: null,
			rounds: null,
			session: null,
			startedAt: at.toISOString()
		} as const;
		status(true).doing(building);
		await open();
		expect((await get('/')).text).toContain('next poll after #272');
		status(false).doing(building);
		expect((await get('/')).text).not.toContain('next poll');
	});

	it("counts its own clocks in the browser with the terminal's formatting", async () => {
		await open();
		const page = (await get('/')).text;
		const script = page.split('<script>')[2]?.split('</script>')[0] ?? '';
		const now = Date.parse('2026-10-30T08:00:00.000Z');
		const since = { dataset: { since: '2026-10-30T06:57:55.000Z' }, textContent: '' };
		const until = { dataset: { until: '2026-10-30T08:01:12.000Z' }, textContent: '' };
		runInStandIn(script, {
			matchMedia: noMedia,
			document: {
				getElementById: () => ({ dataset: {} }),
				querySelectorAll: (q: string) => (q.includes('since') ? [since] : [until])
			},
			Idiomorph,
			EventSource: function EventSource() {
				return {};
			},
			setInterval: () => 0,
			Date: { now: () => now, parse: Date.parse }
		});
		expect([since.textContent, until.textContent]).toEqual(['1h 02m', '1:12']);
	});

	it('lists what waits on you, and says so when the Tracker cannot list Features', async () => {
		const file = status();
		file.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		file.refreshed([], {
			items: [{ kind: 'feature', id: '268', title: 'Webhook retries', why: 'needs info' }],
			trackerCannotList: false
		});
		await open();
		let page = (await get('/')).text;
		expect(page).toContain('Waiting on you');
		expect(page).toContain('Webhook retries');
		expect(page).toContain('needs info');
		file.refreshed([], { items: [], trackerCannotList: true });
		page = (await get('/')).text;
		expect(page).toContain('not available from this Tracker');
	});

	it('shows a failure with why, a title when the event has one, and never links a non-http url', async () => {
		const file = status();
		file.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		file.happened({ kind: 'failed', feature: '249', why: 'check red' });
		file.happened({ kind: 'pull', feature: '259', url: 'javascript:alert(1)' });
		const written = z
			.looseObject({
				recent: z.array(z.looseObject({ feature: z.string(), title: z.string().optional() }))
			})
			.parse(JSON.parse(readFileSync(join(root, '.factory', 'status.json'), 'utf8')));
		for (const e of written.recent) if (e.feature === '249') e.title = 'Auth rewrite';
		writeFileSync(join(root, '.factory', 'status.json'), JSON.stringify(written));
		await open();
		const page = (await get('/')).text;
		expect(page).toContain('Auth rewrite');
		expect(page).toContain('failed: check red');
		expect(page).not.toContain('href="javascript');
	});

	it('changes nothing of its own: only GET and HEAD are answered, and only /, /events and /sessions/ID (the Fleet’s two writes are in ui-fleet-actions.spec.ts)', async () => {
		await open();
		for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
			expect((await get('/', method)).status).toBe(405);
		}
		expect((await get('/events', 'POST')).status).toBe(405);
		expect((await get('/status.json')).status).toBe(404);
		expect((await get('/', 'HEAD')).status).toBe(200);
	});

	it('refuses a request whose Host is not this machine, so a rebound DNS name reads nothing', async () => {
		await open();
		const got = await new Promise<number>((done) => {
			const req = request(
				{ host: '127.0.0.1', port: ui?.port, path: '/', headers: { host: 'evil.example' } },
				(res) => {
					res.resume();
					done(res.statusCode ?? 0);
				}
			);
			req.end();
		});
		expect(got).toBe(403);
	});
});

describe('nightjar ui reads the Tracker', () => {
	// each read a minute would bring, which a spec calls itself instead of waiting
	let minutes: { ms: number; read: () => void }[];
	let reads: number;
	beforeEach(() => {
		minutes = [];
		reads = 0;
	});
	const every = (ms: number, read: () => void) => {
		minutes.push({ ms, read });
		return () => {};
	};
	// #1 with the Go and two Tickets, one closed; #4 a lone issue that needs info
	const fakeTracker = () =>
		new FakeTracker('ann', () => at)
			.add({
				id: '1',
				title: 'Saved filters',
				assignees: ['ann'],
				signals: ['go'],
				children: ['2', '3']
			})
			.add({ id: '2', title: 'Model', open: false })
			.add({ id: '3', title: 'View' })
			.add({ id: '4', title: 'Audit log', assignees: ['ann'], signals: ['needsInfo'] });
	const readsOf = (
		tracker: ReadingTracker,
		fail: () => boolean = () => false,
		fault = 'gh: Bad Gateway (HTTP 502)'
	) => {
		const read = listsFrom(
			() => Promise.resolve({ tracker, person: 'ann' }),
			() => at
		);
		return (): Promise<Upcoming> => {
			reads += 1;
			return fail() ? Promise.reject(new Error(fault)) : read();
		};
	};
	const openOn = async (tracker: () => Promise<Upcoming>) => {
		ui = await startUi({
			root,
			port: 0,
			now: () => at,
			alive: () => alive,
			tracker,
			every,
			env: {}
		});
		return ui;
	};
	const page = async () => (await get('/')).text;
	// the page once its first read of the Tracker has ended
	const read = async () => {
		await vi.waitFor(async () => expect(await page()).not.toContain('reading the Tracker'));
		return page();
	};
	const board = (html: string) => atTable(html)[0] ?? '';
	const mat = (html: string, state: string) =>
		board(html).split(`<section class="mat" data-state="${state}"`)[1]?.split('<section')[0] ?? '';

	it('shows the Queue and Waiting on you while nightjar is off, and when it read them', async () => {
		const tracker = fakeTracker();
		const before = structuredClone([...tracker.items.values()]);
		await openOn(readsOf(tracker));
		const html = await read();
		expect(html).toContain('<span class="state" data-yours>off</span>');
		expect(html).not.toContain('not known while nightjar is off');
		expect(mat(html, 'queue')).toContain('Saved filters');
		expect(mat(html, 'queue')).toContain('1 of 2 Tickets built');
		expect(mat(html, 'waiting')).toContain('Audit log');
		expect(mat(html, 'waiting')).toContain('needs info');
		expect(html).toMatch(/your move<\/span> <b data-moves="1">1<\/b>/);
		expect(html).toContain(`Tracker read <time datetime="${at.toISOString()}">`);
		// the Table and Overview read the same lists
		expect(atTable(html)[1]).toContain('data-title="Saved filters"');
		expect(html.split('<div class="overview">')[1]).toContain('Audit log');
		// read-only: nothing on the Tracker changed
		expect([...tracker.items.values()]).toEqual(before);
	});

	it('names a Feature on its Logbook page by the title the Board read from the Tracker', async () => {
		// nothing under .factory/ names #4: only the Tracker's Waiting on you does
		await openOn(readsOf(fakeTracker()));
		await read();
		const logbook = (await get('/features/4')).text;
		expect(logbook).toContain('<h1><b>#4</b> Audit log</h1>');
		// a list names it, so it is a Feature with nothing built yet, not one Nightjar knows nothing of
		expect(logbook).toContain('Nightjar has recorded nothing for this Feature yet.');
		expect(logbook).toContain('<title>nightjar: Audit log, Logbook of #4</title>');
		// and its live stream draws the same heading
		const events = await fetch(`http://127.0.0.1:${String(ui?.port)}/features/4/events`);
		const reader = defined(events.body, 'event stream').getReader();
		expect(await nextPanels(reader)).toContain('<h1><b>#4</b> Audit log</h1>');
		await reader.cancel();
		// a Feature no source names leads by its id alone
		expect((await get('/features/9')).text).toContain('<h1>#9</h1>');
	});

	it('draws the Steps bar of a Feature the Preflight stopped on its Waiting on you card and its row', async () => {
		// a stop leaves no pull or failure event, so the bar reads the ledger: the Feature's last Session is the Preflight's
		record(ledgerFile(), {
			at: at.toISOString(),
			repo: 'o/r',
			feature: '4',
			ticket: null,
			branch: 'b',
			step: 'preflight',
			session: 'p',
			costUsd: 0.35,
			outcome: 'questions',
			answer: 'questions'
		});
		await openOn(readsOf(fakeTracker()));
		const html = await read();
		const stopped =
			'<li class="seg stopped" title="Preflight: stopped the build, answered questions, 1 Session, $0.35">';
		const notBuilt = '<li class="seg notReached" title="Tickets: not reached, no Session">';
		expect(mat(html, 'waiting')).toContain('aria-label="Steps bar of its last run"');
		expect(mat(html, 'waiting')).toContain(stopped);
		expect(mat(html, 'waiting')).toContain(notBuilt);
		expect(mat(html, 'waiting')).toContain('stopped in Preflight');
		expect(atTable(html)[1]).toContain(stopped);
		// a Feature with no Preflight Session has no bar, as before
		expect(mat(html, 'queue')).not.toContain('stepsbar');
	});

	describe("a Waiting on you card and the Feature's Status note", () => {
		const sentences = {
			waiting: 'The Review still asks for changes.',
			building: 'Ticket 1 of 2: Model'
		};
		const waitingNote = (state: 'waiting' | 'building' = 'waiting') =>
			statusNoteText({
				state,
				sentence: sentences[state],
				tickets: [],
				pull: null,
				next: [
					'Read the issues above and fix the ones that are right on the branch.',
					'Then hand it back: add `go`.'
				],
				earlier: [],
				logbook: { feature: '4', session: null }
			});
		const cardOf = (html: string) => {
			const articles = board(html).split('<article').slice(1);
			return articles.find((a) => a.includes('Audit log')) ?? '';
		};

		it("shows the note's reason and Next step when status.json has no hand-back", async () => {
			const tracker = fakeTracker();
			await tracker.statusNote('4', waitingNote());
			const before = structuredClone([...tracker.items.values()]);
			const writes = vi.spyOn(tracker, 'comment');
			const notes = vi.spyOn(tracker, 'statusNote');
			await openOn(readsOf(tracker));
			const html = await read();
			const card = cardOf(html);
			expect(card).toContain('<p class="cause">The Review still asks for changes.</p>');
			// the first Next step in view; the rest is in the drawer, numbered as the comment numbers it
			expect(card).toContain(
				'<div class="nexts"><p class="first"><span>Next step</span> Read the issues in Nightjar&#39;s comment on the Tracker and fix the ones that are right on the branch.</p></div>'
			);
			expect(card).not.toContain('more step');
			const drawer =
				html.split('<div data-drawer="4">')[1]?.split('<section class="where">')[0] ?? '';
			expect(drawer).toContain('<p class="cause">The Review still asks for changes.</p>');
			expect(drawer).toContain(
				'<p class="dline">Read the issues in Nightjar&#39;s comment on the Tracker and fix the ones that are right on the branch.</p>'
			);
			expect(card).not.toContain('no reason recorded');
			// read-only: the page wrote nothing to the Tracker
			expect(writes).not.toHaveBeenCalled();
			expect(notes).not.toHaveBeenCalled();
			expect([...tracker.items.values()]).toEqual(before);
		});

		it("takes the note's words over a hand-back in status.json", async () => {
			const tracker = fakeTracker();
			await tracker.statusNote('4', waitingNote());
			status().happened({ kind: 'failed', feature: '4', why: 'check red', next: ['Old step.'] });
			await openOn(readsOf(tracker));
			const card = cardOf(await read());
			expect(card).toContain('The Review still asks for changes.');
			expect(card).not.toContain('check red');
			expect(card).not.toContain('Old step.');
		});

		it("says the first Open issue a run recorded in place of the note's reason, and keeps the reason without one", async () => {
			const tracker = fakeTracker();
			await tracker.statusNote('4', waitingNote());
			status().happened({
				kind: 'needs-info',
				feature: '4',
				ticket: null,
				why: 'its Review still asks for changes',
				open: [
					{ axis: 'spec', text: 'The empty case is missing', fix: 'agent' },
					{ axis: 'standards', text: 'Pick a cache size', fix: 'person' },
					{ axis: 'spec', text: 'A third thing', fix: 'agent' }
				]
			});
			await openOn(readsOf(tracker));
			const card = cardOf(await read());
			// the Tracker's note has no Open issues, so the run's are merged into it
			expect(card).toContain(
				'<p class="cause open-issue">Spec: The empty case is missing +2 more</p>'
			);
			expect(card).not.toContain('<p class="cause">The Review still asks for changes.</p>');
		});

		it('leads a Review’s card to the Feature page, where a person has Choices to pick from, before its pull request', async () => {
			const tracker = fakeTracker();
			await tracker.statusNote(
				'4',
				statusNoteText({
					state: 'waiting',
					sentence: sentences.waiting,
					cause: 'review',
					tickets: [],
					pull: null,
					next: ['Settle it.'],
					earlier: [],
					logbook: { feature: '4', session: null }
				})
			);
			const choices = [
				{ letter: 'A', label: 'Keep it', consequence: 'Nothing changes.', recommended: true }
			];
			status().happened({
				kind: 'needs-info',
				feature: '4',
				ticket: null,
				why: 'its Review still asks for changes',
				cause: 'review',
				open: [{ text: 'Pick a cache size', fix: 'person', choices }]
			});
			await openOn(readsOf(tracker));
			const card = cardOf(await read());
			expect(card).toContain('<a class="act" href="/features/4?from=board">Pick a Choice</a>');
			// an issue with no Choices has nothing to pick on the page
			status().happened({
				kind: 'needs-info',
				feature: '4',
				ticket: null,
				why: 'its Review still asks for changes',
				cause: 'review',
				open: [{ text: 'Pick a cache size', fix: 'person' }]
			});
			expect(cardOf(await read())).not.toContain('Pick a Choice');
			// one a Session can fix asks nothing: the card gives the Go, in the words its page has
			status().happened({
				kind: 'needs-info',
				feature: '4',
				ticket: null,
				why: 'its Review still asks for changes',
				cause: 'review',
				open: [{ text: 'No test', fix: 'agent' }]
			});
			const ready = cardOf(await read());
			expect(ready).toContain('Ready for the Go: a Session can fix what the Review left open.');
			expect(ready).not.toContain('Settle');
		});

		it("keeps the note's reason when the run recorded no Open issues", async () => {
			const tracker = fakeTracker();
			await tracker.statusNote('4', waitingNote());
			status().happened({
				kind: 'needs-info',
				feature: '4',
				ticket: null,
				why: 'its Review still asks for changes'
			});
			await openOn(readsOf(tracker));
			const card = cardOf(await read());
			expect(card).toContain('<p class="cause">The Review still asks for changes.</p>');
			expect(card).not.toContain('open-issue');
		});

		const handBack = () =>
			status().happened({
				kind: 'failed',
				feature: '4',
				why: 'check red',
				next: ['Fix the check.']
			});

		it('falls back to status.json when there is no note', async () => {
			handBack();
			await openOn(readsOf(fakeTracker()));
			const card = cardOf(await read());
			expect(card).toContain('<p class="cause">check red</p>');
			expect(card).toContain('Fix the check.');
		});

		it('falls back to status.json when the note is in another state', async () => {
			const tracker = fakeTracker();
			await tracker.statusNote('4', waitingNote('building'));
			handBack();
			await openOn(readsOf(tracker));
			const card = cardOf(await read());
			expect(card).toContain('<p class="cause">check red</p>');
			expect(card).not.toContain('Ticket 1 of 2');
		});

		it("heads the card with the note's Cause, above the reason it shows", async () => {
			const tracker = fakeTracker();
			await tracker.statusNote(
				'4',
				statusNoteText({
					state: 'waiting',
					sentence: sentences.waiting,
					cause: 'review',
					tickets: [],
					pull: null,
					next: ['Settle it.'],
					earlier: [],
					logbook: { feature: '4', session: null }
				})
			);
			await openOn(readsOf(tracker));
			const card = cardOf(await read());
			expect(card).toContain(
				'<p class="causelabel">Review not satisfied</p><p class="cause">The Review still asks for changes.</p>'
			);
		});

		it('heads the card with the Cause status.json recorded when there is no note', async () => {
			status().happened({
				kind: 'failed',
				feature: '4',
				why: 'git commit failed: error: 1Password: agent returned an error',
				cause: 'machine'
			});
			await openOn(readsOf(fakeTracker()));
			const card = cardOf(await read());
			expect(card).toContain('<p class="causelabel">Machine problem</p>');
			expect(card.indexOf('Machine problem')).toBeLessThan(card.indexOf('git commit failed'));
		});

		it('says a recorded Cause once: no Signal name or last build failed beside it, its move in what to do, and no Open the Feature', async () => {
			status().happened({
				kind: 'needs-info',
				feature: '4',
				ticket: null,
				why: 'git commit failed: error: 1Password: agent returned an error',
				cause: 'machine'
			});
			await openOn(readsOf(fakeTracker()));
			const card = cardOf(await read());
			expect(card).toContain('<p class="causelabel">Machine problem</p>');
			expect(card).toContain('<i class="egg need"></i><span>what to do</span></button>');
			expect(card).not.toContain('last build failed');
			// the Table's row says it in the same words, not the Signal's name
			const row =
				(await read())
					.split('<div class="table">')[1]
					?.split('data-id="4"')[1]
					?.split('</tr>')[0] ?? '';
			expect(row).toContain(
				'<span class="clip" title="Machine problem: git commit failed: error: 1Password: agent returned an error">'
			);
			expect(row).not.toContain('needs info');
			expect(card).toContain(
				'<li>Fix what failed on the machine that ran Nightjar (its setup, git, signing or the sandbox).</li>'
			);
			expect(card).not.toContain('Answer in a comment');
			expect(card).not.toContain('Open the Feature');
		});

		it('heads the card with unknown for a note or a hand-back from before Causes were, never reading the reason', async () => {
			const tracker = fakeTracker();
			await tracker.statusNote('4', waitingNote());
			await openOn(readsOf(tracker));
			expect(cardOf(await read())).toContain('<p class="causelabel">Cause unknown</p>');
		});

		it('heads the card with unknown when nothing recorded a Cause, as a status.json from an older run', async () => {
			status().happened({ kind: 'needs-info', feature: '4', ticket: null, why: 'the network' });
			await openOn(readsOf(fakeTracker()));
			const card = cardOf(await read());
			expect(card).toContain('<p class="causelabel">Cause unknown</p>');
			expect(card).not.toContain('Passing fault');
		});

		it('says no reason is recorded when neither the note nor status.json has one', async () => {
			await openOn(readsOf(fakeTracker()));
			const html = await read();
			expect(cardOf(html)).toContain('no reason recorded; see its comments on the Tracker');
		});

		it("falls back when the Tracker's comments cannot be read", async () => {
			const fake = fakeTracker();
			await fake.statusNote('4', waitingNote());
			const tracker: ReadingTracker = {
				assignedFeatures: (p) => fake.assignedFeatures(p),
				waitingOn: (p) => fake.waitingOn(p),
				me: () => fake.me(),
				comments: () => Promise.reject(new Error('gh: Bad Gateway (HTTP 502)'))
			};
			await openOn(readsOf(tracker));
			const html = await read();
			expect(cardOf(html)).toContain('no reason recorded');
			expect(html).not.toContain('could not read the Tracker');
		});
	});

	it('takes a Feature off Waiting on you once it builds, before the next read says so', async () => {
		const tracker = fakeTracker();
		await openOn(readsOf(tracker));
		await read();
		status(true).doing({
			kind: 'building',
			feature: '4',
			title: 'Audit log',
			ticket: null,
			step: 'setup',
			round: 1,
			rounds: 3,
			session: null,
			startedAt: at.toISOString()
		});
		await vi.waitFor(async () => expect(mat(await page(), 'building')).toContain('Audit log'));
		const html = await page();
		expect(mat(html, 'waiting')).not.toContain('Audit log');
		expect(html).toMatch(/your move<\/span> <b data-moves="0">0<\/b>/);
	});

	it('reads on open and then once a minute, never on a change under .factory/', async () => {
		const tracker = fakeTracker();
		await openOn(readsOf(tracker));
		await read();
		expect(reads).toBe(1);
		expect(minutes.map((m) => m.ms)).toEqual([TRACKER_EVERY_MS]);
		expect(TRACKER_EVERY_MS).toBe(60_000);
		status().doing({ kind: 'idle', nextPollAt: at.toISOString() });
		await vi.waitFor(async () => expect(await page()).toContain('<span class="state">idle'));
		tracker.add({ id: '5', title: 'Reports', assignees: ['ann'], signals: ['go'] });
		await new Promise((done) => setTimeout(done, 100));
		expect(reads).toBe(1);
		expect(await page()).not.toContain('Reports');
		minutes[0]?.read();
		await vi.waitFor(async () => expect(mat(await page(), 'queue')).toContain('Reports'));
		expect(reads).toBe(2);
	});

	it('says when its read in flight has ended, so a caller need not poll the page', async () => {
		let release = () => {};
		const held = new Promise<void>((done) => (release = done));
		const read = readsOf(fakeTracker());
		const opened = await openOn(() => held.then(read));
		let ended = false;
		const reading = opened.trackerRead().then(() => (ended = true));
		await new Promise((done) => setTimeout(done, 50));
		expect(ended).toBe(false);
		expect(await page()).toContain('reading the Tracker');
		release();
		await reading;
		expect(await page()).toContain('Saved filters');
		expect(await page()).not.toContain('reading the Tracker');
	});

	it('says its read has ended at once when it has no Tracker', async () => {
		ui = await startUi({ root, port: 0, now: () => at, alive: () => alive, env: {} });
		await ui.trackerRead();
	});

	it('keeps the last lists when a read fails, marked with their age, and stays up', async () => {
		let down = false;
		await openOn(readsOf(fakeTracker(), () => down));
		await read();
		down = true;
		minutes[0]?.read();
		await vi.waitFor(async () => expect(await page()).toContain('Bad Gateway'));
		const got = await get('/');
		expect(got.status).toBe(200);
		expect(mat(got.text, 'queue')).toContain('Saved filters');
		expect(mat(got.text, 'waiting')).toContain('Audit log');
		const header = got.text.split('<header>')[1]?.split('</header>')[0] ?? '';
		expect(header).toContain('class="read stale"');
		expect(header).toContain(
			`Could not read the Tracker since <time datetime="${at.toISOString()}">`
		);
		// the next read that goes well clears the mark
		down = false;
		minutes[0]?.read();
		await vi.waitFor(async () => expect(await page()).not.toContain('Bad Gateway'));
	});

	it('says a read that failed in one sentence in the header, which opens to a lost connection in a few words', async () => {
		const lost =
			'gh could not list the assigned issues: Get "https://api.github.com/repos/o/app/issues": dial tcp 4.225.11.201:443: connect: network is unreachable';
		let down = false;
		await openOn(readsOf(fakeTracker(), () => down, lost));
		await read();
		down = true;
		minutes[0]?.read();
		await vi.waitFor(async () => expect(await page()).toContain('no connection to api.github.com'));
		const header = (await page()).split('<header>')[1]?.split('</header>')[0] ?? '';
		const stale =
			/<details class="read stale" data-key="read-tracker">.*?<\/details>/.exec(header)?.[0] ?? '';
		expect(stale).toContain('<summary>Could not read the Tracker since <time');
		expect(stale).toContain(
			'</summary><p>gh could not list the assigned issues: no connection to api.github.com</p>'
		);
	});

	it('says why when no read has gone well yet, in place of the lists', async () => {
		await openOn(readsOf(fakeTracker(), () => true));
		const html = await read();
		expect(mat(html, 'queue')).toContain('could not read the Tracker: gh: Bad Gateway');
		expect(mat(html, 'waiting')).toContain('could not read the Tracker');
		expect(html).not.toContain('not known while nightjar is off');
	});

	it('still says Waiting on you is not available from a Tracker without waitingOn', async () => {
		const fake = fakeTracker();
		const tracker: ReadingTracker = { assignedFeatures: (p) => fake.assignedFeatures(p) };
		await openOn(readsOf(tracker));
		const html = await read();
		expect(mat(html, 'waiting')).toContain('not available from this Tracker');
		expect(mat(html, 'queue')).toContain('Saved filters');
		// no counts from a Tracker that cannot count
		expect(mat(html, 'queue')).not.toContain('Tickets');
	});

	it("shows the person's Shelf while nightjar is off, and says so when the Tracker cannot list it", async () => {
		const fake = fakeTracker().add({ id: '6', title: 'Old idea', assignees: ['ann'] });
		await openOn(readsOf(fake));
		const html = await read();
		expect(mat(html, 'shelf')).toContain('Old idea');
		expect(mat(html, 'shelf')).toContain('Lone issue');
		expect(html.split('<div class="overview">')[1]).toContain('Old idea');
		await ui?.close();
		const without: ReadingTracker = {
			assignedFeatures: (p) => fake.assignedFeatures(p),
			waitingOn: (p) => fake.waitingOn(p)
		};
		await openOn(readsOf(without));
		const bare = await read();
		expect(mat(bare, 'shelf')).toContain('Shelf is not available from this Tracker');
		expect(mat(bare, 'queue')).toContain('Saved filters');
	});

	it("takes the Tracker's lists over status.json's, keeps the run's waiting Tickets, and queues no Feature being built", async () => {
		const file = status();
		file.refreshed([{ id: '50', title: 'Old queue' }], { items: [], trackerCannotList: false });
		// while a Feature builds, status.json lists its own Tickets that wait
		file.doing({
			kind: 'building',
			feature: '1',
			title: 'Saved filters',
			ticket: '3',
			step: 'build',
			round: null,
			rounds: null,
			session: null,
			startedAt: at.toISOString(),
			tickets: [
				{ id: '3', title: 'View', state: 'building' },
				{ id: '12', title: 'Facets', state: 'waiting', why: 'needs info' }
			]
		});
		await openOn(readsOf(fakeTracker()));
		const html = await read();
		expect(html).not.toContain('Old queue');
		expect(mat(html, 'queue')).not.toContain('Saved filters');
		expect(mat(html, 'building')).toContain('Saved filters');
		expect(mat(html, 'waiting')).toContain('Audit log');
		// the building Feature's waiting Ticket sits on its Building card
		expect(mat(html, 'building')).toContain('Facets');
		expect(mat(html, 'waiting')).not.toContain('Facets');
	});

	it('answers GET and HEAD only, as before', async () => {
		await openOn(readsOf(fakeTracker()));
		await read();
		for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
			expect((await get('/', method)).status).toBe(405);
		}
		expect((await get('/', 'HEAD')).status).toBe(200);
	});

	describe('the Feature detail panel', () => {
		const openWithPanel = async (tracker: FakeTracker) => {
			const page = () => Promise.resolve({ tracker, person: 'ann', workflows: [] });
			ui = await startUi({
				root,
				port: 0,
				now: () => at,
				alive: () => alive,
				tracker: listsFrom(page, () => at),
				feature: detailFrom(page),
				every,
				env: {}
			});
			return ui;
		};

		it('opens from a Feature on Waiting on you, the Queue or the Shelf, read through a GET route when it opens', async () => {
			const tracker = fakeTracker().add({ id: '6', title: 'Old idea', assignees: ['ann'] });
			const before = structuredClone([...tracker.items.values()]);
			await openWithPanel(tracker);
			const html = await read();
			for (const [state, id] of [
				['queue', '1'],
				['waiting', '4'],
				['shelf', '6']
			] as const)
				expect(mat(html, state)).toContain(`data-feature="${id}"`);
			expect(html).toContain('<dialog id="feature"');
			const panel = await get('/feature?id=1');
			expect(panel.status).toBe(200);
			expect(panel.text).toContain('class="fold tickets"');
			expect(panel.text).toContain('Model');
			expect(panel.text).toContain('<details class="criteria">');
			// the Ticket contract check, as `nightjar doctor` runs it
			expect(panel.text).toMatch(/\d+ of \d+ open Tickets? meets? the Ticket contract/);
			const lone = await get('/feature?id=4');
			expect(lone.text).toContain('Lone issue');
			// read-only: nothing on the Tracker changed
			expect([...tracker.items.values()]).toEqual(before);
		});

		it('shows an error in the panel when the read fails, and still answers nothing but GET and HEAD', async () => {
			await openWithPanel(fakeTracker());
			await read();
			const missing = await get('/feature?id=404');
			expect(missing.status).toBe(502);
			expect(missing.text).toContain('could not read #404 from the Tracker');
			for (const method of ['POST', 'PUT', 'DELETE', 'PATCH'])
				expect((await get('/feature?id=1', method)).status).toBe(405);
			expect((await get('/feature?id=1', 'HEAD')).status).toBe(200);
		});

		describe('the Logbook section', () => {
			const minute = (m: number) => new Date(at.getTime() + m * 60_000).toISOString();
			const note = (m: number, entry: Decision & Place) =>
				fileLogbook(root).write({ at: minute(m), feature: '1', ...entry });
			const ran = (m: number, over: Partial<Parameters<typeof record>[1]> = {}) =>
				record(ledgerFile(), {
					at: minute(m),
					repo: 'o/app',
					feature: '1',
					ticket: '3',
					branch: 'factory/1-saved-filters',
					step: 'build',
					session: 'sess-1',
					costUsd: 1.5,
					outcome: 'built',
					durationMs: 125_000,
					...over
				});
			// a build that has ended: a Ticket built after a red check and a fix round, then the Review, then the draft pull request
			const seed = () => {
				mkdirSync(join(root, '.factory', 'logs'), { recursive: true });
				writeFileSync(
					join(root, '.factory', 'logs', 'sess-1.jsonl'),
					JSON.stringify({
						type: 'assistant',
						message: { content: [{ type: 'text', text: 'Reading <script>alert(1)</script>' }] }
					})
				);
				note(0, {
					kind: 'buildStarted',
					by: 'go',
					branch: 'factory/1-saved-filters',
					workflow: null
				});
				ran(4);
				note(4, {
					kind: 'checkRed',
					report: 'lint: 1 problem',
					round: 1,
					rounds: 3,
					ticket: '3',
					session: 'sess-1'
				});
				ran(6, { step: 'fix', outcome: 'round 1', costUsd: 0.5 });
				note(7, { kind: 'ticketBuilt', commit: 'abc1234', ticket: '3' });
				ran(9, {
					ticket: null,
					step: 'review',
					session: 'sess-2',
					outcome: 'approve',
					costUsd: 1
				});
				note(9, {
					kind: 'review',
					verdict: 'approve',
					summary: 'Reads well.',
					issues: [],
					session: 'sess-2'
				});
				note(10, { kind: 'pullOpened', url: 'https://example.test/pull/9', created: true });
			};
			const panel = async (id = '1') => {
				await openWithPanel(fakeTracker());
				await read();
				return get(`/feature?id=${id}`);
			};

			it("shows a Feature's Sessions and Nightjar's decisions in order, after its Tickets, once its build has ended", async () => {
				seed();
				const got = await panel();
				expect(got.status).toBe(200);
				const html = got.text;
				expect(html.indexOf('class="fold tickets"')).toBeLessThan(
					html.indexOf('class="fold logbook"')
				);
				expect(html).toContain('<p class="meta">3 Sessions, $3.00</p>');
				const where = (s: string) => {
					const i = html.indexOf(s);
					expect(i, s).toBeGreaterThan(-1);
					return i;
				};
				const order = [
					'Build started by the Go on factory/1-saved-filters',
					'Open the build Session',
					'Check red, so fix round 1 of 3',
					'Open the fix round Session',
					'Ticket built in commit abc1234',
					'Open the Review Session',
					'Review approved: Reads well.',
					'Draft pull request opened'
				].map(where);
				expect(order).toEqual([...order].sort((a, b) => a - b));
				// each Session's kind, outcome and cost
				const build = html.split('<li class="session">')[1] ?? '';
				for (const field of [
					'<dt>Kind</dt><dd>build</dd>',
					'<dt>Outcome</dt><dd>built</dd>',
					'<dt>Cost</dt><dd>$1.50</dd>'
				])
					expect(build).toContain(field);
				expect(build).toMatch(/<dt>Ticket<\/dt><dd>(<a[^>]*>)?#3/);
				expect(html).toContain('<dt>Ticket</dt><dd>the whole Feature</dd>');
				// no Transcript text in the panel itself, and a link to the Logbook's own page
				expect(html).not.toContain('Reading');
				expect(html).toContain('href="/features/1"');
			});

			it("opens a Session's Transcript from its entry in a tab of its own, escaped, and serves only that Session's Transcript", async () => {
				seed();
				const html = (await panel()).text;
				expect(html).toContain(
					'<a class="open" href="/sessions/sess-1" target="_blank" rel="noopener">Open the build Session</a>'
				);
				const session = await get('/sessions/sess-1');
				expect(session.status).toBe(200);
				expect(session.text).toContain('Reading &#60;script&#62;alert(1)&#60;/script&#62;');
				expect(session.text).not.toContain('<script>alert(1)');
				// the review Session has no Transcript on this machine: not found, and no other file read in its place
				expect((await get('/sessions/sess-2')).status).toBe(404);
				expect((await get('/sessions/..%2Fruns')).status).toBe(400);
			});

			it('shows the Logbook beside a failed read of the Tracker, as it lives on this machine', async () => {
				// a Feature the Tracker does not have, whose build the ledger still remembers
				ran(12, { feature: '404', session: 'sess-9' });
				const got = await panel('404');
				expect(got.status).toBe(502);
				expect(got.text).toContain('could not read #404 from the Tracker');
				expect(got.text).toContain('class="fold logbook"');
				expect(got.text).toContain('Open the build Session');
			});

			it('says plainly that nothing is recorded for a Feature with no Sessions', async () => {
				seed();
				const got = await panel('4');
				expect(got.text).toContain(
					'<p class="empty">Nightjar has recorded nothing for this Feature on this machine.</p>'
				);
				expect(got.text).not.toContain('class="book"');
			});
		});

		it('has no route when the page reads no Feature', async () => {
			await openOn(readsOf(fakeTracker()));
			const html = await read();
			// a title may still open the drawer (its Standing needs no Tracker), but reads no spec or Tickets
			expect(html).not.toContain('data-read');
			expect((await get('/feature?id=1')).status).toBe(404);
		});
	});
});

// The next server-sent event of a stream, as the panels it carries.
async function nextPanels(reader: ReadableStreamDefaultReader<Uint8Array>): Promise<string> {
	// an update comes in as many reads as the gzip was cut into
	const decoder = new TextDecoder();
	let text = '';
	while (!text.endsWith('\n\n')) {
		const { value, done } = await reader.read();
		if (done) break;
		text += decoder.decode(value, { stream: true });
	}
	expect(text).toMatch(/^data: /);
	return z.string().parse(JSON.parse(text.slice('data: '.length)));
}

describe('nightjar ui events', () => {
	it('sends the panels on connect and again when a file under .factory/ changes', async () => {
		const file = status();
		file.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		await open();
		const events = await fetch(`http://127.0.0.1:${String(ui?.port)}/events`);
		expect(events.headers.get('content-type')).toBe('text/event-stream');
		const reader = defined(events.body, 'event stream').getReader();
		expect(await nextPanels(reader)).toContain('idle');
		file.happened({ kind: 'failed', feature: '12', why: 'check red' });
		const swapped = await nextPanels(reader);
		expect(swapped).toContain('failed: check red');
		// the run header's Your move count comes with each swap, so it counts the Feature that now waits
		expect(swapped.split('<!--main-->')[0]).toMatch(/your move<\/span> <b data-moves="1">1<\/b>/);
		await reader.cancel();
	});

	it('draws an open page again only when something changed, not on each slow look', async () => {
		status().doing({ kind: 'idle', nextPollAt: at.toISOString() });
		let drawings = 0;
		ui = await startUi({
			root,
			port: 0,
			now: () => at,
			alive: () => alive,
			env: {},
			// read once for each drawing
			limits: () => {
				drawings += 1;
				return { stuckMs: 600_000, costlyShare: 0.8 };
			}
		});
		const events = await fetch(`http://127.0.0.1:${String(ui.port)}/events`);
		const reader = defined(events.body, 'event stream').getReader();
		await nextPanels(reader);
		// the files the spec just wrote may still bring one
		await new Promise((done) => setTimeout(done, 1000));
		// two slow looks at the least in each stretch: one that drew would leave no stretch quiet, while a file event macOS delivers late under load spoils only its own
		let drawn = -1;
		for (let stretch = 0; stretch < 3 && drawn !== 0; stretch += 1) {
			const before = drawings;
			await new Promise((done) => setTimeout(done, 4500));
			drawn = drawings - before;
		}
		expect(drawn).toBe(0);
		// no file says the run's process died: the slow look finds it
		alive = false;
		expect(await nextPanels(reader)).toContain('stopped');
		await reader.cancel();
	}, 25_000);

	it('serves the page with the script that opens /events and ticks its own clocks', async () => {
		await open();
		const page = (await get('/')).text;
		expect(page).toContain("'/events'");
		expect(page).toContain('data-since');
	});
});

describe('nightjar ui board', () => {
	it('reads a waiting build’s card with no Ticket as the wait alone, not as Building it', () => {
		const file = status();
		file.doing({
			kind: 'building',
			feature: '5',
			title: 'Search',
			ticket: null,
			step: 'fix',
			round: 1,
			rounds: 3,
			session: null,
			startedAt: at.toISOString()
		});
		const card = () => {
			const page = String(
				renderPanels(root, readFactory(root, { alive: () => true, now: () => at }))
			);
			return page.split('<div class="board">')[1]?.split('<div class="table">')[0] ?? '';
		};
		expect(card()).toContain('<span class="sr">Building </span>');
		file.waiting('5', { run: 'check', on: 'turn', ahead: 2 });
		expect(card()).toContain('Waiting to run the check, 2 ahead');
		expect(card()).not.toContain('<span class="sr">Building </span>');
	});

	it('opens on Today, and draws a Board of six Mats with a card per Feature, and keeps Overview', async () => {
		const file = status();
		file.doing({
			kind: 'building',
			feature: '5',
			title: 'Search',
			ticket: '7',
			step: 'build',
			round: 1,
			rounds: 3,
			session: null,
			startedAt: at.toISOString(),
			tickets: [
				{ id: '6', title: 'Index', state: 'built' },
				{ id: '7', title: 'Query', state: 'building' },
				{ id: '8', title: 'Facets', state: 'waiting', why: 'needs info' }
			]
		});
		file.refreshed([{ id: '9', title: 'Exports' }], {
			items: [
				{ kind: 'feature', id: '3', title: 'Webhooks', why: 'needs a person' },
				{ kind: 'ticket', id: '8', title: 'Facets', why: 'needs info' }
			],
			trackerCannotList: false
		});
		await open();
		const page = (await get('/')).text;
		expect(page).toContain('<main id="panels" data-view="today" tabindex="-1">');
		for (const name of ['Shelf', 'Queue', 'Building', 'Waiting on you', 'Pull request', 'Merged'])
			expect(page).toContain(`<h2>${name}</h2>`);
		expect(page).toContain('Exports');
		expect(page).toContain('Ticket #7 (2 of 3), build, round 1 of 3');
		expect(page).toContain('<li class="built"><i class="egg built"></i>');
		expect(page).toContain('Webhooks');
		expect(page).toContain('Facets <small>needs info</small>');
		expect(page).toContain('<h2>Building</h2>');
		expect(page).not.toContain('Current build');
		const board = page.split('<div class="board">')[1]?.split('<div class="table">')[0] ?? '';
		const card =
			board
				.split('<article')
				.slice(1)
				.find((a) => a.includes('entry building')) ?? '';
		// one egg per Ticket: built, being built, needs a person
		expect(card).toContain(
			'<i class="slot"><i class="egg built"></i></i><i class="slot"><i class="egg building"></i></i><i class="slot"><i class="egg need"></i></i>'
		);
		expect(card).toContain('1 of 3 Tickets built now');
	});

	it("lists a building Feature's waiting Tickets on its Building card, not on a Waiting card of its own", async () => {
		const file = status(true);
		file.refreshed([], { items: [], trackerCannotList: false });
		file.doing({
			kind: 'building',
			feature: '5',
			title: 'Search',
			ticket: '7',
			step: 'build',
			round: 1,
			rounds: 3,
			session: null,
			startedAt: at.toISOString(),
			tickets: [
				{ id: '7', title: 'Query', state: 'building' },
				{ id: '8', title: 'Facets', state: 'waiting', why: 'needs info' }
			]
		});
		await open();
		const page = (await get('/')).text;
		const [board = '', rest = ''] = atTable(page);
		const table = rest.split('<div class="overview">')[0] ?? '';
		const cards = board
			.split('<article')
			.slice(1)
			.map((a) => a.split('</article>')[0] ?? '');
		expect(cards.filter((a) => a.includes('Search'))).toHaveLength(1);
		const card = cards.find((a) => a.includes('entry building')) ?? '';
		expect(card).toContain('Facets <small>needs info</small>');
		expect(page).toContain('<h2>Waiting on you</h2><i class="tally">0</i>');
		// the header counts what Today's Your move holds, so the Ticket stays on its Building card and out of the count
		expect(page).toMatch(/your move<\/span> <b data-moves="0">0<\/b>/);
		const rows = table.split('<tr ').filter((r) => r.includes('Search'));
		expect(rows).toHaveLength(1);
		expect(rows[0]).toContain('needs info');
	});

	it('keeps a Ticket that only waits its turn off the Building card and off the waiting count', async () => {
		const file = status(true);
		file.refreshed([], { items: [], trackerCannotList: false });
		file.doing({
			kind: 'building',
			feature: '5',
			title: 'Search',
			ticket: '7',
			step: 'build',
			round: 1,
			rounds: 3,
			session: null,
			startedAt: at.toISOString(),
			tickets: [
				{ id: '6', title: 'Index', state: 'built' },
				{ id: '7', title: 'Query', state: 'building' },
				{ id: '8', title: 'Facets', state: 'waiting', why: 'blocked by #7' },
				{ id: '9', title: 'Ranking', state: 'waiting', why: 'not reached' }
			]
		});
		await open();
		const page = (await get('/')).text;
		const board = atTable(page)[0] ?? '';
		const card =
			board
				.split('<article')
				.slice(1)
				.find((a) => a.includes('entry building')) ?? '';
		expect(card).not.toContain('Facets');
		expect(card).not.toContain('Ranking');
		// an egg not started, not one that needs a person
		expect(card).toContain(
			'<i class="slot"><i class="egg built"></i></i><i class="slot"><i class="egg building"></i></i><i class="slot"><i class="egg notStarted"></i></i><i class="slot"><i class="egg notStarted"></i></i>'
		);
		expect(card).not.toContain('egg need');
		// the card names the Ticket alone, and a build's first question round says nothing more
		expect(card).toContain('<span class="tk">Ticket #7 (2 of 4)</span></p>');
		expect(card).not.toContain('ticket-now');
		expect(page).toMatch(/your move<\/span> <b data-moves="0">0<\/b>/);
		// the drawer names why it waits, without saying a person is needed
		expect(page).toContain('Facets <small>blocked by #7</small>');
	});

	it('shows one Pull request card per Feature: its latest run and how many runs it had', async () => {
		const file = status();
		file.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		const url = (n: number) => `https://example.test/pull/${String(n)}`;
		file.happened({ kind: 'failed', feature: '132', title: 'Retries', why: 'check red' });
		file.happened({ kind: 'pull', feature: '147', title: 'Exports', url: url(40) });
		file.happened({ kind: 'pull', feature: '132', title: 'Retries', url: url(41) });
		file.happened({ kind: 'pull', feature: '132', title: 'Retries', url: url(42) });
		await open();
		const page = (await get('/')).text;
		const [board = '', rest = ''] = atTable(page);
		const [table = '', afterTable = ''] = rest.split('<div class="overview">');
		// the drawers' content follows the Overview
		const overview = afterTable.split('<div class="drawers"')[0] ?? '';
		const cards = board
			.split('<article')
			.slice(1)
			.filter((a) => a.includes('Retries'));
		expect(cards).toHaveLength(1);
		expect(cards[0]).toContain('pull/42"');
		expect(cards[0]).not.toContain('pull/41"');
		// its runs are counted in its drawer, and a lone run is not counted at all
		expect(cards[0]).not.toContain('recent run');
		const drawers = page.split('<div class="drawers" hidden>')[1] ?? '';
		const drawerOf = (title: string) =>
			drawers.split('<div data-drawer=').find((d) => d.includes(title)) ?? '';
		expect(drawerOf('Retries')).toContain('built in 3 recent runs');
		expect(drawerOf('Exports')).not.toContain('recent run');
		// newest first: the latest run of #132 came after #147's
		expect(board.indexOf('Retries')).toBeLessThan(board.indexOf('Exports'));
		expect(page).toContain('<h2>Pull request</h2><i class="tally">2</i>');
		expect(table.split('<tr ').filter((r) => r.includes('Retries'))).toHaveLength(1);
		expect(table).toContain('latest of 3 recent runs');
		expect(overview.split('<li>').filter((r) => r.includes('Retries'))).toHaveLength(1);
	});

	it('shows a Feature built again on one Mat, where it is now, with its earlier runs on its card', async () => {
		const file = status(true);
		const url = (n: number) => `https://example.test/pull/${String(n)}`;
		file.happened({ kind: 'pull', feature: '278', title: 'Library', url: url(40) });
		file.happened({ kind: 'pull', feature: '278', title: 'Library', url: url(41) });
		file.happened({ kind: 'failed', feature: '190', title: 'Several', why: 'push refused' });
		file.happened({ kind: 'pull', feature: '9', title: 'Exports', url: url(42) });
		file.happened({ kind: 'pull', feature: '147', title: 'Retries', url: url(43) });
		file.doing({
			kind: 'building',
			feature: '278',
			title: 'Library',
			ticket: null,
			step: 'setup',
			round: 1,
			rounds: 3,
			session: null,
			startedAt: at.toISOString()
		});
		file.refreshed([{ id: '9', title: 'Exports' }], {
			items: [{ kind: 'feature', id: '190', title: 'Several', why: 'needs info' }],
			trackerCannotList: false
		});
		await open();
		const page = (await get('/')).text;
		const [board = '', rest = ''] = atTable(page);
		const [table = '', afterTable = ''] = rest.split('<div class="overview">');
		// the drawers' content follows the Overview
		const overview = afterTable.split('<div class="drawers"')[0] ?? '';
		const cards = (title: string) =>
			board
				.split('<article')
				.slice(1)
				.map((a) => a.split('</article>')[0] ?? '')
				.filter((a) => a.includes(title));
		for (const title of ['Library', 'Several', 'Exports', 'Retries'])
			expect(cards(title)).toHaveLength(1);
		expect(cards('Library')[0]).toContain('entry building');
		expect(cards('Library')[0]).toContain('2 earlier runs');
		expect(cards('Library')[0]).toContain('pull/41"');
		expect(cards('Several')[0]).toContain('entry waiting');
		expect(cards('Several')[0]).toContain('1 earlier run, the latest failed');
		expect(cards('Exports')[0]).toContain('entry queue');
		expect(cards('Retries')[0]).toContain('entry pull');
		expect(page).toContain('<h2>Pull request</h2><i class="tally">1</i>');
		for (const title of ['Library', 'Several', 'Exports', 'Retries'])
			expect(table.split('<tr ').filter((r) => r.includes(title))).toHaveLength(1);
		expect(table.split('<tr ').find((r) => r.includes('Library'))).toContain('2 earlier runs');
		const done =
			(overview.split('<section id="pull"')[1] ?? '').split('<div class="fleet">')[0] ?? '';
		expect(done).toContain('Retries');
		expect(done).not.toContain('Library');
		// its pull request at the row's end
		expect(done).toMatch(
			/Retries<\/button> <span class="end">(<small>[^<]*<\/small> )*(<span class="pf [^]*?<\/svg>[^<]*<\/span> )*<a class="act ext"/
		);
	});

	it('shows on a Waiting card why its Ticket was handed back and the Next step, after the events moved on', async () => {
		const file = status();
		file.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		file.happened({
			kind: 'needs-info',
			feature: '3',
			ticket: '8',
			why: 'it asked 1 question, round 1',
			next: nextOf(
				ticketQuestionWords({
					lone: false,
					signals: DEFAULT_SIGNAL_NAMES,
					feature: '#3',
					questions: [{ question: 'Which file?', recommendation: 'marks.ts' }]
				})
			)
		});
		file.happened({
			kind: 'needs-info',
			feature: '3',
			ticket: null,
			why: '1 Ticket waits',
			next: [
				'Answer the questions on Ticket #8.',
				'Here, swap the label `needs-info` for `factory-go`. Nightjar then continues from the branch.'
			]
		});
		for (let t = 1; t <= 10; t++)
			file.happened({ kind: 'built', feature: '9', ticket: String(100 + t) });
		file.refreshed([], {
			items: [
				{
					kind: 'feature',
					id: '3',
					title: 'Webhooks',
					why: 'needs info',
					ticketCounts: { total: 3, closed: 0 }
				},
				{ kind: 'ticket', id: '8', title: 'Facets', why: 'needs info', feature: '3' }
			],
			trackerCannotList: false
		});
		await open();
		const page = (await get('/')).text;
		const [board = '', rest = ''] = atTable(page);
		const card =
			board
				.split('<article')
				.slice(1)
				.find((a) => a.includes('Webhooks')) ?? '';
		expect(card).toContain('<p class="cause">1 Ticket waits</p>');
		expect(card).toContain('0 of 3 Tickets built');
		expect(card).toContain(
			'Facets <small>needs info</small> <span class="reason">it asked 1 question, round 1</span>'
		);
		expect(card).toContain(
			// the questions are in the Tracker comment, not on the card, so the step says where they are
			'<p class="first"><span>Next step</span> Reply on the Tracker to the questions in Nightjar&#39;s comment.</p><details class="next" data-key="next-3-8"><summary>1 more step</summary><ol start="2"><li>Then swap the label <code>needs-info</code> for <code>ready-for-agent</code> on this Ticket,'
		);
		// the Feature's own Next step comes after the Tickets it speaks of
		const deal = card.indexOf('<span>Next step</span> Answer the questions on Ticket #8.');
		expect(deal).toBeGreaterThan(card.indexOf('Facets'));
		const row = rest.split('<tr ').find((r) => r.includes('Webhooks')) ?? '';
		expect(row).toContain('needs info: 1 Ticket waits');
	});

	it('leads a Waiting card with its Cause and what it stopped on, then the move and its action; the plain sentence and the later steps are in the drawer', async () => {
		const file = status();
		file.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		file.happened({
			kind: 'needs-info',
			feature: '3',
			ticket: null,
			why: 'git commit failed: error: 1Password: agent returned an error',
			next: ['Fix the cause named above.', 'Then hand it back: add `go`.'],
			cause: 'machine'
		});
		file.happened({
			kind: 'needs-info',
			feature: '4',
			ticket: null,
			why: 'the Review asks',
			next: [
				"Read the issues above and fix the ones that are right on the branch, or review the pull request: the Review is Nightjar's own and can be wrong."
			],
			cause: 'review'
		});
		file.happened({
			kind: 'failed',
			feature: '5',
			title: 'Broke',
			why: 'check red\n FAIL src/a.spec.ts\n Tests 1 failed'
		});
		file.refreshed([], {
			items: [
				{ kind: 'feature', id: '3', title: 'Webhooks', why: 'needs info' },
				{ kind: 'feature', id: '4', title: 'Exports', why: 'needs a person' }
			],
			trackerCannotList: false
		});
		await open();
		const page = (await get('/')).text;
		const board = atTable(page)[0] ?? '';
		const cardOf = (title: string) =>
			board
				.split('<article')
				.slice(1)
				.find((a) => a.includes(title)) ?? '';
		const under = (title: string) => cardOf(title).split('<div class="under">')[1] ?? '';
		// the Cause's label as the headline, the reason, then the one move, worded for the reason shown over it rather than for a fold; the later step is left to the drawer
		expect(under('Webhooks')).toMatch(
			/^<p class="causelabel">Machine problem<\/p><p class="cause">git commit failed: error: 1Password: agent returned an error<\/p><div class="nexts"><p class="first"><span>Next step<\/span> Fix the cause it stopped on\.<\/p><\/div>/
		);
		expect(cardOf('Webhooks')).not.toContain('could not go on');
		expect(cardOf('Webhooks')).not.toContain('more step');
		expect(cardOf('Webhooks')).not.toContain('<details class="raw"');
		// the Review's issues are in the pull request, not above the step on the card
		expect(under('Exports')).toMatch(
			/^<p class="causelabel">Review not satisfied<\/p><p class="cause">the Review asks<\/p><div class="nexts"><p class="first"><span>Next step<\/span> Read the Review&#39;s issues in the pull request and fix the ones that are right/
		);
		// a failed build with no Next step and no Cause recorded, as an older run's: unknown, then its cause's first line, the whole log folded, and the plain sentence as its move
		expect(under('Broke')).toMatch(
			/^<p class="causelabel">Cause unknown<\/p><p class="cause">check red<\/p><details class="raw" data-key="why-5"><summary>Full reason<\/summary><pre class="log-box">check red\n<span class="tx-err".*> FAIL src\/a\.spec\.ts<\/span>\n<span class="tx-err".*> Tests 1 failed<\/span><\/pre><\/details><p class="plain">Look into why the last build failed, then give the Go again\.<\/p>/
		);
		// the drawer keeps all the card leaves out: each step by its number, the whole reason under the first, the Go last
		const drawer =
			page.split('<div data-drawer="3">')[1]?.split('<section class="where">')[0] ?? '';
		expect(drawer).toContain(
			'<p class="dname">Fix the machine</p><p class="cause">git commit failed: error: 1Password: agent returned an error</p>'
		);
		expect(drawer).not.toContain('could not go on');
		expect(drawer).toMatch(
			/<p class="dline">Fix the cause it stopped on\.<\/p>.*<p class="dname">Give the Go<\/p><p class="dline">Then hand it back: add <code>go<\/code>\.<\/p>/
		);
		// the help box holds the how; the drawer said what happened
		const help = cardOf('Webhooks').split('<div class="help"')[1]?.split('</div>')[0] ?? '';
		expect(help).toContain('<ol>');
		expect(help).not.toContain('could not go on');
	});

	it('says "Another Feature has to merge first" on the card and in the drawer of a Feature handed back for its Blocking Features, with its Next step worded for the card, and keeps the answer sentence for other needs info', () => {
		const file = status();
		file.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		file.happened({
			kind: 'needs-info',
			feature: '3',
			ticket: null,
			why: 'its Tickets wait on another Feature: #471',
			next: [
				'Merge #520, then give the Go again.',
				'Then hand it back: on this Feature, remove `needs-info` and add `go` (keep it assigned to you). Nightjar builds the Feature again.'
			],
			cause: 'question',
			blocking: ['471']
		});
		file.happened({
			kind: 'needs-info',
			feature: '4',
			ticket: null,
			why: 'its Tickets wait on other Features: #471, #480, #481',
			next: ['Give #480 the Go.'],
			cause: 'question',
			blocking: ['471', '480', '481']
		});
		file.happened({
			kind: 'needs-info',
			feature: '5',
			ticket: null,
			why: 'the Preflight has questions',
			cause: 'question'
		});
		const tracker: TrackerLists = {
			last: {
				queue: [],
				waiting: [
					{ kind: 'feature', id: '3', title: 'Webhooks', why: 'needs info' },
					{ kind: 'feature', id: '4', title: 'Exports', why: 'needs info' },
					{ kind: 'feature', id: '5', title: 'Imports', why: 'needs info' }
				],
				trackerCannotList: false,
				shelf: { features: [], total: 0 },
				person: 'ann',
				at: at.toISOString()
			},
			fault: null
		};
		const page = renderPanels(
			root,
			readFactory(root, { alive: () => true, now: () => at }),
			NO_LINKS,
			tracker
		);
		const mat =
			page
				.split('<div class="table">')[0]
				?.split('<section class="mat" data-state="waiting"')[1]
				?.split('<section')[0] ?? '';
		const cardOf = (title: string) =>
			mat
				.split('<article')
				.slice(1)
				.find((a) => a.includes(title)) ?? '';
		const rowOf = (title: string) =>
			page
				.split('<article class="yrow"')
				.slice(1)
				.find((a) => a.includes(title)) ?? '';
		const drawerOf = (id: string) =>
			page.split(`<div data-drawer="${id}">`)[1]?.split('<section class="where">')[0] ?? '';
		const one = 'Another Feature has to merge first: see to Feature #471, then give the Go again.';
		const several =
			'Other Features have to merge first: see to Features #471, #480 and #481, then give the Go again.';
		expect(cardOf('Webhooks')).toContain(`<p class="cause">${one}</p>`);
		expect(cardOf('Webhooks')).not.toContain('its Tickets wait on');
		// in the drawer the Go is a step of its own, after this one
		expect(drawerOf('3')).toContain('Another Feature has to merge first: see to Feature #471.</p>');
		expect(cardOf('Exports')).toContain(`<p class="cause">${several}</p>`);
		expect(drawerOf('4')).toContain(
			'Other Features have to merge first: see to Features #471, #480 and #481.</p>'
		);
		// the Next step's line says what each id is, as the card shows it on its own
		expect(cardOf('Webhooks')).toContain(
			'<span>Next step</span> Merge pull request #520, then give the Go again.'
		);
		expect(cardOf('Exports')).toContain('<span>Next step</span> Give Feature #480 the Go.');
		// Today's Your move row says it too, and not "Answer the questions"
		expect(rowOf('Webhooks')).toContain(`<p class="move">${one}</p>`);
		// other needs info says its Cause's label, then its Cause's move after it, so it reads without a tooltip
		expect(rowOf('Imports')).toContain(
			'<span class="cdo">Answer the questions on the Tracker, then give the Go again.</span>'
		);
		// and leads its drawer with that move
		expect(drawerOf('5')).toContain('<p class="dline">Answer the questions on the Tracker.</p>');
		expect(cardOf('Imports')).not.toContain('Another Feature');
		expect(drawerOf('5')).not.toContain('Another Feature');
	});

	it('lists every option of a hand-back on its card, as the first alone reads as the only move, with its choice in bold and its pull request linked', () => {
		const pull = 'https://github.com/o/app/pull/7';
		const file = status();
		file.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		file.happened({
			kind: 'needs-info',
			feature: '3',
			ticket: null,
			why: 'its branch trips 1 Tripwire',
			next: [`**Keep it:** review and merge [#7](${pull}).`, '**Undo it:** revert `a.json`.'],
			cause: 'tripwire'
		});
		const page = renderPanels(
			root,
			readFactory(root, { alive: () => true, now: () => at }),
			NO_LINKS,
			{
				last: {
					queue: [],
					waiting: [{ kind: 'feature', id: '3', title: 'Webhooks', why: 'needs a person' }],
					trackerCannotList: false,
					shelf: { features: [], total: 0 },
					person: 'ann',
					at: at.toISOString()
				},
				fault: null
			}
		);
		const card = page.split('<div class="table">')[0] ?? '';
		expect(card).toMatch(
			/<span>Next step<\/span><\/p><ol><li><strong>Keep it:<\/strong> review and merge <a class="ext" href="https:\/\/github\.com\/o\/app\/pull\/7"[^>]*>#7<\/a>\.<\/li><li><strong>Undo it:<\/strong> revert <code>a\.json<\/code>\.<\/li><\/ol>/
		);
	});

	describe("a hand-back's steps on its card", () => {
		const choices = [
			{ letter: 'A', label: 'Keep it', consequence: 'Nothing changes.', recommended: true }
		];
		const links = {
			...NO_LINKS,
			tracker: 'GitHub',
			issue: (id: string) => `https://github.com/o/app/issues/${id}`
		};
		// #4 was handed back with a Review question and a Tripwire on `package.json`; #5 with a Tripwire alone, as a hand-back of one step
		// The second argument gives the first another id, or the repo the Tracker's read says it builds in
		const drawn = (
			over: Pick<HandBack, 'cause' | 'open' | 'steps'> = {},
			{ id = '4', repo }: { readonly id?: string; readonly repo?: string } = {},
			// whether the page can write to the Tracker, and so gives the Go in place
			actions = false
		) => {
			const file = status();
			file.doing({ kind: 'idle', nextPollAt: at.toISOString() });
			file.happened({
				kind: 'needs-info',
				feature: id,
				ticket: null,
				why: 'its Review left issues for a person to settle',
				next: ['Settle it.'],
				cause: 'review',
				open: [
					{
						text: 'Keep, loosen or delete the quick spec',
						fix: 'person',
						choices,
						question: 'comment:1'
					}
				],
				steps: [
					{ cause: 'review', issues: [0] },
					{ cause: 'tripwire', tripwires: [{ file: 'package.json', content: 'abc' }] }
				],
				...over
			});
			file.happened({
				kind: 'needs-info',
				feature: '5',
				ticket: null,
				why: 'its branch trips 1 Tripwire',
				next: ['Read the Tripwires.'],
				cause: 'tripwire',
				steps: [{ cause: 'tripwire', tripwires: [{ file: 'package.json', content: 'abc' }] }]
			});
			const tracker: TrackerLists = {
				last: {
					queue: [],
					waiting: [
						{
							kind: 'feature',
							id,
							title: 'Exports',
							why: 'needs a person',
							...(repo === undefined ? {} : { repo })
						},
						{ kind: 'feature', id: '5', title: 'Imports', why: 'needs a person' }
					],
					trackerCannotList: false,
					shelf: { features: [], total: 0 },
					person: 'ann',
					at: at.toISOString()
				},
				fault: null
			};
			return renderPanels(
				root,
				readFactory(root, { alive: () => true, now: () => at }),
				links,
				tracker,
				false,
				undefined,
				undefined,
				{ repos: [{ name: 'o/app', root }], now: at, actions }
			);
		};
		const line =
			'<span class="hstep"><b class="hn">1</b> Pick a Choice</span><span class="hsep" aria-hidden="true"> · </span><span class="hstep"><b class="hn">2</b> Keep or undo <code>package.json</code></span>';
		const held =
			'<span class="go-wait"><button type="button" class="act go-held" disabled>Give the Go</button> <small class="go-why">Pick a Choice first</small></span>';
		const today = (page: string) =>
			page.split('<div class="today">')[1]?.split('<div class="board">')[0] ?? '';
		const rowOf = (page: string, id: string) =>
			today(page)
				.split('<article class="yrow"')
				.slice(1)
				.find((a) => a.includes(`data-id="${id}"`)) ?? '';
		const cardOf = (page: string, title: string) =>
			(atTable(page)[0] ?? '')
				.split('<article')
				.slice(1)
				.find((a) => a.includes(title)) ?? '';
		const tableRowOf = (page: string, title: string) =>
			(atTable(page)[1] ?? '')
				.split('<tr ')
				.find((r) => r.includes(title))
				?.split('</tr>')[0] ?? '';

		it('shows both steps, the question first, on Today, the Board and the Table, with the Go held and its reason', () => {
			const page = drawn();
			// Today: the steps after the first step's Cause label, in place of its move
			const row = rowOf(page, '4');
			expect(row).toContain(
				`<b class="clabel">Review not satisfied</b> <span class="hsteps">${line}</span>`
			);
			// the Board: under its Cause label
			const card = cardOf(page, 'Exports');
			expect(card).toContain(
				`<p class="causelabel">Review not satisfied</p><p class="hsteps">${line}</p>`
			);
			// the Table: in its Outcome
			const tableRow = tableRowOf(page, 'Exports');
			expect(tableRow).toContain(`<span class="hsteps">${line}</span>`);
			for (const shown of [row, card, tableRow]) {
				// Pick a Choice leads, the Go comes last, drawn and held with why in words, never hidden
				expect(shown).toContain('>Pick a Choice</a>');
				expect(shown).toContain(held);
				expect(shown.indexOf('>Pick a Choice</a>')).toBeLessThan(shown.indexOf(held));
				expect(shown).not.toContain('aria-label="Give the Go');
			}
		});

		it('holds the Go for the Tripwire once the pick is sent, and frees it once its file has Keep or Undo', () => {
			recordSent(root, '4', 'comment:1', {
				said: 'A',
				letter: 'A',
				note: '',
				at: at.toISOString()
			});
			expect(rowOf(drawn(), '4')).toContain(
				'<small class="go-why">Keep or undo package.json first</small>'
			);
			fileLogbook(root).write({
				at: at.toISOString(),
				feature: '4',
				kind: 'tripwireCall',
				file: 'package.json',
				content: 'abc',
				call: 'keep',
				by: 'ann'
			});
			const page = drawn();
			for (const shown of [
				rowOf(page, '4'),
				cardOf(page, 'Exports'),
				tableRowOf(page, 'Exports')
			]) {
				expect(shown).not.toContain('go-held');
				expect(shown).toContain('aria-label="Give the Go on GitHub: #4"');
			}
		});

		it('keeps an answer in words once a Conflict fix beside the hand-back gave up, and asks again after a new Review (docs/adr/1601)', () => {
			const issue: OpenIssue = { text: 'Say why the spec stays', fix: 'person' };
			const later = (minutes: number) => new Date(at.getTime() + minutes * 60_000).toISOString();
			const handedAt = (minutes: number, whileHandedBack?: true) => {
				fileLogbook(root).write({
					at: later(minutes),
					feature: '4',
					kind: 'handed',
					to: 'human',
					why: 'its Review left issues for a person to settle',
					cause: 'review',
					steps: [{ cause: 'review', issues: [0] }],
					open: [issue],
					...(whileHandedBack === undefined ? {} : { whileHandedBack })
				});
			};
			const steps = [{ cause: 'review' as const, issues: [0] }, { cause: 'conflict' as const }];
			const reviewStep = () =>
				/<li data-step="(\w+)">/.exec(
					drawn({ open: [issue], steps }).split('<div data-drawer="4">')[1] ?? ''
				)?.[1];
			handedAt(0);
			expect(reviewStep()).toBe('todo');
			recordSent(root, '4', answerKey(issue), {
				said: 'It is quick.',
				letter: '',
				note: 'It is quick.',
				at: later(1)
			});
			expect(reviewStep()).toBe('done');
			handedAt(2, true);
			expect(reviewStep()).toBe('done');
			handedAt(3);
			expect(reviewStep()).toBe('todo');
		});

		it('holds no Go for a Feature of another repo, whose picks and calls the page neither takes nor reads', () => {
			for (const away of [
				// its `**Repo:**` line names another repo
				{ id: '4', repo: 'o/other' },
				// it lives in another repo, and builds there or in the Home repo
				{ id: 'o/other#4', repo: 'o/other' },
				{ id: 'o/other#4', repo: 'o/app' }
			]) {
				const page = drawn({}, away);
				for (const shown of [
					rowOf(page, away.id),
					cardOf(page, 'Exports'),
					tableRowOf(page, 'Exports')
				]) {
					// its steps are still listed
					expect(shown).toContain(line);
					expect(shown).not.toContain('go-held');
					expect(shown).toContain('aria-label="Give the Go on GitHub: ');
				}
			}
			// one whose line names the Home repo is the Home repo's
			expect(rowOf(drawn({}, { repo: 'o/app' }), '4')).toContain(held);
		});

		it('offers no Answer for a step that waits on Blocking Features, as it asks no question', () => {
			const tripwire = {
				cause: 'tripwire' as const,
				tripwires: [{ file: 'package.json', content: 'abc' }]
			};
			const waits = cardOf(
				drawn({
					cause: 'question',
					open: [],
					steps: [{ cause: 'question', blocking: ['471'] }, tripwire]
				}),
				'Exports'
			);
			expect(waits).toContain('See to Feature #471 first');
			expect(waits).toContain('<small class="go-why">Keep or undo package.json first</small>');
			expect(waits).not.toContain('>Answer</a>');
			// a Ticket's own question is answered on the Tracker
			const asks = cardOf(
				drawn({ cause: 'question', open: [], steps: [{ cause: 'question' }, tripwire] }),
				'Exports'
			);
			expect(asks).toContain('>Answer</a>');
		});

		it('keeps the card in its first step’s family, and counts the Feature once in Your move', () => {
			const page = drawn();
			const decide =
				today(page)
					.split('<div class="cfam" data-family="decide"')[1]
					?.split('<div class="cfam"')[0] ?? '';
			expect(decide).toContain('data-id="4"');
			const heldFamily =
				today(page)
					.split('<div class="cfam" data-family="held"')[1]
					?.split('<div class="cfam"')[0] ?? '';
			expect(heldFamily).not.toContain('data-id="4"');
			// #4 and #5, one each, however many steps #4 has
			expect(today(page).split('data-id="4"')).toHaveLength(2);
			expect(page).toContain('<b data-moves="2">2</b>');
		});

		it('holds the Go where the page can give it too, and leaves a Feature of several steps out of the Go for its whole Cause', () => {
			const page = drawn({}, {}, true);
			for (const shown of [
				rowOf(page, '4'),
				cardOf(page, 'Exports'),
				tableRowOf(page, 'Exports')
			]) {
				expect(shown).toContain(held);
				expect(shown).not.toContain('data-cgo=');
			}
			const tripwire = {
				cause: 'tripwire' as const,
				tripwires: [{ file: 'package.json', content: 'abc' }]
			};
			const lone = drawn({ cause: 'tripwire', open: [], steps: [tripwire] }, {}, true);
			// a Tripwire is each Feature's own to read, so no press gives the Go to all of them
			expect(today(lone)).not.toContain('data-cgoall');
			const machine = drawn(
				{ cause: 'machine', open: [], steps: [{ cause: 'machine' }] },
				{},
				true
			);
			expect(rowOf(machine, '4')).toContain('data-cgo="4"');
			// what a press that failed says ends the row, outside the buttons' column
			expect(rowOf(machine, '4')).toMatch(
				/<\/div><p class="fresult" data-cgosaid="4" hidden><\/p>(?:<\/article>|$)/
			);
			const several = drawn(
				{ cause: 'tripwire', open: [], steps: [tripwire, { cause: 'note' }] },
				{},
				true
			);
			expect(rowOf(several, '5')).toContain('data-cgo="5"');
			expect(today(several)).not.toContain('data-cgoall');
		});

		it('looks as it did before for a hand-back of one step', () => {
			const page = drawn();
			const row = rowOf(page, '5');
			expect(row).toContain(
				'<b class="clabel">Tripwire</b> <span class="cdo">Read its Tripwires: '
			);
			expect(row).toContain(
				'<span class="cwhy">It changes <code>package.json</code>, which a Tripwire guards.</span>'
			);
			for (const shown of [row, cardOf(page, 'Imports'), tableRowOf(page, 'Imports')]) {
				expect(shown).not.toContain('hsteps');
				expect(shown).not.toContain('go-held');
				expect(shown).not.toContain('Pick a Choice');
				expect(shown).toContain('aria-label="Give the Go on GitHub: #5"');
			}
		});
	});

	it('shows, in Your move, the items the Tracker read says carry the Go and will not build, each linked, and says what a Tracker cannot list', () => {
		const tracker: TrackerLists = {
			last: {
				queue: [],
				waiting: [],
				trackerCannotList: false,
				shelf: { features: [], total: 0 },
				person: 'ann',
				at: at.toISOString(),
				notBuilding: {
					cannotSee: true,
					items: [
						{ id: '40', title: 'Audit <trail>', why: 'carries the Go but is assigned to nobody' },
						{
							id: '41',
							title: 'Export',
							why: 'the Go is on Ticket #41; put it on its Feature, #40'
						}
					]
				}
			},
			fault: null
		};
		const links: Links = {
			...NO_LINKS,
			tracker: 'GitHub',
			issue: (id) => `https://github.com/o/app/issues/${id}`
		};
		const page = renderPanels(
			root,
			readFactory(root, { alive: () => true, now: () => at }),
			links,
			tracker
		);
		const yours = page.split('data-band="yours"')[1]?.split('data-band="')[0] ?? '';
		expect(yours).toContain('Not building <i class="tally">2</i>');
		expect(yours).toContain('href="https://github.com/o/app/issues/40"');
		// a title is text, never markup
		expect(yours).toContain('#40</a></b> Audit &#60;trail&#62;');
		expect(yours).toContain('the Go is on Ticket #41; put it on its Feature, #40');
		expect(yours).toContain('This Tracker cannot list the items that carry the Go');
		expect(yours).not.toContain('Nothing needs you');
	});

	// Your move over a Tracker read that lists nothing else but what waits, with this for Not building
	const yoursWith = (notBuilding: NotBuildingRead, waiting: Upcoming['waiting'] = []) => {
		const tracker: TrackerLists = {
			last: {
				queue: [],
				waiting,
				trackerCannotList: false,
				shelf: { features: [], total: 0 },
				person: 'ann',
				at: at.toISOString(),
				notBuilding
			},
			fault: null
		};
		const factory = readFactory(root, { alive: () => true, now: () => at });
		const page = renderPanels(root, factory, NO_LINKS, tracker);
		return page.split('data-band="yours"')[1]?.split('data-band="')[0] ?? '';
	};

	it('gives an item that waits and that no run will build one row, so the count is the sum of the rows under it', () => {
		const item = (id: string) => ({ id, title: `Item ${id}`, why: 'assigned to nobody' });
		const waits = { kind: 'feature', id: '40', title: 'Item 40', why: 'needs a person' } as const;
		const rows = (yours: string) => yours.split('<article class="yrow"').length - 1;
		const yours = yoursWith({ items: [item('40'), item('41')], cannotSee: false }, [waits]);
		expect(yours).toContain('<h2 id="band-yours">Your move</h2><i class="tally">2</i>');
		expect(rows(yours)).toBe(2);
		expect(yours).toContain('Not building <i class="tally">1</i>');
		expect(yours).not.toContain('data-not-building="40"');
		// with no other, there is no such group
		const alone = yoursWith({ items: [item('40')], cannotSee: false }, [waits]);
		expect(rows(alone)).toBe(1);
		expect(alone).not.toContain('Not building');
	});

	it('says in Your move that the Tracker cannot list the items with the Go, though none is named', () => {
		const yours = yoursWith({ items: [], cannotSee: true });
		expect(yours).toContain('Not building</h3>');
		expect(yours).toContain('This Tracker cannot list the items that carry the Go');
		expect(yours).not.toContain('Nothing needs you');
	});

	it('says in Your move why the items with the Go could not be read, and never that nothing needs you', () => {
		const yours = yoursWith({ unread: 'the Tracker <refused>' });
		expect(yours).toContain(
			'Could not read which items with the Go will not build: the Tracker &#60;refused&#62;'
		);
		expect(yours).not.toContain('Nothing needs you');
	});

	it('heads a drawer’s box “Your move” only for a Feature that Today’s Your move holds', () => {
		const tracker: TrackerLists = {
			last: {
				queue: [{ id: '4', title: 'Saved filters' }],
				waiting: [{ kind: 'feature', id: '1', title: 'Audit log', why: 'needs info' }],
				trackerCannotList: false,
				// #3 has an open draft, which moves it off the Shelf
				shelf: {
					features: ['3', '5'].map((id) => ({
						id,
						title: `Feature ${id}`,
						body: '',
						updated: at.toISOString(),
						hasTickets: false
					})),
					total: 2
				},
				person: 'ann',
				at: at.toISOString()
			},
			fault: null
		};
		status().happened({ kind: 'pull', feature: '3', url: 'https://example.test/pull/3' });
		const off = readFactory(root, { alive: () => false, now: () => at });
		const page = renderPanels(root, off, NO_LINKS, tracker);
		const yours = page.split('data-band="yours"')[1]?.split('data-band="')[0] ?? '';
		const heads = ['1', '3', '4', '5'].map((id) => {
			const drawer = page.split(`<div data-drawer="${id}">`)[1]?.split('</h3>')[0] ?? '';
			return [
				id,
				drawer.split('<span>').at(-1)?.split('</span>')[0],
				yours.includes(`yrow-${id}"`)
			];
		});
		expect(heads).toEqual([
			['1', 'Your move: 1 step, then the Go', true],
			['3', 'Ready for your review', false],
			['4', 'Start Nightjar', false],
			['5', 'Yours to start', false]
		]);
	});

	it('cuts a long first line of the reason on the card, and folds the whole of it beneath', async () => {
		const file = status();
		file.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		const long = `the check failed: ${'x'.repeat(200)}`;
		file.happened({ kind: 'failed', feature: '5', title: 'Broke', why: long });
		await open();
		const board = atTable((await get('/')).text)[0] ?? '';
		const card =
			board
				.split('<article')
				.slice(1)
				.find((a) => a.includes('Broke')) ?? '';
		const cause = card.split('<p class="cause">')[1]?.split('</p>')[0] ?? '';
		expect(cause).toHaveLength(160);
		expect(cause.endsWith('…')).toBe(true);
		expect(card).toContain(`<summary>Full reason</summary><p>${long}</p>`);
	});

	it('says so when no reason is recorded for a waiting Feature', async () => {
		const file = status();
		file.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		file.refreshed([], {
			items: [{ kind: 'feature', id: '3', title: 'Webhooks', why: 'needs a person' }],
			trackerCannotList: false
		});
		await open();
		const board = atTable((await get('/')).text)[0] ?? '';
		const card =
			board
				.split('<article')
				.slice(1)
				.find((a) => a.includes('Webhooks')) ?? '';
		expect(card).toContain('no reason recorded; see its comments on the Tracker');
		expect(card).not.toContain('Next step');
	});

	it('lists the failures of the recent events in Waiting on you, newest first, and says when the run is off', async () => {
		const file = status();
		file.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		for (let n = 1; n <= 12; n++)
			file.happened({ kind: 'failed', feature: String(100 + n), why: 'check red' });
		await open();
		let page = (await get('/')).text;
		const board = page.split('<div class="board">')[1]?.split('<div class="table">')[0] ?? '';
		expect(board.match(/class="entry waiting failed"/g)).toHaveLength(10);
		expect(board.indexOf('#112')).toBeLessThan(board.indexOf('#111'));
		alive = false;
		page = (await get('/')).text;
		expect(page).toContain('not known while nightjar is off');
	});

	it('explains the eggs nowhere on the Board, as How this works does, and shows no tallies while nightjar is off', async () => {
		status().doing({ kind: 'idle', nextPollAt: at.toISOString() });
		await open();
		alive = false;
		const page = (await get('/')).text;
		expect(page).not.toContain('class="legend"');
		const article = readFileSync('docs/articles/ui.md', 'utf8');
		for (const word of ['built', 'building', 'needs a person', 'not started'])
			expect(article).toContain(`**${word}**`);
		expect(page).toContain('<section class="mat" data-state="queue"');
		for (const state of ['waiting', 'building', 'queue'])
			expect(page).toMatch(
				new RegExp(
					`data-state="${state}" data-folded="false"[^>]*><div class="tab"><h2>[^<]*</h2><button`
				)
			);
	});

	it('shows a waiting Ticket on the card of the Feature it belongs to, not the one that ended last', async () => {
		const file = status();
		file.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		file.happened({
			kind: 'pull',
			feature: '4',
			title: 'Later one',
			url: 'https://example.test/pull/4'
		});
		file.refreshed([], {
			items: [
				{ kind: 'feature', id: '3', title: 'Webhooks', why: 'needs a person' },
				{ kind: 'ticket', id: '8', title: 'Facets', why: 'needs info', feature: '3' }
			],
			trackerCannotList: false
		});
		await open();
		const board = atTable((await get('/')).text)[0] ?? '';
		const cards = board.split('<article').slice(1);
		const webhooks = cards.find((a) => a.includes('Webhooks')) ?? '';
		expect(webhooks).toContain('Facets <small>needs info</small>');
		expect(cards.filter((a) => a.includes('Facets'))).toHaveLength(1);
	});

	it("gives a waiting Ticket's own card the needs info its Feature carries", async () => {
		const file = status();
		file.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		file.refreshed([], {
			items: [{ kind: 'ticket', id: '8', title: 'Facets', why: 'needs a person', feature: '3' }],
			trackerCannotList: true
		});
		await open();
		const board = atTable((await get('/')).text)[0] ?? '';
		const card =
			board
				.split('<article')
				.slice(1)
				.find((a) => a.includes('Facets')) ?? '';
		expect(card).toContain('#3');
		expect(card).toContain('needs info');
	});

	it('shows how long a finished run took, and nothing for one with no start', async () => {
		const file = status();
		file.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		const start = new Date(at.getTime() - 14 * 60_000).toISOString();
		file.happened({
			kind: 'pull',
			feature: '31',
			url: 'https://example.test/pull/31',
			startedAt: start
		});
		file.happened({ kind: 'failed', feature: '32', why: 'check red', startedAt: start });
		file.happened({ kind: 'failed', feature: '33', why: 'check red' });
		await open();
		const page = (await get('/')).text;
		const board = page.split('<div class="board">')[1]?.split('<div class="table">')[0] ?? '';
		// the Waiting on you card shows it; a Pull request row leaves its last run's time and cost to the drawer
		expect(board.match(/<time class="took">14m 00s<\/time>/g)).toHaveLength(1);
		expect(board.match(/class="took"/g)).toHaveLength(1);
		const drawer = page.split('<div data-drawer="31">')[1]?.split('<div data-drawer=')[0] ?? '';
		expect(drawer).toMatch(
			/<dt>Last run<\/dt><dd><time class="took">14m 00s<\/time><\/dd><\/div><div><dt>Cost<\/dt><dd>\$\d+\.\d\d<\/dd>/
		);
	});

	it('labels the ledger columns under a CSP that allows only its own and data images, and says when a count is unknown', async () => {
		await open();
		const got = await fetch(`http://127.0.0.1:${String(ui?.port)}/`);
		const page = await got.text();
		expect(got.headers.get('content-security-policy')).toContain(
			"img-src 'self' data:; font-src 'self';"
		);
		expect(page).toContain('<span>Tickets</span><span>Standing</span>');
		// the one ? on the page is the button that opens How this works, and the key named in it
		expect(
			page
				.replace(/<button type="button" class="how-open"[^>]*>\?<\/button>/g, '')
				.replaceAll('<kbd>?</kbd>', '')
		).not.toContain('>?<');
	});

	it('serves the Handbook: an Article with its own sidebar, its way back only to a page of its own, a 404 for one it lacks', async () => {
		await open();
		const got = await fetch(`http://127.0.0.1:${String(ui?.port)}/docs/ui?from=%2F%23board`);
		const page = await got.text();
		expect(got.status).toBe(200);
		expect(got.headers.get('content-security-policy')).toContain("default-src 'none'");
		expect(page).toContain('<title>nightjar: nightjar ui</title>');
		expect(page).toContain(
			'<a class="hb-back" href="/#board"><span><span class="hb-back-to">Back to </span>Board</span></a>'
		);
		// its sidebar in place of the page's, and no ? of its own
		expect(page).not.toContain('<nav class="side" aria-label="Views and pages">');
		expect(page).not.toContain('class="how-open"');
		// a term's link, and the script that shows its definition by the word (src/browser/term-popover.ts)
		expect(page).toContain('class="term" aria-describedby="def-term-');
		expect(page).toContain("closest('a.term')");
		// the index is the Handbook, as its sidebar link names it, whatever the docs site calls its front page
		const index = (await get('/docs')).text;
		expect(index).toContain('<h1 id="the-nightjar-guide">Docs</h1>');
		expect(index).toContain('<title>nightjar: Docs</title>');
		expect((await get('/docs/ui?from=https://evil.example')).text).toContain(
			'<a class="hb-back" href="/"><span><span class="hb-back-to">Back to </span>Today</span></a>'
		);
		// an address kept from when the page called it the Handbook
		const old = await fetch(`http://127.0.0.1:${String(ui?.port)}/handbook/ui?from=%2F%23board`, {
			redirect: 'manual'
		});
		expect(old.status).toBe(301);
		expect(old.headers.get('location')).toBe('/docs/ui?from=%2F%23board');
		expect((await get('/handbook')).status).toBe(200);
		expect((await get('/docs/gone')).status).toBe(404);
		expect((await get('/docs/..%2Fpackage')).status).toBe(404);
	});

	it('can be installed as an app: each page links the manifest, which it serves with its icons', async () => {
		await open();
		const base = `http://127.0.0.1:${String(ui?.port)}`;
		const got = await fetch(`${base}/`);
		expect(got.headers.get('content-security-policy')).toContain("manifest-src 'self'");
		expect(await got.text()).toContain('<link rel="manifest" href="/app.webmanifest">');
		const manifest = await fetch(`${base}/app.webmanifest`);
		expect(manifest.headers.get('content-type')).toBe('application/manifest+json');
		expect(await manifest.json()).toMatchObject({ display: 'standalone', start_url: '/' });
		for (const size of [192, 512]) {
			const icon = await fetch(`${base}/app-${String(size)}.png`);
			expect(icon.headers.get('content-type')).toBe('image/png');
			expect(Buffer.from(await icon.arrayBuffer()).readUInt32BE(16)).toBe(size);
		}
		expect((await fetch(`${base}/app-64.png`)).status).toBe(404);
		expect(await (await fetch(`${base}/workflows`)).text()).toContain('rel="manifest"');
	});

	it('shows the build in flight in a detail panel: its Tickets in order, clock, cost and the Session tail', async () => {
		status().doing({
			kind: 'building',
			feature: '272',
			title: 'Custom views',
			ticket: '2',
			step: 'build',
			round: 1,
			rounds: 3,
			session: null,
			startedAt: at.toISOString(),
			tickets: [
				{ id: '1', title: 'Schema', state: 'built' },
				{ id: '2', title: 'Views list', state: 'building' }
			]
		});
		await open();
		const page = (await get('/')).text;
		const panel = page.split('<aside class="detail"')[1]?.split('</aside>')[0] ?? '';
		// the build in flight sits in the drawer's content, not in a column beside the Mats
		expect(page).not.toContain('has-detail');
		expect(page).toContain('<div data-drawer="272">');
		expect(panel).toContain('Building now');
		expect(panel).toContain('Custom views');
		expect(panel).toContain('<li class="built"><i class="egg built"></i>');
		expect(panel).toContain('<li class="building"><i class="egg building"></i>');
		expect(panel).toContain('data-since');
	});

	it('puts the detail panel Tickets in their order, with the clock, cost and Session tail', async () => {
		record(ledgerFile(), {
			at: at.toISOString(),
			repo: 'o/r',
			feature: '272',
			ticket: '1',
			branch: 'b',
			step: 'build',
			session: 'sess',
			costUsd: 1.18,
			outcome: 'built'
		});
		mkdirSync(join(root, '.factory', 'logs'), { recursive: true });
		writeFileSync(
			join(root, '.factory', 'logs', 'sess.jsonl'),
			JSON.stringify({
				type: 'assistant',
				message: { content: [{ type: 'text', text: 'tail line <one>' }] }
			})
		);
		status().doing({
			kind: 'building',
			feature: '272',
			title: 'Custom views',
			ticket: '2',
			step: 'build',
			round: 1,
			rounds: 3,
			session: 'sess',
			startedAt: at.toISOString(),
			tickets: [
				{ id: '1', title: 'First', state: 'built' },
				{ id: '2', title: 'Second', state: 'building' },
				{ id: '3', title: 'Third', state: 'waiting', why: 'waits for #2' }
			]
		});
		await open();
		const page = (await get('/')).text;
		const panel = page.split('<aside class="detail"')[1]?.split('</aside>')[0] ?? '';
		expect(panel).toContain('Ticket #2 (2 of 3), build, round 1 of 3');
		expect(panel.indexOf('First')).toBeLessThan(panel.indexOf('Second'));
		expect(panel.indexOf('Second')).toBeLessThan(panel.indexOf('Third'));
		expect(panel).toContain('waits for #2');
		expect(panel).toContain('$1.18');
		expect(panel).toContain('<pre class="log-tail">');
		expect(panel).toContain('tail line &#60;one&#62;');
	});

	describe('several builds', () => {
		const build = (feature: string, session: string, startedAt: Date): Building => ({
			kind: 'building',
			feature,
			title: `Feature ${feature}`,
			ticket: '1',
			step: 'build',
			round: 1,
			rounds: 3,
			session,
			startedAt: startedAt.toISOString(),
			tickets: [{ id: '1', title: 'Only', state: 'building' }]
		});
		const log = (session: string, text: string) => {
			mkdirSync(join(root, '.factory', 'logs'), { recursive: true });
			writeFileSync(
				join(root, '.factory', 'logs', `${session}.jsonl`),
				JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text }] } })
			);
		};
		const panels = (page: string) =>
			page
				.split('<aside class="detail"')
				.slice(1)
				.map((p) => p.split('</aside>')[0] ?? '');
		const mat = (page: string) =>
			page.split('<section class="mat" data-state="building"')[1]?.split('</section>')[0] ?? '';

		it('shows one panel per build, oldest first, each with its own Session tail', async () => {
			log('first', 'tail of the first');
			log('second', 'tail of the second');
			const file = status();
			file.doing(build('12', 'first', new Date(2026, 9, 30, 8, 0)));
			file.doing(build('15', 'second', new Date(2026, 9, 30, 8, 30)));
			await open();
			const page = (await get('/')).text;
			const [one, two, ...more] = panels(page);
			expect(more).toEqual([]);
			expect(one).toContain('Feature 12');
			expect(one).toContain('tail of the first');
			expect(one).not.toContain('tail of the second');
			expect(two).toContain('Feature 15');
			expect(two).toContain('tail of the second');
			expect(two).not.toContain('tail of the first');
			expect(page).not.toContain('has-detail');
			// the overview's blocks follow the same order
			const overview = page.split('<section id="current">')[1] ?? '';
			expect(overview.indexOf('Feature 12')).toBeLessThan(overview.indexOf('Feature 15'));
			expect(overview).toContain('tail of the second');
		});

		it('holds a row per build in the Building Mat, tallies them and lists each in the Table', async () => {
			const file = status();
			file.doing(build('12', 'first', new Date(2026, 9, 30, 8, 0)));
			file.doing(build('15', 'second', new Date(2026, 9, 30, 8, 30)));
			await open();
			const page = (await get('/')).text;
			const building = mat(page);
			expect(building).toContain('<i class="tally">2</i>');
			expect(building.match(/<article class="entry building" data-id="1[25]">/g)).toHaveLength(2);
			expect(building.indexOf('Feature 12')).toBeLessThan(building.indexOf('Feature 15'));
			expect(page.match(/<tr data-state="building"/g)).toHaveLength(2);
		});

		it('leads a building card with a ring that fills by its Tickets built, and says the count', async () => {
			status().doing({
				...build('12', 'first', new Date(2026, 9, 30, 8, 0)),
				tickets: [
					{ id: '1', title: 'One', state: 'built' },
					{ id: '2', title: 'Two', state: 'building' },
					{ id: '3', title: 'Three', state: 'waiting' }
				]
			});
			await open();
			const card = mat((await get('/')).text);
			expect(card).toMatch(
				/<p class="label"><svg class="ring"[^>]*role="img" aria-label="1 of 3 Tickets built">.*?stroke-dasharray="33\.3 100".*?<\/svg><span class="sr">Building <\/span><span class="tk">Ticket #1 \(1 of 3\)<\/span><\/p>/
			);
		});

		it("says a paused run's running build is finishing", async () => {
			const file = status();
			file.doing(build('12', 'first', new Date(2026, 9, 30, 8, 0)));
			file.doing({
				kind: 'paused',
				why: 'plan usage limit',
				until: new Date(2026, 9, 30, 12).toISOString()
			});
			await open();
			const page = (await get('/')).text;
			expect(page).toContain('<span class="state">paused</span>');
			expect(page).toContain('plan usage limit');
			expect(panels(page)).toHaveLength(1);
			expect(panels(page)[0]).toContain('Finishing: ');
			expect(mat(page)).toContain('Finishing');
			expect(mat(page)).not.toContain('>Building</p>');
		});

		it('shows one panel from an older file that lacks builds', async () => {
			mkdirSync(join(root, '.factory'), { recursive: true });
			log('old', 'tail of the old one');
			statusFile(root, {
				at: at.toISOString(),
				pid: 42,
				spentTodayUsd: 0,
				dailyUsd: 8,
				doing: build('12', 'old', new Date(2026, 9, 30, 8, 0)),
				recent: []
			});
			await open();
			const page = (await get('/')).text;
			expect(panels(page)).toHaveLength(1);
			expect(panels(page)[0]).toContain('tail of the old one');
			expect(mat(page)).toContain('<i class="tally">1</i>');
		});
	});

	it("puts the Mats in the page's source in the columns' order, so Tab and a screen reader meet them left to right", async () => {
		status().doing({ kind: 'idle', nextPollAt: at.toISOString() });
		await open();
		const page = (await get('/')).text;
		const order = ['shelf', 'queue', 'building', 'waiting', 'pull', 'merged'].map((state) =>
			page.indexOf(`<section class="mat" data-state="${state}"`)
		);
		expect(order.every((i) => i >= 0)).toBe(true);
		expect(order).toEqual([...order].sort((a, b) => a - b));
	});

	it('shows at most 16 eggs for a Feature, and how many more there are', async () => {
		status().doing({
			kind: 'building',
			feature: '5',
			title: 'Big',
			ticket: '1',
			step: 'build',
			round: null,
			rounds: null,
			session: null,
			startedAt: at.toISOString(),
			tickets: Array.from({ length: 20 }, (_, i) => ({
				id: String(i + 1),
				title: `T${String(i + 1)}`,
				state: i === 0 ? ('building' as const) : ('waiting' as const)
			}))
		});
		await open();
		const page = (await get('/')).text;
		const row = page.split('<span class="eggs"')[1]?.split('</span>')[0] ?? '';
		expect(row.match(/class="slot"/g)).toHaveLength(16);
		expect(row).toContain('<small>+4</small>');
	});

	it('shows no detail panel while nothing is being built', async () => {
		status().doing({ kind: 'idle', nextPollAt: at.toISOString() });
		await open();
		const page = (await get('/')).text;
		expect(page).not.toContain('<aside class="detail"');
		expect(page).not.toContain('has-detail');
	});

	it('records a session duration in the ledger, and still reads a line without one', () => {
		const old = {
			at: at.toISOString(),
			repo: 'o/app',
			feature: '1',
			ticket: null,
			branch: 'b',
			step: 'build',
			session: 's',
			costUsd: 1,
			outcome: 'built'
		};
		mkdirSync(join(root, '.factory'), { recursive: true });
		record(ledgerFile(), { ...old, step: 'build', durationMs: 90_000 });
		writeFileSync(ledgerFile(), `${JSON.stringify(old)}\n`, { flag: 'a' });
		const lines = readFileSync(ledgerFile(), 'utf8').trim().split('\n');
		expect(JSON.parse(lines[0] ?? '{}')).toMatchObject({ durationMs: 90_000 });
		expect(JSON.parse(lines[1] ?? '{}')).not.toHaveProperty('durationMs');
	});

	it('gives each view its own URL: opens the view the URL names, Today on a bare URL, and follows Back', async () => {
		await open();
		const page = (await get('/')).text;
		expect(page).toContain(
			'<ul id="views" aria-label="Views"><li><a href="#today" data-view="today" data-on="true" aria-current="page">Today<span data-count="today"></span></a></li><li><a href="#board" data-view="board">Board</a></li><li><a href="#table" data-view="table">Table</a></li><li><a href="#overview" data-view="overview">Overview</a></li><li><a href="#fleet" data-view="fleet">Fleet<span data-count="fleet"></span></a></li><li><a href="#measures" data-view="measures">Measures</a></li><li><a href="#survey" data-view="survey">Survey</a></li></ul>'
		);
		const script = page.split('<script>')[2]?.split('</script>')[0] ?? '';
		const load = (hash: string) => {
			const store: Record<string, string> = { 'nightjar-view': 'table' };
			const shown: Record<string, string> = {};
			const panels = { dataset: shown };
			const scroller = {
				attrs: new Map<string, string>(),
				setAttribute(name: string, value: string) {
					this.attrs.set(name, value);
				}
			};
			const links = ['today', 'board', 'table', 'overview'].map((view) => ({
				dataset: { view },
				textContent: `${view.charAt(0).toUpperCase()}${view.slice(1)}`,
				attrs: new Map<string, string>(),
				setAttribute(name: string, value: string) {
					this.attrs.set(name, value);
				},
				removeAttribute(name: string) {
					this.attrs.delete(name);
				}
			}));
			const location = { hash };
			let moved: (() => void) | undefined;
			runInStandIn(script, {
				matchMedia: noMedia,
				location,
				addEventListener: (type: string, f: () => void) => {
					if (type === 'hashchange') moved = f;
				},
				document: {
					getElementById: (id: string) => (id === 'scroll' ? scroller : panels),
					querySelectorAll: (sel: string) => (sel === '.side [data-view]' ? links : [])
				},
				localStorage: {
					getItem: (k: string) => store[k] ?? null,
					setItem: (k: string, v: string) => (store[k] = v)
				},
				Idiomorph,
				EventSource: function EventSource() {
					return {};
				},
				setInterval: () => 0
			});
			const current = () => links.filter((l) => l.attrs.get('aria-current') === 'page');
			return { panels, location, moved: () => moved?.(), current, scroller };
		};
		// the URL names the view; the view a person last chose elsewhere does not
		const named = load('#overview');
		expect(named.panels.dataset['view']).toBe('overview');
		expect(named.current().map((l) => l.dataset['view'])).toEqual(['overview']);
		// the scrolling region is named for the view it holds, as its link names it
		expect(named.scroller.attrs.get('aria-label')).toBe('Overview');
		// a bare URL, or one that names no view, opens the first
		expect(load('').panels.dataset['view']).toBe('today');
		expect(load('#nothing').panels.dataset['view']).toBe('today');
		// Back to another view's URL shows it; the skip link's #panels leaves the view as it is
		named.location.hash = '#table';
		named.moved();
		expect(named.panels.dataset['view']).toBe('table');
		named.location.hash = '#panels';
		named.moved();
		expect(named.panels.dataset['view']).toBe('table');
		expect(named.current().map((l) => l.dataset['view'])).toEqual(['table']);
		expect(named.scroller.attrs.get('aria-label')).toBe('Table');
	});

	it('switches the Measures tab between 7, 30 and 90 days, keeping the pick on the panels so a swap keeps it', async () => {
		await open();
		const page = (await get('/')).text;
		const script = page.split('<script>')[2]?.split('</script>')[0] ?? '';
		const panels: { dataset: Record<string, string>; onclick?: (e: unknown) => void } = {
			dataset: {}
		};
		const buttons = ['7', '30', '90'].map((w) => ({
			dataset: { window: w },
			attrs: new Map<string, string>(),
			setAttribute(name: string, value: string) {
				this.attrs.set(name, value);
			},
			closest(sel: string) {
				return sel === 'button[data-window]' ? this : null;
			}
		}));
		runInStandIn(script, {
			matchMedia: noMedia,
			location: { hash: '#measures' },
			addEventListener: () => {},
			document: {
				getElementById: () => panels,
				querySelector: () => null,
				querySelectorAll: (sel: string) => (sel === 'button[data-window]' ? buttons : [])
			},
			localStorage: { getItem: () => null, setItem: () => {} },
			Idiomorph,
			EventSource: function EventSource() {
				return {};
			},
			setInterval: () => 0
		});
		const pressed = () =>
			buttons.filter((b) => b.attrs.get('aria-pressed') === 'true').map((b) => b.dataset.window);
		// 30 days until one is picked
		expect(pressed()).toEqual(['30']);
		panels.onclick?.({ target: buttons[2] });
		expect(panels.dataset['window']).toBe('90');
		expect(pressed()).toEqual(['90']);
	});

	it('keeps the Measures period in the URL, so #measures/90 can be bookmarked, and the bar keeps the tab current', async () => {
		await open();
		const page = (await get('/')).text;
		const script = page.split('<script>')[2]?.split('</script>')[0] ?? '';
		const load = (hash: string, withHistory = true) => {
			const panels: { dataset: Record<string, string>; onclick?: (e: unknown) => void } = {
				dataset: {}
			};
			const attrs = () => ({
				attrs: new Map<string, string>(),
				setAttribute(name: string, value: string) {
					this.attrs.set(name, value);
				},
				removeAttribute(name: string) {
					this.attrs.delete(name);
				}
			});
			const buttons = ['7', '30', '90'].map((w) => ({
				dataset: { window: w },
				...attrs(),
				closest(sel: string) {
					return sel === 'button[data-window]' ? this : null;
				}
			}));
			const links = ['today', 'measures'].map((view) => ({ dataset: { view }, ...attrs() }));
			const location = { hash };
			const replaced: string[] = [];
			let moved: (() => void) | undefined;
			runInStandIn(script, {
				matchMedia: noMedia,
				location,
				...(withHistory
					? { history: { replaceState: (_s: unknown, _t: string, u: string) => replaced.push(u) } }
					: {}),
				addEventListener: (type: string, f: () => void) => {
					if (type === 'hashchange') moved = f;
				},
				document: {
					getElementById: () => panels,
					querySelector: () => null,
					querySelectorAll: (sel: string) =>
						sel === 'button[data-window]' ? buttons : sel === '.side [data-view]' ? links : []
				},
				localStorage: { getItem: () => null, setItem: () => {} },
				Idiomorph,
				EventSource: function EventSource() {
					return { close: () => {} };
				},
				setInterval: () => 0
			});
			const pressed = () =>
				buttons.filter((b) => b.attrs.get('aria-pressed') === 'true').map((b) => b.dataset.window);
			const current = () =>
				links.filter((l) => l.attrs.get('aria-current') === 'page').map((l) => l.dataset.view);
			const tabHref = () => links[1]?.attrs.get('href');
			const go = (to: string) => {
				location.hash = to;
				moved?.();
			};
			return { panels, buttons, location, replaced, pressed, current, tabHref, go };
		};
		// a bookmarked period opens on the Measures view, its button pressed, the bar's link current and carrying it
		const ninety = load('#measures/90');
		expect(ninety.panels.dataset).toMatchObject({ view: 'measures', window: '90' });
		expect(ninety.pressed()).toEqual(['90']);
		expect(ninety.current()).toEqual(['measures']);
		expect(ninety.tabHref()).toBe('#measures/90');
		// #measures alone, or a period the tab does not offer, is 30 days
		expect(load('#measures').panels.dataset).toMatchObject({ view: 'measures', window: '30' });
		expect(load('#measures').tabHref()).toBe('#measures');
		expect(load('#measures/45').panels.dataset).toMatchObject({ view: 'measures', window: '30' });
		// a period picked writes the URL in place, so Back still returns to the view before
		ninety.panels.onclick?.({ target: ninety.buttons[0] });
		expect(ninety.panels.dataset['window']).toBe('7');
		expect(ninety.replaced).toEqual(['#measures/7']);
		expect(ninety.location.hash).toBe('#measures/90');
		expect(ninety.tabHref()).toBe('#measures/7');
		// another view keeps the period; Back to a period's URL shows it
		ninety.go('#today');
		expect(ninety.panels.dataset).toMatchObject({ view: 'today', window: '7' });
		expect(ninety.current()).toEqual(['today']);
		ninety.go('#measures/90');
		expect(ninety.panels.dataset).toMatchObject({ view: 'measures', window: '90' });
		expect(ninety.pressed()).toEqual(['90']);
		// a link to a Lost row leaves the view and its period as they are
		ninety.go('#lost-90-unlanded');
		expect(ninety.panels.dataset).toMatchObject({ view: 'measures', window: '90' });
		// with no history to write in place, the URL is set
		const plain = load('#measures', false);
		plain.panels.onclick?.({ target: plain.buttons[2] });
		expect(plain.location.hash).toBe('#measures/90');
	});

	it('keeps the change picked in the Since switch in the URL, shows its section, and drops it when a period is picked', async () => {
		await open();
		const page = (await get('/')).text;
		const script = page.split('<script>')[2]?.split('</script>')[0] ?? '';
		const load = (hash: string) => {
			const panels: {
				dataset: Record<string, string>;
				onclick?: (e: unknown) => void;
				onchange?: (e: unknown) => void;
			} = { dataset: {} };
			const attrs = () => ({
				attrs: new Map<string, string>(),
				setAttribute(name: string, value: string) {
					this.attrs.set(name, value);
				},
				removeAttribute(name: string) {
					this.attrs.delete(name);
				}
			});
			// an element that only `selector` reaches, as the script asks of a click's or a change's target
			class Element {
				constructor(readonly selector: string) {}
				closest(sel: string) {
					return sel === this.selector ? this : null;
				}
			}
			const buttons = ['7', '30', '90'].map((w) =>
				Object.assign(new Element('button[data-window]'), { dataset: { window: w }, ...attrs() })
			);
			const sections = ['111', '222', '444'].map((change) => ({
				dataset: { change },
				...attrs()
			}));
			// no change in the last 7 days, so that period has no switch; 444 is older than 30 days
			const switchOf = (msince: string, changes: string[]) =>
				Object.assign(new Element('select[data-msince]'), {
					dataset: { msince },
					options: ['', ...changes].map((value) => ({ value })),
					value: ''
				});
			const menu = switchOf('30', ['222', '111']);
			const longest = switchOf('90', ['222', '111', '444']);
			const link = { dataset: { view: 'measures' }, ...attrs() };
			const location = { hash };
			const replaced: string[] = [];
			runInStandIn(script, {
				Element,
				matchMedia: noMedia,
				location,
				history: { replaceState: (_s: unknown, _t: string, u: string) => replaced.push(u) },
				addEventListener: () => {},
				document: {
					getElementById: () => panels,
					querySelector: () => null,
					querySelectorAll: (sel: string) =>
						({
							'button[data-window]': buttons,
							'.side [data-view]': [link],
							'.msince': sections,
							'select[data-msince]': [menu, longest]
						})[sel] ?? []
				},
				localStorage: { getItem: () => null, setItem: () => {} },
				Idiomorph,
				EventSource: function EventSource() {
					return {};
				},
				setInterval: () => 0
			});
			const shown = () =>
				sections.filter((s) => s.attrs.has('data-on')).map((s) => s.dataset.change);
			const pressed = () =>
				buttons.filter((b) => b.attrs.get('aria-pressed') === 'true').map((b) => b.dataset.window);
			const tabHref = () => link.attrs.get('href');
			return { panels, buttons, menu, longest, replaced, shown, pressed, tabHref };
		};
		// a bookmarked change opens shown, its switch and the bar's link carrying it
		const bookmarked = load('#measures/30/222');
		expect(bookmarked.shown()).toEqual(['222']);
		expect(bookmarked.panels.dataset).toMatchObject({ window: '30', compared: 'true' });
		expect(bookmarked.menu.value).toBe('222');
		expect(bookmarked.tabHref()).toBe('#measures/30/222');
		// one picked writes the URL
		bookmarked.menu.value = '111';
		bookmarked.panels.onchange?.({ target: bookmarked.menu });
		expect(bookmarked.shown()).toEqual(['111']);
		expect(bookmarked.replaced).toEqual(['#measures/30/111']);
		// a period picked leaves it behind
		bookmarked.panels.onclick?.({ target: bookmarked.buttons[2] });
		expect(bookmarked.shown()).toEqual([]);
		expect(bookmarked.panels.dataset['compared']).toBeUndefined();
		expect(bookmarked.replaced.at(-1)).toBe('#measures/90');
		// a bookmark whose change is now older than its period opens the shortest period that lists it
		const aged = load('#measures/7/222');
		expect(aged.shown()).toEqual(['222']);
		expect(aged.panels.dataset['window']).toBe('30');
		expect(aged.pressed()).toEqual(['30']);
		expect(aged.menu.value).toBe('222');
		expect(aged.longest.value).toBe('');
		expect(aged.tabHref()).toBe('#measures/30/222');
		const older = load('#measures/30/444');
		expect(older.pressed()).toEqual(['90']);
		expect(older.longest.value).toBe('444');
		// a longer period that lists it is kept
		expect(load('#measures/90/222').pressed()).toEqual(['90']);
		// a change the page no longer lists shows the period
		const gone = load('#measures/30/333');
		expect(gone.pressed()).toEqual(['30']);
		expect(gone.shown()).toEqual([]);
		expect(gone.panels.dataset['compared']).toBeUndefined();
		expect(gone.menu.value).toBe('');
	});

	it('picks a Measures period by its first digit on the Measures view alone, as its button does, never while typing or with a modifier', async () => {
		await open();
		const page = (await get('/')).text;
		const script = page.split('<script>')[2]?.split('</script>')[0] ?? '';
		const load = (hash: string, o: { buttons?: boolean } = {}) => {
			const panels: { dataset: Record<string, string> } = { dataset: {} };
			const buttons = (o.buttons === false ? [] : ['7', '30', '90']).map((w) => ({
				dataset: { window: w },
				attrs: new Map<string, string>(),
				setAttribute(name: string, value: string) {
					this.attrs.set(name, value);
				},
				closest(sel: string) {
					return sel === 'button[data-window]' ? this : null;
				}
			}));
			const location = { hash };
			const replaced: string[] = [];
			let key: ((e: unknown) => void) | undefined;
			let moved: (() => void) | undefined;
			runInStandIn(script, {
				matchMedia: noMedia,
				location,
				history: { replaceState: (_s: unknown, _t: string, u: string) => replaced.push(u) },
				addEventListener: (type: string, f: (e?: unknown) => void) => {
					if (type === 'keydown') key = f;
					if (type === 'hashchange') moved = f;
				},
				document: {
					getElementById: () => panels,
					querySelector: () => null,
					querySelectorAll: (sel: string) => (sel === 'button[data-window]' ? buttons : [])
				},
				localStorage: { getItem: () => null, setItem: () => {} },
				Idiomorph,
				EventSource: function EventSource() {
					return { close: () => {} };
				},
				setInterval: () => 0
			});
			let prevented = 0;
			// a key pressed on the page's body, or in a field
			const press = (k: string, more: Record<string, unknown> = {}) =>
				key?.({
					key: k,
					target: { closest: () => null },
					preventDefault: () => (prevented += 1),
					...more
				});
			const pressed = () =>
				buttons.filter((b) => b.attrs.get('aria-pressed') === 'true').map((b) => b.dataset.window);
			const go = (to: string) => {
				location.hash = to;
				moved?.();
			};
			return { panels, replaced, press, pressed, go, prevented: () => prevented };
		};
		const tab = load('#measures');
		tab.press('9');
		expect(tab.panels.dataset['window']).toBe('90');
		expect(tab.pressed()).toEqual(['90']);
		expect(tab.replaced).toEqual(['#measures/90']);
		tab.press('7');
		expect(tab.pressed()).toEqual(['7']);
		tab.press('3');
		expect(tab.pressed()).toEqual(['30']);
		expect(tab.prevented()).toBe(3);
		// a digit that names no period, a modifier, a held key, or a field takes nothing
		tab.press('1');
		tab.press('9', { ctrlKey: true });
		tab.press('9', { metaKey: true });
		tab.press('9', { altKey: true });
		tab.press('9', { repeat: true });
		tab.press('9', { target: { closest: (sel: string) => (sel.includes('input') ? {} : null) } });
		expect(tab.pressed()).toEqual(['30']);
		expect(tab.prevented()).toBe(3);
		// another view keeps its keys to itself
		tab.go('#today');
		tab.press('9');
		expect(tab.panels.dataset).toMatchObject({ view: 'today', window: '30' });
		// before the first Session there is no switch, so no period to pick
		const first = load('#measures', { buttons: false });
		first.press('9');
		expect(first.panels.dataset['window']).toBe('30');
		expect(first.replaced).toEqual([]);
	});
});

describe('nightjar ui Table', () => {
	const seed = () => {
		const file = status(true);
		const start = new Date(at.getTime() - 10 * 60_000).toISOString();
		file.happened({
			kind: 'pull',
			feature: '31',
			title: 'Done one',
			url: 'https://example.test/pull/31',
			startedAt: new Date(at.getTime() - 5 * 60_000).toISOString()
		});
		file.happened({
			kind: 'failed',
			feature: '32',
			title: 'Broke',
			why: 'check red',
			startedAt: start
		});
		file.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		file.refreshed(
			[
				{ id: '9', title: 'Exports' },
				{ id: '10', title: 'Alerts' }
			],
			{
				items: [{ kind: 'feature', id: '3', title: 'Webhooks', why: 'needs a person' }],
				trackerCannotList: false
			}
		);
	};
	const tableHtml = async () =>
		atTable((await get('/')).text)[1]?.split('<div class="overview">')[0] ?? '';

	it('adds Table to the toggle and renders a row per Feature with five sortable columns and no State, what needs the person first, then in Queue order', async () => {
		seed();
		await open();
		const page = (await get('/')).text;
		expect(page).toContain('<a href="#table" data-view="table">Table</a>');
		const table = await tableHtml();
		for (const name of ['Id', 'Title', 'Time', 'Cost', 'Outcome'])
			expect(table).toContain(`data-sort="${name.toLowerCase()}">${name}</button>`);
		// each Standing heads its own rows, so no row repeats it in a column
		expect(table).not.toContain('data-sort="state"');
		expect(table).not.toContain('class="col-state"');
		const ids = [...table.matchAll(/<tr data-state="(\w+)"[^>]*data-id="(\d+)"/g)].map(
			(m) => `${m[1] ?? ''}:${m[2] ?? ''}`
		);
		// #32's last build failed and it carries no Signal, so it waits on the person
		// in the stacked Board's order: Waiting on you, Building, Pull request, Queue, Shelf, Merged
		expect(ids).toEqual(['waiting:3', 'waiting:32', 'pull:31', 'queue:9', 'queue:10']);
		expect(table).toContain('href="https://example.test/pull/31"');
		expect(table).toContain('>draft pull request</a>');
		expect(table).toContain('failed: check red');
		// a row's pull request and Logbook sit in its links, which the page shows on hover or focus; neither stands beside the title
		const pull = table.split('data-id="31"')[1]?.split('</tr>')[0] ?? '';
		expect(pull).toMatch(
			/<span class="ra"><a class="act ext"[^>]*>draft pull request<\/a> <a class="open book-link"/
		);
		expect(pull).not.toMatch(/col-title">[^]*book-link[^]*<\/td><td class="col-time"/);
		// a row with no Ticket count says nothing, rather than that the count is unknown
		expect(table).not.toContain('count unknown');
	});

	it('keeps a Table row quiet at rest: its links on hover or focus, its mark only while a sort mixes the Standings', () => {
		expect(STYLE).toContain('.table tbody tr:is(:hover, :focus-within) .ra { opacity: 1; }');
		expect(STYLE).toMatch(/\.ra \{[^}]*opacity: 0;[^}]*position: absolute;/);
		expect(STYLE).toContain('.table td.col-title .gm { display: none; }');
		expect(STYLE).toContain(
			'.table:has(th button[data-sort][data-on="true"]) td.col-title .gm { display: inline-block; }'
		);
		// a touch screen has no hover, so the links stay in view there
		expect(STYLE).toMatch(/@media \(hover: none\) \{\n\t\.ra \{ background: none; opacity: 1;/);
	});

	// the page script run against rows read from the served table
	const sandbox = (html: string, store: Record<string, string>) => {
		interface Row {
			dataset: Record<string, string>;
			hidden: boolean;
		}
		// the Table's rows only: the Fleet's rows are another view's, with their own script-free markup
		const tableRows =
			html.split('<div class="table">')[1]?.split('<div class="overview">')[0] ?? '';
		const rows: Row[] = [...tableRows.matchAll(/<tr (data-state="[^>]*)>/g)].map((m) => {
			const dataset: Record<string, string> = {};
			for (const a of (m[1] ?? '').matchAll(/data-([\w-]+)="([^"]*)"/g))
				dataset[(a[1] ?? '').replace(/-(\w)/g, (_, c: string) => c.toUpperCase())] = a[2] ?? '';
			return { dataset, hidden: false };
		});
		const body = {
			list: rows,
			appendChild(r: Row) {
				body.list = body.list.filter((x) => x !== r);
				body.list.push(r);
			}
		};
		const panels: { dataset: Record<string, string>; onclick?: (e: unknown) => void } = {
			dataset: {}
		};
		const item = (attr: string, k: string): { dataset: Record<string, string> } => ({
			dataset: { [attr]: k }
		});
		const sorts = ['id', 'title', 'time', 'cost', 'outcome'].map((k) => item('sort', k));
		const chips = ['shelf', 'queue', 'building', 'waiting', 'pull', 'merged'].map((k) =>
			item('chip', k)
		);
		let focused: string | null = null;
		const picks = ['any', 'draftOpened', 'failed', 'handedBack'].map((k) => ({
			...item('pick', k),
			focus: () => {
				focused = k;
			}
		}));
		// the line under the filters that says how many rows show
		const shown = { textContent: '' };
		// the line a filter that matches nothing shows, and the folded filters' count of what is on
		const none = { hidden: true };
		const fon = { textContent: '' };
		let message: ((e: { data: string }) => void) | undefined;
		const code = html.split('<script>')[2]?.split('</script>')[0] ?? '';
		// the page's URL, whose # names the view
		const location = { hash: '#overview' };
		const withRows = rows.map((r) => Object.assign(r, { parentNode: body }));
		return {
			rows: () => body.list,
			sorts,
			chips,
			picks,
			shown,
			none,
			fon,
			focused: () => focused,
			panels,
			location,
			load: (matchMedia: (q: string) => { matches: boolean } = noMedia) => {
				runInStandIn(code, {
					matchMedia,
					location,
					document: {
						getElementById: () => panels,
						querySelectorAll: (sel: string) =>
							sel === 'tr[data-state]'
								? [...body.list]
								: sel === 'button[data-sort]'
									? sorts
									: sel === 'button[data-chip]'
										? chips
										: sel === 'button[data-pick]'
											? picks
											: sel === '[data-shown]'
												? [shown]
												: sel === '[data-none]'
													? [none]
													: sel === '[data-fon]'
														? [fon]
														: []
					},
					localStorage: {
						getItem: (k: string) => store[k] ?? null,
						setItem: (k: string, v: string) => (store[k] = v)
					},
					Idiomorph,
					EventSource: function EventSource() {
						return {
							set onmessage(f: (e: { data: string }) => void) {
								message = f;
							}
						};
					},
					setInterval: () => 0
				});
			},
			click: (
				item: { dataset: Record<string, string> },
				attr: 'sort' | 'chip' | 'pick' | 'goto' | 'gfold' | 'clear'
			) =>
				panels.onclick?.({
					target: {
						closest: (sel: string) =>
							sel === `[data-${attr}]` || sel === `button[data-${attr}]` ? item : null
					}
				}),
			refresh: () => message?.({ data: JSON.stringify('') }),
			withRows
		};
	};
	const order = (s: ReturnType<typeof sandbox>) => s.rows().map((r) => r.dataset['id']);

	it('sorts by a header, reverses on a second click, filters by chip, and keeps both over a refresh and a reload', async () => {
		seed();
		await open();
		const page = (await get('/')).text;
		const store: Record<string, string> = {};
		const s = sandbox(page, store);
		s.load();
		expect(order(s)).toEqual(['3', '32', '31', '9', '10']);
		const idSort = defined(s.sorts[0], 'sort');
		s.click(idSort, 'sort');
		expect(order(s)).toEqual(['3', '9', '10', '31', '32']);
		s.click(idSort, 'sort');
		expect(order(s)).toEqual(['32', '31', '10', '9', '3']);
		const time = defined(s.sorts[2], 'sort');
		s.click(time, 'sort');
		// 31 took 5 minutes, 32 took 10; rows with no time come last
		expect(order(s).slice(0, 2)).toEqual(['31', '32']);
		s.click(defined(s.chips[4], 'chip'), 'chip');
		expect(s.rows().map((r) => r.hidden)).toEqual([false, true, true, true, true]);
		expect(order(s).filter((_, i) => !s.rows()[i]?.hidden)).toEqual(['31']);

		// a live refresh swaps the panels' content but the arrangement stays
		s.refresh();
		expect(order(s).slice(0, 2)).toEqual(['31', '32']);
		expect(s.rows().filter((r) => r.hidden)).toHaveLength(4);

		// a reload reads it back from local storage
		const again = sandbox(page, store);
		again.load();
		expect(order(again).slice(0, 2)).toEqual(['31', '32']);
		expect(again.rows().filter((r) => r.hidden)).toHaveLength(4);
		expect(again.chips.map((c) => c.dataset['on'])).toEqual([
			'false',
			'false',
			'false',
			'false',
			'true',
			'false'
		]);
	});

	it("folds a Standing's rows under its head and back, keeps the fold over a reload, and shows them while a column's sort hides the heads", async () => {
		seed();
		await open();
		const page = (await get('/')).text;
		const table = await tableHtml();
		// each head's name is the button that folds it
		expect(table).toContain(
			'<button type="button" class="gfold" data-gfold="waiting" aria-expanded="true"><i class="chev" aria-hidden="true"></i><i class="gm"></i>Waiting on you <span class="gn" data-group-count>'
		);
		const store: Record<string, string> = {};
		// with reduced motion the rows fold at once, with no animation to wait for
		const still = () => ({ matches: true, addEventListener: () => {} });
		const s = sandbox(page, store);
		s.load(still);
		const hidden = () => s.rows().map((r) => `${r.dataset['id'] ?? ''}:${String(r.hidden)}`);
		s.click({ dataset: { gfold: 'waiting' } }, 'gfold');
		expect(hidden()).toEqual(['3:true', '32:true', '31:false', '9:false', '10:false']);
		expect(JSON.parse(store['nightjar-table'] ?? '{}')).toMatchObject({ folded: ['waiting'] });
		const again = sandbox(page, store);
		again.load(still);
		expect(again.rows().filter((r) => r.hidden)).toHaveLength(2);
		// a column's sort mixes the Standings and hides their heads, so nothing stays folded under one
		again.click(defined(again.sorts[0], 'sort'), 'sort');
		expect(again.rows().filter((r) => r.hidden)).toHaveLength(0);
		again.click(defined(again.sorts[0], 'sort'), 'sort');
		again.click(defined(again.sorts[0], 'sort'), 'sort');
		s.click({ dataset: { gfold: 'waiting' } }, 'gfold');
		expect(s.rows().filter((r) => r.hidden)).toHaveLength(0);
		// the rows leave and come back by a short fade, which reduced motion turns off
		expect(STYLE).toContain('@keyframes row-in {');
		expect(STYLE).toContain(
			'.table tbody tr[data-motion="in"] { animation: none; } .table tbody tr[data-motion="out"] { animation: none; }'
		);
		expect(STYLE).toContain('tr.group[data-folded="true"] .chev {');
	});

	it('offers the outcomes as a labelled group of buttons beside the state chips', async () => {
		seed();
		await open();
		const table = await tableHtml();
		const after = table.split('<div class="chips" role="group" aria-label="Outcome">')[1] ?? '';
		const group = after.split('</div>')[0] ?? '';
		const buttons = [...group.matchAll(/data-pick="(\w+)">([^<]*)</g)];
		expect(buttons.map((m) => `${m[1] ?? ''}:${m[2] ?? ''}`)).toEqual([
			'any:Any',
			'draftOpened:Draft opened',
			'failed:Failed',
			'handedBack:Handed back'
		]);
		expect(group).toContain('class="chips-label">Outcome</span>');
		// they are buttons, so a keyboard reaches and presses them
		expect(group).not.toContain('<a ');
	});

	it('filters by outcome, says how many rows show, and keeps the filter over a refresh and a reload', async () => {
		seed();
		await open();
		const page = (await get('/')).text;
		const store: Record<string, string> = {};
		const s = sandbox(page, store);
		s.load();
		const visible = (x: ReturnType<typeof sandbox>) => x.rows().filter((r) => !r.hidden);
		const ids = (x: ReturnType<typeof sandbox>) => visible(x).map((r) => r.dataset['id']);
		const pick = (i: number) => defined(s.picks[i], 'outcome button');
		const [any, done, failed, waiting] = [pick(0), pick(1), pick(2), pick(3)];
		expect(ids(s)).toEqual(['3', '32', '31', '9', '10']);
		expect(s.shown.textContent).toBe('');
		expect(s.picks.map((p) => p.dataset['on'])).toEqual(['true', 'false', 'false', 'false']);

		s.click(failed, 'pick');
		expect(ids(s)).toEqual(['32']);
		expect(s.shown.textContent).toBe('Showing 1 of 5 Features');
		expect(s.picks.map((p) => p.dataset['on'])).toEqual(['false', 'false', 'true', 'false']);
		// a Feature that failed is not a completed one
		s.click(done, 'pick');
		expect(ids(s)).toEqual(['31']);
		// a failed Feature with no Signal waits on the person too
		s.click(waiting, 'pick');
		expect(ids(s)).toEqual(['3', '32']);
		s.click(any, 'pick');
		expect(ids(s)).toEqual(['3', '32', '31', '9', '10']);
		expect(s.shown.textContent).toBe('');

		// it works with the state chips and the sort
		s.click(failed, 'pick');
		s.click(defined(s.chips[3], 'chip'), 'chip');
		expect(ids(s)).toEqual(['32']);
		s.click(defined(s.chips[3], 'chip'), 'chip');
		s.click(defined(s.sorts[0], 'sort'), 'sort');
		expect(ids(s)).toEqual(['32']);

		// a live refresh keeps it
		s.refresh();
		expect(ids(s)).toEqual(['32']);

		// a reload reads it back from local storage
		const again = sandbox(page, store);
		again.load();
		expect(ids(again)).toEqual(['32']);
		expect(again.picks.map((p) => p.dataset['on'])).toEqual(['false', 'false', 'true', 'false']);
	});

	it('holds a row to its Last Build word when it names one, so the filter and the word beside the row agree', async () => {
		seed();
		await open();
		const page = (await get('/')).text;
		const s = sandbox(page, {});
		const row = (id: string) =>
			defined(
				s.rows().find((r) => r.dataset['id'] === id),
				`row ${id}`
			);
		// 31 stands in Pull request with a draft, yet its Last Build says Handed back (ADR 0039); 3 and 32 wait on the person, yet their Last Build says Failed
		row('31').dataset['lstate'] = 'handedBack';
		row('3').dataset['lstate'] = 'failed';
		row('32').dataset['lstate'] = 'failed';
		s.load();
		const ids = () =>
			s
				.rows()
				.filter((r) => !r.hidden)
				.map((r) => r.dataset['id']);
		s.click(defined(s.picks[3], 'Handed back'), 'pick');
		expect(ids()).toEqual(['31']);
		s.click(defined(s.picks[2], 'Failed'), 'pick');
		expect(ids()).toEqual(['3', '32']);
		// Draft opened is no row's Last Build here, so none shows, though 31 stands in Pull request
		s.click(defined(s.picks[1], 'Draft opened'), 'pick');
		expect(ids()).not.toContain('31');
	});

	it('says when the filters match nothing, clears them from there, and counts what is on for the folded filters', async () => {
		seed();
		await open();
		const page = (await get('/')).text;
		const table = await tableHtml();
		expect(table).toContain(
			'<p class="empty" data-none hidden>No Feature matches these filters. <button type="button" class="act" data-clear>Clear filters</button></p>'
		);
		expect(table).toContain(
			'<div class="chips" role="group" aria-label="Standing"><span class="chips-label">Standing</span>'
		);
		const store: Record<string, string> = {};
		const s = sandbox(page, store);
		s.load();
		expect(s.none.hidden).toBe(true);
		expect(s.fon.textContent).toBe('none on');
		// Merged and Failed together match no row
		s.click(defined(s.chips[5], 'chip'), 'chip');
		s.click(defined(s.picks[2], 'outcome button'), 'pick');
		expect(s.rows().every((r) => r.hidden)).toBe(true);
		expect(s.none.hidden).toBe(false);
		expect(s.fon.textContent).toBe('2 on');
		s.click({ dataset: { clear: '' } }, 'clear');
		expect(s.rows().some((r) => r.hidden)).toBe(false);
		expect(s.none.hidden).toBe(true);
		expect(s.fon.textContent).toBe('none on');
		expect(JSON.parse(store['nightjar-table'] ?? '{}')).toMatchObject({
			states: [],
			outcome: 'any'
		});
	});

	it('ignores a stored outcome it does not know, and one stored by an older page', async () => {
		seed();
		await open();
		const page = (await get('/')).text;
		for (const kept of [
			{ states: [], outcome: 'bogus' },
			{ states: [], sort: 'id' }
		]) {
			const s = sandbox(page, { 'nightjar-table': JSON.stringify(kept) });
			s.load();
			expect(s.rows().filter((r) => r.hidden)).toHaveLength(0);
			expect(s.picks.map((p) => p.dataset['on'])).toEqual(['true', 'false', 'false', 'false']);
		}
	});

	it('takes a count on the Overview to the Table filtered to it, and focuses the filter', async () => {
		seed();
		await open();
		const page = (await get('/')).text;
		const store: Record<string, string> = {};
		const s = sandbox(page, store);
		s.load();
		expect(s.panels.dataset['view']).toBe('overview');
		s.click({ dataset: { goto: 'failed' } }, 'goto');
		// the Table, at its own URL, so Back returns to the Overview
		expect(s.panels.dataset['view']).toBe('table');
		expect(s.location.hash).toBe('table');
		expect(JSON.parse(store['nightjar-table'] ?? '{}')).toMatchObject({ outcome: 'failed' });
		const shown = s.rows().filter((r) => !r.hidden);
		expect(shown.map((r) => r.dataset['id'])).toEqual(['32']);
		expect(s.focused()).toBe('failed');
	});
});

describe('nightjar ui last seven days', () => {
	// `at` is Fri 30 Oct 2026, 09:00 local: the week runs from Sat 24 Oct 00:00
	const day = (d: number, hour = 12) => new Date(2026, 9, d, hour, 0);
	const statusAt = (when: Date) =>
		new StatusFile({
			path: join(root, '.factory', 'status.json'),
			spend: fileSpend(ledgerFile()),
			now: () => when,
			pid: 42,
			dailyUsd: 8
		});
	const spent = (when: Date, costUsd: number, feature = '1') =>
		record(ledgerFile(), {
			at: when.toISOString(),
			repo: 'o/r',
			feature,
			ticket: '2',
			branch: 'b',
			step: 'build',
			session: 's',
			costUsd,
			outcome: 'built'
		});
	const panels = () => renderPanels(root, readFactory(root, { alive: () => true, now: () => at }));
	const weekOf = () => panels().split('<section id="week">')[1]?.split('</section>')[0] ?? '';

	it('opens the Overview with the four counts of the week, leaving out the lines outside it', () => {
		// the evening before the week, and a Session of each day in it
		spent(day(23, 23), 100);
		spent(day(24, 0), 1);
		spent(day(25), 2);
		spent(day(30, 8), 4.5);
		// each Feature's Builds are read from its Logbook, by the fold
		const logbook = fileLogbook(root);
		const built = (feature: string, when: Date, ...ends: (Decision & Place)[]) => {
			logbook.write({
				at: when.toISOString(),
				feature,
				kind: 'buildStarted',
				by: 'go',
				branch: 'b',
				workflow: null
			});
			for (const end of ends) logbook.write({ at: when.toISOString(), feature, ...end });
		};
		built('33', day(20), { kind: 'pullOpened', url: 'https://x.test/33', created: true });
		built('31', day(25), { kind: 'pullOpened', url: 'https://x.test/31', created: true });
		// it failed, and was handed back too: its event in status.json is the same fault, counted once
		built(
			'32',
			day(28),
			{ kind: 'fault', place: 'in the Review', why: 'check red', passing: false },
			{ kind: 'handed', to: 'needsInfo', why: 'check red' }
		);
		statusAt(day(28)).happened({ kind: 'failed', feature: '32', why: 'check red' });
		built('40', day(29), { kind: 'handed', to: 'needsInfo', why: 'needs info', ticket: '41' });
		statusAt(at).doing({ kind: 'idle', nextPollAt: at.toISOString() });

		const overview = panels().split('<div class="overview">')[1] ?? '';
		// it comes first, before what is Building
		expect(overview.startsWith('<section id="week"><h2 title="')).toBe(true);
		expect(overview).toContain('>Last seven days</h2>');
		const week = weekOf();
		expect(week).toContain('<b>1</b> Feature opened a draft');
		expect(week).toContain('<b>1</b> Feature failed');
		// the failed Feature was handed back too, and counts as failed alone
		expect(week).toContain('<b>1</b> Feature handed back');
		expect(week).toContain('<li><b>$7.50</b> spent</li>');
	});

	it('links each count of Features to the Table, and the dollars to nothing', () => {
		const week = weekOf();
		for (const pick of ['draftOpened', 'failed', 'handedBack'])
			expect(week).toMatch(new RegExp(`<a class="count" href="#panels" data-goto="${pick}">`));
		expect(week.match(/<a /g)).toHaveLength(3);
		// each link says what the Table will show, which is not the week's alone
		expect(week).toContain(
			'<span class="sr">, show every Feature whose latest Build opened a draft, from any day in the Table</span>'
		);
		expect(week).toContain(
			'<span class="sr">, show every Feature whose latest Build failed, from any day in the Table</span>'
		);
		expect(week).toContain(
			'<span class="sr">, show every Feature whose latest Build was handed back, from any day in the Table</span>'
		);
		// how they are counted is a tooltip on the heading, not a paragraph
		expect(week).toContain(
			'A count opens the Table filtered by the same Build word, read from the latest Build of each Feature, of any day.'
		);
		expect(week).not.toContain('<p class="meta">');
		// words carry the meaning, not a colour
		expect(week).toContain('Features opened a draft');
		expect(week).toContain('Features failed');
	});

	it('shows zeros, not an error, for a repo with no ledger and no status', () => {
		const week = weekOf();
		expect(week).toContain('<b>0</b> Features opened a draft');
		expect(week).toContain('<b>0</b> Features failed');
		expect(week).toContain('<b>0</b> Features handed back');
		expect(week).toContain('<li><b>$0.00</b> spent</li>');
	});

	it('counts an old ledger line with no models, and skips a ledger line that does not parse', () => {
		mkdirSync(join(root, '.factory'), { recursive: true });
		writeFileSync(ledgerFile(), 'not json\n');
		spent(day(29), 3);
		expect(weekOf()).toContain('<li><b>$3.00</b> spent</li>');
	});

	it('names the window of the Overview’s Merged count beside it, as the week’s heading names its own', () => {
		const overview = panels().split('<div class="overview">')[1] ?? '';
		const merged = overview.split('<section id="merged"')[1]?.split('</section>')[0] ?? '';
		expect(merged).toMatch(/<h2>Merged[^]*? <small>last 7 days<\/small><\/h2>/);
	});

	it('draws the week in a hand-made view that has none as zeros', () => {
		const { week: _week, ...view } = readFactory(root, { alive: () => true, now: () => at });
		expect(renderPanels(root, view)).toContain('<li><b>$0.00</b> spent</li>');
	});

	it('has a style for the counts and the filter, and keeps their targets large on a phone', async () => {
		await open();
		const page = styleOf((await get('/')).text);
		expect(page).toMatch(/@media \(pointer: coarse\) \{[^}]*a\.count[^}]*min-height: 44px/);
		expect(page).toContain('.week {');
		expect(page).toContain('.filters {');
	});
});

describe('nightjar ui page, more', () => {
	it('shows a paused run with why', async () => {
		status().doing({ kind: 'paused', why: 'daily limit reached', until: null });
		await open();
		const page = (await get('/')).text;
		expect(page).toContain('<span class="state">paused</span>');
		expect(page).toContain('daily limit reached');
		// a Pause that goes on by itself is not the person's move
		expect(page).not.toContain('class="held"');
	});

	it('gives a run Paused on its Daily limit to the person, with how to spend more today', async () => {
		record(ledgerFile(), {
			at: at.toISOString(),
			repo: 'o/r',
			feature: '7',
			ticket: '8',
			branch: 'b',
			step: 'build',
			session: 's',
			costUsd: 9,
			outcome: 'built'
		});
		status().doing({
			kind: 'paused',
			why: 'the day is over $8.00',
			until: new Date(at.getTime() + 1_800_000).toISOString()
		});
		await open();
		const page = (await get('/')).text;
		const head = page.split('<header>')[1]?.split('<section id="cards">')[0] ?? '';
		expect(head).toContain('<span class="state" data-yours>paused</span>');
		expect(head).toContain(
			'<b>Paused on your Daily limit, so no new build starts before tomorrow.</b> To spend more today, raise the Daily limit in <a href="/settings#set-dailyUsd">Settings</a>; the run then goes on by itself.'
		);
		// the time it looks again is not when it goes on, so neither the header nor Running names it
		expect(head).not.toContain('until <time');
		// neither Running nor a notice on Today repeats the Pause, and the line keeps the run's own words
		expect(page).not.toContain('<p class="said">Paused');
		expect(page).not.toContain('<section class="notice" data-notice="pause"');
		expect(head).toContain('the run then goes on by itself. the day is over $8.00.');
	});

	describe('review fixes', () => {
		const building = () => {
			const file = status();
			file.doing({
				kind: 'building',
				feature: '5',
				title: 'Search',
				ticket: '7',
				step: 'build',
				round: 1,
				rounds: 3,
				session: null,
				startedAt: at.toISOString(),
				tickets: [
					{ id: '7', title: 'Query', state: 'building' },
					{ id: '8', title: 'Facets', state: 'waiting', why: 'needs info' }
				]
			});
			file.happened({ kind: 'failed', feature: '9', title: 'Retry', why: 'it broke' });
			return file;
		};

		it('gives a failed Feature its Standing in the Table, and says its last build failed', async () => {
			building();
			await open();
			const page = (await get('/')).text;
			const row =
				page
					.split('<tr ')
					.slice(1)
					.find((r) => r.includes('Retry')) ?? '';
			expect(row).toContain('<i class="gm" title="Waiting on you"></i>');
			expect(row).toContain('data-failed="true"');
			expect(row).toContain('last build failed: it broke');
		});

		it('names a waiting Ticket needs a person, not waiting', async () => {
			building();
			await open();
			const page = (await get('/')).text;
			expect(page).toContain('<small>needs a person: needs info</small>');
			expect(page).not.toContain('<small>waiting');
		});

		it("marks each Ticket in the drawer with the card's own egg: one waiting its turn is dashed, only one left for a person gets the bang", async () => {
			status().doing({
				kind: 'building',
				feature: '272',
				title: 'Custom views',
				ticket: '3',
				step: 'build',
				round: 1,
				rounds: 3,
				session: null,
				startedAt: at.toISOString(),
				tickets: [
					{ id: '1', title: 'Models', state: 'built' },
					{ id: '3', title: 'Views list', state: 'building' },
					{ id: '4', title: 'Share links', state: 'waiting', why: 'waits for #3' },
					{ id: '5', title: 'Facets', state: 'waiting', why: 'needs info' }
				]
			});
			await open();
			const page = (await get('/')).text;
			const panel = page.split('<aside class="detail"')[1]?.split('</aside>')[0] ?? '';
			expect(panel).toContain('<li class="built"><i class="egg built"></i>');
			expect(panel).toContain('<li class="building"><i class="egg building"></i>');
			// a dependency wait is the card's dashed egg, not a person's
			expect(panel).toMatch(
				/<li class="notStarted"><i class="egg notStarted"><\/i>.*Share links <small>waits for #3<\/small>/
			);
			expect(panel).toMatch(
				/<li class="need"><i class="egg need"><\/i>.*Facets <small>needs a person: needs info<\/small>/
			);
			// the card draws the same four eggs
			expect(page).toContain(
				'<i class="slot"><i class="egg built"></i></i><i class="slot"><i class="egg building"></i></i><i class="slot"><i class="egg notStarted"></i></i><i class="slot"><i class="egg need"></i></i>'
			);
		});

		it('draws an unbuilt Ticket as the socket alone, as the Article says', async () => {
			building();
			await open();
			const page = (await get('/')).text;
			expect(page).not.toContain('<i class="egg notStarted"></i>not started');
			expect(readFileSync('docs/articles/ui.md', 'utf8')).toContain(
				'an empty slot is **not started**'
			);
		});

		it('lets a keyboard scroll the Table', async () => {
			building();
			await open();
			const page = (await get('/')).text;
			expect(page).toContain(
				'<div class="scroll" tabindex="0" role="region" aria-label="Feature table"'
			);
			// a chip is a toggle and says it is pressed; a view is a link and says it is the current page
			expect(page).toContain("'aria-pressed'");
			expect(page).toContain("attr(b, 'aria-current', 'page')");
		});
	});
});

describe('nightjar ui audit fixes', () => {
	// the page's one stylesheet, as a browser gets it
	const css = async () => {
		await open();
		const page = (await get('/')).text;
		const style = styleOf(page);
		return { page, style };
	};
	// the rule a selector leads, alone or first in a list (`a.act, button.act {`)
	const rule = (style: string, selector: string) =>
		style.split('\n').find((l) => l.startsWith(`${selector} {`) || l.startsWith(`${selector}, `)) ??
		'';

	it('has a status region outside the panels that stays out of sight', async () => {
		const { page, style } = await css();
		expect(page).toContain('<p id="live" class="sr" role="status"></p>');
		expect(page.indexOf('id="live"')).toBeLessThan(page.indexOf('<main id="panels"'));
		expect(style.split('\n').find((l) => l.startsWith('.sr,'))).toContain('clip');
	});

	it('announces a Feature that moves into Waiting on you, and no other move', async () => {
		await open();
		const script = (await get('/')).text.split('<script>')[2]?.split('</script>')[0] ?? '';
		const live = { textContent: '' };
		const shown: Record<string, string> = {};
		const panels = { dataset: shown, innerHTML: '' };
		const row = (id: string, title: string) => ({
			dataset: { state: 'waiting', id, named: `#${id}`, title }
		});
		const webhooks = row('3', 'Webhooks');
		const audit = row('4', 'Audit log');
		// the Table's rows in Waiting on you; a move anywhere else takes a row out of it
		let waiting = [webhooks];
		let message: ((e: { data: string }) => void) | undefined;
		const frames: Array<() => void> = [];
		const flush = () => frames.splice(0).forEach((f) => f());
		runInStandIn(script, {
			matchMedia: noMedia,
			requestAnimationFrame: (f: () => void) => frames.push(f),
			document: {
				getElementById: (id: string) => (id === 'live' ? live : panels),
				querySelectorAll: (sel: string) => (sel === 'tr[data-state="waiting"]' ? waiting : [])
			},
			localStorage: { getItem: () => null, setItem: () => {} },
			Idiomorph,
			EventSource: function EventSource() {
				return {
					set onmessage(f: (e: { data: string }) => void) {
						message = f;
					}
				};
			},
			setInterval: () => 0
		});
		const push = () => {
			message?.({ data: JSON.stringify('') });
			flush();
		};
		expect(live.textContent).toBe('');
		push();
		expect(live.textContent).toBe('');
		waiting = [webhooks, audit];
		push();
		expect(live.textContent).toBe('#4 Audit log moved to Waiting on you');
		// a move out of Waiting on you says nothing
		waiting = [audit];
		push();
		expect(live.textContent).toBe('#4 Audit log moved to Waiting on you');
		// a repeat of the same text is cleared first, so assistive tech reads it again
		waiting = [];
		push();
		waiting = [audit];
		message?.({ data: JSON.stringify('') });
		expect(live.textContent).toBe('');
		flush();
		expect(live.textContent).toBe('#4 Audit log moved to Waiting on you');
	});

	const BUTTONS = ['th button', '.side a', '.chips button', 'button.copy', 'a.act', 'a.open'];
	it('gives sort buttons, the sidebar’s entries, chips, copy buttons and links a 24px hit area, 44px on touch', async () => {
		const { style } = await css();
		for (const s of BUTTONS) expect(rule(style, s), s).toContain('min-height: 24px');
		const coarse = style.split('@media (pointer: coarse)')[1] ?? '';
		for (const s of BUTTONS) expect(coarse, s).toContain(s);
		expect(coarse).toContain('min-height: 44px');
	});

	it('keeps every font size on the 11.5px to 16px ramp and its two display sizes, 20px and 32px', async () => {
		const { style } = await css();
		// the ramp is Quiet's --text steps on :root, which Dusk 2 sets to sizes of its own (src/ui-style.spec.ts holds those), and every font size names one of them
		const root = style.split('\n').filter((l) => l.startsWith(':root {'));
		const ramp = Object.fromEntries(
			[...root.join('\n').matchAll(/--text-([\w-]+): (\d*\.?\d+)px;/g)].map(
				([, k = '', v = '']) => [k, v]
			)
		);
		expect(Object.values(ramp)).toEqual([
			'11.5',
			'12',
			'12.5',
			'13',
			'13.5',
			'14',
			'16',
			'20',
			'32'
		]);
		expect(style).not.toMatch(/font(?:-size)?:[^;}]*?\d*\.?\d+px/);
		const used = [...style.matchAll(/font(?:-size)?:[^;}]*?var\(--text-([\w-]+)\)/g)];
		expect(used.length).toBeGreaterThan(0);
		expect(used.map(([, k]) => k).filter((k) => !(k !== undefined && k in ramp))).toEqual([]);
	});

	it("lays the Board out as cards, each state's in a grid that fills the Board's width, with no head row", async () => {
		const { style } = await css();
		expect(rule(style, '.head')).toContain('display: none');
		expect(rule(style, '.lines')).toContain('grid-template-columns: repeat(auto-fill');
		expect(rule(style, '.entry')).toContain('border: 1px solid var(--line)');
	});

	// the rules inside the Board's container query, as lines
	const wide = (style: string) =>
		style.split('@container board (min-width: 1080px) {\n')[1]?.split('\n}')[0] ?? '';

	it('stands the six Mats side by side from 1080px of Board width, in flow order, and stacks them below it', async () => {
		const { page, style } = await css();
		// the container is the Board's own area, so what stands beside it counts
		expect(rule(style, '.left')).toContain('container: board / inline-size');
		expect(rule(style, '.mats')).toContain('flex-direction: column');
		const block = wide(style);
		expect(block).toContain('.mats { align-items: flex-start; flex-direction: row;');
		// the columns follow the page's source, so none is moved
		expect(block).toContain('.mat[data-state] { order: 0; }');
		// equal widths, top-aligned, and nothing in a column that scrolls on its own: only the row scrolls, sideways, when its Mats do not fit
		expect(block).toContain('.mat { flex: 1 1 0;');
		for (const l of [rule(style, '.mat'), rule(style, '.mats'), rule(style, '.lines')])
			expect(l).not.toMatch(/overflow(-[xy])?: (auto|scroll)/);
		expect(block).toMatch(/\.mats \{[^}]*overflow-x: auto/);
		expect(block).not.toMatch(/\.(mat|lines)(?![\w-])[^{]*\{[^}]*overflow/);
		// below it they stack, what needs the person first, by CSS: the source keeps the columns' order
		const stacked = ['waiting', 'building', 'pull', 'queue', 'shelf', 'merged'].map((s) =>
			Number(new RegExp(`\\.mat\\[data-state="${s}"\\] \\{ order: (\\d+); \\}`).exec(style)?.[1])
		);
		expect(stacked).toEqual([1, 2, 3, 4, 5, 6]);
		expect(page).toContain('<div class="mats"><section class="mat" data-state="shelf"');
	});

	it("gives each Mat's heading a dot, its name, its count and one sentence, and an empty one says none", async () => {
		const file = status();
		file.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		await open();
		const page = (await get('/')).text;
		const board = atTable(page)[0] ?? '';
		const sentences: Record<string, string> = {
			shelf: 'Yours, with no Go yet. Give the Go to build it.',
			queue: 'Has the Go. Waits for a free Slot.',
			building: 'A Slot holds it. Nightjar is building it now.',
			waiting: 'Needs info, needs a person, or its last build failed.',
			pull: 'Its pull request is open, draft or published.',
			merged: 'Its pull request merged in the last 7 days.'
		};
		for (const [state, sentence] of Object.entries(sentences)) {
			const mat =
				board.split(`<section class="mat" data-state="${state}"`)[1]?.split('</section>')[0] ?? '';
			expect(mat, state).toMatch(
				/<div class="tab"><h2>[^<]+<\/h2>(<i class="tally">\d+<\/i>)?<button/
			);
			expect(mat, state).toContain(`<p class="sentence">${sentence}</p>`);
		}
		// the dot is drawn in the Mat's hue
		const sheet = styleOf(page);
		expect(rule(sheet, '.tab::before')).toContain('background: var(--h)');
		const building = board.split('<section class="mat" data-state="building"')[1] ?? '';
		expect(building.split('</section>')[0]).toContain('<p class="empty">none</p>');
	});

	it('tells the Standings apart by the shape of their dot as well as its hue', async () => {
		const { style: sheet } = await css();
		const forms = ['shelf', 'queue', 'building', 'waiting', 'pull'].map((s) =>
			rule(sheet, `.mat[data-state="${s}"] .tab::before`)
				.split(' {')[1]
				?.replace(/var\(--[a-z0-9-]+\)/g, 'C')
		);
		// the five differ from each other, and from the plain dot that Merged's check (drawn in fleet.css, held in ui-style.spec.ts) replaces
		expect(new Set([...forms, rule(sheet, '.tab::before')]).size).toBe(6);
		for (const f of forms) expect(f).not.toMatch(/#[0-9a-f]{3,8}\b|rgba\(/i);
	});

	it('folds a Mat with a button that shows its state in aria-expanded, and starts Merged folded', async () => {
		status().doing({ kind: 'idle', nextPollAt: at.toISOString() });
		await open();
		const board = atTable((await get('/')).text)[0] ?? '';
		for (const state of ['shelf', 'queue', 'building', 'waiting', 'pull'])
			expect(board).toContain(
				`<button type="button" class="fold" data-mat="${state}" aria-expanded="true" aria-controls="mat-${state}"`
			);
		expect(board).toContain(
			'class="fold" data-mat="merged" aria-expanded="false" aria-controls="mat-merged"'
		);
		expect(board).toContain('<section class="mat" data-state="merged" data-folded="true"');
		expect(board).toContain('<section class="mat" data-state="queue" data-folded="false"');
		for (const state of ['shelf', 'queue', 'building', 'waiting', 'pull', 'merged'])
			expect(board).toContain(`<div class="lines" id="mat-${state}">`);
		const { style: sheet } = await css();
		expect(sheet).toContain('.mat[data-folded="true"] :is(.sentence, .lines) { display: none; }');
	});

	it('gives the fold control a 24px hit area, 44px on touch, and the page focus ring', async () => {
		const { style: sheet } = await css();
		const fold = rule(sheet, 'button.fold');
		expect(fold).toContain('min-height: 24px');
		expect(fold).toContain('min-width: 24px');
		const coarse = sheet.split('@media (pointer: coarse) {')[1]?.split('\n}')[0] ?? '';
		expect(coarse).toContain('button.fold, a.act');
		expect(coarse).toContain('button.fold { height: 44px; min-width: 44px; width: 44px; }');
		// the one focus rule covers every button
		expect(rule(sheet, 'a:focus-visible, button:focus-visible')).toContain(
			'outline: 2px solid var(--accent)'
		);
		expect(rule(sheet, 'button.fold')).not.toContain('outline');
	});

	describe("the Mats' folds in the browser", () => {
		type El = {
			dataset: Record<string, string>;
			setAttribute: (k: string, v: string) => void;
			attrs: Record<string, string>;
			closest: (s: string) => unknown;
		};
		// the page's script over a Board of two Mats, a stand-in storage and one click on a fold button
		const run = async (storage: {
			getItem: (k: string) => string | null;
			setItem: (k: string, v: string) => void;
		}) => {
			await open();
			const script = (await get('/')).text.split('<script>')[2]?.split('</script>')[0] ?? '';
			const mat = (name: string, folded: boolean) => {
				const sectionData: Record<string, string> = { folded: String(folded) };
				const section = { dataset: sectionData };
				const attrs: Record<string, string> = { 'aria-expanded': String(!folded) };
				const button: El = {
					dataset: { mat: name },
					attrs,
					setAttribute: (k, v) => {
						attrs[k] = v;
					},
					closest: (s) => (s === '.mat' ? section : null)
				};
				return { section, button };
			};
			const mats = { queue: mat('queue', false), merged: mat('merged', true) };
			const panels: { dataset: Record<string, string>; onclick?: (e: unknown) => void } = {
				dataset: {}
			};
			runInStandIn(script, {
				matchMedia: noMedia,
				requestAnimationFrame: (f: () => void) => f(),
				document: {
					getElementById: (id: string) =>
						id === 'panels' ? panels : { dataset: {}, innerHTML: '', textContent: '' },
					querySelectorAll: (sel: string) =>
						sel === 'button[data-mat]' ? [mats.queue.button, mats.merged.button] : []
				},
				localStorage: storage,
				Idiomorph,
				EventSource: function EventSource() {
					return {};
				},
				setInterval: () => 0
			});
			const click = (name: 'queue' | 'merged') =>
				panels.onclick?.({
					target: { closest: (s: string) => (s === 'button[data-mat]' ? mats[name].button : null) }
				});
			return { mats, click };
		};

		it('folds and unfolds on a click, keeps the choice in local storage and draws it again on a reload', async () => {
			const kept: Record<string, string> = {};
			const storage = {
				getItem: (k: string) => kept[k] ?? null,
				setItem: (k: string, v: string) => {
					kept[k] = v;
				}
			};
			const first = await run(storage);
			expect(first.mats.merged.section.dataset.folded).toBe('true');
			expect(first.mats.merged.button.attrs['aria-expanded']).toBe('false');
			first.click('queue');
			first.click('merged');
			expect(first.mats.queue.section.dataset.folded).toBe('true');
			expect(first.mats.queue.button.attrs['aria-expanded']).toBe('false');
			expect(first.mats.merged.section.dataset.folded).toBe('false');
			expect(first.mats.merged.button.attrs['aria-expanded']).toBe('true');
			const saved: unknown = JSON.parse(kept['nightjar-folds'] ?? 'null');
			expect(saved).toEqual({ queue: true, merged: false });
			// a reload: the page comes as the server drew it, and the script puts the choices back
			const again = await run(storage);
			expect(again.mats.queue.section.dataset.folded).toBe('true');
			expect(again.mats.merged.section.dataset.folded).toBe('false');
			again.click('queue');
			expect(again.mats.queue.section.dataset.folded).toBe('false');
		});

		it('works with local storage unavailable: Merged folded, and a fold still folds', async () => {
			const broken = {
				getItem: (): string | null => {
					throw new Error('denied');
				},
				setItem: () => {
					throw new Error('denied');
				}
			};
			const page = await run(broken);
			expect(page.mats.merged.section.dataset.folded).toBe('true');
			page.click('queue');
			expect(page.mats.queue.section.dataset.folded).toBe('true');
			// a kept value that is not what the page wrote is ignored
			const junk = await run({ getItem: () => '{"queue":"yes","merged":[1]}', setItem: () => {} });
			expect(junk.mats.queue.section.dataset.folded).toBe('false');
			expect(junk.mats.merged.section.dataset.folded).toBe('true');
		});
	});

	it("draws a picked period's bars from nothing, once, and not under reduced motion", async () => {
		await open();
		const script = (await get('/')).text.split('<script>')[2]?.split('</script>')[0] ?? '';
		const marks: string[] = [];
		const win = {
			getBoundingClientRect: () => marks.push('layout'),
			setAttribute: (k: string) => marks.push(`+${k}`),
			removeAttribute: (k: string) => marks.push(`-${k}`)
		};
		const asked: string[] = [];
		const panels: { dataset: Record<string, string>; onclick?: (e: unknown) => void } = {
			dataset: { view: 'measures' }
		};
		runInStandIn(script, {
			matchMedia: noMedia,
			location: { hash: '#measures' },
			history: { replaceState: () => {} },
			document: {
				getElementById: (id: string) =>
					id === 'panels' ? panels : { dataset: {}, innerHTML: '', textContent: '' },
				querySelector: (sel: string) => (asked.push(sel), win),
				querySelectorAll: () => []
			},
			localStorage: { getItem: () => null, setItem: () => {} },
			EventSource: function EventSource() {
				return {};
			},
			setInterval: () => 0
		});
		const button = { dataset: { window: '90' } };
		panels.onclick?.({
			target: { closest: (sel: string) => (sel === 'button[data-window]' ? button : null) }
		});
		// the window picked, its mark taken off first so a second pick draws it again
		expect(asked).toContain('.mwin[data-window="90"]');
		// laid out between the two, or the browser would not start the animation again
		expect(marks).toEqual(['-data-drawn', 'layout', '+data-drawn']);
		const { style: sheet } = await css();
		expect(rule(sheet, '.mwin[data-drawn] :is(.lostbar i, .meter i)')).toContain(
			'animation: grow-across'
		);
		expect(rule(sheet, '.mwin[data-drawn] .columns li i')).toContain('animation: grow-up');
		const still = sheet.split('@media (prefers-reduced-motion: reduce)')[1] ?? '';
		expect(still).toContain(
			'.mwin[data-drawn] :is(.lostbar i, .meter i) { animation: none; } .mwin[data-drawn] .columns li i { animation: none; }'
		);
	});

	it('opens the Measures row a Change first link names, brings it into view and lights it, leaving the URL on its view', async () => {
		await open();
		const script = (await get('/')).text.split('<script>')[2]?.split('</script>')[0] ?? '';
		const lit: string[] = [];
		const summary = {
			focused: false,
			focus: () => (summary.focused = true),
			offsetWidth: 0,
			setAttribute: (k: string) => lit.push(`+${k}`),
			removeAttribute: (k: string) => lit.push(`-${k}`)
		};
		const row = {
			open: false,
			shown: false,
			scrollIntoView: () => (row.shown = true),
			getBoundingClientRect: () => ({ top: 400 }),
			querySelector: (s: string) => (s === 'summary' ? summary : null)
		};
		// the content's own scroller, 100px under the bar: the row lands 12px under its top, and the page itself never scrolls
		const scroller = {
			scrollTop: 0,
			scrollHeight: 2000,
			clientHeight: 600,
			getBoundingClientRect: () => ({ top: 100 })
		};
		const panels: { dataset: Record<string, string>; onclick?: (e: unknown) => void } = {
			dataset: {}
		};
		runInStandIn(script, {
			matchMedia: noMedia,
			requestAnimationFrame: (f: () => void) => f(),
			document: {
				getElementById: (id: string) =>
					id === 'panels'
						? panels
						: id === 'lost-30-unlanded'
							? row
							: id === 'scroll'
								? scroller
								: { dataset: {}, innerHTML: '', textContent: '' },
				querySelectorAll: () => []
			},
			localStorage: { getItem: () => null, setItem: () => {} },
			Idiomorph,
			EventSource: function EventSource() {
				return {};
			},
			setInterval: () => 0
		});
		let prevented = false;
		const link = { dataset: { lost: 'lost-30-unlanded' } };
		panels.onclick?.({
			target: { closest: (s: string) => (s === 'a[data-lost]' ? link : null) },
			preventDefault: () => (prevented = true)
		});
		expect(row).toMatchObject({ open: true, shown: false });
		expect(scroller.scrollTop).toBe(288);
		expect(summary.focused).toBe(true);
		expect(prevented).toBe(true);
		// lit for a moment, taken off first so a second jump lights it again
		expect(lit).toEqual(['-data-flash', '+data-flash']);
		const { style: sheet } = await css();
		expect(rule(sheet, '.lost > summary[data-flash]')).toContain('animation: flash');
		expect(sheet).toContain('@keyframes flash { 0%, 25% { background: var(--accent-bg); } }');
		// none under reduced motion
		const still = sheet.split('@media (prefers-reduced-motion: reduce)')[1] ?? '';
		expect(still).toContain('.lost > summary[data-flash] { animation: none; }');
	});

	// the page's script over two Lost rows of the 30 days, their Open all button, the Change first link to the first row, and the content's scroller
	const lostPage = async () => {
		await open();
		const script = (await get('/')).text.split('<script>')[2]?.split('</script>')[0] ?? '';
		const rows = [{ open: false }, { open: false }];
		const button = { dataset: { openall: '30' }, textContent: 'Open all' };
		const first = { getBoundingClientRect: () => ({ top: 160 }) };
		const link = {
			dataset: { lost: 'lost-30-unlanded' },
			focused: false,
			focus: () => (link.focused = true),
			closest: (s: string) => (s === '.first' ? first : null)
		};
		const scroller = {
			scrollTop: 900,
			scrollHeight: 2000,
			clientHeight: 600,
			getBoundingClientRect: () => ({ top: 100 })
		};
		const retros = {
			focused: false,
			closest: () => null,
			focus: () => (retros.focused = true),
			getBoundingClientRect: () => ({ top: 700 })
		};
		const heard: Record<string, () => void> = {};
		const panels: {
			dataset: Record<string, string>;
			onclick?: (e: unknown) => void;
			addEventListener: (k: string, f: () => void) => void;
		} = {
			dataset: {},
			addEventListener: (k, f) => (heard[k] = f)
		};
		runInStandIn(script, {
			matchMedia: noMedia,
			requestAnimationFrame: (f: () => void) => f(),
			document: {
				getElementById: (id: string) =>
					id === 'panels'
						? panels
						: id === 'scroll'
							? scroller
							: id === 'measures-retros'
								? retros
								: { dataset: {}, innerHTML: '', textContent: '' },
				querySelectorAll: (sel: string) =>
					sel === '.mwin[data-window="30"] details.lost'
						? rows
						: sel === 'button[data-openall]'
							? [button]
							: sel === 'a[data-lost]'
								? [link]
								: []
			},
			localStorage: { getItem: () => null, setItem: () => {} },
			Idiomorph,
			EventSource: function EventSource() {
				return {};
			},
			setInterval: () => 0
		});
		const click = (selector: string, el: unknown, prevent = () => {}) =>
			panels.onclick?.({
				target: { closest: (s: string) => (s === selector ? el : null) },
				preventDefault: prevent
			});
		return { rows, button, link, scroller, retros, heard, click };
	};

	it("takes Lost or reworked's link to the Retros section there and focuses it, leaving the URL as it is", async () => {
		const page = await lostPage();
		let prevented = false;
		page.click('a[data-to]', { dataset: { to: 'measures-retros' } }, () => (prevented = true));
		// the section lands 12px under the scroller's top
		expect(page.scroller.scrollTop).toBe(1488);
		expect(page.retros.focused).toBe(true);
		expect(prevented).toBe(true);
	});

	it('takes a Change first row back to the link that named it, leaving the URL as it is', async () => {
		const page = await lostPage();
		let prevented = false;
		page.click('a[data-back]', { dataset: { back: 'lost-30-unlanded' } }, () => (prevented = true));
		// Change first lands 12px under the scroller's top
		expect(page.scroller.scrollTop).toBe(948);
		expect(page.link.focused).toBe(true);
		expect(prevented).toBe(true);
	});

	it("opens every Lost row of a window with Open all, closes them once all are open, and keeps its words in step with the rows' folds", async () => {
		const page = await lostPage();
		page.click('button[data-openall]', page.button);
		expect(page.rows.map((r) => r.open)).toEqual([true, true]);
		expect(page.button.textContent).toBe('Close all');
		page.click('button[data-openall]', page.button);
		expect(page.rows.map((r) => r.open)).toEqual([false, false]);
		expect(page.button.textContent).toBe('Open all');
		// a row opened by hand: the button follows once every row is open, heard as each fold toggles
		page.rows.forEach((r) => (r.open = true));
		page.heard.toggle?.();
		expect(page.button.textContent).toBe('Close all');
		// one closed: Open all opens the rest
		const [one] = page.rows;
		if (one) one.open = false;
		page.heard.toggle?.();
		expect(page.button.textContent).toBe('Open all');
		page.click('button[data-openall]', page.button);
		expect(page.rows.map((r) => r.open)).toEqual([true, true]);
	});

	it('keeps the Table to one line per Feature, cutting the title and outcome short but never the action', async () => {
		const { style } = await css();
		expect(rule(style, 'th, td')).toContain('white-space: nowrap');
		expect(rule(style, '.clip')).toContain('text-overflow: ellipsis');
		expect(rule(style, 'td.col-outcome :is(a.act, .goact)')).toContain('flex: none');
	});

	it('keeps the inner scroll of the log, detail panel and Table across a live swap', async () => {
		await open();
		const script = (await get('/')).text.split('<script>')[2]?.split('</script>')[0] ?? '';
		const el = (scrollTop: number, scrollLeft = 0) => ({ scrollTop, scrollLeft });
		let found: Record<string, Array<{ scrollTop: number; scrollLeft: number }>> = {
			pre: [el(90)],
			'.scroll': [el(0, 40)],
			'.detail': [el(12)]
		};
		const live = { textContent: '' };
		const shown: Record<string, string> = {};
		const panels = {
			dataset: shown,
			set innerHTML(_: string) {
				found = { pre: [el(0)], '.scroll': [el(0)], '.detail': [el(0)] };
			}
		};
		let message: ((e: { data: string }) => void) | undefined;
		runInStandIn(script, {
			matchMedia: noMedia,
			requestAnimationFrame: (f: () => void) => f(),
			document: {
				getElementById: (id: string) => (id === 'live' ? live : panels),
				querySelectorAll: (sel: string) => found[sel] ?? []
			},
			localStorage: { getItem: () => null, setItem: () => {} },
			Idiomorph,
			EventSource: function EventSource() {
				return {
					set onmessage(f: (e: { data: string }) => void) {
						message = f;
					}
				};
			},
			setInterval: () => 0
		});
		message?.({ data: JSON.stringify('') });
		expect(found.pre?.[0]?.scrollTop).toBe(90);
		expect(found['.scroll']?.[0]?.scrollLeft).toBe(40);
		expect(found['.detail']?.[0]?.scrollTop).toBe(12);
	});

	it('draws the egg wings square, on DESIGN.md radius scale', async () => {
		const { style } = await css();
		expect(rule(style, '.egg.need::before, .egg.need::after')).not.toContain('border-radius');
	});

	it('draws colours from tokens: no literals outside :root', async () => {
		const { style } = await css();
		const rest = style
			.split('\n')
			.filter((l) => !l.startsWith(':root'))
			.join('\n');
		expect(rest).not.toMatch(/#[0-9a-f]{3,8}\b/i);
		expect(rest).not.toContain('rgba(');
	});

	it('follows the machine for light and dark: light tokens on :root, dark ones under the media query', async () => {
		const { style } = await css();
		expect(style).toContain(':root { color-scheme: light;');
		expect(style).toContain('@media (prefers-color-scheme: dark) {\n:root { color-scheme: dark;');
	});

	it('has one stylesheet, no banner, and one theme script in the head, which sets a held theme and look before the body is drawn', async () => {
		const { page } = await css();
		expect(page.match(/<link rel="stylesheet"/g)).toHaveLength(1);
		expect(page).not.toContain('<style');
		for (const gone of ['id="themes"', 'banner', 'THEMES']) expect(page, gone).not.toContain(gone);
		const head = page.split('</head>')[0] ?? '';
		expect(head.match(/<script data-head>/g)).toHaveLength(1);
		expect(head).toContain("key: 'nightjar-theme'");
		expect(head).toContain("key: 'nightjar-look'");
		expect(page).not.toContain('background-image');
		expect(page).not.toContain('data:image/webp');
	});

	it('sets the body background once, to a token and no image', async () => {
		const { style } = await css();
		const body = rule(style, 'body');
		expect(body).toContain('background-color: var(--canvas)');
		expect(body).not.toContain('gradient');
		expect(body).not.toContain('url(');
	});

	it('has no hover tooltip or shadow: the help button opens the panel', async () => {
		const { style, page } = await css();
		expect(style).not.toContain('data-tip');
		expect(style).not.toContain('tip-shadow');
		expect(style).not.toContain('box-shadow: 0 6px');
		expect(page).not.toContain('data-tip');
	});

	it('lets the whole page scroll on a short or narrow viewport', async () => {
		const { style } = await css();
		const block =
			style.split('@media (max-height: 480px), (max-width: 760px)')[1]?.split('\n}')[0] ?? '';
		expect(block).toContain('height: auto');
		expect(block).toContain('overflow: visible');
	});

	it('puts focus back on a copy button or link after a live swap', async () => {
		await open();
		const script = (await get('/')).text.split('<script>')[2]?.split('</script>')[0] ?? '';
		const focus = vi.fn();
		const copy = { dataset: { copy: 'npm test "x"' }, focus, getAttribute: () => null };
		const link = {
			dataset: {},
			tagName: 'A',
			focus: vi.fn(),
			getAttribute: () => 'https://x.test/1'
		};
		for (const [was, found, sel] of [
			[copy, [copy], '[data-copy]'],
			[link, [link], 'a[href]']
		] as const) {
			const doc = {
				activeElement: was,
				getElementById: () => ({ dataset: {}, innerHTML: '', textContent: '' }),
				querySelectorAll: (s: string) => (s === sel ? found : [])
			};
			let message: ((e: { data: string }) => void) | undefined;
			runInStandIn(script, {
				matchMedia: noMedia,
				requestAnimationFrame: (f: () => void) => f(),
				document: doc,
				localStorage: { getItem: () => null, setItem: () => {} },
				Idiomorph,
				EventSource: function EventSource() {
					return {
						set onmessage(f: (e: { data: string }) => void) {
							message = f;
						}
					};
				},
				setInterval: () => 0
			});
			message?.({ data: JSON.stringify('') });
		}
		expect(focus).toHaveBeenCalledOnce();
		expect(link.focus).toHaveBeenCalledOnce();
	});

	it('puts focus back on a Fleet line’s open button or a Fleet switch after a live swap', async () => {
		await open();
		const script = (await get('/')).text.split('<script>')[2]?.split('</script>')[0] ?? '';
		const button = (dataset: Record<string, string>) => ({
			dataset,
			focus: vi.fn(),
			getAttribute: () => null
		});
		const opener = button({ fopen: 'o/app 1' });
		const all = button({ fall: '' });
		const look = button({ flook: '' });
		for (const [was, sel] of [
			[opener, '[data-fopen]'],
			[all, '[data-fall]'],
			[look, '[data-flook]']
		] as const) {
			const doc = {
				activeElement: was,
				getElementById: () => ({ dataset: {}, innerHTML: '', textContent: '' }),
				querySelectorAll: (s: string) => (s === sel ? [was] : [])
			};
			let message: ((e: { data: string }) => void) | undefined;
			runInStandIn(script, {
				matchMedia: noMedia,
				requestAnimationFrame: (f: () => void) => f(),
				document: doc,
				localStorage: { getItem: () => null, setItem: () => {} },
				Idiomorph,
				EventSource: function EventSource() {
					return {
						set onmessage(f: (e: { data: string }) => void) {
							message = f;
						}
					};
				},
				setInterval: () => 0
			});
			message?.({ data: JSON.stringify('') });
		}
		for (const b of [opener, all, look]) expect(b.focus).toHaveBeenCalledOnce();
	});

	it('takes the page region out of the tab order when the whole page scrolls', async () => {
		await open();
		const script = (await get('/')).text.split('<script>')[2]?.split('</script>')[0] ?? '';
		const scroller = { tabIndex: 0, dataset: {}, innerHTML: '', textContent: '' };
		let change: (() => void) | undefined;
		const media = {
			matches: true,
			addEventListener: (_: string, f: () => void) => {
				change = f;
			}
		};
		runInStandIn(script, {
			matchMedia: () => media,
			requestAnimationFrame: (f: () => void) => f(),
			document: {
				activeElement: null,
				getElementById: (id: string) =>
					id === 'scroll' ? scroller : { dataset: {}, innerHTML: '', textContent: '' },
				querySelectorAll: () => []
			},
			localStorage: { getItem: () => null, setItem: () => {} },
			Idiomorph,
			EventSource: function EventSource() {
				return {};
			},
			setInterval: () => 0
		});
		expect(scroller.tabIndex).toBe(-1);
		media.matches = false;
		change?.();
		expect(scroller.tabIndex).toBe(0);
	});

	it('listens with the figures of the Measures only while their tab is open, on one stream at a time', async () => {
		await open();
		const page = (await get('/')).text;
		const window = new Window({
			url: 'http://127.0.0.1/#today',
			settings: { enableJavaScriptEvaluation: true }
		});
		const streams: { url: string; open: boolean }[] = [];
		class EventSource {
			private readonly stream: { url: string; open: boolean };
			onmessage: unknown = null;
			constructor(url: string) {
				this.stream = { url, open: true };
				streams.push(this.stream);
			}
			close() {
				this.stream.open = false;
			}
		}
		const morph: unknown = window.eval(`${MORPH_SCRIPT.source};Idiomorph`);
		Object.assign(window, { EventSource, Idiomorph: morph });
		const listening = () => streams.filter((s) => s.open).map((s) => s.url);
		const go = (hash: string) => {
			window.location.hash = hash;
			window.dispatchEvent(new window.Event('hashchange'));
		};
		try {
			window.document.write(page);
			expect(listening()).toEqual(['/events']);
			go('#board');
			expect(streams).toHaveLength(1);
			go('#measures/90');
			expect(listening()).toEqual(['/events?view=measures']);
			go('#measures/7');
			expect(streams).toHaveLength(2);
			go('#today');
			expect(listening()).toEqual(['/events']);
		} finally {
			await window.happyDOM.close();
		}
	});

	it('changes only what an event changed, so the button with focus stays the same element and keeps its focus', async () => {
		const file = status();
		file.doing({ kind: 'idle', nextPollAt: '2026-10-30T07:02:00.000Z' });
		file.refreshed(
			[
				{ id: '275', title: 'Saved filters' },
				{ id: '281', title: 'CSV export' }
			],
			{ items: [], trackerCannotList: false }
		);
		await open();
		const page = (await get('/')).text;
		// the page in a real DOM, its scripts run as a browser runs them, Idiomorph among them
		const window = new Window({
			url: 'http://127.0.0.1/#table',
			settings: { enableJavaScriptEvaluation: true }
		});
		let message: ((e: { data: string }) => void) | undefined;
		class EventSource {
			set onmessage(f: (e: { data: string }) => void) {
				message = f;
			}
		}
		// happy-dom runs each script in a scope of its own, where a browser shares one, so the page's Idiomorph goes on the window as a browser has it
		const morph: unknown = window.eval(`${MORPH_SCRIPT.source};Idiomorph`);
		Object.assign(window, { EventSource, Idiomorph: morph });
		try {
			const doc = window.document;
			doc.write(page);
			const header = element(doc.querySelector('button[data-sort]'));
			const card = doc.querySelector('[data-id="281"]');
			expect(card).not.toBeNull();
			header.focus();
			// the server's next drawing: the same page with one Feature's title changed
			const drawn = new window.DOMParser().parseFromString(page, 'text/html');
			const top = drawn.getElementById('top')?.innerHTML ?? '';
			const main = drawn.getElementById('panels')?.innerHTML ?? '';
			message?.({
				data: JSON.stringify(`${top}<!--main-->${main.replaceAll('Saved filters', 'Saved views')}`)
			});
			expect(doc.getElementById('panels')?.textContent).toContain('Saved views');
			expect(doc.getElementById('panels')?.textContent).not.toContain('Saved filters');
			// the header and the other Feature's card are the elements they were, and the header still has focus
			expect(header.isConnected).toBe(true);
			expect(doc.activeElement).toBe(header);
			expect(card?.isConnected).toBe(true);
		} finally {
			await window.happyDOM.close();
		}
	});

	it('puts focus back on the link that had it when several share an href', async () => {
		await open();
		const script = (await get('/')).text.split('<script>')[2]?.split('</script>')[0] ?? '';
		const link = () => ({
			dataset: {},
			tagName: 'A',
			focus: vi.fn(),
			getAttribute: () => 'https://x.test/1'
		});
		const [first, second] = [link(), link()];
		let message: ((e: { data: string }) => void) | undefined;
		runInStandIn(script, {
			matchMedia: noMedia,
			requestAnimationFrame: (f: () => void) => f(),
			document: {
				activeElement: second,
				getElementById: () => ({ dataset: {}, innerHTML: '', textContent: '' }),
				querySelectorAll: (s: string) => (s === 'a[href]' ? [first, second] : [])
			},
			localStorage: { getItem: () => null, setItem: () => {} },
			Idiomorph,
			EventSource: function EventSource() {
				return {
					set onmessage(f: (e: { data: string }) => void) {
						message = f;
					}
				};
			},
			setInterval: () => 0
		});
		message?.({ data: JSON.stringify('') });
		expect(second.focus).toHaveBeenCalledOnce();
		expect(first.focus).not.toHaveBeenCalled();
	});

	it('offers a skip link to the panels, in words that suit every view', async () => {
		const { page } = await css();
		expect(page).toContain('<a class="skip" href="#panels">Skip to content</a>');
		// the region is named for the first view; the page script names it for each view it shows
		expect(page).toContain('<div id="scroll" role="region" aria-label="Today" tabindex="0">');
		expect(page).not.toContain('Skip to Features');
		expect(page).toContain('<main id="panels" data-view="today" tabindex="-1">');
	});
});

describe('nightjar ui guidance and links', () => {
	const config = {
		tracker: { type: 'github', repo: 'o/app' },
		codeHost: { type: 'github', repo: 'o/app' },
		check: 'npm test',
		allowedCommands: ['npm test']
	};
	const waitingOnInfo = () => {
		writeFileSync(join(root, 'factory.json'), JSON.stringify(config));
		const file = status();
		file.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		file.refreshed([], {
			items: [{ kind: 'feature', id: '268', title: 'Webhook retries', why: 'needs info' }],
			trackerCannotList: false
		});
	};

	it('links a Feature and its pull request to the Tracker and the Code host', async () => {
		writeFileSync(join(root, 'factory.json'), JSON.stringify(config));
		const file = status();
		file.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		file.happened({ kind: 'pull', feature: '259', url: 'https://github.com/o/app/pull/9' });
		await open();
		const page = (await get('/')).text;
		expect(page).toContain('href="https://github.com/o/app/issues/259"');
		expect(page).toContain('href="https://github.com/o/app/pull/9"');
		expect(page).toContain('href="https://github.com/o/app/pulls"');
		expect(page).toContain('target="_blank"');
	});

	it('tells the person what to do about needs info, with the repo’s Signal names and a link', async () => {
		waitingOnInfo();
		await open();
		const page = (await get('/')).text;
		expect(page).toContain('aria-controls="help-268"');
		expect(page).toContain('<code>needs-info</code>');
		expect(page).toContain('<code>ready-for-agent</code>');
		expect(page).toContain('<code>factory-go</code>');
		expect(page).toContain('aria-label="Answer #268 on GitHub"');
	});

	it('counts each Feature in Waiting on you in the run header, and the Overview and Table lead with them', async () => {
		writeFileSync(join(root, 'factory.json'), JSON.stringify(config));
		const file = status();
		file.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		file.happened({
			kind: 'pull',
			feature: '259',
			title: 'Exports',
			url: 'https://github.com/o/app/pull/9'
		});
		file.happened({ kind: 'failed', feature: '270', title: 'Broke', why: 'check red' });
		file.refreshed([{ id: '9', title: 'Alerts' }], {
			items: [{ kind: 'feature', id: '268', title: 'Webhook retries', why: 'needs info' }],
			trackerCannotList: false
		});
		await open();
		const page = (await get('/')).text;
		const top = page.split('<div id="top">')[1]?.split('<!--main-->')[0] ?? '';
		// the needs info Feature and the one whose last build failed; a draft that only waits for review and the Queue are not the person's move
		expect(top).toMatch(/your move<\/span> <b data-moves="2">2<\/b>/);
		// with no pull request that asks more than a review, the count is the Waiting on you Mat's own, so it says nothing of what it is made of
		expect(top).toContain('<b data-moves="2">2</b></div>');
		expect(top).not.toContain('data-mix');
		expect(top).not.toContain('Your move 2:');
		// Today's first band names them, so the header lists none
		expect(top).not.toContain('id="yours"');
		// the Overview's Standings in the stacked Board's order, what needs the person first
		const overview = page.split('<div class="overview">')[1] ?? '';
		const place = (id: string) => overview.indexOf(`<section id="${id}"`);
		const order = ['waiting', 'current', 'pull', 'queue', 'shelf', 'merged'].map(place);
		expect(order.every((n) => n >= 0)).toBe(true);
		expect([...order].sort((x, y) => x - y)).toEqual(order);
		// the wide Board keeps its Mats in the order a Feature moves
		const mats = [...page.matchAll(/<section class="mat" data-state="(\w+)"/g)].map((m) => m[1]);
		expect(mats).toEqual(['shelf', 'queue', 'building', 'waiting', 'pull', 'merged']);
	});

	it('counts a Fleet line in Pull request as needing the person only where its pull request asks more than a review, as Your move counts it', async () => {
		writeFileSync(
			join(root, 'factory.json'),
			JSON.stringify({
				tracker: { type: 'github', repo: 'o/app' },
				codeHost: { type: 'github', repo: 'o/app' },
				check: 'npm run check',
				allowedCommands: ['npm run check']
			})
		);
		const host = new FakeCodeHost();
		const pull = await host.createDraft({
			title: 'Twelve',
			head: 'factory/12-x',
			base: 'main',
			body: `Nightjar built #12.\n\n${featureMarker('12')}`
		});
		const book = fileLogbook(root);
		const note = (minute: number, decision: Decision) =>
			book.write({
				at: new Date(at.getTime() - (60 - minute) * 60_000).toISOString(),
				feature: '12',
				...decision
			});
		note(0, {
			kind: 'buildStarted',
			by: 'go',
			branch: 'factory/12-x',
			base: 'main',
			workflow: null
		});
		note(10, { kind: 'pullOpened', url: pull.url, created: true });
		note(20, { kind: 'handed', to: 'human', why: 'the Review asked for changes' });
		// the person took needs a person off: the Feature stands in Pull request, its draft waiting only for a review
		const mine = new FakeTracker('ann', () => at);
		mine.add({ id: '12', title: 'Twelve', assignees: ['ann'] });
		ui = await startUi({
			root,
			port: 0,
			now: () => at,
			alive: () => alive,
			env: {},
			tracker: () => readUpcoming({ tracker: mine, person: 'ann' }, () => at),
			codeHost: () => Promise.resolve(host)
		});
		const line = (page: string) =>
			/<tr class="fline"[^>]*data-feature="12"[^>]*>/.exec(page)?.[0] ?? '';
		await vi.waitFor(async () => {
			expect(line((await get('/')).text)).toContain('data-standing="pull"');
		});
		// its Build was Handed back, but nothing on the pull request waits on the person
		expect(line((await get('/')).text)).not.toContain(' data-look');
	});

	it('puts a Feature in Pull request whose latest Build Failed in Your move, under the Cause its Logbook gives, as the Fleet counts it', async () => {
		writeFileSync(
			join(root, 'factory.json'),
			JSON.stringify({
				tracker: { type: 'github', repo: 'o/app' },
				codeHost: { type: 'github', repo: 'o/app' },
				check: 'npm run check',
				allowedCommands: ['npm run check']
			})
		);
		const host = new FakeCodeHost();
		const pull = await host.createDraft({
			title: 'Twelve',
			head: 'factory/12-x',
			base: 'main',
			body: `Nightjar built #12.\n\n${featureMarker('12')}`
		});
		const book = fileLogbook(root);
		const note = (minute: number, decision: Decision) =>
			book.write({
				at: new Date(at.getTime() - (60 - minute) * 60_000).toISOString(),
				feature: '12',
				...decision
			});
		note(0, {
			kind: 'buildStarted',
			by: 'go',
			branch: 'factory/12-x',
			base: 'main',
			workflow: null
		});
		note(10, { kind: 'pullOpened', url: pull.url, created: true });
		// a Feedback round on the draft whose run was lost before it wrote an end: Stranded, a Failed Build
		note(20, {
			kind: 'buildStarted',
			by: 'feedback',
			asked: 'r-1',
			branch: 'factory/12-x',
			base: 'main',
			workflow: null
		});
		const mine = new FakeTracker('ann', () => at);
		mine.add({ id: '12', title: 'Twelve', assignees: ['ann'] });
		ui = await startUi({
			root,
			port: 0,
			now: () => at,
			alive: () => alive,
			env: {},
			tracker: () => readUpcoming({ tracker: mine, person: 'ann' }, () => at),
			codeHost: () => Promise.resolve(host)
		});
		const line = (page: string) =>
			/<tr class="fline"[^>]*data-feature="12"[^>]*>/.exec(page)?.[0] ?? '';
		await vi.waitFor(async () => {
			expect(line((await get('/')).text)).toContain('data-standing="pull"');
		});
		const page = (await get('/')).text;
		expect(line(page)).toContain(' data-look');
		// Today's Your move holds it too, under its Cause, and the header counts it
		const yours = /<section class="band" data-band="yours".*?<\/section>/s.exec(page)?.[0] ?? '';
		expect(yours).toContain('<article class="yrow" data-id="12" data-cause="stranded"');
		expect(page).toMatch(/your move<\/span> <b data-moves="1">1<\/b>/);
	});

	it('counts no move of the person while nothing waits on them', async () => {
		const file = status();
		file.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		file.refreshed([{ id: '9', title: 'Alerts' }], { items: [], trackerCannotList: false });
		await open();
		const page = (await get('/')).text;
		expect(page).toMatch(/your move<\/span> <b data-moves="0">0<\/b>/);
		expect(page).not.toContain('id="yours"');
	});

	it('keeps the run state and the sidebar outside the scrolling content', async () => {
		await open();
		const page = (await get('/')).text;
		expect(page).toMatch(
			/<nav class="side".*<ul id="views".*<\/nav>\s*<div id="top">.*<header>.*<\/div>\s*<div id="scroll"/s
		);
		// Today's Done takes the place of the line that said what changed while the person was away, and of its Seen button
		expect(page).not.toContain('id="away"');
		expect(page).not.toContain('data-seen');
	});

	it('carries the glance in a script of its own, which the panels script calls around each swap only when it is there', async () => {
		await open();
		const page = (await get('/')).text;
		const scripts = page
			.split('<script>')
			.slice(1)
			.map((c) => c.split('</script>')[0] ?? '');
		const glance = scripts.find((c) => c.includes('function glanceAfter(')) ?? '';
		expect(glance).not.toBe('');
		expect(() => new Script(glance)).not.toThrow();
		// it takes the person's moves from the run header's count, as Today's Your move counts them, and keeps Today's window per repo, nowhere but this browser
		expect(glance).toContain("document.querySelector('#cards [data-moves]')");
		expect(glance).toContain("'nightjar-left:' + repoName()");
		// the scripts are compiled from src/browser/, which may lay a statement over lines of its own
		const panels = (scripts[1] ?? '').replace(/\s+/g, ' ');
		expect(panels).toContain("typeof glanceBefore === 'function' ? glanceBefore() : null");
		expect(panels).toContain("if (typeof glanceAfter === 'function') glanceAfter(before);");
	});

	it('says how to start Nightjar when it is off', async () => {
		await open();
		expect((await get('/')).text).toContain('data-copy="nightjar --watch"');
	});
});

describe('nightjar ui Session page', () => {
	const logs = () => join(root, '.factory', 'logs');
	const transcript = (id: string, lines: unknown[]) => {
		mkdirSync(logs(), { recursive: true });
		writeFileSync(join(logs(), `${id}.jsonl`), lines.map((l) => JSON.stringify(l)).join('\n'));
	};
	const assistant = (...content: unknown[]) => ({ type: 'assistant', message: { content } });
	const result = (content: unknown) => ({
		type: 'user',
		message: { content: [{ type: 'tool_result', tool_use_id: 't', content }] }
	});
	const logged = (over: Partial<Parameters<typeof record>[1]> = {}) =>
		record(ledgerFile(), {
			at: at.toISOString(),
			repo: 'o/app',
			feature: '261',
			ticket: '266',
			branch: 'factory/261-logbook',
			step: 'fix',
			session: 'sess-1',
			costUsd: 1.5,
			outcome: 'round 2',
			durationMs: 125_000,
			...over
		});
	const panelOf = (page: string) =>
		(page.split('<aside class="detail"')[1] ?? '').split('</aside>')[0] ?? '';

	// the page as drawn for the Session, without a server
	// the lines the timeline names whose detail the pane was not drawn with, which the page's script asks the server for as each is selected
	const unshown = (page: string) => {
		const shown = new Set(
			[...page.matchAll(/<article class="tx-detail" data-at="([^"]+)"/g)].map((m) => m[1])
		);
		return [
			...new Set(
				[...page.matchAll(/<a [^>]*data-at="((?:passage|call)-\d+)"/g)].map((m) => m[1] ?? '')
			)
		].filter((at) => !shown.has(at));
	};
	// the page with every line's detail after it, as the pane shows each once it is selected
	const rendered = (id: string) => {
		const found = readSession(root, id);
		if (found === null) throw new Error(`no transcript for ${id}`);
		const page = sessionPage(found);
		const passages = sessionPassages(found.transcript, { env: {}, check: [] });
		return (
			page +
			unshown(page)
				.map((at) => String(transcriptDetail(passages, found.runs, found.id, at) ?? ''))
				.join('')
		);
	};
	// the same over HTTP: the page as served, then each line's detail from `/sessions/<id>/lines/<at>`
	const servedWithLines = async (id: string) => {
		const page = (await get(`/sessions/${id}`)).text;
		let all = page;
		for (const at of unshown(page)) all += (await get(`/sessions/${id}/lines/${at}`)).text;
		return all;
	};

	// the timeline, the pane, and one Tool call's line and detail
	const timelineOf = (page: string) =>
		(page.split('<section class="tx-timeline"')[1] ?? '').split('</section>')[0] ?? '';
	const paneOf = (page: string) =>
		(page.split('<section id="tx-pane"')[1] ?? '').split('</section>')[0] ?? '';
	const lineOf = (page: string, n: number) =>
		(page.split(`<li id="call-${String(n)}"`)[1] ?? '').split('</li>')[0] ?? '';
	const detailOf = (page: string, n: number) =>
		(page.split(`<article class="tx-detail" data-at="call-${String(n)}"`)[1] ?? '').split(
			'</article>'
		)[0] ?? '';

	it('shows the Transcript as Passages: the words, then a numbered line per Tool call in the timeline, and each whole in the pane', () => {
		const long = `${'y'.repeat(3000)}\nthe end`;
		transcript('sess-1', [
			assistant(
				{ type: 'thinking', thinking: 'Which spec?' },
				{ type: 'text', text: 'Reading `the` spec\nand the module.' }
			),
			assistant({
				type: 'tool_use',
				id: 'a',
				name: 'Read',
				input: { file_path: 'src/x.ts' }
			}),
			{
				type: 'user',
				message: { content: [{ type: 'tool_result', tool_use_id: 'a', content: long }] }
			},
			assistant({ type: 'tool_use', id: 'b', name: 'Bash', input: { command: 'npm run build' } }),
			{
				type: 'user',
				message: {
					content: [
						{ type: 'tool_result', tool_use_id: 'b', content: 'tsc: 1 error', is_error: true }
					]
				},
				tool_use_result: { durationMs: 2400 }
			},
			assistant({
				type: 'tool_use',
				id: 'c',
				name: 'Task',
				input: { description: 'Find the ledger', prompt: 'Where is `the` ledger?' }
			}),
			{
				type: 'user',
				message: {
					content: [{ type: 'tool_result', tool_use_id: 'c', content: 'In src/ledger.ts' }]
				}
			}
		]);
		const page = rendered('sess-1');
		const timeline = timelineOf(page);
		// the Coding agent's words lead their Passage, then one line per Tool call, in order, with its number, kind, target and how it came out
		expect(timeline.match(/<li id="(passage|call)-\d+"/g)).toEqual([
			'<li id="passage-1"',
			'<li id="call-1"',
			'<li id="call-2"',
			'<li id="call-3"'
		]);
		expect(timeline).toContain(
			'<p class="tx-words"><a href="#passage-1" data-at="passage-1" aria-controls="tx-pane" aria-current="true"><span class="tx-n">1</span><span class="tx-said" dir="auto">Reading the spec\nand the module.</span>'
		);
		expect(lineOf(page, 1)).toContain(
			'<span class="tx-kind">read</span><span class="tx-target" title="src/x.ts">x.ts<span class="tx-dir"> src</span></span><span class="tx-came">done</span>'
		);
		expect(lineOf(page, 2)).toContain('data-failed="true"');
		expect(lineOf(page, 2)).toContain(
			'<span class="tx-came failed"><i class="tx-fail"></i>failed</span><span class="tx-class">command failed</span><span class="tx-spent">2.4s</span>'
		);
		expect(lineOf(page, 3)).toContain('<span class="tx-kind">subagent</span>');
		// a Tool call failed, so its Passage is marked so
		expect(timeline).toContain('<li id="passage-1" class="tx-passage failed">');
		// each line is a link to its own words or Tool call, which the pane shows
		expect(lineOf(page, 1)).toContain(
			'<a href="#call-1" data-at="call-1" aria-controls="tx-pane">'
		);
		// the pane is drawn with the first line's words alone, shown; every other line's detail is served whole, shown, when it is selected
		const pane = paneOf(page);
		expect(pane.match(/<article class="tx-detail"/g)).toHaveLength(1);
		const words = (pane.split('<article class="tx-detail" data-at="passage-1"')[1] ?? '').split(
			'</article>'
		)[0];
		expect(words).not.toContain(' hidden');
		expect(page.match(/<article class="tx-detail"/g)).toHaveLength(4);
		expect(detailOf(page, 1).startsWith(' aria-labelledby="call-1-h">')).toBe(true);
		// the words in full, with their thinking folded under them
		expect(words).toContain(
			'<details class="tx-thinking" data-key="thinking-passage-1"><summary>Thinking <small>1 line</small></summary><div class="tx-prose" dir="auto">Which spec?</div></details>'
		);
		expect(words).toContain(
			'<div class="tx-prose md" dir="auto"><p>Reading <code>the</code> spec and the module.</p></div>'
		);
		// a result whole, not cut to 2,000 characters (a Read's result is code, so its pre is a tx-code)
		expect(detailOf(page, 1)).toContain(`<pre class="tx-code">${long}</pre>`);
		// a command as a terminal log, and that it failed
		expect(detailOf(page, 2)).toContain('<pre class="tx-term">$ npm run build</pre>');
		// the failed call's line that looks like an error is marked
		expect(detailOf(page, 2)).toContain(
			'<pre class="tx-term"><span class="tx-err" title="looks like an error"><i class="tx-fail" aria-hidden="true"></i><span class="sr">looks like an error: </span>tsc: 1 error</span></pre>'
		);
		expect(detailOf(page, 2)).toContain(
			'failed</span><span class="tx-class">command failed</span> · <span class="tx-unrecovered">Not recovered</span> · 2.4s</p>'
		);
		// a subagent's prompt and its answer
		expect(detailOf(page, 3)).toContain(
			'<h3>Prompt</h3><div class="tx-prose md" dir="auto"><p>Where is <code>the</code> ledger?</p></div><h3>Answer</h3><div class="tx-prose md" dir="auto"><p>In src/ledger.ts</p></div>'
		);
	});

	it('puts the timeline first in the source and the pane after it, which a narrow page stacks under it', () => {
		transcript('sess-1', [assistant({ type: 'text', text: 'hello' })]);
		const page = rendered('sess-1');
		expect(page.indexOf('<section class="tx-timeline"')).toBeLessThan(
			page.indexOf('<section id="tx-pane"')
		);
		const style = styleOf(page);
		const wide = style.split('@media (min-width: 900px) {')[1]?.split('\n}')[0] ?? '';
		expect(wide).toContain(
			'.tx-view { align-items: start; gap: 0; grid-template-columns: minmax(22rem, 1fr) minmax(0, 1fr); }'
		);
		expect(style).toContain('.tx-view { display: grid; gap: var(--space-4); }');
	});

	it('puts Follow under the Transcript of a running Session, kept in view as the page scrolls, and none under an ended one', () => {
		transcript('sess-1', [assistant({ type: 'text', text: 'hello' })]);
		const found = readSession(root, 'sess-1');
		if (found === null) throw new Error('no transcript for sess-1');
		const live = sessionPage(found, NO_LINKS, { live: true });
		expect(live.indexOf('<div id="session-view" class="live">')).toBeLessThan(
			live.indexOf('<p class="tx-follow" id="follow-bar">')
		);
		const style = styleOf(live);
		expect(style).toMatch(/\.tx-follow \{[^}]*bottom: 0;[^}]*position: sticky;/);
		expect(style).toContain('.tx-follow[hidden] { display: none; }');
		expect(style.split('@media (pointer: coarse)')[1]).toContain('.tx-follow button');
		const ended = sessionPage(found);
		expect(ended).not.toContain('id="follow"');
		expect(ended).not.toContain('id="session-view"');
		expect(ended).toContain('<li id="passage-1" class="tx-passage">');
	});

	it('splits the timeline at each resume, under the name the ledger gives it', () => {
		const init = { type: 'system', subtype: 'init' };
		transcript('sess-1', [
			init,
			assistant({ type: 'text', text: 'Building' }),
			init,
			assistant({ type: 'text', text: 'Fixing the check' }),
			assistant({ type: 'text', text: 'Fixed' }),
			init,
			assistant({ type: 'text', text: 'Still going' })
		]);
		logged({ step: 'build', outcome: 'built' });
		logged({ step: 'fix', outcome: 'round 1' });
		const timeline = timelineOf(rendered('sess-1'));
		const heads = [
			...timeline.matchAll(/<h3 id="resume-(\d)">([^<]*) <small>([^<]*)<\/small><\/h3>/g)
		];
		expect(heads.map((h) => [h[1], h[2], h[3]])).toEqual([
			['1', 'Build', 'built · 1 Passage'],
			['2', 'Fix round', 'round 1 · 2 Passages'],
			// a resume the ledger has no line for yet
			['3', 'Resume 3', 'no ledger line · 1 Passage']
		]);
		const where = (s: string) => timeline.indexOf(s);
		expect(where('id="resume-2"')).toBeLessThan(where('id="passage-2"'));
		expect(where('id="passage-3"')).toBeLessThan(where('id="resume-3"'));
		expect(timeline).toContain('<ol class="tx-list" aria-labelledby="resume-2">');
	});

	it("calls a command running the repo's check a check, from factory.json", async () => {
		transcript('sess-1', [
			assistant({ type: 'tool_use', name: 'Bash', input: { command: 'make verify' } }),
			assistant({ type: 'tool_use', name: 'Bash', input: { command: 'make lint' } }),
			assistant({ type: 'tool_use', name: 'Bash', input: { command: 'git status' } })
		]);
		writeFileSync(
			join(root, 'factory.json'),
			JSON.stringify({
				tracker: { type: 'github', repo: 'o/app' },
				codeHost: { type: 'github', repo: 'o/app' },
				check: 'make verify',
				quickCheck: 'make lint',
				allowedCommands: ['make verify', 'make lint']
			})
		);
		await open();
		const page = (await get('/sessions/sess-1')).text;
		expect(lineOf(page, 1)).toContain('<span class="tx-kind">check</span>');
		expect(lineOf(page, 2)).toContain('<span class="tx-kind">check</span>');
		expect(lineOf(page, 3)).toContain('<span class="tx-kind">command</span>');
	});

	it('folds runs of reads and a repeated command into closed lines that open to their Tool calls, and leaves the rest', () => {
		const call = (id: string, name: string, input: object, out = 'ok') => [
			assistant({ type: 'tool_use', id, name, input }),
			{
				type: 'user',
				message: { content: [{ type: 'tool_result', tool_use_id: id, content: out }] }
			}
		];
		transcript('sess-1', [
			assistant({ type: 'text', text: 'Looking around' }),
			...call('a', 'Read', { file_path: 'src/a.ts' }),
			...call('b', 'Grep', { pattern: 'x' }),
			...call('c', 'Bash', { command: 'ls src' }),
			...call('d', 'Edit', { file_path: 'src/a.ts', old_string: 'a', new_string: 'b' }),
			...call('e', 'Bash', { command: 'npm install' }, 'up to date'),
			...call('f', 'Bash', { command: 'npm install' }, 'up to date')
		]);
		const page = rendered('sess-1');
		const timeline = timelineOf(page);
		expect(timeline).toContain(
			'<details data-key="fold-1"><summary><span class="tx-n">1–3</span><span class="tx-kind">reads</span><span class="tx-target">read 1 file, 1 search, 1 command</span></summary>'
		);
		expect(timeline).toContain(
			'<details data-key="fold-5"><summary><span class="tx-n">5–6</span><span class="tx-kind">repeat</span>'
		);
		// every Tool call keeps its own line and link, whether in a fold or out of one
		expect(timeline.match(/<li id="call-\d+"/g)).toHaveLength(6);
		// each fold is closed, and holds only the Tool calls it counts; the words and the edit stand outside
		const fold = (first: number) =>
			(timeline.split(`<details data-key="fold-${String(first)}">`)[1] ?? '').split(
				'</details>'
			)[0] ?? '';
		expect(fold(1).match(/<li id="call-(\d+)"/g)).toEqual([
			'<li id="call-1"',
			'<li id="call-2"',
			'<li id="call-3"'
		]);
		expect(fold(5).match(/<li id="call-(\d+)"/g)).toEqual(['<li id="call-5"', '<li id="call-6"']);
		expect(timeline).not.toMatch(/<details[^>]* open/);
		expect(timeline.indexOf('id="passage-1"')).toBeLessThan(timeline.indexOf('fold-1'));
		expect(timeline.indexOf('id="call-4"')).toBeGreaterThan(timeline.indexOf('</details>'));
		// every Tool call is still served whole, a folded one too
		expect(
			new Set([...page.matchAll(/<article class="tx-detail" data-at="([^"]+)"/g)].map((m) => m[1]))
				.size
		).toBe(7);
		expect(detailOf(page, 2)).toContain(
			'<h2 id="call-2-h">Tool call 2 <small>search · Grep</small></h2>'
		);
	});

	it('serves the folds on the Session page, over the same transcript', async () => {
		const read = (id: string) => [
			assistant({ type: 'tool_use', id, name: 'Read', input: { file_path: `src/${id}.ts` } }),
			{
				type: 'user',
				message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'text' }] }
			}
		];
		transcript('sess-1', [...read('a'), ...read('b'), ...read('c')]);
		await open();
		const page = (await get('/sessions/sess-1')).text;
		expect(timelineOf(page)).toContain(
			'<details data-key="fold-1"><summary><span class="tx-n">1–3</span><span class="tx-kind">reads</span><span class="tx-target">read 3 files</span></summary>'
		);
		expect(lineOf(page, 3)).toContain('<a href="#call-3" data-at="call-3"');
	});

	it('serves the bar of jumps and loops above the timeline, and marks the loops’ Tool calls and the fold that holds one', async () => {
		const call = (id: string, name: string, input: object, out = 'ok', isError = false) => [
			assistant({ type: 'tool_use', id, name, input }),
			{
				type: 'user',
				message: {
					content: [
						{
							type: 'tool_result',
							tool_use_id: id,
							content: out,
							...(isError ? { is_error: true } : {})
						}
					]
				}
			}
		];
		transcript('sess-1', [
			...call('a', 'Read', { file_path: 'src/a.ts' }),
			...call('b', 'Read', { file_path: 'src/b.ts' }),
			...call('c', 'Edit', { file_path: 'src/a.ts', old_string: 'x', new_string: 'y' }),
			...call('d', 'Bash', { command: 'make' }, 'Exit 2', true),
			...call('e', 'Edit', { file_path: 'src/a.ts', old_string: 'y', new_string: 'x' }),
			...call('f', 'Bash', { command: 'make' }, 'Exit 2', true)
		]);
		await open();
		const page = (await get('/sessions/sess-1')).text;
		const timeline = timelineOf(page);
		const bar = (timeline.split('<nav class="tx-bar"')[1] ?? '').split('</nav>')[0] ?? '';
		expect(timeline.indexOf('<nav class="tx-bar"')).toBeLessThan(timeline.indexOf('fold-1'));
		expect(bar).toContain(
			'<a href="#call-4" data-jump="call-4">First unrecovered failure <small>Tool call 4</small></a> <a href="#call-3" data-jump="call-3">First loop <small>Tool call 3</small></a>'
		);
		expect(bar).toContain('src/a.ts · edited back to what it was, 2 edits');
		expect(bar).toContain('make · failed 2 times with the same output');
		expect(lineOf(page, 3)).toContain('<span class="tx-loop">loop 1</span>');
		expect(lineOf(page, 6)).toContain('<span class="tx-loop">loop 2</span>');
		expect(lineOf(page, 1)).not.toContain('tx-loop');
		// the reads fold holds no loop, so it shows no mark
		expect(timeline).toContain('<li class="tx-fold" data-fold="reads"><details data-key="fold-1">');

		transcript('sess-2', [...call('a', 'Read', { file_path: 'src/a.ts' })]);
		const calm = timelineOf((await get('/sessions/sess-2')).text);
		expect(calm).toContain(
			'<p class="tx-jumps"><span class="tx-none">No failure.</span> <span class="tx-none">No loop.</span></p>'
		);
	});

	it('jumps in the bar to the first failure the Session did not recover from, opening the fold that holds it, and says when it recovered from every one', async () => {
		const call = (id: string, name: string, input: object, out = 'ok', isError = false) => [
			assistant({ type: 'tool_use', id, name, input }),
			{
				type: 'user',
				message: {
					content: [
						{
							type: 'tool_result',
							tool_use_id: id,
							content: out,
							...(isError ? { is_error: true } : {})
						}
					]
				}
			}
		];
		const said = (text: string) => assistant({ type: 'text', text });
		// the first failure is recovered; the second, a Read of a missing file after a fold of two Reads, is not
		transcript('sess-1', [
			said('Building'),
			...call('a', 'Bash', { command: 'make' }, 'Exit 2', true),
			said('Again'),
			...call('b', 'Bash', { command: 'make' }),
			said('Looking'),
			...call('c', 'Read', { file_path: 'src/a.ts' }),
			...call('d', 'Read', { file_path: 'src/b.ts' }),
			...call('e', 'Read', { file_path: 'src/missing.ts' }, 'File does not exist.', true),
			said('Stuck')
		]);
		// the same, with the failure recovered by a later read of the same file
		transcript('sess-2', [
			said('Reading'),
			...call('a', 'Read', { file_path: 'src/missing.ts' }, 'File does not exist.', true),
			said('Reading again'),
			...call('b', 'Read', { file_path: 'src/missing.ts' }),
			said('Done')
		]);
		await open();
		const stuck = (await get('/sessions/sess-1')).text;
		const bar = (timelineOf(stuck).split('<nav class="tx-bar"')[1] ?? '').split('</nav>')[0] ?? '';
		expect(bar).toContain(
			'<a href="#call-5" data-jump="call-5">First unrecovered failure <small>Tool call 5</small></a>'
		);
		expect(bar).toContain('<span class="tx-none">No loop.</span>');
		// the Tool call it jumps to has a line of its own to select; the two reads before it fold
		expect(lineOf(stuck, 5)).toContain('data-at="call-5"');
		expect(timelineOf(stuck)).toContain('<details data-key="fold-3">');

		const mended = timelineOf((await get('/sessions/sess-2')).text);
		expect(mended).toContain(
			'<p class="tx-jumps"><span class="tx-none">Every failure was recovered.</span> <span class="tx-none">No loop.</span></p>'
		);
		expect(mended).not.toContain('First unrecovered failure');
	});

	it('serves each failed Tool call with its Failure class, the failed mark only on the unrecovered, and the pane saying which Tool call recovered it', async () => {
		const call = (id: string, name: string, input: object, out = 'ok', isError = false) => [
			assistant({ type: 'tool_use', id, name, input }),
			{
				type: 'user',
				message: {
					content: [
						{
							type: 'tool_result',
							tool_use_id: id,
							content: out,
							...(isError ? { is_error: true } : {})
						}
					]
				}
			}
		];
		writeFileSync(
			join(root, 'factory.json'),
			JSON.stringify({
				tracker: { type: 'github', repo: 'o/app' },
				codeHost: { type: 'github', repo: 'o/app' },
				check: 'npm run check',
				allowedCommands: ['npm run check']
			})
		);
		transcript('sess-1', [
			assistant({ type: 'text', text: 'Running the specs' }),
			...call(
				'a',
				'Bash',
				{ command: 'npm test' },
				'Exit code 1\nError: listen EPERM: operation not permitted 127.0.0.1:4000',
				true
			),
			...call('b', 'Bash', { command: 'npm test -- src/x.spec.ts' }),
			...call(
				'c',
				'Bash',
				{ command: 'npm run check' },
				'Exit code 1\nsrc/x.ts: error TS2322',
				true
			),
			assistant({ type: 'text', text: 'The check stays red.' })
		]);
		await open();
		const page = await servedWithLines('sess-1');
		// the sandbox's refusal, recovered by the next command, is marked quietly with its class
		expect(page).toContain(
			'<li id="call-1" class="tx-call" data-kind="command" data-recovered="true">'
		);
		expect(lineOf(page, 1)).toContain(
			'<span class="tx-came recovered"><i class="tx-mended" aria-hidden="true"></i>recovered</span><span class="tx-class">refused by the sandbox</span>'
		);
		// the red check nothing recovered keeps the failed mark, on its line and its Passage
		expect(page).toContain('<li id="call-3" class="tx-call" data-kind="check" data-failed="true">');
		expect(lineOf(page, 3)).toContain(
			'<span class="tx-came failed"><i class="tx-fail"></i>failed</span><span class="tx-class">check red</span>'
		);
		expect(page).toContain('<li id="passage-1" class="tx-passage failed">');
		expect(detailOf(page, 1)).toContain(
			'<a href="#call-2" data-jump="call-2">Recovered at Tool call 2</a>'
		);
		expect(detailOf(page, 3)).toContain('<span class="tx-unrecovered">Not recovered</span>');
		// the quiet mark is muted, not the failure's colour
		const style = styleOf(page);
		expect(style).toMatch(/\.tx-mended \{[^}]*border: 1\.5px solid var\(--muted\)/);
		expect(style).not.toMatch(/\.tx-mended[^{]*\{[^}]*--fault/);
	});

	it("counts a Session's failed Tool calls by class in one line above its Transcript, each class linking to its first Tool call, and leaves it out where none failed", async () => {
		const call = (id: string, name: string, input: object, out = 'ok', isError = false) => [
			assistant({ type: 'tool_use', id, name, input }),
			{
				type: 'user',
				message: {
					content: [
						{
							type: 'tool_result',
							tool_use_id: id,
							content: out,
							...(isError ? { is_error: true } : {})
						}
					]
				}
			}
		];
		transcript('sess-1', [
			assistant({ type: 'text', text: 'Running the specs' }),
			...call(
				'a',
				'Bash',
				{ command: 'npm test' },
				'Exit code 1\nError: listen EPERM: operation not permitted 127.0.0.1:4000',
				true
			),
			...call('b', 'Bash', { command: 'npm test -- src/x.spec.ts' }),
			...call('c', 'Bash', { command: 'make verify' }, 'Exit code 1\nsrc/x.ts: error TS2322', true),
			assistant({ type: 'text', text: 'It stays red.' })
		]);
		transcript('sess-2', [
			assistant({ type: 'text', text: 'Reading' }),
			...call('a', 'Read', { file_path: 'src/x.ts' }),
			assistant({ type: 'text', text: 'Done.' })
		]);
		logged();
		await open();
		const page = (await get('/sessions/sess-1')).text;
		expect(page).toContain(
			'<p class="tx-failures" aria-label="Failed Tool calls" data-short="2 Tool calls failed, 1 not recovered">2 Tool calls failed, 1 recovered: <a href="#call-1" data-jump="call-1">refused by the sandbox</a>. <span class="tx-unrecovered">1 not recovered</span>: <a href="#call-3" data-jump="call-3">command failed</a>.</p>'
		);
		// in the head, under its heading line and above what the ledger says of the Session, and each link names a Tool call the timeline has
		const line = page.indexOf('class="tx-failures"');
		expect(line).toBeGreaterThan(page.indexOf('</header>'));
		expect(line).toBeLessThan(page.indexOf('<section class="run">'));
		expect(line).toBeLessThan(page.indexOf('class="tx-view"'));
		expect(page).toContain('<li id="call-1" class="tx-call"');
		expect(page).toContain('<li id="call-3" class="tx-call"');
		expect((await get('/sessions/sess-2')).text).not.toContain('class="tx-failures"');
	});

	it('opens at the line its address names, selected, and works the timeline and the pane from the keyboard', async () => {
		transcript('sess-1', [assistant({ type: 'text', text: 'hello' })]);
		await open();
		const page = (await get('/sessions/sess-1')).text;
		// the first line is selected until the script reads the address
		expect(page).toContain('data-at="passage-1" aria-controls="tx-pane" aria-current="true"');
		expect(page).toContain(
			'<section id="tx-pane" class="tx-pane" role="region" aria-label="The selected line" tabindex="0" data-lines="/sessions/sess-1/lines/">'
		);
		// the page's own script, which it runs last
		const script = page.split('<script>').at(-1)?.split('</script>')[0] ?? '';
		expect(script).toBe(TRANSCRIPT_SCRIPT.source);
		expect(() => new Script(script)).not.toThrow();
		// `#passage-<n>` or `#call-<n>` selects and scrolls to its line; a click or Enter selects one, the arrows, Home and End move through them, Escape comes back
		expect(script).toContain('/^#((?:passage|call)-\\d+)$/.exec(location.hash)');
		for (const key of ['ArrowDown', 'ArrowUp', 'Home', 'End', 'Escape'])
			expect(script).toContain(`'${key}'`);
		expect(script).toContain("a.setAttribute('aria-current', 'true')");
		expect(script).toContain('a.tabIndex = on ? 0 : -1');
		expect(script).toContain("addEventListener('hashchange'");
		expect(page).toContain('Up and Down move through the Transcript, Enter opens a line');
	});

	it('says what the ledger has of the Session: Feature, Ticket, kind, outcome, cost and duration', () => {
		transcript('sess-1', [assistant({ type: 'text', text: 'hello' })]);
		logged();
		logged({ ticket: null, step: 'review', outcome: 'approve', costUsd: 0.25 });
		// another Session's line is not this one's
		logged({ session: 'other', outcome: 'outcome of another Session' });
		const page = rendered('sess-1');
		expect(page).toContain('<dt>Feature</dt><dd>#261</dd>');
		expect(page).toContain('<dt>Ticket</dt><dd>#266</dd>');
		expect(page).toContain('<dt>Kind</dt><dd>fix round</dd>');
		expect(page).toContain('<dt>Outcome</dt><dd data-end="done">round 2</dd>');
		expect(page).toContain('<dt>Cost</dt><dd>$1.50</dd>');
		expect(page).toContain('<dt>Duration</dt><dd>2m 05s</dd>');
		// a Session that resumed another has a line each; one over the whole Feature has no Ticket
		expect(page).toContain('<dt>Ticket</dt><dd>the whole Feature</dd>');
		expect(page).toContain('<dt>Kind</dt><dd>Review</dd>');
		expect(page).not.toContain('outcome of another Session');
	});

	it('names the login of the pool a Session ran on, and none for one without a pool', () => {
		transcript('sess-1', [assistant({ type: 'text', text: 'hello' })]);
		logged({ login: 'home' });
		expect(rendered('sess-1')).toContain('<dt>Login</dt><dd>home</dd>');
		transcript('sess-2', [assistant({ type: 'text', text: 'hello' })]);
		logged({ session: 'sess-2' });
		expect(rendered('sess-2')).not.toContain('<dt>Login</dt>');
	});

	it("names the axis of a Review's Session, and none for a Review from before the axes", () => {
		transcript('sess-1', [assistant({ type: 'text', text: 'hello' })]);
		logged({ ticket: null, step: 'review', outcome: 'changes', axis: 'standards' });
		const page = rendered('sess-1');
		expect(page).toContain('<dt>Kind</dt><dd>Review</dd>');
		expect(page).toContain('<dt>Axis</dt><dd>Standards</dd>');
		expect(page).toContain('<dt>Outcome</dt><dd data-end="done">done: asked for changes</dd>');
		transcript('sess-2', [assistant({ type: 'text', text: 'hello' })]);
		logged({ session: 'sess-2', ticket: null, step: 'review', outcome: 'approve' });
		expect(rendered('sess-2')).not.toContain('<dt>Axis</dt>');
	});

	it('leaves out the Duration of a ledger line written before durations were', () => {
		transcript('sess-1', [assistant({ type: 'text', text: 'hello' })]);
		record(ledgerFile(), {
			at: at.toISOString(),
			repo: 'o/app',
			feature: '261',
			ticket: '266',
			branch: 'factory/261-logbook',
			step: 'build',
			session: 'sess-1',
			costUsd: 1,
			outcome: 'built'
		});
		const page = rendered('sess-1');
		expect(page).toContain('<dt>Outcome</dt><dd data-end="done">built</dd>');
		expect(page).not.toContain('<dt>Duration</dt>');
	});

	it('lists the tool calls the ledger line has as refused, naming allowedCommands, and no field without them', () => {
		transcript('sess-1', [assistant({ type: 'text', text: 'hello' })]);
		logged({ refused: ['Bash: npm test -- src/a.spec.ts', 'Bash: cat <x>'] });
		const page = rendered('sess-1');
		expect(page).toContain(
			'<dt>Refused</dt><dd><code>Bash: npm test -- src/a.spec.ts</code> <code>Bash: cat &#60;x&#62;</code>'
		);
		expect(page).toContain('see <code>allowedCommands</code> in <code>factory.json</code>');
		transcript('sess-2', [assistant({ type: 'text', text: 'hello' })]);
		logged({ session: 'sess-2' });
		expect(rendered('sess-2')).not.toContain('<dt>Refused</dt>');
	});

	it('says a refused call that writes to a file cannot be allowed, and names the list only for the others', () => {
		transcript('sess-1', [assistant({ type: 'text', text: 'hello' })]);
		const toFile = 'Bash: npm test -- src/a.spec.ts > a.log 2>&1';
		logged({ refused: [toFile] });
		const alone = rendered('sess-1');
		expect(alone).toContain("may not write a command's output to a file with <code>&gt;</code>");
		expect(alone).not.toContain('in <code>factory.json</code>');
		transcript('sess-2', [assistant({ type: 'text', text: 'hello' })]);
		logged({ session: 'sess-2', refused: [toFile, 'Bash: make x'] });
		const both = rendered('sess-2');
		expect(both).toContain("may not write a command's output to a file");
		expect(both).toContain('. The rest: not allowed by this Session');
	});

	it('hides a secret in a refused tool call with the environment its Passages are read with', () => {
		const token = `ghp_${'a1B2'.repeat(9)}`;
		transcript('sess-1', [assistant({ type: 'text', text: 'hello' })]);
		logged({ refused: [`Bash: curl ${token} my-own-deploy-secret`] });
		const found = readSession(root, 'sess-1');
		if (found === null) throw new Error('no transcript for sess-1');
		const page = sessionPage(found, NO_LINKS, {
			passages: { env: { DEPLOY_TOKEN: 'my-own-deploy-secret' }, check: [] }
		});
		expect(page).toContain(
			'<dt>Refused</dt><dd><code>Bash: curl [secret hidden: a GitHub token] [secret hidden: $DEPLOY_TOKEN]</code>'
		);
		expect(page).not.toContain(token);
		expect(page).not.toContain('my-own-deploy-secret');
	});

	it("tags a tool call the transcript's result line lists as refused, and no other", () => {
		transcript('sess-1', [
			assistant({ type: 'tool_use', id: 'a', name: 'Bash', input: { command: 'npm test' } }),
			assistant({ type: 'tool_use', id: 'b', name: 'Edit', input: { file_path: 'src/x.ts' } }),
			{ type: 'result', permission_denials: [{ tool_name: 'Bash', tool_use_id: 'a' }] }
		]);
		const page = rendered('sess-1');
		const lineOf = (n: number) =>
			(page.split(`<li id="call-${String(n)}"`)[1] ?? '').split('</li>')[0] ?? '';
		expect(lineOf(1)).toContain('<span class="tx-refused">refused</span>');
		expect(lineOf(2)).not.toContain('tx-refused');
	});

	it('shows the Transcript with a note when the ledger has no line for the Session', () => {
		transcript('sess-1', [assistant({ type: 'text', text: 'hello' })]);
		const page = rendered('sess-1');
		expect(page).toContain('No outcome or cost was recorded for this Session.');
		expect(page).toContain('hello');
	});

	it('says plainly when a Transcript has nothing to show', () => {
		transcript('sess-1', [{ type: 'system' }]);
		expect(rendered('sess-1')).toContain('The Transcript has nothing to show yet.');
	});

	it('links a Feature and a Ticket to the Tracker when the page knows it', () => {
		transcript('sess-1', [assistant({ type: 'text', text: 'hello' })]);
		logged();
		const found = readSession(root, 'sess-1');
		const page = sessionPage(defined(found, 'session'), {
			...NO_LINKS,
			tracker: 'GitHub',
			issue: (id) => `https://github.com/o/app/issues/${id}`
		});
		expect(page).toContain('href="https://github.com/o/app/issues/261"');
		expect(page).toContain('href="https://github.com/o/app/issues/266"');
	});

	it('gives an id with no Transcript a plain not-found page, even when the ledger knows it', async () => {
		logged();
		await open();
		const got = await get('/sessions/sess-1');
		expect(got.status).toBe(404);
		expect(got.text).toContain('Session not found');
		expect(got.text).toContain('There is no Transcript for this Session on this machine.');
		expect(got.text).toContain('href="/#board"');
	});

	it('refuses an id that is not a Session id, and reads nothing outside the logs', async () => {
		mkdirSync(join(root, '.factory'), { recursive: true });
		writeFileSync(join(root, '.factory', 'secret.jsonl'), 'x');
		await open();
		for (const id of ['', 'a.b', 'a%2Fb', '..%2Fsecret', 'a%2e', 'a b', 'a'.repeat(129)]) {
			const got = await get(`/sessions/${id}`);
			expect(got.status, id).toBe(400);
			expect(got.text, id).not.toContain('<html');
		}
	});

	it('takes only GET and HEAD, as every page does', async () => {
		transcript('sess-1', [assistant({ type: 'text', text: 'hello' })]);
		await open();
		expect((await get('/sessions/sess-1', 'POST')).status).toBe(405);
		expect((await get('/sessions/sess-1', 'HEAD')).status).toBe(200);
	});

	it('works by keyboard and at phone width: a skip link, the sidebar, a scroll region and a wrapping grid', async () => {
		transcript('sess-1', [assistant({ type: 'text', text: 'hello' })]);
		await open();
		const page = (await get('/sessions/sess-1')).text;
		expect(page).toContain(
			'<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">'
		);
		expect(page).toContain('<a class="skip" href="#panels">');
		expect(page).toContain('<a href="/#board" data-view="board">Board</a>');
		expect(page).toContain('id="scroll" role="region" aria-label="Session" tabindex="0"');
		expect(page).toContain('<main id="panels" tabindex="-1">');
		expect(styleOf(page)).toContain('grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr))');
	});

	it('links the Building now tail to the Session being built, and to none when it has no Session yet', async () => {
		const building = (session: string | null) =>
			status().doing({
				kind: 'building',
				feature: '261',
				title: 'Logbook',
				ticket: '266',
				step: 'build',
				round: null,
				rounds: null,
				session,
				startedAt: at.toISOString(),
				tickets: [{ id: '266', title: 'Session page', state: 'building' }]
			});
		transcript('sess-1', [assistant({ type: 'text', text: 'hello' })]);
		building('sess-1');
		await open();
		expect(panelOf((await get('/')).text)).toContain(
			'<a class="open" href="/sessions/sess-1">Open this Session</a>'
		);
		building(null);
		const panel = panelOf((await get('/')).text);
		expect(panel).toContain('Building now');
		expect(panel).not.toContain('/sessions/');
	});

	it("links back to the Feature's Logbook", () => {
		transcript('sess-1', [assistant({ type: 'text', text: 'hello' })]);
		logged();
		expect(rendered('sess-1')).toContain(
			'<a class="open" href="/features/261">Open the Logbook of #261</a>'
		);
	});

	it('gives its Outcome the end it reads as, so the mark beside the words says done or failed', () => {
		transcript('sess-1', [assistant({ type: 'text', text: 'hello' })]);
		logged({ outcome: 'failed: the check stayed red' });
		expect(rendered('sess-1')).toContain(
			'<dt>Outcome</dt><dd data-end="failed">failed: the check stayed red</dd>'
		);
	});

	it('shows a Survey as a Session on no Feature, with no Logbook to open', () => {
		transcript('sess-1', [assistant({ type: 'text', text: 'Reading the measures' })]);
		logged({ feature: '', ticket: null, branch: '', step: 'survey', outcome: 'proposed' });
		const page = rendered('sess-1');
		expect(page).toContain('<dt>Kind</dt><dd>Survey</dd>');
		expect(page).not.toContain('<dt>Feature</dt>');
		expect(page).not.toContain('Open the Logbook of');
	});

	describe('context and results', () => {
		const minute = (m: number) => new Date(at.getTime() + m * 60_000).toISOString();
		const note = (m: number, entry: Decision & Place, feature = '261') =>
			fileLogbook(root).write({ at: minute(m), feature, ...entry });
		const init = { type: 'system', subtype: 'init', tools: ['Read', 'Bash', 'mcp__docs__search'] };
		const prompt = (content: unknown) => ({ type: 'user', message: { content } });
		// the context section above the Transcript, and the results tab under it
		const contextOf = (page: string) =>
			(page.split('<section class="tx-context"')[1] ?? '').split('</section>')[0] ?? '';
		const resultsOf = (page: string) =>
			(page.split('<section class="tx-results"')[1] ?? '').split('</section>')[0] ?? '';

		it('shows the prompt the Session started with, apart from the timeline, and the tools it was allowed', async () => {
			transcript('sess-1', [
				init,
				prompt('Build Ticket #266 <now>.\n\nAcceptance criteria:\n- it shows a prompt'),
				assistant({ type: 'text', text: 'On it.' })
			]);
			logged({ step: 'build', outcome: 'built' });
			await open();
			const page = (await get('/sessions/sess-1')).text;
			const context = contextOf(page);
			expect(context).toContain('Prompt it was given');
			expect(context).toContain(`Build Ticket #266 ${escape('<now>')}.`);
			expect(context).toContain('- it shows a prompt');
			expect(context).toContain('<li><code>Read</code></li>');
			expect(context).toContain('<li><code>mcp__docs__search</code></li>');
			// it stays a fold that a live push keeps open, and is no part of the timeline or the pane
			expect(context).toContain('<details class="tx-prompt" data-key="context-prompt">');
			expect(timelineOf(page)).not.toContain('Acceptance criteria');
			expect(paneOf(page)).not.toContain('Acceptance criteria');
			// it comes before the Transcript
			expect(page.indexOf('class="tx-context"')).toBeLessThan(page.indexOf('class="tx-view"'));
		});

		it('hides a secret in the prompt and the tools, by its shape and by the variable it came from, in the page the server draws', async () => {
			const token = `ghp_${'b'.repeat(30)}`;
			transcript('sess-1', [
				{ ...init, tools: ['Read', 'hunter2xyz'] },
				prompt(`Use ${token} and hunter2xyz`),
				assistant({ type: 'text', text: 'ok' })
			]);
			logged({ step: 'build', outcome: 'built' });
			ui = await startUi({
				root,
				port: 0,
				now: () => at,
				alive: () => alive,
				env: { DEPLOY_KEY: 'hunter2xyz' }
			});
			const page = (await get('/sessions/sess-1')).text;
			expect(contextOf(page)).toContain(
				'Use [secret hidden: a GitHub token] and [secret hidden: $DEPLOY_KEY]'
			);
			expect(page).not.toContain(token);
			expect(page).not.toContain('hunter2xyz');
		});

		it('says so where the Transcript holds no prompt or tools', async () => {
			transcript('sess-1', [assistant({ type: 'text', text: 'hello' })]);
			logged({ step: 'build', outcome: 'built' });
			await open();
			expect(contextOf((await get('/sessions/sess-1')).text)).toContain(
				'The starting prompt was not recorded in this Transcript, and it does not name the Session’s tools.'
			);
		});

		it('shows the red checks with their gate reports, a Flake re-run and the Quick command, for this Session’s work only', async () => {
			transcript('sess-1', [init, prompt('go'), assistant({ type: 'text', text: 'built' })]);
			transcript('sess-2', [init, prompt('go'), assistant({ type: 'text', text: 'built' })]);
			logged({ step: 'build', outcome: 'built' });
			logged({ session: 'sess-2', ticket: '267', step: 'build', outcome: 'built' });
			note(-5, {
				kind: 'quickRed',
				ticket: '266',
				session: 'sess-1',
				command: 'npm run typecheck',
				report: 'TS2322: <T> is not assignable',
				round: 1,
				rounds: 2
			});
			note(-4, {
				kind: 'checkRed',
				ticket: '266',
				session: 'sess-1',
				report: 'FAIL src/a.spec.ts\n  expected 1, got 2',
				round: 1,
				rounds: 3
			});
			note(-3, { kind: 'flaky', ticket: '266', session: 'sess-1', tests: ['a > flaky one'] });
			note(-2, {
				kind: 'checkRed',
				ticket: '267',
				session: 'sess-2',
				report: 'the other Ticket’s report',
				round: 1,
				rounds: 3
			});
			// a decision about no Session is no result of any
			note(-1, { kind: 'ticketBuilt', ticket: '266', commit: 'abc' });
			await open();
			const first = resultsOf((await get('/sessions/sess-1')).text);
			expect(first).toContain('role="tab" id="results-tab" aria-selected="true"');
			expect(first).toContain('Results <small>3</small>');
			expect(first).toContain('Quick command failed');
			expect(first).toContain('<code>npm run typecheck</code>');
			expect(first).toContain(`TS2322: ${escape('<T>')} is not assignable`);
			expect(first).not.toContain('<T>');
			expect(first).toContain('Check red <small>fix round 1 of 3</small>');
			expect(first).toContain('FAIL src/a.spec.ts</span>\n  expected 1, got 2');
			expect(first).toContain('Flake re-run');
			expect(first).toContain(`<code>a ${escape('>')} flaky one</code>`);
			expect(first).not.toContain('the other Ticket’s report');
			// the results come after the Transcript
			const page = (await get('/sessions/sess-1')).text;
			expect(page.indexOf('class="tx-view"')).toBeLessThan(page.indexOf('class="tx-results"'));
			// the head leads with the latest red one, after the Flake re-run's green, linking down to it
			const lead =
				'<p class="verdict"><a href="#result-2">Check red <small>fix round 1 of 3</small></a></p>';
			expect(page).toContain(lead);
			expect(page).toContain('<li data-result="check" id="result-2">');
			expect(page.indexOf(lead)).toBeLessThan(page.indexOf('class="tx-view"'));
			expect(page.indexOf('</header>')).toBeLessThan(page.indexOf(lead));
			const second = resultsOf((await get('/sessions/sess-2')).text);
			expect(second).toContain('Results <small>1</small>');
			expect(second).toContain('the other Ticket’s report');
			expect(second).not.toContain('FAIL src/a.spec.ts');
		});

		it('says so in the tab when the Session has no result, with a Logbook or without one', async () => {
			transcript('sess-1', [init, prompt('go'), assistant({ type: 'text', text: 'built' })]);
			logged({ step: 'build', outcome: 'built' });
			await open();
			const none =
				'The Logbook holds no red check, Flake re-run or Quick command result for this Session’s work.';
			expect(resultsOf((await get('/sessions/sess-1')).text)).toContain(none);
			note(-1, { kind: 'ticketBuilt', ticket: '266', commit: 'abc' });
			const empty = resultsOf((await get('/sessions/sess-1')).text);
			expect(empty).toContain(none);
			expect(empty).toContain('Results <small>0</small>');
			expect((await get('/sessions/sess-1')).text).not.toContain('class="verdict"');
		});

		it('hides a secret in a gate report', async () => {
			transcript('sess-1', [init, prompt('go'), assistant({ type: 'text', text: 'built' })]);
			logged({ step: 'build', outcome: 'built' });
			note(-1, {
				kind: 'checkRed',
				ticket: '266',
				session: 'sess-1',
				report: 'env printed hunter2xyz',
				round: 1,
				rounds: 1
			});
			ui = await startUi({
				root,
				port: 0,
				now: () => at,
				alive: () => alive,
				env: { DEPLOY_KEY: 'hunter2xyz' }
			});
			const page = (await get('/sessions/sess-1')).text;
			expect(resultsOf(page)).toContain('env printed [secret hidden: $DEPLOY_KEY]');
			expect(page).not.toContain('hunter2xyz');
		});

		it('draws them from a given Logbook, and none from a page given no Logbook', () => {
			transcript('sess-1', [init, prompt('go'), assistant({ type: 'text', text: 'built' })]);
			logged({ step: 'build', outcome: 'built' });
			const found = readSession(root, 'sess-1');
			if (found === null) throw new Error('no transcript for sess-1');
			const book = [
				{
					at: minute(0),
					feature: '261',
					kind: 'checkRed' as const,
					report: 'red',
					round: 2,
					rounds: 3,
					session: 'sess-1'
				}
			];
			expect(resultsOf(sessionPage(found, NO_LINKS, { book }))).toContain(
				'Check red <small>fix round 2 of 3</small>'
			);
			expect(resultsOf(sessionPage(found))).toContain('Results <small>0</small>');
		});

		it('gives a Session with no Passage its context and its results too', async () => {
			transcript('sess-1', [init, prompt('go')]);
			logged({ step: 'build', outcome: 'built' });
			note(-1, {
				kind: 'checkRed',
				ticket: '266',
				session: 'sess-1',
				report: 'red',
				round: 1,
				rounds: 1
			});
			await open();
			const page = (await get('/sessions/sess-1')).text;
			expect(page).toContain('The Transcript has nothing to show yet.');
			expect(contextOf(page)).toContain('<li><code>Bash</code></li>');
			expect(resultsOf(page)).toContain('Check red');
		});
	});

	describe('where it sits', () => {
		const minute = (m: number) => new Date(at.getTime() + m * 60_000).toISOString();
		const note = (m: number, entry: Decision & Place) =>
			fileLogbook(root).write({ at: minute(m), feature: '261', ...entry });
		const started = (m: number, branch = 'factory/261-logbook') =>
			note(m, { kind: 'buildStarted', by: 'go', branch, base: 'main', workflow: null });
		const configure = () =>
			writeFileSync(
				join(root, 'factory.json'),
				JSON.stringify({
					tracker: { type: 'github', repo: 'o/app' },
					codeHost: { type: 'github', repo: 'o/app' },
					check: 'make verify',
					allowedCommands: ['make verify']
				})
			);
		const init = { type: 'system', subtype: 'init', model: 'claude-sonnet-5-5' };
		// what the page says above the Transcript
		// the trail and the head: the Logbook's link is the trail's, so the head needs none of its own
		const headOf = (page: string) =>
			(page.split('<nav class="trail"')[1] ?? '').split('class="tx-view"')[0] ?? '';

		it('says its repo, base and branch, its Build and its model, with links to the Logbook at that Build, the commit and the draft pull request', async () => {
			transcript('sess-1', [init, assistant({ type: 'text', text: 'hello' })]);
			configure();
			started(-30);
			note(-29, { kind: 'ticketStarted', ticket: '266' });
			note(-1, { kind: 'ticketBuilt', ticket: '266', commit: '0123456789abcdef' });
			note(0, { kind: 'pullOpened', url: 'https://github.com/o/app/pull/9', created: true });
			logged({ step: 'build', outcome: 'built' });
			await open();
			const head = headOf((await get('/sessions/sess-1')).text);
			expect(head).toContain('<dt>Repo</dt><dd><code>o/app</code></dd>');
			expect(head).toContain('<dt>Base</dt><dd><code>main</code></dd>');
			expect(head).toContain('<dt>Branch</dt><dd><code>factory/261-logbook</code></dd>');
			expect(head).toContain('<dt>Build</dt><dd>1st Build</dd>');
			expect(head).toContain('<dt>Model</dt><dd><code>claude-sonnet-5-5</code></dd>');
			// the Tracker, the Logbook at its Build, the commit and the draft pull request
			expect(head).toContain('href="https://github.com/o/app/issues/261"');
			expect(head).toContain('href="https://github.com/o/app/issues/266"');
			expect(head).toContain('<a href="/features/261#build-1">Logbook</a>');
			expect(head).not.toContain('Open the Logbook of');
			expect(head).toContain(
				'<a class="open ext" href="https://github.com/o/app/commit/0123456789abcdef" target="_blank" rel="noreferrer noopener" title="Open the commit">Open the commit <code>0123456</code></a>'
			);
			expect(head).toContain(
				'<a class="open ext" href="https://github.com/o/app/pull/9" target="_blank" rel="noreferrer noopener" title="Open the draft pull request">Open the draft pull request</a>'
			);
			// no Build is running, so no compare view, and it was not retried
			expect(head).not.toContain('/compare/');
			expect(head).not.toContain('<dt>Try</dt>');
		});

		it('counts which Build it belongs to from the Feature’s Logbook, as the Fleet does', async () => {
			transcript('sess-0', [assistant({ type: 'text', text: 'first' })]);
			transcript('sess-1', [assistant({ type: 'text', text: 'second' })]);
			started(-60);
			started(-30);
			logged({ session: 'sess-0', at: minute(-45), outcome: 'stopped' });
			logged({ step: 'build', outcome: 'built' });
			await open();
			const first = headOf((await get('/sessions/sess-0')).text);
			expect(first).toContain('<dt>Build</dt><dd>1st Build</dd>');
			expect(first).toContain('href="/features/261#build-1"');
			const second = headOf((await get('/sessions/sess-1')).text);
			expect(second).toContain('<dt>Build</dt><dd>2nd Build</dd>');
			expect(second).toContain('href="/features/261#build-2"');
		});

		it('shows its try when it retried after a passing failure, and on the try that was retried', async () => {
			transcript('sess-0', [assistant({ type: 'text', text: 'first' })]);
			transcript('sess-1', [assistant({ type: 'text', text: 'second' })]);
			started(-30);
			logged({
				session: 'sess-0',
				at: minute(-10),
				step: 'build',
				outcome: 'stopped',
				failure: 'passing'
			});
			logged({ step: 'build', outcome: 'built' });
			await open();
			expect(headOf((await get('/sessions/sess-1')).text)).toContain(
				'<dt>Try</dt><dd>2nd try</dd>'
			);
			expect(headOf((await get('/sessions/sess-0')).text)).toContain(
				'<dt>Try</dt><dd>1st try</dd>'
			);
		});

		it('draws the header from a given place: the Logbook of another repo at its Build, and a link only where its address is known and safe', () => {
			transcript('sess-1', [assistant({ type: 'text', text: 'hello' })]);
			logged({ step: 'build', outcome: 'built' });
			const found = readSession(root, 'sess-1');
			if (found === null) throw new Error('no transcript for sess-1');
			const place: SessionWhere = {
				feature: '261',
				repo: 'o/app',
				home: false,
				base: 'main',
				branch: 'factory/261-logbook',
				build: 2,
				building: false,
				attempt: 2,
				model: 'claude-sonnet-5-5',
				effort: null,
				commit: '0123456789abcdef',
				pullUrl: 'javascript:alert(1)',
				running: null,
				review: false
			};
			const links = { ...NO_LINKS, commit: (sha: string) => `https://example.test/commit/${sha}` };
			const head = headOf(sessionPage(found, links, { where: place }));
			expect(head).toContain('<dt>Try</dt><dd>2nd try</dd>');
			expect(head).toContain('<dt>Build</dt><dd>2nd Build</dd>');
			// a repo the run builds in besides the Home repo is named in the Logbook's address
			expect(head).toContain('<a href="/features/261?repo=o%2Fapp#build-2">Logbook</a>');
			expect(head).toContain('href="https://example.test/commit/0123456789abcdef"');
			// a pull request address that is no web address is no link
			expect(head).not.toContain('javascript:');
			expect(head).not.toContain('Open the draft pull request');
			// with no Code host page to link to, no commit link either
			expect(headOf(sessionPage(found, NO_LINKS, { where: place }))).not.toContain('/commit/');
			// a place with nothing to say adds nothing
			const nothing: SessionWhere = {
				...place,
				repo: null,
				base: null,
				branch: null,
				build: null,
				attempt: null,
				model: null,
				effort: null,
				commit: null,
				pullUrl: null
			};
			expect(headOf(sessionPage(found, links, { where: nothing }))).not.toContain(
				'class="run where"'
			);
		});

		it('leaves out what the ledger and the Logbook do not have, rather than guessing it', async () => {
			transcript('sess-1', [assistant({ type: 'text', text: 'hello' })]);
			configure();
			logged({ step: 'build', outcome: 'built' });
			await open();
			const head = headOf((await get('/sessions/sess-1')).text);
			// the ledger has the repo, and no Logbook names a Build
			expect(head).toContain('<dt>Repo</dt><dd><code>o/app</code></dd>');
			for (const name of ['Base', 'Branch', 'Build', 'Try', 'Model'])
				expect(head).not.toContain(`<dt>${name}</dt>`);
			expect(head).toContain('<a href="/features/261">Logbook</a>');
			expect(head).not.toContain('/commit/');
			expect(head).not.toContain('Open the draft pull request');
		});
	});

	it('serves one line’s detail at its own address, and nothing for a line, a Session or an address it does not have', async () => {
		transcript('sess-1', [
			assistant({ type: 'text', text: 'hello' }),
			assistant({ type: 'tool_use', id: 'a', name: 'Bash', input: { command: 'ls' } }),
			{
				type: 'user',
				message: { content: [{ type: 'tool_result', tool_use_id: 'a', content: 'a.ts' }] }
			}
		]);
		await open();
		const line = await fetch(`http://127.0.0.1:${String(ui?.port)}/sessions/sess-1/lines/call-1`);
		expect(line.status).toBe(200);
		expect(line.headers.get('content-security-policy')).toBe("default-src 'none'");
		const text = await line.text();
		expect(
			text.startsWith('<article class="tx-detail" data-at="call-1" aria-labelledby="call-1-h">')
		).toBe(true);
		expect(text).toContain('a.ts');
		for (const path of [
			'sess-1/lines/call-9',
			'sess-1/lines/call-1x',
			'sess-1/lines/call-1/x',
			'sess-1/lines',
			'nope/lines/call-1'
		])
			expect((await fetch(`http://127.0.0.1:${String(ui?.port)}/sessions/${path}`)).status).toBe(
				404
			);
	});

	it('hides every secret it knows, on the page and in the text a line copies, and leaves the transcript as it was', async () => {
		// made up, and put together here so no scanner takes it for a real one
		const token = `ghp_${'a1B2'.repeat(9)}`;
		const own = 'my-own-deploy-secret';
		transcript('sess-1', [
			assistant(
				{ type: 'thinking', thinking: `The token is ${token}.` },
				{
					type: 'tool_use',
					id: 'a',
					name: 'Bash',
					input: { command: `curl -H "Authorization: ${own}" https://example.test` }
				}
			),
			{
				type: 'user',
				message: {
					content: [{ type: 'tool_result', tool_use_id: 'a', content: `${token}\n${own}` }]
				}
			},
			assistant({ type: 'text', text: `Done with ${token}` })
		]);
		logged({ step: 'build', outcome: 'built' });
		const file = join(logs(), 'sess-1.jsonl');
		const before = readFileSync(file, 'utf8');
		ui = await startUi({
			root,
			port: 0,
			now: () => at,
			alive: () => alive,
			env: { DEPLOY_TOKEN: own, HOME: '/home/someone' }
		});
		const page = await servedWithLines('sess-1');
		expect(page).not.toContain(token);
		expect(page).not.toContain('ghp_');
		expect(page).not.toContain(own);
		// a marker says what was hidden, naming the variable where it knows it
		expect(detailOf(page, 1)).toContain('The token is [secret hidden: a GitHub token].');
		expect(detailOf(page, 1)).toContain(
			'<pre class="tx-term">[secret hidden: a GitHub token]\n[secret hidden: $DEPLOY_TOKEN]</pre>'
		);
		expect(lineOf(page, 1)).toContain(
			'curl -H &#34;Authorization: [secret hidden: $DEPLOY_TOKEN]&#34; https://example.test'
		);
		// the copied text names the Tool call, its Session, Ticket and Feature, hidden as the page is
		const copied = (page.split('<template data-copy-text>')[1] ?? '').split('</template>')[0];
		expect(copied).toContain('Tool call 1 of Session sess-1, Ticket #266 of Feature #261\n');
		expect(copied).toContain('Thinking:\nThe token is [secret hidden: a GitHub token].');
		expect(copied).toContain('[secret hidden: $DEPLOY_TOKEN]');
		expect(page).toContain(
			'<template data-copy-text>Passage 2 of Session sess-1, Ticket #266 of Feature #261\nThe Coding agent&#39;s words\n\nDone with [secret hidden: a GitHub token]'
		);
		// the transcript on disk is as the Coding agent wrote it
		expect(readFileSync(file, 'utf8')).toBe(before);
		expect(before).toContain(token);
	});

	it('hides a secret in a refused Tool call of the header as the timeline hides it', async () => {
		const token = `ghp_${'a1B2'.repeat(9)}`;
		const own = 'my-own-deploy-secret';
		transcript('sess-1', [assistant({ type: 'text', text: 'hello' })]);
		logged({ step: 'build', outcome: 'built', refused: [`Bash: curl ${token} ${own}`] });
		ui = await startUi({
			root,
			port: 0,
			now: () => at,
			alive: () => alive,
			env: { DEPLOY_TOKEN: own }
		});
		const page = (await get('/sessions/sess-1')).text;
		expect(page).not.toContain(token);
		expect(page).not.toContain(own);
		expect(page).toContain(
			'<dt>Refused</dt><dd><code>Bash: curl [secret hidden: a GitHub token] [secret hidden: $DEPLOY_TOKEN]</code>'
		);
	});

	it('shows an edit as its diff in the pane, one for each edit of a MultiEdit, and a write as added lines', async () => {
		const token = `ghp_${'a1B2'.repeat(9)}`;
		const call = (id: string, name: string, input: object) =>
			assistant({ type: 'tool_use', id, name, input });
		const answer = (id: string) => ({
			type: 'user',
			message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] }
		});
		transcript('sess-1', [
			call('a', 'Edit', {
				file_path: 'src/x.ts',
				old_string: 'const a = <1>;\nconst t = "old";',
				new_string: `const a = <2>;\nconst t = "${token}";`
			}),
			answer('a'),
			call('b', 'MultiEdit', {
				file_path: 'src/y.ts',
				edits: [
					{ old_string: 'one', new_string: 'uno' },
					{ old_string: 'two', new_string: 'dos' }
				]
			}),
			answer('b'),
			call('c', 'Write', { file_path: 'src/z.ts', content: 'first\nsecond\n' }),
			answer('c')
		]);
		await open();
		const page = await servedWithLines('sess-1');
		expect(page).not.toContain(token);
		// an edit: the lines it lost and gained, each marked by a sign, its file named
		const edit = detailOf(page, 1);
		expect(edit).toContain('<p class="meta">src/x.ts</p><h3>Change</h3>');
		expect(edit).toContain(
			'<pre class="tx-diff">' +
				'<span class="tx-remove">- <span class="tk-keyword">const</span> a = &#60;<span class="tk-number">1</span>&#62;;</span>' +
				'<span class="tx-remove">- <span class="tk-keyword">const</span> t = <span class="tk-string">&#34;old&#34;</span>;</span>' +
				'<span class="tx-add">+ <span class="tk-keyword">const</span> a = &#60;<span class="tk-number">2</span>&#62;;</span>' +
				'<span class="tx-add">+ <span class="tk-keyword">const</span> t = <span class="tk-string">&#34;[secret hidden: a GitHub token]&#34;</span>;</span></pre>'
		);
		expect(edit).toContain('<h3>Result</h3><pre>ok</pre>');
		// the diff stands for the input, which the pane no longer prints
		expect(edit).not.toContain('<h3>Input</h3>');
		// a MultiEdit: one diff each, in order
		const multi = detailOf(page, 2);
		expect(multi).toContain(
			'<h3>Edit 1 of 2</h3><pre class="tx-diff"><span class="tx-remove">- one</span><span class="tx-add">+ uno</span></pre>' +
				'<h3>Edit 2 of 2</h3><pre class="tx-diff"><span class="tx-remove">- two</span><span class="tx-add">+ dos</span></pre>'
		);
		// a write: its content as added lines, and that the old content is unknown
		const written = detailOf(page, 3);
		expect(written).toContain(
			'<h3>Written</h3><p class="meta">What the file held before is not recorded.</p>' +
				'<pre class="tx-diff"><span class="tx-add">+ first</span><span class="tx-add">+ second</span></pre>'
		);
		// the lines tell removed from added by their sign, not by colour alone
		const style = styleOf(page);
		expect(style).toContain('.tx-diff .tx-add {');
		expect(style).toContain('.tx-diff .tx-remove {');
		// only a diff line is a padded block; the token spans inside it stay inline
		expect(style).toContain('.tx-diff > span {');
		expect(style).not.toMatch(/\.tx-diff span\s*\{/);
	});

	it('highlights the code of each MultiEdit diff and of a Write, still escaped, one line at a time', async () => {
		const call = (id: string, name: string, input: object) =>
			assistant({ type: 'tool_use', id, name, input });
		const answer = (id: string) => ({
			type: 'user',
			message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] }
		});
		transcript('sess-1', [
			call('a', 'MultiEdit', {
				file_path: 'src/y.ts',
				edits: [
					{ old_string: 'const a = <1>;', new_string: 'const a = <2>;' },
					{ old_string: 'const t = "old";', new_string: 'const t = "new";' }
				]
			}),
			answer('a'),
			// a string left open at the end of a line must not run into the next line
			call('b', 'Write', { file_path: 'src/z.ts', content: 'const s = "open\nreturn 3;\n' }),
			answer('b')
		]);
		await open();
		const page = await servedWithLines('sess-1');
		const multi = detailOf(page, 1);
		expect(multi).toContain(
			'<h3>Edit 1 of 2</h3><pre class="tx-diff">' +
				'<span class="tx-remove">- <span class="tk-keyword">const</span> a = &#60;<span class="tk-number">1</span>&#62;;</span>' +
				'<span class="tx-add">+ <span class="tk-keyword">const</span> a = &#60;<span class="tk-number">2</span>&#62;;</span></pre>'
		);
		expect(multi).toContain(
			'<h3>Edit 2 of 2</h3><pre class="tx-diff">' +
				'<span class="tx-remove">- <span class="tk-keyword">const</span> t = <span class="tk-string">&#34;old&#34;</span>;</span>' +
				'<span class="tx-add">+ <span class="tk-keyword">const</span> t = <span class="tk-string">&#34;new&#34;</span>;</span></pre>'
		);
		const written = detailOf(page, 2);
		expect(written).toContain(
			'<pre class="tx-diff">' +
				'<span class="tx-add">+ <span class="tk-keyword">const</span> s = <span class="tk-string">&#34;open</span></span>' +
				'<span class="tx-add">+ <span class="tk-keyword">return</span> <span class="tk-number">3</span>;</span></pre>'
		);
	});

	describe('a copy in Claude Code', () => {
		let home: string;
		beforeEach(() => {
			home = mkdtempSync(join(tmpdir(), 'nightjar-ui-home-'));
			// the route reads Claude Code's Sessions and the worktrees from the machine's home
			vi.stubEnv('HOME', home);
			vi.stubEnv('CLAUDE_CONFIG_DIR', join(home, '.claude'));
		});
		afterEach(() => {
			vi.unstubAllEnvs();
			rmSync(home, { recursive: true, force: true });
		});
		const worktree = () => folderFor(worktreesFor(home, root), 'factory/261-logbook');
		const ready = () => {
			transcript('sess-1', [assistant({ type: 'text', text: 'hello' })]);
			fileLogbook(root).write({
				at: at.toISOString(),
				feature: '261',
				kind: 'buildStarted',
				by: 'go',
				branch: 'factory/261-logbook',
				workflow: null
			});
			logged();
			mkdirSync(join(home, '.claude', 'projects', 'p'), { recursive: true });
			writeFileSync(join(home, '.claude', 'projects', 'p', 'sess-1.jsonl'), '');
		};
		const offered = (page: string) => {
			const command = escape(copyCommand(worktree(), 'sess-1'));
			return page.includes(
				`<div class="resume"><span id="resume-h">Open a copy in Claude Code</span><button type="button" class="copy" data-copy="${command}" aria-describedby="resume-h">copy</button><code>${command}</code></div>`
			);
		};

		it('shows the command with a copy button while Claude Code and the worktree have the Session', async () => {
			ready();
			mkdirSync(worktree(), { recursive: true });
			await open();
			expect(offered((await get('/sessions/sess-1')).text)).toBe(true);
		});

		it('shows no command when the worktree is gone, or Claude Code no longer has the Session', async () => {
			ready();
			await open();
			expect((await get('/sessions/sess-1')).text).not.toContain('Open a copy in Claude Code');
			mkdirSync(worktree(), { recursive: true });
			rmSync(join(home, '.claude'), { recursive: true });
			expect((await get('/sessions/sess-1')).text).not.toContain('Open a copy in Claude Code');
		});

		it('escapes the command it is given, on a page that has ended and on one that follows', () => {
			transcript('sess-1', [assistant({ type: 'text', text: 'hello' })]);
			const found = readSession(root, 'sess-1');
			if (found === null) throw new Error('no transcript for sess-1');
			const command = "cd '/a <b>' && claude --resume sess-1";
			const escaped = 'cd &#39;/a &#60;b&#62;&#39; &#38;&#38; claude --resume sess-1';
			for (const live of [false, true]) {
				const page = sessionPage(found, NO_LINKS, { live, copy: command });
				expect(page).toContain(`<code>${escaped}</code>`);
				expect(page).toContain(`data-copy="${escaped}"`);
				expect(page).not.toContain('<b>');
			}
			expect(sessionPage(found)).not.toContain('Open a copy in Claude Code');
		});
	});

	describe('following a running Session', () => {
		// a build whose step, begun at `startedAt`, runs `session`
		const building = (session = 'sess-1', startedAt = at, step: 'build' | 'fix' = 'build') =>
			status().doing({
				kind: 'building',
				feature: '261',
				title: 'Logbook',
				ticket: '266',
				step,
				round: null,
				rounds: null,
				session,
				startedAt: startedAt.toISOString(),
				tickets: [{ id: '266', title: 'Session page', state: 'building' }]
			});
		const grow = (line: unknown) =>
			appendFileSync(join(logs(), 'sess-1.jsonl'), `\n${JSON.stringify(line)}`);
		const eventsUrl = (query = '') =>
			`http://127.0.0.1:${String(ui?.port)}/sessions/sess-1/events${query}`;
		// the view each stream last brought, which its next event is a patch of (src/view-patch.ts)
		const viewed = new WeakMap<ReadableStreamDefaultReader<Uint8Array>, string>();
		// the next event of a stream: what it brings, its view made whole as the page makes it, or null when the stream has ended
		const next = async (reader: ReadableStreamDefaultReader<Uint8Array>) => {
			const { value, done } = await reader.read();
			if (done) return null;
			const text = new TextDecoder().decode(value);
			expect(text).toMatch(/^data: /);
			const got = z
				.object({
					head: z.string(),
					view: z.array(z.union([z.number(), z.string()])),
					done: z.boolean()
				})
				.parse(JSON.parse(text.slice('data: '.length)));
			const view = viewPatched(viewed.get(reader) ?? '', got.view);
			viewed.set(reader, view);
			return { ...got, view };
		};

		it('opens its own events while the ledger has no line for the Session and the run is going', async () => {
			transcript('sess-1', [assistant({ type: 'text', text: 'hello' })]);
			building();
			await open();
			const got = await fetch(`http://127.0.0.1:${String(ui?.port)}/sessions/sess-1`);
			expect(got.headers.get('content-security-policy')).toContain("connect-src 'self'");
			const page = await got.text();
			expect(page).toContain(
				'<main id="panels" tabindex="-1" data-events="/sessions/sess-1/events">'
			);
			// beside running, how long since its step began and since its Transcript was last written, which the script ticks, and the status it says Stuck in after 10 minutes of nothing
			const wrote = new Date(
				statSync(join(root, '.factory', 'logs', 'sess-1.jsonl')).mtimeMs
			).toISOString();
			// written as of the page's read, so they read with no script; its Transcript was written just now, so it is not Stuck
			expect(page).toMatch(
				new RegExp(
					`<span class="state" role="status">running</span><span class="alive">for <time data-since="${at.toISOString()}" datetime="${at.toISOString()}">[^<]+</time> · last line <time data-since="${wrote}" data-ago datetime="${wrote}">just now</time></span><span class="stuck" role="status" data-minutes="10" data-quiet-since="${wrote}" data-limit="600000"></span>`
				)
			);
			expect(page).toContain('Its outcome and cost are recorded once it ends.');
			// the Transcript, in a box the stream fills again and marked live, with Follow under it
			expect(page).toMatch(
				/<div id="session-view" class="live"><section class="tx-context".*<\/section><div class="tx-view">/s
			);
			expect(page).toContain('<li id="passage-1" class="tx-passage">');
			expect(page).toContain(
				'<p class="tx-follow" id="follow-bar"><button type="button" id="follow">Follow</button> <span id="follow-said" role="status">Following the end of the Transcript.</span></p>'
			);
			// the Transcript's script, then the follow script
			expect(page).toContain("panels.addEventListener('transcript-drawn'");
			expect(page).toContain('new EventSource(panels.dataset.events)');
			expect(page.indexOf("panels.addEventListener('transcript-drawn'")).toBeLessThan(
				page.indexOf('new EventSource(panels.dataset.events)')
			);
		});

		it('says what the Session is from its Slot, and that its Build is running with a compare view of the branch', async () => {
			transcript('sess-1', [
				{ type: 'system', subtype: 'init', model: 'claude-sonnet-5-5' },
				assistant({ type: 'text', text: 'hello' })
			]);
			writeFileSync(
				join(root, 'factory.json'),
				JSON.stringify({
					tracker: { type: 'github', repo: 'o/app' },
					codeHost: { type: 'github', repo: 'o/app' },
					check: 'make verify',
					allowedCommands: ['make verify']
				})
			);
			// a ledger line for an earlier Session gives the repo's name
			logged({ session: 'sess-0', at: new Date(at.getTime() - 3_600_000).toISOString() });
			fileLogbook(root).write({
				at: new Date(at.getTime() - 60_000).toISOString(),
				feature: '261',
				kind: 'buildStarted',
				by: 'go',
				branch: 'factory/261-logbook',
				base: 'main',
				workflow: null
			});
			building('sess-1', at, 'fix');
			await open();
			const page = (await get('/sessions/sess-1')).text;
			const head = (page.split('<header>')[1] ?? '').split('class="tx-view"')[0] ?? '';
			expect(head).toContain('<span class="state" role="status">running</span>');
			expect(head).toContain('<dt>Feature</dt><dd><a class="ext"');
			expect(head).toContain('<dt>Kind</dt><dd>fix round</dd>');
			expect(head).toContain('<dt>Repo</dt><dd><code>o/app</code></dd>');
			expect(head).toContain('<dt>Build</dt><dd>1st Build (building)</dd>');
			expect(head).toContain('<dt>Model</dt><dd><code>claude-sonnet-5-5</code></dd>');
			expect(head).toContain(
				'<a class="open ext" href="https://github.com/o/app/compare/main...factory/261-logbook" target="_blank" rel="noreferrer noopener" title="Compare the Feature&#39;s branch">Compare the Feature&#39;s branch</a>'
			);
			// a Session still running has no commit yet, and no outcome or cost
			expect(head).not.toContain('/commit/');
			expect(head).not.toContain('<dt>Outcome</dt>');
			// each push brings the head again, with where it sits
			const events = await fetch(eventsUrl());
			const reader = defined(events.body, 'event stream').getReader();
			const first = await next(reader);
			expect(first?.head).toContain('<dt>Build</dt><dd>1st Build (building)</dd>');
			expect(first?.head).toContain('/compare/main...factory/261-logbook');
			await reader.cancel();
		});

		it('sends what changed of the Transcript view as it grows, and ends when the ledger has its line', async () => {
			transcript('sess-1', [assistant({ type: 'text', text: 'hello' })]);
			building();
			await open();
			const events = await fetch(eventsUrl());
			expect(events.headers.get('content-type')).toBe('text/event-stream');
			const reader = defined(events.body, 'event stream').getReader();
			const first = await next(reader);
			expect(first?.view).toContain('<li id="passage-1" class="tx-passage">');
			expect(first?.view).toContain('hello');
			expect(first?.head).toContain('running');
			expect(first?.done).toBe(false);

			grow(assistant({ type: 'tool_use', id: 't', name: 'Bash', input: { command: 'npm test' } }));
			grow(result('3 passed\n1 failed'));
			const more = await next(reader);
			// the view made whole, as the page makes it: the words it had, and the new Tool call in their Passage
			expect(more?.view).toContain('<li id="passage-1"');
			// a test run factory.json does not name is a command
			expect(more?.view).toContain('<li id="call-1" class="tx-call" data-kind="command">');
			// the pane holds only the selected line's detail; the new Tool call's is served on its own
			expect(more?.view).not.toContain('3 passed\n1 failed');
			expect((await get('/sessions/sess-1/lines/call-1')).text).toContain('3 passed\n1 failed');
			expect(more?.done).toBe(false);

			grow(assistant({ type: 'text', text: 'all green' }));
			const last = await next(reader);
			expect(last?.view).toContain('<li id="passage-2" class="tx-passage">');

			logged({ step: 'build', outcome: 'built' });
			const ended = await next(reader);
			expect(ended?.done).toBe(true);
			expect(ended?.head).not.toContain('running');
			expect(ended?.head).toContain('<dt>Outcome</dt><dd data-end="done">built</dd>');
			// the stream stops sending
			expect(await next(reader)).toBeNull();
		});

		it('brings the failures line again as the Transcript grows: a failure with nothing after it is not recovered until a later Tool call recovers it', async () => {
			transcript('sess-1', [assistant({ type: 'text', text: 'hello' })]);
			building();
			await open();
			const reader = defined((await fetch(eventsUrl())).body, 'event stream').getReader();
			const first = await next(reader);
			expect(first?.head).not.toContain('tx-failures');
			expect(first?.view).not.toContain('tx-failures');
			const edit = (id: string, out: string, isError: boolean) => {
				grow(
					assistant({
						type: 'tool_use',
						id,
						name: 'Edit',
						input: { file_path: 'src/x.ts', old_string: 'a', new_string: 'b' }
					})
				);
				grow({
					type: 'user',
					message: {
						content: [
							{
								type: 'tool_result',
								tool_use_id: id,
								content: out,
								...(isError ? { is_error: true } : {})
							}
						]
					}
				});
			};
			// a push may come before the Transcript has all that was written: read until the head says it
			const until = async (said: string) => {
				for (let tries = 0; tries < 10; tries += 1) {
					const got = await next(reader);
					if (got?.head.includes(said) === true) return got.head;
				}
				throw new Error(`no push said ${said}`);
			};
			const missed =
				'<tool_use_error>String to replace not found in file.\nString: a</tool_use_error>';
			edit('a', missed, true);
			expect(await until('1 Tool call failed, none recovered')).toContain(
				'<a href="#call-1" data-jump="call-1">edit missed</a>.'
			);
			grow(assistant({ type: 'text', text: 'Trying again' }));
			edit('b', 'The file has been updated.', false);
			grow(assistant({ type: 'text', text: 'Done' }));
			expect(await until('1 Tool call failed, all recovered')).toContain(
				'<a href="#call-1" data-jump="call-1">edit missed</a>.'
			);
			await reader.cancel();
		});

		it('hides a secret in the view it sends', async () => {
			transcript('sess-1', [assistant({ type: 'text', text: 'hello' })]);
			building();
			await open();
			const reader = (await fetch(eventsUrl())).body?.getReader();
			if (reader === undefined) throw new Error('no stream');
			await next(reader);
			grow(assistant({ type: 'text', text: `token ghp_${'a'.repeat(36)}` }));
			const more = await next(reader);
			expect(more?.view).toContain('<li id="passage-2"');
			expect(more?.view).not.toContain(`ghp_${'a'.repeat(36)}`);
			await reader.cancel();
		});

		it('ends the stream of a Session that has ended, or whose run has stopped', async () => {
			transcript('sess-1', [assistant({ type: 'text', text: 'hello' })]);
			building();
			await open();
			const events = await fetch(eventsUrl());
			const reader = defined(events.body, 'event stream').getReader();
			expect((await next(reader))?.done).toBe(false);
			// the process is gone and the ledger has no line: the page is told it is over
			alive = false;
			const stopped = await next(reader);
			expect(stopped?.done).toBe(true);
			expect(stopped?.head).not.toContain('running');
			expect(await next(reader)).toBeNull();
			// a Session the ledger has a line for sends its update and ends at once
			alive = true;
			logged();
			const again = await fetch(eventsUrl());
			const second = defined(again.body, 'event stream').getReader();
			expect((await next(second))?.done).toBe(true);
			expect(await next(second)).toBeNull();
		});

		it('renders a Session that has ended as before, with no stream', async () => {
			transcript('sess-1', [assistant({ type: 'text', text: 'hello' })]);
			building();
			logged();
			await open();
			const got = await fetch(`http://127.0.0.1:${String(ui?.port)}/sessions/sess-1`);
			// it follows nothing, but asks this server for each line's detail as it is selected
			expect(got.headers.get('content-security-policy')).toContain("connect-src 'self';");
			const page = await got.text();
			expect(page).not.toContain('data-events');
			expect(page).not.toContain('EventSource');
			expect(page).not.toContain('<span class="state"');
			expect(page).toContain('<dt>Outcome</dt><dd data-end="done">round 2</dd>');
			// its Transcript, with nothing to follow
			expect(page).toContain('<li id="passage-1" class="tx-passage">');
			expect(page).not.toContain('id="follow"');
			expect(page).not.toContain('Follow</button>');
			// nor does a Session of a run that is not going
			rmSync(ledgerFile());
			alive = false;
			expect((await get('/sessions/sess-1')).text).not.toContain('data-events');
		});

		it('follows a fix round that resumes a Session the ledger already has a line for, until its own line', async () => {
			transcript('sess-1', [assistant({ type: 'text', text: 'hello' })]);
			// the first run's line, then a fix round that began a minute later
			logged({ step: 'build', outcome: 'built' });
			building('sess-1', new Date(at.getTime() + 60_000), 'fix');
			await open();
			const page = (await get('/sessions/sess-1')).text;
			expect(page).toContain('data-events="/sessions/sess-1/events"');
			// opened from a view, its events keep that view, so a redraw's link to the Logbook still names it
			expect((await get('/sessions/sess-1?from=today')).text).toContain(
				'data-events="/sessions/sess-1/events?from=today"'
			);
			expect(page).toContain('<span class="state" role="status">running</span>');
			expect(page).toContain('<dt>Outcome</dt><dd data-end="done">built</dd>');
			const events = await fetch(eventsUrl());
			const reader = defined(events.body, 'event stream').getReader();
			expect((await next(reader))?.done).toBe(false);
			// the fix round's own line ends it
			logged({ at: new Date(at.getTime() + 120_000).toISOString() });
			expect((await next(reader))?.done).toBe(true);
			expect(await next(reader)).toBeNull();
		});

		it('does not follow a Session with no ledger line that the going run no longer names', async () => {
			// a run killed mid-Session and started again: its new run builds with another Session
			transcript('sess-1', [assistant({ type: 'text', text: 'hello' })]);
			building('sess-2');
			await open();
			const page = (await get('/sessions/sess-1')).text;
			expect(page).not.toContain('data-events');
			expect(page).toContain('No outcome or cost was recorded for this Session.');
			const events = await fetch(eventsUrl());
			const reader = defined(events.body, 'event stream').getReader();
			expect((await next(reader))?.done).toBe(true);
			expect(await next(reader)).toBeNull();
		});

		it('answers 404 for the events of a Session with no Transcript, and for a path that is no events', async () => {
			transcript('sess-1', [assistant({ type: 'text', text: 'hello' })]);
			building();
			await open();
			expect((await get('/sessions/sess-2/events')).status).toBe(404);
			expect((await get('/sessions/sess-1/other')).status).toBe(404);
			expect((await get('/sessions/sess-1/events/x')).status).toBe(404);
			expect((await get('/sessions/..%2Fruns/events')).status).toBe(400);
			expect((await get('/sessions/sess-1/events', 'POST')).status).toBe(405);
		});

		// The page's scripts, run in one context as a browser runs them (so a name two of them declare fails here as it would there), over stand-ins for the elements they use. The Transcript's box reads its lines and folds from the HTML it is given; the Transcript's script's selection is stood in for by the `transcript-drawn` it is sent, and the person's by a `line-chosen`.
		const browse = (hash = '') => {
			transcript('sess-1', [assistant({ type: 'text', text: 'hello' })]);
			const found = readSession(root, 'sess-1');
			if (found === null) throw new Error('no transcript for sess-1');
			const page = sessionPage(found, NO_LINKS, { live: true });
			const scripts = page
				.split('<script>')
				.slice(1)
				.map((s) => s.split('</script>')[0] ?? '');
			// the shell's, the Transcript's script, the follow script and the morph
			expect(scripts).toHaveLength(4);
			expect(scripts).toContain(MORPH_SCRIPT.source);
			// a view of Tool calls 1 to n, with a fold at Tool call 1
			const view = (n: number) =>
				`<details data-key="fold-1"></details>${Array.from({ length: n }, (_, i) => `<a data-at="call-${String(i + 1)}"></a>`).join('')}`;
			let message: ((e: { data: string }) => void) | undefined;
			let failed: (() => void) | undefined;
			const urls: string[] = [];
			let closed = 0;
			// the line the page shows selected, as the Transcript's script leaves it
			let current = 'call-1';
			const drawnAt: string[] = [];
			const opened = new Set<string>();
			const listeners = new Map<string, ((e: unknown) => void)[]>();
			const on = (type: string, f: (e: unknown) => void) =>
				listeners.set(type, [...(listeners.get(type) ?? []), f]);
			const scroller = {
				scrollHeight: 1000,
				clientHeight: 400,
				scrollTop: 0,
				addEventListener: (type: string, f: () => void) => on(`box-${type}`, f)
			};
			const pane = { scrollTop: 0 };
			const dispatch = (e: { type: string; detail?: unknown }) => {
				if (e.type === 'transcript-drawn') {
					current = String(e.detail);
					drawnAt.push(current);
					pane.scrollTop = 0;
				}
				for (const f of listeners.get(e.type) ?? []) f(e);
				return true;
			};
			let html = view(2);
			// whether the view is marked live, as a running Session's is
			let live = true;
			const transcriptBox = {
				classList: {
					remove: (name: string) => {
						if (name === 'live') live = false;
					}
				},
				get innerHTML() {
					return html;
				},
				set innerHTML(to: string) {
					html = to;
					// the Transcript drawn again closes every fold, and the page grows
					opened.clear();
					scroller.scrollHeight += 100;
				},
				contains: () => false,
				querySelector: () => null,
				querySelectorAll: (selector: string) => {
					if (selector === '.tx-list a[data-at]')
						return [...html.matchAll(/data-at="([^"]+)"/g)].map((m) => ({
							dataset: { at: m[1] },
							getAttribute: () => (m[1] === current ? 'true' : null)
						}));
					if (selector === 'details[open]') return [...opened].map((key) => ({ dataset: { key } }));
					if (selector === 'details[data-key]')
						return [...html.matchAll(/data-key="([^"]+)"/g)].map((m) => ({
							dataset: { key: m[1] },
							set open(to: boolean) {
								if (to) opened.add(m[1] ?? '');
							}
						}));
					return [];
				}
			};
			// a head with no running time to tick
			const head = { innerHTML: 'old', querySelectorAll: () => [], querySelector: () => null };
			const bar = { hidden: false };
			const said = { textContent: '' };
			let follow: (() => void) | undefined;
			const location = { hash, pathname: '/sessions/sess-1', search: '' };
			const replaced: string[] = [];
			const timers: (() => void)[] = [];
			const elements: Record<string, unknown> = {
				panels: {
					dataset: { events: '/sessions/sess-1/events' },
					addEventListener: on,
					dispatchEvent: dispatch,
					// the Transcript's script finds no line of its own here: the stand-in selects for it
					querySelectorAll: () => []
				},
				scroll: scroller,
				'session-head': head,
				'session-view': transcriptBox,
				'tx-pane': pane,
				'follow-bar': bar,
				'follow-said': said,
				follow: {
					addEventListener: (_type: string, f: () => void) => {
						follow = f;
					}
				}
			};
			const browser = createContext({
				document: {
					getElementById: (id: string) => elements[id],
					scrollingElement: scroller,
					activeElement: null,
					addEventListener: () => undefined,
					querySelector: () => null,
					querySelectorAll: () => []
				},
				location,
				history: {
					replaceState: (_state: unknown, _title: string, to: string) => {
						replaced.push(to);
						location.hash = '';
					}
				},
				addEventListener: (type: string, f: () => void) => on(`window-${type}`, f),
				CustomEvent: function CustomEvent(type: string, init?: { detail?: unknown }) {
					return { type, detail: init?.detail };
				},
				matchMedia: () => ({ matches: false, addEventListener: () => undefined }),
				setTimeout: (f: () => void) => timers.push(f),
				setInterval: () => 0,
				Idiomorph,
				EventSource: function EventSource(to: string) {
					urls.push(to);
					return {
						set onmessage(f: (e: { data: string }) => void) {
							message = f;
						},
						set onerror(f: () => void) {
							failed = f;
						},
						close: () => {
							closed += 1;
						}
					};
				}
			});
			// the page's Idiomorph would take the place of the stand-in, which morphs into the plain object `head` is here
			for (const script of scripts)
				if (script !== MORPH_SCRIPT.source) runInContext(script, browser);
			// an event as the stream sends it: the view as a patch, here one piece holding it whole
			const send = (over: { view?: string; done?: boolean }) =>
				message?.({
					data: JSON.stringify({
						head: 'H',
						done: false,
						...over,
						view: [over.view ?? html]
					})
				});
			const scroll = (to: number) => {
				scroller.scrollTop = to;
				for (const f of listeners.get('box-scroll') ?? []) f({});
			};
			return {
				view,
				send,
				scroll,
				state: () => ({
					current,
					drawnAt,
					opened,
					said: said.textContent,
					bar,
					head,
					closed,
					live
				}),
				scroller,
				pane,
				urls,
				replaced,
				timers,
				fail: () => failed?.(),
				follow: () => follow?.(),
				choose: (n: string) => {
					current = n;
					dispatch({ type: 'line-chosen' });
				},
				dispatch
			};
		};

		it('follows the end of the Transcript: it selects the newest line and keeps to the end as lines arrive', () => {
			const page = browse();
			expect(page.urls).toEqual(['/sessions/sess-1/events']);
			// on load: the newest line, and the end of the page
			expect(page.state().drawnAt).toEqual(['call-2']);
			expect(page.state().said).toBe('Following the end of the Transcript.');
			expect(page.scroller.scrollTop).toBe(1000);
			page.send({ view: page.view(3) });
			expect(page.state().head.innerHTML).toBe('H');
			expect(page.state().drawnAt).toEqual(['call-2', 'call-3']);
			expect(page.scroller.scrollTop).toBe(1100);
			// the same view again draws nothing again
			page.send({ view: page.view(3) });
			expect(page.state().drawnAt).toEqual(['call-2', 'call-3']);
		});

		it('keeps the open folds and the selected line across a push, and pauses while the person reads', () => {
			const page = browse();
			page.state().opened.add('fold-1');
			// the person selects Tool call 1 and reads down its pane
			page.choose('call-1');
			expect(page.state().said).toBe('Paused. Follow goes back to the end of the Transcript.');
			page.pane.scrollTop = 300;
			page.scroller.scrollTop = 200;
			page.send({ view: page.view(4) });
			expect(page.state().drawnAt).toEqual(['call-2', 'call-1']);
			expect(page.state().current).toBe('call-1');
			expect([...page.state().opened]).toEqual(['fold-1']);
			expect(page.pane.scrollTop).toBe(300);
			// paused: the page stays where the person is
			expect(page.scroller.scrollTop).toBe(200);
			// Follow goes back to the newest line, at the end
			page.follow();
			expect(page.state().said).toBe('Following the end of the Transcript.');
			expect(page.state().current).toBe('call-4');
			expect(page.scroller.scrollTop).toBe(page.scroller.scrollHeight);
		});

		it('pauses when the person scrolls up, not when the page moves to the end', () => {
			const page = browse();
			// the page's own move to the end
			page.scroll(page.scroller.scrollHeight);
			expect(page.state().said).toBe('Following the end of the Transcript.');
			// up, away from the end
			page.scroll(100);
			expect(page.state().said).toBe('Paused. Follow goes back to the end of the Transcript.');
			page.send({ view: page.view(3) });
			expect(page.state().current).toBe('call-2');
			expect(page.scroller.scrollTop).toBe(100);
			page.follow();
			expect(page.state().current).toBe('call-3');
		});

		it('opens paused at the line its address names, and Follow clears the address', () => {
			const page = browse('#call-1');
			expect(page.state().drawnAt).toEqual([]);
			expect(page.state().said).toBe('Paused. Follow goes back to the end of the Transcript.');
			expect(page.scroller.scrollTop).toBe(0);
			page.follow();
			expect(page.replaced).toEqual(['/sessions/sess-1']);
			expect(page.state().current).toBe('call-2');
		});

		it('asks for the stream again when it drops, and hides Follow and the Building mark once the Session has ended', () => {
			const page = browse();
			page.fail();
			page.timers[0]?.();
			expect(page.urls).toEqual(['/sessions/sess-1/events', '/sessions/sess-1/events']);
			expect(page.state().bar.hidden).toBe(false);
			expect(page.state().live).toBe(true);
			page.send({ done: true });
			expect(page.state().bar.hidden).toBe(true);
			// no Passage is the one the Coding agent is on any more
			expect(page.state().live).toBe(false);
			expect(page.state().closed).toBe(2);
			// a close after the last event is not asked for again
			page.fail();
			expect(page.timers).toHaveLength(1);
		});
	});

	describe('compared with another try of its Ticket', () => {
		const minute = (m: number) => new Date(at.getTime() + m * 60_000).toISOString();
		const call = (id: string, name: string, input: object) =>
			assistant({ type: 'tool_use', id, name, input });
		// three tries of Ticket #266's fix round, one of its build, and one of Ticket #267's fix round
		const tries = () => {
			transcript('try-1', [
				assistant({ type: 'text', text: 'First try reads the ledger' }),
				call('a', 'Read', { file_path: 'src/ledger.ts' })
			]);
			transcript('try-2', [
				assistant({ type: 'text', text: 'Second try edits the ledger' }),
				call('b', 'Edit', { file_path: 'src/ledger.ts', old_string: 'x', new_string: 'y' })
			]);
			transcript('try-3', [
				assistant({ type: 'text', text: 'Third try is the newest' }),
				call('c', 'Bash', { command: 'make verify' })
			]);
			transcript('build-1', [assistant({ type: 'text', text: 'The build of it' })]);
			transcript('other-1', [assistant({ type: 'text', text: 'Another Ticket' })]);
			logged({ session: 'try-1', at: minute(-30), outcome: 'round 1', costUsd: 0.5 });
			logged({ session: 'try-2', at: minute(-20), outcome: 'round 2', costUsd: 1.25 });
			logged({ session: 'try-3', at: minute(-10), outcome: 'round 3', costUsd: 2 });
			logged({ session: 'build-1', at: minute(-40), step: 'build', outcome: 'built' });
			logged({ session: 'other-1', at: minute(-5), ticket: '267', outcome: 'round 1' });
		};
		// what the page says of the other tries
		const pickerOf = (page: string) =>
			(page.split('<details class="tx-compare">')[1] ?? '').split('</details>')[0] ?? '';

		it('lists the other tries of the same Ticket and kind, newest first, as links to the two side by side', async () => {
			tries();
			await open();
			const picker = pickerOf((await get('/sessions/try-2')).text);
			expect(picker).toContain('<summary>Compare with…</summary>');
			const links = [...picker.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
			// the build of the same Ticket and the fix round of another are not tries of this
			expect(links).toEqual(['/sessions/try-2?with=try-3', '/sessions/try-2?with=try-1']);
			expect(picker).toContain('round 3, $2.00');
			expect(picker).toContain('round 1, $0.50');
			expect(picker).not.toContain('build-1');
			expect(picker).not.toContain('other-1');
		});

		it('offers nothing to a Session that has no other try', async () => {
			tries();
			await open();
			expect((await get('/sessions/build-1')).text).not.toContain('Compare with');
			expect((await get('/sessions/other-1')).text).not.toContain('Compare with');
			// a Session the ledger has no line for has no work to compare
			transcript('loose', [assistant({ type: 'text', text: 'no line' })]);
			expect((await get('/sessions/loose')).text).not.toContain('Compare with');
		});

		it('shows both Sessions side by side, what they share said once, each with its own header and Transcript', async () => {
			tries();
			await open();
			const got = await get('/sessions/try-2?with=try-3');
			expect(got.status).toBe(200);
			const sides = got.text.split('<section class="cmp-side"').slice(1);
			expect(sides).toHaveLength(2);
			const [mine = '', other = ''] = sides;
			// the trail goes back through the first try's page, and the page has How this works
			expect(got.text).toContain(
				'<li data-up><a href="/sessions/try-2">Session</a></li><li><span aria-current="page">Compare</span></li>'
			);
			expect(got.text).toContain('id="how-compare"');
			// what both share, once: the Feature, Ticket and kind
			const both =
				(got.text.split('<section class="run cmp-both"')[1] ?? '').split('</section>')[0] ?? '';
			expect(both).toContain('<dt>Kind</dt><dd>fix round</dd>');
			expect(both).toContain('<dt>Ticket</dt>');
			expect(mine).not.toContain('<dt>Kind</dt>');
			expect(other).not.toContain('<dt>Ticket</dt>');
			// the header of each: its id in its heading, a link to its own page, its outcome and its cost
			expect(mine).toContain('<h2 id="try-2-h">Session <a href="/sessions/try-2">try-2</a></h2>');
			expect(mine).toContain('<dt>Outcome</dt><dd data-end="done">round 2</dd>');
			expect(mine).toContain('<dt>Cost</dt><dd>$1.25</dd>');
			expect(other).toContain('<h2 id="try-3-h">Session <a href="/sessions/try-3">try-3</a></h2>');
			expect(other).toContain('<dt>Outcome</dt><dd data-end="done">round 3</dd>');
			expect(other).toContain('<dt>Cost</dt><dd>$2.00</dd>');
			// each its own Transcript, as flat rows that scroll with the page
			expect(mine).toContain('Second try edits the ledger');
			expect(mine).not.toContain('Third try');
			expect(other).toContain('Third try is the newest');
			expect(other).not.toContain('Second try');
			expect(mine).toContain('<div class="cmp-tl">');
			expect(got.text).not.toContain('cmp-scroll');
			const style = styleOf(got.text);
			expect(style).not.toMatch(/\.cmp-tl \{[^}]*overflow/);
			expect(style.split('@media (min-width: 900px) {')[1]).toContain(
				'.cmp { align-items: start; grid-template-columns: repeat(2, minmax(0, 1fr)); }'
			);
			// the page has one h1, and no id is drawn twice
			expect(got.text.match(/<h1>/g)).toHaveLength(1);
			const ids = [...got.text.matchAll(/ id="([^"]*)"/g)].map((m) => m[1]);
			expect(new Set(ids).size).toBe(ids.length);
		});

		it('links each line to its Tool call on its own Session’s page, and draws no script or stream', async () => {
			tries();
			await open();
			const got = await get('/sessions/try-2?with=try-3');
			expect(got.text).toContain('<a href="/sessions/try-2#call-1">');
			expect(got.text).toContain('<a href="/sessions/try-3#call-1">');
			expect(got.text).toContain('<a href="/sessions/try-3#passage-1">');
			expect(got.text).toContain('<span class="tx-kind">edit</span>');
			expect(got.text).not.toContain('data-events');
			expect(got.text).not.toContain('id="follow"');
			expect(got.text).not.toContain("connect-src 'self'");
		});

		it('hides a secret on both sides, as the Session page does', async () => {
			transcript('try-1', [call('a', 'Bash', { command: 'echo hunter2xyz' })]);
			transcript('try-2', [assistant({ type: 'text', text: 'token hunter2xyz' })]);
			logged({ session: 'try-1', at: minute(-20) });
			logged({ session: 'try-2', at: minute(-10) });
			ui = await startUi({
				root,
				port: 0,
				now: () => at,
				alive: () => alive,
				env: { DEPLOY_KEY: 'hunter2xyz' }
			});
			const page = (await get('/sessions/try-1?with=try-2')).text;
			expect(page).toContain('[secret hidden: $DEPLOY_KEY]');
			expect(page).not.toContain('hunter2xyz');
		});

		it('answers 400 for a Session of another Ticket, another kind, an id that is not a Session id, itself, or more than one', async () => {
			tries();
			await open();
			const refused = async (path: string) => {
				const got = await get(path);
				expect(got.status, path).toBe(400);
				expect(got.text, path).not.toContain('<html');
				return got.text;
			};
			expect(await refused('/sessions/try-2?with=other-1')).toContain('Not another try');
			expect(await refused('/sessions/try-2?with=build-1')).toContain('Not another try');
			expect(await refused('/sessions/try-2?with=nobody')).toContain('Not another try');
			expect(await refused('/sessions/try-2?with=try-2')).toContain('not compared with itself');
			expect(await refused('/sessions/try-2?with=try-1&with=try-3')).toContain(
				'one Session at a time'
			);
			for (const id of ['', '..%2Fruns', 'a.b', 'a%2Fb', 'a b', 'a'.repeat(129)])
				expect(await refused(`/sessions/try-2?with=${id}`), id).toBe('Not a Session id\n');
			// the other side's page is never read for a refused id
			expect((await get('/sessions/try-2?with=try-3')).status).toBe(200);
		});

		it('says so when the other try has no Transcript on this machine, and for a Session with none of its own', async () => {
			tries();
			logged({ session: 'gone', at: minute(-50), outcome: 'round 0' });
			await open();
			const got = await get('/sessions/try-2?with=gone');
			expect(got.status).toBe(404);
			expect(got.text).toContain('Session not found');
			expect((await get('/sessions/nobody?with=try-2')).status).toBe(404);
		});

		it('takes only GET and HEAD, as the Session page does', async () => {
			tries();
			await open();
			expect((await get('/sessions/try-2?with=try-3', 'POST')).status).toBe(405);
			expect((await get('/sessions/try-2?with=try-3', 'HEAD')).status).toBe(200);
			expect((await get('/sessions/try-2?with=nobody', 'HEAD')).status).toBe(400);
		});
	});
});

describe('nightjar ui Logbook page', () => {
	const minute = (m: number) => new Date(at.getTime() + m * 60_000).toISOString();
	const note = (m: number, entry: Decision & Place, feature = '261') =>
		fileLogbook(root).write({ at: minute(m), feature, ...entry });
	const ran = (m: number, over: Partial<Parameters<typeof record>[1]> = {}) =>
		record(ledgerFile(), {
			at: minute(m),
			repo: 'o/app',
			feature: '261',
			ticket: '266',
			branch: 'factory/261-logbook',
			step: 'build',
			session: 'sess-1',
			costUsd: 1.5,
			outcome: 'built',
			durationMs: 125_000,
			...over
		});
	const transcript = (id: string, lines: unknown[]) => {
		mkdirSync(join(root, '.factory', 'logs'), { recursive: true });
		writeFileSync(
			join(root, '.factory', 'logs', `${id}.jsonl`),
			lines.map((l) => JSON.stringify(l)).join('\n')
		);
	};
	const assistant = (...content: unknown[]) => ({ type: 'assistant', message: { content } });

	// a build of one Ticket: a red check and its fix round, the Review asking for changes, and the draft pull request
	const seed = () => {
		transcript('sess-1', [
			assistant({ type: 'text', text: 'Reading the spec' }),
			assistant({ type: 'tool_use', name: 'Bash', input: { command: 'npm test' } }),
			{
				type: 'user',
				message: { content: [{ type: 'tool_result', tool_use_id: 't', content: '3 passed' }] }
			}
		]);
		note(0, { kind: 'buildStarted', by: 'go', branch: 'factory/261-logbook', workflow: null });
		note(0, { kind: 'ticketStarted', ticket: '266' });
		ran(4);
		note(4, {
			kind: 'checkRed',
			report: 'lint: 1 problem\nsrc/x.ts:1 <unused>',
			round: 1,
			rounds: 3,
			ticket: '266',
			session: 'sess-1'
		});
		ran(6, { step: 'fix', outcome: 'round 1', costUsd: 0.5 });
		note(7, { kind: 'ticketBuilt', commit: 'abc1234', ticket: '266' });
		ran(9, { ticket: null, step: 'review', session: 'sess-2', outcome: 'changes', costUsd: 1 });
		note(9, {
			kind: 'review',
			verdict: 'changes',
			summary: 'Needs a test.',
			issues: [{ file: 'src/x.ts', line: 3, problem: 'no test' }],
			session: 'sess-2'
		});
		note(10, { kind: 'pullOpened', url: 'https://example.test/pull/9', created: true });
	};
	const drawn = (feature = '261') =>
		logbookPage(readLogbook(root, feature), readFactory(root, { alive: () => alive }));

	it('shows every Session and each decision between them, in order', () => {
		seed();
		const page = drawn();
		// with no title known, the Feature leads by its id
		expect(page).toContain('<h1>#261</h1>');
		expect(page).toContain('<title>nightjar: Logbook of #261</title>');
		// the cost is the Summary's figure and Details', not said here too
		expect(page).toContain('<p class="meta">3 Sessions</p>');
		// the whole Logbook, under the run view, holds every entry in order
		const list = page.slice(page.indexOf('<ol class="book" aria-label="Logbook">'));
		const where = (s: string) => {
			const i = list.indexOf(s);
			expect(i, s).toBeGreaterThan(-1);
			return i;
		};
		const order = [
			'Build started by the Go on factory/261-logbook',
			'Ticket #266: Ticket started',
			'Open the build Session',
			'Check red, so fix round 1 of 3',
			'Open the fix round Session',
			'Ticket built in commit abc1234',
			'Open the Review Session',
			'Review asked for changes: Needs a test.',
			'Draft pull request opened'
		].map(where);
		expect(order).toEqual([...order].sort((a, b) => a - b));
		expect(page).not.toContain('did not record');
		// How this works links the Article's Unreadable lines, which no entry of this Logbook is
		expect(page.replace(/<div class="how" id="how-logbook".*?<\/div>/s, '')).not.toContain(
			'unreadable'
		);
	});

	it('shows a Base merge, merged or undone, in the Logbook and in the part where the build starts', () => {
		note(0, { kind: 'buildStarted', by: 'go', branch: 'factory/261-logbook', workflow: null });
		note(1, { kind: 'baseMerge', end: 'merged', base: 'origin/main' });
		note(2, { kind: 'baseMerge', end: 'undone', base: 'origin/main' });
		const page = drawn();
		const list = page.slice(page.indexOf('<ol class="book" aria-label="Logbook">'));
		expect(list).toContain('Base merge: took in origin/main, which the branch was behind');
		expect(list).toContain('Base merge undone: merging origin/main would conflict');
		// both belong to the part the build starts in, and make no part of their own
		const titles = [...page.matchAll(/<title>([^<]*)<\/title>/g)].map((m) => m[1]).slice(1);
		expect(titles).toEqual(['Start']);
	});

	it('shows a check as one plain line in its Ticket, with nothing folded beneath it', () => {
		note(0, { kind: 'buildStarted', by: 'go', branch: 'factory/261-logbook', workflow: null });
		note(0, { kind: 'ticketStarted', ticket: '266' });
		const place = { ticket: '266', session: 'sess-1' };
		note(4, { kind: 'check', run: 'work', end: 'red', durationMs: 401_000, ...place });
		const page = drawn();
		const list = page.slice(page.indexOf('<ol class="book" aria-label="Logbook">'));
		const [line = ''] = /<li class="decision check">.*?<\/li>/s.exec(list) ?? [];
		expect(line).toContain('Ticket #266: Check: red, took 6m 41s</p></li>');
		expect(line).not.toContain('<details');
	});

	it('says on a check’s line how long it waited for its Turn, and nothing when it started at once', () => {
		note(0, { kind: 'buildStarted', by: 'go', branch: 'factory/261-logbook', workflow: null });
		note(0, { kind: 'ticketStarted', ticket: '266' });
		const check = { kind: 'check', run: 'work', end: 'green', durationMs: 401_000 } as const;
		note(4, { ...check, ticket: '266', waitedMs: 420_000 });
		note(9, { ...check, ticket: '266', waitedMs: 0 });
		const page = drawn();
		const list = page.slice(page.indexOf('<ol class="book" aria-label="Logbook">'));
		const [book = ''] = /^.*?<\/ol>/s.exec(list) ?? [];
		const lines = book.match(/<li class="decision check">.*?<\/li>/gs) ?? [];
		expect(lines).toHaveLength(2);
		expect(lines[0]).toContain('took 6m 41s, after waiting 7m 00s for a Turn</p></li>');
		expect(lines[1]).toContain('Check: green, took 6m 41s</p></li>');
	});

	it('says how many Logbook lines could not be read, and nothing when all were', () => {
		seed();
		const path = join(root, '.factory', 'logbook', '261.jsonl');
		appendFileSync(path, 'not json\n');
		expect(drawn()).toContain('<p class="empty note">1 Logbook line unreadable</p>');
		appendFileSync(path, `${JSON.stringify({ at: 'x', feature: '261', kind: 'nonsense' })}\n`);
		expect(drawn()).toContain('2 Logbook lines unreadable');
	});

	it('gives each Session its kind, Ticket, outcome, cost and duration, its summary folded, and a link to its page', () => {
		seed();
		const page = drawn();
		const list = page.slice(page.indexOf('<ol class="book" aria-label="Logbook">'));
		const build = list.split('<li class="session">')[1] ?? '';
		expect(build).toContain('<a class="open" href="/sessions/sess-1">Open the build Session</a>');
		const fields = [
			'<dt>Kind</dt><dd>build</dd>',
			'<dt>Ticket</dt><dd>#266</dd>',
			'<dt>Outcome</dt><dd>built</dd>',
			'<dt>Cost</dt><dd>$1.50</dd>',
			'<dt>Duration</dt><dd>2m 05s</dd>'
		];
		for (const field of fields) expect(build).toContain(field);
		// the summary rendering: the text and a line per Tool call, no result, and closed until opened
		expect(build).toContain(
			'<details data-key="i2"><summary>Summary <small>2 lines</small></summary><ol class="log" aria-label="Transcript"><li class="say"><p dir="auto">Reading the spec</p><details class="calls"><summary>1 tool call <small>Bash</small></summary><ol><li class="call" data-tool="Bash"><b>Bash</b> npm test</li></ol></details></li></ol></details>'
		);
		expect(build).not.toContain('3 passed');
		expect(page).not.toMatch(/<details[^>]*\sopen/);
		// a Session over the whole Feature has no Ticket, and one with no Transcript here says so
		expect(page).toContain('<dt>Ticket</dt><dd>the whole Feature</dd>');
		expect(page).toContain('No Transcript of this Session on this machine.');
	});

	it("nests a Helper's Moves in the summary under the Agent call that started them", () => {
		seed();
		transcript('sess-1', [
			assistant({ type: 'tool_use', id: 'a1', name: 'Agent', input: { description: 'read log' } }),
			{
				type: 'assistant',
				parent_tool_use_id: 'a1',
				message: { content: [{ type: 'text', text: 'Reading <log>' }] }
			}
		]);
		const page = drawn();
		expect(page).toContain(
			'<li class="call" data-tool="Agent"><b>Agent</b> read log<ol class="helper" aria-label="Helper\'s moves"><li class="said"><p dir="auto">Reading &#60;log&#62;</p></li></ol></li>'
		);
	});

	it('lists the tool calls a Session had refused under it, and no such field for one without', () => {
		ran(4, { refused: ['Bash: npm test -- src/a.spec.ts'] });
		ran(6, { step: 'fix', session: 'sess-2', outcome: 'round 1' });
		const list = drawn().split('<ol class="book" aria-label="Logbook">')[1] ?? '';
		const [, build = '', fix = ''] = list.split('<li class="session">');
		expect(build).toContain(
			'<dt>Refused</dt><dd><code>Bash: npm test -- src/a.spec.ts</code> <span class="hint">'
		);
		expect(build).toContain('<code>allowedCommands</code>');
		expect(fix).not.toContain('<dt>Refused</dt>');
	});

	it('holds the map of the build, every entry and the details as tabs, under the heading and where it stands', () => {
		seed();
		const page = drawn();
		const order = [
			'<h1>#261</h1>',
			'<section class="lb-standing lb-is-neutral" aria-labelledby="lb-status"',
			'<div class="lb-tabs" role="tablist" aria-label="The Logbook">',
			'<div class="lb-panel" role="tabpanel" id="lb-summary" aria-labelledby="lb-summary-tab" tabindex="0"><p class="lb-figures">',
			'<ol class="lb-story" aria-label="What happened">',
			'<div class="lb-panel" role="tabpanel" id="lb-map" aria-labelledby="lb-map-tab" tabindex="0" hidden>',
			'<section class="wf-card wf-loop" aria-labelledby="run" data-view="map"',
			'<svg class="wm-svg" role="group" aria-label="The parts of the build"',
			'<div class="lb-panel" role="tabpanel" id="lb-entries" aria-labelledby="lb-entries-tab" tabindex="0" hidden><ol class="book" aria-label="Logbook">',
			'<div class="lb-panel" role="tabpanel" id="lb-details" aria-labelledby="lb-details-tab" tabindex="0" hidden>',
			'<h2 id="builds">Builds</h2>',
			'<h2 id="about">This Feature</h2>'
		].map((p) => {
			expect(page.indexOf(p), p).toBeGreaterThan(-1);
			return page.indexOf(p);
		});
		expect(order).toEqual([...order].sort((a, b) => a - b));
		expect(boxOf(page).text).toBe(
			// this page reads no Code host, so it cannot call the draft ready
			'Draft pull request opened Its Ticket is built, but 1 problem is left on the Review. Open pull request #9 (opens in a new tab) The pull request&#39;s state is not read yet.'
		);
		// each tab by its name, the entries with their number; the side card and the fold of the entries are gone
		const tabs = [...page.matchAll(/<button type="button" role="tab"[^>]*>(.*?)<\/button>/g)];
		expect(tabs.map((m) => text(m[1] ?? ''))).toEqual([
			'Summary',
			'Map',
			'Entries 9 entries',
			'Details'
		]);
		expect(page).not.toContain('class="wf-side"');
		expect(page).not.toContain('Every entry');
		// no part of the map is open until a person picks one
		const boxes = [...page.matchAll(/<section class="wf-box[^>]*>/g)].map((m) => m[0]);
		expect(boxes.length).toBeGreaterThan(3);
		expect(boxes.filter((box) => !box.endsWith(' hidden>'))).toEqual([]);
		expect(page).toContain('Pick a part to read its entries.');
		// each part's link is titled with its name; an issue line inside the Review has a title of its own
		const titles = [...page.matchAll(/data-box="[^"]*"><title>([^<]*)<\/title>/g)].map((m) => m[1]);
		expect(titles).toEqual(['Start', 'Ticket #266', 'Review', 'Draft pull request']);
		// the Review is one part drawn round by round, its latest round listing its issue by who clears it
		expect(page).toMatch(/<g class="lb-is-[a-z]+(?: lb-now)? lb-review">/);
		expect(page).toContain('data-round="1"');
		expect(page).toMatch(/<g class="wm-iss" data-fix="(?:agent|person)"><title>no test<\/title>/);
		// the map keeps the part the person opened, and the view, when the Logbook comes again
		const scripts = page
			.split('<script>')
			.slice(1)
			.map((c) => c.split('</script>')[0] ?? '');
		expect(
			scripts.some((c) =>
				c.replace(/\s+/g, ' ').includes("if (typeof mapRestore === 'function') mapRestore(mapX);")
			)
		).toBe(true);
		expect(scripts.some((c) => c.includes('function mapRestore(x)'))).toBe(true);
		expect(scripts.some((c) => c.includes('function tabRestore('))).toBe(true);
	});

	const text = (s: string) =>
		s
			.replace(/<[^>]*>/g, ' ')
			.replace(/\s+/g, ' ')
			.trim();
	// the status box over the tabs, its markup and its words
	const boxOf = (page: string) => {
		const from = page.indexOf('<section class="lb-standing');
		const box = from < 0 ? '' : page.slice(from, page.indexOf('<div class="lb-body">'));
		return { box, text: text(box) };
	};
	// the To settle tab: its label, and its panel's markup; null where the page has none
	const settleOf = (page: string) => {
		const label = /<button[^>]* data-tab="settle"[^>]*>(.*?)<\/button>/.exec(page)?.[1];
		if (label === undefined) return null;
		return {
			label: text(label),
			panel: page.slice(page.indexOf('id="lb-settle" '), page.indexOf('id="lb-map" '))
		};
	};

	// the Summary tab as a person reads it: its figures, and each row's words
	const summaryOf = (page: string) => {
		const panel = page.slice(
			page.indexOf('id="lb-summary"'),
			page.indexOf('<div class="lb-panel" role="tabpanel" id="lb-map"')
		);
		return {
			panel,
			figures: text(/<p class="lb-figures">(.*?)<\/p>/.exec(panel)?.[1] ?? ''),
			rows: panel
				.split('<li><svg')
				.slice(1)
				.map((row) => text(`<svg${row}`))
		};
	};

	it('opens on a Summary of every Build: its figures, and a row for each part with its state in words', () => {
		seed();
		note(11, {
			kind: 'handed',
			to: 'human',
			ticket: '267',
			why: 'the <b>check</b> stayed red'
		});
		note(20, { kind: 'buildStarted', by: 'go', branch: 'factory/261-logbook', workflow: null });
		note(20, { kind: 'ticketStarted', ticket: '267', title: 'Escape <script>' });
		ran(24, { ticket: '267', session: 'sess-4', costUsd: 2 });
		note(25, { kind: 'ticketBuilt', commit: 'abd1234', ticket: '267' });
		note(27, { kind: 'review', verdict: 'approve', summary: null, issues: [] });
		note(28, { kind: 'pullOpened', url: 'https://example.test/pull/9', created: false });
		const { panel, figures, rows } = summaryOf(drawn());
		expect(figures).toBe(
			'2 of 2 Tickets built · 0 problems left, 3 solved · $5.00, 8m 20s in Sessions · 2 Builds'
		);
		expect(rows).toEqual([
			'Ticket #266 , Built Red check in the 1st Build, solved in 1 fix round.',
			'Ticket #267 Escape &#60;script&#62; , Built Handed back in the 1st Build: the &#60;b&#62;check&#60;/b&#62; stayed red. Built in the 2nd, after your Go.',
			'Review , Approved Left 1 Open issue in the 1st Build. Approved in the 2nd.',
			'Pull request #9 (opens in a new tab) on the map , Draft opened In the 1st Build.'
		]);
		// each name goes to its part on the map, whose section says it is that part
		for (const [name, label] of [
			['Ticket #267', 'Ticket #267'],
			['Review', 'Review']
		]) {
			const id = new RegExp(`href="#(part-\\d+)" aria-label="${name} on the map"`).exec(panel)?.[1];
			expect(drawn()).toContain(
				`<section class="wf-box" id="${defined(id, name)}" aria-label="${label}"`
			);
		}
		expect(panel).not.toContain('<script>');
	});

	it('names the Tickets on the Summary by the Tracker’s titles where the Logbook has none, and sets a problem left apart', () => {
		note(0, { kind: 'buildStarted', by: 'go', branch: 'factory/261-logbook', workflow: null });
		// a Lone issue is its own Ticket, and bears the Feature's title
		note(1, { kind: 'ticketStarted', ticket: '261' });
		note(2, { kind: 'handed', to: 'human', ticket: '261', why: 'its check stayed red' });
		const page = logbookPage(
			readLogbook(root, '261'),
			readFactory(root, { alive: () => alive }),
			undefined,
			undefined,
			fromPartial({
				last: { waiting: [{ id: '261', title: 'Fix the <typo>' }], queue: [], shelf: null }
			})
		);
		const { panel, rows } = summaryOf(page);
		expect(rows).toEqual([
			'Ticket #261 Fix the &#60;typo&#62; , Handed back Its check stayed red.'
		]);
		expect(panel).toContain('<p class="lb-told"><strong>Its check stayed red.</strong></p>');
	});

	it('lists every Build in Details, with what started it, how it ended and its cost, then all the page knows of the Feature', () => {
		seed();
		note(11, { kind: 'handed', to: 'human', why: 'its Review still asks for changes' });
		note(20, { kind: 'buildStarted', by: 'go', branch: 'factory/261-logbook', workflow: null });
		note(20, { kind: 'ticketStarted', ticket: '267' });
		ran(24, { ticket: '267', session: 'sess-4', costUsd: 2 });
		note(25, { kind: 'fault', place: 'commit', why: 'the check stayed red', passing: false });
		const page = drawn();
		const details = page.slice(page.indexOf('id="lb-details"'));
		const builds = details.slice(0, details.indexOf('<h2 id="about">'));
		const lines = [...builds.matchAll(/<li>(.*?)<\/li>/g)].map((m) =>
			(m[1] ?? '').replace(/<[^>]*>/g, '')
		);
		expect(lines).toEqual([
			// each says when it ran, from its start to its end
			`1st Build Started by the Go ${stampText(minute(0))}, ran 11m Handed back: its Review still asks for changes $3.00`,
			`2nd Build Started by the Go ${stampText(minute(20))}, ran 5m 00s Failed: the check stayed red $2.00`
		]);
		// each goes to the entry that opened it, on the Entries tab, which can take the focus
		for (const n of ['1', '2']) {
			expect(builds).toContain(`<a class="lb-nth" href="#build-${n}">`);
			expect(page).toContain(`id="build-${n}" tabindex="-1"`);
		}
		const about = details.slice(details.indexOf('<h2 id="about">'));
		for (const held of ['Started', 'Branch', 'factory/261-logbook', 'https://example.test/pull/9'])
			expect(about).toContain(held);
		expect(about).toMatch(/<th scope="row">Total, [^<]*<\/th><td>\$5\.00<\/td>/);
	});

	it("draws the Feature detail panel's section from the same items, with no summary, and each Transcript opening in a tab of its own", () => {
		seed();
		const section = logbookSection(readLogbook(root, '261'));
		expect(section).toMatch(/^<details class="fold logbook"[^>]*><summary><h3>Logbook<\/h3>/);
		expect(section).toContain('<p class="meta">3 Sessions, $3.00</p>');
		// while the Feature builds, its count says a Session is running, as the Logbook page's does
		expect(logbookSection(readLogbook(root, '261'), NO_LINKS, true)).toContain(
			'<p class="meta">3 Sessions done, 1 running, $3.00 so far</p>'
		);
		const where = (s: string) => {
			const i = section.indexOf(s);
			expect(i, s).toBeGreaterThan(-1);
			return i;
		};
		const order = [
			'Build started by the Go on factory/261-logbook',
			'Open the build Session',
			'Check red, so fix round 1 of 3',
			'Open the fix round Session',
			'Ticket built in commit abc1234',
			'Open the Review Session',
			'Review asked for changes: Needs a test.',
			'Draft pull request opened'
		].map(where);
		expect(order).toEqual([...order].sort((a, b) => a - b));
		expect(section).toContain(
			'<a class="open" href="/sessions/sess-1" target="_blank" rel="noopener">Open the build Session</a>'
		);
		expect(section).toContain('<dt>Outcome</dt><dd>built</dd>');
		expect(section).toContain('<dt>Cost</dt><dd>$1.50</dd>');
		// the Transcript's text is the Session page's to show, escaped there
		expect(section).not.toContain('Reading the spec');
		expect(section).not.toContain('<summary>Summary');
		expect(section).toContain('<a class="open" href="/features/261" target="_blank"');
	});

	it("says plainly in the panel's section when a Feature has no Sessions", () => {
		const section = logbookSection(readLogbook(root, '275'));
		expect(section).toContain(
			'<p class="empty">Nightjar has recorded nothing for this Feature on this machine.</p>'
		);
	});

	it("names a Ticket's title with its number in the entries, as text, and an entry without one as before", () => {
		note(1, { kind: 'ticketStarted', ticket: '266', title: 'Escape <b> & `code` in "names"' });
		note(2, { kind: 'ticketStarted', ticket: '267' });
		const page = drawn();
		expect(page).toContain(
			'Ticket #266: Ticket started: Escape &#60;b&#62; &#38; `code` in &#34;names&#34;</p>'
		);
		expect(page).toContain('Ticket #267: Ticket started</p>');
	});

	it("folds a red check's gate report, and the Review's issues, under the line that says what happened", () => {
		seed();
		const page = drawn();
		expect(page).toContain(
			'Ticket #266: Check red, so fix round 1 of 3</p><details data-key="i3"><summary>Gate report <small>2 lines</small></summary><pre class="log-box">lint: 1 problem\nsrc/x.ts:1 &#60;unused&#62;</pre></details>'
		);
		expect(page).toContain(
			'<summary>1 issue <small>1 line</small></summary><pre>src/x.ts:3 no test</pre>'
		);
		expect(page).toContain(
			'<a class="ext" href="https://example.test/pull/9" target="_blank" rel="noreferrer noopener">https://example.test/pull/9</a>'
		);
	});

	describe('a Review of two axes', () => {
		const axisRan = (m: number, axis: 'standards' | 'spec', outcome: string, cost: number) =>
			ran(m, {
				ticket: null,
				step: 'review',
				session: `sess-${axis}`,
				outcome,
				costUsd: cost,
				axis
			});
		const changes = () => {
			axisRan(9, 'standards', 'changes', 0.4);
			axisRan(9, 'spec', 'approve', 0.3);
			note(9, {
				kind: 'review',
				axis: 'standards',
				verdict: 'changes',
				summary: 'Two files break the standards.',
				issues: [
					{ file: 'src/x.ts', line: 3, problem: 'two jobs', fix: 'agent', axis: 'standards' },
					{ file: 'src/y.ts', problem: 'keep the name?', fix: 'person', axis: 'standards' }
				],
				session: 'sess-standards'
			});
			note(9, {
				kind: 'review',
				axis: 'spec',
				verdict: 'approve',
				summary: 'Does what the Tickets ask.',
				issues: [],
				session: 'sess-spec'
			});
		};

		it("shows one Review with a line for each axis' outcome, cost and Session, and counts both Sessions", () => {
			changes();
			const page = drawn();
			expect(page).toContain('<p class="meta">2 Sessions</p>');
			const list = page.slice(page.indexOf('<ol class="book" aria-label="Logbook">'));
			// one Review in the list, not one decision for each axis
			expect(list.match(/<li class="review /g)).toHaveLength(1);
			expect(list).toContain('<b>Review asked for changes</b>');
			expect(list).not.toContain('Review Standards axis');
			const review = list.slice(list.indexOf('<li class="review '));
			expect(review).toContain('<p>Standards: 2 issues <small>$0.40</small></p>');
			expect(review).toContain('<p>Spec: approved <small>$0.30</small></p>');
			expect(review.indexOf('Standards: 2 issues')).toBeLessThan(review.indexOf('Spec: approved'));
			expect(review).toContain('<p class="axis-summary">Two files break the standards.</p>');
			expect(review).toContain(
				'<a class="open" href="/sessions/sess-standards">Open the Standards Session</a>'
			);
			expect(review).toContain(
				'<a class="open" href="/sessions/sess-spec">Open the Spec Session</a>'
			);
			expect(review).toContain('<dt>Axis</dt><dd>Standards</dd>');
			expect(review).toContain('<summary>2 issues <small>2 lines</small></summary>');
			expect(review).toContain('src/x.ts:3 two jobs');
		});

		it('folds what an axis also noticed apart from its issues, none marked as a person’s to settle', () => {
			note(9, {
				kind: 'review',
				axis: 'spec',
				verdict: 'approve',
				summary: 'Fine.',
				issues: [],
				advisory: [{ file: 'src/x.ts', line: 7, problem: 'a typo', fix: 'person' }],
				session: 'sess-spec'
			});
			expect(drawn()).toContain(
				'<summary>Also noticed: 1 <small>1 line</small></summary><pre>src/x.ts:7 a typo</pre>'
			);
		});

		it('shows a skipped axis as skipped, and the Review approved when the other approved', () => {
			note(8, { kind: 'reviewSkipped', axis: 'standards' });
			axisRan(9, 'spec', 'approve', 0.3);
			note(9, {
				kind: 'review',
				axis: 'spec',
				verdict: 'approve',
				summary: 'Does what the Tickets ask.',
				issues: [],
				session: 'sess-spec'
			});
			const review = drawn().split('<li class="review ')[1] ?? '';
			expect(review).toContain('<b>Review approved</b>');
			expect(review).toContain('<p>Standards: skipped</p>');
			expect(review).toContain('<p>Spec: approved <small>$0.30</small></p>');
		});

		it('says an axis that did not finish did not, and the Review asked for changes', () => {
			axisRan(9, 'standards', 'failed: it broke', 0.2);
			axisRan(9, 'spec', 'approve', 0.3);
			note(9, {
				kind: 'review',
				axis: 'standards',
				verdict: null,
				summary: null,
				issues: [],
				session: 'sess-standards'
			});
			note(9, {
				kind: 'review',
				axis: 'spec',
				verdict: 'approve',
				summary: 'Fine.',
				issues: [],
				session: 'sess-spec'
			});
			const review = drawn().split('<li class="review ')[1] ?? '';
			expect(review).toContain('<b>Review asked for changes</b>');
			expect(review).toContain('<p>Standards: did not finish <small>$0.20</small></p>');
			expect(review).toContain('<p>Spec: approved <small>$0.30</small></p>');
		});

		it("draws in the Feature detail panel's section as one Review too, its Transcripts in a tab of their own", () => {
			changes();
			const section = logbookSection(readLogbook(root, '261'));
			expect(section.match(/<li class="review /g)).toHaveLength(1);
			expect(section).toContain('Standards: 2 issues');
			expect(section).toContain(
				'<a class="open" href="/sessions/sess-spec" target="_blank" rel="noopener">Open the Spec Session</a>'
			);
		});

		it("sets the Review part's standing from the Review as a whole", () => {
			changes();
			const page = drawn();
			expect(page).toContain('<p class="wf-box-who">');
			const who = page.split('<p class="wf-box-who">').map((p) => p.split('</p>')[0] ?? '');
			expect(who.some((w) => w.endsWith('asked for changes'))).toBe(true);
		});
	});

	it("names a Signal and a hand-over by the repo's own Signal names", () => {
		note(0, { kind: 'signal', signal: 'working', on: true });
		note(1, { kind: 'handed', to: 'needsInfo', why: 'the check stayed red', ticket: '266' });
		const page = drawn();
		expect(page).toContain(`Signal <code>${DEFAULT_SIGNAL_NAMES.working}</code> put on`);
		expect(page).toContain(`<li class="decision handed"><p><time datetime="${minute(1)}">`);
		expect(page).toContain(
			`Ticket #266: Handed back with <code>${DEFAULT_SIGNAL_NAMES.needsInfo}</code>: the check stayed red`
		);
	});

	it("lists each try of a passing fault's Retry, with its fault, on the Feature's Logbook page", () => {
		note(0, { kind: 'signal', signal: 'working', on: true });
		note(1, {
			kind: 'retry',
			why: 'gh could not read issue #266: network is unreachable',
			attempt: 1,
			of: 3,
			until: minute(6)
		});
		note(7, { kind: 'signal', signal: 'working', on: true });
		note(8, {
			kind: 'retry',
			why: 'read ECONNRESET',
			attempt: 2,
			of: 3,
			until: minute(23)
		});
		const page = drawn();
		expect(page).toMatch(
			/<li class="decision retry"><p>.*Passing fault on try 1 of 3: the Go is back on, and the run tries it again at .*: gh could not read issue #266: network is unreachable<\/p>/
		);
		expect(page).toMatch(
			/<li class="decision retry"><p>.*Passing fault on try 2 of 3: .*: read ECONNRESET<\/p>/
		);
	});

	it('marks an entry that failed, and leaves the rest plain', () => {
		note(0, { kind: 'ticketStarted', ticket: '266' });
		note(1, { kind: 'thrownAway', branch: null, why: 'the commit failed', ticket: '266' });
		const page = drawn();
		expect(page).toContain(
			`<li class="decision thrownAway failed"><p><time datetime="${minute(1)}">`
		);
		expect(page).toContain(`<li class="decision ticketStarted"><p><time datetime="${minute(0)}">`);
	});

	describe('a Feature handed back because its Review still asks for changes', () => {
		const handed = (over: Partial<Extract<Decision, { kind: 'handed' }>> = {}) =>
			note(11, { kind: 'handed', to: 'human', why: 'its Review still asks for changes', ...over });

		it('says in the box that it waits on the person, and lists the Open issues the hand-back recorded in To settle', () => {
			seed();
			handed({
				open: [
					{ axis: 'spec', text: 'It escapes twice.', path: 'src/marks.ts', line: 3, fix: 'agent' },
					{ axis: 'standards', text: 'Pick a cache size.', path: 'src/cache.ts', fix: 'person' }
				],
				rounds: { used: 2, limit: 2 },
				head: 'abc1234',
				reviewUsd: 5.5
			});
			const { box, text: said } = boxOf(drawn());
			expect(said).toMatch(
				/^Waiting on you The Review asks you 1 question\. Answer the question .*Then give the Go\. A new build also fixes the other Open issue\./
			);
			expect([...box.matchAll(/<(?:button|a) /g)]).toHaveLength(1);
			expect(box).toContain('data-opens-tab="settle"');
			// what it asks is in the tab and not said again in the box
			expect(box).not.toContain('Pick a cache size.');
			const { label, panel: shown } = defined(settleOf(drawn()), 'To settle');
			expect(label).toBe('To settle 1 answer needed');
			expect(shown).toContain('<span class="lb-q"><b>Standards</b> Pick a cache size.</span>');
			expect(shown).toContain('<div class="lb-row"><code>src/cache.ts</code>');
			expect(shown).toContain('>Question for you</h3>');
			// a Session's waits in a fold of the box
			expect(shown).not.toContain('It escapes twice.');
			expect(box).toContain('<summary>Read the Open issue</summary>');
			expect(box).toContain('<b>Spec</b> It escapes twice. <code>src/marks.ts:3</code>');
		});

		it('has no To settle tab for a hand-back recorded without Open issues, and says its reason and what else to do in the box', () => {
			seed();
			handed();
			const page = drawn();
			expect(settleOf(page)).toBeNull();
			expect(boxOf(page).text).toMatch(
				/^Waiting on you Its last Build was handed back: its Review still asks for changes\. Reply in its Review thread first, or fix it on the branch yourself\. Other ways to finish it/
			);
		});

		it('says and lists the same after a Conflict fix pushed beside the hand-back (docs/adr/1601)', () => {
			seed();
			handed({
				cause: 'review',
				open: [{ axis: 'standards', text: 'Pick a cache size.', fix: 'person' }],
				steps: [
					{ cause: 'review', issues: [0] },
					{ cause: 'tripwire', tripwires: [{ file: 'package.json', content: 'blob-1' }] }
				]
			});
			const before = drawn();
			expect(settleOf(before)?.label).toBe('To settle 2 answers needed');
			note(20, {
				kind: 'conflictFix',
				round: 1,
				rounds: 6,
				conflicting: ['src/a.ts'],
				end: 'pushed',
				whileHandedBack: true
			});
			const after = drawn();
			expect(settleOf(after)).toEqual(settleOf(before));
			expect(boxOf(after)).toEqual(boxOf(before));
		});

		it('takes To settle away once a build takes the Feature, and the box says it is building', () => {
			seed();
			handed({ open: [{ axis: 'spec', text: 'Pick a scope.', fix: 'person' }] });
			expect(settleOf(drawn())?.label).toBe('To settle 1 answer needed');
			status().doing({
				kind: 'building',
				feature: '261',
				title: 'Logbook',
				ticket: '267',
				step: 'build',
				round: null,
				rounds: null,
				session: 'sess-3',
				startedAt: at.toISOString(),
				tickets: [{ id: '267', title: 'Logbook page', state: 'building' }]
			});
			const page = drawn();
			expect(settleOf(page)).toBeNull();
			expect(boxOf(page).text).toMatch(/^Building now /);
			expect(boxOf(page).box).toContain(
				'data-settled="A build took the Feature, so nothing here waits on you now."'
			);
		});

		it('puts the reply to a person’s issue before the Go, with no button where the page writes nothing', () => {
			seed();
			handed({
				open: [{ axis: 'standards', text: 'Pick a cache size.', fix: 'person' }],
				rounds: { used: 2, limit: 2 },
				reviewUsd: 5.5
			});
			const { panel: shown } = defined(settleOf(drawn()), 'To settle');
			expect(shown.indexOf('Reply in its Review thread')).toBeGreaterThan(-1);
			expect(shown.indexOf('Reply in its Review thread')).toBeLessThan(
				shown.indexOf('>Give the Go<')
			);
			// the page writes nothing to the Tracker here, so no button
			expect(shown).not.toContain('<button');
		});

		describe('once the Code host says its pull request merged', () => {
			const mergedAt = '2026-12-11T10:53:00.000Z';
			const code: PullsView = {
				known: { reader: 'full', fault: null },
				now: at,
				cache: {
					readAt: at.toISOString(),
					open: [],
					unsettled: [],
					settled: {
						'https://example.test/pull/9': {
							feature: '261',
							title: 'Show the Logbook',
							mine: true,
							state: 'merged',
							at: mergedAt
						}
					}
				}
			};
			const page = (read = code) =>
				logbookPage(
					readLogbook(root, '261'),
					readFactory(root, { alive: () => alive }),
					NO_LINKS,
					undefined,
					undefined,
					undefined,
					['giveGo'],
					read
				);

			it('says it closed, with nothing to review, where the Code host says it did not merge', () => {
				seed();
				const url = 'https://example.test/pull/9';
				const shown = page({
					...code,
					cache: {
						readAt: at.toISOString(),
						open: [],
						unsettled: [],
						settled: { [url]: { feature: '261', state: 'closed', at: mergedAt } }
					}
				});
				const { box, text: said } = boxOf(shown);
				expect(said).toBe(
					'Pull request closed Its pull request closed without merging. Nothing waits on you. Give the Go again if you want it built again.'
				);
				expect(box).not.toMatch(/<(?:button|a) /);
				expect(summaryOf(shown).rows.at(-1)).toContain('Closed without merging');
			});

			it('leads with Merged and asks nothing, with no To settle tab for what the hand-back left', () => {
				seed();
				handed({
					open: [{ axis: 'spec', text: 'Pick a scope.', fix: 'person' }],
					rounds: { used: 2, limit: 3 },
					reviewUsd: 1.53
				});
				const shown = page();
				const { box, text: said } = boxOf(shown);
				expect(box).toMatch(/^<section class="lb-standing lb-is-done lb-merged"/);
				expect(said).toMatch(/^Merged Its pull request merged .+\. Nothing waits on you\.$/);
				expect(box).toContain('<time datetime="2026-12-11T10:53:00.000Z">');
				expect(box).not.toMatch(/<(?:button|a) /);
				expect(settleOf(shown)).toBeNull();
				expect(shown.includes('class="lb-choices"')).toBe(false);
				expect(shown.includes('data-saction="')).toBe(false);
				// the hand-back is told as history, on the row it belongs to
				expect(summaryOf(shown).rows.find((r) => r.startsWith('Review'))).toBeDefined();
			});

			it('ends the map with a Merged part, and names the Feature by its pull request', () => {
				seed();
				handed();
				const shown = page();
				// the parts' table names each part as the map does, the merge last
				const rows = [...shown.matchAll(/data-box="[^"]+">([^<]+)<\/a>/g)].map((m) => m[1]);
				expect(rows.at(-1)).toBe('Merged');
				expect(rows.at(-2)).toBe('Draft pull request');
				expect(shown).toContain(
					'The pull request merged <time datetime="2026-12-11T10:53:00.000Z">'
				);
				expect(shown).toContain('<h1><b>#261</b> Show the Logbook</h1>');
				expect(shown).toContain('<title>nightjar: Show the Logbook, Logbook of #261</title>');
			});

			it('keeps the hand-back while the pull request is open', () => {
				seed();
				handed();
				const open = logbookPage(
					readLogbook(root, '261'),
					readFactory(root, { alive: () => alive })
				);
				expect(boxOf(open).text).toMatch(/^Waiting on you /);
				expect(boxOf(open).box).not.toContain('lb-merged');
			});
		});

		describe('the conflict and stale lines, from what the Code host says of the draft', () => {
			const conflict = 'The draft conflicts with its base branch, and Nightjar leaves that to you.';
			const stale =
				'The branch changed after this Review, so some of these Open issues may be fixed already';
			// Feature 261's draft on a fake Code host, its branch at `head`, opened in the Logbook and read once as the page reads it
			const hostRead = async (head: string, conflicts: boolean) => {
				const host = new FakeCodeHost();
				host.commitAt = () => head;
				await host.push('w', 'factory/261-logbook');
				const pull = await host.createDraft({
					title: 'Logbook',
					head: 'factory/261-logbook',
					base: 'main',
					body: `Nightjar built #261.\n\n${featureMarker('261')}`
				});
				if (conflicts) host.setConflict(pull, 'yes');
				note(10, { kind: 'pullOpened', url: pull.url, created: true });
				const watch = watchPulls({
					root,
					codeHost: () => Promise.resolve(host),
					onLists: () => new Set(['261']),
					changed: () => {},
					every: () => () => {},
					now: () => at
				});
				await watch.looking();
				watch.stop();
				return pullsView(root, watch.known(), at);
			};
			const pageOver = (code: ReturnType<typeof pullsView>, fixesConflict = false) =>
				logbookPage(
					readLogbook(root, '261'),
					readFactory(root, { alive: () => alive }),
					{ ...NO_LINKS, fixesConflict: () => fixesConflict },
					undefined,
					undefined,
					undefined,
					undefined,
					code
				);
			const recorded = {
				open: [{ axis: 'spec' as const, text: 'It escapes twice.', fix: 'agent' as const }],
				rounds: { used: 2, limit: 2 },
				head: 'abc1234'
			};

			it('says the draft conflicts and its branch moved when the Code host reads it so', async () => {
				seed();
				const code = await hostRead('def5678', true);
				handed(recorded);
				const page = pageOver(code);
				expect(boxOf(page).text).toContain(`Waiting on you conflict ${conflict}`);
				expect(boxOf(page).text).toContain('Then give the Go.');
				expect(boxOf(page).box).toContain(stale);
				// resolving it asks for no answer, so no tab holds it
				expect(settleOf(page)).toBeNull();
			});

			it("marks the conflict in the box and under the pull request's link in Details", async () => {
				seed();
				const code = await hostRead('abc1234', true);
				handed(recorded);
				const page = pageOver(code);
				expect(boxOf(page).box).toContain('<span class="pf cf">');
				const details = page.slice(page.indexOf('id="lb-details"'));
				expect(details).toMatch(/<\/a><span class="pfs"><span class="pf cf">/);
			});

			it('asks nothing about a conflict that a Conflict fix takes', async () => {
				seed();
				const code = await hostRead('abc1234', true);
				handed(recorded);
				expect(boxOf(pageOver(code, true)).text).not.toContain(conflict);
			});

			it('says neither when the Code host reads no conflict and the recorded head', async () => {
				seed();
				const code = await hostRead('abc1234', false);
				handed(recorded);
				const page = pageOver(code);
				// only a Session's issues are left, so the Go is all there is to give and no tab holds a step
				expect(settleOf(page)).toBeNull();
				expect(boxOf(page).text).toMatch(
					/^Waiting on you The Review left 1 Open issue, and a Session can fix it\. Fix it on the branch yourself, or mark the pull request ready as it is\./
				);
				expect(boxOf(page).box).not.toContain(stale);
			});
		});
	});

	it('shows a Feature built before the Logbook as its Sessions, with a quiet note', () => {
		ran(4);
		const page = drawn();
		expect(page).toContain('Open the build Session');
		expect(page).toContain(
			`<p class="empty note">Builds before the Logbook did not record Nightjar's decisions, so this shows the Feature's Sessions only.</p>`
		);
		// over the tabs, so it shows whichever is open, as the note of unreadable lines does
		expect(page.indexOf('did not record')).toBeLessThan(page.indexOf('<div class="lb-tabs"'));
		seed();
		appendFileSync(join(root, '.factory', 'logbook', '261.jsonl'), 'not json\n');
		const gap = drawn();
		expect(gap.indexOf('1 Logbook line unreadable')).toBeGreaterThan(-1);
		expect(gap.indexOf('1 Logbook line unreadable')).toBeLessThan(
			gap.indexOf('<div class="lb-tabs"')
		);
	});

	it('says how to start Nightjar where the Go is on and it is off, but not on another repo’s page, whose files cannot tell', () => {
		note(1, { kind: 'buildStarted', by: 'go', branch: 'factory/261', workflow: null });
		note(2, { kind: 'handed', to: 'human', why: 'the check failed', cause: 'check' });
		const box = (links: Links) =>
			String(
				logbookMain(
					readLogbook(root, '261'),
					readFactory(root, { alive: () => false }),
					links,
					undefined,
					undefined,
					[],
					undefined,
					true
				)
			).split('<div class="lb-body">')[0];
		expect(box(NO_LINKS)).toContain('data-copy="nightjar --watch"');
		expect(box(NO_LINKS)).not.toContain('Nothing waits on you');
		expect(box({ ...NO_LINKS, otherRun: true })).toContain('Nothing waits on you');
	});

	it('shows the note alone, and no empty tabs, for a Feature with nothing recorded', () => {
		const page = drawn('275');
		const main = page.slice(page.indexOf('<main'), page.indexOf('</main>'));
		expect(main).toContain('Nightjar knows no Feature #275');
		expect(main).not.toContain('role="tab');
		expect(main).not.toContain('lb-body');
	});

	it('answers a page that is not there with a page that leads back, for a browser, and with a bare 404 for a script', async () => {
		await open();
		const at = (path: string, accept: string) =>
			fetch(`http://127.0.0.1:${String(ui?.port)}${path}`, { headers: { accept } });
		const page = await at('/nope', 'text/html,*/*');
		expect(page.status).toBe(404);
		const html = await page.text();
		expect(html).toContain('<h1>There is no page here</h1>');
		expect(html).toContain('<nav class="side"');
		const bare = await at('/nope', 'application/json');
		expect(bare.status).toBe(404);
		expect(await bare.text()).not.toContain('<html');
	});

	it('says so when nothing is recorded for the Feature yet', async () => {
		await open();
		const got = await get('/features/275');
		expect(got.status).toBe(200);
		// an id no list names and no Logbook holds is likelier a slip than a Feature yet to build, so it says so and leads on
		expect(got.text).toContain('Nightjar knows no Feature #275');
		expect(got.text).toContain('<a class="open" href="/#board">open the Board</a>');
		// no count of nothing beside the note that says so
		expect(got.text).not.toContain('<p class="meta">0 Sessions');
		expect(got.text).not.toContain('did not record');
	});

	it('names the Feature by the title the page knows, and shows its build in flight at the end', () => {
		seed();
		status().doing({
			kind: 'building',
			feature: '261',
			title: 'Logbook <page>',
			ticket: '267',
			step: 'build',
			round: null,
			rounds: null,
			session: 'sess-3',
			startedAt: at.toISOString(),
			tickets: [{ id: '267', title: 'Logbook page', state: 'building' }]
		});
		const page = drawn();
		// the id and title are the page's heading, as the Board names a Feature, and the title leads its <title>
		expect(page).toContain('<h1><b>#261</b> Logbook &#60;page&#62;</h1>');
		expect(page).toContain('<title>nightjar: Logbook &#60;page&#62;, Logbook of #261</title>');
		// the count under the heading says a Session is running, and the cost is so far, as the live part does
		expect(page).toContain('<p class="meta">3 Sessions done, 1 running</p>');
		// and Details totals the Sessions done so far, not the Feature
		const about = page.split('<h2 id="about">This Feature</h2>')[1] ?? '';
		expect(about).toMatch(
			/<th scope="row">Total so far, [^<]* in Sessions done<\/th><td>\$3\.00<\/td>/
		);
		expect(about).toContain('1 Session running: its cost is known when it ends.');
		const live = page.split('<li class="live">')[1] ?? '';
		expect(live).toContain('<span class="label">Building now</span> Ticket #267 (1 of 1), build');
		expect(live).toContain('<a class="open" href="/sessions/sess-3">Open this Session</a>');
		expect(page.indexOf('Draft pull request opened')).toBeLessThan(page.indexOf('class="live"'));
		// where it stands leads with the ring of its Tickets: none of one built yet
		expect(page).toMatch(
			/<h2 class="lb-head" id="lb-status" aria-live="polite"><svg class="ring"[^>]*aria-label="0 of 1 Ticket built"><circle class="ring-track"[^>]*\/><circle class="ring-run"[^>]*\/><\/svg>Building now<\/h2>/
		);
		expect(boxOf(page).text).toBe(
			'Building now Ticket #267 (1 of 1), build Open this Session Nothing waits on you.'
		);
		// another Feature's build is not this one's
		expect(drawn('262')).not.toContain('class="live"');
	});

	it('links every Mat card, Table row and Building now to its Feature’s Logbook', async () => {
		const file = status();
		file.happened({ kind: 'failed', feature: '132', title: 'Retries', why: 'check red' });
		file.refreshed([{ id: '275', title: 'Saved filters' }], {
			items: [{ kind: 'feature', id: '262', title: 'Audit log', why: 'needs info' }],
			trackerCannotList: false
		});
		file.doing({
			kind: 'building',
			feature: '261',
			title: 'Logbook',
			ticket: '267',
			step: 'build',
			round: null,
			rounds: null,
			session: null,
			startedAt: at.toISOString(),
			tickets: [{ id: '267', title: 'Logbook page', state: 'building' }]
		});
		await open();
		const page = (await get('/')).text;
		const [board = '', rest = ''] = atTable(page);
		const table = rest.split('<div class="overview">')[0] ?? '';
		const link = (id: string, from: string) =>
			`<a class="open book-link" href="/features/${id}?from=${from}" aria-label="Logbook of #${id}">Logbook</a>`;
		const cards = board.split('<article').slice(1);
		expect(cards).toHaveLength(4);
		for (const id of ['132', '275', '262', '261']) {
			expect(cards.find((c) => c.includes(`#${id}`))).toContain(link(id, 'board'));
			expect(table.split('<tr ').find((r) => r.includes(`data-id="${id}"`))).toContain(
				link(id, 'table')
			);
		}
		const panel = (page.split('<aside class="detail"')[1] ?? '').split('</aside>')[0] ?? '';
		expect(panel).toContain('<a class="open" href="/features/261">Open its Logbook</a>');
	});

	it('lists every Logbook on the Overview, newest first, so a Feature off the Board stays reachable', async () => {
		await open();
		expect((await get('/')).text).toContain(
			'<section id="logbooks"><h2>All Logbooks</h2><p class="empty">no Logbook yet</p></section>'
		);
		ran(-60, { feature: '268', session: 's-268' });
		ran(-30, { feature: '132', session: 's-132' });
		ran(-20, { feature: '132', session: 's-132b', costUsd: 2 });
		// a Logbook with no Session yet, as intake leaves one
		note(-10, { kind: 'madeBySource', source: 'sentry' }, '270');
		status().happened({ kind: 'failed', feature: '270', title: 'Saved <filters>', why: 'x' });
		const overview = (await get('/')).text.split('<section id="logbooks">')[1] ?? '';
		const list = overview.split('</section>')[0] ?? '';
		const ids = [...list.matchAll(/href="\/features\/(\d+)\?from=overview"/g)].map((m) => m[1]);
		expect(ids).toEqual(['270', '132', '268']);
		expect(list).toContain('href="/features/270?from=overview">#270 Saved &#60;filters&#62;</a>');
		expect(list).toContain('<small>2 Sessions, $3.50, last <time');
		expect(list).toContain('<small>0 Sessions, $0.00, last <time');
	});

	it('follows the build live: the page opens its own events, which bring the Logbook again on each change', async () => {
		seed();
		await open();
		const page = (await get('/features/261')).text;
		expect(page).toContain('<main id="panels" tabindex="-1" data-events="/features/261/events">');
		expect(page).toContain('new EventSource(events)');
		const events = await fetch(`http://127.0.0.1:${String(ui?.port)}/features/261/events`);
		expect(events.headers.get('content-type')).toBe('text/event-stream');
		const reader = defined(events.body, 'event stream').getReader();
		const first = await nextPanels(reader);
		expect(first).toContain('Build started by the Go');
		expect(first).not.toContain('<html');
		note(11, { kind: 'paused', why: 'the day is over $8.00' });
		expect(await nextPanels(reader)).toContain('Paused: the day is over $8.00');
		await reader.cancel();
	});

	it("puts each view's ? button in the run header and its How this works beside the panels, so an event that draws the header again leaves an open one be", async () => {
		seed();
		await open();
		const page = (await get('/')).text;
		const header = /<header>.*?<\/header>/s.exec(page)?.[0] ?? '';
		for (const v of ['today', 'board', 'table', 'overview', 'fleet', 'measures', 'survey']) {
			expect(header).toContain(`popovertarget="how-${v}" data-how="${v}"`);
			expect(page).toContain(`<div class="how" id="how-${v}" popover`);
		}
		expect(header).not.toContain('class="how" ');
		expect(page).not.toContain('class="key"');
	});

	it("makes the Answer the Board's card gives the status box's button, and gives none to a failed build", async () => {
		writeFileSync(
			join(root, 'factory.json'),
			JSON.stringify({
				tracker: { type: 'github', repo: 'o/app' },
				codeHost: { type: 'github', repo: 'o/app' },
				check: 'npm test',
				allowedCommands: ['npm test']
			})
		);
		note(0, { kind: 'buildStarted', by: 'go', branch: 'factory/261-logbook', workflow: null });
		note(0, { kind: 'ticketStarted', ticket: '266' });
		note(4, { kind: 'handed', to: 'needsInfo', why: 'git commit failed', ticket: '266' });
		const file = status();
		file.doing({ kind: 'idle', nextPollAt: at.toISOString() });
		file.refreshed([], {
			items: [{ kind: 'feature', id: '261', title: 'Logbook', why: 'needs info' }],
			trackerCannotList: false
		});
		await open();
		const answer = 'aria-label="Answer #261 on GitHub" data-place="tracker">Answer</a>';
		expect((await get('/')).text).toContain(answer);
		const asks = boxOf((await get('/features/261')).text);
		expect(asks.text).toMatch(/^Waiting on you /);
		expect(asks.box).toContain(
			'data-place="tracker" aria-label="Answer #261 on GitHub">Answer</a>'
		);
		// the Board shows a failed build no Answer, so neither does its Logbook
		file.refreshed([], { items: [], trackerCannotList: false });
		file.happened({ kind: 'failed', feature: '261', why: 'git commit failed' });
		const failed = boxOf((await get('/features/261')).text);
		expect(failed.text).toMatch(/^Waiting on you /);
		expect(failed.box).not.toContain('>Answer<');
	});

	it('keeps a fold the person opened open, and their focus, when the Logbook comes again, and ticks the running Session', async () => {
		seed();
		await open();
		const page = (await get('/features/261')).text;
		const code =
			page
				.split('<script>')
				.map((c) => c.split('</script>')[0] ?? '')
				.find((c) => c.includes('new EventSource(')) ?? '';
		expect(code).not.toBe('');
		let state: 'before' | 'after' = 'before';
		let swapped = '';
		let url = '';
		let message: ((e: { data: string }) => void) | undefined;
		let focused = false;
		const opened = { dataset: { key: 'i3' }, open: true };
		const summary = {
			focus: () => {
				focused = true;
			}
		};
		const again = { dataset: { key: 'i3' }, open: false, querySelector: () => summary };
		const other = { dataset: { key: 'i2' }, open: false, querySelector: () => null };
		// the running Session's time, which the page ticks from when its step began
		const clock = {
			dataset: { since: new Date(Date.now() - 65_000).toISOString() },
			textContent: ''
		};
		let every = 0;
		const panels = {
			dataset: { events: '/features/261/events' },
			// no map in this stand-in, so no sideways scroll to keep
			querySelector: () => null,
			set innerHTML(html: string) {
				swapped = html;
				state = 'after';
			},
			querySelectorAll: (sel: string) => {
				if (sel === 'details[open]') return state === 'before' ? [opened] : [];
				if (sel === 'details[data-key]') return state === 'after' ? [other, again] : [opened];
				if (sel === 'time[data-since]') return [clock];
				return [];
			}
		};
		runInStandIn(code, {
			setInterval: (_: () => void, ms: number) => {
				every = ms;
			},
			document: {
				getElementById: () => panels,
				activeElement: { tagName: 'SUMMARY', parentNode: opened }
			},
			Idiomorph,
			EventSource: function EventSource(to: string) {
				url = to;
				return {
					set onmessage(f: (e: { data: string }) => void) {
						message = f;
					}
				};
			}
		});
		expect(url).toBe('/features/261/events');
		expect(clock.textContent).toMatch(/^1m 0[56]s$/);
		expect(every).toBe(1000);
		message?.({ data: JSON.stringify('<p>again</p>') });
		expect(swapped).toBe('<p>again</p>');
		expect(again.open).toBe(true);
		expect(other.open).toBe(false);
		expect(focused).toBe(true);
	});

	it('reads a Logbook that two folders of one repo hold from the one written last', async () => {
		const repos = (
			[
				['checkout', 60],
				['clone', 10],
				['older', 90]
			] as const
		).map(([folder, minutes]) => {
			const own = join(root, folder);
			fileLogbook(own).write({
				at: new Date(at.getTime() - minutes * 60_000).toISOString(),
				feature: '77',
				kind: 'paused',
				why: `held in ${folder}`
			});
			return { name: 'o/web', root: own };
		});
		ui = await startUi({
			root,
			port: 0,
			now: () => at,
			alive: () => alive,
			env: {},
			repos: () => repos
		});
		const { text } = await get('/features/77?repo=o%2Fweb');
		expect(text).toContain('held in clone');
		expect(text).not.toContain('held in checkout');
	});

	it('reads only a Feature id, and only through its Logbook file', async () => {
		note(0, { kind: 'paused', why: 'slash in its id' }, 'a/b');
		ran(0);
		await open();
		expect((await get('/features/a%2Fb')).text).toContain('Paused: slash in its id');
		for (const id of ['%ZZ', 'a%0Ab', 'a'.repeat(129)]) {
			const got = await get(`/features/${id}`);
			expect(got.status, id).toBe(400);
			expect(got.text, id).not.toContain('<html');
		}
		expect((await get('/features/261/x')).status).toBe(404);
		expect((await get('/features/261/events/x')).status).toBe(404);
		// a path out of the Logbook folder is only a Feature id with nothing recorded
		const out = await get('/features/..%2Fruns');
		expect(out.text).toContain('Nightjar knows no Feature');
		expect((await get('/features/261', 'POST')).status).toBe(405);
		expect((await get('/features/261', 'HEAD')).status).toBe(200);
	});

	it('works by keyboard and at phone width: a skip link, the sidebar, a scroll region, folds and 44px targets on touch', async () => {
		seed();
		await open();
		const page = (await get('/features/261')).text;
		expect(page).toContain(
			'<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">'
		);
		expect(page).toContain('<a class="skip" href="#panels">Skip to the Logbook</a>');
		expect(page).toContain('<a href="/#board" data-view="board">Board</a>');
		expect(page).toContain('id="scroll" role="region" aria-label="Logbook" tabindex="0"');
		expect(page).toContain('<ol class="book" aria-label="Logbook">');
		expect(styleOf(page)).toMatch(
			/@media \(pointer: coarse\) \{[^}]*\.book summary[^}]*min-height: 44px/
		);
	});
});

describe("nightjar ui Session and Logbook pages in the Board's stylesheet", () => {
	// the rule a selector leads, alone or first in a list (`a.act, button.act {`)
	const rule = (style: string, selector: string) =>
		style.split('\n').find((l) => l.startsWith(`${selector} {`) || l.startsWith(`${selector}, `)) ??
		'';

	// a Session with a folded result, and a Logbook with a decision, a Session, a hand-over and its build in flight
	const seed = () => {
		const logs = join(root, '.factory', 'logs');
		mkdirSync(logs, { recursive: true });
		const lines = [
			{ type: 'assistant', message: { content: [{ type: 'text', text: 'Reading' }] } },
			{
				type: 'assistant',
				message: { content: [{ type: 'tool_use', name: 'Bash', input: { command: 'npm test' } }] }
			},
			{
				type: 'user',
				message: { content: [{ type: 'tool_result', tool_use_id: 't', content: '3 passed' }] }
			}
		];
		writeFileSync(join(logs, 'sess-1.jsonl'), lines.map((l) => JSON.stringify(l)).join('\n'));
		record(ledgerFile(), {
			at: at.toISOString(),
			repo: 'o/app',
			feature: '261',
			ticket: '266',
			branch: 'factory/261-logbook',
			step: 'build',
			session: 'sess-1',
			costUsd: 1.5,
			outcome: 'built',
			durationMs: 125_000
		});
		const book = fileLogbook(root);
		book.write({ at: at.toISOString(), feature: '261', kind: 'ticketStarted', ticket: '266' });
		book.write({
			at: at.toISOString(),
			feature: '261',
			kind: 'handed',
			to: 'needsInfo',
			why: 'the check stayed red',
			ticket: '266'
		});
		status().doing({
			kind: 'building',
			feature: '261',
			title: 'Logbook',
			ticket: '267',
			step: 'build',
			round: null,
			rounds: null,
			session: 'sess-1',
			startedAt: at.toISOString(),
			tickets: [{ id: '267', title: 'Logbook page', state: 'building' }]
		});
	};
	// the pages as the server answers them, drawn in this process
	const pages = () => {
		seed();
		const session = readSession(root, 'sess-1');
		if (session === null) throw new Error('no transcript for sess-1');
		return {
			found: {
				session: sessionPage(session),
				logbook: logbookPage(readLogbook(root, '261'), readFactory(root, { alive: () => true }))
			}
		};
	};

	it('serves the stylesheet once for every page, at an address the browser keeps, and no other', async () => {
		await open();
		const base = `http://127.0.0.1:${String(ui?.port)}`;
		const page = await fetch(base);
		expect(page.headers.get('content-security-policy')).toContain("style-src 'self' ");
		const href = /<link rel="stylesheet" href="([^"]+)">/.exec(await page.text())?.[1] ?? '';
		const sheet = await fetch(base + href);
		expect(sheet.status).toBe(200);
		expect(sheet.headers.get('content-type')).toBe('text/css; charset=utf-8');
		expect(sheet.headers.get('cache-control')).toBe('max-age=31536000, immutable');
		expect(sheet.headers.get('content-encoding')).toBe('gzip');
		expect(await sheet.text()).toBe(STYLE);
		// the styles of another version are not these
		expect((await fetch(`${base}/style-0000000000000000.css`)).status).toBe(404);
	});

	it('serves every page in the one stylesheet, one of it, and nothing of the banner', async () => {
		seed();
		await open();
		const served = (await get('/')).text;
		const board = styleOf(served);
		expect(board).toBe(STYLE);
		const found = {
			session: (await get('/sessions/sess-1')).text,
			logbook: (await get('/features/261')).text
		};
		expect(found.session).toContain('<li id="passage-1" class="tx-passage">');
		expect(found.logbook).toContain('<li class="decision handed">');
		expect(found.logbook).toContain('<li class="live">');
		for (const page of Object.values(found)) {
			expect(page.match(/<link rel="stylesheet"/g)).toHaveLength(1);
			expect(page).not.toMatch(/<style[\s>]/);
			expect(styleOf(page)).toBe(board);
			expect(page).not.toContain('class="banner"');
			expect(page).not.toContain('data:image/webp');
			expect(styleOf(page)).not.toContain('--void');
			expect(styleOf(page)).not.toContain('--drift');
		}
	});

	it('has a rule for each class the pages draw, but those their list or parent draws', () => {
		const { found } = pages();
		// a decision is drawn by its list's rules, and of a decision's kinds only a hand-over has a mark of its own
		const byParent = ['decision'];
		for (const page of Object.values(found)) {
			const body = page.split('<body>')[1] ?? '';
			const classes = new Set(
				[...body.matchAll(/class="([^"]+)"/g)].flatMap((m) => {
					const names = (m[1] ?? '').split(' ');
					return names[0] === 'decision' ? names.filter((n) => n === 'handed') : names;
				})
			);
			expect(classes).toContain(page === found.logbook ? 'handed' : 'tx-detail');
			for (const c of classes) {
				if (byParent.includes(c)) continue;
				expect(styleOf(page), c).toMatch(new RegExp(`\\.${c}(?![\\w-])`));
			}
		}
	});

	const TARGETS = [
		'a.open',
		'a.act',
		'button.copy',
		'button.open',
		'.log summary',
		'.book summary',
		'.cost summary',
		'.criteria summary'
	];
	it('gives links, folds and copy buttons a 24px hit area, 44px on touch', () => {
		const { found } = pages();
		for (const page of Object.values(found)) {
			const style = styleOf(page);
			for (const s of TARGETS) expect(rule(style, s), s).toContain('min-height: 24px');
			const coarse = style.split('@media (pointer: coarse) {')[1]?.split('\n}')[0] ?? '';
			expect(coarse).toContain('min-height: 44px');
			for (const s of TARGETS) expect(coarse, s).toContain(s);
			expect(outranking(style), 'list these in the coarse block').toEqual([]);
		}
	});

	// a selector split on its top-level commas, so :is(a, b) stays whole
	const parts = (selector: string) => {
		const out: string[] = [];
		let depth = 0;
		let part = '';
		for (const ch of selector) {
			if (ch === '(') depth++;
			if (ch === ')') depth--;
			if (ch === ',' && depth === 0) {
				out.push(part);
				part = '';
			} else part += ch;
		}
		return [...out, part].map((s) => s.trim()).filter(Boolean);
	};
	// a selector as its last compound's simple selectors and the simple selectors of the compounds before it
	const tokens = (s: string): string[] =>
		s.match(/[.#]?[\w-]+|:[\w-]+(?:\([^)]*\))?|\[[^\]]*\]/g) ?? [];
	const split = (selector: string) => {
		const compounds = selector.split(/\s*[\s>+~]\s*/).filter(Boolean);
		return {
			last: tokens(compounds.at(-1) ?? ''),
			before: tokens(compounds.slice(0, -1).join(' '))
		};
	};
	// rules outside the coarse block that sharpen a selector the coarse block lists (the same element, with all its
	// context and more) and set a min-height under 44px: they win on specificity, so the target stays small on touch
	const outranking = (style: string) => {
		const [head = '', tail = ''] = style
			.replace(/\/\*[\s\S]*?\*\//g, '')
			.split('@media (pointer: coarse) {');
		const end = tail.indexOf('\n}');
		const [coarse, after] = [tail.slice(0, end), tail.slice(end + 2)];
		const listed = [...coarse.matchAll(/^\s*([^{]*) \{ min-height: 44px; \}/gm)].flatMap((l) =>
			parts(l[1] ?? '')
		);
		const found: string[] = [];
		for (const m of `${head}\n${after}`.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
			const px = /(?:^|;)\s*min-height:\s*(\d*\.?\d+)px/.exec(m[2] ?? '')?.[1];
			if (px === undefined || Number(px) >= 44) continue;
			for (const s of parts(m[1] ?? '')) {
				if (listed.includes(s)) continue;
				const { last, before } = split(s);
				const sharpens = listed.some((c) => {
					const target = split(c);
					return (
						target.last.every((t) => last.includes(t)) &&
						target.before.every((t) => before.includes(t)) &&
						last.length + before.length > target.last.length + target.before.length
					);
				});
				if (sharpens) found.push(s);
			}
		}
		return found;
	};

	it('draws colours from tokens and keeps font sizes on the 11.5px to 16px ramp and its display sizes', () => {
		const { found } = pages();
		for (const page of Object.values(found)) {
			const style = styleOf(page);
			const rest = style
				.split('\n')
				.filter((l) => !l.startsWith(':root'))
				.join('\n');
			expect(rest).not.toMatch(/#[0-9a-f]{3,8}\b/i);
			expect(rest).not.toContain('rgba(');
			const fonts = style.matchAll(/font(?:-size)?:[^;}]*?(\d*\.?\d+)(px|rem|em)\b/g);
			const sizes = [...fonts].map((m) => `${m[1] ?? ''}${m[2] ?? ''}`);
			// 1em is the headings' reset to their parent's size, which the ramp then sets
			const ramp = [
				'11.5px',
				'12px',
				'12.5px',
				'13px',
				'13.5px',
				'14px',
				'16px',
				'20px',
				'32px',
				'1em'
			];
			expect(sizes.filter((s) => !ramp.includes(s))).toEqual([]);
		}
	});

	it('tells a Session, a decision, a hand-over and the build in flight apart by the shape of their mark, not a coloured rule', () => {
		const { found } = pages();
		const style = styleOf(found.logbook);
		const mark = (s: string) => rule(style, `.book > li${s}::before`);
		const marks = ['', '.session', '.handed', '.live'].map(mark);
		for (const m of marks) {
			expect(m).toMatch(/var\(--/);
			expect(m).not.toMatch(/#[0-9a-f]{3,8}\b|rgba\(/i);
		}
		const forms = marks.map((r) => r.replace(/var\(--[a-z0-9-]+\)/g, 'C'));
		expect(new Set(forms).size).toBe(marks.length);
		// the hand-over a filled mark with a bar and a dot, the build in flight half filled, as the Board's eggs are
		expect(marks[2]).toContain('var(--ask)');
		expect(marks[3]).toContain('conic-gradient(var(--blue) 0 50%');
		expect(style).not.toMatch(/^\.book[^\n]*border-left/m);
		// and in words
		expect(found.logbook).toContain('Handed back');
		expect(found.logbook).toContain('<span class="label">Building now</span>');
	});

	const CODE_TOKENS = ['code-keyword', 'code-string', 'code-number', 'code-comment'];

	it('tells code tokens apart by ink strength, weight and italic: each is a grey token in both schemes, with no new hue', () => {
		const { found } = pages();
		const style = styleOf(found.logbook);
		for (const scheme of ['light', 'dark']) {
			const line = style.split('\n').find((l) => l.startsWith(`:root { color-scheme: ${scheme};`));
			for (const name of CODE_TOKENS) {
				const hex = new RegExp(`--${name}: #([0-9a-f]{6});`, 'i').exec(line ?? '')?.[1];
				expect(hex, `${name} in ${scheme}`).toBeDefined();
				// a grey of the page's warm ramp: its channels sit within a few steps of each other
				const channels = [0, 2, 4].map((i) => parseInt((hex ?? '').slice(i, i + 2), 16));
				expect(
					Math.max(...channels) - Math.min(...channels),
					`${name} in ${scheme}`
				).toBeLessThanOrEqual(8);
			}
		}
		// each kind looks different, and takes its colour only from its token
		const looks = ['keyword', 'string', 'number', 'comment'].map((kind) =>
			rule(style, `.tk-${kind}`)
		);
		looks.forEach((look, i) => {
			expect(look).toContain(`var(--${CODE_TOKENS[i]})`);
			expect(look).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
		});
		expect(new Set(looks).size).toBe(4);
	});

	it('marks a line that looks like an error with the fault mark and the fault token, and adds no hue', () => {
		const { found } = pages();
		const style = styleOf(found.logbook);
		expect(rule(style, '.tx-err')).toContain('var(--fault)');
		for (const selector of ['.tx-err', '.tx-jump', '.tx-fail'])
			expect(rule(style, selector), selector).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
		// the mark is the one the Tool call line's failed tag draws
		expect(rule(style, '.tx-fail')).toContain('var(--fault)');
	});

	it('meets WCAG AA contrast for text and marks in the light and the dark scheme', () => {
		const { found } = pages();
		const style = styleOf(found.logbook);
		const schemes = ['light', 'dark'].map((scheme) => {
			const head = `:root { color-scheme: ${scheme};`;
			const line = style.split('\n').find((l) => l.startsWith(head));
			const tokens: Record<string, string> = {};
			for (const m of (line ?? '').matchAll(/--([a-z0-9-]+): (#[0-9a-f]{6});/gi))
				tokens[m[1] ?? ''] = m[2] ?? '';
			return tokens;
		});
		const lum = (hex: string) => {
			const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
				const c = parseInt(hex.slice(i, i + 2), 16) / 255;
				return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
			});
			return 0.2126 * r + 0.7152 * g + 0.0722 * b;
		};
		const ratio = (a = '', b = '') => {
			const [hi = 0, lo = 0] = [lum(a), lum(b)].sort((x, y) => y - x);
			return (hi + 0.05) / (lo + 0.05);
		};
		for (const t of schemes) {
			expect(Object.keys(t).length).toBeGreaterThan(10);
			for (const ink of ['ink', 'muted', 'ask', 'blue-ink', 'built', 'fault'])
				expect(ratio(t[ink], t.bg), ink).toBeGreaterThanOrEqual(4.5);
			for (const ink of ['ink', 'muted'])
				expect(ratio(t[ink], t['surface-2']), ink).toBeGreaterThanOrEqual(4.5);
			// the diff's added and removed lines are the accent (20%) and the fault (16%) over the page or the pane
			const over = (tint = '', pct = 0, base = '') =>
				'#' +
				[1, 3, 5]
					.map((i) => {
						const a = parseInt(tint.slice(i, i + 2), 16);
						const b = parseInt(base.slice(i, i + 2), 16);
						return Math.round(a * pct + b * (1 - pct))
							.toString(16)
							.padStart(2, '0');
					})
					.join('');
			const diffs = ['bg', 'surface-2'].flatMap((base) => [
				over(t.accent, 0.2, t[base]),
				over(t.fault, 0.16, t[base])
			]);
			for (const code of CODE_TOKENS) {
				for (const ground of diffs)
					expect(ratio(t[code], ground), `${code} on ${ground}`).toBeGreaterThanOrEqual(4.5);
				expect(ratio(t[code], t.bg), code).toBeGreaterThanOrEqual(4.5);
				expect(ratio(t[code], t['surface-2']), code).toBeGreaterThanOrEqual(4.5);
			}
			for (const mark of ['gray', 'blue', 'ask'])
				expect(ratio(t[mark], t.bg), mark).toBeGreaterThanOrEqual(3);
			expect(ratio(t['on-fill'], t.ask), 'the hand-over mark').toBeGreaterThanOrEqual(3);
		}
	});

	it('stops any movement under prefers-reduced-motion, keeping only fades, and carries no scroll drift', () => {
		const { found } = pages();
		for (const page of Object.values(found)) {
			const style = styleOf(page);
			const moving = style
				.split('\n')
				.filter((l) => /animation: (?!none)/.test(l) && !l.startsWith('@'))
				.map((l) => l.split(' {')[0] ?? '');
			expect(moving.length).toBeGreaterThan(0);
			const reduce = '@media (prefers-reduced-motion: reduce)';
			const still = style.split(reduce)[1]?.split('\n')[0] ?? '';
			// a card that lands still fades in, without moving, so the change is seen
			for (const s of moving)
				expect(still, s).toMatch(
					new RegExp(`${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{ animation: (none|fade-in )`)
				);
			expect(style).toMatch(/@keyframes fade-in \{ from \{ opacity: 0; \} \}/);
			expect(page).not.toContain('scrollTop || scrollY');
		}
	});
});

describe('nightjar ui cost by stage and model', () => {
	const models = [
		{
			model: 'model-a',
			inputTokens: 1200,
			outputTokens: 40,
			cacheReadTokens: 2_500_000,
			cacheWriteTokens: 300,
			costUsd: 2.5
		}
	];
	const line = (
		feature: string,
		step: 'build' | 'fix' | 'review',
		session: string,
		costUsd: number,
		withModels = false
	) =>
		record(ledgerFile(), {
			at: at.toISOString(),
			repo: 'o/r',
			feature,
			ticket: step === 'review' ? null : '2',
			branch: 'b',
			step,
			session,
			costUsd,
			outcome: 'built',
			...(withModels ? { models } : {})
		});
	const panels = () => renderPanels(root, readFactory(root, { alive: () => true, now: () => at }));
	const boardCardOf = (page: string, id: string) => {
		const cards = (atTable(page)[0] ?? '').split('<article').slice(1);
		return cards.find((a) => a.includes(`#${id}`)) ?? '';
	};
	// a Pull request row leaves its cost split to the drawer
	const cardOf = (page: string, id: string) =>
		page.split(`<div data-drawer="${id}">`)[1]?.split('<div data-drawer=')[0] ?? '';
	const rowOf = (page: string, id: string) => {
		const rows = (atTable(page)[1] ?? '').split('<tr ');
		return rows.find((r) => r.includes(`data-id="${id}"`)) ?? '';
	};
	const pulled = (id: string) => {
		status().happened({ kind: 'pull', feature: id, url: `https://x.test/${id}` });
	};

	it("opens a Completed Feature's cost into its stages and its models, in its drawer and its row, folded", () => {
		line('7', 'build', 'a', 3, true);
		line('7', 'fix', 'a', 1, true);
		line('7', 'review', 'r', 0.5, true);
		pulled('7');
		const page = panels();

		expect(boardCardOf(page, '7')).not.toContain('<details class="cost"');
		const card = cardOf(page, '7');
		expect(card).toContain('<details class="cost" data-key="drawer:7:');
		expect(card).toContain('<summary data-fold="drawer:7:');
		expect(card).toContain('>Cost by part of the build and by model</summary>');
		expect(card).not.toMatch(/<details[^>]* open/);
		expect(card).toContain('<dt>Tickets</dt><dd>$4.00 <small>2 Sessions</small></dd>');
		expect(card).toContain('<dt>Review</dt><dd>$0.50 <small>1 Session</small></dd>');
		expect(card.indexOf('<dt>Tickets</dt>')).toBeLessThan(card.indexOf('<dt>Review</dt>'));
		expect(card).toContain(
			'<dt>model-a</dt><dd>$7.50 <small>tokens: 3.6k in, 120 out, 7.5M cache read, 900 cache write</small></dd>'
		);
		expect(card).not.toContain('Models were not recorded');

		const row = rowOf(page, '7');
		expect(row).toContain('data-cost="4.5"');
		expect(row).toContain('<td class="cost"><details class="cost" data-key="row:7:');
		expect(row).toContain(
			'$4.50<span class="sr">, cost by part of the build and by model</span></summary>'
		);
		expect(row).toContain('<dt>Tickets</dt><dd>$4.00');
	});

	it('shows a Feature whose ledger lines are all older its stages, and a quiet note that models were not recorded', () => {
		line('7', 'build', 'a', 3);
		line('7', 'review', 'r', 0.5);
		pulled('7');
		const card = cardOf(panels(), '7');
		expect(card).toContain('<dt>Tickets</dt><dd>$3.00');
		expect(card).toContain('<dt>Review</dt><dd>$0.50');
		expect(card).toContain('<p class="empty">Models were not recorded for these Sessions.</p>');
	});

	it('says what the Sessions that recorded no model cost, beside the models', () => {
		line('7', 'build', 'a', 3);
		line('7', 'review', 'r', 0.5, true);
		pulled('7');
		const card = cardOf(panels(), '7');
		expect(card).toContain('<dt>model-a</dt>');
		expect(card).toContain('Models were not recorded for 1 Session, $3.00.');
	});

	it('shows the dollars alone for a build with no ledger line', () => {
		pulled('7');
		const page = panels();
		expect(cardOf(page, '7')).not.toContain('<details class="cost"');
		expect(rowOf(page, '7')).toContain('<td class="cost">$0.00</td>');
	});

	it('opens the cost of the build in flight in Building now and in its row', () => {
		line('272', 'build', 'a', 1.18, true);
		status().doing({
			kind: 'building',
			feature: '272',
			title: 'Custom views',
			ticket: '2',
			step: 'build',
			round: 1,
			rounds: 3,
			session: null,
			startedAt: at.toISOString()
		});
		const page = panels();
		const panel = page.split('<aside class="detail"')[1]?.split('</aside>')[0] ?? '';
		expect(panel).toContain('<details class="cost" data-key="now:272:');
		expect(panel).toContain('>Cost by part of the build and by model</summary>');
		expect(panel).toContain('<dt>Tickets</dt><dd>$1.18 <small>1 Session</small></dd>');
		expect(panel).toContain('<dt>model-a</dt>');
		expect(rowOf(page, '272')).toContain('data-key="row:272:');
	});

	it('works by keyboard and at phone width: a fold kept open across a live swap, focus on its summary, 44px on touch', async () => {
		await open();
		const page = (await get('/')).text;
		expect(styleOf(page)).toMatch(
			/@media \(pointer: coarse\) \{[^}]*\.cost summary[^}]*min-height: 44px/
		);
		// at phone width a stage or model stacks its dollars under its name
		expect(styleOf(page)).toContain('\t.split dl div { grid-template-columns: 1fr; }');
		const script = page.split('<script>')[2]?.split('</script>')[0] ?? '';
		const summary = { dataset: { fold: 'card:7:x' }, focus: vi.fn(), getAttribute: () => null };
		const opened = { dataset: { key: 'card:7:x' }, open: true, closest: () => null };
		const fresh = { dataset: { key: 'card:7:x' }, open: false };
		const other = { dataset: { key: 'row:7:x' }, open: false };
		let swapped = false;
		const element = {
			dataset: {},
			textContent: '',
			set innerHTML(_: string) {
				swapped = true;
			}
		};
		let message: ((e: { data: string }) => void) | undefined;
		runInStandIn(script, {
			matchMedia: noMedia,
			requestAnimationFrame: (f: () => void) => f(),
			document: {
				activeElement: summary,
				getElementById: () => element,
				querySelectorAll: (sel: string) => {
					if (sel === 'details[open][data-key]') return swapped ? [] : [opened];
					if (sel === 'details[data-key]') return swapped ? [fresh, other] : [opened];
					if (sel === '[data-fold]') return [summary];
					return [];
				}
			},
			localStorage: { getItem: () => null, setItem: () => {} },
			Idiomorph,
			EventSource: function EventSource() {
				return {
					set onmessage(f: (e: { data: string }) => void) {
						message = f;
					}
				};
			},
			setInterval: () => 0
		});
		message?.({ data: JSON.stringify('') });
		expect(fresh.open).toBe(true);
		expect(other.open).toBe(false);
		expect(summary.focus).toHaveBeenCalledOnce();
	});
});

describe('nightjar ui Steps bar', () => {
	const line = (
		feature: string,
		step: 'build' | 'fix' | 'review' | 'reviewRound',
		session: string,
		outcome: string,
		failure?: 'passing' | 'lasting',
		axis?: 'standards' | 'spec'
	) =>
		record(ledgerFile(), {
			at: at.toISOString(),
			repo: 'o/r',
			feature,
			ticket: step === 'build' || step === 'fix' ? '2' : null,
			branch: 'b',
			step,
			session,
			costUsd: 1,
			outcome,
			...(failure === undefined ? {} : { failure }),
			...(axis === undefined ? {} : { axis })
		});
	const panels = () => renderPanels(root, readFactory(root, { alive: () => true, now: () => at }));
	const boardOf = (page: string) => atTable(page)[0] ?? '';
	const tableOf = (page: string) => atTable(page)[1] ?? '';
	const boardCardOf = (page: string, id: string) =>
		boardOf(page)
			.split('<article')
			.slice(1)
			.find((a) => a.includes(`#${id}`)) ?? '';
	// a Pull request row leaves its Steps bar to the drawer, so a finished build's bar is read there
	const cardOf = (page: string, id: string) => {
		const card = boardCardOf(page, id);
		return card.startsWith(' class="entry pull')
			? (page.split(`<div data-drawer="${id}">`)[1]?.split('<div data-drawer=')[0] ?? '')
			: card;
	};
	const rowOf = (page: string, id: string) =>
		tableOf(page)
			.split('<tr ')
			.find((r) => r.includes(`data-id="${id}"`)) ?? '';
	const segment = (state: string, text: string) =>
		`<li class="seg ${state}" title="${text}"><span class="sr">${text}</span></li>`;
	// on the card of a build in flight, a segment with its stage named under it
	const named = (state: string, text: string) =>
		`<li class="${state}" title="${text}"><i class="seg ${state}"></i><span class="segname" aria-hidden="true">${text.split(':')[0] ?? ''}${state === 'running' ? '<span class="segnow" aria-hidden="true">now</span>' : ''}</span><span class="sr">${text}</span></li>`;
	const pulled = (id: string) =>
		status().happened({ kind: 'pull', feature: id, url: `https://x.test/${id}` });

	it('shows a hard build in its drawer and its row: a segment per stage, in order, each named in words and a tooltip', () => {
		line('7', 'build', 'a', 'failed: overloaded', 'passing');
		line('7', 'build', 'b', 'built');
		line('7', 'fix', 'b', 'round 1');
		line('7', 'review', 'r1', 'changes');
		line('7', 'reviewRound', 'rr', 'fixed');
		line('7', 'review', 'r2', 'approve');
		pulled('7');
		const page = panels();
		const bar = [
			'<ol class="stepsbar" aria-label="Steps bar of this build">',
			segment('retried', 'Tickets: passed after a retry or a round, 3 Sessions, $3.00'),
			segment('notNeeded', 'Steps: not needed, no Session'),
			segment('retried', 'Review: passed after a retry or a round, 2 Sessions, $2.00'),
			segment('passed', 'Review rounds: passed, 1 Session, $1.00'),
			segment('notNeeded', 'Pull checks: not needed, no Session'),
			segment('notNeeded', 'Feedback: not needed, no Session'),
			'</ol>'
		].join('');
		expect(boardCardOf(page, '7')).not.toContain('stepsbar');
		expect(cardOf(page, '7')).toContain(bar);
		expect(rowOf(page, '7')).toMatch(/<td class="progress">.*<ol class="stepsbar"/);
		expect(rowOf(page, '7')).toContain(bar);
	});

	it('draws a Review of two axes as one Review: passed first time when both approved, with its Sessions and cost', () => {
		line('7', 'build', 'a', 'built');
		line('7', 'review', 'st', 'approve', undefined, 'standards');
		line('7', 'review', 'sp', 'approve', undefined, 'spec');
		pulled('7');
		expect(cardOf(panels(), '7')).toContain(
			segment('passed', 'Review: passed, 1 Review in 2 Sessions, $2.00')
		);
	});

	it('draws a Review of two axes as not passed while an axis asks for changes, and as passed after a round once both approve', () => {
		line('7', 'build', 'a', 'built');
		line('7', 'review', 'st1', 'changes', undefined, 'standards');
		line('7', 'review', 'sp1', 'approve', undefined, 'spec');
		line('7', 'reviewRound', 'rr', 'fixed');
		pulled('7');
		expect(cardOf(panels(), '7')).toContain(
			segment('failed', 'Review: failed, 1 Review in 2 Sessions, $2.00')
		);
		line('7', 'review', 'st2', 'approve', undefined, 'standards');
		line('7', 'review', 'sp2', 'approve', undefined, 'spec');
		expect(cardOf(panels(), '7')).toContain(
			segment('retried', 'Review: passed after a retry or a round, 2 Reviews in 4 Sessions, $4.00')
		);
	});

	it('shows a clean build passed first time, and a failed one failed where it failed and not reached after', () => {
		line('7', 'build', 'a', 'built');
		line('7', 'review', 'r', 'approve');
		pulled('7');
		line('8', 'build', 'c', 'failed: the check stayed red', 'lasting');
		status().happened({ kind: 'failed', feature: '8', why: 'check red' });
		const page = panels();
		expect(cardOf(page, '7')).toContain(segment('passed', 'Tickets: passed, 1 Session, $1.00'));
		expect(cardOf(page, '7')).toContain(segment('passed', 'Review: passed, 1 Session, $1.00'));
		expect(cardOf(page, '8')).toContain(segment('failed', 'Tickets: failed, 1 Session, $1.00'));
		expect(cardOf(page, '8')).toContain(segment('notReached', 'Review: not reached, no Session'));
	});

	it('marks the stage running now on the build in flight, and moves it as the build goes on', () => {
		const doing = (step: 'build' | 'review') =>
			status().doing({
				kind: 'building',
				feature: '272',
				title: 'Custom views',
				ticket: step === 'build' ? '2' : null,
				step,
				round: null,
				rounds: null,
				session: null,
				startedAt: at.toISOString()
			});
		doing('build');
		let page = panels();
		expect(cardOf(page, '272')).toContain(named('running', 'Tickets: running, no Session'));
		expect(rowOf(page, '272')).toContain(segment('running', 'Tickets: running, no Session'));

		line('272', 'build', 'a', 'built');
		doing('review');
		page = panels();
		expect(cardOf(page, '272')).toContain(named('passed', 'Tickets: passed, 1 Session, $1.00'));
		expect(cardOf(page, '272')).toContain(named('running', 'Review: running, no Session'));
		expect(cardOf(page, '272')).toContain(
			named('notReached', 'Review rounds: not reached, no Session')
		);
	});

	it('names every stage under its segment on the card of a build in flight, the running one said to be now; the Table and a finished build keep the bar alone', () => {
		line('272', 'build', 'a', 'built');
		line('7', 'build', 'b', 'built');
		pulled('7');
		status().doing({
			kind: 'building',
			feature: '272',
			title: 'Custom views',
			ticket: null,
			step: 'review',
			round: null,
			rounds: null,
			session: null,
			startedAt: at.toISOString()
		});
		const page = panels();
		expect(cardOf(page, '272')).toContain('<ol class="stepsbar named"');
		expect(cardOf(page, '272')).toContain(named('running', 'Review: running, no Session'));
		expect(cardOf(page, '272')).toContain(named('passed', 'Tickets: passed, 1 Session, $1.00'));
		expect(rowOf(page, '272')).not.toContain('segname');
		// and names the stage in flight after the bar, where the Board's narrow row hides the names under it
		expect(cardOf(page, '272')).toContain(
			'</ol><span class="steprun" aria-hidden="true">Review now</span>'
		);
		// the Table's row names it in its Progress words, as the eggs count the Tickets
		expect(rowOf(page, '272')).toContain('<span class="steprun">Review now</span></p>');
		expect(rowOf(page, '7')).not.toContain('steprun');
		// a finished build names none
		expect(cardOf(page, '7')).toContain('<ol class="stepsbar"');
		expect(cardOf(page, '7')).not.toContain('segname');
	});

	it("names the Feature's Workflow and its Steps at their points under the bar, each marked as its Logbook says it ended, the running one said to be now", () => {
		const workflow = {
			name: 'design',
			steps: [
				{ name: 'lint', point: 'afterEachTicket' as const },
				{ name: 'critique', point: 'afterAllTickets' as const },
				{ name: 'polish', point: 'afterAllTickets' as const }
			]
		};
		const verdict = (step: string, v: 'done' | 'unmet' | 'undone', ticket?: string) =>
			fileLogbook(root).write({
				at: at.toISOString(),
				feature: '272',
				kind: 'stepVerdict',
				workflow: 'design',
				step,
				verdict: v,
				left: [],
				...(ticket === undefined ? {} : { ticket })
			});
		const doing = (step: 'build' | 'step', stepName?: string) =>
			status().doing({
				kind: 'building',
				feature: '272',
				title: 'Custom views',
				ticket: step === 'step' && stepName !== 'lint' ? null : '2',
				step,
				...(stepName === undefined ? {} : { stepName }),
				round: 1,
				rounds: 1,
				session: null,
				startedAt: at.toISOString(),
				workflow,
				tickets: [
					{ id: '1', title: 'Models', state: 'built' },
					{ id: '2', title: 'Views list', state: 'building' }
				]
			});
		const item = (state: string, name: string, said: string) =>
			`<li class="wf-${state}" title="${name}: ${said}">`;
		doing('build');
		let card = cardOf(panels(), '272');
		expect(card).toContain('<dl class="wfsteps"><dt>Workflow</dt><dd>design</dd>');
		expect(card).toContain(
			'<dt>After each Ticket</dt><dd><ul>' + item('neutral', 'lint', 'not run yet')
		);
		expect(card).toContain(
			'<dt>After all Tickets</dt><dd><ul>' + item('neutral', 'critique', 'not run yet')
		);
		// a Step after each Ticket counts the Tickets it is done on, from the Logbook
		verdict('lint', 'done', '1');
		card = cardOf(panels(), '272');
		expect(card).toContain(item('done', 'lint', 'done on 1 of 2 Tickets'));
		expect(card).toContain('<small aria-hidden="true">1 of 2</small>');
		// its round on the next Ticket runs now
		doing('step', 'lint');
		card = cardOf(panels(), '272');
		expect(card).toContain(item('live', 'lint', 'running now, done on 1 of 2 Tickets'));
		expect(card).toContain('<span class="segnow" aria-hidden="true">now</span>');
		// the card says which Step runs on its Ticket, by name, and no round of a one-round Step
		expect(card).toContain('<p class="ticket-now">Now: Step lint</p>');
		// a Step after all Tickets: done, then one that ended not done
		verdict('lint', 'done', '2');
		verdict('critique', 'done');
		verdict('polish', 'unmet');
		doing('step', 'polish');
		card = cardOf(panels(), '272');
		expect(card).toContain(item('done', 'lint', 'done on 2 of 2 Tickets'));
		expect(card).toContain(item('done', 'critique', 'done'));
		expect(card).toContain(item('live', 'polish', 'running now'));
		doing('build');
		expect(cardOf(panels(), '272')).toContain(item('failed', 'polish', 'its condition unmet'));
		// the Table's row names each Step by its mark on its one line, and says how each stands in its tooltip
		const row = rowOf(panels(), '272');
		expect(row).toContain('<span class="wfrow wf-done"><svg class="wf-mark"');
		expect(row).toContain('critique<span class="sr">: done</span></span>');
		expect(row).toContain('polish<span class="sr">: its condition unmet</span>');
		expect(row).toContain(
			'Workflow design: lint done on 2 of 2 Tickets, critique done, polish its condition unmet'
		);
		// the Logbook page's Details tab lists them too, under the Workflow it names
		const page = logbookPage(
			readLogbook(root, '272'),
			readFactory(root, { alive: () => true, now: () => at })
		);
		expect(page).toContain('<h3>Steps</h3><ol class="steps wflist">');
		expect(page).toContain('polish <small>after all Tickets · its condition unmet</small>');
		// the drawer's Building now names its Tickets and lists the Workflow's Steps, each with when it runs and how it stands
		const drawer = panels();
		expect(drawer).toContain('<p class="dlist">Tickets</p>');
		expect(drawer).toContain('<p class="dlist">Workflow design</p><ol class="steps wflist">');
		expect(drawer).toContain('lint <small>after each Ticket · done on 2 of 2 Tickets</small>');
		expect(drawer).toContain('polish <small>after all Tickets · its condition unmet</small>');
		// a Feature with no Workflow names none
		status().doing({
			kind: 'building',
			feature: '272',
			title: 'Custom views',
			ticket: null,
			step: 'review',
			round: null,
			rounds: null,
			session: null,
			startedAt: at.toISOString()
		});
		expect(cardOf(panels(), '272')).not.toContain('wfsteps');
		expect(panels()).not.toContain('wflist');
	});

	it("lists a finished build's Workflow Steps on its Logbook page as they stood when it ended, from the Steps its start recorded or, before builds recorded them, from its verdicts", () => {
		const write = (entry: Decision & Place) =>
			fileLogbook(root).write({ at: at.toISOString(), feature: '31', ...entry });
		const started = (steps?: { name: string; point: 'afterEachTicket' | 'afterAllTickets' }[]) =>
			write({
				kind: 'buildStarted',
				by: 'go',
				branch: 'factory/31-a',
				workflow: 'design',
				...(steps === undefined ? {} : { steps })
			});
		const verdict = (step: string, v: 'done' | 'unmet', ticket?: string) =>
			write({
				kind: 'stepVerdict',
				workflow: 'design',
				step,
				verdict: v,
				left: [],
				...(ticket === undefined ? {} : { ticket })
			});
		const page = () =>
			logbookPage(readLogbook(root, '31'), readFactory(root, { alive: () => true, now: () => at }));
		started();
		write({ kind: 'ticketBuilt', commit: 'abc1234', ticket: '1' });
		verdict('lint', 'done', '1');
		write({ kind: 'ticketBuilt', commit: 'def5678', ticket: '2' });
		verdict('critique', 'unmet');
		// an entry from before builds named their Steps: the Steps its verdicts name
		let book = page();
		expect(book).toContain('<h3>Steps</h3><ol class="steps wflist">');
		expect(book).toContain('lint <small>after each Ticket · done on 1 of 2 Tickets</small>');
		expect(book).toContain('critique <small>after all Tickets · its condition unmet</small>');
		expect(book).not.toContain('polish');
		// a build that named its Steps lists every one, a Step it never ran said not to have run
		started([
			{ name: 'lint', point: 'afterEachTicket' },
			{ name: 'critique', point: 'afterAllTickets' },
			{ name: 'polish', point: 'afterAllTickets' }
		]);
		book = page();
		expect(book).toContain('lint <small>after each Ticket · done on 1 of 2 Tickets</small>');
		expect(book).toContain('polish <small>after all Tickets · not run</small>');
		expect(book).not.toContain('running now');
		// a build with no Workflow lists no Steps
		write({ kind: 'buildStarted', by: 'go', branch: 'factory/31-a', workflow: null });
		expect(page()).not.toContain('<h3>Steps</h3>');
	});

	it('shows the Preflight first on the build it ran in, naming its answer and cost, or that it gave none and the build went on', () => {
		const preflight = (feature: string, outcome: string, extra: { failure?: 'budget' } = {}) =>
			record(ledgerFile(), {
				at: at.toISOString(),
				repo: 'o/r',
				feature,
				ticket: null,
				branch: 'b',
				step: 'preflight',
				session: `p-${feature}`,
				costUsd: 0.4,
				outcome,
				...extra
			});
		// 7: buildable, in a line from before the ledger kept `answer`; 8: no answer, as its Session ran over its cap
		preflight('7', 'buildable');
		line('7', 'build', 'a', 'built');
		pulled('7');
		preflight('8', 'failed: it reached its budget', { failure: 'budget' });
		line('8', 'build', 'b', 'built');
		pulled('8');
		const page = panels();
		const first = (card: string) => /<ol class="stepsbar"[^>]*>(<li.*?<\/li>)/.exec(card)?.[1];
		expect(first(cardOf(page, '7'))).toBe(
			segment('passed', 'Preflight: passed, answered buildable, 1 Session, $0.40')
		);
		expect(first(rowOf(page, '7'))).toBe(
			segment('passed', 'Preflight: passed, answered buildable, 1 Session, $0.40')
		);
		expect(first(cardOf(page, '8'))).toBe(
			segment('failed', 'Preflight: failed, gave no answer, the build went on, 1 Session, $0.40')
		);
		// the Tickets after it passed all the same
		expect(cardOf(page, '8')).toContain(segment('passed', 'Tickets: passed, 1 Session, $1.00'));
		// a build the Preflight did not run in has no such segment
		line('9', 'build', 'c', 'built');
		pulled('9');
		expect(cardOf(panels(), '9')).not.toContain('Preflight');
	});

	it('marks the Preflight running while it runs, first on the bar and with no answer yet', () => {
		status().doing({
			kind: 'building',
			feature: '272',
			title: 'Custom views',
			ticket: null,
			step: 'preflight',
			round: null,
			rounds: null,
			session: null,
			startedAt: at.toISOString()
		});
		const page = panels();
		expect(cardOf(page, '272')).toContain(named('running', 'Preflight: running, no Session'));
		expect(cardOf(page, '272')).toContain(named('notReached', 'Tickets: not reached, no Session'));
	});

	it('shows no Steps bar for a Feature with no Session in its build', () => {
		pulled('7');
		const page = panels();
		expect(cardOf(page, '7')).not.toContain('stepsbar');
		expect(rowOf(page, '7')).not.toContain('stepsbar');
	});

	it('explains the Steps bar nowhere on the Table or the Board, as How this works does', () => {
		line('7', 'build', 'a', 'built');
		pulled('7');
		const page = panels();
		expect(tableOf(page)).toMatch(
			/^<button type="button" class="act ffold" data-ffold[^>]*>Filters <span data-fon>none on<\/span><\/button><div class="filters"/
		);
		expect(page).not.toContain('stepslegend');
		const article = readFileSync('docs/articles/ui.md', 'utf8');
		for (const word of [
			'passed',
			'passed after a retry or a round',
			'failed',
			'running',
			'stopped the build',
			'not reached',
			'not needed'
		])
			expect(article).toContain(`**${word}**`);
	});

	it.each(['Board', 'Logbook page', 'Session page'])(
		'draws each state from tokens, each with its own shape as well as its hue (%s)',
		async (on) => {
			let style: string;
			if (on === 'Logbook page') {
				const view = readFactory(root, { alive: () => true });
				style = styleOf(logbookPage(readLogbook(root, '7'), view));
			} else if (on === 'Session page') {
				style = styleOf(sessionPage({ id: 's', runs: [], lines: [], transcript: [] }));
			} else {
				await open();
				style = styleOf((await get('/')).text);
			}
			const rules = [
				'passed',
				'retried',
				'failed',
				'running',
				'stopped',
				'notReached',
				'notNeeded'
			].map((s) => style.split('\n').find((l) => l.startsWith(`.seg.${s} {`)) ?? '');
			for (const r of rules) {
				expect(r).toMatch(/var\(--/);
				expect(r).not.toMatch(/#[0-9a-f]{3,8}\b|rgba\(/i);
			}
			// the form differs, not the colour alone: solid, hatched, broken, half-filled, a bar in a frame, dashed, a thin line
			const forms = rules.map((r) => r.replace(/var\(--[a-z0-9-]+\)/g, 'C'));
			expect(new Set(forms).size).toBe(rules.length);
			expect(rules[1]).toContain('repeating-linear-gradient');
			expect(rules[5]).toContain('dashed');
			// a stopped build is no failure: its own hue as well as its own shape
			expect(rules[4]).toContain('var(--ask)');
		}
	);
});

describe('a pull request’s facts on every view', () => {
	// Feature 7's draft on a fake Code host, with a conflict, opened in its Logbook and then handed back, read once as the page reads it
	const drafted = async (conflict: 'yes' | 'no' = 'yes') => {
		const host = new FakeCodeHost();
		const pull = await host.createDraft({
			title: 'Seven',
			head: 'factory/7',
			base: 'main',
			body: `Nightjar built #7.\n\n${featureMarker('7')}`
		});
		host.setConflict(pull, conflict);
		const minute = (m: number) => new Date(at.getTime() - m * 60_000).toISOString();
		const write = (m: number, entry: Decision & Place) =>
			fileLogbook(root).write({ at: minute(m), feature: '7', ...entry });
		write(30, {
			kind: 'buildStarted',
			by: 'go',
			branch: 'factory/7',
			base: 'main',
			workflow: null
		});
		write(20, { kind: 'pullOpened', url: pull.url, created: true });
		write(10, { kind: 'handed', to: 'human', why: 'the conflict needs a person' });
		const watch = watchPulls({
			root,
			codeHost: () => Promise.resolve(host),
			onLists: () => new Set(['7']),
			changed: () => {},
			every: () => () => {},
			now: () => at
		});
		await watch.looking();
		watch.stop();
		return pullsView(root, watch.known(), at);
	};

	it('draws a conflict with the one chip on the Table and on the Fleet line, as the Board and the Overview do', async () => {
		const code = await drafted();
		const page = renderPanels(
			root,
			readFactory(root, { alive: () => true, now: () => at }),
			NO_LINKS,
			undefined,
			false,
			undefined,
			code
		);
		const mark = /<span class="pf cf">(<svg class="fm"[^]*?<\/svg>)/;
		const table = page.split('<div class="table">')[1] ?? '';
		const head = table.split('data-group="pull"')[1]?.split('</tr>')[0] ?? '';
		const row = table.split('<tr data-state="pull"')[1]?.split('</tr>')[0] ?? '';
		const fleet = page.split('<tr class="fline" ')[1]?.split('</tr>')[0] ?? '';
		// the Table's Pull request head counts it by the chip's mark; its row, the person's move, names the conflict as its Cause
		const onTable = mark.exec(head)?.[1];
		expect(onTable).toBeDefined();
		expect(mark.exec(fleet)?.[1]).toBe(onTable);
		expect(row).toContain('<b class="causelabel">Merge conflict</b>');
	});

	it('keeps what a waiting Ticket asks when the merge conflict beside it is gone', async () => {
		const drawn = async (conflict: 'yes' | 'no') => {
			const code = await drafted(conflict);
			const note = {
				feature: '7',
				ticket: null,
				why: 'its pull request conflicts with its base',
				cause: 'conflict' as const,
				at: at.toISOString()
			};
			return renderPanels(
				root,
				readFactory(root, { alive: () => true, now: () => at }),
				NO_LINKS,
				{
					last: {
						queue: [],
						waiting: [
							{ kind: 'feature', id: '7', title: 'Seven', why: 'needs info', note },
							{ kind: 'ticket', id: '8', title: 'Facets', why: 'needs info', feature: '7' }
						],
						trackerCannotList: false,
						shelf: { features: [], total: 0 },
						person: 'ann',
						at: at.toISOString()
					},
					fault: null
				},
				false,
				undefined,
				code
			);
		};
		expect(await drawn('yes')).toContain('<b class="causelabel">Merge conflict</b>');
		const gone = await drawn('no');
		expect(gone).not.toContain('<b class="causelabel">Merge conflict</b>');
		expect(gone).toContain('Facets');
	});

	// a Fleet line's Standing cell, by its Feature
	const standingCell = (page: string, feature: string) =>
		/<td class="col-state">[^]*?<\/td>/.exec(
			page
				.split('<tr class="fline" ')
				.slice(1)
				.find((line) => line.includes(`data-feature="${feature}"`))
				?.split('</tr>')[0] ?? ''
		)?.[0] ?? '';

	it('says on the Fleet line why the Feature stands in Pull request, by the rule the Board reads', async () => {
		const code = await drafted();
		const view = readFactory(root, { alive: () => true, now: () => at });
		const page = renderPanels(root, view, NO_LINKS, undefined, false, undefined, code);
		// with no Tracker read the page does not know its Signal, so its open draft places it
		expect(standingCell(page, '7')).toMatch(
			/^<td class="col-state"><span class="sword">(?:Pull request|<a class="ext"[^>]*>Pull request<span class="sr"> \(opens in a new tab\)<\/span><\/a>)<\/span>(?: <span class="pfs">[^]*?<\/span>)? <small class="sreason">· its draft is open and nothing waits on it<\/small>/
		);
	});

	it('names on the Fleet line the Signal the Tracker lists a waiting Feature with, and says a Feature its whole lists hold nowhere is not on the Board', async () => {
		const code = await drafted();
		const minute = (m: number) => new Date(at.getTime() - m * 60_000).toISOString();
		fileLogbook(root).write({
			at: minute(30),
			feature: '8',
			kind: 'buildStarted',
			by: 'go',
			branch: 'factory/8',
			base: 'main',
			workflow: null
		});
		fileLogbook(root).write({
			at: minute(20),
			feature: '8',
			kind: 'fault',
			place: 'while building',
			why: 'no',
			passing: false
		});
		const tracker: TrackerLists = {
			last: {
				queue: [],
				waiting: [{ kind: 'feature', id: '7', title: 'Seven', why: 'needs a person' }],
				trackerCannotList: false,
				shelf: { features: [], total: 0 },
				person: 'ann',
				at: at.toISOString()
			},
			fault: null
		};
		const view = readFactory(root, { alive: () => true, now: () => at });
		const page = renderPanels(root, view, NO_LINKS, tracker, false, undefined, code);
		expect(standingCell(page, '7')).toMatch(
			/<span class="sword">(?:Pull request|<a class="ext"[^>]*>Pull request<span class="sr"> \(opens in a new tab\)<\/span><\/a>)<\/span>(?: <span class="pfs">[^]*?<\/span>)? <small class="sreason">· it carries needs a person and its pull request is open<\/small>/
		);
		expect(standingCell(page, '8')).toBe(
			'<td class="col-state"><span class="sword">Not on the Board</span> <small class="sreason">· the Tracker does not list it</small></td>'
		);
	});
});

describe('a pull request’s facts on a Queue card', () => {
	const url = 'https://code.example/pull/100';
	const minute = (m: number) => new Date(at.getTime() - m * 60_000).toISOString();
	// Feature 7 has the Go and a draft the Tracker shows one Ticket built on
	const queue = (withPull = true): TrackerLists => ({
		last: {
			queue: [
				{
					id: '7',
					title: 'Seven',
					...(withPull ? { pull: { id: 100, url, built: ['3'] } } : {})
				}
			],
			waiting: [],
			trackerCannotList: false,
			shelf: { features: [], total: 0 },
			person: 'ann',
			at: at.toISOString()
		},
		fault: null
	});
	const code = (open: NonNullable<PullsView['cache']>['open']): PullsView => ({
		known: { reader: 'full', fault: null },
		now: at,
		cache: { readAt: at.toISOString(), open, unsettled: [], settled: {} }
	});
	const page = (tracker: TrackerLists, view?: PullsView) =>
		renderPanels(
			root,
			readFactory(root, { alive: () => true, now: () => at }),
			NO_LINKS,
			tracker,
			false,
			undefined,
			view
		);
	const mat = (html: string, state: string) =>
		(html.split('<div class="table">')[0] ?? '')
			.split(`<section class="mat" data-state="${state}"`)[1]
			?.split('<section')[0] ?? '';
	const tableRow = (html: string) =>
		html.split('<div class="table">')[1]?.split('<tr data-state="queue"')[1]?.split('</tr>')[0] ??
		'';
	const opened = (m: number) =>
		fileLogbook(root).write({
			at: minute(m),
			feature: '7',
			kind: 'pullOpened',
			url,
			created: true
		});

	it('says draft and conflict beside its pull request line, on the Board and in the Table’s Outcome cell', () => {
		const html = page(
			queue(),
			code([{ url, id: 100, feature: '7', mine: true, draft: true, conflict: true }])
		);
		const card = mat(html, 'queue');
		expect(card).toContain('1 Ticket built on <a class="ext"');
		expect(card).toMatch(
			/<p class="meta facts"><span class="pf cf">[^]*?<\/svg>conflict<\/span> <span class="kind"><i class="prk draft"><\/i>draft<\/span><\/p>/
		);
		expect(card.indexOf('built on')).toBeLessThan(card.indexOf('conflict'));
		const row = tableRow(html);
		expect(row).toContain(
			'conflict</span> <span class="kind"><i class="prk draft"></i>draft</span>'
		);
		expect(row).toContain('data-outcome="conflict, draft"');
	});

	it('says published, red Pull checks and a request for changes as a Pull request card does', () => {
		const html = page(
			queue(),
			code([{ url, id: 100, feature: '7', mine: true, draft: false, checks: 'red', changes: true }])
		);
		const card = mat(html, 'queue');
		expect(card).toContain('Pull checks red</span>');
		expect(card).toContain('changes requested</span>');
		expect(card).toContain('<i class="prk published"></i>published');
	});

	it('says its state is not read yet when the page knows its pull request only from a Logbook', () => {
		opened(10);
		const html = page(queue(), undefined);
		expect(mat(html, 'queue')).toContain('its state is not read yet');
		expect(tableRow(html)).toContain('data-outcome="its state is not read yet"');
	});

	it('shows no pull request line for a card with no pull request, as before', () => {
		const html = page(queue(false), code([]));
		const card = mat(html, 'queue');
		expect(card).toContain('Seven');
		expect(card).not.toContain('built on');
		expect(card).not.toContain('class="meta facts"');
		expect(card).not.toContain('not read yet');
		expect(tableRow(html)).toContain('data-outcome=""');
	});
});

describe('the Last Build line of a Feature’s card', () => {
	// Feature 7 waits on the person after its one Build was Handed back; Feature 1 is on the Shelf with no Build
	const tracker: TrackerLists = {
		last: {
			queue: [],
			waiting: [{ kind: 'feature', id: '7', title: 'Seven', why: 'needs a person' }],
			trackerCannotList: false,
			shelf: {
				features: [
					{ id: '1', title: 'Export views', body: '', hasTickets: true, updated: at.toISOString() }
				],
				total: 1
			},
			person: 'ann',
			at: at.toISOString()
		},
		fault: null
	};
	const minute = (m: number) => new Date(at.getTime() - m * 60_000).toISOString();
	const handedBack = () => {
		const write = (m: number, entry: Decision & Place) =>
			fileLogbook(root).write({ at: minute(m), feature: '7', ...entry });
		write(30, {
			kind: 'buildStarted',
			by: 'go',
			branch: 'factory/7',
			base: 'main',
			workflow: null
		});
		write(10, { kind: 'handed', to: 'human', why: 'the check stayed red' });
	};
	const page = () =>
		renderPanels(root, readFactory(root, { alive: () => true, now: () => at }), NO_LINKS, tracker);
	const board = (html: string) => html.split('<div class="table">')[0] ?? '';
	const mat = (html: string, state: string) =>
		board(html).split(`<section class="mat" data-state="${state}"`)[1]?.split('<section')[0] ?? '';

	it('says "Last Build", its mark and its word on a Board card, one link to that Build in its Logbook', () => {
		handedBack();
		expect(mat(page(), 'waiting')).toContain(
			'<p class="meta lastbuild">Last Build <a class="lb" href="/features/7?from=board#build-1" title="Open the Logbook at the 1st Build"><i class="bmark" data-bstate="handedBack" aria-hidden="true"></i>Handed back</a></p>'
		);
	});

	it('shows no Last Build line on the card of a Feature with no Build', () => {
		handedBack();
		const html = page();
		expect(mat(html, 'shelf')).toContain('Export views');
		expect(mat(html, 'shelf')).not.toContain('Last Build');
		expect(mat(html, 'shelf')).not.toContain('lastbuild');
	});

	it('says it on the Table row after the title, and on the Overview’s row, each linking from its own view', () => {
		handedBack();
		const html = page();
		const row = html.split('<tr data-state="waiting"')[1]?.split('</tr>')[0] ?? '';
		expect(row).toContain(
			'<span class="lastbuild"><span class="sr">Last Build: </span><a class="lb" href="/features/7?from=table#build-1" title="Open the Logbook at the 1st Build"><i class="bmark" data-bstate="handedBack" aria-hidden="true"></i>Handed back</a></span>'
		);
		const overview = html.split('<section id="waiting"')[1]?.split('</section>')[0] ?? '';
		expect(overview).toContain('href="/features/7?from=overview#build-1"');
		expect(overview).toContain('Handed back</a></span>');
		expect(html.split('<section id="shelf"')[1]?.split('</section>')[0]).not.toContain('lastbuild');
	});

	it('says it on the Overview’s Building section, after the busy Slot’s Feature', () => {
		fileLogbook(root).write({
			at: minute(5),
			feature: '9',
			kind: 'buildStarted',
			by: 'go',
			branch: 'factory/9',
			base: 'main',
			workflow: null
		});
		status().doing({
			kind: 'building',
			feature: '9',
			title: 'Nine',
			ticket: '1',
			step: 'build',
			round: 1,
			rounds: 3,
			session: 'nine',
			startedAt: minute(5),
			tickets: [{ id: '1', title: 'Only', state: 'building' }]
		});
		const current = page().split('<section id="current">')[1]?.split('</section>')[0] ?? '';
		expect(current).toContain('Nine');
		expect(current).toContain(
			'<span class="lastbuild"><span class="sr">Last Build: </span><a class="lb" href="/features/9?from=overview#build-1" title="Open the Logbook at the 1st Build"><i class="bmark" data-bstate="building" aria-hidden="true"></i>Building</a></span>'
		);
	});
});

describe('the Fleet and a Feature the Tracker shows closed', () => {
	const failed = (feature: string, folder = root) => {
		fileLogbook(folder).write({
			kind: 'buildStarted',
			by: 'go',
			branch: 'b',
			base: 'main',
			workflow: null,
			feature,
			at: new Date(at.getTime() - 120_000).toISOString()
		});
		fileLogbook(folder).write({
			kind: 'fault',
			place: 'while building',
			why: 'no',
			passing: false,
			feature,
			at: new Date(at.getTime() - 60_000).toISOString()
		});
	};
	const lists = (
		closed: ReadonlyMap<string, boolean>,
		fault: TrackerLists['fault']
	): TrackerLists => ({
		last: {
			queue: [],
			waiting: [],
			trackerCannotList: false,
			shelf: { features: [], total: 0 },
			person: 'ann',
			at: at.toISOString(),
			closed
		},
		fault
	});
	const fleet = (tracker: TrackerLists) =>
		renderPanels(
			root,
			readFactory(root, { alive: () => true, now: () => at }),
			NO_LINKS,
			tracker
		).split('<div class="fleet">')[1] ?? '';

	it('lists a Failed Feature until the Tracker says it is closed, and keeps it where the last read failed', () => {
		failed('1');
		failed('2');
		const closed = new Map([
			['1', true],
			['2', false]
		]);
		const page = fleet(lists(closed, null));
		expect(page).not.toContain('data-feature="1"');
		expect(page).toContain('data-feature="2"');
		const stale = fleet(lists(closed, { at: at.toISOString(), why: 'gh is signed out' }));
		expect(stale).toContain('data-feature="1"');
		expect(stale).toContain('data-feature="2"');
	});

	it('drops a closed Feature of another repo too, as every repo shares the Home repo’s Tracker', () => {
		const other = mkdtempSync(join(tmpdir(), 'nightjar-ui-other-'));
		try {
			failed('3', other);
			failed('4', other);
			const closed = new Map([
				['3', true],
				['4', false]
			]);
			const draw = (tracker: TrackerLists) =>
				renderPanels(
					root,
					readFactory(root, { alive: () => true, now: () => at }),
					NO_LINKS,
					tracker,
					false,
					undefined,
					undefined,
					{
						repos: [
							{ name: 'o/app', root },
							{ name: 'o/other', root: other }
						],
						now: at,
						alive: () => true
					}
				).split('<div class="fleet">')[1] ?? '';
			const page = draw(lists(closed, null));
			expect(page).not.toContain('data-repo="o/other" data-feature="3"');
			expect(page).toContain('data-repo="o/other" data-feature="4"');
			const stale = draw(lists(closed, { at: at.toISOString(), why: 'gh is signed out' }));
			expect(stale).toContain('data-repo="o/other" data-feature="3"');
		} finally {
			rmSync(other, { recursive: true, force: true });
		}
	});
});

describe('the "Waits on Feature" line on the Board’s cards', () => {
	// the Shelf's #1, the Queue's #2 and #4 (which a build has claimed), and Waiting on you's #3, as the Tracker read them
	const lists = (blocking?: ReadonlyMap<string, readonly string[]>): TrackerLists => ({
		last: {
			queue: [
				{ id: '2', title: 'Share views' },
				{ id: '4', title: 'Print views' }
			],
			waiting: [{ kind: 'feature', id: '3', title: 'Audit log', why: 'needs info' }],
			trackerCannotList: false,
			shelf: {
				features: [
					{ id: '1', title: 'Export views', body: '', hasTickets: true, updated: at.toISOString() }
				],
				total: 1
			},
			person: 'ann',
			at: at.toISOString(),
			...(blocking === undefined ? {} : { blocking })
		},
		fault: null
	});
	const board = (html: string) => html.split('<div class="table">')[0] ?? '';
	const mat = (html: string, state: string) =>
		board(html).split(`<section class="mat" data-state="${state}"`)[1]?.split('<section')[0] ?? '';
	const panels = (tracker: TrackerLists) =>
		renderPanels(root, readFactory(root, { alive: () => true, now: () => at }), NO_LINKS, tracker);
	const BLOCKING = new Map([
		['1', ['10']],
		['2', ['10']],
		['3', ['10', '11']],
		['4', ['10']]
	]);

	it('names the Blocking Feature on a Shelf, a Queue and a Waiting on you card', () => {
		const html = panels(lists(BLOCKING));
		expect(mat(html, 'shelf')).toContain('<p class="meta waits">Waits on Feature #10</p>');
		expect(mat(html, 'queue')).toContain('<p class="meta waits">Waits on Feature #10</p>');
		expect(mat(html, 'queue')).toContain('Share views');
	});

	it('names two Blocking Features as "Waits on Features #10, #11"', () => {
		const waiting = mat(panels(lists(BLOCKING)), 'waiting');
		expect(waiting).toContain('Audit log');
		expect(waiting).toContain('<p class="meta waits">Waits on Features #10, #11</p>');
	});

	it('puts the line on no Building card', () => {
		status().doing({
			kind: 'building',
			feature: '4',
			title: 'Print views',
			ticket: '1',
			step: 'build',
			round: 1,
			rounds: 3,
			session: 's1',
			startedAt: at.toISOString(),
			tickets: [{ id: '1', title: 'Only', state: 'building' }]
		});
		const html = panels(lists(BLOCKING));
		expect(mat(html, 'building')).toContain('Print views');
		expect(mat(html, 'building')).not.toContain('Waits on');
		// the Queue's own card of #4 is the Building card now
		expect(mat(html, 'queue')).not.toContain('Print views');
	});

	it('draws no line where no Blocking Feature was read', () => {
		expect(board(panels(lists()))).not.toContain('Waits on');
		expect(board(panels(lists(new Map())))).not.toContain('Waits on');
	});
});

describe('nightjar ui Workflow template page', () => {
	let dir: string;
	beforeEach(() => {
		dir = mkdtempSync(join(tmpdir(), 'nightjar-ui-template-'));
		// placeholder repo names only: scripts/leak-check.ts rejects a real one
		writeFileSync(
			join(dir, 'factory.json'),
			JSON.stringify({
				tracker: { type: 'github', repo: 'o/app' },
				codeHost: { type: 'github', repo: 'o/app' },
				check: 'npm test',
				allowedCommands: ['npm test']
			})
		);
	});
	afterEach(() => {
		rmSync(dir, { recursive: true, force: true });
	});

	it('draws a shipped template in the page’s shell, with Workflows marked in the sidebar and its name in the title', async () => {
		const { status, page } = await templatePage(dir, 'security');
		expect(status).toBe(200);
		expect(page).toContain('<title>nightjar: security template</title>');
		expect(page).toContain('<li><a href="/workflows" aria-current="page">Workflows</a></li>');
		expect(page).toContain('<h1>security</h1> <span class="wf-pill">template</span>');
	});

	it('draws the Changelog in the page’s shell, with the Changelog marked in the sidebar, its title, its ? button and What’s new', () => {
		const page = changelogPage(NO_LINKS, undefined, '# Changelog\n\nWhat each release added.\n');
		expect(page).toContain('<title>nightjar: Changelog</title>');
		expect(page).toMatch(/<li><a href="\/changelog" data-running="[^"]+" aria-current="page">/);
		expect(page).toContain('<li><a href="/workflows">Workflows</a></li>');
		expect(page).toContain('popovertarget="how-changelog"');
		expect(page).toContain('There are no entries yet.');
		expect(page).toContain("'nightjar-seen-version'");
	});

	it('answers 404 with the way back to the templates for a name Nightjar ships no template by', async () => {
		const { status, page } = await templatePage(dir, 'no-such');
		expect(status).toBe(404);
		expect(page).toContain('<title>nightjar: No such template</title>');
		expect(page).toContain('<a class="open" href="/workflows#templates">See every template</a>');
		expect(page).toContain('<li><a href="/workflows" aria-current="page">Workflows</a></li>');
	});
});

// a pick posted from the page ticks its step in the Feature's Status note (docs/adr/0066)
describe('the Feature page’s write to the Status note', () => {
	it('ticks the Review step once the pick is posted', async () => {
		const book = fileLogbook(root);
		const when = at.toISOString();
		book.write({
			at: when,
			feature: '8',
			kind: 'buildStarted',
			by: 'go',
			branch: 'factory/8',
			base: 'main',
			workflow: null
		});
		book.write({
			at: when,
			feature: '8',
			kind: 'pullOpened',
			url: 'https://github.com/o/app/pull/31',
			created: true
		});
		const choices = [{ letter: 'A', label: 'Keep it', consequence: 'Same.', recommended: true }];
		const steps = [{ cause: 'review' as const, issues: [0] }, { cause: 'check' as const }];
		const open = [
			{
				axis: 'spec' as const,
				text: 'Pick.',
				path: 'README.md',
				fix: 'person' as const,
				question: 'comment:1'
			}
		];
		book.write({
			at: when,
			feature: '8',
			kind: 'handed',
			to: 'human',
			why: 'its Review left issues',
			steps,
			open
		});
		const mine = new FakeTracker('ann');
		mine.add({ id: '8', title: 'Feature 8' });
		await mine.statusNote(
			'8',
			statusNoteText({
				state: 'waiting',
				sentence: 'Its Review left 1 issue.',
				steps: noteStepsOf(steps, { feature: '8', pull: 'https://github.com/o/app/pull/31' }),
				tickets: [],
				pull: null,
				next: null,
				earlier: [],
				logbook: { feature: '8', session: null }
			})
		);
		ui = await startUi({
			root,
			port: 0,
			now: () => at,
			alive: () => alive,
			env: {},
			notes: () => Promise.resolve(mine),
			replies: () =>
				Promise.resolve({
					questions: () => Promise.resolve([{ id: 'comment:1', problem: 'Pick.', choices }]),
					answer: () => Promise.resolve(),
					comment: () => Promise.resolve()
				})
		});
		const answer = await fetch(
			`http://127.0.0.1:${String(ui.port)}/features/8/reply?question=comment%3A1`,
			{
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: '{"letter":"A"}'
			}
		);
		expect(answer.status).toBe(200);
		await vi.waitFor(() => expect((mine.note('8') ?? '').match(/[☐☑]/g)).toEqual(['☑', '☐']));
	});
});

// the picks one press of Send posts together, each its own request (src/browser/reply.ts): they check their questions against one read of the Code host
describe('the Feature page’s replies sent together', () => {
	it('reads the questions once for the picks posted at the same time', async () => {
		const book = fileLogbook(root);
		const when = at.toISOString();
		book.write({
			at: when,
			feature: '8',
			kind: 'buildStarted',
			by: 'go',
			branch: 'factory/8',
			base: 'main',
			workflow: null
		});
		book.write({
			at: when,
			feature: '8',
			kind: 'pullOpened',
			url: 'https://github.com/o/app/pull/31',
			created: true
		});
		const choices = [
			{ letter: 'A', label: 'Keep it', consequence: 'Nothing changes.', recommended: true },
			{ letter: 'B', label: 'Halve it', consequence: 'It fits.', recommended: false }
		];
		let reads = 0;
		const posted: string[] = [];
		ui = await startUi({
			root,
			port: 0,
			now: () => at,
			alive: () => alive,
			env: {},
			replies: () =>
				Promise.resolve({
					questions: () => {
						reads += 1;
						return Promise.resolve(
							['1', '2', '3'].map((n) => ({ id: `comment:${n}`, problem: 'Pick.', choices }))
						);
					},
					answer: (_pull, question) => {
						posted.push(question);
						return Promise.resolve();
					},
					comment: () => Promise.resolve()
				})
		});
		const press = (n: string) =>
			fetch(`http://127.0.0.1:${String(ui?.port)}/features/8/reply?question=comment%3A${n}`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: '{"letter":"A"}'
			});
		const answers = await Promise.all(['1', '2', '3'].map(press));
		expect(answers.map((a) => a.status)).toEqual([200, 200, 200]);
		expect(posted.sort()).toEqual(['comment:1', 'comment:2', 'comment:3']);
		expect(reads).toBe(1);
	});
});

// what is left on the draft pull request, on the map as on the Summary
describe('the Feature page’s count of what a hand-back left', () => {
	it('takes a question answered from the page off the map’s draft pull request', () => {
		const book = fileLogbook(root);
		const when = at.toISOString();
		const write = (entry: Decision) => book.write({ at: when, feature: '8', ...entry });
		const ask = (n: number) => ({
			text: `Pick size ${String(n)}.`,
			fix: 'person' as const,
			question: `comment:${String(n)}`
		});
		write({ kind: 'buildStarted', by: 'go', branch: 'factory/8', workflow: null });
		write({
			kind: 'review',
			axis: 'spec',
			verdict: 'changes',
			summary: null,
			issues: [1, 2].map((n) => ({
				file: 'src/a.ts',
				problem: `Pick size ${String(n)}.`,
				fix: 'person' as const,
				axis: 'spec' as const
			}))
		});
		write({ kind: 'pullOpened', url: 'https://github.com/o/app/pull/31', created: true });
		write({
			kind: 'handed',
			to: 'human',
			why: 'its Review left issues for a person to settle',
			cause: 'review',
			open: [ask(1), ask(2)]
		});
		const map = (sent: ReadonlyMap<string, SentReply>) =>
			/<svg class="wm-svg"[^]*?<\/svg>/.exec(
				logbookMain(
					readLogbook(root, '8'),
					readFactory(root, { alive: () => true }),
					undefined,
					undefined,
					undefined,
					['giveGo'],
					undefined,
					false,
					true,
					sent
				)
			)?.[0];
		expect(map(new Map())).toContain('>2 questions ');
		const answered = { said: 'A', letter: 'A', note: '', at: when };
		expect(map(new Map([['comment:1', answered]]))).toContain('>1 question ');
	});
});

// These draw the page in this process, so none opens a port
describe('the Conflict work of a pull request', () => {
	const ago = (minutes: number) => new Date(at.getTime() - minutes * 60_000).toISOString();
	const spent = (minutes: number, session: string, costUsd: number) =>
		record(ledgerFile(), {
			at: ago(minutes),
			repo: 'o/app',
			feature: '5',
			ticket: null,
			branch: 'factory/5-x',
			step: 'conflicts',
			session,
			costUsd,
			outcome: 'done'
		});
	const fixed = (
		minutes: number,
		round: number,
		end: 'pushed' | 'gaveUp' | 'paused',
		session: string
	) =>
		fileLogbook(root).write({
			at: ago(minutes),
			feature: '5',
			kind: 'conflictFix',
			round,
			rounds: 3,
			conflicting: ['src/a.ts'],
			end,
			session
		});

	// #5's draft, which conflicts with its base
	async function conflicting(checksRunning = false) {
		const host = new FakeCodeHost();
		const pull = await host.createDraft({
			title: 'Feature 5',
			head: 'factory/5-x',
			base: 'main',
			body: `Nightjar built #5.\n\n${featureMarker('5')}`
		});
		host.setConflict(pull, 'yes');
		if (checksRunning) host.setChecks(pull, { pending: true, failed: [] });
		const watch = watchPulls({
			root,
			codeHost: () => Promise.resolve(host),
			onLists: () => new Set(['5']),
			changed: () => {},
			every: () => () => {},
			now: () => at
		});
		await watch.looking();
		watch.stop();
		const book = fileLogbook(root);
		book.write({
			at: ago(310),
			feature: '5',
			kind: 'buildStarted',
			by: 'go',
			branch: 'factory/5-x',
			workflow: null
		});
		book.write({ at: ago(299), feature: '5', kind: 'pullOpened', url: pull.url, created: true });
		return watch.known();
	}

	const view = () => readFactory(root, { now: () => at, alive: () => true });

	const drawn = async (known: Awaited<ReturnType<typeof conflicting>>) => {
		const tracker = new FakeTracker('ann', () => at);
		tracker.add({ id: '5', title: 'Feature 5', assignees: ['ann'], signals: [] });
		const page = renderPanels(
			root,
			view(),
			NO_LINKS,
			{ last: await readUpcoming({ tracker, person: 'ann' }, () => at), fault: null },
			true,
			undefined,
			pullsView(root, known, at)
		);
		const between = (from: string, to: string) => page.split(from)[1]?.split(to)[0] ?? '';
		return {
			page,
			// each view apart, as more than one draws the conflict mark
			row: between('<div class="board">', '<div class="table">'),
			table: between('<div class="table">', '<div class="overview">'),
			overview: between('<div class="overview">', '<div class="fleet">'),
			drawer:
				page.split('<div class="drawers" hidden>')[1]?.split('<div data-drawer="5">')[1] ?? '',
			logbook: logbookPage(readLogbook(root, '5'), view())
		};
	};

	it('is said in the drawer and on the Logbook page, and in the tooltip of the conflict mark on the Pull request row and the Overview', async () => {
		const known = await conflicting();
		spent(250, 'c1', 1);
		// the check's fix round resumes the fix's Session
		spent(245, 'c1', 0.5);
		fixed(244, 1, 'pushed', 'c1');
		spent(200, 'c2', 0.7);
		fixed(199, 2, 'paused', 'c2');
		spent(150, 'c3', 0.8);
		fixed(149, 2, 'pushed', 'c3');
		spent(100, 'c4', 1.2);
		fixed(99, 3, 'gaveUp', 'c4');
		const line = '3 Conflict fixes, $4.20, 1 gave up';
		const got = await drawn(known);
		expect(got.drawer).toContain(`Conflict work: ${line}</p>`);
		expect(got.logbook).toContain(`Conflict work: ${line}</p>`);
		expect(got.row).toContain(`<span class="pf cf" title="${line}">`);
		expect(got.overview).toContain(`<span class="pf cf" title="${line}">`);
	});

	it('is in the tooltip of the Table’s conflict mark, which it draws while the next move is Nightjar’s', async () => {
		status(true).doing({ kind: 'idle', nextPollAt: at.toISOString() });
		const known = await conflicting(true);
		spent(250, 'c1', 1);
		fixed(249, 1, 'pushed', 'c1');
		const got = await drawn(known);
		expect(got.table).toContain('<span class="pf cf" title="1 Conflict fix, $1.00">');
	});

	it('has no line and no tooltip with no Conflict fix', async () => {
		const got = await drawn(await conflicting());
		expect(got.row).toContain('<span class="pf cf">');
		expect(got.overview).toContain('<span class="pf cf">');
		expect(got.page).not.toContain('Conflict work');
		expect(got.logbook).not.toContain('Conflict work');
	});
});

// These draw the page in this process, so none opens a port
describe('a conflict in the drawer, by the Merge order', () => {
	type Merges = NonNullable<PullsView['cache']>['merges'];
	const url = (id: number) => `https://code.example/pull/${String(id)}`;
	const HANDED = 99;
	const CLEAN = 100;
	const CONFLICTING = 101;
	const tested: Merges = {
		kind: 'merges',
		tips: { base: 'base', branches: {} },
		pulls: [
			{ number: HANDED, branch: 'factory/9', conflicts: [] },
			{ number: CLEAN, branch: 'factory/7', conflicts: [] },
			{ number: CONFLICTING, branch: 'factory/8', conflicts: ['src/a.ts'] }
		],
		clashes: [],
		unread: []
	};
	// #7's pull request is clean, #8's conflicts, and #9's is clean and the oldest, but its Feature was handed back
	const drawerOf8 = async (merges: Merges) => {
		const tracker = new FakeTracker('ann', () => at);
		tracker
			.add({ id: '7', title: 'Seven', assignees: ['ann'] })
			.add({ id: '8', title: 'Eight', assignees: ['ann'] })
			.add({ id: '9', title: 'Nine', assignees: ['ann'], signals: ['human'] });
		const pull = (id: number, feature: string, conflict: boolean) => ({
			url: url(id),
			id,
			feature,
			mine: true as const,
			draft: true,
			conflict
		});
		const page = renderPanels(
			root,
			readFactory(root, { alive: () => true, now: () => at }),
			NO_LINKS,
			{ last: await readUpcoming({ tracker, person: 'ann' }, () => at), fault: null },
			false,
			undefined,
			{
				known: { reader: 'full', fault: null },
				now: at,
				cache: {
					readAt: at.toISOString(),
					open: [pull(HANDED, '9', false), pull(CLEAN, '7', false), pull(CONFLICTING, '8', true)],
					unsettled: [],
					settled: {},
					merges
				}
			}
		);
		return (
			page
				.split('<div class="drawers" hidden>')[1]
				?.split('<div data-drawer="8">')[1]
				?.split('<div data-drawer=')[0] ?? ''
		);
	};

	it('is no step of the person’s while it waits its turn, and names the clean one in line, not that of a Feature handed back', async () => {
		const drawer = await drawerOf8(tested);
		expect(drawer).toContain('Waits its turn');
		expect(drawer).toContain(`Conflict waits its turn: merge pull request #${String(CLEAN)} first`);
		expect(drawer).not.toContain('class="move asks"');
	});

	it('is the person’s move while git could not answer', async () => {
		const drawer = await drawerOf8({ kind: 'fault', reason: 'no git', at: at.toISOString() });
		expect(drawer).toContain('class="move asks"');
		expect(drawer).not.toContain('aits its turn');
	});

	// #9 was handed back for `cause` and its pull request conflicts, in a repo that runs Conflict fixes; #7's is clean and in line
	const conflictOf9 = async (cause: 'review' | 'check', at9 = root) => {
		writeFileSync(
			join(at9, 'factory.json'),
			JSON.stringify({
				tracker: { type: 'github', repo: 'o/app' },
				codeHost: { type: 'github', repo: 'o/app' },
				check: 'npm test',
				allowedCommands: ['npm test'],
				conflicts: { enabled: true }
			})
		);
		const entry = { at: at.toISOString(), feature: '9' };
		const book = fileLogbook(at9);
		book.write({ ...entry, kind: 'buildStarted', by: 'go', branch: 'factory/9', workflow: null });
		book.write({ ...entry, kind: 'pullOpened', url: url(HANDED), created: true });
		book.write({ ...entry, kind: 'handed', to: 'human', why: 'it stopped', cause });
		const tracker = new FakeTracker('ann', () => at)
			.add({ id: '7', title: 'Seven', assignees: ['ann'] })
			.add({ id: '9', title: 'Nine', assignees: ['ann'], signals: ['human'] });
		const lists = {
			last: await readUpcoming({ tracker, person: 'ann' }, () => at),
			fault: null
		};
		const view = readFactory(at9, { alive: () => true, now: () => at });
		const open = { mine: true as const, draft: true };
		const code: PullsView = {
			known: { reader: 'full', fault: null },
			now: at,
			cache: {
				readAt: at.toISOString(),
				open: [
					{ ...open, url: url(CLEAN), id: CLEAN, feature: '7', conflict: false },
					{ ...open, url: url(HANDED), id: HANDED, feature: '9', conflict: true, fixable: true }
				],
				unsettled: [],
				settled: {},
				merges: tested
			}
		};
		const page = renderPanels(at9, view, NO_LINKS, lists, false, undefined, code);
		return {
			table: page.split('<div class="table">')[1]?.split('<div class="drawers" hidden>')[0] ?? '',
			factory: drawFactory(
				at9,
				view,
				NO_LINKS,
				lists,
				false,
				code,
				{ repos: [], now: at },
				factoryAsk(new URLSearchParams('feature=9'))
			).main(),
			// what a Feature page's links say of the conflict
			taken: conflictsTaken(at9, () => view, lists, code)
		};
	};

	it('goes by the Logbook and the settings of the repo a Feature outside the Home repo builds in', async () => {
		const other = mkdtempSync(join(tmpdir(), 'nightjar-ui-other-'));
		try {
			// each repo has a #9 of its own, handed back for another Cause
			const home = await conflictOf9('check');
			const away = await conflictOf9('review', other);
			expect(home.taken(url(HANDED))).toBe(false);
			// and only the other one runs Conflict fixes now
			rmSync(join(root, 'factory.json'));
			expect(away.taken(url(HANDED))).toBe(true);
		} finally {
			rmSync(other, { recursive: true, force: true });
		}
	});

	it('says on the Table, the factory and the Feature page alike that Nightjar resolves that of a Feature handed back', async () => {
		const line = `Nightjar resolves the conflict once pull request #${String(CLEAN)} is merged`;
		const { table, factory, taken } = await conflictOf9('review');
		expect(table).toContain(line);
		expect(factory).toContain(line);
		expect(factory).not.toContain('Merge the base branch in');
		expect(taken(url(HANDED))).toBe(true);
		expect(taken(url(CLEAN))).toBe(false);
	});

	it('leaves it to the person on each of them after a failed check', async () => {
		const { table, factory, taken } = await conflictOf9('check');
		expect(table + factory).not.toContain('Nightjar resolves the conflict');
		expect(factory).toContain('Merge the base branch in');
		expect(taken(url(HANDED))).toBe(false);
	});
});

describe('gitTestMerges', () => {
	it('compares with the branch origin’s HEAD names, which it reads once', async () => {
		const env = {
			...process.env,
			GIT_CONFIG_GLOBAL: '/dev/null',
			GIT_CONFIG_NOSYSTEM: '1',
			GIT_AUTHOR_NAME: 'Test',
			GIT_AUTHOR_EMAIL: 'test@example.com',
			GIT_COMMITTER_NAME: 'Test',
			GIT_COMMITTER_EMAIL: 'test@example.com'
		};
		const git = (cwd: string, ...args: string[]) =>
			execFileSync('git', args, { cwd, env, stdio: 'pipe' });
		const origin = join(root, 'origin.git');
		const author = join(root, 'author');
		const app = join(root, 'app');
		git(root, 'init', '-q', '--bare', '-b', 'trunk', origin);
		git(root, 'clone', '-q', origin, author);
		const push = (branch: string, text: string) => {
			git(author, 'checkout', '-q', '-B', branch);
			writeFileSync(join(author, 'f.txt'), text);
			git(author, 'add', '-A');
			git(author, 'commit', '-q', '-m', branch);
			git(author, 'push', '-q', 'origin', branch);
		};
		push('trunk', 'start\n');
		push('one', 'one\n');
		git(author, 'checkout', '-q', 'trunk');
		push('two', 'two\n');
		git(root, 'clone', '-q', origin, app);
		const pulls = [
			{ number: 1, branch: 'one' },
			{ number: 2, branch: 'two' }
		];

		const ask = gitTestMerges(app, env);
		const first = await ask(pulls, undefined);
		expect(first).toMatchObject({
			kind: 'merges',
			clashes: [{ pulls: [1, 2], files: ['f.txt'] }]
		});
		// with no HEAD left to read, a second reading would name `main`, which this origin lacks
		git(app, 'remote', 'set-head', 'origin', '--delete');
		expect(await ask(pulls, undefined)).toEqual(first);
	});
});
