// The Measures tab of `nightjar ui` (`/#measures`), and the line of it the Overview keeps: how the factory worked over 7, 30 or 90 days beside the days before, or since a change to its setup beside as long before it, led by what was lost or reworked, and under them whether each Retro's Feature helped. Every window is drawn at once and the page shows the one picked, so the choice needs nothing stored and survives each swap of the panels; the page script keeps it in the URL (`#measures/90`).
import { escape, html, joinHtml, type Html } from './html.js';
import { conflictWorkWords } from './conflict-work.js';
import { MEASURE_DAYS, type Autonomy } from './measures.js';
import {
	FEWEST_BUILDS,
	type MergedRetro,
	type RetroMeasures,
	type RetroSide
} from './measures-retros.js';
import {
	dayKey,
	DEFAULT_WINDOW,
	isRework,
	WINDOW_DAYS,
	FEWEST_TO_COMPARE,
	type ChangeMeasures,
	type Compared,
	type Comparison,
	type Flow,
	type Headline,
	type LostBuild,
	type LostItem,
	type LostKind,
	type LostRow,
	type Money,
	type NotYours,
	type SessionsSummary,
	type WindowMeasures,
	yoursOf
} from './measures-window.js';
import type { StaysDenied } from './settings.js';
import type { Entry } from './spend.js';
import { EXTERNAL, featureHref, safeUrl, sessionHref } from './ui-links.js';
import { factMark, type PullMark } from './ui-pull-facts.js';
import type { MeasuresGlance, MeasuresView } from './ui-measures.js';
import { dollars, idText } from './view-text.js';

// A median length of time as a person reads it, to no finer than it means over weeks: whole minutes under an hour ("38 min"), hours and minutes under a day ("15h 21m"), then days and hours ("1d 12h").
export function spanText(ms: number): Html {
	const minutes = Math.round(Math.max(0, ms) / 60_000);
	if (minutes === 0) return ms > 0 ? html`&lt;1 min` : html`0 min`;
	if (minutes < 60) return html`${minutes} min`;
	if (minutes < 24 * 60)
		return html`${Math.floor(minutes / 60)}h ${escape(String(minutes % 60).padStart(2, '0'))}m`;
	const hours = Math.round(minutes / 60);
	return html`${Math.floor(hours / 24)}d ${hours % 24}h`;
}

// a cost as a figure shows it
const money = (usd: number): Html => escape(dollars(usd));
const plural = (n: number, one: string, many = `${one}s`): Html =>
	html`${n} ${escape(n === 1 ? one : many)}`;
// a share as a whole percent; one that rounds to 0% or 100% without being either says so, so $0.28 of $73.88 never reads as nothing
const percent = (share: number): Html =>
	share > 0 && share < 0.005
		? html`&lt;1%`
		: share < 1 && share >= 0.995
			? html`&gt;99%`
			: html`${Math.round(share * 100)}%`;
// a time of day as the page says it, such as 09:56 PM
const clock = (at: number | string) =>
	new Date(at).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
const code = (text: string) => html`<code>${escape(text)}</code>`;

// The words for each kind of a Session's work, as the spend splits it.
const STEP_WORDS = {
	build: 'Building Tickets',
	quick: 'Quick rounds',
	fix: 'Fix rounds',
	proof: 'Proof rounds',
	judge: 'Judging Takes',
	step: 'Step rounds',
	review: 'Reviewing the diff',
	pullChecks: 'Pull-check fixes',
	conflicts: 'Conflict fixes',
	feedback: 'Feedback rounds',
	reviewRound: 'Review rounds',
	preflight: 'Preflight',
	verify: 'Verifier',
	retro: 'Retros',
	survey: 'Surveys',
	shortlist: 'Shortlists',
	explore: 'Explorations'
} as const satisfies Readonly<Record<Entry['step'], string>>;

// The Retros section's id, which the advice to run a Retro links to.
const RETROS_ID = 'measures-retros';

// The kinds of Lost or reworked that answered a pull request's fact wear that fact's mark, the one every view draws it with, so Pull-check fixes reads as red Pull checks and Conflict fixes as a conflict
const LOST_MARK: Partial<Readonly<Record<LostKind, PullMark>>> = {
	pullChecks: 'red',
	conflicts: 'conflict'
};

// Each kind of Lost or reworked: its name, what one of it is called, and the change it points at.
const LOST: Readonly<
	Record<LostKind, { readonly name: string; readonly unit: string; readonly fix: Html }>
> = {
	unlanded: {
		name: 'Builds that failed, were handed back or were stopped',
		unit: 'Build',
		fix: html`Run ${code('nightjar retro')}: it reads the last 30 days' failed and handed-back Sessions and proposes changes to the repo's guidance (<a class="open" href="#${RETROS_ID}" data-to="${RETROS_ID}">see how past Retros did</a>). Each Build's Logbook says why it ended; every Session of these Builds is counted here.`
	},
	fixRounds: {
		name: 'Fix and Quick rounds',
		unit: 'Session',
		fix: html`The check went red on what a Session built. A ${code('quickCheck')} in factory.json catches the cheap failures before the full check; a failure that repeats belongs in the repo's guidance.`
	},
	reviewRounds: {
		name: 'Review rounds',
		unit: 'Session',
		fix: html`The Review asked for changes. What it keeps asking for belongs in the repo's guidance, where the next Session reads it.`
	},
	feedback: {
		name: 'Feedback rounds',
		unit: 'Session',
		fix: html`Each answered a request for changes on a draft. What you keep asking for often belongs in the spec.`
	},
	pullChecks: {
		name: 'Pull-check fixes',
		unit: 'Session',
		fix: html`The Pull checks failed where Nightjar's check passed. Make ${code('check')} run what the Pull checks run.`
	},
	conflicts: {
		name: 'Conflict fixes',
		unit: 'Session',
		fix: html`The base branch moved under a draft. A draft merged sooner meets fewer conflicts.`
	},
	retried: {
		name: 'Sessions that failed and were tried again',
		unit: 'Session',
		fix: html`A passing fault, such as an overloaded model, needs nothing. A Session that reached its budget had too much to do: split such Tickets smaller, or raise limits.ticketUsd in factory.json. A lasting fault is in the Session's Transcript; open it to see what broke.`
	},
	refused: {
		name: 'Tool calls the sandbox refused',
		unit: 'call',
		fix: html`Add a command Sessions need to ${code('allowedCommands')} in factory.json; the network and git writes stay denied whatever it lists.`
	},
	flaky: {
		name: 'Flaky tests',
		unit: 'time',
		fix: html`Fix or quarantine each test named here, or name it in the repo's guidance so Sessions do not chase it. Each ran the check again, though no Fix round was spent.`
	},
	setup: {
		name: 'Setup commands that failed',
		unit: 'time',
		fix: html`factory.json's ${code('setup')} failed in a new worktree, so its Feature stopped there.`
	},
	paused: {
		name: 'Pauses',
		unit: 'pause',
		fix: html`A Pause on the Daily limit: raise ${code('dailyUsd')} in your own settings, or give the Go to fewer Features a day. One on a Rate limit or a Usage limit is set outside Nightjar: nothing to change.`
	}
};

const FAILURE_WORDS: Readonly<Record<string, string>> = {
	passing: 'a passing fault, such as an overloaded model',
	budget: 'it reached its budget',
	lasting: 'a lasting fault',
	other: 'no reason recorded'
};

const STATE_WORDS = { failed: 'Failed', handedBack: 'Handed back', stopped: 'Stopped' } as const;

// Why a refused call cannot be added to allowedCommands, as its item says it.
const DENIED_WORDS = {
	network: 'stays denied: network',
	git: 'stays denied: git writes',
	tool: 'not a command',
	redirect: 'stays denied: writes to a file'
} as const satisfies Readonly<Record<StaysDenied, string>>;

