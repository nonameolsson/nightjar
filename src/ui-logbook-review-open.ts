// What a Review's rounds and fixes open to, and the Review as a list on a phone. A round or a fix of the map (a button of its own, src/ui-logbook-review-map.ts) opens its entries under the map: both axes with every issue, Spec's unverified criteria, the issues a fix declined with its reason, and the links to its Sessions and their Transcripts. Below 760 px the map gives way to a stacked list whose rows are the same buttons.
import { escape, html, joinHtml, type Html } from './html.js';
import type { LoggedSession } from './logbook-reader.js';
import { isSessionId } from './logbook-reader.js';
import { AXIS_NAMES, REVIEW_AXES } from './prompt.js';
import {
	fixLastOf,
	noticedOf,
	stepsOf,
	type DeclinedIssue,
	type ReviewFix,
	type ReviewModel,
	type ReviewRoundOf,
	type RoundAxis,
	type RoundIssue
} from './ui-logbook-review.js';
import {
	axisSaid,
	fixIdOf,
	fixSaid,
	fixWord,
	isCriterion,
	markIcon,
	roundIdOf,
	roundTitle,
	roundWord,
	slotsOf,
	takenLine,
	type ReviewIds
} from './ui-logbook-review-map.js';
import { sessionHref } from './ui-links.js';
import type { View } from './ui-views.js';
import { dollars, KIND_TEXT } from './view-text.js';

// Where an issue sits: its file and line, where it names a file; an issue of a criterion names its Ticket (`#12`) instead, which is no file.
const whereOf = (i: { readonly file: string; readonly line?: number }): Html =>
	i.file === ''
		? html``
		: html`<code>${escape(i.line === undefined ? i.file : `${i.file}:${String(i.line)}`)}</code> `;

// The issue as one line of an opened round: its mark by who clears it, its place, its problem, and who must settle it.
function issueItem(i: RoundIssue): Html {
	const person = i.fix === 'person';
	return html`<li data-fix="${i.fix}">${markIcon(person ? 'yours' : 'loop')}<span>${whereOf(i)}${escape(i.problem)}${person ? html` <small class="lb-yours-t">yours to decide</small>` : html``}</span></li>`;
}

// An Advisory issue, marked as nothing to act on, whoever would have cleared it.
const noticedItem = (i: RoundIssue): Html =>
	html`<li>${markIcon('dot')}<span>${whereOf(i)}${escape(i.problem)}</span></li>`;

const noticedList = (issues: readonly RoundIssue[], label: string): Html =>
	html`<ul class="lb-open lb-iss" aria-label="${escape(label)}">${joinHtml(issues.map(noticedItem))}</ul>`;

// What the Review part's own panel lists of a Review's Advisory issues, apart from anything that waits on a person; empty with none.
export function alsoNoticedHtml(model: ReviewModel): Html {
	const noticed = noticedOf(model);
	return noticed.length === 0
		? html``
		: html`<section class="lb-axis" aria-label="Also noticed"><h4>Also noticed</h4><p class="lb-sum">None of these holds the Review back: fix one or leave it.</p>${noticedList(noticed, 'Also noticed by the Review')}</section>`;
}

// A Session's two links: its page, and its Transcript, which is the page's heading of it.
function sessionLinks(sessions: readonly LoggedSession[], from?: View): Html {
	const found = sessions.filter((s) => isSessionId(s.id));
	if (found.length === 0) return html``;
	const items = found.map((s) => {
		const kind = KIND_TEXT[s.kind];
		const name =
			s.axis === undefined ? `${kind.charAt(0).toUpperCase()}${kind.slice(1)}` : AXIS_NAMES[s.axis];
		const href = sessionHref(s.id, from);
		return html`<li>${escape(name)}: <a class="open" href="${href}">Open the Session<span class="sr"> (${escape(name)})</span></a> <a class="open" href="${href}#transcript-h">Open its Transcript<span class="sr"> (${escape(name)})</span></a></li>`;
	});
	return html`<ul class="lb-sess" aria-label="Sessions">${joinHtml(items)}</ul>`;
}

