import { fromPartial } from '@total-typescript/shoehorn';
import { describe, expect, it } from 'vitest';
import { html } from './html.js';
import type { LoggedSession, LogbookItem, LogbookView } from './logbook-reader.js';
import type { Decision, Place } from './logbook.js';
import type { Building } from './status.js';
import { partsOf, runCard, type Part } from './ui-logbook-map.js';
import { stepOf } from './ui-logbook-step.js';

let minute = 0;
const at = () => new Date(Date.UTC(2026, 0, 1, 9, (minute += 1))).toISOString();
const decision = (entry: Decision & Place): LogbookItem => ({
	kind: 'decision',
	entry: { at: at(), feature: '9', ...entry }
});
const session = (over: Partial<LoggedSession> = {}): LogbookItem => ({
	kind: 'session',
	session: {
		id: `s${String(minute)}`,
		at: at(),
		kind: 'build',
		ticket: '1',
		outcome: 'built',
		costUsd: 1,
		durationMs: 60_000,
		transcript: '/dev/null',
		...over
	}
});
const book = (...items: LogbookItem[]): LogbookView => ({ feature: '9', recorded: true, items });
const card = (parts: readonly Part[]) => runCard(parts, () => html``);

// a Workflow of a Step that goes round (Polish, up to 3 rounds) and one that runs once (Lint)
const STEPS = [
	{ name: 'lint', point: 'afterEachTicket' as const },
	{ name: 'polish', point: 'afterAllTickets' as const, rounds: 3 }
];
const started = (
	steps: readonly {
		name: string;
		point: 'afterEachTicket' | 'afterAllTickets';
		rounds?: number;
	}[] = STEPS
) =>
	decision({
		kind: 'buildStarted',
		by: 'go',
		branch: 'nightjar/9',
		workflow: 'w',
		steps: steps.map((s) => ({ ...s }))
	});
const built = (ticket = '1') => [
	decision({ kind: 'ticketStarted', ticket }),
	session({ ticket }),
	decision({ kind: 'ticketBuilt', commit: 'abc', ticket })
];
const round = (step: string, n: number) =>
	session({ kind: 'step', ticket: null, outcome: `w/${step}: round ${String(n)}` });
const ended = (step: string, n: number, left: string[], holds = false, rounds = 3) =>
	decision({ kind: 'stepRound', workflow: 'w', step, round: n, rounds, holds, left });
const verdict = (
	step: string,
	v: 'done' | 'unmet' | 'undone',
	rounds: number,
	left: string[] = []
) => decision({ kind: 'stepVerdict', workflow: 'w', step, verdict: v, rounds, left });

const running = (step: string, n: number, of = 3, workflowSteps: readonly object[] = STEPS) =>
	fromPartial<Building>({
		kind: 'building',
		ticket: null,
		step: 'step',
		stepName: step,
		round: n,
		rounds: of,
		startedAt: '2026-01-01T10:00:00.000Z',
		workflow: { name: 'w', steps: workflowSteps }
	});

const count = (text: string, part: string) => text.split(part).length - 1;
const polish = (parts: readonly Part[]) => parts.find((p) => p.name === 'polish');