// The commands a row's refused calls name that allowedCommands could allow, each once, as Bash permission patterns; a call cut short is left out, as its pattern would be wrong.
export function addable(items: readonly LostItem[]): string[] {
	const found = items.flatMap((i) =>
		i.denied === undefined && i.text.startsWith('Bash: ') && !i.text.endsWith('…')
			? [i.text.slice('Bash: '.length)]
			: []
	);
	return [...new Set(found)];
}

const OUTSIDE = html`Nightjar commits and pushes itself, and runs ${code('setup')} outside the sandbox, with the network.`;

// What to change for a row, by what the window shows: Fix rounds in a repo that has a quick command point at its guidance, not at adding one; refused calls offer only the commands allowedCommands can allow, ready to copy into its list, and why the rest cannot be on a line of its own after the copy button.
function fixOf(row: LostRow, w: Compared): Html {
	if (row.kind === 'fixRounds' && w.quickCheck)
		return html`The check went red on what a Session built, and the repo's ${code('quickCheck')} already catches the cheap failures before it. What keeps failing the full check belongs in the repo's guidance, where the next Session reads it.`;
	if (row.kind !== 'refused') return LOST[row.kind].fix;
	const commands = addable(row.items);
	const denied = row.items.some((i) => i.denied !== undefined);
	const why = row.items.some((i) => i.denied === 'redirect')
		? html`${OUTSIDE} A command that writes its output to a file with ${code('>')} is refused, even one the list holds.`
		: OUTSIDE;
	if (commands.length === 0)
		return html`None of these can be added to ${code('allowedCommands')}: ${why} What Sessions keep reaching for belongs in the repo's guidance.`;
	const list = commands.map((c) => JSON.stringify(c)).join(', ');
	return html`Add the commands Sessions need to ${code('allowedCommands')} in factory.json: <code class="paste">${escape(list)}</code> <button type="button" class="copy" data-copy="${escape(list)}" aria-label="Copy the commands for allowedCommands">copy</button>${denied ? html` <span class="denied">The calls marked as staying denied cannot be added: ${why}</span>` : html``}`;
}

// What of a row's dollars no change to the repo prevents, in words, such as "$14.00 of it stopped or failed on a passing fault"; empty when none of it is.
function notYoursText(row: LostRow): Html {
	const by = row.notYours;
	if (by === null) return html``;
	const why = {
		stopped: 'stopped',
		passing: 'failed on a passing fault'
	} as const satisfies Readonly<Record<NotYours, string>>;
	const parts = (['stopped', 'passing'] as const).filter((k) => by[k] > 1e-9);
	if (parts.length === 0) return html``;
	const usd = parts.reduce((sum, k) => sum + by[k], 0);
	return html`${money(usd)} of it ${escape(parts.map((k) => why[k]).join(' or '))}`;
}

// What the figures of one section are of: the key its rows and folds are named by, what they are compared with, and what it says when nothing was spent.
interface Scope {
	readonly key: Html;
	readonly then: Html;
	readonly nothing: Html;
}

const windowScope = (days: number): Scope => ({
	key: html`${days}`,
	then: html`the ${days} days before`,
	nothing: html`Nothing spent in the last ${days} days`
});

// A change against the period before, as an arrow drawn in CSS and words that say which way (`up` and `down`), so the colour of nothing carries it.
function change(
	now: number | null,
	before: number | null,
	o: {
		readonly then: Html;
		readonly format: (n: number) => Html;
		readonly up: string;
		readonly down: string;
		readonly known: boolean;
		// say what it compares with for everyone, not for a screen reader alone
		readonly said?: boolean;
		// whether the change says anything; one that does not gets words and no arrow
		readonly compare?: Comparison;
		// the figure already says how many drafts are not read yet
		readonly unreadSaid?: boolean;
	}
): Html {
	// the window's line says once what is compared; a screen reader hears it on each
	const { then } = o;
	const tail = (words: Html) =>
		o.said === true ? html` ${words}` : html`<span class="sr"> ${words}</span>`;
	if (!o.known) return html`<span class="delta">no earlier data</span>`;
	const not = o.compare === undefined ? null : uncompared(o.compare, then, o.unreadSaid === true);
	if (not !== null) return html`<span class="delta">${not}</span>`;
	if (now === null || before === null)
		return html`<span class="delta">${before === null ? html`none` : o.format(before)}${tail(then)}</span>`;
	const diff = now - before;
	if (Math.abs(diff) < 1e-9)
		return html`<span class="delta">the same${tail(html`as ${then}`)}</span>`;
	const way = diff > 0 ? 'up' : 'down';
	return html`<span class="delta"><i class="arrow" data-way="${way}" aria-hidden="true"></i>${o.format(Math.abs(diff))} ${escape(diff > 0 ? o.up : o.down)}${tail(html`than ${then}`)}</span>`;
}

// Why a figure's change is not drawn, in words, or null when it is: too few merges or drafts to compare, too many not read yet, or nothing spent before.
function uncompared(c: Comparison, then: Html, unreadSaid: boolean): Html | null {
	switch (c.kind) {
		case 'compare':
			return null;
		case 'few': {
			const many =
				c.n === 0 ? html`no ${c.of}` : plural(c.n, c.of === 'merges' ? 'merge' : 'draft');
			return html`${many}${c.period === 'before' ? ' before' : ''}, too few to compare`;
		}
		case 'unread':
			if (c.period === 'now' && unreadSaid) return html`too soon to compare`;
			return html`${plural(c.unread, 'draft')}${c.period === 'before' ? ' before' : ''} not read yet, too soon to compare`;
		case 'unspent':
			return html`nothing spent ${then}`;
	}
}

// What of the lost total a change to the repo could save, after the total, when some of it is not: the rest was stopped or met a Passing fault.
function yoursText(h: Headline): Html {
	if (h.lostUsd - h.yoursUsd < 0.005) return html``;
	return h.yoursUsd < 0.005
		? html`; none of it yours to fix`
		: html`; <b>${money(h.yoursUsd)}</b> of it yours to fix`;
}

// The window's first line, its weightiest: what was lost or reworked, its share of the spend, and its change.
function leadHtml(w: Compared, scope: Scope): Html {
	const { now, before } = w;
	const total =
		now.sessions === 0
			? scope.nothing
			: now.lostUsd === 0
				? html`<b>Nothing</b> lost or reworked of the ${money(now.spentUsd)} spent`
				: html`<b>${money(now.lostUsd)}</b> lost or reworked, <b>${percent(now.lostShare ?? 0)}</b> of the ${money(now.spentUsd)} spent${yoursText(now)}`;
	const shareThen =
		before?.lostShare == null || now.lostUsd === before.lostUsd
			? html``
			: html` <small>(${percent(before.lostShare)} of spend then)</small>`;
	const since =
		before === null
			? html``
			: html`<p class="since">${change(now.lostUsd, before.lostUsd, {
					then: scope.then,
					format: money,
					up: 'more',
					down: 'less',
					known: true,
					said: true,
					compare: w.compare.lost
				})}${w.compare.lost.kind === 'compare' ? shareThen : html``}</p>`;
	// a window that spent and lost nothing ran clean, and says so in Built Green; one that spent nothing has nothing to praise
	const state = now.sessions === 0 ? 'idle' : now.lostUsd === 0 ? 'clean' : null;
	return html`<div class="lead"${state === null ? html`` : html` data-lost="${state}"`}><p>${total}</p>${since}</div>`;
}

const autonomyShare = (a: Autonomy) => (a.kind === 'share' ? a.share : null);

