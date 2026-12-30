// The Shortlist tab of `nightjar ui` (`/#shortlist`): the newest Shortlist's file, `.factory/plans/shortlist-<date>.json`, drawn as finished work, the issues to build next and the issues that look done, replaced or doubled. The file says how each stood when the Shortlist was made; what the page last read of the Tracker and the Code host marks each row that has closed, merged or changed since. The counts are Nightjar's and the reasons the Session's, and all of it, a stranger's title included, reaches the page through `escape` (docs/adr/0032). A ranked issue a run would build ends in Give the Go, which the page draws as it does everywhere else; one to close ends in Close, whose press src/ui-shortlist-close.ts answers (docs/adr/1658).
import { browserScript, joinScripts, serverValues } from './browser-script.js';
import { escape, html, joinHtml, type Html } from './html.js';
import { shortlistFile, type ShortlistFile, type ShortlistRead } from './shortlist-file.js';
import type { Signal } from './signals.js';
import type { Standing } from './standing.js';
import type { ClosedAs, ItemId } from './tracker.js';
import { EXTERNAL, idHtml, namedId, NO_LINKS, safeUrl, type Links } from './ui-links.js';
import type { PullsCache } from './ui-pulls.js';
import type { ShortlistAsk, ShortlistedItem, TrackerLists } from './ui-tracker.js';
import { ago, dollars } from './view-text.js';

type Pull = ShortlistFile['pulls'][number];
type Ranked = ShortlistFile['next'][number];
type Closing = ShortlistFile['close'][number];
type Row = Omit<Ranked, 'reason'>;

export const SHORTLIST_CLOSE_PATH = '/shortlist/close';

// The longest comment a Close posts, in characters
export const CLOSE_COMMENT_MOST = 4000;

// What the page script says of a press on Close
export const CLOSE_WORDS = {
	closing: 'Closing it',
	closed: 'Closed, and the comment is posted.',
	failed: 'Not closed',
	empty: 'write why it is closed first, as the comment is empty.',
	// a press with no answer may have written both, one or neither
	lost: 'No answer, so it may be closed or not. Check that nightjar ui still runs, then reload the page and look at the issue before you press again.'
} as const;

// How a row closes its issue: work that is there is done, and what something else took over is not planned
export const CLOSES_AS: Readonly<Record<Closing['as'], ClosedAs>> = {
	done: 'done',
	replaced: 'not planned',
	doubled: 'not planned'
};

const CLOSE_LEAD: Readonly<Record<Closing['as'], string>> = {
	done: 'Closing this as done.',
	replaced: 'Closing this as not planned, as something else replaced it.',
	doubled: 'Closing this as not planned, as another issue covers it.'
};

// The comment a Close starts from, which the person may change: how it is closed, then the Shortlist's reason
export const closeComment = (row: Closing): string =>
	`${CLOSE_LEAD[row.as]} ${sentence(row.why.trim())}`.trim();

// A row to close, as the page keys its press: `<shortlist>#<issue>`
export const closeKey = (shortlist: string, issue: ItemId) => `${shortlist}#${issue}`;

// What the page knows of the presses on Close while it runs, by the row's key: those in flight, those whose comment was posted and whose issue then stayed open, with why, and when it closed each issue it closed
export interface ClosePresses {
	readonly closing: Set<string>;
	readonly half: Map<string, string>;
	readonly closed: Map<string, Date>;
}

export const noClosePresses = (): ClosePresses => ({
	closing: new Set(),
	half: new Map(),
	closed: new Map()
});

// Whether the Tracker can close an issue from the page, else why not, and the presses so far
export interface ShortlistClosing {
	readonly can: true | string;
	readonly presses: ClosePresses;
}

export const NO_CLOSER = 'This page writes nothing to the Tracker';

