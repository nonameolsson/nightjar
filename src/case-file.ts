// The Case file (GLOSSARY.md): everything Nightjar knows about one Feature, as one Markdown document to paste into a conversation. `gatherCaseFile` reads it into a plain value: from this machine (.factory/ and git, which it only reads and never fetches) and, unless it is told to stay offline, from the Tracker and the Code host (src/case-file-remote.ts). `renderCaseFile` turns that value into Markdown in one pure function, in fixed sections, each with its share of the size, cleaned of secrets and the home folder. `nightjar diagnose` (src/diagnose-command.ts) prints it.
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { readBuilds, type Build } from './builds.js';
import {
	NIGHTJAR_COMMENTS,
	readRemote,
	type CodeHostFacts,
	type CommentFacts,
	type Read,
	type Remote,
	type RemoteFacts,
	type TicketFacts,
	type TrackerFacts
} from './case-file-remote.js';
import { run, type Env } from './git.js';
import { ledgerPath, readEntries } from './ledger.js';
import { logbookLines, stamp, transcriptLines } from './logbook-command.js';
import {
	readLogbook,
	readSession,
	sessionsOfItems,
	type LoggedSession,
	type LogbookView
} from './logbook-reader.js';
import { decisionText } from './logbook-text.js';
import { fileLogbook, type LogbookEntry } from './logbook.js';
import { isFailure } from './retro.js';
import type { SessionLine } from './session-render.js';
import type { SignalNames } from './signals.js';
import type { Entry } from './spend.js';
import { pidAlive, readFactory } from './status-reader.js';
import { buildsOf, readStatus, statusPath, type Building } from './status.js';
import { readStatusNote, type NoteState } from './status-note.js';
import { reasonOf, strandedOf, unendedBuildOf, type UnendedBuild } from './stranded.js';
import type { Comment, ItemId } from './tracker.js';
import { BUILD_STATE_WORDS, KIND_WORDS } from './ui-fleet.js';
import { linksFor } from './ui-links.js';
import { packageVersion } from './version.js';
import {
	dollars,
	elapsed,
	idText,
	KIND_TEXT,
	ordinal,
	pauseOf,
	runState,
	type RunState
} from './view-text.js';
import {
	builtOn,
	defaultBranch,
	folderFor,
	TRAILER_PREFIX,
	trailersOf,
	worktreesFor
} from './worktree.js';

// The sections, as level-2 headings in this order: a contract the diagnose skill reads by, and docs/articles/troubleshooting.md names.
export const CASE_FILE_SECTIONS = [
	'Where it stands',
	'Logbook',
	'Last gate report',
	'Refused calls',
	'Failed Sessions',
	'Faults',
	'Cost',
	'Worktree',
	'Branch',
	'Tracker',
	'Pull request',
	'Versions'
] as const;
export type CaseFileSection = (typeof CASE_FILE_SECTIONS)[number];

const KB = 1024;

// Each section's share of the Case file, in bytes: about 60 KB in all, so it fits a conversation. A section past its share is cut, and says so.
export const SECTION_BYTES: Readonly<Record<CaseFileSection, number>> = {
	'Where it stands': 2 * KB,
	Logbook: 10 * KB,
	'Last gate report': 10 * KB,
	'Refused calls': 2 * KB,
	'Failed Sessions': 10 * KB,
	Faults: 4 * KB,
	Cost: 3 * KB,
	Worktree: 3 * KB,
	Branch: 1 * KB,
	Tracker: 10 * KB,
	'Pull request': 4 * KB,
	Versions: KB / 2
};

// The most failed or handed-back Sessions whose Transcript's end the Case file holds, the latest.
export const FAILED_SESSIONS = 3;

// The most faults the Case file holds, the latest.
const FAULTS = 5;

// Where the Feature stands, from the judgments that exist: the Fleet's Builds, the last run its Logbook records, and status.json's run and Slots.
export interface Stands {
	// the Feature's latest Build as the Fleet judges it (src/builds.ts); null when none began on this machine
	readonly build: Build | null;
	// the run on this machine, as the page names it
	readonly run: RunState;
	// the pause the run is under, if any
	readonly pause: { readonly why: string; readonly until: string | null } | null;
	// the Slot that holds the Feature now, if one does
	readonly slot: Building | null;
	// the last run the Logbook records that put working on the Feature (`lastRunOf`): when it started and ended, null when it never did
	readonly lastRun: { readonly startedAt: string; readonly endedAt: string | null } | null;
	// whether a live process holds that run
	readonly held: boolean;
	// the last thing that run recorded of where it was (`reasonOf`); null with no such run
	readonly reason: string | null;
	// the Stranded Feature judgment (`strandedOf`), which reads the Tracker's view as well: `unread` when the Tracker was not read, or the part of it the judgment needs failed
	readonly stranded:
		| { readonly kind: 'yes'; readonly reason: string }
		| { readonly kind: 'no' }
		| { readonly kind: 'unread' };
}

// One failed or handed-back Session: its ledger line and its Transcript as the views render it in full; null when its Transcript is not on this machine.
export interface FailedSession {
	readonly entry: Entry;
	readonly lines: readonly SessionLine[] | null;
}

// The Feature's worktree as git shows it, read and never changed.
export interface WorktreeFacts {
	// the Feature's branch, as its latest Build named it; null when no Build here named one
	readonly branch: string | null;
	// the folder Nightjar builds the branch in, under ~/.nightjar/worktrees/
	readonly path: string | null;
	readonly exists: boolean;
	// whether the remote branch is known here, as last fetched
	readonly pushed: boolean;
	// its head commit, as `abc1234 subject`
	readonly head: string | null;
	// the ref the unpushed commits are counted against: the remote branch as last fetched, else the remote base
	readonly against: string | null;
	// the head's commits `against` lacks, newest first; null when they could not be read
	readonly unpushed: readonly string[] | null;
	// the branch's -attempt-* side branches, each as `name abc1234 subject`
	readonly attempts: readonly string[];
	// `git status --porcelain`; null when it could not be read
	readonly uncommitted: readonly string[] | null;
}

