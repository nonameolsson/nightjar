// `nightjar intake`: takes the deliveries of factory.json's webhook and Sentry Sources, fires its schedules, polls its botPulls and alertmanager Sources, and makes their Features on the Tracker; it never builds.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import {
	createServer,
	type IncomingHttpHeaders,
	type IncomingMessage,
	type ServerResponse
} from 'node:http';
import { dirname, join } from 'node:path';
import { makeAdapters, type Adapters, type Seams } from './adapters.js';
import {
	alertGroupKey,
	alertGroupPayload,
	groupId,
	readAlertGroups,
	type AlertmanagerFetch,
	type AlertmanagerReader
} from './alertmanager.js';
import { baseLine, baseOf, botPullMarker } from './base-line.js';
import type { BotPull, CodeHost, FailedCheck } from './code-host.js';
import { INTAKE_USAGE, parseIntakeArgs } from './args.js';
import { ConfigError, DEFAULT_MAX_PER_DAY, loadConfig, type Config } from './config.js';
import { makeFeature } from './create.js';
import { localTime, nextDue, parseCron, type Cron } from './cron.js';
import { FeatureFileError } from './feature-file.js';
import { run, type Env } from './git.js';
import { fileLogbook, noteFor, type Decision, type Logbook } from './logbook.js';
import { say as sayLine, why } from './say.js';
import { fillTemplate, lookup, readTemplate, templateFaults } from './template.js';
import { templateWorkflowFault } from './workflow.js';
import {
	againSentence,
	NOT_BUILT,
	readAgain,
	readResolved,
	readStatusNote,
	resolvedSentence,
	statusNoteText,
	withEarlier,
	type EarlierRun
} from './status-note.js';
import {
	statusNoteOf,
	type FeatureWriter,
	type ItemId,
	type SourcedFeature,
	type Tracker
} from './tracker.js';

// the largest body a delivery may have
export const BODY_LIMIT = 256 * 1024;

// how far a delivery's timestamp may be from this machine's clock, either way
export const TIMESTAMP_TOLERANCE_MS = 5 * 60 * 1000;

// failed signatures a Source takes in a minute before it answers 429 to everything
export const FAILED_SIGNATURES = 20;
const FAILED_WINDOW_MS = 60 * 1000;
// how long a Feature this process made is trusted over a Tracker search that has not shown it yet
const SEARCH_LAG_MS = 60 * 60 * 1000;

// the hidden mark on the "happened again" comment, by which the next delivery finds when the last one was
export const AGAIN_MARKER = '<!-- nightjar:again -->';

// the hidden mark on the "resolved" comment an alertmanager Source writes on a Tracker without a Status note
export const RESOLVED_MARKER = '<!-- nightjar:resolved -->';

export const intakeLogPath = (root: string) => join(root, '.factory', 'intake.log');

// A Tracker that makes Features and finds again those a Source made.
export type IntakeTracker = Tracker & FeatureWriter & Required<Pick<Tracker, 'featuresFrom'>>;

const findsSources = (tracker: Tracker & FeatureWriter): tracker is IntakeTracker =>
	typeof tracker.featuresFrom === 'function';

// where Sentry puts the id of the issue an alert is about; the key of a sentry Source that names none
export const SENTRY_KEY = 'data.event.issue_id';

// the one Sentry resource intake takes: an issue alert rule that fired
export const SENTRY_RESOURCE = 'event_alert';

// A webhook Source as intake serves it: its template read, its secret taken from the environment.
export interface ServedSource {
	// the template's text, a Feature file with placeholders
	readonly template: string;
	// the Standard Webhooks secret, `whsec_` and base64 as the sender gives it; for a sentry Source, the integration's client secret as it is
	readonly secret: string;
	// how a delivery is signed: by the Standard Webhooks scheme, or Sentry's own; webhook when left out
	readonly type?: 'webhook' | 'sentry';
	readonly key?: string;
	readonly maxPerDay: number;
	// for a `go: true` Source: whom each Feature is assigned to before it is given the Go; left out, the Go stays with a person
	readonly owner?: string;
}

// A schedule Source as intake fires it.
export interface ScheduledSource {
	readonly template: string;
	readonly cron: Cron;
	readonly maxPerDay: number;
	readonly owner?: string;
}

// A botPulls Source as intake polls it: at each due time it reads the open pull requests under its prefixes.
export interface BotPullsSource {
	readonly template: string;
	readonly cron: Cron;
	readonly branchPrefixes: readonly string[];
	readonly maxPerDay: number;
	readonly owner?: string;
}

// An alertmanager Source as intake polls it: at each due time it reads Alertmanager's firing alert groups with its token, and makes a Feature for each.
export interface AlertmanagerSource extends AlertmanagerReader {
	readonly template: string;
	readonly cron: Cron;
	readonly maxPerDay: number;
	readonly owner?: string;
}

// the key path of a botPulls Source: its Features are marked by the pull request's id
const BOT_PULL_KEY = 'pull.id';

// a failed check with no job, no step and no log never started, as when the runners were down or the bill unpaid: it says nothing of the code
const started = (f: FailedCheck): boolean =>
	f.job !== '' || f.step !== '' || f.logTail.trim() !== '';

// The failed checks of a bot pull request worth a Feature: none while a check still runs, and none that never started.
export const checksToFix = (p: BotPull): FailedCheck[] =>
	p.checks.pending ? [] : p.checks.failed.filter(started);

// how often intake looks at the clock for a schedule that has come due
export const TICK_MS = 1000;

