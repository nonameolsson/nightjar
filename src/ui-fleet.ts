// The Fleet (GLOSSARY.md): the view of `nightjar ui` that lists the Builds of every repo the person's run builds in, under a health strip, beside the Board, the Table and the Overview: a shelf per repo, one line per Feature with its Builds as a run of marks, and beneath each line its history, a row per Build that says what it is and where it stands and links to its Logbook, its draft pull request, and while it builds its branch's compare view. Where the page can write to the Tracker, a line also offers Stop, Give the Go and Take over on its latest Build (src/ui-fleet-actions.ts), each the person's own press.
import type { Build, BuildKind, BuildState } from './builds.js';
import type { ReleaseState } from './code-host.js';
import { escapeHtml as escape } from './markdown.js';
import { DEFAULT_COSTLY_SHARE, DEFAULT_STUCK_MINUTES } from './person-config.js';
import { sameRepo } from './repo-line.js';
import type { Standing } from './standing.js';
import type { ChecksWord, DraftWord, SweepRead, SweepRow, SweepsKnown } from './ui-sweeps.js';
import {
	ACTION_PATH,
	ACTION_WORDS,
	FLEET_ACTIONS,
	offeredActions,
	type ActionContext,
	type RowContext
} from './ui-fleet-actions.js';
import { EXTERNAL, featureHref, idHtml, safeUrl, type Links } from './ui-links.js';
import { keyOf } from './ui-map.js';
import { dollars, elapsed, idText, ordinal } from './view-text.js';

const STAMP: Intl.DateTimeFormatOptions = {
	month: 'short',
	day: 'numeric',
	hour: '2-digit',
	minute: '2-digit'
};

// A moment, with its day, as Logbooks and Builds reach back past today
export const stampHtml = (iso: string) => {
	const when = new Date(iso);
	const text = Number.isNaN(when.getTime()) ? iso : when.toLocaleString([], STAMP);
	return `<time datetime="${escape(iso)}">${escape(text)}</time>`;
};

// The same words the Logbook's map uses for a piece of work
const KIND_WORDS: Readonly<Record<BuildKind, string>> = {
	// "From the Go", not "Build", so the cell does not read "Build 4th Build"
	build: 'From the Go',
	pullCheckFix: 'Pull-check fix',
	conflictFix: 'Conflict fix',
	feedbackRound: 'Feedback round'
};

export const BUILD_STATE_WORDS: Readonly<Record<BuildState, string>> = {
	queued: 'Queued',
	building: 'Building',
	handedBack: 'Handed back',
	draftOpened: 'Draft opened',
	failed: 'Failed',
	stopped: 'Stopped',
	paused: 'Paused'
};

// The anchor of a Build in its Feature's Logbook page: the Logbook numbers the Builds as the Fleet does
export const buildAnchor = (nth: number) => `build-${String(nth)}`;

// Why a repo of the Fleet lists no Builds from its .factory/: its folder is gone from disk (`missing`), its .factory/ could not be read (`unreadable`), or the run has not fetched it yet and only a Feature of the Tracker names it (`unfetched`). The Queued Builds the Tracker names stay in every case.
export type RepoProblem = 'missing' | 'unreadable' | 'unfetched';

// One repo the Fleet lists: the Home repo, or another the run has built in or a Feature is queued for.
export interface FleetRepo {
	// as its Code host names it
	readonly name: string;
	// where its .factory/ is; null for a repo never fetched
	readonly root: string | null;
	// the repo `nightjar ui` was started in, whose Logbook pages the page serves
	readonly home: boolean;
	readonly problem: RepoProblem | null;
	// a branch's compare view on this repo's own Code host; null where the page has none
	readonly compare: Links['compare'];
	readonly builds: readonly Build[];
	// what its Sessions cost on the local day of the Fleet's `now`
	readonly spentTodayUsd: number;
	// each of its Features' Standing, as every view reads it; null for a Feature the page cannot place
	readonly standingOf: (feature: string) => Standing | null;
}

// The person's two limits (their own config, beside `parallel`): how long a Building Build may write nothing before it is Stuck, and what share of its cap its running work may pass before it is Costly.
export interface FleetLimits {
	readonly stuckMs: number;
	readonly costlyShare: number;
}

export const DEFAULT_FLEET_LIMITS: FleetLimits = {
	stuckMs: DEFAULT_STUCK_MINUTES * 60_000,
	costlyShare: DEFAULT_COSTLY_SHARE
};

export interface FleetInput {
	readonly repos: readonly FleetRepo[];
	readonly standingWords: Readonly<Record<Standing, string>>;
	readonly links: Links;
	readonly now: Date;
	readonly limits: FleetLimits;
	// the Sweeps as the last read left them, each drawn as a grid of its Features, one row per repo; left out, the Fleet has none
	readonly sweeps?: SweepsKnown;
	// each Feature's title as the page knows it, the Tracker's last read included, for a Build that recorded none; left out, such a Build is named by its id
	readonly titles?: ReadonlyMap<string, string>;
	// present where the page can put a Signal on a Feature: the Features that carry the Go, which Give the Go is not offered on. Left out, the lines offer no action.
	readonly actions?: { readonly goes: ReadonlySet<string> };
}

// The name a line gives its Feature: the title its Build recorded, else the one the page knows from the Tracker, else its id, so a Feature never reads as a word that is not its name
function titleOf(feature: string, recorded: string | null, input: FleetInput): string {
	if (recorded !== null && recorded !== '') return recorded;
	return input.titles?.get(feature) ?? idText(feature);
}

// What is wrong with a Building Build: Stuck (it has written no Logbook entry and no Transcript line for the person's set time, so a long Build that moves is never) or Costly (its running work's Sessions passed the person's set share of their cap).
export type Trouble = 'stuck' | 'costly';

const TROUBLE_WORDS: Readonly<Record<Trouble, string>> = { stuck: 'Stuck', costly: 'Costly' };

// The troubles of a Build at `now`, Stuck first. Only a Build in a Slot has any; a Build with no time or cost to go by has none.
export function troublesOf(b: Build, now: Date, limits: FleetLimits): Trouble[] {
	if (b.state !== 'building') return [];
	const troubles: Trouble[] = [];
	const idle = b.lastActivityAt === null ? NaN : now.getTime() - Date.parse(b.lastActivityAt);
	if (idle >= limits.stuckMs) troubles.push('stuck');
	if (b.sessionUsd !== null && b.capUsd !== null && b.sessionUsd > limits.costlyShare * b.capUsd)
		troubles.push('costly');
	return troubles;
}