// What the page knows now, which the rows are held against.
export interface ShortlistNow {
	readonly now: Date;
	// undefined on a page that reads no Tracker
	readonly tracker: TrackerLists | undefined;
	// a repo's pull requests as its Code host last gave them, by the repo's name; null when none were read
	readonly pullsOf: (repo: string) => PullsCache | null;
	// the repo a Feature builds in: the Home repo, unless the Feature names another
	readonly repoOf: (feature: ItemId) => string;
	readonly links: Links;
	readonly standingOf: (feature: ItemId) => Standing | null;
	// Give the Go as the rest of the page draws it
	readonly giveGo: (issue: { readonly id: ItemId; readonly title: string }) => Html;
	readonly closing: ShortlistClosing;
}

export const NOTHING_KNOWN: ShortlistNow = {
	now: new Date(0),
	tracker: undefined,
	pullsOf: () => null,
	repoOf: () => '',
	links: NO_LINKS,
	standingOf: () => null,
	giveGo: () => html``,
	closing: { can: NO_CLOSER, presses: noClosePresses() }
};

// What a row's issue or pull request came to since the Shortlist was made. `unread`: the page can't tell, and why.
type Since =
	| { readonly kind: 'merged' | 'closed' }
	| { readonly kind: 'unread'; readonly why: string }
	| { readonly kind: 'changed'; readonly how: readonly string[] };

const RUN = html`<code>nightjar shortlist</code>`;

const count = (n: number, one: string, many = `${one}s`) => `${String(n)} ${n === 1 ? one : many}`;