export interface IntakeOptions {
	readonly tracker: IntakeTracker;
	readonly sources: ReadonlyMap<string, ServedSource>;
	// the schedules, which fire at their due times as the clock reaches them; none when left out
	readonly schedules?: ReadonlyMap<string, ScheduledSource>;
	// the botPulls Sources, read at their due times as schedules are fired; none when left out
	readonly botPulls?: ReadonlyMap<string, BotPullsSource>;
	// the Code host a botPulls Source reads, which must have botPulls
	readonly codeHost?: Pick<CodeHost, 'botPulls'>;
	// the alertmanager Sources, read at their due times as botPulls Sources are; none when left out
	readonly alertmanagers?: ReadonlyMap<string, AlertmanagerSource>;
	// what reaches Alertmanager: fetch unless a spec passes its FakeAlertmanager's
	readonly alertmanager?: AlertmanagerFetch;
	// how often the clock is looked at; 0 leaves it to `tick`, as a spec does
	readonly tickMs?: number;
	readonly host: string;
	readonly port: number;
	// .factory/intake.log
	readonly log: string;
	// each Feature's Logbook, where intake writes the Source that made it, that it happened again, and the standing Go
	readonly logbook: Logbook;
	readonly now?: () => Date;
	readonly say?: (line: string) => void;
}

export interface IntakeServer {
	readonly address: string;
	readonly port: number;
	// fires each schedule whose due time the clock has reached; resolves once their Features are made or refused
	readonly tick: () => Promise<void>;
	readonly close: () => Promise<void>;
}

type Outcome =
	| 'made'
	| 'made without the go'
	| 'again'
	| 'resolved'
	| 'still open'
	| 'day limit'
	| 'behind base'
	| 'other resource'
	| 'bad signature'
	| 'too many bad signatures'
	| 'too large'
	| 'not json'
	| 'template failed'
	| 'tracker failed'
	| 'read failed'
	| 'not post';

// the answer a log line gives a poll that could not read what it polls, as a gateway that could not reach the server behind it
const READ_FAILED = 502;

interface Answer {
	readonly status: number;
	readonly outcome: Outcome;
	readonly feature?: ItemId;
	// whether intake commented "happened again" on the open Feature
	readonly commented?: boolean;
	// why a poll's read failed, in Nightjar's own words: never the token or what the server answered
	readonly why?: string;
}

// One line of .factory/intake.log: never anything of the payload.
interface LogEntry {
	readonly at: string;
	readonly source: string;
	readonly delivery: string;
	readonly answer: number;
	readonly outcome: Outcome;
	readonly feature?: ItemId;
	readonly commented?: boolean;
	readonly why?: string;
}

const header = (headers: IncomingHttpHeaders, name: string): string | undefined => {
	const value = headers[name];
	return typeof value === 'string' ? value : undefined;
};

// the sender's id of a delivery, kept to the characters an id has, so the log holds nothing else
const deliveryId = (headers: IncomingHttpHeaders): string =>
	(header(headers, 'webhook-id') ?? '').replace(/[^\w.:-]/g, '').slice(0, 100);

// Standard Webhooks gives the secret as `whsec_` and the key in base64.
const secretKey = (secret: string): Buffer =>
	Buffer.from(secret.startsWith('whsec_') ? secret.slice('whsec_'.length) : secret, 'base64');

// Whether a delivery is signed with the secret by the Standard Webhooks scheme, and sent within 5 minutes of now.
export function signedRight(
	secret: string,
	headers: IncomingHttpHeaders,
	body: Buffer,
	now: Date
): boolean {
	const id = header(headers, 'webhook-id');
	const timestamp = header(headers, 'webhook-timestamp');
	const signatures = header(headers, 'webhook-signature');
	if (id === undefined || timestamp === undefined || signatures === undefined) return false;
	if (!/^\d{1,12}$/.test(timestamp)) return false;
	if (Math.abs(now.getTime() - Number(timestamp) * 1000) > TIMESTAMP_TOLERANCE_MS) return false;
	const expected = createHmac('sha256', secretKey(secret))
		.update(`${id}.${timestamp}.`)
		.update(body)
		.digest();
	// the header may carry several signatures, as while a secret is rotated
	return signatures.split(' ').some((signature) => {
		if (!signature.startsWith('v1,')) return false;
		const given = Buffer.from(signature.slice('v1,'.length), 'base64');
		return given.length === expected.length && timingSafeEqual(given, expected);
	});
}

// Whether a delivery carries the signature Sentry gives it: the hex HMAC SHA-256 of the raw body, with the integration's client secret.
export function sentrySignedRight(
	secret: string,
	headers: IncomingHttpHeaders,
	body: Buffer
): boolean {
	const signature = header(headers, 'sentry-hook-signature');
	if (signature === undefined || !/^[0-9a-f]+$/i.test(signature)) return false;
	const expected = createHmac('sha256', secret).update(body).digest();
	const given = Buffer.from(signature, 'hex');
	return given.length === expected.length && timingSafeEqual(given, expected);
}

const pad = (n: number) => String(n).padStart(2, '0');

