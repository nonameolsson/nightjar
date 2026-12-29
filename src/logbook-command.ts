// `nightjar logbook`: a Feature's Logbook, or one Session, printed from .factory/ alone. It makes no call to a Tracker, a Code host or the Coding agent, so it needs no login.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { logsPath } from './coding-agent.js';
import { run, type Env } from './git.js';
import { copyCommandForFeature, copyCommandForSession } from './session-copy.js';
import { followSession } from './session-follow.js';
import { renderSession, type SessionLine } from './session-render.js';
import { buildsOf, readStatus, statusPath, type Status } from './status.js';
import {
	readLogbook,
	readSession,
	sessionsOfItems,
	type LoggedSession,
	type LogbookItem,
	type LogbookView,
	type ReviewPass,
	type SessionView
} from './logbook-reader.js';
import {
	axisText,
	decisionText,
	issuesText,
	noticedText,
	REVIEW_TEXT,
	reviewOutcome
} from './logbook-text.js';
import { endedInText } from './ended-in.js';
import type { LogbookEntry } from './logbook.js';
import { AXIS_NAMES } from './prompt.js';
import type { SignalNames } from './signals.js';
import { onNoFeature } from './spend.js';
import { linksFor } from './ui-links.js';
import { dollars, elapsed, idText, KIND_TEXT } from './view-text.js';

export const LOGBOOK_USAGE = `usage: nightjar logbook FEATURE [--follow]
       nightjar logbook --session ID [--full] [--follow]

  FEATURE       print that Feature's Logbook: each Session and each decision of Nightjar's, in order, with every Session's Transcript path
  --session ID  print one Session: the Coding agent's text and a line per tool call
  --full        with --session: add each tool call's result
  --follow      with FEATURE: after the Logbook, keep printing each new decision and the running Session's lines, from Session to Session, and exit when the build ends or the run stops; a Feature that is not building prints its Logbook and exits
                with --session: keep printing the lines a running Session gains, and exit when it ends or the run stops`;

export interface LogbookHost {
	readonly cwd: string;
	readonly env: Env;
	// whether a pid is alive; the machine's own answer unless a spec passes one
	readonly alive?: (pid: number) => boolean;
	// what --follow waits between two reads; a second unless a spec passes its own
	readonly followPoll?: () => Promise<void>;
}

function pidAlive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch (fault) {
		// signalling a process of another user is refused, but it exists
		return fault instanceof Error && 'code' in fault && fault.code === 'EPERM';
	}
}

type LogbookArgs =
	| { readonly kind: 'feature'; readonly feature: string; readonly follow: boolean }
	| {
			readonly kind: 'session';
			readonly session: string;
			readonly full: boolean;
			readonly follow: boolean;
	  };

// A Feature id as `nightjar build FEATURE` takes it: 42, #42 or PROJ-123.
export const FEATURE_ID = /^#?[A-Za-z0-9][\w.-]*$/;