export const sentence = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`);

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

// What a chip's edge says to the eye, for a screen reader
const COLON = html`<span class="sr">:</span>`;

// A time in the reader's words, or the file's own where it is none.
function timeHtml(at: string, format: Intl.DateTimeFormatOptions): Html {
	const t = Date.parse(at);
	const words = Number.isNaN(t) ? at : new Date(t).toLocaleString('en-US', format);
	return html`<time datetime="${escape(at)}">${escape(words)}</time>`;
}

const DAY = { year: 'numeric', month: 'short', day: 'numeric' } as const;
const MINUTE = { ...DAY, hour: '2-digit', minute: '2-digit' } as const;

// Whether `at` is later than the Shortlist, so what was read then can say what changed since.
const after = (at: string | undefined, s: ShortlistFile) =>
	Date.parse(at ?? '') >= Date.parse(s.at);

const finished = (s: ShortlistFile) => [
	...s.pulls.filter((p) => p.standing.kind === 'ready'),
	...s.pulls.filter((p) => p.standing.kind === 'waiting')
];

// The issues of the newest Shortlist, for the next read of the Tracker; undefined with no Shortlist to ask about.
export function shortlistAsk(read: ShortlistRead): ShortlistAsk | undefined {
	if (read.kind !== 'read') return undefined;
	const s = read.plan;
	return {
		next: s.next.map((r) => r.issue),
		others: [
			...s.close.map((r) => r.issue),
			...finished(s).flatMap((p) => (p.feature === null ? [] : [p.feature]))
		]
	};
}

// The ranked issues the last read of the Tracker found open, with nothing lacking for a run to build them and no run on them, which the page offers Give the Go on.
export const buildableIssues = (tracker: TrackerLists | undefined): ReadonlySet<ItemId> =>
	new Set(
		[...(tracker?.last?.shortlisted ?? [])].flatMap(([id, item]) =>
			item.lacks?.length === 0 && !item.signals.includes('working') ? [id] : []
		)
	);

// The Tracker's read of the Shortlist's issues, where it is later than the Shortlist.
function readSince(
	s: ShortlistFile,
	now: ShortlistNow
): ReadonlyMap<ItemId, ShortlistedItem> | null {
	const last = now.tracker?.last ?? null;
	return last !== null && after(last.at, s) ? (last.shortlisted ?? null) : null;
}

// Whether a pull request of the Feature merged since, in the repo it builds in or one the Shortlist found its pull request in: a closed Feature is on no list that says its repo.
const mergedSince = (feature: ItemId, s: ShortlistFile, now: ShortlistNow) => {
	const found = s.pulls.filter((p) => p.feature === feature).map((p) => p.repo);
	return [...new Set([now.repoOf(feature), ...found])].some((repo) =>
		Object.values(now.pullsOf(repo)?.settled ?? {}).some(
			(p) => p.feature === feature && p.state === 'merged' && after(p.at, s)
		)
	);
};

const SIGNAL_GIVEN: Readonly<Record<Signal, string>> = {
	go: 'it was given the Go',
	ready: 'it was marked ready to build',
	working: 'a run took it',
	needsInfo: 'it needs info now',
	human: 'it needs a person now',
	explore: 'it was given to an Exploration'
};

const sameWords = (a: readonly string[], b: readonly string[]) =>
	a.length === b.length && [...a].sort().join('\n') === [...b].sort().join('\n');

const sameTime = (a: string, b: string) => a === b || Date.parse(a) === Date.parse(b);

// What differs between an issue as the Shortlist read it and as it is now, each a clause of its own; empty when nothing does.
export function issueChanges(then: Row['state'], now: ShortlistedItem): string[] {
	const given = now.signals.filter((s) => !then.signals.includes(s));
	const taken = then.signals.filter((s) => !now.signals.some((n) => n === s));
	const how = given.map((s) => SIGNAL_GIVEN[s]);
	if (given.length === 0 && taken.length > 0) how.push('a Signal was taken off it');
	const { state } = now;
	if (state === undefined) return how;
	if (state.milestone !== then.milestone)
		how.push(
			state.milestone === null
				? 'it left its milestone'
				: `it moved to the milestone ${state.milestone}`
		);
	// a Signal is a label on some Trackers, and is said above
	if (how.length === 0 && !sameWords(state.labels, then.labels)) how.push('its labels changed');
	const open = new Map(state.tickets.map((t) => [t.id, t.updatedAt]));
	const gone = then.tickets.filter((t) => !open.has(t.id)).length;
	const moved = then.tickets.filter((t) => {
		const at = open.get(t.id);
		return at !== undefined && !sameTime(at, t.updatedAt);
	}).length;
	const added = state.tickets.filter((t) => !then.tickets.some((o) => o.id === t.id)).length;
	if (gone > 0) how.push(`${count(gone, 'Ticket')} closed or left it`);
	if (added > 0) how.push(`${count(added, 'Ticket')} came to it`);
	if (moved > 0) how.push(`${count(moved, 'Ticket')} changed`);
	if (how.length === 0 && !sameTime(state.updatedAt, then.updatedAt))
		how.push('it was edited or commented on');
	return how;
}

function issueSince(row: Row, s: ShortlistFile, now: ShortlistNow): Since | null {
	if (mergedSince(row.issue, s, now)) return { kind: 'merged' };
	const read = readSince(s, now);
	if (read === null) return null;
	const item = read.get(row.issue);
	if (item === undefined)
		return { kind: 'unread', why: 'The Tracker could not say how it stands now.' };
	if (item.closed) return { kind: 'closed' };
	const how = issueChanges(row.state, item);
	return how.length === 0 ? null : { kind: 'changed', how };
}

// The things a pull request waits on that the page reads again every minute, and what it says when one came or went.
const FACTS = [
	{ fact: 'pullChecks', came: 'its Pull checks are red', went: 'its Pull checks are green' },
	{ fact: 'conflict', came: 'it conflicts with its base', went: 'its conflict is gone' },
	{ fact: 'changes', came: 'changes were requested', went: 'its request for changes is answered' }
] as const satisfies readonly { fact: keyof Pull['showed']; came: string; went: string }[];

// Held against what the Code host showed then, never against what the row waits on: that also holds what the last hand-back asked, which may have been settled before the Shortlist.
function factsSince(pull: Pull, open: PullsCache['open'][number]): string[] {
	const stands: Pull['showed'] = {
		// checks that run again are neither red nor green
		pullChecks:
			open.checks === undefined || open.checks === 'running' ? undefined : open.checks === 'red',
		conflict: open.conflict,
		changes: open.changes === true
	};
	return FACTS.flatMap(({ fact, came, went }) => {
		const [had, has] = [pull.showed[fact], stands[fact]];
		// what the Code host did not say, then or now, tells of no change
		if (had === undefined || has === undefined || has === had) return [];
		return [has ? came : went];
	});
}

// What a run or a person did with a pull request's Feature. A Stranded one carries `working` already, so a run took it again only where a Slot holds it.
function featureSince(pull: Pull, feature: ShortlistedItem, now: ShortlistNow): string[] {
	const has = (signal: Signal) => feature.signals.includes(signal);
	const had = (signal: Signal) => pull.signals.includes(signal);
	const held = pull.feature !== null && now.standingOf(pull.feature) === 'building';
	return [
		...(has('go') && !had('go') ? ['its Feature was given the Go'] : []),
		...(has('working') && (!had('working') || held) ? ['a run took its Feature'] : [])
	];
}

function pullSince(pull: Pull, s: ShortlistFile, now: ShortlistNow): Since | null {
	const pulls = now.pullsOf(pull.repo);
	const settled = pulls?.settled[pull.url];
	if (settled !== undefined) return { kind: settled.state };
	const feature = pull.feature === null ? undefined : readSince(s, now)?.get(pull.feature);
	const how = feature === undefined ? [] : featureSince(pull, feature, now);
	const read = pulls !== null && after(pulls.readAt, s);
	if (read) {
		const open = pulls.open.find((p) => p.url === pull.url);
		if (open === undefined) return { kind: 'closed' };
		how.push(...factsSince(pull, open));
	}
	if (feature?.closed === true) return { kind: 'closed' };
	if (how.length > 0) return { kind: 'changed', how };
	return read
		? null
		: {
				kind: 'unread',
				why: 'The page has not read its repo’s pull requests since, so it may have merged or changed.'
			};
}

const SINCE_WORDS: Readonly<Record<Since['kind'], string>> = {
	merged: 'Merged since',
	closed: 'Closed since',
	changed: 'Changed since',
	unread: 'Not read'
};

function sinceHtml(since: Since | null): Html {
	if (since === null) return html``;
	const words =
		since.kind === 'changed'
			? html`${COLON} ${escape(sentence(capital(since.how.join(', '))))}`
			: since.kind === 'unread'
				? html`${COLON} ${escape(since.why)}`
				: html``;
	return html`<p class="slsince" data-since="${since.kind}"><b>${escape(SINCE_WORDS[since.kind])}</b>${words}</p>`;
}

const isOver = (since: Since | null) => since?.kind === 'merged' || since?.kind === 'closed';

// A row's list item: what was settled since steps back.
const rowHtml = (since: Since | null, kind: 'pull' | 'next' | 'close', body: Html): Html =>
	html`<li class="slrow" data-row="${kind}"${isOver(since) ? html` data-over` : html``}>${body}</li>`;

// One finished pull request: its title, or that none is known, opens it, over the whole row.
function pullHtml(pull: Pull, since: Since | null, links: Links): Html {
	const name = pull.title ?? 'Title not known';
	const title = safeUrl(pull.url)
		? html`<a class="slopen" href="${escape(pull.url)}" ${EXTERNAL}>${escape(name)}<span class="slaway" aria-hidden="true"></span></a>`
		: escape(name);
	const of = pull.feature === null ? html`` : html`, of Feature ${idHtml(pull.feature, links)}`;
	return rowHtml(
		since,
		'pull',
		html`<div class="slbody"><h4>${title}</h4>${sinceHtml(since)}<p class="meta">Pull request #${pull.number} in ${escape(pull.repo)}${of}</p>${standingHtml(pull, since)}</div>`
	);
}