// the day as the machine's calendar has it, as maxPerDay counts days
const day = (at: Date) =>
	`${String(at.getFullYear())}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;

// The deliveries of `source` that found `feature` open since `since`, by this machine's log, leaving out the one that commented.
function repeatsSince(log: string, source: string, feature: ItemId, since: string): number {
	let text: string;
	try {
		text = readFileSync(log, 'utf8');
	} catch {
		return 0;
	}
	let count = 0;
	for (const line of text.split('\n')) {
		let parsed: unknown;
		try {
			parsed = JSON.parse(line);
		} catch {
			continue;
		}
		// a line that is no object is no delivery
		if (typeof parsed !== 'object' || parsed === null) continue;
		const entry: ReadonlyMap<string, unknown> = new Map(Object.entries(parsed));
		const at = entry.get('at');
		if (
			entry.get('source') === source &&
			entry.get('feature') === feature &&
			entry.get('outcome') === 'again' &&
			entry.get('commented') !== true &&
			typeof at === 'string' &&
			Date.parse(at) >= Date.parse(since)
		)
			count += 1;
	}
	return count;
}

// The body, or null once it is over the limit.
function readBody(req: IncomingMessage): Promise<Buffer | null> {
	return new Promise((done, fail) => {
		const chunks: Buffer[] = [];
		let size = 0;
		let over = false;
		req.on('data', (chunk: Buffer) => {
			size += chunk.length;
			if (size > BODY_LIMIT) over = true;
			if (!over) chunks.push(chunk);
		});
		req.on('end', () => done(over ? null : Buffer.concat(chunks)));
		req.on('error', fail);
	});
}

// Why a `go: true` Source cannot give the Go for `owner` on this Tracker, or null when it can: the Tracker must assign, and must trust the owner by factory.json's `trusted` list, else by its own default.
export async function goFault(
	tracker: Tracker,
	owner: string,
	trusted: readonly string[] | undefined
): Promise<string | null> {
	if (typeof tracker.assign !== 'function') {
		return `go: true assigns each Feature to its owner through assign, which this Tracker lacks (docs/custom-adapters.md)`;
	}
	let trusts: boolean;
	if (trusted !== undefined) {
		trusts = trusted.some((t) => t.toLowerCase() === owner.toLowerCase());
	} else if (typeof tracker.trusts !== 'function') {
		return `go: true needs a trusted owner, and this Tracker cannot say whether ${owner} is, as it lacks trusts: name ${owner} in factory.json's trusted list`;
	} else {
		try {
			trusts = await tracker.trusts(owner);
		} catch (fault) {
			return `could not read whether the owner ${owner} is trusted: ${why(fault)}`;
		}
	}
	if (trusts) return null;
	const where =
		trusted !== undefined
			? "factory.json's trusted list"
			: 'the Tracker (write access on GitHub, the Contributors group on Azure DevOps)';
	return `the owner ${owner} is not trusted by ${where}, so this Source cannot give the Go in their name: trust ${owner} there, or take "go": true off`;
}

