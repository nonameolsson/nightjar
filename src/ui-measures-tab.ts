// The Measures tab of `nightjar ui` (`/#measures`), and the line of it the Overview keeps: how the factory worked over 7, 30 or 90 days beside the days before, led by what was lost and reworked. Every window is drawn at once and the page shows the one picked, so the choice needs nothing stored and survives each swap of the panels.
import { escapeHtml as escape } from './markdown.js';
import type { Autonomy } from './measures.js';
import {
	DEFAULT_WINDOW,
	WINDOW_DAYS,
	type Flow,
	type Headline,
	type LostItem,
	type LostKind,
	type LostRow,
	type Money,
	type SessionsSummary,
	type WindowMeasures
} from './measures-window.js';
import type { Entry } from './spend.js';
import { featureHref } from './ui-links.js';
import type { MeasuresView } from './ui-measures.js';
import { dollars, elapsed, idText } from './view-text.js';

// A length of time as a person reads it: minutes and seconds under an hour, hours and minutes under a day, then days and hours.
export function spanText(ms: number): string {
	const hours = Math.floor(ms / 3_600_000);
	if (hours < 24) return elapsed(ms);
	return `${String(Math.floor(hours / 24))}d ${String(hours % 24)}h`;
}

const plural = (n: number, one: string, many = `${one}s`) => `${String(n)} ${n === 1 ? one : many}`;
const percent = (share: number) => `${String(Math.round(share * 100))}%`;
const code = (text: string) => `<code>${escape(text)}</code>`;

// The words for each kind of a Session's work, as the spend splits it.
const STEP_WORDS: Readonly<Record<Entry['step'], string>> = {
	build: 'Tickets',
	quick: 'Quick rounds',
	fix: 'Fix rounds',
	judge: 'Judging Takes',
	step: 'Step rounds',
	review: 'Review',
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
		fix: `Every Session of these Builds is counted here. Each one's Logbook says why it ended; ${code('nightjar retro')} reads these Sessions and proposes changes to the repo's guidance.`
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

const STATE_WORDS = { failed: 'failed', handedBack: 'handed back', stopped: 'stopped' } as const;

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
	}
): string {
	// the window's line says once what is compared; a screen reader hears it on each
	const days = `the ${String(o.days)} days before`;
	if (!o.known) return '<span class="delta">no earlier data</span>';
	if (now === null || before === null)
		return `<span class="delta">${before === null ? 'none' : o.format(before)}<span class="sr"> ${days}</span></span>`;
	const diff = now - before;
	if (Math.abs(diff) < 1e-9)
		return `<span class="delta">the same<span class="sr"> as ${days}</span></span>`;
	const way = diff > 0 ? 'up' : 'down';
	return `<span class="delta"><i class="arrow" data-way="${way}" aria-hidden="true"></i>${o.format(Math.abs(diff))} ${diff > 0 ? o.up : o.down}<span class="sr"> than ${days}</span></span>`;
}

const autonomyShare = (a: Autonomy) => (a.kind === 'share' ? a.share : null);

function autonomyValue(a: Autonomy): { value: string; small: string } | null {
	switch (a.kind) {
		case 'share':
			return {
				value: percent(a.share),
				small: `${String(a.autonomous)} of ${String(a.merged)} merged had no commit of a person's`
			};
		case 'none merged':
			return { value: '-', small: 'none merged yet' };
		case 'not read':
			return { value: '-', small: 'not read from the Code host yet' };
		case 'unavailable':
			return null;
	}
}

const figure = (name: string, value: string, small: string, delta: string, title = '') =>
	`<div class="figure"${title === '' ? '' : ` title="${escape(title)}"`}><dt>${name}</dt><dd><b>${value}</b> <small>${small}</small></dd><dd>${delta}</dd></div>`;

const medianOf = (n: number, what: string) => `median of ${plural(n, what)}`;

