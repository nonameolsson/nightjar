// The drawer's content for each Feature on the Board: whose move it is, where it is, and the build in flight. Every spec draws the page in this process over a fake Tracker and a fake Code host, so none opens a port.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ownLogin } from './fakes/login.js';
import { featureMarker, markConflictsHandedOver } from './build.js';
import type { Pull } from './code-host.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { FakeTracker } from './fakes/tracker.js';
import { nextOf, noteWords, reviewWords, severalWords, tripwireWords } from './hand-back.js';
import { fileLogbook, type Decision } from './logbook.js';
import { fileSpend, ledgerPath } from './ledger.js';
import { REVIEW_READY } from './review-choices.js';
import { inline } from './markdown.js';
import { DEFAULT_SIGNAL_NAMES } from './signals.js';
import { readFactory } from './status-reader.js';
import { StatusFile } from './status.js';
import { renderPanels } from './ui.js';
import { NO_LINKS, type Links } from './ui-links.js';
import { pullsView, watchPulls, type PullsKnown } from './ui-pulls.js';
import {
	askedFirst,
	causeStep,
	changeHtml,
	conflictLink,
	conflictStep,
	conflictTaken,
	drawerIssues,
	failedChecksHtml,
	issuesSummary,
	moveHeadline,
	reasonHtml,
	trackHtml
} from './ui-drawer.js';
import { html } from './html.js';
import { STYLE } from './ui-style.js';
import { readUpcoming, type TrackerLists } from './ui-tracker.js';

// the machine's own Claude login and its Pause never reach a page
ownLogin();
let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-drawer-'));
});
afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

const at = new Date(Date.UTC(2026, 10, 10, 9, 0));
const minutesAgo = (m: number) => new Date(at.getTime() - m * 60_000).toISOString();
const ago = (days: number) => new Date(at.getTime() - days * 24 * 60 * 60_000).toISOString();

const links: Links = {
	...NO_LINKS,
	tracker: 'GitHub',
	issue: (id) => `https://github.com/o/app/issues/${id}`
};

const tracker = () => new FakeTracker('ann', () => at);
const mine = (
	t: FakeTracker,
	id: string,
	title: string,
	signals: 'go' | 'needsInfo' | null = null
) => t.add({ id, title, assignees: ['ann'], signals: signals === null ? [] : [signals] });

const read = async (t: FakeTracker): Promise<TrackerLists> => ({
	last: await readUpcoming({ tracker: t, person: 'ann' }, () => at),
	fault: null
});

const statusFile = (watching = false) =>
	new StatusFile({
		path: join(root, '.factory', 'status.json'),
		spend: fileSpend(ledgerPath(root)),
		now: () => at,
		pid: 42,
		dailyUsd: 8,
		watching
	});

// One look of the watch at `at`, over the Features the person has on their lists
async function look(host: FakeCodeHost, onLists: readonly string[]): Promise<PullsKnown> {
	const watch = watchPulls({
		root,
		codeHost: () => Promise.resolve(host),
		onLists: () => new Set(onLists),
		changed: () => {},
		every: () => () => {},
		now: () => at
	});
	await watch.looking();
	watch.stop();
	return watch.known();
}

// `opens`: the page reads the Tracker for the Feature panel
function page(lists: TrackerLists, known?: PullsKnown, opens = true): string {
	const view = readFactory(root, { now: () => at, alive: () => true });
	return renderPanels(
		root,
		view,
		links,
		lists,
		opens,
		undefined,
		known === undefined ? undefined : pullsView(root, known, at)
	);
}

const board = (html: string) => html.split('<div class="table">')[0] ?? '';

// One Feature's drawer content, as the page holds it: after the views, up to the next drawer
function drawerOf(html: string, id: string): string {
	const part = html.split('<div class="drawers" hidden>')[1]?.split(`<div data-drawer="${id}">`)[1];
	return part?.split('<div data-drawer=')[0] ?? '';
}

const drafted = (host: FakeCodeHost, feature: string): Promise<Pull> =>
	host.createDraft({
		title: `Feature ${feature}`,
		head: `factory/${feature}-x`,
		base: 'main',
		body: `Nightjar built #${feature}.\n\n${featureMarker(feature)}`
	});

const GREEN = { pending: false, failed: [] };

// the Standing the track marks as where the Feature is
const here = (drawer: string) =>
	/<li class="here(?: merged)?" aria-current="step"><i class="tm"><\/i>([^<]*)</.exec(drawer)?.[1];

// the words of the Standings the track marks as passed, and as ahead, in order
const marked = (drawer: string, place: 'passed' | 'ahead') => {
	const mark = new RegExp(`<li class="${place}"><i class="tm"></i>([^<]*)<span`, 'g');
	return [...drawer.matchAll(mark)].map((m) => m[1]);
};

