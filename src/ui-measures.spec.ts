import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { defined } from './fakes/defined.js';
import { ownLogin } from './fakes/login.js';
import type { Pull } from './code-host.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { READ_WAIT, slowly } from './fakes/slow.js';
import { record } from './ledger.js';
import { fileLogbook } from './logbook.js';
import { measuresPath, PULL_STATES_EVERY_MS, refreshPullStates } from './measures-cache.js';
import type { RetroRecord } from './prompt.js';
import { writeRetroRecord } from './retro-record.js';
import { readFactory } from './status-reader.js';
import { renderPanels, startUi, type Ui } from './ui.js';
import { NO_LINKS } from './ui-links.js';
import {
	measuresView,
	NO_CODE_HOST,
	NO_PULL_STATE,
	watchMeasures,
	type CodeHostKnown
} from './ui-measures.js';

// the machine's own Claude login and its Pause never reach a page
ownLogin();
let root: string;
let ui: Ui | null;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-measures-'));
	ui = null;
});
afterEach(async () => {
	await ui?.close();
	rmSync(root, { recursive: true, force: true });
});

// the moment the pull requests open, and the moment the Measures are read
const at = new Date(2026, 9, 30, 9, 0);
const started = new Date(2026, 9, 30, 8, 30).toISOString();
const ledgerFile = () => join(root, '.factory', 'runs.jsonl');

const NIGHTJAR = 'Build #1 A\n\nFactory-Ticket: #1';

// a Code host that was opened and has pullState
const NO_HOST_YET = { reader: 'has', fault: null } as const;
// A headline figure whose name opens its definition, then what follows the name: matched whatever the definition says
const term = (name: string, after: string) =>
	new RegExp(
		`>${name}</summary><p class="sr">[^<]*</p></details></dt>${after.replace(/[$.*+?()[\]{}|^\\]/g, '\\$&')}`
	);

// Two pull requests Nightjar opened: the first with commits that are all its own, the second with a commit a person made.
async function opened(host: FakeCodeHost): Promise<{ one: Pull; two: Pull }> {
	const open = async (branch: string, feature: string, commits: readonly string[]) => {
		const pull = await host.createDraft({ title: branch, head: branch, base: 'main', body: 'b' });
		for (const message of commits) host.branchMovedByPerson(branch, message);
		record(ledgerFile(), {
			at: at.toISOString(),
			repo: 'o/app',
			feature,
			ticket: feature,
			branch,
			step: 'build',
			session: `s-${feature}`,
			costUsd: 1.5,
			outcome: 'built'
		});
		const book = fileLogbook(root);
		book.write({ at: started, feature, kind: 'buildStarted', by: 'go', branch, workflow: null });
		book.write({ at: at.toISOString(), feature, kind: 'pullOpened', url: pull.url, created: true });
		return pull;
	};
	return {
		one: await open('factory/1-a', '1', [NIGHTJAR]),
		two: await open('factory/2-b', '2', [NIGHTJAR, 'Fix a typo'])
	};
}

// A Retro that ran before the pull requests opened and made Feature #1, and one whose Feature is not linked; #1's pull request merges after the Builds of #1 and #2 began.
const merging = new Date(2026, 9, 30, 8, 45).toISOString();
function retros(): void {
	const record = (feature?: string): RetroRecord => ({
		at: new Date(2026, 9, 30, 8, 0).toISOString(),
		session: 's-retro',
		window: { from: new Date(2026, 8, 30).toISOString(), to: started, days: 30 },
		outcome: 'proposed',
		summary: 'S.',
		evidence: [],
		proposals: [],
		forNightjar: '',
		plan: `.factory/plans/retro-2026-10-${feature === undefined ? '29' : '30'}.md`,
		...(feature === undefined ? {} : { feature })
	});
	writeRetroRecord(root, 'retro-2026-10-30', record('1'));
	writeRetroRecord(root, 'retro-2026-10-29', record());
}
// the Retros section of a page, from its heading to its end
const retrosOf = (html: string) =>
	html
		.split('<section class="retros" id="measures-retros" tabindex="-1">')[1]
		?.split('</section>')[0] ?? '';

