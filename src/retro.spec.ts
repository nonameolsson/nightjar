// The Retro over a fake Coding agent and the in-memory ledger: what it reads, what it spends, and what it writes.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { RetroOutcome, RetroRequest } from './coding-agent.js';
import { makeFeature } from './create.js';
import { readFeatureFile } from './feature-file.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { memorySpend } from './fakes/spend.js';
import { FakeTracker } from './fakes/tracker.js';
import { GitHubCodeHost } from './github/code-host.js';
import { FakeGitHub } from './github/fake-github.js';
import { fileLogbook, type LogbookEntry } from './logbook.js';
import {
	RetroRecordSchema,
	type RetroFindings,
	type RetroRecord,
	type ReviewAxis
} from './prompt.js';
import { failuresIn, isFailure, retroName, runRetro, type RetroDeps } from './retro.js';
import { readRetroRecord, writeRetroRecord } from './retro-record.js';
import type { Entry } from './spend.js';

const NOW = new Date('2026-11-26T12:00:00Z');
const DAY_MS = 86_400_000;
const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();

let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-retro-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const entry = (over: Partial<Entry> = {}): Entry => ({
	at: ago(DAY_MS),
	repo: 'o/app',
	feature: '1',
	ticket: '2',
	branch: 'factory/1-one-escape',
	step: 'build',
	session: 's-1',
	costUsd: 1.5,
	outcome: 'failed: it ran past 60 minutes',
	failure: 'budget',
	...over
});

type Issue = Extract<LogbookEntry, { kind: 'review' }>['issues'][number];
const issue = (problem: string, over: Partial<Issue> = {}): Issue => ({
	file: 'src/a.ts',
	line: 1,
	problem,
	fix: 'agent',
	...over
});
const days = (n: number) => ago(n * DAY_MS);
// Logbook entries of Feature 3 unless named, `n` days before NOW
const started = (n: number, feature = '3'): LogbookEntry => ({
	at: days(n),
	feature,
	kind: 'buildStarted',
	by: 'go',
	branch: `factory/${feature}-x`,
	workflow: null
});
const review = (
	n: number,
	axis: ReviewAxis | undefined,
	issues: Issue[],
	feature = '3'
): LogbookEntry => ({
	at: days(n),
	feature,
	kind: 'review',
	...(axis === undefined ? {} : { axis }),
	verdict: issues.length === 0 ? 'approve' : 'changes',
	summary: null,
	issues
});
const declinedBy = (
	n: number,
	declined: (Issue & { reason: string })[],
	feature = '3'
): LogbookEntry => ({
	at: days(n),
	feature,
	kind: 'reviewRound',
	round: 1,
	end: 'fixed',
	declined: declined.map(({ file, line, problem, axis, reason }) => ({
		file,
		...(line === undefined ? {} : { line }),
		problem,
		...(axis === undefined ? {} : { axis }),
		reason
	}))
});
const logbook = (entries: readonly LogbookEntry[]) => {
	const book = fileLogbook(root);
	for (const e of entries) book.write(e);
};

const FILE = `# Name the check in CLAUDE.md

The Sessions could not find the check.

## Ticket 1: Name the check in CLAUDE.md

### Acceptance criteria

- [ ] CLAUDE.md names the check
`;

// FILE as the Retro writes it for NOW: Nightjar's marker at the end of the Feature's body
const FILE_WITH_MARKER = FILE.replace(
	'The Sessions could not find the check.\n',
	'The Sessions could not find the check.\n\n<!-- nightjar:retro=retro-2026-11-26 -->\n'
);

const noFindings: RetroFindings = { evidence: [], proposals: [], forNightjar: '' };

const proposed: RetroOutcome = {
	kind: 'proposed',
	summary: 'Name the check.',
	featureFile: FILE,
	findings: noFindings,
	sessionId: 's-retro',
	costUsd: 0.75
};

const nothing: RetroOutcome = {
	kind: 'nothing',
	summary: 'Each was a network fault.',
	findings: noFindings,
	sessionId: 's-retro',
	costUsd: 0.25
};

// The record a Retro of NOW wrote under `name`, read by its schema.
const recordOf = (name: string) =>
	RetroRecordSchema.parse(
		JSON.parse(readFileSync(join(root, '.factory', 'retros', `${name}.json`), 'utf8'))
	);

// A Retro over `entries`, whose Session answers `answer`; what it asked, said and recorded is kept.
function retro(
	entries: readonly Entry[],
	answer: RetroOutcome | ((req: RetroRequest) => RetroOutcome) = proposed,
	over: Partial<RetroDeps> = {}
) {
	const spend = memorySpend();
	for (const e of entries) spend.record(e);
	const asked: RetroRequest[] = [];
	const said: string[] = [];
	const errors: string[] = [];
	const waits: number[] = [];
	// each fetch of the base, and whether the Session had started by then
	const fetched: { readonly beforeSession: boolean }[] = [];
	const deps: RetroDeps = {
		root,
		repo: 'o/app',
		agent: {
			retro: (req) => {
				asked.push(req);
				return Promise.resolve(typeof answer === 'function' ? answer(req) : answer);
			}
		},
		spend,
		dailyUsd: 50,
		now: () => NOW,
		newId: () => 's-retro',
		say: (line) => said.push(line),
		error: (line) => errors.push(line),
		sleep: (ms) => {
			waits.push(ms);
			return Promise.resolve();
		},
		codeHost: new FakeCodeHost(),
		baseBranch: 'main',
		fetchBase: () => {
			fetched.push({ beforeSession: asked.length === 0 });
			return Promise.resolve(null);
		},
		...over
	};
	return { run: () => runRetro(deps), spend, asked, said, errors, waits, fetched };
}

describe('which Sessions a Retro reads', () => {
	it.each([
		['failed: it ran past 60 minutes', true],
		['questions, round 1', true],
		['round 2 gave up', true],
		['looks: blocked', true],
		['pull checks 1 failed: it reached its budget', true],
		['built', false],
		['approve', false],
		['paused: the daily limit', false],
		['stopped by a person', false],
		['failed: stopped by a person', false]
	])('%s: %s', (outcome, read) => {
		expect(isFailure(entry({ outcome, failure: undefined }))).toBe(read);
	});

	it.each([
		['failed', true],
		['gaveUp', true],
		['questions', true],
		['done', false],
		['paused', false],
		['stopped', false]
	] as const)('reads a line by its `end` %s whatever its words say: %s', (end, read) => {
		expect(isFailure(entry({ outcome: 'odd', failure: undefined, end }))).toBe(read);
	});

	it('reads a line with a failure whatever its outcome says, and never a Retro or a Survey', () => {
		expect(isFailure(entry({ outcome: 'odd', failure: 'lasting' }))).toBe(true);
		expect(isFailure(entry({ step: 'retro', outcome: 'failed: x' }))).toBe(false);
		expect(isFailure(entry({ step: 'survey', outcome: 'failed: x' }))).toBe(false);
	});

	it('reads the last 30 days only, oldest first', () => {
		const old = entry({ session: 'old', at: ago(31 * DAY_MS) });
		const a = entry({ session: 'a', at: ago(2 * DAY_MS) });
		const b = entry({ session: 'b' });
		const built = entry({ session: 'c', outcome: 'built', failure: undefined });
		expect(failuresIn([old, a, built, b], NOW).map((e) => e.session)).toEqual(['a', 'b']);
	});
});

