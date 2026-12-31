// The Fleet (GLOSSARY.md): the view of `nightjar ui` that lists the Features still in play in every repo the person's run builds in (a settled one, whose draft opened or merged or whose issue is closed on the Tracker, has left it), under a health strip whose to look at, building now and queued are its filters, beside the Board, the Table and the Overview: a shelf per repo, one line per Feature with its Builds as a run of marks, and beneath each line its history, a row per Build that says what it is and where it stands and links to its Logbook, its draft pull request, and while it builds its branch's compare view. Where the page can write to the Tracker, a line also offers Stop, Give the Go and Take over on its latest Build (src/ui-fleet-actions.ts), each the person's own press.
import { browserScript, joinScripts, serverValues } from './browser-script.js';
import type { Build, BuildKind, BuildState, StepStanding } from './builds.js';
import { causeWords, type Cause } from './cause.js';
import type { ReleaseState } from './code-host.js';
import type { EndedIn } from './ended-in.js';
import { escape, html, joinHtml, type Html } from './html.js';
import { offlineWords } from './offline.js';
import { DEFAULT_COSTLY_SHARE, DEFAULT_STUCK_MINUTES } from './person-config.js';
import { firstOpenIssueLine, REVIEW_FOR_SESSION } from './review-choices.js';
import { isSessions } from './step-words.js';
import { repoOfItem, sameRepo } from './repo-line.js';
import { NOT_ON_BOARD, REASON_MORE, reasonText, type Placed } from './ui-reasons.js';
import type { Standing } from './standing.js';
import type { ChecksWord, DraftWord, SweepRead, SweepRow, SweepsKnown } from './ui-sweeps.js';
import {
	ACTION_PATH,
	ACTION_WORDS,
	FLEET_ACTIONS,
	TAKE_BACK_WORDS,
	inSlots,
	lineOffers,
	newestBuilds,
	offeredActions,
	suggestedAction,
	unansweredWhy,
	type ActionContext,
	type FleetAction,
	type RowContext
} from './ui-fleet-actions.js';
import {
	EXTERNAL,
	endedInHtml,
	featureHref,
	idHtml,
	namedId,
	safeUrl,
	UNTITLED,
	type Links
} from './ui-links.js';
import { stateIcon } from './ui-logbook-map.js';
import { factChip, factMark, marksOf, type PullMark } from './ui-pull-facts.js';
import { dollars, elapsed, idText, ordinal, took } from './view-text.js';

const STAMP: Intl.DateTimeFormatOptions = {
	month: 'short',
	day: 'numeric',
	hour: '2-digit',
	minute: '2-digit'
};

// A moment, with its day, as Logbooks and Builds reach back past today
// An instant as the page writes it, in plain text, as for a tooltip
export const stampText = (iso: string) => {
	const when = new Date(iso);
	return Number.isNaN(when.getTime()) ? iso : when.toLocaleString([], STAMP);
};
export const stampHtml = (iso: string) =>
	html`<time datetime="${escape(iso)}">${escape(stampText(iso))}</time>`;

// The same words the Logbook's map uses for a piece of work
export const KIND_WORDS = {
	// "From the Go", not "Build", so the cell does not read "Build 4th Build"
	build: 'From the Go',
	pullCheckFix: 'Pull-check fix',
	conflictFix: 'Conflict fix',
	feedbackRound: 'Feedback round'
} as const satisfies Readonly<Record<BuildKind, string>>;

export const BUILD_STATE_WORDS = {
	queued: 'Queued',
	building: 'Building',
	handedBack: 'Handed back',
	draftOpened: 'Draft opened',
	failed: 'Failed',
	stopped: 'Stopped',
	paused: 'Paused'
} as const satisfies Readonly<Record<BuildState, string>>;

// The anchor of a Build in its Feature's Logbook page: the Logbook numbers the Builds as the Fleet does
export const buildAnchor = (nth: number) => html`build-${nth}`;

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
	// where each of its Features is, as every view reads it: its Standing and the rule that placed it there, or why it is on no Mat (`standing` null)
	readonly standingOf: (feature: string) => Placed;
	// whether a Feature's issue is closed on the Tracker (as completed or as not planned): true closed, false open, undefined where the page cannot tell (no Tracker read has gone well yet, the last one failed, or it did not ask about the Feature). Left out, it cannot tell. Only proof of a closed issue takes a Feature off the Fleet: a Standing of null says nothing of it.
	readonly closedOf?: (feature: string) => boolean | undefined;
	// where a Failed or Handed back Build of this repo ended: the Session that ended it and that Session's last unrecovered failure, read from its Transcript on drawing; null for a Build with none to name. Left out, the Fleet names none.
	readonly endedIn?: (build: Build) => EndedIn | null;
	// the facts of a Feature's open pull request, worst first, as the other views draw them; none where the page knows none
	readonly pullFactsOf?: (feature: string) => readonly PullMark[];
	// whether a Feature's open pull request asks of the person more than a review, as Today's Your move counts it; left out, a Feature in Pull request needs the person when its latest Build Failed or was Handed back
	readonly pullAsksOf?: (feature: string) => boolean;
	// whether a Build asked for a merge conflict the Code host now says is gone: its Feature leaves the Fleet as one whose draft opened does, and no Go is asked for it; left out, none did
	readonly conflictGone?: (build: Build) => boolean;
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

// The title the page knows for a Feature: the one its Build recorded, else the one the Tracker's last read gave; null when neither has one yet
function knownTitle(feature: string, recorded: string | null, input: FleetInput): string | null {
	if (recorded !== null && recorded !== '') return recorded;
	const read = input.titles?.get(feature);
	return read === undefined || read === '' ? null : read;
}

// A Feature's id on its line under the repo its Builds are in. A bare number in another repo's .factory/ is an issue of whichever Home repo its run started in, which nothing there says, so it names no repo.
const lineId = (feature: string, repo: FleetRepo, links: Links): string =>
	!repo.home && repoOfItem(feature) === null ? idText(feature) : namedId(feature, links);

// The name a Feature goes by where a word must stand for it (a tooltip, a screen reader's label): its title, else its id, so a Feature never reads as a word that is not its name
const titleOf = (feature: string, recorded: string | null, input: FleetInput): string =>
	knownTitle(feature, recorded, input) ?? idText(feature);

// A Feature's title as a line shows it, a link to its Logbook where it has one: its title, or "title not read yet" in Muted
function nameHtml(
	feature: string,
	recorded: string | null,
	input: FleetInput,
	book: Html | null
): Html {
	const known = knownTitle(feature, recorded, input);
	const text = known === null ? html`<span class="untitled">${UNTITLED}</span>` : escape(known);
	const named = escape(titleOf(feature, recorded, input));
	const shown =
		book === null
			? text
			: html`<a class="open" href="${book}" title="Open the Logbook of ${named}">${text}</a>`;
	return html`<span class="clip" title="${known === null ? escape(`${idText(feature)}: ${UNTITLED}`) : named}">${shown}</span>`;
}

// What is wrong with a Building Build: Stuck (it has written no Logbook entry and no Transcript line for the person's set time, so a long Build that moves is never, nor one that waits to run a command) or Costly (its running work's Sessions passed the person's set share of their cap).
export type Trouble = 'stuck' | 'costly';

const TROUBLE_WORDS = { stuck: 'Stuck', costly: 'Costly' } as const satisfies Readonly<
	Record<Trouble, string>
>;