// The arguments, or the line that says what is wrong with them.
function parseLogbookArgs(argv: readonly string[]): LogbookArgs | string {
	let feature: string | undefined;
	let session: string | undefined;
	let full = false;
	let follow = false;
	for (let i = 0; i < argv.length; i += 1) {
		const a = argv[i] ?? '';
		if (a === '--full') full = true;
		else if (a === '--follow') follow = true;
		else if (a === '--session') {
			const value = argv[i + 1];
			if (value === undefined || value.startsWith('--')) return '--session needs a Session id';
			if (session !== undefined) return 'choose one Session';
			session = value;
			i += 1;
		} else if (FEATURE_ID.test(a)) {
			if (feature !== undefined) return 'choose one Feature';
			feature = a.replace(/^#/, '');
		} else return `unknown argument ${a}`;
	}
	if (feature !== undefined && session !== undefined)
		return 'choose a Feature or --session, not both';
	if (session !== undefined) return { kind: 'session', session, full, follow };
	if (full) return '--full goes with --session only';
	if (feature === undefined) return 'say which Feature, or --session ID';
	return { kind: 'feature', feature, follow };
}

const two = (n: number) => String(n).padStart(2, '0');

// A time as the machine's clock shows it, to the second; a time that does not parse as it is.
export function stamp(iso: string): string {
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return iso;
	return `${String(d.getFullYear())}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
}

const sessionsText = (n: number) => (n === 1 ? '1 Session' : `${String(n)} Sessions`);

const indent = (text: string, by: string) =>
	text
		.split('\n')
		.map((l) => `${by}${l}`)
		.join('\n');

// The line that offers the command opening a copy of a Session in Claude Code; none where there is no command.
const copyLines = (copy: string | null) =>
	copy === null ? [] : [`    a copy in Claude Code: ${copy}`];

// A line for each tool call the Session's settings refused, under its Session line.
const refusedLines = (s: LoggedSession, by: string) =>
	(s.refused ?? []).map((c) => `${by}refused: ${c}`);

// How a Session ended: its outcome, what it cost, how long it took and the login of the Login pool it ran on, each where its ledger line has it.
const endFacts = (s: LoggedSession): string[] => [
	s.outcome,
	dollars(s.costUsd),
	...(s.durationMs === undefined ? [] : [elapsed(s.durationMs)]),
	...(s.login === undefined ? [] : [`login ${s.login}`])
];

// Where the Logbook's Sessions find their command: Claude Code's Sessions and the worktree, read as each line is printed.
type CopyOf = (feature: string, id: string) => string | null;

function sessionLines(s: LoggedSession, copy: string | null = null): string[] {
	const kind = KIND_TEXT[s.kind];
	const ticket = s.ticket === null ? 'the whole Feature' : `Ticket ${idText(s.ticket)}`;
	return [
		`${stamp(s.at)}  Session ${s.id}: ${[kind, ticket, ...endFacts(s)].join(', ')}`,
		`    transcript: ${s.transcript}`,
		...refusedLines(s, '    '),
		...copyLines(copy)
	];
}

// A Review as lines: how it came out, then each axis on a line of its own (its outcome and cost), with its issues and its Sessions beneath.
function reviewLines(pass: ReviewPass): string[] {
	const lines = [`${stamp(pass.at)}  ${REVIEW_TEXT[reviewOutcome(pass)]}`];
	for (const run of pass.axes) {
		const cost = run.sessions.reduce((sum, s) => sum + s.costUsd, 0);
		lines.push(
			`    ${[axisText(run), ...(run.sessions.length === 0 ? [] : [dollars(cost)])].join(', ')}`
		);
		const issues = run.entry?.issues ?? [];
		if (issues.length > 0) {
			const label = `${String(issues.length)} issue${issues.length === 1 ? '' : 's'}`;
			lines.push(`      ${label}:`, indent(issuesText(issues), '        '));
		}
		const prior = run.entry?.prior ?? [];
		if (prior.length > 0) {
			const still = prior.filter((p) => p.outcome === 'still there').length;
			lines.push(
				`      last Review's issues: ${String(prior.length - still)} fixed, ${String(still)} still there`
			);
		}
		const noticed = run.entry?.advisory ?? [];
		if (noticed.length > 0) {
			lines.push('      also noticed:', indent(noticedText(noticed), '        '));
		}
		for (const s of run.sessions) {
			lines.push(
				`      Session ${s.id}: ${endFacts(s).join(', ')}`,
				`        transcript: ${s.transcript}`,
				...refusedLines(s, '        ')
			);
		}
	}
	return lines;
}