describe('watchMeasures', () => {
	it('asks the Code host at most once an hour, however often it looks, and never again about a merged pull request', async () => {
		const host = new FakeCodeHost();
		const { one, two } = await opened(host);
		host.merge(one);
		let clock = at.getTime();
		const ticks: (() => void)[] = [];
		const watch = watchMeasures({
			root,
			codeHost: () => Promise.resolve(host),
			changed: () => {},
			every: (_ms, tick) => {
				ticks.push(tick);
				return () => {};
			},
			now: () => new Date(clock)
		});
		await watch.looking();
		const reads = () => [host.stateReads.get(one.id) ?? 0, host.stateReads.get(two.id) ?? 0];
		expect(reads()).toEqual([1, 1]);
		expect(watch.known()).toEqual({ reader: 'has', fault: null });

		// every minute for the next hour: the cache is fresh, so nothing is asked
		for (let minute = 1; minute < 60; minute += 1) {
			clock = at.getTime() + minute * 60_000;
			ticks[0]?.();
			await watch.looking();
		}
		expect(reads()).toEqual([1, 1]);

		// an hour on, the pull request still open is asked again; the merged one is not
		host.merge(two);
		clock = at.getTime() + PULL_STATES_EVERY_MS;
		ticks[0]?.();
		await watch.looking();
		expect(reads()).toEqual([1, 2]);

		const view = measuresView(root, watch.known(), new Date(clock));
		// the second has a commit by a person
		const { autonomy } = view.measures;
		expect(autonomy).toEqual({ kind: 'share', share: 0.5, merged: 2, autonomous: 1 });
		watch.stop();
	});

	it('says why autonomy is left out when the Code host has no pullState, and asks nothing', async () => {
		const host = new FakeCodeHost();
		await opened(host);
		const watch = watchMeasures({
			root,
			codeHost: () => Promise.resolve({}),
			changed: () => {},
			every: () => () => {},
			now: () => at
		});
		await watch.looking();
		expect(watch.known()).toEqual({ reader: 'none', fault: null });
		const view = measuresView(root, watch.known(), at);
		expect(view.measures.autonomy).toEqual({ kind: 'unavailable' });
		expect(view.note).toBe(
			'Merges, Autonomy and the spend per merged pull request are not shown: this Code host cannot say which pull requests merged.'
		);
		expect(host.stateReads.size).toBe(0);
		watch.stop();
	});

	it('says when it cannot open the Code host', async () => {
		const watch = watchMeasures({
			root,
			codeHost: () => Promise.reject(new Error('gh is signed out')),
			changed: () => {},
			every: () => () => {},
			now: () => at
		});
		await watch.looking();
		expect(watch.known()).toEqual({ reader: 'unread', fault: 'gh is signed out' });
		const view = measuresView(root, watch.known(), at);
		expect(view.fault).toContain('gh is signed out');
		expect(view.note).toBeNull();
		watch.stop();
	});

	it('tells the page after each look, and stops looking when stopped', async () => {
		let told = 0;
		const ticks: (() => void)[] = [];
		const watch = watchMeasures({
			root,
			codeHost: () => Promise.resolve({}),
			changed: () => {
				told += 1;
			},
			every: (_ms, tick) => {
				ticks.push(tick);
				return () => {};
			},
			now: () => at
		});
		await watch.looking();
		expect(told).toBe(1);
		ticks[0]?.();
		await watch.looking();
		expect(told).toBe(2);
		watch.stop();
		ticks[0]?.();
		await watch.looking();
		expect(told).toBe(2);
	});
});

