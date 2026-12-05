// One headless `claude -p` session, run restricted on Nightjar's own settings; every line it prints is kept in its log.
import { spawn } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import type { Env } from './git.js';
import { limitEvent, type LimitReading, type PauseWindow, type WindowReading } from './limit.js';
import type { Spend } from './spend.js';
import type { ModelUsage } from './spend.js';

export interface SessionRequest {
	readonly cwd: string;
	readonly prompt: string;
	// the JSON schema of the final answer, as --json-schema takes it
	readonly schema: object;
	readonly tools: readonly string[];
	// the whole settings object; --restricted reads no settings file of the person's
	readonly settings: object;
	readonly budgetUsd: number;
	readonly minutes: number;
	// the id of a new session, or the one a fix round resumes
	readonly sessionId: string;
	readonly resume?: string;
	readonly model?: string;
	readonly effort?: string;
	// plugin directories (absolute) to load; --restricted leaves the repo's own skills out
	readonly plugins?: readonly string[];
	readonly log: string;
	readonly allowApiKey: boolean;
	readonly env: Env;
	// a person's stop: the session and everything it started end at once
	readonly signal?: AbortSignal;
	// called with each `allowed_warning` limit event the Session reads, the latest reading of a window
	readonly onLimit?: (reading: LimitReading) => void;
	// called with the reading of each usage window a Session reads in any limit event that is not a rejection and gives the window and its fill: the latest reading the Usage reserve is held to
	readonly onReading?: (reading: LimitReading) => void;
	// the person's `useOverage`: true lets the Session go on into paid overage, past the plan; else it ends the moment a limit event says it has moved into overage, as the usage limit ends it
	readonly useOverage?: boolean;
	// called with the reading of each limit event that says the Session spends past the plan, when `useOverage` lets it
	readonly onOverage?: (reading: LimitReading) => void;
}

// Why a Session failed: `passing` may go away on its own, `budget` is its budget or time limit, `lasting` is anything else.
export type Failure = 'passing' | 'budget' | 'lasting';

// `models`: what each model did, when the `result` line said; absent otherwise
export type Settled =
	| {
			readonly kind: 'done';
			readonly costUsd: number;
			readonly models?: readonly ModelUsage[];
			readonly output: unknown;
	  }
	| {
			readonly kind: 'stopped';
			readonly costUsd: number;
			readonly models?: readonly ModelUsage[];
			readonly why: string;
			readonly failure: Failure;
	  }
	| { readonly kind: 'api-key' }
	// the limit rejected it: which, the window and its fill where the event said, and when it resets (epoch seconds) where it said; `reserve` is the Usage reserve held, where the Session never started because the person's reserve was reached
	| {
			readonly kind: 'rate-limited';
			readonly resetsAt: number | null;
			readonly limit: 'usage' | 'overage' | 'reserve';
			readonly window: PauseWindow | null;
			readonly fill: number | null;
			readonly reserve?: number;
			// true where paid overage itself is used up or refused (a rejected `rateLimitType` `overage`), which `useOverage` cannot go past
			readonly overageUsedUp?: true;
	  }
	// it never started: the day's spend reached the limit while it waited for room beside the Sessions running in other Slots, or a person stopped the run
	| { readonly kind: 'day-over'; readonly why: string };

export type SessionResult = Settled & { readonly sessionId: string };

export type Session = (req: SessionRequest) => Promise<SessionResult>;

// A Session whose cap counts as spent against `dailyUsd` from its start until it ends, when its ledger line takes its place. The check and the hold are one step, so two Slots cannot both start a Session on the same dollars. One that does not fit beside the other Slots' waits until one of them gives its cap back, and tries again: the caps held never pause the run. Only once the day's own spend reaches the limit, or a person stops the run, does it settle as `day-over` without starting.
export function heldSession(
	run: Session,
	spend: Pick<Spend, 'hold' | 'freed' | 'dayOver'>,
	now: () => Date,
	dailyUsd: number
): Session {
	return async (req) => {
		// a Session that has to wait gives up once the day is over or the run stops, before and after each wait
		const givesUp = (why: string): SessionResult | null => {
			const over = spend.dayOver(now(), dailyUsd);
			if (over === null && req.signal?.aborted !== true) return null;
			return { kind: 'day-over', why: over ?? why, sessionId: req.resume ?? req.sessionId };
		};
		for (;;) {
			const hold = spend.hold(req.budgetUsd, now(), dailyUsd);
			if (typeof hold !== 'string') {
				try {
					const got = await run(req);
					// its ledger line comes later, so what it spent stays counted until then
					if ('costUsd' in got) hold.settle(got.sessionId, got.costUsd);
					return got;
				} finally {
					hold.release();
				}
			}
			const before = givesUp(hold);
			if (before !== null) return before;
			await spend.freed(req.signal);
			const after = givesUp(hold);
			if (after !== null) return after;
		}
	};
}

