import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Build } from './builds.js';
import type { PullState } from './code-host.js';
import { holds } from './fakes/property.js';
import type { LogbookEntry } from './logbook.js';
import { CHANGES_LISTED, changeMeasures } from './measures-window.js';
import type { Entry } from './spend.js';

const NOW = new Date('2026-11-26T12:00:00.000Z');
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

// a Build of its own Feature: how long ago it began, the model it ran on, and each Session it paid for
const built = fc.record({
	ago: fc.integer({ min: 0, max: 200 * DAY }),
	model: fc.constantFrom('opus', 'sonnet', 'haiku'),
	sessions: fc.array(
		fc.record({
			after: fc.integer({ min: 0, max: 5 * DAY }),
			usd: fc.integer({ min: 0, max: 50 })
		}),
		{ minLength: 1, maxLength: 4 }
	),
	drafted: fc.boolean()
});

type Built = typeof built extends fc.Arbitrary<infer T> ? T : never;

function history(all: readonly Built[]) {
	const entries: Entry[] = [];
	const logbooks = new Map<string, LogbookEntry[]>();
	const builds: Build[] = [];
	const pullStates = new Map<string, PullState>();
	const known: { began: number; usd: number; drafted: boolean }[] = [];
	all.forEach((b, i) => {
		const feature = String(i);
		const began = NOW.getTime() - b.ago;
		const at = (t: number) => new Date(Math.min(t, NOW.getTime())).toISOString();
		const url = `https://code.example/pull/${feature}`;
		const book: LogbookEntry[] = [
			{ at: at(began), feature, kind: 'buildStarted', by: 'go', branch: 'b', workflow: null }
		];
		for (const [j, s] of b.sessions.entries())
			entries.push({
				at: at(began + s.after),
				durationMs: Math.min(s.after, NOW.getTime() - began),
				repo: 'o/app',
				feature,
				ticket: '1',
				branch: 'b',
				step: 'build',
				session: `s-${feature}-${String(j)}`,
				costUsd: s.usd,
				outcome: 'built',
				fingerprint: { model: b.model, effort: 'high', nightjar: '1.0.0' }
			});
		if (b.drafted) {
			book.push({ at: at(began + HOUR), feature, kind: 'pullOpened', url, created: true });
			pullStates.set(url, { merged: false, commits: [] });
		}
		logbooks.set(feature, book);
		builds.push({
			feature,
			title: null,
			kind: 'build',
			state: b.drafted ? 'draftOpened' : 'failed',
			nth: 1,
			startedAt: at(began),
			durationMs: HOUR,
			costUsd: 0,
			base: null,
			branch: null,
			lastStep: null,
			reason: null,
			pullUrl: null,
			lastActivityAt: null,
			sessionUsd: null,
			capUsd: null
		});
		known.push({ began, usd: b.sessions.reduce((sum, s) => sum + s.usd, 0), drafted: b.drafted });
	});
	return { known, input: { entries, logbooks, builds, pullStates, now: NOW } };
}

describe('changeMeasures, for any Builds under any models', () => {
	it('counts each Build whole, on the side of a change where it began, over equal spans', async () => {
		await holds(
			fc.property(fc.array(built, { maxLength: 30, size: 'max' }).map(history), (h) => {
				const changes = changeMeasures(h.input);
				expect(changes.length).toBeLessThanOrEqual(CHANGES_LISTED);
				const ats = changes.map((c) => c.change.at);
				expect(ats).toEqual([...new Set(ats)].sort((a, b) => b - a));
				for (const c of changes) {
					const { at } = c.change;
					expect(c.change.id).toMatch(/^\d+$/);
					expect(at).toBeGreaterThan(NOW.getTime() - 90 * DAY);
					expect(c.spanMs).toBeLessThanOrEqual(c.ageMs + 1);
					const sides = [
						{ head: c.now, from: at, until: at + c.spanMs },
						{ head: c.before, from: at - c.spanMs, until: at }
					];
					for (const { head, from, until } of sides) {
						const own = h.known.filter((b) => b.began >= from && b.began < until);
						expect(head?.spentUsd).toBe(own.reduce((sum, b) => sum + b.usd, 0));
						expect(head?.pulls).toBe(own.filter((b) => b.drafted).length);
					}
				}
			}),
			1_000
		);
	});
});
