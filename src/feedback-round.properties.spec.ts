import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { ChoiceQuestion, Feedback } from './code-host.js';
import type { FeedbackOutcome } from './coding-agent.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { holds } from './fakes/property.js';
import { feedbackRound, type FeedbackRoundContext } from './feedback-round.js';
import { readFeedbackAnswer } from './prompt.js';
import type { RoundWork, Tried } from './session-runner.js';
import type { FixEnd } from './workflow.js';
import { FEEDBACK_TRAILER, feedbackCommitMessage, feedbackIds, trailersOf } from './worktree.js';

const BRANCH = 'factory/1071-a';

const choices = ['A', 'B'].map((letter) => ({
	letter,
	label: `Way ${letter}`,
	consequence: 'It stays.',
	recommended: letter === 'A'
}));
// the person's issues the last Review holds
const listed: readonly ChoiceQuestion[] = ['q1', 'q2', 'q3'].map((id) => ({
	id,
	problem: `problem ${id}`,
	choices
}));

// what becomes of a piece in a round that lands: left unanswered, answered with a change, or answered as needing none
type Fate = 'left' | 'changed' | 'none';

// what the Session says of a piece, in one entry of its answer
interface Word {
	readonly answered: boolean;
	readonly noChange?: boolean;
	readonly note: string;
}

// a piece of Feedback, made together with its fate and the words that give it that fate
interface Piece {
	readonly pick?: { readonly question: string; readonly letter: string };
	readonly minute: number;
	// where it stands in the Code host's list, lowest first
	readonly place: number;
	readonly said: readonly Word[];
	readonly fate: Fate;
}

const note = fc.oneof(fc.string({ unit: 'grapheme', maxLength: 30 }), fc.constant('  '));
const anyWord: fc.Arbitrary<Word> = fc.record(
	{ answered: fc.boolean(), noChange: fc.boolean(), note },
	{ requiredKeys: ['answered', 'note'] }
);
const lastWord: Readonly<Record<Fate, fc.Arbitrary<Word>>> = {
	left: fc.record(
		{ answered: fc.constant(false), noChange: fc.boolean(), note },
		{ requiredKeys: ['answered', 'note'] }
	),
	changed: fc.record(
		{ answered: fc.constant(true), noChange: fc.constant(false), note },
		{ requiredKeys: ['answered', 'note'] }
	),
	none: fc.record({ answered: fc.constant(true), noChange: fc.constant(true), note })
};

// the words that give a piece its fate: the last one counts, and a piece the Session says nothing of is left
function wordsFor(fate: Fate): fc.Arbitrary<readonly Word[]> {
	const spoken = fc
		.tuple(fc.array(anyWord, { maxLength: 2 }), lastWord[fate])
		.map(([before, last]) => [...before, last]);
	return fate === 'left' ? fc.oneof(fc.constant([]), spoken) : spoken;
}

const letter = fc.constantFrom('A', 'B');
const place = fc.nat(99);

// a piece that picks nothing, or picks what the last Review does not offer
const plain = (...fates: Fate[]): fc.Arbitrary<readonly Piece[]> =>
	fc.constantFrom(...fates).chain((fate) =>
		fc
			.record(
				{
					pick: fc.constantFrom(
						{ question: 'gone', letter: 'A' },
						{ question: 'q1', letter: 'Z' },
						{ question: 'q2', letter: 'Z' }
					),
					minute: fc.nat(3),
					place,
					said: wordsFor(fate)
				},
				{ requiredKeys: ['minute', 'place', 'said'] }
			)
			.map((p) => [{ ...p, fate }])
	);

// the picks on one person's issue: the latest is later than the rest, or of the same minute and listed after them, and all share its fate, whatever the Session says of the rest
const picksOn = (question: string, ...fates: Fate[]): fc.Arbitrary<readonly Piece[]> =>
	fc.constantFrom(...fates).chain((fate) => {
		const earlier = fc.record({
			pick: fc.record({ question: fc.constant(question), letter }),
			minute: fc.nat(2),
			place,
			said: fc.array(anyWord, { maxLength: 2 })
		});
		const latest = fc
			.tuple(
				fc.record({ pick: fc.record({ question: fc.constant(question), letter }) }),
				fc.oneof(
					fc.record({ minute: fc.constant(3), place }),
					fc.constant({ minute: 2, place: 100 })
				),
				wordsFor(fate)
			)
			.map(([pick, when, said]) => ({ ...pick, ...when, said }));
		return fc
			.tuple(fc.array(earlier, { maxLength: 2 }), latest)
			.map(([before, last]) => [...before, last].map((p) => ({ ...p, fate })));
	});