// a Build and the repo it belongs to, with what is wrong with it
interface Line {
	readonly repo: FleetRepo;
	readonly build: Build;
	readonly troubles: readonly Trouble[];
}

// Where a Line sits: Failed, Handed back, Stuck, Costly, Building, Queued, then the rest.
function rank({ build: b, troubles }: Line): number {
	if (b.state === 'failed') return 0;
	if (b.state === 'handedBack') return 1;
	if (troubles.includes('stuck')) return 2;
	if (troubles.includes('costly')) return 3;
	if (b.state === 'building') return 4;
	return b.state === 'queued' ? 5 : 6;
}

// Problems first: Failed, Handed back, Stuck, Costly, Building, Queued, then the rest. Within each the latest to begin first, but the Queued in the order the Queue holds them.
function ordered(lines: readonly Line[]): Line[] {
	const began = (b: Build) => Date.parse(b.startedAt ?? '') || 0;
	return [...lines].sort((a, b) => {
		const by = rank(a) - rank(b);
		if (by !== 0 || a.build.state === 'queued') return by;
		return began(b.build) - began(a.build) || b.build.nth - a.build.nth;
	});
}

// The words of a trouble's tooltip: static between events, so the page does not change with the clock
function troubleTitle(t: Trouble, b: Build, input: FleetInput): string {
	if (t === 'stuck')
		return `No Logbook entry or Transcript line for ${elapsed(input.limits.stuckMs)} or more`;
	return `The running work has cost about ${dollars(b.sessionUsd ?? 0)} of its ${dollars(b.capUsd ?? 0)} cap, the Session in flight estimated from its Transcript: more than ${String(Math.round(input.limits.costlyShare * 100))}%`;
}

// A Build's state with its mark, and a trouble beside it with a mark of its own shape and its word, so no trouble is told by its hue alone
function stateHtml(b: Build, troubles: readonly Trouble[], input: FleetInput): string {
	const trouble = troubles
		.map(
			(t) =>
				` <span class="trouble" data-trouble="${t}" title="${escape(troubleTitle(t, b, input))}"><i class="tmark" data-trouble="${t}" aria-hidden="true"></i>${TROUBLE_WORDS[t]}</span>`
		)
		.join('');
	return `<span class="bmark" data-bstate="${b.state}" aria-hidden="true"></span>${BUILD_STATE_WORDS[b.state]}${trouble}`;
}

// A Feature's Logbook page in its own repo: the Home repo's at `/features/<id>`, another's with that repo named, which the page reads from its recorded root. None for a repo whose .factory/ the page cannot read.
export function logbookHref(repo: FleetRepo | undefined, feature: string): string | null {
	if (repo === undefined) return null;
	if (repo.home) return featureHref(feature);
	return repo.root === null || repo.problem !== null ? null : featureHref(feature, repo.name);
}

const outLink = (href: string, text: string, title: string) =>
	`<a class="act ext" href="${escape(href)}" ${EXTERNAL} title="${escape(title)}">${text}</a>`;

// The Actions cell of a Feature's line: a button for each action offered on its latest Build, and the place the press's result shows, which the page script fills (and fills again after a live swap)
function actionsCell(b: Build, title: string, context: ActionContext, at: RowContext): string {
	const id = idText(b.feature);
	const named = title === id ? id : `${id}, ${title}`;
	// Stop last, apart from Take over, so a press meant for one does not land on the other
	const offered = offeredActions(b, context, at).sort(
		(x, y) => Number(x === 'stop') - Number(y === 'stop')
	);
	const buttons = offered
		.map(
			(a) =>
				`<button type="button" class="fact${a === 'stop' ? ' stop' : ''}" data-faction="${a}" data-ftarget="${escape(b.feature)}" aria-label="${ACTION_WORDS[a].button} ${escape(named)}" title="${ACTION_WORDS[a].hint}">${ACTION_WORDS[a].button}</button>`
		)
		.join(' ');
	return `<td class="col-act"><div class="cell">${buttons}<span class="fresult" data-fresult role="status" hidden></span></div></td>`;
}

// One Feature in one repo: its Builds newest first, so the first is the latest, which its line speaks for and an action belongs to
interface Shelved {
	readonly key: string;
	readonly repo: FleetRepo;
	readonly lines: readonly Line[];
	readonly latest: Line;
}

// A Feature's Builds, one Shelved per Feature in each repo, in the problems-first order of their latest Builds
function shelve(lines: readonly Line[]): Shelved[] {
	const by = new Map<string, Line[]>();
	for (const l of lines) {
		// a repo name has no space, so the key splits back into its repo and Feature
		const key = `${l.repo.name} ${l.build.feature}`;
		by.set(key, [...(by.get(key) ?? []), l]);
	}
	const shelved = [...by].map(([key, own]): Shelved => {
		const newest = [...own].sort((a, b) => b.build.nth - a.build.nth);
		const latest = newest[0];
		if (latest === undefined) throw new Error(`no Build for ${key}`);
		return { key, repo: latest.repo, lines: newest, latest };
	});
	const order = ordered(shelved.map((s) => s.latest));
	return shelved.sort((a, b) => order.indexOf(a.latest) - order.indexOf(b.latest));
}

// When a Build ended: it began, then ran its time; none for one still in a Slot or waiting for one
function endedAt(b: Build): string | null {
	if (b.state === 'queued' || b.state === 'building' || b.startedAt === null) return null;
	const began = Date.parse(b.startedAt);
	if (Number.isNaN(began)) return null;
	return new Date(began + (b.durationMs ?? 0)).toISOString();
}

// What a Build is doing now, or why it ended as it did; a reason a newer Build of the same Feature gave already is named by that Build, so a repeated fault is read once
function saidHtml(b: Build, sameAs: number | null): string {
	if (b.state === 'building' && b.lastStep !== null)
		return `<code class="clip" title="${escape(b.lastStep)}">${escape(b.lastStep)}</code>`;
	if (b.reason === null) return '';
	if (sameAs !== null)
		return `<span class="clip same" title="${escape(b.reason)}">Same reason as the ${ordinal(sameAs)} Build</span>`;
	return `<span class="clip" title="${escape(b.reason)}">${escape(b.reason)}</span>`;
}

