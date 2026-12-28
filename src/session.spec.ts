import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { defined } from './fakes/defined.js';
import { fromPartial } from '@total-typescript/shoehorn';
import { z } from 'zod';
import { buildCost } from './build-cost.js';
import { memorySpend } from './fakes/spend.js';
import {
	heldSession,
	overageOf,
	resumedAcross,
	resumeName,
	runSession,
	sessionArgs,
	readingsOf,
	settle,
	transcriptOf,
	warningsOf,
	type SessionRequest,
	type SessionResult
} from './session.js';
import { sessionFactsOf } from './spend.js';

const init = (apiKeySource = 'none') => ({ type: 'system', subtype: 'init', apiKeySource });
const result = (over: Record<string, unknown> = {}) => ({
	type: 'result',
	subtype: 'success',
	is_error: false,
	total_cost_usd: 1.25,
	structured_output: { outcome: 'built' },
	...over
});

// What Claude Code 2.1.337 reported for one Session run three times: on haiku, resumed on sonnet, and resumed again.
// A resumed run's `total_cost_usd` and `modelUsage` are the whole Session's so far; `model_usage_since_last_result` is the run's own.
const used = (costUSD: number, outputTokens: number) => ({
	inputTokens: 2,
	outputTokens,
	cacheReadInputTokens: 100,
	cacheCreationInputTokens: 50,
	costUSD
});
const HAIKU = 'claude-haiku-5-5';
const SONNET = 'claude-sonnet-5-5';
const runs = [
	{
		total_cost_usd: 0.00242,
		modelUsage: { [HAIKU]: used(0.00242, 5) },
		model_usage_since_last_result: { [HAIKU]: used(0.00242, 5) }
	},
	{
		total_cost_usd: 0.05087,
		modelUsage: { [HAIKU]: used(0.00242, 5), [SONNET]: used(0.04845, 40) },
		model_usage_since_last_result: { [SONNET]: used(0.04845, 40) }
	},
	{
		total_cost_usd: 0.05387,
		modelUsage: {
			[HAIKU]: used(0.00242, 5),
			[SONNET]: {
				...used(0.05145, 46),
				inputTokens: 4,
				cacheReadInputTokens: 200,
				cacheCreationInputTokens: 100
			}
		},
		model_usage_since_last_result: { [SONNET]: used(0.003, 6) }
	}
] as const;
// a run's result line as a Claude Code too old to give `model_usage_since_last_result` writes it
const withoutSince = ({ model_usage_since_last_result: _, ...line }: (typeof runs)[number]) => line;