// whose move the box's heading says it is, with what is left to do after it
const mover = (drawer: string) =>
	/<h3 class="mover[^"]*"[^>]*><i[^>]*><\/i><span>(?:<span[^>]*>)?([^<:]*)/.exec(drawer)?.[1];

describe('the drawer of each Feature', () => {
	it('says whose move it is and what the action is, and marks where the Feature is, in every Standing', async () => {
		const host = new FakeCodeHost();
		const open = await drafted(host, '5');
		host.setChecks(open, GREEN);
		const landed = await drafted(host, '9');
		await look(host, ['5', '9']);
		host.merge(landed, ago(2));
		const t = tracker();
		mine(t, '1', 'Shelved');
		mine(t, '2', 'Asked', 'needsInfo');
		mine(t, '3', 'Queued', 'go');
		mine(t, '5', 'Open one');
		t.add({ id: '9', title: 'Landed', assignees: ['ann'], open: false });
		statusFile().doing({
			kind: 'building',
			feature: '4',
			title: 'Building one',
			ticket: null,
			step: 'build',
			round: null,
			rounds: null,
			session: null,
			startedAt: minutesAgo(30)
		});
		const html = page(await read(t), await look(host, ['5', '9']));
		const you = 'Your move';
		const nightjar = 'Nightjar&#39;s move';
		const cases = [
			['1', 'Shelf', 'Yours to start', 'Nothing builds until you give it the Go.'],
			['3', 'Queue', nightjar, 'Nightjar builds it when a Slot is free: 1st in the Queue.'],
			['4', 'Building', nightjar, 'Nightjar is building it now.'],
			['2', 'Shelf', you, 'Nightjar could not go on without an answer: answer what it asked.'],
			['5', 'Pull request', 'Ready for your review', 'Review the pull request, then merge it.']
		] as const;
		for (const [id, standing, headline, action] of cases) {
			const drawer = drawerOf(html, id);
			expect(here(drawer), id).toBe(standing);
			// "Your move" is kept for the one Today counts there
			expect(mover(drawer), id).toBe(headline);
			expect(drawer, id).toContain(action);
		}
		// the action links are the card's own
		const go =
			'aria-label="Give the Go on GitHub: #1" data-place="tracker">Give the Go on GitHub</a>';
		expect(drawerOf(html, '1')).toContain(go);
		expect(drawerOf(html, '2')).toContain('>Answer</a>');
		expect(drawerOf(html, '5')).toContain('>Open pull request</a>');
		// nothing is left to do for a merged one
		const merged = drawerOf(html, '9');
		expect(here(merged)).toBe('Merged');
		// its current step is Merged's bare check, not the accent diamond every other Standing's current step wears
		expect(merged).toContain('<li class="here merged" aria-current="step">');
		for (const [id] of cases) expect(drawerOf(html, id), id).not.toContain('class="here merged"');
		expect(merged).toContain('Nothing left to do</h3>');
		expect(merged).not.toContain('Your move');
		expect(merged).not.toContain("Nightjar's move");
	});

	it('draws the track of the five stages in the order a Feature moves, the ones passed and the ones ahead told apart, and says beside the current one that it waits on the person', async () => {
		const t = tracker();
		mine(t, '2', 'Asked', 'needsInfo');
		const drawer = drawerOf(page(await read(t)), '2');
		expect(drawer).toContain('<ol class="track" aria-label="Where it is">');
		expect(here(drawer)).toBe('Shelf');
		// Waiting on you is no stage of its own: it is said of the stage the Feature stopped at
		expect(drawer).toContain('waiting on you</small>');
		expect(marked(drawer, 'passed')).toEqual([]);
		expect(marked(drawer, 'ahead')).toEqual(['Queue', 'Building', 'Pull request', 'Merged']);
		// a screen reader hears each one's place
		expect(drawer).toContain('<span class="sr">: where it is now</span>');
		expect(drawer).toContain('<span class="sr">: ahead</span>');
	});

	it('says Nightjar moves next in a pull request it still has work on, as its card does', async () => {
		const host = new FakeCodeHost();
		const running = await drafted(host, '5');
		host.setChecks(running, { pending: true, failed: [] });
		const t = tracker();
		mine(t, '5', 'Checking');
		statusFile(true).doing({ kind: 'idle', nextPollAt: at.toISOString() });
		const html = page(await read(t), await look(host, ['5']));
		const drawer = drawerOf(html, '5');
		expect(mover(drawer)).toBe('Nightjar&#39;s move');
		expect(drawer).toContain('Nightjar still has work on it');
		expect(html).toContain('class="mover nightjar"');
	});

	it('says that Nightjar is off or stopped, and how to start it, where it would else promise a build', async () => {
		const t = tracker();
		mine(t, '1', 'Shelved');
		mine(t, '3', 'Queued', 'go');
		const lists = await read(t);
		// no status file: nothing runs
		const off = page(lists);
		const queued = drawerOf(off, '3');
		expect(mover(queued)).toBe('Start Nightjar');
		expect(queued).toContain('Nightjar is off, so it builds this only once you start it.');
		expect(queued).toContain('It is 1st in the Queue.');
		expect(queued).toContain('data-copy="nightjar --watch"');
		expect(queued).not.toContain('when a Slot is free');
		expect(drawerOf(off, '1')).toContain('Nightjar is off, so the build starts once you start it.');
		// a run whose process is gone
		statusFile(true).doing({ kind: 'idle', nextPollAt: at.toISOString() });
		const stopped = renderPanels(
			root,
			readFactory(root, { now: () => at, alive: () => false }),
			links,
			lists
		);
		expect(drawerOf(stopped, '3')).toContain('Nightjar stopped, so it builds this only once');
		expect(mover(drawerOf(stopped, '3'))).toBe('Start Nightjar');
	});

	it('holds the build in flight in the drawer of the Feature a Slot holds, and in no other', async () => {
		statusFile().doing({
			kind: 'building',
			feature: '4',
			title: 'Building one',
			ticket: '7',
			step: 'build',
			round: 1,
			rounds: 2,
			session: null,
			startedAt: minutesAgo(30),
			tickets: [{ id: '7', title: 'First ticket', state: 'building' }]
		});
		const t = tracker();
		mine(t, '1', 'Shelved');
		const html = page(await read(t));
		const building = drawerOf(html, '4');
		expect(building).toContain('<aside class="detail" aria-label="Building now">');
		expect(building).toContain('First ticket');
		expect(building).toContain('data-since');
		expect(drawerOf(html, '1')).not.toContain('<aside');
		// the Board holds no panel: the drawer's content comes after the views, hidden until a title opens it
		expect(board(html)).not.toContain('<aside');
		expect(board(html)).not.toContain('has-detail');
		expect(html).toContain('<div class="drawers" hidden>');
	});

	it('opens from the title of every card, and reads the spec and Tickets from the Tracker only where the page reads it', async () => {
		const t = tracker();
		mine(t, '1', 'Shelved');
		statusFile().doing({
			kind: 'building',
			feature: '4',
			title: 'Building one',
			ticket: null,
			step: 'build',
			round: null,
			rounds: null,
			session: null,
			startedAt: minutesAgo(30)
		});
		const reads = page(await read(t), undefined, true);
		const quiet = page(await read(t), undefined, false);
		const button = (id: string, data: string) =>
			`<button type="button" class="open" data-feature="${id}"${data} aria-haspopup="dialog" aria-controls="feature"`;
		for (const id of ['1', '4']) {
			expect(board(reads)).toContain(button(id, ' data-read'));
			expect(board(quiet)).toContain(button(id, ''));
		}
		expect(quiet).not.toContain('data-read');
		// its Logbook is a click away with or without a read of the Tracker
		for (const html of [quiet, reads])
			expect(drawerOf(html, '1')).toMatch(/href="\/features\/1"[^>]*>Open the Feature page<\/a>/);
	});

	it('keeps one drawer per Feature, titled with its id and title', async () => {
		const t = tracker();
		mine(t, '1', 'Shelved <b>');
		const drawer = drawerOf(page(await read(t)), '1');
		expect(drawer).toContain('<h2 class="dt">');
		expect(drawer).toContain('Shelved &#60;b&#62;</h2>');
		expect(page(await read(t)).split('<div data-drawer="1">')).toHaveLength(2);
	});
});

