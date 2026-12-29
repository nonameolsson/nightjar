// `nightjar explore <id>`: an Exploration. One Session investigates an issue in a worktree thrown away after it, and Nightjar posts what it found as one comment, building nothing (docs/adr/0033).
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import type { Args } from './args.js';
import { limitsOf } from './build.js';
import { runCheck, type RunCheck } from './check.js';
import type { Ready } from './checks.js';
import { codingAgent, pauseFacts, type CodingAgent, type ExploreOutcome } from './coding-agent.js';
import { DEFAULT_EXPLORE, serveReadyMs } from './config.js';
import { footer } from './footer.js';
import { fingerprinter, type Fingerprinter, type FingerprintSetup } from './fingerprint.js';
import type { Env } from './git.js';
import { fileSpend, ledgerPath } from './ledger.js';
import { DAILY_LIMIT, localMidnightAfter, type LimitFacts } from './limit.js';
import { exploreFailedStep, exploredStep, type NextStep } from './next-step.js';
import { leasePorts } from './ports.js';
import { fenced, type EarlierWriteUp, type ExploreAnswer } from './prompt.js';
import { say, why } from './say.js';
import { startServe, type Serve, type Served } from './serve.js';
import { NOT_RESUMED } from './session-runner.js';
import { runSession } from './session.js';
import type { SignalNames } from './signals.js';
import type { Entry, Spend } from './spend.js';
import type { Comment, ItemId, ReferencedItem, Tracker } from './tracker.js';
import { exploreFolder, openScratch, worktreesFor, type Scratch } from './worktree.js';

// The hidden last line of an Exploration's write-up, by which a later Exploration finds it among the issue's comments.
export const EXPLORATION_MARKER = '<!-- nightjar:exploration -->';

const samePerson = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

// Why `nightjar explore <id>` may not claim this issue, or null when it may: the Go's claim, with the explore Signal in the Go's place. Any issue may be explored, a Feature, a Ticket or neither.
export async function cannotExplore(
	tracker: Pick<Tracker, 'standing'>,
	person: string,
	id: ItemId
): Promise<string | null> {
	const { assignees, signals } = await tracker.standing(id);
	if (signals.includes('working')) {
		return `#${id} already carries the working Signal: another run is building or exploring it, or one stopped without clearing it. If none is running, take the Signal off and run again.`;
	}
	if (!assignees.some((a) => samePerson(a, person))) {
		return `#${id} is not assigned to ${person}, so Nightjar leaves it alone. Assign it to ${person} first.`;
	}
	if (!signals.includes('explore')) {
		return `#${id} does not carry the explore Signal, so Nightjar leaves it alone. Add the explore Signal first.`;
	}
	return null;
}

// Text the Session wrote reaches the comment as text: an HTML comment in it could hide a line or forge a marker Nightjar reads, and a fold's tag could end the fold early or hide what follows in one of its own.
const safe = (text: string) =>
	text.replace(/<!--/g, '&lt;!--').replace(/<(?=\/?(?:details|summary)\b)/gi, '&lt;');

const codeName = (text: string) => `\`${text.replace(/`/g, '')}\``;

const bullets = (items: readonly string[], none: string) =>
	items.length === 0 ? none : items.map((i) => `- ${safe(i)}`).join('\n');

const listed = (step: NextStep, mark: (at: number) => string) =>
	step.map((line, i) => `${mark(i)} ${line}`).join('\n');

