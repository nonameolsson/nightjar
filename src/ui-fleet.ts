// The Fleet (GLOSSARY.md): the view of `nightjar ui` that lists the repo's Builds, one row per Build, beside the Board, the Table and the Overview. It only reads: each row says what its Build is and where it stands, and links to its Feature's Logbook, to its draft pull request, and while it builds to its branch's compare view.
import type { Build, BuildKind, BuildState } from './builds.js';
import { escapeHtml as escape } from './markdown.js';
import type { Standing } from './standing.js';
import { EXTERNAL, featureHref, idHtml, safeUrl, type Links } from './ui-links.js';
import { keyOf } from './ui-map.js';
import { dollars, elapsed, ordinal } from './view-text.js';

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

export interface FleetInput {
	readonly builds: readonly Build[];
	// each Feature's Standing, as every view reads it; null for a Feature the page cannot place
	readonly standingOf: (feature: string) => Standing | null;
	readonly standingWords: Readonly<Record<Standing, string>>;
	readonly links: Links;
}

// Builds in a Slot or waiting for one come first, then those that ended, the latest to begin first.
function ordered(builds: readonly Build[]): Build[] {
	const live = (b: Build) => b.state === 'building' || b.state === 'queued';
	const began = (b: Build) => Date.parse(b.startedAt ?? '') || 0;
	return [...builds].sort(
		(a, b) => Number(live(b)) - Number(live(a)) || began(b) - began(a) || b.nth - a.nth
	);
}

const outLink = (href: string, text: string, title: string) =>
	`<a class="act ext" href="${escape(href)}" ${EXTERNAL} title="${escape(title)}">${text}</a>`;

function row(b: Build, input: FleetInput): string {
	const { links } = input;
	const standing = input.standingOf(b.feature);
	const title = b.title ?? '';
	const href = `${featureHref(b.feature)}#${buildAnchor(b.nth)}`;
	const shown = title === '' ? 'Logbook' : title;
	const name = `<a class="open" href="${href}" title="Open the Logbook of ${escape(title === '' ? b.feature : title)} at its ${ordinal(b.nth)} Build">${escape(shown)}</a>`;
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
	return (
		`<tr data-bstate="${b.state}" data-kind="${b.kind}" data-feature="${escape(b.feature)}" data-nth="${String(b.nth)}"${standing === null ? '' : ` data-standing="${standing}"`}>` +
		`<td>${idHtml(b.feature, links)}</td>` +
		`<td class="col-title"><div class="cell"><span class="clip" title="${escape(title)}">${name}</span></div></td>` +
		`<td class="col-kind">${KIND_WORDS[b.kind]} <small>${ordinal(b.nth)} Build</small></td>` +
		`<td class="col-bstate"><span class="bmark" data-bstate="${b.state}" aria-hidden="true"></span>${BUILD_STATE_WORDS[b.state]}</td>` +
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
	.join('')}</p>`;

// The Fleet's panel: a row per Build in a table in the Table's style, each washed in its Feature's Standing's hue, with a mark of its own for the Build's state.
export function fleetPanel(input: FleetInput): string {
	const rows = ordered(input.builds);
	const head = COLUMNS.map(
		([cls, name]) => `<th${cls === '' ? '' : ` class="${cls}"`}>${name}</th>`
	).join('');
	const body = rows.map((b) => row(b, input)).join('');
	const count = rows.length === 1 ? '1 Build' : `${String(rows.length)} Builds`;
	const table =
		rows.length === 0
			? '<p class="empty">no Builds yet</p>'
			: `<p class="meta">${count}</p><div class="scroll" tabindex="0" role="region" aria-label="Builds"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
	return `<div class="fleet">${keyOf(STATE_KEY)}${table}</div>`;
}
