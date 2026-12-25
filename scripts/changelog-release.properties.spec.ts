import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
	allEntries,
	CHANGE_KINDS,
	readEntryFile,
	type ChangelogEntry,
	type ChangelogSources
} from '../src/changelog.js';
import { holds } from '../src/fakes/property.js';
import { notes, stamp, unreleased } from './changelog-release.js';

const INTRO = '# Changelog\n\nWhat each release added.\n';
const VERSION = '9.9.9';

// few days, so that entries often share one
const date = fc.constantFrom('2026-12-01', '2026-12-02', '2026-12-03');

// what may stand before the words of a line: spaces of every sort, and marks that start a block of their own
const before = fc.oneof(
	{ weight: 6, arbitrary: fc.constant('') },
	fc
		.tuple(
			fc.constantFrom('', ' ', '   ', '\t', '\u00a0', '\u2003', '\f', '\ufeff'),
			fc.constantFrom('', '- ', '1. ', '> ', '## ', '```', 'Version: ', 'Feature: ')
		)
		.map(([space, mark]) => space + mark)
);
const word = fc.oneof(
	fc.constantFrom('You', 'see', 'it', '`a.b`', '0.11.0', 'e.g.', '**bold**', 'a|b', '-|-', 'ü'),
	fc.constantFrom('[Run](docs/articles/run.md#flags)', '[top](#top)', 'snake_case', '#7', '\\*'),
	fc.string({ unit: 'grapheme', minLength: 1, maxLength: 6 })
);
const sentence = fc
	.tuple(before, fc.array(word, { minLength: 1, maxLength: 6 }), fc.constantFrom('.', '!', '?'))
	.map(([mark, words, stop]) => `${mark}${words.join(' ')}${stop}`);

const written = fc.record({
	date,
	kind: fc.constantFrom(...CHANGE_KINDS),
	name: fc.array(word, { minLength: 1, maxLength: 3 }).map((w) => w.join(' ')),
	gap: fc.constantFrom('\n', '\n\n', '\n\n\n'),
	lead: sentence,
	rest: fc.array(fc.array(sentence, { minLength: 1, maxLength: 3 }), {
		minLength: 1,
		maxLength: 2
	}),
	join: fc.constantFrom(' ', '\n'),
	pointer: fc.constantFrom(
		null,
		'Feature: #7.',
		'Decision: docs/adr/0069-a-changelog-entry-is-a-file-of-its-own-until-its-release.md.'
	),
	end: fc.constantFrom('\n', '\r\n')
});

// an entry as a file holds it; `n` ends the name, so no two entries share an anchor
function textOf(e: typeof written extends fc.Arbitrary<infer T> ? T : never, n: number): string {
	const heading = `## ${e.date} — ${e.kind} — ${e.name} n${String(n)}`;
	const paragraphs = [e.lead, ...e.rest.map((s) => s.join(e.join))];
	if (e.pointer !== null) paragraphs.push(e.pointer);
	return `${heading}${e.gap}${paragraphs.join('\n\n')}\n`.replace(/\n/g, e.end);
}

const readable = (text: string): boolean => {
	try {
		readEntryFile('changelog/1.md', text);
		return true;
	} catch {
		return false;
	}
};

// the text of an entry the reader accepts, made to order for its number
const accepted = fc
	.tuple(written, fc.nat({ max: 99 }))
	.map(([e, k]) => ({ e, k }))
	.filter(({ e }) => readable(textOf(e, 0)));

