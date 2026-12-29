import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { holds } from '../src/fakes/property.js';
import { citedNumbers, gaps, linkedFiles, misnamed, repeated } from './adr-numbers.js';

const slug = fc.stringMatching(/^[a-z0-9_][a-z0-9_-]{0,20}$/);
// an issue's or a Ticket's number: most near today's, some far past four digits
const issue = fc.oneof(fc.integer({ min: 1000, max: 20_000 }), fc.integer({ min: 1000, max: 1e9 }));
const sequential = fc.integer({ min: 1, max: 999 });
const file = (n: number, name: string) => `${String(n).padStart(4, '0')}-${name}.md`;
const record = fc.tuple(fc.oneof(sequential, issue), slug);

describe('an ADR number', () => {
	it('is taken twice exactly where two files have one', async () => {
		await holds(
			fc.property(fc.array(record), (records) => {
				const numbers = records.map(([n]) => n);
				const twice = numbers.length - new Set(numbers).size;
				expect(repeated(records.map(([n, s]) => file(n, s)))).toHaveLength(twice);
			})
		);
	});

	it('is read back whole from a citation and from a link', async () => {
		await holds(
			fc.property(
				record,
				fc.constantFrom('ADR ', 'ADR-', 'docs/adr/'),
				fc.constantFrom('', ' ', '.', ')', '`', '\n'),
				([n, name], cite, after) => {
					const written = file(n, name);
					const number = written.slice(0, written.indexOf('-'));
					expect(citedNumbers(`see ${cite}${number}${after}`)).toEqual([number]);
					expect(linkedFiles(`[it](docs/adr/${written})${after}`)).toEqual([written]);
				}
			)
		);
	});

	it('is one every record has', async () => {
		await holds(
			fc.property(record, slug, ([n, name], other) => {
				expect(misnamed([file(n, name)])).toEqual([]);
				// no number, one not padded to four digits, and none above zero
				const bad = [`new-${other}.md`, `${String(n % 1000)}-${other}.md`, `0000-${other}.md`];
				expect(misnamed([file(n, name), ...bad])).toEqual(bad);
			})
		);
	});

	it('leaves a gap exactly where a sequential one is missing', async () => {
		await holds(
			fc.property(
				fc.uniqueArray(sequential),
				fc.array(issue),
				fc.boolean(),
				(old, issued, first) => {
					const files = [...(first ? issued : []), ...old, ...(first ? [] : issued)].map((n) =>
						file(n, 'a')
					);
					const missing = gaps(files);
					const last = Math.max(0, ...old);
					expect([...missing, ...old].sort((a, b) => a - b)).toEqual(
						Array.from({ length: last }, (_, i) => i + 1)
					);
				}
			)
		);
	});
});