describe('a Step that goes round, drawn as columns', () => {
	const midRound = () =>
		book(
			started(),
			...built(),
			round('polish', 1),
			ended('polish', 1, ['hover colour is a raw hex', 'empty state has no heading']),
			round('polish', 2)
		);

	it('draws one column per round run, the one running, and a dashed slot for each round it may still run', () => {
		const parts = partsOf(midRound(), running('polish', 2));
		expect(polish(parts)?.steps?.rounds.map((r) => [r.round, r.state, r.left])).toEqual([
			[1, 'left', 2],
			[2, 'running', null]
		]);
		const c = card(parts);
		expect(count(c, 'data-round="')).toBe(2);
		expect(c).toContain('>Round 1 of 3</text>');
		expect(c).toContain('>2 left</text>');
		expect(c).toContain('>running</text>');
		expect(c).toContain('class="wm-col wm-slot"');
		expect(c).toContain('>Round 3 of 3</text>');
		expect(c).toContain('>if items left</text>');
		// an arrow between two rounds, and one into the slot, each saying it goes again
		expect(count(c, '>again</text>')).toBe(2);
		expect(c).toContain('<g class="wm-ahead">');
		// the header says which round runs
		expect(c).toContain('>running round 2 of 3</tspan>');
	});

	it('wears the marks of the Review: the loop for items left, the turning Building mark for the round running, the ring on the part', () => {
		const c = card(partsOf(midRound(), running('polish', 2)));
		expect(c).toContain('data-mark="loop"');
		expect(c).toContain('data-mark="reading"');
		expect(c).toContain('class="lb-turn"');
		expect(c).toMatch(
			/<g class="lb-is-live lb-now"><a [^>]*><title>polish<\/title><rect class="wm-run"/
		);
	});

	it('drops the slots a Step never needed once it is done, and says in which round', () => {
		const done = book(
			started(),
			...built(),
			round('polish', 1),
			ended('polish', 1, ['one item']),
			round('polish', 2),
			ended('polish', 2, [], true),
			verdict('polish', 'done', 2)
		);
		const parts = partsOf(done, null);
		const c = card(parts);
		expect(count(c, 'data-round="')).toBe(2);
		expect(c).not.toContain('wm-slot');
		expect(c).toContain('>done in 2 rounds</tspan>');
		expect(c).toContain('data-mark="done"');
		expect(polish(parts)?.steps?.end).toEqual({ kind: 'done' });
	});

	it('says a Step whose every round left items has its condition unmet', () => {
		const unmet = book(
			started(),
			...built(),
			...[1, 2, 3].flatMap((n) => [round('polish', n), ended('polish', n, ['still one'])]),
			verdict('polish', 'unmet', 3, ['still one'])
		);
		const c = card(partsOf(unmet, null));
		expect(count(c, 'data-round="')).toBe(3);
		expect(c).toContain('>condition unmet after 3 rounds</tspan>');
		expect(c).not.toContain('wm-slot');
	});

	it('draws a Step that has not started as one dashed box, up to its rounds', () => {
		const ticket = fromPartial<Building>({
			kind: 'building',
			ticket: '1',
			step: 'build',
			round: 1,
			rounds: 3,
			startedAt: '2026-01-01T10:00:00.000Z',
			workflow: { name: 'w', steps: STEPS }
		});
		const parts = partsOf(
			book(started(), decision({ kind: 'ticketStarted', ticket: '1' })),
			ticket
		);
		const ahead = polish(parts);
		expect(ahead?.ahead).toBe(true);
		const c = card(parts);
		expect(c).toContain('lb-ahead');
		expect(c).toContain('up to 3 rounds');
		expect(c).not.toContain('data-round="');
		// the Step that runs once is not drawn ahead: it has no rounds to show
		expect(parts.map((p) => p.name)).not.toContain('lint');
	});

	it('keeps a Step with no until as one box, as before', () => {
		const once = book(
			started(),
			...built(),
			session({ kind: 'step', ticket: '1', outcome: 'w/lint: round 1' }),
			verdict('lint', 'done', 1)
		);
		const parts = partsOf(once, null);
		const lint = parts.find((p) => p.name === 'lint');
		expect(lint?.steps).toBeUndefined();
		const c = card(parts);
		expect(c).not.toContain('data-round="');
		expect(c).not.toContain('wm-slot');
		expect(c).toContain('<title>lint</title>');
	});

	it('keeps a Step logged before rounds were as one box, with the arc over it', () => {
		const old = book(
			decision({ kind: 'buildStarted', by: 'go', branch: 'nightjar/9', workflow: 'w' }),
			...built(),
			round('polish', 1),
			round('polish', 2),
			verdict('polish', 'done', 2)
		);
		const parts = partsOf(old, null);
		expect(polish(parts)?.steps).toBeUndefined();
		const c = card(parts);
		expect(c).not.toContain('data-round="');
		expect(c).toContain('2 rounds');
	});

	it('gives each Step that goes round its own columns, as the Step after it never adds rounds to the one before', () => {
		const two = [
			{ name: 'critique', point: 'afterAllTickets' as const, rounds: 2 },
			{ name: 'polish', point: 'afterAllTickets' as const, rounds: 3 }
		];
		const b = book(
			started(two),
			...built(),
			round('critique', 1),
			ended('critique', 1, [], true, 2),
			verdict('critique', 'done', 1),
			round('polish', 1),
			ended('polish', 1, ['x']),
			round('polish', 2)
		);
		const parts = partsOf(b, running('polish', 2, 3, two));
		expect(parts.find((p) => p.name === 'critique')?.steps?.rounds).toHaveLength(1);
		expect(polish(parts)?.steps?.rounds).toHaveLength(2);
	});

	it('reads a Step that ran after each Ticket by its latest run', () => {
		const each = [{ name: 'tidy', point: 'afterEachTicket' as const, rounds: 2 }];
		const b = book(
			started(each),
			decision({ kind: 'ticketStarted', ticket: '1' }),
			session({ ticket: '1' }),
			decision({ kind: 'ticketBuilt', commit: 'a', ticket: '1' }),
			session({ kind: 'step', ticket: '1', outcome: 'w/tidy: round 1' }),
			decision({
				kind: 'stepRound',
				workflow: 'w',
				step: 'tidy',
				round: 1,
				rounds: 2,
				holds: true,
				left: [],
				ticket: '1'
			}),
			decision({
				kind: 'stepVerdict',
				workflow: 'w',
				step: 'tidy',
				verdict: 'done',
				rounds: 1,
				left: [],
				ticket: '1'
			}),
			decision({ kind: 'ticketStarted', ticket: '2' }),
			session({ ticket: '2' }),
			decision({ kind: 'ticketBuilt', commit: 'b', ticket: '2' }),
			session({ kind: 'step', ticket: '2', outcome: 'w/tidy: round 1' }),
			decision({
				kind: 'stepRound',
				workflow: 'w',
				step: 'tidy',
				round: 1,
				rounds: 2,
				holds: false,
				left: ['one'],
				ticket: '2'
			}),
			session({ kind: 'step', ticket: '2', outcome: 'w/tidy: round 2' }),
			decision({
				kind: 'stepRound',
				workflow: 'w',
				step: 'tidy',
				round: 2,
				rounds: 2,
				holds: true,
				left: [],
				ticket: '2'
			}),
			decision({
				kind: 'stepVerdict',
				workflow: 'w',
				step: 'tidy',
				verdict: 'done',
				rounds: 2,
				left: [],
				ticket: '2'
			})
		);
		const parts = partsOf(b, null);
		expect(parts.filter((p) => p.name === 'tidy')).toHaveLength(1);
		expect(parts.find((p) => p.name === 'tidy')?.steps?.rounds.map((r) => r.state)).toEqual([
			'left',
			'met'
		]);
	});

	it('is a list of rows on a phone: a row for each round with its words, a dashed row for each round to come, the one running ringed', () => {
		const c = card(partsOf(midRound(), running('polish', 2)));
		const list =
			/<ol class="lb-rows" aria-label="Rounds of the Step">([^]*?)<\/ol>/.exec(c)?.[1] ?? '';
		expect(count(list, '<li class="lb-rr')).toBe(2);
		expect(list).toContain('Round 1 of 3');
		expect(list).toContain('<b>2 left</b>');
		expect(list).toContain('<b>running</b>');
		expect(count(list, 'aria-current="step"')).toBe(1);
		expect(list).toContain('<li class="lb-slotrow"><span class="lb-rn">Round 3 of 3</span>');
	});
});

describe('stepOf', () => {
	it('is null for a part with no limit and no round entry, as a Step with no until has', () => {
		expect(
			stepOf([session({ kind: 'step', ticket: null, outcome: 'w/lint: round 1' })], { live: null })
		).toBeNull();
	});

	it('takes the limit from a round entry where the Workflow names none', () => {
		const model = stepOf([round('polish', 1), ended('polish', 1, ['x'], false, 4)], { live: null });
		expect(model?.limit).toBe(4);
		expect(model?.end).toEqual({ kind: 'unsettled' });
	});

	it('numbers a round that failed with no number in its outcome after the one before', () => {
		const model = stepOf(
			[
				round('polish', 1),
				ended('polish', 1, ['x']),
				session({ kind: 'step', ticket: null, outcome: 'w/polish: failed: overloaded' })
			],
			{ limit: 3, live: null }
		);
		expect(model?.rounds.map((r) => [r.round, r.state])).toEqual([
			[1, 'left'],
			[2, 'failed']
		]);
	});
});