describe('settle', () => {
	it('answers with the structured output and the cost', () => {
		expect(settle(result(), false)).toEqual({
			kind: 'done',
			costUsd: 1.25,
			output: { outcome: 'built' }
		});
	});

	it('stops a session that bills an API key the person did not choose', () => {
		expect(settle(init('ANTHROPIC_API_KEY'), false)).toEqual({ kind: 'api-key' });
		expect(settle(init('ANTHROPIC_API_KEY'), true)).toBeNull();
		expect(settle(init(), false)).toBeNull();
	});

	it('names each model of the result with its tokens and dollars', () => {
		const modelUsage = {
			'model-a': {
				inputTokens: 120,
				outputTokens: 40,
				cacheReadInputTokens: 900,
				cacheCreationInputTokens: 300,
				webSearchRequests: 0,
				costUSD: 1,
				contextWindow: 200000
			},
			'model-b': {
				inputTokens: 5,
				outputTokens: 6,
				cacheReadInputTokens: 7,
				cacheCreationInputTokens: 8,
				costUSD: 0.25
			}
		};
		const models = [
			{
				model: 'model-a',
				inputTokens: 120,
				outputTokens: 40,
				cacheReadTokens: 900,
				cacheWriteTokens: 300,
				costUsd: 1
			},
			{
				model: 'model-b',
				inputTokens: 5,
				outputTokens: 6,
				cacheReadTokens: 7,
				cacheWriteTokens: 8,
				costUsd: 0.25
			}
		];
		expect(settle(result({ modelUsage }), false)).toEqual({
			kind: 'done',
			costUsd: 1.25,
			models,
			output: { outcome: 'built' }
		});
		// a Session that stopped still says what it spent on each model
		const failed = result({ modelUsage, is_error: true, subtype: 'error_max_turns' });
		expect(settle(failed, false)).toEqual({
			kind: 'stopped',
			costUsd: 1.25,
			models,
			why: 'it ended with error_max_turns',
			failure: 'lasting'
		});
	});

	it('names what an error result says, not its subtype, when Claude Code sends is_error with success', () => {
		const refused = result({
			is_error: true,
			subtype: 'success',
			result: '  API Error: 400 {"type":"error","error":{"message":"prompt is too long"}}\n'
		});
		expect(settle(refused, false)).toEqual({
			kind: 'stopped',
			costUsd: 1.25,
			why: 'it ended with an error: API Error: 400 {"type":"error","error":{"message":"prompt is too long"}}',
			failure: 'lasting'
		});
	});

	it('hides credentials in an error result, and cuts a long one', () => {
		const said = result({
			is_error: true,
			subtype: 'success',
			result: `Invalid API key sk-ant-api03-${'a'.repeat(40)} with Authorization: Bearer abcdefghijklmnop ${'x'.repeat(300)}`
		});
		const settled = defined(settle(said, false), 'settled');
		if (!('why' in settled)) throw new Error(`settled without a why: ${settled.kind}`);
		const why = settled.why;
		expect(why).toMatch(
			/^it ended with an error: Invalid API key \[hidden\] with Authorization: Bearer \[hidden\] x+…$/
		);
		expect(why).not.toContain('sk-ant');
		expect(why.length).toBeLessThan(260);
	});

	it('falls back to the subtype for an error result with no text, but never to success', () => {
		for (const text of [undefined, '', '   ']) {
			expect(
				settle(result({ is_error: true, subtype: 'success', result: text }), false)
			).toMatchObject({
				kind: 'stopped',
				why: 'it ended with an error and gave no reason',
				failure: 'lasting'
			});
			expect(
				settle(result({ is_error: true, subtype: 'error_during_execution', result: text }), false)
			).toMatchObject({ why: 'it ended with error_during_execution' });
		}
	});

	it('counts an error result that names an overload or the network as a passing fault', () => {
		for (const text of [
			'API Error: 529 {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}',
			'API Error: Connection error. (fetch failed)'
		]) {
			expect(
				settle(result({ is_error: true, subtype: 'success', result: text }), false)
			).toMatchObject({
				why: `it ended with an error: ${text}`,
				failure: 'passing'
			});
		}
	});

	it('gives no models for a result without modelUsage, or with one it cannot read', () => {
		const unreadable = [undefined, {}, 'none', { 'model-a': 'x' }];
		for (const modelUsage of unreadable) {
			expect(settle(result({ modelUsage }), false)).not.toHaveProperty('models');
		}
	});

	it('counts a number a model entry lacks as zero', () => {
		const modelUsage = { 'model-a': { costUSD: 0.5 } };
		expect(settle(result({ modelUsage }), false)).toMatchObject({
			models: [
				{
					model: 'model-a',
					inputTokens: 0,
					outputTokens: 0,
					cacheReadTokens: 0,
					cacheWriteTokens: 0,
					costUsd: 0.5
				}
			]
		});
	});

	it('names each refused tool call, in order, for a done and a stopped Session', () => {
		const permission_denials = [
			{
				tool_name: 'Bash',
				tool_use_id: 'toolu_1',
				tool_input: { command: 'npm test -- src/a.spec.ts', description: 'Run a spec' }
			},
			{ tool_name: 'WebFetch', tool_use_id: 'toolu_2', tool_input: { url: 'https://x.io' } }
		];
		const refused = ['Bash: npm test -- src/a.spec.ts', 'WebFetch: https://x.io'];
		expect(settle(result({ permission_denials }), false)).toEqual({
			kind: 'done',
			costUsd: 1.25,
			refused,
			output: { outcome: 'built' }
		});
		const failed = result({ permission_denials, is_error: true, subtype: 'error_max_turns' });
		expect(settle(failed, false)).toMatchObject({ kind: 'stopped', refused });
		const unanswered = result({ permission_denials, structured_output: undefined });
		expect(settle(unanswered, false)).toMatchObject({ kind: 'stopped', refused });
	});

	it('gives no refused calls when permission_denials is missing, empty or not a list', () => {
		for (const permission_denials of [undefined, [], 'Bash', { tool_name: 'Bash' }]) {
			expect(settle(result({ permission_denials }), false)).not.toHaveProperty('refused');
		}
	});

	it('skips a denial that is not an object with a string tool_name', () => {
		const permission_denials = [
			'Bash',
			null,
			{ tool_name: 3 },
			{ tool_use_id: 'toolu_1' },
			{ tool_name: 'Edit', tool_input: 'not an object' }
		];
		expect(settle(result({ permission_denials }), false)).toMatchObject({ refused: ['Edit'] });
		expect(
			settle(result({ permission_denials: [null, { tool_name: 1 }] }), false)
		).not.toHaveProperty('refused');
	});

	const limitLine = (info: Record<string, unknown>) => ({
		type: 'rate_limit_event',
		rate_limit_info: info
	});

	it('stops on a rejected usage limit, with its window, its fill and when it resets', () => {
		const rejected = limitLine({
			status: 'rejected',
			resetsAt: 1793390400,
			rateLimitType: 'five_hour',
			utilization: 1
		});
		expect(settle(rejected, false)).toEqual({
			kind: 'rate-limited',
			resetsAt: 1793390400,
			limit: 'usage',
			window: 'fiveHour',
			fill: 100
		});
		expect(settle(limitLine({ status: 'allowed' }), false)).toBeNull();
	});

	it('reads each window of a rejected limit: the five-hour one, the weekly ones, and overage', () => {
		const windowOf = (rateLimitType: string) =>
			settle(limitLine({ status: 'rejected', resetsAt: 1793390400, rateLimitType }), false);
		expect(windowOf('five_hour')).toMatchObject({ limit: 'usage', window: 'fiveHour' });
		for (const weekly of [
			'seven_day',
			'seven_day_opus',
			'seven_day_sonnet',
			'seven_day_overage_included'
		]) {
			expect(windowOf(weekly)).toMatchObject({ limit: 'usage', window: 'weekly' });
		}
		expect(windowOf('overage')).toMatchObject({ limit: 'overage', window: null });
	});

	it('takes the fill and the reset from the window in unifiedWindows when the event gives none of its own', () => {
		const line = limitLine({
			status: 'rejected',
			rateLimitType: 'seven_day',
			unifiedWindows: { seven_day: { utilization: 0.97, resetsAt: 1793390400, status: 'rejected' } }
		});
		expect(settle(line, false)).toMatchObject({ window: 'weekly', fill: 97, resetsAt: 1793390400 });
		const listed = limitLine({
			status: 'rejected',
			rateLimitType: 'five_hour',
			unifiedWindows: [{ rateLimitType: 'five_hour', utilization: 0.5, resetsAt: 1793390400 }]
		});
		expect(settle(listed, false)).toMatchObject({
			window: 'fiveHour',
			fill: 50,
			resetsAt: 1793390400
		});
	});

	it('still stops on a rejected limit that names no window and gives no reset, and says so', () => {
		expect(settle(limitLine({ status: 'rejected' }), false)).toEqual({
			kind: 'rate-limited',
			resetsAt: null,
			limit: 'usage',
			window: null,
			fill: null
		});
		// a window it does not know is no window
		expect(
			settle(limitLine({ status: 'rejected', rateLimitType: 'something_new' }), false)
		).toMatchObject({ window: null });
	});

	it('does not stop on a warning, which warningsOf reads as the latest reading of its window', () => {
		const warning = limitLine({
			status: 'allowed_warning',
			resetsAt: 1793390400,
			rateLimitType: 'seven_day',
			utilization: 0.91
		});
		expect(settle(warning, false)).toBeNull();
		expect(warningsOf(warning)).toEqual([{ window: 'weekly', fill: 91, resetsAt: 1793390400 }]);
		expect(warningsOf(limitLine({ status: 'allowed' }))).toEqual([]);
		expect(warningsOf(limitLine({ status: 'rejected', rateLimitType: 'five_hour' }))).toEqual([]);
		expect(warningsOf({ type: 'result' })).toEqual([]);
	});

	it('reads the warning of another window that unifiedWindows marks, while the event names the five-hour one', () => {
		const line = limitLine({
			status: 'allowed',
			rateLimitType: 'five_hour',
			utilization: 0.3,
			unifiedWindows: {
				five_hour: { utilization: 0.3, resetsAt: 1793390400, status: 'allowed' },
				seven_day: { utilization: 0.88, resetsAt: 1793800000, status: 'allowed_warning' }
			}
		});
		expect(warningsOf(line)).toEqual([{ window: 'weekly', fill: 88, resetsAt: 1793800000 }]);
	});

	it("reads a window's fill from any limit event that is no rejection, for the Usage reserve", () => {
		const reading = { window: 'fiveHour', fill: 62, resetsAt: 1793390400 };
		const info = { resetsAt: 1793390400, rateLimitType: 'five_hour', utilization: 0.62 };
		expect(readingsOf(limitLine({ status: 'allowed', ...info }))).toEqual([reading]);
		expect(readingsOf(limitLine({ status: 'allowed_warning', ...info }))).toEqual([reading]);
		// a window of an `allowed` event is read from `unifiedWindows` when the event gives no fill of its own
		expect(
			readingsOf(
				limitLine({
					status: 'allowed',
					rateLimitType: 'seven_day',
					unifiedWindows: { seven_day: { utilization: 0.4, resetsAt: 1793390400 } }
				})
			)
		).toEqual([{ window: 'weekly', fill: 40, resetsAt: 1793390400 }]);
		// a rejection stops the Session as it is, and an event with no window or no fill gives nothing to hold a reserve to
		expect(readingsOf(limitLine({ status: 'rejected', ...info }))).toEqual([]);
		expect(readingsOf(limitLine({ status: 'allowed' }))).toEqual([]);
		expect(readingsOf(limitLine({ status: 'allowed', rateLimitType: 'five_hour' }))).toEqual([]);
		expect(
			readingsOf(limitLine({ status: 'allowed', rateLimitType: 'overage', utilization: 0.9 }))
		).toEqual([]);
		expect(readingsOf({ type: 'result' })).toEqual([]);
	});

	it('reads every other window unifiedWindows gives a fill of, so a weekly window past the reserve is seen while the events name the five-hour one', () => {
		const line = limitLine({
			status: 'allowed',
			rateLimitType: 'five_hour',
			utilization: 0.3,
			resetsAt: 1793390400,
			unifiedWindows: [
				{ rateLimitType: 'five_hour', utilization: 0.3, resetsAt: 1793390400 },
				{ rateLimitType: 'seven_day', utilization: 0.85, resetsAt: 1793800000 },
				// the fullest weekly window counts
				{ rateLimitType: 'seven_day_opus', utilization: 0.6, resetsAt: 1793800000 },
				// an entry with no fill, or a window not known, gives nothing
				{ rateLimitType: 'seven_day_sonnet' },
				{ rateLimitType: 'something_new', utilization: 0.99 }
			]
		});
		expect(readingsOf(line)).toEqual([
			{ window: 'fiveHour', fill: 30, resetsAt: 1793390400 },
			{ window: 'weekly', fill: 85, resetsAt: 1793800000 }
		]);
	});

	it('stops on a limit event that moves the login into paid overage, as the overage limit, unless the person allows overage', () => {
		const five = { rateLimitType: 'five_hour', resetsAt: 1793390400, utilization: 1 };
		const using = limitLine({ status: 'allowed', isUsingOverage: true, ...five });
		expect(settle(using, false)).toEqual({
			kind: 'rate-limited',
			resetsAt: 1793390400,
			limit: 'overage',
			window: 'fiveHour',
			fill: 100
		});
		expect(settle(using, false, undefined, false)).toMatchObject({
			kind: 'rate-limited',
			limit: 'overage'
		});
		expect(settle(using, false, undefined, true)).toBeNull();
		// a refused window the plan lets go on into overage is the same move, not a plain usage limit
		const refused = limitLine({ status: 'rejected', overageStatus: 'allowed', ...five });
		expect(settle(refused, false)).toMatchObject({ kind: 'rate-limited', limit: 'overage' });
		expect(settle(refused, false, undefined, true)).toBeNull();
		// the paid overage itself refused is the end of it, whatever the person allows
		const spent = limitLine({ status: 'rejected', rateLimitType: 'overage', resetsAt: 1793390400 });
		expect(settle(spent, false, undefined, true)).toMatchObject({
			kind: 'rate-limited',
			limit: 'overage',
			overageUsedUp: true
		});
		// a move into overage is not used up: useOverage would let it go on
		expect(settle(using, false)).not.toHaveProperty('overageUsedUp');
	});

	it('reads the limit events that say the login moves into paid overage', () => {
		const using = limitLine({
			status: 'allowed',
			isUsingOverage: true,
			rateLimitType: 'seven_day',
			utilization: 1,
			resetsAt: 1793390400
		});
		expect(overageOf(using)).toEqual({ window: 'weekly', fill: 100, resetsAt: 1793390400 });
		expect(overageOf(limitLine({ status: 'allowed', rateLimitType: 'five_hour' }))).toBeNull();
		expect(overageOf({ type: 'result' })).toBeNull();
	});

	it('settles as signed out on an answer the API refused for its login', () => {
		const refused = {
			type: 'assistant',
			error: 'authentication_failed',
			message: { content: [{ type: 'text', text: 'Failed to authenticate. API Error: 401' }] }
		};
		expect(settle(refused, false)).toEqual({ kind: 'signed-out' });
		expect(settle({ type: 'assistant', message: { content: [] } }, false)).toBeNull();
		// a retry of a refused call may yet go through
		expect(
			settle({ type: 'system', subtype: 'api_retry', error: 'authentication_failed' }, false)
		).toBeNull();
	});

	it('settles as signed out on a result that failed to authenticate', () => {
		const structured = result({
			is_error: true,
			api_error_status: 401,
			api_error_type: 'authentication_error',
			result: 'Failed to authenticate. API Error: 401 OAuth access token is invalid.',
			total_cost_usd: 0
		});
		expect(settle(structured, false)).toEqual({ kind: 'signed-out' });
		// a result with only the text says so in its first words
		const text = result({
			is_error: true,
			result: 'Failed to authenticate: this login reached its time limit and cannot be renewed.',
			total_cost_usd: 0
		});
		expect(settle(text, false)).toEqual({ kind: 'signed-out' });
	});

	it('names the stop of a result that is an error, or that has no structured output', () => {
		expect(
			settle(
				result({ is_error: true, subtype: 'error_max_budget_usd', total_cost_usd: 15.3 }),
				false
			)
		).toEqual({ kind: 'stopped', costUsd: 15.3, why: 'it reached its budget', failure: 'budget' });
		expect(settle(result({ is_error: true, subtype: 'error_max_turns' }), false)).toEqual({
			kind: 'stopped',
			costUsd: 1.25,
			why: 'it ended with error_max_turns',
			failure: 'lasting'
		});
		expect(settle(result({ structured_output: undefined }), false)).toEqual({
			kind: 'stopped',
			costUsd: 1.25,
			why: 'it gave no structured answer',
			failure: 'lasting'
		});
	});

	it("counts only a resumed Session's own run, by what Claude Code says it used since the last result", () => {
		const before = { costUsd: 0.00242, models: [] };
		expect(settle(result(runs[1]), false, before)).toEqual({
			kind: 'done',
			costUsd: 0.04845,
			models: [
				{
					model: SONNET,
					inputTokens: 2,
					outputTokens: 40,
					cacheReadTokens: 100,
					cacheWriteTokens: 50,
					costUsd: 0.04845
				}
			],
			output: { outcome: 'built' }
		});
	});

	it('takes what the Session had spent before off a resumed run that says nothing of its own use', () => {
		const before = {
			costUsd: 0.05087,
			models: [
				{
					model: HAIKU,
					inputTokens: 2,
					outputTokens: 5,
					cacheReadTokens: 100,
					cacheWriteTokens: 50,
					costUsd: 0.00242
				},
				{
					model: SONNET,
					inputTokens: 2,
					outputTokens: 40,
					cacheReadTokens: 100,
					cacheWriteTokens: 50,
					costUsd: 0.04845
				}
			]
		};
		// haiku did nothing this run, so only sonnet is named
		expect(settle(result(withoutSince(runs[2])), false, before)).toEqual({
			kind: 'done',
			costUsd: 0.003,
			models: [
				{
					model: SONNET,
					inputTokens: 2,
					outputTokens: 6,
					cacheReadTokens: 100,
					cacheWriteTokens: 50,
					costUsd: 0.003
				}
			],
			output: { outcome: 'built' }
		});
	});

	it("takes a resumed run's total as its own when it is below what the Session had spent before", () => {
		const before = { costUsd: 2, models: [] };
		expect(settle(result({ total_cost_usd: 0.5 }), false, before)).toMatchObject({
			kind: 'done',
			costUsd: 0.5
		});
	});

	it("takes a resumed run's figures as its own when a model's tokens are below what the Session had used, as on a login that did not carry its cost over", () => {
		const model = {
			model: SONNET,
			inputTokens: 2,
			outputTokens: 40,
			cacheReadTokens: 100,
			cacheWriteTokens: 50,
			costUsd: 0.04845
		};
		// more dollars than before, on fewer tokens read from the cache
		const modelUsage = { [SONNET]: { ...used(0.06, 60), cacheReadInputTokens: 0 } };
		const line = result({ total_cost_usd: 0.06, modelUsage });
		expect(settle(line, false, { costUsd: 0.04845, models: [model] })).toMatchObject({
			costUsd: 0.06,
			models: [{ model: SONNET, outputTokens: 60, costUsd: 0.06 }]
		});
	});

	it('counts only its own run in a resumed Session that stopped at its budget', () => {
		const line = result({ ...withoutSince(runs[1]), subtype: 'error_max_budget_usd' });
		expect(settle(line, false, { costUsd: 0.00242, models: [] })).toMatchObject({
			kind: 'stopped',
			costUsd: 0.04845,
			failure: 'budget'
		});
	});
});