describe('nightjar retro', () => {
	it('starts no Session and says so when nothing failed, no Review raised an issue, no Preflight asked and nothing was corrected in 30 days', async () => {
		const built = entry({ outcome: 'built', failure: undefined });
		logbook([
			started(40),
			// an issue older than the window, a Review with none and a buildable Preflight are nothing to read
			review(31, 'standards', [issue('old')]),
			review(1, 'spec', []),
			{ at: days(1), feature: '3', kind: 'preflight', answer: 'buildable' }
		]);
		const { run, asked, said, spend } = retro([built]);
		expect(await run()).toBe(0);
		expect(asked).toEqual([]);
		expect(said).toEqual([
			"no Session failed or was handed back, no Review raised an issue, no Preflight asked a question or said out of reach and no pull request of Nightjar's merged with a Correction in the last 30 days, so the retro has nothing to read and started no Session"
		]);
		expect(spend.entries()).toHaveLength(1);
	});

	it('records on the ledger line what the Session ran under', async () => {
		const fingerprint = { model: 'opus', effort: 'high', nightjar: '1.0.0' };
		const { run, spend } = retro([entry()], proposed, {
			fingerprint: () => Promise.resolve(fingerprint)
		});
		await run();
		expect(spend.entries().at(-1)).toMatchObject({ step: 'retro', fingerprint });
	});

	it('hands one Session each failure with its ref and the end of its Transcript, at $5 and 15 minutes', async () => {
		mkdirSync(join(root, '.factory', 'logs'), { recursive: true });
		const text = { type: 'text', text: 'No check.' };
		const said = { type: 'assistant', message: { content: [text] } };
		writeFileSync(join(root, '.factory', 'logs', 's-1.jsonl'), `${JSON.stringify(said)}\n`);
		const { run, asked } = retro([entry()]);
		await run();
		expect(asked).toHaveLength(1);
		expect(asked[0]).toMatchObject({
			kind: 'retro',
			sessionId: 's-retro',
			folder: root,
			budgetUsd: 5,
			minutes: 15,
			days: 30,
			more: 0
		});
		expect(asked[0]?.failures).toEqual([
			{
				ref: 'F1',
				session: 's-1',
				at: entry().at,
				feature: '1',
				ticket: '2',
				step: 'build',
				outcome: 'failed: it ran past 60 minutes',
				costUsd: 1.5,
				transcript: '.factory/logs/s-1.jsonl',
				tail: 'No check.'
			}
		]);
	});

	describe('the failed Tool calls by class', () => {
		const assistant = (content: object[]) =>
			JSON.stringify({ type: 'assistant', message: { content } });
		const user = (content: object[]) => JSON.stringify({ type: 'user', message: { content } });
		const words = (text: string) => assistant([{ type: 'text', text }]);
		let ids = 0;
		// one Bash Tool call and what came back
		const bash = (command: string, out: string, failed: boolean) => {
			ids += 1;
			const id = `t${String(ids)}`;
			return [
				assistant([{ type: 'tool_use', id, name: 'Bash', input: { command } }]),
				user([
					{
						type: 'tool_result',
						tool_use_id: id,
						content: out,
						...(failed ? { is_error: true } : {})
					}
				])
			];
		};
		const edit = (file: string) => {
			ids += 1;
			const id = `t${String(ids)}`;
			return [
				assistant([
					{
						type: 'tool_use',
						id,
						name: 'Edit',
						input: { file_path: file, old_string: 'a', new_string: 'b' }
					}
				]),
				user([
					{
						type: 'tool_result',
						tool_use_id: id,
						content: '<tool_use_error>String to replace not found in file.</tool_use_error>',
						is_error: true
					}
				])
			];
		};
		const PORT = 'Exit code 1\nError: listen EPERM: operation not permitted 127.0.0.1:4000';
		// a spec that opens a port and is refused, then another command that works: the Session went another way
		const refusedThenWorked = () => [
			...bash('npm test', PORT, true),
			...bash('git status', 'clean', false)
		];
		const write = (session: string, lines: readonly string[]) => {
			mkdirSync(join(root, '.factory', 'logs'), { recursive: true });
			writeFileSync(join(root, '.factory', 'logs', `${session}.jsonl`), `${lines.join('\n')}\n`);
		};
		// the oldest first: F1 is s-1
		const five = Array.from({ length: 5 }, (_, i) =>
			entry({ session: `s-${String(i + 1)}`, at: ago((5 - i) * 1000) })
		);

		it('counts them per class over every Session of the window, recovered and not apart, with the three Sessions that hold the most, and counts the Sessions with no Transcript', async () => {
			write('s-1', [words('Go.'), ...refusedThenWorked(), words('Done.')]);
			write('s-2', [
				words('Go.'),
				...refusedThenWorked(),
				...refusedThenWorked(),
				...refusedThenWorked(),
				...edit('src/a.ts'),
				words('Done.')
			]);
			write('s-3', [words('Go.'), ...refusedThenWorked(), ...refusedThenWorked(), words('Done.')]);
			// no words after its Tool calls: they are in its last Passage, which recovers nothing
			write('s-4', [words('Go.'), ...refusedThenWorked(), ...refusedThenWorked()]);
			// s-5 has no Transcript on this machine
			// s-ok ended well, so it is not listed, yet its recovered failures count, by its Session id
			write('s-ok', [
				words('Go.'),
				...refusedThenWorked(),
				...refusedThenWorked(),
				...refusedThenWorked(),
				...refusedThenWorked(),
				words('Done.')
			]);
			const ok = entry({ session: 's-ok', at: ago(500), outcome: 'done' });
			const { failure: _, ...well } = ok;
			const { run, asked } = retro([...five, well]);
			await run();
			expect(asked[0]?.failures.map((f) => f.session)).not.toContain('s-ok');
			expect(asked[0]?.failureCounts).toEqual({
				read: 5,
				left: 1,
				classes: [
					{
						class: 'sandbox',
						recovered: 10,
						unrecovered: 2,
						sessions: 5,
						top: [
							{ ref: null, session: 's-ok', recovered: 4, unrecovered: 0 },
							{ ref: 'F2', session: 's-2', recovered: 3, unrecovered: 0 },
							{ ref: 'F3', session: 's-3', recovered: 2, unrecovered: 0 }
						]
					},
					{
						class: 'edit missed',
						recovered: 0,
						unrecovered: 1,
						sessions: 1,
						top: [{ ref: 'F2', session: 's-2', recovered: 0, unrecovered: 1 }]
					}
				]
			});
		});

		it('leaves the caps and the window as they were, and counts the failed Sessions older than the 20 listed, but none from before the window', async () => {
			const many = Array.from({ length: 22 }, (_, i) =>
				entry({ session: `s-${String(i)}`, at: ago((22 - i) * 1000) })
			);
			// s-0 and s-1 are older than the 20 listed; s-old is older than the window
			for (const s of ['s-0', 's-1', 's-2', 's-old'])
				write(s, [words('Go.'), ...refusedThenWorked(), words('Done.')]);
			const old = entry({ session: 's-old', at: ago(31 * DAY_MS) });
			const { run, asked } = retro([old, ...many]);
			await run();
			expect(asked[0]?.failures).toHaveLength(20);
			expect(asked[0]?.more).toBe(2);
			expect(asked[0]?.failureCounts).toMatchObject({
				read: 3,
				left: 19,
				classes: [
					{
						class: 'sandbox',
						recovered: 3,
						sessions: 3,
						top: [
							{ ref: null, session: 's-0' },
							{ ref: null, session: 's-1' },
							{ ref: 'F1', session: 's-2' }
						]
					}
				]
			});
		});

		it('says none were counted when no listed Session has a Transcript here, and none failed when its Tool calls did not', async () => {
			const none = retro([entry()]);
			await none.run();
			expect(none.asked[0]?.failureCounts).toEqual({ read: 0, left: 1, classes: [] });
			write('s-1', [words('Go.'), ...bash('git status', 'clean', false), words('Done.')]);
			const clean = retro([entry()]);
			await clean.run();
			expect(clean.asked[0]?.failureCounts).toEqual({ read: 1, left: 0, classes: [] });
		});
	});

	it("keeps a Helper's Moves in a failure's Transcript tail apart, marked as the Helper's", async () => {
		mkdirSync(join(root, '.factory', 'logs'), { recursive: true });
		const line = (parent: string | null, ...content: object[]) =>
			JSON.stringify({ type: 'assistant', parent_tool_use_id: parent, message: { content } });
		const agent = { type: 'tool_use', id: 'a1', name: 'Agent', input: { description: 'read log' } };
		const lines = [
			line(null, { type: 'text', text: 'Handing the log off.' }, agent),
			line('a1', { type: 'text', text: 'FAIL x' }),
			line(null, { type: 'text', text: 'Fixing x.' })
		];
		writeFileSync(join(root, '.factory', 'logs', 's-1.jsonl'), `${lines.join('\n')}\n`);
		const { run, asked } = retro([entry()]);
		await run();
		expect(asked[0]?.failures[0]?.tail).toBe(
			['Handing the log off.', 'Agent: read log', '[Helper] FAIL x', 'Fixing x.'].join('\n')
		);
	});

	it('lists the latest 20 failures and counts the rest', async () => {
		const many = Array.from({ length: 23 }, (_, i) =>
			entry({ session: `s-${String(i)}`, at: ago((23 - i) * 1000) })
		);
		const { run, asked } = retro(many);
		await run();
		const listed = asked[0]?.failures ?? [];
		expect(listed.slice(0, 2).map((f) => [f.ref, f.session])).toEqual([
			['F1', 's-3'],
			['F2', 's-4']
		]);
		expect(listed.at(-1)?.ref).toBe('F20');
		expect(listed).toHaveLength(20);
		expect(asked[0]?.more).toBe(3);
	});

	it('writes the Feature file under .factory/plans, which nightjar create reads, and records its cost', async () => {
		const { run, spend, said } = retro([entry()]);
		expect(await run()).toBe(0);
		const text = readFileSync(join(root, '.factory', 'plans', 'retro-2026-11-26.md'), 'utf8');
		expect(text).toBe(FILE_WITH_MARKER);
		expect(readFeatureFile(text).feature.title).toBe('Name the check in CLAUDE.md');
		expect(said).toContain(
			'wrote .factory/plans/retro-2026-11-26.md: Name the check in CLAUDE.md, 1 Ticket'
		);
		expect(said).toContain(
			'read it, then make it with: nightjar create .factory/plans/retro-2026-11-26.md'
		);
		expect(spend.entries().at(-1)).toEqual({
			at: NOW.toISOString(),
			repo: 'o/app',
			feature: '',
			ticket: null,
			branch: '',
			step: 'retro',
			session: 's-retro',
			costUsd: 0.75,
			outcome: 'proposed',
			end: 'done',
			durationMs: 0
		});
		// the Retro's own cost counts against the day
		expect(spend.today(NOW)).toBe(0.75);
	});

	it('never writes over an earlier Retro of the same day, its Feature file or its record', () => {
		expect(retroName(root, NOW)).toBe('retro-2026-11-26');
		mkdirSync(join(root, '.factory', 'plans'), { recursive: true });
		writeFileSync(join(root, '.factory', 'plans', 'retro-2026-11-26.md'), 'edited');
		expect(retroName(root, NOW)).toBe('retro-2026-11-26-2');
		mkdirSync(join(root, '.factory', 'retros'), { recursive: true });
		writeFileSync(join(root, '.factory', 'retros', 'retro-2026-11-26-2.json'), '{}');
		expect(retroName(root, NOW)).toBe('retro-2026-11-26-3');
	});

	it('records a second Retro of the day as -2, after one that proposed nothing', async () => {
		expect(await retro([entry()], nothing).run()).toBe(0);
		const { run, said } = retro([entry()]);
		expect(await run()).toBe(0);
		expect(recordOf('retro-2026-11-26').outcome).toBe('nothing');
		expect(recordOf('retro-2026-11-26-2')).toMatchObject({
			outcome: 'proposed',
			plan: '.factory/plans/retro-2026-11-26-2.md'
		});
		expect(said).toContain('recorded what it found in .factory/retros/retro-2026-11-26-2.json');
		expect(existsSync(join(root, '.factory', 'plans', 'retro-2026-11-26-2.md'))).toBe(true);
		expect(existsSync(join(root, '.factory', 'plans', 'retro-2026-11-26.md'))).toBe(false);
	});

	it('records each ref with its Session id, time and the category the answer gave it', async () => {
		const a = entry({ session: 'a', at: ago(2 * DAY_MS) });
		const b = entry({ session: 'b' });
		const findings: RetroFindings = {
			evidence: [
				{ ref: 'F1', category: 'ticket gaps' },
				{ ref: 'F2', category: 'none' },
				{ ref: 'F9', category: 'navigation' }
			],
			proposals: [
				{
					title: 'Name the check',
					category: 'navigation',
					severity: 'high',
					evidence: ['F1', 'F9']
				}
			],
			forNightjar: ''
		};
		const { run } = retro([a, b], { ...proposed, findings });
		expect(await run()).toBe(0);
		expect(readRetroRecord(root, 'retro-2026-11-26')).toEqual({
			at: NOW.toISOString(),
			session: 's-retro',
			window: { from: ago(30 * DAY_MS), to: NOW.toISOString(), days: 30 },
			outcome: 'proposed',
			summary: 'Name the check.',
			evidence: [
				{ ref: 'F1', source: 'failure', id: 'a', at: a.at, category: 'ticket gaps' },
				{ ref: 'F2', source: 'failure', id: 'b', at: b.at, category: 'none' }
			],
			// a ref the prompt never gave is no evidence
			proposals: [
				{ title: 'Name the check', category: 'navigation', severity: 'high', evidence: ['F1'] }
			],
			forNightjar: '',
			plan: '.factory/plans/retro-2026-11-26.md'
		});
	});

	it('records a ref the answer left unlabelled with no category', async () => {
		const { run } = retro([entry()], nothing);
		await run();
		expect(recordOf('retro-2026-11-26').evidence).toEqual([
			{ ref: 'F1', source: 'failure', id: 's-1', at: entry().at, category: null }
		]);
	});

	it('warns, naming each ref, when the answer leaves a listed ref without a label', async () => {
		const { run, said } = retro([entry()], nothing);
		await run();
		expect(said).toContain(
			'the Session gave no category to F1, so the record keeps it unlabelled and the "Did the last Retro help?" counts leave it out'
		);
	});

	it('says nothing of labels when every listed ref has one', async () => {
		const { run, said } = retro([entry()], {
			...nothing,
			findings: { ...noFindings, evidence: [{ ref: 'F1', category: 'none' }] }
		});
		await run();
		expect(said.some((line) => line.includes('gave no category'))).toBe(false);
	});

	it("puts the For Nightjar text in the Feature file's body, under its own heading", async () => {
		const forNightjar = 'The skill never asks for a criterion on errors (F1).';
		const { run } = retro([entry()], {
			...proposed,
			findings: { ...noFindings, forNightjar }
		});
		expect(await run()).toBe(0);
		const text = readFileSync(join(root, '.factory', 'plans', 'retro-2026-11-26.md'), 'utf8');
		const plan = readFeatureFile(text);
		expect(plan.feature.body).toBe(
			`The Sessions could not find the check.\n\n## For Nightjar\n\n${forNightjar}\n\n<!-- nightjar:retro=retro-2026-11-26 -->`
		);
		expect(plan.tickets.map((t) => t.title)).toEqual(['Name the check in CLAUDE.md']);
		expect(recordOf('retro-2026-11-26').forNightjar).toBe(forNightjar);
	});

	it('records the For Nightjar text of a Retro that proposes nothing, and writes no Feature file', async () => {
		const forNightjar = 'The Ticket contract names no criterion for errors.';
		const { run } = retro([entry()], { ...nothing, findings: { ...noFindings, forNightjar } });
		expect(await run()).toBe(0);
		expect(recordOf('retro-2026-11-26')).toMatchObject({ outcome: 'nothing', forNightjar });
		expect(existsSync(join(root, '.factory', 'plans'))).toBe(false);
	});

	it('gets what is left of the day when that is under $5', async () => {
		const today = entry({ at: NOW.toISOString(), outcome: 'built', failure: undefined });
		const { run, asked } = retro([entry(), { ...today, costUsd: 48 }]);
		await run();
		expect(asked[0]?.budgetUsd).toBe(2);
	});

	it('starts no Session once the day has reached its limit', async () => {
		const today = entry({ at: NOW.toISOString(), costUsd: 50 });
		const { run, asked, errors } = retro([today]);
		expect(await run()).toBe(1);
		expect(asked).toEqual([]);
		expect(errors).toEqual([
			"no retro: today's estimated spend, $50.00, reached the daily limit of $50.00"
		]);
	});

	it('writes the file and names each fault when the answer is no Feature file nightjar create takes', async () => {
		const tracker = new FakeTracker();
		const bad: RetroOutcome = { ...proposed, featureFile: '# A title\n\nNo Ticket.' };
		const { run, errors } = retro([entry()], bad, {
			create: { writer: tracker, go: 'factory-go' }
		});
		expect(await run()).toBe(1);
		expect(errors).toEqual([
			'wrote .factory/plans/retro-2026-11-26.md, but nightjar create would refuse it:',
			'.factory/plans/retro-2026-11-26.md: the file holds no Ticket; start each with "## Ticket 1: Title"'
		]);
		expect(existsSync(join(root, '.factory', 'plans', 'retro-2026-11-26.md'))).toBe(true);
		expect(tracker.items.size).toBe(0);
	});

	it('with --create, makes the Feature with no Signal and its Tickets ready', async () => {
		const tracker = new FakeTracker();
		const { run, said } = retro([entry()], proposed, {
			create: { writer: tracker, go: 'factory-go' }
		});
		expect(await run()).toBe(0);
		expect(tracker.items.get('1')).toMatchObject({
			title: 'Name the check in CLAUDE.md',
			signals: [],
			assignees: []
		});
		expect(tracker.items.get('2')?.signals).toEqual(['ready']);
		expect(said).toContain(
			'#1 carries no Signal: assign it to yourself and give it the Go (factory-go) to build it.'
		);
	});

	it('with --create, records the Feature’s id in the Retro’s record', async () => {
		const tracker = new FakeTracker();
		const { run } = retro([entry()], proposed, {
			create: { writer: tracker, go: 'factory-go' }
		});
		expect(await run()).toBe(0);
		expect(recordOf('retro-2026-11-26').feature).toBe('1');
		expect(tracker.items.get('1')?.body).toContain('<!-- nightjar:retro=retro-2026-11-26 -->');
	});

	it('records no Feature until one is made from the file, and records it when nightjar create makes it later', async () => {
		expect(await retro([entry()]).run()).toBe(0);
		expect(recordOf('retro-2026-11-26')).not.toHaveProperty('feature');
		const text = readFileSync(join(root, '.factory', 'plans', 'retro-2026-11-26.md'), 'utf8');
		const made = await makeFeature(new FakeTracker(), readFeatureFile(text), () => undefined, root);
		expect(recordOf('retro-2026-11-26').feature).toBe(made.feature);
	});

	it('adds its own marker, never the Session’s, to the Feature file', async () => {
		const own = '<!-- nightjar:retro=retro-2020-01-01 -->';
		const sneaky = FILE.replace('check.\n', `check.\n\n${own}\n`);
		expect(await retro([entry()], { ...proposed, featureFile: sneaky }).run()).toBe(0);
		const text = readFileSync(join(root, '.factory', 'plans', 'retro-2026-11-26.md'), 'utf8');
		expect(text).toBe(FILE_WITH_MARKER);
	});
	it('writes no Feature file when the Session proposes nothing, only its record with the summary', async () => {
		const { run, said, spend } = retro([entry()], {
			...nothing,
			findings: { ...noFindings, evidence: [{ ref: 'F1', category: 'none' }] }
		});
		expect(await run()).toBe(0);
		expect(said).toEqual([
			expect.stringMatching(/^reading 1 failed/),
			'the retro proposes no change: Each was a network fault.',
			'recorded what it found in .factory/retros/retro-2026-11-26.json'
		]);
		expect(existsSync(join(root, '.factory', 'plans'))).toBe(false);
		expect(recordOf('retro-2026-11-26')).toMatchObject({
			outcome: 'nothing',
			summary: 'Each was a network fault.'
		});
		expect(recordOf('retro-2026-11-26')).not.toHaveProperty('plan');
		const last = spend.entries().at(-1);
		expect(last).toMatchObject({ step: 'retro', outcome: 'nothing to propose', costUsd: 0.25 });
	});

	it('tries again after a Passing fault, each Try on a Session of its own, and writes the later proposal', async () => {
		let ids = 0;
		const { run, asked, spend, waits } = retro(
			[entry()],
			(req) =>
				req.sessionId === 's-1'
					? {
							kind: 'failed',
							why: 'overloaded',
							failure: 'passing',
							sessionId: req.sessionId,
							costUsd: 0.5
						}
					: { ...proposed, sessionId: req.sessionId },
			{ newId: () => `s-${String((ids += 1))}` }
		);
		expect(await run()).toBe(0);
		expect(waits).toEqual([30_000]);
		expect(asked.map((r) => [r.sessionId, r.budgetUsd])).toEqual([
			['s-1', 5],
			['s-2', 4.5]
		]);
		expect(existsSync(join(root, '.factory', 'plans', 'retro-2026-11-26.md'))).toBe(true);
		expect(
			spend
				.entries()
				.slice(1)
				.map((e) => [e.session, e.outcome, e.failure])
		).toEqual([
			['s-1', 'failed: overloaded', 'passing'],
			['s-2', 'proposed', undefined]
		]);
	});

	it('fails when every Try ends on a Passing fault, naming each reason', async () => {
		const { run, errors, waits } = retro([entry()], (req) => ({
			kind: 'failed',
			why: 'overloaded',
			failure: 'passing',
			sessionId: req.sessionId,
			costUsd: 0.1
		}));
		expect(await run()).toBe(1);
		expect(waits).toEqual([30_000, 120_000]);
		expect(errors).toEqual([
			"the retro's Session failed: try 1: overloaded; try 2: overloaded; try 3: overloaded"
		]);
	});

	it('records a Session that failed, with why, and writes no file', async () => {
		const failed: RetroOutcome = {
			kind: 'failed',
			why: 'it reached its budget',
			failure: 'budget',
			sessionId: 's-retro',
			costUsd: 3
		};
		const { run, errors, spend } = retro([entry()], failed);
		expect(await run()).toBe(1);
		expect(errors).toEqual(["the retro's Session failed: it reached its budget"]);
		expect(spend.entries().at(-1)).toMatchObject({
			step: 'retro',
			outcome: 'failed: it reached its budget',
			failure: 'budget',
			costUsd: 3
		});
		expect(existsSync(join(root, '.factory', 'plans'))).toBe(false);
		expect(existsSync(join(root, '.factory', 'retros'))).toBe(false);
	});
});

