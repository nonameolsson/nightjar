// One headless `claude -p` session, run restricted on Nightjar's own settings; every line it prints is kept in its Transcript.
import { spawn } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { configFolder } from './account.js';
import type { Env } from './git.js';
import {
	limitEvent,
	type LimitReading,
	type PausedLogin,
	type PauseWindow,
	type WindowReading
} from './limit.js';
import type { LoginStart } from './login-moves.js';
import { call } from './session-render.js';
import { withoutSecrets } from './say.js';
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
	// the absolute path of the resumed Session's transcript, where the login that runs it is not the one that keeps it
	readonly transcript?: string;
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
	// called on a Login pool as the Session starts on a login, again for each it goes on with
	readonly onLogin?: (start: LoginStart) => void;
}

// Why a Session failed: `passing` may go away on its own, `budget` is its budget or time limit, `lasting` is anything else.
export type Failure = 'passing' | 'budget' | 'lasting';

// `models`: what each model did, when the `result` line said; absent otherwise
// `refused`: each tool call the Session's settings refused, as one line (`Bash: npm test`), in order; absent when none was
// `effort`: the effort it was started with, or `default` when none was named and Claude Code chose; absent from a stand-in that does not say
// `notResumed`: the run was to resume a Session and ended, on no Passing fault, before the agent said anything, so the Session cannot be resumed
export type Settled =
	| {
			readonly kind: 'done';
			readonly costUsd: number;
			readonly models?: readonly ModelUsage[];
			readonly refused?: readonly string[];
			readonly effort?: string;
			readonly output: unknown;
	  }
	| {
			readonly kind: 'stopped';
			readonly costUsd: number;
			readonly models?: readonly ModelUsage[];
			readonly refused?: readonly string[];
			readonly effort?: string;
			readonly why: string;
			readonly failure: Failure;
			readonly notResumed?: true;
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
			// where every login of the run's Login pool holds a Pause: each login's own (docs/adr/0076); `resetsAt` is then when the first of them ends
			readonly logins?: readonly PausedLogin[];
			// true where they all did before the Session started, so it cut nothing off
			readonly refused?: true;
			// true where its login signed out while the others all held a Pause, so it was cut off and its work is kept, whichever limit it names
			readonly cutOff?: true;
	  }
	// Claude Code's login failed to authenticate: expired, signed out, or a token the API refused; `logins` on a run on a Login pool, whose every login is then signed out: each by its entry
	| { readonly kind: 'signed-out'; readonly logins?: readonly string[] }
	// it never started: the day's spend reached the limit while it waited for room beside the Sessions running in other Slots, or a person stopped the run
	| { readonly kind: 'day-over'; readonly why: string };

// `login`: the login of the run's Login pool it ran on last, by its entry; absent without a pool, and where it never started
export type SessionResult = Settled & { readonly sessionId: string; readonly login?: string };

export type Session = (req: SessionRequest) => Promise<SessionResult>;