function autonomyValue(a: Autonomy): { value: Html; small: Html } | null {
	switch (a.kind) {
		case 'share':
			return {
				value: percent(a.share),
				small: html`${a.autonomous} of ${a.merged} merged with no commit by a person`
			};
		case 'none merged':
			return { value: html`-`, small: html`none merged yet` };
		case 'not read':
			return { value: html`-`, small: html`not read from the Code host yet` };
		case 'unavailable':
			return null;
	}
}

// A name that opens its definition under it, keyed by its window so it stays open across a swap.
const definition = (name: Html, define: { readonly key: string; readonly text: string }) =>
	html`<details class="define" data-key="${escape(define.key)}"><summary data-fold="${escape(define.key)}">${name}</summary><p>${escape(define.text)}</p></details>`;

// A figure's name, and where it needs one, its definition: a fold on the name that opens under the figure's change, with a dotted underline as the Cost fold has, so a keyboard, a finger and a screen reader reach what a hover alone would hide. Its key holds the window, so it stays open across a swap.
const figure = (
	name: Html,
	value: Html,
	small: Html,
	delta: Html,
	define?: { readonly key: string; readonly text: string }
) => {
	const term =
		define === undefined
			? name
			: html`<details class="define" data-key="${escape(define.key)}"><summary data-fold="${escape(define.key)}">${name}</summary><p class="sr">${escape(define.text)}</p></details>`;
	// what the eye reads opens under the change, so the value does not move; a screen reader has it in the fold
	const shown =
		define === undefined
			? html``
			: html`<dd class="def" aria-hidden="true">${escape(define.text)}</dd>`;
	return html`<div class="figure"><dt>${term}</dt><dd><b>${value}</b> <small>${small}</small></dd><dd>${delta}</dd>${shown}</div>`;
};
// a definition's key: its section and its figure
const defined = (section: Html, figure: string, text: string) => ({
	key: `define-${section}-${figure}`,
	text
});

// under FEWEST_TO_COMPARE a median says no more than the few it is of: one is itself, two are their average
const medianOf = (n: number, what: string) =>
	n >= FEWEST_TO_COMPARE
		? html`median of ${plural(n, what)}`
		: n === 1
			? html`1 ${escape(what)}`
			: html`average of ${plural(n, what)}`;

// What the Merged figure says of the drafts the Code host has not been asked about yet; when it next is, the tab's heading says once.
const unreadText = (unread: number) => (unread === 0 ? html`` : html`, ${unread} not read yet`);

// The numbers at the top: merged pull requests, Autonomy, both costs, the time to a draft and the time from a draft to its merge; three where the Code host cannot say what merged.
function headlineHtml(w: Compared, scope: Scope): Html {
	const { now, before } = w;
	const { then } = scope;
	const section = scope.key;
	const known = before !== null;
	const n = (x: number) => html`${x}`;
	const time = (ms: number) => spanText(ms);
	const parts: Html[] = [];
	if (now.merged !== null) {
		parts.push(
			figure(
				html`Merged pull requests`,
				n(now.merged),
				html`of ${plural(now.pulls, 'draft')}${unreadText(now.unread)}`,
				change(now.merged, before?.merged ?? null, {
					then,
					format: n,
					up: 'more',
					down: 'fewer',
					known,
					compare: w.compare.merged,
					unreadSaid: true
				}),
				defined(
					section,
					'merged',
					'Of the drafts opened in these days, those the Code host says merged. It is asked once an hour.'
				)
			)
		);
	} else {
		parts.push(
			figure(
				html`Draft pull requests`,
				n(now.pulls),
				html`opened`,
				change(now.pulls, before?.pulls ?? null, {
					then,
					format: n,
					up: 'more',
					down: 'fewer',
					known,
					compare: w.compare.merged
				})
			)
		);
	}
	const autonomy = autonomyValue(now.autonomy);
	if (autonomy !== null) {
		parts.push(
			figure(
				html`Autonomy`,
				autonomy.value,
				autonomy.small,
				change(
					autonomyShare(now.autonomy) === null
						? null
						: Math.round((autonomyShare(now.autonomy) ?? 0) * 100),
					before === null || autonomyShare(before.autonomy) === null
						? null
						: Math.round((autonomyShare(before.autonomy) ?? 0) * 100),
					{
						then,
						format: (x) => plural(x, 'point'),
						up: 'higher',
						down: 'lower',
						known,
						compare: w.compare.autonomy
					}
				),
				defined(
					section,
					'autonomy',
					"The share of merged pull requests whose commits are all Nightjar's: one commit by a person counts against it."
				)
			)
		);
	}
	parts.push(
		figure(
			html`Median cost per pull request`,
			now.costPerPullUsd === null ? html`-` : money(now.costPerPullUsd),
			now.costPerPullUsd === null ? html`no draft opened` : html`of ${plural(now.pulls, 'draft')}`,
			change(now.costPerPullUsd, before?.costPerPullUsd ?? null, {
				then,
				format: money,
				up: 'more',
				down: 'less',
				known,
				compare: w.compare.costPerPull
			}),
			defined(
				section,
				'cost-per-pull',
				"The middle of what each draft cost: the Sessions behind it, from its Build's start through the rounds on the draft."
			)
		)
	);
	if (now.merged !== null) {
		parts.push(
			figure(
				html`Spend per merged pull request`,
				now.costPerMergedUsd === null ? html`-` : money(now.costPerMergedUsd),
				now.costPerMergedUsd === null
					? html`no merges yet`
					: html`${money(now.spentUsd)} spent ÷ ${now.merged} merged`,
				change(now.costPerMergedUsd, before?.costPerMergedUsd ?? null, {
					then,
					format: money,
					up: 'more',
					down: 'less',
					known,
					compare: w.compare.costPerMerged
				}),
				defined(
					section,
					'cost-per-merged',
					'Everything these days spent, failed work included, divided by the pull requests that merged.'
				)
			)
		);
	}
	parts.push(
		figure(
			html`Time to pull request`,
			now.timeToPullMs === null ? html`-` : time(now.timeToPullMs),
			now.timeToPullMs === null
				? html`no draft opened`
				: html`median, from its Build's start to the draft`,
			change(now.timeToPullMs, before?.timeToPullMs ?? null, {
				then,
				format: time,
				up: 'slower',
				down: 'faster',
				known,
				compare: w.compare.timeToPull
			})
		)
	);
	if (now.merged !== null) {
		parts.push(
			figure(
				html`Time to merge`,
				now.timeToMergeMs === null ? html`-` : time(now.timeToMergeMs),
				now.timeToMergeMs === null ? html`no merges yet` : medianOf(now.mergeTimed, 'merge'),
				change(now.timeToMergeMs, before?.timeToMergeMs ?? null, {
					then,
					format: time,
					up: 'slower',
					down: 'faster',
					known,
					compare: w.compare.timeToMerge
				}),
				defined(
					section,
					'time-to-merge',
					'From a draft opening to its merge: the time it waited on your review.'
				)
			)
		);
	}
	return html`<dl class="headline">${joinHtml(parts)}</dl>`;
}

const featureLink = (item: Pick<LostItem, 'feature' | 'title'>) =>
	item.feature === null
		? html``
		: html`<a class="open" href="${featureHref(item.feature, undefined, 'measures')}">${escape(idText(item.feature))}${item.title === null ? html`` : html` ${escape(item.title)}`}</a>`;

// every row's link reads "last Session", so a screen reader, listing the links, hears what each is for
const sessionLink = (item: LostItem, forWhat: Html) =>
	item.session === null
		? html``
		: html`<a class="open" href="${sessionHref(item.session, 'measures')}">last Session<span class="sr"> ${forWhat}</span></a>`;

const buildHtml = (b: LostBuild) => html`<li>${featureLink(b)} <small>${money(b.usd)}</small></li>`;