// The troubles of a Build at `now`, Stuck first. Only a Build in a Slot has any; a Build with no time or cost to go by has none.
export function troublesOf(b: Build, now: Date, limits: FleetLimits): Trouble[] {
	if (b.state !== 'building') return [];
	const troubles: Trouble[] = [];
	const idle = b.lastActivityAt === null ? NaN : now.getTime() - Date.parse(b.lastActivityAt);
	if (b.wait === undefined && idle >= limits.stuckMs) troubles.push('stuck');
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

// The states a Build ends in with needs info or needs a person on its Feature, as the Fleet reads them where the page cannot place the Feature: a Stop puts needs a person on too
const WAITS_ON_YOU: readonly BuildState[] = ['failed', 'handedBack', 'stopped'];

// Whether a Feature is one to look at (the Fleet's "to look at", not the header's "your move"): it is Stuck or Costly, it Failed and its Feature is not back in the Queue or building, or its Feature waits on them as Today's Your move counts it, in Waiting on you or in a pull request that asks more than a review. Where the page cannot place the Feature, or knows nothing of its pull request, its Build's state speaks: Failed, Handed back or Stopped. Its line is washed.
function toLookAt(l: Line): boolean {
	if (l.troubles.length > 0) return true;
	const { feature, state } = l.build;
	const { standing } = l.repo.standingOf(feature);
	if (state === 'failed' && standing !== 'queue' && standing !== 'building') return true;
	if (standing === 'waiting') return true;
	if (standing === 'pull') return l.repo.pullAsksOf?.(feature) ?? WAITS_ON_YOU.includes(state);
	return standing === null && WAITS_ON_YOU.includes(state);
}

// Every Build of every repo, each with what is wrong with it at `now`
const linesOf = (input: Pick<FleetInput, 'repos' | 'now' | 'limits'>): Line[] =>
	input.repos.flatMap((repo) =>
		repo.builds.map((build): Line => ({
			repo,
			build,
			troubles: troublesOf(build, input.now, input.limits)
		}))
	);

// Where a Line sits: within to look at, those that spend money now first (Costly, then Stuck), then Failed, Handed back and the rest that wait on the person; then Building, Queued, and the rest.
function rank(l: Line): number {
	const { build: b, troubles } = l;
	if (troubles.includes('costly')) return 0;
	if (troubles.includes('stuck')) return 1;
	if (toLookAt(l)) return b.state === 'failed' ? 2 : b.state === 'handedBack' ? 3 : 4;
	if (b.state === 'building') return 5;
	return b.state === 'queued' ? 6 : 7;
}

// Problems first, by `rank`. Within each the latest to begin first, but the Queued in the order the Queue holds them.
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
function stateHtml(b: Build, troubles: readonly Trouble[], input: FleetInput): Html {
	const trouble = joinHtml(
		troubles.map(
			(t) =>
				html` <span class="trouble" data-trouble="${t}" title="${escape(troubleTitle(t, b, input))}"><i class="tmark" data-trouble="${t}" aria-hidden="true"></i>${TROUBLE_WORDS[t]}</span>`
		)
	);
	return html`<span class="bmark" data-bstate="${b.state}" aria-hidden="true"></span>${BUILD_STATE_WORDS[b.state]}${trouble}`;
}

// A Feature's Logbook page in its own repo: the Home repo's at `/features/<id>`, another's with that repo named, which the page reads from its recorded root. None for a repo whose .factory/ the page cannot read. The link is the Fleet's, so it names the Fleet for the Logbook's trail.
export function logbookHref(repo: FleetRepo | undefined, feature: string): Html | null {
	if (repo === undefined) return null;
	if (repo.home) return featureHref(feature, undefined, 'fleet');
	return repo.root === null || repo.problem !== null
		? null
		: featureHref(feature, repo.name, 'fleet');
}

const outLink = (href: string, text: Html, title: string, place?: 'pull') =>
	place === undefined
		? html`<a class="act ext" href="${escape(href)}" ${EXTERNAL} title="${escape(title)}">${text}</a>`
		: html`<a class="act ext" href="${escape(href)}" ${EXTERNAL} title="${escape(title)}" data-place="${place}">${text}</a>`;

// The class of each action's button, which places it in its slot
const SLOT_CLASS = { takeOver: 'take', giveGo: 'go', stop: 'stop' } as const satisfies Readonly<
	Record<FleetAction, string>
>;

// The Actions cell of a Feature's line: a button for each action offered on its latest Build, the one its Cause's move names drawn as the one to press (`data-suggested`). The press's result shows on a row of its own beneath the line (`resultRow`), so the line keeps its height.
function actionsCell(
	b: Build,
	troubles: readonly Trouble[],
	title: string,
	context: ActionContext,
	at: RowContext
): Html {
	const id = idText(b.feature);
	const named = title === id ? id : `${id}, ${title}`;
	// each in a slot of its own on every line (`inSlots`)
	const offered = inSlots(offeredActions(b, context, at));
	const suggested = suggestedAction(offered, causeOfBuild(b)?.cause, troubles.includes('costly'));
	const buttons = joinHtml(
		offered.map(
			(a) =>
				html`<button type="button" class="fact ${SLOT_CLASS[a]}"${a === suggested ? ' data-suggested' : ''} data-faction="${a}" data-ftarget="${escape(b.feature)}" data-fnamed="${escape(named)}" aria-label="${escape(ACTION_WORDS[a].button)} ${escape(named)}" title="${escape(ACTION_WORDS[a].hint)}">${escape(ACTION_WORDS[a].button)}</button>`
		),
		html` `
	);
	return html`<td class="col-act"><div class="cell">${buttons}</div></td>`;
}

// The row beneath a Feature's line where a press's result shows, as wide as the columns from the title on and on the line's wash, so a long fault wraps there and the line keeps its height; hidden until a press, and the page script fills it (and fills it again after a live swap)
function resultRow(s: Shelved, width: number): Html {
	const { build: b } = s.latest;
	return html`<tr class="fres" data-fres="${escape(s.key)}" data-repo="${escape(s.repo.name)}" data-feature="${escape(b.feature)}" data-nth="${b.nth}" data-lstate="${b.state}"${toLookAt(s.latest) ? ' data-look' : ''} hidden><td colspan="2"></td><td colspan="${width - 2}"><span class="fresult" data-fresult role="status"></span> <button type="button" class="fdismiss" data-fresdismiss hidden>Dismiss</button></td></tr>`;
}

// One Feature in one repo: its Builds newest first, and the latest (`newestBuilds`), which its line speaks for and an action belongs to
interface Shelved {
	readonly key: string;
	readonly repo: FleetRepo;
	readonly lines: readonly Line[];
	readonly latest: Line;
}

// The repos the Fleet lists, one entry for each name with every folder of it: a repo built in from a checkout and from Nightjar's own clone has two (docs/adr/0065), and is one repo to the person
export function reposByName(repos: readonly FleetRepo[]): (readonly [FleetRepo, ...FleetRepo[]])[] {
	const by = new Map<string, [FleetRepo, ...FleetRepo[]]>();
	for (const r of repos) {
		const same = by.get(r.name);
		if (same === undefined) by.set(r.name, [r]);
		else same.push(r);
	}
	return [...by.values()];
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
		const [standing] = newestBuilds(own.map((l) => l.build));
		const latest = newest.find((l) => l.build === standing);
		if (latest === undefined) throw new Error(`no Build for ${key}`);
		return { key, repo: latest.repo, lines: newest, latest };
	});
	const order = ordered(shelved.map((s) => s.latest));
	return shelved.sort((a, b) => order.indexOf(a.latest) - order.indexOf(b.latest));
}

// Whether a Feature is still in play on the Fleet: its latest Build did not open its draft, its draft has not merged, and its issue is not closed on the Tracker. A Feature whose latest Build ended on a person (Failed, Handed back or Stopped) is settled once the Tracker shows its issue closed; one that is queued, building or paused stays, so the person can still Stop it. A settled Feature has nothing left for the Fleet to stop or start, so the Fleet leaves it to the Board, the Table and Measures.
const inPlay = (build: Build, repo: FleetRepo): boolean => {
	const { feature, state } = build;
	if (state === 'draftOpened' || repo.standingOf(feature).standing === 'merged') return false;
	if (repo.conflictGone?.(build) === true) return false;
	return !(WAITS_ON_YOU.includes(state) && repo.closedOf?.(feature) === true);
};

// The Features the Fleet lists, in the problems-first order of their latest Builds
const shelvedInPlay = (lines: readonly Line[]): Shelved[] =>
	shelve(lines).filter((s) => inPlay(s.latest.build, s.repo));

// The actions the Fleet's lines offer on each Feature now, for a page that offers them away from the Fleet (the factory); none on a Feature the Fleet does not list
export const fleetOffers = (repos: readonly FleetRepo[], goes: ReadonlySet<string>) =>
	lineOffers(repos, goes, inPlay);