// A decision as lines. A decision that ended a Failed or Handed back Build is followed by where the Build went wrong: its Session and that Session's last unrecovered failure, as `ends` has them.
function decisionLines(
	entry: LogbookEntry,
	signals: SignalNames,
	ends?: LogbookView['ends']
): string[] {
	const said = decisionText(entry, signals);
	const ticket = entry.ticket === undefined ? '' : `Ticket ${idText(entry.ticket)}: `;
	const lines = [`${stamp(entry.at)}  ${ticket}${said.line}`];
	const ended = ends?.get(entry);
	if (ended !== undefined) lines.push(`    ${endedInText(ended, true)}`);
	if (said.more !== undefined) {
		lines.push(`    ${said.more.label}:`, indent(said.more.text, '      '));
	}
	return lines;
}

// The Logbook as lines, oldest first.
export function logbookLines(
	book: LogbookView,
	signals: SignalNames,
	copyOf: CopyOf = () => null
): string[] {
	const sessions = sessionsOfItems(book.items);
	const cost = sessions.reduce((sum, s) => sum + s.costUsd, 0);
	const lines = [
		`Logbook of ${idText(book.feature)}: ${sessionsText(sessions.length)}, ${dollars(cost)}`
	];
	if (!book.recorded) {
		lines.push(
			"Builds before the Logbook did not record Nightjar's decisions, so this shows the Feature's Sessions only."
		);
	}
	for (const item of book.items) {
		if (item.kind === 'session') {
			lines.push(...sessionLines(item.session, copyOf(book.feature, item.session.id)));
		} else if (item.kind === 'review') lines.push(...reviewLines(item.review));
		else lines.push(...decisionLines(item.entry, signals, book.ends));
	}
	return lines;
}

// One Session as lines: what the ledger says of each run of it, then its Transcript, with the tool results only in full.
export function sessionPrint(
	view: SessionView,
	full: boolean,
	copy: string | null = null
): string[] {
	const lines = [`Session ${view.id}`];
	if (view.runs.length === 0) lines.push('No outcome or cost was recorded for this Session.');
	for (const ran of view.runs) {
		// a Review's Session is one axis of it
		const kind =
			ran.axis === undefined
				? KIND_TEXT[ran.kind]
				: `${KIND_TEXT[ran.kind]}, ${AXIS_NAMES[ran.axis]} axis`;
		const ticket = ran.ticket === null ? 'the whole Feature' : `Ticket ${idText(ran.ticket)}`;
		const end = endFacts(ran);
		// a Retro or a Survey works on no Feature, so its line names none
		const line = onNoFeature(ran.kind)
			? [kind, ...end].join(', ')
			: `Feature ${idText(ran.feature)}: ${[kind, ticket, ...end].join(', ')}`;
		lines.push(`${stamp(ran.at)}  ${line}`, ...refusedLines(ran, '    '));
	}
	lines.push(...copyLines(copy), '');
	const shown = transcriptLines(view.lines, full);
	if (shown.length === 0) lines.push('The Transcript has nothing to show.');
	lines.push(...shown);
	return lines;
}

// Transcript lines as printed, with the tool results only in full; a result the tool reported as an error says Failed.
export function transcriptLines(all: readonly SessionLine[], full: boolean): string[] {
	return all
		.filter((l) => full || l.kind !== 'result')
		.flatMap((l) => {
			// a Helper's Moves sit one step in from the Session's own
			const by = l.helper === undefined ? '' : '    ';
			return l.kind === 'text'
				? [`${by}${l.text}`]
				: l.kind === 'tool'
					? [`${by}  ${l.text}${l.refused === true ? ' (refused)' : ''}`]
					: l.failed === true
						? [`${by}  Failed:`, ...(l.text === '' ? [] : [indent(l.text, `${by}    `)])]
						: [`${by}  Result:`, indent(l.text, `${by}    `)];
		});
}

// The Transcript's lines that are whole: a last line still being written does not parse yet and is left for the next read.
function wholeLines(text: string): string[] {
	const parts = text.split('\n');
	const last = parts[parts.length - 1] ?? '';
	try {
		JSON.parse(last);
	} catch {
		parts.pop();
	}
	return parts;
}