// How it stood when the Shortlist was made: nothing for one that is over, and in the past for one that changed or that the page has not read since.
function standingHtml(pull: Pull, since: Since | null): Html {
	if (isOver(since)) return html``;
	const waits = pull.standing.kind === 'waiting' ? sentence(pull.standing.for.join('; ')) : null;
	if (since !== null) {
		const stood = waits === null ? 'ready to merge.' : `waiting on you: ${waits}`;
		return html`<p class="slwhy"><b>When the Shortlist was made:</b> ${escape(stood)}</p>`;
	}
	return waits === null
		? html`<p class="slwhy"><b>Ready to merge.</b></p>`
		: html`<p class="slwhy"><b>Waits on you.</b> ${escape(waits)}</p>`;
}

// The issue's id and title, which open it on the Tracker, and whose words the title is where its author is not trusted.
function titleHtml(row: Row, links: Links): Html {
	const by = row.author === '' ? 'a deleted account' : row.author;
	const stranger = row.trusted
		? html``
		: html`<p class="slstranger"><b>Not trusted</b>${COLON} The title is ${escape(by)}’s own text.</p>`;
	const words = html`<span class="slid">${escape(namedId(row.issue, links))}</span> ${escape(row.title)}`;
	const href = links.issue(row.issue);
	const title =
		href === null ? words : html`<a class="ext" href="${escape(href)}" ${EXTERNAL}>${words}</a>`;
	return html`<h4>${title}</h4>${stranger}`;
}

