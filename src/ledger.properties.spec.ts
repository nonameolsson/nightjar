import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as fc from 'fast-check';
import { afterAll, describe, expect, it } from 'vitest';
import { holds } from './fakes/property.js';
import { readEntries, record } from './ledger.js';
import type { Entry, Fingerprint } from './spend.js';

const dir = mkdtempSync(join(tmpdir(), 'nightjar-ledger-properties-'));
afterAll(() => {
	rmSync(dir, { recursive: true, force: true });
});

const text = fc.string({ unit: 'binary' });
const fingerprint: fc.Arbitrary<Fingerprint> = fc.record(
	{
		model: text,
		effort: text,
		own: fc.dictionary(text, text, { noNullPrototype: true }),
		workflow: fc.record({ name: text, hash: text }, { noNullPrototype: true }),
		// the paths of the guidance files
		guidance: fc.dictionary(text, text, { noNullPrototype: true }),
		nightjar: text
	},
	{ requiredKeys: ['model', 'effort', 'nightjar'], noNullPrototype: true }
);

let files = 0;

describe('the ledger, for any fingerprint a line holds', () => {
	it('reads it back as written', async () => {
		await holds(
			fc.property(fingerprint, (written) => {
				const path = join(dir, `${String(files++)}.jsonl`);
				const line: Entry = {
					at: '2026-01-01T00:00:00.000Z',
					repo: 'o/app',
					feature: '1',
					ticket: '1',
					branch: 'factory/1',
					step: 'build',
					session: 's',
					costUsd: 1,
					outcome: 'built',
					fingerprint: written
				};
				record(path, line);
				expect(readEntries(path).map((e) => e.fingerprint)).toEqual([written]);
			}),
			1_000
		);
	});
});
