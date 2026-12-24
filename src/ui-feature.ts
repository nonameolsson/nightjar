// The Feature detail panel of `nightjar ui`: a Feature's spec, then its Tickets in Build order with their Signals, blockers and acceptance criteria, read from the Tracker when the panel opens (docs/adr/0009). It also holds the words of a hand-back's Hand-back steps, which a waiting card and the Feature page list, numbered, with Give the Go last (docs/adr/0066).
import { blockingStateWords, type BlockedTicket, type BlockingState } from './blocking-words.js';
import { browserScript, joinScripts, serverValues } from './browser-script.js';
import type { HandBackStep } from './cause.js';
import { personsOf, stepFiles, stepName } from './step-words.js';
import { tallyChecks, type TicketChecks } from './feature-faults.js';
import { escape, html, joinHtml, withCode, type Html } from './html.js';
import type { OpenIssue } from './status-shape.js';
import { inline, markdown } from './markdown.js';
import { why } from './say.js';
import type { Signal } from './signals.js';
import { acceptanceCriteria } from './ticket-contract.js';
import type { ItemId, Ticket } from './tracker.js';
import { EXTERNAL, idHtml, safeUrl, type Links } from './ui-links.js';
import type { CallMade } from './ui-logbook-map.js';
import type { FeatureDetail } from './ui-tracker.js';
import { idText } from './view-text.js';

// a step's words are shared with the Status note (src/step-words.ts)
export { personsOf, stepFiles, stepName };
export { stepIssues } from './step-words.js';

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

// Whether an open Ticket meets the Ticket contract, or what it lacks; a closed Ticket is not checked, as `nightjar doctor` skips it. Of a Feature that was built (`built`), only what is wrong: that it would build is no news.
function verdictHtml(ticket: Ticket, checks: TicketChecks, built: boolean): Html {
	const faults = checks.tickets.get(ticket.id);
	if (faults === undefined) return html``;
	if (faults.length === 0) return built ? html`` : html`<p class="verdict ok">would build</p>`;
	return html`<p class="verdict bad">would not build</p>${faultsHtml(faults)}`;
}

// The most Tickets the contract's line names; the Tickets fold holds them all
const AT_FAULT_MAX = 3;

// The open Tickets that fail the contract, each with what it lacks, so the person sees which one to fix with every fold closed
function atFaultHtml(tickets: readonly Ticket[], checks: TicketChecks, links: Links): Html {
	const failing = tickets.filter((t) => (checks.tickets.get(t.id) ?? []).length > 0);
	if (failing.length === 0) return html``;
	const items = failing
		.slice(0, AT_FAULT_MAX)
		.map(
			(t) =>
				html`<li><p><b>${idHtml(t.id, links)}</b> ${escape(t.title)}</p>${faultsHtml(checks.tickets.get(t.id) ?? [])}</li>`
		);
	const left = failing.length - AT_FAULT_MAX;
	const more =
		left > 0 ? html`<li><p class="meta">and ${left} more, under Tickets</p></li>` : html``;
	return html`<ul class="atfault">${joinHtml(items)}${more}</ul>`;
}

// How many open Tickets meet the contract, which ones do not, and what is wrong with the Feature as a whole; of a Feature that was built, only where something is wrong
function contractHtml(
	tickets: readonly Ticket[],
	checks: TicketChecks,
	built: boolean,
	links: Links
): Html {
	const { meet, of } = tallyChecks(checks);
	const whole = checks.feature.length === 0 ? html`` : faultsHtml(checks.feature);
	if (of === 0 && whole === '') return html``;
	const text =
		of === 0
			? html`no open Ticket to check against the Ticket contract`
			: html`${meet} of ${of} open ${of === 1 ? 'Ticket meets' : 'Tickets meet'} the Ticket contract`;
	const good = meet === of && whole === '';
	if (good && built) return html``;
	return html`<p class="contract ${good ? 'ok' : 'bad'}">${text}</p>${whole}${atFaultHtml(tickets, checks, links)}`;
}