// What the ranking stands on: this machine's own count of what went wrong and what it cost, then the milestone.
function evidenceHtml(row: Row): Html {
	const { evidence: e } = row;
	const { milestone } = row.state;
	const recorded =
		e === null
			? html`<b>No evidence.</b> This machine recorded no Build of it that failed or was handed back.`
			: html`${escape(count(e.handedBack, 'Build'))} handed back, ${e.failed} failed, <b>${escape(dollars(e.costUsd))}</b> spent, ${timeHtml(e.since, DAY)} to ${timeHtml(e.until, DAY)}.`;
	return html`<dl class="slfacts"><div><dt>Recorded</dt><dd>${recorded}</dd></div><div><dt>Milestone</dt><dd>${escape(milestone ?? 'none')}</dd></div></dl>`;
}

// Whether a ranked issue can be built now: Give the Go, what it lacks, or that it has the Go already. Nothing for one that is over, or that what changed since already says.
function moveHtml(row: Ranked, since: Since | null, s: ShortlistFile, now: ShortlistNow): Html {
	if (isOver(since)) return html``;
	const said = (words: Html) => html`<p class="sllacks">${words}</p>`;
	const saidAbove = (signal: Signal) =>
		since?.kind === 'changed' && since.how.includes(SIGNAL_GIVEN[signal]);
	const item = readSince(s, now)?.get(row.issue);
	const standing = now.standingOf(row.issue);
	if (standing === 'building' || item?.signals.includes('working') === true)
		return saidAbove('working') ? html`` : said(html`A run builds it now.`);
	if (standing === 'queue' || item?.signals.includes('go') === true)
		return saidAbove('go') ? html`` : said(html`It has the Go.`);
	const lacks = item?.lacks;
	if (lacks !== undefined && lacks.length > 0) {
		const why = lacks.map((l) => sentence(`It ${l}`)).join(' ');
		return said(html`<b>Can't be built yet.</b> ${escape(why)}`);
	}
	const go = html`<div class="act-row">${now.giveGo({ id: row.issue, title: row.title })}</div>`;
	// a row marked Not read already says the page could not tell
	return lacks === undefined && since?.kind !== 'unread'
		? html`${said(html`The page has not checked whether a run would build it.`)}${go}`
		: go;
}

