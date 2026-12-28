import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { holds } from './fakes/property.js';
import { setupChanges } from './measures-changes.js';
import type { Entry, Fingerprint } from './spend.js';

const HOUR = 3_600_000;
// each era of the setup lasts this long, and its Builds begin in the first half of it
const ERA = 100 * HOUR;
const EPOCH = Date.parse('2026-01-01T00:00:00.000Z');

const FIELDS = ['model', 'effort', 'CLAUDE.md', 'Nightjar'] as const;

// when a Session starts after its Build did, which may be long after a later era's Builds began
const session = fc.record({
	after: fc.integer({ min: 0, max: 5 * ERA }),
	took: fc.integer({ min: 0, max: 3 * ERA })
});
const build = fc.record({
	begins: fc.integer({ min: 0, max: ERA / 2 }),
	workflow: fc.constantFrom(null, 'bug', 'design'),
	sessions: fc.array(session, { minLength: 1, maxLength: 4 })
});
const era = fc.record({
	// what differs from the era before it
	changed: fc.constantFrom(...FIELDS),
	builds: fc.array(build, { minLength: 1, maxLength: 3 }),
	// a `nightjar preflight` on a Feature built before: it writes no Build's start of its own
	preflight: fc.option(
		fc.record({ on: fc.nat(), begins: fc.integer({ min: ERA / 2 + 1, max: ERA - 1 }) })
	),
	// lines that can show no change, each under a setup of its own
	noise: fc.array(fc.constantFrom('retro', 'survey', 'explore', 'unknown'), { maxLength: 3 })
});

type Era = typeof era extends fc.Arbitrary<infer T> ? T : never;

function history(eras: readonly Era[]) {
	const entries: Entry[] = [];
	const starts = new Map<string, number>();
	const expected: { at: number; what: string[] }[] = [];
	const setup = { model: 0, effort: 0, 'CLAUDE.md': 0, Nightjar: 0 };
	const built: string[] = [];

	eras.forEach((e, i) => {
		const from = EPOCH + i * ERA;
		if (i > 0) setup[e.changed] += 1;
		const under = (workflow: string | null): Fingerprint => ({
			model: `m${String(setup.model)}`,
			effort: `e${String(setup.effort)}`,
			guidance: { 'CLAUDE.md': `g${String(setup['CLAUDE.md'])}` },
			nightjar: `${String(setup.Nightjar)}.0.0`,
			...(workflow === null ? {} : { workflow: { name: workflow, hash: 'h' } })
		});
		const line = (feature: string, started: number, took: number, over: Partial<Entry>): Entry => ({
			at: new Date(started + took).toISOString(),
			durationMs: took,
			repo: 'o/app',
			feature,
			ticket: '1',
			branch: `factory/${feature}`,
			step: 'build',
			session: `s${String(entries.length)}`,
			costUsd: 1,
			outcome: 'built',
			...over
		});
		let first = Number.POSITIVE_INFINITY;
		// a preflight of this era, before this era's own Builds are ones it can run on
		if (e.preflight !== null && built.length > 0) {
			const feature = built[e.preflight.on % built.length] ?? '';
			const started = from - ERA + e.preflight.begins;
			// only after every Build of the era before began, so it may be the first under this setup
			entries.push(line(feature, started, 0, { step: 'preflight', fingerprint: under(null) }));
			first = started;
		}
		e.builds.forEach((b, j) => {
			const feature = `${String(i)}-${String(j)}`;
			const began = from + b.begins;
			starts.set(feature, began);
			built.push(feature);
			first = Math.min(first, began + Math.min(...b.sessions.map((s) => s.after)));
			// its first Session starts as the Build does, as the one that reads the setup
			for (const s of [{ after: 0, took: 0 }, ...b.sessions])
				entries.push(line(feature, began + s.after, s.took, { fingerprint: under(b.workflow) }));
			first = Math.min(first, began);
		});
		for (const kind of e.noise) {
			const other: Fingerprint = { model: 'noise', effort: 'noise', nightjar: 'noise' };
			entries.push(
				kind === 'unknown'
					? line('noise', from, 0, {})
					: line('noise', from, 0, { step: kind, fingerprint: other })
			);
		}
		if (i > 0) expected.unshift({ at: first, what: [e.changed] });
	});
	return { entries, starts, expected };
}

const ledger = fc
	.array(era, { minLength: 1, maxLength: 5 })
	.map(history)
	.chain((h) =>
		fc
			.shuffledSubarray(h.entries, { minLength: h.entries.length })
			.map((entries) => ({ ...h, entries }))
	);

describe('setupChanges, for any ledger of Builds that run past later changes to the setup', () => {
	it('lists each change once, from the first run under it, in whatever order the lines are', async () => {
		await holds(
			fc.property(ledger, ({ entries, starts, expected }) => {
				const changes = setupChanges(entries, (e, started) => starts.get(e.feature) ?? started);
				expect(changes.map((c) => ({ at: c.at, what: c.what }))).toEqual(expected);
				expect(changes.map((c) => c.id)).toEqual(expected.map((c) => String(c.at)));
			}),
			2_000
		);
	});
});