// The write-up, in its settled order (docs/adr/0073): the cause (or what was ruled out), then what the person can do, then folded the reproduction, the probable fix, its side effects and one line on how sure and how wide; last the marker.
export function explorationText(a: ExploreAnswer, signals: SignalNames): string {
	const cause =
		a.cause === null
			? `### Cause not found\n\n### Ruled out\n\n${bullets(a.ruledOut, 'Nothing named.')}`
			: `### Cause\n\n${safe(a.cause)}`;
	const steps =
		a.reproduction.steps.length === 0
			? 'No steps found.'
			: a.reproduction.steps.map((s, i) => `${String(i + 1)}. ${safe(s)}`).join('\n');
	const test =
		a.reproduction.failingTest === null
			? ''
			: `\n\nA failing test that shows it:\n\n${fenced(a.reproduction.failingTest)}`;
	const radius = a.blastRadius.length === 0 ? 'none named' : a.blastRadius.map(codeName).join(', ');
	const facts = `**Confidence:** ${a.confidence} · **Reversible:** ${a.reversible ? 'yes' : 'no'} · **Blast radius:** ${radius}`;
	const rest = [
		`### Reproduction\n\n${steps}${test}`,
		`### Probable fix\n\n${a.fix === '' ? 'None proposed.' : safe(a.fix)}`,
		`### Side effects\n\n${bullets(a.sideEffects, 'None found.')}`,
		facts
	].join('\n\n');
	const body = [
		cause,
		`### What you can do\n\n${listed(exploredStep(signals, a.fix !== ''), () => '-')}`,
		`<details>\n<summary>Reproduction, probable fix and side effects</summary>\n\n${rest}\n\n</details>`
	].join('\n\n');
	return `${body}${footer('explore')}\n\n${EXPLORATION_MARKER}`;
}

// The comment on an Exploration that gave no answer: what to do, why, and the steps; no write-up, so no marker.
export const noAnswerText = (reason: string, signals: SignalNames): string =>
	`**Explore this issue again**\n\nNightjar found no answer, because ${safe(reason)}.\n\n${listed(exploreFailedStep(signals), (i) => `${String(i + 1)}.`)}${footer('explore')}`;

// Why an Exploration's Session gave no answer, for the comment, and its ledger line.
function ended(got: ExploreOutcome): {
	readonly reason: string | null;
	readonly line: Pick<Entry, 'outcome' | 'failure'>;
} {
	switch (got.kind) {
		case 'explored':
			return {
				reason: null,
				line: { outcome: got.answer.cause === null ? 'cause not found' : 'cause found' }
			};
		case 'failed':
			return {
				reason: `the agent failed: ${got.why}`,
				line: { outcome: `failed: ${got.why}`, failure: got.failure }
			};
		case 'paused':
			return { reason: `the agent paused: ${got.why}`, line: { outcome: `paused: ${got.why}` } };
		case 'aborted':
			return { reason: 'a person stopped the agent', line: { outcome: 'stopped by a person' } };
	}
}

export interface ExploreDeps {
	readonly tracker: Tracker;
	// whose issues to explore: the config's assignee, else the signed-in person
	readonly person: string;
	readonly agent: Pick<CodingAgent, 'explore'>;
	// makes the issue's throwaway worktree at the base branch
	readonly openScratch: (id: ItemId) => Promise<Scratch>;
	readonly runSetup: RunCheck;
	readonly serve: Serve;
	// the ledger: where the Session's cost is recorded, and the day's spend
	readonly spend: Spend;
	readonly dailyUsd: number;
	readonly repo: string;
	readonly signals: SignalNames;
	// the Session's caps: DEFAULT_EXPLORE's, or what factory.json's explore sets
	readonly usd: number;
	readonly minutes: number;
	// factory.json's setup and explore.serve
	readonly setupCommand?: string;
	readonly serveCommand?: string;
	// what setup and serve run with: the machine's environment and the reserved ports
	readonly env: Env;
	// the reserved port serve listens on, the first of ports.env; null with none
	readonly port: number | null;
	readonly now: () => Date;
	readonly newId: () => string;
	readonly say: (line: string) => void;
	readonly error: (line: string) => void;
	// what the ledger line says the Session ran under
	readonly fingerprint?: Fingerprinter;
}

// What the worktree came to before the Session: ready, or why no Session could run in it.
type Prepared =
	| { readonly ok: true; readonly served: Served | null }
	| { readonly ok: false; readonly reason: string };

async function prepare(d: ExploreDeps, id: ItemId, scratch: Scratch): Promise<Prepared> {
	if (d.setupCommand !== undefined) {
		d.say(`#${id}: setup: ${d.setupCommand}`);
		const got = await d.runSetup(d.setupCommand, scratch.folder, d.env);
		if (!got.ok) {
			return { ok: false, reason: `the repo's setup, \`${d.setupCommand}\`, failed` };
		}
	}
	if (d.serveCommand === undefined) return { ok: true, served: null };
	d.say(`#${id}: serving ${d.serveCommand}`);
	const served = await d.serve(d.serveCommand, scratch.folder, d.env, d.port);
	if (!served.ok) {
		return { ok: false, reason: `its serve command, \`${d.serveCommand}\`, failed` };
	}
	return { ok: true, served };
}