export function startIntake(o: IntakeOptions): Promise<IntakeServer> {
	const now = o.now ?? (() => new Date());
	const say = o.say ?? sayLine;
	const { tracker } = o;
	const bots = o.botPulls ?? new Map<string, BotPullsSource>();
	const botPullsOf = o.codeHost?.botPulls?.bind(o.codeHost);
	if (bots.size > 0 && botPullsOf === undefined) {
		const names = [...bots.keys()].join(', ');
		return Promise.reject(
			new Error(
				`Source ${names}: a botPulls Source reads the Code host's botPulls, which it lacks (docs/custom-adapters.md)`
			)
		);
	}
	const alerts = o.alertmanagers ?? new Map<string, AlertmanagerSource>();
	const going = [...o.sources, ...(o.schedules ?? []), ...bots, ...alerts].filter(
		([, s]) => s.owner !== undefined
	);
	if (going.length > 0 && typeof tracker.assign !== 'function') {
		const names = going.map(([name]) => name).join(', ');
		return Promise.reject(
			new Error(`Source ${names}: go: true needs the Tracker's assign, which it lacks`)
		);
	}
	const failed = new Map<string, number[]>();
	// one delivery of a Source at a time, so two of the same key never make two Features
	const queues = new Map<string, Promise<unknown>>();

	const failedRecently = (name: string): number[] => {
		const at = now().getTime();
		const kept = (failed.get(name) ?? []).filter((t) => at - t < FAILED_WINDOW_MS);
		failed.set(name, kept);
		return kept;
	};

	const inTurn = <T>(name: string, work: () => Promise<T>): Promise<T> => {
		const turn = (queues.get(name) ?? Promise.resolve()).then(work, work);
		queues.set(
			name,
			turn.catch(() => undefined)
		);
		return turn;
	};

	const record = (name: string, delivery: string, answer: Answer) => {
		const entry: LogEntry = {
			at: now().toISOString(),
			source: name,
			delivery,
			answer: answer.status,
			outcome: answer.outcome,
			...(answer.feature === undefined ? {} : { feature: answer.feature }),
			...(answer.commented === undefined ? {} : { commented: answer.commented }),
			...(answer.why === undefined ? {} : { why: answer.why })
		};
		mkdirSync(dirname(o.log), { recursive: true });
		appendFileSync(o.log, `${JSON.stringify(entry)}\n`);
		const ref = answer.feature === undefined ? '' : ` ${tracker.reference(answer.feature).text}`;
		const because = answer.why === undefined ? '' : `: ${answer.why}`;
		say(
			`Source ${name}, delivery ${delivery || '(no id)'}: ${String(answer.status)} ${answer.outcome}${ref}${because}`
		);
	};

	// Writes to a Feature's Logbook, which never fails a delivery: the Feature is made and the sender told so whether or not the file could be written.
	const note = (source: string, feature: ItemId, entry: Decision) => {
		try {
			noteFor(o.logbook, feature, now)(entry);
		} catch (fault) {
			say(
				`Source ${source}: could not write the Logbook of ${tracker.reference(feature).text}: ${why(fault)}`
			);
		}
	};

	// Sets the history of the open Feature's Status note to what `change` makes of it. A Feature no build has touched has no note yet, and gets one that says it waits for the Go, with no state word: it carries no Signal, so none of the Board's words fits it.
	const inHistory = async (
		open: SourcedFeature,
		statusNote: NonNullable<Tracker['statusNote']>,
		change: (earlier: readonly EarlierRun[], at: string) => EarlierRun[]
	): Promise<void> => {
		const at = now().toISOString();
		const found = statusNoteOf(await tracker.comments(open.id), await tracker.me(), tracker.owner);
		const lines = change(found === undefined ? [] : readStatusNote(found.body, at).earlier, at);
		await statusNote(
			open.id,
			found === undefined
				? statusNoteText({
						sentence: NOT_BUILT,
						tickets: [],
						pull: null,
						next: null,
						earlier: lines,
						logbook: { feature: open.id, session: null },
						at
					})
				: withEarlier(found.body, lines)
		);
	};

	// "happened again" in the history of the open Feature's Status note: its count and since when, written over on each delivery. An edit notifies no one, so it is not held to once a day. `moved` moves the line to the end of the history, as an alert group's is, so it reads as said after the resolved line before it; it is false for any other Source. Returns true, as the comment did: the delivery said it, so the log counts it as said.
	const againInNote = async (
		name: string,
		open: SourcedFeature,
		statusNote: NonNullable<Tracker['statusNote']>,
		moved: boolean
	): Promise<boolean> => {
		let times = 0;
		await inHistory(open, statusNote, (earlier, at) => {
			const saying = earlier.map(readAgain);
			const prior = saying.findIndex((a) => a !== null);
			const before = saying[prior] ?? null;
			times = (before?.times ?? 0) + 1;
			const line: EarlierRun = {
				at,
				sentence: againSentence(times, before?.since ?? localTime(new Date(open.at)))
			};
			if (prior < 0) return [...earlier, line];
			return moved ? [...earlier.toSpliced(prior, 1), line] : earlier.with(prior, line);
		});
		note(name, open.id, { kind: 'happenedAgain', source: name, times });
		return true;
	};

	// "happened again" on the open Feature: in its Status note's history when the Tracker keeps one, else a comment, unless it was said there today
	const again = async (name: string, open: SourcedFeature, moved = false): Promise<boolean> => {
		if (tracker.statusNote !== undefined) {
			return againInNote(name, open, tracker.statusNote.bind(tracker), moved);
		}
		const said = (await tracker.comments(open.id)).filter((c) => c.body.includes(AGAIN_MARKER));
		const last = said.at(-1);
		if (last !== undefined && day(new Date(last.at)) === day(now())) return false;
		const since = last?.at ?? open.at;
		const times = repeatsSince(o.log, name, open.id, since) + 1;
		await tracker.comment(
			open.id,
			`Happened again, ${String(times)} ${times === 1 ? 'time' : 'times'} since ${localTime(new Date(since))}.\n\n${AGAIN_MARKER}`
		);
		note(name, open.id, { kind: 'happenedAgain', source: name, times });
		return true;
	};

	// Whether the last word an alertmanager Source said on its open Feature is that its alert group resolved: a resolved line after its last "happened again" in the Status note's history, or, on a Tracker without a Status note, a resolved comment after its last "happened again" comment.
	const saidResolved = async (open: SourcedFeature): Promise<boolean> => {
		const comments = await tracker.comments(open.id);
		if (tracker.statusNote === undefined) {
			const last = comments
				.filter((c) => c.body.includes(AGAIN_MARKER) || c.body.includes(RESOLVED_MARKER))
				.at(-1);
			return last?.body.includes(RESOLVED_MARKER) === true;
		}
		const found = statusNoteOf(comments, await tracker.me(), tracker.owner);
		if (found === undefined) return false;
		const said = readStatusNote(found.body, now().toISOString())
			.earlier.filter((l) => readAgain(l) !== null || readResolved(l) !== null)
			.at(-1);
		return said !== undefined && readResolved(said) !== null;
	};

	// "resolved at <time>" on the open Feature whose alert group a poll found gone, once until the group fires again: the line in its Status note's history, one line written over as "happened again" is and moved to the end; else a comment, unless one was said there today. No Signal changes and nothing closes (docs/adr/0002). Whether it said it.
	const resolve = async (name: string, open: SourcedFeature): Promise<boolean> => {
		if (await saidResolved(open)) return false;
		const sentence = resolvedSentence(localTime(now()));
		if (tracker.statusNote !== undefined) {
			await inHistory(open, tracker.statusNote.bind(tracker), (earlier, at) => [
				...earlier.filter((l) => readResolved(l) === null),
				{ at, sentence }
			]);
		} else {
			const said = (await tracker.comments(open.id)).filter((c) =>
				c.body.includes(RESOLVED_MARKER)
			);
			const last = said.at(-1);
			if (last !== undefined && day(new Date(last.at)) === day(now())) return false;
			await tracker.comment(open.id, `${sentence}\n\n${RESOLVED_MARKER}`);
		}
		note(name, open.id, { kind: 'resolved', source: name });
		return true;
	};

	// a schedule has no payload and no key path: its key is its name, so it makes nothing while its last Feature is open
	// The standing Go of a `go: true` Source (docs/adr/0003): assigned first, so the Go never lands on a Feature no one holds.
	const giveGo = async (name: string, feature: ItemId, owner: string): Promise<Answer> => {
		try {
			if (tracker.assign === undefined) throw new Error('the Tracker has no assign');
			await tracker.assign(feature, owner);
			await tracker.addSignal(feature, 'go');
			note(name, feature, { kind: 'standingGo', source: name, owner });
			return { status: 201, outcome: 'made', feature };
		} catch (fault) {
			// the Feature is made, so a retry would only find it open: the sender is told it is made, and the Go waits for a person
			say(
				`Source ${name}: made ${tracker.reference(feature).text}, but could not give it the Go for ${owner}: ${why(fault)}. It waits for a person to give it.`
			);
			return { status: 201, outcome: 'made without the go', feature };
		}
	};

	// What this process made lately, by Source: a Tracker's search may not show a new Feature for minutes
	const recent = new Map<string, SourcedFeature[]>();
	const withRecent = (name: string, found: SourcedFeature[]): SourcedFeature[] => {
		const lately = (recent.get(name) ?? []).filter(
			(f) => now().getTime() - Date.parse(f.at) < SEARCH_LAG_MS
		);
		recent.set(name, lately);
		const known = new Set(found.map((f) => f.id));
		return [...found, ...lately.filter((f) => !known.has(f.id))];
	};

	// A webhook's delivery, a schedule's due time, a red bot pull request found at a botPulls Source's due time, or a firing alert group found at an alertmanager Source's.
	type Kind = 'webhook' | 'schedule' | 'botPull' | 'alertGroup';

	// `fixedKey`, the key given outright, is a schedule's name or an alert group's own key
	const make = async (
		name: string,
		source: Pick<ServedSource, 'template' | 'key' | 'maxPerDay' | 'owner'>,
		payload: unknown,
		kind: Kind = 'webhook',
		lines: readonly string[] = [],
		fixedKey?: string
	): Promise<Answer> => {
		const given = kind === 'schedule' ? name : fixedKey;
		let filled;
		try {
			filled = fillTemplate({
				template: source.template,
				source: name,
				payload,
				key: source.key,
				...(given === undefined ? {} : { fixedKey: given }),
				lines,
				now: now()
			});
		} catch (fault) {
			if (!(fault instanceof FeatureFileError)) throw fault;
			say(
				kind !== 'webhook'
					? `Source ${name}: the template does not make a Feature: ${why(fault)}`
					: `Source ${name}: the payload does not fill the template: ${why(fault)}`
			);
			return { status: 400, outcome: 'template failed' };
		}
		try {
			const found = withRecent(name, await tracker.featuresFrom(name));
			const open = found.filter((f) => f.open && f.key === filled.key).at(-1);
			if (filled.key !== '' && open !== undefined) {
				// an alert group that fires again after its resolved line says so once; one that keeps firing says nothing
				if (kind === 'alertGroup' && (await saidResolved(open))) {
					const commented = await again(name, open, true);
					if (commented) return { status: 200, outcome: 'again', feature: open.id, commented };
				}
				if (kind !== 'webhook') return { status: 200, outcome: 'still open', feature: open.id };
				const commented = await again(name, open);
				return { status: 200, outcome: 'again', feature: open.id, commented };
			}
			const today = day(now());
			const madeToday = found.filter((f) => day(new Date(f.at)) === today).length;
			if (madeToday >= source.maxPerDay) return { status: 200, outcome: 'day limit' };
			const made = await makeFeature(tracker, filled.plan, () => undefined);
			note(name, made.feature, {
				kind: 'madeBySource',
				source: name,
				...(filled.key === '' ? {} : { key: filled.key })
			});
			recent.set(name, [
				...(recent.get(name) ?? []),
				{ id: made.feature, key: filled.key, open: true, at: now().toISOString() }
			]);
			if (source.owner !== undefined) return await giveGo(name, made.feature, source.owner);
			return { status: 201, outcome: 'made', feature: made.feature };
		} catch (fault) {
			// the sender retries a 503; the key keeps a retry from making a second Feature
			say(`Source ${name}: the Tracker failed: ${why(fault)}`);
			return { status: 503, outcome: 'tracker failed' };
		}
	};

	const take = async (
		name: string,
		source: ServedSource,
		req: IncomingMessage
	): Promise<Answer> => {
		if (req.method !== 'POST') return { status: 405, outcome: 'not post' };
		// a sender guessing the secret is stopped before its body is read
		if (failedRecently(name).length >= FAILED_SIGNATURES) {
			req.resume();
			return { status: 429, outcome: 'too many bad signatures' };
		}
		const length = Number(header(req.headers, 'content-length') ?? 0);
		const body = length > BODY_LIMIT ? null : await readBody(req);
		if (body === null) {
			req.resume();
			return { status: 413, outcome: 'too large' };
		}
		const sentry = source.type === 'sentry';
		const right = sentry
			? sentrySignedRight(source.secret, req.headers, body)
			: signedRight(source.secret, req.headers, body, now());
		if (!right) {
			failedRecently(name).push(now().getTime());
			return { status: 401, outcome: 'bad signature' };
		}
		// Sentry sends every resource of the integration to the one URL; filtering stays in Sentry's alert rules
		if (sentry && header(req.headers, 'sentry-hook-resource') !== SENTRY_RESOURCE) {
			return { status: 200, outcome: 'other resource' };
		}
		let payload: unknown;
		try {
			payload = JSON.parse(body.toString('utf8'));
		} catch {
			return { status: 400, outcome: 'not json' };
		}
		if (sentry && lookup(payload, 'action') !== 'triggered') {
			return { status: 200, outcome: 'other resource' };
		}
		return inTurn(name, () => make(name, source, payload));
	};

	const answer = (res: ServerResponse, a: Answer) => {
		res.writeHead(a.status, {
			'content-type': 'application/json',
			...(a.status === 405 ? { allow: 'POST' } : {}),
			...(a.status === 413 ? { connection: 'close' } : {})
		});
		const said = {
			outcome: a.outcome,
			...(a.feature === undefined ? {} : { feature: a.feature })
		};
		res.end(JSON.stringify(said));
	};

	const server = createServer((req, res) => {
		const path = (req.url ?? '').split('?')[0] ?? '';
		const name = /^\/sources\/([\w.-]+)$/.exec(path)?.[1];
		const source = name === undefined ? undefined : o.sources.get(name);
		if (name === undefined || source === undefined) {
			req.resume();
			res.writeHead(404).end();
			return;
		}
		const delivery = deliveryId(req.headers);
		take(name, source, req).then(
			(a) => {
				record(name, delivery, a);
				answer(res, a);
			},
			(fault: unknown) => {
				say(`Source ${name}: ${why(fault)}`);
				if (!res.headersSent) res.writeHead(500).end();
			}
		);
	});

	// The next due time of each schedule, counted from the start: a time that passed while intake was down is not made up.
	const schedules = o.schedules ?? new Map<string, ScheduledSource>();
	const due = new Map<string, Date | null>();
	for (const [name, schedule] of [...schedules, ...bots, ...alerts]) {
		due.set(name, nextDue(schedule.cron, now()));
	}

	// A poll that could not read: printed and logged with why, and no Feature touched; the next due time reads again.
	const readFailed = (name: string, why: string) =>
		record(name, `poll-${now().toISOString()}`, {
			status: READ_FAILED,
			outcome: 'read failed',
			why
		});

	// the red bot pull requests already logged as behind their base, by id and head commit, so each is logged once until the bot rebases it
	const behindSaid = new Set<string>();

	// One Feature for each red bot pull request that has none open and is up to date with its base; one the Source made before is passed over without a line in the log.
	const poll = async (name: string, source: BotPullsSource): Promise<void> => {
		let pulls: BotPull[];
		try {
			pulls = (await botPullsOf?.(source.branchPrefixes)) ?? [];
		} catch (fault) {
			readFailed(name, `the Code host failed: ${why(fault)}`);
			return;
		}
		for (const p of pulls) {
			const checks = checksToFix(p);
			if (checks.length === 0) continue;
			// its red may be the base's own fault, already fixed there (docs/adr/0055): it waits for the bot, or a person, to bring it up to date
			if (p.behind === true) {
				const seen = `${String(p.pull.id)}@${p.headCommit}`;
				if (!behindSaid.has(seen)) {
					behindSaid.add(seen);
					record(name, `pull-${String(p.pull.id)}`, { status: 200, outcome: 'behind base' });
				}
				continue;
			}
			const base = baseOf(baseLine(p.branch));
			if (base === null || 'fault' in base) {
				say(`Source ${name}: ${p.pull.url} left alone, its branch ${p.branch} is no branch name`);
				continue;
			}
			// the bot's body and release notes stay out: they are outside text; so does a check's whole log, which only the Pull-check pass saves to a file (the Feature body holds the payload cut at 8 KB, and `logTail` already holds the end of the log)
			const payload = {
				pull: { id: p.pull.id, url: p.pull.url, title: p.title, branch: p.branch },
				checks: checks.map(({ log: _log, ...rest }) => rest)
			};
			const lines = [baseLine(p.branch), botPullMarker(p.pull)];
			const keyed = { ...source, key: BOT_PULL_KEY };
			const made = await inTurn(name, () => make(name, keyed, payload, 'botPull', lines));
			if (made.outcome !== 'still open') record(name, `pull-${String(p.pull.id)}`, made);
		}
	};

	// One Feature for each firing alert group that has none open; a group whose Feature is open is passed over without a line in the log. Alertmanager's routing groups the alerts; Nightjar adds no grouping of its own.
	const pollAlerts = async (name: string, source: AlertmanagerSource): Promise<void> => {
		const read = await readAlertGroups(source, o.alertmanager);
		if (!read.ok) {
			readFailed(name, read.why);
			return;
		}
		const firing = new Set<string>();
		for (const group of read.groups) {
			const key = alertGroupKey(group);
			firing.add(key);
			const payload = alertGroupPayload(group);
			const made = await inTurn(name, () => make(name, source, payload, 'alertGroup', [], key));
			if (made.outcome !== 'still open') record(name, groupId(key), made);
		}
		await inTurn(name, () => resolveGone(name, firing));
	};

	// After a read that succeeded, and only then: each open Feature of the Source whose group was not among those read says it resolved, once. A Tracker that fails is said and logged, and the next poll tries again.
	const resolveGone = async (name: string, firing: ReadonlySet<string>): Promise<void> => {
		let gone: SourcedFeature[];
		try {
			gone = withRecent(name, await tracker.featuresFrom(name)).filter(
				(f) => f.open && f.key !== '' && !firing.has(f.key)
			);
		} catch (fault) {
			say(`Source ${name}: the Tracker failed: ${why(fault)}`);
			return;
		}
		for (const open of gone) {
			try {
				if (await resolve(name, open)) {
					record(name, groupId(open.key), { status: 200, outcome: 'resolved', feature: open.id });
				}
			} catch (fault) {
				say(`Source ${name}: the Tracker failed: ${why(fault)}`);
				record(name, groupId(open.key), {
					status: 503,
					outcome: 'tracker failed',
					feature: open.id
				});
			}
		}
	};

	const tick = async (): Promise<void> => {
		const at = now();
		const comeDue = (name: string, cron: Cron): boolean => {
			const when = due.get(name);
			if (when === undefined || when === null || at < when) return false;
			due.set(name, nextDue(cron, at));
			return true;
		};
		const polled = [
			...[...bots].map(async ([name, source]) => {
				if (comeDue(name, source.cron)) await poll(name, source);
			}),
			...[...alerts].map(async ([name, source]) => {
				if (comeDue(name, source.cron)) await pollAlerts(name, source);
			})
		];
		await Promise.all([
			...polled,
			...[...schedules].map(async ([name, schedule]) => {
				const when = due.get(name);
				if (when === undefined || when === null || at < when) return;
				// the next time is counted from now, not from the one that came, so times missed while the machine slept make one Feature
				due.set(name, nextDue(schedule.cron, at));
				try {
					const made = await inTurn(name, () => make(name, schedule, undefined, 'schedule'));
					record(name, `schedule-${when.toISOString()}`, made);
				} catch (fault) {
					say(`Source ${name}: ${why(fault)}`);
				}
			})
		]);
	};

	const tickMs = o.tickMs ?? TICK_MS;

	return new Promise((done, fail) => {
		server.once('error', fail);
		server.listen(o.port, o.host, () => {
			const bound = server.address();
			if (bound === null || typeof bound === 'string') {
				fail(new Error('intake listens on no port'));
				return;
			}
			const { address, port } = bound;
			// the clock is watched only once intake is listening
			const timer =
				tickMs > 0 && schedules.size + bots.size + alerts.size > 0
					? setInterval(() => void tick(), tickMs)
					: undefined;
			done({
				address,
				port,
				tick,
				close: () =>
					new Promise<void>((closed) => {
						clearInterval(timer);
						server.closeAllConnections();
						server.close(() => closed());
					})
			});
		});
	});
}

