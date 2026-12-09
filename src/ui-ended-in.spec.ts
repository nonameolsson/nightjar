// Where a Failed or Handed back Build ended, as the Fleet's history and the Logbook page draw it (src/ui-links.ts `endedInHtml`), without a server: the Fleet's panel over Builds in hand with a stand-in reader, and the Logbook's page over mock .factory/ files with real Transcripts. `startUi` serves the same over HTTP: ui-fleet.spec.ts.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Build } from './builds.js';
import type { EndedIn } from './ended-in.js';
import { ledgerPath, record } from './ledger.js';
import { fileLogbook, type Decision, type Place } from './logbook.js';
import { readLogbook } from './logbook-reader.js';
import { readFactory } from './status-reader.js';
import { logbookMain, logbookSection } from './ui.js';
import { DEFAULT_FLEET_LIMITS, fleetPanel, type FleetRepo } from './ui-fleet.js';
import { inView, NO_LINKS } from './ui-links.js';

const now = new Date(Date.UTC(2026, 9, 30, 12, 0));
const t = (minute: number) => new Date(Date.UTC(2026, 9, 30, 9, minute)).toISOString();

const build = (nth: number, over: Partial<Build> = {}): Build => ({
	feature: '1',
	title: 'One',
	kind: 'build',
	state: 'failed',
	nth,
	startedAt: t(nth * 10),
	durationMs: 5 * 60_000,
	costUsd: 1,
	base: 'main',
	branch: 'factory/1',
	lastStep: null,
	reason: 'the check stayed red after 3 fix rounds',
	pullUrl: null,
	lastActivityAt: null,
	sessionUsd: null,
	capUsd: null,
	...over
});

const checkRed: EndedIn = {
	session: 'fix-1',
	step: 'fix',
	call: { kind: 'call', n: 214, class: 'check red' }
};

const panel = (builds: readonly Build[], endedIn?: FleetRepo['endedIn']): string =>
	fleetPanel({
		repos: [
			{
				name: 'o/app',
				root: null,
				home: true,
				problem: null,
				compare: () => null,
				builds,
				spentTodayUsd: 0,
				standingOf: () => null,
				...(endedIn === undefined ? {} : { endedIn })
			}
		],
		standingWords: {
			shelf: 'Shelf',
			queue: 'Queue',
			building: 'Building',
			waiting: 'Waiting',
			pull: 'Pull request',
			merged: 'Merged'
		},
		links: NO_LINKS,
		now,
		limits: DEFAULT_FLEET_LIMITS
	});

// the row of a Feature's nth Build in its history
const rowOf = (html: string, nth: number): string =>
	html
		.split('<tr data-bstate=')
		.slice(1)
		.map((row) => row.split('</tr>')[0] ?? '')
		.find((row) => row.includes(`data-nth="${String(nth)}"`)) ?? '';

