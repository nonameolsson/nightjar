// What a running Session has cost so far. `claude -p` says a Session's cost only in its last line, so while it runs the cost is estimated from the token usage each of its messages reports in its Transcript, priced by the model that wrote it. The Fleet's Costly reads it.
import { readFileSync, statSync } from 'node:fs';
import { dirname } from 'node:path';

// The usage a message reports, in tokens.
export interface Usage {
	readonly input_tokens?: number;
	readonly output_tokens?: number;
	readonly cache_creation_input_tokens?: number;
	readonly cache_read_input_tokens?: number;
}

// Dollars per million tokens. A cache write costs 1.25 times the input price.
interface Price {
	readonly input: number;
	readonly output: number;
	readonly cacheRead: number;
}

// Anthropic's first-party prices, by model id; a model not listed is left out of the estimate, so a new model reads lower until it is added.
const PRICES: Readonly<Record<string, Price>> = {
	'claude-fable-5-2': { input: 8, output: 40, cacheRead: 0.2 },
	'claude-fable-5-1': { input: 10, output: 50, cacheRead: 1 },
	'claude-fable-5': { input: 10, output: 50, cacheRead: 1 },
	'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2 },
	'claude-opus-5': { input: 5, output: 25, cacheRead: 0.5 },
	'claude-opus-4-8': { input: 5, output: 25, cacheRead: 0.5 },
	'claude-opus-4-7': { input: 5, output: 25, cacheRead: 0.5 },
	'claude-opus-4-6': { input: 5, output: 25, cacheRead: 0.5 },
	'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1 },
	'claude-sonnet-5': { input: 2, output: 10, cacheRead: 0.2 },
	'claude-sonnet-4-6': { input: 3, output: 15, cacheRead: 0.3 },
	'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01 },
	'claude-haiku-4-5': { input: 1, output: 5, cacheRead: 0.1 }
};

// What `usage` cost on `model`, in dollars; null for a model with no price. A suffix such as `[1m]`, and a trailing date such as `-20251001`, name the same model.
export function usdOf(model: string, usage: Usage): number | null {
	const price = PRICES[model.replace(/\[[^\]]*\]$/, '').replace(/-\d{8}$/, '')];
	if (price === undefined) return null;
	const tokens =
		(usage.input_tokens ?? 0) * price.input +
		(usage.output_tokens ?? 0) * price.output +
		(usage.cache_creation_input_tokens ?? 0) * price.input * 1.25 +
		(usage.cache_read_input_tokens ?? 0) * price.cacheRead;
	return tokens / 1_000_000;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

// the last read of each Transcript, by its path, so a Transcript that has not grown is not read again
const read = new Map<string, { readonly size: number; readonly usd: number }>();

// Drops from the cache each log in the folder `dir` that is not in `keep`, the logs of the Sessions still in a Slot, so a long-running `nightjar ui` does not hold one entry per log it ever read. Logs outside `dir` (another repo's) stay.
export function forgetLogsExcept(dir: string, keep: ReadonlySet<string>): void {
	for (const log of read.keys()) {
		if (dirname(log) === dir && !keep.has(log)) read.delete(log);
	}
}

// What the run in flight of the Session whose Transcript is at `log` has cost so far, estimated: each message since the Transcript's last `result` line once, by the last usage the Transcript gives it (a message of several blocks is logged once per block), a Helper's messages too. A Quick round or a fix round resumes a Session, adding to its Transcript, and the runs before it ended on a `result` line and are in the ledger already. 0 while it has written no log, and once the run has written its `result` line.
export function liveUsd(log: string): number {
	let size: number;
	try {
		size = statSync(log).size;
	} catch {
		return 0;
	}
	const known = read.get(log);
	if (known?.size === size) return known.usd;
	const last = new Map<string, number>();
	let text: string;
	try {
		text = readFileSync(log, 'utf8');
	} catch {
		return 0;
	}
	for (const line of text.split('\n')) {
		let got: unknown;
		try {
			got = JSON.parse(line);
		} catch {
			continue;
		}
		if (!isObject(got)) continue;
		if (got.type === 'result') last.clear();
		if (got.type !== 'assistant' || !isObject(got.message)) continue;
		const { id, model, usage } = got.message;
		if (typeof id !== 'string' || typeof model !== 'string' || !isObject(usage)) continue;
		const usd = usdOf(model, usage);
		if (usd !== null) last.set(id, usd);
	}
	const usd = [...last.values()].reduce((sum, u) => sum + u, 0);
	read.set(log, { size, usd });
	return usd;
}
