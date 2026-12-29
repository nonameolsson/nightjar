// The Status note's step list, kept live (docs/adr/0066): what each Hand-back step of a hand-back says there, which steps Nightjar has since learned are done (a pick read back, a Keep or Undo recorded), and the note edited in place to tick them, which notifies no one. The build writes the list; the page and `--watch` tick it.
import type { Cause } from './cause.js';
import type { OpenStep } from './hand-back.js';
import type { LogbookEntry } from './logbook.js';
import { tickedNote, type NoteStep } from './status-note.js';
import type { HandBackStep, OpenIssue } from './status-shape.js';
import type { ChangedFile } from './tripwires.js';
import { isPicked } from './step-state.js';
import { personsOf, stepFiles, stepIssues, stepName, stepWhy } from './step-words.js';
import { statusNoteOf, type ItemId, type Tracker } from './tracker.js';
import { fileDiffHref } from './ui-links.js';

// The port `nightjar ui` serves on unless `--port` names another, which the note's links to the page use
export const UI_PORT = 4545;

export const pageOf = (feature: ItemId) =>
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

// The steps of a hand-back as its Status note lists them: `open` is what the Review left, `pull` the draft's address, `said` the line the Hand-back comment has for each step, in the same order.
export const noteStepsOf = (
	steps: readonly HandBackStep[],
	o: {
		readonly feature: ItemId;
		readonly pull: string;
		readonly open?: readonly OpenIssue[];
		readonly said?: readonly string[];
	}
): NoteStep[] =>
	steps.map((step, i) => {
		const said = o.said?.[i];
		return {
			cause: step.cause,
			title: stepName(step, o.open),
			why: stepWhy(step, o.open),
			...(said === undefined ? {} : { said }),
			act: pageOf(o.feature),
			read: readLinks(step, o.open ?? [], o.pull)
		};
	});

interface Handed {
	readonly steps: readonly HandBackStep[];
	readonly open: readonly OpenIssue[];
	// the commit the hand-back left the branch at, when it recorded what its Review left
	readonly head?: string;
}

// A Feature's last hand-back, when it asks more than one step, and the files a person has called on since its build started (`callsOf`, src/ui-logbook-map.ts, on the same rule); null for none.
export function handedSteps(entries: readonly LogbookEntry[]) {
	let handed: Handed | null = null;
	const called = new Set<string>();
	for (const e of entries) {
		if (e.kind === 'buildStarted') {
			handed = null;
			called.clear();
		} else if (e.kind === 'handed' && e.ticket === undefined) {
			handed =
				e.steps === undefined || e.steps.length < 2
					? null
					: {
							steps: e.steps,
							open: e.open ?? [],
							...(e.head === undefined ? {} : { head: e.head })
						};
		} else if (e.kind === 'tripwireCall') called.add(e.file);
	}
	return handed === null ? null : { ...handed, called };
}

// The branch as it stands now, against what a hand-back left on it
export interface BranchNow {
	// each file the branch changes against its base, with its content id (`Worktree.branchChanges`)
	readonly changed: readonly ChangedFile[];
	// the files changed since the commit the hand-back left; none where it recorded no commit
	readonly since: ReadonlySet<string>;
}

export interface Settling {
	// as `Ticking.picked`
	readonly picked: () => Promise<ReadonlySet<string>>;
	// whether the Feature or one of its Tickets names the file, which lifts its Tripwire
	readonly named: (file: string) => boolean;
	// asked only when the calls, the picks and the names leave a step open, maybe more than once
	readonly branch: () => Promise<BranchNow>;
}

// Of a Review's issues that have Choices, those no pick and no change of their file has answered.
async function unanswered(pickable: readonly OpenIssue[], o: Settling): Promise<OpenIssue[]> {
	const picked = await o.picked();
	const unpicked = pickable.filter((i) => !picked.has(i.question ?? ''));
	if (unpicked.length === 0) return [];
	const { since } = await o.branch();
	return unpicked.filter((i) => i.path === undefined || !since.has(i.path));
}