describe('measuresView', () => {
	it('says autonomy is not read yet before the Code host has been asked, with nothing to note', async () => {
		const host = new FakeCodeHost();
		await opened(host);
		const view = measuresView(root, NO_HOST_YET, at);
		expect(view.measures.autonomy).toEqual({ kind: 'not read' });
		expect(view.note).toBeNull();
		expect(view.fault).toBeNull();
	});

	it('lists each change to the setup that the ledger lines show', () => {
		const line = (before: number, model: string) =>
			record(ledgerFile(), {
				at: new Date(at.getTime() - before).toISOString(),
				repo: 'o/app',
				feature: '7',
				ticket: '1',
				branch: 'factory/7-a',
				step: 'build',
				session: `s-${model}`,
				costUsd: 1,
				outcome: 'built',
				fingerprint: { model, effort: 'high', nightjar: '1.0.0' }
			});
		line(2 * 86_400_000, 'sonnet');
		line(3_600_000, 'opus');
		const view = measuresView(root, NO_HOST_YET, at);
		expect(view.changes.map((c) => c.change.what)).toEqual([['model']]);
	});

	it('notes the fault of the last read, which the cache file keeps, beside what it still shows', async () => {
		const host = new FakeCodeHost();
		const { one, two } = await opened(host);
		host.merge(one);
		const urls = [one.url, two.url];
		const path = measuresPath(root);
		await refreshPullStates({ path, codeHost: host, urls, now: at });
		const down = { pullState: () => Promise.reject(new Error('GitHub is down')) };
		const later = new Date(at.getTime() + PULL_STATES_EVERY_MS);
		await refreshPullStates({ path, codeHost: down, urls, now: later });
		const view = measuresView(root, NO_HOST_YET, later);
		expect(view.measures.autonomy).toMatchObject({ kind: 'share', merged: 1 });
		expect(view.fault).toMatch(
			/^Autonomy may be out of date: could not read the Code host: .*GitHub is down$/
		);
		expect(view.note).toBeNull();
	});

	it('names a Feature no Build of it named by the title the page knows, as from its pull request', () => {
		fileLogbook(root).write({
			at: started,
			feature: '7',
			kind: 'flaky',
			tests: ['src/a.spec.ts > waits']
		});
		const flaky = (titles?: ReadonlyMap<string, string>) =>
			measuresView(root, NO_HOST_YET, at, undefined, titles).windows[0]?.lost.find(
				(r) => r.kind === 'flaky'
			)?.items[0];
		expect(flaky(new Map([['7', 'Saved views']]))).toMatchObject({
			feature: '7',
			title: 'Saved views'
		});
		expect(flaky()).toMatchObject({ feature: '7', title: null });
	});

	it('knows whether factory.json names a quickCheck, so the page never advises one it has', () => {
		const config = {
			tracker: { type: 'github', repo: 'o/app' },
			codeHost: { type: 'github', repo: 'o/app' },
			check: 'npm test',
			allowedCommands: ['npm test']
		};
		const quick = () => measuresView(root, NO_HOST_YET, at).windows.map((w) => w.quickCheck);
		// no factory.json, or one that cannot be read, names none
		expect(quick()).toEqual([false, false, false]);
		writeFileSync(join(root, 'factory.json'), JSON.stringify(config));
		expect(quick()).toEqual([false, false, false]);
		writeFileSync(
			join(root, 'factory.json'),
			JSON.stringify({ ...config, quickCheck: 'npm run lint' })
		);
		expect(quick()).toEqual([true, true, true]);
	});
});