// When a Build ended: it began, then ran its time; none for one still in a Slot or waiting for one
function endedAt(b: Build): string | null {
	if (b.state === 'queued' || b.state === 'building' || b.startedAt === null) return null;
	const began = Date.parse(b.startedAt);
	if (Number.isNaN(began)) return null;
	return new Date(began + (b.durationMs ?? 0)).toISOString();
}

// A Build in a Slot's Workflow Steps beside its Feature's title, folded to one, so the title keeps its room: the running Step (else the last that ran, else the first) by its mark and name, in Blue Ink while it runs, and where it is among them, "lint-fix, 1 of 3"; how each stands in its tooltip and for a screen reader. The opened Build row holds what the Build is doing now.
function stepsHtml(steps: readonly StepStanding[]): Html {
	const said = steps.map((s) => `${s.name} ${s.said}`).join(', ');
	const live = steps.findIndex((s) => s.state === 'live');
	const ran = steps.findLastIndex((s) => s.state !== 'neutral');
	const at = live >= 0 ? live : Math.max(0, ran);
	const step = steps[at];
	if (step === undefined) return html``;
	return html`<small class="why fsteps" title="${escape(said)}"><span class="wfrow wf-${step.state}">${stateIcon(step.state)}${escape(step.name)}</span>, <span class="stepof">Step ${at + 1} of ${steps.length}</span><span class="sr">: ${escape(said)}</span></small>`;
}

// The Cause a Build was handed to the person for (GLOSSARY.md: Cause), as its Logbook recorded it, with its label and its move; none where it recorded none, or one it could not place
function causeOfBuild(
	b: Build
): { readonly cause: Cause; readonly label: string; readonly move: string } | null {
	return b.cause === undefined || b.cause === 'unknown'
		? null
		: { cause: b.cause, ...causeWords(b.cause) };
}

// A reason as a line or a Build row says it: its Cause's label first where one was recorded, then the reason as it was written
function reasonHtml(b: Build, text: string): Html {
	const cause = causeOfBuild(b);
	return cause === null ? escape(text) : html`<b>${escape(cause.label)}:</b> ${escape(text)}`;
}

// What a Build is doing now, or why it ended as it did, whole and wrapped, as the opened Builds are where a reason is read in full; a reason a newer Build of the same Feature gave already is named by that Build, so a repeated fault is read once
function saidHtml(b: Build, sameAs: number | null): Html {
	if (b.wait !== undefined) return html`<span class="said">${escape(b.wait.words)}</span>`;
	if (b.state === 'building' && b.lastStep !== null)
		return html`<code class="clip" title="${escape(b.lastStep)}">${escape(b.lastStep)}</code>`;
	if (b.reason === null) return html``;
	if (sameAs !== null)
		return html`<span class="said same" title="${escape(b.reason)}">Same reason as the ${escape(ordinal(sameAs))} Build</span>`;
	return html`<span class="said">${reasonHtml(b, b.reason)}</span>`;
}

// What a running Build's cost cell says while nothing is on its ledger and no Transcript gives an estimate: a cost not known yet, never a cost of nothing
const NOT_KNOWN_YET = html`<span class="none" title="Not known until its first Session ends">—</span>`;