function readText(path: string): string {
	try {
		return readFileSync(path, 'utf8');
	} catch {
		return '';
	}
}

const STOPPED_SESSION =
	'The run stopped: Nightjar is no longer running this Session, so it will not end.';

// Prints the Session so far, then each line its Transcript gains, until this run of it ends or the run's process is gone. Whether it is going is `followSession`'s (src/session-follow.ts); this only prints.
async function followSessionLines(
	root: string,
	id: string,
	full: boolean,
	host: LogbookHost
): Promise<number> {
	const alive = host.alive ?? pidAlive;
	const poll = host.followPoll ?? (() => new Promise<void>((r) => setTimeout(r, 1000)));
	const noTranscript = () => {
		console.error(`nightjar: no Transcript for Session ${id} in .factory/logs/.`);
		return 1;
	};
	let followed = followSession(root, id, null, alive);
	if (followed === null) return noTranscript();
	const { session } = followed;
	console.log(
		sessionPrint(session, full, copyCommandForSession(root, session, host.env)).join('\n')
	);
	if (followed.state !== 'going') {
		// a Session the ledger has a line for ended; else its run is not running it
		if (session.runs.length > 0) return 0;
		console.log(STOPPED_SESSION);
		return 1;
	}
	for (;;) {
		await poll();
		followed = followSession(root, id, followed.cursor, alive);
		if (followed === null) return noTranscript();
		const lines = transcriptLines(followed.lines, full);
		if (lines.length > 0) console.log(lines.join('\n'));
		if (followed.state === 'ended') return 0;
		if (followed.state === 'stopped') {
			console.log(STOPPED_SESSION);
			return 1;
		}
	}
}

// A key for each item of a Logbook that holds across reads, so a read that finds the Logbook longer tells the new items from the printed ones. Two alike items are told apart by their order.
function itemKeys(items: readonly LogbookItem[]): string[] {
	const seen = new Map<string, number>();
	return items.map((item) => {
		const base =
			item.kind === 'session'
				? `session:${item.session.id}:${item.session.at}:${item.session.kind}`
				: item.kind === 'review'
					? // a pass that gains an axis's Session or verdict is new, and printed again whole
						`review:${JSON.stringify(item.review.axes.map((a) => [a.axis, a.sessions.map((x) => x.id), a.entry, a.skipped]))}`
					: `decision:${JSON.stringify(item.entry)}`;
		const n = seen.get(base) ?? 0;
		seen.set(base, n + 1);
		return `${base}#${String(n)}`;
	});
}

