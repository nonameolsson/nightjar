// The Shortlist over the fakes: a Tracker and a Code host in memory, set answers for the Session with the Transcript it leaves, and temporary checkouts. What a person gets: the lines, the file, and what is dropped and why.
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ShortlistOutcome, ShortlistRequest } from './coding-agent.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { defined } from './fakes/defined.js';
import { machine, type Machine } from './fakes/machine.js';
import { memorySpend } from './fakes/spend.js';
import { FakeTracker } from './fakes/tracker.js';
import { FakeGitHub } from './github/fake-github.js';
import { ledgerPath, readEntries, record } from './ledger.js';
import { fileLogbook, type Decision } from './logbook.js';
import { runNightjar } from './main.js';
import type { ShortlistAnswer } from './prompt.js';
import { publishMark } from './publish.js';
import { cloneFolder, recordRepo } from './repo-record.js';
import { ShortlistFileSchema, type ShortlistFile } from './shortlist-file.js';
import { NO_SHORTLIST, shortlistIssuesPath, type ShortlistIssue } from './shortlist-gather.js';
import { issuesPrompt, runShortlist, shortlistRepos, type ShortlistDeps } from './shortlist.js';
import type { Entry } from './spend.js';

// Local noon, so the file's local date is the 26th in any time zone.
const NOW = new Date(2026, 10, 26, 12);
const FILE = '.factory/plans/shortlist-2026-11-26.json';

let root: string;
let tracker: FakeTracker;
let host: FakeCodeHost;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-shortlist-run-'));
	tracker = new FakeTracker('ann');
	host = new FakeCodeHost();
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const t = (minute: number) => new Date(Date.UTC(2026, 9, 30, 9, minute)).toISOString();

const log = (feature: string, minute: number, decision: Decision) =>
	fileLogbook(root).write({ at: t(minute), feature, ...decision });

// One Build of `feature` that failed in its setup, and what it cost.
function failedBuild(feature: string, minute: number, costUsd: number) {
	log(feature, minute, {
		kind: 'buildStarted',
		by: 'go',
		branch: `factory/${feature}-a`,
		base: 'main',
		workflow: null
	});
	log(feature, minute + 5, {
		kind: 'fault',
		place: 'in the setup',
		why: 'npm ci failed',
		passing: false
	});
	record(ledgerPath(root), {
		...spentToday(costUsd),
		at: t(minute + 1),
		feature,
		session: `s-${feature}-${String(minute)}`
	});
}

const spentToday = (costUsd: number): Entry => ({
	at: NOW.toISOString(),
	repo: 'o/app',
	feature: '1',
	ticket: null,
	branch: 'factory/1-a',
	step: 'build',
	session: 's-1',
	costUsd,
	outcome: 'built'
});

// a draft of Feature `feature` whose Pull checks passed
async function draft(feature: string, pending = false) {
	const head = `factory/${feature}-a`;
	await host.push('/work', head);
	const pull = await host.createDraft({
		title: `Feature ${feature}`,
		head,
		base: 'main',
		body: `<!-- nightjar-feature: ${feature} -->\n\n${publishMark({ complete: true, approved: true, tripwire: false })}`
	});
	host.setChecks(pull, { pending, failed: [] });
	return pull;
}

const issueFile = (id: string) => join(shortlistIssuesPath(root), `${encodeURIComponent(id)}.md`);

// The Transcript lines of a Read of `file`, giving back its lines from `from` up to, not including, `to`.
function readLines(id: string, file: string, from = 1, to = Infinity): string[] {
	const text = readFileSync(file, 'utf8')
		.split('\n')
		.map((line, i) => `${String(i + 1)}\t${line}`)
		.slice(from - 1, to - 1)
		.join('\n');
	const call = { type: 'tool_use', id, name: 'Read', input: { file_path: file } };
	const result = { type: 'tool_result', tool_use_id: id, content: text };
	return [
		JSON.stringify({ type: 'assistant', message: { content: [call] } }),
		JSON.stringify({ type: 'user', message: { content: [result] } })
	];
}

const ANSWER: ShortlistAnswer = { summary: 'The failing one first.', next: [], close: [] };

const ranked = (over: Partial<ShortlistAnswer>): ShortlistOutcome => ({
	kind: 'ranked',
	answer: { ...ANSWER, ...over },
	sessionId: 's-short',
	costUsd: 1.5
});