function itemHtml(kind: LostKind, item: LostItem): Html {
	const cost = item.usd === null ? html`` : html`<b>${money(item.usd)}</b>`;
	switch (kind) {
		case 'unlanded': {
			// a reason, then the Builds that ended for it, each linked to its Feature's Logbook
			const builds = joinHtml((item.builds ?? []).map(buildHtml));
			return html`<li class="reason"><span class="why">${STATE_WORDS[item.state ?? 'failed']}: ${item.text === '' ? html`no reason recorded` : escape(item.text)} <span class="said">${plural(item.times, 'Build')}</span></span>${cost}${builds === '' ? html`` : html`<ul class="builds">${builds}</ul>`}</li>`;
		}
		case 'fixRounds':
		case 'reviewRounds':
		case 'feedback':
		case 'pullChecks':
		case 'conflicts':
			return html`<li>${featureLink(item) || 'no Feature'} <span class="said">${plural(item.times, 'Session')}</span>${cost}</li>`;
		case 'retried':
			return html`<li><span class="said">${escape(FAILURE_WORDS[item.text] ?? item.text)}, ${plural(item.times, 'Session')}</span> ${sessionLink(item, html`that failed: ${escape(FAILURE_WORDS[item.text] ?? item.text)}`)}${cost}</li>`;
		case 'refused':
			return html`<li>${code(item.text)} <span class="said">${plural(item.times, 'time')}${item.denied === undefined ? html`` : html`, ${DENIED_WORDS[item.denied]}`}</span> ${sessionLink(item, html`for ${escape(item.text)}`)}</li>`;
		case 'flaky':
			return html`<li>${code(item.text)} <span class="said">${plural(item.times, 'time')}</span> ${featureLink(item)}</li>`;
		case 'setup':
			return html`<li>${code(item.text)} <span class="said">failed ${plural(item.times, 'time')}</span> ${featureLink(item)}</li>`;
		case 'paused':
			return html`<li><span class="said">${escape(item.text)}, ${plural(item.times, 'time')}</span></li>`;
	}
}

// How many items an open Lost row shows before it folds the rest, and where the two lists of Conflict work end.
export const ITEMS_SHOWN = 8;

// Every bar on the tab is as long as its share of the window's spend, at least 1% so a sliver shows, so a Lost row's bar and a bar under Where the money went read on one scale. One under 5% is marked small: a phone leaves it out rather than draw a stray tick.
const SMALL_SHARE = 0.05;
const barOf = (usd: number, spent: number) => {
	const share = usd / spent;
	return {
		size: html`inline-size:${Math.min(100, Math.max(1, Math.round(share * 100)))}%`,
		small: share < SMALL_SHARE ? html` data-small="true"` : html``
	};
};

// A pull request by its number, linked where its address is a web page; not known where its Logbook names none
const pullNumber = (url: string | null): Html => {
	if (url === null) return html` <span class="said">pull request not known</span>`;
	const number = /(\d+)\/?$/.exec(url)?.[1];
	const name = html`pull request${number === undefined ? '' : escape(` #${number}`)}`;
	return safeUrl(url)
		? html` <a class="open" href="${escape(url)}" ${EXTERNAL}>${name}</a>`
		: html` <span class="said">${name}</span>`;
};

// Under the Conflict fixes row, beside its Features' Sessions: the period's costliest pull requests with their Conflict work, and its most conflicted files.
function conflictListsHtml(w: Compared): Html {
	if (w.conflictPulls.length === 0) return html``;
	const pulls = joinHtml(
		w.conflictPulls
			.slice(0, ITEMS_SHOWN)
			.map(
				(p) =>
					html`<li>${featureLink(p)}${pullNumber(p.url)} <span class="said">${escape(conflictWorkWords(p.work))}</span></li>`
			)
	);
	const files = joinHtml(
		w.conflictFiles
			.slice(0, ITEMS_SHOWN)
			.map(
				(f) =>
					html`<li>${code(f.file)} <span class="said">in ${plural(f.fixes, 'Conflict fix', 'Conflict fixes')}</span></li>`
			)
	);
	return html`<h4>Costliest pull requests</h4><ul class="items conflictpulls">${pulls}</ul>${files === '' ? html`` : html`<h4>Most conflicted files</h4><ul class="items conflictfiles">${files}</ul>`}`;
}

function lostRowHtml(row: LostRow, w: Compared, scope: Scope): Html {
	const kind = LOST[row.kind];
	const mark = LOST_MARK[row.kind];
	const spent = w.now.spentUsd;
	const amount =
		row.usd === null
			? html`<span class="amount">${plural(row.count, kind.unit)}</span>`
			: html`<span class="amount"><b>${money(row.usd)}</b> <small>${plural(row.count, kind.unit)}</small></span>`;
	// what of it no change to the repo prevents, a small line of its own under the amount
	const notYours = notYoursText(row);
	const note = notYours === '' ? html`` : html`<small class="notyours">${notYours}</small>`;
	// a row that cost nothing says so, rather than 0% of spend
	const share =
		row.usd === null || spent === 0
			? html`<span class="share"></span>`
			: row.usd === 0
				? html`<span class="share">none</span>`
				: html`<span class="share" title="Of ${money(spent)} spent in the window">${percent(row.usd / spent)} of spend</span>`;
	const was = row.before;
	const before = (() => {
		if (was === null) return html`<span class="delta">no earlier data</span>`;
		if (row.usd !== null && was.usd !== null)
			return change(row.usd, was.usd, {
				then: scope.then,
				format: money,
				up: 'more',
				down: 'less',
				known: true,
				compare: w.compare.lost
			});
		return change(row.count, was.count, {
			then: scope.then,
			format: (n) => html`${n}`,
			up: 'more',
			down: 'fewer',
			known: true
		});
	})();
	// a bar as long as the row's share of the window's spend, so the rows rank and the bar says how much of the whole they took; a row that cost nothing draws none
	const bar = (() => {
		if (row.usd === null || row.usd <= 0 || spent <= 0) return '';
		const { size, small } = barOf(row.usd, spent);
		return html`<span class="lostbar"${small} aria-hidden="true"><i style="${size}"></i></span>`;
	})();
	const items = (list: readonly LostItem[]) => joinHtml(list.map((i) => itemHtml(row.kind, i)));
	const key = lostKey(scope.key, row.kind);
	// the rest open in place, a fold of their own that stays open, and keeps focus, across a swap
	const rest = row.items.slice(ITEMS_SHOWN);
	const more =
		rest.length === 0
			? html``
			: html`<details class="rest" data-key="${key}-more"><summary data-fold="${key}-more">and ${rest.length} more</summary><ul class="items">${items(rest)}</ul></details>`;
	// a row Change first names offers the way back to it
	const back = w.changeFirst.includes(row.kind)
		? html`<a class="open back" href="#first-${scope.key}" data-back="${key}">Back to Change first</a>`
		: html``;
	return html`<details class="lost" id="${key}" data-key="${key}"><summary data-fold="${key}"><span class="what">${mark === undefined ? html`` : factMark(mark)}${escape(kind.name)}</span>${amount}${note}${share}${before}${bar}</summary><div class="body"><p class="fix">${fixOf(row, w)}</p><ul class="items">${items(row.items.slice(0, ITEMS_SHOWN))}</ul>${more}${row.kind === 'conflicts' ? conflictListsHtml(w) : html``}${back}</div></details>`;
}