const request = (over: Partial<SessionRequest> = {}): SessionRequest => ({
	cwd: '.',
	prompt: 'build it',
	schema: { type: 'object' },
	tools: ['Read', 'Bash'],
	settings: { permissions: { allow: ['Read'] } },
	budgetUsd: 15,
	minutes: 60,
	sessionId: '11111111-2222-4333-8444-555555555555',
	log: 'unused',
	allowApiKey: false,
	env: {},
	...over
});

describe('sessionArgs', () => {
	it('starts a restricted, headless session on its own settings and limits', () => {
		const args = sessionArgs(request({ model: 'sonnet', effort: 'high' }));
		expect(args.slice(0, 2)).toEqual(['-p', 'build it']);
		expect(args).toEqual(
			expect.arrayContaining(['--restricted', '--strict-mcp-config', '--verbose'])
		);
		const value = (flag: string) => args[args.indexOf(flag) + 1];
		expect(value('--output-format')).toBe('stream-json');
		expect(value('--tools')).toBe('Read,Bash');
		expect(JSON.parse(value('--settings') ?? '')).toEqual({ permissions: { allow: ['Read'] } });
		expect(value('--max-budget-usd')).toBe('15.00');
		expect(value('--session-id')).toBe('11111111-2222-4333-8444-555555555555');
		expect(value('--model')).toBe('sonnet');
		expect(value('--effort')).toBe('high');
		expect(args).not.toContain('--resume');
	});

	it('loads each plugin directory, which --restricted would not find on its own', () => {
		const args = sessionArgs(request({ plugins: ['/w/.claude', '/w/tools'] }));
		expect(args.filter((a, i) => args[i - 1] === '--plugin-dir')).toEqual([
			'/w/.claude',
			'/w/tools'
		]);
		expect(sessionArgs(request())).not.toContain('--plugin-dir');
	});

	it('resumes a session by its id in place of starting one', () => {
		const args = sessionArgs(request({ resume: 'abc' }));
		expect(args[args.indexOf('--resume') + 1]).toBe('abc');
		expect(args).not.toContain('--session-id');
	});
});

