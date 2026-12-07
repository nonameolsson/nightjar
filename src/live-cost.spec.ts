// What a running Session has cost so far, estimated from the usage its Transcript reports, over temporary Transcripts.
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { forgetLogsExcept, liveUsd, usdOf } from './live-cost.js';

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'live-cost-'));
});
afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

const M = 1_000_000;
const assistant = (id: string, model: string, usage: Record<string, number>, text = 'x') =>
	JSON.stringify({
		type: 'assistant',
		message: { id, model, usage, content: [{ type: 'text', text }] }
	});

describe('usdOf', () => {
	it('prices input, output, cache writes and cache reads by the model', () => {
		expect(
			usdOf('claude-opus-5-5', {
				input_tokens: M,
				output_tokens: M,
				cache_creation_input_tokens: M,
				cache_read_input_tokens: M
			})
		).toBeCloseTo(4 + 20 + 5 + 0.2);
		expect(usdOf('claude-sonnet-5-5', { input_tokens: M, cache_read_input_tokens: M })).toBeCloseTo(
			2 + 0.1
		);
		expect(usdOf('claude-haiku-5-5', { output_tokens: M })).toBeCloseTo(0.5);
		expect(usdOf('claude-fable-5-2', { input_tokens: M, output_tokens: M })).toBeCloseTo(48);
	});

	it('reads a model named with a context suffix as the model', () => {
		expect(usdOf('claude-opus-5-5[1m]', { output_tokens: M })).toBeCloseTo(20);
	});

	it('reads a model named with a trailing date as the undated model', () => {
		expect(usdOf('claude-haiku-4-5-20251001', { output_tokens: M })).toBeCloseTo(5);
		expect(usdOf('claude-opus-5-5-20260101[1m]', { output_tokens: M })).toBeCloseTo(20);
	});

	it('is null for a model it has no price for', () => {
		expect(usdOf('claude-unknown-9', { output_tokens: M })).toBeNull();
	});
});

describe('liveUsd', () => {
	it('sums each message once, by the last usage the log gives it, whatever else the log holds', () => {
		const log = join(dir, 's.jsonl');
		writeFileSync(
			log,
			[
				JSON.stringify({ type: 'system', subtype: 'init' }),
				// a message of two blocks is logged twice, with its usage both times
				assistant('m1', 'claude-opus-5-5', { input_tokens: M / 2, output_tokens: 0 }),
				assistant('m1', 'claude-opus-5-5', { input_tokens: M / 2, output_tokens: M / 10 }),
				'not json',
				JSON.stringify({ type: 'user', message: { content: [] } }),
				// a Helper's message counts too, on its own model
				assistant('m2', 'claude-haiku-5-5', { output_tokens: M })
			].join('\n') + '\n'
		);
		expect(liveUsd(log)).toBeCloseTo(2 + 2 + 0.5);
	});

	it('reads a log again once it grows', () => {
		const log = join(dir, 's.jsonl');
		writeFileSync(log, assistant('m1', 'claude-opus-5-5', { output_tokens: M }) + '\n');
		expect(liveUsd(log)).toBeCloseTo(20);
		appendFileSync(log, assistant('m2', 'claude-opus-5-5', { output_tokens: M }) + '\n');
		expect(liveUsd(log)).toBeCloseTo(40);
	});

	it('leaves out a message on a model it has no price for', () => {
		const log = join(dir, 's.jsonl');
		writeFileSync(
			log,
			[
				assistant('m1', 'claude-unknown-9', { output_tokens: M }),
				assistant('m2', 'claude-opus-5-5', { output_tokens: M })
			].join('\n')
		);
		expect(liveUsd(log)).toBeCloseTo(20);
	});

	it('drops a log from the cache once it is not kept, and only logs in its folder', () => {
		const log = join(dir, 's.jsonl');
		const other = mkdtempSync(join(tmpdir(), 'live-cost-other-'));
		const elsewhere = join(other, 's.jsonl');
		// same size, different cost: a cached read gives the old cost, a fresh one the new
		const cheap = assistant('m1', 'claude-opus-5-5', { output_tokens: M });
		const dear = assistant('m1', 'claude-opus-5-5', { output_tokens: 2 * M });
		expect(cheap.length).toBe(dear.length);
		writeFileSync(log, cheap);
		writeFileSync(elsewhere, cheap);
		expect(liveUsd(log)).toBeCloseTo(20);
		expect(liveUsd(elsewhere)).toBeCloseTo(20);
		writeFileSync(log, dear);
		writeFileSync(elsewhere, dear);
		forgetLogsExcept(dir, new Set());
		expect(liveUsd(log)).toBeCloseTo(40);
		expect(liveUsd(elsewhere)).toBeCloseTo(20);
		rmSync(other, { recursive: true, force: true });
	});

	it('keeps a log in the cache that is kept', () => {
		const log = join(dir, 's.jsonl');
		writeFileSync(log, assistant('m1', 'claude-opus-5-5', { output_tokens: M }));
		expect(liveUsd(log)).toBeCloseTo(20);
		writeFileSync(log, assistant('m1', 'claude-opus-5-5', { output_tokens: 2 * M }));
		forgetLogsExcept(dir, new Set([log]));
		expect(liveUsd(log)).toBeCloseTo(20);
	});

	// a Quick round or a fix round resumes a Session, adding to its Transcript; the runs before it are in the ledger
	it('counts only the run in flight, after the last result line of the Transcript', () => {
		const log = join(dir, 's.jsonl');
		const result = JSON.stringify({ type: 'result', subtype: 'success', total_cost_usd: 20 });
		writeFileSync(
			log,
			[assistant('m1', 'claude-opus-5-5', { output_tokens: M }), result, ''].join('\n')
		);
		expect(liveUsd(log)).toBe(0);
		appendFileSync(log, assistant('m2', 'claude-opus-5-5', { output_tokens: M }) + '\n');
		expect(liveUsd(log)).toBeCloseTo(20);
	});

	it('is 0 for a Session that has written no log yet', () => {
		expect(liveUsd(join(dir, 'missing.jsonl'))).toBe(0);
	});
});