// The issue's comments with Nightjar's latest earlier write-up taken out of them, and that write-up. It is the newest comment by the signed-in person that ends with the marker: anyone else's comment imitating the marker is only a comment.
export function splitEarlier(
	all: readonly Comment[],
	me: string
): { readonly comments: readonly Comment[]; readonly earlier?: EarlierWriteUp } {
	const at = all.findLastIndex(
		(c) => samePerson(c.author, me) && c.body.trimEnd().endsWith(EXPLORATION_MARKER)
	);
	const found = all[at];
	if (found === undefined) return { comments: all };
	return {
		comments: all.filter((_, i) => i !== at),
		earlier: {
			body: found.body.trimEnd().slice(0, -EXPLORATION_MARKER.length).trimEnd(),
			at: found.at,
			seen: at
		}
	};
}

// The most issues an Exploration reads that its subject refers to.
export const MAX_REFERENCED = 5;

// The issues the subject refers to, for the prompt: none from a Tracker that cannot read them. A Tracker that fails here costs the Exploration these issues and no more: it goes on without them.
async function referencedBy(d: ExploreDeps, id: ItemId): Promise<ReferencedItem[]> {
	if (d.tracker.referenced === undefined) return [];
	try {
		return await d.tracker.referenced(id, MAX_REFERENCED);
	} catch (fault) {
		d.say(
			`#${id}: the issues it refers to could not be read, so none go to the Session: ${why(fault)}`
		);
		return [];
	}
}

// How an Exploration ended: the exit code `nightjar explore <id>` gives, and, when the day's limit left no room or its Session met the plan's usage limit, why (with the time the limit resets, in seconds, the next local midnight for the day's limit, and the plan's when it gave one); `--watch` waits out that pause and explores the issue then, where a code of 1 or 2 alone leaves it alone.
export interface ExploreEnd {
	readonly code: number;
	readonly paused?: string;
	readonly resetsAt?: number;
	// the limit a pause is on, by which `--watch` tells whether the person's changed settings end it
	readonly limit?: LimitFacts;
	// the Sessions' login failed, or every login of the Login pool, which no wait mends, so `--watch` ends as it does after a build
	readonly signedOut?: true;
}

// 0 when the write-up is posted, 1 when the day's limit leaves no room, the Session paused on the plan's usage limit (no comment, the explore Signal stays) or the Exploration gave no answer, 2 when the issue may not be explored. A fault of the Tracker after the claim is thrown, and leaves the working Signal on, as a build's does.
export async function runExplore(d: ExploreDeps, id: ItemId): Promise<number> {
	return (await exploreIssue(d, id)).code;
}