describe('runSession', () => {
	let dir: string;
	beforeEach(() => {
		dir = mkdtempSync(join(tmpdir(), 'nightjar-session-'));
	});
	afterEach(() => rmSync(dir, { recursive: true, force: true }));

	// a stand-in claude that prints the given lines, then sleeps for the given seconds
	function fake(lines: unknown[], sleep = 0): string {
		const path = join(dir, 'claude');
		const out = lines.map((l) => `echo '${JSON.stringify(l)}'`).join('\n');
		writeFileSync(path, `#!/bin/sh\n${out}\nsleep ${String(sleep)}\n`);
		chmodSync(path, 0o755);
		return path;
	}

	it('keeps every line in the log and settles on the result', async () => {
		const command = fake([init(), result()]);
		const log = join(dir, 'run.jsonl');
		const got = await runSession(request({ cwd: dir, log }), command);
		expect(got).toEqual({
			kind: 'done',
			costUsd: 1.25,
			output: { outcome: 'built' },
			effort: 'default',
			sessionId: '11111111-2222-4333-8444-555555555555'
		});
		// Nightjar's prompt line, then Claude Code's two
		expect(readFileSync(log, 'utf8').trim().split('\n')).toHaveLength(3);
	});

	it('writes the prompt it was given at the start of each process, before what Claude Code prints', async () => {
		const log = join(dir, 'run.jsonl');
		await runSession(request({ cwd: dir, log }), fake([init(), result()]));
		await runSession(request({ cwd: dir, log, prompt: 'fix it' }), fake([init(), result()]));
		const lines = readFileSync(log, 'utf8')
			.trim()
			.split('\n')
			.map((l) => z.looseObject({ type: z.string() }).parse(JSON.parse(l)));
		expect(lines.map((l) => l.type)).toEqual([
			'nightjar',
			'system',
			'result',
			'nightjar',
			'system',
			'result'
		]);
		expect(lines[0]).toEqual({ type: 'nightjar', subtype: 'prompt', prompt: 'build it' });
		expect(lines[3]).toEqual({ type: 'nightjar', subtype: 'prompt', prompt: 'fix it' });
	});

	it('says which effort it started the Session with, and `default` where none was named', async () => {
		const log = join(dir, 'run.jsonl');
		const named = await runSession(
			request({ cwd: dir, log, effort: 'high' }),
			fake([init(), result()])
		);
		expect(named).toMatchObject({ kind: 'done', effort: 'high' });
		const stopped = await runSession(
			request({ cwd: dir, log, effort: 'low' }),
			fake([init(), result({ is_error: true, subtype: 'error_during_execution' })])
		);
		expect(stopped).toMatchObject({ kind: 'stopped', effort: 'low' });
	});

	it("hands each window reading of the Session's limit events to onReading, and a warning to onLimit as well", async () => {
		const five = { rateLimitType: 'five_hour', resetsAt: 1793390400 };
		const event = (info: Record<string, unknown>) => ({
			type: 'rate_limit_event',
			rate_limit_info: info
		});
		const command = fake([
			init(),
			event({ status: 'allowed', utilization: 0.5, ...five }),
			event({ status: 'allowed_warning', utilization: 0.91, ...five }),
			event({ status: 'allowed' }),
			result()
		]);
		const readings: unknown[] = [];
		const warnings: unknown[] = [];
		const got = await runSession(
			request({
				cwd: dir,
				log: join(dir, 'run.jsonl'),
				onReading: (r) => readings.push(r),
				onLimit: (r) => warnings.push(r)
			}),
			command
		);
		expect(got.kind).toBe('done');
		expect(readings).toEqual([
			{ window: 'fiveHour', fill: 50, resetsAt: 1793390400 },
			{ window: 'fiveHour', fill: 91, resetsAt: 1793390400 }
		]);
		expect(warnings).toEqual([{ window: 'fiveHour', fill: 91, resetsAt: 1793390400 }]);
	});

	describe('a limit event that moves the login into paid overage', () => {
		const using = {
			type: 'rate_limit_event',
			rate_limit_info: {
				status: 'allowed',
				isUsingOverage: true,
				rateLimitType: 'five_hour',
				utilization: 1,
				resetsAt: 1793390400
			}
		};

		it('ends the Session as the overage limit, with its reset, unless useOverage lets it go on', async () => {
			const command = fake([init(), using, result()], 5);
			const told: unknown[] = [];
			const got = await runSession(
				request({ cwd: dir, log: join(dir, 'run.jsonl'), onOverage: (r) => told.push(r) }),
				command
			);
			expect(got).toEqual({
				kind: 'rate-limited',
				resetsAt: 1793390400,
				limit: 'overage',
				window: 'fiveHour',
				fill: 100,
				sessionId: '11111111-2222-4333-8444-555555555555'
			});
			// nothing is spent past the plan, so nothing is said of spending
			expect(told).toEqual([]);
		});

		it('goes on with useOverage, and tells onOverage each reading of spending past the plan', async () => {
			const command = fake([init(), using, result()]);
			const told: unknown[] = [];
			const got = await runSession(
				request({
					cwd: dir,
					log: join(dir, 'run.jsonl'),
					useOverage: true,
					onOverage: (r) => told.push(r)
				}),
				command
			);
			expect(got.kind).toBe('done');
			expect(told).toEqual([{ window: 'fiveHour', fill: 100, resetsAt: 1793390400 }]);
		});
	});
	// Claude Code reports a resumed Session's whole cost so far in its result line; the ledger must hold each dollar once.
	it.each([
		['says what each run used since the last result', (run: (typeof runs)[number]) => run],
		['says only what the whole Session used', withoutSince]
	])(
		'records each dollar of a Session it resumes twice once, the second time on another login, when Claude Code %s',
		async (_, line) => {
			const log = join(dir, '.factory', 'logs', 's-1.jsonl');
			const resumes: Partial<SessionRequest>[] = [
				{},
				{ resume: 's-1' },
				{ resume: 's-1', transcript: join(dir, '.claude-work', 'projects', 'p', 's-1.jsonl') }
			];
			const spend = memorySpend();
			const morning = new Date(2026, 9, 30, 8);
			for (const [i, run] of runs.entries()) {
				const command = fake([init(), result(line(run))]);
				const req = request({ cwd: dir, log, ...resumes[i] });
				const got = await runSession(req, command);
				if (got.kind !== 'done') throw new Error(`run ${String(i + 1)} did not finish`);
				spend.record({
					at: morning.toISOString(),
					repo: 'o/app',
					feature: '1',
					ticket: '2',
					branch: 'factory/1-a',
					step: i === 0 ? 'build' : 'fix',
					session: 's-1',
					costUsd: got.costUsd,
					outcome: 'built',
					...sessionFactsOf(got)
				});
			}
			const cost = buildCost(spend.entries());
			expect(spend.today(morning)).toBeCloseTo(0.05387, 10);
			expect(cost.usd).toBeCloseTo(0.05387, 10);
			expect(cost.models.map((m) => [m.model, m.costUsd, m.outputTokens])).toEqual([
				[SONNET, expect.closeTo(0.05145, 10), 46],
				[HAIKU, 0.00242, 5]
			]);
		}
	);

	it('runs every session with a one-hour prompt cache', async () => {
		const path = join(dir, 'claude');
		writeFileSync(path, '#!/bin/sh\necho "$CLAUDE_CODE_PROMPT_CACHE_TTL" > ttl.txt\n');
		chmodSync(path, 0o755);
		await runSession(request({ cwd: dir, log: join(dir, 'run.jsonl') }), path);
		expect(readFileSync(join(dir, 'ttl.txt'), 'utf8').trim()).toBe('1h');
	});

	// The first real run died here: its Transcript's open error escaped every catch and left the Feature agent-working.
	it('makes the folder of its Transcript', async () => {
		const command = fake([init(), result()]);
		const log = join(dir, '.factory', 'logs', 'run.jsonl');
		const got = await runSession(request({ cwd: dir, log }), command);
		expect(got.kind).toBe('done');
		expect(readFileSync(log, 'utf8').trim().split('\n')).toHaveLength(3);
	});

	it('stops a session that runs past its minutes', async () => {
		const command = fake([init()], 30);
		const got = await runSession(
			request({ cwd: dir, log: join(dir, 'run.jsonl'), minutes: 0.01 }),
			command
		);
		expect(got).toMatchObject({
			kind: 'stopped',
			why: 'it ran past 0.01 minutes',
			failure: 'budget'
		});
	});

	it('names the exit of a session that ends with no result', async () => {
		const command = fake([init()]);
		const got = await runSession(request({ cwd: dir, log: join(dir, 'run.jsonl') }), command);
		expect(got).toMatchObject({
			kind: 'stopped',
			why: 'claude exited with code 0 and no result',
			failure: 'lasting'
		});
	});

	it('calls an exit with no result and an overload on its last line a passing failure', async () => {
		const path = join(dir, 'claude');
		writeFileSync(path, "#!/bin/sh\necho 'API Error: 529 overloaded_error' >&2\nexit 1\n");
		chmodSync(path, 0o755);
		const got = await runSession(request({ cwd: dir, log: join(dir, 'run.jsonl') }), path);
		expect(got).toMatchObject({ kind: 'stopped', failure: 'passing' });
	});

	describe('a resume', () => {
		const words = { type: 'assistant', message: { model: SONNET, content: [] } };
		const apiError = { type: 'assistant', message: { model: '<synthetic>', content: [] } };
		const broken = result({ is_error: true, subtype: 'error_during_execution' });
		const resume = (command: string, over: Partial<SessionRequest> = { resume: 's-1' }) =>
			runSession(request({ cwd: dir, log: join(dir, 'run.jsonl'), ...over }), command);

		it('that fails before the agent says anything says the Session could not be resumed', async () => {
			expect(await resume(fake([init(), broken]))).toMatchObject({ notResumed: true });
			// Claude Code's own line for an API error is not the agent's
			expect(await resume(fake([init(), apiError, broken]))).toMatchObject({ notResumed: true });
		});

		it('that fails later, on a passing fault or in a new Session says no such thing', async () => {
			expect(await resume(fake([init(), words, broken]))).not.toHaveProperty('notResumed');
			const passing = result({ is_error: true, result: 'API Error: 529 Overloaded' });
			expect(await resume(fake([init(), passing]))).not.toHaveProperty('notResumed');
			expect(await resume(fake([init(), broken]), {})).not.toHaveProperty('notResumed');
		});

		it('is not taken for a passing fault by a number in the path Claude Code repeats', async () => {
			const transcript = '/home/ann/.claude-work/projects/-w-512-one-escape/s-1.jsonl';
			const path = join(dir, 'claude');
			writeFileSync(path, `#!/bin/sh\necho 'No conversation found: ${transcript}' >&2\nexit 1\n`);
			chmodSync(path, 0o755);
			expect(await resume(path, { resume: 's-1', transcript })).toMatchObject({
				failure: 'lasting',
				notResumed: true,
				why: 'claude exited with code 1 and no result: No conversation found: s-1'
			});
		});
	});

	it('settles as signed out when claude says on stderr that it failed to authenticate', async () => {
		const path = join(dir, 'claude');
		const line = JSON.stringify(result({ is_error: true, total_cost_usd: 0 }));
		writeFileSync(
			path,
			`#!/bin/sh\necho 'Failed to authenticate: this login reached its time limit and cannot be renewed.' >&2\necho '${line}'\n`
		);
		chmodSync(path, 0o755);
		const got = await runSession(request({ cwd: dir, log: join(dir, 'run.jsonl') }), path);
		expect(got).toEqual({ kind: 'signed-out', sessionId: '11111111-2222-4333-8444-555555555555' });
	});

	it('keeps the reason of a result that named one, whatever stderr says of the login', async () => {
		const path = join(dir, 'claude');
		const line = JSON.stringify(
			result({ is_error: true, subtype: 'error_max_turns', total_cost_usd: 1.2 })
		);
		writeFileSync(
			path,
			`#!/bin/sh\necho 'Failed to authenticate. API Error: 401' >&2\necho '${line}'\n`
		);
		chmodSync(path, 0o755);
		const got = await runSession(request({ cwd: dir, log: join(dir, 'run.jsonl') }), path);
		expect(got).toMatchObject({ kind: 'stopped', why: 'it ended with error_max_turns' });
	});

	it('settles as signed out when claude exits with no result after failing to authenticate', async () => {
		const path = join(dir, 'claude');
		writeFileSync(path, "#!/bin/sh\necho 'Failed to authenticate. API Error: 401' >&2\nexit 1\n");
		chmodSync(path, 0o755);
		const got = await runSession(request({ cwd: dir, log: join(dir, 'run.jsonl') }), path);
		expect(got.kind).toBe('signed-out');
	});

	it('calls a claude that cannot start a passing failure', async () => {
		const got = await runSession(
			request({ cwd: dir, log: join(dir, 'run.jsonl') }),
			join(dir, 'missing')
		);
		expect(got).toMatchObject({ kind: 'stopped', failure: 'passing' });
	});
});

