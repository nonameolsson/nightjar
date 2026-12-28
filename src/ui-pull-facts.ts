// The facts of an open pull request as the page draws them, on every view that shows one (Today, the Board, the Table, the Overview and the Fleet): each its own 14px mark, so no hue alone tells them apart.
import { escape, html, type Html } from './html.js';

// What a fact of an open pull request says, and how it stands in the way: a conflict and red Pull checks are the Coding agent's to fix, changes asked for wait on the person, running ones on the Code host, green ones on nobody
export type PullMark = 'conflict' | 'red' | 'changes' | 'running' | 'green';

// A fact's 14px mark: a square with a bang for a conflict, a ring with a cross for red Pull checks, a diamond with a bang for changes asked for, a half-filled ring while they run, a disc with a tick once green
export const factMark = (kind: PullMark): Html =>
	html`<svg class="fm" viewBox="0 0 14 14" width="14" height="14" aria-hidden="true" focusable="false">${factShapes(kind)}</svg>`;

// The mark's shapes on a 14 by 14 grid, for a drawing that places them itself, such as a Workflow's map
export function factShapes(kind: PullMark): Html {
	const bang = html`<path class="fm-on" d="M7 3.8V7.6M7 9.6V10.2"/>`;
	switch (kind) {
		case 'conflict':
			return html`<rect class="fm-fill" x="1.5" y="1.5" width="11" height="11" rx="2"/>${bang}`;
		case 'red':
			return html`<circle class="fm-ring" cx="7" cy="7" r="5.25"/><path class="fm-line" d="M4.9 4.9L9.1 9.1M9.1 4.9L4.9 9.1"/>`;
		case 'changes':
			return html`<rect class="fm-fill" x="2.75" y="2.75" width="8.5" height="8.5" rx="1" transform="rotate(45 7 7)"/>${bang}`;
		case 'running':
			return html`<circle class="fm-ring" cx="7" cy="7" r="5.25"/><path class="fm-fill" d="M7 1.75A5.25 5.25 0 0 1 7 12.25Z"/>`;
		case 'green':
			return html`<circle class="fm-fill" cx="7" cy="7" r="6"/><path class="fm-on" d="M4.3 7.2L6.2 9L9.7 5.2"/>`;
	}
}

// A fact's class and its word in a count, "2 conflict", "1 Pull checks green"
export const PULL_FACT_CLASS = {
	conflict: 'cf',
	red: 'chk red',
	changes: 'ask',
	running: 'chk running',
	green: 'chk green'
} as const satisfies Readonly<Record<PullMark, string>>;
export const PULL_FACT_WORDS = {
	conflict: 'conflict',
	red: 'Pull checks red',
	changes: 'changes requested',
	running: 'Pull checks running',
	green: 'Pull checks green'
} as const satisfies Readonly<Record<PullMark, string>>;

// The facts worst first: what stands in the way before what does not
export const PULL_MARKS = [
	'conflict',
	'red',
	'changes',
	'running',
	'green'
] as const satisfies readonly PullMark[];

// A fact as the page draws it: its mark and its words (by default its own), on its hue's wash where it stands in the way; `tip` is its tooltip
export const factChip = (
	kind: PullMark,
	text: string = PULL_FACT_WORDS[kind],
	tip?: string
): Html =>
	html`<span class="pf ${PULL_FACT_CLASS[kind]}"${tip === undefined ? html`` : html` title="${escape(tip)}"`}>${factMark(kind)}${escape(text)}</span>`;

// What the Code host's last read says of an open pull request, as its marks, worst first: none where it says nothing that has one
export function marksOf(read: {
	readonly conflict?: boolean;
	readonly checks?: 'red' | 'running' | 'green';
	readonly changes?: boolean;
}): PullMark[] {
	const has: Readonly<Record<PullMark, boolean>> = {
		conflict: read.conflict === true,
		red: read.checks === 'red',
		changes: read.changes === true,
		running: read.checks === 'running',
		green: read.checks === 'green'
	};
	return PULL_MARKS.filter((m) => has[m]);
}
