// What the draft's Proof section and the Review read, whatever Proof runs the builds of a Feature made: from the run's own results and from the Logbook.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { holds } from './fakes/property.js';
import type { LogbookEntry } from './logbook.js';
import { PROOF_VERDICTS, proofsOf, roundResults, type ProofResult } from './proof.js';
import type { TicketTest } from './worktree.js';

const FEATURE = '1';
// few of each, so a later run often meets a file an earlier one had
const FILES = ['a.spec.ts', 'b.spec.ts', 'two words.spec.ts'];

const file = fc.constantFrom(...FILES);
const results = fc.uniqueArray(
	fc.record(
		{ file, verdict: fc.constantFrom(...PROOF_VERDICTS), reason: fc.string() },
		{ requiredKeys: ['file', 'verdict'] }
	),
	{ selector: (r) => r.file, minLength: 1 }
);
// a build proves each Ticket it builds once, then runs its Review rounds
const build = (ticket: fc.Arbitrary<string>) =>
	fc.record({
		tickets: fc.uniqueArray(fc.record({ ticket, results, names: fc.subarray(FILES) }), {
			selector: (t) => t.ticket,
			maxLength: 3
		}),
		rounds: fc.array(fc.record({ results, names: fc.array(fc.record({ ticket, file })) }), {
			maxLength: 3
		})
	});
// the Feature's Tickets and its builds; a Lone issue is its own Ticket, so the Feature holds its results
const history = fc.constantFrom(['2', '3', '4'], [FEATURE]).chain((tickets) =>
	fc.record({
		tickets: fc.constant(tickets),
		builds: fc.array(build(fc.constantFrom(...tickets)), { maxLength: 4 })
	})
);

const sorted = (all: readonly ProofResult[]) =>
	[...all].sort((a, b) => `${a.ticket} ${a.file}`.localeCompare(`${b.ticket} ${b.file}`));

describe('the Proof results, whatever the Tickets and Review rounds', () => {
	it('show each file once per Ticket with its newest verdict, to the build that ran it and to a later one', async () => {
		await holds(
			fc.property(history, ({ tickets, builds }) => {
				const lone = tickets[0] === FEATURE;
				const logbook: LogbookEntry[] = [];
				const shown: TicketTest[] = [];
				const newest = new Map<string, ProofResult>();
				// the last verdict of each file, a round's `not run` left out
				const stood = new Map<string, ProofResult['verdict']>();
				const set = (r: ProofResult) => {
					const key = `${r.ticket} ${r.file}`;
					if (r.round === undefined || r.verdict !== 'not run') {
						stood.set(key, r.verdict);
						newest.set(key, r);
						return;
					}
					const before = stood.get(key);
					newest.set(key, before === undefined ? r : { ...r, before });
				};

				for (const { tickets: ticketRuns, rounds } of builds) {
					const current: ProofResult[] = [];
					// as a build does with a Proof run: kept for itself, and written to the Logbook
					const note = (of: string, ran: readonly ProofResult[], round?: number) => {
						current.push(...ran);
						logbook.push({
							at: '2026-12-29T00:00:00.000Z',
							feature: FEATURE,
							kind: 'proof',
							ticket: of,
							base: 'abc',
							...(round === undefined ? {} : { round }),
							proven: 0,
							notProven: 0,
							notRun: 0,
							files: ran.map((r) => ({
								file: r.file,
								verdict: r.verdict,
								...(r.reason === undefined ? {} : { reason: r.reason })
							}))
						});
					};
					const check = () => {
						// a file under the Feature, named for no Ticket, goes once a Ticket has it
						const expected = sorted(
							[...newest.values()].filter(
								(r) =>
									r.ticket !== FEATURE ||
									![...newest.values()].some((o) => o.ticket !== FEATURE && o.file === r.file)
							)
						);
						expect(sorted(proofsOf(current, logbook, tickets, FEATURE))).toEqual(expected);
						expect(sorted(proofsOf([], logbook, tickets, FEATURE))).toEqual(expected);
					};

					for (const run of ticketRuns) {
						const of = run.ticket;
						const ran = run.results.map((r) => ({ ticket: of, ...r }));
						for (const r of ran) {
							if (run.names.includes(r.file))
								shown.push({ ticket: of, file: r.file, criterion: 'c' });
						}
						for (const [key, r] of newest) {
							if (r.ticket !== of) continue;
							newest.delete(key);
							stood.delete(key);
						}
						ran.forEach(set);
						note(of, ran);
						check();
					}

					for (const [i, run] of rounds.entries()) {
						const round = i + 1;
						shown.push(...run.names.map((n) => ({ ...n, criterion: 'c' })));
						const ran = roundResults(
							run.results.map((r) => ({ ticket: FEATURE, ...r })),
							proofsOf(current, logbook, lone ? [] : tickets, FEATURE),
							shown,
							round,
							FEATURE
						);
						// the round's verdict goes to every Ticket that has the file or is named for it, else to the Feature
						for (const r of run.results) {
							const of = tickets.filter(
								(t) =>
									t !== FEATURE &&
									(newest.has(`${t} ${r.file}`) ||
										shown.some((s) => s.ticket === t && s.file === r.file))
							);
							for (const t of of.length === 0 ? [FEATURE] : of) set({ ticket: t, ...r, round });
						}
						for (const of of new Set(ran.map((r) => r.ticket))) {
							note(
								of,
								ran.filter((r) => r.ticket === of),
								round
							);
						}
						check();
					}
				}
			})
		);
	});
});