describe('a Session one of several logins keeps', () => {
	let home: string;
	let own: string;
	let work: string;
	beforeEach(() => {
		home = mkdtempSync(join(tmpdir(), 'nightjar-sessions-'));
		own = join(home, '.claude');
		work = join(home, '.claude-work');
	});
	afterEach(() => rmSync(home, { recursive: true, force: true }));

	const keep = (config: string, project: string, id: string) => {
		const folder = join(config, 'projects', project);
		mkdirSync(folder, { recursive: true });
		const file = join(folder, `${id}.jsonl`);
		writeFileSync(file, '{}\n');
		return file;
	};

	it('is found under any project of any of the folders', () => {
		const file = keep(work, '-w-1-one-escape', 's-1');
		expect(transcriptOf('s-1', [work])).toBe(file);
		expect(transcriptOf('s-1', [own, work])).toBe(file);
	});

	it('is not found when it was made on another machine, or by a login not looked at', () => {
		keep(work, '-w-1-one-escape', 's-1');
		expect(transcriptOf('s-2', [own, work])).toBeNull();
		expect(transcriptOf('s-1', [own])).toBeNull();
	});

	it('is looked up only by a plain id, in every folder, as a trailer is text a person can write', () => {
		for (const config of [own, work]) {
			keep(config, '-w', 's-1');
			writeFileSync(join(config, 'secret.jsonl'), '{}\n');
		}
		expect(transcriptOf('../../secret', [own, work])).toBeNull();
		expect(transcriptOf('', [own, work])).toBeNull();
		expect(resumeName('../../secret', own, [work])).toBeNull();
	});

	it('is resumed by its id on the login that keeps it, and by its path on another', () => {
		const file = keep(work, '-w', 's-1');
		expect(resumeName('s-1', work, [own, work])).toBe('s-1');
		expect(resumeName('s-1', own, [own, work])).toBe(file);
		expect(resumeName('s-2', own, [own, work])).toBeNull();
	});

	// what `--resume` is given for a Session on the login of `config`, looked up over both logins
	const resumed = async (config: string, over: Partial<SessionRequest> = { resume: 's-1' }) => {
		let given: SessionRequest | undefined;
		const session = resumedAcross(
			(req) => {
				given = req;
				return Promise.resolve({ kind: 'signed-out', sessionId: req.sessionId });
			},
			[own, work]
		);
		await session(request({ env: { CLAUDE_CONFIG_DIR: config }, ...over }));
		const args = sessionArgs(defined(given, 'request'));
		return args[args.indexOf('--resume') + 1];
	};

	it('is resumed each time by what the login that runs it needs, whichever that is', async () => {
		const file = keep(work, '-w', 's-1');
		expect(await resumed(own)).toBe(file);
		// Claude Code went on writing in the same file, so the next resume there needs the path again
		expect(await resumed(own)).toBe(file);
		expect(await resumed(work)).toBe('s-1');
	});

	it('is asked for by its id when no login keeps it', async () => {
		expect(await resumed(own)).toBe('s-1');
	});
});