// One Build in its Feature's history: what kind it was, its state (the latest's mark underlined, as in the run of marks), its base, when it began, how long it ran, its cost, what it did or why it ended, and its links; a pull request link only where a newer Build has not shown the same one
function buildRow(
	{ repo, build: b, troubles }: Line,
	sameAs: number | null,
	standing: Standing | null,
	input: FleetInput,
	row: { readonly latest: boolean; readonly pull: boolean }
): Html {
	const book = logbookHref(repo, b.feature);
	// a running Build counts in the browser, as the Table's does, so the row stays the same between events
	let time: Html | '' = '';
	if (b.state === 'building' && b.startedAt !== null)
		time = html`<time data-since="${escape(b.startedAt)}"></time>`;
	else if (b.durationMs !== null)
		time = html`<time class="took" title="${escape(elapsed(b.durationMs))}">${escape(took(b.durationMs))}</time>`;
	// where it went wrong, beside the reason it gives: only a Build that Failed or was Handed back
	const ended =
		b.state === 'failed' || b.state === 'handedBack' ? (repo.endedIn?.(b) ?? null) : null;
	const out: Html[] = [];
	if (book !== null)
		out.push(
			html`<a class="act" href="${book}#${buildAnchor(b.nth)}" title="Open the Logbook at the ${escape(ordinal(b.nth))} Build">Logbook</a>`
		);
	if (row.pull && b.pullUrl !== null && safeUrl(b.pullUrl))
		out.push(outLink(b.pullUrl, html`pull request`, 'Open the draft pull request', 'pull'));
	// the branch is pushed to the Build's own repo, so its compare view is that repo's
	const compare =
		b.state === 'building' && b.branch !== null ? repo.compare(b.branch, b.base) : null;
	if (compare !== null) out.push(outLink(compare, html`compare`, "Compare the Feature's branch"));
	return joinHtml([
		html`<tr data-bstate="${b.state}" data-kind="${b.kind}" data-repo="${escape(repo.name)}" data-feature="${escape(b.feature)}" data-nth="${b.nth}"${row.latest ? ' data-last' : ''}${troubles.length === 0 ? html`` : html` data-trouble="${escape(troubles.join(' '))}"`}${standing === null ? html`` : html` data-standing="${standing}"`}>`,
		html`<td class="col-kind">${KIND_WORDS[b.kind]} <small>${escape(ordinal(b.nth))} Build</small></td>`,
		html`<td class="col-bstate">${stateHtml(b, troubles, input)}</td>`,
		html`<td class="col-base">${b.base === null ? html`` : html`<code>${escape(b.base)}</code>`}</td>`,
		html`<td class="col-time">${b.startedAt === null ? html`` : stampHtml(b.startedAt)}</td>`,
		html`<td class="col-time">${time}</td>`,
		html`<td class="cost">${
			b.state === 'queued'
				? html``
				: b.state === 'building' && b.costUsd === 0 && (b.inFlightUsd ?? 0) === 0
					? NOT_KNOWN_YET
					: escape(dollars(b.costUsd))
		}</td>`,
		html`<td class="col-outcome"><div class="cell${ended === null ? '' : ' ended'}">${saidHtml(b, sameAs)}${ended === null ? html`` : endedInHtml(ended, 'fleet')}</div></td>`,
		html`<td class="col-links"><div class="cell">${joinHtml(out, html` `)}</div></td>`,
		html`</tr>`
	]);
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

// A Feature's Builds as a run of their state marks, oldest first and the latest underlined, each opening the Logbook at that Build, so the person reads how its Builds went before opening it; one Build draws its one mark, so the column is never blank. The marks are out of the Tab order, as the opened Builds hold the same links, each a stop of its own.
function runHtml(s: Shelved): Html {
	const book = logbookHref(s.repo, s.latest.build.feature);
	const oldest = [...s.lines].reverse();
	const shown = oldest.slice(-RUN_MARKS);
	const earlier = oldest.length - shown.length;
	const marks = shown.map(({ build: b }) => {
		const latest = b === s.latest.build;
		const words = escape(
			`${ordinal(b.nth)} Build, ${latest ? 'the latest, ' : ''}${KIND_WORDS[b.kind]}: ${BUILD_STATE_WORDS[b.state]}`
		);
		const last = latest ? ' data-last' : '';
		const mark = html`<i class="bmark" data-bstate="${b.state}" aria-hidden="true"></i>`;
		return book === null
			? html`<span class="bhit"${last} role="img" aria-label="${words}" title="${words}">${mark}</span>`
			: html`<a class="bhit"${last} href="${book}#${buildAnchor(b.nth)}" tabindex="-1" aria-label="${words}" title="${words}">${mark}</a>`;
	});
	return html`<span class="buildrun">${earlier === 0 ? html`` : html`<small>${earlier} earlier</small>`}${joinHtml(marks)}</span>`;
}

// Whether a line's Standing says what its latest Build's state says already (a Queued Build of a Feature in the Queue, a Building one of a Feature in Building), so its cell is left blank and the column says only what differs
const sameAsState = (state: BuildState, standing: Standing | null): boolean =>
	(state === 'queued' && standing === 'queue') || (state === 'building' && standing === 'building');

// Whether a drawn Standing cell's reason goes unsaid, as the Standing follows plainly from the latest Build's state: a Handed back Build of a Feature waiting on the person for the Signal it carries. The other plain pairs never reach the cell: a Queued Build in the Queue and a Building one in Building leave it blank (sameAsState), and a Draft opened Build has left the Fleet (inPlay).
const plainlyAgrees = (state: BuildState, p: Placed): boolean =>
	state === 'handedBack' && p.standing === 'waiting' && p.because === 'signal';

// A line's Standing in its word, or "Not on the Board" for a Feature on no Mat, then why it stands there in Muted after a middle dot, wherever that does not follow plainly from its latest Build's state; the reason wraps under the word where the cell is narrow, never cut off
function standingHtml(
	state: BuildState,
	p: Placed,
	input: FleetInput,
	facts: Html,
	lines: readonly Line[]
): Html {
	const word = p.standing === null ? NOT_ON_BOARD : input.standingWords[p.standing];
	const why = plainlyAgrees(state, p)
		? html``
		: html` <small class="sreason">· ${escape(reasonText(p))}</small>`;
	// Pull request links the Feature's draft where a Build names it, the newest first, so a move made "on the pull request" is one click from the line
	const url =
		p.standing === 'pull' ? lines.find((l) => l.build.pullUrl !== null)?.build.pullUrl : undefined;
	const said =
		url === undefined || url === null
			? html`${escape(word)}`
			: html`<a class="ext" href="${escape(url)}" ${EXTERNAL} title="Open the pull request">${escape(word)}<span class="sr"> (opens in a new tab)</span></a>`;
	// what stands in a pull request's way comes straight after the word, so the person reads it before the prose
	return html`<span class="sword">${said}</span>${facts}${why}`;
}

// When a line's latest Build ended, as the When column says it: for one that ended today, how long ago, which the page counts in the browser as it does a pull request's, with the day and time in its tooltip; for one that ended before today, the day and time
function whenHtml(ended: string, now: Date): Html {
	const at = new Date(ended);
	if (at.toDateString() !== now.toDateString() || at.getTime() > now.getTime())
		return stampHtml(ended);
	return html`<time data-since="${escape(ended)}" data-ago datetime="${escape(ended)}" title="${escape(stampText(ended))}"></time>`;
}

// Why a Failed or Handed back Build ended, on a row of its own under its Feature's line, on the line's wash and as wide as the columns from the title on, so the line stays one line: the Cause's label and the reason, wrapped to two lines, then the Cause's move, so the line says what to do next. The opened Builds hold the reason whole.
function whyRow(s: Shelved, whys: readonly Why[], width: number): Html {
	const { build: b, troubles } = s.latest;
	return html`<tr class="fwhy" data-fwhy="${escape(s.key)}" data-lstate="${b.state}"${troubles.length === 0 ? html`` : html` data-trouble="${escape(troubles.join(' '))}"`}${toLookAt(s.latest) ? ' data-look' : ''}><td colspan="2"></td><td colspan="${width - 2}">${joinHtml(whys.map(whyLine))}</td></tr>`;
}

// What a line's reason row says of one thing that needs the person: its name in semibold (a Cause's label, or Stuck or Costly), the words, the move that says what to do, and where more than one line shares the Cause and each offers Give the Go, one button that gives it to them all
interface Why {
	readonly label: string | null;
	readonly text: string;
	readonly move: string | null;
	readonly openIssue?: boolean;
	readonly batch?: Html;
}

// The Features in play that share a Cause and each offer Give the Go on their line, by Cause: a reason row whose Cause has more than one offers to give them all the Go at once
export type Kin = ReadonlyMap<
	Cause,
	readonly { readonly feature: string; readonly named: string }[]
>;

// The button on a reason row that gives the Go to every Feature in play with its Cause: two presses, as each line's own Give the Go asks
function batchButton(cause: Cause, kin: Kin): Html | undefined {
	const all = kin.get(cause) ?? [];
	if (all.length < 2) return undefined;
	const words = `Give the Go to the ${String(all.length)} Features with this Cause`;
	const named = all.map((k) => k.named).join('; ');
	return html`<button type="button" class="fbatch go" data-fbatch="${cause}" data-ftargets="${escape(all.map((k) => k.feature).join(' '))}" data-fnamed="${escape(named)}" title="${escape(named)}">${escape(words)}</button>`;
}

// The move of a Build whose Cause nothing recorded, or one recorded as unknown: the Fleet holds no Next step to read, so it points at the Logbook, which the title opens
const UNKNOWN_MOVE = 'Open its Logbook to see what failed, fix it, then give the Go again.';

// Why a Failed or Handed back Build ended, with its recorded Cause's label and move, else Cause unknown's label and a move that says where to look, so every reason row says what to do
function causeWhy(b: Build, told: string, openIssue: boolean, kin: Kin): Why {
	const cause = causeOfBuild(b);
	const batch = cause === null ? undefined : batchButton(cause.cause, kin);
	const [step, ...more] = b.handBackSteps ?? [];
	const forSession =
		step !== undefined && more.length === 0 && isSessions(step, b.handed?.open ?? []);
	return {
		label: cause?.label ?? causeWords('unknown').label,
		text: told,
		move: forSession ? REVIEW_FOR_SESSION : (cause?.move ?? UNKNOWN_MOVE),
		openIssue,
		...(batch === undefined ? {} : { batch })
	};
}

// What each trouble of a Building Build says in its reason row: what was seen, in words that do not change with the clock, and what the person can do
function troubleWhy(t: Trouble, b: Build, input: FleetInput): Why {
	if (t === 'stuck')
		return {
			label: TROUBLE_WORDS.stuck,
			text: `nothing written to its Logbook or its Transcript for ${String(Math.round(input.limits.stuckMs / 60_000))} minutes or more`,
			move: 'Open its Logbook to see what it did last, and Stop it if it hangs.'
		};
	const share = b.capUsd === null || b.capUsd === 0 ? 0 : (b.sessionUsd ?? 0) / b.capUsd;
	return {
		label: TROUBLE_WORDS.costly,
		text: `about ${dollars(b.sessionUsd ?? 0)} of its ${dollars(b.capUsd ?? 0)} cap (${String(Math.round(share * 100))}%), the Session in flight estimated from its Transcript`,
		move: 'Stop it now, or let it run on: at its cap Nightjar hands it back to you.'
	};
}

// Why a Stopped or Paused line that waits on the person is washed: what ended it, and what to do, so no washed line goes without a reason row
function heldWhy(b: Build): Why {
	return {
		label: BUILD_STATE_WORDS[b.state],
		text: b.reason ?? (b.state === 'stopped' ? 'a person stopped it' : 'a Pause ended it'),
		move: 'Give the Go to build it again, or build it yourself.'
	};
}

// One reason and its move as a block, the move always on a line of its own under the reason: the row under a line holds it, and so does the line's own title cell, which shows it only where the line stacks (760px and below), so it reads before the buttons there
function whyLine(why: Why): Html {
	return html`<div class="whyline"><small class="why${why.openIssue === true ? ' open-issue' : ''}" title="${escape(why.text)}">${why.label === null ? html`` : html`<b>${escape(why.label)}:</b> `}${escape(why.text)}</small>${why.move === null ? html`` : html`<small class="fmove">${escape(why.move)}</small>`}${why.batch ?? html``}</div>`;
}

// A Feature's id on its line, a link to the Tracker that opens in a new tab, which a screen reader hears and the opens-elsewhere arrow shows
function idLink(feature: string, repo: FleetRepo, links: Links): Html {
	const text = escape(lineId(feature, repo, links));
	const href = links.issue(feature);
	return href === null
		? text
		: html`<a class="ext" href="${escape(href)}" ${EXTERNAL} title="Open ${text} on ${escape(links.tracker ?? 'the Tracker')}">${text}<span class="sr"> (opens in a new tab)</span></a>`;
}

// One Feature's line on its repo's shelf: its latest Build's state with the button that opens its history, its id and title, the run of its Builds' marks, its Standing where it says more than the state, when its latest Build ended or how long it runs, what all its Builds cost, and the actions on it; its history follows as a hidden row the page script opens.
function featureLines(
	s: Shelved,
	index: number,
	input: FleetInput,
	sweep: string | null,
	context: ActionContext | null,
	width: number,
	kin: Kin
): Html {
	const { repo, build: b, troubles } = s.latest;
	const place = repo.standingOf(b.feature);
	const { standing } = place;
	// in Pull request, what stands in its pull request's way, by its mark, as the other views draw it
	const facts = standing === 'pull' ? (repo.pullFactsOf?.(b.feature) ?? []) : [];
	const factsHtml =
		facts.length === 0
			? html``
			: html` <span class="pfs">${joinHtml(
					facts.map((k) => factChip(k)),
					html` `
				)}</span>`;
	const title = titleOf(b.feature, b.title, input);
	const book = logbookHref(repo, b.feature);
	const count = s.lines.length === 1 ? html`1 Build` : html`${s.lines.length} Builds`;
	const id = html`fleet-builds-${index}`;
	const toggle = html`<button type="button" class="fopen" data-fopen="${escape(s.key)}" aria-expanded="false" aria-controls="${id}" aria-label="Show the ${count} of ${escape(title === idText(b.feature) ? title : `${idText(b.feature)}, ${title}`)}" title="Show its ${count}"></button>`;
	let time: Html | '' = '';
	if (b.state === 'building' && b.startedAt !== null)
		time = html`running <time data-since="${escape(b.startedAt)}"></time>`;
	else {
		const ended = endedAt(b);
		if (ended !== null) time = whenHtml(ended, input.now);
	}
	// why a Failed or Handed back Build ended (a Review's first Open issue where it left one), else its Steps while it builds, else its kind when it is not a first Build from the Go
	const why = b.state === 'failed' || b.state === 'handedBack' ? b.reason : null;
	const open = b.state === 'handedBack' ? firstOpenIssueLine(b.handed?.open) : null;
	const told = open ?? why;
	// what the reason row says: why it ended, or what is wrong with it while it builds
	const whys: Why[] =
		told !== null
			? [causeWhy(b, told, open !== null, kin)]
			: troubles.length > 0
				? troubles.map((t) => troubleWhy(t, b, input))
				: (b.state === 'stopped' || b.state === 'paused') && toLookAt(s.latest)
					? [heldWhy(b)]
					: [];
	// the Standing, where it says more than the state; a Feature on no Mat always says so, and why
	const said = standing !== null && sameAsState(b.state, standing) ? null : place;
	// a Build in a Slot's Workflow Steps, folded to the one it is on: in the Standing cell where that says nothing, so the title keeps its room, else under the title
	const steps =
		told === null && b.state === 'building' && b.steps !== undefined && b.steps.length > 0
			? stepsHtml(b.steps)
			: null;
	const stepsStand = steps !== null && said === null && facts.length === 0;
	const under =
		told !== null
			? html``
			: steps !== null
				? stepsStand
					? html``
					: steps
				: b.kind === 'build' && b.nth === 1
					? html``
					: html`<small>${KIND_WORDS[b.kind]}, ${escape(ordinal(b.nth))} Build</small>`;
	// a Build that waits to run a command says so under its title, before what else is said there
	const waits = b.wait === undefined ? html`` : html`<small>${escape(b.wait.words)}</small>`;
	const subtitle =
		whys.length === 0
			? html`${waits}${under}`
			: html`${waits}${under}<div class="whys">${joinHtml(whys.map(whyLine))}</div>`;
	// what all its Builds cost, a running one's Session in flight too, estimated from its Transcript until its ledger line is written
	const inFlight = s.lines.reduce((sum, l) => sum + (l.build.inFlightUsd ?? 0), 0);
	const spent =
		s.lines.reduce((sum, l) => sum + (l.build.state === 'queued' ? 0 : l.build.costUsd), 0) +
		inFlight;
	// a Feature with only Queued Builds has cost nothing yet, and says nothing, as its Build row does; one building with nothing on its ledger and no estimate from a Transcript yet has a cost the page does not know, not a cost of nothing
	const unspent = s.lines.every((l) => l.build.state === 'queued');
	const unknown = !unspent && b.state === 'building' && spent === 0;
	const cost = unspent
		? html`<td class="cost"></td>`
		: unknown
			? html`<td class="cost">${NOT_KNOWN_YET}</td>`
			: inFlight > 0
				? html`<td class="cost" title="What its ${count} cost so far, the Session in flight estimated from its Transcript">~${escape(dollars(spent))}</td>`
				: html`<td class="cost" title="What its ${count} cost">${escape(dollars(spent))}</td>`;
	const bases = [...new Set(s.lines.flatMap((l) => (l.build.base === null ? [] : [l.build.base])))];
	// each Build names the newest Build that gave its reason before it, so a repeated fault is said once; a pull request is linked on the newest Build that opened it
	const firstWith = new Map<string, number>();
	const pulls = new Set<string>();
	const rows = s.lines.map((l) => {
		const reason = l.build.state === 'building' ? null : l.build.reason;
		const sameAs = reason === null ? null : (firstWith.get(reason) ?? null);
		if (reason !== null && sameAs === null) firstWith.set(reason, l.build.nth);
		const url = l.build.pullUrl;
		const pull = url !== null && !pulls.has(url);
		if (url !== null) pulls.add(url);
		return buildRow(l, sameAs, standing, input, { latest: l === s.latest, pull });
	});
	const more = said === null ? undefined : REASON_MORE[said.because];
	const head = joinHtml(
		BUILD_COLUMNS.map(
			([cls, n]) => html`<th${cls === '' ? html`` : html` class="${cls}"`}>${n}</th>`
		)
	);
	return joinHtml([
		html`<tr class="fline" data-fline="${escape(s.key)}" data-lstate="${b.state}" data-repo="${escape(repo.name)}" data-feature="${escape(b.feature)}" data-nth="${b.nth}"${troubles.length === 0 ? html`` : html` data-trouble="${escape(troubles.join(' '))}"`}${toLookAt(s.latest) ? ' data-look' : ''}${standing === null ? html`` : html` data-standing="${standing}"`}${bases.length === 0 ? html`` : html` data-bases="${escape(bases.join(' '))}"`}${b.startedAt === null ? html`` : html` data-started="${escape(b.startedAt)}"`}${sweep === null ? html`` : html` data-sweep="${escape(sweep)}"`}>`,
		html`<td class="col-bstate"><div class="cell">${toggle}<span>${stateHtml(b, troubles, input)}</span></div></td>`,
		html`<td class="col-id">${idLink(b.feature, repo, input.links)}</td>`,
		html`<td class="col-title"><div class="cell">${nameHtml(b.feature, b.title, input, book)}${subtitle}</div></td>`,
		html`<td class="col-run">${runHtml(s)}</td>`,
		html`<td${said === null ? (stepsStand ? ' class="col-steps"' : '') : ' class="col-state"'}>${said === null ? (stepsStand ? steps : html``) : standingHtml(b.state, said, input, factsHtml, s.lines)}${said === null ? factsHtml : html``}</td>`,
		html`<td class="col-time">${time}</td>`,
		cost,
		context === null
			? html``
			: actionsCell(b, troubles, title, context, { latest: true, merged: standing === 'merged' }),
		html`</tr>`,
		whys.length === 0 ? html`` : whyRow(s, whys, width),
		context === null ? html`` : resultRow(s, width),
		html`<tr class="fbuilds" data-fbuilds="${escape(s.key)}" id="${id}" hidden><td colspan="${width}">${more === undefined ? '' : html`<p class="meta">${escape(more)}</p>`}<table class="builds" aria-label="The Builds of ${escape(idText(b.feature))}, newest first"><thead><tr>${head}</tr></thead><tbody>${joinHtml(rows)}</tbody></table></td></tr>`
	]);
}

// The two states a line names, each said in its column head's tooltip, so the two axes are never read as one
const AXIS_WORDS = {
	build: "How Nightjar's last piece of work on this Feature ended",
	standing: 'Where the Feature is now: its Mat on the Board'
} as const;

type Column = readonly ['' | 'col-time' | 'col-cost' | 'col-act', string, string?];

const COLUMNS: readonly Column[] = [
	['', 'Latest Build', AXIS_WORDS.build],
	['', 'Id'],
	['', 'Feature'],
	['', 'Its Builds'],
	['', 'Standing', AXIS_WORDS.standing],
	['col-time', 'When'],
	['col-cost', 'Cost']
];

// the columns, with Actions last where the page offers them
const columnsOf = (input: FleetInput): readonly Column[] =>
	input.actions === undefined ? COLUMNS : [...COLUMNS, ['col-act', 'Actions']];

const DAY_MS = 24 * 60 * 60_000;

// Whether a Build failed within the day before `now`: it ended when it began plus the time it ran.
function failedLately(b: Build, now: Date): boolean {
	if (b.state !== 'failed' || b.startedAt === null) return false;
	const ended = Date.parse(b.startedAt) + (b.durationMs ?? 0);
	return !Number.isNaN(ended) && ended > now.getTime() - DAY_MS && ended <= now.getTime();
}

// How many Features have a latest Build that Failed in the last 24 hours: the health strip's "failed in the last 24 hours"
const failedCount = (shelved: readonly Shelved[], now: Date): number =>
	shelved.filter((s) => failedLately(s.latest.build, now)).length;

// What each problem says of its repo, with the repo's folder written by `code`: as code in the Fleet's note, as plain text where a tag cannot go (an attribute)
const PROBLEM_WORDS: Readonly<
	Record<RepoProblem, (repo: FleetRepo, code: (text: string) => Html) => Html>
> = {
	missing: (r, code) =>
		html`is missing: its folder${r.root === null ? html`` : html` ${code(r.root)}`} is gone from disk, so only its Queue is listed`,
	unreadable: () =>
		html`could not be read: its .factory/ failed to load, so only its Queue is listed`,
	unfetched: () => html`is not fetched yet: the run fetches it when it builds there`
};

// Why a repo lists no more than its Queue, in the words of the Fleet's note and with no tag in them, so the sidebar can put them on an entry; null for a repo the Fleet reads whole
export const repoProblemWords = (repo: FleetRepo): Html | null =>
	repo.problem === null ? null : PROBLEM_WORDS[repo.problem](repo, escape);

// How many Features are to look at: the health strip's "to look at", which the sidebar's Fleet entry shows too. It is not the run header's "your move", which counts other Features.
const toLookAtCount = (shelved: readonly Shelved[]): number =>
	shelved.filter((s) => toLookAt(s.latest)).length;

// The same count, for a page that shows it without the Fleet (the sidebar's), so the two never count apart
export const toLookAtOf = (input: Pick<FleetInput, 'repos' | 'now' | 'limits'>): number =>
	toLookAtCount(shelvedInPlay(linesOf(input)));

// How many Features are to look at in each repo, by the repo's name: the health strip's "to look at", split by repo, so the repos' counts add up to it. A repo with none is not in the map.
export function toLookAtByRepo(
	input: Pick<FleetInput, 'repos' | 'now' | 'limits'>
): ReadonlyMap<string, number> {
	const counts = new Map<string, number>();
	for (const s of shelvedInPlay(linesOf(input)))
		if (toLookAt(s.latest)) counts.set(s.repo.name, (counts.get(s.repo.name) ?? 0) + 1);
	return counts;
}

// The health of the Fleet, counted in Features by their latest Build. First the switches, each a chip that shows only its Features, any pressed together showing the Features of every one: to look at, its figure the largest on the strip in Ink with Waiting on you's amber diamond, building now and queued. Then two facts that are not switches, in plain text: Failed in the last 24 hours, with Failed's mark, and the spend today across repos, which opens into each repo's below it without moving the strip (with one repo, it is that repo's, and opens to nothing). A repo that cannot be listed has its note beneath.
function strip(shelved: readonly Shelved[], input: FleetInput): Html {
	const latest = shelved.map((s) => s.latest);
	const count = (state: BuildState) => latest.filter((l) => l.build.state === state).length;
	const failed = failedCount(shelved, input.now);
	const look = toLookAtCount(shelved);
	const toggle = (state: BuildState, words: Html) =>
		html`<button type="button" class="stat" data-stat="${state}" data-fchip="${state}" aria-pressed="false"><span>${words}</span> <b>${count(state)}</b></button>`;
	const total = input.repos.reduce((sum, r) => sum + r.spentTodayUsd, 0);
	const named = reposByName(input.repos).map((same) => ({
		name: same[0].name,
		spentTodayUsd: same.reduce((sum, r) => sum + r.spentTodayUsd, 0),
		missing: same.every((r) => r.problem === 'missing')
	}));
	const spent = joinHtml(
		named
			.sort((a, b) => b.spentTodayUsd - a.spentTodayUsd || a.name.localeCompare(b.name))
			.map(
				(r) =>
					html`<li data-repo="${escape(r.name)}"><span class="clip" title="${escape(r.name)}">${escape(r.name)}</span> <b>${r.missing ? html`missing` : escape(dollars(r.spentTodayUsd))}</b></li>`
			)
	);
	const noted = joinHtml(
		input.repos
			.flatMap((r) => (r.problem === null ? [] : [{ repo: r, problem: r.problem }]))
			.map(
				({ repo: r, problem }) =>
					html`<p class="fleetnote" data-repo="${escape(r.name)}" data-problem="${problem}"><code>${escape(r.name)}</code> ${PROBLEM_WORDS[problem](r, (text) => html`<code>${escape(text)}</code>`)}</p>`
			)
	);
	return joinHtml([
		html`<section class="fleetstrip" aria-label="Fleet health"><div class="stats">`,
		// to look at reads the Standing and the Builds both, so it stands before the lead-in; the two switches after it filter by the latest Build alone, and their lead-in says so
		html`<div class="ftoggles" role="group" aria-label="Show only the Features that">`,
		html`<button type="button" class="stat look" data-stat="lookat" data-flook aria-pressed="false"${look > 0 ? ' data-ask' : ''} title="Features in Your move, or whose latest Build Failed, or that are Stuck or Costly"><span>to look at</span> <b>${look > 0 ? html`<i class="held-mark" aria-hidden="true"></i>` : html``}${look}</b></button>`,
		html`<span class="chips-label" title="${escape(AXIS_WORDS.build)}">Latest Build:</span>`,
		toggle('building', html`building now`),
		toggle('queued', html`queued`),
		html`</div><div class="facts">`,
		html`<div class="stat" data-stat="failed"${failed > 0 ? ' data-hot' : ''}><span>failed in the last 24 hours</span> <b>${failed > 0 ? html`<i class="bmark" data-bstate="failed" aria-hidden="true"></i>` : html``}${failed}</b></div>`,
		// with one repo its spend is the total, so there is nothing to open
		named.length === 1
			? html`<div class="stat" data-stat="spent"><span>spent today</span> <b>${escape(dollars(total))}</b></div>`
			: html`<div class="stat" data-stat="spent"><details class="spend" data-key="fleet-spend"><summary data-fold="fleet-spend"><span>spent today</span> <b>${escape(dollars(total))}</b> <small>across ${named.length} repos</small></summary><ul>${spent}</ul></details></div>`,
		html`</div></div>${noted}</section>`
	]);
}

// The time ranges of the filter, by the length of the span before now that a Build began in; 0 is no limit
const RANGES = [
	['any', 'Any time', 0],
	['hour', 'Last hour', 60 * 60_000],
	['day', 'Last 24 hours', DAY_MS],
	['week', 'Last 7 days', 7 * DAY_MS]
] as const;

const FILTER_NOTE = 'Builds in a Slot or waiting for one stay in view, whatever the range';

// The switch that opens every Feature's Builds, in the words of what its press does next
const FALL_WORDS = {
	show: "Show every Feature's Builds",
	hide: "Hide every Feature's Builds"
} as const;

// The filters past the health strip as menus, each a native select a keyboard reaches: the Repo beside the count where the Fleet lists more than one repo, as the one a person picks most (with one repo there is nothing to pick), and the rest (the time range, the Feature, the base branch and the Sweep) folded behind More filters. The page script applies them.
function filters(
	lines: readonly Line[],
	input: FleetInput
): { readonly repo: Html; readonly more: Html } {
	const sweeps = input.sweeps?.reads ?? [];
	// one native select, not four chips, so the filter bar stays short; "any" is its value with no limit
	const ranges = html`<label class="fpick" title="${FILTER_NOTE}"><span class="chips-label">Started</span><select data-ffilter="range">${joinHtml(
		RANGES.map(([k, name]) => html`<option value="${k}">${name}</option>`)
	)}</select></label>`;
	const natural = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });
	const titles = new Map<string, string>();
	for (const { build: b } of lines)
		if (!titles.has(b.feature))
			titles.set(
				b.feature,
				b.title !== null && b.title !== '' ? b.title : (input.titles?.get(b.feature) ?? '')
			);
	const menu = (key: Html, label: Html, any: Html, items: readonly [string, string][]) =>
		html`<label class="fpick"><span class="chips-label">${label}</span><select data-ffilter="${key}"><option value="">${any}</option>${joinHtml(
			items.map(([value, text]) => html`<option value="${escape(value)}">${escape(text)}</option>`)
		)}</select></label>`;
	// every repo the Fleet lists, one with no Build yet too, so the sidebar's link to it finds its option
	const repos = [...new Set(input.repos.map((r) => r.name))].sort(natural);
	const features = [...titles]
		.map(([id, title]): [string, string] => [
			id,
			title === ''
				? `${namedId(id, input.links)} (${UNTITLED})`
				: `${namedId(id, input.links)} ${title}`
		])
		.sort((a, b) => natural(a[1], b[1]));
	const bases = [
		...new Set(lines.flatMap((l) => (l.build.base === null ? [] : [l.build.base])))
	].sort(natural);
	// only a Sweep with a Feature that has a Build narrows anything, but every Sweep the page reads is offered, so a person can pick one that has none yet
	const sweepMenu =
		sweeps.length === 0
			? html``
			: menu(
					html`sweep`,
					html`Sweep`,
					html`Any Sweep`,
					sweeps.map((s): [string, string] => [
						s.id,
						`${namedId(s.id, input.links)} ${s.title}`.trim()
					])
				);
	const repoMenu = menu(
		html`repo`,
		html`Repo`,
		html`Any repo`,
		repos.map((r) => [r, r])
	);
	const outside = repos.length > 1;
	return {
		repo: outside ? repoMenu : html``,
		more: joinHtml([
			html`<details class="fleetfilters" data-key="fleet-filters"><summary data-fold="fleet-filters">More filters</summary>`,
			html`<div class="chips">${ranges}${menu(html`feature`, html`Feature`, html`Any Feature`, features)}${menu(
				html`base`,
				html`Base`,
				html`Any base`,
				bases.map((b) => [b, b])
			)}${sweepMenu}</div>`,
			html`</details>`
		])
	};
}

