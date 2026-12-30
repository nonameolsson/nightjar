// `nightjar shortlist`: Nightjar gathers the open issues, its own open pull requests and what this machine recorded, then one read-only Session says which few issues to build next and which look done, replaced or doubled (docs/adr/1635). Nightjar lists the finished work itself, shows its own counts beside each issue, drops what the Session cannot have known, and writes the rest to .factory/plans/. Nothing changes on the Tracker or the Code host.
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, relative } from 'node:path';
import type { Adapters } from './adapters.js';
import type { Args } from './args.js';
import type { Ready } from './checks.js';
import { logsPath, type CodingAgent } from './coding-agent.js';
import { loadConfig, type Config } from './config.js';
import { fingerprinter, type Fingerprinter } from './fingerprint.js';
import { planLedgerLine, withPlanAgent } from './plan-file.js';
import { fenced, type ShortlistAnswer } from './prompt.js';
import { inProject, namesRepo } from './repo-line.js';
import { cloneFolder, recordedRepos } from './repo-record.js';
import { runLedgers } from './repos.js';
import { say, why } from './say.js';
import { writeShortlistFile, type ShortlistFile, type ShortlistRow } from './shortlist-file.js';
import {
	byline,
	evidenceText,
	gatherShortlist,
	listed,
	shortlistIssuesPath,
	type Gathered,
	type ShortlistIssue,
	type ShortlistPull,
	type ShortlistRepo
} from './shortlist-gather.js';
import { filesReadWhole } from './shortlist-reads.js';
import { sessionFactsOf, spendOver, type Spend } from './spend.js';
import type { ItemId, Tracker } from './tracker.js';
import { idMark } from './view-text.js';

// One Session, capped as a Retro is and not at the review's limits: it opens the file of each likely candidate in a long list of issues.
export const SHORTLIST_USD = 5;
export const SHORTLIST_MINUTES = 15;

export interface ShortlistDeps {
	readonly root: string;
	readonly repo: string;
	// only the read of the open items, so nothing here can write to the Tracker
	readonly tracker: Pick<Tracker, 'openItems'>;
	// the Home repo, and each other repo its runs built in
	readonly repos: readonly ShortlistRepo[];
	readonly agent: Pick<CodingAgent, 'shortlist'>;
	// the ledger: where the Session's cost is recorded, and the day's spend
	readonly spend: Spend;
	readonly dailyUsd: number;
	readonly now: () => Date;
	readonly newId: () => string;
	readonly say: (line: string) => void;
	readonly error: (line: string) => void;
	// what the ledger line says the Session ran under
	readonly fingerprint?: Fingerprinter;
	readonly alive?: (pid: number) => boolean;
}

// The most the prompt's two lists take together. The prompt is one argument of the `claude` command, which Linux holds to 128 KiB, and the rules around the lists need their share.
const LIST_BYTES = 100_000;
// how much of an issue's body the list opens with: the first of these that fits
const OPENINGS = [400, 200, 100, 0] as const;
const TITLE_CHARS = 200;

const bytes = (text: string) => Buffer.byteLength(text);

const count = (n: number, what: string) => `${String(n)} ${what}${n === 1 ? '' : 's'}`;

const standingText = ({ standing }: ShortlistPull): string => {
	switch (standing.kind) {
		case 'ready':
			return 'ready to merge';
		case 'waiting':
			return `waits on the person: ${standing.for.join('; ')}`;
		case 'building':
			return `still being built: ${standing.why}`;
	}
};

const pullPrompt = (p: ShortlistPull) =>
	`- ${p.repo} pull request ${String(p.number)}, ${p.feature === null ? 'of no Feature it names' : `of issue ${p.feature}`}: ${standingText(p)}`;

// The issues in the order the prompt lists them, so what a long list leaves out is what the ranking weighs least: those with the most recorded, then those in a milestone, then those that hold up the most.
function byWeight(issues: readonly ShortlistIssue[]): ShortlistIssue[] {
	const recorded = (i: ShortlistIssue) =>
		i.evidence === null ? 0 : i.evidence.handedBack + i.evidence.failed;
	return [...issues].sort(
		(a, b) =>
			recorded(b) - recorded(a) ||
			(b.evidence?.costUsd ?? 0) - (a.evidence?.costUsd ?? 0) ||
			Number(b.item.milestone !== null) - Number(a.item.milestone !== null) ||
			b.blocks.length - a.blocks.length
	);
}