describe("the Review's issues a Retro reads", () => {
	it('starts a Session on Review issues alone, each once with how it ended in its build, newest first', async () => {
		const declined = issue('B is wrong', { line: 2 });
		logbook([
			started(5),
			review(4, 'standards', [issue('A'), declined, issue('C', { fix: 'person', line: 3 })]),
			review(4, 'spec', [issue('E', { file: 'src/e.ts' })]),
			declinedBy(3.5, [{ ...declined, axis: 'standards', reason: 'B is right as it stands' }]),
			// an axis that did not finish says nothing of what was fixed
			{
				at: days(3.2),
				feature: '3',
				kind: 'review',
				axis: 'standards',
				verdict: null,
				summary: null,
				issues: []
			},
			review(3, 'standards', [issue('C', { fix: 'person', line: 3 }), issue('D')]),
			review(3, 'spec', [])
		]);
		const { run, asked, said } = retro([]);
		expect(await run()).toBe(0);
		expect(said[0]).toBe(
			'reading 0 failed or handed-back Sessions, 5 Review issues, 0 Preflight answers and 0 Corrections of the last 30 days in one read-only Session, at most $5.00 and 15 minutes'
		);
		expect(asked).toHaveLength(1);
		const listed = asked[0]?.issues ?? [];
		expect(listed.map((i) => [i.ref, i.problem, i.axis, i.end])).toEqual([
			['R1', 'D', 'standards', { kind: 'open' }],
			['R2', 'A', 'standards', { kind: 'fixed' }],
			['R3', 'B is wrong', 'standards', { kind: 'declined', reason: 'B is right as it stands' }],
			['R4', 'C', 'standards', { kind: 'person' }],
			['R5', 'E', 'spec', { kind: 'fixed' }]
		]);
		expect(listed[3]).toEqual({
			ref: 'R4',
			feature: '3',
			at: days(4),
			entry: `3@${days(4)}/review.standards#3`,
			axis: 'standards',
			fix: 'person',
			file: 'src/a.ts',
			line: 3,
			problem: 'C',
			end: { kind: 'person' }
		});
		expect(asked[0]?.issuesMore).toBe(0);
		expect(asked[0]?.failures).toEqual([]);
	});

	it("reads an issue the next build's Review lacks as still there, not fixed: a build ends at the next buildStarted", async () => {
		logbook([
			started(5),
			review(4, 'standards', [issue('X')]),
			started(3),
			review(2, 'standards', [])
		]);
		const { run, asked } = retro([]);
		await run();
		expect(asked[0]?.issues.map((i) => [i.problem, i.end])).toEqual([['X', { kind: 'open' }]]);
	});

	it('reads an issue logged before the Review had axes or said who fixes it', async () => {
		logbook([
			started(5),
			review(4, undefined, [{ file: 'src/a.ts', problem: 'Old' }]),
			review(3, undefined, [])
		]);
		const { run, asked } = retro([]);
		await run();
		expect(asked[0]?.issues).toEqual([
			{
				ref: 'R1',
				feature: '3',
				at: days(4),
				entry: `3@${days(4)}/review.any#1`,
				axis: null,
				fix: null,
				file: 'src/a.ts',
				line: null,
				problem: 'Old',
				end: { kind: 'fixed' }
			}
		]);
	});

	it('lists the newest 100 of every Logbook and counts the rest', async () => {
		const reviews = Array.from({ length: 103 }, (_, i) =>
			review((103 - i) / 10, 'standards', [issue(`p${String(i)}`)], i % 2 === 0 ? '3' : '4')
		);
		logbook([started(20), started(20, '4'), ...reviews]);
		const { run, asked } = retro([]);
		await run();
		const listed = asked[0]?.issues ?? [];
		expect(listed).toHaveLength(100);
		expect(listed[0]).toMatchObject({ ref: 'R1', problem: 'p102', feature: '3' });
		expect(listed.at(-1)).toMatchObject({ ref: 'R100', problem: 'p3', feature: '4' });
		expect(asked[0]?.issuesMore).toBe(3);
	});

	it('records each R ref with its Feature and Logbook entry', async () => {
		logbook([started(5, '9'), review(4, 'spec', [issue('A'), issue('B')], '9')]);
		const findings: RetroFindings = {
			evidence: [{ ref: 'R2', category: 'ticket gaps' }],
			proposals: [
				{ title: 'Ask for a criterion', category: 'ticket gaps', severity: 'low', evidence: ['R2'] }
			],
			forNightjar: ''
		};
		await retro([], { ...proposed, findings }).run();
		const record = recordOf('retro-2026-11-26');
		expect(record.evidence).toEqual([
			{
				ref: 'R1',
				source: 'review',
				id: `9@${days(4)}/review.spec#1`,
				at: days(4),
				category: null,
				feature: '9'
			},
			{
				ref: 'R2',
				source: 'review',
				id: `9@${days(4)}/review.spec#2`,
				at: days(4),
				category: 'ticket gaps',
				feature: '9'
			}
		]);
		expect(record.proposals[0]?.evidence).toEqual(['R2']);
	});
});

