import { Worker } from 'node:worker_threads';
import { afterEach, describe, expect, it } from 'vitest';
import { guardedPattern } from './guarded-lines.js';

const inTest = (text: string) => guardedPattern(text, true);
const inCode = (text: string) => guardedPattern(text, false);

describe('a line that can be read two ways', () => {
	it.each([
		['`.skip(`adds $a`, fn)', '.skip('],
		['`.only(`adds $a`, fn)', '.only('],
		["${1} | ${'b'} `.skip(`adds $a`, fn)", '.skip('],
		["`.skip('adds', fn)", '.skip('],
		['`; const a = 1; // eslint-disable-line -- `why`', 'eslint-disable']
	])('trips after a backtick that closes a template from a line above: %s', (text, pattern) => {
		expect(inTest(text)).toBe(pattern);
		expect(inCode(text)).toBe(pattern);
	});

	it.each(['const s = `@ts-ignore`;', "x = '`'; y = '.skip('", '`; const s = "it.skip(1)";'])(
		'does not trip where both readings leave the pattern in quotes: %s',
		(text) => {
			expect(inTest(text)).toBeUndefined();
		}
	);
});

describe('a quote in a regex literal', () => {
	it.each([
		"return /'/.test(s); // eslint-disable-line -- 'why'",
		"if (typeof /'/ === 'x') y(); // eslint-disable-line -- 'why'",
		"if (ok) /'/.exec(s); // eslint-disable-line -- 'why'",
		"const a = 'b' + /'/.source; // eslint-disable-line -- 'why'"
	])('opens nothing: %s', (text) => {
		expect(inTest(text)).toBe('eslint-disable');
	});

	it.each(["x = (a + b) / c; s = '@ts-ignore' + '/';", "x = o.in / c; s = '@ts-ignore' + '/';"])(
		'is not looked for after a division: %s',
		(text) => {
			expect(inTest(text)).toBeUndefined();
		}
	);
});

describe('a quote in a block comment', () => {
	it.each([
		'/** Counts `eslint-disable` lines. */',
		"/* it's what '@ts-ignore' does */ run();",
		'/* "it.skip(1)" */ const a = 1;'
	])('leaves out the text it pairs around: %s', (text) => {
		expect(inTest(text)).toBeUndefined();
		expect(inCode(text)).toBeUndefined();
	});

	it.each([
		'/* eslint-disable no-console -- the "old" one */',
		"/* 'a' */ run(); // eslint-disable-line -- it's 'b'",
		"/* a lone ' */ run('a'); /* eslint-disable */ // '"
	])('hides nothing outside the pair: %s', (text) => {
		expect(inTest(text)).toBe('eslint-disable');
	});
});

describe('.skip( and .only( outside a test file', () => {
	it.each([
		"(it as any).skip('x')",
		"(ok ? it : test).skip('x')",
		"(a < b ? it : queue).skip('x')",
		"((it) as any).skip('x')",
		"(<any>it).skip('x')",
		"(it.each(rows) as any)('a').skip('x')",
		"if (ok) (it as any).skip('x')",
		"return (it as any).skip('x')",
		"const run = (it as any).skip('x')",
		"it!.skip('x')",
		"(it as any)!.skip('x')"
	])('count on brackets that group a test function: %s', (text) => {
		expect(inCode(text)).toBe('.skip(');
	});

	it.each([
		'queue(it).skip(1);',
		'(await queue(it)).skip(1);',
		'queue<Row>(it).skip(1);',
		'Array.of(it).skip(1);',
		'queue?.(it).skip(1);',
		'(ok ? queue : other).skip(1);',
		'rows.map((it) => queue.skip(it));'
	])('do not count on a call that is handed one: %s', (text) => {
		expect(inCode(text)).toBeUndefined();
	});

	it.each([
		"] as const).skip('x')",
		"] satisfies Row[]).skip('x')",
		"}, rows).skip('x')",
		".each(rows).skip('x')",
		"\t?.each<Row>(rows).skip('x')",
		">(rows).skip('x')",
		"it.each([/[(]/]).skip('x')",
		"it.each(rows.filter((r) => r.a < 1)).skip('x')",
		"it.each<() => void>(rows).skip('x')"
	])('count on a chain of a test function, or one from a line above: %s', (text) => {
		expect(inCode(text)).toBe('.skip(');
	});

	it.each([
		'} else signedOut.skip(name);',
		'}); queue.skip(1);',
		'(await queue).skip(1);',
		'...queue.skip(1),',
		'if (a < b) queue.skip(1);',
		'queue(/[)]/).skip(1);',
		'it(queue.skip(1));'
	])("do not count on the code's own object: %s", (text) => {
		expect(inCode(text)).toBeUndefined();
	});

	it('names the one that is a test, not another method before it', () => {
		expect(inCode("queue.skip(1); it.only('x')")).toBe('.only(');
	});
});

// Each read runs in a worker, so a pattern that is not linear outlasts the runner's time for the spec and fails it, where on this thread it would stall the whole run; the worker is ended after each spec.
const LONG_MS = 10_000;
const workers: Worker[] = [];
afterEach(async () => {
	await Promise.all(workers.splice(0).map((w) => w.terminate()));
});
function inWorker(line: string): Promise<unknown> {
	const worker = new Worker(
		`import { workerData, parentPort } from 'node:worker_threads';
		const { guardedPattern } = await import(workerData.url);
		parentPort.postMessage(guardedPattern(workerData.line, false));`,
		{ eval: true, workerData: { url: new URL('./guarded-lines.ts', import.meta.url).href, line } }
	);
	workers.push(worker);
	return new Promise((resolve, reject) => {
		worker.once('message', resolve);
		worker.once('error', reject);
	});
}

describe('a very long line', () => {
	it.each([
		...["'", '"', '`', '/*', '/', '(', 'it[', 'it(', ' ', '\\', "'a", 'it.a', '= /', ') /', '<'],
		...['q.skip(', 'q<', '(it<', "/*'*/", "/*'a"]
	])('of %j is read in time', { timeout: LONG_MS }, async (piece) => {
		const long = piece.repeat(Math.ceil(20_000 / piece.length));
		expect(await inWorker(`${long} // eslint-disable`)).toBe('eslint-disable');
	});

	it('of quoted text, millions of characters, is read in time', { timeout: LONG_MS }, async () => {
		const data = `'${'a\\n'.repeat(3_000_000)} @ts-ignore'`;
		expect(await inWorker(`const data = ${data}; // eslint-disable`)).toBe('eslint-disable');
	});
});