describe('the failed Pull checks', () => {
	const failed = [{ check: 'lint', job: '', step: '' }];

	it('draws nothing where no read has a failed check', () => {
		expect(String(failedChecksHtml(undefined))).toBe('');
		expect(String(failedChecksHtml({ failed: [] }))).toBe('');
	});

	it('says a commit no read names is not known, and calls a published pull request by that name', () => {
		const said = String(failedChecksHtml({ failed, nightjarHead: false, draft: false }));
		expect(said).toContain('on a commit not known');
		expect(said).toContain('it leaves the pull request to you');
	});

	it('says it is not known whose the commit is where the Code host could not tell', () => {
		const said = String(failedChecksHtml({ failed, head: 'abc1234def5678' }));
		expect(said).toContain("It is not known whether its head commit is Nightjar's.");
		expect(said).not.toContain('will not fix');
		const known = String(failedChecksHtml({ failed, head: 'abc1234def5678', nightjarHead: true }));
		expect(known).not.toContain('not known');
	});
});

describe('the move of a step', () => {
	it('says a Review with no pull request in the words of its row, never sending a person to one', () => {
		const at = { open: [], go: {}, page: html`/features/5` };
		const said = (pull?: string) =>
			causeStep({ cause: 'review' }, { ...at, ...(pull === undefined ? {} : { pull }) }).body ?? '';
		expect(said()).toContain('Settle what the Review left open');
		expect(said()).not.toContain('pull request');
		expect(said('https://github.com/o/app/pull/5')).toContain('on the pull request');
	});
});