// runExplore, and for the day's limit the reason too.
export async function exploreIssue(d: ExploreDeps, id: ItemId): Promise<ExploreEnd> {
	const refusal = await cannotExplore(d.tracker, d.person, id);
	if (refusal !== null) {
		d.error(refusal);
		return { code: 2 };
	}
	const start = d.now();
	// what a pause on the daily limit carries, as a build's does
	const untilTomorrow = {
		resetsAt: localMidnightAfter(start),
		limit: { ...DAILY_LIMIT, usd: d.dailyUsd }
	};
	const over = d.spend.dayOver(start, d.dailyUsd);
	if (over !== null) {
		d.error(`no Exploration: ${over}`);
		return { code: 1, paused: over, ...untilTomorrow };
	}
	const left = d.spend.allowance(d.dailyUsd, d.spend.today(start));
	if (!left.enough) {
		const little = `$${left.usd.toFixed(2)} is left of the daily limit of $${d.dailyUsd.toFixed(2)}, too little for a Session`;
		d.error(`no Exploration: ${little}`);
		return { code: 1, paused: little, ...untilTomorrow };
	}
	const budgetUsd = Math.min(d.usd, left.usd);
	const issue = await d.tracker.feature(id);
	// all of them: a bug's reporter is often outside the trusted list, and the prompt marks every one as untrusted data
	const { comments, earlier } = splitEarlier(await d.tracker.comments(id), await d.tracker.me());
	const referenced = await referencedBy(d, id);
	await d.tracker.addSignal(id, 'working');
	d.say(
		`#${id}: exploring ${issue.title} in one Session, at most $${budgetUsd.toFixed(2)} and ${String(d.minutes)} minutes`
	);
	let reason: string | null;
	let answer: ExploreAnswer | null = null;
	let scratch: Scratch | null = null;
	let served: Served | null = null;
	// the plan's usage limit or a failed login stopped the Session: a pause, not an answer, so the issue keeps the explore Signal
	let paused: ({ readonly why: string } & ReturnType<typeof pauseFacts>) | null = null;
	try {
		scratch = await d.openScratch(id);
		const prepared = await prepare(d, id, scratch);
		if (!prepared.ok) reason = prepared.reason;
		else {
			served = prepared.served;
			const { folder, base } = scratch;
			// one Session, from `from`, and its ledger line
			const session = async (from: Date, usd: number, minutes: number) => {
				const got = await d.agent.explore({
					kind: 'explore',
					sessionId: d.newId(),
					folder,
					base,
					budgetUsd: usd,
					minutes,
					issue,
					comments,
					referenced,
					...(earlier === undefined ? {} : { earlier }),
					...(d.setupCommand === undefined ? {} : { setupCommand: d.setupCommand }),
					...(d.serveCommand === undefined ? {} : { serve: d.serveCommand })
				});
				const end = d.now();
				const fingerprint = await d.fingerprint?.();
				d.spend.record({
					...(fingerprint === undefined ? {} : { fingerprint }),
					at: end.toISOString(),
					repo: d.repo,
					feature: id,
					ticket: null,
					branch: '',
					step: 'explore',
					session: got.sessionId,
					costUsd: got.costUsd,
					...ended(got).line,
					...(got.models === undefined ? {} : { models: got.models }),
					...(got.login === undefined ? {} : { login: got.login }),
					durationMs: Math.max(0, end.getTime() - from.getTime())
				});
				return got;
			};
			const began = d.now();
			let got = await session(start, budgetUsd, d.minutes);
			// it moved to the next login of the Login pool and could not be resumed there: one more starts, in what is left of the caps (docs/adr/0076)
			if (got.kind === 'failed' && got.notResumed === true) {
				const now = d.now();
				const minutes = d.minutes - (now.getTime() - began.getTime()) / 60_000;
				const usd = budgetUsd - got.costUsd;
				if (minutes > 0 && d.spend.allowance(usd, 0).enough) {
					d.say(
						`#${id}: Session ${got.sessionId} was not resumed: ${NOT_RESUMED}, starting a new one`
					);
					got = await session(now, usd, minutes);
				}
			}
			reason = ended(got).reason;
			if (got.kind === 'explored') answer = got.answer;
			if (got.kind === 'paused') {
				paused = { why: got.why, ...pauseFacts(got) };
			}
		}
	} catch (fault) {
		reason = `${scratch === null ? 'Nightjar could not make its worktree' : 'Nightjar met a fault'}: ${why(fault)}`;
	} finally {
		if (served?.ok === true) await served.stop();
		await scratch?.remove().catch(() => undefined);
	}
	if (paused !== null) {
		// no comment and the explore Signal stays, so the issue is explored again once the limit resets, or a person signed in again
		await d.tracker.removeSignal(id, 'working');
		const again = paused.signedOut === true ? 'by the next run' : 'once the limit resets';
		d.error(
			`#${id}: the Exploration paused: ${paused.why}. The explore Signal stays on, so it is explored again ${again}.`
		);
		return { code: 1, paused: paused.why, ...pauseFacts(paused) };
	}
	const body =
		answer === null
			? noAnswerText(reason ?? 'it gave none', d.signals)
			: explorationText(answer, d.signals);
	await d.tracker.comment(id, body);
	await d.tracker.removeSignal(id, 'explore');
	await d.tracker.removeSignal(id, 'working');
	if (answer === null) {
		d.error(`#${id}: the Exploration gave no answer: ${reason ?? 'it gave none'}`);
		return { code: 1 };
	}
	d.say(
		`#${id}: ${answer.cause === null ? 'cause not found; the comment says what was ruled out' : 'cause found'}, written up on ${d.tracker.reference(id).text}`
	);
	return { code: 0 };
}