// One Build in its Feature's history: what kind it was, its state, its base, when it began, how long it ran, its cost, what it did or why it ended, and its links
function buildRow(
	{ repo, build: b, troubles }: Line,
	sameAs: number | null,
	standing: Standing | null,
	input: FleetInput
): string {
	const book = logbookHref(repo, b.feature);
	// a running Build counts in the browser, as the Table's does, so the row stays the same between events
	let time = '';
	if (b.state === 'building' && b.startedAt !== null)
		time = `<time data-since="${escape(b.startedAt)}"></time>`;
	else if (b.durationMs !== null) time = `<time class="took">${elapsed(b.durationMs)}</time>`;
	const out: string[] = [];
	if (book !== null)
		out.push(
			`<a class="act" href="${book}#${buildAnchor(b.nth)}" title="Open the Logbook at the ${ordinal(b.nth)} Build">Logbook</a>`
		);
	if (b.pullUrl !== null && safeUrl(b.pullUrl))
		out.push(outLink(b.pullUrl, 'pull request', 'Open the draft pull request'));
	// the branch is pushed to the Build's own repo, so its compare view is that repo's
	const compare =
		b.state === 'building' && b.branch !== null ? repo.compare(b.branch, b.base) : null;
	if (compare !== null) out.push(outLink(compare, 'compare', "Compare the Feature's branch"));
	return (
		`<tr data-bstate="${b.state}" data-kind="${b.kind}" data-repo="${escape(repo.name)}" data-feature="${escape(b.feature)}" data-nth="${String(b.nth)}"${troubles.length === 0 ? '' : ` data-trouble="${troubles.join(' ')}"`}${standing === null ? '' : ` data-standing="${standing}"`}>` +
		`<td class="col-kind">${KIND_WORDS[b.kind]} <small>${ordinal(b.nth)} Build</small></td>` +
		`<td class="col-bstate">${stateHtml(b, troubles, input)}</td>` +
		`<td class="col-base">${b.base === null ? '' : `<code>${escape(b.base)}</code>`}</td>` +
		`<td class="col-time">${b.startedAt === null ? '' : stampHtml(b.startedAt)}</td>` +
		`<td class="col-time">${time}</td>` +
		`<td class="cost">${b.state === 'queued' ? '' : dollars(b.costUsd)}</td>` +
		`<td class="col-outcome"><div class="cell">${saidHtml(b, sameAs)}</div></td>` +
		`<td class="col-links"><div class="cell">${out.join(' ')}</div></td>` +
		'</tr>'
	);
}

const BUILD_COLUMNS = [
	['', 'Build'],
	['', 'State'],
	['', 'Base'],
	['col-time', 'Started'],
	['col-time', 'Time'],
	['col-cost', 'Cost'],
	['', 'Doing now, or why it ended'],
	['', 'Links']
] as const;

// The most Builds a Feature's run of marks draws; the earlier ones are counted before it
const RUN_MARKS = 12;

// A Feature's Builds as a run of their state marks, oldest first and the latest ringed, each opening the Logbook at that Build, so the person reads how its Builds went before opening it. One Build draws none: its mark would repeat the state beside it.
function runHtml(s: Shelved): string {
	if (s.lines.length === 1) return '';
	const book = logbookHref(s.repo, s.latest.build.feature);
	const oldest = [...s.lines].reverse();
	const shown = oldest.slice(-RUN_MARKS);
	const earlier = oldest.length - shown.length;
	const marks = shown.map(({ build: b }) => {
		const latest = b === s.latest.build;
		const words = `${ordinal(b.nth)} Build, ${latest ? 'the latest, ' : ''}${KIND_WORDS[b.kind]}: ${BUILD_STATE_WORDS[b.state]}`;
		const last = latest ? ' data-last' : '';
		const mark = `<i class="bmark" data-bstate="${b.state}" aria-hidden="true"></i>`;
		return book === null
			? `<span class="bhit"${last} role="img" aria-label="${words}" title="${words}">${mark}</span>`
			: `<a class="bhit"${last} href="${book}#${buildAnchor(b.nth)}" aria-label="${words}" title="${words}">${mark}</a>`;
	});
	return `<span class="buildrun">${earlier === 0 ? '' : `<small>${String(earlier)} earlier</small>`}${marks.join('')}</span>`;
}

// One Feature's line on its repo's shelf: its latest Build's state with the button that opens its history, its id and title, the run of its Builds' marks, its Standing, when its latest Build ended or how long it runs, what all its Builds cost, and the actions on it; its history follows as a hidden row the page script opens.
function featureLines(
	s: Shelved,
	index: number,
	input: FleetInput,
	sweep: string | null,
	context: ActionContext | null,
	width: number
): string {
	const { repo, build: b, troubles } = s.latest;
	const standing = repo.standingOf(b.feature);
	const title = titleOf(b.feature, b.title, input);
	const book = logbookHref(repo, b.feature);
	const name =
		book === null
			? escape(title)
			: `<a class="open" href="${book}" title="Open the Logbook of ${escape(title)}">${escape(title)}</a>`;
	const count = s.lines.length === 1 ? '1 Build' : `${String(s.lines.length)} Builds`;
	const id = `fleet-builds-${String(index)}`;
	const toggle = `<button type="button" class="fopen" data-fopen="${escape(s.key)}" aria-expanded="false" aria-controls="${id}" aria-label="Show the ${count} of ${escape(title === idText(b.feature) ? title : `${idText(b.feature)}, ${title}`)}" title="Show its ${count}"></button>`;
	let time = '';
	if (b.state === 'building' && b.startedAt !== null)
		time = `running <time data-since="${escape(b.startedAt)}"></time>`;
	else {
		const ended = endedAt(b);
		if (ended !== null) time = stampHtml(ended);
	}
	// why a Failed or Handed back Build ended, else its kind when it is not a first Build from the Go
	const why = b.state === 'failed' || b.state === 'handedBack' ? b.reason : null;
	const subtitle =
		why !== null
			? `<small class="why" title="${escape(why)}">${escape(why)}</small>`
			: b.kind === 'build' && b.nth === 1
				? ''
				: `<small>${KIND_WORDS[b.kind]}, ${ordinal(b.nth)} Build</small>`;
	const spent = s.lines.reduce(
		(sum, l) => sum + (l.build.state === 'queued' ? 0 : l.build.costUsd),
		0
	);
	const bases = [...new Set(s.lines.flatMap((l) => (l.build.base === null ? [] : [l.build.base])))];
	// each Build names the newest Build that gave its reason before it, so a repeated fault is said once
	const firstWith = new Map<string, number>();
	const rows = s.lines.map((l) => {
		const reason = l.build.state === 'building' ? null : l.build.reason;
		const sameAs = reason === null ? null : (firstWith.get(reason) ?? null);
		if (reason !== null && sameAs === null) firstWith.set(reason, l.build.nth);
		return buildRow(l, sameAs, standing, input);
	});
	const head = BUILD_COLUMNS.map(
		([cls, n]) => `<th${cls === '' ? '' : ` class="${cls}"`}>${n}</th>`
	).join('');
	return (
		`<tr class="fline" data-fline="${escape(s.key)}" data-lstate="${b.state}" data-repo="${escape(repo.name)}" data-feature="${escape(b.feature)}" data-nth="${String(b.nth)}"${troubles.length === 0 ? '' : ` data-trouble="${troubles.join(' ')}"`}${needsYou(s.latest) ? ' data-need' : ''}${standing === null ? '' : ` data-standing="${standing}"`}${bases.length === 0 ? '' : ` data-bases="${escape(bases.join(' '))}"`}${b.startedAt === null ? '' : ` data-started="${escape(b.startedAt)}"`}${sweep === null ? '' : ` data-sweep="${escape(sweep)}"`}>` +
		`<td class="col-bstate"${b.reason === null || b.state === 'building' ? '' : ` title="${escape(b.reason)}"`}><div class="cell">${toggle}<span>${stateHtml(b, troubles, input)}</span></div></td>` +
		`<td>${idHtml(b.feature, input.links)}</td>` +
		`<td class="col-title"><div class="cell"><span class="clip" title="${escape(title)}">${name}</span>${subtitle}</div></td>` +
		`<td class="col-run">${runHtml(s)}</td>` +
		`<td${standing === null ? '' : ' class="col-state"'}>${standing === null ? '' : input.standingWords[standing]}</td>` +
		`<td class="col-time">${time}</td>` +
		`<td class="cost" title="What its ${count} cost">${dollars(spent)}</td>` +
		(context === null
			? ''
			: actionsCell(b, title, context, { latest: true, merged: standing === 'merged' })) +
		'</tr>' +
		`<tr class="fbuilds" data-fbuilds="${escape(s.key)}" id="${id}" hidden><td colspan="${String(width)}"><table class="builds" aria-label="The Builds of ${escape(idText(b.feature))}, newest first"><thead><tr>${head}</tr></thead><tbody>${rows.join('')}</tbody></table></td></tr>`
	);
}