function ticketHtml(
	ticket: Ticket,
	own: ReadonlySet<ItemId>,
	checks: TicketChecks,
	links: Links,
	blocking: readonly BlockedTicket[],
	built: boolean
): Html {
	const state = ticket.open ? 'open' : 'closed';
	const waits = readWaits(ticket, blocking);
	return joinHtml([
		html`<li class="${state}"><i class="egg ${ticket.open ? 'notStarted' : 'built'}"></i><p class="tk"><b>${idHtml(ticket.id, links)}</b> ${escape(ticket.title)} <small class="st">${state}</small></p>`,
		verdictHtml(ticket, checks, built),
		signalsHtml(ticket.signals, links),
		blockersHtml(ticket, own, links, waits),
		joinHtml([...waits.values()].filter(known).map((b) => waitHtml(b, links))),
		criteriaHtml(ticket.body),
		html`</li>`
	]);
}

// A section of the panel folded under its heading, with what it holds beside it. Each starts closed, so the person's move, over it, is what a drawer opens on; the key is how a live event finds it again.
export const foldHtml = (name: string, count: string, body: Html, cls = name.toLowerCase()): Html =>
	html`<details class="fold ${escape(cls)}" data-key="fold-${escape(cls)}"><summary><h3>${escape(name)}</h3>${count === '' ? html`` : html` <small>${escape(count)}</small>`}</summary>${body}</details>`;

