// The Fleet (GLOSSARY.md): the view of `nightjar ui` that lists the Builds of every repo the person's run builds in, one row per Build, under a health strip, beside the Board, the Table and the Overview. It only reads: each row names its repo, says what its Build is and where it stands, and links to its Feature's Logbook, to its draft pull request, and while it builds to its branch's compare view.
import type { Build, BuildKind, BuildState } from './builds.js';
import { escapeHtml as escape } from './markdown.js';
import { DEFAULT_COSTLY_SHARE, DEFAULT_STUCK_MINUTES } from './person-config.js';
import type { Standing } from './standing.js';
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
	build: 'Build',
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
	stopped: 'Stopped'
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
}

// What is wrong with a Building Build: Stuck (it has written no Logbook entry and no log line for the person's set time, so a long Build that moves is never) or Costly (its running work's Sessions passed the person's set share of their cap).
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
		return `No Logbook entry or log line for ${elapsed(input.limits.stuckMs)} or more`;
	return `Sessions of the running work cost ${dollars(b.sessionUsd ?? 0)} of their ${dollars(b.capUsd ?? 0)} cap, more than ${String(Math.round(input.limits.costlyShare * 100))}%`;
}

const outLink = (href: string, text: string, title: string) =>
	`<a class="act ext" href="${escape(href)}" ${EXTERNAL} title="${escape(title)}">${text}</a>`;

function row({ repo, build: b, troubles }: Line, input: FleetInput): string {
	const { links } = input;
	const standing = repo.standingOf(b.feature);
	const title = b.title ?? '';
	const href = `${featureHref(b.feature)}#${buildAnchor(b.nth)}`;
	const shown = title === '' ? 'Logbook' : title;
	// the Logbook pages are the Home repo's: another repo's Build names its Feature without a link that would open an empty page
	const name = repo.home
		? `<a class="open" href="${href}" title="Open the Logbook of ${escape(title === '' ? b.feature : title)} at its ${ordinal(b.nth)} Build">${escape(shown)}</a>`
		: escape(title === '' ? idText(b.feature) : title);
	// a running Build counts in the browser, as the Table's does, so the row stays the same between events
	let time = '';
	if (b.state === 'building' && b.startedAt !== null)
		time = `<time data-since="${escape(b.startedAt)}"></time>`;
	else if (b.durationMs !== null) time = `<time class="took">${elapsed(b.durationMs)}</time>`;
	// what it is doing now, or why it ended as it did
	let said = '';
	if (b.state === 'building' && b.lastStep !== null)
		said = `<code class="clip" title="${escape(b.lastStep)}">${escape(b.lastStep)}</code>`;
	else if (b.reason !== null)
		said = `<span class="clip" title="${escape(b.reason)}">${escape(b.reason)}</span>`;
	const out: string[] = [];
	if (b.pullUrl !== null && safeUrl(b.pullUrl))
		out.push(outLink(b.pullUrl, 'pull request', 'Open the draft pull request'));
	const compare =
		b.state === 'building' && b.branch !== null ? links.compare(b.branch, b.base) : null;
	if (compare !== null) out.push(outLink(compare, 'compare', "Compare the Feature's branch"));
	// a trouble has a mark of its own shape and its word, beside the state's, so no trouble is told by its hue alone
	const trouble = troubles
		.map(
			(t) =>
				` <span class="trouble" data-trouble="${t}" title="${escape(troubleTitle(t, b, input))}"><i class="tmark" data-trouble="${t}" aria-hidden="true"></i>${TROUBLE_WORDS[t]}</span>`
		)
		.join('');
	return (
		`<tr data-bstate="${b.state}" data-kind="${b.kind}" data-repo="${escape(repo.name)}" data-feature="${escape(b.feature)}" data-nth="${String(b.nth)}"${troubles.length === 0 ? '' : ` data-trouble="${troubles.join(' ')}"`}${standing === null ? '' : ` data-standing="${standing}"`}>` +
		`<td>${idHtml(b.feature, links)}</td>` +
		`<td class="col-title"><div class="cell"><span class="clip" title="${escape(title)}">${name}</span></div></td>` +
		`<td class="col-repo"><div class="cell"><span class="clip" title="${escape(repo.name)}">${escape(repo.name)}</span></div></td>` +
		`<td class="col-kind">${KIND_WORDS[b.kind]} <small>${ordinal(b.nth)} Build</small></td>` +
		`<td class="col-bstate"><span class="bmark" data-bstate="${b.state}" aria-hidden="true"></span>${BUILD_STATE_WORDS[b.state]}${trouble}</td>` +
		`<td${standing === null ? '' : ' class="col-state"'}>${standing === null ? '' : input.standingWords[standing]}</td>` +
		`<td class="col-base">${b.base === null ? '' : `<code>${escape(b.base)}</code>`}</td>` +
		`<td class="col-time">${b.startedAt === null ? '' : stampHtml(b.startedAt)}</td>` +
		`<td class="col-time">${time}</td>` +
		`<td class="cost">${b.state === 'queued' ? '' : dollars(b.costUsd)}</td>` +
		`<td class="col-outcome"><div class="cell">${said}</div></td>` +
		`<td class="col-links"><div class="cell">${out.join(' ')}</div></td>` +
		'</tr>'
	);
}

