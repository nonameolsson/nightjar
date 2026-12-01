// `nightjar logbook`: a Feature's Logbook, or one Session, printed from .factory/ alone. It makes no call to a Tracker, a Code host or the Coding agent, so it needs no login.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { logsPath } from './coding-agent.js';
import { run, type Env } from './git.js';
import { ledgerPath, readEntries } from './ledger.js';
import { renderSession, type SessionLine } from './session-render.js';
import { readStatus, statusPath } from './status.js';
import {
	readLogbook,
	readSession,
	type LoggedSession,
	type LogbookView,
	type SessionView
} from './logbook-reader.js';
import { decisionText } from './logbook-text.js';
import type { LogbookEntry } from './logbook.js';
import type { SignalNames } from './signals.js';
import { linksFor } from './ui-links.js';
import { dollars, elapsed, idText, KIND_TEXT } from './view-text.js';

export const LOGBOOK_USAGE = `usage: nightjar logbook FEATURE
       nightjar logbook --session ID [--full] [--follow]

  FEATURE       print that Feature's Logbook: each Session and each decision of Nightjar's, in order, with every Session's transcript path
  --session ID  print one Session: the Coding agent's text and a line per tool call
  --full        with --session: add each tool call's result
  --follow      with --session: keep printing the lines a running Session gains, and exit when it ends or the run stops`;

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
		return (fault as NodeJS.ErrnoException).code === 'EPERM';
	}
}

type LogbookArgs =
	| { readonly kind: 'feature'; readonly feature: string }
	| {
			readonly kind: 'session';
			readonly session: string;
			readonly full: boolean;
			readonly follow: boolean;
	  };

// A Feature id as `nightjar FEATURE` takes it: 42, #42 or PROJ-123.
const FEATURE_ID = /^#?[A-Za-z0-9][\w.-]*$/;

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
	if (follow) return '--follow goes with --session only';
	if (feature === undefined) return 'say which Feature, or --session ID';
	return { kind: 'feature', feature };
}

const two = (n: number) => String(n).padStart(2, '0');

// A time as the machine's clock shows it, to the second; a time that does not parse as it is.
function stamp(iso: string): string {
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

function sessionLines(s: LoggedSession): string[] {
	const kind = KIND_TEXT[s.kind] ?? s.kind;
	const ticket = s.ticket === null ? 'the whole Feature' : `Ticket ${idText(s.ticket)}`;
	const took = s.durationMs === undefined ? [] : [elapsed(s.durationMs)];
	return [
		`${stamp(s.at)}  Session ${s.id}: ${[kind, ticket, s.outcome, dollars(s.costUsd), ...took].join(', ')}`,
		`    transcript: ${s.transcript}`
	];
}

function decisionLines(entry: LogbookEntry, signals: SignalNames): string[] {
	const said = decisionText(entry, signals);
	const ticket = entry.ticket === undefined ? '' : `Ticket ${idText(entry.ticket)}: `;
	const lines = [`${stamp(entry.at)}  ${ticket}${said.line}`];
	if (said.more !== undefined) {
		lines.push(`    ${said.more.label}:`, indent(said.more.text, '      '));
	}
	return lines;
}

// The Logbook as lines, oldest first.
export function logbookLines(book: LogbookView, signals: SignalNames): string[] {
	const sessions = book.items.flatMap((i) => (i.kind === 'session' ? [i.session] : []));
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
		if (item.kind === 'session') lines.push(...sessionLines(item.session));
		else lines.push(...decisionLines(item.entry, signals));
	}
	return lines;
}

// One Session as lines: what the ledger says of each run of it, then its transcript, with the tool results only in full.
export function sessionPrint(view: SessionView, full: boolean): string[] {
	const lines = [`Session ${view.id}`];
	if (view.runs.length === 0) lines.push('The ledger has no line for this Session.');
	for (const ran of view.runs) {
		const kind = KIND_TEXT[ran.kind] ?? ran.kind;
		const ticket = ran.ticket === null ? 'the whole Feature' : `Ticket ${idText(ran.ticket)}`;
		const took = ran.durationMs === undefined ? [] : [elapsed(ran.durationMs)];
		const end = [ran.outcome, dollars(ran.costUsd), ...took];
		// a Retro works on no Feature, so its line names none
		const line =
			ran.kind === 'retro'
				? [kind, ...end].join(', ')
				: `Feature ${idText(ran.feature)}: ${[kind, ticket, ...end].join(', ')}`;
		lines.push(`${stamp(ran.at)}  ${line}`);
	}
	lines.push('');
	const shown = transcriptLines(view.lines, full);
	if (shown.length === 0) lines.push('The transcript has nothing to show.');
	lines.push(...shown);
	return lines;
}

// Transcript lines as printed, with the tool results only in full.
function transcriptLines(all: readonly SessionLine[], full: boolean): string[] {
	return all
		.filter((l) => full || l.kind !== 'result')
		.flatMap((l) =>
			l.kind === 'text'
				? [l.text]
				: l.kind === 'tool'
					? [`  ${l.text}`]
					: ['  Result:', indent(l.text, '    ')]
		);
}

// The transcript's lines that are whole: a last line still being written does not parse yet and is left for the next read.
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

// Prints the Session so far, then each line its transcript gains, until the ledger has its line or the run's process is gone.
async function followSession(
	root: string,
	id: string,
	full: boolean,
	host: LogbookHost
): Promise<number> {
	const path = join(logsPath(root), `${id}.jsonl`);
	const alive = host.alive ?? pidAlive;
	const poll = host.followPoll ?? (() => new Promise<void>((r) => setTimeout(r, 1000)));
	const first = readSession(root, id);
	if (first === null) {
		console.error(`nightjar: no transcript for Session ${id} in .factory/logs/.`);
		return 1;
	}
	let seen = wholeLines(readText(path));
	console.log(sessionPrint({ ...first, lines: renderSession(seen, 'full') }, full).join('\n'));
	if (first.runs.length > 0) return 0;
	for (;;) {
		await poll();
		// the ledger first, so a line written after the last read of the transcript is not missed
		const ended = readEntries(ledgerPath(root)).some((e) => e.session === id);
		const now = wholeLines(readText(path));
		const fresh = transcriptLines(renderSession(now.slice(seen.length), 'full'), full);
		seen = now;
		if (fresh.length > 0) console.log(fresh.join('\n'));
		if (ended) return 0;
		const status = readStatus(statusPath(root));
		if (status === null || !alive(status.pid)) {
			console.log('The run stopped: Nightjar is no longer running, so this Session will not end.');
			return 1;
		}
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
		const view = readSession(root, args.session);
		if (view === null) {
			console.error(`nightjar: no transcript for Session ${args.session} in .factory/logs/.`);
			return 1;
		}
		if (args.follow) return followSession(root, args.session, args.full, host);
		console.log(sessionPrint(view, args.full).join('\n'));
		return 0;
	}
	const book = readLogbook(root, args.feature);
	if (book.items.length === 0) {
		console.error(
			`nightjar: nothing recorded for Feature ${idText(args.feature)} in .factory/; nothing was built for it on this machine.`
		);
		return 1;
	}
	console.log(logbookLines(book, linksFor(root, null).signals).join('\n'));
	return 0;
}