// A Session whose cap counts as spent against `dailyUsd` from its start until it ends, when its ledger line takes its place. The check and the hold are one step, so two Slots cannot both start a Session on the same dollars. One that does not fit beside the other Slots' waits until one of them gives its cap back, and tries again: the caps held never pause the run. Only once the day's own spend reaches the limit, or a person stops the run, does it settle as `day-over` without starting.
export function heldSession(
	run: Session,
	spend: Pick<Spend, 'hold' | 'freed' | 'dayOver'>,
	now: () => Date,
	// the Daily limit now: a running Nightjar picks up a change, which a Session that waits is held to (docs/adr/0067)
	dailyUsd: () => number
): Session {
	return async (req) => {
		// a Session that has to wait gives up once the day is over or the run stops, before and after each wait
		const givesUp = (why: string): SessionResult | null => {
			const over = spend.dayOver(now(), dailyUsd());
			if (over === null && req.signal?.aborted !== true) return null;
			return { kind: 'day-over', why: over ?? why, sessionId: req.resume ?? req.sessionId };
		};
		for (;;) {
			const hold = spend.hold(req.budgetUsd, now(), dailyUsd());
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
	if (req.resume) args.push('--resume', req.transcript ?? req.resume);
	else args.push('--session-id', req.sessionId);
	if (req.model) args.push('--model', req.model);
	if (req.effort) args.push('--effort', req.effort);
	return args;
}

// The file Claude Code keeps the Session `id` in, under the first of the config folders `folders` that has it; null when none does, and the Session cannot be resumed on this machine. The id comes from a commit trailer, so only a plain one is looked up.
export function transcriptOf(id: string, folders: readonly string[]): string | null {
	if (!/^[\w-]+$/.test(id)) return null;
	for (const folder of folders) {
		const projects = join(folder, 'projects');
		try {
			const held = readdirSync(projects, { withFileTypes: true }).find(
				(d) => d.isDirectory() && existsSync(join(projects, d.name, `${id}.jsonl`))
			);
			if (held !== undefined) return join(projects, held.name, `${id}.jsonl`);
		} catch {
			// a login that has run no Session has no such folder
		}
	}
	return null;
}

// What `--resume` takes for the Session `id` on the login of the config folder `own`: the id where that login keeps the Session, else its transcript's path in one of `folders`, as Claude Code finds an id only in its own folder and goes on writing in the file it was given; null when no folder has it.
export function resumeName(id: string, own: string, folders: readonly string[]): string | null {
	return transcriptOf(id, [own]) === null ? transcriptOf(id, folders) : id;
}

// A Session that resumes one another login started by its transcript's path, looked up in `folders` as it starts, by the login its own environment names; one no folder has is asked for by its id, which Claude Code refuses.
export function resumedAcross(run: Session, folders: readonly string[]): Session {
	return (req) => {
		if (req.resume === undefined) return run(req);
		const name = resumeName(req.resume, configFolder(req.env), folders);
		return run(name === null || name === req.resume ? req : { ...req, transcript: name });
	};
}

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

const count = (value: unknown) => (typeof value === 'number' && value >= 0 ? value : 0);

// Each model's usage in a `result` line's `modelUsage` (or `model_usage_since_last_result`), one entry per model; none when it lists no model.
function modelsOf(usage: unknown): readonly ModelUsage[] | undefined {
	if (!isObject(usage)) return undefined;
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
	return models.length === 0 ? undefined : models;
}

// What a Session had spent when its last run ended, as that run's `result` line said.
export interface SpentBefore {
	readonly costUsd: number;
	readonly models: readonly ModelUsage[];
}

const NOTHING_SPENT: SpentBefore = { costUsd: 0, models: [] };

// What a Session had spent by the end of the run whose `result` line this is, as the line says.
export const spentBy = (line: Record<string, unknown>): SpentBefore => ({
	costUsd: count(line.total_cost_usd),
	models: modelsOf(line.modelUsage) ?? []
});

// The `result` lines of a Transcript's text, in order: one per run of its Session that ended on one.
export function resultLines(text: string): Record<string, unknown>[] {
	return text.split('\n').flatMap((raw) => {
		if (!raw.includes('"result"')) return [];
		try {
			const line: unknown = JSON.parse(raw);
			return isObject(line) && line.type === 'result' ? [line] : [];
		} catch {
			return [];
		}
	});
}

// What the Session whose Transcript is at `log` had spent, by the Transcript's last `result` line: nothing when it has none or cannot be read.
export function spentBefore(log: string): SpentBefore {
	let text: string;
	try {
		text = readFileSync(log, 'utf8');
	} catch {
		return NOTHING_SPENT;
	}
	const last = resultLines(text).at(-1);
	return last === undefined ? NOTHING_SPENT : spentBy(last);
}

// a count without the float's dust, so a ledger line reads 0.04845, not 0.04845000000000001
const tidy = (n: number) => Math.max(0, Math.round(n * 1e10) / 1e10);
const minus = (a: number, b: number) => tidy(a - b);

// Each model's usage less what it had used `before`; a model left with nothing is dropped.
function usedSince(models: readonly ModelUsage[], before: readonly ModelUsage[]): ModelUsage[] {
	return models.flatMap((now) => {
		const was = before.find((b) => b.model === now.model);
		if (was === undefined) return [now];
		const own = {
			model: now.model,
			inputTokens: minus(now.inputTokens, was.inputTokens),
			outputTokens: minus(now.outputTokens, was.outputTokens),
			cacheReadTokens: minus(now.cacheReadTokens, was.cacheReadTokens),
			cacheWriteTokens: minus(now.cacheWriteTokens, was.cacheWriteTokens),
			costUsd: minus(now.costUsd, was.costUsd)
		};
		const used =
			own.inputTokens + own.outputTokens + own.cacheReadTokens + own.cacheWriteTokens + own.costUsd;
		return used === 0 ? [] : [own];
	});
}

// Whether a resumed run's figures hold what the Session had spent `before`: neither its total nor a model's tokens are below it. Another login, or an older Claude Code, may not carry the Session's cost over.
const carries = (
	total: number,
	models: readonly ModelUsage[] | undefined,
	before: SpentBefore
): boolean =>
	total >= before.costUsd &&
	(models === undefined ||
		before.models.every((was) => {
			const now = models.find((m) => m.model === was.model);
			return (
				now !== undefined &&
				now.inputTokens >= was.inputTokens &&
				now.outputTokens >= was.outputTokens &&
				now.cacheReadTokens >= was.cacheReadTokens &&
				now.cacheWriteTokens >= was.cacheWriteTokens
			);
		}));

// What this run of the Session spent, by its `result` line. A run that resumes a Session (`before` given) reports in `total_cost_usd` and `modelUsage` the whole Session's spend so far, its earlier runs' too: its own is `model_usage_since_last_result`, where Claude Code gives it, else the whole less what the Session had spent `before`. Figures that do not hold `before` are the run's own already.
export function ownSpend(
	line: Record<string, unknown>,
	before: SpentBefore | undefined
): { readonly costUsd: number; readonly models?: readonly ModelUsage[] } {
	const total = count(line.total_cost_usd);
	const models = modelsOf(line.modelUsage);
	const reported = models === undefined ? { costUsd: total } : { costUsd: total, models };
	if (before === undefined) return reported;
	const since = modelsOf(line.model_usage_since_last_result);
	if (since !== undefined) {
		return { costUsd: tidy(since.reduce((sum, m) => sum + m.costUsd, 0)), models: since };
	}
	if (!carries(total, models, before)) return reported;
	const own = models === undefined ? [] : usedSince(models, before.models);
	return {
		costUsd: minus(total, before.costUsd),
		...(own.length === 0 ? {} : { models: own })
	};
}

// The tool calls a `result` line's `permission_denials` lists, one line each; none when the field is missing, not a list or empty.
function refusedOf(line: Record<string, unknown>): { readonly refused?: readonly string[] } {
	const denials = line.permission_denials;
	if (!Array.isArray(denials)) return {};
	const refused = denials.flatMap((denial: unknown) =>
		isObject(denial) && typeof denial.tool_name === 'string'
			? [call(denial.tool_name, isObject(denial.tool_input) ? denial.tool_input : undefined)]
			: []
	);
	return refused.length === 0 ? {} : { refused };
}

// The first words of what Claude Code says, on stderr or in a result, when its login failed to authenticate.
const SIGNED_OUT = /^\s*Failed to authenticate\b/m;

// The most of an error `result` line's text a reason holds.
const ERROR_CHARS = 200;

// What an error `result` line's text says, on one line, its credentials hidden, cut to ERROR_CHARS; empty when it says nothing.
function errorText(text: unknown): string {
	if (typeof text !== 'string') return '';
	const said = withoutSecrets(text).replace(/\s+/g, ' ').trim();
	return said.length <= ERROR_CHARS ? said : `${said.slice(0, ERROR_CHARS - 1).trimEnd()}…`;
}

const NO_REASON = 'it ended with an error and gave no reason';

// The reason of an error `result` line with no text: its subtype, unless that is missing or "success", which Claude Code also sends with `is_error`.
const endedWith = (subtype: unknown): string =>
	typeof subtype === 'string' && subtype !== '' && subtype !== 'success'
		? `it ended with ${subtype}`
		: NO_REASON;

// What one stream-json line settles, or null while the session goes on. `before`, for a run that resumes a Session: what the Session had spent until then, which its `result` line counts again. `useOverage`: the person allows paid overage.
export function settle(
	line: unknown,
	allowApiKey: boolean,
	before?: SpentBefore,
	useOverage = false
): Settled | null {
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
	// the API refused the login; a retry (`api_retry`) of the call may yet go through, this answer is the last
	if (line.type === 'assistant') {
		return line.error === 'authentication_failed' ? { kind: 'signed-out' } : null;
	}
	if (line.type !== 'result') return null;
	const { costUsd, ...usage } = ownSpend(line, before);
	const facts = { ...usage, ...refusedOf(line) };
	if (line.subtype === 'error_max_budget_usd') {
		return { kind: 'stopped', costUsd, ...facts, why: 'it reached its budget', failure: 'budget' };
	}
	if (line.is_error === true) {
		if (
			line.api_error_type === 'authentication_error' ||
			(typeof line.result === 'string' && SIGNED_OUT.test(line.result))
		) {
			return { kind: 'signed-out' };
		}
		const said = errorText(line.result);
		return {
			kind: 'stopped',
			costUsd,
			...facts,
			why: said === '' ? endedWith(line.subtype) : `it ended with an error: ${said}`,
			failure: said !== '' && PASSING_LINE.test(said) ? 'passing' : 'lasting'
		};
	}
	if (!isObject(line.structured_output)) {
		return {
			kind: 'stopped',
			costUsd,
			...facts,
			why: 'it gave no structured answer',
			failure: 'lasting'
		};
	}
	return { kind: 'done', costUsd, ...facts, output: line.structured_output };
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

// Whether a line is the agent's own words or Tool call: Claude Code also writes an `assistant` line of its own for an API error, with an `error` or the model `<synthetic>`.
const isAgents = (line: unknown): boolean =>
	isObject(line) &&
	line.type === 'assistant' &&
	line.error === undefined &&
	!(isObject(line.message) && line.message.model === '<synthetic>');

// The effort a ledger line names for a Session started with none: Claude Code's own default for the model.
export const DEFAULT_EFFORT = 'default';

// The line Nightjar writes at the start of each process of a Session, before Claude Code's own: the prompt that process was given. Its type is Nightjar's own, so a reader of Claude Code's lines passes over it.
export const promptLine = (prompt: string) => ({ type: 'nightjar', subtype: 'prompt', prompt });

// A last line naming an overload, a 5xx error or a network fault; a fault that stops a build is sorted by it too (fault.ts).
export const PASSING_LINE =
	/overloaded|\b5\d\d\b|ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|EPIPE|socket hang up|network|fetch failed/i;

// `command` is the seam a spec swaps for a stand-in.
export function runSession(req: SessionRequest, command = 'claude'): Promise<SessionResult> {
	mkdirSync(dirname(req.log), { recursive: true });
	// read before this run adds to the Transcript
	const before = req.resume === undefined ? undefined : spentBefore(req.log);
	const log = createWriteStream(req.log, { flags: 'a' });
	// Claude Code does not print a prompt given with -p back, so the Transcript holds it only from this line
	log.write(`${JSON.stringify(promptLine(req.prompt))}\n`);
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
		let spoke = false;
		const end = (outcome: Settled) => {
			if (finished) return;
			finished = true;
			clearTimeout(timer);
			req.signal?.removeEventListener('abort', abort);
			stop();
			const ran = outcome.kind === 'done' || outcome.kind === 'stopped';
			const result = {
				...outcome,
				...(ran ? { effort: req.effort ?? DEFAULT_EFFORT } : {}),
				sessionId: req.resume ?? req.sessionId
			};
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
			spoke ||= isAgents(line);
			for (const warned of warningsOf(line)) req.onLimit?.(warned);
			for (const read of readingsOf(line)) req.onReading?.(read);
			if (req.useOverage === true) {
				const over = overageOf(line);
				if (over !== null) req.onOverage?.(over);
			}
			const now = settle(line, req.allowApiKey, before, req.useOverage === true);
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
				why: `its Transcript could not be written: ${fault.message}`,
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
			// a login that failed may say so on stderr alone, with no result or beside one that is an error and names no reason
			const unexplained =
				settled === null || (settled.kind === 'stopped' && settled.why === NO_REASON);
			if (unexplained && SIGNED_OUT.test(stderr)) {
				end({ kind: 'signed-out' });
				return;
			}
			let last = stderr.trim().split('\n').pop() ?? '';
			// a path that holds a number such as 512 would read as a 5xx error
			if (req.transcript !== undefined && req.resume !== undefined)
				last = last.replaceAll(req.transcript, req.resume);
			const outcome: Settled = settled ?? {
				kind: 'stopped',
				costUsd: 0,
				why: `claude exited with code ${String(code)} and no result${last ? `: ${last}` : ''}`,
				failure: PASSING_LINE.test(last) ? 'passing' : 'lasting'
			};
			const refused =
				req.resume !== undefined &&
				!spoke &&
				outcome.kind === 'stopped' &&
				outcome.failure === 'lasting';
			end(refused ? { ...outcome, notResumed: true } : outcome);
		});
	});
}