// Prints the Feature's Logbook, then each decision it gains and the lines of the Session its build is running, from Session to Session, until the build ends or the run's process is gone.
async function followFeature(
	root: string,
	feature: string,
	signals: SignalNames,
	host: LogbookHost
): Promise<number> {
	const alive = host.alive ?? pidAlive;
	const poll = host.followPoll ?? (() => new Promise<void>((r) => setTimeout(r, 1000)));
	const copyOf: CopyOf = (f, id) => copyCommandForFeature(root, f, id, host.env);
	const logPath = (id: string) => join(logsPath(root), `${id}.jsonl`);
	const buildOf = (status: Status | null) =>
		status === null ? undefined : buildsOf(status).find((b) => b.feature === feature);

	// the status first, so what a build wrote before it ended is read after it, and none of it is missed
	const first = readStatus(statusPath(root));
	const book = readLogbook(root, feature);
	const building = buildOf(first) !== undefined;
	if (book.items.length === 0 && !building) {
		console.error(
			`nightjar: nothing recorded for Feature ${idText(feature)} in .factory/; nothing was built for it on this machine.`
		);
		return 1;
	}
	console.log(logbookLines(book, signals, copyOf).join('\n'));
	if (!building) {
		console.log(`${idText(feature)} is not building now.`);
		return 0;
	}

	const printed = new Set(itemKeys(book.items));
	// how many whole lines of each Session's Transcript are printed or left behind: a Session the ledger has a line for starts after what it holds now, so a fix round that resumes it shows only its own lines
	const offsets = new Map<string, number>();
	for (const session of sessionsOfItems(book.items)) {
		if (!offsets.has(session.id)) {
			offsets.set(session.id, wholeLines(readText(logPath(session.id))).length);
		}
	}
	// the Session the last read found running, and the one whose lines were printed last
	let running: string | null = null;
	let shown: string | null = null;

	// One read: the lines the Sessions gained, then the decisions and Sessions the Logbook gained. Null while the build goes on, else the exit code.
	const read = (): number | null => {
		const status = readStatus(statusPath(root));
		const build = buildOf(status);
		const now = readLogbook(root, feature);
		const keys = itemKeys(now.items);
		const fresh = now.items.filter((_, i) => !printed.has(keys[i] ?? ''));
		const current = build?.session ?? null;
		// the Session that just ended, the one running, and any that began and ended between two reads
		const ids = new Set<string>();
		if (running !== null) ids.add(running);
		if (current !== null) ids.add(current);
		for (const session of sessionsOfItems(fresh)) ids.add(session.id);
		for (const id of ids) {
			const all = wholeLines(readText(logPath(id)));
			const lines = transcriptLines(renderSession(all.slice(offsets.get(id) ?? 0), 'full'), false);
			offsets.set(id, all.length);
			if (shown !== id && (lines.length > 0 || id === current)) {
				console.log(`Session ${id}:`);
				shown = id;
			}
			if (lines.length > 0) console.log(lines.join('\n'));
		}
		running = current;
		const decided = fresh.flatMap((item) =>
			item.kind === 'session'
				? sessionLines(item.session, copyOf(feature, item.session.id))
				: item.kind === 'review'
					? reviewLines(item.review)
					: decisionLines(item.entry, signals, now.ends)
		);
		if (decided.length > 0) console.log(decided.join('\n'));
		for (const key of keys) printed.add(key);
		if (build === undefined) {
			console.log(`The build of ${idText(feature)} ended.`);
			return 0;
		}
		if (status === null || !alive(status.pid)) {
			console.log('The run stopped: Nightjar is no longer running, so this build will not go on.');
			return 1;
		}
		return null;
	};

	for (;;) {
		const code = read();
		if (code !== null) return code;
		await poll();
	}
}

export async function runLogbookCommand(
	argv: readonly string[],
	host: LogbookHost
): Promise<number> {
	const args = parseLogbookArgs(argv);
	if (typeof args === 'string') {
		console.error(`nightjar: ${args}\n\n${LOGBOOK_USAGE}`);
		return 2;
	}
	const top = await run('git', ['rev-parse', '--show-toplevel'], host.cwd, host.env);
	if (!top.ok) {
		console.error('nightjar: not inside a git checkout; run logbook in the repo.');
		return 2;
	}
	const root = top.out.trim();
	if (args.kind === 'session') {
		if (args.follow) return followSessionLines(root, args.session, args.full, host);
		const view = readSession(root, args.session);
		if (view === null) {
			console.error(`nightjar: no Transcript for Session ${args.session} in .factory/logs/.`);
			return 1;
		}
		const copy = copyCommandForSession(root, view, host.env);
		console.log(sessionPrint(view, args.full, copy).join('\n'));
		return 0;
	}
	if (args.follow) return followFeature(root, args.feature, linksFor(root, null).signals, host);
	const book = readLogbook(root, args.feature);
	if (book.items.length === 0) {
		console.error(
			`nightjar: nothing recorded for Feature ${idText(args.feature)} in .factory/; nothing was built for it on this machine.`
		);
		return 1;
	}
	const copyOf: CopyOf = (f, id) => copyCommandForFeature(root, f, id, host.env);
	console.log(logbookLines(book, linksFor(root, null).signals, copyOf).join('\n'));
	return 0;
}