function nextHtml(row: Ranked, rank: number, s: ShortlistFile, now: ShortlistNow): Html {
	const since = issueSince(row, s, now);
	return rowHtml(
		since,
		'next',
		html`<span class="slrank"><span class="sr">Rank </span>${rank}</span><div class="slbody">${titleHtml(row, now.links)}${sinceHtml(since)}<p class="slwhy">${escape(row.reason)}</p>${evidenceHtml(row)}${moveHtml(row, since, s, now)}</div>`
	);
}

const LOOKS: Readonly<Record<Closing['as'], string>> = {
	done: 'Looks done',
	replaced: 'Looks replaced',
	doubled: 'Looks doubled'
};

// Whether the page closed the issue and has not read the Tracker since, so the row says it is closed before that read does; the read counts once it is later, as a person may open the issue again
function closedHere(key: string, now: ShortlistNow): boolean {
	const at = now.closing.presses.closed.get(key);
	if (at === undefined) return false;
	const read = Date.parse(now.tracker?.last?.at ?? '');
	return Number.isNaN(read) || read < at.getTime();
}

// Why the row has no Close, in words, or null where it has one. The page closes only an issue it can tell has not changed since the Shortlist was made.
function noClose(row: Closing, since: Since | null, s: ShortlistFile, now: ShortlistNow) {
	const { can } = now.closing;
	if (can !== true) return sentence(can);
	if (since?.kind === 'changed') return 'Read what changed before you close it.';
	const item = readSince(s, now)?.get(row.issue);
	if (item === undefined)
		return 'The page has not read how it stands now, so it can’t close it yet.';
	return item.state === undefined
		? 'This Tracker does not say when an issue last changed, so the page can’t close it.'
		: null;
}

// Close, with the comment it will post in a form the button opens: the form's own button is the second press. Where the page cannot close the issue, why, and a link to it on the Tracker.
function closingHtml(
	row: Closing,
	key: string,
	name: string,
	since: Since | null,
	s: ShortlistFile,
	now: ShortlistNow
): Html {
	const named = escape(namedId(row.issue, now.links));
	const id = escape(`close-${encodeURIComponent(key)}`);
	const result = (said: string | undefined) =>
		said === undefined
			? html`<p class="fresult" id="${id}-said" data-slresult="${escape(key)}" hidden></p>`
			: html`<p class="fresult" id="${id}-said" data-slresult="${escape(key)}" data-ok="false">${escape(CLOSE_WORDS.failed)}: ${escape(said)}</p>`;
	if (isOver(since)) return result(undefined);
	const href = now.links.issue(row.issue);
	const elsewhere =
		href === null
			? html`Close ${named} on the Tracker if you agree.`
			: html`<a class="ext" href="${escape(href)}" ${EXTERNAL}>Close ${named} on ${escape(now.links.tracker ?? 'the Tracker')}</a> if you agree.`;
	const half = now.closing.presses.half.get(key);
	if (half !== undefined) return html`${result(half)}<p class="sllacks">${elsewhere}</p>`;
	const lacks = noClose(row, since, s, now);
	if (lacks !== null)
		return html`${result(undefined)}<p class="sllacks">${escape(lacks)} ${elsewhere}</p>`;
	const as = CLOSES_AS[row.as];
	const tickets = row.state.tickets.length;
	const stay =
		tickets === 0
			? ''
			: ` Its ${count(tickets, 'open Ticket')} ${tickets === 1 ? 'stays' : 'stay'} open.`;
	return html`<div class="slclose"><div class="act-row"><button type="button" class="fact" data-slask="${escape(key)}" aria-expanded="false" aria-controls="${id}" aria-label="Close ${named}: ${escape(row.title)}">Close</button></div><form class="slform" id="${id}" data-slform="${escape(key)}" data-shortlist-name="${escape(name)}" data-issue="${escape(row.issue)}" hidden><label for="${id}-comment">Comment to post on ${named}</label><textarea id="${id}-comment" name="comment" rows="4" aria-describedby="${id}-does ${id}-said">${escape(closeComment(row))}</textarea><p class="meta" id="${id}-does">Posts this comment, then closes ${named} as ${escape(as)}.${escape(stay)} Escape leaves it open.</p><div class="act-row"><button type="submit" class="fact" data-armed="true" data-slsend="Comment and close as ${escape(as)}">Comment and close as ${escape(as)}</button><button type="button" class="fact" data-slleave="${escape(key)}">Leave it open</button></div></form></div>${result(undefined)}`;
}