// The five numbers at the top: merged pull requests, Autonomy, both costs, and the time to a draft.
function headlineHtml(w: WindowMeasures): string {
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
				`of ${plural(now.pulls, 'draft')} opened${now.unread > 0 ? `, ${String(now.unread)} not read yet` : ''}`,
				change(now.merged, before?.merged ?? null, {
					days,
					format: n,
					up: 'more',
					down: 'fewer',
					known
				})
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
					known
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
					{ days, format: (x) => plural(x, 'point'), up: 'higher', down: 'lower', known }
				),
				"The share of merged pull requests whose commits are all Nightjar's"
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
				known
			}),
			'What the Sessions behind a typical draft cost, from its claim through its later rounds'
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
					known
				}),
				'Everything the window spent, failed work included, over the pull requests that merged'
			)
		);
	}
	parts.push(
		figure(
			'Time to pull request',
			now.timeToPullMs === null ? '-' : time(now.timeToPullMs),
			now.timeToPullMs === null ? 'no draft opened' : 'median, from the claim to the draft',
			change(now.timeToPullMs, before?.timeToPullMs ?? null, {
				days,
				format: time,
				up: 'slower',
				down: 'faster',
				known
			})
		)
	);
	return `<dl class="headline">${parts.join('')}</dl>`;
}

const featureLink = (item: LostItem) =>
	item.feature === null
		? ''
		: `<a class="open" href="${featureHref(item.feature)}">${escape(idText(item.feature))}${item.title === null ? '' : ` ${escape(item.title)}`}</a>`;

const sessionLink = (item: LostItem, text = 'last Session') =>
	item.session === null
		? ''
		: `<a class="open" href="/sessions/${encodeURIComponent(item.session)}">${text}</a>`;

