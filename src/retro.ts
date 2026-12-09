// `nightjar retro [--create]`: one read-only Session reads the Sessions that failed or were handed back, the Review's issues, the Preflight's questions and the Corrections, and proposes changes to the repo's own guidance as a Feature file, which opens with whether the last Retro whose Feature merged helped.
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Args } from './args.js';
import { limitsOf } from './build.js';
import type { Ready } from './checks.js';
import type { CodeHost } from './code-host.js';
import { codingAgent, logsPath, type CodingAgent, type RetroOutcome } from './coding-agent.js';
import { firstLine, run as git } from './git.js';
import { makeFeature } from './create.js';
import {
	FeatureFileError,
	firstTicketLine,
	readFeatureFile,
	type FeaturePlan
} from './feature-file.js';
import { fileSpend, ledgerPath } from './ledger.js';
import { everyLogbook, isSessionId } from './logbook-reader.js';
import { MEASURE_DAYS, openedPulls, withinWindow, type PullStates } from './measures.js';
import {
	measuresPath,
	PULL_STATE_DAYS,
	readPullStates,
	refreshPullStates
} from './measures-cache.js';
import type {
	RetroCorrection,
	RetroFailure,
	RetroFindings,
	RetroIssue,
	RetroPreflight,
	RetroRecord
} from './prompt.js';
import { correctionsIn } from './retro-corrections.js';
import { lastMergedRetro, retroHelp, withHelp } from './retro-help.js';
import { preflightsIn, reviewIssuesIn } from './retro-logbook.js';
import {
	recordFile,
	retroMarker,
	retrosPath,
	RETRO_MARKER_LINE,
	writeRetroRecord
} from './retro-record.js';
import { say, why } from './say.js';
import { runSession as runCodingSession } from './session.js';
import { renderSession } from './session-render.js';
import { ledgerWriter, runSession, sleepFor, type Worded } from './session-runner.js';
import { sessionEndOf, type Entry, type Spend } from './spend.js';
import type { FeatureWriter, Tracker } from './tracker.js';

export const RETRO_DAYS = MEASURE_DAYS;

// The Retro's one Session is capped at these: constants, not factory.json settings.
export const RETRO_USD = 5;
export const RETRO_MINUTES = 15;

// The heading the For Nightjar text goes under in the Feature file's body.
export const FOR_NIGHTJAR_HEADING = '## For Nightjar';

// The most failed Sessions the prompt lists, the latest; the Session finds the others in the ledger.
const MAX_FAILURES = 20;
// The most Review issues the prompt lists, the newest, one line each; and the most Preflight answers, the latest, each in full. The Session finds the others in the Logbooks.
const MAX_ISSUES = 100;
const MAX_PREFLIGHTS = 20;
// The most Corrections the prompt lists, the newest merged; the Session finds the others in the Logbooks.
const MAX_CORRECTIONS = 10;
// What of each Transcript the prompt holds: its last rendered lines (the agent's text, its Tool calls and their results), each cut to LINE_CHARS, and all cut to TAIL_CHARS.
const TAIL_LINES = 30;
const LINE_CHARS = 400;
const TAIL_CHARS = 3000;
const DAY_MS = 86_400_000;

export const plansPath = (root: string) => join(root, '.factory', 'plans');