function issuePrompt(root: string, i: ShortlistIssue, opening: number): string {
	const { item } = i;
	const body = item.body.trim();
	const open = item.blockedBy.filter((b) => b.open).map((b) => b.id);
	const text = [
		item.title.slice(0, TITLE_CHARS),
		...(opening === 0 || body === ''
			? []
			: [body.length > opening ? `${body.slice(0, opening)}…` : body])
	].join('\n\n');
	return [
		`## Issue ${item.id}`,
		'',
		`- File: \`${relative(root, i.file)}\``,
		`- Recorded on this machine: ${evidenceText(i.evidence)}`,
		`- Milestone: ${listed(item.milestone === null ? [] : [item.milestone])}`,
		`- Holds up: ${listed(i.blocks)}`,
		`- Waits on: ${listed(open)}`,
		`- Parent: ${item.parent ?? 'none'}`,
		`- Labels: ${listed(item.labels)}`,
		`- Signals: ${listed(item.signals)}`,
		`- Open Tickets: ${listed(i.tickets.map((t) => t.id))}`,
		`- Last updated: ${item.updatedAt}`,
		`- Title and opening lines, by ${byline(item.author, item.trusted)}:`,
		'',
		fenced(text)
	].join('\n');
}

// The list of issues the prompt holds, in at most `room` bytes: each with less of its opening lines when they do not all fit, and only as many as do when even their titles do not.
export function issuesPrompt(
	root: string,
	issues: readonly ShortlistIssue[],
	room = LIST_BYTES
): string {
	const sorted = byWeight(issues);
	for (const opening of OPENINGS) {
		const text = sorted.map((i) => issuePrompt(root, i, opening)).join('\n\n');
		if (bytes(text) <= room) return text;
	}
	const kept: string[] = [];
	let used = 0;
	for (const i of sorted) {
		const text = issuePrompt(root, i, 0);
		// the blank line between two, and the last line's own share
		used += bytes(text) + 2;
		if (used > room - 300) break;
		kept.push(text);
	}
	const left = sorted.length - kept.length;
	return `${kept.join('\n\n')}\n\n${count(left, 'more open issue')} did not fit in this list. Each has its file beside the others, in \`${relative(root, shortlistIssuesPath(root))}/\`, named by its id.`;
}

const pullsPrompt = (g: Gathered) =>
	[
		...(g.pulls.length === 0 ? ['None that Nightjar could list.'] : g.pulls.map(pullPrompt)),
		...g.pullsUnread.map((repo) => `- ${repo}: its Code host cannot list them`)
	].join('\n');

const rowOf = (i: ShortlistIssue): ShortlistRow => ({
	issue: i.item.id,
	title: i.item.title,
	author: i.item.author,
	trusted: i.item.trusted,
	state: {
		updatedAt: i.item.updatedAt,
		labels: i.item.labels,
		signals: i.item.signals,
		milestone: i.item.milestone,
		tickets: i.tickets.map((t) => ({ id: t.id, updatedAt: t.updatedAt }))
	},
	evidence: i.evidence
});

type Kept = Pick<ShortlistFile, 'next' | 'close' | 'dropped'>;