const DRAFT_WORDS = {
	draft: 'Draft',
	published: 'Published',
	merged: 'Merged',
	closed: 'Closed'
} as const satisfies Readonly<Record<DraftWord, string>>;

const CHECKS_WORDS = {
	green: 'Green',
	red: 'Red',
	running: 'Running'
} as const satisfies Readonly<Record<ChecksWord, string>>;

const RELEASE_WORDS = {
	'in release': 'In release',
	'not yet': 'Not yet',
	'no release branch': 'No release branch'
} as const satisfies Readonly<Record<ReleaseState, string>>;

// a cell with nothing to say yet
const NONE = '<span class="none" title="not known">-</span>';

// the order of the grid, which speaks of each repo's Build: its latest Build ranks by its state and troubles, as the Fleet ranks a line that needs the person (Costly, Stuck, Failed, Handed back), then Building, Queued and the rest; one with no Build yet comes after the rest
function gridRank(latest: Line | undefined): number {
	if (latest === undefined) return 8;
	const { build: b, troubles } = latest;
	if (troubles.includes('costly')) return 0;
	if (troubles.includes('stuck')) return 1;
	if (b.state === 'failed') return 2;
	if (b.state === 'handedBack') return 3;
	if (b.state === 'building') return 5;
	return b.state === 'queued' ? 6 : 7;
}

