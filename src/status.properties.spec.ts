import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as fc from 'fast-check';
import { afterAll, describe, expect, it } from 'vitest';
import { holds } from './fakes/property.js';
import { memorySpend } from './fakes/spend.js';
import type { ClaudeAccount } from './status-shape.js';
import { readStatus, StatusFile } from './status.js';

const dir = mkdtempSync(join(tmpdir(), 'nightjar-status-properties-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const path = join(dir, 'status.json');

const now = new Date('2026-11-30T11:55:00.000Z');
const later = '2026-12-02T09:00:00.000Z';

// what claude can say of an account: any text, and no organization at times
const text = fc.string({ unit: 'binary' });
const word = fc.string({ unit: 'binary', minLength: 1 });
const claude: fc.Arbitrary<ClaudeAccount> = fc.oneof(
	fc.record({
		kind: fc.constant('known' as const),
		email: word,
		organization: fc.option(text)
	}),
	fc.record({ kind: fc.constant('token' as const) }),
	fc.record({ kind: fc.constant('unknown' as const) })
);
const profiles = fc.array(
	fc.record({ name: word, account: claude, pausedUntil: fc.option(text) }),
	{ maxLength: 6 }
);

// a login of a Login pool as the run tells status.json of it, its Pause still ahead or none
const poolLogin = fc.record(
	{
		name: word,
		paths: fc.array(word, { minLength: 1, maxLength: 3 }),
		account: claude,
		signedOut: fc.constant(true),
		fromStart: fc.constant(true),
		pause: fc.option(
			fc.record({
				limit: fc.constantFrom('usage' as const, 'reserve' as const, 'overage' as const),
				window: fc.constantFrom('fiveHour' as const, 'weekly' as const, null),
				until: fc.constant(later)
			})
		)
	},
	{ requiredKeys: ['name', 'paths', 'account'] }
);

describe('status.json, for any Login pool', () => {
	it('reads back each login as written, in the pool’s order', async () => {
		await holds(
			fc.property(fc.array(poolLogin, { maxLength: 5 }), (pool) => {
				const status = new StatusFile({
					path,
					spend: memorySpend(),
					now: () => now,
					pid: 42,
					dailyUsd: 8
				});
				status.poolRead(pool);
				expect(readStatus(path)?.pool).toEqual(pool);
			}),
			1_000
		);
	});
});

describe('status.json, for any Claude account and profiles', () => {
	it('reads back the account, the token’s fingerprint and whose limit the Pause is on as written', async () => {
		await holds(
			fc.property(
				claude,
				fc.option(word),
				claude,
				fc.option(profiles),
				(claudeAccount, fingerprint, account, found) => {
					const status = new StatusFile({
						path,
						spend: memorySpend(),
						now: () => now,
						pid: 42,
						dailyUsd: 8,
						claudeAccount,
						...(fingerprint === null ? {} : { tokenFingerprint: fingerprint })
					});
					const whose = { account, ...(found === null ? {} : { profiles: found }) };
					status.doing({ kind: 'paused', why: 'x', until: later, limit: 'usage' });
					status.pausedOn(whose);
					const read = readStatus(path);
					expect(read?.claudeAccount).toEqual(claudeAccount);
					expect(read?.tokenFingerprint).toBe(fingerprint ?? undefined);
					expect(read?.pauseAccount).toEqual(whose);
				}
			),
			1_000
		);
	});
});
