// A merged pull request ends its Feature's wait (docs/adr/0048), over the in-memory Tracker and Code host.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { featureMarker } from './build.js';
import type { CodeHost, Pull } from './code-host.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { memoryLogbook } from './fakes/logbook.js';
import { FakeTracker } from './fakes/tracker.js';
import { noteFor } from './logbook.js';
import {
	fileLookedAt,
	lookForMerges,
	MERGE_OVERLAP_MS,
	mergesMemory,
	mergesPass,
	mergesPath,
	type LookedAt,
	type MergesDeps,
	type MergesPass
} from './merges.js';
import { mergedStep, nextStepText } from './next-step.js';
import { RateLimit } from './rate-limit.js';
import { DEFAULT_SIGNAL_NAMES, type Signal } from './signals.js';
import { MERGED_DAYS } from './standing.js';
import { headline, mergedSentence, readStatusNote, statusNoteText } from './status-note.js';
import type { Tracker } from './tracker.js';

const NOW = new Date('2026-11-02T09:00:00.000Z');
const BOT = 'nightjar-ann[bot]';
const MERGED_AT = '2026-11-01T17:31:00.000Z';
const TICKETS = [
	{ id: '8', title: 'Parse the config', state: 'built' as const },
	{ id: '9', title: 'Wire it in', state: 'built' as const }
];

// The note the run before the merge left: Waiting on you, written before the merge, with its Tickets and an earlier run.
const waitingNote = (at = '2026-11-01T13:57:00.000Z') =>
	statusNoteText({
		state: 'waiting',
		sentence: 'Its Review still asks for changes after 2 Review rounds.',
		cause: 'review',
		tickets: TICKETS,
		pull: { url: 'https://code.example/pull/100' },
		next: ['Fix the issues.'],
		earlier: [{ at: '2026-10-30', state: 'paused', sentence: 'The daily limit was reached.' }],
		logbook: { feature: '7', session: 's-1' },
		at
	});

// `target` with the members `over` names answered by `over` instead.
function overriding<T extends object>(target: T, over: object): T {
	return new Proxy(target, {
		get: (t, key, receiver): unknown =>
			key in over ? Reflect.get(over, key) : Reflect.get(t, key, receiver)
	});
}

// `app`: Nightjar acts through a Nightjar App's bot for ann, who wrote the note before the App (docs/adr/0050)
function world(o: { readonly signals?: readonly Signal[]; readonly app?: true } = {}) {
	const tracker =
		o.app === true
			? new FakeTracker(BOT, () => NOW).actFor('ann')
			: new FakeTracker('ann', () => NOW);
	tracker.add({
		id: '7',
		title: 'Keep the draft true',
		assignees: ['ann'],
		signals: o.signals ?? ['human', 'working', 'go'],
		children: ['8', '9']
	});
	tracker.add({ id: '8', title: 'Parse the config' });
	tracker.add({ id: '9', title: 'Wire it in' });
	tracker.say('7', { author: 'ann', body: waitingNote(), trusted: true });
	const host = new FakeCodeHost();
	const lines: string[] = [];
	const deps: MergesDeps = { tracker, person: 'ann', now: () => NOW, say: (l) => lines.push(l) };
	const pass = mergesPass(host);
	if (pass === null) throw new Error('the fake Code host lists its merges');
	return { tracker, host, lines, deps, pass };
}

async function draftOf(
	host: FakeCodeHost,
	o: { readonly feature?: string; readonly head?: string } = {}
): Promise<Pull> {
	const feature = o.feature ?? '7';
	return host.createDraft({
		title: 'Keep the draft true',
		head: o.head ?? `factory/${feature}-keep-the-draft-true`,
		base: 'main',
		body: `What was built.\n\n${o.feature === '' ? '' : featureMarker(feature)}`
	});
}