// What an Exploration runs on, from the machine's checks: the Session's agent and the ledger are the run's own, as are the ports it holds.
export interface ExploreRun {
	readonly agent: Pick<CodingAgent, 'explore'>;
	readonly spend: Spend;
	// the reserved ports the Session and serve see; none when the repo reserves none
	readonly portEnv: Readonly<Record<string, string>>;
	readonly say: (line: string) => void;
	readonly error: (line: string) => void;
	// --model and --effort, which the ledger line's fingerprint names
	readonly flags?: FingerprintSetup['flags'];
}

export function exploreDepsOf(ready: Ready, own: ExploreRun): ExploreDeps {
	const { root, config, adapters } = ready;
	const first = Number(Object.values(own.portEnv)[0]);
	const gitEnv: Env = { ...ready.env, GIT_TERMINAL_PROMPT: '0' };
	const worktrees = worktreesFor(ready.env.HOME ?? homedir(), root);
	return {
		tracker: adapters.tracker,
		person: ready.assignee,
		agent: own.agent,
		openScratch: (issue) =>
			openScratch(root, exploreFolder(worktrees, issue), ready.baseBranch, gitEnv),
		runSetup: runCheck,
		serve: (command, cwd, env, port) => startServe(command, cwd, env, port, serveReadyMs(config)),
		spend: own.spend,
		dailyUsd: ready.person.dailyUsd,
		repo: adapters.repo,
		signals: config.signals,
		usd: config.explore?.usd ?? DEFAULT_EXPLORE.usd,
		minutes: config.explore?.minutes ?? DEFAULT_EXPLORE.minutes,
		...(config.setup === undefined ? {} : { setupCommand: config.setup }),
		...(config.explore?.serve === undefined ? {} : { serveCommand: config.explore.serve }),
		env: { ...ready.env, ...own.portEnv },
		port: Number.isInteger(first) ? first : null,
		now: () => new Date(),
		newId: () => randomUUID(),
		say: own.say,
		error: own.error,
		fingerprint: fingerprinter({
			root,
			env: ready.env,
			baseBranch: ready.baseBranch,
			config,
			...(own.flags === undefined ? {} : { flags: own.flags })
		})
	};
}

// The command, after the machine's checks a build runs: one Session on the run's login, model and effort, in the sandbox, stopped by Ctrl-C.
export async function runExploreCommand(args: Args, ready: Ready): Promise<number> {
	const { root, config } = ready;
	const id = args.feature;
	const error = (line: string) => console.error(`nightjar: ${line}`);
	if (id === undefined) {
		error('say which issue to explore');
		return 2;
	}
	const reserved = config.ports;
	const lease =
		reserved === undefined
			? null
			: await leasePorts({ count: reserved.count, names: reserved.env });
	if (reserved !== undefined && lease === null) {
		error(
			`no ${String(reserved.count)} free, unclaimed ports to reserve; stop another run or lower ports.count in factory.json.`
		);
		return 2;
	}
	const stop = new AbortController();
	const abort = () => stop.abort();
	process.once('SIGINT', abort);
	process.once('SIGTERM', abort);
	const portEnv = lease?.env ?? {};
	const agent = codingAgent(
		{
			root,
			check: config.check,
			allowedCommands: config.allowedCommands,
			...(ready.rules === null ? {} : { rules: ready.rules }),
			...(config.plugins === undefined ? {} : { plugins: config.plugins }),
			...(lease === null ? {} : { portEnv }),
			allowApiKey: args.useApiKey,
			env: ready.env,
			...(args.model === undefined ? {} : { model: args.model }),
			...(args.effort === undefined ? {} : { effort: args.effort }),
			defaults: { model: config.model, effort: config.effort },
			limits: limitsOf(config),
			signal: stop.signal
		},
		(req) => runSession(req)
	);
	try {
		return await runExplore(
			exploreDepsOf(ready, {
				agent,
				spend: fileSpend(ledgerPath(root)),
				flags: args,
				portEnv,
				say,
				error
			}),
			id
		);
	} catch (fault) {
		error(why(fault));
		return 2;
	} finally {
		process.off('SIGINT', abort);
		process.off('SIGTERM', abort);
		lease?.release();
	}
}
