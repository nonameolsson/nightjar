import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { buildFeature } from './build.js';
import { askedOf, deps, reviewed, setup, worldOf } from './fakes/build-world.js';
import { holds } from './fakes/property.js';
import type { LogbookItem } from './logbook-reader.js';
import type { LogbookEntry } from './logbook.js';
import { readReview, type ReviewAxis, type ReviewIssue } from './prompt.js';
import { publishMarkOf } from './publish.js';
import { noticedOf, reviewOf } from './ui-logbook-review.js';

// both axes draw on the same few issues, so they name each other's
const problem = fc.integer({ min: 0, max: 3 });
const issueAt = (n: number): ReviewIssue => ({
	file: 'src/a.ts',
	problem: `Problem ${String(n)}.`,
	fix: 'agent'
});

// one axis's answer to the Review after a round: each prior issue fixed or still there, by its place, and its new issues
const axisAnswer = fc.record({
	still: fc.array(fc.boolean(), { maxLength: 4 }),
	issues: fc.array(fc.record({ problem, inRound: fc.boolean() }), { maxLength: 3 })
});
// what the first Review finds on each axis, then each Review after a round
const script = fc.record({
	first: fc.record({
		standards: fc.array(problem, { maxLength: 2 }),
		spec: fc.array(problem, { minLength: 1, maxLength: 2 })
	}),
	after: fc.array(fc.record({ standards: axisAnswer, spec: axisAnswer }), { maxLength: 3 })
});

const each = (problems: Iterable<string>) => [...new Set(problems)].sort();
const problemsOf = (issues: readonly ReviewIssue[] = []) => each(issues.map((i) => i.problem));

// the problems a section of the draft on its Review lists, one a line, whatever the level of its heading
const listed = (body: string, heading: string): string[] => {
	const from = body.indexOf(`## ${heading}\n`);
	if (from === -1) return [];
	const section = body.slice(from + 4).split(/\n###? |\n<details>/)[0] ?? '';
	return section.match(/Problem \d\./g) ?? [];
};

// the Feature's page reads the Logbook's Reviews, the two axes of each together
const passesOf = (entries: readonly LogbookEntry[]): LogbookItem[] => {
	const reviews = entries.filter((e) => e.kind === 'review');
	return Array.from({ length: reviews.length / 2 }, (_, n) => ({
		kind: 'review',
		review: {
			at: reviews[n * 2]?.at ?? '',
			axes: reviews.slice(n * 2, n * 2 + 2).map((entry) => ({
				axis: entry.axis ?? 'standards',
				sessions: [],
				skipped: false,
				entry
			}))
		}
	}));
};

describe('the Review rounds of a build', () => {
	it('give each round the held issues only, and list what was noticed apart from them', async () => {
		await holds(
			fc.property(script, async ({ first, after }) => {
				const dir = mkdtempSync(join(tmpdir(), 'nightjar-rounds-'));
				try {
					const world = worldOf({ git: false, root: join(dir, 'app'), env: {}, dir });
					const read: Record<ReviewAxis, number> = { standards: 0, spec: 0 };
					// what each Review held and noticed, both axes together
					const held: ReviewIssue[][] = [];
					const noted: ReviewIssue[][] = [];
					world.reviewAgent = (req) => {
						const n = read[req.axis]++;
						const answer = after[n - 1]?.[req.axis];
						const got =
							req.since === undefined
								? { summary: 'Read.', issues: first[req.axis].map(issueAt), advisory: [] }
								: readReview(
										{
											summary: 'Read.',
											prior: req.since.issues.map((_, at) => ({
												issue: at + 1,
												outcome: answer?.still[at] === true ? 'still there' : 'fixed'
											})),
											issues: (answer?.issues ?? []).map((i) => ({
												...issueAt(i.problem),
												inRound: i.inRound
											}))
										},
										req.since.issues
									);
						if (got === null) throw new Error('the answer does not read');
						(held[n] ??= []).push(...got.issues);
						(noted[n] ??= []).push(...(got.advisory ?? []));
						return { ...reviewed(req, 'approve'), review: { verdict: 'approve', ...got } };
					};
					// the fake world skips Standards unless it is given an agent
					world.standardsAgent = world.reviewAgent;

					await buildFeature(deps(world), setup(world), '1');

					for (const [n, round] of askedOf(world, 'reviewRound').entries()) {
						expect(problemsOf(round.issues)).toEqual(problemsOf(held[n]));
					}
					// noticed, and held by no Review since
					const noticed = new Set<string>();
					for (const [n, issues] of held.entries()) {
						for (const i of noted[n] ?? []) noticed.add(i.problem);
						for (const i of issues) noticed.delete(i.problem);
					}
					const body = world.host.pulls[0]?.body ?? '';
					const open = problemsOf(held.at(-1));
					expect(listed(body, 'Also noticed').sort()).toEqual(each(noticed));
					expect(each(listed(body, 'Review issues still open'))).toEqual(open);
					expect(publishMarkOf(body)?.approved).toBe(open.length === 0);
					const page = noticedOf(
						reviewOf(passesOf(world.logbook.read('1') ?? []), { handed: null, live: null })
					);
					expect(each(page.map((i) => i.problem))).toEqual(each(noticed));
					expect(page).toHaveLength(noticed.size);
				} finally {
					rmSync(dir, { recursive: true, force: true });
				}
			}),
			// each input is a whole build
			500,
			40
		);
	});
});