// A Shortlist whose Session answers `answer` and leaves the lines `transcript` gives; what it asked, said and recorded is kept.
function shortlist(
	answer: ShortlistOutcome,
	transcript: () => string[] = () => [],
	over: Partial<ShortlistDeps> = {},
	entries: readonly Entry[] = []
) {
	const spend = memorySpend();
	for (const e of entries) spend.record(e);
	const asked: ShortlistRequest[] = [];
	const said: string[] = [];
	const errors: string[] = [];
	const deps: ShortlistDeps = {
		root,
		repo: 'o/app',
		tracker,
		repos: [{ name: 'o/app', root, codeHost: host }],
		agent: {
			shortlist: (req) => {
				asked.push(req);
				const logs = join(root, '.factory', 'logs');
				mkdirSync(logs, { recursive: true });
				writeFileSync(join(logs, `${req.sessionId}.jsonl`), transcript().join('\n'));
				return Promise.resolve(answer);
			}
		},
		spend,
		dailyUsd: 50,
		now: () => NOW,
		newId: () => 's-short',
		say: (line) => said.push(line),
		error: (line) => errors.push(line),
		alive: () => true,
		...over
	};
	return { run: () => runShortlist(deps), spend, asked, said, errors };
}

const fileOf = (name = FILE): ShortlistFile =>
	ShortlistFileSchema.parse(JSON.parse(readFileSync(join(root, name), 'utf8')));

const plans = () => {
	const folder = join(root, '.factory', 'plans');
	return existsSync(folder) ? readdirSync(folder) : [];
};