// A row's key, its id and the key its fold keeps across a swap; the kind's name is kebab-cased, so no code name reaches the page's text or attributes
const lostKey = (section: Html, kind: LostKind) =>
	html`lost-${section}-${escape(kind.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`))}`;

// The kinds that had something in the window before and nothing in this one, on one Muted line rather than a row each.
function quietHtml(w: Compared): Html {
	if (w.quiet.length === 0) return html``;
	const was = (r: LostRow) =>
		r.before === null ? '' : r.usd === null ? String(r.before.count) : dollars(r.before.usd ?? 0);
	const kinds = w.quiet.map((r) => `${LOST[r.kind].name} (${was(r)} before)`).join(', ');
	return html`<p class="meta quiet">None this time: ${escape(kinds)}</p>`;
}

// The window's lead already says when nothing was lost or reworked, so an empty list says only what the lead does not: that no friction happened either.
function lostHtml(w: Compared, scope: Scope): Html {
	// how a Session is counted folds under the lede, as a figure's definition does, so it is not read on every visit
	const rule = definition(
		html`How each Session is counted`,
		defined(
			scope.key,
			'lost',
			'In one row only: a round inside a Build that did not land counts with that Build. The rows of dollars add up to the total above.'
		)
	);
	const body =
		w.lost.length === 0
			? html`<p class="empty">No refused tool calls, flaky tests, failed setups or pauses either.</p>`
			: html`<div class="lede"><p>Costliest first. Open a row for what is behind it and what to change.</p> ${rule}</div>${joinHtml(w.lost.map((r) => lostRowHtml(r, w, scope)))}`;
	// with more than one row, one button opens or closes them all; the page script keeps its words in step with the folds
	const all =
		w.lost.length < 2
			? html``
			: html`<button type="button" class="openall" data-openall="${scope.key}">Open all</button>`;
	return html`<section class="lostlist"><div class="losthead"><h3>Lost or reworked</h3>${all}</div>${body}${quietHtml(w)}</section>`;
}

// Under the lead, the one or two rows to change first: each a line of its name, linked to its row, and its dollars. What to change is in the row, which the link opens.
function changeFirstHtml(w: WindowMeasures): Html {
	const rows = w.changeFirst.flatMap((kind) => w.lost.filter((r) => r.kind === kind));
	if (rows.length === 0) return html``;
	const items = joinHtml(
		rows.map((r) => {
			const key = lostKey(html`${w.days}`, r.kind);
			// a row's dollars here are what a change to the repo could save, which is what ranks it
			const yours = yoursOf(r);
			const amount =
				r.usd === null || yours === null
					? plural(r.count, LOST[r.kind].unit)
					: html`${money(yours)}${r.usd - yours < 0.005 ? html`` : html`<small> yours to fix</small>`}`;
			return html`<li><a class="open" href="#${key}" data-lost="${key}">${escape(LOST[r.kind].name)}</a> <b>${amount}</b></li>`;
		})
	);
	return html`<section class="first" id="first-${w.days}"><h3>Change first</h3><ol>${items}</ol></section>`;
}

// The Code host could not be read: said over the figures it leaves stale, with Waiting on you's mark, as a fault the person acts on, and what to do.
function faultHtml(fault: string | null): Html {
	if (fault === null) return html``;
	const said = /[.!?]$/.test(fault) ? fault : `${fault}.`;
	return html`<p class="fault"><span>${escape(said)} Check the Code host's sign-in: ${code('nightjar doctor')} says what is wrong, and for GitHub, ${code('gh auth status')}.</span></p>`;
}

// A ranked list of bars, each with its value beside it, a kind of rework's in Fault Red and the rest in one ink, so the bars need no axis; each as long as its share of the window's spend, as a Lost row's is.
function barsHtml(
	label: Html,
	rows: readonly {
		readonly name: Html;
		readonly usd: number;
		readonly note: Html;
		readonly rework?: boolean;
	}[],
	spent: number,
	empty: Html = html`nothing spent`
): Html {
	const meter = (usd: number) => {
		if (spent <= 0 || usd <= 0) return '';
		const { size, small } = barOf(usd, spent);
		return html`<i style="${size}"${small}></i>`;
	};
	const items = joinHtml(
		rows.map(
			(r) =>
				html`<li${r.rework === true ? html` data-rework="true"` : html``}><span class="name">${r.name}</span><span class="meter" aria-hidden="true">${meter(r.usd)}</span><span class="val"><b>${money(r.usd)}</b>${r.note === '' ? html`` : html` <small>${r.note}</small>`}</span></li>`
		)
	);
	// a list with a rework bar says what its Fault Red bar is, so the hue never tells it alone
	const key = rows.some((r) => r.rework === true)
		? html` <small><i class="rework-key" aria-hidden="true"></i>rework, counted in Lost or reworked</small>`
		: html``;
	return html`<div class="ranked"><h4>${label}${key}</h4>${rows.length === 0 ? html`<p class="empty">${empty}</p>` : html`<ul aria-label="${label}">${items}</ul>`}</div>`;
}

const dayWords = (day: string) => {
	const [y, m, d] = day.split('-').map(Number);
	return new Date(y ?? 0, (m ?? 1) - 1, d ?? 1).toLocaleDateString('en-US', {
		month: 'short',
		day: 'numeric'
	});
};

// Labels on the left of the daily chart, each at its height: the costliest day's dollars and the Daily limit's. Two close enough to touch part, the higher above its height and the lower below it.
function scaleHtml(top: number, tallest: number, limit: number | null): Html {
	const at = (usd: number) => Math.round((usd / top) * 100);
	const marks = [
		...(tallest > 0 ? [{ at: at(tallest), text: money(tallest) }] : []),
		...(limit === null ? [] : [{ at: at(limit), text: html`limit ${money(limit)}` }])
	].sort((a, b) => b.at - a.at);
	const [high, low] = marks;
	const close = high !== undefined && low !== undefined && high.at - low.at < CLOSE_LABELS;
	return joinHtml(
		marks.map(
			(mark) =>
				html`<span${close ? html` data-place="${mark === high ? 'above' : 'below'}"` : html``} style="inset-block-end:${mark.at}%">${mark.text}</span>`
		)
	);
}
// how near two labels on the daily chart's scale may come, in points of its height, before they part: about a line of 12px text on its 96px
const CLOSE_LABELS = 18;

// A date under the daily chart every so often, today last: each day over a week, each week over a month, each fortnight beyond. Where more than six would crowd, every other one is marked to go on a phone.
function ticksHtml(days: readonly { readonly day: string }[]): Html {
	const n = days.length;
	const step = n <= 7 ? 1 : n <= 31 ? 7 : 14;
	const crowded = n / step > 6;
	const ticks: Html[] = [];
	for (let k = 0, i = n - 1; i >= 0; k += 1, i -= step) {
		const day = days[i];
		if (day === undefined) continue;
		// today sits under its column where the columns are wide, else at the chart's right end, so it never runs past the edge
		const place =
			k === 0 && n > 7
				? html` data-end="true"`
				: html` style="left:${Math.round(((i + 0.5) / n) * 1000) / 10}%"${crowded && k % 2 === 1 ? ' data-minor="true"' : ''}`;
		ticks.push(html`<span${place}>${k === 0 ? html`today` : escape(dayWords(day.day))}</span>`);
	}
	return joinHtml(ticks.reverse());
}