export function sessionArgs(req: SessionRequest): string[] {
	const args = [
		'-p',
		req.prompt,
		'--restricted',
		'--strict-mcp-config',
		'--output-format',
		'stream-json',
		'--verbose',
		'--tools',
		req.tools.join(','),
		'--settings',
		JSON.stringify(req.settings),
		'--json-schema',
		JSON.stringify(req.schema),
		'--max-budget-usd',
		req.budgetUsd.toFixed(2)
	];
	for (const plugin of req.plugins ?? []) args.push('--plugin-dir', plugin);
	if (req.resume) args.push('--resume', req.resume);
	else args.push('--session-id', req.sessionId);
	if (req.model) args.push('--model', req.model);
	if (req.effort) args.push('--effort', req.effort);
	return args;
}

// Whether Claude Code keeps a Session of this id on this machine, which `--resume` needs. The id comes from a commit trailer, so only a plain one is looked up.
export function sessionExists(
	id: string,
	env: Env = process.env,
	home: string = homedir()
): boolean {
	if (!/^[\w-]+$/.test(id)) return false;
	const projects = join(env.CLAUDE_CONFIG_DIR ?? join(home, '.claude'), 'projects');
	try {
		return readdirSync(projects, { withFileTypes: true }).some(
			(d) => d.isDirectory() && existsSync(join(projects, d.name, `${id}.jsonl`))
		);
	} catch {
		return false;
	}
}

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

const count = (value: unknown) => (typeof value === 'number' && value >= 0 ? value : 0);

// The per-model usage of a `result` line, one entry per model; none when the line has no `modelUsage`.
function usageOf(line: Record<string, unknown>): { readonly models?: readonly ModelUsage[] } {
	const usage = line.modelUsage;
	if (!isObject(usage)) return {};
	const models = Object.entries(usage).flatMap(([model, used]) =>
		isObject(used)
			? [
					{
						model,
						inputTokens: count(used.inputTokens),
						outputTokens: count(used.outputTokens),
						cacheReadTokens: count(used.cacheReadInputTokens),
						cacheWriteTokens: count(used.cacheCreationInputTokens),
						costUsd: count(used.costUSD)
					}
				]
			: []
	);
	return models.length === 0 ? {} : { models };
}

// What one stream-json line settles, or null while the session goes on.
export function settle(line: unknown, allowApiKey: boolean, useOverage = false): Settled | null {
	if (!isObject(line)) return null;
	// a key in use bills per token, beside the person's plan, unless --use-api-key chose it
	if (line.type === 'system' && line.subtype === 'init') {
		return !allowApiKey && line.apiKeySource !== 'none' ? { kind: 'api-key' } : null;
	}
	if (line.type === 'rate_limit_event') {
		const event = limitEvent(line.rate_limit_info);
		if (event === null) return null;
		const { resetsAt, window, fill } = event.reading;
		// a Session that moves past the plan into paid overage ends as the usage limit ends it, unless the person allows overage: the work it has is kept and goes on after the reset
		if (event.intoOverage) {
			return useOverage ? null : { kind: 'rate-limited', resetsAt, limit: 'overage', window, fill };
		}
		if (event.status !== 'rejected') return null;
		return {
			kind: 'rate-limited',
			resetsAt,
			limit: event.limit,
			window,
			fill,
			// a refusal of paid overage itself: nothing is left past the plan, whatever the person allows
			...(event.limit === 'overage' ? { overageUsedUp: true as const } : {})
		};
	}
	if (line.type !== 'result') return null;
	const costUsd = typeof line.total_cost_usd === 'number' ? line.total_cost_usd : 0;
	const models = usageOf(line);
	if (line.subtype === 'error_max_budget_usd') {
		return { kind: 'stopped', costUsd, ...models, why: 'it reached its budget', failure: 'budget' };
	}
	if (line.is_error === true) {
		return {
			kind: 'stopped',
			costUsd,
			...models,
			why: `it ended with ${String(line.subtype)}`,
			failure: 'lasting'
		};
	}
	if (!isObject(line.structured_output)) {
		return {
			kind: 'stopped',
			costUsd,
			...models,
			why: 'it gave no structured answer',
			failure: 'lasting'
		};
	}
	return { kind: 'done', costUsd, ...models, output: line.structured_output };
}

// A window's reading from `unifiedWindows` without the entry's own status, as the event's own reading is.
const bare = ({ window, fill, resetsAt }: WindowReading): LimitReading => ({
	window,
	fill,
	resetsAt
});

// The readings of the usage windows a limit event warns of, how full each is before it rejects: the event's own when it is an `allowed_warning`, and each other window `unifiedWindows` marks `allowed_warning`. None for any other line.
export function warningsOf(line: unknown): LimitReading[] {
	if (!isObject(line) || line.type !== 'rate_limit_event') return [];
	const event = limitEvent(line.rate_limit_info);
	if (event === null) return [];
	const own = event.status === 'allowed_warning' && event.limit === 'usage' ? [event.reading] : [];
	return [...own, ...event.windows.filter((w) => w.status === 'allowed_warning').map(bare)];
}

