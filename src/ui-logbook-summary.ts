// The Summary tab of a Feature's Logbook page: one line of figures, then the story of the work, a row for each part. It draws what the summary module works out (src/feature-summary.ts) and decides nothing, and gathers what the page knows of the Feature's Tickets for it.
import type {
	FeatureSummary,
	Figures,
	SmoothRow,
	StoryRow,
	SummaryInput
} from './feature-summary.js';
import { escape, html, joinHtml, withCode, type Html } from './html.js';
import type { TicketCounts } from './status-shape.js';
import type { FactoryView } from './status-reader.js';
import { stampHtml } from './ui-fleet.js';
import { EXTERNAL, safeUrl } from './ui-links.js';
import { stateIcon } from './ui-logbook-map.js';
import { buildViews, dollars, elapsed } from './view-text.js';

const count = (n: number, one: string) => `${String(n)} ${one}${n === 1 ? '' : 's'}`;

// The problems left and solved. A Logbook with no Build in it did not record what went wrong, so it has none to count; where the counts may miss some, a zero is not said.
function problemsOf({ left, solved, builds, soFar, partial }: Figures): string | null {
	const far = soFar ? ' so far' : '';
	if (partial !== undefined && left === 0)
		return solved === 0 ? null : `${count(solved, 'problem')} solved${far}`;
	if (builds === 0 && left + solved === 0) return null;
	return `${count(left, 'problem')} left${solved === 0 ? '' : `, ${String(solved)} solved${far}`}`;
}

// Each figure keeps to itself, so the line wraps between them on a phone. One that nothing recorded is left out, never said as zero.
function figuresOf(f: Figures): string[] {
	const soFar = f.soFar ? ' so far' : '';
	const said: string[] = [];
	if (f.of !== null) said.push(`${String(f.built)} of ${count(f.of, 'Ticket')} built`);
	else if (f.built > 0) said.push(`${count(f.built, 'Ticket')} built`);
	const problems = problemsOf(f);
	if (problems !== null) said.push(problems);
	if (f.costUsd !== null)
		said.push(
			`${dollars(f.costUsd)}${f.ms === null ? '' : `, ${elapsed(f.ms)}`} in Sessions${soFar}`
		);
	// the Builds from before the Logbook recorded them are not among these
	if (f.builds > 0 && f.partial !== 'unrecorded') said.push(count(f.builds, 'Build'));
	if (f.partial === 'unreadable') said.push('counted from the Logbook lines that could be read');
	return said;
}

// The id on the map of a row's part, by its `key`; undefined where the map draws none
type OnMap = (key: string) => string | undefined;

// A row's name links to its part on the map. The pull request's name goes to the pull request, so its way to the map follows it.
const nameHtml = (row: StoryRow, onMap: OnMap): Html => {
	const id = row.key === undefined ? undefined : onMap(row.key);
	const toMap = (words: string, label: string) =>
		html`<a class="lb-on-map" href="#${escape(id ?? '')}" aria-label="${escape(label)}">${escape(words)}</a>`;
	const out = row.url !== undefined && safeUrl(row.url) ? row.url : undefined;
	const name =
		out !== undefined
			? html`<a class="ext" href="${escape(out)}" ${EXTERNAL}>${escape(row.name)}<span class="sr"> (opens in a new tab)</span></a>`
			: id === undefined
				? escape(row.name)
				: toMap(row.name, `${row.name} on the map`);
	const beside =
		out === undefined || id === undefined
			? ''
			: html` ${toMap('on the map', `${row.name} on the map`)}`;
	return html`<b>${name}</b>${row.title === undefined ? '' : html` ${escape(row.title)}`}${beside}`;
};