// Each day's spend as a column, the Daily limit as a dashed rule, labelled on the left with the costliest day and the limit, and dated underneath; a day over the limit takes Waiting on you's amber and the run header's plus mark above it, as the run header's spend does. Every day's dollars are a table in a fold under it, kept open across a swap by the window's key, so a keyboard, a finger and a screen reader read a day the columns only show, each day over the limit saying so.
function dailyHtml(m: Money, days: number): Html {
	const limit = m.dailyUsd;
	const tallest = Math.max(0, ...m.daily.map((d) => d.usd));
	const top = Math.max(limit ?? 0, tallest);
	if (top === 0)
		return html`<div class="daily"><h4>Each day</h4><p class="empty">nothing spent</p></div>`;
	const isOver = (usd: number) => limit !== null && usd > limit;
	const cols = joinHtml(
		m.daily.map((d) => {
			const over = isOver(d.usd);
			const h = d.usd === 0 ? 0 : Math.max(2, Math.round((d.usd / top) * 100));
			return html`<li${over ? ' data-over="true"' : ''} title="${escape(`${dayWords(d.day)}: ${dollars(d.usd)}${over ? ', over the Daily limit' : ''}`)}"><i style="block-size:${h}%"></i></li>`;
		})
	);
	const rule =
		limit === null
			? html``
			: html`<span class="dlimit" style="inset-block-end:${Math.round((limit / top) * 100)}%"></span>`;
	const over = m.daily.filter((d) => isOver(d.usd)).length;
	const rows = joinHtml(
		m.daily.map(
			(d) =>
				html`<tr><th scope="row">${escape(dayWords(d.day))}</th><td>${money(d.usd)}${isOver(d.usd) ? ', over the Daily limit' : ''}</td></tr>`
		)
	);
	const said = [
		...(limit === null ? [] : [html`the dashed line is the Daily limit, ${money(limit)}`]),
		...(over > 0
			? [html`<i class="over-mark" aria-hidden="true"></i>${plural(over, 'day')} over it`]
			: [])
	];
	const key = html`days-${days}`;
	return html`<div class="daily"><h4>Each day${said.length === 0 ? html`` : html` <small>${joinHtml(said, html`; `)}</small>`}</h4><div class="chart" aria-hidden="true"><div class="scale">${scaleHtml(top, tallest, limit)}</div><div class="columns"><ol>${cols}</ol>${rule}</div><div class="ticks">${ticksHtml(m.daily)}</div></div><details class="days" data-key="${key}"><summary data-fold="${key}">Every day</summary><table><caption class="sr">Spend each day</caption><tbody>${rows}</tbody></table></details></div>`;
}

function moneyHtml(w: WindowMeasures): Html {
	const m = w.money;
	const steps = barsHtml(
		html`By kind of work`,
		// a kind of rework says what of it was spent inside Builds that did not land, which Lost or reworked counts with those Builds, so its row there and this bar reconcile
		m.bySteps.map((s) => ({
			name: escape(STEP_WORDS[s.step]),
			usd: s.usd,
			note: html`${plural(s.sessions, 'Session')}${isRework(s.step) && s.unlandedUsd > 0 ? html`, ${money(s.unlandedUsd)} of it in Builds that did not land` : html``}`,
			rework: isRework(s.step)
		})),
		w.now.spentUsd
	);
	const models = barsHtml(
		html`By model`,
		m.byModel.map((x) => ({
			name: code(x.model),
			usd: x.usd,
			note: x.cacheShare === null ? html`` : html`${percent(x.cacheShare)} of input from the cache`
		})),
		w.now.spentUsd,
		m.sessions === 0 ? html`nothing spent` : html`no Session recorded its models`
	);
	const from =
		m.modelled === 0 || m.modelled === m.sessions
			? html``
			: html`<p class="meta">${m.modelled} of ${plural(m.sessions, 'Session')} recorded their models; the split by model is read from those.</p>`;
	return html`<section class="money"><h3>Where the money went <small>${money(w.now.spentUsd)} over ${plural(w.now.sessions, 'Session')}</small></h3><div class="mspend">${steps}${models}</div>${from}${dailyHtml(m, w.days)}</section>`;
}

// A stage after the first leads with its chevron, so a narrow window never strands the chevron at the end of a line or the start of the next one; words before its count, such as "of them,", say which Builds it counts.
const stage = (shape: Html, n: number, words: Html, then = false, before: Html | '' = '') =>
	html`<li class="stage" data-shape="${shape}">${then ? html`<i class="then" aria-hidden="true"></i>` : html``}<i class="shape" aria-hidden="true"></i>${before === '' ? html`` : html`${before} `}<b>${n}</b> ${words}</li>`;

// How the window's Sessions ended, and how long one ran at the median, as one line under the Flow.
function sessionsLine(s: SessionsSummary): Html {
	if (s.total === 0) return html``;
	const outcomes = joinHtml(
		s.outcomes.map((o) => html`${o.count} ${escape(o.outcome)}`),
		html`, `
	);
	const time =
		s.medianMs === null
			? html``
			: html` A Session ran <b>${spanText(s.medianMs)}</b> at the median${s.timed < s.total ? html`, from the ${s.timed} of ${s.total} that recorded how long they ran` : html``}.`;
	return html`<p class="meta sessions"><b>${plural(s.total, 'Session')}</b>: ${outcomes}.${time}</p>`;
}

// The headline counts the drafts opened in the window, whenever their Build began; the Flow follows the Builds that began in it, and its heading and its stages say so, so the two counts read as different sets.
function flowHtml(f: Flow, s: SessionsSummary, days: number): Html {
	const head = html`<h3>Flow <small>of the Builds that began from the Go in these ${days} days</small></h3>`;
	if (f.began === 0)
		return html`<section class="flow">${head}<p class="empty">No Build began from the Go in the last ${days} days.</p>${sessionsLine(s)}</section>`;
	const main = joinHtml([
		stage(html`began`, f.began, f.began === 1 ? html`Build began` : html`Builds began`),
		stage(html`pull`, f.drafted, html`opened a draft`, true, html`of them,`),
		...(f.merged === null ? [] : [stage(html`merged`, f.merged, html`merged`, true)])
	]);
	const off = joinHtml([
		f.handedBack > 0 ? stage(html`waiting`, f.handedBack, html`handed back`) : html``,
		f.failed > 0 ? stage(html`failed`, f.failed, html`failed`) : html``,
		f.stopped > 0 ? stage(html`stopped`, f.stopped, html`stopped`) : html``,
		f.building > 0 ? stage(html`building`, f.building, html`still building`) : html``
	]);
	return html`<section class="flow">${head}<ol class="stages">${main}</ol>${off === '' ? html`` : html`<ul class="stages off" aria-label="Ended short">${off}</ul>`}${sessionsLine(s)}</section>`;
}

// Why some figures have no arrow, after the line that says what the arrows compare.
const fewText = (w: Compared): Html =>
	Object.values(w.compare).some((c) => c.kind === 'few' || c.kind === 'unread')
		? html`; none is drawn on fewer than ${FEWEST_TO_COMPARE} merges or drafts, or on more drafts not read yet than merges`
		: html``;

const notedHtml = (note: string | null) =>
	note === null ? html`` : html`<p class="empty">${escape(note)}</p>`;

// A window, the answer first: its lead, what to change first, then the figures (any fault in reading the Code host over them), and the detail behind them.
function windowHtml(w: WindowMeasures, note: string | null, fault: string | null): Html {
	const scope = windowScope(w.days);
	const compared =
		w.before === null
			? html`No Session is recorded before these ${w.days} days, so nothing is compared.`
			: html`Each arrow compares with the ${w.days} days before${fewText(w)}.`;
	return html`<section class="mwin" data-window="${w.days}" aria-label="The last ${w.days} days"><p class="meta compared">${compared}</p>${leadHtml(w, scope)}${changeFirstHtml(w)}${faultHtml(fault)}${headlineHtml(w, scope)}${notedHtml(note)}${lostHtml(w, scope)}${moneyHtml(w)}${flowHtml(w.flow, w.sessions, w.days)}</section>`;
}

const HOUR_MS = 3_600_000;

