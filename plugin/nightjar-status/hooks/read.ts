// .factory/status.json as the status line reads it: each field it shows, checked and built from the parsed file, so a file that is not the shape src/status-shape.ts gives reads as none rather than as a Status it is not.
import type { Building, Doing, Event, Status } from '../../../src/status-shape.js';

// The part of a Status the status line and the toasts read.
export type Seen = Pick<
	Status,
	'at' | 'pid' | 'spentTodayUsd' | 'dailyUsd' | 'codeMoved' | 'builds' | 'doing' | 'recent'
>;

type Fields = Readonly<Partial<Record<string, unknown>>>;

const isFields = (value: unknown): value is Fields =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

const text = (value: unknown): string | undefined =>
	typeof value === 'string' ? value : undefined;
const count = (value: unknown): number | undefined =>
	typeof value === 'number' && Number.isFinite(value) ? value : undefined;
const orNull = <T>(value: unknown, read: (v: unknown) => T | undefined): T | null | undefined =>
	value === null ? null : read(value);
// the items read, skipping any it does not know, such as an event of newer Nightjar code; none when it is no list
const known = <T>(value: unknown, read: (v: unknown) => T | undefined): T[] | undefined => {
	if (!Array.isArray(value)) return undefined;
	const out: T[] = [];
	for (const item of value) {
		const got = read(item);
		if (got !== undefined) out.push(got);
	}
	return out;
};

const STEPS = [
	'setup',
	'build',
	'quick',
	'rerun',
	'fix',
	'proof',
	'review',
	'step',
	'pullChecks',
	'conflicts',
	'feedback',
	'reviewRound',
	'preflight',
	'verify'
] as const satisfies readonly Building['step'][];
const step = (value: unknown): Building['step'] | undefined => STEPS.find((s) => s === value);

const RUNS = ['check', 'baseRun', 'proofRun', 'verifier'] as const;
const ONS = ['turn', 'worktree', 'baseRun'] as const;

// a wait that is not the shape Nightjar writes reads as none, and the build is still shown
function waitOf(value: unknown): Building['wait'] {
	if (!isFields(value)) return undefined;
	const run = RUNS.find((r) => r === value.run);
	const on = ONS.find((o) => o === value.on);
	const since = text(value.since);
	const words = text(value.words);
	return run === undefined || on === undefined || since === undefined || words === undefined
		? undefined
		: { run, on, since, words };
}

function building(value: unknown): Building | undefined {
	if (!isFields(value) || value.kind !== 'building') return undefined;
	const feature = text(value.feature);
	const ticket = orNull(value.ticket, text);
	const doing = step(value.step);
	const round = orNull(value.round, count);
	const rounds = orNull(value.rounds, count);
	const session = orNull(value.session, text);
	const startedAt = text(value.startedAt);
	if (
		feature === undefined ||
		ticket === undefined ||
		doing === undefined ||
		round === undefined ||
		rounds === undefined ||
		session === undefined ||
		startedAt === undefined
	)
		return undefined;
	const title = text(value.title);
	const wait = waitOf(value.wait);
	return {
		kind: 'building',
		feature,
		...(title === undefined ? {} : { title }),
		ticket,
		step: doing,
		round,
		rounds,
		session,
		startedAt,
		...(wait === undefined ? {} : { wait })
	};
}

function doingOf(value: unknown): Doing | undefined {
	if (!isFields(value)) return undefined;
	if (value.kind === 'off') return { kind: 'off' };
	if (value.kind === 'idle') {
		const nextPollAt = text(value.nextPollAt);
		return nextPollAt === undefined ? undefined : { kind: 'idle', nextPollAt };
	}
	if (value.kind === 'paused') {
		const why = text(value.why);
		const until = orNull(value.until, text);
		return why === undefined || until === undefined ? undefined : { kind: 'paused', why, until };
	}
	return building(value);
}

function event(value: unknown): Event | undefined {
	if (!isFields(value)) return undefined;
	const seq = count(value.seq);
	const at = text(value.at);
	if (seq === undefined || at === undefined) return undefined;
	const feature = text(value.feature);
	const why = text(value.why);
	if (value.kind === 'stale') {
		const commit = text(value.commit);
		return commit === undefined ? undefined : { kind: 'stale', commit, seq, at };
	}
	if (feature === undefined) return undefined;
	if (value.kind === 'built') {
		const ticket = text(value.ticket);
		return ticket === undefined ? undefined : { kind: 'built', feature, ticket, seq, at };
	}
	if (value.kind === 'pull') {
		const url = text(value.url);
		return url === undefined ? undefined : { kind: 'pull', feature, url, seq, at };
	}
	if (value.kind === 'failed')
		return why === undefined ? undefined : { kind: 'failed', feature, why, seq, at };
	if (value.kind === 'needs-info') {
		const ticket = orNull(value.ticket, text);
		if (why === undefined || ticket === undefined) return undefined;
		return { kind: 'needs-info', feature, ticket, why, seq, at };
	}
	return undefined;
}

// The status file's text as the status line reads it, or undefined when it is not JSON of that shape.
export function readStatus(raw: string): Seen | undefined {
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		return undefined;
	}
	if (!isFields(parsed)) return undefined;
	const at = text(parsed.at);
	const pid = count(parsed.pid);
	const spentTodayUsd = count(parsed.spentTodayUsd);
	const dailyUsd = count(parsed.dailyUsd);
	const doing = doingOf(parsed.doing);
	const recent = known(parsed.recent, event);
	const builds = parsed.builds === undefined ? [] : known(parsed.builds, building);
	const codeMoved = parsed.codeMoved === undefined ? null : orNull(parsed.codeMoved, text);
	if (
		at === undefined ||
		pid === undefined ||
		spentTodayUsd === undefined ||
		dailyUsd === undefined ||
		doing === undefined ||
		recent === undefined ||
		builds === undefined ||
		codeMoved === undefined
	)
		return undefined;
	return { at, pid, spentTodayUsd, dailyUsd, codeMoved, builds, doing, recent };
}