// One row of a Sweep's grid: the Feature in its repo, its latest Build's state, its draft, its Pull checks and whether its change is in release. The repo's words come from the Sweep's own read; the Build is the Fleet's.
function gridRow(
	row: SweepRow,
	latest: Line | undefined,
	repo: FleetRepo | undefined,
	input: FleetInput
): Html {
	const { links } = input;
	const b = latest?.build;
	const standing = (latest?.repo ?? repo)?.standingOf(row.feature).standing ?? null;
	const book = logbookHref(latest?.repo ?? repo, row.feature);
	const text = titleOf(row.feature, row.title, input);
	const name =
		book === null
			? escape(text)
			: html`<a class="open" href="${book}" title="Open the Logbook of ${escape(text)}">${escape(text)}</a>`;
	const named = row.repo ?? 'no Repo line';
	const out: Html[] = [];
	// the Build's pull request, else the one the Sweep's read found, so a draft built elsewhere opens from its row too
	const pullUrl = b?.pullUrl ?? row.url ?? null;
	if (pullUrl !== null && safeUrl(pullUrl))
		out.push(outLink(pullUrl, html`pull request`, 'Open the draft pull request', 'pull'));
	const draft =
		row.draft === null
			? NONE
			: html`<i class="prk ${row.draft}" aria-hidden="true"></i>${DRAFT_WORDS[row.draft]}`;
	// the Pull checks, with a conflict and changes requested beside them, worst first, each by the mark every view draws it with
	const facts = marksOf({
		...(row.checks === null ? {} : { checks: row.checks }),
		...(row.conflict === true ? { conflict: true } : {}),
		...(row.changes === true ? { changes: true } : {})
	});
	const checks =
		facts.length === 0
			? NONE
			: html`<span class="pfs">${joinHtml(
					facts.map((k) =>
						k === 'red' || k === 'running' || k === 'green'
							? html`<span class="pf chk ${k}">${factMark(k)}${CHECKS_WORDS[k]}</span>`
							: factChip(k)
					),
					html` `
				)}</span>`;
	// the release cell speaks only of a merged change; a draft not merged has none to move
	const release =
		row.release === null
			? NONE
			: html`<i class="rmark" data-release="${escape(row.release.replace(/ /g, '-'))}" aria-hidden="true"></i>${RELEASE_WORDS[row.release]}`;
	return joinHtml([
		html`<tr data-sstate="${b === undefined ? 'none' : b.state}" data-feature="${escape(row.feature)}" data-repo="${escape(named)}" data-insweep="${row.inSweep ? 'true' : 'false'}"${row.draft === null ? html`` : html` data-draft="${row.draft}"`}${row.checks === null ? html`` : html` data-checks="${row.checks}"`}${row.release === null ? html`` : html` data-release="${row.release}"`}${standing === null ? html`` : html` data-standing="${standing}"`}>`,
		html`<td class="col-repo"><div class="cell"><span class="clip" title="${escape(named)}">${escape(named)}</span>${row.inSweep ? '' : ' <span class="outsweep" title="This repo is no longer on the Sweep’s Repos line; its Feature is kept as it is">no longer in the Sweep</span>'}</div></td>`,
		html`<td class="col-title"><div class="cell">${idHtml(row.feature, links)}<span class="clip" title="${escape(text)}">${name}</span></div></td>`,
		html`<td class="col-bstate">${latest === undefined || b === undefined ? html`<span class="none">No Build yet</span>` : stateHtml(b, latest.troubles, input)}</td>`,
		html`<td class="col-draft">${draft}</td>`,
		html`<td class="col-checks">${checks}</td>`,
		html`<td class="col-release">${release}</td>`,
		html`<td class="col-links"><div class="cell">${joinHtml(out, html` `)}</div></td>`,
		html`</tr>`
	]);
}

