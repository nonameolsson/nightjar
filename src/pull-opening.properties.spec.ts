// The Your move box's limit holds for any number of items, through any later passes.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { holds } from './fakes/property.js';
import { boxAsks, withYourMove, yourMove, type LeftToAPerson } from './pull-opening.js';
import { DEFAULT_SIGNAL_NAMES } from './signals.js';
import type { Tripwire } from './tripwires.js';

const file = fc.integer({ min: 0, max: 30 }).map((n) => `src/f${String(n)}.ts`);
const files = fc.uniqueArray(file, { maxLength: 20 });
const tripwire = (f: string): Tripwire => ({ kind: 'path', file: f, content: 'a', guard: 'repo' });
const o = { feature: '#1', signals: DEFAULT_SIGNAL_NAMES };
const facts = (found: readonly string[]): LeftToAPerson => ({
	...o,
	handBack: 'human',
	tripwires: found.map(tripwire),
	issues: [],
	unfixed: 0,
	unverified: [],
	steps: null,
	red: null,
	onBase: 0,
	waiting: [],
	note: null,
	paused: null
});

describe('the Your move box', () => {
	it('shows five lines at most and counts every other item once, through any passes', async () => {
		await holds(
			fc.property(files, fc.array(files, { maxLength: 4 }), (built, passes) => {
				let body = `Ended.\n\n${yourMove(facts(built)) ?? ''}`;
				const all = new Set(built);
				for (const found of passes) {
					body = withYourMove(body, { kind: 'tripwires', tripwires: found.map(tripwire) }, o);
					for (const f of found) all.add(f);
				}
				const lines = body.match(/^> - \*\*.*/gm) ?? [];
				const counted = Number(/^> - and (\d+) more/m.exec(body)?.[1] ?? 0);
				expect(lines.length).toBe(Math.min(all.size, 5));
				expect(lines.length + counted).toBe(all.size);
				const asks = boxAsks(body);
				for (const f of all) expect(asks(f)).toBe(true);
			})
		);
	});
});