// The branch held against its base as last fetched.
export interface BranchFacts {
	// the remote base, such as origin/main; null when no Build named one and origin names no HEAD
	readonly base: string | null;
	// what was compared with it: the worktree's head, the local branch or the remote branch
	readonly tip: string | null;
	// their merge-base, as `abc1234 subject`
	readonly mergeBase: string | null;
	// commits the base gained since the merge-base
	readonly moved: number | null;
	// commits the branch holds that the base does not
	readonly ahead: number | null;
	// the Tickets those commits built, by their `Factory-Ticket` trailers; null when they could not be read
	readonly built: readonly string[] | null;
}

// Everything a Case file holds, as one plain value: what this machine says of the Feature.
export interface CaseFile {
	readonly feature: ItemId;
	// when it was gathered, as an ISO date
	readonly madeAt: string;
	// the home folder, which the Case file writes as ~; null when none is known
	readonly home: string | null;
	readonly stands: Stands;
	readonly logbook: LogbookView;
	readonly signals: SignalNames;
	// the last gate report a fix round or Quick round was handed; null when none was
	readonly gateReport: Extract<LogbookEntry, { kind: 'checkRed' | 'quickRed' }> | null;
	// the latest failed or handed-back Sessions, latest first, at most FAILED_SESSIONS
	readonly failed: readonly FailedSession[];
	// every fault that stopped a build, oldest first
	readonly faults: readonly Extract<LogbookEntry, { kind: 'fault' }>[];
	readonly worktree: WorktreeFacts;
	readonly branch: BranchFacts;
	// what the Tracker and the Code host say; each part read apart, so one that failed says so in its place
	readonly remote: RemoteFacts;
	readonly versions: { readonly nightjar: string; readonly node: string };
}

export interface CaseFileReads {
	// the repo root
	readonly root: string;
	readonly feature: ItemId;
	readonly env: Env;
	// who answers the Tracker and Code host reads; offline, calling nothing, unless a caller passes one
	readonly remote?: Remote;
	// whether a pid is alive; the machine's own answer unless a spec passes one
	readonly alive?: (pid: number) => boolean;
	readonly now?: () => Date;
}

// The output of a git command that reads, trimmed at its end; null when it failed.
async function gitOut(cwd: string, args: readonly string[], env: Env): Promise<string | null> {
	const got = await run('git', args, cwd, env);
	return got.ok ? got.out.trimEnd() : null;
}

const linesOf = (text: string | null): string[] | null =>
	text === null ? null : text.split('\n').filter((l) => l.trim() !== '');

const countOf = (text: string | null): number | null => {
	const n = Number((text ?? '').trim());
	return text === null || Number.isNaN(n) ? null : n;
};

const remoteRef = (branch: string) => `refs/remotes/origin/${branch}`;

// The worktree and the branch, read with git and nothing written: no fetch, so the remote is as git last fetched it.
async function readGit(
	root: string,
	home: string,
	branch: string | null,
	base: string | null,
	env: Env
): Promise<{ worktree: WorktreeFacts; branch: BranchFacts }> {
	const baseRef = base === null ? null : remoteRef(base);
	const baseName = base === null ? null : `origin/${base}`;
	if (branch === null) {
		return {
			worktree: {
				branch: null,
				path: null,
				exists: false,
				pushed: false,
				head: null,
				against: null,
				unpushed: null,
				attempts: [],
				uncommitted: null
			},
			branch: { base: baseName, tip: null, mergeBase: null, moved: null, ahead: null, built: null }
		};
	}
	const path = folderFor(worktreesFor(home, root), branch);
	const exists = existsSync(path);
	const hasRef = async (ref: string) =>
		(await gitOut(root, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], env)) !== null;
	const pushed = await hasRef(remoteRef(branch));
	const attempts =
		linesOf(
			await gitOut(
				root,
				[
					'for-each-ref',
					'--format=%(refname:short) %(objectname:short) %(subject)',
					`refs/heads/${branch}-attempt-*`
				],
				env
			)
		) ?? [];
	const against = pushed ? remoteRef(branch) : baseRef;
	const shown = (ref: string | null) =>
		ref === null ? null : ref.replace(/^refs\/remotes\//, '').replace(/^refs\/heads\//, '');
	let worktree: WorktreeFacts = {
		branch,
		path,
		exists,
		pushed,
		head: null,
		against: shown(against),
		unpushed: null,
		attempts,
		uncommitted: null
	};
	// the tip the base is held against, and where git reads it: the worktree's head, else the branch the repo holds
	let tip: { ref: string; cwd: string; name: string } | null = null;
	if (exists) {
		const unpushed =
			against === null
				? null
				: linesOf(await gitOut(path, ['log', '--format=%h %s', `${against}..HEAD`], env));
		worktree = {
			...worktree,
			head: await gitOut(path, ['log', '-1', '--format=%h %s'], env),
			unpushed,
			uncommitted: linesOf(await gitOut(path, ['status', '--porcelain'], env))
		};
		tip = { ref: 'HEAD', cwd: path, name: "the worktree's head" };
	} else if (await hasRef(`refs/heads/${branch}`)) {
		tip = { ref: `refs/heads/${branch}`, cwd: root, name: branch };
	} else if (pushed) {
		tip = { ref: remoteRef(branch), cwd: root, name: `origin/${branch}` };
	}
	if (tip === null || baseRef === null || !(await hasRef(baseRef))) {
		return {
			worktree,
			branch: {
				base: baseName,
				tip: tip?.name ?? null,
				mergeBase: null,
				moved: null,
				ahead: null,
				built: null
			}
		};
	}
	// each commit's whole message, apart, so the `Factory-Ticket` trailers say which Tickets the branch built
	const messages = await gitOut(tip.cwd, ['log', '--format=%B%x1e', `${baseRef}..${tip.ref}`], env);
	const mergeBase = await gitOut(tip.cwd, ['merge-base', tip.ref, baseRef], env);
	const facts: BranchFacts = {
		base: baseName,
		tip: tip.name,
		mergeBase:
			mergeBase === null
				? null
				: await gitOut(tip.cwd, ['log', '-1', '--format=%h %s', mergeBase], env),
		moved:
			mergeBase === null
				? null
				: countOf(await gitOut(tip.cwd, ['rev-list', '--count', `${mergeBase}..${baseRef}`], env)),
		ahead: countOf(await gitOut(tip.cwd, ['rev-list', '--count', `${baseRef}..${tip.ref}`], env)),
		built:
			messages === null
				? null
				: [...builtOn(messages.split('\x1e').map((message) => ({ message })))]
	};
	return { worktree, branch: facts };
}

