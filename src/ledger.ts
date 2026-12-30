// .factory/runs.jsonl, the Spend module's file adapter: one line per session with its cost.
import { appendFileSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import { PREFLIGHT_ANSWERS, REVIEW_AXES } from './prompt.js';
import { localDay, SESSION_ENDS, spendOver, type Entry, type Spend } from './spend.js';

export const ledgerPath = (root: string) => join(root, '.factory', 'runs.jsonl');

const EntrySchema = z.looseObject({
	at: z.string(),
	repo: z.string(),
	// a number in a line written before ids were strings
	feature: z.union([z.string(), z.int()]),
	ticket: z.union([z.string(), z.int()]).nullable(),
	branch: z.string(),
	step: z.enum([
		'build',
		'quick',
		'fix',
		'proof',
		'judge',
		'review',
		'step',
		'pullChecks',
		'conflicts',
		'feedback',
		'reviewRound',
		'preflight',
		'verify',
		'retro',
		'survey',
		'shortlist',
		'explore'
	]),
	session: z.string(),
	costUsd: z.number(),
	outcome: z.string(),
	// how the session ended; older lines lack it, and a word not known is read as absent, so the line still counts
	end: z.enum(SESSION_ENDS).optional().catch(undefined),
	// only a failed session has it
	failure: z.enum(['passing', 'budget', 'lasting']).optional(),
	// older lines lack it
	durationMs: z.number().optional(),
	// older lines lack it; one that is not in this shape is read as absent, so the line still counts
	models: z
		.array(
			z.object({
				model: z.string(),
				inputTokens: z.number(),
				outputTokens: z.number(),
				cacheReadTokens: z.number(),
				cacheWriteTokens: z.number(),
				costUsd: z.number()
			})
		)
		.optional()
		.catch(undefined),
	// the tool calls the session's settings refused; absent when none was and in older lines, and one not in this shape is read as absent, so the line still counts
	refused: z.array(z.string()).optional().catch(undefined),
	// the effort the session was started with; absent in older lines, and one not a string is read as absent, so the line still counts
	effort: z.string().optional().catch(undefined),
	// the login of the Login pool it ran on; absent without a pool and in older lines, and one not a string is read as absent, so the line still counts
	login: z.string().optional().catch(undefined),
	// a Preflight's answer; a word not known is read as absent, so the line still counts
	answer: z.enum(PREFLIGHT_ANSWERS).optional().catch(undefined),
	// a Review's axis; older lines lack it, and an axis not known is read as absent, so the line still counts
	axis: z.enum(REVIEW_AXES).optional().catch(undefined),
	// what the session ran under; older lines lack it, and one not in this shape is read as absent, so the line still counts
	fingerprint: z
		.object({
			model: z.string(),
			effort: z.string(),
			own: z.record(z.string(), z.string()).optional(),
			workflow: z.object({ name: z.string(), hash: z.string() }).optional(),
			guidance: z.record(z.string(), z.string()).optional(),
			nightjar: z.string()
		})
		.optional()
		.catch(undefined)
});

export function record(path: string, entry: Entry): void {
	mkdirSync(dirname(path), { recursive: true });
	appendFileSync(path, `${JSON.stringify(entry)}\n`);
}

// each ledger as it was last parsed: a page of `nightjar ui` reads it many times over, and it changes once a Session
const parsed = new Map<
	string,
	{ readonly mtimeMs: number; readonly size: number; readonly entries: readonly Entry[] }
>();

// The lines of the ledger that parse; a line that does not, or the missing file, gives none. Parsed again only once the file's time or size has changed, so its readers share the entries.
export function readEntries(path: string): readonly Entry[] {
	try {
		const { mtimeMs, size } = statSync(path);
		const known = parsed.get(path);
		if (known?.mtimeMs === mtimeMs && known.size === size) return known.entries;
		const entries = parseEntries(readFileSync(path, 'utf8'));
		parsed.set(path, { mtimeMs, size, entries });
		return entries;
	} catch {
		parsed.delete(path);
		return [];
	}
}

// The login of the Login pool the Session ran on last, as its latest line that names one says; null when none does.
export const loginOfSession = (path: string, session: string): string | null =>
	readEntries(path).findLast((e) => e.session === session && e.login !== undefined)?.login ?? null;

function parseEntries(text: string): Entry[] {
	const entries: Entry[] = [];
	for (const line of text.split('\n')) {
		if (line.trim() === '') continue;
		let value: unknown;
		try {
			value = JSON.parse(line);
		} catch {
			continue;
		}
		const parsed = EntrySchema.safeParse(value);
		if (parsed.success) {
			const { feature, ticket } = parsed.data;
			entries.push({
				...parsed.data,
				feature: String(feature),
				ticket: ticket === null ? null : String(ticket)
			});
		}
	}
	return entries;
}

// The Spend module over the ledger file.
export const fileSpend = (path: string): Spend =>
	spendOver({ append: (entry) => record(path, entry), read: () => readEntries(path) });

// How many Tickets were built on the local day of `now`.
export function builtOn(path: string, now: Date): number {
	const day = localDay(now);
	return readEntries(path).filter(
		(e) => e.step === 'build' && e.outcome === 'built' && localDay(new Date(e.at)) === day
	).length;
}

// The repo the ledger's latest line names, or null with no line.
export function lastRepo(path: string): string | null {
	return readEntries(path).at(-1)?.repo ?? null;
}

export interface Spent {
	readonly feature: string;
	readonly branch: string;
	// the Ticket the session worked on; null for one over the whole Feature, such as the review
	readonly ticket: string | null;
	readonly at: number;
	readonly costUsd: number;
	// the session built a Ticket
	readonly built: boolean;
	// how long the session ran; absent in an older line
	readonly durationMs?: number;
	// the kind of work and the Session, which the split by stage reads
	readonly step: Entry['step'];
	readonly session: string;
	// the models the session ran on; absent in an older line
	readonly models?: NonNullable<Entry['models']>;
	// how the session ended, and why a failed one failed, which the stages of a build read
	readonly outcome: string;
	// how the session ended, as structure; absent in an older line, whose reader falls back to `outcome`'s words
	readonly end?: Entry['end'];
	readonly failure?: Entry['failure'];
	// what a Preflight answered, when its line says; absent in an older line and in every other kind
	readonly answer?: Entry['answer'];
	// the Review's axis, when its line says; absent in an older line and in every other kind
	readonly axis?: Entry['axis'];
}

// The median time a built Ticket took, or null with none recorded: its build, fix and Step sessions,
// plus an even share of its Feature's sessions over all Tickets (the review, Steps after all Tickets).
export function medianTicketMs(all: readonly Spent[]): number | null {
	const key = (s: Spent) => `${s.feature}\n${s.branch}`;
	const ms = (s: Spent) => s.durationMs ?? 0;
	const timed = new Set(
		all
			.filter((s) => s.built && s.durationMs !== undefined)
			.map((s) => `${key(s)}\n${String(s.ticket)}`)
	);
	const builtIn = new Map<string, number>();
	const shared = new Map<string, number>();
	const own = new Map<string, number>();
	for (const s of all) {
		if (s.built) builtIn.set(key(s), (builtIn.get(key(s)) ?? 0) + 1);
		if (s.ticket === null) shared.set(key(s), (shared.get(key(s)) ?? 0) + ms(s));
		else {
			const t = `${key(s)}\n${s.ticket}`;
			if (timed.has(t)) own.set(t, (own.get(t) ?? 0) + ms(s));
		}
	}
	const sorted = [...own]
		.map(([t, took]) => {
			const k = t.slice(0, t.lastIndexOf('\n'));
			return took + (shared.get(k) ?? 0) / (builtIn.get(k) ?? 1);
		})
		.sort((a, b) => a - b);
	if (sorted.length === 0) return null;
	const mid = Math.floor(sorted.length / 2);
	const upper = sorted[mid];
	const lower = sorted[mid - 1];
	if (upper === undefined) return null;
	return sorted.length % 2 === 1 || lower === undefined ? upper : (lower + upper) / 2;
}

// Each session's cost, by Feature id and the time it was recorded.
export const spends = (path: string): Spent[] => spentFrom(readEntries(path));

// The same from ledger lines already read.
export function spentFrom(entries: readonly Entry[]): Spent[] {
	return entries.map((e) => ({
		feature: e.feature,
		branch: e.branch,
		ticket: e.ticket,
		at: Date.parse(e.at),
		costUsd: e.costUsd,
		built: e.step === 'build' && e.outcome === 'built',
		...(e.durationMs === undefined ? {} : { durationMs: e.durationMs }),
		step: e.step,
		session: e.session,
		...(e.models === undefined ? {} : { models: e.models }),
		outcome: e.outcome,
		...(e.end === undefined ? {} : { end: e.end }),
		...(e.failure === undefined ? {} : { failure: e.failure }),
		...(e.answer === undefined ? {} : { answer: e.answer }),
		...(e.axis === undefined ? {} : { axis: e.axis })
	}));
}

// A Feature's sessions after `after` (exclusive) and up to `until` (inclusive), either open: one build of it.
export function linesOnFeature(
	all: readonly Spent[],
	feature: string,
	after: number | null,
	until: number | null
): Spent[] {
	return all.filter(
		(s) =>
			s.feature === feature && (after === null || s.at > after) && (until === null || s.at <= until)
	);
}

// How many Tickets of a Feature were built after `after` (exclusive) and up to `until` (inclusive), either open.
export function builtOnFeature(
	all: readonly Spent[],
	feature: string,
	after: number | null,
	until: number | null
): number {
	let n = 0;
	for (const s of all) {
		if (!s.built || s.feature !== feature) continue;
		if ((after === null || s.at > after) && (until === null || s.at <= until)) n += 1;
	}
	return n;
}