const COLUMNS = [
	['', 'Latest Build'],
	['', 'Id'],
	['', 'Feature'],
	['', 'Its Builds'],
	['', 'Standing'],
	['col-time', 'Ended'],
	['col-cost', 'Cost']
] as const;

// the columns, with Actions last where the page offers them
const columnsOf = (input: FleetInput): readonly (readonly [string, string])[] =>
	input.actions === undefined ? COLUMNS : [...COLUMNS, ['col-act', 'Actions']];

// The Key holds only the trouble marks: the state chips already name each state beside its mark
const STATE_KEY = `<p class="legend fleetlegend"><span>A Build in a Slot that is:</span>${(
	Object.keys(TROUBLE_WORDS) as Trouble[]
)
	.map(
		(t) =>
			`<span><i class="tmark" data-trouble="${t}" aria-hidden="true"></i>${TROUBLE_WORDS[t]}</span>`
	)
	.join('')}</p>`;

const DAY_MS = 24 * 60 * 60_000;

// Whether a Build failed within the day before `now`: it ended when it began plus the time it ran.
function failedLately(b: Build, now: Date): boolean {
	if (b.state !== 'failed' || b.startedAt === null) return false;
	const ended = Date.parse(b.startedAt) + (b.durationMs ?? 0);
	return !Number.isNaN(ended) && ended > now.getTime() - DAY_MS && ended <= now.getTime();
}

const PROBLEM_WORDS: Readonly<Record<RepoProblem, (repo: FleetRepo) => string>> = {
	missing: (r) =>
		`is missing: its folder${r.root === null ? '' : ` <code>${escape(r.root)}</code>`} is gone from disk, so only its Queue is listed`,
	unreadable: () => 'could not be read: its .factory/ failed to load, so only its Queue is listed',
	unfetched: () => 'is not fetched yet: the run fetches it when it builds there'
};

// A Feature whose latest Build waits on the person or should be looked at now: its line is washed
const needsYou = (l: Line): boolean =>
	l.build.state === 'failed' || l.build.state === 'handedBack' || l.troubles.length > 0;

// The health of the Fleet, counted in Features by their latest Build: building now, Queued, Failed in the last 24 hours, needing the person, and the spend today across repos, which opens into each repo's. Building, Queued and need you are switches that show only those Features. A repo that cannot be listed has its note beneath.
function strip(shelved: readonly Shelved[], input: FleetInput): string {
	const latest = shelved.map((s) => s.latest);
	const count = (state: BuildState) => latest.filter((l) => l.build.state === state).length;
	const failed = latest.filter((l) => failedLately(l.build, input.now)).length;
	const needYou = latest.filter(needsYou).length;
	const toggle = (state: BuildState, words: string) =>
		`<button type="button" class="stat" data-stat="${state}" data-fchip="${state}" aria-pressed="false"><span>${words}</span> <b>${String(count(state))}</b></button>`;
	const total = input.repos.reduce((sum, r) => sum + r.spentTodayUsd, 0);
	const spent = [...input.repos]
		.sort((a, b) => b.spentTodayUsd - a.spentTodayUsd || a.name.localeCompare(b.name))
		.map(
			(r) =>
				`<li data-repo="${escape(r.name)}"><span class="clip" title="${escape(r.name)}">${escape(r.name)}</span> <b>${r.problem === 'missing' ? 'missing' : dollars(r.spentTodayUsd)}</b></li>`
		)
		.join('');
	const noted = input.repos
		.flatMap((r) => (r.problem === null ? [] : [{ repo: r, problem: r.problem }]))
		.map(
			({ repo: r, problem }) =>
				`<p class="fleetnote" data-repo="${escape(r.name)}" data-problem="${problem}"><code>${escape(r.name)}</code> ${PROBLEM_WORDS[problem](r)}</p>`
		)
		.join('');
	const repos =
		input.repos.length === 1 ? 'in 1 repo' : `across ${String(input.repos.length)} repos`;
	return (
		'<section class="fleetstrip" aria-label="Fleet health"><div class="stats">' +
		toggle('building', 'building now') +
		toggle('queued', 'queued') +
		`<div class="stat" data-stat="failed"${failed > 0 ? ' data-hot' : ''}><span>failed in the last 24 hours</span> <b>${String(failed)}</b></div>` +
		`<button type="button" class="stat" data-stat="needyou" data-fneed aria-pressed="false"${needYou > 0 ? ' data-ask' : ''} title="Features whose latest Build Failed, was Handed back, or is Stuck or Costly"><span>need you</span> <b>${String(needYou)}</b></button>` +
		`<div class="stat" data-stat="spent"><details class="spend" data-key="fleet-spend"><summary data-fold="fleet-spend"><span>spent today</span> <b>${dollars(total)}</b> <small>${repos}</small></summary><ul>${spent}</ul></details></div>` +
		`</div>${noted}</section>`
	);
}