// The latest failed or handed-back Sessions of the Feature (`isFailure`, the Retro's judgment), one per Session id, latest first.
function failedSessions(root: string, feature: ItemId): FailedSession[] {
	const failed = readEntries(ledgerPath(root)).filter((e) => e.feature === feature && isFailure(e));
	const seen = new Set<string>();
	const latest: Entry[] = [];
	for (const e of [...failed].reverse()) {
		if (seen.has(e.session)) continue;
		seen.add(e.session);
		latest.push(e);
		if (latest.length === FAILED_SESSIONS) break;
	}
	return latest.map((entry) => ({ entry, lines: readSession(root, entry.session)?.lines ?? null }));
}

// The Feature's Case file from this machine and, when `remote` has Adapters, from the Tracker and the Code host; null when nothing was recorded for it here and no Slot holds it.
export async function gatherCaseFile(o: CaseFileReads): Promise<CaseFile | null> {
	const { root, feature, env } = o;
	const alive = o.alive ?? pidAlive;
	const status = readStatus(statusPath(root));
	const slot = status === null ? undefined : buildsOf(status).find((b) => b.feature === feature);
	const logbook = readLogbook(root, feature);
	if (logbook.items.length === 0 && slot === undefined) return null;
	const signals = linksFor(root, null).signals;
	const view = readFactory(root, { alive });
	const build = readBuilds(root, view, { signals }).findLast((b) => b.feature === feature) ?? null;
	const entries = fileLogbook(root).read(feature) ?? [];
	const last = lastRunOf(entries);
	const pid = last?.pid ?? status?.pid ?? null;
	const unended = unendedBuildOf(entries);
	const home = env.HOME ?? homedir();
	const started = entries.findLast((e) => e.kind === 'buildStarted');
	const branchName =
		started?.kind === 'buildStarted' ? started.branch : ledgerBranchOf(root, feature);
	const base =
		(started?.kind === 'buildStarted' ? started.base : undefined) ??
		(await defaultBranch(root, env));
	const git = await readGit(root, home, branchName, base, env);
	const remote = await readRemote(o.remote ?? { kind: 'offline' }, {
		feature,
		branch: git.worktree.branch,
		builtHere: git.branch.built
	});
	const gate = entries.findLast((e) => e.kind === 'checkRed' || e.kind === 'quickRed');
	const madeAt = (o.now ?? (() => new Date()))().toISOString();
	return {
		feature,
		madeAt,
		home,
		stands: {
			build,
			run: runState(view),
			pause: pauseOf(view),
			slot: slot ?? null,
			lastRun: last === null ? null : { startedAt: last.startedAt, endedAt: last.endedAt },
			held: pid !== null && alive(pid),
			reason: last === null ? null : reasonOf(last.entries),
			stranded: strandedVerdict({
				unended,
				pid: unended?.pid ?? status?.pid ?? null,
				alive,
				pushed: git.worktree.pushed,
				tracker: remote.tracker,
				at: madeAt
			})
		},
		logbook,
		signals,
		gateReport: gate?.kind === 'checkRed' || gate?.kind === 'quickRed' ? gate : null,
		failed: failedSessions(root, feature),
		faults: entries.filter((e) => e.kind === 'fault'),
		worktree: git.worktree,
		branch: git.branch,
		remote,
		versions: { nightjar: packageVersion(), node: process.version }
	};
}

// The Feature's own working Signal on, and what lets it go: off, a write owed, or a later run taking it in. A Ticket's is logged with its id.
const tookIt = (e: LogbookEntry) =>
	e.kind === 'signal' && e.signal === 'working' && e.on && e.ticket === undefined;
const letsGo = (e: LogbookEntry) =>
	(e.kind === 'signal' && e.signal === 'working' && !e.on && e.ticket === undefined) ||
	e.kind === 'owed' ||
	e.kind === 'stranded';

// The last run on this machine that put working on the Feature, from that Signal to the entry that let it go, for `Where it stands`; null when none did.
function lastRunOf(entries: readonly LogbookEntry[]) {
	const start = entries.findLastIndex(tookIt);
	const took = entries[start];
	if (took?.kind !== 'signal') return null;
	// the run's own entries begin after the run before it let go, so its buildStarted, logged before working, is among them
	const from = entries.slice(0, start).findLastIndex(letsGo) + 1;
	const after = entries.slice(start + 1).findIndex(letsGo);
	const end = after < 0 ? null : (entries[start + 1 + after] ?? null);
	return {
		startedAt: took.at,
		endedAt: end?.at ?? null,
		entries: entries.slice(from, end === null ? undefined : start + 2 + after),
		pid: took.pid ?? null
	};
}

