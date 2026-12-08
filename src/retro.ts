// `nightjar retro [--create]`: one read-only Session reads the Sessions that failed or were handed back, and proposes changes to the repo's own guidance as a Feature file.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Args } from './args.js';
import { LIMITS, limitsOf, type Limits } from './build.js';
import type { Ready } from './checks.js';
import { logsPath, type CodingAgent } from './coding-agent.js';
import { fileSpend, ledgerPath } from './ledger.js';
import { isSessionId } from './logbook-reader.js';
import { MEASURE_DAYS } from './measures.js';
import {
	planCreate,
	planFile,
	planLedgerLine,
	withPlanAgent,
	writePlan,
	type PlanDeps
} from './plan-file.js';
import type { RetroFailure } from './prompt.js';
import { say } from './say.js';
import { renderSession } from './session-render.js';
import { onNoFeature, sessionEndOf, type Entry, type Spend } from './spend.js';

// One Session, capped at the review's limits: factory.json's review.usd and review.minutes, else their defaults.
export const RETRO_DAYS = MEASURE_DAYS;

// The most failed Sessions the prompt lists, the latest; the Session finds the others in the ledger.
const MAX_FAILURES = 20;
// What of each Transcript the prompt holds: its last rendered lines (the agent's text, its Tool calls and their results), each cut to LINE_CHARS, and all cut to TAIL_CHARS.
const TAIL_LINES = 30;
const LINE_CHARS = 400;
const TAIL_CHARS = 3000;
const DAY_MS = 86_400_000;

// A Session that failed, or handed its work back to a person: it asked questions, gave up or reported itself blocked.
// A pause and a person's stop are neither, and a Retro never reads another Retro, nor a Survey.
export function isFailure(e: Entry): boolean {
	if (onNoFeature(e.step)) return false;
	const end = sessionEndOf(e);
	return end === 'failed' || end === 'gaveUp' || end === 'questions';
}

// The failed and handed-back Sessions of the RETRO_DAYS up to `now`, oldest first.
export function failuresIn(entries: readonly Entry[], now: Date): Entry[] {
	const since = now.getTime() - RETRO_DAYS * DAY_MS;
	return entries.filter((e) => {
		const at = Date.parse(e.at);
		return at > since && at <= now.getTime() && isFailure(e);
	});
}

// The end of a Session's Transcript as the views render it in full; empty when it has none on this machine.
function tailOf(root: string, session: string): string {
	if (!isSessionId(session)) return '';
	let text: string;
	try {
		text = readFileSync(join(logsPath(root), `${session}.jsonl`), 'utf8');
	} catch {
		return '';
	}
	const lines = renderSession(text.split('\n'), 'full')
		.slice(-TAIL_LINES)
		.map((l) => (l.text.length > LINE_CHARS ? `${l.text.slice(0, LINE_CHARS - 1)}…` : l.text))
		.join('\n');
	return lines.length > TAIL_CHARS ? lines.slice(-TAIL_CHARS) : lines;
}

export const failureOf = (root: string, e: Entry): RetroFailure => ({
	session: e.session,
	at: e.at,
	feature: e.feature,
	ticket: e.ticket,
	step: e.step,
	outcome: e.outcome,
	costUsd: e.costUsd,
	transcript: `.factory/logs/${e.session}.jsonl`,
	tail: tailOf(root, e.session)
});

// .factory/plans/retro-<local date>.md, from the repo's root, never one that is there.
export const retroFile = (root: string, now: Date): string => planFile(root, 'retro', now);

export interface RetroDeps extends PlanDeps {
	readonly repo: string;
	readonly agent: Pick<CodingAgent, 'retro'>;
	// the ledger: what the Retro reads, where its Session's cost is recorded, and the day's spend
	readonly spend: Spend;
	readonly dailyUsd: number;
	// the review's caps, which the Retro's Session runs on; LIMITS' when left out
	readonly limits?: Pick<Limits, 'reviewUsd' | 'reviewMinutes'>;
	readonly now: () => Date;
	readonly newId: () => string;
}

// 0 when the Feature file is written (and made, with --create) or there is nothing to read or propose; 1 when the day's limit, the Session, its answer or the Tracker stops it.
export async function runRetro(d: RetroDeps): Promise<number> {
	const now = d.now();
	const failed = failuresIn(d.spend.entries(), now);
	if (failed.length === 0) {
		d.say(
			`no Session failed or was handed back in the last ${String(RETRO_DAYS)} days, so the retro has nothing to read and started no Session`
		);
		return 0;
	}
	const over = d.spend.dayOver(now, d.dailyUsd);
	if (over !== null) {
		d.error(`no retro: ${over}`);
		return 1;
	}
	const left = d.spend.allowance(d.dailyUsd, d.spend.today(now));
	if (!left.enough) {
		d.error(
			`no retro: $${left.usd.toFixed(2)} is left of the daily limit of $${d.dailyUsd.toFixed(2)}, too little for a Session`
		);
		return 1;
	}
	const { reviewUsd, reviewMinutes } = d.limits ?? LIMITS;
	const budgetUsd = Math.min(reviewUsd, left.usd);
	const listed = failed.slice(-MAX_FAILURES);
	d.say(
		`reading ${String(failed.length)} failed or handed-back Sessions of the last ${String(RETRO_DAYS)} days in one read-only Session, at most $${budgetUsd.toFixed(2)} and ${String(reviewMinutes)} minutes`
	);
	const sessionId = d.newId();
	const got = await d.agent.retro({
		kind: 'retro',
		sessionId,
		folder: d.root,
		budgetUsd,
		minutes: reviewMinutes,
		days: RETRO_DAYS,
		failures: listed.map((e) => failureOf(d.root, e)),
		more: failed.length - listed.length
	});
	const end = d.now();
	d.spend.record({
		at: end.toISOString(),
		repo: d.repo,
		feature: '',
		ticket: null,
		branch: '',
		step: 'retro',
		session: got.sessionId,
		costUsd: got.costUsd,
		...planLedgerLine(got),
		durationMs: Math.max(0, end.getTime() - now.getTime())
	});
	if (got.kind === 'failed' || got.kind === 'paused') {
		d.error(`the retro's Session ${got.kind === 'failed' ? 'failed' : 'paused'}: ${got.why}`);
		return 1;
	}
	if (got.kind === 'aborted') {
		d.error("the retro's Session was stopped");
		return 1;
	}
	if (got.kind === 'nothing') {
		d.say(`the retro proposes no change: ${got.summary}`);
		return 0;
	}
	return writePlan(d, 'retro', got.featureFile, now);
}

// The command, after the machine's checks a build runs: one Session on the run's login, model and effort, stopped by Ctrl-C.
export async function runRetroCommand(args: Args, ready: Ready): Promise<number> {
	const { root, adapters, config } = ready;
	const error = (line: string) => console.error(`nightjar: ${line}`);
	const create = planCreate(args, ready);
	if (typeof create === 'string') {
		error(create);
		return 2;
	}
	return withPlanAgent(args, ready, (agent) =>
		runRetro({
			root,
			repo: adapters.repo,
			limits: limitsOf(config),
			agent,
			spend: fileSpend(ledgerPath(root)),
			dailyUsd: ready.person.dailyUsd,
			now: () => new Date(),
			newId: () => randomUUID(),
			say,
			error,
			...(create === undefined ? {} : { create })
		})
	);
}
