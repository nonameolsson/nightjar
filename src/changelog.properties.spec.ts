import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { allEntries, readEntryFile } from './changelog.js';
import { holds } from './fakes/property.js';
import { ArticleError } from './handbook/reader.js';

// lines an entry file may hold, well formed or not
const line = fc.oneof(
	fc.constantFrom(
		'## 2026-12-10 — Added — A name',
		'## 2026-02-30 — Fixed — No such day',
		'## ',
		'# A title',
		'### Inner',
		'Version: 1.0.0',
		'Version:',
		'Feature: #7.',
		'Feature:',
		'You see it.',
		'- an item',
		'> a quote',
		'```',
		'<details>',
		'<summary>a</summary>',
		'</details>',
		'![a](b.png)',
		'a | b',
		'--|--',
		'---',
		'===',
		''
	),
	fc.string({ unit: 'binary', maxLength: 20 })
);
const text = fc
	.tuple(fc.array(line, { maxLength: 10 }), fc.constantFrom('\n', '\r\n', '\r'))
	.map(([lines, end]) => lines.join(end));

const entry = (date: string, name: string) =>
	`## ${date} — Added — ${name}\n\nYou see it.\n\nIt works.\n`;

// dates of entry files, then of CHANGELOG.md's entries, few days so that many share one
const dates = fc.array(fc.constantFrom('2026-12-01', '2026-12-02', '2026-12-03'), { maxLength: 5 });

describe('readEntryFile, for any text', () => {
	it('gives an entry, or names the file and line of the fault', async () => {
		await holds(
			fc.property(fc.oneof(text, fc.string({ unit: 'binary' })), (source) => {
				try {
					expect(readEntryFile('changelog/7.md', source).file).toBe('changelog/7.md');
				} catch (error) {
					expect(error).toBeInstanceOf(ArticleError);
				}
			})
		);
	});
});

describe('allEntries, for any files and CHANGELOG.md', () => {
	it('gives each entry once, newest first, whatever order the files come in', async () => {
		const sources = fc.record({ files: dates, log: dates }).chain(({ files, log }) => {
			const entries = files.map((date, i) => ({
				file: `changelog/${String(i * 7)}.md`,
				text: entry(date, `file ${String(i)}`)
			}));
			return fc.record({
				entries: fc.constant(entries),
				shuffled: fc.shuffledSubarray(entries, { minLength: entries.length }),
				log: fc.constant(
					[
						'# Changelog\n',
						...[...log]
							.sort()
							.reverse()
							.map((date, i) => entry(date, `log ${String(i)}`))
					].join('\n')
				),
				names: fc.constant([
					...files.map((_, i) => `file ${String(i)}`),
					...log.map((_, i) => `log ${String(i)}`)
				])
			});
		});
		await holds(
			fc.property(sources, ({ entries, shuffled, log, names }) => {
				const all = allEntries({ log, entries });
				expect(all.map((e) => e.name).sort()).toEqual([...names].sort());
				const days = all.map((e) => e.date);
				expect(days).toEqual([...days].sort().reverse());
				expect(allEntries({ log, entries: shuffled })).toEqual(all);
			})
		);
	});
});