// A Sweep as a grid (docs/adr/0023): one row per Feature under it, so one per repo, problems first as the Fleet's Features are, a repo whose Build failed at the top and a repo with no Build yet at the bottom, and within them by repo.
function sweepGrid(sweep: SweepRead, lines: readonly Line[], input: FleetInput): Html {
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
	const count = html`${sweep.rows.length} ${sweep.rows.length === 1 ? 'repo' : 'repos'}`;
	const head = joinHtml(
		(['Repo', 'Feature', 'Build', 'Draft', 'Pull request', 'Release', 'Links'] as const).map(
			(name) => html`<th>${name}</th>`
		)
	);
	const title = sweep.title === '' ? namedId(sweep.id, input.links) : sweep.title;
	return joinHtml([
		html`<section class="sweepgrid" data-sweepgrid="${escape(sweep.id)}" aria-label="Sweep ${escape(namedId(sweep.id, input.links))}">`,
		html`<h3>${idHtml(sweep.id, input.links)} <span class="clip" title="${escape(title)}">${escape(title)}</span> <small>${count}${out === 0 ? html`` : html`, ${out} no longer in the Sweep`}</small></h3>`,
		sweep.rows.length === 0
			? html`<p class="empty">no Feature under it yet: run <code>nightjar sweep</code></p>`
			: html`<div class="scroll" tabindex="0" role="region" aria-label="Sweep ${escape(namedId(sweep.id, input.links))} by repo"><table><thead><tr>${head}</tr></thead><tbody>${joinHtml(
					entries.map((e) => gridRow(e.row, e.latest, e.repo, input))
				)}</tbody></table></div>`,
		html`</section>`
	]);
}