// The Stranded Feature judgment (`strandedOf`) with the Tracker's view the reads gave; `unread` when that view is missing a part the judgment needs.
function strandedVerdict(o: {
	readonly unended: UnendedBuild | null;
	readonly pid: number | null;
	readonly alive: (pid: number) => boolean;
	readonly pushed: boolean;
	readonly tracker: Read<TrackerFacts>;
	readonly at: string;
}): Stands['stranded'] {
	const { unended, pid, alive, tracker } = o;
	if (unended === null) return { kind: 'no' };
	if (pid !== null && alive(pid)) return { kind: 'no' };
	if (tracker.kind !== 'read' || tracker.value.standing.kind !== 'read') return { kind: 'unread' };
	const { signals } = tracker.value.standing.value;
	let note: NoteState | null = null;
	// a Feature that shows working needs no note to be judged; any other is judged by its Status note's headline
	if (!signals.includes('working')) {
		const comments = tracker.value.comments;
		if (comments.kind !== 'read') return { kind: 'unread' };
		if (comments.value.writesNote && comments.value.note !== null) {
			note = readStatusNote(comments.value.note.body, o.at).current?.state ?? null;
		}
	}
	const found = strandedOf({
		lastBuild: { ...unended, pid, pushed: o.pushed },
		alive,
		tracker: { signals, note }
	});
	return found === null ? { kind: 'no' } : { kind: 'yes', reason: found.reason };
}

// The branch the Feature's latest ledger line names, for a Logbook that recorded no build's start.
function ledgerBranchOf(root: string, feature: ItemId): string | null {
	const line = readEntries(ledgerPath(root)).findLast(
		(e) => e.feature === feature && e.branch !== ''
	);
	return line?.branch ?? null;
}

// ---- cleaning ----

// A secret's shape and what replaces it.
const SECRETS: readonly (readonly [RegExp, string])[] = [
	// GitHub tokens: personal, OAuth, server, user-to-server and refresh
	[/\bgh[pousr]_[A-Za-z0-9]{20,}/g, '[redacted]'],
	[/\bgithub_pat_[A-Za-z0-9_]{20,}/g, '[redacted]'],
	// Anthropic keys
	[/\bsk-ant-[A-Za-z0-9_-]{8,}/g, '[redacted]'],
	// credentials in a URL, such as an Azure DevOps PAT: https://user:secret@host or https://secret@host
	[/\b(https?:\/\/)[^\s/@"'<>]+@/gi, '$1[redacted]@'],
	// an Authorization header's value, its scheme kept
	[/\b(Authorization\s*:\s*)(?:(Bearer|Basic|Token)\s+)?[^\s"',;]+/gi, '$1$2 [redacted]'],
	// a Bearer token anywhere
	[/\b(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi, '$1[redacted]']
];

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Text safe to paste: common token shapes become [redacted], and the home folder becomes ~.
export function cleanText(text: string, home: string | null): string {
	let out = text;
	for (const [shape, by] of SECRETS) out = out.replace(shape, by);
	// a header with no scheme leaves a double space where the scheme would be
	out = out.replace(/(Authorization\s*:\s*) \[redacted\]/gi, '$1[redacted]');
	const folder = home?.replace(/[\\/]+$/, '') ?? '';
	if (folder !== '') {
		out = out.replace(new RegExp(`${escapeRegExp(folder)}(?![\\w.-])`, 'g'), '~');
	}
	return out;
}

// ---- size ----

const bytesOf = (text: string) => Buffer.byteLength(text, 'utf8');

const kb = (n: number) => `${(n / KB).toFixed(1)} KB`;

// What capping a run of lines kept, and how much it cut.
export interface Capped {
	readonly lines: readonly string[];
	readonly cutLines: number;
	readonly cutBytes: number;
}

// A line cut to `max` bytes, from its start or its end.
function cutLine(line: string, max: number, keep: 'start' | 'end'): string {
	const chars = Array.from(line);
	const taken: string[] = [];
	let used = bytesOf('…');
	const order = keep === 'start' ? chars : [...chars].reverse();
	for (const c of order) {
		used += bytesOf(c);
		if (used > max) break;
		taken.push(c);
	}
	return keep === 'start' ? `${taken.join('')}…` : `…${taken.reverse().join('')}`;
}

// The lines that fit in `max` bytes, kept from the start or from the end; a first line too long alone is cut to fit.
export function capLines(lines: readonly string[], max: number, keep: 'start' | 'end'): Capped {
	const total = lines.reduce((sum, l) => sum + bytesOf(l) + 1, 0);
	if (total <= max) return { lines, cutLines: 0, cutBytes: 0 };
	const order = keep === 'start' ? lines : [...lines].reverse();
	const kept: string[] = [];
	let used = 0;
	let whole = 0;
	for (const line of order) {
		const size = bytesOf(line) + 1;
		if (used + size > max) {
			if (kept.length === 0 && max > 1) {
				const part = cutLine(line, max - 1, keep);
				kept.push(part);
				used += bytesOf(part) + 1;
			}
			break;
		}
		kept.push(line);
		used += size;
		whole += 1;
	}
	return {
		lines: keep === 'start' ? kept : kept.reverse(),
		cutLines: lines.length - whole,
		cutBytes: Math.max(0, total - used)
	};
}

// What shows a cut part whole: a command, or the place a part of the Tracker or Code host is read in full.
type Whole = string | { readonly where: string };

// The line that says what a cut left out and what shows it whole.
const cutNote = (capped: Capped, whole: Whole) =>
	`_Cut: ${kb(capped.cutBytes)} (${String(capped.cutLines)} ${capped.cutLines === 1 ? 'line' : 'lines'}) left out here; ${typeof whole === 'string' ? `\`${whole}\`` : whole.where} shows it whole._`;

// What a note and a fence take of a share, so the lines inside fit with them.
const FRAME_BYTES = 300;

// A fenced block whose fence no line of the text can close.
function fenced(lines: readonly string[], info = 'text'): string[] {
	const longest = Math.max(
		2,
		...lines.flatMap((l) => [...l.matchAll(/`+/g)].map((m) => m[0].length))
	);
	const fence = '`'.repeat(longest + 1);
	return [`${fence}${info}`, ...lines, fence];
}

