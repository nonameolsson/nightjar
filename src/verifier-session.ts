// The Verifier's Session (src/verifier.ts): one reading Session on the finished branch, before the Review, that writes a spec for each acceptance criterion from the Tickets alone. It fails open: a Session that gives no answer leaves every criterion `not verified`, and the draft says why.
import { pauseFacts, type CodingAgent, type VerifierOutcome } from './coding-agent.js';
import { DEFAULT_VERIFIER } from './config.js';
import type { VerifierContext } from './prompt.js';
import { runSession, type Runner, type Worded } from './session-runner.js';
import type { Allowance, LogEntry } from './spend.js';
import type { Feature } from './tracker.js';
import type { VerifierAnswer } from './verifier.js';
import type { Halt } from './workflow.js';
import type { Worktree } from './worktree.js';

export type VerifierSessionEnd =
	| { readonly kind: 'answered'; readonly answer: VerifierAnswer }
	// it gave no answer, and why: the criteria stay not verified
	| { readonly kind: 'none'; readonly why: string }
	| Halt;

// The share of its cap a Verifier needs left to start another Try, as the Preflight's is: it costs cents to dollars, so the floor every other Session needs would leave a small cap no room for a retry.
export const VERIFIER_RETRY_SHARE = 0.25;

export interface VerifierSessionContext extends Pick<
	VerifierContext,
	'tickets' | 'named' | 'tests'
> {
	readonly codingAgent: Pick<CodingAgent, 'verify'>;
	readonly newId: () => string;
	readonly say: (line: string) => void;
	readonly sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
	readonly now: () => Date;
	readonly allowance: (cap: number, spent: number) => Allowance;
	readonly signal?: AbortSignal;
	// factory.json's verifier caps, each at its default when it names none
	readonly caps: { readonly usd?: number; readonly minutes?: number };
	readonly feature: Feature;
	readonly tree: Pick<Worktree, 'at' | 'head' | 'revert'>;
	readonly log: (entry: LogEntry) => void;
	// marks the run building, as Try `attempt` of the Session `session`
	readonly building: (session: string, attempt: number) => void;
}

// The ledger's words for one Try's answer.
const wordedOf = (got: VerifierOutcome): Worded => {
	switch (got.kind) {
		case 'paused':
			return { outcome: `paused: ${got.why}`, end: 'paused' };
		case 'aborted':
			return { outcome: 'stopped by a person', end: 'stopped' };
		case 'failed':
			return { outcome: `failed: ${got.why}`, end: 'failed' };
		case 'answered':
			return {
				outcome: `${String(got.answer.specs.length)} specs, ${String(got.answer.skipped.length)} skipped`,
				end: 'done'
			};
	}
};

// One Verifier Session, through the Session runner: a Passing fault gets another Try from the commit before the first.
export async function verifierSession(ctx: VerifierSessionContext): Promise<VerifierSessionEnd> {
	const { tree, feature } = ctx;
	const before = await tree.head();
	const usd = ctx.caps.usd ?? DEFAULT_VERIFIER.usd;
	const minutes = ctx.caps.minutes ?? DEFAULT_VERIFIER.minutes;
	const runner: Runner = {
		newId: ctx.newId,
		say: ctx.say,
		sleep: ctx.sleep,
		now: ctx.now,
		allowance: ctx.allowance,
		...(ctx.signal === undefined ? {} : { signal: ctx.signal }),
		tree: { revert: (commit) => tree.revert(commit), restore: () => Promise.resolve() }
	};
	const ran = await runSession<VerifierOutcome>(runner, {
		name: `#${feature.id}: Verifier`,
		start: { kind: 'fresh', said: (id) => `#${feature.id}: Verifier, session ${id}` },
		reset: { to: 'commit', commit: before },
		usd,
		floorUsd: usd * VERIFIER_RETRY_SHARE,
		deadline: ctx.now().getTime() + minutes * 60_000,
		line: { step: 'verify', ticket: null },
		request: (t) =>
			ctx.codingAgent.verify({
				kind: 'verify',
				at: tree.at,
				sessionId: t.sessionId,
				tickets: ctx.tickets,
				named: ctx.named,
				tests: ctx.tests,
				minutes: t.minutes ?? minutes,
				budgetUsd: t.budgetUsd
			}),
		building: (session, attempt) => ctx.building(session, attempt),
		outcome: wordedOf,
		log: ctx.log,
		again: () => undefined
	});
	const { answer: got } = ran;
	switch (got.kind) {
		case 'paused':
			return { kind: 'paused', why: got.why, ...pauseFacts(got) };
		case 'aborted':
			return { kind: 'aborted' };
		case 'failed': {
			// a reason of more than one line is a command's output; its first line says it
			const [first = ''] = got.why.split('\n');
			ctx.say(`#${feature.id}: the Verifier gave no answer: ${first.trim()}`);
			return { kind: 'none', why: first.trim() };
		}
		case 'answered':
			return { kind: 'answered', answer: got.answer };
	}
}