// The length of one of a change's two spans, in the largest unit it holds two of.
const spanWords = (ms: number): Html =>
	ms >= 48 * HOUR_MS
		? plural(Math.floor(ms / (24 * HOUR_MS)), 'day')
		: ms >= 2 * HOUR_MS
			? plural(Math.floor(ms / HOUR_MS), 'hour')
			: plural(Math.max(1, Math.floor(ms / 60_000)), 'minute');

// What a change is called, such as "model and CLAUDE.md changed on Dec 3".
function changeName(c: ChangeMeasures): string {
	const [last = '', ...rest] = [...c.change.what].reverse();
	const what = rest.length === 0 ? last : `${rest.reverse().join(', ')} and ${last}`;
	return `${what} changed on ${dayWords(dayKey(c.change.at))}`;
}

// The changes by the name each is listed under; two of one day that read alike are told apart by their time.
function changeNames(changes: readonly ChangeMeasures[]): Map<ChangeMeasures, string> {
	const names = changes.map(changeName);
	return new Map(
		changes.map((c, i) => {
			const name = names[i] ?? '';
			const alike = names.filter((n) => n === name).length > 1;
			return [c, alike ? `${name} at ${clock(c.change.at)}` : name];
		})
	);
}

// The Builds after one change beside those before it, over two equal spans. It holds the figures that are compared, so where the money went and the Flow are left to the periods.
function changeHtml(
	c: ChangeMeasures,
	name: string,
	note: string | null,
	fault: string | null
): Html {
	const key = html`since-${escape(c.change.id)}`;
	const span = spanWords(c.spanMs);
	const scope: Scope = {
		key,
		then: html`the ${span} before the change`,
		nothing: html`Nothing spent on Builds that began since the change`
	};
	// with little history before the change, the span after it is as short
	const after = c.ageMs - c.spanMs > 60_000 ? html`in the ${span} after` : html`since`;
	const compared = html`Builds that began ${after} ${escape(name)}, beside those that began in the ${span} before it${fewText(c)}.`;
	return html`<section class="mwin msince" data-window="${key}" data-change="${escape(c.change.id)}" aria-label="${escape(name)}"><p class="meta compared">${compared}</p>${leadHtml(c, scope)}${faultHtml(fault)}${headlineHtml(c, scope)}${notedHtml(note)}${lostHtml({ ...c, changeFirst: [] }, scope)}</section>`;
}

// A period's Since switch: the changes found in it, the newest first; the page script shows the one of the period on show.
function sinceHtml(
	days: number,
	changes: readonly ChangeMeasures[],
	names: ReadonlyMap<ChangeMeasures, string>
): Html {
	const found = changes.filter((c) => c.ageMs < days * 24 * HOUR_MS);
	if (found.length === 0)
		return html`<span class="mpick" data-window="${days}">No setup change found</span>`;
	const options = joinHtml(
		found.map(
			(c) => html`<option value="${escape(c.change.id)}">${escape(names.get(c) ?? '')}</option>`
		)
	);
	return html`<label class="mpick" data-window="${days}">Since <select data-msince="${days}"><option value="">no change picked</option>${options}</select></label>`;
}

// One measure a Retro's table compares: its figure from a side's counts (null with nothing to divide by), how the figure reads, the counts it rests on, and its change in words. `round` is the figure as it is shown, so a change too small to show reads as the same.
interface RetroMeasure {
	readonly name: string;
	readonly figure: (s: RetroSide) => number | null;
	readonly shown: (n: number) => Html;
	readonly counts: (s: RetroSide) => Html;
	readonly round: (n: number) => number;
	readonly by: (n: number) => Html;
	readonly up: string;
	readonly down: string;
}

const tenths = (n: number) => Math.round(n * 10) / 10;
const RATE = {
	shown: (n: number) => escape(n.toFixed(1)),
	round: tenths,
	by: (n: number) => escape(n.toFixed(1))
};

// Per Build: what a side's Builds raised or ran, over how many Builds.
const perBuild = (name: string, count: (s: RetroSide) => number, one: string): RetroMeasure => ({
	name,
	figure: (s) => (s.builds === 0 ? null : count(s) / s.builds),
	counts: (s) => html`${plural(count(s), one)}, ${plural(s.builds, 'Build')}`,
	...RATE,
	up: 'more per Build',
	down: 'fewer per Build'
});

// The measures a Retro's table compares, a row each; issues of no axis only where a side has some.
function retroMeasureList(r: MergedRetro): RetroMeasure[] {
	return [
		{
			name: 'Sessions that failed or were handed back',
			figure: (s) => (s.sessions === 0 ? null : s.failed / s.sessions),
			shown: percent,
			counts: (s) =>
				s.sessions === 0
					? html`no Sessions`
					: html`${s.failed} of ${plural(s.sessions, 'Session')}`,
			round: (n) => Math.round(n * 100),
			by: (n) => plural(Math.round(n), 'point'),
			up: 'higher',
			down: 'lower'
		},
		{
			name: 'Fix rounds per Ticket',
			figure: (s) => (s.tickets === 0 ? null : s.fixRounds / s.tickets),
			counts: (s) => html`${plural(s.fixRounds, 'fix round')}, ${plural(s.tickets, 'Ticket')}`,
			...RATE,
			up: 'more per Ticket',
			down: 'fewer per Ticket'
		},
		perBuild('Spec issues per Build', (s) => s.spec, 'issue'),
		perBuild('Standards issues per Build', (s) => s.standards, 'issue'),
		...(r.before.noAxis + r.after.noAxis === 0
			? []
			: [perBuild('Review issues of no axis per Build', (s) => s.noAxis, 'issue')]),
		perBuild('Review rounds per Build', (s) => s.reviewRounds, 'Review round'),
		{
			name: "A person's commits per merged pull request",
			figure: (s) => (s.merged === 0 ? null : s.personCommits / s.merged),
			counts: (s) =>
				s.merged === 0
					? html`none merged`
					: html`${plural(s.personCommits, 'commit')}, ${s.merged} merged`,
			...RATE,
			up: 'more per pull request',
			down: 'fewer per pull request'
		}
	];
}

// Whether both sides have Builds enough to give a share or a rate, and so a change.
const comparable = (r: MergedRetro) =>
	r.before.builds >= FEWEST_BUILDS && r.after.builds >= FEWEST_BUILDS;

// One measure's row: each side's figure in bold over the counts it rests on (the counts alone under FEWEST_BUILDS Builds, or with nothing to divide by), then the change, an arrow and words in Muted ink, as a lower number is not always the Retro's doing.
function retroRow(r: MergedRetro, m: RetroMeasure): Html {
	const cell = (s: RetroSide) => {
		const n = m.figure(s);
		return html`<td>${s.builds >= FEWEST_BUILDS && n !== null ? html`<b>${m.shown(n)}</b> <small>${m.counts(s)}</small>` : m.counts(s)}</td>`;
	};
	const was = m.figure(r.before);
	const now = m.figure(r.after);
	let change: Html = html``;
	if (comparable(r)) {
		if (was === null || now === null) change = html`<span class="delta">none to compare</span>`;
		else {
			const diff = m.round(now) - m.round(was);
			change =
				Math.abs(diff) < 1e-9
					? html`<span class="delta">the same</span>`
					: html`<span class="delta"><i class="arrow" data-way="${diff > 0 ? 'up' : 'down'}" aria-hidden="true"></i>${m.by(Math.abs(diff))} ${escape(diff > 0 ? m.up : m.down)}</span>`;
		}
	}
	return html`<tr><th scope="row">${escape(m.name)}</th>${cell(r.before)}${cell(r.after)}<td class="change">${change}</td></tr>`;
}