// Lines in a fence within `max` bytes, with a note at the cut, which comes where the cut is.
function cappedBlock(
	lines: readonly string[],
	max: number,
	keep: 'start' | 'end',
	whole: Whole
): string[] {
	const capped = capLines(lines, Math.max(0, max - FRAME_BYTES), keep);
	const block = fenced(capped.lines);
	if (capped.cutBytes === 0) return block;
	return keep === 'start'
		? [...block, '', cutNote(capped, whole)]
		: [cutNote(capped, whole), '', ...block];
}

// A list within `max` bytes, kept from its start or its end, with a note at the cut.
function cappedList(
	lines: readonly string[],
	max: number,
	keep: 'start' | 'end',
	whole: Whole
): string[] {
	const capped = capLines(lines, Math.max(0, max - FRAME_BYTES), keep);
	if (capped.cutBytes === 0) return [...lines];
	return keep === 'start'
		? [...capped.lines, '', cutNote(capped, whole)]
		: [cutNote(capped, whole), '', ...capped.lines];
}

// Words of someone else's, as a block quote, so what they hold of Markdown (a heading, a fence) cannot break the Case file's own; within `max` bytes, kept from its start, with a note at the cut.
function quoted(text: string, max: number, whole: Whole): string[] {
	const capped = capLines(text.split('\n'), Math.max(0, max - FRAME_BYTES), 'start');
	const lines = capped.lines.map((l) => (l.trim() === '' ? '>' : `> ${l}`));
	return capped.cutBytes === 0 ? lines : [...lines, '', cutNote(capped, whole)];
}

// ---- rendering ----

