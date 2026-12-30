// A world of stand-ins the build loop runs over, shared by the specs of the loop and of its parts: the fake Tracker and Code host, worktrees in memory or in real git, and a scripted Coding agent and check.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { baseRuns, type BaseRuns } from '../base-run.js';
import { baseTurns, type BaseTurns } from '../base-turns.js';
import { LIMITS, type Deps, type Setup } from '../build.js';
import { CHECK_OUTPUT, QUICK_OUTPUT } from '../check.js';
import type {
	BuildOutcome,
	BuildRequest,
	ConflictsOutcome,
	ConflictsRequest,
	Ended,
	FeedbackOutcome,
	FeedbackRequest,
	FixOutcome,
	FixRequest,
	JudgeOutcome,
	JudgeRequest,
	PreflightOutcome,
	PreflightRequest,
	ReviewOutcome,
	ReviewRequest,
	ReviewRoundOutcome,
	ReviewRoundRequest,
	StepOutcome,
	StepRequest,
	VerifierOutcome,
	VerifierRequest
} from '../coding-agent.js';
import { withoutTermLinks } from '../footer.js';
import { gateReport } from '../gate.js';
import type { Env } from '../git.js';
import { DEFAULT_PARALLEL_CHECKS } from '../person-config.js';
import type { Page, Review } from '../prompt.js';
import type { Served } from '../serve.js';
import { DEFAULT_SIGNAL_NAMES } from '../signals.js';
import type { ModelUsage, Spend } from '../spend.js';
import type { Doing, Happened } from '../status.js';
import { turns, type Turns } from '../turns.js';
import { BASE_WORKTREE, openBaseWorktree, openWorktree } from '../worktree.js';
import { fakeCapture, type FakeCapture } from './capture.js';
import { FakeCodeHost } from './code-host.js';
import { memoryLogbook, type MemoryLogbook } from './logbook.js';
import { memorySpend } from './spend.js';
import { FakeTracker } from './tracker.js';
import { memoryWorktrees, type MemoryWorktrees } from './worktree.js';

// What the scripted agent does with each Ticket's build, by the Ticket's id.
// 'flaky' ends on a Passing fault `flaky` times, leaving a file, and then builds; 'down' does so every time; 'empty' says it built but writes no file
type Act =
	| 'build'
	| 'ask'
	| 'fail'
	| 'flaky'
	| 'down'
	| 'lasting'
	| 'lasting-other'
	| 'empty'
	// says the branch already does what the Ticket asks, with its evidence, and writes no file
	| 'already'
	// fails for a lasting reason whose message holds the output the agent printed
	| 'noisy';

// What the scripted agent gives as evidence when it says the branch already does what a Ticket asks.
export const ALREADY_EVIDENCE =
	'src/escape.ts:3 exports escapeHtml, and src/escape.spec.ts holds it';

// One piece of work the build loop asked the Coding agent for.
export type Work =
	| BuildRequest
	| FixRequest
	| StepRequest
	| FeedbackRequest
	| ConflictsRequest
	| ReviewRequest
	| ReviewRoundRequest
	| JudgeRequest
	| PreflightRequest
	| VerifierRequest;

// How any kind of work can end besides its answer.
export type Ending = Ended & { readonly sessionId: string; readonly costUsd: number };