// The time ranges of the filter, by the length of the span before now that a Build began in; 0 is no limit
const RANGES = [
	['any', 'Any time', 0],
	['hour', 'Last hour', 60 * 60_000],
	['day', 'Last 24 hours', DAY_MS],
	['week', 'Last 7 days', 7 * DAY_MS]
] as const;

const FILTER_NOTE = 'Builds in a Slot or waiting for one stay in view, whatever the range';

// The filters: the latest Build's state as chips, the time range, the repo, the Feature and the base branch as menus, and the switch that opens every Feature's history. Every one is a native button or select, so a keyboard reaches and presses it; the page script applies them.
function filters(lines: readonly Line[], input: FleetInput): string {
	const sweeps = input.sweeps?.reads ?? [];
	const states = (Object.keys(BUILD_STATE_WORDS) as BuildState[])
		.map(
			(s) =>
				`<button type="button" data-fchip="${s}" aria-pressed="false"><i class="bmark" data-bstate="${s}" aria-hidden="true"></i>${BUILD_STATE_WORDS[s]}</button>`
		)
		.join('');
	// one native select, not four chips, so the filter bar stays short; "any" is its value with no limit
	const ranges = `<label class="fpick" title="${FILTER_NOTE}"><span class="chips-label">Started</span><select data-ffilter="range">${RANGES.map(
		([k, name]) => `<option value="${k}">${name}</option>`
	).join('')}</select></label>`;
	const natural = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });
	const titles = new Map<string, string>();
	for (const { build: b } of lines)
		if (!titles.has(b.feature))
			titles.set(
				b.feature,
				b.title !== null && b.title !== '' ? b.title : (input.titles?.get(b.feature) ?? '')
			);
	const menu = (key: string, label: string, any: string, items: readonly [string, string][]) =>
		`<label class="fpick"><span class="chips-label">${label}</span><select data-ffilter="${key}"><option value="">${any}</option>${items
			.map(([value, text]) => `<option value="${escape(value)}">${escape(text)}</option>`)
			.join('')}</select></label>`;
	const repos = [...new Set(lines.map((l) => l.repo.name))].sort(natural);
	const features = [...titles]
		.map(([id, title]): [string, string] => [id, `${idText(id)} ${title}`.trim()])
		.sort((a, b) => natural(a[1], b[1]));
	const bases = [
		...new Set(lines.flatMap((l) => (l.build.base === null ? [] : [l.build.base])))
	].sort(natural);
	// only a Sweep with a Feature that has a Build narrows anything, but every Sweep the page reads is offered, so a person can pick one that has none yet
	const sweepMenu =
		sweeps.length === 0
			? ''
			: menu(
					'sweep',
					'Sweep',
					'Any Sweep',
					sweeps.map((s): [string, string] => [s.id, `${idText(s.id)} ${s.title}`.trim()])
				);
	return (
		'<div class="filters fleetfilters">' +
		`<div class="chips" role="group" aria-label="Latest Build's state">${states}</div>` +
		`<div class="chips">${ranges}${menu(
			'repo',
			'Repo',
			'Any repo',
			repos.map((r) => [r, r])
		)}${menu('feature', 'Feature', 'Any Feature', features)}${menu(
			'base',
			'Base',
			'Any base',
			bases.map((b) => [b, b])
		)}${sweepMenu}</div>` +
		'</div><p class="meta"><span data-fshown></span> <button type="button" class="fclear" data-fclear hidden>Clear filters</button></p>'
	);
}

const DRAFT_WORDS: Readonly<Record<DraftWord, string>> = {
	draft: 'Draft',
	published: 'Published',
	merged: 'Merged',
	closed: 'Closed'
};

const CHECKS_WORDS: Readonly<Record<ChecksWord, string>> = {
	green: 'Green',
	red: 'Red',
	running: 'Running'
};

const RELEASE_WORDS: Readonly<Record<ReleaseState, string>> = {
	'in release': 'In release',
	'not yet': 'Not yet',
	'no release branch': 'No release branch'
};

// a cell with nothing to say yet
const NONE = '<span class="none" title="not known">-</span>';

// the order of the grid: a Feature's latest Build ranks as the Fleet ranks it; one with no Build yet comes after the rest
function gridRank(latest: Line | undefined): number {
	return latest === undefined ? 7 : rank(latest);
}

// One row of a Sweep's grid: the Feature in its repo, its latest Build's state, its draft, its Pull checks and whether its change is in release. The repo's words come from the Sweep's own read; the Build is the Fleet's.
function gridRow(
	row: SweepRow,
	latest: Line | undefined,
	repo: FleetRepo | undefined,
	input: FleetInput
): string {
	const { links } = input;
	const b = latest?.build;
	const standing = (latest?.repo ?? repo)?.standingOf(row.feature) ?? null;
	const book = logbookHref(latest?.repo ?? repo, row.feature);
	const text = titleOf(row.feature, row.title, input);
	const name =
		book === null
			? escape(text)
			: `<a class="open" href="${book}" title="Open the Logbook of ${escape(text)}">${escape(text)}</a>`;
	const named = row.repo ?? 'no Repo line';
	const out: string[] = [];
	if (b?.pullUrl != null && safeUrl(b.pullUrl))
		out.push(outLink(b.pullUrl, 'pull request', 'Open the draft pull request'));
	const draft =
		row.draft === null
			? NONE
			: `<i class="prk ${row.draft}" aria-hidden="true"></i>${DRAFT_WORDS[row.draft]}`;
	const checks =
		row.checks === null
			? NONE
			: `<i class="cmark" data-checks="${row.checks}" aria-hidden="true"></i>${CHECKS_WORDS[row.checks]}`;
	// the release cell speaks only of a merged change; a draft not merged has none to move
	const release =
		row.release === null
			? NONE
			: `<i class="rmark" data-release="${row.release.replace(/ /g, '-')}" aria-hidden="true"></i>${RELEASE_WORDS[row.release]}`;
	return (
		`<tr data-sstate="${b === undefined ? 'none' : b.state}" data-feature="${escape(row.feature)}" data-repo="${escape(named)}" data-insweep="${String(row.inSweep)}"${row.draft === null ? '' : ` data-draft="${row.draft}"`}${row.checks === null ? '' : ` data-checks="${row.checks}"`}${row.release === null ? '' : ` data-release="${row.release}"`}${standing === null ? '' : ` data-standing="${standing}"`}>` +
		`<td class="col-repo"><div class="cell"><span class="clip" title="${escape(named)}">${escape(named)}</span>${row.inSweep ? '' : ' <span class="outsweep" title="This repo is no longer on the Sweep’s Repos line; its Feature is kept as it is">no longer in the Sweep</span>'}</div></td>` +
		`<td class="col-title"><div class="cell">${idHtml(row.feature, links)}<span class="clip" title="${escape(text)}">${name}</span></div></td>` +
		`<td class="col-bstate">${latest === undefined || b === undefined ? '<span class="none">No Build yet</span>' : stateHtml(b, latest.troubles, input)}</td>` +
		`<td class="col-draft">${draft}</td>` +
		`<td class="col-checks">${checks}</td>` +
		`<td class="col-release">${release}</td>` +
		`<td class="col-links"><div class="cell">${out.join(' ')}</div></td>` +
		'</tr>'
	);
}

