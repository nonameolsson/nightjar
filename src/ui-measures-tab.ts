// The Measures tab of `nightjar ui` (`/#measures`), and the line of it the Overview keeps: how the factory worked over 7, 30 or 90 days beside the days before, led by what was lost and reworked. Every window is drawn at once and the page shows the one picked, so the choice needs nothing stored and survives each swap of the panels; the page script keeps it in the URL (`#measures/90`).
import { escapeHtml as escape } from './markdown.js';
import type { Autonomy } from './measures.js';
import { PULL_STATES_EVERY_MS } from './measures-cache.js';
import {
	DEFAULT_WINDOW,
	isRework,
	WINDOW_DAYS,
	FEWEST_TO_COMPARE,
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
import { featureHref } from './ui-links.js';
import type { MeasuresView } from './ui-measures.js';
import { dollars, idText } from './view-text.js';

// A median length of time as a person reads it, to no finer than it means over weeks: whole minutes under an hour ("38 min"), hours and minutes under a day ("15h 21m"), then days and hours ("1d 12h").
export function spanText(ms: number): string {
	const minutes = Math.round(Math.max(0, ms) / 60_000);
	if (minutes === 0) return ms > 0 ? '&lt;1 min' : '0 min';
	if (minutes < 60) return `${String(minutes)} min`;
	if (minutes < 24 * 60)
		return `${String(Math.floor(minutes / 60))}h ${String(minutes % 60).padStart(2, '0')}m`;
	const hours = Math.round(minutes / 60);
	return `${String(Math.floor(hours / 24))}d ${String(hours % 24)}h`;
}

const plural = (n: number, one: string, many = `${one}s`) => `${String(n)} ${n === 1 ? one : many}`;
// a share as a whole percent; one that rounds to 0% or 100% without being either says so, so $0.28 of $73.88 never reads as nothing
const percent = (share: number) =>
	share > 0 && share < 0.005
		? '&lt;1%'
		: share < 1 && share >= 0.995
			? '&gt;99%'
			: `${String(Math.round(share * 100))}%`;
// a time of day as the page says it, such as 09:56 PM
const clock = (at: number | string) =>
	new Date(at).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
const code = (text: string) => `<code>${escape(text)}</code>`;

// The words for each kind of a Session's work, as the spend splits it.
const STEP_WORDS: Readonly<Record<Entry['step'], string>> = {
	build: 'Building Tickets',
	quick: 'Quick rounds',
	fix: 'Fix rounds',
	judge: 'Judging Takes',
	step: 'Step rounds',
	review: 'Reviewing the diff',
	pullChecks: 'Pull-check fixes',
	conflicts: 'Conflict fixes',
	feedback: 'Feedback rounds',
	reviewRound: 'Review rounds',
	preflight: 'Preflight',
	retro: 'Retros'
};

// Each kind of Lost and reworked: its name, what one of it is called, and the change it points at.
const LOST: Readonly<
	Record<LostKind, { readonly name: string; readonly unit: string; readonly fix: string }>
> = {
	unlanded: {
		name: 'Builds that failed, were handed back or were stopped',
		unit: 'Build',
		fix: `Run ${code('nightjar retro')}: it reads these Sessions and proposes changes to the repo's guidance. Each Build's Logbook says why it ended; every Session of these Builds is counted here.`
	},
	fixRounds: {
		name: 'Fix and Quick rounds after a red check',
		unit: 'Session',
		fix: `The check went red on what a Session built. A ${code('quickCheck')} in factory.json catches the cheap failures before the full check; a failure that repeats belongs in the repo's guidance.`
	},
	reviewRounds: {
		name: 'Review rounds',
		unit: 'Session',
		fix: "The Review asked for changes. What it keeps asking for belongs in the repo's guidance, where the next Session reads it."
	},
	feedback: {
		name: 'Feedback rounds',
		unit: 'Session',
		fix: 'Each answered a request for changes on a draft. What you keep asking for often belongs in the spec.'
	},
	pullChecks: {
		name: 'Pull-check fixes',
		unit: 'Session',
		fix: `The Pull checks failed where Nightjar's check passed. Make ${code('check')} run what the Pull checks run.`
	},
	conflicts: {
		name: 'Conflict fixes',
		unit: 'Session',
		fix: 'The base branch moved under a draft. A draft merged sooner meets fewer conflicts.'
	},
	retried: {
		name: 'Sessions that failed and were tried again',
		unit: 'Session',
		fix: 'Failed Sessions inside Builds that still opened their draft, by why they failed.'
	},
	refused: {
		name: 'Tool calls the sandbox refused',
		unit: 'call',
		fix: `Add a command Sessions need to ${code('allowedCommands')} in factory.json; the network and git writes stay denied whatever it lists.`
	},
	flaky: {
		name: 'Flaky tests',
		unit: 'time',
		fix: 'These tests failed, then passed on a re-run of the same commit. No fix round was spent, but each ran the check again.'
	},
	setup: {
		name: 'Setup commands that failed',
		unit: 'time',
		fix: `factory.json's ${code('setup')} failed in a new worktree, so its Feature stopped there.`
	},
	paused: {
		name: 'Pauses',
		unit: 'pause',
		fix: 'The run waited out a Rate limit or the Daily limit.'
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
const DENIED_WORDS: Readonly<Record<StaysDenied, string>> = {
	network: 'stays denied: network',
	git: 'stays denied: git writes',
	tool: 'not a command'
};

// The commands a row's refused calls name that allowedCommands could allow, each once, as Bash permission patterns; a call cut short is left out, as its pattern would be wrong.
export function addable(items: readonly LostItem[]): string[] {
	const found = items.flatMap((i) =>
		i.denied === undefined && i.text.startsWith('Bash: ') && !i.text.endsWith('…')
			? [i.text.slice('Bash: '.length)]
			: []
	);
	return [...new Set(found)];
}

const OUTSIDE = `Nightjar commits and pushes itself, and runs ${code('setup')} outside the sandbox, with the network.`;

// What to change for a row, by what the window shows: Fix rounds in a repo that has a quick command point at its guidance, not at adding one; refused calls offer only the commands allowedCommands can allow, ready to copy into its list.
function fixOf(row: LostRow, w: WindowMeasures): string {
	if (row.kind === 'fixRounds' && w.quickCheck)
		return `The check went red on what a Session built, and the repo's ${code('quickCheck')} already catches the cheap failures before it. What keeps failing the full check belongs in the repo's guidance, where the next Session reads it.`;
	if (row.kind !== 'refused') return LOST[row.kind].fix;
	const commands = addable(row.items);
	const denied = row.items.some((i) => i.denied !== undefined);
	if (commands.length === 0)
		return `None of these can be added to ${code('allowedCommands')}: ${OUTSIDE} What Sessions keep reaching for belongs in the repo's guidance.`;
	const list = commands.map((c) => JSON.stringify(c)).join(', ');
	return `Add the commands Sessions need to ${code('allowedCommands')} in factory.json: <code class="paste">${escape(list)}</code> <button type="button" class="copy" data-copy="${escape(list)}" aria-label="Copy the commands for allowedCommands">copy</button>${denied ? ` The calls marked as staying denied cannot be added: ${OUTSIDE}` : ''}`;
}

// What of a row's dollars no change to the repo prevents, in words, such as "$14.00 of it stopped or failed on a passing fault"; empty when none of it is.
function notYoursText(row: LostRow): string {
	const by = row.notYours;
	if (by === null) return '';
	const why: Readonly<Record<NotYours, string>> = {
		stopped: 'stopped',
		passing: 'failed on a passing fault'
	};
	const parts = (['stopped', 'passing'] as const).filter((k) => by[k] > 1e-9);
	if (parts.length === 0) return '';
	const usd = parts.reduce((sum, k) => sum + by[k], 0);
	return `${dollars(usd)} of it ${parts.map((k) => why[k]).join(' or ')}`;
}

// A change against the window before, as an arrow drawn in CSS and words that say which way (`up` and `down`), so the colour of nothing carries it.
function change(
	now: number | null,
	before: number | null,
	o: {
		readonly days: number;
		readonly format: (n: number) => string;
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
): string {
	// the window's line says once what is compared; a screen reader hears it on each
	const days = `the ${String(o.days)} days before`;
	const tail = (words: string) =>
		o.said === true ? ` ${words}` : `<span class="sr"> ${words}</span>`;
	if (!o.known) return '<span class="delta">no earlier data</span>';
	const not = o.compare === undefined ? null : uncompared(o.compare, o.days, o.unreadSaid === true);
	if (not !== null) return `<span class="delta">${not}</span>`;
	if (now === null || before === null)
		return `<span class="delta">${before === null ? 'none' : o.format(before)}${tail(days)}</span>`;
	const diff = now - before;
	if (Math.abs(diff) < 1e-9) return `<span class="delta">the same${tail(`as ${days}`)}</span>`;
	const way = diff > 0 ? 'up' : 'down';
	return `<span class="delta"><i class="arrow" data-way="${way}" aria-hidden="true"></i>${o.format(Math.abs(diff))} ${diff > 0 ? o.up : o.down}${tail(`than ${days}`)}</span>`;
}

// Why a figure's change is not drawn, in words, or null when it is: too few merges or drafts to compare, too many not read yet, or nothing spent before.
function uncompared(c: Comparison, days: number, unreadSaid: boolean): string | null {
	switch (c.kind) {
		case 'compare':
			return null;
		case 'few': {
			const many = c.n === 0 ? `no ${c.of}` : plural(c.n, c.of === 'merges' ? 'merge' : 'draft');
			return `${many}${c.period === 'before' ? ' before' : ''}, too few to compare`;
		}
		case 'unread':
			if (c.period === 'now' && unreadSaid) return 'too soon to compare';
			return `${plural(c.unread, 'draft')}${c.period === 'before' ? ' before' : ''} not read yet, too soon to compare`;
		case 'unspent':
			return `nothing spent the ${String(days)} days before`;
	}
}

// What of the lost total a change to the repo could save, after the total, when some of it is not: the rest was stopped or met a Passing fault.
function yoursText(h: Headline): string {
	if (h.lostUsd - h.yoursUsd < 0.005) return '';
	return h.yoursUsd < 0.005
		? '; none of it yours to fix'
		: `; <b>${dollars(h.yoursUsd)}</b> of it yours to fix`;
}

// The window's first line, its weightiest: what was lost or reworked, its share of the spend, and its change.
function leadHtml(w: WindowMeasures): string {
	const { now, before, days } = w;
	const total =
		now.sessions === 0
			? `Nothing spent in the last ${String(days)} days`
			: now.lostUsd === 0
				? `<b>Nothing</b> lost or reworked of the ${dollars(now.spentUsd)} spent`
				: `<b>${dollars(now.lostUsd)}</b> lost or reworked, <b>${percent(now.lostShare ?? 0)}</b> of the ${dollars(now.spentUsd)} spent${yoursText(now)}`;
	const shareThen =
		before?.lostShare == null || now.lostUsd === before.lostUsd
			? ''
			: ` <small>(${percent(before.lostShare)} of spend then)</small>`;
	const since =
		before === null
			? ''
			: `<p class="since">${change(now.lostUsd, before.lostUsd, {
					days,
					format: dollars,
					up: 'more',
					down: 'less',
					known: true,
					said: true,
					compare: w.compare.lost
				})}${w.compare.lost.kind === 'compare' ? shareThen : ''}</p>`;
	return `<div class="lead"><p>${total}</p>${since}</div>`;
}

const autonomyShare = (a: Autonomy) => (a.kind === 'share' ? a.share : null);

function autonomyValue(a: Autonomy): { value: string; small: string } | null {
	switch (a.kind) {
		case 'share':
			return {
				value: percent(a.share),
				small: `${String(a.autonomous)} of ${String(a.merged)} merged with no commit by a person`
			};
		case 'none merged':
			return { value: '-', small: 'none merged yet' };
		case 'not read':
			return { value: '-', small: 'not read from the Code host yet' };
		case 'unavailable':
			return null;
	}
}

// A figure's name, and where it needs one, its definition: a fold under the name, with a dotted underline as the Cost fold has, so a keyboard, a finger and a screen reader reach what a hover alone would hide. Its key holds the window, so it stays open across a swap.
const figure = (
	name: string,
	value: string,
	small: string,
	delta: string,
	define?: { readonly key: string; readonly text: string }
) => {
	const term =
		define === undefined
			? name
			: `<details class="define" data-key="${define.key}"><summary data-fold="${define.key}">${name}</summary><p>${escape(define.text)}</p></details>`;
	return `<div class="figure"><dt>${term}</dt><dd><b>${value}</b> <small>${small}</small></dd><dd>${delta}</dd></div>`;
};
// a definition's key: its window and its figure
const defined = (days: number, figure: string, text: string) => ({
	key: `define-${String(days)}-${figure}`,
	text
});

const medianOf = (n: number, what: string) => `median of ${plural(n, what)}`;

// What the Merged figure says of the drafts the Code host has not been asked about yet, and when it next is.
function unreadText(unread: number, readAt: string | null): string {
	if (unread === 0) return '';
	const next =
		readAt === null || Number.isNaN(Date.parse(readAt))
			? ''
			: `; next read ${clock(Date.parse(readAt) + PULL_STATES_EVERY_MS)}`;
	return `, ${String(unread)} not read yet${next}`;
}

// The five numbers at the top: merged pull requests, Autonomy, both costs, and the time to a draft.
function headlineHtml(w: WindowMeasures, readAt: string | null): string {
	const { now, before, days } = w;
	const known = before !== null;
	const n = (x: number) => String(x);
	const time = (ms: number) => spanText(ms);
	const parts: string[] = [];
	if (now.merged !== null) {
		parts.push(
			figure(
				'Merged pull requests',
				n(now.merged),
				`of ${plural(now.pulls, 'draft')}${unreadText(now.unread, readAt)}`,
				change(now.merged, before?.merged ?? null, {
					days,
					format: n,
					up: 'more',
					down: 'fewer',
					known,
					compare: w.compare.merged,
					unreadSaid: true
				}),
				defined(
					days,
					'merged',
					'Of the drafts opened in these days, those the Code host says merged. It is asked once an hour.'
				)
			)
		);
	} else {
		parts.push(
			figure(
				'Draft pull requests',
				n(now.pulls),
				'opened',
				change(now.pulls, before?.pulls ?? null, {
					days,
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
				'Autonomy',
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
						days,
						format: (x) => plural(x, 'point'),
						up: 'higher',
						down: 'lower',
						known,
						compare: w.compare.autonomy
					}
				),
				defined(
					days,
					'autonomy',
					"The share of merged pull requests whose commits are all Nightjar's: one commit by a person counts against it."
				)
			)
		);
	}
	parts.push(
		figure(
			'Cost per pull request',
			now.costPerPullUsd === null ? '-' : dollars(now.costPerPullUsd),
			now.costPerPullUsd === null ? 'no draft opened' : medianOf(now.pulls, 'draft'),
			change(now.costPerPullUsd, before?.costPerPullUsd ?? null, {
				days,
				format: dollars,
				up: 'more',
				down: 'less',
				known,
				compare: w.compare.costPerPull
			}),
			defined(
				days,
				'cost-per-pull',
				"What the Sessions behind a typical draft cost, from its Build's start through the rounds on the draft."
			)
		)
	);
	if (now.merged !== null) {
		parts.push(
			figure(
				'Cost per merged pull request',
				now.costPerMergedUsd === null ? '-' : dollars(now.costPerMergedUsd),
				now.costPerMergedUsd === null
					? 'no merges yet'
					: `${dollars(now.spentUsd)} spent ÷ ${String(now.merged)} merged`,
				change(now.costPerMergedUsd, before?.costPerMergedUsd ?? null, {
					days,
					format: dollars,
					up: 'more',
					down: 'less',
					known,
					compare: w.compare.costPerMerged
				}),
				defined(
					days,
					'cost-per-merged',
					'Everything these days spent, failed work included, over the pull requests that merged.'
				)
			)
		);
	}
	parts.push(
		figure(
			'Time to pull request',
			now.timeToPullMs === null ? '-' : time(now.timeToPullMs),
			now.timeToPullMs === null ? 'no draft opened' : "median, from its Build's start to the draft",
			change(now.timeToPullMs, before?.timeToPullMs ?? null, {
				days,
				format: time,
				up: 'slower',
				down: 'faster',
				known,
				compare: w.compare.timeToPull
			})
		)
	);
	return `<dl class="headline">${parts.join('')}</dl>`;
}

const featureLink = (item: Pick<LostItem, 'feature' | 'title'>) =>
	item.feature === null
		? ''
		: `<a class="open" href="${featureHref(item.feature)}">${escape(idText(item.feature))}${item.title === null ? '' : ` ${escape(item.title)}`}</a>`;

const sessionLink = (item: LostItem, text = 'last Session') =>
	item.session === null
		? ''
		: `<a class="open" href="/sessions/${encodeURIComponent(item.session)}">${text}</a>`;

const buildHtml = (b: LostBuild) => `<li>${featureLink(b)} <small>${dollars(b.usd)}</small></li>`;

function itemHtml(kind: LostKind, item: LostItem): string {
	const cost = item.usd === null ? '' : `<b>${dollars(item.usd)}</b>`;
	switch (kind) {
		case 'unlanded': {
			// a reason, then the Builds that ended for it, each linked to its Feature's Logbook
			const builds = (item.builds ?? []).map(buildHtml).join('');
			return `<li class="reason"><span class="why">${STATE_WORDS[item.state ?? 'failed']}: ${item.text === '' ? 'no reason recorded' : escape(item.text)} <span class="said">${plural(item.times, 'Build')}</span></span>${cost}${builds === '' ? '' : `<ul class="builds">${builds}</ul>`}</li>`;
		}
		case 'fixRounds':
		case 'reviewRounds':
		case 'feedback':
		case 'pullChecks':
		case 'conflicts':
			return `<li>${featureLink(item) || 'no Feature'} <span class="said">${plural(item.times, 'Session')}</span>${cost}</li>`;
		case 'retried':
			return `<li><span class="said">${escape(FAILURE_WORDS[item.text] ?? item.text)}, ${plural(item.times, 'Session')}</span> ${sessionLink(item)}${cost}</li>`;
		case 'refused':
			return `<li>${code(item.text)} <span class="said">${plural(item.times, 'time')}${item.denied === undefined ? '' : `, ${DENIED_WORDS[item.denied]}`}</span> ${sessionLink(item)}</li>`;
		case 'flaky':
			return `<li>${code(item.text)} <span class="said">${plural(item.times, 'time')}</span> ${featureLink(item)}</li>`;
		case 'setup':
			return `<li>${code(item.text)} <span class="said">failed ${plural(item.times, 'time')}</span> ${featureLink(item)}</li>`;
		case 'paused':
			return `<li><span class="said">${escape(item.text)}, ${plural(item.times, 'time')}</span></li>`;
	}
}

const ITEMS_SHOWN = 8;

function lostRowHtml(row: LostRow, w: WindowMeasures): string {
	const kind = LOST[row.kind];
	const spent = w.now.spentUsd;
	const amount =
		row.usd === null
			? `<span class="amount">${plural(row.count, kind.unit)}</span>`
			: `<span class="amount"><b>${dollars(row.usd)}</b> <small>${plural(row.count, kind.unit)}</small></span>`;
	// what of it no change to the repo prevents, a small line of its own under the amount
	const notYours = notYoursText(row);
	const note = notYours === '' ? '' : `<small class="notyours">${notYours}</small>`;
	// a row that cost nothing says so, rather than 0% of spend
	const share =
		row.usd === null || spent === 0
			? '<span class="share"></span>'
			: row.usd === 0
				? '<span class="share">none</span>'
				: `<span class="share" title="Of ${dollars(spent)} spent in the window">${percent(row.usd / spent)} of spend</span>`;
	const was = row.before;
	const before = (() => {
		if (was === null) return '<span class="delta">no earlier data</span>';
		if (row.usd !== null && was.usd !== null)
			return change(row.usd, was.usd, {
				days: w.days,
				format: dollars,
				up: 'more',
				down: 'less',
				known: true,
				compare: w.compare.lost
			});
		return change(row.count, was.count, {
			days: w.days,
			format: (n) => String(n),
			up: 'more',
			down: 'fewer',
			known: true
		});
	})();
	// a bar as long as the row's share of the window's spend, so the rows rank and the bar says how much of the whole they took; a row that cost nothing draws none
	const bar =
		row.usd === null || row.usd <= 0 || spent <= 0
			? ''
			: `<span class="lostbar" aria-hidden="true"><i style="inline-size:${String(Math.min(100, Math.max(1, Math.round((row.usd / spent) * 100))))}%"></i></span>`;
	const items = (list: readonly LostItem[]) => list.map((i) => itemHtml(row.kind, i)).join('');
	const key = lostKey(w.days, row.kind);
	// the rest open in place, a fold of their own that stays open, and keeps focus, across a swap
	const rest = row.items.slice(ITEMS_SHOWN);
	const more =
		rest.length === 0
			? ''
			: `<details class="rest" data-key="${key}-more"><summary data-fold="${key}-more">and ${String(rest.length)} more</summary><ul class="items">${items(rest)}</ul></details>`;
	return `<details class="lost" id="${key}" data-key="${key}"><summary data-fold="${key}"><span class="what">${kind.name}</span>${amount}${note}${share}${before}${bar}</summary><div class="body"><p class="fix">${fixOf(row, w)}</p><ul class="items">${items(row.items.slice(0, ITEMS_SHOWN))}</ul>${more}</div></details>`;
}

// A row's key, its id and the key its fold keeps across a swap; the kind's name is kebab-cased, so no code name reaches the page's text or attributes
const lostKey = (days: number, kind: LostKind) =>
	`lost-${String(days)}-${kind.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;

// The kinds that had something in the window before and nothing in this one, on one Muted line rather than a row each.
function quietHtml(w: WindowMeasures): string {
	if (w.quiet.length === 0) return '';
	const was = (r: LostRow) =>
		r.before === null ? '' : r.usd === null ? String(r.before.count) : dollars(r.before.usd ?? 0);
	const kinds = w.quiet.map((r) => `${LOST[r.kind].name} (${was(r)} before)`).join(', ');
	return `<p class="meta quiet">None this time: ${kinds}</p>`;
}

// The window's lead already says when nothing was lost or reworked, so an empty list says only what the lead does not: that no friction happened either.
function lostHtml(w: WindowMeasures): string {
	const body =
		w.lost.length === 0
			? '<p class="empty">No refused tool calls, flaky tests, failed setups or pauses either.</p>'
			: `<p class="lede">Spend on Builds that did not land, and on work done again, the costliest first; then what cost no Session of its own. Each Session is counted in one row only: a round inside a Build that did not land counts with that Build. Open a row for what is behind it and what to change.</p>${w.lost.map((r) => lostRowHtml(r, w)).join('')}`;
	return `<section class="lostlist"><h3>Lost and reworked</h3>${body}${quietHtml(w)}</section>`;
}

// The window's close: the one or two rows to change first, each with what to change and a link to its row.
function changeFirstHtml(w: WindowMeasures): string {
	const rows = w.changeFirst.flatMap((kind) => w.lost.filter((r) => r.kind === kind));
	if (rows.length === 0) return '';
	const items = rows
		.map((r) => {
			const key = lostKey(w.days, r.kind);
			// a row's dollars here are what a change to the repo could save, which is what ranks it
			const yours = yoursOf(r);
			const amount =
				r.usd === null || yours === null
					? plural(r.count, LOST[r.kind].unit)
					: `${dollars(yours)}${r.usd - yours < 0.005 ? '' : '<small> yours to fix</small>'}`;
			return `<li><a class="open" href="#${key}" data-lost="${key}">${LOST[r.kind].name}</a> <b>${amount}</b><p class="fix">${fixOf(r, w)}</p></li>`;
		})
		.join('');
	return `<section class="first"><h3>Change first</h3><ol>${items}</ol></section>`;
}

// A ranked list of bars, one hue, each with its value beside it, so the bars need no axis.
function barsHtml(
	label: string,
	rows: readonly { readonly name: string; readonly usd: number; readonly note: string }[],
	empty = 'nothing spent'
): string {
	const top = Math.max(0, ...rows.map((r) => r.usd));
	const items = rows
		.map(
			(r) =>
				`<li><span class="name">${r.name}</span><span class="meter" aria-hidden="true">${top <= 0 || r.usd <= 0 ? '' : `<i style="inline-size:${String(Math.max(1, Math.round((r.usd / top) * 100)))}%"></i>`}</span><span class="val"><b>${dollars(r.usd)}</b>${r.note === '' ? '' : ` <small>${r.note}</small>`}</span></li>`
		)
		.join('');
	return `<div class="ranked"><h4>${label}</h4>${rows.length === 0 ? `<p class="empty">${empty}</p>` : `<ul aria-label="${escape(label)}">${items}</ul>`}</div>`;
}

const dayWords = (day: string) => {
	const [y, m, d] = day.split('-').map(Number);
	return new Date(y ?? 0, (m ?? 1) - 1, d ?? 1).toLocaleDateString('en-US', {
		month: 'short',
		day: 'numeric'
	});
};

// Labels on the left of the daily chart, each at its height: the costliest day's dollars and the Daily limit's. Two close enough to touch part, the higher above its height and the lower below it.
function scaleHtml(top: number, tallest: number, limit: number | null): string {
	const at = (usd: number) => Math.round((usd / top) * 100);
	const marks = [
		...(tallest > 0 ? [{ at: at(tallest), text: dollars(tallest) }] : []),
		...(limit === null ? [] : [{ at: at(limit), text: `limit ${dollars(limit)}` }])
	].sort((a, b) => b.at - a.at);
	const [high, low] = marks;
	const close = high !== undefined && low !== undefined && high.at - low.at < CLOSE_LABELS;
	return marks
		.map(
			(mark) =>
				`<span${close ? ` data-place="${mark === high ? 'above' : 'below'}"` : ''} style="inset-block-end:${String(mark.at)}%">${mark.text}</span>`
		)
		.join('');
}
// how near two labels on the daily chart's scale may come, in points of its height, before they part: about a line of 12px text on its 96px
const CLOSE_LABELS = 18;

// A date under the daily chart every so often, today last: each day over a week, each week over a month, each fortnight beyond. Where more than six would crowd, every other one is marked to go on a phone.
function ticksHtml(days: readonly { readonly day: string }[]): string {
	const n = days.length;
	const step = n <= 7 ? 1 : n <= 31 ? 7 : 14;
	const crowded = n / step > 6;
	const ticks: string[] = [];
	for (let k = 0, i = n - 1; i >= 0; k += 1, i -= step) {
		const day = days[i];
		if (day === undefined) continue;
		// today sits under its column where the columns are wide, else at the chart's right end, so it never runs past the edge
		const place =
			k === 0 && n > 7
				? ' data-end="true"'
				: ` style="left:${String(Math.round(((i + 0.5) / n) * 1000) / 10)}%"${crowded && k % 2 === 1 ? ' data-minor="true"' : ''}`;
		ticks.push(`<span${place}>${k === 0 ? 'today' : dayWords(day.day)}</span>`);
	}
	return ticks.reverse().join('');
}

// Each day's spend as a column, the Daily limit as a dashed rule, labelled on the left with the costliest day and the limit, and dated underneath; a day over the limit takes Waiting on you's amber and the run header's plus mark above it, as the run header's spend does. A screen reader reads the hidden table instead, each day over the limit saying so.
function dailyHtml(m: Money): string {
	const limit = m.dailyUsd;
	const tallest = Math.max(0, ...m.daily.map((d) => d.usd));
	const top = Math.max(limit ?? 0, tallest);
	if (top === 0)
		return '<div class="daily"><h4>Each day</h4><p class="empty">nothing spent</p></div>';
	const isOver = (usd: number) => limit !== null && usd > limit;
	const cols = m.daily
		.map((d) => {
			const over = isOver(d.usd);
			const h = d.usd === 0 ? 0 : Math.max(2, Math.round((d.usd / top) * 100));
			return `<li${over ? ' data-over="true"' : ''} title="${escape(`${dayWords(d.day)}: ${dollars(d.usd)}${over ? ', over the Daily limit' : ''}`)}"><i style="block-size:${String(h)}%"></i></li>`;
		})
		.join('');
	const rule =
		limit === null
			? ''
			: `<span class="dlimit" style="inset-block-end:${String(Math.round((limit / top) * 100))}%"></span>`;
	const over = m.daily.filter((d) => isOver(d.usd)).length;
	const rows = m.daily
		.map(
			(d) =>
				`<tr><th scope="row">${dayWords(d.day)}</th><td>${dollars(d.usd)}${isOver(d.usd) ? ', over the Daily limit' : ''}</td></tr>`
		)
		.join('');
	const said = [
		...(limit === null ? [] : [`the dashed line is the Daily limit, ${dollars(limit)}`]),
		...(over > 0
			? [`<i class="over-mark" aria-hidden="true"></i>${plural(over, 'day')} over it`]
			: [])
	].join('; ');
	return `<div class="daily"><h4>Each day${said === '' ? '' : ` <small>${said}</small>`}</h4><div class="chart" aria-hidden="true"><div class="scale">${scaleHtml(top, tallest, limit)}</div><div class="columns"><ol>${cols}</ol>${rule}</div><div class="ticks">${ticksHtml(m.daily)}</div></div><table class="sr"><caption>Spend each day</caption><tbody>${rows}</tbody></table></div>`;
}

function moneyHtml(w: WindowMeasures): string {
	const m = w.money;
	const steps = barsHtml(
		'By kind of work',
		// a kind of rework says what of it was spent inside Builds that did not land, which Lost and reworked counts with those Builds, so its row there and this bar reconcile
		m.bySteps.map((s) => ({
			name: STEP_WORDS[s.step],
			usd: s.usd,
			note: `${plural(s.sessions, 'Session')}${isRework(s.step) && s.unlandedUsd > 0 ? `, ${dollars(s.unlandedUsd)} of it in Builds that did not land` : ''}`
		}))
	);
	const models = barsHtml(
		'By model',
		m.byModel.map((x) => ({
			name: code(x.model),
			usd: x.usd,
			note: x.cacheShare === null ? '' : `${percent(x.cacheShare)} of input from the cache`
		})),
		m.sessions === 0 ? 'nothing spent' : 'no Session recorded its models'
	);
	const from =
		m.modelled === 0 || m.modelled === m.sessions
			? ''
			: `<p class="meta">${String(m.modelled)} of ${plural(m.sessions, 'Session')} recorded their models; the split by model is read from those.</p>`;
	return `<section class="money"><h3>Where the money went <small>${dollars(w.now.spentUsd)} over ${plural(w.now.sessions, 'Session')}</small></h3><div class="mspend">${steps}${models}</div>${from}${dailyHtml(m)}</section>`;
}

// A stage after the first leads with its chevron, so a narrow window never strands the chevron at the end of a line or the start of the next one.
const stage = (shape: string, n: number | string, words: string, then = false) =>
	`<li class="stage" data-shape="${shape}">${then ? '<i class="then" aria-hidden="true"></i>' : ''}<i class="shape" aria-hidden="true"></i><b>${typeof n === 'number' ? String(n) : n}</b> ${words}</li>`;

// How the window's Sessions ended, and how long one ran at the median, as one line under the Flow.
function sessionsLine(s: SessionsSummary): string {
	if (s.total === 0) return '';
	const outcomes = s.outcomes.map((o) => `${String(o.count)} ${escape(o.outcome)}`).join(', ');
	const time =
		s.medianMs === null
			? ''
			: ` A Session ran <b>${spanText(s.medianMs)}</b> at the median${s.timed < s.total ? `, from the ${String(s.timed)} of ${String(s.total)} that recorded how long they ran` : ''}.`;
	return `<p class="meta sessions"><b>${plural(s.total, 'Session')}</b>: ${outcomes}.${time}</p>`;
}

// The headline counts the drafts opened in the window, whenever their Build began; the Flow follows the Builds that began in it. Where the two counts of drafts differ, a line says why.
function draftsLine(f: Flow, h: Headline): string {
	if (h.pulls === f.drafted) return '';
	const figure = h.merged === null ? 'Draft pull requests' : 'Merged pull requests';
	return `<p class="meta">${figure} above counts the ${plural(h.pulls, 'draft')} opened in these days, whenever ${h.pulls === 1 ? 'its Build' : 'their Builds'} began.</p>`;
}

function flowHtml(f: Flow, s: SessionsSummary, h: Headline, days: number): string {
	if (f.began === 0)
		return `<section class="flow"><h3>Flow</h3><p class="empty">No Build began from the Go in the last ${String(days)} days.</p>${sessionsLine(s)}</section>`;
	const main = [
		stage(
			'began',
			f.began,
			`${f.began === 1 ? 'Build began' : 'Builds began'} from the Go in these ${String(days)} days`
		),
		stage('pull', f.drafted, 'opened a draft', true),
		...(f.merged === null ? [] : [stage('merged', f.merged, 'merged', true)])
	].join('');
	const off = [
		f.handedBack > 0 ? stage('waiting', f.handedBack, 'handed back') : '',
		f.failed > 0 ? stage('failed', f.failed, 'failed') : '',
		f.stopped > 0 ? stage('stopped', f.stopped, 'stopped') : '',
		f.building > 0 ? stage('building', f.building, 'still building') : ''
	].join('');
	// under FEWEST_TO_COMPARE merges a median says no more than the merges themselves, so the line says what they took
	const took =
		f.timeToMergeMs === null
			? ''
			: f.mergeTimed >= FEWEST_TO_COMPARE
				? `<b>${spanText(f.timeToMergeMs)}</b> ${medianOf(f.mergeTimed, 'merge')}`
				: f.mergeTimed === 1
					? `1 merge took <b>${spanText(f.timeToMergeMs)}</b>`
					: `the ${String(f.mergeTimed)} merges took <b>${spanText(f.timeToMergeMs)}</b> on average`;
	const merge =
		took === ''
			? ''
			: `<p class="meta">From a draft to its merge: ${took}. That is time waiting on a review, yours.</p>`;
	return `<section class="flow"><h3>Flow</h3><ol class="stages">${main}</ol>${off === '' ? '' : `<ul class="stages off" aria-label="Ended short">${off}</ul>`}${draftsLine(f, h)}${merge}${sessionsLine(s)}</section>`;
}

function windowHtml(w: WindowMeasures, note: string | null, readAt: string | null): string {
	const noted = note === null ? '' : `<p class="empty">${escape(note)}</p>`;
	const few = Object.values(w.compare).some((c) => c.kind === 'few' || c.kind === 'unread');
	const compared =
		w.before === null
			? `The ledger reaches no further back than these ${String(w.days)} days, so nothing is compared.`
			: `Each arrow compares with the ${String(w.days)} days before${few ? `; a figure gets none while it rests on fewer than ${String(FEWEST_TO_COMPARE)} merges or drafts, or on fewer merges than drafts not read yet` : ''}.`;
	return `<section class="mwin" data-window="${String(w.days)}" aria-label="The last ${String(w.days)} days"><p class="meta compared">${compared}</p>${leadHtml(w)}${headlineHtml(w, readAt)}${noted}${lostHtml(w)}${moneyHtml(w)}${flowHtml(w.flow, w.sessions, w.now, w.days)}${changeFirstHtml(w)}</section>`;
}

const FIRST_RUN =
	'<p class="empty firstrun">No Session is recorded yet. The numbers fill in as Nightjar builds: the first draft pull request gives the cost and the time to a pull request, and the first merge gives Autonomy and the cost per merged pull request.</p>';

// The Measures tab: the window switch, then one section per window, the picked one shown.
export function measuresTab(view: MeasuresView | undefined): string {
	if (view === undefined) return '';
	const windows = view.windows;
	// each period has a key, its first digit (7, 3, 9), which the page script takes on this view alone
	const switcher = WINDOW_DAYS.map(
		(d) =>
			`<button type="button" data-window="${String(d)}" aria-pressed="${String(d === DEFAULT_WINDOW)}" aria-keyshortcuts="${String(d).charAt(0)}" title="Key ${String(d).charAt(0)}">${String(d)} days</button>`
	).join('');
	const empty = windows.every((w) => w.now.sessions === 0 && w.before === null);
	// before the first Session there is no period to pick, so the switch waits for one
	const periods = empty
		? ''
		: `<div class="windows" role="group" aria-label="Period">${switcher}</div>`;
	// the Code host is read here for merges alone, once an hour, apart from the run header's read of the open pull requests, so the time says which read it is
	const read =
		view.readAt === null ? '' : ` <small>merges read ${clock(view.readAt)}, once an hour</small>`;
	return `<div class="measures"><div class="mhead"><h2>Measures${read}</h2>${periods}</div>${empty ? FIRST_RUN : windows.map((w) => windowHtml(w, view.note, view.readAt)).join('')}</div>`;
}

// The Overview's line of the Measures, under its counts of the last seven days: the last 30 days' Lost and reworked first, then the merged pull requests, Autonomy and both costs, named as the tab names them, and the way to the tab.
export function measuresLine(view: MeasuresView): string {
	const w = view.windows.find((x) => x.days === DEFAULT_WINDOW);
	const h: Headline | undefined = w?.now;
	const stat = (name: string, value: string, small = '') =>
		`<div class="stat"><span>${name}</span> <b>${value}</b>${small === '' ? '' : ` <small>${small}</small>`}</div>`;
	const stats =
		h === undefined
			? ''
			: [
					h.sessions === 0
						? ''
						: stat(
								'Lost or reworked',
								dollars(h.lostUsd),
								h.lostShare === null ? '' : `${percent(h.lostShare)} of spend`
							),
					h.merged === null
						? stat('Draft pull requests', String(h.pulls))
						: stat('Merged pull requests', String(h.merged), `of ${String(h.pulls)}`),
					h.autonomy.kind === 'share' ? stat('Autonomy', percent(h.autonomy.share)) : '',
					stat(
						'Cost per pull request',
						h.costPerPullUsd === null ? '-' : dollars(h.costPerPullUsd),
						'median'
					),
					h.merged === null
						? ''
						: stat(
								'Cost per merged pull request',
								h.costPerMergedUsd === null ? '-' : dollars(h.costPerMergedUsd)
							)
				].join('');
	return `<section id="measures-line"><h2>Measures <small>last ${String(DEFAULT_WINDOW)} days</small></h2><div class="stats">${stats}<a class="open" href="#measures">All measures</a></div></section>`;
}