describe('a hand-back whose comment says what to do', () => {
	const pull = { id: 7, url: 'https://github.com/o/app/pull/7' };
	const facts = {
		tickets: { built: 4, total: 4 },
		lone: false,
		pull,
		signals: DEFAULT_SIGNAL_NAMES
	};
	const choices = [
		{ letter: 'A', label: 'Keep it', consequence: 'Nothing changes.', recommended: true }
	];
	const guarded = { kind: 'path', file: 'package.json', content: 'abc', guard: 'check' } as const;
	const stops = [
		{
			stop: 'a guarded file',
			words: tripwireWords(facts, [guarded], null),
			step: { cause: 'tripwire', tripwires: [{ file: 'package.json', content: 'abc' }] },
			open: []
		},
		{
			stop: 'a question from the Review',
			words: reviewWords(facts, {
				issues: [{ fix: 'person', choices }],
				end: { kind: 'person' },
				atLimit: false
			}),
			step: { cause: 'review', issues: [0] },
			open: [{ text: 'keep it?', fix: 'person', choices, question: 'comment:1' }]
		},
		{
			stop: 'a Review that still asks for changes',
			words: reviewWords(facts, {
				issues: [{ fix: 'agent' }],
				end: { kind: 'exhausted', rounds: 3 },
				atLimit: false
			}),
			step: { cause: 'review', issues: [0] },
			open: [{ text: 'the token is logged', fix: 'agent' }],
			// with only the Go left, the card says so in one line, and the drawer keeps the options
			card: REVIEW_READY
		},
		{
			stop: 'a note to read',
			words: noteWords({ lone: false, pull }),
			step: { cause: 'note', workflow: 'exploration' },
			open: []
		}
	] as const;

	it.each(stops)(
		'says each sentence of the comment in the drawer, and every option on the card or that only the Go is left: $stop',
		async ({ words, step, open, ...stop }) => {
			const next = nextOf(words);
			statusFile().happened({
				kind: 'needs-info',
				feature: '5',
				ticket: null,
				why: 'it stopped',
				next: [...next],
				cause: step.cause,
				open: [...open],
				steps: [step]
			});
			const t = tracker();
			mine(t, '5', 'Handed', 'needsInfo');
			const html = page(await read(t));
			const drawer = drawerOf(html, '5');
			for (const line of next) expect(drawer).toContain(`<p class="dline">${inline(line)}</p>`);
			const card = board(html);
			const listed = words.kind === 'options' ? next : next.slice(0, 1);
			if ('card' in stop) expect(card).toContain(stop.card);
			else for (const line of listed) expect(card).toContain(inline(line));
			expect(card).not.toContain('**');
		}
	);
});

describe('why the build stopped', () => {
	const log = 'The check `npm test` is red.\n FAIL  src/a.spec.ts\n  got <b> `x\n';

	it('folds what the first line does not hold behind Full reason in the drawer', () => {
		expect(reasonHtml(log, '5')).toBe(
			'<p class="cause">The check <code>npm test</code> is red.</p><details class="raw" data-key="drawer-why-5"><summary>Full reason</summary><pre class="log-box">The check `npm test` is red.\n<span class="tx-err" title="looks like an error"><i class="tx-fail" aria-hidden="true"></i><span class="sr">looks like an error: </span> FAIL  src/a.spec.ts</span>\n  got &#60;b&#62; `x</pre></details>'
		);
		const long = reasonHtml('x'.repeat(200), '5');
		expect(long).toContain(`<p class="cause">${'x'.repeat(159)}…</p>`);
		expect(long).toContain(`<summary>Full reason</summary><p>${'x'.repeat(200)}</p>`);
	});

	it('stands whole and open on the factory, in one box, and a short one is the same line in both', () => {
		const open = reasonHtml(log, '5', 'Last recorded: ', true);
		expect(open).toMatch(/^<div class="cause whole" id="why-5" tabindex="0" role="region"/);
		expect(open).toContain(
			'>Last recorded: The check <code>npm test</code> is red.\n<pre class="log-box"><span class="tx-err" title="looks like an error"><i class="tx-fail" aria-hidden="true"></i><span class="sr">looks like an error: </span> FAIL  src/a.spec.ts</span>\n  got &#60;b&#62; `x</pre></div>'
		);
		expect(reasonHtml('x'.repeat(200), '5', '', true)).toContain(`>${'x'.repeat(200)}</div>`);
		const short = '<p class="cause">it is red</p>';
		expect([reasonHtml('it is red', '5'), reasonHtml('it is red', '5', '', true)]).toEqual([
			short,
			short
		]);
		expect(reasonHtml(' \n', '5', '', true)).toBe('');
	});
});