// A Sweep as a grid (docs/adr/0023): one row per Feature under it, so one per repo, problems first as the Fleet's Features are, a repo whose Build failed at the top and a repo with no Build yet at the bottom, and within them by repo.
function sweepGrid(sweep: SweepRead, lines: readonly Line[], input: FleetInput): string {
	const natural = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });
	const entries = sweep.rows.map((row) => {
		const repo =
			row.repo === null ? undefined : input.repos.find((r) => sameRepo(r.name, row.repo ?? ''));
		// a Feature's Builds are in its one repo; the latest is the one that began last
		const own = lines.filter((l) => l.build.feature === row.feature);
		const latest = own.reduce<Line | undefined>(
			(best, l) => (best === undefined || l.build.nth > best.build.nth ? l : best),
			undefined
		);
		return { row, repo, latest };
	});
	entries.sort(
		(a, b) => gridRank(a.latest) - gridRank(b.latest) || natural(a.row.repo ?? '', b.row.repo ?? '')
	);
	const out = sweep.rows.filter((r) => !r.inSweep).length;
	const count = `${String(sweep.rows.length)} ${sweep.rows.length === 1 ? 'repo' : 'repos'}`;
	const head = ['Repo', 'Feature', 'Build', 'Draft', 'Pull checks', 'Release', 'Links']
		.map((name) => `<th>${name}</th>`)
		.join('');
	const title = sweep.title === '' ? idText(sweep.id) : sweep.title;
	return (
		`<section class="sweepgrid" data-sweepgrid="${escape(sweep.id)}" aria-label="Sweep ${escape(idText(sweep.id))}">` +
		`<h3>${idHtml(sweep.id, input.links)} <span class="clip" title="${escape(title)}">${escape(title)}</span> <small>${count}${out === 0 ? '' : `, ${String(out)} no longer in the Sweep`}</small></h3>` +
		(sweep.rows.length === 0
			? '<p class="empty">no Feature under it yet: run <code>nightjar sweep</code></p>'
			: `<div class="scroll" tabindex="0" role="region" aria-label="Sweep ${escape(idText(sweep.id))} by repo"><table><thead><tr>${head}</tr></thead><tbody>${entries
					.map((e) => gridRow(e.row, e.latest, e.repo, input))
					.join('')}</tbody></table></div>`) +
		'</section>'
	);
}

// The Sweeps' grids, above the Builds; a read that failed says so beneath, whatever grids the last good read left
function sweepGrids(lines: readonly Line[], input: FleetInput): string {
	const known = input.sweeps;
	if (known === undefined) return '';
	const fault =
		known.fault === null
			? ''
			: `<p class="fleetnote" data-sweeps-fault>The Sweeps could not be read: ${escape(known.fault.why)}</p>`;
	return `${fault}${known.reads.map((s) => sweepGrid(s, lines, input)).join('')}`;
}

// One repo's shelf: its name, what it holds and what it spent today, then a line per Feature, those that need the person first
function shelf(
	repo: FleetRepo,
	shelved: readonly Shelved[],
	start: number,
	input: FleetInput,
	sweepOf: ReadonlyMap<string, string>,
	context: ActionContext | null
): string {
	const columns = columnsOf(input);
	const head = columns
		.map(([cls, name]) => `<th${cls === '' ? '' : ` class="${cls}"`}>${name}</th>`)
		.join('');
	const builds = shelved.reduce((sum, s) => sum + s.lines.length, 0);
	const said = `${shelved.length === 1 ? '1 Feature' : `${String(shelved.length)} Features`}, ${builds === 1 ? '1 Build' : `${String(builds)} Builds`}, ${repo.problem === 'missing' ? 'missing' : `${dollars(repo.spentTodayUsd)} today`}`;
	const lines = shelved
		.map((s, i) =>
			featureLines(
				s,
				start + i,
				input,
				sweepOf.get(s.latest.build.feature) ?? null,
				context,
				columns.length
			)
		)
		.join('');
	return (
		`<section class="shelf" data-shelf="${escape(repo.name)}" aria-label="${escape(repo.name)}">` +
		// one repo needs no heading: the run header names it and the strip holds its spend
		(input.repos.length === 1
			? ''
			: `<h3><span class="clip" title="${escape(repo.name)}">${escape(repo.name)}</span> <small>${said}</small></h3>`) +
		`<div class="scroll" tabindex="0" role="region" aria-label="Features of ${escape(repo.name)}"><table><thead><tr>${head}</tr></thead><tbody>${lines}</tbody></table></div>` +
		'</section>'
	);
}