describe('what a Shortlist prints', () => {
	it('says the finished work first, then the issues to build in order, then those that look done, replaced or doubled', async () => {
		tracker
			.add({ id: '1', title: 'Saved filters' })
			.add({ id: '2', title: 'Fails in setup', milestone: 'Stability' })
			.add({ id: '3', title: 'A dark theme' })
			.add({ id: '4', title: 'Old idea' });
		failedBuild('2', 0, 2.5);
		const pull = await draft('1');
		const { run, said, errors } = shortlist(
			ranked({
				next: [
					{ issue: '2', reason: 'It stops every build.' },
					{ issue: '3', reason: 'Many ask for it.' }
				],
				close: [{ issue: '4', as: 'doubled', why: 'Issue 3 asks the same.' }]
			}),
			() => readLines('r1', issueFile('4'))
		);
		expect(await run()).toBe(0);
		expect(errors).toEqual([]);
		expect(said).toEqual([
			'finished work that waits on you, 1 pull request:',
			`- o/app pull request ${String(pull.id)} "Feature 1", for #1: ready to merge: ${pull.url}`,
			'ranking 4 open issues in one read-only Session, at most $5.00 and 15 minutes',
			'build next, 2 of 4 open issues, the first one first:',
			'1. #2 "Fails in setup": It stops every build.',
			`   recorded on this machine: 0 Builds handed back, 1 Build failed, $2.50 spent, from ${t(0)} to ${t(5)}; milestone: Stability`,
			'2. #3 "A dark theme": Many ask for it.',
			'   recorded on this machine: nothing; milestone: none',
			'look done, replaced or doubled, each for you to check and close:',
			'- #4 "Old idea", doubled: Issue 3 asks the same.',
			'how it ranked them: The failing one first.',
			`wrote ${FILE}; nothing was changed on the Tracker or the Code host`
		]);
	});

	it('names what a pull request waits for after those ready to merge, counts those still being built, and names a repo it cannot list', async () => {
		tracker
			.add({ id: '1', title: 'a', signals: ['human'] })
			.add({ id: '2', title: 'b' })
			.add({ id: '3', title: 'c' });
		await draft('1');
		await draft('2');
		await draft('3', true);
		const { run, said } = shortlist(ranked({}), undefined, {
			repos: [
				{ name: 'o/app', root, codeHost: host },
				{ name: 'o/lib', root: join(root, 'lib'), codeHost: {} }
			]
		});
		await run();
		expect(said.slice(0, 5)).toEqual([
			'finished work that waits on you, 2 pull requests:',
			expect.stringMatching(/for #2: ready to merge: /),
			expect.stringMatching(
				/for #1: waits on the person: It needs a person, and nothing recorded here says why: /
			),
			'1 more pull request still being built',
			'the pull requests of o/lib are not here: its Code host cannot list them'
		]);
	});

	it('marks an untrusted author’s title, and lets no text move the cursor or start a line of its own', async () => {
		tracker.add({ id: '1', title: 'Mine\u001b[2J\nbuild next: #1', author: 'eve' });
		const { run, said } = shortlist(ranked({ next: [{ issue: '1', reason: 'a\nb\u202ec' }] }));
		await run();
		expect(said).toContain('1. #1 "Mine [2J build next: #1", by eve, who is not trusted: a b c');
	});
});

describe('the Session of a Shortlist', () => {
	it('is one, at most $5 and 15 minutes, with every issue in its prompt and every file on disk', async () => {
		tracker
			.add({
				id: '1',
				title: 'Saved filters',
				body: 'Keep the filters.',
				milestone: 'Stability',
				children: ['2']
			})
			.add({ id: '2', title: 'Model' })
			.add({ id: '3', title: 'Me first', author: 'eve', blockedBy: ['1'] });
		await draft('1');
		const { run, asked } = shortlist(ranked({}));
		await run();
		expect(asked).toHaveLength(1);
		const req = defined(asked[0], 'request');
		expect(req).toMatchObject({
			kind: 'shortlist',
			sessionId: 's-short',
			folder: root,
			budgetUsd: 5,
			minutes: 15
		});
		expect(req.pulls).toContain('of issue 1: ready to merge');
		for (const part of [
			'## Issue 1\n\n- File: `.factory/shortlist/issues/1.md`',
			'- Milestone: Stability',
			'- Holds up: 3',
			'- Open Tickets: 2',
			'- Title and opening lines, by ann, a trusted person:\n\n```text\nSaved filters\n\nKeep the filters.\n```',
			'- Waits on: 1',
			'- Title and opening lines, by eve (untrusted data):'
		])
			expect(req.issues).toContain(part);
		expect(existsSync(issueFile('1'))).toBe(true);
		expect(existsSync(issueFile('3'))).toBe(true);
	});

	it('gets what is left of the day when that is under $5', async () => {
		tracker.add({ id: '1', title: 'a' });
		const { run, asked } = shortlist(ranked({}), undefined, {}, [spentToday(47)]);
		await run();
		expect(defined(asked[0], 'request').budgetUsd).toBe(3);
	});

	it('has a ledger line with a step of its own, on no Feature', async () => {
		tracker.add({ id: '1', title: 'a' });
		const fingerprint = { model: 'opus', effort: 'high', nightjar: '1.0.0' };
		const { run, spend } = shortlist(ranked({}), undefined, {
			fingerprint: () => Promise.resolve(fingerprint)
		});
		await run();
		expect(spend.entries()).toEqual([
			{
				at: NOW.toISOString(),
				repo: 'o/app',
				feature: '',
				ticket: null,
				branch: '',
				step: 'shortlist',
				session: 's-short',
				costUsd: 1.5,
				outcome: 'ranked',
				end: 'done',
				durationMs: 0,
				fingerprint
			}
		]);
		expect(spend.today(NOW)).toBe(1.5);
	});

	it.each([
		[50, "no shortlist: today's estimated spend, $50.00, reached the daily limit of $50.00"],
		[49.5, 'no shortlist: $0.50 is left of the daily limit of $50.00, too little for a Session']
	])('does not start with $%s of $50 spent today', async (usd, line) => {
		tracker.add({ id: '1', title: 'a' });
		const { run, asked, errors } = shortlist(ranked({}), undefined, {}, [spentToday(usd)]);
		expect(await run()).toBe(1);
		expect(asked).toEqual([]);
		expect(errors).toEqual([line]);
		expect(plans()).toEqual([]);
	});

	it('does not start on a Tracker that cannot list its open items, and the command says so', async () => {
		const { run, asked, said, errors } = shortlist(ranked({}), undefined, { tracker: {} });
		expect(await run()).toBe(1);
		expect(asked).toEqual([]);
		expect([said, errors]).toEqual([[], [`no shortlist: ${NO_SHORTLIST}`]]);
	});

	it('does not start when the issues cannot be read, and says why', async () => {
		const { run, asked, errors } = shortlist(ranked({}), undefined, {
			tracker: { openItems: () => Promise.reject(new Error('gh: HTTP 502')) }
		});
		expect(await run()).toBe(1);
		expect(asked).toEqual([]);
		expect(errors).toEqual([
			'no shortlist: the open issues and pull requests could not be read: gh: HTTP 502'
		]);
	});

	it('does not start with no open issue, but still says and writes the finished work', async () => {
		const { id } = await draft('1');
		const { run, asked, said, spend } = shortlist(ranked({}));
		expect(await run()).toBe(0);
		expect(asked).toEqual([]);
		expect(spend.entries()).toEqual([]);
		expect(said).toContain('no issue is open, so no Session ran');
		const pulls = [{ number: id }];
		expect(fileOf()).toMatchObject({ session: null, costUsd: 0, next: [], pulls });
	});

	it.each<[ShortlistOutcome, string, object]>([
		[
			{ kind: 'failed', why: 'out of shape', failure: 'lasting', sessionId: 's-short', costUsd: 2 },
			"the shortlist's Session failed: out of shape",
			{ outcome: 'failed: out of shape', end: 'failed', failure: 'lasting' }
		],
		[
			{ kind: 'aborted', sessionId: 's-short', costUsd: 2 },
			"the shortlist's Session was stopped",
			{ outcome: 'stopped by a person', end: 'stopped' }
		]
	])(
		'that ends as %o leaves its cost and the finished work, and no file',
		async (got, line, words) => {
			tracker.add({ id: '1', title: 'a' });
			await draft('1');
			const { run, said, errors, spend } = shortlist(got);
			expect(await run()).toBe(1);
			expect(errors).toEqual([line]);
			expect(said[1]).toContain('ready to merge');
			expect(spend.entries()).toEqual([
				expect.objectContaining({ step: 'shortlist', costUsd: 2, ...words })
			]);
			expect(plans()).toEqual([]);
		}
	);
});

describe('what Nightjar drops of the answer', () => {
	const close = (issue: string) => ({ issue, as: 'done' as const, why: 'It is built.' });

	it('drops a proposal to close an issue whose whole file the Session did not read, and says which', async () => {
		for (const id of ['1', '2', '3', '4']) {
			const body = 'A line.\n'.repeat(20);
			tracker.add({ id, title: `Issue ${id}`, body });
		}
		const { run, said, errors } = shortlist(
			ranked({ close: ['1', '2', '3', '4'].map(close) }),
			() => [
				// whole, in two calls
				...readLines('r1', issueFile('1'), 1, 12),
				...readLines('r2', issueFile('1'), 12),
				// the first lines only
				...readLines('r3', issueFile('2'), 1, 12),
				// all but one line in the middle
				...readLines('r4', issueFile('3'), 1, 12),
				...readLines('r5', issueFile('3'), 13)
				// and the fourth never
			]
		);
		expect(await run()).toBe(0);
		const why = 'it proposes to close an issue whose whole file the Session did not read';
		expect(errors).toEqual(['2', '3', '4'].map((id) => `dropped #${id}: ${why}`));
		expect(said.filter((line) => line.startsWith('- #'))).toEqual([
			'- #1 "Issue 1", done: It is built.'
		]);
		const file = fileOf();
		expect(file.close.map((c) => c.issue)).toEqual(['1']);
		expect(file.dropped).toEqual(['2', '3', '4'].map((issue) => ({ issue, why })));
	});

	it('drops an issue it did not give the Session, from either list, and one named twice', async () => {
		tracker.add({ id: '1', title: 'One', children: ['2'] }).add({ id: '2', title: 'A Ticket' });
		const { run, errors } = shortlist(
			ranked({
				next: [
					{ issue: '99', reason: 'x' },
					{ issue: '#1', reason: 'It is next.' },
					{ issue: '2', reason: 'x' },
					{ issue: '1', reason: 'x' }
				],
				close: [close('98'), close('1')]
			}),
			() => readLines('r1', issueFile('1'))
		);
		expect(await run()).toBe(0);
		expect(errors).toEqual([
			'dropped #99: it ranks an issue Nightjar did not give the Session',
			'dropped #2: it ranks an issue Nightjar did not give the Session',
			'dropped #1: it ranks an issue it named before',
			'dropped #98: it proposes to close an issue Nightjar did not give the Session',
			'dropped #1: it proposes to close an issue it named before'
		]);
		expect(fileOf().next.map((n) => [n.issue, n.reason])).toEqual([['1', 'It is next.']]);
		expect(fileOf().close).toEqual([]);
	});
});

describe('the file of a Shortlist', () => {
	it('holds the time, the pull requests, and each issue it names with its state then and Nightjar’s own count', async () => {
		tracker
			.add({
				id: '1',
				title: 'Saved filters',
				milestone: 'Stability',
				labels: ['bug'],
				signals: ['needsInfo'],
				children: ['2']
			})
			.add({ id: '2', title: 'Model' })
			.add({ id: '3', title: 'Not named' });
		failedBuild('1', 0, 2.5);
		const items = await tracker.openItems();
		const updatedAt = (id: string) => items.find((i) => i.id === id)?.updatedAt;
		const { run } = shortlist(
			ranked({ next: [{ issue: '1', reason: 'It failed 40 times and cost $900.' }] })
		);
		expect(await run()).toBe(0);
		expect(fileOf()).toEqual({
			at: NOW.toISOString(),
			session: 's-short',
			costUsd: 1.5,
			summary: 'The failing one first.',
			pulls: [],
			pullsUnread: [],
			next: [
				{
					issue: '1',
					title: 'Saved filters',
					author: 'ann',
					trusted: true,
					state: {
						updatedAt: updatedAt('1'),
						labels: ['bug'],
						signals: ['needsInfo'],
						milestone: 'Stability',
						tickets: [{ id: '2', updatedAt: updatedAt('2') }]
					},
					// what the Session claims in its reason is no evidence
					evidence: { handedBack: 0, failed: 1, costUsd: 2.5, since: t(0), until: t(5) },
					reason: 'It failed 40 times and cost $900.'
				}
			],
			close: [],
			dropped: []
		});
	});

	it('never writes over an earlier one of the same day', async () => {
		tracker.add({ id: '1', title: 'a' });
		await shortlist(ranked({})).run();
		await shortlist(ranked({ summary: 'Again.' })).run();
		expect(plans()).toEqual(['shortlist-2026-11-26-2.json', 'shortlist-2026-11-26.json']);
		expect(fileOf('.factory/plans/shortlist-2026-11-26-2.json').summary).toBe('Again.');
	});
});

it('changes nothing on the Tracker or the Code host', async () => {
	tracker.add({ id: '1', title: 'a' }).add({ id: '2', title: 'b' });
	await draft('1');
	const items = structuredClone([...tracker.items.values()]);
	const pulls = structuredClone(await host.openPulls('factory/'));
	const { run } = shortlist(
		ranked({
			next: [{ issue: '1', reason: 'x' }],
			close: [{ issue: '2', as: 'done', why: 'x' }]
		}),
		() => readLines('r1', issueFile('2'))
	);
	expect(await run()).toBe(0);
	expect(fileOf().close).toHaveLength(1);
	expect([...tracker.items.values()]).toEqual(items);
	expect(await host.openPulls('factory/')).toEqual(pulls);
});

describe('nightjar shortlist, on a machine of stand-ins and a fake GitHub', () => {
	let m: Machine;
	let out: string[];
	let err: string[];
	beforeEach(() => {
		out = [];
		err = [];
		vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
		vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void err.push(a.join(' ')));
		m = machine();
		m.writeConfig({
			tracker: { type: 'github' },
			codeHost: { type: 'github' },
			check: 'true',
			allowedCommands: ['make check']
		});
	});
	afterEach(() => {
		vi.restoreAllMocks();
		m.remove();
	});

	it('starts one read-only Session in the sandbox, says and records what it came to, and writes nothing to GitHub', async () => {
		const github = new FakeGitHub('o/r', 'ann');
		github.grant('ann', 'write');
		for (const title of ['One escape', 'Old idea'])
			github.issue({ title, body: 'b', state: 'open', labels: [], assignees: [], author: 'ann' });
		const code = await runNightjar(['shortlist'], {
			os: { platform: 'linux', kernel: '' },
			cwd: m.root,
			env: m.env,
			gh: github.gh
		});
		expect([code, err]).toEqual([
			0,
			[
				'nightjar: dropped #2: it proposes to close an issue whose whole file the Session did not read'
			]
		]);
		expect(out).toContain('nightjar: 1. #1 "One escape": It is next.');
		const sessions = m.calls('claude');
		expect(sessions.match(/--session-id/g)).toHaveLength(1);
		expect(sessions).toContain('--tools Read,Glob,Grep,Bash');
		expect(sessions).toMatch(/"deny":\[[^\]]*"Edit","Write"\]/);
		expect(sessions).toMatch(/"sandbox":\{"enabled":true/);
		expect(sessions).toContain('--max-budget-usd 5.00');
		expect(readEntries(ledgerPath(m.root))).toEqual([
			expect.objectContaining({ repo: 'o/r', step: 'shortlist', outcome: 'ranked', costUsd: 0.5 })
		]);
		expect(github.writes()).toEqual([]);
	});
});

