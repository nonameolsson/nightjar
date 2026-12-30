import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as fc from 'fast-check';
import { afterAll, describe, expect, it } from 'vitest';
import type { Wait } from '../../../src/check-wait.js';
import { holds } from '../../../src/fakes/property.js';
import { memorySpend } from '../../../src/fakes/spend.js';
import { readStatus as readWhole, StatusFile } from '../../../src/status.js';
import { readStatus } from './read';

const dir = mkdtempSync(join(tmpdir(), 'nightjar-wait-properties-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const path = join(dir, 'status.json');

const START = Date.parse('2026-11-30T11:55:00.000Z');
const STEPS = [
	'build',
	'quick',
	'rerun',
	'fix',
	'proof',
	'review',
	'step',
	'pullChecks',
	'conflicts',
	'feedback',
	'reviewRound',
	'preflight',
	'verify'
] as const;

const feature = fc.constantFrom('1', '2', '__proto__');
const run = fc.constantFrom('check', 'baseRun', 'proofRun', 'verifier');
const wait: fc.Arbitrary<Wait> = fc.oneof(
	fc.record({ run, on: fc.constant('turn' as const), ahead: fc.nat(40) }),
	fc.record({ run, on: fc.constant('worktree' as const) }),
	// only a Base run is waited for as another build's
	fc.constant({ run: 'baseRun', on: 'baseRun' } as const)
);
// what a run tells its status file of its Slots
const told = fc.oneof(
	{ weight: 3, arbitrary: fc.record({ building: feature, step: fc.constantFrom(...STEPS) }) },
	{ weight: 5, arbitrary: fc.record({ waits: feature, on: fc.option(wait) }) },
	{ weight: 1, arbitrary: fc.record({ finished: feature }) },
	{ weight: 2, arbitrary: fc.record({ later: fc.integer({ min: 1, max: 3_600_000 }) }) }
);

// what a Slot should show of its waits
interface Shown {
	wait?: { readonly of: Wait; readonly since: string };
	waitedUntil?: string;
}

describe('the wait of a Slot, as status.json keeps it', () => {
	it('reads back as it was told, in Nightjar and in the status line plugin, with when it began, and leaves when it ended', async () => {
		await holds(
			fc.property(fc.array(told, { maxLength: 25 }), (events) => {
				let now = START;
				const status = new StatusFile({
					path,
					spend: memorySpend(),
					now: () => new Date(now),
					pid: 42,
					dailyUsd: 8
				});
				// written whatever the events, so no file of the input before is read
				status.settingsRead({ dailyUsd: 8, slots: 3 });
				const slots = new Map<string, Shown>();
				for (const e of events) {
					const at = new Date(now).toISOString();
					if ('later' in e) now += e.later;
					else if ('building' in e) {
						status.doing({
							kind: 'building',
							feature: e.building,
							ticket: null,
							step: e.step,
							round: null,
							rounds: null,
							session: null,
							startedAt: at
						});
						// a new step of the same work leaves its wait as it is
						slots.set(e.building, slots.get(e.building) ?? {});
					} else if ('finished' in e) {
						status.finished(e.finished);
						slots.delete(e.finished);
					} else {
						status.waiting(e.waits, e.on);
						const slot = slots.get(e.waits);
						// a Feature with no Slot shows nothing
						if (slot === undefined) continue;
						if (e.on !== null)
							slots.set(e.waits, { wait: { of: e.on, since: slot.wait?.since ?? at } });
						else if (slot.wait !== undefined) slots.set(e.waits, { waitedUntil: at });
					}
				}
				const whole = readWhole(path)?.builds ?? [];
				const plugin = readStatus(readFileSync(path, 'utf8'))?.builds ?? [];
				expect(whole.map((b) => b.feature).sort()).toEqual([...slots.keys()].sort());
				expect(plugin.map((b) => b.feature)).toEqual(whole.map((b) => b.feature));
				for (const build of whole) {
					const want = slots.get(build.feature);
					expect(build.waitedUntil).toBe(want?.waitedUntil);
					expect(build.wait?.since).toBe(want?.wait?.since);
					// the plugin reads what it may show: how many are ahead is in the words
					const { ahead: _ahead, ...shown } = build.wait ?? {};
					expect(plugin.find((b) => b.feature === build.feature)?.wait).toEqual(
						build.wait && shown
					);
					if (want?.wait === undefined) {
						expect(build).not.toHaveProperty('wait');
						continue;
					}
					expect(build.wait).toMatchObject(want.wait.of);
					// the words name how many are ahead, as the views show nothing else of the wait
					const { on, ahead } = want.wait.of;
					if (on === 'turn')
						expect(build.wait?.words).toContain(
							ahead === 0 ? 'next in line' : `${String(ahead)} ahead`
						);
					else expect(build.wait?.words).not.toBe('');
				}
			}),
			1_000
		);
	});
});