// What the command reads of the machine it runs on; a spec passes its own.
export interface IntakeHost extends Seams {
	readonly cwd: string;
	readonly env: Env;
	// ends intake; Ctrl-C or SIGTERM unless a spec passes its own
	readonly stop?: AbortSignal;
}

const refuse = (text: string) => {
	console.error(`nightjar: ${text}`);
	return 2;
};

function onSignals(): AbortSignal {
	const stop = new AbortController();
	process.once('SIGINT', () => stop.abort());
	process.once('SIGTERM', () => stop.abort());
	return stop.signal;
}

interface Served {
	readonly sources: Map<string, ServedSource>;
	readonly schedules: Map<string, ScheduledSource>;
	readonly bots: Map<string, BotPullsSource>;
	readonly alerts: Map<string, AlertmanagerSource>;
	// why intake cannot start
	readonly faults: string[];
	// what intake leaves out
	readonly notes: string[];
}

// The webhook, schedule, botPulls and alertmanager Sources intake runs, with their templates read and their secrets and tokens taken.
function served(config: Config, root: string, env: Env): Served {
	const sources = new Map<string, ServedSource>();
	const schedules = new Map<string, ScheduledSource>();
	const bots = new Map<string, BotPullsSource>();
	const alerts = new Map<string, AlertmanagerSource>();
	const faults: string[] = [];
	const notes: string[] = [];
	for (const [name, source] of Object.entries(config.sources ?? {})) {
		const own: string[] = templateFaults(root, source.template).map(
			(f) => `template ${source.template}: ${f}`
		);
		const unknown = templateWorkflowFault(root, source.template, config);
		if (unknown !== null) own.push(unknown);
		const secret = source.secretEnv === undefined ? '' : (env[source.secretEnv] ?? '');
		if (source.type === 'webhook' || source.type === 'sentry') {
			if (source.secretEnv === undefined) {
				own.push('name the variable that holds its webhook secret, as secretEnv');
			} else if (secret === '') {
				own.push(`${source.secretEnv} is not set; put the webhook secret in that variable`);
			}
		}
		// config load refuses an alertmanager Source without its tokenEnv
		const token = source.tokenEnv === undefined ? '' : (env[source.tokenEnv] ?? '');
		if (source.type === 'alertmanager' && token === '') {
			own.push(
				`${source.tokenEnv ?? 'tokenEnv'} is not set; put the Alertmanager token in that variable, never in factory.json`
			);
		}
		let cron: Cron | undefined;
		if (
			source.type === 'schedule' ||
			source.type === 'botPulls' ||
			source.type === 'alertmanager'
		) {
			try {
				cron = parseCron(source.cron ?? '');
			} catch (fault) {
				own.push(`cron: ${why(fault)}`);
			}
		}
		if (own.length > 0) {
			faults.push(...own.map((f) => `Source ${name}: ${f}`));
			continue;
		}
		// config load refuses go: true without an owner
		const owner = source.go === true ? source.owner : undefined;
		if (owner !== undefined) {
			notes.push(`Source ${name}: each Feature is assigned to ${owner} and given the Go`);
		}
		const template = readTemplate(root, source.template);
		const maxPerDay = source.maxPerDay ?? DEFAULT_MAX_PER_DAY;
		const going = owner === undefined ? {} : { owner };
		if (source.type === 'botPulls' && cron !== undefined) {
			// config load refuses a botPulls Source without its prefixes
			const branchPrefixes = source.branchPrefixes ?? [];
			bots.set(name, { template, cron, branchPrefixes, maxPerDay, ...going });
		} else if (source.type === 'alertmanager' && cron !== undefined) {
			// config load refuses an alertmanager Source without its url, and without both a receiver and matchers
			alerts.set(name, {
				template,
				cron,
				maxPerDay,
				...going,
				url: source.url ?? '',
				token,
				...(source.receiver === undefined ? {} : { receiver: source.receiver }),
				...(source.matchers === undefined ? {} : { matchers: source.matchers })
			});
		} else if (cron === undefined) {
			const key = source.key ?? (source.type === 'sentry' ? SENTRY_KEY : undefined);
			sources.set(name, {
				template,
				secret,
				type: source.type === 'sentry' ? 'sentry' : 'webhook',
				...(key === undefined ? {} : { key }),
				maxPerDay,
				...going
			});
		} else {
			schedules.set(name, { template, cron, maxPerDay, ...going });
		}
	}
	return { sources, schedules, bots, alerts, faults, notes };
}