// A Session that failed, or handed its work back to a person: it asked questions, gave up or reported itself blocked.
// A pause and a person's stop are neither, and a Retro never reads another Retro.
export function isFailure(e: Entry): boolean {
	if (e.step === 'retro') return false;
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

export const failureOf = (root: string, e: Entry, ref: string): RetroFailure => ({
	ref,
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

const pad = (n: number) => String(n).padStart(2, '0');
const many = (n: number, what: string) => `${String(n)} ${what}${n === 1 ? '' : 's'}`;

// The Retro's name, retro-<local date>, which its record (.factory/retros/<name>.json) and its Feature file (.factory/plans/<name>.md) share; a later Retro on the same day gets -2, -3, so neither file, which a person may have edited, is ever written over.
export function retroName(root: string, now: Date): string {
	const day = `${String(now.getFullYear())}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
	for (let n = 1; ; n += 1) {
		const name = `retro-${day}${n === 1 ? '' : `-${String(n)}`}`;
		const taken =
			existsSync(join(plansPath(root), `${name}.md`)) ||
			existsSync(join(retrosPath(root), `${name}.json`));
		if (!taken) return name;
	}
}

// The file of a Retro's name, from the repo's root; its record's is `recordFile`.
export const planFile = (name: string) => `.factory/plans/${name}.md`;

// The Feature file with `added` lines at the end of its body, before its first Ticket, so readFeatureFile keeps them in the Feature's body.
function atEndOfBody(text: string, added: readonly string[]): string {
	const lines = text.replace(/\r\n/g, '\n').split('\n');
	const end = firstTicketLine(lines);
	const head = lines.slice(0, end);
	while (head.length > 0 && head.at(-1)?.trim() === '') head.pop();
	const rest = lines.slice(end);
	return [...head, '', ...added, ...(rest.length > 0 ? ['', ...rest] : [])].join('\n').trimEnd();
}

// The Feature file with the For Nightjar text at the end of its body, under its own heading; unchanged when the text is empty.
export function withForNightjar(text: string, forNightjar: string): string {
	const said = forNightjar.trim();
	return said === '' ? text : atEndOfBody(text, [FOR_NIGHTJAR_HEADING, '', said]);
}

// The Feature file with Retro `name`'s marker at the end of its body, by which `makeFeature` finds the record to put the Feature's id in; a marker already there is replaced.
export function withRetroMarker(text: string, name: string): string {
	return atEndOfBody(text.replace(RETRO_MARKER_LINE, ''), [retroMarker(name)]);
}

// What the prompt lists, by source.
interface Listed {
	readonly failures: readonly RetroFailure[];
	readonly issues: readonly RetroIssue[];
	readonly preflights: readonly RetroPreflight[];
	readonly corrections: readonly RetroCorrection[];
}

// What the Retro found, as its record holds it: each ref mapped to its full id, and each proposal's refs only those the prompt gave.
function recordOf(o: {
	readonly session: string;
	readonly now: Date;
	readonly listed: Listed;
	readonly outcome: 'proposed' | 'nothing';
	readonly summary: string;
	readonly findings: RetroFindings;
	readonly plan?: string;
}): RetroRecord {
	const { now, listed, findings } = o;
	const label = (ref: string) => findings.evidence.find((e) => e.ref === ref)?.category ?? null;
	const evidence: RetroRecord['evidence'] = [
		...listed.failures.map((f) => ({
			ref: f.ref,
			source: 'failure' as const,
			id: f.session,
			at: f.at,
			category: label(f.ref)
		})),
		...listed.issues.map((i) => ({
			ref: i.ref,
			source: 'review' as const,
			id: i.entry,
			at: i.at,
			category: label(i.ref),
			feature: i.feature
		})),
		...listed.preflights.map((p) => ({
			ref: p.ref,
			source: 'preflight' as const,
			id: p.entry,
			at: p.at,
			category: label(p.ref),
			feature: p.feature
		})),
		...listed.corrections.map((c) => ({
			ref: c.ref,
			source: 'correction' as const,
			id: c.url,
			at: c.mergedAt,
			category: label(c.ref),
			feature: c.feature
		}))
	];
	const refs = new Set(evidence.map((e) => e.ref));
	return {
		at: now.toISOString(),
		session: o.session,
		window: {
			from: new Date(now.getTime() - RETRO_DAYS * DAY_MS).toISOString(),
			to: now.toISOString(),
			days: RETRO_DAYS
		},
		outcome: o.outcome,
		summary: o.summary,
		evidence,
		proposals: findings.proposals.map((p) => ({
			...p,
			evidence: p.evidence.filter((ref) => refs.has(ref))
		})),
		forNightjar: findings.forNightjar,
		...(o.plan === undefined ? {} : { plan: o.plan })
	};
}

// How the Session ended, in the ledger's words; the Session runner adds a failure's kind.
function ledgerLine(got: RetroOutcome): Worded {
	switch (got.kind) {
		case 'proposed':
			return { outcome: 'proposed', end: 'done' };
		case 'nothing':
			return { outcome: 'nothing to propose', end: 'done' };
		case 'failed':
			return { outcome: `failed: ${got.why}`, end: 'failed' };
		case 'paused':
			return { outcome: `paused: ${got.why}`, end: 'paused' };
		case 'aborted':
			return { outcome: 'stopped by a person', end: 'stopped' };
	}
}

export interface RetroDeps {
	readonly root: string;
	readonly repo: string;
	readonly agent: Pick<CodingAgent, 'retro'>;
	// the ledger: what the Retro reads, where its Session's cost is recorded, and the day's spend
	readonly spend: Spend;
	readonly dailyUsd: number;
	readonly now: () => Date;
	readonly newId: () => string;
	readonly say: (line: string) => void;
	readonly error: (line: string) => void;
	// the wait before a Try after a Passing fault, which a person's Stop (`signal`) cuts short
	readonly sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
	readonly signal?: AbortSignal;
	// with --create: the Tracker that makes the Feature, and the Go's name, for the line that says how to build it
	readonly create?: { readonly writer: Tracker & FeatureWriter; readonly go: string };
	// the Code host, read for the Corrections: which of Nightjar's pull requests merged, and their commits; without `pullState`, there are none
	readonly codeHost: Pick<CodeHost, 'pullState'>;
	// the repo's base branch, and a fetch of it from origin, outside the sandbox, so the Session can diff a merge: null when it fetched, else why not
	readonly baseBranch: string;
	readonly fetchBase: () => Promise<string | null>;
}

// What the Code host says of Nightjar's pull requests, read again now, and what the prompt should know of it: why there are no Corrections, or why some may be missing.
async function pullStatesNow(
	d: RetroDeps,
	books: ReturnType<typeof everyLogbook>,
	now: Date
): Promise<{ readonly states: PullStates; readonly note: string | null }> {
	const pullState = d.codeHost.pullState?.bind(d.codeHost);
	if (pullState === undefined) {
		return {
			states: null,
			note: 'None: this Code host cannot say whether a pull request merged, so the Retro reads no Corrections.'
		};
	}
	const path = measuresPath(d.root);
	// the same pull requests the Measures read, so neither drops the other's
	const urls = withinWindow(openedPulls(d.spend.entries(), books), now, PULL_STATE_DAYS).map(
		(p) => p.url
	);
	let fault: string | undefined;
	if (urls.length > 0) {
		try {
			await refreshPullStates({ path, codeHost: { pullState }, urls, now, force: true });
			// the first pull request this read failed on, if one did
			fault = readPullStates(path)?.fault;
		} catch (failure) {
			fault = why(failure);
		}
	}
	const cache = readPullStates(path);
	return {
		states: new Map(Object.entries(cache?.states ?? {})),
		note:
			fault === undefined
				? null
				: `The Code host could not be read for every pull request (${fault}), so one merged since it was last read may be missing.`
	};
}

// 0 when the Feature file is written (and made, with --create) or there is nothing to read or propose; 1 when the day's limit, the Session, its answer or the Tracker stops it. Before the Session it reads the Code host again for the Corrections and, with any, fetches the base branch, both outside the sandbox.
export async function runRetro(d: RetroDeps): Promise<number> {
	const now = d.now();
	const window = { from: now.getTime() - RETRO_DAYS * DAY_MS, to: now.getTime() };
	const books = everyLogbook(d.root);
	const preflights = preflightsIn(books, window);
	// a Preflight the Logbook kept is read from there, in place of its Transcript's tail
	const asked = new Set(preflights.flatMap((p) => (p.session === null ? [] : [p.session])));
	const failed = failuresIn(d.spend.entries(), now).filter(
		(e) => !(e.step === 'preflight' && asked.has(e.session))
	);
	const issues = reviewIssuesIn(books, window);
	const pulls = await pullStatesNow(d, books, now);
	const corrections = correctionsIn(books, pulls.states, window);
	// the last Retro whose Feature merged, whose counts open this Retro's Feature file
	const last = lastMergedRetro(d.root, books, pulls.states, now);
	if (
		failed.length === 0 &&
		issues.length === 0 &&
		preflights.length === 0 &&
		corrections.length === 0
	) {
		d.say(
			`no Session failed or was handed back, no Review raised an issue, no Preflight asked a question or said out of reach and no pull request of Nightjar's merged with a Correction in the last ${String(RETRO_DAYS)} days, so the retro has nothing to read and started no Session`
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
	const budgetUsd = Math.min(RETRO_USD, left.usd);
	let correctionsNote = pulls.note;
	// the Session diffs each merge on the base, which only this checkout's fetch brings
	const unfetched = await d.fetchBase();
	if (unfetched !== null) {
		d.say(
			`could not fetch origin's ${d.baseBranch}, so the retro reads the merges as this checkout has them: ${unfetched}`
		);
		if (corrections.length > 0) {
			const said = `Nightjar could not fetch origin/${d.baseBranch} (${unfetched}), so a merge may be missing from this checkout.`;
			correctionsNote = correctionsNote === null ? said : `${correctionsNote} ${said}`;
		}
	}
	const listed: Listed = {
		failures: failed.slice(-MAX_FAILURES).map((e, i) => failureOf(d.root, e, `F${String(i + 1)}`)),
		issues: issues.slice(0, MAX_ISSUES).map((issue, i) => ({ ref: `R${String(i + 1)}`, ...issue })),
		preflights: preflights.slice(-MAX_PREFLIGHTS).map((p, i) => ({
			ref: `P${String(i + 1)}`,
			...p,
			// an entry logged before the Logbook kept what the Preflight said shows its Transcript's end instead
			tail:
				p.questions === null && p.reason === null && p.session !== null
					? tailOf(d.root, p.session)
					: ''
		})),
		corrections: corrections
			.slice(0, MAX_CORRECTIONS)
			.map((c, i) => ({ ref: `C${String(i + 1)}`, ...c }))
	};
	d.say(
		`reading ${many(failed.length, 'failed or handed-back Session')}, ${many(issues.length, 'Review issue')}, ${many(preflights.length, 'Preflight answer')} and ${many(corrections.length, 'Correction')} of the last ${String(RETRO_DAYS)} days in one read-only Session, at most $${budgetUsd.toFixed(2)} and ${String(RETRO_MINUTES)} minutes`
	);
	if (last !== null) {
		d.say(
			`the last Retro whose Feature merged is ${last.name}: its Feature #${last.feature} merged ${last.mergedAt.slice(0, 10)}, so the retro says whether it helped`
		);
	}
	const ledger = ledgerWriter(
		{ now: d.now, record: (entry) => d.spend.record(entry) },
		{ repo: d.repo, feature: '', branch: '' }
	);
	// the Session runner gives a Passing fault another Try, each on a Session of its own; the Retro writes nothing, so nothing is put back between Tries
	const ran = await runSession<RetroOutcome>(
		{
			newId: d.newId,
			say: d.say,
			sleep: d.sleep,
			now: d.now,
			allowance: (cap, spent) => d.spend.allowance(cap, spent),
			...(d.signal === undefined ? {} : { signal: d.signal }),
			tree: { revert: () => Promise.resolve(), restore: () => Promise.resolve() }
		},
		{
			name: 'the retro',
			start: { kind: 'fresh' },
			reset: { to: 'nothing' },
			usd: budgetUsd,
			deadline: now.getTime() + RETRO_MINUTES * 60_000,
			line: { step: 'retro', ticket: null },
			request: (t) =>
				d.agent.retro({
					kind: 'retro',
					sessionId: t.sessionId,
					folder: d.root,
					budgetUsd: t.budgetUsd,
					minutes: t.minutes ?? RETRO_MINUTES,
					days: RETRO_DAYS,
					...listed,
					more: failed.length - listed.failures.length,
					issuesMore: issues.length - listed.issues.length,
					preflightsMore: preflights.length - listed.preflights.length,
					correctionsMore: corrections.length - listed.corrections.length,
					correctionsNote,
					base: d.baseBranch,
					last
				}),
			building: () => ledger.started(),
			outcome: ledgerLine,
			log: ledger.write
		}
	);
	const got = ran.answer;
	if (got.kind === 'failed' || got.kind === 'paused') {
		d.error(`the retro's Session ${got.kind === 'failed' ? 'failed' : 'paused'}: ${got.why}`);
		return 1;
	}
	if (got.kind === 'aborted') {
		d.error("the retro's Session was stopped");
		return 1;
	}
	// a ref with no label is kept unlabelled, which the help counts leave out, so say so
	const labelled = new Set(got.findings.evidence.map((e) => e.ref));
	const unlabelled = [
		...listed.failures,
		...listed.issues,
		...listed.preflights,
		...listed.corrections
	]
		.map((e) => e.ref)
		.filter((ref) => !labelled.has(ref));
	if (unlabelled.length > 0) {
		d.say(
			`the Session gave no category to ${unlabelled.join(', ')}, so the record keeps ${unlabelled.length === 1 ? 'it' : 'them'} unlabelled and the "Did the last Retro help?" counts leave ${unlabelled.length === 1 ? 'it' : 'them'} out`
		);
	}
	const name = retroName(d.root, now);
	const found = {
		session: got.sessionId,
		now,
		listed,
		summary: got.summary,
		findings: got.findings
	};
	// the counts are Nightjar's, from the last Retro's record and this one, never the Session's
	const withHelpOf = (record: RetroRecord): RetroRecord =>
		last === null ? record : { ...record, help: retroHelp(last, record, books) };
	if (got.kind === 'nothing') {
		writeRetroRecord(d.root, name, withHelpOf(recordOf({ ...found, outcome: 'nothing' })));
		d.say(`the retro proposes no change: ${got.summary}`);
		d.say(`recorded what it found in ${recordFile(name)}`);
		return 0;
	}
	const file = planFile(name);
	const record = withHelpOf(recordOf({ ...found, outcome: 'proposed', plan: file }));
	writeRetroRecord(d.root, name, record);
	d.say(`recorded what it found in ${recordFile(name)}`);
	// the section and the marker are Nightjar's, not the Session's: they are added to the answer last
	const answered = withForNightjar(got.featureFile, got.findings.forNightjar);
	const text = withRetroMarker(
		record.help === undefined ? answered : withHelp(answered, record.help),
		name
	);
	return written(d, text, file);
}

// Writes the Session's Feature file, checks it as `nightjar create` would, and makes it with --create.
async function written(d: RetroDeps, text: string, file: string): Promise<number> {
	let plan: FeaturePlan | null = null;
	let faults: string[] = [];
	try {
		plan = readFeatureFile(text);
	} catch (fault) {
		if (!(fault instanceof FeatureFileError)) throw fault;
		faults = fault.message.split('\n');
	}
	mkdirSync(plansPath(d.root), { recursive: true });
	writeFileSync(join(d.root, file), text.endsWith('\n') ? text : `${text}\n`);
	if (plan === null) {
		d.error(`wrote ${file}, but nightjar create would refuse it:`);
		for (const line of faults) d.error(`${file}: ${line}`);
		return 1;
	}
	const tickets = plan.tickets.length;
	d.say(
		`wrote ${file}: ${plan.feature.title}, ${String(tickets)} Ticket${tickets === 1 ? '' : 's'}`
	);
	if (d.create === undefined) {
		d.say(`read it, then make it with: nightjar create ${file}`);
		return 0;
	}
	const { writer, go } = d.create;
	try {
		const made = await makeFeature(writer, plan, d.say, d.root);
		const ref = writer.reference(made.feature).text;
		d.say(
			`${ref} carries no Signal: assign it to yourself and give it the Go (${go}) to build it.`
		);
		return 0;
	} catch (fault) {
		d.error(why(fault));
		return 1;
	}
}

// The command, after the machine's checks a build runs: one Session on the run's login, model and effort, stopped by Ctrl-C.
export async function runRetroCommand(args: Args, ready: Ready): Promise<number> {
	const { root, config, adapters } = ready;
	const error = (line: string) => console.error(`nightjar: ${line}`);
	let create: RetroDeps['create'];
	if (args.create === true) {
		// refused before the Session, which would spend for nothing
		if (typeof adapters.writer === 'string') {
			error(adapters.writer);
			return 2;
		}
		create = { writer: adapters.writer, go: config.signals.go };
	}
	const stop = new AbortController();
	const abort = () => stop.abort();
	process.once('SIGINT', abort);
	process.once('SIGTERM', abort);
	const agent = codingAgent(
		{
			root,
			check: config.check,
			allowedCommands: config.allowedCommands,
			allowApiKey: args.useApiKey,
			...(ready.person.useOverage === true ? { useOverage: true } : {}),
			env: ready.env,
			...(args.model === undefined ? {} : { model: args.model }),
			...(args.effort === undefined ? {} : { effort: args.effort }),
			defaults: { model: config.model, effort: config.effort },
			limits: limitsOf(config),
			signal: stop.signal
		},
		(req) => runCodingSession(req)
	);
	try {
		return await runRetro({
			root,
			repo: adapters.repo,
			agent,
			spend: fileSpend(ledgerPath(root)),
			dailyUsd: ready.person.dailyUsd,
			now: () => new Date(),
			newId: () => randomUUID(),
			say,
			error,
			sleep: sleepFor,
			signal: stop.signal,
			...(create === undefined ? {} : { create }),
			codeHost: adapters.codeHost,
			baseBranch: ready.baseBranch,
			fetchBase: async () => {
				const got = await git('git', ['fetch', '-q', 'origin', ready.baseBranch], root, ready.env);
				if (got.ok) return null;
				if (got.missing) return 'git is not on the PATH';
				return firstLine(got.err) || firstLine(got.out) || 'git fetch failed';
			}
		});
	} finally {
		process.off('SIGINT', abort);
		process.off('SIGTERM', abort);
	}
}