// What Nightjar keeps of the Session's answer, in its order: each issue once, only those Nightjar gave the Session, and to close only those whose whole file it read. `readWhole` says which of the files it is given were.
function keepAnswer(
	answer: ShortlistAnswer,
	issues: readonly ShortlistIssue[],
	readWhole: (files: readonly string[]) => ReadonlySet<string>
): Kept {
	const byId = new Map(issues.map((i) => [i.item.id, i]));
	// the page and the terminal write an id as #42, so a Session may too
	const given = (id: string) => byId.get(id.trim()) ?? byId.get(id.trim().replace(/^#/, ''));
	const dropped: { issue: string; why: string }[] = [];
	const named = new Set<ItemId>();
	const take = (id: string, what: string): ShortlistIssue | null => {
		const issue = given(id);
		if (issue === undefined) {
			dropped.push({ issue: id, why: `${what} an issue Nightjar did not give the Session` });
			return null;
		}
		if (named.has(issue.item.id)) {
			dropped.push({ issue: issue.item.id, why: `${what} an issue it named before` });
			return null;
		}
		named.add(issue.item.id);
		return issue;
	};
	const next = answer.next.flatMap(({ issue: id, reason }) => {
		const issue = take(id, 'it ranks');
		return issue === null ? [] : [{ ...rowOf(issue), reason }];
	});
	const whole = readWhole(
		answer.close.flatMap(({ issue }) => {
			const file = given(issue)?.file;
			return file === undefined ? [] : [file];
		})
	);
	const close = answer.close.flatMap(({ issue: id, as, why: shown }) => {
		const issue = take(id, 'it proposes to close');
		if (issue === null) return [];
		if (!whole.has(issue.file)) {
			dropped.push({
				issue: issue.item.id,
				why: 'it proposes to close an issue whose whole file the Session did not read'
			});
			return [];
		}
		return [{ ...rowOf(issue), as, why: shown }];
	});
	return { next, close, dropped };
}

// Text from an issue or the Session on one line of the terminal, with no character that could move its cursor or hide what stands there.
const plain = (text: string) =>
	text
		.replace(/[\p{Cc}\p{Cf}]/gu, ' ')
		.replace(/\s+/g, ' ')
		.trim();

const rowText = (row: ShortlistRow) =>
	`${idMark(row.issue)} "${plain(row.title)}"${row.trusted ? '' : `, by ${plain(row.author) || 'a deleted account'}, who is not trusted`}`;

// The finished work, as Nightjar found it: what is ready to merge first, then what waits on the person for something else.
function finishedLines({ pulls, pullsUnread }: Gathered): string[] {
	const line = (p: ShortlistPull) => {
		const title = p.title === null ? '' : ` "${plain(p.title)}"`;
		const feature = p.feature === null ? '' : `, for ${idMark(p.feature)}`;
		return `- ${p.repo} pull request ${String(p.number)}${title}${feature}: ${plain(standingText(p))}: ${p.url}`;
	};
	const of = (kind: ShortlistPull['standing']['kind']) =>
		pulls.filter((p) => p.standing.kind === kind);
	const finished = [...of('ready'), ...of('waiting')];
	const building = of('building').length;
	return [
		finished.length === 0
			? 'no finished work waits on you'
			: `finished work that waits on you, ${count(finished.length, 'pull request')}:`,
		...finished.map(line),
		...(building === 0 ? [] : [`${count(building, 'more pull request')} still being built`]),
		...pullsUnread.map(
			(repo) => `the pull requests of ${repo} are not here: its Code host cannot list them`
		)
	];
}

function rankedLines({ next, close }: Kept, open: number): string[] {
	return [
		next.length === 0
			? 'no issue is ranked to build next'
			: `build next, ${String(next.length)} of ${count(open, 'open issue')}, the first one first:`,
		...next.flatMap((row, i) => [
			`${String(i + 1)}. ${rowText(row)}: ${plain(row.reason)}`,
			`   recorded on this machine: ${evidenceText(row.evidence)}; milestone: ${row.state.milestone === null ? 'none' : plain(row.state.milestone)}`
		]),
		close.length === 0
			? 'no issue looks done, replaced or doubled'
			: 'look done, replaced or doubled, each for you to check and close:',
		...close.map((row) => `- ${rowText(row)}, ${row.as}: ${plain(row.why)}`)
	];
}

// 0 when the Shortlist is written; 1 when the Daily limit, the Tracker, the Code host, the Session or its answer stops it, and then no Shortlist file is written.
export async function runShortlist(d: ShortlistDeps): Promise<number> {
	const now = d.now();
	const over = d.spend.dayOver(now, d.dailyUsd);
	if (over !== null) {
		d.error(`no shortlist: ${over}`);
		return 1;
	}
	const left = d.spend.allowance(d.dailyUsd, d.spend.today(now));
	if (!left.enough) {
		d.error(
			`no shortlist: $${left.usd.toFixed(2)} is left of the daily limit of $${d.dailyUsd.toFixed(2)}, too little for a Session`
		);
		return 1;
	}
	let gathered: Gathered | string;
	try {
		gathered = await gatherShortlist({
			tracker: d.tracker,
			repos: d.repos,
			folder: shortlistIssuesPath(d.root),
			now,
			...(d.alive === undefined ? {} : { alive: d.alive })
		});
	} catch (fault) {
		d.error(
			`no shortlist: the open issues and pull requests could not be read: ${plain(why(fault))}`
		);
		return 1;
	}
	if (typeof gathered === 'string') {
		d.error(`no shortlist: ${gathered}`);
		return 1;
	}
	const { issues, pulls, pullsUnread, at } = gathered;
	const write = (session: string | null, costUsd: number, summary: string, kept: Kept) => {
		const file = writeShortlistFile(d.root, now, {
			at,
			session,
			costUsd,
			summary,
			pulls,
			pullsUnread,
			...kept
		});
		d.say(`wrote ${file}; nothing was changed on the Tracker or the Code host`);
	};
	// said before the Session starts, as it needs none: a Session that fails still leaves the person this
	for (const line of finishedLines(gathered)) d.say(line);
	if (issues.length === 0) {
		d.say('no issue is open, so no Session ran');
		write(null, 0, '', { next: [], close: [], dropped: [] });
		return 0;
	}
	const budgetUsd = Math.min(SHORTLIST_USD, left.usd);
	d.say(
		`ranking ${count(issues.length, 'open issue')} in one read-only Session, at most $${budgetUsd.toFixed(2)} and ${String(SHORTLIST_MINUTES)} minutes`
	);
	const sessionId = d.newId();
	const started = d.now();
	const pullsText = pullsPrompt(gathered);
	const got = await d.agent.shortlist({
		kind: 'shortlist',
		sessionId,
		folder: d.root,
		budgetUsd,
		minutes: SHORTLIST_MINUTES,
		issues: issuesPrompt(d.root, issues, LIST_BYTES - bytes(pullsText)),
		pulls: pullsText
	});
	const end = d.now();
	const fingerprint = await d.fingerprint?.();
	d.spend.record({
		at: end.toISOString(),
		repo: d.repo,
		feature: '',
		ticket: null,
		branch: '',
		step: 'shortlist',
		session: got.sessionId,
		costUsd: got.costUsd,
		...(got.kind === 'ranked' ? { outcome: 'ranked', end: 'done' } : planLedgerLine(got)),
		durationMs: Math.max(0, end.getTime() - started.getTime()),
		...sessionFactsOf(got),
		...(fingerprint === undefined ? {} : { fingerprint })
	});
	if (got.kind === 'failed' || got.kind === 'paused') {
		d.error(`the shortlist's Session ${got.kind}: ${got.why}`);
		return 1;
	}
	if (got.kind === 'aborted') {
		d.error("the shortlist's Session was stopped");
		return 1;
	}
	const kept = keepAnswer(got.answer, issues, (files) =>
		filesReadWhole(join(logsPath(d.root), `${got.sessionId}.jsonl`), d.root, files)
	);
	for (const line of rankedLines(kept, issues.length)) d.say(line);
	for (const drop of kept.dropped) d.error(`dropped ${idMark(plain(drop.issue))}: ${drop.why}`);
	d.say(`how it ranked them: ${plain(got.answer.summary)}`);
	write(got.sessionId, got.costUsd, got.answer.summary, kept);
	return 0;
}

// The factory.json of a fetched repo, or undefined when it cannot be used: its Code host then trusts the default checks.
function configOf(root: string): Config | undefined {
	try {
		return loadConfig(root);
	} catch {
		return undefined;
	}
}

// The repos a Shortlist reads the pull requests and the records of: the Home repo, and each other repo of its project that a run built in and that is still fetched here. Nothing is fetched for it.
export function shortlistRepos(
	home: { readonly root: string; readonly homeDir: string },
	adapters: Pick<Adapters, 'repo' | 'repoName' | 'codeHost' | 'sibling'>
): ShortlistRepo[] {
	const own = adapters.repoName ?? adapters.repo;
	const repos: ShortlistRepo[] = [{ name: own, root: home.root, codeHost: adapters.codeHost }];
	const { sibling } = adapters;
	if (sibling === undefined) return repos;
	for (const { name } of recordedRepos(home.homeDir)) {
		const full = inProject(name, own);
		if (full === null || namesRepo(full, own)) continue;
		const root = cloneFolder(home.homeDir, full);
		if (!existsSync(join(root, '.git')) || repos.some((r) => r.root === root)) continue;
		repos.push({ name: full, root, codeHost: sibling(full).codeHost(configOf(root)) });
	}
	return repos;
}

// The command, after the machine's checks a build runs: one Session on the run's login, model and effort, stopped by Ctrl-C.
export async function runShortlistCommand(args: Args, ready: Ready): Promise<number> {
	const { root, adapters } = ready;
	const homeDir = ready.env.HOME ?? homedir();
	return withPlanAgent(args, ready, (agent) =>
		runShortlist({
			root,
			repo: adapters.repo,
			tracker: adapters.tracker,
			repos: shortlistRepos({ root, homeDir }, adapters),
			agent,
			// the day's spend of every repo recorded on this machine, as a run counts it
			spend: spendOver(
				runLedgers({ homeRoot: root, homeDir, roots: new Map([[adapters.repo, root]]) })
			),
			fingerprint: fingerprinter({
				root,
				env: ready.env,
				baseBranch: ready.baseBranch,
				config: ready.config,
				flags: args
			}),
			dailyUsd: ready.person.dailyUsd,
			now: () => new Date(),
			newId: () => randomUUID(),
			say,
			error: (line) => console.error(`nightjar: ${line}`)
		})
	);
}