describe("the Fleet's history of a Failed or Handed back Build", () => {
	it('links the Session that ended it at its last unrecovered Tool call, beside the reason it gives', () => {
		const html = panel([build(1)], () => checkRed);
		const row = rowOf(html, 1);
		expect(row).toContain(
			'<a class="endat" href="/sessions/fix-1?from=fleet#call-214" title="Open Session fix-1 at Tool call 214">Ended in a fix round, at Tool call 214 (check red)</a>'
		);
		// the reason it already gives is still there, in the same cell, before the link
		const cell = row.split('<td class="col-outcome">')[1] ?? '';
		expect(cell.indexOf('the check stayed red after 3 fix rounds')).toBeGreaterThan(0);
		expect(cell.indexOf('the check stayed red')).toBeLessThan(cell.indexOf('class="endat"'));
		expect(cell).toContain('class="cell ended"');
	});

	it('links a Handed back Build the same way', () => {
		const html = panel(
			[build(1, { state: 'handedBack', reason: 'its Review still asks for changes' })],
			() => ({
				session: 'rev-1',
				step: 'review',
				call: { kind: 'call', n: 9, class: 'edit missed' }
			})
		);
		expect(rowOf(html, 1)).toContain(
			'href="/sessions/rev-1?from=fleet#call-9" title="Open Session rev-1 at Tool call 9">Ended in the Review, at Tool call 9 (edit missed)</a>'
		);
	});

	it('keeps "Same reason as the 2nd Build" as it is, with the link beside it', () => {
		const html = panel([build(1), build(2)], () => checkRed);
		const older = rowOf(html, 1);
		expect(older).toContain('Same reason as the 2nd Build');
		expect(older).toContain('class="endat"');
		const newer = rowOf(html, 2);
		expect(newer).not.toContain('Same reason');
		expect(newer).toContain('class="endat"');
	});

	it('links the Session alone, and says why it has no Tool call, where there is none', () => {
		const gone: EndedIn = {
			session: 'gone-1',
			step: 'build',
			call: { kind: 'none', why: 'transcript' }
		};
		const calm: EndedIn = { session: 'calm-1', call: { kind: 'none', why: 'failure' } };
		const html = panel([build(1), build(2)], (b) => (b.nth === 1 ? gone : calm));
		expect(rowOf(html, 1)).toContain(
			'<a class="endat" href="/sessions/gone-1?from=fleet" title="Open Session gone-1">Ended in a build; its Transcript is not on this machine</a>'
		);
		expect(rowOf(html, 2)).toContain(
			'href="/sessions/calm-1?from=fleet" title="Open Session calm-1">Ended in Session calm-1; none of its Tool calls failed without recovering</a>'
		);
	});

	it('asks for no other Build, and draws none for a Build that ended well, is waiting or is going', () => {
		const ask = vi.fn(() => checkRed);
		const html = panel(
			[
				build(1),
				build(2, { state: 'draftOpened', reason: null }),
				build(3, { state: 'stopped', reason: 'a person stopped it' }),
				build(4, { state: 'building', reason: null, lastStep: 'Bash: npm test' }),
				build(5, { state: 'queued', reason: null, startedAt: null, durationMs: null })
			],
			ask
		);
		expect(ask).toHaveBeenCalledTimes(1);
		expect(html.split('class="endat"')).toHaveLength(2);
		for (const nth of [2, 3, 4, 5]) expect(rowOf(html, nth)).not.toContain('endat');
	});

	it('draws none for a repo with no reader, or a Build the reader names none for', () => {
		expect(panel([build(1)])).not.toContain('endat');
		expect(panel([build(1)], () => null)).not.toContain('endat');
	});

	it('writes a Session’s id as text, never as markup', () => {
		const hostile: EndedIn = {
			session: '"><img src=x onerror=alert(1)>',
			call: { kind: 'call', n: 2, class: 'other' }
		};
		const html = panel([build(1)], () => hostile);
		expect(html).not.toContain('<img');
		expect(html).toContain('%22%3E%3Cimg');
	});
});

