import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { holds } from './fakes/property.js';
import { failedChecksHtml } from './ui-drawer.js';

// a name as a Code host may give it: anything, markup and character references included
const name = fc.oneof(
	fc.string({ unit: 'binary' }),
	fc.string({ unit: fc.constantFrom('<', '>', '&', '"', "'", '#', ';', '/', 'a', ' ', '\n') })
);
const failed = fc.array(
	fc.record({
		check: name,
		job: fc.oneof(fc.constant(''), name),
		step: fc.oneof(fc.constant(''), name)
	}),
	{ minLength: 1, maxLength: 30, size: 'max' }
);
const head = fc.stringMatching(/^[0-9a-f]{40}$/);

// text as a browser reads it
const read = (markup: string) =>
	markup.replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)));

describe('failedChecksHtml', () => {
	it('draws one row for each failed check, in order, whose names read back as they were', async () => {
		await holds(
			fc.property(failed, head, fc.boolean(), (checks, commit, nightjarHead) => {
				const drawn = String(failedChecksHtml({ failed: checks, head: commit, nightjarHead }));
				const rows = [
					...drawn.matchAll(
						/<li><span>([^<>]*)<\/span>(?:<span class="diwhere">([^<>]*)<\/span>)?<\/li>/g
					)
				].map((row) => [read(row[1] ?? ''), read(row[2] ?? '')]);
				expect(rows).toEqual(
					checks.map(({ check, job, step }) => [
						check,
						[job && `Job ${job}`, step && `Step ${step}`].filter(Boolean).join(' · ')
					])
				);
				// no name opened a tag of its own: every row is one of those above, and no other element came in
				expect(drawn.split('<li>')).toHaveLength(checks.length + 1);
				expect(new Set([...drawn.matchAll(/<\/?([a-z0-9]+)/g)].map((tag) => tag[1]))).toEqual(
					new Set([
						'section',
						'h3',
						'small',
						'code',
						'ul',
						'li',
						'span',
						...(nightjarHead ? [] : ['p'])
					])
				);
				expect(/<code>([^<]*)<\/code>/.exec(drawn)?.[1]).toBe(commit.slice(0, 7));
				expect(drawn.includes("is not Nightjar's")).toBe(!nightjarHead);
			})
		);
	});
});
