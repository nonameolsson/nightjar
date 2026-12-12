import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ledgerPath, readEntries, record } from './ledger.js';
import { readSession } from './logbook-reader.js';
import { sessionPassages } from './passages.js';
import { triesOf } from './session-compare.js';
import { comparePage, sessionPage } from './ui.js';
import { compareHtml, compareTimeline } from './ui-compare.js';
import { NO_LINKS } from './ui-links.js';

let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-compare-'));
});
afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

const minute = (m: number) => new Date(Date.UTC(2026, 9, 30, 9, m)).toISOString();
const assistant = (...content: unknown[]) => ({ type: 'assistant', message: { content } });
const call = (id: string, name: string, input: object) =>
	assistant({ type: 'tool_use', id, name, input });
const transcript = (id: string, lines: unknown[]) => {
	mkdirSync(join(root, '.factory', 'logs'), { recursive: true });
	writeFileSync(
		join(root, '.factory', 'logs', `${id}.jsonl`),
		lines.map((l) => JSON.stringify(l)).join('\n')
	);
};
const logged = (over: Partial<Parameters<typeof record>[1]> = {}) =>
	record(ledgerPath(root), {
		at: minute(0),
		repo: 'o/app',
		feature: '261',
		ticket: '266',
		branch: 'factory/261-logbook',
		step: 'fix',
		session: 'try-1',
		costUsd: 1,
		outcome: 'round 1',
		durationMs: 60_000,
		...over
	});
const session = (id: string) => {
	const found = readSession(root, id);
	if (found === null) throw new Error(`no transcript for ${id}`);
	return found;
};