const COLUMNS = [
	['', 'Id'],
	['', 'Feature'],
	['', 'Repo'],
	['', 'Build'],
	['', 'State'],
	['', 'Standing'],
	['', 'Base'],
	['col-time', 'Started'],
	['col-time', 'Time'],
	['col-cost', 'Cost'],
	['', 'Doing now, or why it ended'],
	['', 'Links']
] as const;

// What each state's mark looks like, folded under a Key like the other views' legends
const STATE_KEY = `<p class="legend fleetlegend"><span>A Build's state, by its mark:</span>${(
	Object.keys(BUILD_STATE_WORDS) as BuildState[]
)
	.map(
		(s) =>
			`<span><i class="bmark" data-bstate="${s}" aria-hidden="true"></i>${BUILD_STATE_WORDS[s]}</span>`
	)
	.join('')}<span>and a Build in a Slot that is:</span>${(Object.keys(TROUBLE_WORDS) as Trouble[])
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

// The health of the Fleet: the Builds building now, the Queued, the Failed in the last 24 hours, and the spend today across repos, which opens into each repo's. A repo that cannot be listed has its note beneath.
function strip(lines: readonly Line[], input: FleetInput): string {
	const count = (state: BuildState) => lines.filter((l) => l.build.state === state).length;
	const failed = lines.filter((l) => failedLately(l.build, input.now)).length;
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
		`<div class="stat" data-stat="building"><span>building now</span> <b>${String(count('building'))}</b></div>` +
		`<div class="stat" data-stat="queued"><span>queued</span> <b>${String(count('queued'))}</b></div>` +
		`<div class="stat" data-stat="failed"${failed > 0 ? ' data-hot' : ''}><span>failed in the last 24 hours</span> <b>${String(failed)}</b></div>` +
		`<div class="stat" data-stat="spent"><details class="spend" data-key="fleet-spend"><summary data-fold="fleet-spend"><span>spent today</span> <b>${dollars(total)}</b> <small>${repos}</small></summary><ul>${spent}</ul></details></div>` +
		`</div>${noted}</section>`
	);
}

// The Fleet's panel: the health strip, then a row per Build of every repo in a table in the Table's style, each washed in its Feature's Standing's hue, with a mark of its own for the Build's state.
export function fleetPanel(input: FleetInput): string {
	const lines = input.repos.flatMap((repo) =>
		repo.builds.map((build): Line => ({
			repo,
			build,
			troubles: troublesOf(build, input.now, input.limits)
		}))
	);
	const rows = ordered(lines);
	const head = COLUMNS.map(
		([cls, name]) => `<th${cls === '' ? '' : ` class="${cls}"`}>${name}</th>`
	).join('');
	const body = rows.map((l) => row(l, input)).join('');
	const count = rows.length === 1 ? '1 Build' : `${String(rows.length)} Builds`;
	const table =
		rows.length === 0
			? '<p class="empty">no Builds yet</p>'
			: `<p class="meta">${count}</p><div class="scroll" tabindex="0" role="region" aria-label="Builds"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
	return `<div class="fleet">${strip(lines, input)}${keyOf(STATE_KEY)}${table}</div>`;
}