describe('the Measures tab as renderPanels draws it', () => {
	const panels = (known: CodeHostKnown) =>
		renderPanels(
			root,
			readFactory(root, { alive: () => true, now: () => at }),
			NO_LINKS,
			undefined,
			false,
			measuresView(root, known, at)
		);
	// the tab, from its start; the drawers after it hold no measure
	const tab = (html: string) => html.split('<div class="measures">')[1] ?? '';
	// the 30 days the tab shows first
	const thirty = (html: string) =>
		tab(html)
			.split('<section class="mwin" data-window="30"')[1]
			?.split('<section class="mwin"')[0] ?? '';
	// the Overview's line
	const line = (html: string) =>
		html.split('<section id="measures-line">')[1]?.split('</section>')[0] ?? '';
	const merged = async () => {
		const host = new FakeCodeHost();
		const { one, two } = await opened(host);
		host.merge(one);
		host.merge(two);
		await refreshPullStates({
			path: measuresPath(root),
			codeHost: host,
			urls: [one.url, two.url],
			now: at
		});
	};

	it('shows the figures, both costs among them, under a switch that starts at 30 days', async () => {
		await merged();
		const html = panels(NO_HOST_YET);
		expect(tab(html)).toContain(
			'<div class="windows" role="group" aria-label="Period"><button type="button" data-window="7" aria-pressed="false" aria-keyshortcuts="7" title="Key 7">7 days</button><button type="button" data-window="30" aria-pressed="true" aria-keyshortcuts="3" title="Key 3">30 days</button><button type="button" data-window="90" aria-pressed="false" aria-keyshortcuts="9" title="Key 9">90 days</button></div>'
		);
		expect(tab(html).match(/<section class="mwin"/g)).toHaveLength(3);
		const w = thirty(html);
		expect(w).toMatch(term('Merged pull requests', '<dd><b>2</b> <small>of 2 drafts</small>'));
		expect(w).toMatch(term('Autonomy', '<dd><b>50%</b>'));
		expect(w).toMatch(
			term('Median cost per pull request', '<dd><b>$1.50</b> <small>of 2 drafts</small>')
		);
		expect(w).toMatch(
			term(
				'Spend per merged pull request',
				'<dd><b>$1.50</b> <small>$3.00 spent ÷ 2 merged</small>'
			)
		);
		// the claim was half an hour before the draft pull request
		expect(w).toContain('<dt>Time to pull request</dt><dd><b>30 min</b>');
		// and from each draft to its merge, beside it
		expect(w).toMatch(term('Time to merge', '<dd><b>'));
		expect(w).toContain('nothing is compared');
		expect(w).toContain('no earlier data');
		expect(w).toContain('<p class="meta sessions"><b>2 Sessions</b>: 2 done.');
		// nothing lost, of what was spent: the lead says so, and nothing is compared
		expect(w).toContain(
			'<div class="lead" data-lost="clean"><p><b>Nothing</b> lost or reworked of the $3.00 spent</p></div>'
		);
	});

	it('leads with Lost or reworked, each row a fold that says what is behind it and what to change', async () => {
		await merged();
		record(ledgerFile(), {
			at: new Date(at.getTime() - 60_000).toISOString(),
			repo: 'o/app',
			feature: '1',
			ticket: '1',
			branch: 'factory/1-a',
			step: 'fix',
			session: 's-1-fix',
			costUsd: 0.5,
			outcome: 'round 1',
			refused: ['Bash: curl https://example.com']
		});
		const w = thirty(panels(NO_HOST_YET));
		expect(w.indexOf('<h3>Lost or reworked</h3>')).toBeLessThan(w.indexOf('Where the money went'));
		expect(w).toContain(
			'<div class="lead"><p><b>$0.50</b> lost or reworked, <b>14%</b> of the $3.50 spent</p></div>'
		);
		expect(w.indexOf('<div class="lead">')).toBeLessThan(w.indexOf('<dl class="headline">'));
		expect(w).toContain(
			'<details class="lost" id="lost-30-fix-rounds" data-key="lost-30-fix-rounds"><summary data-fold="lost-30-fix-rounds"><span class="what">Fix and Quick rounds</span><span class="amount"><b>$0.50</b> <small>1 Session</small></span>'
		);
		expect(w).toContain('<code>quickCheck</code>');
		expect(w).toContain(
			'<span class="what">Tool calls the sandbox refused</span><span class="amount">1 call</span>'
		);
		expect(w).toContain('<code>Bash: curl https://example.com</code>');
		expect(w).toContain('<code>allowedCommands</code>');
		// $0.50 of the $3.50 spent
		expect(w).toContain('14% of spend');
		// the costly row comes first, straight under the lead, linked to its fold
		expect(w).toContain(
			'</div><section class="first" id="first-30"><h3>Change first</h3><ol><li><a class="open" href="#lost-30-fix-rounds" data-lost="lost-30-fix-rounds">Fix and Quick rounds</a> <b>$0.50</b></li></ol></section><dl class="headline">'
		);
	});

	it('says nothing was lost or reworked once, in the lead, and the empty list only that no friction happened either', async () => {
		await merged();
		const w = thirty(panels(NO_HOST_YET));
		expect(w.match(/lost or reworked/g)).toHaveLength(1);
		expect(w).toContain(
			'<section class="lostlist"><div class="losthead"><h3>Lost or reworked</h3></div><p class="empty">No refused tool calls, flaky tests, failed setups or pauses either.</p></section>'
		);
		expect(w).not.toContain('class="lede"');
	});

	it('keeps a line of the 30 days on the Overview, under the last seven days, named as the tab names them, with the way to the tab', async () => {
		await merged();
		const html = panels(NO_HOST_YET);
		expect(line(html)).toContain('<h2>Measures <small>last 30 days</small></h2>');
		expect(line(html)).toContain(
			'<div class="stat"><span>Lost or reworked</span> <b>$0.00</b> <small>0% of $3.00</small></div>'
		);
		expect(line(html)).toContain(
			'<div class="stat"><span>Merged pull requests</span> <b>2</b> <small>of 2</small></div>'
		);
		expect(line(html)).toContain('<div class="stat"><span>Autonomy</span> <b>50%</b></div>');
		expect(line(html)).toContain('<span>Spend per merged pull request</span> <b>$1.50</b>');
		expect(line(html)).toContain('<a class="open" href="#measures">All measures</a>');
		// straight after the week's counts, before what needs the person
		const week = html.indexOf('<section id="week">');
		expect(week).toBeGreaterThan(-1);
		expect(
			html.slice(week).split('</section>\n')[1]?.startsWith('<section id="measures-line">')
		).toBe(true);
		expect(html.indexOf('<section id="measures-line">')).toBeLessThan(
			html.indexOf('<section id="waiting"')
		);
	});

	it('says autonomy is not read yet while the Code host has not been asked', async () => {
		const host = new FakeCodeHost();
		await opened(host);
		const w = thirty(panels(NO_HOST_YET));
		expect(w).toMatch(
			term('Autonomy', '<dd><b>-</b> <small>not read from the Code host yet</small>')
		);
		expect(w).toContain('<small>no merges yet</small>');
	});

	it('leaves Autonomy and the spend per merged pull request out, and says why, for a Code host without pullState', async () => {
		const host = new FakeCodeHost();
		await opened(host);
		const w = thirty(panels(NO_PULL_STATE));
		expect(w).not.toContain('>Autonomy</');
		expect(w).not.toContain('>Spend per merged pull request</');
		expect(w).toContain('<dt>Draft pull requests</dt><dd><b>2</b>');
		// no code name reaches the page
		expect(w).toContain(
			'<p class="empty">Merges, Autonomy and the spend per merged pull request are not shown: this Code host cannot say which pull requests merged.</p>'
		);
		expect(w).not.toContain('pullState');
		expect(w).toContain('<b>30 min</b>');
		expect(w).toContain('<b>$1.50</b>');
	});

	it('says what will fill the tab, for a repo with no history', () => {
		const html = panels(NO_HOST_YET);
		expect(tab(html)).toContain('No Session is recorded yet.');
		expect(tab(html)).not.toContain('<section class="mwin"');
		expect(line(html)).toContain('<span>Median cost per pull request</span> <b>-</b>');
		expect(line(html)).not.toContain('Lost or reworked');
	});

	it('measures a Retro whose Feature merged by the Builds before and after the merge, and names one not linked', async () => {
		const host = new FakeCodeHost();
		const { one, two } = await opened(host);
		retros();
		host.merge(one, merging);
		await refreshPullStates({
			path: measuresPath(root),
			codeHost: host,
			urls: [one.url, two.url],
			now: at
		});
		const r = retrosOf(tab(panels(NO_HOST_YET)));
		expect(r).toContain('<h4><a class="open" href="/features/1?from=measures">#1');
		expect(r).toContain('<small>from <code>retro-2026-10-30</code>, merged Oct 30</small></h4>');
		// both Builds began before the merge, fewer than five, so counts alone; the after side has had under a day
		expect(r).toContain(
			'<th scope="col">Before <small>30 days, 2 Builds</small></th><th scope="col">After <small>under a day so far, 0 Builds</small></th>'
		);
		expect(r).toContain(
			'<tr><th scope="row">Sessions that failed or were handed back</th><td>0 of 2 Sessions</td><td>no Sessions</td><td class="change"></td></tr>'
		);
		expect(r).toContain(
			'<tr><th scope="row">A person&#39;s commits per merged pull request</th><td>0 commits, 1 merged</td><td>none merged</td><td class="change"></td></tr>'
		);
		expect(r).toContain(
			'<li><code>retro-2026-10-29</code> <code class="paste">nightjar create .factory/plans/retro-2026-10-29.md</code>'
		);
	});

	it('says no Retro Feature has merged yet', async () => {
		const host = new FakeCodeHost();
		await opened(host);
		retros();
		expect(retrosOf(tab(panels(NO_HOST_YET)))).toContain("No Retro's Feature has merged yet.");
		// a Code host that cannot say what merged measures none
		expect(retrosOf(tab(panels(NO_PULL_STATE)))).toContain(
			'Retros are measured from merges, and no Code host here can say which pull requests merged.'
		);
	});

	it('counts a Session by its kind of outcome, so none of its free text reaches the page', () => {
		mkdirSync(join(root, '.factory'), { recursive: true });
		record(ledgerFile(), {
			at: at.toISOString(),
			repo: 'o/app',
			feature: '1',
			ticket: '1',
			branch: 'factory/1-a',
			step: 'build',
			session: 's-1',
			costUsd: 1,
			outcome: '<img src=x onerror=alert(1)>'
		});
		const html = panels(NO_HOST_YET);
		expect(tab(html)).not.toContain('<img');
		expect(thirty(html)).toContain('<p class="meta sessions"><b>1 Session</b>: 1 done.');
	});
});

