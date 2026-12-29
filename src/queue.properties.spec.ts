import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { featureMarker, markConflictsHandedOver } from './build.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { holds } from './fakes/property.js';
import { FakeTestMerges } from './fakes/test-merges.js';
import { FakeTracker } from './fakes/tracker.js';
import { conflictsPass, dryRun } from './queue.js';

// yes once in `of` times, so that most pull requests are ones the pass may take
const seldom = (of: number) => fc.nat(of - 1).map((n) => n === of - 1);

// a pull request of Nightjar's, its Feature, and what the Code host and git say of it
const pull = fc.record({
	conflict: fc.constantFrom(
		'yes' as const,
		'yes' as const,
		'yes' as const,
		'no' as const,
		'unknown' as const
	),
	published: seldom(5),
	engaged: seldom(6),
	handedOver: seldom(6),
	signal: fc.oneof(
		{ weight: 8, arbitrary: fc.constant(undefined) },
		{
			weight: 2,
			arbitrary: fc.constantFrom(
				'ready' as const,
				'go' as const,
				'working' as const,
				'needsInfo' as const,
				'human' as const
			)
		}
	),
	mine: seldom(8).map((n) => !n),
	closed: seldom(8),
	gitConflicts: fc.boolean()
});

const repo = fc.record({
	pulls: fc.array(pull, { maxLength: 6, size: 'max' }),
	clashes: fc.uniqueArray(fc.tuple(fc.nat(5), fc.nat(5)), {
		maxLength: 8,
		selector: ([a, b]) => `${String(a)}-${String(b)}`
	}),
	gitFails: fc.boolean()
});

describe("whose turn a Conflict fix is, over every mix of a repo's pull requests", () => {
	it('is one draft the pass may take, and none while a pull request in line is clean', async () => {
		await holds(
			fc.property(repo, async ({ pulls, clashes, gitFails }) => {
				const tracker = new FakeTracker('ann');
				const host = new FakeCodeHost();
				const merges = new FakeTestMerges();
				if (gitFails) merges.fault = 'git is not on the PATH.';
				const made = [];
				for (const [i, p] of pulls.entries()) {
					const feature = String(100 + i);
					tracker.add({
						id: feature,
						title: `Done ${feature}`,
						assignees: [p.mine ? 'ann' : 'bob'],
						...(p.signal === undefined ? {} : { signals: [p.signal] })
					});
					if (p.closed) tracker.close(feature);
					const branch = `factory/${feature}-done`;
					await host.push(`/work/${feature}`, branch);
					const marked = `Built.\n\n${featureMarker(feature)}`;
					const opened = await host.createDraft({
						title: 'Done',
						head: branch,
						base: 'main',
						body: p.handedOver ? markConflictsHandedOver(marked) : marked
					});
					host.setConflict(opened, p.conflict);
					if (p.engaged) host.engage(opened);
					if (p.published) host.markReady(opened);
					if (p.gitConflicts) merges.conflicts.set(opened.id, ['a.ts']);
					made.push({ ...p, id: opened.id, url: opened.url });
				}
				for (const [a, b] of clashes) {
					const [one, two] = [made[a], made[b]];
					if (one && two && a < b) merges.clashes.push([one.id, two.id]);
				}
				const pass = conflictsPass(
					{ enabled: true },
					host,
					() => Promise.reject(new Error('a dry run resolves nothing')),
					{ name: 'o/app', testMerges: merges.of }
				);
				if (pass === null) throw new Error('the fake Code host lists drafts');
				const lines: string[] = [];
				await dryRun({
					tracker,
					person: 'ann',
					say: (line) => lines.push(line),
					conflicts: pass
				});

				const inLine = made.filter(
					(p) => p.mine && !p.closed && (p.signal === undefined || p.signal === 'ready')
				);
				const takeable = inLine.filter(
					(p) => !p.published && !p.engaged && !p.handedOver && p.conflict === 'yes'
				);
				const clean = inLine.filter((p) => p.conflict !== 'yes' && (gitFails || !p.gitConflicts));
				const resolves = lines.filter((l) => l.startsWith('would resolve conflicts on '));
				const waits = lines.filter((l) => l.startsWith('would wait to resolve conflicts on '));
				// each line names the draft, then the pull request waited for where there is one
				const urls = (line: string) => line.match(/https?:\/\/[^\s,]+/g) ?? [];
				const named = [...resolves, ...waits].map((l) => urls(l)[0]);
				expect(named.sort()).toEqual(takeable.map((p) => p.url).sort());
				expect(resolves).toHaveLength(takeable.length > 0 && clean.length === 0 ? 1 : 0);
				const until = new Set(waits.map((l) => urls(l)[1]));
				expect(until.size).toBeLessThanOrEqual(1);
				for (const url of until) {
					const first = clean.length > 0 ? clean.map((p) => p.url) : urls(resolves[0] ?? '');
					expect(first).toContain(url);
				}
			})
		);
	});
});