describe('comparing Sessions on their page', () => {
	beforeEach(() => {
		transcript('try-1', [
			assistant({ type: 'text', text: 'First try reads the ledger' }),
			call('a', 'Read', { file_path: 'src/ledger.ts' })
		]);
		transcript('try-2', [
			assistant({ type: 'text', text: 'Second try edits the ledger' }),
			call('b', 'Edit', { file_path: 'src/ledger.ts', old_string: 'x', new_string: 'y' })
		]);
		logged({ session: 'try-1', at: minute(1), outcome: 'round 1', costUsd: 0.5 });
		logged({ session: 'try-2', at: minute(2), outcome: 'round 2', costUsd: 1.25 });
		logged({ session: 'try-3', at: minute(3), outcome: 'round 3', costUsd: 2 });
	});

	const picker = (id: string) => {
		const found = session(id);
		return compareHtml(id, triesOf(readEntries(ledgerPath(root)), found));
	};

	it('lists the other tries, newest first, each a link to the two side by side', () => {
		const html = picker('try-1');
		expect(html).toContain('<summary>Compare with…</summary>');
		expect([...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1])).toEqual([
			'/sessions/try-1?with=try-3',
			'/sessions/try-1?with=try-2'
		]);
		expect(html).toContain('round 3, $2.00, 1m');
		expect(html).toContain('round 2, $1.25, 1m');
	});

	it('is on the Session page under its header, and left out where there is no other try', () => {
		const tries = triesOf(readEntries(ledgerPath(root)), session('try-1'));
		const page = sessionPage(session('try-1'), NO_LINKS, { tries });
		expect(page).toContain('<details class="tx-compare">');
		expect(page.indexOf('<details class="tx-compare">')).toBeLessThan(
			page.indexOf('<section class="tx-timeline"')
		);
		expect(sessionPage(session('try-1'))).not.toContain('Compare with');
		expect(compareHtml('try-1', [])).toBe('');
	});

	const sides = (page: string) => page.split('<section class="cmp-side"').slice(1);

	it('shows both Sessions side by side, each with its own header and its own Transcript to scroll', () => {
		const page = comparePage([
			{ session: session('try-1'), live: false },
			{ session: session('try-2'), live: false }
		]);
		const [mine = '', other = ''] = sides(page);
		expect(sides(page)).toHaveLength(2);
		expect(mine).toContain('aria-label="Session try-1"');
		expect(other).toContain('aria-label="Session try-2"');
		expect(mine).toContain('<header><h2>Session</h2> <span>try-1</span></header>');
		expect(mine).toContain('<dt>Outcome</dt><dd data-end="done">round 1</dd>');
		expect(mine).toContain('<dt>Cost</dt><dd>$0.50</dd>');
		expect(other).toContain('<header><h2>Session</h2> <span>try-2</span></header>');
		expect(other).toContain('<dt>Outcome</dt><dd data-end="done">round 2</dd>');
		expect(other).toContain('<dt>Cost</dt><dd>$1.25</dd>');
		expect(mine).toContain('First try reads the ledger');
		expect(mine).not.toContain('Second try');
		expect(other).toContain('Second try edits the ledger');
		expect(other).not.toContain('First try');
		expect(mine).toContain(
			'class="cmp-scroll" role="region" aria-label="Transcript of Session try-1" tabindex="0"'
		);
		expect(other).toContain(
			'class="cmp-scroll" role="region" aria-label="Transcript of Session try-2" tabindex="0"'
		);
		// one page heading, and no id drawn twice
		expect(page.match(/<h1>/g)).toHaveLength(1);
		const ids = [...page.matchAll(/ id="([^"]*)"/g)].map((m) => m[1]);
		expect(new Set(ids).size).toBe(ids.length);
		expect(ids).toContain('try-1-resume-1');
		expect(ids).toContain('try-2-resume-1');
	});

	it('links each line to its Tool call on its own Session’s page, and runs no script of its own', () => {
		const page = comparePage([
			{ session: session('try-1'), live: false },
			{ session: session('try-2'), live: false }
		]);
		expect(page).toContain('<a href="/sessions/try-1#call-1">');
		expect(page).toContain('<a href="/sessions/try-2#call-1">');
		expect(page).toContain('<a href="/sessions/try-2#passage-1">');
		expect(page).toContain('<span class="tx-kind">read</span>');
		expect(page).toContain('<span class="tx-kind">edit</span>');
		expect(page).not.toContain('data-events');
		expect(page).not.toContain('id="follow"');
		expect(page).not.toContain('data-jump');
	});

	it('says what each Transcript held: its Passages, Tool calls, failures and loops', () => {
		const page = comparePage([
			{ session: session('try-1'), live: false },
			{ session: session('try-2'), live: false }
		]);
		expect(page).toContain('<p class="meta">1 Passage · 1 Tool call · 0 failed · 0 loops</p>');
	});

	it('says a running Session is shown as it stood, and hides a secret on both sides', () => {
		transcript('try-1', [call('a', 'Bash', { command: 'echo hunter2xyz' })]);
		transcript('try-2', [assistant({ type: 'text', text: 'token hunter2xyz' })]);
		const page = comparePage(
			[
				{ session: session('try-1'), live: true },
				{ session: session('try-2'), live: false }
			],
			NO_LINKS,
			{ env: { DEPLOY_KEY: 'hunter2xyz' }, check: [] }
		);
		expect(page).toContain('A running Session is shown as it stood when the page was drawn');
		expect(page).toContain('[secret hidden: $DEPLOY_KEY]');
		expect(page).not.toContain('hunter2xyz');
	});

	it('draws a Session with no Passage as a line that says so', () => {
		transcript('try-1', [{ type: 'system', subtype: 'init' }]);
		const page = comparePage([
			{ session: session('try-1'), live: false },
			{ session: session('try-2'), live: false }
		]);
		expect(sides(page)[0]).toContain('The Transcript has nothing to show yet.');
	});

	it("escapes the Session's id in each side's links and heading ids", () => {
		const view = session('try-1');
		const timeline = compareTimeline(
			sessionPassages(view.transcript, { env: {}, check: [] }),
			view.runs,
			'try"<1'
		);
		expect(timeline).toContain('<a href="/sessions/try&#34;&#60;1#passage-1">');
		expect(timeline).toContain('<a href="/sessions/try&#34;&#60;1#call-1">');
		expect(timeline).toContain('<h3 id="try&#34;&#60;1-resume-1">');
		expect(timeline).not.toContain('try"<1');
	});

	it('marks a failed Tool call the Session recovered from quietly, and keeps the failed mark for one it did not', () => {
		const result = (id: string, content: string, failed: boolean) => ({
			type: 'user',
			message: {
				content: [
					{ type: 'tool_result', tool_use_id: id, content, ...(failed ? { is_error: true } : {}) }
				]
			}
		});
		const lines = [
			assistant({ type: 'text', text: 'Testing' }),
			call('a', 'Bash', { command: 'npm test' }),
			result('a', 'Error: listen EPERM: operation not permitted 127.0.0.1:4000', true),
			call('b', 'Bash', { command: 'git status' }),
			result('b', 'clean', false),
			assistant({ type: 'text', text: 'Testing again' }),
			call('c', 'Bash', { command: 'npm test' }),
			result('c', 'Exit code 1', true)
		].map((l) => JSON.stringify(l));
		const timeline = String(
			compareTimeline(sessionPassages(lines, { env: {}, check: [] }), [], 'try-1')
		);
		expect(timeline).toContain('<li class="tx-call" data-kind="command" data-recovered="true">');
		expect(timeline).toContain('<li class="tx-call" data-kind="command" data-failed="true">');
	});
});