describe('the Measures tab of nightjar ui', () => {
	const get = async (path: string) => {
		const got = await fetch(`http://127.0.0.1:${String(ui?.port)}${path}`);
		return got.text();
	};
	// the tab as the page has it once it is open: the first event of the stream it then listens to
	const tabOpen = async () => {
		const events = await fetch(`http://127.0.0.1:${String(ui?.port)}/events?view=measures`);
		const reader: ReadableStreamDefaultReader<Uint8Array> = defined(
			events.body,
			'event stream'
		).getReader();
		const decoder = new TextDecoder();
		let text = '';
		while (!text.endsWith('\n\n')) {
			const { value, done } = await reader.read();
			if (done) break;
			text += decoder.decode(value, { stream: true });
		}
		await reader.cancel();
		return z.string().parse(JSON.parse(text.slice('data: '.length)));
	};

	it('sends the figures only to a page that has the tab open, and the Overview its line at once', async () => {
		await opened(new FakeCodeHost());
		ui = await startUi({ root, port: 0, now: () => at, alive: () => true });
		const page = await get('/');
		expect(page).toContain('<section id="measures-line">');
		expect(page).toContain(
			'<div class="measures"><h2 class="sr">Measures</h2><p class="empty">Loading the Measures</p></div>'
		);
		expect(page).not.toContain('<section class="mwin"');
		const open = await tabOpen();
		expect(open.match(/<section class="mwin" data-window="\d+"/g)).toHaveLength(3);
		expect(open).not.toContain('Loading the Measures');
		// the line reads the same either way
		const line = (html: string) =>
			html.split('<section id="measures-line">')[1]?.split('</section>')[0];
		expect(line(open)).toBe(line(page));
	});

	it('is a view of its own, with both costs and Autonomy read from the Code host', async () => {
		const host = new FakeCodeHost();
		const { one, two } = await opened(host);
		host.merge(one);
		host.merge(two);
		ui = await startUi({
			root,
			port: 0,
			now: () => at,
			alive: () => true,
			// late, so the page waits on the read as it does under load
			codeHost: () => slowly(host)
		});
		await vi.waitFor(async () => {
			expect(await tabOpen()).toMatch(term('Autonomy', '<dd><b>50%</b>'));
		}, READ_WAIT);
		const page = await tabOpen();
		expect(await get('/')).toContain('<a href="#measures" data-view="measures">Measures</a>');
		expect(page).toMatch(term('Spend per merged pull request', '<dd><b>$1.50</b>'));
		expect(page).toMatch(/<dt>Time to pull request<\/dt><dd><b>30 min<\/b>/);
		expect(page).toContain('<b>2 Sessions</b>: 2 done.');
	});

	it('shows the tab without autonomy, and says why, over a Code host without pullState', async () => {
		const host = new FakeCodeHost();
		await opened(host);
		ui = await startUi({
			root,
			port: 0,
			now: () => at,
			alive: () => true,
			codeHost: () => Promise.resolve({})
		});
		await vi.waitFor(async () => {
			expect(await tabOpen()).toContain('this Code host cannot say which pull requests merged');
		}, READ_WAIT);
		const page = await tabOpen();
		expect(page).not.toContain('>Autonomy</summary>');
		expect(page).toMatch(term('Median cost per pull request', '<dd><b>$1.50</b>'));
	});

	it('shows the tab, without autonomy, when the page is given no Code host', async () => {
		const host = new FakeCodeHost();
		await opened(host);
		ui = await startUi({ root, port: 0, now: () => at, alive: () => true });
		const page = await tabOpen();
		expect(page).toContain('<div class="measures">');
		expect(page).not.toContain('>Autonomy</summary>');
		expect(page).toContain('this page has no Code host');
		expect(measuresView(root, NO_CODE_HOST, at).note).toContain('no Code host');
		expect(measuresView(root, NO_CODE_HOST, at).note).not.toContain('pullState');
	});

	it('shows the Retros section, a Retro Feature measured once the Code host says it merged', async () => {
		const host = new FakeCodeHost();
		const { one } = await opened(host);
		retros();
		host.merge(one, merging);
		ui = await startUi({
			root,
			port: 0,
			now: () => at,
			alive: () => true,
			codeHost: () => Promise.resolve(host)
		});
		await vi.waitFor(async () => {
			expect(retrosOf(await tabOpen())).toContain(
				'<small>from <code>retro-2026-10-30</code>, merged Oct 30</small></h4>'
			);
		}, READ_WAIT);
		const r = retrosOf(await tabOpen());
		expect(r).toContain('After <small>under a day so far, 0 Builds</small>');
		expect(r).toContain('<li><code>retro-2026-10-29</code> <code class="paste">');
	});

	it('says what will fill the tab for a repo with no history', async () => {
		mkdirSync(join(root, '.factory'), { recursive: true });
		writeFileSync(ledgerFile(), '');
		ui = await startUi({ root, port: 0, now: () => at, alive: () => true });
		const page = await tabOpen();
		expect(page).toContain('No Session is recorded yet.');
	});
});
