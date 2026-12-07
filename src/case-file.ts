// The Case file (GLOSSARY.md): everything Nightjar knows about one Feature, as one Markdown document to paste into a conversation. `gatherCaseFile` reads it into a plain value from this machine alone (.factory/ and git, which it only reads and never fetches), and `renderCaseFile` turns that value into Markdown in one pure function, in fixed sections, each with its share of the size, cleaned of secrets and the home folder. `nightjar diagnose` (src/diagnose-command.ts) prints it.
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { readBuilds, type Build } from './builds.js';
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
import { lastRunOf, reasonOf } from './stranded.js';
import type { ItemId } from './tracker.js';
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
import { defaultBranch, folderFor, worktreesFor } from './worktree.js';

// The sections, as level-2 headings in this order: a contract the diagnose skill reads by, and the README names.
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
	Logbook: 14 * KB,
	'Last gate report': 14 * KB,
	'Refused calls': 2 * KB,
	'Failed Sessions': 12 * KB,
	Faults: 6 * KB,
	Cost: 3 * KB,
	Worktree: 3 * KB,
	Branch: 1 * KB,
	Tracker: 1 * KB,
	'Pull request': 1 * KB,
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
	readonly versions: { readonly nightjar: string; readonly node: string };
}

export interface CaseFileReads {
	// the repo root
	readonly root: string;
	readonly feature: ItemId;
	readonly env: Env;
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
				head: null,
				against: null,
				unpushed: null,
				attempts: [],
				uncommitted: null
			},
			branch: { base: baseName, tip: null, mergeBase: null, moved: null, ahead: null }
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
			branch: { base: baseName, tip: tip?.name ?? null, mergeBase: null, moved: null, ahead: null }
		};
	}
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
		ahead: countOf(await gitOut(tip.cwd, ['rev-list', '--count', `${baseRef}..${tip.ref}`], env))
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

// The Feature's Case file from this machine alone; null when nothing was recorded for it here and no Slot holds it.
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
	const home = env.HOME ?? homedir();
	const started = entries.findLast((e) => e.kind === 'buildStarted');
	const branchName =
		started?.kind === 'buildStarted' ? started.branch : ledgerBranchOf(root, feature);
	const base =
		(started?.kind === 'buildStarted' ? started.base : undefined) ??
		(await defaultBranch(root, env));
	const git = await readGit(root, home, branchName, base, env);
	const gate = entries.findLast((e) => e.kind === 'checkRed' || e.kind === 'quickRed');
	return {
		feature,
		madeAt: (o.now ?? (() => new Date()))().toISOString(),
		home,
		stands: {
			build,
			run: runState(view),
			pause: pauseOf(view),
			slot: slot ?? null,
			lastRun: last === null ? null : { startedAt: last.startedAt, endedAt: last.endedAt },
			held: pid !== null && alive(pid),
			reason: last === null ? null : reasonOf(last.entries)
		},
		logbook,
		signals,
		gateReport: gate?.kind === 'checkRed' || gate?.kind === 'quickRed' ? gate : null,
		failed: failedSessions(root, feature),
		faults: entries.filter((e) => e.kind === 'fault'),
		worktree: git.worktree,
		branch: git.branch,
		versions: { nightjar: packageVersion(), node: process.version }
	};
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

// The line that says what a cut left out and the command that shows it whole.
const cutNote = (capped: Capped, command: string) =>
	`_Cut: ${kb(capped.cutBytes)} (${String(capped.cutLines)} ${capped.cutLines === 1 ? 'line' : 'lines'}) left out here; \`${command}\` shows it whole._`;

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
	command: string
): string[] {
	const capped = capLines(lines, Math.max(0, max - FRAME_BYTES), keep);
	const block = fenced(capped.lines);
	if (capped.cutBytes === 0) return block;
	return keep === 'start'
		? [...block, '', cutNote(capped, command)]
		: [cutNote(capped, command), '', ...block];
}

// A list within `max` bytes, kept from its start or its end, with a note at the cut.
function cappedList(
	lines: readonly string[],
	max: number,
	keep: 'start' | 'end',
	command: string
): string[] {
	const capped = capLines(lines, Math.max(0, max - FRAME_BYTES), keep);
	if (capped.cutBytes === 0) return [...lines];
	return keep === 'start'
		? [...capped.lines, '', cutNote(capped, command)]
		: [cutNote(capped, command), '', ...capped.lines];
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
		lines.push(
			`- Last run here: started ${stamp(lastRun.startedAt)} and never ended, and no live process holds it. It is a Stranded Feature if the Tracker still shows it as building (working on it, or no Signal and a Building or Paused Status note); this Case file does not read the Tracker.`
		);
	}
	if (reason !== null) lines.push(`- Where it stopped: ${reason}.`);
	if (slot !== null) {
		const session = slot.session === null ? '' : `, Session ${slot.session}`;
		lines.push(
			`- In a Slot now: ${slot.step}, ${ticketText(slot.ticket)}${session}, since ${stamp(slot.startedAt)}.`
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

function branchSection(c: CaseFile): string[] {
	const b = c.branch;
	if (b.base === null)
		return ['No base is known: no Build here named one, and origin names no HEAD.'];
	if (b.tip === null)
		return [
			`Base ${code(b.base)}; no worktree or branch of the Feature is on this machine to hold against it.`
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
		Tracker: () => [
			'Not read yet: this Case file holds what this machine knows, and asks the Tracker nothing.'
		],
		'Pull request': () => [
			'Not read yet: this Case file holds what this machine knows, and asks the Code host nothing.'
		],
		Versions: () => [`- Nightjar ${c.versions.nightjar}`, `- Node ${c.versions.node}`]
	};
	const lines = [
		`# Case file of ${idText(c.feature)}`,
		'',
		`Made by \`nightjar diagnose ${c.feature}\` at ${c.madeAt}, from this machine alone: .factory/ and git, read and never fetched. Nothing of it was posted anywhere.`
	];
	for (const name of CASE_FILE_SECTIONS) lines.push('', `## ${name}`, '', ...body[name]());
	return `${clean(lines.join('\n'))}\n`;
}
