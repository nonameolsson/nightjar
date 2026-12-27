import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as fc from 'fast-check';
import { afterAll, describe, expect, it } from 'vitest';
import { holds } from './fakes/property.js';
import {
	fileLoginPauses,
	readLoginPause,
	type LoginPause,
	type PauseOwner
} from './login-pause.js';

const dir = mkdtempSync(join(tmpdir(), 'nightjar-login-pause-properties-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const path = join(dir, 'nightjar-pause.json');

const start = Date.parse('2026-11-30T11:55:00.000Z');
const at = (minutes: number) => new Date(start + minutes * 60_000);

// whom a run can bill, and which account or token it is: two spellings of one account share theirs
const account = (email: string, organization: string | null): PauseOwner => ({
	kind: 'account',
	email,
	organization
});
const token = (fingerprint: string): PauseOwner => ({ kind: 'token', fingerprint });
const RUNS = [
	{ is: null, owner: null },
	{ is: 'ann', owner: account('ann@x.io', 'Acme') },
	{ is: 'ann', owner: account('ANN@X.io', 'Acme') },
	{ is: 'ann-other-organization', owner: account('ann@x.io', 'Globex') },
	{ is: 'ann-no-organization', owner: account('ann@x.io', null) },
	{ is: 'bo', owner: account('bo@x.io', 'Acme') },
	{ is: 'token-1', owner: token('aaaaaaaaaaaa') },
	{ is: 'token-2', owner: token('bbbbbbbbbbbb') }
] as const;

// the table of docs/adr/0074: whether a Pause `by` stored holds a run on `run`
const tableHolds = (by: PauseOwner | undefined, run: (typeof RUNS)[number], limit: string) => {
	if (by === undefined || run.owner === null) return true;
	const stored = RUNS.find((r) => JSON.stringify(r.owner) === JSON.stringify(by));
	if (stored?.is === run.is) return true;
	const accounts = by.kind === 'account' && run.owner.kind === 'account';
	return !accounts && limit === 'reserve';
};

const limit = fc.constantFrom('usage', 'reserve', 'overage');
const who = fc.constantFrom(...RUNS);
const step = fc.record({
	run: who,
	// how long after the step before it comes, so a stored Pause also gets to pass
	after: fc.integer({ min: 0, max: 200 }),
	op: fc.oneof(
		fc.record({
			kind: fc.constant('write' as const),
			limit,
			// few values, so two Pauses often end together
			lasts: fc.constantFrom(1, 60, 300, 10_000),
			window: fc.constantFrom('fiveHour' as const, 'weekly' as const, null),
			fill: fc.option(fc.integer({ min: 0, max: 100 })),
			overageUsedUp: fc.boolean()
		}),
		fc.record({ kind: fc.constant('forget' as const) }),
		fc.record({
			kind: fc.constant('lift' as const),
			limit: fc.constantFrom('reserve' as const, 'overage' as const)
		})
	)
});

const bytes = () => (existsSync(path) ? readFileSync(path, 'utf8') : null);

describe('a login’s Pause file, for any order of runs that store, lift and forget', () => {
	it('keeps a Pause from a run it does not hold, and has a run read one at least as long as it stored', async () => {
		await holds(
			fc.property(fc.array(step, { maxLength: 12 }), (steps) => {
				rmSync(path, { force: true });
				let minutes = 0;
				for (const { run, after, op } of steps) {
					minutes += after;
					const now = at(minutes);
					const store = fileLoginPauses(path, run.owner);
					const before = bytes();
					// the file's Pause while still ahead, and at any time
					const ahead = readLoginPause(path, now);
					const stored = readLoginPause(path, at(0));
					const mine = stored === null || tableHolds(stored.owner, run, stored.limit);
					if (op.kind === 'write') {
						const until = at(minutes + op.lasts).toISOString();
						store.write(
							{
								limit: op.limit,
								window: op.window,
								fill: op.fill,
								...(op.overageUsedUp ? { overageUsedUp: true } : {}),
								reset: until,
								until,
								at: now.toISOString()
							},
							now
						);
						const read = store.read(now);
						if (read === null) throw new Error('a run reads no Pause after storing one');
						expect(Date.parse(read.until)).toBeGreaterThanOrEqual(Date.parse(until));
						if (ahead !== null && mine)
							expect(Date.parse(read.until)).toBeGreaterThanOrEqual(Date.parse(ahead.until));
						if (bytes() !== before) expect(read.owner).toEqual(run.owner ?? undefined);
					} else if (op.kind === 'forget') {
						store.forget(now);
						if (ahead !== null || !mine) expect(bytes()).toBe(before);
						else expect(bytes()).toBeNull();
					} else {
						store.lift(now, op.limit);
						if (ahead !== null && mine && ahead.limit === op.limit) expect(bytes()).toBeNull();
						else expect(bytes()).toBe(before);
					}
				}
			}),
			1_000
		);
	});
});

const word = fc.string({ unit: 'binary', minLength: 1 });
const owner = fc.oneof(
	fc.record({
		kind: fc.constant('account' as const),
		email: word,
		organization: fc.option(fc.string({ unit: 'binary' }))
	}),
	fc.record({ kind: fc.constant('token' as const), fingerprint: word })
);
const time = fc
	.date({ min: at(1), max: new Date('2100-01-01'), noInvalidDate: true })
	.map((d) => d.toISOString());
const pause: fc.Arbitrary<LoginPause> = fc
	.tuple(
		fc.record({
			limit: fc.constantFrom('usage' as const, 'reserve' as const, 'overage' as const),
			window: fc.constantFrom('fiveHour' as const, 'weekly' as const, null),
			fill: fc.option(fc.double({ noNaN: true, noDefaultInfinity: true, min: 0, max: 100 })),
			reset: fc.option(time),
			until: time,
			at: time
		}),
		fc.record(
			{ reserve: fc.integer({ min: 0, max: 99 }), overageUsedUp: fc.constant(true) },
			{ requiredKeys: [] }
		)
	)
	.map(([always, sometimes]) => ({ ...always, ...sometimes }));

describe('a login’s stored Pause', () => {
	it('reads back as written, with the account or token of the run that stored it', async () => {
		await holds(
			fc.property(pause, fc.option(owner), (written, run) => {
				rmSync(path, { force: true });
				fileLoginPauses(path, run).write(written, at(0));
				expect(readLoginPause(path, at(0))).toEqual(
					run === null ? { ...written } : { ...written, owner: run }
				);
			}),
			1_000
		);
	});

	it('reads anything a file holds as no Pause or a Pause that names somebody or nobody', async () => {
		// a Pause's own keys, each with anything in it, so the reading gets past its first tests
		const mostly = <T>(value: fc.Arbitrary<T>) =>
			fc.oneof({ weight: 9, arbitrary: value }, { weight: 1, arbitrary: fc.jsonValue() });
		const named = fc.oneof(fc.constant(''), fc.string(), fc.jsonValue());
		const anything = fc.record(
			{
				limit: mostly(fc.constant('usage')),
				until: mostly(time),
				owner: mostly(
					fc.record(
						{
							kind: mostly(fc.constantFrom('account', 'token')),
							email: named,
							organization: fc.jsonValue(),
							fingerprint: named
						},
						{ requiredKeys: ['kind'] }
					)
				),
				reset: fc.jsonValue(),
				at: fc.jsonValue()
			},
			{ requiredKeys: ['limit', 'until', 'owner'] }
		);
		await holds(
			fc.property(
				fc.oneof(
					fc.string(),
					fc.json(),
					anything.map((v) => JSON.stringify(v))
				),
				(text) => {
					writeFileSync(path, text);
					const read = readLoginPause(path, at(0));
					const by = read?.owner;
					if (by === undefined) return;
					const named = by.kind === 'account' ? by.email : by.fingerprint;
					expect(typeof named === 'string' && named !== '').toBe(true);
					if (by.kind === 'account')
						expect(by.organization === null || typeof by.organization === 'string').toBe(true);
				}
			),
			1_000
		);
	});
});