function itemHtml(kind: LostKind, item: LostItem): string {
	const cost = item.usd === null ? '' : `<b>${dollars(item.usd)}</b>`;
	switch (kind) {
		case 'unlanded':
			return `<li>${featureLink(item) || 'a Build'} <span class="said">${STATE_WORDS[item.state ?? 'failed']}${item.text === '' ? '' : `: ${escape(item.text)}`}</span>${cost}</li>`;
		case 'fixRounds':
		case 'reviewRounds':
		case 'feedback':
		case 'pullChecks':
		case 'conflicts':
			return `<li>${featureLink(item) || 'no Feature'} <span class="said">${plural(item.times, 'Session')}</span>${cost}</li>`;
		case 'retried':
			return `<li><span class="said">${escape(FAILURE_WORDS[item.text] ?? item.text)}, ${plural(item.times, 'Session')}</span> ${sessionLink(item)}${cost}</li>`;
		case 'refused':
			return `<li>${code(item.text)} <span class="said">${plural(item.times, 'time')}</span> ${sessionLink(item)}</li>`;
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
	const share =
		row.usd === null || spent === 0
			? '<span class="share"></span>'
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
				known: true
			});
		return change(row.count, was.count, {
			days: w.days,
			format: (n) => String(n),
			up: 'more',
			down: 'fewer',
			known: true
		});
	})();
	// a bar as long as the row's share of the costliest row, for the eye to rank them
	const top = w.lost.find((r) => r.usd !== null)?.usd ?? 0;
	const bar =
		row.usd === null || top === 0
			? ''
			: `<span class="lostbar" aria-hidden="true"><i style="inline-size:${String(Math.max(1, Math.round((row.usd / top) * 100)))}%"></i></span>`;
	const shown = row.items
		.slice(0, ITEMS_SHOWN)
		.map((i) => itemHtml(row.kind, i))
		.join('');
	const more =
		row.items.length > ITEMS_SHOWN
			? `<li class="meta">and ${String(row.items.length - ITEMS_SHOWN)} more</li>`
			: '';
	const items =
		row.count === 0
			? `<p class="empty">none in the last ${String(w.days)} days</p>`
			: `<ul class="items">${shown}${more}</ul>`;
	// the kind's name in the key is kebab-cased, so no code name reaches the page's text or attributes
	const key = `lost-${String(w.days)}-${row.kind.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
	return `<details class="lost" data-key="${key}"><summary data-fold="${key}"><span class="what">${kind.name}</span>${amount}${share}${before}${bar}</summary><div class="body"><p class="fix">${kind.fix}</p>${items}</div></details>`;
}

function lostHtml(w: WindowMeasures): string {
	const rows =
		w.lost.length === 0
			? `<p class="empty">Nothing lost or reworked in the last ${String(w.days)} days.</p>`
			: w.lost.map((r) => lostRowHtml(r, w)).join('');
	return `<section class="lostlist"><h3>Lost and reworked</h3><p class="lede">Spend on Builds that did not land, and on work done again, the costliest first; then what cost no Session of its own. Open a row for what is behind it and what to change.</p>${rows}</section>`;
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
				`<li><span class="name">${r.name}</span><span class="meter" aria-hidden="true"><i style="inline-size:${String(top === 0 ? 0 : Math.max(1, Math.round((r.usd / top) * 100)))}%"></i></span><span class="val"><b>${dollars(r.usd)}</b>${r.note === '' ? '' : ` <small>${r.note}</small>`}</span></li>`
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

// Each day's spend as a column, the Daily limit as a dashed rule; a day over the limit takes Waiting on you's amber and its diamond, as the run header's spend does.
function dailyHtml(m: Money): string {
	const limit = m.dailyUsd;
	const top = Math.max(limit ?? 0, ...m.daily.map((d) => d.usd));
	if (top === 0)
		return '<div class="daily"><h4>Each day</h4><p class="empty">nothing spent</p></div>';
	const cols = m.daily
		.map((d) => {
			const over = limit !== null && d.usd > limit;
			const h = d.usd === 0 ? 0 : Math.max(2, Math.round((d.usd / top) * 100));
			return `<li${over ? ' data-over="true"' : ''} title="${escape(`${dayWords(d.day)}: ${dollars(d.usd)}${over ? ', over the Daily limit' : ''}`)}"><i style="block-size:${String(h)}%"></i></li>`;
		})
		.join('');
	const rule =
		limit === null
			? ''
			: `<span class="dlimit" style="inset-block-end:${String(Math.round((limit / top) * 100))}%"></span>`;
	const over = limit === null ? 0 : m.daily.filter((d) => d.usd > limit).length;
	const first = m.daily[0];
	const last = m.daily.at(-1);
	const rows = m.daily
		.map((d) => `<tr><th scope="row">${dayWords(d.day)}</th><td>${dollars(d.usd)}</td></tr>`)
		.join('');
	return `<div class="daily"><h4>Each day <small>up to ${dollars(top)}${limit === null ? '' : `; the dashed line is the Daily limit, ${dollars(limit)}`}${over > 0 ? `; <i class="over-mark" aria-hidden="true"></i>${plural(over, 'day')} over it` : ''}</small></h4><div class="columns" aria-hidden="true"><ol>${cols}</ol>${rule}</div><p class="ends" aria-hidden="true"><small>${first === undefined ? '' : dayWords(first.day)}</small><small>${last === undefined ? '' : 'today'}</small></p><table class="sr"><caption>Spend each day</caption><tbody>${rows}</tbody></table></div>`;
}

function moneyHtml(w: WindowMeasures): string {
	const m = w.money;
	const steps = barsHtml(
		'By kind of work',
		m.bySteps.map((s) => ({
			name: STEP_WORDS[s.step],
			usd: s.usd,
			note: plural(s.sessions, 'Session')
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
			: `<p class="meta">The split by model is read from the ${plural(m.modelled, 'Session')} of ${String(m.sessions)} whose ledger line names its models.</p>`;
	return `<section class="money"><h3>Where the money went <small>${dollars(w.now.spentUsd)} over ${plural(w.now.sessions, 'Session')}</small></h3><div class="mspend">${steps}${models}</div>${from}${dailyHtml(m)}</section>`;
}

// A stage after the first leads with its chevron, so a narrow window never strands the chevron at the end of a line or the start of the next one.
const stage = (shape: string, n: number | string, words: string, then = false) =>
	`<li class="stage" data-shape="${shape}">${then ? '<i class="then" aria-hidden="true"></i>' : ''}<i class="shape" aria-hidden="true"></i><b>${typeof n === 'number' ? String(n) : n}</b> ${words}</li>`;

function flowHtml(f: Flow, days: number): string {
	if (f.began === 0)
		return `<section class="flow"><h3>Flow</h3><p class="empty">No Build began from the Go in the last ${String(days)} days.</p></section>`;
	const main = [
		stage('began', f.began, f.began === 1 ? 'Build began from the Go' : 'Builds began from the Go'),
		stage('pull', f.drafted, 'opened a draft', true),
		...(f.merged === null ? [] : [stage('merged', f.merged, 'merged', true)])
	].join('');
	const off = [
		f.handedBack > 0 ? stage('waiting', f.handedBack, 'handed back') : '',
		f.failed > 0 ? stage('failed', f.failed, 'failed') : '',
		f.stopped > 0 ? stage('stopped', f.stopped, 'stopped') : '',
		f.building > 0 ? stage('building', f.building, 'still building') : ''
	].join('');
	const merge =
		f.timeToMergeMs === null
			? ''
			: `<p class="meta">From a draft to its merge: <b>${spanText(f.timeToMergeMs)}</b> ${medianOf(f.mergeTimed, 'merge')}. That is time waiting on a review, yours.</p>`;
	return `<section class="flow"><h3>Flow</h3><ol class="stages">${main}</ol>${off === '' ? '' : `<ul class="stages off" aria-label="Ended short">${off}</ul>`}${merge}</section>`;
}

function sessionsHtml(s: SessionsSummary): string {
	if (s.total === 0)
		return '<section class="ended"><h3>Sessions by outcome</h3><p class="empty">no Session recorded</p></section>';
	const outcomes = s.outcomes
		.map((o) => `<li>${escape(o.outcome)} <b>${String(o.count)}</b></li>`)
		.join('');
	const time =
		s.medianMs === null
			? ''
			: `<p class="meta">A Session ran <b>${spanText(s.medianMs)}</b> at the median${s.timed < s.total ? `, from the ${String(s.timed)} of ${String(s.total)} whose ledger line says` : ''}.</p>`;
	return `<section class="ended"><h3>Sessions by outcome <small>${plural(s.total, 'Session')}</small></h3><ul class="outcomes">${outcomes}</ul>${time}</section>`;
}

function windowHtml(w: WindowMeasures, note: string | null): string {
	const noted = note === null ? '' : `<p class="empty">${escape(note)}</p>`;
	const compared =
		w.before === null
			? `The ledger reaches no further back than these ${String(w.days)} days, so nothing is compared.`
			: `Each arrow compares with the ${String(w.days)} days before.`;
	return `<section class="mwin" data-window="${String(w.days)}" aria-label="The last ${String(w.days)} days"><p class="meta compared">${compared}</p>${headlineHtml(w)}${noted}${lostHtml(w)}${moneyHtml(w)}${flowHtml(w.flow, w.days)}${sessionsHtml(w.sessions)}</section>`;
}

const FIRST_RUN =
	'<p class="empty firstrun">No Session is recorded yet. The numbers fill in as Nightjar builds: the first draft pull request gives the cost and the time to a pull request, and the first merge gives Autonomy and the cost per merged pull request.</p>';

// The Measures tab: the window switch, then one section per window, the picked one shown.
export function measuresTab(view: MeasuresView | undefined): string {
	if (view === undefined) return '';
	const windows = view.windows;
	const switcher = WINDOW_DAYS.map(
		(d) =>
			`<button type="button" data-window="${String(d)}" aria-pressed="${String(d === DEFAULT_WINDOW)}">${String(d)} days</button>`
	).join('');
	const empty = windows.every((w) => w.now.sessions === 0 && w.before === null);
	const read =
		view.readAt === null
			? ''
			: ` <small>Code host read ${new Date(view.readAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}</small>`;
	return `<div class="measures"><div class="mhead"><h2>Measures${read}</h2><div class="windows" role="group" aria-label="Window">${switcher}</div></div>${empty ? FIRST_RUN : windows.map((w) => windowHtml(w, view.note)).join('')}</div>`;
}

// The Overview's line of the Measures: the last 30 days' merged pull requests, Autonomy and both costs, and the way to the tab.
export function measuresLine(view: MeasuresView): string {
	const w = view.windows.find((x) => x.days === DEFAULT_WINDOW);
	const h: Headline | undefined = w?.now;
	const stat = (name: string, value: string, small = '') =>
		`<div class="stat"><span>${name}</span> <b>${value}</b>${small === '' ? '' : ` <small>${small}</small>`}</div>`;
	const stats =
		h === undefined
			? ''
			: [
					h.merged === null
						? stat('pull requests', String(h.pulls))
						: stat('merged', String(h.merged), `of ${String(h.pulls)}`),
					h.autonomy.kind === 'share' ? stat('autonomy', percent(h.autonomy.share)) : '',
					stat(
						'cost per pull request',
						h.costPerPullUsd === null ? '-' : dollars(h.costPerPullUsd),
						'median'
					),
					h.merged === null
						? ''
						: stat(
								'cost per merged pull request',
								h.costPerMergedUsd === null ? '-' : dollars(h.costPerMergedUsd)
							)
				].join('');
	return `<section id="measures-line"><h2>Measures <small>last ${String(DEFAULT_WINDOW)} days</small></h2><div class="stats">${stats}<a class="open" href="#measures">All measures</a></div></section>`;
}