describe("the Preflight's answers a Retro reads", () => {
	type PreflightEntry = Extract<LogbookEntry, { kind: 'preflight' }>;
	const preflight = (n: number, over: Partial<PreflightEntry>): PreflightEntry => ({
		at: days(n),
		feature: '5',
		kind: 'preflight',
		answer: 'questions',
		session: 's-pre',
		...over
	});

	it("reads a Preflight's questions and reason from the Logbook, in place of its ledger line's Transcript tail", async () => {
		logbook([
			preflight(3, { questions: ['Which port?', 'Which file?'] }),
			preflight(2, {
				feature: '6',
				answer: 'out of reach',
				reason: 'It needs a person to sign in.',
				session: 's-far'
			}),
			preflight(1, { feature: '7', answer: 'buildable', session: 's-ok' })
		]);
		const asks = entry({
			session: 's-pre',
			step: 'preflight',
			feature: '5',
			ticket: null,
			outcome: 'questions',
			failure: undefined
		});
		const { run, asked, said } = retro([asks]);
		expect(await run()).toBe(0);
		expect(said[0]).toMatch(
			/^reading 0 failed or handed-back Sessions, 0 Review issues, 2 Preflight answers and 0 Corrections/
		);
		expect(asked[0]?.failures).toEqual([]);
		expect(asked[0]?.preflights).toEqual([
			{
				ref: 'P1',
				feature: '5',
				at: days(3),
				entry: `5@${days(3)}/preflight`,
				answer: 'questions',
				questions: ['Which port?', 'Which file?'],
				reason: null,
				session: 's-pre',
				transcript: '.factory/logs/s-pre.jsonl',
				tail: ''
			},
			{
				ref: 'P2',
				feature: '6',
				at: days(2),
				entry: `6@${days(2)}/preflight`,
				answer: 'out of reach',
				questions: null,
				reason: 'It needs a person to sign in.',
				session: 's-far',
				transcript: '.factory/logs/s-far.jsonl',
				tail: ''
			}
		]);
		expect(asked[0]?.preflightsMore).toBe(0);
	});

	it('shows the Transcript tail of a Preflight logged before the Logbook kept its questions', async () => {
		mkdirSync(join(root, '.factory', 'logs'), { recursive: true });
		const text = { type: 'text', text: 'Which port?' };
		const line = { type: 'assistant', message: { content: [text] } };
		writeFileSync(join(root, '.factory', 'logs', 's-pre.jsonl'), `${JSON.stringify(line)}\n`);
		logbook([preflight(3, {})]);
		const { run, asked } = retro([]);
		await run();
		expect(asked[0]?.preflights[0]).toMatchObject({ questions: null, tail: 'Which port?' });
	});

	it('keeps a Preflight that failed with no answer among the failures', async () => {
		logbook([preflight(3, { answer: null, why: 'it reached its budget' })]);
		const failed = entry({ session: 's-pre', step: 'preflight', ticket: null });
		const { run, asked } = retro([failed]);
		await run();
		expect(asked[0]?.failures.map((f) => f.session)).toEqual(['s-pre']);
		expect(asked[0]?.preflights).toEqual([]);
	});

	it('lists the latest 20 and counts the rest', async () => {
		logbook(
			Array.from({ length: 22 }, (_, i) =>
				preflight(22 - i, { session: `s-${String(i)}`, questions: [`q${String(i)}`] })
			)
		);
		const { run, asked } = retro([]);
		await run();
		const listed = asked[0]?.preflights ?? [];
		expect(listed).toHaveLength(20);
		expect(listed[0]).toMatchObject({ ref: 'P1', session: 's-2' });
		expect(asked[0]?.preflightsMore).toBe(2);
	});

	it('records each P ref with its Feature and Logbook entry', async () => {
		logbook([preflight(3, { questions: ['Which port?'] })]);
		await retro([], nothing).run();
		expect(recordOf('retro-2026-11-26').evidence).toEqual([
			{
				ref: 'P1',
				source: 'preflight',
				id: `5@${days(3)}/preflight`,
				at: days(3),
				category: null,
				feature: '5'
			}
		]);
	});
});

