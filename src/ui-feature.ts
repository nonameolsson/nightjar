// The Feature detail panel of `nightjar ui`: a Feature's spec, then its Tickets in Build order with their Signals, blockers and acceptance criteria, read from the Tracker when the panel opens (docs/adr/0009).
import { blockingStateWords, type BlockedTicket, type BlockingState } from './blocking-words.js';
import { browserScript, joinScripts, serverValues } from './browser-script.js';
import { tallyChecks, type TicketChecks } from './feature-faults.js';
import { escape, html, joinHtml, type Html } from './html.js';
import { inline, markdown } from './markdown.js';
import { why } from './say.js';
import type { Signal } from './signals.js';
import { acceptanceCriteria } from './ticket-contract.js';
import type { ItemId, Ticket } from './tracker.js';
import { EXTERNAL, idHtml, safeUrl, type Links } from './ui-links.js';
import type { FeatureDetail } from './ui-tracker.js';
import { idText } from './view-text.js';

// The panel's address on the page; the id rides in `?id=`.
export const FEATURE_PATH = '/feature';

// An id longer than this is no Tracker's, so the page asks nothing for it.
const ID_MAX = 200;

// What the server answers a request for a panel.
export interface Answer {
	readonly status: number;
	// the panel's markup, which the page sets as the panel's content
	readonly body: string;
}

// The link to the Feature on the Tracker, where the page knows one
function onTracker(id: ItemId, links: Links): Html {
	const href = links.issue(id);
	if (href === null) return html``;
	const where = links.tracker ?? 'the Tracker';
	return html`<p><a class="act ext" href="${escape(href)}" ${EXTERNAL} data-place="tracker">Open ${escape(idText(id))} on ${escape(where)}</a></p>`;
}

const title = (id: ItemId, text: string, links: Links) =>
	html`<h2 id="feature-title"><b>${idHtml(id, links)}</b> ${escape(text)}</h2>`;

// a Signal in the repo's own name for it
const signalsHtml = (signals: readonly Signal[], links: Links) =>
	signals.length === 0
		? html`<p class="meta">no Signals</p>`
		: html`<p class="signals">${joinHtml(
				signals.map((s) => html`<code>${escape(links.signals[s])}</code>`),
				html` `
			)}</p>`;

// The waits of a Ticket whose Blocking Feature the reader could tell, by the blocker; a wait with no state known reads as before, in the Ticket's blockers line
function readWaits(ticket: Ticket, blocking: readonly BlockedTicket[]): Map<ItemId, BlockedTicket> {
	const waits = new Map<ItemId, BlockedTicket>();
	for (const b of blocking) {
		if (b.ticket.id === ticket.id && b.state !== null) waits.set(b.blocker, b);
	}
	return waits;
}

// What blocks a Ticket: each blocker, open or closed, and whether it is a Ticket of another Feature; a blocker whose Blocking Feature is read (`waits`) has its own line instead
function blockersHtml(
	ticket: Ticket,
	own: ReadonlySet<ItemId>,
	links: Links,
	waits: ReadonlyMap<ItemId, BlockedTicket>
): Html {
	const plain = ticket.blockedBy.filter((b) => !waits.has(b.id));
	if (plain.length === 0) return html``;
	const each = plain.map((b) => {
		const notes = [b.open ? 'open' : 'closed', ...(own.has(b.id) ? [] : ['of another Feature'])];
		return html`${idHtml(b.id, links)} <small>${escape(notes.join(', '))}</small>`;
	});
	return html`<p class="blockers">blocked by ${joinHtml(each, html`, `)}</p>`;
}

// One wait on a Blocking Feature, Muted: "Waits on #472, a Ticket of Feature #471 · draft open · #520", the pull request linked. The words of the state are src/blocking-words.ts's.
function waitHtml(b: BlockedTicket & { readonly state: BlockingState }, links: Links): Html {
	const blocker = idHtml(b.blocker, links);
	const on =
		b.feature === null
			? html`Waits on ${blocker}`
			: b.feature.id === b.blocker
				? html`Waits on Feature ${blocker}`
				: html`Waits on ${blocker}, a Ticket of Feature ${idHtml(b.feature.id, links)}`;
	const pull =
		b.pull !== null && safeUrl(b.pull.url)
			? html` · <a class="ext" href="${escape(b.pull.url)}" ${EXTERNAL}>${escape(b.pull.reference)}</a>`
			: html``;
	return html`<p class="blockers wait">${on} · ${escape(blockingStateWords(b, idText))}${pull}</p>`;
}

const known = (b: BlockedTicket): b is BlockedTicket & { readonly state: BlockingState } =>
	b.state !== null;

// A Ticket's acceptance criteria, folded until the person opens them
function criteriaHtml(body: string): Html {
	const criteria = acceptanceCriteria(body);
	if (criteria === null) return html`<p class="meta">no Acceptance criteria</p>`;
	return html`<details class="criteria"><summary>Acceptance criteria</summary><div class="md">${markdown(criteria)}</div></details>`;
}

// The faults the contract check names, each worded as `nightjar doctor` words it; the wording holds Markdown (a **Model:** line) and Tracker ids
const faultsHtml = (faults: readonly string[]) =>
	html`<ul class="faults">${joinHtml(faults.map((f) => html`<li>${inline(f)}</li>`))}</ul>`;