// a round's pieces in the Code host's order: `sure`, which every such round holds, among others of the given fates
const piecesWith = (
	sure: fc.Arbitrary<readonly Piece[]>,
	others: { readonly plain: readonly Fate[]; readonly picks: readonly Fate[] }
): fc.Arbitrary<readonly Piece[]> =>
	fc
		.tuple(
			sure,
			fc.array(plain(...others.plain), { maxLength: 3 }),
			fc.option(picksOn('q1', ...others.picks), { nil: [] }),
			fc.option(picksOn('q2', ...others.picks), { nil: [] })
		)
		.map(([first, more, q1, q2]) =>
			[...first, ...more.flat(), ...q1, ...q2].sort((a, b) => a.place - b.place)
		);

const ANY: readonly Fate[] = ['left', 'changed', 'none'];
const answersNothing = piecesWith(fc.oneof(plain('left'), picksOn('q3', 'left')), {
	plain: ['left'],
	picks: ['left']
});
const claimsAChange = piecesWith(plain('changed'), { plain: ANY, picks: ANY });
const claimsNone = piecesWith(fc.oneof(plain('none'), picksOn('q3', 'changed', 'none')), {
	plain: ['left', 'none'],
	picks: ANY
});

// a round's pieces, whether its Session changed a file, and whether the round must land
const round = fc.oneof(
	fc.record({ pieces: answersNothing, changed: fc.boolean(), lands: fc.constant(false) }),
	fc.record({ pieces: claimsAChange, changed: fc.constant(true), lands: fc.constant(true) }),
	fc.record({ pieces: claimsAChange, changed: fc.constant(false), lands: fc.constant(false) }),
	fc.record({ pieces: claimsNone, changed: fc.boolean(), lands: fc.constant(true) })
);

// what a Session's summary may hold that reads like the commit's own trailers
const summary = fc
	.array(
		fc.oneof(
			fc.string({ unit: 'grapheme', maxLength: 30 }),
			fc.constantFrom('\n', '\n\n', `${FEEDBACK_TRAILER}: comment:99`, 'Changelog: none, why')
		),
		{ maxLength: 5 }
	)
	.map((parts) => parts.join(''));

const scenario = fc
	// `stray` is what the Session says of a piece it was not given
	.record({ round, summary, stray: fc.array(anyWord, { maxLength: 2 }) })
	.map(({ round: made, ...rest }) => ({ ...made, ...rest }));
type Scenario = typeof scenario extends fc.Arbitrary<infer T> ? T : never;

const idOf = (n: number) => `comment:${String(n + 1)}`;

// The ids of the pieces made with one of the fates, in the Code host's order.
const idsOf = ({ pieces }: Scenario, ...fates: Fate[]) =>
	pieces.flatMap((p, n) => (fates.includes(p.fate) ? [idOf(n)] : []));

