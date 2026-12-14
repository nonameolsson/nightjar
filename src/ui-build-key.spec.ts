import { describe, expect, it } from 'vitest';
import type { BuildState } from './builds.js';
import {
	NO_HISTORY,
	standingOf,
	type History,
	type PullFact,
	type Standing,
	type StandingInput
} from './standing.js';
import { BUILD_KEY_STATES, BUILD_LEADS } from './ui-build-key.js';

const NOW = '2026-11-10T09:00:00.000Z';
const day = (days: number) => new Date(Date.parse(NOW) - days * 86_400_000).toISOString();
const URL = 'https://code.example/pull/9';
const DRAFT = { url: URL, at: day(2) };

// how the Feature's last piece of work ended, as the Logbook marks it, and the Build state that is
const ENDS: readonly [BuildState, History][] = [
	['failed', { last: { kind: 'failed', at: day(1), why: 'red' }, pull: null }],
	['draftOpened', { last: { kind: 'pull', at: day(1), url: URL, created: true }, pull: DRAFT }],
	['handedBack', { last: { kind: 'handed', at: day(1) }, pull: null }],
	['handedBack', { last: { kind: 'handed', at: day(1) }, pull: DRAFT }],
	['stopped', { last: { kind: 'stopped', at: day(1) }, pull: null }],
	['stopped', { last: { kind: 'stopped', at: day(1) }, pull: DRAFT }],
	['paused', { last: { kind: 'paused', at: day(1), why: 'limit' }, pull: null }]
];

const PULLS: readonly (PullFact | undefined)[] = [
	undefined,
	{ state: 'open', url: URL, at: day(2), draft: true },
	{ state: 'open', url: URL, at: day(2), draft: false },
	{ state: 'merged', url: URL, at: day(3) },
	{ state: 'merged', url: URL, at: day(9) },
	{ state: 'closed', url: URL }
];

// Every combination of what the rule reads, each with the Build state the Feature's latest Build then has and the Standing the rule gives; the pairs of them are what the Key may say
function pairsTheRuleGives(): Set<string> {
	const pairs = new Set<string>();
	const add = (build: BuildState, standing: Standing | undefined) => {
		if (standing !== undefined) pairs.add(`${build}>${standing}`);
	};
	for (const pull of PULLS)
		for (const listed of [true, false, undefined] as const)
			for (const signal of [null, 'go', 'waiting'] as const) {
				// a Feature that carries a Signal is on the Tracker's lists
				if (signal !== null && listed !== true) continue;
				for (const pause of [null, { until: null }])
					for (const stranded of [undefined, { startedAt: day(1), reason: 'gone' }]) {
						// a Stranded Feature carries no Signal: its Tracker lists show it taken
						if (stranded !== undefined && signal !== null) continue;
						const base = (history: History, held: string | null): StandingInput => ({
							held,
							signal,
							listed,
							history,
							pause,
							...(pull === undefined ? {} : { pull }),
							now: NOW,
							...(stranded === undefined ? {} : { stranded })
						});
						// a Slot holds it: its latest Build is Building
						add('building', standingOf(base(NO_HISTORY, day(0)))?.standing);
						// the run that took it ended without an outcome: its Build stopped
						if (stranded !== undefined)
							add('stopped', standingOf(base(NO_HISTORY, null))?.standing);
						// the Go and no Build yet begun since: its next Build is Queued
						if (signal === 'go' && pull === undefined)
							add('queued', standingOf(base(NO_HISTORY, null))?.standing);
						for (const [build, history] of ENDS) {
							// a pull request the Logbook opened is one the Code host answers for, or nothing reads
							if (history.pull !== null && pull === undefined && listed === false) continue;
							add(build, standingOf(base(history, null))?.standing);
						}
					}
			}
	return pairs;
}

const pairsTheKeySays = () =>
	new Set(
		BUILD_KEY_STATES.flatMap((build) => BUILD_LEADS[build].map((l) => `${build}>${l.standing}`))
	);

describe('the Key that maps Build states to Standings', () => {
	it('claims no pair of Build state and Standing that standingOf() never gives', () => {
		const given = pairsTheRuleGives();
		expect([...pairsTheKeySays()].filter((p) => !given.has(p))).toEqual([]);
	});

	it('leaves out no pair of Build state and Standing that standingOf() gives', () => {
		const said = pairsTheKeySays();
		expect([...pairsTheRuleGives()].filter((p) => !said.has(p))).toEqual([]);
	});

	it('lists every Build state once, and only those it maps', () => {
		expect([...BUILD_KEY_STATES].sort()).toEqual(Object.keys(BUILD_LEADS).sort());
	});

	it('says each pair once, with a fact', () => {
		for (const [build, leads] of Object.entries(BUILD_LEADS)) {
			expect(new Set(leads.map((l) => l.standing)).size, build).toBe(leads.length);
			for (const l of leads) expect(l.when, build).not.toBe('');
		}
	});
});