describe('lookForMerges', () => {
	it('makes a Feature whose pull request merged say Merged, linking the pull request, keeping its Tickets and Earlier runs, and takes the waiting Signals off', async () => {
		const w = world({ signals: ['needsInfo', 'human', 'working', 'go'] });
		const pull = await draftOf(w.host);
		w.host.merge(pull, MERGED_AT);
		await lookForMerges(w.deps, w.pass, mergesMemory());
		expect(w.tracker.signalsOf('7')).toEqual([]);
		const note = w.tracker.note('7') ?? '';
		const read = readStatusNote(note, NOW.toISOString());
		expect(read.current).toEqual({
			at: NOW.toISOString(),
			state: 'merged',
			sentence: mergedSentence(MERGED_AT)
		});
		expect(note).toContain(headline('merged', mergedSentence(MERGED_AT)));
		expect(note).toContain('2026-11-01');
		expect(note).toContain(`**Pull request**: ${pull.url}`);
		expect(note).toContain('- #8 Parse the config: built\n- #9 Wire it in: built');
		expect(note).toContain(nextStepText(mergedStep()));
		// the run before it moves under Earlier runs, as any new state's does
		expect(read.earlier).toEqual([
			{ at: '2026-10-30', state: 'paused', sentence: 'The daily limit was reached.' },
			{
				at: '2026-11-01',
				state: 'waiting',
				sentence: 'Its Review still asks for changes after 2 Review rounds.'
			}
		]);
		// edited in place, which notifies no one
		expect(w.tracker.said('7')).toEqual([]);
		expect(w.lines).toEqual([
			`#7: ${pull.url} was merged: its Status note says Merged, and needs-info, ready-for-human, agent-working, factory-go came off`
		]);
	});

	it('takes the Signals off by the names factory.json sets, and never adds one, reopens or closes the Feature', async () => {
		const w = world({ signals: ['needsInfo', 'ready'] });
		w.tracker.close('7');
		const names = { ...DEFAULT_SIGNAL_NAMES, needsInfo: 'question' };
		w.host.merge(await draftOf(w.host), MERGED_AT);
		await lookForMerges({ ...w.deps, signals: names }, w.pass, mergesMemory());
		// ready is a Ticket's, so a stray one on the Feature stays as it is
		expect(w.tracker.signalsOf('7')).toEqual(['ready']);
		expect(w.tracker.items.get('7')?.open).toBe(false);
		expect(w.lines[0]).toMatch(/and question came off$/);
	});

	it('writes and removes nothing more for the same merge, on the next look of the run or in the next run', async () => {
		const w = world();
		const looked: string[] = [];
		const kept: LookedAt = { read: () => looked.at(-1) ?? null, write: (at) => looked.push(at) };
		const pass: MergesPass = { ...w.pass, lookedAt: kept };
		w.host.merge(await draftOf(w.host), MERGED_AT);
		const memory = mergesMemory();
		await lookForMerges(w.deps, pass, memory);
		const note = w.tracker.note('7');
		// a person puts a Signal back after the merge: that is theirs, and the merge said its word
		await w.tracker.addSignal('7', 'human');
		await lookForMerges(w.deps, pass, memory);
		await lookForMerges(w.deps, { ...w.pass }, mergesMemory());
		expect(w.tracker.note('7')).toBe(note);
		expect(w.tracker.signalsOf('7')).toEqual(['human']);
		expect(w.lines).toHaveLength(1);
	});

	it('reads from MERGED_DAYS back on a run’s first look, then from when the look before it began, each less MERGE_OVERLAP_MS, and keeps that time for the next run', async () => {
		const w = world();
		const looked: string[] = [];
		const kept: LookedAt = { read: () => looked.at(-1) ?? null, write: (at) => looked.push(at) };
		const pass: MergesPass = { ...w.pass, lookedAt: kept };
		const day = 24 * 60 * 60_000;
		await lookForMerges(w.deps, pass, mergesMemory());
		await lookForMerges(w.deps, pass, mergesMemory());
		expect(w.host.mergedReads).toEqual([
			new Date(NOW.getTime() - MERGED_DAYS * day - MERGE_OVERLAP_MS).toISOString(),
			new Date(NOW.getTime() - MERGE_OVERLAP_MS).toISOString()
		]);
		expect(looked).toEqual([NOW.toISOString(), NOW.toISOString()]);
	});

	it('changes nothing for a pull request without the nightjar-feature marker', async () => {
		const w = world();
		w.host.merge(await draftOf(w.host, { feature: '' }), MERGED_AT);
		await lookForMerges(w.deps, w.pass, mergesMemory());
		expect(w.tracker.signalsOf('7')).toEqual(['human', 'working', 'go']);
		expect(w.tracker.note('7')).toBe(waitingNote());
	});

	it('changes nothing for a pull request closed without merging, nor for a Feature closed by hand', async () => {
		const w = world();
		w.host.close(await draftOf(w.host));
		w.tracker.close('7');
		await lookForMerges(w.deps, w.pass, mergesMemory());
		expect(w.tracker.signalsOf('7')).toEqual(['human', 'working', 'go']);
		expect(w.tracker.note('7')).toBe(waitingNote());
		expect(w.lines).toEqual([]);
	});

	it('changes only the Feature the marker names, and leaves one assigned to another person to their own run', async () => {
		const w = world();
		w.tracker.add({ id: '20', title: 'Theirs', assignees: ['bob'], signals: ['human'] });
		w.host.merge(await draftOf(w.host, { feature: '20' }), MERGED_AT);
		await lookForMerges(w.deps, w.pass, mergesMemory());
		expect(w.tracker.signalsOf('20')).toEqual(['human']);
		expect(w.tracker.note('20')).toBeUndefined();
		expect(w.tracker.signalsOf('7')).toEqual(['human', 'working', 'go']);
	});

	it('leaves a Feature whose note a run wrote after the merge: that run has the last word', async () => {
		const w = world();
		w.host.merge(await draftOf(w.host), '2026-11-01T12:00:00.000Z');
		await lookForMerges(w.deps, w.pass, mergesMemory());
		expect(w.tracker.note('7')).toBe(waitingNote());
		expect(w.tracker.signalsOf('7')).toEqual(['human', 'working', 'go']);
	});

	it("reads the owner's note from before a Nightjar App as the Feature's: one a run wrote after the merge is left, and one before it is carried into the App's Merged note", async () => {
		const after = world({ app: true });
		after.host.merge(await draftOf(after.host), '2026-11-01T12:00:00.000Z');
		await lookForMerges(after.deps, after.pass, mergesMemory());
		expect(after.tracker.items.get('7')?.comments.map((c) => c.author)).toEqual(['ann']);

		const before = world({ app: true });
		before.host.merge(await draftOf(before.host), MERGED_AT);
		await lookForMerges(before.deps, before.pass, mergesMemory());
		const comments = before.tracker.items.get('7')?.comments ?? [];
		expect(comments.map((c) => c.author)).toEqual(['ann', BOT]);
		expect(comments[0]?.body).toBe(waitingNote());
		const read = readStatusNote(before.tracker.note('7') ?? '', NOW.toISOString());
		expect(read.current?.state).toBe('merged');
		expect(read.earlier.map((r) => r.state)).toEqual(['paused', 'waiting']);
	});

	it('holds a Feature in a Slot for a later look, and keeps no time until it is settled', async () => {
		const w = world();
		const looked: string[] = [];
		const kept: LookedAt = { read: () => looked.at(-1) ?? null, write: (at) => looked.push(at) };
		const pass: MergesPass = { ...w.pass, lookedAt: kept };
		w.host.merge(await draftOf(w.host), MERGED_AT);
		const memory = mergesMemory();
		await lookForMerges(w.deps, pass, memory, new Set(['7']));
		expect(w.tracker.note('7')).toBe(waitingNote());
		expect(looked).toEqual([]);
		await lookForMerges(w.deps, pass, memory);
		expect(w.tracker.signalsOf('7')).toEqual([]);
		expect(looked).toEqual([NOW.toISOString()]);
	});

	it('makes a held Feature Merged even when its Slot wrote a note after the merge', async () => {
		const w = world();
		w.host.merge(await draftOf(w.host), MERGED_AT);
		const memory = mergesMemory();
		await lookForMerges(w.deps, w.pass, memory, new Set(['7']));
		// the Slot's run ends after the merge and writes its own note
		w.tracker.say('7', {
			author: 'ann',
			body: waitingNote('2026-11-01T18:00:00.000Z'),
			trusted: true
		});
		await lookForMerges(w.deps, w.pass, memory);
		expect(w.tracker.signalsOf('7')).toEqual([]);
		const read = readStatusNote(w.tracker.note('7') ?? '', NOW.toISOString());
		expect(read.current?.state).toBe('merged');
	});

	it('takes the Signals off on a Tracker that keeps no Status note, with no fault', async () => {
		const w = world();
		const tracker: Tracker = overriding(w.tracker, { statusNote: undefined });
		w.host.merge(await draftOf(w.host), MERGED_AT);
		await lookForMerges({ ...w.deps, tracker }, w.pass, mergesMemory());
		expect(w.tracker.signalsOf('7')).toEqual([]);
		expect(w.tracker.note('7')).toBe(waitingNote());
		expect(w.lines).toEqual([
			`#7: https://code.example/pull/100 was merged: ready-for-human, agent-working, factory-go came off`
		]);
	});

	it('writes each Signal it takes off to a Logbook the Feature already has, and starts none for a Feature this machine never built', async () => {
		const w = world();
		const logbook = memoryLogbook();
		w.host.merge(await draftOf(w.host), MERGED_AT);
		await lookForMerges({ ...w.deps, logbook }, w.pass, mergesMemory());
		expect(logbook.read('7')).toBeNull();
		const again = world();
		const kept = memoryLogbook();
		noteFor(kept, '7', () => NOW)({ kind: 'skipped', why: 'another repo' });
		again.host.merge(await draftOf(again.host), MERGED_AT);
		await lookForMerges({ ...again.deps, logbook: kept }, again.pass, mergesMemory());
		expect(kept.read('7')?.filter((e) => e.kind === 'signal')).toMatchObject([
			{ signal: 'human', on: false },
			{ signal: 'working', on: false },
			{ signal: 'go', on: false }
		]);
	});

	it('throws a Rate limit, for the run to pause on, and settles the merge on the look after it', async () => {
		const w = world();
		w.host.merge(await draftOf(w.host), MERGED_AT);
		const memory = mergesMemory();
		const limited: MergesPass = {
			merged: () => Promise.reject(new RateLimit('GitHub’s rate limit'))
		};
		await expect(lookForMerges(w.deps, limited, memory)).rejects.toBeInstanceOf(RateLimit);
		const refusing = overriding(w.tracker, {
			removeSignal: () => Promise.reject(new RateLimit('GitHub’s rate limit'))
		});
		await expect(
			lookForMerges({ ...w.deps, tracker: refusing }, w.pass, memory)
		).rejects.toBeInstanceOf(RateLimit);
		await lookForMerges(w.deps, w.pass, memory);
		expect(w.tracker.signalsOf('7')).toEqual([]);
	});

	it('says a fault once and tries the pull request again on the next look', async () => {
		const w = world();
		w.host.merge(await draftOf(w.host), MERGED_AT);
		const memory = mergesMemory();
		const refusing = overriding(w.tracker, {
			removeSignal: () => Promise.reject(new Error('HTTP 502'))
		});
		await lookForMerges({ ...w.deps, tracker: refusing }, w.pass, memory);
		await lookForMerges({ ...w.deps, tracker: refusing }, w.pass, memory);
		expect(w.lines).toEqual(['#7: could not mark https://code.example/pull/100 merged: HTTP 502']);
		await lookForMerges(w.deps, w.pass, memory);
		expect(w.tracker.signalsOf('7')).toEqual([]);
	});
});

describe('mergesPass', () => {
	it('is null for a Code host that cannot list its merged pull requests', () => {
		const host: CodeHost = overriding(new FakeCodeHost(), { mergedNightjarPulls: undefined });
		expect(mergesPass(host)).toBeNull();
		expect(mergesPass(new FakeCodeHost())).not.toBeNull();
	});
});

describe('fileLookedAt', () => {
	let root: string | null = null;
	afterEach(() => {
		if (root !== null) rmSync(root, { recursive: true, force: true });
		root = null;
	});

	it('keeps when the run last looked in .factory/merges.json, and reads nothing from a file it cannot read', () => {
		root = mkdtempSync(join(tmpdir(), 'nightjar-merges-'));
		const kept = fileLookedAt(root);
		expect(kept.read()).toBeNull();
		kept.write(NOW.toISOString());
		expect(fileLookedAt(root).read()).toBe(NOW.toISOString());
		writeFileSync(mergesPath(root), '{"lookedAt":"not a time"}');
		expect(kept.read()).toBeNull();
		writeFileSync(mergesPath(root), 'not json');
		expect(kept.read()).toBeNull();
	});
});