// The Logbook page over a Failed Build: its fix round's Session, with a Transcript that ends on a red check.
describe('the Logbook page at a Build that Failed or was Handed back', () => {
	let root: string;
	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), 'nightjar-ended-in-'));
		writeFileSync(
			join(root, 'factory.json'),
			JSON.stringify({
				tracker: { type: 'github', repo: 'o/app' },
				codeHost: { type: 'github', repo: 'o/app' },
				check: 'npm run check',
				allowedCommands: ['npm run check']
			})
		);
	});
	afterEach(() => rmSync(root, { recursive: true, force: true }));

	const log = (minute: number, decision: Decision, place: Place = {}) =>
		fileLogbook(root).write({ at: t(minute), feature: '1', ...decision, ...place });
	const transcript = (id: string, lines: readonly object[]) => {
		mkdirSync(join(root, '.factory', 'logs'), { recursive: true });
		writeFileSync(
			join(root, '.factory', 'logs', `${id}.jsonl`),
			lines.map((l) => JSON.stringify(l)).join('\n')
		);
	};
	const words = (text: string) => ({
		type: 'assistant',
		message: { content: [{ type: 'text', text }] }
	});
	const ranCheck = (id: string) => [
		{
			type: 'assistant',
			message: {
				content: [{ type: 'tool_use', id, name: 'Bash', input: { command: 'npm run check' } }]
			}
		},
		{
			type: 'user',
			message: {
				content: [{ type: 'tool_result', tool_use_id: id, content: 'Exit code 1', is_error: true }]
			}
		}
	];
	const failed = (session: string) => {
		log(0, { kind: 'buildStarted', by: 'go', branch: 'factory/1', workflow: null });
		record(ledgerPath(root), {
			at: t(6),
			repo: 'o/app',
			feature: '1',
			ticket: null,
			branch: 'factory/1',
			step: 'fix',
			session,
			costUsd: 1,
			outcome: 'round 3'
		});
		log(
			7,
			{
				kind: 'fault',
				place: 'in a fix round',
				why: 'the check stayed red after 3 fix rounds',
				passing: false
			},
			{ session }
		);
	};
	const page = (from?: 'fleet') => {
		const view = readFactory(root, { now: () => now, alive: () => true });
		return logbookMain(
			readLogbook(root, '1'),
			view,
			from === undefined ? NO_LINKS : inView(NO_LINKS, from)
		);
	};
	// the decisions of a kind, each as its `<li>`
	const decisions = (html: string, kind: string) =>
		html
			.split('<li class="decision ')
			.slice(1)
			.filter((li) => li.startsWith(kind));

	it('says under the decision that ended it where it went wrong, as a link to that Tool call', () => {
		failed('fix-1');
		transcript('fix-1', [words('Checking'), ...ranCheck('c')]);

		const html = page('fleet');
		const ended = decisions(html, 'fault');

		expect(ended.length).toBeGreaterThan(0);
		for (const li of ended) {
			expect(li).toContain(
				'<p class="endat-line"><a class="endat" href="/sessions/fix-1?from=fleet#call-1" title="Open Session fix-1 at Tool call 1">Ended in a fix round, at Tool call 1 (check red)</a></p>'
			);
			// it follows the decision's own line
			expect(li.indexOf('the check stayed red after 3 fix rounds')).toBeLessThan(
				li.indexOf('endat-line')
			);
		}
		// no other decision carries one
		expect(decisions(html, 'buildStarted').join('')).not.toContain('endat');
	});

	it('links the Session alone with the reason when its Transcript is not on this machine', () => {
		failed('gone-1');
		expect(page()).toContain(
			'<a class="endat" href="/sessions/gone-1" title="Open Session gone-1">Ended in a fix round; its Transcript is not on this machine</a>'
		);
	});

	it('links the Session alone when none of its Tool calls failed without recovering', () => {
		failed('calm-1');
		transcript('calm-1', [words('Done')]);
		expect(page()).toContain(
			'>Ended in a fix round; none of its Tool calls failed without recovering</a>'
		);
	});

	it('draws none at a Build that opened its draft, or that no entry ended', () => {
		log(0, { kind: 'buildStarted', by: 'go', branch: 'factory/1', workflow: null });
		log(5, { kind: 'checkRed', report: 'red', round: 1, rounds: 3 }, { session: 'fix-1' });
		log(9, { kind: 'pullOpened', url: 'https://github.com/o/app/pull/9', created: true });
		log(20, { kind: 'buildStarted', by: 'feedback', branch: 'factory/1', workflow: null });
		transcript('fix-1', [words('Checking'), ...ranCheck('c')]);
		expect(page()).not.toContain('endat');
	});

	it("shows in the Feature's drawer as well", () => {
		failed('fix-1');
		transcript('fix-1', [words('Checking'), ...ranCheck('c')]);
		expect(logbookSection(readLogbook(root, '1'))).toContain(
			'href="/sessions/fix-1#call-1" title="Open Session fix-1 at Tool call 1">Ended in a fix round, at Tool call 1 (check red)</a>'
		);
	});
});
