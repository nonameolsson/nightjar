import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { repairLedger } from './ledger-repair.js';

const HAIKU = 'claude-haiku-5-5';
const SONNET = 'claude-sonnet-5-5';

// a model's use as a `result` line's modelUsage gives it, and as a ledger line keeps it
const used = (costUSD: number, outputTokens: number) => ({
	inputTokens: 2,
	outputTokens,
	cacheReadInputTokens: 100,
	cacheCreationInputTokens: 50,
	costUSD
});
const kept = (model: string, costUsd: number, outputTokens: number) => ({
	model,
	inputTokens: 2,
	outputTokens,
	cacheReadTokens: 100,
	cacheWriteTokens: 50,
	costUsd
});

const result = (over: Record<string, unknown>) =>
	JSON.stringify({ type: 'result', subtype: 'success', is_error: false, ...over });
const init = JSON.stringify({ type: 'system', subtype: 'init' });
const said = (...lines: string[]) => lines.map((l) => `${l}\n`).join('');

const line = (step: string, session: string, costUsd: number, more: object = {}) => ({
	at: `2026-11-0${String(step.length)}T08:00:00.000Z`,
	repo: 'o/app',
	feature: '1',
	ticket: '2',
	branch: 'factory/1-a',
	step,
	session,
	costUsd,
	outcome: 'built',
	...more
});
const ledger = (...lines: object[]) => lines.map((l) => `${JSON.stringify(l)}\n`).join('');
const costs = (text: string) =>
	text
		.split('\n')
		.filter((l) => l !== '')
		.map((l) => z.object({ costUsd: z.number() }).parse(JSON.parse(l)).costUsd);

// A Session run on haiku, resumed on sonnet, and resumed again, as Claude Code 2.1.337 reported it: each total the whole Session's so far.
const transcript = said(
	init,
	result({ total_cost_usd: 0.00242, modelUsage: { [HAIKU]: used(0.00242, 5) } }),
	init,
	result({
		total_cost_usd: 0.05087,
		modelUsage: { [HAIKU]: used(0.00242, 5), [SONNET]: used(0.04845, 40) }
	}),
	init,
	result({
		total_cost_usd: 0.05387,
		modelUsage: {
			[HAIKU]: used(0.00242, 5),
			[SONNET]: {
				...used(0.05145, 46),
				inputTokens: 4,
				cacheReadInputTokens: 200,
				cacheCreationInputTokens: 100
			}
		}
	})
);

// the ledger an earlier Nightjar wrote for it: each line the reported total
const written = ledger(
	line('build', 's-1', 0.00242, { models: [kept(HAIKU, 0.00242, 5)] }),
	line('quick', 's-1', 0.05087, {
		models: [kept(HAIKU, 0.00242, 5), kept(SONNET, 0.04845, 40)]
	}),
	line('fix', 's-1', 0.05387, {
		models: [
			kept(HAIKU, 0.00242, 5),
			{ ...kept(SONNET, 0.05145, 46), inputTokens: 4, cacheReadTokens: 200, cacheWriteTokens: 100 }
		]
	})
);

describe('repairLedger', () => {
	it("sets each resumed run's line to its own spend, by what the Session's Transcript reported", () => {
		const got = repairLedger(written, (s) => (s === 's-1' ? transcript : null));
		expect(costs(got.text)).toEqual([0.00242, 0.04845, 0.003]);
		const [, quick, fix] = got.text
			.split('\n')
			.map((l) =>
				z.object({ models: z.unknown().optional() }).parse(l === '' ? {} : JSON.parse(l))
			);
		expect(quick?.models).toEqual([kept(SONNET, 0.04845, 40)]);
		// haiku did nothing in the last run, so only sonnet is named
		expect(fix?.models).toEqual([kept(SONNET, 0.003, 6)]);
		expect(got.repairs).toEqual([
			{ at: line('quick', '', 0).at, step: 'quick', session: 's-1', was: 0.05087, now: 0.04845 },
			{ at: line('fix', '', 0).at, step: 'fix', session: 's-1', was: 0.05387, now: 0.003 }
		]);
		expect(got.unread).toEqual([]);
	});

	it('changes nothing the second time', () => {
		const once = repairLedger(written, () => transcript);
		const twice = repairLedger(once.text, () => transcript);
		expect(twice.text).toBe(once.text);
		expect(twice.repairs).toEqual([]);
	});

	it('leaves a line Nightjar already wrote at its own spend, and repairs the older one before it', () => {
		const mixed = ledger(
			line('build', 's-1', 0.00242),
			line('quick', 's-1', 0.05087),
			// written once a resumed run recorded its own spend
			line('fix', 's-1', 0.003)
		);
		const got = repairLedger(mixed, () => transcript);
		expect(costs(got.text)).toEqual([0.00242, 0.04845, 0.003]);
		expect(got.repairs.map((r) => r.step)).toEqual(['quick']);
	});

	it("counts a run stopped before its result in the next run's line, whose total holds it", () => {
		const stopped = ledger(
			line('build', 's-1', 0.00242),
			line('quick', 's-1', 0, { outcome: 'failed', failure: 'budget' }),
			line('fix', 's-1', 0.05087)
		);
		const got = repairLedger(stopped, () =>
			said(
				init,
				result({ total_cost_usd: 0.00242 }),
				init,
				init,
				result({ total_cost_usd: 0.05087 })
			)
		);
		expect(costs(got.text)).toEqual([0.00242, 0, 0.04845]);
	});

	it("takes a run's own spend from model_usage_since_last_result where its result gives it", () => {
		const got = repairLedger(ledger(line('build', 's-1', 1), line('fix', 's-1', 3.5)), () =>
			said(
				result({ total_cost_usd: 1 }),
				result({
					total_cost_usd: 3.5,
					model_usage_since_last_result: { [SONNET]: used(2.5, 9) }
				})
			)
		);
		expect(costs(got.text)).toEqual([1, 2.5]);
	});

	it('leaves a run that reported less than the Session had spent before, which is its own already', () => {
		const own = ledger(line('build', 's-1', 2), line('fix', 's-1', 0.5));
		const got = repairLedger(own, () =>
			said(result({ total_cost_usd: 2 }), result({ total_cost_usd: 0.5 }))
		);
		expect(got.text).toBe(own);
		expect(got.repairs).toEqual([]);
	});

	it('leaves the lines of a Session with no Transcript, and names it', () => {
		const got = repairLedger(written, () => null);
		expect(got.text).toBe(written);
		expect(got.unread).toEqual(['s-1']);
	});

	it('leaves every other line as it was: a Session of one line, and a line that does not parse', () => {
		const text = `${ledger(line('review', 's-9', 0.4))}not json\n${written}`;
		const got = repairLedger(text, (s) => (s === 's-1' ? transcript : null));
		expect(got.text.split('\n').slice(0, 2)).toEqual(text.split('\n').slice(0, 2));
		expect(got.repairs).toHaveLength(2);
		expect(got.unread).toEqual([]);
	});
});