// An inline code span no backtick of the text can close.
function code(text: string): string {
	const longest = Math.max(0, ...[...text.matchAll(/`+/g)].map((m) => m[0].length));
	const ticks = '`'.repeat(longest + 1);
	const pad = text.startsWith('`') || text.endsWith('`') ? ' ' : '';
	return `${ticks}${pad}${text}${pad}${ticks}`;
}

const ticketText = (ticket: string | null) =>
	ticket === null ? 'the whole Feature' : `Ticket ${idText(ticket)}`;

const RUN_WORDS: Readonly<Record<RunState, string>> = {
	off: 'not running: status.json says no run is on',
	stopped: 'stopped: the process status.json names is gone',
	idle: 'running, with nothing to build',
	watching: 'running',
	paused: 'paused'
};

function standsLines(c: CaseFile): string[] {
	const { build, run: state, pause, slot, lastRun, held, reason } = c.stands;
	const lines: string[] = [];
	// first, as either one outdates what this machine last saw
	const { tracker, codeHost } = c.remote;
	if (tracker.kind === 'read' && tracker.value.standing.kind === 'read')
		if (tracker.value.standing.value.closed) lines.push('- On the Tracker: the Feature is closed.');
	if (codeHost.kind === 'read' && codeHost.value.merged.kind === 'read')
		if (codeHost.value.merged.value.length > 0)
			lines.push('- On the Code host: a pull request of its branch merged (see Branch).');
	if (build === null) lines.push('- Build state: no Build of it began on this machine.');
	else {
		const why =
			build.state === 'building'
				? build.lastStep === null
					? ''
					: `; last step: ${build.lastStep}`
				: build.reason === null
					? ''
					: `: ${build.reason}`;
		const since = build.startedAt === null ? '' : `, started ${stamp(build.startedAt)}`;
		lines.push(
			`- Build state: **${BUILD_STATE_WORDS[build.state]}**${why} (${ordinal(build.nth)} Build, ${KIND_WORDS[build.kind]}${since})`
		);
	}
	if (lastRun === null) {
		lines.push('- Last run here: no run on this machine put working on it.');
	} else if (lastRun.endedAt !== null) {
		lines.push(
			`- Last run here: started ${stamp(lastRun.startedAt)}, let it go ${stamp(lastRun.endedAt)}.`
		);
	} else if (held) {
		lines.push(
			`- Last run here: started ${stamp(lastRun.startedAt)} and is still going; a live process holds it.`
		);
	} else {
		const never = `- Last run here: started ${stamp(lastRun.startedAt)} and never ended, and no live process holds it.`;
		const building = 'working on it, or no Signal and a Building or Paused Status note';
		lines.push(
			c.stands.stranded.kind === 'yes'
				? `${never} It is a Stranded Feature: the Tracker still shows it as building (${building}), so a run of nightjar takes it in again.`
				: c.stands.stranded.kind === 'no'
					? `${never} It is not a Stranded Feature: the Tracker shows it as a run left it (handed back, waiting for the Go, or a Status note a run's end wrote).`
					: `${never} It is a Stranded Feature if the Tracker still shows it as building (${building}); the Tracker was not read, so this Case file cannot say.`
		);
	}
	if (reason !== null) lines.push(`- Where it stopped: ${reason}.`);
	if (slot !== null) {
		const session = slot.session === null ? '' : `, Session ${slot.session}`;
		lines.push(
			`- In a Slot now: ${slot.step}, ${ticketText(slot.ticket)}${session}, since ${stamp(slot.startedAt)}.${slot.wait === undefined ? '' : ` ${slot.wait.words}.`}`
		);
	}
	const paused =
		pause === null
			? ''
			: `: ${pause.why}${pause.until === null ? '' : `, until ${stamp(pause.until)}`}`;
	lines.push(`- The run on this machine: ${RUN_WORDS[state]}${paused}.`);
	return lines;
}

function logbookSection(c: CaseFile, max: number, clean: (s: string) => string): string[] {
	const lines = clean(logbookLines(c.logbook, c.signals).join('\n')).split('\n');
	return cappedBlock(lines, max, 'end', `nightjar logbook ${c.feature}`);
}

function gateSection(c: CaseFile, max: number, clean: (s: string) => string): string[] {
	const gate = c.gateReport;
	if (gate === null) return ['No fix round or Quick round was handed a gate report.'];
	const said = decisionText(gate, c.signals);
	const where = [
		...(gate.ticket === undefined ? [] : [`Ticket ${idText(gate.ticket)}`]),
		...(gate.session === undefined ? [] : [`Session ${gate.session}`])
	];
	const head = [
		`${stamp(gate.at)}: ${said.line}${where.length === 0 ? '' : ` (${where.join(', ')})`}.`,
		''
	];
	const report = clean(gate.report).split('\n');
	return [
		...head,
		...cappedBlock(report, max - bytesOf(head.join('\n')), 'start', `nightjar logbook ${c.feature}`)
	];
}

function refusedSection(c: CaseFile, max: number): string[] {
	const lines = sessionsOfItems(c.logbook.items).flatMap((s) =>
		(s.refused ?? []).map(
			(call) =>
				`- ${code(call)}: Session ${s.id} (${KIND_TEXT[s.kind]}, ${ticketText(s.ticket)}, ${stamp(s.at)})`
		)
	);
	if (lines.length === 0) return ['No tool call was refused.'];
	return cappedList(lines, max, 'start', `nightjar logbook ${c.feature}`);
}

function failedSection(c: CaseFile, max: number, clean: (s: string) => string): string[] {
	if (c.failed.length === 0) return ['No Session failed or was handed back.'];
	const share = Math.floor(max / c.failed.length);
	return c.failed.flatMap(({ entry, lines }, i) => {
		const took = entry.durationMs === undefined ? [] : [elapsed(entry.durationMs)];
		const head = [
			...(i === 0 ? [] : ['']),
			`### Session ${entry.session}`,
			'',
			`${stamp(entry.at)}: ${[KIND_TEXT[entry.step], ticketText(entry.ticket), entry.outcome, dollars(entry.costUsd), ...took].join(', ')}`,
			''
		];
		if (lines === null) return [...head, 'Its Transcript is not on this machine.'];
		const shown = clean(transcriptLines(lines, true).join('\n')).split('\n');
		const command = `nightjar logbook --session ${entry.session} --full`;
		return [...head, ...cappedBlock(shown, share - bytesOf(head.join('\n')), 'end', command)];
	});
}

function faultsSection(c: CaseFile, max: number, clean: (s: string) => string): string[] {
	if (c.faults.length === 0) return ['No fault stopped a build.'];
	const shown = c.faults.slice(-FAULTS).reverse();
	const share = Math.floor(max / shown.length);
	const command = `nightjar logbook ${c.feature}`;
	const lines = shown.flatMap((fault, i) => {
		const where = [
			`- Where: ${fault.place}`,
			...(fault.ticket === undefined ? [] : [`- Ticket: ${idText(fault.ticket)}`]),
			...(fault.session === undefined ? [] : [`- Session: ${fault.session}`]),
			`- Passing: ${fault.passing ? 'yes, it looks like one that goes away by itself' : 'no'}`
		];
		const head = [
			...(i === 0 ? [] : ['']),
			`### ${stamp(fault.at)}: ${clean(decisionText(fault, c.signals).line)}`,
			'',
			...where.map(clean),
			''
		];
		const stack =
			fault.stack === undefined
				? ['No stack trace was recorded.']
				: cappedBlock(
						clean(fault.stack).split('\n'),
						share - bytesOf(head.join('\n')),
						'start',
						command
					);
		return [...head, ...stack];
	});
	const older = c.faults.length - shown.length;
	return older === 0
		? lines
		: [
				...lines,
				'',
				`_${String(older)} earlier ${older === 1 ? 'fault' : 'faults'} left out; \`${command}\` shows every one._`
			];
}

function costSection(c: CaseFile, max: number): string[] {
	const sessions: readonly LoggedSession[] = sessionsOfItems(c.logbook.items);
	if (sessions.length === 0) return ['No Session of it is in .factory/runs.jsonl.'];
	const total = sessions.reduce((sum, s) => sum + s.costUsd, 0);
	const lines = sessions.map((s) => {
		const took = s.durationMs === undefined ? [] : [elapsed(s.durationMs)];
		return `- ${stamp(s.at)} Session ${s.id}: ${[KIND_TEXT[s.kind], ticketText(s.ticket), s.outcome, dollars(s.costUsd), ...took].join(', ')}`;
	});
	return [
		`${dollars(total)} over ${String(sessions.length)} ${sessions.length === 1 ? 'Session' : 'Sessions'}, from .factory/runs.jsonl:`,
		'',
		...cappedList(lines, max - 200, 'end', `nightjar logbook ${c.feature}`)
	];
}

const listed = (lines: readonly string[] | null, none: string, unread: string) =>
	lines === null
		? [`  - ${unread}`]
		: lines.length === 0
			? [`  - ${none}`]
			: lines.map((l) => `  - ${code(l)}`);

function worktreeSection(c: CaseFile, max: number): string[] {
	const w = c.worktree;
	if (w.branch === null || w.path === null)
		return ['No Build here named a branch, so there is no worktree to read.'];
	const lines = [`- Branch: ${code(w.branch)}`, `- Path: ${code(w.path)}`];
	if (!w.exists) lines.push('- The worktree is missing: no folder at that path.');
	else {
		lines.push(`- Head: ${w.head === null ? 'could not be read' : code(w.head)}`);
		lines.push(
			w.against === null
				? '- Commits not on the remote: no remote branch or base to count them against.'
				: `- Commits not on ${code(w.against)}, as last fetched:`
		);
		if (w.against !== null) lines.push(...listed(w.unpushed, 'none', 'could not be read'));
		lines.push('- Uncommitted files (`git status --porcelain`):');
		lines.push(...listed(w.uncommitted, 'none', 'could not be read'));
	}
	lines.push(`- ${code('-attempt-*')} side branches:`);
	lines.push(...listed(w.attempts, 'none', 'could not be read'));
	return cappedList(lines, max, 'start', `git -C ${w.path} status`);
}

// The branch held against its base, from git here, then whether a pull request of the branch merged, from the Code host.
function branchSection(c: CaseFile): string[] {
	return [...branchGitLines(c.branch), mergedLine(c.remote.codeHost)];
}

// Why a part of the Tracker or the Code host is not here: the call failed, the Adapter cannot say, or `--offline` made none.
function unread(read: Exclude<Read<unknown>, { kind: 'read' }>): string {
	switch (read.kind) {
		case 'failed':
			return `could not read: ${read.reason.replace(/\s+/g, ' ').trim()}`;
		case 'missing':
			return `its Adapter has no \`${read.method}\`, so it cannot say`;
		case 'offline':
			return 'not read: `--offline` makes no Tracker or Code host call';
	}
}

function mergedLine(host: Read<CodeHostFacts>): string {
	const label = '- A pull request of the branch merged:';
	if (host.kind !== 'read') return `${label} ${unread(host)}`;
	const merged = host.value.merged;
	if (merged.kind !== 'read') return `${label} ${unread(merged)}`;
	const [latest] = merged.value;
	if (latest === undefined) return `${label} no.`;
	const more =
		merged.value.length === 1 ? '' : ` (${String(merged.value.length)} in all, the newest shown)`;
	return `${label} yes, its head ${code(latest.head.slice(0, 9))}, its merge commit ${code(latest.mergeCommit.slice(0, 9))}${more}.`;
}

function branchGitLines(b: BranchFacts): string[] {
	if (b.base === null)
		return ['- No base is known: no Build here named one, and origin names no HEAD.'];
	if (b.tip === null)
		return [
			`- Base ${code(b.base)}; no worktree or branch of the Feature is on this machine to hold against it.`
		];
	const lines = [
		`- Base: ${code(b.base)}, as last fetched (nothing is fetched)`,
		`- Held against it: ${b.tip}`
	];
	if (b.mergeBase === null) {
		lines.push('- Merge-base: could not be read (the base may not be fetched here).');
		return lines;
	}
	lines.push(`- Merge-base: ${code(b.mergeBase)}`);
	if (b.moved !== null)
		lines.push(
			`- The base has moved ${String(b.moved)} ${b.moved === 1 ? 'commit' : 'commits'} since the merge-base.`
		);
	if (b.ahead !== null)
		lines.push(
			`- The branch holds ${String(b.ahead)} ${b.ahead === 1 ? 'commit' : 'commits'} the base does not.`
		);
	return lines;
}

// A Tracker or Code host side that is not here at all: `--offline` made no call, or the Adapters could not be made (no factory.json, no login).
function sideUnread(read: Read<unknown>, who: 'Tracker' | 'Code host'): string[] | null {
	if (read.kind === 'offline') return [`Not read: \`--offline\` makes no ${who} call.`];
	if (read.kind === 'failed' || read.kind === 'missing') return [unread(read)];
	return null;
}

const ON_TRACKER = { where: 'the Feature on the Tracker' } as const;

const nameList = (names: readonly string[]) =>
	names.length === 0 ? 'none' : names.map((n) => code(n)).join(', ');

// One of Nightjar's comments, or its Status note, as a heading line and the body quoted.
function commentLines(
	c: Comment,
	heading: string,
	max: number,
	clean: (s: string) => string
): string[] {
	const head = `${heading}${stamp(c.at)}, by ${clean(c.author)}:`;
	return [head, '', ...quoted(clean(c.body), max - bytesOf(head), ON_TRACKER)];
}

function ticketLine(f: TicketFacts, c: CaseFile, clean: (s: string) => string): string {
	const { ticket } = f;
	const signals = ticket.signals.map((s) => c.signals[s]);
	const blockers = ticket.blockedBy.map((b) => `${idText(b.id)} (${b.open ? 'open' : 'closed'})`);
	const commit =
		f.commit === 'yes'
			? 'yes'
			: f.commit === 'no'
				? 'no'
				: 'unknown (neither the pull request nor git here could say)';
	return `- ${idText(ticket.id)} ${code(clean(ticket.title))}: ${ticket.open ? 'open' : 'closed'}; Signals: ${nameList(signals)}; blocked by: ${blockers.length === 0 ? 'none' : blockers.join(', ')}; commit on the branch (\`Factory-Ticket\` trailer): ${commit}`;
}

function commentsLines(
	read: Read<CommentFacts>,
	max: number,
	clean: (s: string) => string
): string[] {
	if (read.kind !== 'read') return [`Status note and comments: ${unread(read)}`];
	const { writesNote, note, nightjar, nightjarTotal, people } = read.value;
	const share = Math.floor(max * 0.3);
	const lines = ['### Status note', ''];
	if (!writesNote) lines.push('This Tracker keeps no Status note.');
	else if (note === null) lines.push('The Feature has no Status note.');
	else lines.push(...commentLines(note, '', share, clean));
	lines.push('', "### Nightjar's latest comments", '');
	if (nightjar.length === 0) lines.push("No comment of Nightjar's besides the Status note.");
	for (const [i, comment] of nightjar.entries()) {
		lines.push(
			...(i === 0 ? [] : ['']),
			...commentLines(comment, '#### ', Math.floor(share / nightjar.length), clean)
		);
	}
	const older = nightjarTotal - nightjar.length;
	if (older > 0) {
		lines.push(
			'',
			`_${String(older)} earlier ${older === 1 ? 'comment' : 'comments'} of Nightjar's left out (the latest ${String(NIGHTJAR_COMMENTS)} are shown); ${ON_TRACKER.where} shows every one._`
		);
	}
	if (people > 0) {
		lines.push(
			'',
			`${String(people)} ${people === 1 ? 'comment' : 'comments'} by people ${people === 1 ? 'is' : 'are'} not shown: this Case file holds Nightjar's words, found by the signature it ends each with.`
		);
	}
	return lines;
}

function trackerSection(c: CaseFile, max: number, clean: (s: string) => string): string[] {
	const side = c.remote.tracker;
	const none = sideUnread(side, 'Tracker');
	if (none !== null || side.kind !== 'read') return none ?? [];
	const t: TrackerFacts = side.value;
	const lines: string[] = [];
	lines.push(
		t.feature.kind === 'read'
			? `- Feature: ${idText(c.feature)} ${code(clean(t.feature.value.title))}`
			: `- Feature: ${unread(t.feature)}`
	);
	if (t.standing.kind === 'read') {
		lines.push(
			`- Signals: ${nameList(t.standing.value.signals.map((s) => c.signals[s]))}`,
			`- Assignees: ${nameList(t.standing.value.assignees.map(clean))}`
		);
	} else lines.push(`- Signals and assignees: ${unread(t.standing)}`);
	lines.push('', ...commentsLines(t.comments, max, clean), '', '### Tickets', '');
	if (t.tickets.kind !== 'read') lines.push(unread(t.tickets));
	else if (t.tickets.value.length === 0) lines.push('The Feature has no Ticket.');
	else {
		lines.push(
			...cappedList(
				t.tickets.value.map((f) => ticketLine(f, c, clean)),
				Math.floor(max * 0.25),
				'start',
				ON_TRACKER
			)
		);
	}
	return lines;
}

const DRAFT_WORDS = {
	draft: 'open, a draft',
	published: 'open, out of draft: Nightjar published it (ADR 0006)',
	ready: 'open, out of draft: a person marked it ready'
} as const;

function pullCommitLine(
	commit: { readonly message: string; readonly at: string },
	clean: (s: string) => string
): string {
	const subject = commit.message.split('\n')[0] ?? '';
	const trailers = [...trailersOf(commit.message)]
		.filter(([key]) => key.startsWith(TRAILER_PREFIX))
		.map(([key, value]) => `${key}: ${value}`);
	const said =
		trailers.length === 0
			? `no \`${TRAILER_PREFIX}\` trailer, so not one of Nightjar's`
			: trailers.join(', ');
	return `  - ${stamp(commit.at)} ${code(clean(subject))}: ${clean(said)}`;
}

function pullSection(c: CaseFile, max: number, clean: (s: string) => string): string[] {
	const side = c.remote.codeHost;
	const none = sideUnread(side, 'Code host');
	if (none !== null || side.kind !== 'read') return none ?? [];
	const { branch, pull, merged } = side.value;
	const lines = [`- Branch asked about: ${branch === null ? 'none known' : code(branch)}`];
	if (pull.kind !== 'read') {
		lines.push(`- Pull request: ${unread(pull)}`);
		return lines;
	}
	if (pull.value === null) {
		const did = merged.kind === 'read' && merged.value.length > 0;
		lines.push(
			`- Pull request: none is open for the branch${did ? '; one of it merged (see Branch)' : ''}.`
		);
		return lines;
	}
	const { pull: opened, state, draftness } = pull.value;
	const isMerged = state.kind === 'read' && state.value.merged;
	lines.push(`- Link: ${clean(opened.url)}`);
	lines.push(
		`- State: ${
			isMerged
				? 'merged'
				: draftness.kind === 'read'
					? DRAFT_WORDS[draftness.value]
					: `open; whether it is a draft: ${unread(draftness)}`
		}`
	);
	if (state.kind !== 'read') {
		lines.push(`- Commits: ${unread(state)}`);
		return lines;
	}
	const commits = state.value.commits;
	lines.push(
		`- Commits on it (${String(commits.length)}, oldest first), with their \`${TRAILER_PREFIX}\` trailers:`
	);
	if (commits.length === 0) lines.push('  - none');
	else {
		lines.push(
			...cappedList(
				commits.map((m) => pullCommitLine(m, clean)),
				max - bytesOf(lines.join('\n')),
				'end',
				{ where: 'the pull request on the Code host' }
			)
		);
	}
	return lines;
}

// The Case file as Markdown: its sections as level-2 headings in the order of CASE_FILE_SECTIONS, each within its share, cleaned of secrets and the home folder. Pure: everything it says is in `c`.
export function renderCaseFile(c: CaseFile): string {
	const clean = (text: string) => cleanText(text, c.home);
	const body: Readonly<Record<CaseFileSection, () => string[]>> = {
		'Where it stands': () =>
			cappedList(
				standsLines(c).map(clean),
				SECTION_BYTES['Where it stands'],
				'start',
				`nightjar logbook ${c.feature}`
			),
		Logbook: () => logbookSection(c, SECTION_BYTES.Logbook, clean),
		'Last gate report': () => gateSection(c, SECTION_BYTES['Last gate report'], clean),
		'Refused calls': () => refusedSection(c, SECTION_BYTES['Refused calls']),
		'Failed Sessions': () => failedSection(c, SECTION_BYTES['Failed Sessions'], clean),
		Faults: () => faultsSection(c, SECTION_BYTES.Faults, clean),
		Cost: () => costSection(c, SECTION_BYTES.Cost),
		Worktree: () => worktreeSection(c, SECTION_BYTES.Worktree),
		Branch: () => branchSection(c),
		Tracker: () => trackerSection(c, SECTION_BYTES.Tracker, clean),
		'Pull request': () => pullSection(c, SECTION_BYTES['Pull request'], clean),
		Versions: () => [`- Nightjar ${c.versions.nightjar}`, `- Node ${c.versions.node}`]
	};
	const offline = c.remote.tracker.kind === 'offline' && c.remote.codeHost.kind === 'offline';
	const lines = [
		`# Case file of ${idText(c.feature)}`,
		'',
		`Made by \`nightjar diagnose${offline ? ' --offline' : ''} ${c.feature}\` at ${c.madeAt}, from .factory/ and git on this machine (read, never fetched)${offline ? '' : ', and from the Tracker and the Code host (read, never written)'}. Nothing of it was posted anywhere.`
	];
	for (const name of CASE_FILE_SECTIONS) lines.push('', `## ${name}`, '', ...body[name]());
	return `${clean(lines.join('\n'))}\n`;
}