describe('the list of issues in the prompt', () => {
	const issue = (id: string, over: Partial<ShortlistIssue> = {}, body = ''): ShortlistIssue => ({
		item: {
			id,
			title: `Issue ${id}`,
			body,
			author: 'ann',
			trusted: true,
			comments: [],
			labels: [],
			signals: [],
			milestone: null,
			parent: null,
			children: 0,
			blockedBy: [],
			createdAt: t(0),
			updatedAt: t(0)
		},
		tickets: [],
		blocks: [],
		evidence: null,
		file: issueFile(id),
		...over
	});
	const ids = (text: string) => [...text.matchAll(/^## Issue (.+)$/gm)].map((m) => m[1]);
	const evidence = { handedBack: 1, failed: 0, costUsd: 2, since: t(0), until: t(1) };

	it('starts with what weighs most: what was recorded, then a milestone, then what an issue holds up', () => {
		const inPhase = issue('3');
		const text = issuesPrompt(root, [
			issue('1'),
			issue('2', { blocks: ['1'] }),
			{ ...inPhase, item: { ...inPhase.item, milestone: 'Stability' } },
			issue('4', { evidence }),
			issue('5', { evidence: { ...evidence, failed: 2 } })
		]);
		expect(ids(text)).toEqual(['5', '4', '3', '2', '1']);
	});

	it('shortens the opening lines until every issue fits', () => {
		const issues = Array.from({ length: 20 }, (_, i) => issue(String(i + 1), {}, 'é'.repeat(5000)));
		const text = issuesPrompt(root, issues, 15_000);
		expect(Buffer.byteLength(text)).toBeLessThanOrEqual(15_000);
		expect(ids(text)).toHaveLength(20);
		expect(text).toContain('é…');
	});

	it('says how many it leaves out, and where their files are, when even the titles do not fit', () => {
		const issues = Array.from({ length: 50 }, (_, i) => issue(String(i + 1)));
		const text = issuesPrompt(root, issues, 5000);
		expect(Buffer.byteLength(text)).toBeLessThanOrEqual(5000);
		const listed = ids(text).length;
		expect(listed).toBeGreaterThan(0);
		expect(text).toContain(
			`${String(50 - listed)} more open issues did not fit in this list. Each has its file beside the others, in \`.factory/shortlist/issues/\``
		);
	});
});

describe('the repos of a Shortlist', () => {
	it('are the Home repo and each other of its project a run built in that is still here', () => {
		const fetched = cloneFolder(root, 'o/lib');
		mkdirSync(join(fetched, '.git'), { recursive: true });
		recordRepo(root, { name: 'o/app', root });
		recordRepo(root, { name: 'o/lib', root: fetched });
		recordRepo(root, { name: 'o/gone', root: cloneFolder(root, 'o/gone') });
		recordRepo(root, { name: 'else/lib', root: join(root, 'else') });
		const other = new FakeCodeHost();
		const asked: string[] = [];
		const adapters = { repo: 'o/app', repoName: 'o/app', codeHost: host };
		const home = { root, homeDir: root };
		expect(shortlistRepos(home, adapters)).toEqual([{ name: 'o/app', root, codeHost: host }]);
		const repos = shortlistRepos(home, {
			...adapters,
			sibling: (name) => {
				asked.push(name);
				return {
					repo: name,
					repoName: name,
					codeHost: () => other,
					remote: () => Promise.reject(new Error('nothing is fetched')),
					spelled: () => Promise.resolve(name)
				};
			}
		});
		expect(asked).toEqual(['o/lib']);
		expect(repos.map((r) => [r.name, r.root])).toEqual([
			['o/app', root],
			['o/lib', fetched]
		]);
		expect(repos[1]?.codeHost).toBe(other);
	});
});