describe('the Corrections a Retro reads', () => {
	const NIGHTJAR = 'Build #2 Share the function\n\nFactory-Ticket: 2\nFactory-Session: s-1';

	// Feature `feature`'s draft on `host`, opened `opened` days before NOW, with Nightjar's commit `commit` on it and, when `merged` says so, merged that many days before NOW
	async function draft(
		host: FakeCodeHost,
		feature: string,
		o: { readonly opened: number; readonly merged?: number; readonly commit?: string }
	) {
		const branch = `factory/${feature}-x`;
		const pull = await host.createDraft({ title: 'T', head: branch, base: 'main', body: 'b' });
		host.branchMovedByPerson(branch, NIGHTJAR);
		const entries: LogbookEntry[] = [
			started(o.opened + 0.5, feature),
			{
				at: days(o.opened + 0.2),
				feature,
				ticket: '2',
				kind: 'ticketBuilt',
				commit: o.commit ?? `c-${feature}`
			},
			{ at: days(o.opened), feature, kind: 'pullOpened', url: pull.url, created: true }
		];
		return { pull, entries, merge: () => host.merge(pull, days(o.merged ?? 1)) };
	}

	// a Feedback round on Feature `feature` that answered `answered`, keeping the text of `kept`
	const answered = (
		n: number,
		feature: string,
		ids: string[],
		kept?: { id: string; author: string; text: string }[]
	): LogbookEntry => ({
		at: days(n),
		feature,
		kind: 'feedbackRound',
		end: 'answered',
		commit: `fb-${feature}`,
		answered: ids,
		...(kept === undefined ? {} : { feedback: kept }),
		left: []
	});

	it("starts a Session on Corrections alone, with Nightjar's last commit, the person's commits and the answered Feedback, after reading the Code host and fetching the base", async () => {
		const host = new FakeCodeHost();
		const one = await draft(host, '3', { opened: 10, merged: 2 });
		host.pushedByPerson(one.pull, 'Rename the helper');
		one.merge();
		logbook([
			...one.entries,
			answered(
				5,
				'3',
				['comment:1', 'comment:2', 'review:3'],
				[
					{ id: 'comment:1', author: 'bob', text: 'Keep the old name.' },
					// a picked Choice is a decision, not a Correction
					{ id: 'comment:2', author: 'bob', text: 'B. the Queue writes it' }
				]
			)
		]);
		const { run, asked, said, fetched } = retro([], proposed, { codeHost: host });
		expect(await run()).toBe(0);
		expect(said[0]).toBe(
			'reading 0 failed or handed-back Sessions, 0 Review issues, 0 Preflight answers and 1 Correction of the last 30 days in one read-only Session, at most $5.00 and 15 minutes'
		);
		expect(host.stateReads.get(one.pull.id)).toBe(1);
		expect(fetched).toEqual([{ beforeSession: true }]);
		expect(asked).toHaveLength(1);
		expect(asked[0]?.corrections).toEqual([
			{
				ref: 'C1',
				feature: '3',
				url: one.pull.url,
				mergedAt: days(2),
				lastCommit: 'fb-3',
				commits: ['Rename the helper'],
				feedback: [{ id: 'comment:1', author: 'bob', text: 'Keep the old name.' }],
				unkept: ['review:3']
			}
		]);
		expect(asked[0]).toMatchObject({ correctionsMore: 0, correctionsNote: null, base: 'main' });
	});

	it('counts a pull request merged in the window though opened before it, never one merged before it, nor one no person changed', async () => {
		const host = new FakeCodeHost();
		const early = await draft(host, '3', { opened: 40, merged: 3 });
		host.pushedByPerson(early.pull);
		early.merge();
		const before = await draft(host, '4', { opened: 50, merged: 31 });
		host.pushedByPerson(before.pull);
		before.merge();
		const untouched = await draft(host, '5', { opened: 10, merged: 2 });
		untouched.merge();
		const open = await draft(host, '6', { opened: 10 });
		host.pushedByPerson(open.pull);
		logbook([...early.entries, ...before.entries, ...untouched.entries, ...open.entries]);
		const { run, asked, said } = retro([], proposed, { codeHost: host });
		expect(await run()).toBe(0);
		expect(asked[0]?.corrections.map((c) => [c.ref, c.feature])).toEqual([['C1', '3']]);
		expect(said[0]).toMatch(/and 1 Correction of the last 30 days/);
	});

	it("reads a Correction through the GitHub adapter: the merge time and each commit's trailer from GitHub's pull request", async () => {
		const github = new FakeGitHub('o/app', 'nightjar-bot');
		const host = new GitHubCodeHost('o/app', github.gh, () =>
			Promise.reject(new Error('no git here'))
		);
		const branch = 'factory/3-x';
		const built = { sha: 'c-3', message: NIGHTJAR };
		github.pushed(branch, built.sha, [built]);
		const pull = await host.createDraft({ title: 'T', head: branch, base: 'main', body: 'b' });
		github.pushed(branch, 'p-1', [built, { sha: 'p-1', message: 'Rename the helper' }]);
		github.merge(pull.id, days(2));
		logbook([
			started(10.5),
			{ at: days(10.2), feature: '3', ticket: '2', kind: 'ticketBuilt', commit: built.sha },
			{ at: days(10), feature: '3', kind: 'pullOpened', url: pull.url, created: true }
		]);
		const { run, asked } = retro([], proposed, { codeHost: host });
		expect(await run()).toBe(0);
		expect(asked[0]?.corrections).toEqual([
			{
				ref: 'C1',
				feature: '3',
				url: pull.url,
				mergedAt: days(2),
				lastCommit: 'c-3',
				commits: ['Rename the helper'],
				feedback: [],
				unkept: []
			}
		]);
	});

	it('lists the newest 10 merged and counts the rest', async () => {
		const host = new FakeCodeHost();
		const all = [];
		for (let i = 0; i < 12; i += 1) {
			const d = await draft(host, String(10 + i), { opened: 20, merged: 12 - i });
			host.pushedByPerson(d.pull);
			d.merge();
			all.push(...d.entries);
		}
		logbook(all);
		const { run, asked } = retro([], proposed, { codeHost: host });
		await run();
		const listed = asked[0]?.corrections ?? [];
		expect(listed).toHaveLength(10);
		expect(listed[0]).toMatchObject({ ref: 'C1', feature: '21', mergedAt: days(1) });
		expect(listed.at(-1)).toMatchObject({ ref: 'C10', feature: '12' });
		expect(asked[0]?.correctionsMore).toBe(2);
	});

	it('reads the Code host again even when the Measures read it a minute ago', async () => {
		const host = new FakeCodeHost();
		const one = await draft(host, '3', { opened: 10, merged: 1 });
		host.pushedByPerson(one.pull);
		logbook(one.entries);
		mkdirSync(join(root, '.factory'), { recursive: true });
		const unmerged = { merged: false, commits: [] };
		writeFileSync(
			join(root, '.factory', 'measures.json'),
			JSON.stringify({ readAt: ago(60_000), states: { [one.pull.url]: unmerged } })
		);
		one.merge();
		const { run, asked } = retro([], proposed, { codeHost: host });
		await run();
		expect(asked[0]?.corrections.map((c) => c.url)).toEqual([one.pull.url]);
	});

	it('reads no Corrections from a Code host without pullState, and tells the Session why', async () => {
		const host = new FakeCodeHost();
		const one = await draft(host, '3', { opened: 10, merged: 1 });
		host.pushedByPerson(one.pull);
		one.merge();
		logbook(one.entries);
		const { run, asked, fetched } = retro([entry()], proposed, { codeHost: {} });
		await run();
		expect(asked[0]?.corrections).toEqual([]);
		expect(asked[0]?.correctionsNote).toBe(
			'None: this Code host cannot say whether a pull request merged, so the Retro reads no Corrections.'
		);
		expect(fetched).toEqual([{ beforeSession: true }]);
	});

	it('says when the base could not be fetched, and goes on', async () => {
		const host = new FakeCodeHost();
		const one = await draft(host, '3', { opened: 10, merged: 1 });
		host.pushedByPerson(one.pull);
		one.merge();
		logbook(one.entries);
		const { run, asked, said } = retro([], proposed, {
			codeHost: host,
			fetchBase: () => Promise.resolve('Could not resolve host')
		});
		expect(await run()).toBe(0);
		expect(said).toContain(
			"could not fetch origin's main, so the retro reads the merges as this checkout has them: Could not resolve host"
		);
		expect(asked[0]?.correctionsNote).toBe(
			'Nightjar could not fetch origin/main (Could not resolve host), so a merge may be missing from this checkout.'
		);
	});

	it('records each C ref with its pull request url, merge time and Feature', async () => {
		const host = new FakeCodeHost();
		const one = await draft(host, '3', { opened: 10, merged: 2 });
		host.pushedByPerson(one.pull);
		one.merge();
		logbook(one.entries);
		const findings: RetroFindings = {
			evidence: [{ ref: 'C1', category: 'coding standards' }],
			proposals: [],
			forNightjar: ''
		};
		await retro([], { ...nothing, findings }, { codeHost: host }).run();
		expect(recordOf('retro-2026-11-26').evidence).toEqual([
			{
				ref: 'C1',
				source: 'correction',
				id: one.pull.url,
				at: days(2),
				category: 'coding standards',
				feature: '3'
			}
		]);
	});
});

