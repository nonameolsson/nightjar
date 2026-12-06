// The Feature detail panel of `nightjar ui`: a Feature's spec, then its Tickets in Build order with their Signals, blockers and acceptance criteria, read from the Tracker when the panel opens (docs/adr/0009).
import { browserScript, serverValues } from './browser-script.js';
import { tallyChecks, type TicketChecks } from './feature-faults.js';
import { escapeHtml as escape, inline, markdown } from './markdown.js';
import { why } from './say.js';
import type { Signal } from './signals.js';
import { acceptanceCriteria } from './ticket-contract.js';
import type { ItemId, Ticket } from './tracker.js';
import { EXTERNAL, idHtml, type Links } from './ui-links.js';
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
function onTracker(id: ItemId, links: Links): string {
	const href = links.issue(id);
	if (href === null) return '';
	const where = links.tracker ?? 'the Tracker';
	return `<p><a class="act ext" href="${escape(href)}" ${EXTERNAL}>Open ${escape(idText(id))} on ${escape(where)}</a></p>`;
}

const title = (id: ItemId, text: string, links: Links) =>
	`<h2 id="feature-title"><b>${idHtml(id, links)}</b> ${escape(text)}</h2>`;

// a Signal in the repo's own name for it
const signalsHtml = (signals: readonly Signal[], links: Links) =>
	signals.length === 0
		? '<p class="meta">no Signals</p>'
		: `<p class="signals">${signals.map((s) => `<code>${escape(links.signals[s])}</code>`).join(' ')}</p>`;

// What blocks a Ticket: each blocker, open or closed, and whether it is a Ticket of another Feature
function blockersHtml(ticket: Ticket, own: ReadonlySet<ItemId>, links: Links): string {
	if (ticket.blockedBy.length === 0) return '';
	const each = ticket.blockedBy.map((b) => {
		const notes = [b.open ? 'open' : 'closed', ...(own.has(b.id) ? [] : ['of another Feature'])];
		return `${idHtml(b.id, links)} <small>${notes.join(', ')}</small>`;
	});
	return `<p class="blockers">blocked by ${each.join(', ')}</p>`;
}

// A Ticket's acceptance criteria, folded until the person opens them
function criteriaHtml(body: string): string {
	const criteria = acceptanceCriteria(body);
	if (criteria === null) return '<p class="meta">no Acceptance criteria</p>';
	return `<details class="criteria"><summary>Acceptance criteria</summary><div class="md">${markdown(criteria)}</div></details>`;
}

// The faults the contract check names, each worded as `nightjar doctor` words it; the wording holds Markdown (a **Model:** line) and Tracker ids
const faultsHtml = (faults: readonly string[]) =>
	`<ul class="faults">${faults.map((f) => `<li>${inline(f)}</li>`).join('')}</ul>`;

// Whether an open Ticket meets the Ticket contract, or what it lacks; a closed Ticket is not checked, as `nightjar doctor` skips it
function verdictHtml(ticket: Ticket, checks: TicketChecks): string {
	const faults = checks.tickets.get(ticket.id);
	if (faults === undefined) return '';
	if (faults.length === 0) return '<p class="verdict ok">would build</p>';
	return `<p class="verdict bad">would not build</p>${faultsHtml(faults)}`;
}

// How many open Tickets meet the contract, and what is wrong with the Feature as a whole
function contractHtml(checks: TicketChecks): string {
	const { meet, of } = tallyChecks(checks);
	const whole = checks.feature.length === 0 ? '' : faultsHtml(checks.feature);
	if (of === 0 && whole === '') return '';
	const text =
		of === 0
			? 'no open Ticket to check against the Ticket contract'
			: `${String(meet)} of ${String(of)} open ${of === 1 ? 'Ticket meets' : 'Tickets meet'} the Ticket contract`;
	const good = meet === of && whole === '';
	return `<p class="contract ${good ? 'ok' : 'bad'}">${text}</p>${whole}`;
}

function ticketHtml(
	ticket: Ticket,
	own: ReadonlySet<ItemId>,
	checks: TicketChecks,
	links: Links
): string {
	const state = ticket.open ? 'open' : 'closed';
	return (
		`<li class="${state}"><i class="egg ${ticket.open ? 'waiting' : 'built'}"></i><p class="tk"><b>${idHtml(ticket.id, links)}</b> ${escape(ticket.title)} <small class="st">${state}</small></p>` +
		verdictHtml(ticket, checks) +
		signalsHtml(ticket.signals, links) +
		blockersHtml(ticket, own, links) +
		criteriaHtml(ticket.body) +
		'</li>'
	);
}

// The panel for a Feature read well: its spec, then its Tickets in Build order, then its Logbook (`logbook`, the section's markup, which the page reads from .factory/ and never from the Tracker).
export function featurePanel(detail: FeatureDetail, links: Links, logbook = ''): string {
	const { feature, tickets, checks } = detail;
	const lone = feature.lone === true;
	const own = new Set(tickets.map((t) => t.id));
	const spec =
		feature.body.trim() === ''
			? '<p class="empty">no spec</p>'
			: `<div class="md">${markdown(feature.body)}</div>`;
	const list =
		tickets.length === 0
			? '<p class="empty">no Tickets yet</p>'
			: `<ol class="steps">${tickets.map((t) => ticketHtml(t, own, checks, links)).join('')}</ol>`;
	return (
		title(feature.id, feature.title, links) +
		(lone ? '<p class="sub">Lone issue: its body is both the spec and its one Ticket</p>' : '') +
		contractHtml(checks) +
		onTracker(feature.id, links) +
		`<section class="spec"><h3>Spec</h3>${spec}</section>` +
		`<section class="build"><h3>Tickets in Build order</h3>${list}</section>` +
		logbook
	);
}

// The panel for a Feature the Tracker could not give: why, and where to read it instead. Its Logbook is on this machine, so it shows all the same.
export function featureFault(id: ItemId, fault: unknown, links: Links, logbook = ''): string {
	return (
		title(id, '', links) +
		`<p class="fault" role="alert">could not read ${escape(idText(id))} from the Tracker: ${escape(why(fault))}</p>` +
		onTracker(id, links) +
		logbook
	);
}

// The panel's frame on the page, outside the panels each event replaces, so an event never closes it.
export const FEATURE_DIALOG =
	'<dialog id="feature" aria-label="Feature" aria-labelledby="feature-title"><div class="fp"><div class="fp-bar"><p class="dk">Feature</p><button type="button" class="close" data-close>Close</button></div><div id="feature-top"></div><div id="feature-body"></div></div></dialog>';

// The drawer's script. The drawer slides over the columns from the right, and a Feature's title opens it. At its top it holds what the page already knows of the Feature (whose move it is, where it is, the build in flight), copied from the page's own markup and drawn again with each event. Below it, for a title that carries `data-read`, it holds the Feature's spec and Tickets, read from the Tracker as it opens. Close, Escape or a click beside it closes it, and focus goes back to the title.
// It sets the panel to the server's markup, which holds Tracker text only with its HTML stripped, or to text of its own. Wrapped in a function, so its names never meet the page's other scripts'.
export const FEATURE_SCRIPT = serverValues({ FEATURE_PATH }) + browserScript('feature');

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