// One Retro whose Feature merged: the Feature it made, named as Lost or reworked names one, which Retro made it and when it merged; then its table, the window before the merge beside the window after it, which says "so far" until it has its 30 days, and the change between them.
function mergedRetroHtml(r: MergedRetro): Html {
	const days = (s: RetroSide) => Math.floor((Date.parse(s.to) - Date.parse(s.from)) / 86_400_000);
	const after = days(r.after);
	const afterSpan = r.soFar
		? html`${after === 0 ? html`under a day` : plural(after, 'day')} so far`
		: plural(after, 'day');
	const merged = dayWords(dayKey(Date.parse(r.mergedAt)));
	const changeHead = comparable(r)
		? html`<th scope="col">Change</th>`
		: html`<th scope="col">Change <small>too few Builds to compare</small></th>`;
	return html`<div class="retro"><h4>${featureLink(r)} <small>from ${code(r.retro)}, merged ${escape(merged)}</small></h4><table><caption class="sr">The Builds before and after the Feature ${escape(idText(r.feature))} of ${escape(r.retro)} merged</caption><thead><tr><td></td><th scope="col">Before <small>${plural(days(r.before), 'day')}, ${plural(r.before.builds, 'Build')}</small></th><th scope="col">After <small>${afterSpan}, ${plural(r.after.builds, 'Build')}</small></th>${changeHead}</tr></thead><tbody>${joinHtml(retroMeasureList(r).map((m) => retroRow(r, m)))}</tbody></table></div>`;
}

// The Retros that proposed a Feature no Feature is linked to: what to run for each not made yet, and once, that one made without its file stays unmeasured.
function unlinkedHtml(unlinked: RetroMeasures['unlinked']): Html {
	if (unlinked.length === 0) return html``;
	const items = joinHtml(
		unlinked.map((u) => {
			if (u.plan === null)
				return html`<li>${code(u.retro)} <span class="said">its Feature file is gone</span></li>`;
			const command = `nightjar create ${u.plan}`;
			return html`<li>${code(u.retro)} <code class="paste">${escape(command)}</code> <button type="button" class="copy" data-copy="${escape(command)}" aria-label="Copy the command that makes the Feature of ${escape(u.retro)}">copy</button></li>`;
		})
	);
	return html`<div class="unlinked"><p>Not measured: no Feature is linked to ${unlinked.length === 1 ? 'this Retro' : 'these Retros'}. Make one from its file:</p><ul>${items}</ul><p class="meta">A Feature already made without its file cannot be linked afterwards; do not make it again.</p></div>`;
}

// The Retros section, under every period, as it counts its own 30 days either side of each merge, set apart by a Hairline: a table for each Retro whose Feature merged, the newest first, then each Retro whose proposed Feature no Feature is linked to.
function retrosHtml(r: RetroMeasures): Html {
	const head = html`<h3>Retros <small>the ${MEASURE_DAYS} days either side of each Retro's Feature merging, whichever period is picked</small></h3>`;
	const body =
		r.merged === null
			? html`<p class="empty">Retros are measured from merges, and no Code host here can say which pull requests merged.</p>`
			: r.merged.length === 0
				? html`<p class="empty">No Retro's Feature has merged yet. When one does, this compares the Builds of the ${MEASURE_DAYS} days before its merge with those after it.</p>`
				: html`<p class="meta">Each compares the Builds started in the ${MEASURE_DAYS} days before a Retro's Feature merged with those started after it. A side of fewer than ${FEWEST_BUILDS} Builds shows its counts alone, and no change is drawn.</p>${joinHtml(r.merged.map(mergedRetroHtml))}`;
	return html`<section class="retros" id="${RETROS_ID}" tabindex="-1">${head}${body}${unlinkedHtml(r.unlinked)}</section>`;
}

const FIRST_RUN = html`<p class="empty firstrun">No Session is recorded yet. The numbers fill in as Nightjar builds: the first draft pull request gives the median cost and time to a pull request, and the first merge gives Autonomy and the spend per merged pull request.</p>`;

// The Measures tab: the window switch, then one section per window, the picked one shown, and the Retros under them, the same in each.
export function measuresTab(view: MeasuresView | MeasuresGlance | undefined): Html {
	if (view === undefined) return html``;
	// the page script asks for the figures as the tab opens
	if ('glance' in view)
		return html`<div class="measures"><h2 class="sr">Measures</h2><p class="empty">Loading the Measures</p></div>`;
	const windows = view.windows;
	// each period has a key, its first digit (7, 3, 9), which the page script takes on this view alone
	const switcher = joinHtml(
		WINDOW_DAYS.map(
			(d) =>
				html`<button type="button" data-window="${d}" aria-pressed="${d === DEFAULT_WINDOW ? 'true' : 'false'}" aria-keyshortcuts="${escape(String(d).charAt(0))}" title="Key ${escape(String(d).charAt(0))}">${d} days</button>`
		)
	);
	const empty = windows.every((w) => w.now.sessions === 0 && w.before === null);
	// before the first Session there is no period to pick, so the switch waits for one
	// the keys each button names to a screen reader, shown to the eye; hidden from a screen reader, which has them already
	const periods = empty
		? html``
		: html`<div class="windows" role="group" aria-label="Period">${switcher}</div>`;
	// the Code host is read here for merges alone, once an hour, apart from the run header's read of the open pull requests, so the time says which read it is. The run header names the view, so the heading's word is for a screen reader alone
	const read =
		view.readAt === null
			? html``
			: html` <small>merges read ${escape(clock(view.readAt))}, once an hour</small>`;
	const names = changeNames(view.changes);
	const since = empty
		? html``
		: joinHtml(WINDOW_DAYS.map((d) => sinceHtml(d, view.changes, names)));
	const changed = joinHtml(
		view.changes.map((c) => changeHtml(c, names.get(c) ?? '', view.note, view.fault))
	);
	return html`<div class="measures"><div class="mhead"><h2><span class="sr">Measures</span>${read}</h2><div class="mtools">${periods}${since}</div></div>${empty ? FIRST_RUN : html`${joinHtml(windows.map((w) => windowHtml(w, view.note, view.fault)))}${changed}${retrosHtml(view.retros)}`}</div>`;
}

// The Overview's line of the Measures, under its counts of the last seven days: the last 30 days' Lost or reworked first, with its share of that month's spend, then the merged pull requests, Autonomy and both costs, named as the tab names them, and the way to the tab.
export function measuresLine(view: Pick<MeasuresView, 'windows'>): Html {
	const w = view.windows.find((x) => x.days === DEFAULT_WINDOW);
	const h: Headline | undefined = w?.now;
	const stat = (name: Html, value: Html, small: Html | '' = '') =>
		html`<div class="stat"><span>${name}</span> <b>${value}</b>${small === '' ? html`` : html` <small>${small}</small>`}</div>`;
	const stats =
		h === undefined
			? html``
			: joinHtml([
					h.sessions === 0
						? html``
						: stat(
								html`Lost or reworked`,
								money(h.lostUsd),
								h.lostShare === null
									? html``
									: html`${percent(h.lostShare)} of ${money(h.spentUsd)}`
							),
					h.merged === null
						? stat(html`Draft pull requests`, html`${h.pulls}`)
						: stat(html`Merged pull requests`, html`${h.merged}`, html`of ${h.pulls}`),
					h.autonomy.kind === 'share' ? stat(html`Autonomy`, percent(h.autonomy.share)) : html``,
					stat(
						html`Median cost per pull request`,
						h.costPerPullUsd === null ? html`-` : money(h.costPerPullUsd)
					),
					h.merged === null
						? html``
						: stat(
								html`Spend per merged pull request`,
								h.costPerMergedUsd === null ? html`-` : money(h.costPerMergedUsd)
							)
				]);
	return html`<section id="measures-line"><h2>Measures <small>last ${DEFAULT_WINDOW} days</small></h2><div class="stats">${stats}<a class="open" href="#measures">All measures</a></div></section>`;
}
