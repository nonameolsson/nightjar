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
// the person's issues the last Review holds; a pick may name another, or a letter none offers
const listed: readonly ChoiceQuestion[] = ['q1', 'q2'].map((id) => ({
	id,
	problem: `problem ${id}`,
	choices
}));

interface Piece {
	readonly pick?: { readonly question: string; readonly letter: string };
	readonly minute: number;
}

const piece: fc.Arbitrary<Piece> = fc.record(
	{
		pick: fc.record({
			question: fc.constantFrom('q1', 'q2', 'gone'),
			letter: fc.constantFrom('A', 'B', 'Z')
		}),
		minute: fc.nat(5)
	},
	{ requiredKeys: ['minute'] }
);

// what the Session says of one piece; `of` picks which, and may pick none it was given
const entry = fc.record(
	{
		of: fc.nat(6),
		answered: fc.boolean(),
		noChange: fc.boolean(),
		note: fc.oneof(fc.string({ unit: 'grapheme', maxLength: 30 }), fc.constant('  '))
	},
	{ requiredKeys: ['of', 'answered', 'note'] }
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

const scenario = fc.record({
	pieces: fc.array(piece, { minLength: 1, maxLength: 6 }),
	said: fc.array(entry, { maxLength: 10 }),
	summary,
	changed: fc.boolean()
});
type Scenario = typeof scenario extends fc.Arbitrary<infer T> ? T : never;

const idOf = (n: number) => `comment:${String(n + 1)}`;

// Runs a round over the pieces, with a tree that keeps each commit's message, so the next round reads what this one wrote.
async function world({ pieces, said, summary: told, changed }: Scenario) {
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
					items: said.map(({ of, ...e }) => ({ feedbackId: idOf(of), ...e }))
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

// What the Session's last word on each piece makes of it. An earlier pick on an issue the Review holds goes with the latest pick on it.
function verdicts({ pieces, said }: Scenario) {
	const isPick = (p: Piece) =>
		p.pick !== undefined && p.pick.question !== 'gone' && p.pick.letter !== 'Z';
	return pieces.map((p, n) => {
		const rivals = pieces
			.map((other, at) => ({ other, at }))
			.filter(({ other }) => isPick(other) && other.pick?.question === p.pick?.question)
			.sort((a, b) => a.other.minute - b.other.minute || a.at - b.at);
		const speaker = isPick(p) ? (rivals.at(-1)?.at ?? n) : n;
		const word = said.findLast((e) => e.of === speaker);
		const answered = word?.answered === true;
		const none = answered && word.noChange === true;
		return { id: idOf(n), answered, none, claims: answered && !none && !isPick(p) };
	});
}

describe('a Feedback round, whatever its Session says of each piece', () => {
	it('lands only with a piece answered, and with no file changed only when none claims a change', async () => {
		await holds(
			fc.property(scenario, async (s) => {
				const w = await world(s);
				const end = await w.run();
				const all = verdicts(s);
				const lands = all.some((v) => v.answered) && (s.changed || !all.some((v) => v.claims));
				expect(end.kind).toBe(lands ? 'answered' : 'failed');
				expect(w.messages).toHaveLength(lands ? 1 : 0);
			})
		);
	});

	it('writes a commit the next round reads, so it is given only what was left', async () => {
		await holds(
			fc.property(scenario, async (s) => {
				const w = await world(s);
				if ((await w.run()).kind !== 'answered') return;
				const all = verdicts(s);
				const left = all.filter((v) => !v.answered).map((v) => v.id);
				expect(w.logged()?.answered).toEqual(all.filter((v) => v.answered).map((v) => v.id));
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
				const none = verdicts(s)
					.filter((v) => v.none)
					.map((v) => v.id);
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