// The Fleet's panel: the health strip, then a grid for each Sweep, then a shelf per repo, the repo with the worst trouble first, each holding a line per Feature in the problems-first order of its latest Build, on Paper unless it is in trouble, with its Builds as a run of marks and its history beneath for the page script to open. The filters narrow the lines in the browser.
export function fleetPanel(input: FleetInput): string {
	const lines = input.repos.flatMap((repo) =>
		repo.builds.map((build): Line => ({
			repo,
			build,
			troubles: troublesOf(build, input.now, input.limits)
		}))
	);
	// each Feature's Sweep, by the Sweeps the page read; a Feature is under one
	const sweepOf = new Map<string, string>();
	for (const s of input.sweeps?.reads ?? []) for (const r of s.rows) sweepOf.set(r.feature, s.id);
	// a Feature with a Build in a Slot is building, whatever its other Builds say
	const context: ActionContext | null =
		input.actions === undefined
			? null
			: {
					goes: input.actions.goes,
					building: new Set(
						lines.filter((l) => l.build.state === 'building').map((l) => l.build.feature)
					),
					latest: new Set(shelve(lines).map((s) => s.latest.build))
				};
	const shelved = shelve(lines);
	// the repos in the order of their first Feature, which is the worst trouble each holds
	const repos = [...new Set(shelved.map((s) => s.repo))];
	let start = 0;
	const shelves = repos.map((repo) => {
		const own = shelved.filter((s) => s.repo === repo);
		const html = shelf(repo, own, start, input, sweepOf, context);
		start += own.length;
		return html;
	});
	const features = shelved.length === 1 ? '1 Feature' : `${String(shelved.length)} Features`;
	const builds = lines.length === 1 ? '1 Build' : `${String(lines.length)} Builds`;
	const body =
		lines.length === 0
			? '<p class="empty">no Builds yet</p>'
			: `${filters(lines, input)}<div class="fleetcount chips"><p class="meta">${features}, ${builds}</p><button type="button" data-fall aria-pressed="false">Open every Feature</button></div>${shelves.join('')}`;
	return `<div class="fleet">${strip(shelved, input)}${keyOf(STATE_KEY)}${sweepGrids(lines, input)}${body}</div>`;
}