// Runs a round over the pieces, with a tree that keeps each commit's message, so the next round reads what this one wrote.
async function world({ pieces, stray, summary: told, changed }: Scenario) {
	const host = new FakeCodeHost();
	await host.createDraft({ title: 'Specs', head: BRANCH, base: 'origin/main', body: '' });
	const feedback = pieces.map(({ pick, minute }, n): Feedback => ({
		id: idOf(n),
		kind: 'comment',
		author: 'ann',
		trusted: true,
		body: 'thanks',
		at: `2026-12-01T09:0${String(minute)}:00Z`,
		...(pick === undefined ? {} : { pick: { ...pick, note: '' } })
	}));
	host.feedback = () => Promise.resolve(feedback);
	host.questions = () => Promise.resolve([...listed]);

	const messages: string[] = [];
	const notes: Parameters<FeedbackRoundContext['note']>[0][] = [];
	const given: string[][] = [];
	const context: FeedbackRoundContext = {
		codeHost: host,
		codingAgent: {
			feedback: (req) => {
				given.push(req.feedback.map((f) => f.id));
				const answer = readFeedbackAnswer({
					outcome: 'answered',
					summary: told,
					items: [
						...stray.map((word) => ({ feedbackId: 'comment:99', ...word })),
						...pieces.flatMap((p, n) => p.said.map((word) => ({ feedbackId: idOf(n), ...word })))
					]
				});
				if (answer?.outcome !== 'answered') throw new Error('unreadable answer');
				return Promise.resolve<FeedbackOutcome>({
					kind: 'answered',
					sessionId: req.sessionId,
					costUsd: 0.5,
					summary: answer.summary,
					items: answer.items
				});
			}
		},
		say: () => undefined,
		now: () => new Date('2026-12-11T12:00:00Z'),
		setup: { check: 'npm run check', limits: { ticketUsd: 5, ticketMinutes: 30 } },
		feature: { id: '1071', title: 'Specs', body: '' },
		tree: {
			at: { branch: BRANCH, folder: '/work', base: 'origin/main' },
			head: () => Promise.resolve('c0'),
			diff: () => Promise.resolve({ text: '', truncated: false }),
			discard: () => Promise.resolve(null),
			answeredFeedback: () =>
				Promise.resolve(
					new Set(messages.flatMap((m) => feedbackIds(trailersOf(m).get(FEEDBACK_TRAILER) ?? '')))
				),
			commitFeedback: (ids, text, session, asked, empty) => {
				if (!changed && empty !== true) return Promise.resolve(null);
				messages.push(feedbackCommitMessage(ids, text, session, asked));
				return Promise.resolve('abc1234');
			}
		},
		dailyPause: () => null,
		allowance: (cap, spent) => ({ usd: cap - spent, enough: cap - spent >= 1 }),
		fix: () => Promise.resolve<FixEnd>({ check: { ok: true, tail: '' }, spent: 1, summaries: [] }),
		session: async <R extends Tried>(work: RoundWork<R>) => {
			const answer = await work.request({ sessionId: 's-1', budgetUsd: work.usd, attempt: 1 });
			return { answer, sessionId: answer.sessionId, usd: answer.costUsd };
		},
		note: (e) => notes.push(e),
		started: () => Promise.resolve()
	};
	const run = () => feedbackRound(context);
	const logged = () => notes.find((n) => n.kind === 'feedbackRound');
	return { run, logged, messages, given };
}

describe('a Feedback round, whatever its Session says of each piece', () => {
	it('lands only with a piece answered, and with no file changed only when none claims a change', async () => {
		await holds(
			fc.property(scenario, async (s) => {
				const w = await world(s);
				const end = await w.run();
				expect(end.kind).toBe(s.lands ? 'answered' : 'failed');
				expect(w.messages).toHaveLength(s.lands ? 1 : 0);
			})
		);
	});

	it('writes a commit the next round reads, so it is given only what was left', async () => {
		await holds(
			fc.property(scenario, async (s) => {
				const w = await world(s);
				if ((await w.run()).kind !== 'answered') return;
				const left = idsOf(s, 'left');
				expect(w.logged()?.answered).toEqual(idsOf(s, 'changed', 'none'));
				const next = await w.run();
				expect(next.kind === 'none').toBe(left.length === 0);
				const again = w.given.slice(1).flat();
				expect(left).toEqual(expect.arrayContaining(again));
				expect(again.length > 0).toBe(left.length > 0);
			})
		);
	});

	it('says the same of what needed no change in its replies and its Logbook entry', async () => {
		await holds(
			fc.property(scenario, async (s) => {
				const w = await world(s);
				const end = await w.run();
				const logged = w.logged();
				if (end.kind !== 'answered') {
					expect(logged?.noChange).toBeUndefined();
					return;
				}
				const none = idsOf(s, 'none');
				expect(logged?.noChange).toEqual(none.length === 0 ? undefined : none);
				for (const reply of end.answered)
					expect(reply.noChange === true).toBe(none.includes(reply.feedback.id));
				// the Status note counts the replies and the Feature summary the entry: "none needed one" must mean both
				expect(end.answered.every((r) => r.noChange === true)).toBe(
					none.length === logged?.answered.length
				);
				expect(end.answered.some((r) => r.noChange === true)).toBe(none.length > 0);
			})
		);
	});
});