function closeHtml(row: Closing, name: string, s: ShortlistFile, now: ShortlistNow): Html {
	const key = closeKey(name, row.issue);
	const since: Since | null = closedHere(key, now) ? { kind: 'closed' } : issueSince(row, s, now);
	return rowHtml(
		since,
		'close',
		html`<div class="slbody" data-slrow="${escape(key)}" tabindex="-1">${titleHtml(row, now.links)}${sinceHtml(since)}<p class="slwhy"><b>${escape(LOOKS[row.as])}.</b> ${escape(row.why)}</p>${closingHtml(row, key, name, since, s, now)}</div>`
	);
}

// Why the rows can't say what changed since, or can say only part of it; null where they can say it all.
function blindTo(s: ShortlistFile, now: ShortlistNow): string | null {
	if (s.next.length === 0 && s.close.length === 0) return null;
	const { tracker } = now;
	if (tracker === undefined)
		return 'This page reads no Tracker, so it can’t say which issues have changed since.';
	const { last, fault } = tracker;
	if (last === null || !after(last.at, s))
		return fault === null
			? 'The Tracker has not been read since, so no issue is marked as changed yet.'
			: 'The Tracker could not be read since, so an issue may have changed with no mark here.';
	if (last.shortlisted === undefined)
		return 'The Tracker could not say how these issues stand now, so one may have changed with no mark here.';
	return [...last.shortlisted.values()].some((i) => i.state !== undefined)
		? null
		: 'This Tracker does not say when an issue last changed, so only a closed issue and a new Signal are marked.';
}

function headHtml(s: ShortlistFile, now: ShortlistNow): Html {
	const age = Date.parse(s.at);
	const old = Number.isNaN(age) ? html`` : html`, ${escape(ago(now.now.getTime() - age))}`;
	const rows = [
		...finished(s).map((p) => pullSince(p, s, now)),
		...[...s.next, ...s.close].map((r) => issueSince(r, s, now))
	];
	const changed = rows.filter((r) => r !== null && r.kind !== 'unread').length;
	// a new one costs money, so it is suggested once half the rows no longer stand
	const again = changed * 2 >= rows.length ? html` Run ${RUN} for a new one.` : html``;
	const stale =
		changed === 0
			? html``
			: html`<p class="slede"><b>${changed} of ${escape(count(rows.length, 'row'))}</b> closed, merged or changed since.${again}</p>`;
	const blind = blindTo(s, now);
	return html`<div class="slhead"><h2 class="sr">Shortlist</h2><ul class="slmade" aria-label="How the Shortlist was made"><li>made <b>${timeHtml(s.at, MINUTE)}</b>${old}</li><li>cost <b>${escape(dollars(s.costUsd))}</b></li></ul>${s.summary === '' ? html`` : html`<p class="slsummary">${escape(s.summary)}</p>`}${stale}${blind === null ? html`` : html`<p class="slede">${escape(blind)}</p>`}</div>`;
}

// Under the last list: whose words and counts these are, and the file they come from.
const footHtml = (name: string): Html =>
	html`<p class="meta slede slfoot">What stands under Recorded is Nightjar's own count; the reasons are the Session's. It is advice: you give the Go, and you close an issue. From <code>${escape(shortlistFile(name))}</code>.</p>`;

