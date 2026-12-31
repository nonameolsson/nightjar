// The Status note's step list, kept live (docs/adr/0066): what each Hand-back step of a hand-back says there, which steps Nightjar has since learned are done (a pick read back, a Keep or Undo recorded), and the note edited in place to tick them, which notifies no one. The build writes the list; the page and `--watch` tick it.
import { stepsOf, type Cause } from './cause.js';
import type { OpenStep } from './hand-back.js';
import type { LogbookEntry } from './logbook.js';
import { tickedNote, tickedSteps, type NoteStep } from './status-note.js';
import type { HandBackStep, OpenIssue, SteppedTripwire } from './status-shape.js';
import type { ChangedFile } from './tripwires.js';
import { isPicked, tripKey } from './step-state.js';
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

// The steps of a hand-back as its Status note lists them: `open` is what the Review left, `pull` the draft's address, `said` the line the Hand-back comment has for each step, in the same order, and `done` the Causes of the steps it lists as ticked.
export const noteStepsOf = (
	steps: readonly HandBackStep[],
	o: {
		readonly feature: ItemId;
		readonly pull: string;
		readonly open?: readonly OpenIssue[];
		readonly said?: readonly string[];
		readonly done?: ReadonlySet<Cause>;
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
			read: readLinks(step, o.open ?? [], o.pull),
			...(o.done?.has(step.cause) === true ? { done: true as const } : {})
		};
	});

interface Handed {
	readonly steps: readonly HandBackStep[];
	readonly open: readonly OpenIssue[];
	// the commit the hand-back left the branch at, when it recorded what its Review left
	readonly head?: string;
}

// A Feature's last hand-back, null for none, and the files a person has called on since its build started (`callsOf`, src/ui-logbook-map.ts, on the same rule). `fixes` are the commits the Conflict fixes made while it was handed back (docs/adr/1601), oldest first, and `after` how many of them were there when a Tripwire joined its steps, none for one the build found.
function foldHanded(entries: readonly LogbookEntry[]) {
	let handed: Handed | null = null;
	const called = new Set<string>();
	let fixes: string[] = [];
	let after = new Map<string, number>();
	for (const e of entries) {
		if (e.kind === 'buildStarted') {
			handed = null;
			called.clear();
			fixes = [];
		} else if (e.kind === 'conflictFix' && e.whileHandedBack === true) {
			if (e.end === 'pushed' && e.commit !== undefined) fixes.push(e.commit);
		} else if (e.kind === 'handed' && e.ticket === undefined) {
			const steps = stepsOf(e);
			const tripped = steps.flatMap((s) => s.tripwires ?? []);
			if (e.whileHandedBack !== true) {
				fixes = [];
				after = new Map(tripped.map((t) => [tripKey(t), 0]));
			}
			for (const t of tripped) {
				if (after.has(tripKey(t))) continue;
				// the fix changed the file again, so a call on what it was before says nothing of it
				after.set(tripKey(t), fixes.length);
				called.delete(t.file);
			}
			handed = { steps, open: e.open ?? [], ...(e.head === undefined ? {} : { head: e.head }) };
		} else if (e.kind === 'tripwireCall') called.add(e.file);
	}
	return { handed, called, fixes, after };
}

// A Feature's last hand-back with what `foldHanded` says of it, when it asks more than one step; null for none.
export function handedSteps(entries: readonly LogbookEntry[]) {
	const { handed, ...since } = foldHanded(entries);
	return handed === null || handed.steps.length < 2 ? null : { ...handed, ...since };
}

// Where the steps a Feature was handed back with (`steps`) stand as a Conflict fix adds `added` to them (docs/adr/1601): `open`, those that still wait, a Tripwire's with only its files nobody has called on, and `done`, the Causes of the settled ones. A step is settled when the Status note `written` has its tick, or when a person has called on each of its files. A file the fix trips again is asked about by `added`, so it is in neither.
export function stepsLeft(
	steps: readonly HandBackStep[],
	o: {
		readonly added: readonly HandBackStep[];
		readonly entries: readonly LogbookEntry[];
		readonly written: string | undefined;
	}
): { readonly open: HandBackStep[]; readonly done: ReadonlySet<Cause> } {
	const { called } = foldHanded(o.entries);
	const ticked = o.written === undefined ? new Set<Cause>() : tickedSteps(o.written);
	const again = new Set(o.added.flatMap(stepFiles));
	const open = steps.flatMap((step): HandBackStep[] => {
		if (ticked.has(step.cause)) return [];
		if (step.cause !== 'tripwire' || stepFiles(step).length === 0) return [step];
		const tripwires = (step.tripwires ?? []).filter(
			(t) => !called.has(t.file) && !again.has(t.file)
		);
		return tripwires.length === 0 ? [] : [{ ...step, tripwires }];
	});
	const waits = new Set([...open, ...o.added].map((s) => s.cause));
	return { open, done: new Set(steps.map((s) => s.cause).filter((c) => !waits.has(c))) };
}

// The branch as it stands now, against what a hand-back left on it
export interface BranchNow {
	// each file the branch changes against its base, with its content id (`Worktree.branchChanges`)
	readonly changed: readonly ChangedFile[];
	// the files changed since the commit the hand-back left; none where it recorded no commit
	readonly since: ReadonlySet<string>;
	// a file's content id at a commit or before it (`Worktree.contentAt`), asked only once a Conflict fix ran beside the hand-back
	readonly contentAt: (commit: string, file: string, side?: 'before') => Promise<string | null>;
}