describe('the steps of the box', () => {
	const choices = [
		{ letter: 'A', label: 'Keep it', consequence: 'Nothing changes.', recommended: true }
	];

	it('says for each of several steps the line its comment has for it, and how to restart', async () => {
		const open = [{ text: 'keep it?', fix: 'person', choices, question: 'comment:1' }] as const;
		const words = severalWords(
			{
				tickets: { built: 1, total: 1 },
				lone: false,
				pull: { id: 7, url: 'https://github.com/o/app/pull/7' },
				signals: DEFAULT_SIGNAL_NAMES,
				review: { issues: [{ fix: 'person', choices }], end: { kind: 'person' } }
			},
			[{ cause: 'review' }, { cause: 'note' }],
			'human'
		);
		const next = nextOf(words);
		statusFile().happened({
			kind: 'needs-info',
			feature: '5',
			ticket: null,
			why: 'it stopped',
			next: [...next],
			cause: 'review',
			open: [...open],
			steps: [
				{ cause: 'review', issues: [0] },
				{ cause: 'note', workflow: 'exploration' }
			]
		});
		const t = tracker();
		mine(t, '5', 'Handed', 'needsInfo');
		const html = page(await read(t));
		const drawer = drawerOf(html, '5');
		// the page's own Give the Go stands where the comment says how to restart
		for (const line of words.lines) {
			expect(drawer).toContain(`<p class="dline">${inline(line)}</p>`);
		}
		const card = board(html);
		expect(card).toContain(inline(words.lines[0] ?? ''));
		expect(card).not.toContain('**');
	});
	const review = {
		text: 'keep `quick.spec.ts`, or loosen it?',
		fix: 'person',
		axis: 'spec',
		path: 'src/quick.spec.ts',
		choices,
		question: 'comment:1'
	} as const;
	// #5's draft was handed back over a Review question and a Tripwire, and conflicts with its base; the page takes calls and gives the Go where `writes`
	const handed = async (writes: boolean, files = ['package.json']) => {
		const host = new FakeCodeHost();
		host.setConflict(await drafted(host, '5'), 'yes');
		statusFile().happened({
			kind: 'needs-info',
			feature: '5',
			ticket: null,
			why: 'its Review left issues for a person to settle',
			next: ['Settle the issue on the pull request.'],
			cause: 'review',
			open: [
				{
					text: 'the token is logged',
					fix: 'agent',
					axis: 'standards',
					path: 'src/a.ts',
					line: 41
				},
				review
			],
			steps: [
				{ cause: 'review', issues: [0, 1] },
				{ cause: 'tripwire', tripwires: files.map((file) => ({ file, content: 'abc' })) }
			]
		});
		const t = tracker();
		mine(t, '5', 'Handed', 'needsInfo');
		const known = await look(host, ['5']);
		const view = readFactory(root, { now: () => at, alive: () => true });
		return drawerOf(
			renderPanels(
				root,
				view,
				writes ? { ...links, canCall: true } : links,
				await read(t),
				true,
				undefined,
				pullsView(root, known, at)
			),
			'5'
		);
	};
	const names = (drawer: string) =>
		[...drawer.matchAll(/<p class="dname">(.*?)<\/p>/g)].map((m) =>
			(m[1] ?? '').replace(/<[^>]*>/g, '').trim()
		);

	it('numbers every step in the order the row says them, the conflict among them and the Go last, and never says to merge', async () => {
		const drawer = await handed(true);
		expect(names(drawer)).toEqual([
			'Pick a Choice',
			'Keep or undo package.json',
			'Merge the base branch in conflict',
			'Give the Go'
		]);
		expect(drawer).toContain('Your move: 3 steps, then the Go');
		expect(drawer).toContain('The Go comes after the steps above.');
		expect(drawer).not.toContain('then merge it');
		expect(drawer).not.toContain('merge it as it stands');
	});

	it('gives Keep and Undo in place where the page takes the call, and says how to lift the Tripwire elsewhere', async () => {
		const takes = await handed(true);
		expect(takes).toContain('data-tripwire-call="keep" data-file="package.json"');
		expect(takes).toContain('data-call-said="/features/5/tripwire"');
		// each of two files has its own line, right under its own buttons
		const two = await handed(true, ['package.json', 'tsconfig.json']);
		expect(
			[...two.matchAll(/<div class="dfile">.*?<\/p><\/div>/g)].map(([file]) =>
				[...file.matchAll(/data-(tripwire-call|call-said)="[^"]*" data-file="([^"]*)"/g)].map((m) =>
					m.slice(1)
				)
			)
		).toEqual(
			['package.json', 'tsconfig.json'].map((file) => [
				['tripwire-call', file],
				['tripwire-call', file],
				['call-said', file]
			])
		);
		const reads = await handed(false);
		expect(reads).not.toContain('data-tripwire-call');
		expect(reads).toContain('name the file in the Feature, which lifts its Tripwire');
	});

	it('draws the change itself under its sign, what is left out of it, and an empty file in words', () => {
		const line = (op: 'add' | 'remove' | 'same', text: string) => ({ op, text });
		const change = {
			kind: 'changed',
			added: 1,
			removed: 1,
			lines: [
				{ op: 'skipped', n: 4 },
				line('remove', 'a <b>'),
				line('add', 'c'),
				line('same', 'd')
			],
			more: 2
		} as const;
		const drawn = changeHtml('package.json', change, true);
		expect(drawn).toContain('1 line added, 1 removed');
		expect([...drawn.matchAll(/<span[^>]*>([^<]*)<\/span>/g)].map((m) => m[1])).toEqual([
			'4 lines the same',
			'- a &#60;b&#62;',
			'+ c',
			'  d'
		]);
		expect(drawn).toContain('aria-label="The change to package.json"');
		expect(drawn).toContain('and 2 more changed lines, which See the change shows.');
		expect(changeHtml('package.json', change, false)).toContain('and 2 more changed lines.');
		const empty = { kind: 'added', added: 0, removed: 0, lines: [], more: 0 } as const;
		expect(changeHtml('a', empty, true)).toBe(
			'<div class="gchange"><p class="dline">A new file, empty</p></div>'
		);
	});

	it('says that every issue left is a Session’s to fix, on a page whose steps hold the person’s', () => {
		const open = [{ text: 'a', fix: 'agent', axis: 'standards' }] as const;
		expect(drawerIssues('1', open, undefined)).not.toContain('A Session can fix · ');
		const named = drawerIssues('1', open, undefined, true);
		expect(named).toContain('1 a Session can fix');
		expect(named).toContain('A Session can fix · Standards');
	});

	it('asks first for the first step still to do, else for its headline, and for nothing where the move is not the person’s', () => {
		const box = { who: 'you', headline: 'Your move: 2 steps', facts: [], foot: [] } as const;
		const steps = [{ name: html`one`, state: 'done' }, { name: html`<code>two</code>` }] as const;
		expect(askedFirst({ ...box, asks: true, steps })).toBe('<code>two</code>');
		expect(askedFirst({ ...box, asks: true })).toBe('Your move: 2 steps');
		expect(askedFirst({ ...box, steps })).toBeNull();
	});

	it('names the branch of a conflict, and leads to where it is settled', async () => {
		expect(await handed(true)).toContain('Merge the base into <code>factory/5-x</code>');
		const github = conflictStep('https://github.com/o/app/pull/7', undefined);
		expect(github.acts).toContain('href="https://github.com/o/app/pull/7/conflicts"');
		expect(github.acts).toContain('>Resolve on GitHub</a>');
		const azure = 'https://dev.azure.com/o/app/_git/app/pullrequest/7';
		expect(conflictStep(azure, undefined).acts).toContain(`href="${azure}"`);
		expect(conflictStep(undefined, undefined).acts).toBe('');
		// one Nightjar resolves still leads there, as a link in its line and no button
		const words = 'Nightjar resolves the conflict';
		const taken = conflictTaken(words, 'https://github.com/o/app/pull/7');
		expect(taken).toContain('<a class="ext" href="https://github.com/o/app/pull/7/conflicts"');
		expect(taken).toContain('>resolve it on GitHub</a>');
		expect(conflictTaken(words, azure)).toContain('>settle it yourself</a>');
	});

	// #5 was handed back with two Open issues a Session can fix and a guarded file its person kept, and its draft conflicts; `conflicts` is factory.json's setting, and `after` changes the draft before the page reads it
	const leftToNightjar = async (
		conflicts: boolean,
		after: (host: FakeCodeHost, pull: Pull) => void = () => {}
	) => {
		writeFileSync(
			join(root, 'factory.json'),
			JSON.stringify({
				tracker: { type: 'github', repo: 'o/app' },
				codeHost: { type: 'github', repo: 'o/app' },
				check: 'npm test',
				allowedCommands: ['npm test'],
				conflicts: { enabled: conflicts }
			})
		);
		const host = new FakeCodeHost();
		const pull = await drafted(host, '5');
		host.setConflict(pull, 'yes');
		after(host, pull);
		const back: Omit<Extract<Decision, { kind: 'handed' }>, 'kind' | 'to'> = {
			why: 'its Review still asks for changes',
			cause: 'review',
			open: [
				{ text: 'the token is logged', fix: 'agent', axis: 'standards' },
				{ text: 'no test for an expired state', fix: 'agent', axis: 'spec' }
			],
			steps: [
				{ cause: 'review', issues: [0, 1] },
				{ cause: 'tripwire', tripwires: [{ file: 'package.json', content: 'abc' }] }
			]
		};
		statusFile().happened({ kind: 'needs-info', feature: '5', ticket: null, ...back });
		fileLogbook(root).write({
			kind: 'handed',
			feature: '5',
			to: 'needsInfo',
			at: minutesAgo(5),
			...back
		});
		fileLogbook(root).write({
			kind: 'tripwireCall',
			feature: '5',
			file: 'package.json',
			content: 'abc',
			call: 'keep',
			by: 'ann',
			at: at.toISOString()
		});
		const t = tracker();
		mine(t, '5', 'Handed', 'needsInfo');
		const known = await look(host, ['5']);
		return drawerOf(page(await read(t), known), '5');
	};

	it('counts no step for what Nightjar does by itself, says it over the steps, and fills the Go', async () => {
		const drawer = await leftToNightjar(true);
		expect(names(drawer)).toEqual(['Keep or undo package.json Done', 'Give the Go']);
		expect(drawer).toContain('Your move: give the Go');
		expect(drawer).toContain('A Session fixes the 2 Open issues, then the Review runs again.');
		expect(drawer.split('<ol class="dsteps"')[0]).toContain(
			'Nightjar resolves the conflict, while <code>nightjar --watch</code> runs. You can also '
		);
		expect(drawer).toContain('class="act ext go" data-alone');
		expect(drawer).toContain('2 a Session can fix');
		// the kept file says who kept it, and no longer why it was asked
		expect(drawer).toContain('Kept by ann');
		expect(drawer).not.toContain('The branch changes a guarded file');
	});

	it('keeps the conflict a step where no Conflict fix takes it: the setting off, a person engaged, or the pass gave up', async () => {
		const drawers = [
			await leftToNightjar(false),
			await leftToNightjar(true, (host, pull) => host.engage(pull)),
			await leftToNightjar(true, (host, pull) => {
				host.pulls = host.pulls.map((p) =>
					p.id === pull.id ? { ...p, body: markConflictsHandedOver(p.body) } : p
				);
			})
		];
		for (const drawer of drawers) {
			expect(names(drawer)).toContain('Merge the base branch in conflict');
			expect(drawer).toContain('Your move: 1 step, then the Go');
			expect(drawer).not.toContain('Nightjar resolves the conflict');
			expect(drawer).not.toContain('data-alone');
		}
	});

	it('says what a Go does while the Feature still waits on others, and offers it all the same', async () => {
		statusFile().happened({
			kind: 'needs-info',
			feature: '5',
			ticket: null,
			why: 'its Tickets wait on other Features: #7, #8',
			next: ['Give #7 the Go.'],
			cause: 'question',
			blocking: ['7', '8']
		});
		const t = tracker();
		mine(t, '5', 'Waits', 'needsInfo');
		const lists = await read(t);
		const waitingOn = (ids: readonly string[]) =>
			drawerOf(
				page({
					...lists,
					last: lists.last === null ? null : { ...lists.last, blocking: new Map([['5', ids]]) }
				}),
				'5'
			);
		const both = waitingOn(['7', '8']);
		expect(both).toContain(
			'Give it once one of Features #7 and #8 has merged: until then, Nightjar hands the Feature straight back.'
		);
		expect(both).toContain('Give the Go on GitHub</a>');
		// one merged, so some of its Tickets may build
		expect(waitingOn(['8'])).toContain(
			'Tickets of it wait on Feature #8: a new build leaves those'
		);
		expect(waitingOn([])).toContain('Once it merges, a new build takes the Feature on.');
	});

	it('lists the Open issues under the box, the person’s first, with code set as code', async () => {
		const drawer = await handed(true);
		expect(drawer.indexOf('class="dsteps"')).toBeLessThan(drawer.indexOf('class="dissues"'));
		const issues = drawer.split('class="dissues"')[1]?.split('</section>')[0] ?? '';
		expect(issues).toContain('<small>1 yours, 1 a Session can fix</small>');
		expect(issues.indexOf('quick.spec.ts')).toBeLessThan(issues.indexOf('the token is logged'));
		expect(issues).toContain('keep <code>quick.spec.ts</code>, or loosen it?');
		expect(issues).toContain('<code>src/a.ts:41</code>');
		expect(issues).not.toContain('`');
	});

	it('counts in the headline only what is left to do', () => {
		const todo = { name: html`one` };
		const done = { name: html`two`, state: 'done' } as const;
		expect(moveHeadline([todo, done], true)).toBe('Your move: 1 step, then the Go');
		expect(moveHeadline([todo, todo], false)).toBe('Your move: 2 steps');
		expect(moveHeadline([done], true)).toBe('Your move: give the Go');
	});

	it('says in the head who clears the Open issues, and on each line its axis', () => {
		const agent = (axis: 'spec' | 'standards') => ({ text: 'x', fix: 'agent', axis }) as const;
		expect(issuesSummary([agent('standards'), agent('spec')])).toBe('2 a Session can fix');
		expect(issuesSummary([{ text: 'y', fix: 'person' }])).toBe('1 yours');
		expect(drawerIssues('5', [agent('standards')], undefined)).toContain(
			'<span class="diwhere">Standards</span>'
		);
		expect(drawerIssues('5', [], undefined)).toBe('');
	});

	it('marks the pull request a person is to act on as where the Feature is, not as passed', () => {
		const words = {
			shelf: 'Shelf',
			queue: 'Queue',
			building: 'Building',
			pull: 'Pull request',
			merged: 'Merged'
		};
		const track = trackHtml('pull', true, words);
		expect(here(track)).toBe('Pull request');
		expect(marked(track, 'passed')).toEqual(['Shelf', 'Queue', 'Building']);
		expect(track).toContain('waiting on you');
		expect(trackHtml('pull', false, words)).not.toContain('waiting on you');
	});
});

describe('the drawer’s stylesheet', () => {
	const rule = (selector: string) =>
		STYLE.split('\n').find((l) => l.startsWith(`${selector} {`)) ?? '';

	it('slides in over the columns from the right and takes no room from them', () => {
		const drawer = rule('#feature');
		// a panel of its own, inset 8px from the window's edges as the content panel is
		expect(drawer).toContain('inset: 8px 8px 8px auto');
		expect(drawer).toContain('max-width: calc(100% - 16px)');
		// no column beside the Mats any more
		expect(STYLE).not.toContain('has-detail');
		expect(rule('.detail')).not.toContain('sticky');
	});

	it('draws the three places of the track in three shapes, in tokens only', () => {
		expect(rule('.track .passed .tm')).toContain('border-radius: 50%');
		expect(STYLE).toMatch(/\.track \.passed \.tm::after \{[^}]*rotate\(45deg\)/);
		expect(rule('.track .here .tm')).toContain('border-radius: 2px');
		expect(rule('.track .here .tm')).toContain('rotate(45deg)');
		expect(rule('.track .ahead .tm')).toContain('dashed');
		expect(rule('.track li.here')).toContain('font-weight: 600');
		for (const s of ['.move', '.track .passed .tm', '.track .here .tm', '.track .ahead .tm'])
			expect(rule(s), s).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
	});

	it('keeps the mark of where the Feature is in a forced palette, which drops its fill', () => {
		const forced =
			/@media \(forced-colors: active\) \{\n\t\/\* the icons[^]*?\n\}/.exec(STYLE)?.[0] ?? '';
		expect(forced).toMatch(/\.track \.here \.tm[^{]*\{ background-color: CanvasText/);
	});

	it('keeps the drawer’s controls at 24px, and 44px where the pointer is coarse', () => {
		const coarse = STYLE.split('@media (pointer: coarse) {')[1]?.split('\n}')[0] ?? '';
		for (const s of ['button.close', 'a.open', 'a.act', '.cost summary', '.dimore a']) {
			const base = new RegExp(`${s.replace('.', '\\.')}[^{]*\\{[^}]*min-height: 24px`);
			expect(STYLE, s).toMatch(base);
			expect(coarse, s).toContain(s);
		}
		expect(coarse).toContain('min-height: 44px');
	});

	it('shows the Feature’s own title once: the fetched panel’s is hidden under the drawer’s', () => {
		expect(rule('#feature-body > h2')).toContain('display: none');
	});
});

describe('where a conflict is settled', () => {
	it('is GitHub’s own page for it, else the pull request, and nowhere without a web address', () => {
		expect(conflictLink('https://github.com/o/app/pull/9')).toMatchObject({
			href: 'https://github.com/o/app/pull/9/conflicts',
			words: 'Resolve on GitHub'
		});
		const other = 'https://example.test/pullrequest/9';
		expect(conflictLink(other)).toMatchObject({ href: other, words: 'See the conflict' });
		expect(conflictLink(undefined)).toBeNull();
		expect(conflictLink('javascript:alert(1)')).toBeNull();
	});
});