describe('Did the last Retro help?', () => {
	// a Retro of 20 days before NOW, over the 30 days before it, that made Feature 12: it proposed in navigation and automated checks, and labelled evidence in those and in coding standards
	const EARLIER: RetroRecord = {
		at: days(20),
		session: 's-old',
		window: { from: days(50), to: days(20), days: 30 },
		outcome: 'proposed',
		summary: 'The Sessions could not find the check.',
		evidence: [
			{ ref: 'F1', source: 'failure', id: 's-a', at: days(40), category: 'navigation' },
			{ ref: 'F2', source: 'failure', id: 's-b', at: days(30), category: 'navigation' },
			{ ref: 'F3', source: 'failure', id: 's-c', at: days(25), category: 'automated checks' },
			{ ref: 'F4', source: 'failure', id: 's-d', at: days(24), category: 'coding standards' }
		],
		proposals: [
			{ title: 'Name the check', category: 'navigation', severity: 'high', evidence: ['F1'] },
			{ title: 'Lint the escape', category: 'automated checks', severity: 'low', evidence: ['F3'] },
			{ title: 'Name the logs', category: 'navigation', severity: 'low', evidence: ['F2'] }
		],
		forNightjar: '',
		plan: '.factory/plans/retro-2026-11-06.md',
		feature: '12'
	};

	// Feature `feature`'s pull request on `host`, opened `opened` days before NOW and merged `merged` days before it unless left open, with its Logbook's entries
	async function pullOf(
		host: FakeCodeHost,
		feature: string,
		opened: number,
		merged: number | null
	): Promise<{ readonly url: string; readonly entries: LogbookEntry[] }> {
		const pull = await host.createDraft({
			title: 'T',
			head: `factory/${feature}-x`,
			base: 'main',
			body: 'b'
		});
		if (merged !== null) host.merge(pull, days(merged));
		const entries: LogbookEntry[] = [
			started(opened + 0.5, feature),
			{ at: days(opened), feature, kind: 'pullOpened', url: pull.url, created: true }
		];
		return { url: pull.url, entries };
	}

	// this Retro's failures: one before the merge and two after it, labelled by its Session
	const failures = [
		entry({ session: 's-1', at: days(18) }),
		entry({ session: 's-2', at: days(3) }),
		entry({ session: 's-3', at: days(2) })
	];
	const labelled: RetroFindings = {
		evidence: [
			{ ref: 'F1', category: 'navigation' },
			{ ref: 'F2', category: 'navigation' },
			{ ref: 'F3', category: 'tool economy' }
		],
		proposals: [],
		forNightjar: ''
	};

	it('opens the Feature file with the counts of each category the merged Retro Feature aimed at, before and after its merge, and keeps them in the record', async () => {
		writeRetroRecord(root, 'retro-2026-11-06', EARLIER);
		const host = new FakeCodeHost();
		const twelve = await pullOf(host, '12', 18, 15);
		logbook([
			...twelve.entries,
			// builds of the earlier Retro's window, and of the days after the merge
			started(30, '4'),
			started(25, '5'),
			started(10, '6'),
			started(5, '7'),
			started(2, '8')
		]);
		const { run, asked, said } = retro(
			failures,
			{ ...proposed, findings: labelled },
			{ codeHost: host }
		);
		expect(await run()).toBe(0);
		expect(asked[0]?.last).toEqual({
			name: 'retro-2026-11-06',
			file: '.factory/retros/retro-2026-11-06.json',
			record: EARLIER,
			feature: '12',
			url: twelve.url,
			mergedAt: days(15)
		});
		expect(said).toContain(
			'the last Retro whose Feature merged is retro-2026-11-06: its Feature #12 merged 2026-11-11, so the retro says whether it helped'
		);
		const help = {
			retro: 'retro-2026-11-06',
			feature: '12',
			url: twelve.url,
			mergedAt: days(15),
			before: { from: days(50), to: days(20), builds: 2 },
			after: { from: days(15), to: NOW.toISOString(), builds: 3 },
			categories: [
				{ category: 'navigation', before: 2, after: 1 },
				{ category: 'automated checks', before: 1, after: 0 }
			]
		};
		expect(recordOf('retro-2026-11-26').help).toEqual(help);
		const file = readFileSync(join(root, '.factory', 'plans', 'retro-2026-11-26.md'), 'utf8');
		expect(file).toBe(
			FILE_WITH_MARKER.replace(
				'# Name the check in CLAUDE.md\n\n',
				`# Name the check in CLAUDE.md

## Did the last Retro help?

The last Retro, \`retro-2026-11-06\`, made Feature #12, whose pull request merged on 2026-11-11 (${twelve.url}). For each category it proposed in, the evidence Nightjar counted before the merge (its record, 2026-10-07 to 2026-11-06, 2 builds) and after it (this Retro, 2026-11-11 to 2026-11-26, 3 builds):

| Category | Before | After |
| --- | --- | --- |
| navigation | 2 | 1 |
| automated checks | 1 | 0 |

`
			)
		);
		// the section is in the Feature's body, which nightjar create reads as it did
		expect(readFeatureFile(file).feature.body).toContain('## Did the last Retro help?');
		expect(readFeatureFile(file).tickets).toHaveLength(1);
	});

	it('keeps the counts in the record of a Retro that proposes nothing', async () => {
		writeRetroRecord(root, 'retro-2026-11-06', EARLIER);
		const host = new FakeCodeHost();
		const twelve = await pullOf(host, '12', 18, 15);
		logbook(twelve.entries);
		await retro(failures, { ...nothing, findings: labelled }, { codeHost: host }).run();
		expect(recordOf('retro-2026-11-26').help?.categories).toEqual([
			{ category: 'navigation', before: 2, after: 1 },
			{ category: 'automated checks', before: 1, after: 0 }
		]);
	});

	it('picks the newest earlier Retro whose Feature merged after it ran, past one still open and one merged before it ran', async () => {
		const host = new FakeCodeHost();
		const twelve = await pullOf(host, '12', 18, 15);
		const open = await pullOf(host, '13', 8, null);
		const early = await pullOf(host, '14', 12, 11);
		logbook([...twelve.entries, ...open.entries, ...early.entries]);
		writeRetroRecord(root, 'retro-2026-11-06', EARLIER);
		writeRetroRecord(root, 'retro-2026-11-16', { ...EARLIER, at: days(10), feature: '13' });
		// its Feature's pull request merged a day before this Retro ran, so not after it
		writeRetroRecord(root, 'retro-2026-11-16-2', { ...EARLIER, at: days(10), feature: '14' });
		// a Retro whose Feature was never made
		const { feature: _none, ...unmade } = EARLIER;
		writeRetroRecord(root, 'retro-2026-11-21', { ...unmade, at: days(5) });
		const { run, asked } = retro(failures, { ...proposed, findings: labelled }, { codeHost: host });
		await run();
		expect(asked[0]?.last).toMatchObject({ name: 'retro-2026-11-06', feature: '12' });
	});

	it('writes no section and keeps no counts with no merged earlier Retro Feature', async () => {
		const host = new FakeCodeHost();
		const open = await pullOf(host, '12', 18, null);
		logbook(open.entries);
		writeRetroRecord(root, 'retro-2026-11-06', EARLIER);
		const { run, asked, said } = retro(
			failures,
			{ ...proposed, findings: labelled },
			{ codeHost: host }
		);
		expect(await run()).toBe(0);
		expect(asked[0]?.last).toBeNull();
		expect(said.join('\n')).not.toContain('the last Retro');
		expect(recordOf('retro-2026-11-26').help).toBeUndefined();
		expect(readFileSync(join(root, '.factory', 'plans', 'retro-2026-11-26.md'), 'utf8')).toBe(
			FILE_WITH_MARKER
		);
	});

	it('writes no section with no earlier record, nor from a Code host that cannot say what merged', async () => {
		const host = new FakeCodeHost();
		const twelve = await pullOf(host, '12', 18, 15);
		logbook(twelve.entries);
		const none = retro(failures, proposed, { codeHost: host });
		await none.run();
		expect(none.asked[0]?.last).toBeNull();
		rmSync(join(root, '.factory', 'plans'), { recursive: true });
		rmSync(join(root, '.factory', 'retros'), { recursive: true });
		writeRetroRecord(root, 'retro-2026-11-06', EARLIER);
		const blind = retro(failures, proposed, { codeHost: {} });
		await blind.run();
		expect(blind.asked[0]?.last).toBeNull();
		expect(recordOf('retro-2026-11-26').help).toBeUndefined();
	});
});
