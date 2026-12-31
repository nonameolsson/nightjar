import { globSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { StepOutcome, StepRequest } from './coding-agent.js';
import { memorySpend } from './fakes/spend.js';
import type { Env } from './git.js';
import type { Ticket } from './tracker.js';
import {
	beforeChangelog,
	chooseWorkflow,
	leftBySteps,
	onWorkflow,
	openWorkflow,
	skillsNamed,
	templateWorkflowFault,
	workflowDefaults,
	workflowLine,
	type FixEnd,
	type FixWork,
	type StepConfig,
	type StepLog,
	type StepCut,
	type StepsRun,
	type StepsTree,
	type WorkflowConfig
} from './workflow.js';

const flow: WorkflowConfig = {
	steps: [{ name: 'critique', prompt: 'look', point: 'afterAllTickets' }]
};

describe('beforeChangelog', () => {
	const lint: StepConfig = { name: 'lint', prompt: 'lint', point: 'afterEachTicket' };
	const critique: StepConfig = { name: 'critique', prompt: 'look', point: 'afterAllTickets' };
	const changelog: StepConfig = { name: 'changelog', prompt: 'write', point: 'afterAllTickets' };
	const tidy: StepConfig = { name: 'tidy', prompt: 'tidy', point: 'afterAllTickets' };

	it('holds for a Step that runs before the changelog Step, and not for it or one after it', () => {
		const steps = [lint, critique, changelog, tidy];
		expect(steps.map((s) => beforeChangelog(steps, s))).toEqual([true, true, false, false]);
	});

	it('holds for no Step of a Workflow with no changelog Step after all Tickets', () => {
		const each: StepConfig = { ...changelog, point: 'afterEachTicket' };
		expect(beforeChangelog([critique, tidy], critique)).toBe(false);
		expect(beforeChangelog([critique, each], critique)).toBe(false);
	});
});

describe('workflowDefaults', () => {
	it('gives the model and effort a Workflow sets, each on its own', () => {
		expect(workflowDefaults({ model: 'opus', effort: 'high' })).toEqual({
			workflowDefaults: { model: 'opus', effort: 'high' }
		});
		expect(workflowDefaults({ effort: 'max' })).toEqual({ workflowDefaults: { effort: 'max' } });
	});

	it('gives nothing on no Workflow, or one that sets neither', () => {
		expect(workflowDefaults(undefined)).toEqual({});
		expect(workflowDefaults(flow)).toEqual({});
	});
});

describe('onWorkflow', () => {
	const step: StepConfig = { name: 'critique', prompt: 'look', point: 'afterAllTickets' };

	it("gives a Step with none of its own the Workflow's model and effort, each on its own", () => {
		expect(onWorkflow(step, { model: 'opus', effort: 'high' })).toEqual({
			...step,
			model: 'opus',
			effort: 'high'
		});
		expect(onWorkflow({ ...step, model: 'sonnet' }, { model: 'opus', effort: 'high' })).toEqual({
			...step,
			model: 'sonnet',
			effort: 'high'
		});
	});

	it('leaves a Step as it is on a Workflow that sets neither', () => {
		expect(onWorkflow(step, {})).toEqual(step);
	});
});

describe('workflowLine', () => {
	it.each([
		['**Workflow:** design-review', 'design-review'],
		['Workflow: design-review', 'design-review'],
		['text\n\n**workflow:**  `design-review`  \nmore', 'design-review'],
		['**Workflow:** two words', 'two words']
	])('reads %j', (body, name) => {
		expect(workflowLine(body)).toBe(name);
	});

	it('finds none in a body without the line', () => {
		expect(workflowLine('A Feature about the Workflow: it is long')).toBeUndefined();
		expect(workflowLine('**Workflow:**')).toBeUndefined();
	});
});

describe('chooseWorkflow', () => {
	const settings = { workflows: { 'design-review': flow } };

	it('picks none without a line or a default', () => {
		expect(chooseWorkflow(settings, 'a body')).toEqual({ kind: 'none' });
		expect(chooseWorkflow({}, 'a body')).toEqual({ kind: 'none' });
	});

	it('picks the default without a line, and the line over the default', () => {
		const withDefault = {
			workflows: { ...settings.workflows, other: flow },
			defaultWorkflow: 'other'
		};
		expect(chooseWorkflow(withDefault, 'a body')).toMatchObject({ name: 'other' });
		expect(chooseWorkflow(withDefault, '**Workflow:** design-review')).toMatchObject({
			name: 'design-review'
		});
	});

	it('refuses an unknown name, naming the known ones', () => {
		const got = chooseWorkflow(settings, '**Workflow:** nope');
		expect(got).toMatchObject({ kind: 'refused' });
		expect(got.kind === 'refused' && got.why).toContain('`design-review`');
	});

	it('refuses a line when factory.json names no Workflow', () => {
		const got = chooseWorkflow({}, '**Workflow:** nope');
		expect(got.kind === 'refused' && got.why).toContain('factory.json names none');
	});

	it('finds a Workflow whatever the case of its name', () => {
		expect(chooseWorkflow(settings, '**Workflow:** Design-Review')).toMatchObject({
			kind: 'workflow',
			name: 'design-review'
		});
	});

	it('refuses a Workflow that cannot run here, with the reason', () => {
		const got = chooseWorkflow(
			{ ...settings, brokenWorkflows: { 'design-review': 'no such skill' } },
			'**Workflow:** design-review'
		);
		expect(got.kind === 'refused' && got.why).toContain('no such skill');
	});

	it('says of a refusal what was named and what could be written in its place', () => {
		expect(chooseWorkflow(settings, '**Workflow:** nope')).toMatchObject({
			unusable: { kind: 'workflow', named: 'nope', known: ['design-review'] }
		});
		const broken = chooseWorkflow(
			{
				workflows: { ...settings.workflows, other: flow },
				brokenWorkflows: { 'design-review': 'no such skill' }
			},
			'**Workflow:** design-review'
		);
		expect(broken).toMatchObject({
			unusable: {
				kind: 'brokenWorkflow',
				named: 'design-review',
				said: 'no such skill',
				others: ['other']
			}
		});
	});
});

describe('templateWorkflowFault', () => {
	const settings = { workflows: { Design: flow } };

	function fault(body: string, over: typeof settings | Record<string, never> = settings) {
		const root = mkdtempSync(join(tmpdir(), 'nightjar-wf-'));
		try {
			writeFileSync(join(root, 't.md'), body);
			return templateWorkflowFault(root, 't.md', over);
		} finally {
			rmSync(root, { recursive: true, force: true });
		}
	}

	it('names the Source template, the Workflow and the Workflows known when it is undefined', () => {
		expect(fault('**Workflow:** nope')).toBe(
			'template t.md: its `**Workflow:**` line names `nope`, which is no Workflow. The Workflows known: `Design`.'
		);
		expect(fault('**Workflow:** nope', {})).toContain('factory.json names none');
	});

	it('takes a defined Workflow whatever the case, and a template with no line', () => {
		expect(fault('**Workflow:** design')).toBeNull();
		expect(fault('**Workflow:** Design')).toBeNull();
		expect(fault('no line here')).toBeNull();
	});

	it('leaves a template that cannot be read to templateFaults', () => {
		expect(templateWorkflowFault('/nowhere', 'gone.md', settings)).toBeNull();
	});
});

describe('skillsNamed', () => {
	it('finds the skills a prompt names with a slash', () => {
		expect(skillsNamed('/design-critic critique, then /tdd')).toEqual(['design-critic', 'tdd']);
		expect(skillsNamed('Run `/plugin:skill` once')).toEqual(['plugin:skill']);
	});

	it('does not read a path or a URL as a skill', () => {
		expect(skillsNamed('edit src/app/main.ts and /tmp/notes, see https://a.example/x')).toEqual([]);
		expect(skillsNamed('about 1/2 of it')).toEqual([]);
	});
});

// The Steps of a Workflow over an in-memory worktree, a scripted Coding agent and scripted fix rounds.
describe('the Steps of a Workflow', () => {
	const FOLDER = '/worktrees/1-one-escape';
	const NOTES = `${FOLDER}/.factory/notes`;
	const ENV: Env = { PATH: '/bin' };
	const PORTS = { WEB_PORT: '4500', DB_PORT: '4501' };
	const feature = { id: '1', title: 'One escape', body: '**Workflow:** w' };
	const ticket = (id: string): Ticket => ({
		id,
		title: `Ticket ${id}`,
		body: '',
		open: true,
		signals: ['ready'],
		blockedBy: []
	});

	const critique = { name: 'critique', prompt: '/critique', point: 'afterAllTickets' } as const;
	const polish = { name: 'polish', prompt: '/polish', point: 'afterAllTickets' } as const;
	const lint = { name: 'lint', prompt: 'lint it', point: 'afterEachTicket' } as const;
	const tidy = (maxRounds: number, over: Partial<StepConfig> = {}): StepConfig => ({
		name: 'tidy',
		prompt: 'tidy the code',
		point: 'afterAllTickets',
		until: 'no lint warnings remain',
		maxRounds,
		...over
	});

	const stepDone = (
		req: StepRequest,
		over: Partial<Extract<StepOutcome, { kind: 'done' }>> = {}
	): StepOutcome => ({
		kind: 'done',
		summary: 'did it',
		left: [],
		untilHolds: true,
		sessionId: req.sessionId,
		costUsd: 1,
		...over
	});

	interface Bench {
		readonly asked: StepRequest[];
		readonly fixes: FixWork[];
		readonly logged: StepLog[];
		readonly said: string[];
		// how each round of a Step with an until ended, as the run tells the Logbook
		readonly ended: {
			step: string;
			round: number;
			rounds: number;
			holds: boolean;
			left: readonly string[];
			session: string;
		}[];
		// how the Steps of earlier runs ended, as the Logbook holds them
		verdicts: ReturnType<NonNullable<StepsRun['ended']>>;
		readonly shown: {
			ticket: string | null;
			session: string;
			round: number;
			rounds: number;
			step?: string;
		}[];
		readonly commits: Parameters<StepsTree['commitStep']>[0][];
		readonly reverts: string[];
		readonly serves: {
			readonly command: string;
			readonly cwd: string;
			readonly port: number | null;
		}[];
		stopped: number;
		serveOk: boolean;
		checkOk: boolean;
		// the Steps the branch holds already
		done: string[];
		// the Tickets the build loop says are built, in Build order; left out, the run lends none
		tickets?: Ticket[];
		// the files the worktree holds, by path from its root
		files: Record<string, string>;
		agent: (req: StepRequest) => StepOutcome;
		// the fix rounds; the default runs none and leaves the check as it is
		fixer: (work: FixWork) => FixEnd;
		dailyPause: string | null;
		aborted: boolean;
		// the Step's Session an earlier run kept, and what drops it; left out, none is kept
		held?: Pick<StepsRun, 'resume' | 'notResumed'>;
	}

	// the fix rounds' stand-in runs the check as the build loop's do after a Session: its result is the bench's `checkOk`
	const bench = (): Bench => {
		const b: Bench = {
			asked: [],
			fixes: [],
			logged: [],
			said: [],
			ended: [],
			verdicts: [],
			shown: [],
			commits: [],
			reverts: [],
			serves: [],
			stopped: 0,
			serveOk: true,
			checkOk: true,
			done: [],
			files: {},
			agent: (req) => stepDone(req),
			fixer: (work) => ({
				check: { ok: b.checkOk, tail: 'lint: 1 problem' },
				spent: work.spent,
				summaries: []
			}),
			dailyPause: null,
			aborted: false
		};
		return b;
	};

	const open = (b: Bench, workflow: WorkflowConfig, over: Partial<StepsRun['setup']> = {}) => {
		let id = 0;
		const tree: StepsTree = {
			at: { branch: 'factory/1-one-escape', folder: FOLDER, base: 'origin/main' },
			// each commit a Step makes moves the head
			head: () => Promise.resolve(`head-${String(b.commits.length)}`),
			notes: () => Promise.resolve(NOTES),
			read: (path) => Promise.resolve(b.files[path] ?? null),
			diff: () => Promise.resolve({ text: '+++ b/ticket-3.txt', truncated: false }),
			stepsDone: () => Promise.resolve(new Set(b.done)),
			commitStep: (o) => {
				b.commits.push(o);
				return Promise.resolve(true);
			},
			revert: (before) => {
				b.reverts.push(before);
				return Promise.resolve();
			},
			snapshot: () => Promise.resolve('snapshot'),
			restore: () => Promise.resolve()
		};
		const run: StepsRun = {
			sleep: () => Promise.resolve(),
			now: () => new Date('2026-01-01T00:00:00Z'),
			codingAgent: {
				step: (req) => {
					b.asked.push(req);
					return Promise.resolve(b.agent(req));
				}
			},
			serve: (command, cwd, _env, port) => {
				b.serves.push({ command, cwd, port });
				if (!b.serveOk) return Promise.resolve({ ok: false, tail: 'port already in use' });
				return Promise.resolve({
					ok: true,
					stop: () => {
						b.stopped += 1;
						return Promise.resolve();
					}
				});
			},
			newId: () => `session-${String((id += 1))}`,
			say: (line) => b.said.push(line),
			setup: {
				check: 'make check',
				env: ENV,
				limits: { ticketUsd: 15, ticketMinutes: 60 },
				...over
			},
			feature,
			...(b.tickets === undefined ? {} : { tickets: () => b.tickets ?? [] }),
			tree,
			fix: (work) => {
				b.fixes.push(work);
				return Promise.resolve(b.fixer(work));
			},
			log: (entry) => b.logged.push(entry),
			verdict: () => undefined,
			ended: () => b.verdicts,
			roundEnded: ({ step, round, rounds, holds, left, session }) =>
				b.ended.push({ step: step.name, round, rounds, holds, left, session }),
			building: (t, session, rounds, _attempt, step) =>
				b.shown.push({ ticket: t, session, ...rounds, step }),
			dailyPause: () => b.dailyPause,
			allowance: (cap, spent) => memorySpend().allowance(cap, spent),
			aborted: () => b.aborted,
			...b.held
		};
		return openWorkflow({ name: 'w', workflow }, run);
	};

	const ref = (id: string) => `#${id}`;
	const outcomes = (b: Bench) => b.logged.map((e) => e.outcome);

	it('runs the Steps after all Tickets in order, each in a Session of its own, and commits each', async () => {
		const b = bench();
		const steps = await open(b, { steps: [critique, lint, polish] });
		expect(await steps.runAt('afterAllTickets', null)).toEqual({ kind: 'next' });

		const [first, second, ...more] = b.asked;
		expect(more).toEqual([]);
		expect(first).toEqual({
			kind: 'step',
			at: { branch: 'factory/1-one-escape', folder: FOLDER, base: 'origin/main' },
			sessionId: 'session-1',
			workflow: 'w',
			step: critique,
			extras: {},
			round: 1,
			rounds: 1,
			feature,
			ticket: null,
			notes: NOTES,
			// the Feature's diff, so the agent picks its own targets
			diff: { text: '+++ b/ticket-3.txt', truncated: false },
			left: [],
			// the round's Tries together run within a Ticket's minutes
			minutes: 60,
			budgetUsd: 15
		});
		expect(second).toMatchObject({ sessionId: 'session-2', step: polish });
		// each Step's Session is followed by its fix rounds' hands, which run the quick command and the check
		expect(b.fixes.map((f) => f.name)).toEqual(['w/critique', 'w/polish']);
		expect(b.commits).toEqual([
			{
				workflow: 'w',
				step: 'critique',
				key: 'w/critique',
				after: null,
				summary: 'did it',
				session: 'session-1'
			},
			expect.objectContaining({ key: 'w/polish', session: 'session-2' })
		]);
		expect(b.reverts).toEqual([]);
		expect(b.logged).toEqual([
			{
				ticket: null,
				step: 'step',
				session: 'session-1',
				costUsd: 1,
				outcome: 'w/critique: round 1',
				end: 'done'
			},
			{
				ticket: null,
				step: 'step',
				session: 'session-2',
				costUsd: 1,
				outcome: 'w/polish: round 1',
				end: 'done'
			}
		]);
		// each round tells the status file which Step it is, so the page can name it
		expect(b.shown).toEqual([
			{ ticket: null, session: 'session-1', round: 1, rounds: 1, step: 'critique' },
			{ ticket: null, session: 'session-2', round: 1, rounds: 1, step: 'polish' }
		]);
		expect(b.said).toEqual(['w/critique: session session-1', 'w/polish: session session-2']);
		const section = steps.section([], ref);
		expect(section).toBe('## Workflow `w`\n\n- `critique`: done\n- `polish`: done');
	});

	it('gives a Step’s fix rounds no deadline, so a check that waits leaves them the same minutes', async () => {
		const b = bench();
		const steps = await open(b, { steps: [critique] });
		await steps.runAt('afterAllTickets', null);
		// the Ticket's minutes bound the round's Session alone, and no check runs within it
		expect(b.asked.map((a) => a.minutes)).toEqual([60]);
		expect(b.fixes).toHaveLength(1);
		expect(b.fixes[0]).not.toHaveProperty('deadline');
	});

	it('starts a Step again from its first round when its cut Session cannot be resumed', async () => {
		const b = bench();
		const counts = { spent: 2, rounds: 0, quickRounds: 0, summaries: ['started'] };
		let cut: StepCut | null = { session: 's-cut', round: 2, ...counts };
		b.held = {
			resume: () => Promise.resolve(cut),
			notResumed: () => {
				cut = null;
				return Promise.resolve();
			}
		};
		b.agent = (req) => {
			if (req.cut === undefined) return stepDone(req);
			const { sessionId } = req;
			const lost = { failure: 'lasting', notResumed: true } as const;
			return { kind: 'failed', why: 'No conversation found', sessionId, costUsd: 0, ...lost };
		};
		const steps = await open(b, { steps: [tidy(3)] });
		expect(await steps.runAt('afterAllTickets', null)).toEqual({ kind: 'next' });
		expect(b.asked.map((r) => [r.sessionId, r.cut, r.round])).toEqual([
			['s-cut', 's-cut', 2],
			['session-1', undefined, 1]
		]);
		expect(b.commits).toMatchObject([{ summary: 'did it', session: 'session-1' }]);
		expect(steps.section([], ref)).toContain('- `tidy`: done');
	});

	describe('a Step that ends its answer `Changelog: none, <why>`', () => {
		const changelog = { name: 'changelog', prompt: 'write it', point: 'afterAllTickets' } as const;
		const excused = (b: Bench) => {
			b.agent = (req) =>
				stepDone(req, { summary: 'No entry is due.\n\nChangelog: none, a typo in install.md' });
		};

		it('commits the excuse, empty, before the check runs, so the check reads it', async () => {
			const b = bench();
			excused(b);
			const checked: number[] = [];
			b.fixer = (work) => {
				checked.push(b.commits.length);
				return { check: { ok: true, tail: '' }, spent: work.spent, summaries: [] };
			};
			const steps = await open(b, { steps: [changelog] });
			expect(await steps.runAt('afterAllTickets', null)).toEqual({ kind: 'next' });
			// one commit stood when the check ran; the Step's own commit follows, with no file to hold it
			expect(checked).toEqual([1]);
			expect(b.commits).toHaveLength(2);
			expect(b.commits[0]).toMatchObject({
				key: 'w/changelog',
				empty: true,
				summary: 'No entry is due.\n\nChangelog: none, a typo in install.md'
			});
			expect(b.commits[1]?.empty).toBeUndefined();
		});

		it('takes the excuse away with the Step when its check stays red', async () => {
			const b = bench();
			excused(b);
			b.checkOk = false;
			const steps = await open(b, { steps: [changelog] });
			await steps.runAt('afterAllTickets', null);
			expect(b.commits).toHaveLength(1);
			expect(b.reverts).toEqual(['head-0']);
		});

		it('leaves an answer with no such line as it was: no empty commit', async () => {
			const b = bench();
			const steps = await open(b, { steps: [changelog] });
			await steps.runAt('afterAllTickets', null);
			expect(b.commits.map((c) => c.empty)).toEqual([undefined]);
		});
	});

	it('gives a Step whose prompt is an @file the text of the file in the worktree', async () => {
		const b = bench();
		b.files['factory/steps/x.md'] = '# Critique\n\n/design-critic the screens\n';
		const filed = {
			name: 'critique',
			prompt: '@factory/steps/x.md',
			point: 'afterAllTickets'
		} as const;
		const steps = await open(b, { steps: [filed] });
		expect(await steps.runAt('afterAllTickets', null)).toEqual({ kind: 'next' });
		expect(b.asked[0]?.step).toEqual({
			...filed,
			prompt: '# Critique\n\n/design-critic the screens\n'
		});
		expect(steps.section([], ref)).toBe('## Workflow `w`\n\n- `critique`: done');
	});

	it('leaves a Step undone, with the reason, when its prompt file is missing', async () => {
		const b = bench();
		const filed = {
			name: 'critique',
			prompt: '@factory/steps/x.md',
			point: 'afterAllTickets'
		} as const;
		const steps = await open(b, { steps: [filed, polish] });
		await steps.runAt('afterAllTickets', null);
		expect(b.asked.map((r) => r.step.name)).toEqual(['polish']);
		expect(steps.section([], ref)).toBe(
			'## Workflow `w`\n\n- `critique`: **not done**, its prompt file factory/steps/x.md is missing; its changes were thrown away\n- `polish`: done'
		);
	});

	it('runs an afterEachTicket Step after its Ticket, without the Feature diff, and keys it by the Ticket', async () => {
		const b = bench();
		const steps = await open(b, { steps: [critique, lint] });
		await steps.runAt('afterEachTicket', ticket('2'));

		expect(b.asked).toHaveLength(1);
		expect(b.asked[0]).toMatchObject({ step: lint, ticket: { id: '2' } });
		expect(b.asked[0]?.diff).toBeUndefined();
		expect(b.commits.map((c) => [c.key, c.after])).toEqual([['w/lint #2', '2']]);
		expect(b.logged.map((e) => e.ticket)).toEqual(['2']);
		expect(b.shown[0]?.ticket).toBe('2');
		expect(steps.reports(['2', '3']).map((r) => [r.step.name, r.ticket, r.state])).toEqual([
			['critique', null, 'undone'],
			['lint', '2', 'done']
		]);
	});

	describe('the Tickets a Step is given', () => {
		const written = (id: string): Ticket => ({ ...ticket(id), body: `Body of ${id}.` });

		it('gives an afterAllTickets Step every built Ticket, in the order the build loop lends them', async () => {
			const b = bench();
			b.tickets = [written('2'), written('3'), written('4')];
			const steps = await open(b, { steps: [critique] });
			await steps.runAt('afterAllTickets', null);
			expect(b.asked[0]?.tickets?.map((t) => [t.id, t.body])).toEqual([
				['2', 'Body of 2.'],
				['3', 'Body of 3.'],
				['4', 'Body of 4.']
			]);
		});

		it('gives an afterEachTicket Step the Tickets built so far, ending at the one it runs after', async () => {
			const b = bench();
			b.tickets = [written('2'), written('3'), written('4')];
			const steps = await open(b, { steps: [lint] });
			await steps.runAt('afterEachTicket', ticket('3'));
			expect(b.asked[0]?.tickets?.map((t) => t.id)).toEqual(['2', '3']);
			expect(b.asked[0]?.ticket?.id).toBe('3');
		});

		it('gives a Step none for a Lone issue, which lends no Tickets', async () => {
			const b = bench();
			b.tickets = [];
			const steps = await open(b, { steps: [critique] });
			await steps.runAt('afterAllTickets', null);
			expect(b.asked[0]).not.toHaveProperty('tickets');
		});
	});

	it('starts nothing at a point with no Step to run', async () => {
		const b = bench();
		const steps = await open(b, { steps: [critique], serve: 'npm run dev' });
		expect(await steps.runAt('afterEachTicket', ticket('2'))).toEqual({ kind: 'next' });
		expect(b.asked).toEqual([]);
		expect(b.serves).toEqual([]);
	});

	it.each([
		['blocked', 'it reported itself blocked: which palette?', 'w/critique: blocked'],
		['failed', 'it reached its budget', 'w/critique: failed: it reached its budget'],
		['red', 'its changes leave the check failing', 'w/critique: round 1']
	] as const)(
		'throws a Step away that is %s, runs the next one, and reports it not done',
		async (act, why, outcome) => {
			const b = bench();
			b.agent = (req) => {
				b.checkOk = req.step.name !== 'critique' || act !== 'red';
				const { sessionId } = req;
				if (req.step.name === 'critique' && act === 'blocked')
					return { kind: 'blocked', blocker: 'which palette?', sessionId, costUsd: 1 };
				if (req.step.name === 'critique' && act === 'failed')
					return { kind: 'failed', why, failure: 'budget', sessionId, costUsd: 15.2 };
				return stepDone(req);
			};
			const steps = await open(b, { steps: [critique, polish] });
			expect(await steps.runAt('afterAllTickets', null)).toEqual({ kind: 'next' });

			expect(b.reverts).toEqual(['head-0']);
			expect(b.commits.map((c) => c.key)).toEqual(['w/polish']);
			expect(outcomes(b)[0]).toBe(outcome);
			expect(b.said).toContain(`w/critique: not done, ${why}`);
			expect(steps.section([], ref)).toBe(
				`## Workflow \`w\`\n\n- \`critique\`: **not done**, ${why}; its changes were thrown away\n- \`polish\`: done`
			);
		}
	);

	it('tries a Step round again, in a new Session, after a passing failure', async () => {
		const b = bench();
		let tries = 0;
		b.agent = (req) =>
			(tries += 1) === 1
				? {
						kind: 'failed',
						why: 'claude exited with code 1 and no result: overloaded',
						failure: 'passing',
						sessionId: req.sessionId,
						costUsd: 1
					}
				: stepDone(req);
		const steps = await open(b, { steps: [critique] });
		expect(await steps.runAt('afterAllTickets', null)).toEqual({ kind: 'next' });

		expect(b.asked.map((s) => s.sessionId)).toEqual(['session-1', 'session-2']);
		expect(b.commits.map((c) => c.key)).toEqual(['w/critique']);
		expect(b.logged.map((e) => [e.session, e.outcome.slice(0, 20), e.failure])).toEqual([
			['session-1', 'w/critique: failed: ', 'passing'],
			['session-2', 'w/critique: round 1', undefined]
		]);
	});

	it('runs a Step again in its own Session until its condition holds, and lists what is left when it never does', async () => {
		const b = bench();
		b.agent = (req) => stepDone(req, { untilHolds: false, left: ['a.ts: unused import'] });
		const steps = await open(b, { steps: [tidy(2)] });
		await steps.runAt('afterAllTickets', null);

		expect(b.asked.map((s) => [s.sessionId, s.round, s.rounds, s.left])).toEqual([
			['session-1', 1, 2, []],
			['session-1', 2, 2, ['a.ts: unused import']]
		]);
		expect(b.commits.map((c) => [c.key, c.summary])).toEqual([['w/tidy', 'did it\n\ndid it']]);
		expect(outcomes(b)).toEqual(['w/tidy: round 1', 'w/tidy: round 2']);
		expect(steps.reports([])).toMatchObject([
			{ state: 'unmet', rounds: 2, left: ['a.ts: unused import'] }
		]);
		expect(steps.section([], ref)).toContain(
			'did not hold after 2 rounds. Left:\n  - a.ts: unused import'
		);
	});

	it('tells the Logbook how each round of a Step with an until ended, and nothing of a Step with none', async () => {
		const b = bench();
		b.agent = (req) =>
			stepDone(req, {
				untilHolds: req.round > 1,
				left: req.round > 1 ? [] : ['a.ts: unused import']
			});
		const steps = await open(b, { steps: [tidy(3), critique] });
		await steps.runAt('afterAllTickets', null);
		expect(b.ended).toEqual([
			{
				step: 'tidy',
				round: 1,
				rounds: 3,
				holds: false,
				left: ['a.ts: unused import'],
				session: 'session-1'
			},
			{ step: 'tidy', round: 2, rounds: 3, holds: true, left: [], session: 'session-1' }
		]);
	});

	it('lists what a done Step left for a person, whether or not it has an until, each item on one line', async () => {
		const b = bench();
		b.agent = (req) =>
			stepDone(req, {
				left:
					req.step.name === 'tidy' ? ['Keep the\n  old key?', 'Is b.ts used?'] : ['Pick a tone.']
			});
		const steps = await open(b, { steps: [tidy(3), critique, polish] });
		await steps.runAt('afterAllTickets', null);
		expect(steps.section([], ref)).toBe(
			'## Workflow `w`\n\n- `tidy`: done. Left for you:\n  - Keep the old key?\n  - Is b.ts used?\n- `critique`: done. Left for you:\n  - Pick a tone.\n- `polish`: done. Left for you:\n  - Pick a tone.'
		);
		expect(leftBySteps(steps.reports([]))).toBe(4);
	});

	it('still lists what a Step left in an earlier run, which this run does not run again', async () => {
		const b = bench();
		b.done = ['w/tidy', 'w/critique', 'w/polish'];
		const at = {
			kind: 'stepVerdict',
			at: '2026-01-01T00:00:00Z',
			workflow: 'w',
			feature: '1'
		} as const;
		b.verdicts = [
			{ ...at, step: 'tidy', verdict: 'unmet', rounds: 2, left: ['a.ts: unused import'] },
			{ ...at, step: 'critique', verdict: 'done', rounds: 1, left: ['Pick a tone.'] }
		];
		const steps = await open(b, { steps: [tidy(2), critique, polish] });
		await steps.runAt('afterAllTickets', null);
		expect(b.asked).toEqual([]);
		expect(steps.section([], ref)).toBe(
			'## Workflow `w`\n\n- `tidy`: its condition (no lint warnings remain) did not hold after 2 rounds. Left:\n  - a.ts: unused import\n- `critique`: done. Left for you:\n  - Pick a tone.\n- `polish`: done'
		);
	});

	it('stops a Step when its condition holds, before maxRounds', async () => {
		const b = bench();
		b.agent = (req) => stepDone(req, { untilHolds: req.round > 1 });
		const steps = await open(b, { steps: [tidy(3)] });
		await steps.runAt('afterAllTickets', null);
		expect(b.asked).toHaveLength(2);
		expect(steps.section([], ref)).toContain('- `tidy`: done');
	});

	it('runs a Step on its own budget, each round on what is left, until less than a dollar is', async () => {
		const b = bench();
		b.agent = (req) => stepDone(req, { untilHolds: false, costUsd: 1.5 });
		const steps = await open(b, { steps: [tidy(5, { budgetUsd: 4 })] });
		await steps.runAt('afterAllTickets', null);
		expect(b.asked.map((s) => s.budgetUsd)).toEqual([4, 2.5, 1]);
		expect(b.fixes.map((f) => [f.cap, f.spent])).toEqual([
			[4, 1.5],
			[4, 3],
			[4, 4.5]
		]);
		expect(steps.reports([])).toMatchObject([{ state: 'unmet', rounds: 3 }]);
	});

	it("gives a Step and its fix rounds the Workflow's commands, tools and localhost network", async () => {
		const b = bench();
		const extras = {
			allowedCommands: ['npm run e2e'],
			allowedTools: ['mcp__browser__*'],
			localNetwork: true
		};
		b.checkOk = false;
		b.fixer = (work) => ({
			check: { ok: true, tail: '' },
			spent: work.spent + 1,
			summaries: ['fixed the lint']
		});
		const steps = await open(b, { steps: [critique], ...extras });
		await steps.runAt('afterAllTickets', null);

		expect(b.asked[0]?.extras).toEqual(extras);
		expect(b.fixes).toEqual([
			{
				ticket: null,
				name: 'w/critique',
				sessionId: 'session-1',
				cap: 15,
				spent: 1,
				of: { kind: 'step', step: critique, extras },
				stepRound: { name: 'w/critique', round: 1 }
			}
		]);
		expect(b.commits[0]?.summary).toBe('did it\n\nfixed the lint');
	});

	it('serves on the first reserved port while its Steps run, and stops it after', async () => {
		const b = bench();
		const steps = await open(
			b,
			{ steps: [critique, polish], serve: 'npm run dev' },
			{ portEnv: PORTS }
		);
		await steps.runAt('afterAllTickets', null);
		expect(b.serves).toEqual([{ command: 'npm run dev', cwd: FOLDER, port: 4500 }]);
		expect(b.stopped).toBe(1);
		expect(b.said[0]).toBe('#1: serving npm run dev');
	});

	it('reports every Step not done when the serve command fails to start, and starts no Session', async () => {
		const b = bench();
		b.serveOk = false;
		const steps = await open(b, { steps: [critique, polish], serve: 'npm run dev' });
		expect(await steps.runAt('afterAllTickets', null)).toEqual({ kind: 'next' });
		expect(b.asked).toEqual([]);
		expect(b.stopped).toBe(0);
		expect(steps.reports([]).map((r) => [r.step.name, r.state, r.why])).toEqual([
			['critique', 'undone', 'its serve command failed: port already in use'],
			['polish', 'undone', 'its serve command failed: port already in use']
		]);
	});

	const WHY = "the plan's usage limit was reached";
	const ids = (req: StepRequest) => ({ sessionId: req.sessionId, costUsd: 1 });
	it.each([
		{
			name: 'its Session pauses',
			end: { kind: 'paused', why: WHY },
			agent: (req: StepRequest): StepOutcome => ({ kind: 'paused', why: WHY, ...ids(req) }),
			outcome: `w/critique: paused: ${WHY}`
		},
		{
			name: 'a person stops its Session',
			end: { kind: 'aborted' },
			agent: (req: StepRequest): StepOutcome => ({ kind: 'aborted', ...ids(req) }),
			outcome: 'w/critique: stopped by a person'
		},
		{
			name: 'its fix rounds pause',
			end: { kind: 'paused', why: WHY },
			fixer: (work: FixWork): FixEnd => ({
				check: { ok: false, tail: '' },
				spent: work.spent,
				summaries: [],
				halt: { kind: 'paused', why: WHY }
			}),
			outcome: 'w/critique: round 1'
		},
		{
			name: 'a person stops it during its check or fix rounds',
			end: { kind: 'aborted' },
			fixer: (work: FixWork): FixEnd => ({
				check: { ok: false, tail: '' },
				spent: work.spent,
				summaries: [],
				halt: { kind: 'aborted' }
			}),
			outcome: 'w/critique: round 1'
		}
	] as const)(
		"halts the run, reverting the Step's work and running no other, when $name",
		async ({ end, outcome, agent, fixer }) => {
			const b = bench();
			b.agent = agent ?? b.agent;
			b.fixer = fixer ?? b.fixer;
			const steps = await open(b, { steps: [critique, polish] });
			expect(await steps.runAt('afterAllTickets', null)).toEqual(end);

			expect(b.reverts).toEqual(['head-0']);
			expect(b.commits).toEqual([]);
			expect(b.asked.map((s) => s.step.name)).toEqual(['critique']);
			expect(outcomes(b)).toEqual([outcome]);
		}
	);

	it('pauses before a Step once the day has spent its limit, and halts when a person stopped the run', async () => {
		const b = bench();
		b.dailyPause = 'the daily limit';
		const steps = await open(b, { steps: [critique] });
		expect(await steps.runAt('afterAllTickets', null)).toEqual({
			kind: 'paused',
			why: 'the daily limit',
			limit: { limit: 'daily', window: null, fill: null }
		});
		b.dailyPause = null;
		b.aborted = true;
		expect(await steps.runAt('afterAllTickets', null)).toEqual({ kind: 'aborted' });
		expect(b.asked).toEqual([]);
	});

	it('runs no Step the branch holds already, and reports it done', async () => {
		const b = bench();
		b.done = ['w/critique', 'w/lint #2'];
		const steps = await open(b, { steps: [critique, lint, polish] });
		await steps.runAt('afterEachTicket', ticket('2'));
		await steps.runAt('afterAllTickets', null);

		expect(b.asked.map((s) => s.step.name)).toEqual(['polish']);
		expect(steps.section(['2'], ref)).toBe(
			'## Workflow `w`\n\n- `critique`: done\n- `lint` (after #2): done\n- `polish`: done'
		);
	});

	it('lists the Steps after all Tickets as not run while the Feature is not complete', async () => {
		const b = bench();
		const steps = await open(b, { steps: [lint, critique] });
		await steps.runAt('afterEachTicket', ticket('2'));
		expect(steps.section(['2'], ref)).toBe(
			'## Workflow `w`\n\n- `lint` (after #2): done\n- `critique`: **not done**, it did not run, as the Feature is not complete; its changes were thrown away'
		);
	});

	it('has no section when no Step ran or is waiting', async () => {
		const steps = await open(bench(), { steps: [lint] });
		expect(steps.section([], ref)).toBeNull();
	});

	it('names the model and effort the Workflow set, above its Steps', async () => {
		const b = bench();
		b.done = ['w/critique'];
		const steps = await open(b, { steps: [critique], model: 'opus', effort: 'high' });
		expect(steps.section([], ref)).toBe(
			"## Workflow `w`\n\nBuilt on the Workflow's model `opus` and effort `high`, save where `--model` or `--effort`, a Ticket's own line, a Take's model or a Step's own named another. The Review ran on its own.\n\n- `critique`: done"
		);
	});

	it('has a section for a Workflow that set only a model, though no Step ran', async () => {
		const steps = await open(bench(), { steps: [], model: 'opus' });
		const section = steps.section([], ref);
		expect(section).toContain("Built on the Workflow's model `opus`, save where");
		expect(section).not.toContain('effort `');
		expect(section).not.toContain('\n- ');
	});

	it('says nothing of a model or effort when the Workflow set neither', async () => {
		const b = bench();
		b.done = ['w/critique'];
		const steps = await open(b, { steps: [critique] });
		expect(steps.section([], ref)).toBe('## Workflow `w`\n\n- `critique`: done');
	});
});

describe('the code', () => {
	it('names no skill: a Workflow brings its own', () => {
		const root = fileURLToPath(new URL('..', import.meta.url));
		const name = new RegExp(['impe', 'ccable'].join(''), 'i');
		const found = globSync('src/**/*.ts', { cwd: root }).filter((f) =>
			name.test(readFileSync(join(root, f), 'utf8'))
		);
		expect(found).toEqual([]);
	});
});