// The Sweeps' grids, above the Builds; a read that failed says so beneath, whatever grids the last good read left
function sweepGrids(lines: readonly Line[], input: FleetInput): Html {
	const known = input.sweeps;
	if (known === undefined) return html``;
	const fault =
		known.fault === null
			? html``
			: html`<p class="fleetnote" data-sweeps-fault title="${escape(known.fault.why)}">The Sweeps could not be read: ${escape(offlineWords(known.fault.why))}</p>`;
	return html`${fault}${joinHtml(known.reads.map((s) => sweepGrid(s, lines, input)))}`;
}

// One repo's shelf: its name, what it holds and what it spent today, then a line per Feature, those that need the person first
function shelf(
	repo: FleetRepo,
	shelved: readonly Shelved[],
	start: number,
	input: FleetInput,
	sweepOf: ReadonlyMap<string, string>,
	context: ActionContext | null,
	kin: Kin
): Html {
	const columns = columnsOf(input);
	const head = joinHtml(
		columns.map(
			([cls, name, title]) =>
				html`<th${cls === '' ? html`` : html` class="${cls}"`}${title === undefined ? html`` : html` title="${escape(title)}"`}>${escape(name)}</th>`
		)
	);
	const said = html`${shelved.length === 1 ? html`1 Feature` : html`${shelved.length} Features`}, ${repo.problem === 'missing' ? html`missing` : html`${escape(dollars(repo.spentTodayUsd))} today`}`;
	const lines = joinHtml(
		shelved.map((s, i) =>
			featureLines(
				s,
				start + i,
				input,
				sweepOf.get(s.latest.build.feature) ?? null,
				context,
				columns.length,
				kin
			)
		)
	);
	return joinHtml([
		html`<section class="shelf" data-shelf="${escape(repo.name)}" aria-label="${escape(repo.name)}">`,
		reposByName(input.repos).length === 1
			? html``
			: html`<h3><span class="clip" title="${escape(repo.name)}">${escape(repo.name)}</span> <small>${said}</small></h3>`,
		html`<div class="scroll" tabindex="0" role="region" aria-label="Features of ${escape(repo.name)}"><table><thead><tr>${head}</tr></thead><tbody>${lines}</tbody></table></div>`,
		html`</section>`
	]);
}

// The Fleet's panel: the health strip, then a grid for each Sweep, then the count with More filters, then a shelf per repo of the Features in play, the repo with the worst trouble first, each holding a line per Feature in the problems-first order of its latest Build, on Paper unless it is in trouble, with its Builds as a run of marks and its history beneath for the page script to open. The filters narrow the lines in the browser.
export function fleetPanel(input: FleetInput): Html {
	const lines = linesOf(input);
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
	const shelved = shelvedInPlay(lines);
	// the Features in play that offer Give the Go, by their latest Build's Cause, so a reason row can offer it to all that share one
	const kin = new Map<Cause, { feature: string; named: string }[]>();
	if (context !== null)
		for (const { latest, repo } of shelved) {
			const { build: b } = latest;
			const cause = causeOfBuild(b)?.cause;
			if (cause === undefined) continue;
			const merged = repo.standingOf(b.feature).standing === 'merged';
			if (!offeredActions(b, context, { latest: true, merged }).includes('giveGo')) continue;
			const title = titleOf(b.feature, b.title, input);
			const id = idText(b.feature);
			kin.set(cause, [
				...(kin.get(cause) ?? []),
				{ feature: b.feature, named: title === id ? id : `${id}, ${title}` }
			]);
		}
	// the Builds of the Features in play, which the filter menus list
	const playing = shelved.flatMap((s) => s.lines);
	// the repos in the order of their first Feature, which is the worst trouble each holds
	const repos = reposByName(shelved.map((s) => s.repo)).map((same) => same[0]);
	let start = 0;
	const shelves = repos.map((repo) => {
		const own = shelved.filter((s) => s.repo.name === repo.name);
		const html = shelf(repo, own, start, input, sweepOf, context, kin);
		start += own.length;
		return html;
	});
	const features =
		shelved.length === 1 ? html`1 Feature in play` : html`${shelved.length} Features in play`;
	let body: Html;
	if (lines.length === 0) body = html`<p class="empty">no Builds yet</p>`;
	else if (shelved.length === 0)
		body = html`<p class="empty">Nothing in play: no Feature is building, queued or waiting on you. Drafts opened and merged are on the Board.</p>`;
	else {
		const { repo, more } = filters(playing, input);
		body = html`<div class="fleetcount chips"><p class="meta">${features}</p><button type="button" data-fall>${FALL_WORDS.show}</button>${repo}${more}<p class="meta"><span data-fshown></span> <button type="button" class="fclear" data-fclear hidden>Clear filters</button></p></div>${joinHtml(shelves)}<p class="empty fnone" data-fnone hidden>No Feature matches these filters. <button type="button" class="fclear" data-fclear>Clear filters</button></p><div class="fnotice" data-fnotice hidden></div>`;
	}
	return html`<div class="fleet"><h2 class="sr">Fleet</h2>${strip(shelved, input)}${sweepGrids(lines, input)}${body}</div>`;
}

const wordsOf = (part: 'button' | 'ask' | 'again' | 'working' | 'done' | 'failed') =>
	Object.fromEntries(FLEET_ACTIONS.map((a) => [a, ACTION_WORDS[a][part]]));

// What a page that takes these presses has before its own script, today's page and the factory alike: each action's words, and the post (src/browser/fleet-post.ts)
export const FLEET_POST_SCRIPT = joinScripts(
	serverValues({
		FLEET_DONE: wordsOf('done'),
		TAKE_BACK: TAKE_BACK_WORDS,
		FLEET_FAILED: wordsOf('failed'),
		FLEET_BUTTON: wordsOf('button'),
		FLEET_ASK: wordsOf('ask'),
		FLEET_AGAIN: wordsOf('again'),
		FLEET_WORKING: wordsOf('working'),
		unansweredWhy,
		ACTION_PATH
	}),
	browserScript('fleet-post')
);

// The page script's half of the filters and the opened histories, which the page's own script includes. The choices live in local storage and are applied again after each live swap; the lines keep the order the server gave them, and a filter only hides them, and a shelf with no line left. A value a menu no longer lists is dropped, so no filter hides every line behind a menu that says "any".
export const FLEET_SCRIPT = joinScripts(
	serverValues({
		// the states the health strip filters by; one an older page's chips stored is dropped, so no filter hides lines that no toggle shows pressed
		FLEET_STATES: ['building', 'queued'] satisfies BuildState[],
		FLEET_RANGES: Object.fromEntries(RANGES.map(([k, , ms]) => [k, ms])),
		FLEET_ALL: FALL_WORDS
	}),
	FLEET_POST_SCRIPT,
	browserScript('fleet')
);