function axisSection(a: RoundAxis): Html {
	const said = axisSaid(a);
	const criteria = a.issues.filter(isCriterion);
	const rest = a.issues.filter((i) => !isCriterion(i));
	const list = (issues: readonly RoundIssue[], label: string) =>
		issues.length === 0
			? html``
			: html`<ul class="lb-open lb-iss" aria-label="${escape(label)}">${joinHtml(issues.map(issueItem))}</ul>`;
	const none =
		a.issues.length === 0 && (a.state === 'approved' || a.state === 'changes')
			? html`<p class="empty">No issues.</p>`
			: html``;
	return html`<section class="lb-axis" aria-label="${escape(AXIS_NAMES[a.axis])}"><h4>${escape(AXIS_NAMES[a.axis])} <span class="lb-ax-w">${markIcon(said.mark)}${escape(said.word)}</span></h4>${a.summary === null || a.summary === '' ? html`` : html`<p class="lb-sum">${escape(a.summary)}</p>`}${list(rest, `${AXIS_NAMES[a.axis]} issues`)}${criteria.length === 0 ? html`` : html`<h5>Unverified criteria</h5>${list(criteria, 'Unverified criteria')}`}${none}${a.noticed.length === 0 ? html`` : html`<h5>Also noticed</h5>${noticedList(a.noticed, `${AXIS_NAMES[a.axis]} also noticed`)}`}</section>`;
}

const sessionsOfRound = (r: ReviewRoundOf) => REVIEW_AXES.flatMap((a) => r.axes[a].sessions);

// The panel a round opens: both axes with every issue, and the links to the Sessions that read it.
function roundPanel(r: ReviewRoundOf, ids: ReviewIds, from?: View): Html {
	const word = roundWord(r);
	const cost = sessionsOfRound(r).length === 0 ? '' : ` · ${dollars(r.costUsd)}`;
	return joinHtml([
		html`<section class="wf-box lb-rnd" id="${escape(roundIdOf(ids, r.round))}" aria-label="Review round ${r.round}" hidden>`,
		html`<h3>Review round ${r.round}</h3>`,
		html`<p class="wf-box-who">${escape(word)}${escape(cost)}</p>`,
		joinHtml(REVIEW_AXES.map((a) => axisSection(r.axes[a]))),
		sessionLinks(sessionsOfRound(r), from),
		backLink(ids),
		html`</section>`
	]);
}

const declinedItem = (d: DeclinedIssue): Html =>
	html`<li>${markIcon('dot')}<span>${whereOf(d)}${escape(d.problem)} <small>declined: ${escape(d.reason)}</small></span></li>`;

// The panel a fix opens: how it ended, the issues it was given and which it declined with why, and the links to its Sessions.
function fixPanel(f: ReviewFix, ids: ReviewIds, from?: View): Html {
	const said = fixSaid(f);
	const facts = [
		takenLine(f),
		...(f.commit === undefined ? [] : [`commit ${f.commit.slice(0, 7)}`]),
		...(f.sessions.length === 0 ? [] : [dollars(f.costUsd)])
	];
	return joinHtml([
		html`<section class="wf-box lb-rnd" id="${escape(fixIdOf(ids, f.fix))}" aria-label="Review fix ${f.fix}" hidden>`,
		html`<h3>Review fix ${f.fix}</h3>`,
		html`<p class="wf-box-who">${markIcon(said.mark)}${escape(f.state === 'done' ? 'done' : said.word)} · ${escape(facts.join(' · '))}</p>`,
		f.why === undefined || f.why === '' ? html`` : html`<p class="lb-sum">${escape(f.why)}</p>`,
		f.given === null || f.given.length === 0
			? html``
			: html`<section class="lb-axis" aria-label="Given to it"><h4>Given to it</h4><ul class="lb-open lb-iss" aria-label="Issues it was given">${joinHtml(f.given.map(issueItem))}</ul></section>`,
		f.declined.length === 0
			? html``
			: html`<section class="lb-axis" aria-label="Declined"><h4>Declined</h4><ul class="lb-open lb-iss" aria-label="Issues it declined">${joinHtml(f.declined.map(declinedItem))}</ul></section>`,
		sessionLinks(f.sessions, from),
		backLink(ids),
		html`</section>`
	]);
}