// The panel for a Feature read well: its spec, then its Tickets in Build order, then its Logbook (`logbook`, the section's markup, which the page reads from .factory/ and never from the Tracker), each a fold. `built`: a build of it is recorded, so the Ticket contract is said only where a Ticket fails it.
export function featurePanel(
	detail: FeatureDetail,
	links: Links,
	logbook = '',
	built = false
): string {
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
			: html`<ol class="steps">${joinHtml(tickets.map((t) => ticketHtml(t, own, checks, links, blocking, built)))}</ol>`;
	return (
		title(feature.id, feature.title, links) +
		(lone ? '<p class="sub">Lone issue: its body is both the spec and its one Ticket</p>' : '') +
		contractHtml(tickets, checks, built, links) +
		foldHtml('Spec', '', spec) +
		foldHtml(
			'Tickets',
			tickets.length > 1 ? `${String(tickets.length)}, in Build order` : String(tickets.length),
			list
		) +
		logbook +
		onTracker(feature.id, links)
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

// What the page knows a person has done on a hand-back's steps. Each is null where the page cannot learn it, or cannot take it, so it holds no Go that nothing on it could free.
export interface Settled {
	// the ids of the questions a person has picked a Choice on: sent from the page, or read back from the Code host
	readonly picked?: ReadonlySet<string> | null;
	// the files a person has pressed Keep this change or Undo it on
	readonly called?: ReadonlySet<string> | null;
	// those calls, as the drawer says them beside each file
	readonly calls?: ReadonlyMap<string, CallMade>;
}

// Whether a step holds Give the Go until it is settled (docs/adr/0066): the person's Open issues of a Review that have Choices, until each has a pick, and a Tripwire until each of its files has Keep or Undo. A Review's issue with no question to pick on can't be seen settled, and a Ticket's question is answered on the Tracker, where the page can't see it done, so neither holds anything, as on the Tracker (`settledSteps`, src/step-ticks.ts). Any other step only a build can settle, so it does not hold it either.
export function holdsTheGo(
	step: HandBackStep,
	open: readonly OpenIssue[],
	{ picked = new Set(), called = new Set() }: Settled = {}
): boolean {
	if (step.cause === 'review')
		return (
			picked !== null &&
			personsOf(step, open).some((i) => i.question !== undefined && !picked.has(i.question))
		);
	if (step.cause === 'tripwire')
		return called !== null && stepFiles(step).some((file) => !called.has(file));
	return false;
}

// Why Give the Go waits, in the words a held Go says beside it ("Pick a Choice first"): the first step that holds it. Null where none does. A lone Tripwire holds nothing: a Go is one of the ways to lift it (docs/adr/0050), and with no step beside it the person who gives it has seen its file.
export function goWaitsFor(
	steps: readonly HandBackStep[],
	open: readonly OpenIssue[],
	settled?: Settled
): string | null {
	const lone = steps.length < 2;
	const first = steps.find(
		(s) => !(lone && s.cause === 'tripwire') && holdsTheGo(s, open, settled)
	);
	return first === undefined ? null : `${stepName(first, open).replace(/`/g, '')} first`;
}

// Give the Go held by an open step: drawn, never hidden, never pressed, with why it waits beside it in words.
export const heldGoHtml = (reason: string): Html =>
	html`<span class="go-wait"><button type="button" class="act go-held" disabled>Give the Go</button> <small class="go-why">${escape(reason)}</small></span>`;

// A hand-back's steps as a card's numbered line, "1 Pick a Choice · 2 Keep or undo `package.json`", after its first step's Cause label; nothing for a hand-back of one step, whose card says it as it always has. `tag` is `span` inside a line of its own (Today's row, the Table's Outcome).
export function stepsLineHtml(
	steps: readonly HandBackStep[],
	open: readonly OpenIssue[] = [],
	tag: 'p' | 'span' = 'p'
): Html {
	if (steps.length < 2) return html``;
	const items = steps.map(
		(s, i) =>
			html`<span class="hstep"><b class="hn">${i + 1}</b> ${withCode(stepName(s, open))}</span>`
	);
	const line = joinHtml(items, html`<span class="hsep" aria-hidden="true"> · </span>`);
	return tag === 'p'
		? html`<p class="hsteps">${line}</p>`
		: html`<span class="hsteps">${line}</span>`;
}

const stepButton = (id: string, name: string, path: string): Html =>
	html`<button type="button" class="fstep" id="${escape(id)}" aria-label="${escape(name)}"><svg aria-hidden="true" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6"><path d="${escape(path)}"/></svg></button>`;

// The panel's frame on the page, outside the panels each event replaces, so an event never closes it. Its bar stays at the top as the panel scrolls: the previous and the next Feature of the list the drawer was opened from and where in it this one is, the Feature's name once its heading has scrolled under the bar, and Close, which takes the focus as the drawer opens. `feature-said` tells a screen reader what a step or a read of the Tracker brought.
export const FEATURE_DIALOG: Html = joinHtml([
	html`<dialog id="feature" aria-label="Feature" aria-labelledby="feature-name"><div class="fp"><div class="fp-bar">`,
	html`<span class="fp-steps" id="feature-steps" hidden>${stepButton('feature-previous', 'Previous Feature', 'M2 8l4-4 4 4')}${stepButton('feature-next', 'Next Feature', 'M2 4l4 4 4-4')}<span class="fp-at" id="feature-at"></span></span>`,
	html`<span class="fp-name" id="feature-name"></span><button type="button" class="close" data-close autofocus>Close</button></div>`,
	html`<p class="sr" id="feature-said" role="status"></p><div id="feature-top"></div><div id="feature-body"></div></div></dialog>`
]);

// The drawer's script. The drawer slides over the columns from the right, and a Feature's title opens it. At its top it holds what the page already knows of the Feature (whose move it is, where it is, the build in flight), copied from the page's own markup and drawn again with each event. Below it, for a title that carries `data-read`, it holds the Feature's spec and Tickets, read from the Tracker as it opens. Close, Escape or a click beside it closes it, and focus goes back to the title. Its Previous and Next buttons, and j and k, go through the list the title is in; a Feature is read from the Tracker only once the person rests on it.
// It sets the panel to the server's markup, which holds Tracker text only with its HTML stripped, or to text of its own. Wrapped in a function, so its names never meet the page's other scripts'.
export const FEATURE_SCRIPT = joinScripts(serverValues({ FEATURE_PATH }), browserScript('feature'));

// The answer to `GET /feature?id=…`: the panel, read from the Tracker now; a failed read is an error in the panel, never a write.
export async function featureAnswer(
	search: URLSearchParams,
	read: (id: ItemId) => Promise<FeatureDetail>,
	links: Links,
	// the Feature's Logbook section, read from .factory/ as the panel opens; left out, the panel has none
	logbook: (id: ItemId) => string = () => '',
	// whether a build of the Feature is recorded
	built: (id: ItemId) => boolean = () => false
): Promise<Answer> {
	const id = search.get('id') ?? '';
	if (id === '' || id.length > ID_MAX) {
		return { status: 400, body: '<p class="fault" role="alert">no Feature named</p>' };
	}
	try {
		return { status: 200, body: featurePanel(await read(id), links, logbook(id), built(id)) };
	} catch (fault) {
		return { status: 502, body: featureFault(id, fault, links, logbook(id)) };
	}
}
