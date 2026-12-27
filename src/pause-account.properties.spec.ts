import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseArgs } from './args.js';
import { holds } from './fakes/property.js';
import { shellWords } from './fakes/shell.js';
import { pauseAside, type HowToStart } from './pause-account.js';
import type { ClaudeAccount } from './status-shape.js';

const now = new Date('2026-11-10T09:00:00.000Z');

// a few emails and organizations, so accounts often differ in one of the two, or only in an email's case
const known = fc.record({
	kind: fc.constant('known' as const),
	email: fc.oneof(fc.constantFrom('ann@x.io', 'ANN@x.io', 'bo@x.io'), fc.emailAddress()),
	organization: fc.oneof(fc.constantFrom(null, 'Acme', 'Globex'), fc.string({ minLength: 1 }))
});
const account: fc.Arbitrary<ClaudeAccount> = fc.oneof(
	known,
	fc.constant({ kind: 'token' as const }),
	fc.constant({ kind: 'unknown' as const })
);
// what `--profile` takes for a profile on the machine: a folder's name after `.claude-`, or `default`. None starts with `--`, which the CLI reads as a flag (src/profiles.spec.ts).
const name = fc.oneof(
	fc.constantFrom('default', '~/.claude-default', 'work', 'a b', "a'b", '$(id)', '-x', '~'),
	fc
		.string({ unit: 'grapheme', minLength: 1 })
		.filter((n) => !n.includes('/') && !n.startsWith('--'))
);
// none, one that has ended or is just ending, or one still ahead
const pausedUntil = fc.oneof(
	fc.constant(null),
	fc
		.integer({ min: -100_000, max: 100_000 })
		.map((m) => new Date(now.getTime() + m * 60_000).toISOString()),
	fc.constant(now.toISOString())
);
const profiles = fc.uniqueArray(fc.record({ name, account: known, pausedUntil }), {
	selector: (p) => p.name,
	maxLength: 6
});
const how: fc.Arbitrary<HowToStart> = fc.constantFrom(
	{ command: 'nightjar --watch', stopFirst: true },
	{ command: 'nightjar --once', stopFirst: false },
	{ command: 'nightjar 42', stopFirst: false }
);

// the profile the CLI takes from the command as a shell reads it
const profileOf = (command: string) => {
	const [program, ...argv] = shellWords(command);
	expect(program).toBe('nightjar');
	const args = parseArgs(argv);
	if (typeof args === 'string') throw new Error(`${command}: ${args}`);
	return args.profile;
};

describe('what is said beside a Pause, for any profiles found', () => {
	it('gives one command for each, which the CLI reads as that profile, those that can go on now first', async () => {
		await holds(
			fc.property(account, profiles, how, (paused, found, start) => {
				fc.pre(found.length > 0);
				const { commands } = pauseAside({ account: paused, profiles: found }, now, start, 'UTC');
				const waits = (p: (typeof found)[number]) =>
					p.pausedUntil !== null && Date.parse(p.pausedUntil) > now.getTime();
				const given = commands.map((c) => {
					const at = found.findIndex((p) => p.name === profileOf(c.command));
					return { at, paused: c.note.includes('its own Pause ends') };
				});
				// each profile once, and no other
				expect(new Set(given.map((g) => g.at))).toEqual(new Set(found.keys()));
				expect(given).toHaveLength(found.length);
				// a command says a Pause of its own just where its profile has one ahead
				found.forEach((p, at) => {
					expect(given.find((g) => g.at === at)?.paused).toBe(waits(p));
				});
				given.slice(1).forEach((next, i) => {
					const last = given[i];
					// no Paused one before a free one, and each group in the order found
					if (last?.paused === next.paused) expect(next.at).toBeGreaterThan(last.at);
					else expect(next.paused).toBe(true);
				});
			})
		);
	});

	it('never words two different accounts alike', async () => {
		await holds(
			fc.property(account, fc.array(known, { minLength: 2, maxLength: 5 }), (paused, offered) => {
				const found = offered.map((a, i) => ({
					name: `p${String(i)}`,
					account: a,
					pausedUntil: null
				}));
				const { commands } = pauseAside({ account: paused, profiles: found }, now);
				offered.forEach((a, i) => {
					offered.forEach((b, j) => {
						const differ =
							a.email.toLowerCase() !== b.email.toLowerCase() || a.organization !== b.organization;
						if (differ) expect(commands[i]?.note).not.toBe(commands[j]?.note);
					});
				});
			})
		);
	});
});