// A way back to the Review's own panel, for a reader whose pointer is not on the map
const backLink = (ids: ReviewIds) =>
	html`<p class="lb-back"><a href="#${escape(ids.part)}">The whole Review</a></p>`;

// The panels of every round and fix of a Review, hidden until one opens (src/browser/map.ts). Each is a panel of the map, so a link to `#review-round-1` opens it on load.
export function reviewPanels(model: ReviewModel, ids: ReviewIds, from?: View): Html {
	return joinHtml([
		...model.rounds.map((r) => roundPanel(r, ids, from)),
		...model.fixes.map((f) => fixPanel(f, ids, from))
	]);
}

// The round or fix the Review is in now: the fix that runs, else the round that reads.
function hereOf(model: ReviewModel): { readonly kind: 'round' | 'fix'; readonly n: number } | null {
	if (model.end.kind !== 'inFlight') return null;
	const fixLast = fixLastOf(model);
	if (fixLast?.state === 'running') return { kind: 'fix', n: fixLast.fix };
	const last = model.rounds.at(-1);
	return last === undefined ? null : { kind: 'round', n: last.round };
}

// A row's button is named by its own visible words (its round and its axes), with a hidden "Open its entries" after them, so what a voice-control user says and what a screen reader hears are what is on screen.
const buttonAttrs = (id: string, part: string) =>
	html`type="button" aria-expanded="false" aria-controls="${escape(id)}" data-open="${escape(id)}" data-part="${escape(part)}"`;
const OPEN_SR = html`<span class="sr"> Open its entries</span>`;

// The Review as a list for a phone, in the order it ran: a row for each round with its axes and words, a line for each fix between, and a dashed line for each round not run yet. Each row opens its entries, as the map's round does; the one in flight is the only one ringed.
export function reviewStack(model: ReviewModel, ids: ReviewIds): Html {
	const here = hereOf(model);
	const of = model.limit === null ? null : model.limit + 1;
	const rows: Html[] = [];
	for (const step of stepsOf(model)) {
		if (step.kind === 'round') {
			const r = step.round;
			const axes = REVIEW_AXES.map((a) => {
				const said = axisSaid(r.axes[a]);
				return html`<span class="lb-ax2">${markIcon(said.mark)}${escape(AXIS_NAMES[a])} <b>${escape(said.word)}</b></span>`;
			});
			rows.push(
				html`<li class="lb-rr${here?.kind === 'round' && here.n === r.round ? ' lb-here' : ''}"${here?.kind === 'round' && here.n === r.round ? html` aria-current="step"` : html``}><button ${buttonAttrs(roundIdOf(ids, r.round), ids.part)}><span class="lb-rn">${escape(roundTitle(r.round, of))}</span>${joinHtml(axes)}${OPEN_SR}</button></li>`
			);
		} else {
			const f = step.fix;
			const said = fixSaid(f);
			const on = here?.kind === 'fix' && here.n === f.fix;
			rows.push(
				html`<li class="lb-rr lb-fixrow${on ? ' lb-here' : ''}"${on ? html` aria-current="step"` : html``}><button ${buttonAttrs(fixIdOf(ids, f.fix), ids.part)}><span class="lb-rn">fix ${f.fix}</span><span class="lb-ax2">${markIcon(said.mark)}<b>${escape(fixWord(f))}</b></span>${OPEN_SR}</button></li>`
			);
		}
	}
	for (const slot of slotsOf(model)) {
		rows.push(
			html`<li class="lb-slotrow"><span class="lb-rn">${escape(slot.title)}</span>${slot.line === null ? html`` : html`<span class="lb-ax2">${escape(slot.line)}</span>`}</li>`
		);
	}
	return html`<ol class="lb-rows" aria-label="Review rounds and fixes">${joinHtml(rows)}</ol>`;
}