// 0 once it is told to stop, 2 when it cannot start.
export async function runIntakeCommand(argv: readonly string[], host: IntakeHost): Promise<number> {
	const args = parseIntakeArgs(argv);
	if (typeof args === 'string') return refuse(`${args}\n\n${INTAKE_USAGE}`);
	const env: Env = { ...host.env, GIT_TERMINAL_PROMPT: '0' };
	const top = await run('git', ['rev-parse', '--show-toplevel'], host.cwd, env);
	if (!top.ok) return refuse('not inside a git checkout; run intake in the repo.');
	const root = top.out.trim();
	let config: Config;
	let adapters: Adapters;
	try {
		config = loadConfig(root);
		const seams = {
			...(host.request === undefined ? {} : { request: host.request }),
			...(host.gh === undefined ? {} : { gh: host.gh }),
			...(host.appClock === undefined ? {} : { appClock: host.appClock })
		};
		adapters = await makeAdapters(config, root, env, seams);
	} catch (fault) {
		if (fault instanceof ConfigError) return refuse(fault.message);
		throw fault;
	}
	if (Object.keys(config.sources ?? {}).length === 0) {
		return refuse('factory.json names no sources for intake to run.');
	}
	const { writer } = adapters;
	const missing: string[] = [];
	if (typeof writer === 'string') {
		missing.push(`intake makes Features through createFeature: ${writer}`);
	}
	// the Tracker as the Code host wraps it keeps featuresFrom when it has one
	if (adapters.tracker.featuresFrom === undefined) {
		missing.push(
			'intake finds the Features a Source made through featuresFrom, which this Tracker lacks (docs/custom-adapters.md)'
		);
	}
	if (typeof writer === 'string' || !findsSources(writer) || missing.length > 0) {
		return refuse(missing.join('\nnightjar: '));
	}
	const { sources, schedules, bots, alerts, faults, notes } = served(config, root, env);
	if (bots.size > 0 && adapters.codeHost.botPulls === undefined) {
		for (const name of bots.keys()) {
			faults.push(
				`Source ${name}: a botPulls Source reads the open pull requests through the Code host's botPulls, which this Code host lacks (docs/custom-adapters.md)`
			);
		}
	}
	// a standing Go only for an owner the Tracker trusts, read before intake listens
	for (const [name, source] of [...sources, ...schedules, ...bots, ...alerts]) {
		if (source.owner === undefined) continue;
		const fault = await goFault(writer, source.owner, config.trusted);
		if (fault !== null) faults.push(`Source ${name}: ${fault}`);
	}
	if (faults.length > 0) return refuse(faults.join('\nnightjar: '));
	if (sources.size + schedules.size + bots.size + alerts.size === 0) {
		return refuse(
			'factory.json names no webhook, schedule, botPulls or alertmanager Source for intake to run.'
		);
	}
	let server: IntakeServer;
	try {
		server = await startIntake({
			tracker: writer,
			sources,
			schedules,
			botPulls: bots,
			codeHost: adapters.codeHost,
			alertmanagers: alerts,
			...(host.alertmanager === undefined ? {} : { alertmanager: host.alertmanager }),
			host: args.host,
			port: args.port,
			log: intakeLogPath(root),
			logbook: fileLogbook(root)
		});
	} catch (fault) {
		if (fault instanceof Error && 'code' in fault && fault.code === 'EADDRINUSE') {
			return refuse(
				`port ${String(args.port)} is taken; stop what uses it or pick another with --port.`
			);
		}
		return refuse(`cannot listen on ${args.host}: ${why(fault)}`);
	}
	// an IPv6 address is written in brackets in a URL
	const address = server.address.includes(':') ? `[${server.address}]` : server.address;
	const base = `http://${address}:${String(server.port)}`;
	sayLine(`intake on ${base}  (Ctrl-C to stop)`);
	for (const name of sources.keys()) sayLine(`Source ${name}: POST ${base}/sources/${name}`);
	for (const [name, schedule] of [...schedules, ...bots, ...alerts]) {
		const next = nextDue(schedule.cron, new Date());
		sayLine(`Source ${name}: next due ${next === null ? 'never' : localTime(next)}`);
	}
	for (const note of notes) sayLine(note);
	const stop = host.stop ?? onSignals();
	await new Promise<void>((done) => {
		if (stop.aborted) done();
		stop.addEventListener('abort', () => done(), { once: true });
	});
	await server.close();
	return 0;
}