const section = (key: string, title: string, note: string, body: Html): Html =>
	html`<section data-shortlist="${escape(key)}" aria-labelledby="shortlist-${escape(key)}"><h3 id="shortlist-${escape(key)}">${escape(title)} <small>${escape(note)}</small></h3>${body}</section>`;

const none = (words: string) => html`<p class="empty">${escape(words)}</p>`;

function finishedHtml(s: ShortlistFile, now: ShortlistNow): Html {
	const pulls = finished(s);
	const building = s.pulls.length - pulls.length;
	const more = [
		...(building === 0
			? []
			: [
					`${count(building, 'more pull request is', 'more pull requests are')} still Nightjar's to work on.`
				]),
		...(s.pullsUnread.length === 0
			? []
			: [
					`Not listed, as the Code host can't list their pull requests: ${s.pullsUnread.join(', ')}.`
				])
	];
	const rows =
		pulls.length === 0
			? none('No finished pull request waited on you.')
			: html`<ul class="slrows">${joinHtml(pulls.map((p) => pullHtml(p, pullSince(p, s, now), now.links)))}</ul>`;
	return section(
		'finished',
		'Finished work',
		'merge or settle this first',
		html`${rows}${more.length === 0 ? html`` : html`<p class="meta slede">${escape(more.join(' '))}</p>`}`
	);
}

// What Nightjar left out of the Session's answer, folded away.
function droppedHtml(name: string, s: ShortlistFile, links: Links): Html {
	if (s.dropped.length === 0) return html``;
	const key = escape(`${name}-dropped`);
	const known = new Set([...s.next, ...s.close].map((r) => r.issue));
	const items = s.dropped.map(
		(d) =>
			html`<li><b>${escape(known.has(d.issue) ? namedId(d.issue, links) : d.issue)}</b>: ${escape(d.why)}</li>`
	);
	return html`<details class="sldropped" data-key="${key}"><summary data-fold="${key}">${escape(count(s.dropped.length, 'proposal'))} left out</summary><ul>${joinHtml(items)}</ul></details>`;
}

// The Shortlist tab: the newest Shortlist, or that there is none yet and the command that makes one, or why the newest cannot be read.
export function shortlistTab(read: ShortlistRead, now: ShortlistNow = NOTHING_KNOWN): Html {
	const bare = html`<h2 class="sr">Shortlist</h2>`;
	if (read.kind === 'none')
		return html`<div class="shortlist">${bare}<p class="empty">No Shortlist yet. Run ${RUN} to have one read-only Session read the open issues and say what to do next; the newest shows here once it is written.</p></div>`;
	if (read.kind === 'unreadable')
		return html`<div class="shortlist">${bare}<p class="slfault"><span>The newest Shortlist cannot be read: ${escape(sentence(read.why))} Run ${RUN} again to write a new one.</span></p></div>`;
	const s = read.plan;
	const next =
		s.next.length === 0
			? none('No issue was ranked.')
			: html`<ol class="slrows">${joinHtml(s.next.map((r, i) => nextHtml(r, i + 1, s, now)))}</ol>`;
	const close =
		s.close.length === 0
			? none('No issue looked done, replaced or doubled.')
			: html`<ul class="slrows">${joinHtml(s.close.map((r) => closeHtml(r, read.name, s, now)))}</ul>`;
	return html`<div class="shortlist">${headHtml(s, now)}${finishedHtml(s, now)}${section('next', 'Build next', 'the first one first', next)}${section('close', 'Look done, replaced or doubled', 'close each if you agree', close)}${droppedHtml(read.name, s, now.links)}${footHtml(read.name)}</div>`;
}

// The page script's half of Close, src/browser/shortlist.ts, with where a press posts and its words written ahead of it.
export const SHORTLIST_SCRIPT = joinScripts(
	serverValues({ SHORTLIST_CLOSE_PATH, CLOSE_WORDS }),
	browserScript('shortlist')
);