// Of a Tripwire step's files, those nobody has kept, undone, changed or named.
async function uncalledFiles(
	step: HandBackStep,
	handed: { readonly called: ReadonlySet<string> },
	o: Settling
): Promise<string[]> {
	const uncalled = (step.tripwires ?? []).filter(
		(t) => !handed.called.has(t.file) && !o.named(t.file)
	);
	if (uncalled.length === 0) return [];
	// a file the branch no longer changes stands as its base has it, so it changed too
	const { changed } = await o.branch();
	const left = uncalled.filter((t) =>
		changed.some((c) => c.file === t.file && c.content === t.content)
	);
	return [...new Set(left.map((t) => t.file))];
}

const pickableOf = (step: HandBackStep, open: readonly OpenIssue[]): OpenIssue[] =>
	personsOf(step, open).filter((i) => i.question !== undefined);

// What each step that waits (`settledSteps`) still asks, as the comment on a refused Go says it.
export async function openStepsOf(
	waiting: readonly HandBackStep[],
	handed: NonNullable<ReturnType<typeof handedSteps>>,
	o: Settling
): Promise<OpenStep[]> {
	return Promise.all(
		waiting.map(async (step): Promise<OpenStep> =>
			step.cause === 'tripwire'
				? { cause: 'tripwire', files: await uncalledFiles(step, handed, o) }
				: {
						cause: 'review',
						questions: (await unanswered(pickableOf(step, handed.open), o)).length
					}
		)
	);
}

// Which steps of a hand-back still wait on a person, and which a person has done, before the build a Go asks for (docs/adr/0066). Only a step Nightjar can see done waits: a Review's person's issues that have Choices, each done by a pick or by a change of its file, and a Tripwire's files, each done by Keep or Undo, by a change of the file, or by naming it. Any other step is for the build to tell, so it is in neither list; nor is a Review whose issues with Choices are all done while one with none is left, as Nightjar cannot see that one settled.
export async function settledSteps(
	handed: NonNullable<ReturnType<typeof handedSteps>>,
	o: Settling
): Promise<{ readonly waiting: HandBackStep[]; readonly done: Set<Cause> }> {
	const waiting: HandBackStep[] = [];
	const done = new Set<Cause>();
	for (const step of handed.steps) {
		let left: boolean;
		if (step.cause === 'review') {
			const pickable = pickableOf(step, handed.open);
			if (pickable.length === 0) continue;
			left = (await unanswered(pickable, o)).length > 0;
			if (!left && pickable.length < personsOf(step, handed.open).length) continue;
		} else if (step.cause === 'tripwire') {
			left = (await uncalledFiles(step, handed, o)).length > 0;
		} else continue;
		if (left) waiting.push(step);
		else done.add(step.cause);
	}
	return { waiting, done };
}

// each Feature's ticks in turn, as each is a read and then a write of the same note: the picks a press of Send posts together would else each write over the others
const turns = new Map<ItemId, Promise<unknown>>();

export interface Ticking {
	readonly tracker: Pick<Tracker, 'comments' | 'me' | 'statusNote'>;
	readonly feature: ItemId;
	// the Feature's Logbook, oldest first
	readonly entries: readonly LogbookEntry[];
	// the questions a person has answered (`isPicked`), as the Code host or the page knows them; asked only when a Review step waits
	readonly picked: () => Promise<ReadonlySet<string>>;
	// the steps the caller has learned are done some other way, such as by a change of their file (`settledSteps`)
	readonly learned?: ReadonlySet<Cause>;
}

async function tick(t: Ticking): Promise<boolean> {
	const { tracker, feature } = t;
	const handed = handedSteps(t.entries);
	if (handed === null || tracker.statusNote === undefined) return false;
	const done = new Set<Cause>(t.learned);
	for (const step of handed.steps) {
		if (step.cause === 'tripwire') {
			const files = stepFiles(step);
			if (files.length > 0 && files.every((f) => handed.called.has(f))) done.add(step.cause);
		}
		if (step.cause === 'review') {
			const persons = personsOf(step, handed.open);
			if (persons.length === 0) continue;
			const picked = await t.picked();
			if (persons.every((i) => isPicked(i, picked))) done.add(step.cause);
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