// Whether only Conflict fixes changed `file` since it held `content`: before each of `fixes` it stood as the last one left it, and it stands so now.
async function changedByFixesAlone(
	{ contentAt }: BranchNow,
	file: string,
	content: string | null,
	fixes: readonly string[]
): Promise<boolean> {
	let left = content;
	for (const fix of fixes) {
		if ((await contentAt(fix, file, 'before')) !== left) return false;
		left = await contentAt(fix, file);
	}
	return (await contentAt('HEAD', file)) === left;
}

export interface Settling {
	// as `Ticking.picked`
	readonly picked: () => Promise<ReadonlySet<string>>;
	// whether the Feature or one of its Tickets names the file, which lifts its Tripwire
	readonly named: (file: string) => boolean;
	// asked only when the calls, the picks and the names leave a step open, maybe more than once
	readonly branch: () => Promise<BranchNow>;
}

const pickableOf = (step: HandBackStep, open: readonly OpenIssue[]): OpenIssue[] =>
	personsOf(step, open).filter((i) => i.question !== undefined);

// What a person has not yet done of what a hand-back asks, on the branch as it stands, which is read once and only when asked for. A change that a Conflict fix made beside the hand-back is not the person's (docs/adr/1601).
function stillAsked(handed: NonNullable<ReturnType<typeof handedSteps>>, o: Settling) {
	let read: Promise<BranchNow> | undefined;
	const branch = () => (read ??= o.branch());
	const { fixes, head } = handed;
	// whether a person changed a Review issue's file since the hand-back
	const changedSince = async (file: string) => {
		const now = await branch();
		if (!now.since.has(file)) return false;
		if (fixes.length === 0) return true;
		return (
			head !== undefined &&
			!(await changedByFixesAlone(now, file, await now.contentAt(head, file), fixes))
		);
	};
	// whether a Tripwire's file still holds what a person was asked about, but for what the fixes since then changed
	const stillTrips = async (t: SteppedTripwire) => {
		const now = await branch();
		const later = fixes.slice(handed.after.get(tripKey(t)) ?? 0);
		if (later.length > 0) return changedByFixesAlone(now, t.file, t.content, later);
		// a file the branch no longer changes stands as its base has it, so it changed too
		return now.changed.some((c) => c.file === t.file && c.content === t.content);
	};
	const keep = async <T>(items: readonly T[], holds: (item: T) => Promise<boolean>) => {
		const kept: T[] = [];
		for (const item of items) if (await holds(item)) kept.push(item);
		return kept;
	};
	return {
		// of a Review's issues that have Choices, those no pick and no change of their file has answered
		async unanswered(pickable: readonly OpenIssue[]): Promise<OpenIssue[]> {
			const picked = await o.picked();
			const unpicked = pickable.filter((i) => !picked.has(i.question ?? ''));
			return keep(unpicked, async (i) => i.path === undefined || !(await changedSince(i.path)));
		},
		// of a Tripwire step's files, those nobody has kept, undone, changed or named
		async uncalledFiles(step: HandBackStep): Promise<string[]> {
			const uncalled = (step.tripwires ?? []).filter(
				(t) => !handed.called.has(t.file) && !o.named(t.file)
			);
			const left = await keep(uncalled, stillTrips);
			return [...new Set(left.map((t) => t.file))];
		}
	};
}

// What each step that waits (`settledSteps`) still asks, as the comment on a refused Go says it.
export async function openStepsOf(
	waiting: readonly HandBackStep[],
	handed: NonNullable<ReturnType<typeof handedSteps>>,
	o: Settling
): Promise<OpenStep[]> {
	const asked = stillAsked(handed, o);
	return Promise.all(
		waiting.map(async (step): Promise<OpenStep> =>
			step.cause === 'tripwire'
				? { cause: 'tripwire', files: await asked.uncalledFiles(step) }
				: {
						cause: 'review',
						questions: (await asked.unanswered(pickableOf(step, handed.open))).length
					}
		)
	);
}

// Which steps of a hand-back still wait on a person, and which a person has done, before the build a Go asks for (docs/adr/0066). Only a step Nightjar can see done waits: a Review's person's issues that have Choices, each done by a pick or by a change of its file, and a Tripwire's files, each done by Keep or Undo, by a change of the file, or by naming it. A change that a Conflict fix made beside the hand-back is not the person's, so it settles neither (docs/adr/1601). Any other step is for the build to tell, so it is in neither list; nor is a Review whose issues with Choices are all done while one with none is left, as Nightjar cannot see that one settled.
export async function settledSteps(
	handed: NonNullable<ReturnType<typeof handedSteps>>,
	o: Settling
): Promise<{ readonly waiting: HandBackStep[]; readonly done: Set<Cause> }> {
	const waiting: HandBackStep[] = [];
	const done = new Set<Cause>();
	const asked = stillAsked(handed, o);
	for (const step of handed.steps) {
		let left: boolean;
		if (step.cause === 'review') {
			const pickable = pickableOf(step, handed.open);
			if (pickable.length === 0) continue;
			left = (await asked.unanswered(pickable)).length > 0;
			if (!left && pickable.length < personsOf(step, handed.open).length) continue;
		} else if (step.cause === 'tripwire') {
			left = (await asked.uncalledFiles(step)).length > 0;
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
