import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { holds } from './fakes/property.js';
import { renderBlock } from './live-view.js';
import { asideLines, pauseAside } from './pause-account.js';
import type { ClaudeAccount, PauseAccount } from './status-shape.js';

const now = new Date('2026-11-10T09:00:00.000Z');
const later = '2026-11-12T09:00:00.000Z';

const words = (text: string) => text.split(' ').filter((w) => w !== '');

const known: fc.Arbitrary<ClaudeAccount> = fc.record({
	kind: fc.constant('known' as const),
	email: fc.emailAddress(),
	organization: fc.option<string>(fc.string({ unit: 'grapheme', minLength: 1 }))
});
const whose: fc.Arbitrary<PauseAccount> = fc.record({
	account: fc.oneof(known, fc.constant({ kind: 'token' as const })),
	profiles: fc.array(
		fc.record({
			name: fc.stringMatching(/^[a-z][a-z0-9 -]{0,30}$/),
			account: known,
			pausedUntil: fc.constantFrom(null, later)
		}),
		{ maxLength: 4 }
	)
});

describe('the terminal block of a Paused --watch run, at any width that fits its longest word', () => {
	it('holds every word said beside the Pause, in order, with no line wider than the terminal', async () => {
		await holds(
			fc.property(whose, fc.nat({ max: 120 }), (pauseAccount, more) => {
				const said = asideLines(pauseAside(pauseAccount, now)).flatMap(words);
				// two columns for the indent of a command's line
				const width = Math.max(...said.map((w) => Array.from(w).length)) + 2 + more;
				const lines = renderBlock(
					{
						status: {
							at: now.toISOString(),
							pid: 42,
							watching: true,
							spentTodayUsd: 0,
							dailyUsd: 8,
							doing: { kind: 'paused', why: 'x', until: later, limit: 'usage' },
							pauseAccount,
							recent: []
						},
						stopped: false,
						tail: [],
						completed: [],
						featureCostUsd: 0,
						builtToday: 0
					},
					{ repo: 'o/app', width, now, line: null }
				);
				// what is said stands between the header and the next gap
				const from = lines.indexOf('') + 1;
				expect(lines.slice(from, lines.indexOf('', from)).flatMap(words)).toEqual(said);
				for (const l of lines) expect(Array.from(l).length).toBeLessThanOrEqual(width);
			})
		);
	});
});