// Whether an open Ticket meets the Ticket contract, or what it lacks; a closed Ticket is not checked, as `nightjar doctor` skips it
function verdictHtml(ticket: Ticket, checks: TicketChecks): Html {
	const faults = checks.tickets.get(ticket.id);
	if (faults === undefined) return html``;
	if (faults.length === 0) return html`<p class="verdict ok">would build</p>`;
	return html`<p class="verdict bad">would not build</p>${faultsHtml(faults)}`;
}

// How many open Tickets meet the contract, and what is wrong with the Feature as a whole
function contractHtml(checks: TicketChecks): Html {
	const { meet, of } = tallyChecks(checks);
	const whole = checks.feature.length === 0 ? html`` : faultsHtml(checks.feature);
	if (of === 0 && whole === '') return html``;
	const text =
		of === 0
			? html`no open Ticket to check against the Ticket contract`
			: html`${meet} of ${of} open ${of === 1 ? 'Ticket meets' : 'Tickets meet'} the Ticket contract`;
	const good = meet === of && whole === '';
	return html`<p class="contract ${good ? 'ok' : 'bad'}">${text}</p>${whole}`;
}

function ticketHtml(
	ticket: Ticket,
	own: ReadonlySet<ItemId>,
	checks: TicketChecks,
	links: Links,
	blocking: readonly BlockedTicket[]
): Html {
	const state = ticket.open ? 'open' : 'closed';
	const waits = readWaits(ticket, blocking);
	return joinHtml([
		html`<li class="${state}"><i class="egg ${ticket.open ? 'notStarted' : 'built'}"></i><p class="tk"><b>${idHtml(ticket.id, links)}</b> ${escape(ticket.title)} <small class="st">${state}</small></p>`,
		verdictHtml(ticket, checks),
		signalsHtml(ticket.signals, links),
		blockersHtml(ticket, own, links, waits),
		joinHtml([...waits.values()].filter(known).map((b) => waitHtml(b, links))),
		criteriaHtml(ticket.body),
		html`</li>`
	]);
}

// The panel for a Feature read well: its spec, then its Tickets in Build order, then its Logbook (`logbook`, the section's markup, which the page reads from .factory/ and never from the Tracker).
export function featurePanel(detail: FeatureDetail, links: Links, logbook = ''): string {
	const { feature, tickets, checks, blocking } = detail;
	const lone = feature.lone === true;
	const own = new Set(tickets.map((t) => t.id));
	const spec =
		feature.body.trim() === ''
			? html`<p class="empty">no spec</p>`
			: html`<div class="md">${markdown(feature.body)}</div>`;
	const list =
		tickets.length === 0
			? html`<p class="empty">no Tickets yet</p>`
			: html`<ol class="steps">${joinHtml(tickets.map((t) => ticketHtml(t, own, checks, links, blocking)))}</ol>`;
	return (
		title(feature.id, feature.title, links) +
		(lone ? '<p class="sub">Lone issue: its body is both the spec and its one Ticket</p>' : '') +
		contractHtml(checks) +
		onTracker(feature.id, links) +
		html`<section class="spec"><h3>Spec</h3>${spec}</section>` +
		html`<section class="build"><h3>Tickets in Build order</h3>${list}</section>` +
		logbook
	);
}

// The panel for a Feature the Tracker could not give: why, and where to read it instead. Its Logbook is on this machine, so it shows all the same.
export function featureFault(id: ItemId, fault: unknown, links: Links, logbook = ''): string {
	return (
		title(id, '', links) +
		html`<p class="fault" role="alert">could not read ${escape(idText(id))} from the Tracker: ${escape(why(fault))}</p>` +
		onTracker(id, links) +
		logbook
	);
}

// The panel's frame on the page, outside the panels each event replaces, so an event never closes it.
export const FEATURE_DIALOG =
	'<dialog id="feature" aria-label="Feature" aria-labelledby="feature-title"><div class="fp"><div class="fp-bar"><p class="dk">Feature</p><button type="button" class="close" data-close>Close</button></div><div id="feature-top"></div><div id="feature-body"></div></div></dialog>';

// The drawer's script. The drawer slides over the columns from the right, and a Feature's title opens it. At its top it holds what the page already knows of the Feature (whose move it is, where it is, the build in flight), copied from the page's own markup and drawn again with each event. Below it, for a title that carries `data-read`, it holds the Feature's spec and Tickets, read from the Tracker as it opens. Close, Escape or a click beside it closes it, and focus goes back to the title.
// It sets the panel to the server's markup, which holds Tracker text only with its HTML stripped, or to text of its own. Wrapped in a function, so its names never meet the page's other scripts'.
export const FEATURE_SCRIPT = joinScripts(serverValues({ FEATURE_PATH }), browserScript('feature'));

// The answer to `GET /feature?id=…`: the panel, read from the Tracker now; a failed read is an error in the panel, never a write.
export async function featureAnswer(
	search: URLSearchParams,
	read: (id: ItemId) => Promise<FeatureDetail>,
	links: Links,
	// the Feature's Logbook section, read from .factory/ as the panel opens; left out, the panel has none
	logbook: (id: ItemId) => string = () => ''
): Promise<Answer> {
	const id = search.get('id') ?? '';
	if (id === '' || id.length > ID_MAX) {
		return { status: 400, body: '<p class="fault" role="alert">no Feature named</p>' };
	}
	try {
		return { status: 200, body: featurePanel(await read(id), links, logbook(id)) };
	} catch (fault) {
		return { status: 502, body: featureFault(id, fault, links, logbook(id)) };
	}
}