// a Changelog as a repo holds it: entries of CHANGELOG.md, shipped or not, and entry files; `listed` says which the release names
const changelog = fc
	.record({
		log: fc.array(fc.record({ entry: accepted, shipped: fc.boolean() }), { maxLength: 3 }),
		files: fc.array(accepted, { maxLength: 4 }),
		listed: fc.array(fc.boolean(), { minLength: 7, maxLength: 7 }),
		end: fc.constantFrom('\n', '\r\n'),
		tail: fc.constantFrom('', '\n', '\n\n')
	})
	.map(({ log, files, listed, end, tail }) => {
		const sections = log
			.map(({ entry, shipped }, i) => ({ date: entry.e.date, shipped, text: textOf(entry.e, i) }))
			.sort((a, b) => b.date.localeCompare(a.date))
			.map(({ text, shipped }) => {
				const lines = text.replace(/\r\n/g, '\n').trimEnd();
				return shipped ? lines.replace('\n', '\n\nVersion: 0.1.0\n\n') : lines;
			});
		const sources: ChangelogSources = {
			log: `${[INTRO.trimEnd(), ...sections].join('\n\n')}${tail}`.replace(/\n/g, end),
			entries: files.map(({ e, k }, i) => ({
				// two files never share a name
				file: `changelog/${String(k * 10 + i)}.md`,
				text: textOf(e, log.length + i)
			}))
		};
		const anchors = unreleased(sources).filter((_, i) => listed[i] === true);
		return { sources, anchors };
	});

// what a person reads of an entry: not where it stands, and not its bytes
const read = (e: ChangelogEntry) =>
	JSON.stringify(
		{
			anchor: e.anchor,
			date: e.date,
			kind: e.kind,
			name: e.name,
			version: e.version,
			lead: e.lead,
			rest: e.rest,
			pointer: e.pointer
		},
		// a move changes the line a link or a paragraph is on
		(key, value: unknown) => (key === 'line' ? undefined : value)
	);

// the sources a release leaves
function release(sources: ChangelogSources, anchors: readonly string[]): ChangelogSources {
	const { log, moved } = stamp(sources, anchors, VERSION);
	return { log, entries: sources.entries.filter((e) => !moved.includes(e.file)) };
}

describe('a release, for any Changelog the reader accepts', () => {
	it('leaves every entry reading the same, once, with the listed ones stamped', async () => {
		await holds(
			fc.property(changelog, ({ sources, anchors }) => {
				const expected = allEntries(sources).map((e) =>
					read(anchors.includes(e.anchor) ? { ...e, version: VERSION } : e)
				);
				const after = release(sources, anchors);
				expect(allEntries(after).map(read).sort()).toEqual(expected.sort());
				// no listed entry stays a file
				for (const { file, text } of after.entries)
					expect(anchors).not.toContain(readEntryFile(file, text).anchor);
			})
		);
	});

	it('keeps each release’s entries in the order they had', async () => {
		await holds(
			fc.property(changelog, ({ sources, anchors }) => {
				const listed = (entries: ChangelogEntry[]) =>
					entries.map((e) => e.anchor).filter((a) => anchors.includes(a));
				expect(listed(allEntries(release(sources, anchors)))).toEqual(listed(allEntries(sources)));
			})
		);
	});

	it('keeps every line CHANGELOG.md had, in order, and does nothing the second time', async () => {
		await holds(
			fc.property(changelog, ({ sources, anchors }) => {
				const once = release(sources, anchors);
				const lines = (once.log ?? '').split('\n');
				let at = 0;
				for (const line of (sources.log ?? '').trimEnd().split('\n')) {
					// the last line may lose its `\r` with the white space after it
					while (at < lines.length && lines[at]?.trimEnd() !== line.trimEnd()) at += 1;
					expect(at, `lost: ${line}`).toBeLessThan(lines.length);
					at += 1;
				}
				expect(stamp(once, anchors, '9.9.10')).toEqual({ log: once.log, moved: [] });
			})
		);
	});

	it('writes the same notes before the stamp and after it', async () => {
		await holds(
			fc.property(changelog, ({ sources, anchors }) => {
				expect(notes(release(sources, anchors), anchors, 'v9.9.9')).toBe(
					notes(sources, anchors, 'v9.9.9')
				);
			})
		);
	});
});