export interface World {
	// whether its worktrees are real git; if not they are in memory, in `trees`
	readonly git: boolean;
	readonly trees: MemoryWorktrees;
	readonly root: string;
	// where its worktrees are made
	readonly worktrees: string;
	readonly env: Record<string, string | undefined>;
	readonly tracker: FakeTracker;
	readonly host: FakeCodeHost;
	// what the loop records, in place of .factory/runs.jsonl
	readonly spend: Spend;
	// what the loop writes, in place of .factory/logbook/
	readonly logbook: MemoryLogbook;
	readonly asked: Work[];
	// each check command run, with the folder it ran in
	readonly checks: { readonly command: string; readonly cwd: string }[];
	// the environment each check ran with
	readonly checkEnvs: Env[];
	readonly setups: { readonly command: string; readonly cwd: string; readonly env: Env }[];
	// each quick command run, with its folder and environment
	readonly quicks: { readonly command: string; readonly cwd: string; readonly env: Env }[];
	// how each run of the quick command ends, the first run first; a run past the list is green
	quickOk: (boolean | 'broken')[];
	// the output a red quick command gives, read as a gate report that names the quick log; a short stand-in when unset
	quickOutput?: string;
	// each serve command started, and how many have been stopped
	readonly serves: {
		readonly command: string;
		readonly cwd: string;
		readonly port: number | null;
	}[];
	stopped: number;
	serveOk: boolean;
	// the screenshots the build asked for, and how the stand-in browser answers
	readonly capture: FakeCapture;
	// what the scripted agent does in a Workflow Step; the default builds nothing and holds
	stepAgent: (req: StepRequest) => StepOutcome;
	// what the scripted agent does in a fix round; the default says it fixed it
	fixAgent: (req: FixRequest) => FixOutcome;
	// what the scripted agent does in a Feedback round; the default changes a file and answers every piece
	feedbackAgent: (req: FeedbackRequest) => FeedbackOutcome;
	// whether a Feedback round leaves a changed file; the default does
	feedbackWrites: boolean;
	// what the scripted agent answers in a Conflict fix, after it wrote each conflicting file; the default says it resolved them
	conflictsAgent: (req: ConflictsRequest) => ConflictsOutcome;
	// what the scripted agent's Spec axis of the Review says; the default approves
	reviewAgent: (req: ReviewRequest) => ReviewOutcome;
	// what its Standards axis says; null, the default, is a base branch with no rules file, so the axis is skipped and starts no Session
	standardsAgent: ((req: ReviewRequest) => ReviewOutcome) | null;
	// what the scripted agent does in a Review round; the default changes a file and says it fixed the issues
	reviewRoundAgent: (req: ReviewRoundRequest) => ReviewRoundOutcome;
	// whether a Review round leaves a changed file; the default does
	reviewRoundWrites: boolean;
	// what the scripted judge of a Ticket's green Takes answers; the default names the last of them, at a cost of $0.50
	judgeAgent: (req: JudgeRequest) => JudgeOutcome;
	// what the scripted agent's Preflight answers; the default says buildable, at a cost of $0.40
	preflightAgent: (req: PreflightRequest) => PreflightOutcome;
	// whether the Preflight leaves a changed file; the default does not
	preflightWrites: boolean;
	// what the scripted Verifier answers: the specs it wrote and the criteria it skipped; the default writes none, at a cost of $0.30
	verifyAgent: (req: VerifierRequest) => VerifierOutcome;
	// the folders the Verifier's specs were staged in, each with its files
	readonly staged: { readonly folder: string; readonly files: readonly string[] }[];
	acts: Record<string, Act>;
	// how many Passing faults a 'flaky' Ticket has before it builds
	flaky: number;
	// the waits the loop asked for between tries
	readonly waits: number[];
	// the tries each Ticket's build has had
	readonly tries: Record<string, number>;
	// the test the scripted agent says shows a Ticket's bug, by Ticket
	tests: Record<string, string>;
	// the pages the scripted agent says show a Ticket's work, by Ticket
	pages: Record<string, Page[]>;
	// the Assumptions the scripted agent names when it builds a Ticket, by Ticket
	assumed: Record<string, string[]>;
	// the test files, each with the criterion it shows, that the scripted agent names when it builds a Ticket and is asked to (`tests` of the request), by Ticket
	shows: Record<string, { file: string; criterion: string }[]>;
	// an end to give a piece of work in place of the scripted agent's answer
	settle: (req: Work) => Ending | undefined;
	// what every Session reports of the models it ran on, when set
	models: readonly ModelUsage[] | undefined;
	checkOk: boolean;
	// what a red check prints, read by the real gate report with no gate set, or by the run's number (1 for the first check); unset, a red check reports one lint line
	checkOutput: string | ((run: number) => string) | undefined;
	// a red check and a red quick command whose whole output could not be saved to a file, so their results name none
	outputUnsaved: boolean;
	// a failing check that never ran, as a missing command makes
	checkBroken: boolean;
	// the run's Base runs, which two builds on one world share as two Slots do
	readonly baseRuns: BaseRuns;
	// the base worktree's turns, which the Base runs and the Proof runs share
	readonly baseTurns: BaseTurns;
	// the run's Turns; a spec about the limit gives its own number
	turns: Turns;
	// the files a Ticket's build Session writes besides its own, by Ticket
	writes: Record<string, string[]>;
	// what a Proof run's command prints on the base, read as a red check's is; null, the default, is green
	proofOutput: (command: string) => string | null;
	// each Proof run's command on the base, with the files the base worktree held besides its commit as it ran
	readonly proofRuns: {
		readonly command: string;
		readonly env: Record<string, string | undefined>;
		readonly held: readonly string[];
	}[];
	// each check run in the base worktree, by its folder; never in `checks`
	readonly baseChecks: string[];
	// what the check prints on the base, read as a red check's is; unset, the base is green
	baseOutput: string | undefined;
	// the check on the base could not run
	baseBroken: boolean;
	// how setup ends in the base worktree
	baseSetupOk: boolean;
	setupOk: boolean;
	// the Sessions this machine has not got, as a Session made on another machine is
	readonly goneSessions: Set<string>;
	// what the loop told .factory/status.json, in order
	readonly doing: Doing[];
	readonly happened: Happened[];
}

