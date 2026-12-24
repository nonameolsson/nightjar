// The Status note's step list, kept live (docs/adr/0064): what each Hand-back step of a hand-back says there, which steps Nightjar has since learned are done (a pick read back, a Keep or Undo recorded), and the note edited in place to tick them, which notifies no one. The build writes the list; the page and `--watch` tick it.
import type { Cause } from './cause.js';
import type { LogbookEntry } from './logbook.js';
import { tickedNote, type NoteStep } from './status-note.js';
import type { HandBackStep, OpenIssue } from './status-shape.js';
import { personsOf, stepFiles, stepIssues, stepName, stepWhy } from './step-words.js';
import { statusNoteOf, type ItemId, type Tracker } from './tracker.js';
import { fileDiffHref } from './ui-links.js';

// The port `nightjar ui` serves on unless `--port` names another, which the note's links to the page use
export const UI_PORT = 4545;

const pageOf = (feature: ItemId) =>
	`http://127.0.0.1:${String(UI_PORT)}/features/${encodeURIComponent(feature)}`;

const onPull = (url: string) => ({ text: 'Read it on the pull request', url });

// Where the Tracker or the Code host shows what a step asks about: each Review thread or Decision comment a person replies in, each guarded file's change on the pull request, else the pull request.
function readLinks(step: HandBackStep, open: readonly OpenIssue[], pull: string): NoteStep['read'] {
	if (step.cause === 'review') {
		const persons = personsOf(step, open);
		const issues = persons.length > 0 ? persons : stepIssues(step, open);
		const links = issues.flatMap((i) =>
			i.replyUrl === undefined
				? []
				: [
						{
							text: i.decision === undefined ? 'Review thread' : `Decision ${String(i.decision)}`,
							url: i.replyUrl
						}
					]
		);
		const once = links.filter((l, n) => links.findIndex((m) => m.url === l.url) === n);
		if (once.length > 0) return once;
	}
	if (step.cause === 'tripwire') {
		const links = stepFiles(step).flatMap((file) => {
			const url = fileDiffHref(pull, file);
			return url === null ? [] : [{ text: `Change to \`${file}\``, url }];
		});
		if (links.length > 0) return links;
	}
	return [onPull(pull)];
}

// The steps of a hand-back as its Status note lists them: `open` is what the Review left, `pull` the draft's address.
export const noteStepsOf = (
	steps: readonly HandBackStep[],
	o: { readonly feature: ItemId; readonly pull: string; readonly open?: readonly OpenIssue[] }
): NoteStep[] =>
	steps.map((step) => ({
		cause: step.cause,
		title: stepName(step, o.open),
		why: stepWhy(step, o.open),
		act: pageOf(o.feature),
		read: readLinks(step, o.open ?? [], o.pull)
	}));

// The last hand-back a Feature's Logbook holds that asks more than one step, and the files a person has called on since its build started (`callsOf`, src/ui-logbook-map.ts, on the same rule); null for none.
function handedSteps(entries: readonly LogbookEntry[]) {
	let handed: { steps: readonly HandBackStep[]; open: readonly OpenIssue[] } | null = null;
	const called = new Set<string>();
	for (const e of entries) {
		if (e.kind === 'buildStarted') {
			handed = null;
			called.clear();
		} else if (e.kind === 'handed' && e.steps !== undefined && e.steps.length > 1) {
			handed = { steps: e.steps, open: e.open ?? [] };
		} else if (e.kind === 'tripwireCall') called.add(e.file);
	}
	return handed === null ? null : { ...handed, called };
}

// each Feature's ticks in turn, as each is a read and then a write of the same note: the picks a press of Send posts together would else each write over the others
const turns = new Map<ItemId, Promise<unknown>>();

export interface Ticking {
	readonly tracker: Pick<Tracker, 'comments' | 'me' | 'statusNote'>;
	readonly feature: ItemId;
	// the Feature's Logbook, oldest first
	readonly entries: readonly LogbookEntry[];
	// the ids of the questions a person has picked a Choice on, as the Code host or the page knows them; asked only when a Review step waits
	readonly picked: () => Promise<ReadonlySet<string>>;
}

async function tick(t: Ticking): Promise<boolean> {
	const { tracker, feature } = t;
	const handed = handedSteps(t.entries);
	if (handed === null || tracker.statusNote === undefined) return false;
	const done = new Set<Cause>();
	for (const step of handed.steps) {
		if (step.cause === 'tripwire') {
			const files = stepFiles(step);
			if (files.length > 0 && files.every((f) => handed.called.has(f))) done.add(step.cause);
		}
		if (step.cause === 'review') {
			const persons = personsOf(step, handed.open);
			if (persons.length === 0) continue;
			const picked = await t.picked();
			if (persons.every((i) => i.question !== undefined && picked.has(i.question)))
				done.add(step.cause);
		}
	}
	if (done.size === 0) return false;
	// only the note Nightjar wrote as itself: writing over another's would post a new comment, which notifies
	const note = statusNoteOf(await tracker.comments(feature), await tracker.me());
	if (note === undefined) return false;
	const body = tickedNote(note.body, done);
	if (body === note.body) return false;
	await tracker.statusNote(feature, body);
	return true;
}

// Ticks in the Feature's Status note every step Nightjar has learned is done, and says whether it wrote. It only ticks: a step ticked once stays so until the next build writes the note afresh.
export function tickSteps(t: Ticking): Promise<boolean> {
	const turn = (turns.get(t.feature) ?? Promise.resolve()).then(() => tick(t));
	turns.set(
		t.feature,
		turn.catch(() => undefined)
	);
	return turn;
}