describe('heldSession', () => {
	const morning = new Date(2026, 9, 30, 8);
	const req = fromPartial<SessionRequest>({ budgetUsd: 10, sessionId: 's-2' });

	const spent = (spend: ReturnType<typeof memorySpend>, costUsd: number) =>
		spend.record({
			at: morning.toISOString(),
			repo: 'o/r',
			feature: '1',
			ticket: null,
			branch: 'factory/1-a',
			step: 'build',
			session: 's-0',
			costUsd,
			outcome: 'built'
		});
	// a stand-in Session that runs until `end` is called, having spent `costUsd`
	const slow = (spend: ReturnType<typeof memorySpend>) => {
		const ends: ((costUsd: number) => void)[] = [];
		const run = (r: SessionRequest): Promise<SessionResult> =>
			new Promise((resolve) => {
				ends.push((costUsd) => {
					spent(spend, costUsd);
					resolve({ kind: 'done', costUsd, output: {}, sessionId: r.sessionId });
				});
			});
		return { run, ends };
	};
	const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

	it('holds its cap while it runs, and starts a Session the day has no room for beside another Slot only once that one ends', async () => {
		const spend = memorySpend();
		spent(spend, 45);
		const { run, ends } = slow(spend);
		const session = heldSession(
			run,
			spend,
			() => morning,
			() => 60
		);
		// two Slots start a $10 Session at once, at $45 of $60: the first fits, the second waits rather than pause the run
		const first = session({ ...req, sessionId: 's-1' });
		const second = session(req);
		await settled();
		expect(ends).toHaveLength(1);
		// the first ends having spent $2, gives its cap back, and the second starts
		ends[0]?.(2);
		expect(await first).toMatchObject({ kind: 'done' });
		await settled();
		expect(ends).toHaveLength(2);
		ends[1]?.(1);
		expect(await second).toMatchObject({ kind: 'done', sessionId: 's-2' });
	});

	// the build writes a Session's ledger line after the Session returns, so the cap must stay counted until the line is there
	it('keeps counting what a Session spent until its ledger line is written, so a waiting Session does not start on dollars already spent', async () => {
		const spend = memorySpend();
		spent(spend, 35);
		const ends: ((costUsd: number) => void)[] = [];
		const run = (r: SessionRequest): Promise<SessionResult> =>
			new Promise((resolve) => {
				// no ledger line here: the caller writes it later
				ends.push((costUsd) =>
					resolve({ kind: 'done', costUsd, output: {}, sessionId: r.sessionId })
				);
			});
		const session = heldSession(
			run,
			spend,
			() => morning,
			() => 60
		);
		// $35 of $60: two $10 Sessions fit, the third waits
		const a = session({ ...req, sessionId: 's-a' });
		const b = session({ ...req, sessionId: 's-b' });
		const c = session({ ...req, sessionId: 's-c' });
		await settled();
		expect(ends).toHaveLength(2);
		// the first ends having spent $9, its line not yet in the ledger: $35 + $9 + the second's $10 leaves no room for $10
		ends[0]?.(9);
		await a;
		await settled();
		expect(ends).toHaveLength(2);
		// its line lands, and the count is the same: the third still waits
		spend.record({
			at: morning.toISOString(),
			repo: 'o/r',
			feature: '1',
			ticket: null,
			branch: 'factory/1-a',
			step: 'build',
			session: 's-a',
			costUsd: 9,
			outcome: 'built'
		});
		await settled();
		expect(ends).toHaveLength(2);
		ends[1]?.(1);
		await b;
		await settled();
		// the second gave back its cap with its line still to come, and nothing runs beside the third now
		expect(ends).toHaveLength(3);
		ends[2]?.(1);
		expect(await c).toMatchObject({ kind: 'done', sessionId: 's-c' });
	});

	it('starts no Session once the day it waited on is spent, nor once the run stops', async () => {
		const spend = memorySpend();
		spent(spend, 45);
		const { run, ends } = slow(spend);
		const session = heldSession(
			run,
			spend,
			() => morning,
			() => 60
		);
		const first = session({ ...req, sessionId: 's-1' });
		const second = session(req);
		await settled();
		// the first spends the rest of the day
		ends[0]?.(15);
		await first;
		expect(await second).toMatchObject({ kind: 'day-over', sessionId: 's-2' });
		expect(ends).toHaveLength(1);

		const fresh = memorySpend();
		spent(fresh, 45);
		const other = slow(fresh);
		const held = heldSession(
			other.run,
			fresh,
			() => morning,
			() => 60
		);
		void held({ ...req, sessionId: 's-1' });
		const stop = new AbortController();
		const waiting = held({ ...req, signal: stop.signal });
		await settled();
		stop.abort();
		expect(await waiting).toMatchObject({ kind: 'day-over' });
		expect(other.ends).toHaveLength(1);
		other.ends[0]?.(1);
	});

	it('holds a Session that waits to the Daily limit as it is when it looks again, and lets the one that runs finish (docs/adr/0067)', async () => {
		const spend = memorySpend();
		spent(spend, 45);
		const { run, ends } = slow(spend);
		let dailyUsd = 60;
		const session = heldSession(
			run,
			spend,
			() => morning,
			() => dailyUsd
		);
		const first = session({ ...req, sessionId: 's-1' });
		const second = session(req);
		await settled();
		// lowered below what is spent already
		dailyUsd = 40;
		ends[0]?.(2);
		expect(await first).toMatchObject({ kind: 'done' });
		expect(await second).toMatchObject({ kind: 'day-over', sessionId: 's-2' });
		expect(ends).toHaveLength(1);
	});
});