function rowHtml(row: StoryRow, onMap: OnMap): Html {
	const told =
		row.told.length === 0
			? ''
			: html`<p class="lb-told">${joinHtml(
					row.told.map((t) =>
						t.left > 0 ? html`<strong>${withCode(t.text)}</strong>` : withCode(t.text)
					),
					html` `
				)}</p>`;
	const since = row.since === undefined ? '' : html` since ${stampHtml(row.since)}`;
	// the comma is heard, not seen: the state stands in its own column, and a screen reader would else run it into the title
	return html`<li>${stateIcon(row.state)}<div class="lb-row"><p class="lb-part"><span>${nameHtml(row, onMap)}</span><span class="sr">, </span><span class="lb-said">${escape(row.said)}${since}</span></p>${told}</div></li>`;
}

// The Tickets that went smoothly, on one line that opens to list them; its key keeps it open across a live event
const smoothHtml = (row: SmoothRow, onMap: OnMap): Html =>
	html`<li>${stateIcon('done')}<details class="lb-row lb-smooth" data-key="smooth"><summary>${row.tickets.length} Tickets built without problems</summary><ul>${joinHtml(row.tickets.map((t) => html`<li>${nameHtml(t, onMap)}</li>`))}</ul></details></li>`;

// A figure with its middle dot, so a wrapped line never starts with one. Problems left are semibold, as on their rows; the note on unreadable lines is long, so it alone may wrap.
function figureHtml(said: string, left: number, last: boolean): Html {
	const [, problems, rest = ''] = /^(\d+ problems? left)(.*)$/.exec(said) ?? [];
	const words =
		problems === undefined || left === 0
			? escape(said)
			: html`<strong>${escape(problems)}</strong>${escape(rest)}`;
	const long = said.startsWith('counted from') ? html` class="lb-long"` : html``;
	return html`<span${long}>${words}${last ? '' : ' ·'}</span>`;
}

export function summaryHtml(
	{ figures, rows }: Omit<FeatureSummary, 'status'>,
	// left out, no row links to the map
	onMap: OnMap = () => undefined
): Html {
	const said = figuresOf(figures);
	const line =
		said.length === 0
			? html``
			: html`<p class="lb-figures">${joinHtml(
					said.map((f, i) => figureHtml(f, figures.left, i === said.length - 1)),
					html` `
				)}</p>`;
	return rows.length === 0
		? html`${line}<p class="empty">Nothing the Logbook recorded tells of a Ticket, a Step or a Review yet.</p>`
		: html`${line}<ol class="lb-story" aria-label="What happened">${joinHtml(rows.map((r) => (r.kind === 'smooth' ? smoothHtml(r, onMap) : rowHtml(r, onMap))))}</ol>`;
}

interface Counted {
	readonly id: string;
	readonly ticketCounts?: TicketCounts | null | undefined;
}

// What the page knows of a Feature's Tickets, to name the ones the Logbook has no title for and to count them all: from the work in flight, Waiting on you, the Feature's pull request, and the Tracker's lists as last read. A Lone issue is its own Ticket, so it bears the Feature's title.
export function ticketsKnown(
	feature: string,
	title: string | undefined,
	view: FactoryView,
	listed: readonly Counted[]
): Pick<SummaryInput, 'titleOf' | 'tickets'> {
	const titles = new Map<string, string>();
	if (title !== undefined) titles.set(feature, title);
	for (const item of view.status?.waitingOnYou?.items ?? [])
		if (item.kind === 'ticket') titles.set(item.id, item.title);
	for (const { build } of buildViews(view))
		if (build.feature === feature) for (const t of build.tickets ?? []) titles.set(t.id, t.title);
	const counts = [
		...listed.flatMap((f) => (f.id === feature && f.ticketCounts ? [f.ticketCounts.total] : [])),
		...view.completed.flatMap(({ event }) =>
			event.kind === 'pull' && event.feature === feature && event.tickets !== undefined
				? [event.tickets.total]
				: []
		)
	];
	// a Lone issue counts no Tickets under it, and is one itself
	const most = Math.max(0, ...counts);
	return { titleOf: (id) => titles.get(id), tickets: most === 0 ? undefined : most };
}
