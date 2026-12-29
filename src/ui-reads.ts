// When `nightjar ui` last read the Tracker and the Code host, as today's page and the factory both say it: the time of the last read, and after a read that failed, since when the lists stand and why.
import { escape, html, type Html } from './html.js';
import { offlineWords } from './offline.js';
import type { PullsView } from './ui-pulls.js';
import type { TrackerLists } from './ui-tracker.js';

export const clock = (iso: string) =>
	new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

// A read that failed, as the run header says it: one short sentence, which opens to the whole fault, so an address or a stack never stands above the person's work
const staleHtml = (host: 'Tracker' | 'Code host', last: string | null, why: string): Html =>
	html` <details class="read stale" data-key="read-${host === 'Tracker' ? 'tracker' : 'code'}"><summary>Could not read the ${host}${last === null ? html`` : html` since <time datetime="${escape(last)}">${escape(clock(last))}</time>`}</summary><p>${escape(offlineWords(why))}</p></details>`;

// Why the Tracker, or the Code host, could not be read, where no read of it has gone well yet, so the page has no answer of it to show; null otherwise
export const trackerFirstFault = (tracker: TrackerLists | undefined): string | null =>
	tracker?.last === null && tracker.fault !== null ? offlineWords(tracker.fault.why) : null;
export const codeFirstFault = (code: PullsView | undefined): string | null =>
	code?.cache === null && code.known.fault !== null ? offlineWords(code.known.fault.why) : null;

// When the page last read the Tracker; after a failed read, the lists it kept are marked with their age.
export function trackerRead(tracker: TrackerLists | undefined): Html {
	if (tracker === undefined) return html``;
	const { last, fault } = tracker;
	if (last === null) {
		return fault === null
			? html` <span class="read">reading the Tracker</span>`
			: staleHtml('Tracker', null, fault.why);
	}
	const read = html`Tracker read <time datetime="${escape(last.at)}">${escape(clock(last.at))}</time>`;
	return fault === null
		? html` <span class="read">${read}</span>`
		: staleHtml('Tracker', last.at, fault.why);
}

// When the page last read the Code host's pull requests; after a failed read, the lists it kept are marked with their age, as the Tracker's are.
export function pullsRead(code: PullsView | undefined): Html {
	if (code === undefined) return html``;
	const { cache, known } = code;
	// a Code host the page cannot list pull requests from has nothing to say
	if (known.reader === 'none' || known.reader === 'nohost') return html``;
	const fault = known.fault ?? cache?.fault ?? null;
	if (cache === null) {
		return fault === null
			? html` <span class="read">reading the Code host</span>`
			: staleHtml('Code host', null, fault.why);
	}
	const read = html`Code host read <time datetime="${escape(cache.readAt)}">${escape(clock(cache.readAt))}</time>`;
	return fault === null
		? html` <span class="read">${read}</span>`
		: staleHtml('Code host', cache.readAt, fault.why);
}