export const stepDone = (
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

// A Feedback round's answer that answers every piece it was given, at a cost of $2.
export const answerAll = (req: FeedbackRequest): FeedbackOutcome => ({
	kind: 'answered',
	summary: 'Answered the review.',
	items: req.feedback.map((f) => ({ id: f.id, answered: true, note: `Changed it for ${f.id}.` })),
	sessionId: req.sessionId,
	costUsd: 2
});

// The Review's answer, at a cost of $0.50: an approve finds no issue, changes one nit unless `issues` says otherwise. Nightjar decides the verdict from the issues, whatever the answer's `verdict` says.
export const reviewed = (
	req: ReviewRequest,
	verdict: 'approve' | 'changes',
	issues: Review['issues'] = verdict === 'approve'
		? []
		: [{ file: 'a.ts', line: 2, problem: 'nit', fix: 'agent' }]
): ReviewOutcome => ({
	kind: 'reviewed',
	review: {
		verdict,
		summary: verdict === 'approve' ? 'Reads well.' : 'One bug.',
		issues
	},
	sessionId: req.sessionId,
	costUsd: 0.5
});

// A world in the folder `dir`: its worktrees are made under it, in real git when `git` says so.
export function worldOf(o: {
	git: boolean;
	root: string;
	env: Record<string, string | undefined>;
	dir: string;
}): World {
	const { root, env, dir } = o;
	const tracker = new FakeTracker('ann', () => new Date(2026, 9, 30, 8));
	// these specs read the words of the Status note and the comments; the links to the Words page those add are `linkTerms`', which its own specs and 'links the first use of each term' in build.spec.ts read from the comments as posted
	const { note, said } = tracker;
	tracker.note = (id) => {
		const text = note(id);
		return text === undefined ? text : withoutTermLinks(text);
	};
	tracker.said = (id) => said(id).map(withoutTermLinks);
	// the Feature lists 3 first, but 3 waits for 2
	tracker.add({
		id: '1',
		title: 'One escape',
		assignees: ['ann'],
		signals: ['go'],
		children: ['3', '2']
	});
	tracker.add({ id: '2', title: 'Share the function', signals: ['ready'] });
	tracker.add({ id: '3', title: 'Use it in marks', signals: ['ready'], blockedBy: ['2'] });
	const host = new FakeCodeHost();
	// the branch here fetches what the Code host holds
	const trees = memoryWorktrees((branch) => host.branchMessages(branch));
	const inBase = baseTurns();
	// a push brings the branch's commits to the Code host, oldest first
	host.commitsAt = (folder) => [...trees.messages(folder)].reverse();
	return {
		git: o.git,
		trees,
		root,
		worktrees: join(dir, 'worktrees'),
		env,
		tracker,
		host,
		spend: memorySpend(),
		logbook: memoryLogbook(),
		asked: [],
		checks: [],
		checkEnvs: [],
		setups: [],
		quicks: [],
		quickOk: [],
		serves: [],
		stopped: 0,
		serveOk: true,
		capture: fakeCapture(),
		stepAgent: (req) => stepDone(req),
		fixAgent: (req) => ({ kind: 'fixed', summary: 'fixed', sessionId: req.resume, costUsd: 1 }),
		feedbackAgent: (req) => answerAll(req),
		conflictsAgent: (req) => ({
			kind: 'resolved',
			summary: 'Kept both sides.',
			files: req.files,
			sessionId: req.sessionId,
			costUsd: 2
		}),
		reviewAgent: (req) => reviewed(req, 'approve'),
		standardsAgent: null,
		reviewRoundAgent: (req) => ({
			kind: 'fixed',
			summary: 'Fixed what the Review found.',
			declined: [],
			sessionId: req.sessionId,
			costUsd: 2
		}),
		reviewRoundWrites: true,
		feedbackWrites: true,
		judgeAgent: (req) => ({
			kind: 'picked',
			winner: req.takes.at(-1)?.k ?? 0,
			reason: 'It does all the Ticket asks.',
			sessionId: req.sessionId,
			costUsd: 0.5
		}),
		preflightAgent: (req) => ({
			kind: 'answered',
			answer: { answer: 'buildable' },
			sessionId: req.sessionId,
			costUsd: 0.4
		}),
		preflightWrites: false,
		verifyAgent: (req) => ({
			kind: 'answered',
			answer: { specs: [], skipped: [] },
			sessionId: req.sessionId,
			costUsd: 0.3
		}),
		staged: [],
		acts: {},
		flaky: 1,
		waits: [],
		tries: {},
		tests: {},
		pages: {},
		assumed: {},
		shows: {},
		settle: () => undefined,
		models: undefined,
		checkOk: true,
		checkOutput: undefined,
		outputUnsaved: false,
		checkBroken: false,
		baseRuns: baseRuns(undefined, inBase),
		baseTurns: inBase,
		turns: turns(DEFAULT_PARALLEL_CHECKS),
		writes: {},
		proofOutput: () => null,
		proofRuns: [],
		baseChecks: [],
		baseOutput: undefined,
		baseBroken: false,
		baseSetupOk: true,
		setupOk: true,
		goneSessions: new Set(),
		doing: [],
		happened: []
	};
}

export const askedOf = <K extends Work['kind']>(world: World, kind: K) =>
	world.asked.filter((r): r is Extract<Work, { kind: K }> => r.kind === kind);

export function deps(world: World): Deps {
	let id = 0;
	const answer = <T>(req: Work, got: () => T): Promise<T | Ending> => {
		world.asked.push(req);
		const outcome = world.settle(req) ?? got();
		return Promise.resolve(
			world.models === undefined ? outcome : { ...outcome, models: world.models }
		);
	};
	return {
		tracker: world.tracker,
		codeHost: world.host,
		codingAgent: {
			build: (req) =>
				answer(req, (): BuildOutcome => {
					const n = req.ticket.id;
					const act = world.acts[n] ?? 'build';
					// a note's Session may write only its note
					const file = req.output === 'note' ? `docs/research/${n}.md` : `ticket-${n}.txt`;
					if (act !== 'empty' && act !== 'already') write(world, req.at.folder, file);
					for (const more of world.writes[n] ?? []) write(world, req.at.folder, more);
					const { sessionId } = req;
					if (act === 'ask') {
						const questions = [{ question: 'Which file?', recommendation: 'marks.ts' }];
						return { kind: 'questions', questions, sessionId, costUsd: 2 };
					}
					if (act === 'flaky' || act === 'down') {
						const tried = (world.tries[n] = (world.tries[n] ?? 0) + 1);
						if (act === 'down' || tried <= world.flaky) {
							write(world, req.at.folder, 'half-done.txt');
							return {
								kind: 'failed',
								why: `claude exited with code 1 and no result: overloaded, try ${String(tried)}`,
								failure: 'passing',
								sessionId,
								costUsd: 1
							};
						}
					}
					if (act === 'noisy') {
						return {
							kind: 'failed',
							why: 'claude exited with code 2\ntrace line 1\ntrace line 2',
							failure: 'lasting',
							sessionId,
							costUsd: 1
						};
					}
					if (act === 'lasting' || act === 'lasting-other') {
						return {
							kind: 'failed',
							why: act === 'lasting' ? 'the login is rejected' : 'the disk is full',
							failure: 'lasting',
							sessionId,
							costUsd: 1
						};
					}
					if (act === 'fail') {
						return {
							kind: 'failed',
							why: 'it reached its budget',
							failure: 'budget',
							sessionId,
							costUsd: 15.2
						};
					}
					const test = world.tests[n];
					const pages = world.pages[n];
					const assumptions = world.assumed[n];
					const shows = req.tests === true ? world.shows[n] : undefined;
					return {
						kind: 'built',
						summary: `Built #${n}`,
						...(test === undefined ? {} : { test }),
						...(pages === undefined ? {} : { pages }),
						...(assumptions === undefined ? {} : { assumptions }),
						...(shows === undefined ? {} : { tests: shows }),
						...(act === 'already' ? { alreadyDone: ALREADY_EVIDENCE } : {}),
						sessionId,
						costUsd: 3
					};
				}),
			fix: (req) => answer(req, () => world.fixAgent(req)),
			step: (req) => answer(req, () => world.stepAgent(req)),
			feedback: (req) =>
				answer(req, () => {
					if (world.feedbackWrites) write(world, req.at.folder, `feedback-${req.sessionId}.txt`);
					return world.feedbackAgent(req);
				}),
			// the Session writes each conflicting file, as one that resolves it does
			conflicts: (req) =>
				answer(req, () => {
					for (const file of req.files) write(world, req.at.folder, file);
					return world.conflictsAgent(req);
				}),
			review: (req) => {
				const agent = req.axis === 'standards' ? world.standardsAgent : world.reviewAgent;
				// as the Coding agent does on a base branch with no rules file: no Session, nothing asked
				if (agent === null) {
					return Promise.resolve({ kind: 'skipped', sessionId: req.sessionId, costUsd: 0 });
				}
				return answer(req, () => agent(req));
			},
			reviewRound: (req) =>
				answer(req, () => {
					if (world.reviewRoundWrites) write(world, req.at.folder, `review-${req.sessionId}.txt`);
					return world.reviewRoundAgent(req);
				}),
			judge: (req) => answer(req, () => world.judgeAgent(req)),
			preflight: (req) =>
				answer(req, () => {
					if (world.preflightWrites) write(world, req.at.folder, 'preflight.txt');
					return world.preflightAgent(req);
				}),
			verify: (req) => answer(req, () => world.verifyAgent(req))
		},
		// the Verifier's specs are staged in a folder the in-memory worktrees can copy from
		stage: (files) => {
			const folder = `${world.worktrees}/.stage-${String(world.staged.length + 1)}`;
			for (const [file, text] of files) world.trees.write(folder, file, text);
			world.staged.push({ folder, files: [...files.keys()] });
			return Promise.resolve({ folder, remove: () => Promise.resolve() });
		},
		// whether the Feature's worktree holds a file, read from the adapter the world runs over
		holds: (folder, file) =>
			Promise.resolve(world.git ? existsSync(join(folder, file)) : world.trees.has(folder, file)),
		// a Proof run's command, on the base; a green one keeps its output, as the real one does
		runProof: (command, cwd, env) => {
			const held = world.git ? untracked(world, cwd) : world.trees.left(cwd);
			world.proofRuns.push({ command, env, held: [...held].sort() });
			const output = world.proofOutput(command);
			if (output === null) {
				return Promise.resolve({ ok: true, tail: `The output:\n${command}: all passed` });
			}
			const red = gateReport(output, {}, () => null);
			return Promise.resolve({ ok: false, tail: red.report, failing: red.failing });
		},
		runCheck: (command, cwd, env) => {
			// the check knows the tree it runs in: the base worktree answers as the base does
			if (cwd === baseTree(world)) {
				world.baseChecks.push(cwd);
				if (world.baseBroken) {
					return Promise.resolve({ ok: false, tail: 'sh: tsc: command not found', broken: true });
				}
				if (world.baseOutput === undefined) return Promise.resolve({ ok: true, tail: '' });
				const red = gateReport(world.baseOutput, {}, () => null, CHECK_OUTPUT);
				return Promise.resolve({
					ok: false,
					tail: red.report,
					fingerprint: red.fingerprint,
					failing: red.failing
				});
			}
			world.checks.push({ command, cwd });
			world.checkEnvs.push(env);
			if (world.checkBroken) {
				return Promise.resolve({ ok: false, tail: 'sh: tsc: command not found', broken: true });
			}
			if (!world.checkOk && world.checkOutput !== undefined) {
				const output =
					typeof world.checkOutput === 'function'
						? world.checkOutput(world.checks.length)
						: world.checkOutput;
				const red = gateReport(output, {}, () => null, CHECK_OUTPUT);
				return Promise.resolve({
					ok: false,
					tail: red.report,
					excerpt: red.excerpt,
					fingerprint: red.fingerprint,
					failing: red.failing,
					...(world.outputUnsaved ? {} : { saved: CHECK_OUTPUT }),
					...(red.cut ? { cut: true as const } : {})
				});
			}
			const tail = `lint: 1 problem (run ${String(world.checks.length)})`;
			return Promise.resolve({ ok: world.checkOk, tail });
		},
		runQuick: (command, cwd, env) => {
			world.quicks.push({ command, cwd, env });
			const ok = world.quickOk[world.quicks.length - 1] ?? true;
			if (ok === 'broken') {
				return Promise.resolve({ ok: false, tail: 'sh: tsc: command not found', broken: true });
			}
			if (!ok && world.quickOutput !== undefined) {
				const red = gateReport(world.quickOutput, {}, () => null, QUICK_OUTPUT);
				return Promise.resolve({
					ok: false,
					tail: red.report,
					...(world.outputUnsaved ? {} : { saved: QUICK_OUTPUT }),
					...(red.cut ? { cut: true as const } : {})
				});
			}
			const tail = `src/a.ts(1,1): error TS2322 (quick run ${String(world.quicks.length)})`;
			return Promise.resolve(ok ? { ok: true, tail: '' } : { ok: false, tail });
		},
		runSetup: (command, cwd, env) => {
			world.setups.push({ command, cwd, env });
			const ok = cwd === baseTree(world) ? world.baseSetupOk : world.setupOk;
			return Promise.resolve({ ok, tail: 'deps: registry unreachable' });
		},
		capture: world.capture.capture,
		serve: (command, cwd, _env, port): Promise<Served> => {
			world.serves.push({ command, cwd, port });
			if (!world.serveOk) return Promise.resolve({ ok: false, tail: 'port already in use' });
			return Promise.resolve({
				ok: true,
				stop: () => {
					world.stopped += 1;
					return Promise.resolve();
				}
			});
		},
		spend: world.spend,
		logbook: world.logbook,
		openWorktree: world.git ? openWorktree : world.trees.open,
		openBaseWorktree: world.git ? openBaseWorktree : world.trees.openBase,
		baseRuns: world.baseRuns,
		baseTurns: world.baseTurns,
		turns: world.turns,
		sleep: (ms) => {
			world.waits.push(ms);
			return Promise.resolve();
		},
		now: () => new Date(2026, 9, 30, 9),
		newId: () => `session-${String((id += 1))}`,
		sessionExists: (sid) => !world.goneSessions.has(sid),
		say: () => undefined,
		status: {
			doing: (d) => world.doing.push(d),
			finished: () => undefined,
			happened: (h) => world.happened.push(h),
			codeMoved: () => undefined,
			refreshed: () => undefined
		}
	};
}

export const setup = (world: World, over: Partial<Setup> = {}): Setup => ({
	root: world.root,
	repo: 'o/r',
	worktrees: world.worktrees,
	baseBranch: 'main',
	check: 'make check',
	allowedCommands: ['make test', 'make lint *'],
	allowApiKey: false,
	env: world.env,
	limits: LIMITS,
	signals: DEFAULT_SIGNAL_NAMES,
	...over
});

// the base worktree, where a Base run checks the base commit
export const baseTree = (world: World) => join(world.worktrees, BASE_WORKTREE);

// What a scripted Session does in the worktree, over either adapter.
export function write(world: World, folder: string, file: string): void {
	if (world.git) {
		mkdirSync(join(folder, file, '..'), { recursive: true });
		writeFileSync(join(folder, file), 'work\n');
	} else world.trees.write(folder, file);
}

// The files a real worktree holds that its commit does not, as git lists them.
export function untracked(world: World, folder: string): string[] {
	const out = execFileSync('git', ['-C', folder, 'ls-files', '--others', '--exclude-standard'], {
		env: world.env,
		encoding: 'utf8'
	});
	return out.split('\n').filter(Boolean);
}