// The page script's half of the filters and the opened histories, which the page's own script includes. The choices live in local storage and are applied again after each live swap; the lines keep the order the server gave them, and a filter only hides them, and a shelf with no line left. A value a menu no longer lists is dropped, so no filter hides every line behind a menu that says "any".
export const FLEET_SCRIPT = `
const FLEET_STATES = ${JSON.stringify(Object.keys(BUILD_STATE_WORDS))};
const FLEET_RANGES = ${JSON.stringify(Object.fromEntries(RANGES.map(([k, , ms]) => [k, ms])))};
const FLEET_MENUS = ['repo', 'feature', 'base', 'sweep'];
const FLEET_DONE = ${JSON.stringify(Object.fromEntries(FLEET_ACTIONS.map((a) => [a, ACTION_WORDS[a].done])))};
const FLEET_FAILED = ${JSON.stringify(Object.fromEntries(FLEET_ACTIONS.map((a) => [a, ACTION_WORDS[a].failed])))};
const FLEET_BUTTON = ${JSON.stringify(Object.fromEntries(FLEET_ACTIONS.map((a) => [a, ACTION_WORDS[a].button])))};
// Stop ends a running Session and Give the Go starts paid work, so each asks for a second press
const FLEET_ASK = { stop: 'Stop it?', giveGo: 'Give the Go?' };
// the button pressed once and waiting for its second press, by its line and action
let fleetArmed = null;
function showArmed() {
	for (const b of document.querySelectorAll('button[data-faction]')) {
		const tr = b.closest('tr');
		const armed = fleetArmed !== null && tr !== null && fleetArmed.key === fleetRowKey(tr) && fleetArmed.action === b.dataset.faction;
		b.dataset.armed = String(armed);
		b.textContent = armed ? FLEET_ASK[b.dataset.faction] : FLEET_BUTTON[b.dataset.faction];
	}
}
// what each press said, by the line it was made on, kept across a live swap
let fleetResults = {};
let fleetState = { states: [], need: false, range: 'any', repo: '', feature: '', base: '', sweep: '', all: false, open: [] };
try {
	const kept = JSON.parse(localStorage.getItem('nightjar-fleet'));
	if (kept && typeof kept === 'object') {
		const text = (v) => (typeof v === 'string' ? v : '');
		fleetState = {
			states: Array.isArray(kept.states) ? kept.states.filter((s) => FLEET_STATES.includes(s)) : [],
			need: kept.need === true,
			range: typeof kept.range === 'string' && Object.hasOwn(FLEET_RANGES, kept.range) ? kept.range : 'any',
			repo: text(kept.repo),
			feature: text(kept.feature),
			base: text(kept.base),
			sweep: text(kept.sweep),
			all: kept.all === true,
			open: Array.isArray(kept.open) ? kept.open.filter((k) => typeof k === 'string') : []
		};
	}
} catch {}
function saveFleet() {
	try { localStorage.setItem('nightjar-fleet', JSON.stringify(fleetState)); } catch {}
}
function applyFleet() {
	for (const sel of document.querySelectorAll('select[data-ffilter]')) {
		const k = sel.dataset.ffilter;
		if (k === 'range') {
			sel.value = fleetState.range;
			continue;
		}
		if (!FLEET_MENUS.includes(k)) continue;
		if (fleetState[k] !== '' && !Array.from(sel.options || []).some((o) => o.value === fleetState[k])) {
			fleetState[k] = '';
			saveFleet();
		}
		sel.value = fleetState[k];
	}
	const now = Date.now();
	const within = FLEET_RANGES[fleetState.range];
	const lines = Array.from(document.querySelectorAll('tr[data-fline]'));
	// a Feature opened that the Fleet no longer lists is forgotten, so the stored list does not grow without end
	if (lines.length > 0) {
		const keys = new Set(lines.map((l) => l.dataset.fline));
		const open = fleetState.open.filter((k) => keys.has(k));
		if (open.length !== fleetState.open.length) {
			fleetState = { ...fleetState, open };
			saveFleet();
		}
	}
	// a Feature whose latest Build is in a Slot, or waiting for one, is current, so no range hides it
	const shows = (d) =>
		(fleetState.states.length === 0 || fleetState.states.includes(d.lstate)) &&
		(!fleetState.need || d.need !== undefined) &&
		(fleetState.repo === '' || d.repo === fleetState.repo) &&
		(fleetState.feature === '' || d.feature === fleetState.feature) &&
		(fleetState.base === '' || (d.bases || '').split(' ').includes(fleetState.base)) &&
		(fleetState.sweep === '' || d.sweep === fleetState.sweep) &&
		(within === 0 || d.lstate === 'queued' || d.lstate === 'building' || !d.started || now - Date.parse(d.started) <= within);
	const shown = new Set();
	for (const l of lines) {
		l.hidden = !shows(l.dataset);
		if (!l.hidden) shown.add(l.dataset.fline);
	}
	const opened = (k) => fleetState.all || fleetState.open.includes(k);
	for (const h of document.querySelectorAll('tr[data-fbuilds]')) h.hidden = !shown.has(h.dataset.fbuilds) || !opened(h.dataset.fbuilds);
	for (const b of document.querySelectorAll('button[data-fopen]')) attr(b, 'aria-expanded', String(opened(b.dataset.fopen)));
	// a shelf whose every line a filter hides goes too, its heading with it
	const repos = new Set(lines.filter((l) => !l.hidden).map((l) => l.dataset.repo));
	for (const s of document.querySelectorAll('[data-shelf]')) s.hidden = !repos.has(s.dataset.shelf);
	// a Sweep chosen leaves only its grid, as it leaves only its Features
	for (const g of document.querySelectorAll('[data-sweepgrid]')) g.hidden = fleetState.sweep !== '' && g.dataset.sweepgrid !== fleetState.sweep;
	const filtered = fleetState.states.length > 0 || fleetState.need || fleetState.range !== 'any' || fleetState.repo !== '' || fleetState.feature !== '' || fleetState.base !== '' || fleetState.sweep !== '';
	for (const b of document.querySelectorAll('button[data-fclear]')) b.hidden = !filtered;
	for (const n of document.querySelectorAll('[data-fshown]')) n.textContent = filtered ? 'Showing ' + shown.size + ' of ' + lines.length + (lines.length === 1 ? ' Feature' : ' Features') : '';
	const on = (b, yes) => { b.dataset.on = String(yes); attr(b, 'aria-pressed', b.dataset.on); };
	for (const b of document.querySelectorAll('button[data-fchip]')) on(b, fleetState.states.includes(b.dataset.fchip));
	for (const b of document.querySelectorAll('button[data-fall]')) on(b, fleetState.all);
	for (const b of document.querySelectorAll('button[data-fneed]')) on(b, fleetState.need);
	showFleetResults();
	if (fleetArmed !== null) showArmed();
}
const fleetRowKey = (tr) => JSON.stringify([tr.dataset.repo, tr.dataset.feature, tr.dataset.nth]);
// writes each line's result where its line says it
function showFleetResults() {
	// a page the server drew has every result hidden, so with nothing pressed there is nothing to write
	if (Object.keys(fleetResults).length === 0) return;
	for (const tr of document.querySelectorAll('tr[data-fline]')) {
		const out = tr.querySelector && tr.querySelector('[data-fresult]');
		if (!out) continue;
		const r = fleetResults[fleetRowKey(tr)];
		out.hidden = !r;
		out.textContent = r ? r.text : '';
		out.dataset.ok = r ? String(r.ok) : '';
	}
}
// a press on Stop, Give the Go or Take over: the page posts it to its own server, which asks the run to stop the Build or puts the Signal on in the person's name, and the line says how it went
async function fleetAct(button) {
	const tr = button.closest('tr');
	const action = button.dataset.faction;
	if (!tr || !FLEET_DONE[action]) return;
	const key = fleetRowKey(tr);
	for (const b of tr.querySelectorAll('button[data-faction]')) b.disabled = true;
	fleetResults[key] = { ok: true, text: 'Working' };
	showFleetResults();
	let result;
	try {
		const res = await fetch('${ACTION_PATH}' + action + '?feature=' + encodeURIComponent(button.dataset.ftarget), { method: 'POST' });
		let said = '';
		try { said = (await res.json()).why || ''; } catch {}
		result = res.ok
			? { ok: true, text: FLEET_DONE[action] }
			: { ok: false, text: FLEET_FAILED[action] + ': ' + (said || 'the page answered ' + res.status) };
	} catch (fault) {
		result = { ok: false, text: FLEET_FAILED[action] + ': the page did not answer' };
	}
	fleetResults[key] = result;
	// only this line's: another line's press may still be in flight
	for (const b of tr.querySelectorAll('button[data-faction]')) b.disabled = false;
	showFleetResults();
}
// a press on one of the chips, a Feature's open button, the switch that opens them all, or an action; true when it was one
function fleetClick(t) {
	const act = t && t.closest('[data-faction]');
	const tr = act && act.closest('tr');
	const key = tr ? fleetRowKey(tr) : null;
	const action = act ? act.dataset.faction : null;
	const confirmed = fleetArmed !== null && fleetArmed.key === key && fleetArmed.action === action;
	if (fleetArmed !== null) {
		fleetArmed = null;
		showArmed();
	}
	if (act) {
		if (FLEET_ASK[action] && !confirmed) {
			fleetArmed = { key, action };
			showArmed();
		} else fleetAct(act);
		return true;
	}
	const chip = t && t.closest('[data-fchip]');
	const opener = t && t.closest('[data-fopen]');
	const all = t && t.closest('[data-fall]');
	const need = t && t.closest('[data-fneed]');
	const clear = t && t.closest('[data-fclear]');
	if (clear) {
		fleetState = { ...fleetState, states: [], need: false, range: 'any', repo: '', feature: '', base: '', sweep: '' };
	} else if (need) {
		fleetState = { ...fleetState, need: !fleetState.need };
	} else if (chip) {
		const s = chip.dataset.fchip;
		fleetState = { ...fleetState, states: fleetState.states.includes(s) ? fleetState.states.filter((x) => x !== s) : [...fleetState.states, s] };
	} else if (opener) {
		const k = opener.dataset.fopen;
		// closing one Feature while every one is open leaves the others open
		const open = fleetState.all
			? Array.from(document.querySelectorAll('tr[data-fline]')).map((l) => l.dataset.fline).filter((x) => x !== k)
			: fleetState.open.includes(k) ? fleetState.open.filter((x) => x !== k) : [...fleetState.open, k];
		fleetState = { ...fleetState, all: false, open };
	} else if (all) {
		fleetState = { ...fleetState, all: !fleetState.all };
	} else return false;
	saveFleet();
	applyFleet();
	return true;
}
// a choice in one of the menus
function fleetChange(e) {
	const menu = e.target && e.target.closest ? e.target.closest('[data-ffilter]') : null;
	if (!menu) return;
	if (menu.dataset.ffilter === 'range') {
		fleetState = { ...fleetState, range: Object.hasOwn(FLEET_RANGES, menu.value) ? menu.value : 'any' };
	} else if (FLEET_MENUS.includes(menu.dataset.ffilter)) {
		fleetState = { ...fleetState, [menu.dataset.ffilter]: menu.value };
	} else return;
	saveFleet();
	applyFleet();
}
`;