// The readings of the usage windows in any limit event but a rejection, which already stops the Session: the window the event is about, and every other window `unifiedWindows` gives a fill of, so the Usage reserve is held to each. None for any other line; a window with no name or no fill gives nothing.
export function readingsOf(line: unknown): LimitReading[] {
	if (!isObject(line) || line.type !== 'rate_limit_event') return [];
	const event = limitEvent(line.rate_limit_info);
	if (event === null || event.status === 'rejected') return [];
	const { window, fill } = event.reading;
	const own = event.limit === 'usage' && window !== null && fill !== null ? [event.reading] : [];
	return [...own, ...event.windows.map(bare)];
}

// The reading of a limit event that says the login moves into paid overage, past the plan; null for any other line.
export function overageOf(line: unknown): LimitReading | null {
	if (!isObject(line) || line.type !== 'rate_limit_event') return null;
	const event = limitEvent(line.rate_limit_info);
	return event?.intoOverage === true ? event.reading : null;
}

const TAIL = 2000;

// A last line naming an overload, a 5xx error or a network fault; a fault that stops a build is sorted by it too (fault.ts).
export const PASSING_LINE =
	/overloaded|\b5\d\d\b|ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|EPIPE|socket hang up|network|fetch failed/i;

// `command` is the seam a spec swaps for a stand-in.
export function runSession(req: SessionRequest, command = 'claude'): Promise<SessionResult> {
	mkdirSync(dirname(req.log), { recursive: true });
	const log = createWriteStream(req.log, { flags: 'a' });
	return new Promise((done) => {
		const child = spawn(command, sessionArgs(req), {
			cwd: req.cwd,
			// a one-hour prompt cache: a round that resumes after a long check on an API key
			// (five minutes by default) does not read the whole build uncached
			env: { ...req.env, CLAUDE_CODE_PROMPT_CACHE_TTL: '1h' },
			stdio: ['ignore', 'pipe', 'pipe'],
			// its own process group, so a stop also ends every command it started
			detached: true
		});
		const stop = () => {
			try {
				if (child.pid !== undefined) process.kill(-child.pid, 'SIGTERM');
			} catch {
				// the group has already ended
			}
		};
		let stderr = '';
		let settled: Settled | null = null;
		let finished = false;
		const end = (outcome: Settled) => {
			if (finished) return;
			finished = true;
			clearTimeout(timer);
			req.signal?.removeEventListener('abort', abort);
			stop();
			const result = { ...outcome, sessionId: req.resume ?? req.sessionId };
			// a log that failed is already closed, and would never call back
			if (log.errored) done(result);
			else log.end(() => done(result));
		};
		const timer = setTimeout(
			() =>
				end({
					kind: 'stopped',
					costUsd: 0,
					why: `it ran past ${String(req.minutes)} minutes`,
					failure: 'budget'
				}),
			req.minutes * 60_000
		);
		const abort = () =>
			end({ kind: 'stopped', costUsd: 0, why: 'stopped by a person', failure: 'lasting' });
		if (req.signal?.aborted) abort();
		req.signal?.addEventListener('abort', abort, { once: true });
		child.stderr.on('data', (chunk: Buffer) => {
			stderr = (stderr + chunk.toString()).slice(-TAIL);
		});
		createInterface({ input: child.stdout }).on('line', (text) => {
			log.write(`${text}\n`);
			let line: unknown;
			try {
				line = JSON.parse(text);
			} catch {
				return;
			}
			for (const warned of warningsOf(line)) req.onLimit?.(warned);
			for (const read of readingsOf(line)) req.onReading?.(read);
			if (req.useOverage === true) {
				const over = overageOf(line);
				if (over !== null) req.onOverage?.(over);
			}
			const now = settle(line, req.allowApiKey, req.useOverage === true);
			if (now === null) return;
			// the result is not always the last line, so a session that settled is let finish
			if (now.kind === 'done' || now.kind === 'stopped') settled = now;
			else end(now);
		});
		// a log that cannot be written stops the session; thrown, it would leave the Feature marked as worked on
		log.on('error', (fault) =>
			end({
				kind: 'stopped',
				costUsd: 0,
				why: `its log could not be written: ${fault.message}`,
				failure: 'lasting'
			})
		);
		child.on('error', (fault) =>
			end({
				kind: 'stopped',
				costUsd: 0,
				why: `claude could not start: ${fault.message}`,
				failure: 'passing'
			})
		);
		child.on('close', (code) => {
			const last = stderr.trim().split('\n').pop() ?? '';
			end(
				settled ?? {
					kind: 'stopped',
					costUsd: 0,
					why: `claude exited with code ${String(code)} and no result${last ? `: ${last}` : ''}`,
					failure: PASSING_LINE.test(last) ? 'passing' : 'lasting'
				}
			);
		});
	});
}
