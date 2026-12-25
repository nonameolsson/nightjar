import { describe, expect, it } from 'vitest';
import {
	allEntries,
	byRelease,
	readChangelogSources,
	entryAnchor,
	excuseIn,
	linkIssues,
	readChangelog,
	releaseAnchor,
	releaseName,
	type ChangelogEntry
} from './changelog.js';
import { plain } from './handbook/reader.js';

const TOP = '# Changelog\n\nOne entry per Feature, newest first.\n';

// A changelog of the given entries, each a heading and the lines under it.
const file = (...entries: string[]) => [TOP, ...entries].join('\n');

const entry = (
	heading: string,
	{
		version,
		lead = 'Read what each release of Nightjar added.',
		rest = 'You open it from the sidebar. It lists every release.',
		pointer
	}: { version?: string; lead?: string; rest?: string; pointer?: string } = {}
) =>
	[
		`## ${heading}`,
		'',
		...(version === undefined ? [] : [`Version: ${version}`, '']),
		...(lead === '' ? [] : [lead, '']),
		...(rest === '' ? [] : [rest, '']),
		...(pointer === undefined ? [] : [pointer, ''])
	].join('\n');

const read = (text: string) => readChangelog('CHANGELOG.md', text);

describe('readChangelog', () => {
	it('reads a well-formed file of several entries across two versions and Unreleased, in file order', () => {
		const entries = read(
			file(
				entry('2026-12-11 — Added — The Changelog', {
					rest: 'You see each release on the docs site.\n\nYou see it in `nightjar ui` too.',
					pointer: 'Feature: #1086. Decision: `docs/decisions/one.md`.'
				}),
				entry('2026-12-02 — Fixed — A stuck run', { version: '0.10.0' }),
				entry('2026-11-20 — Improved — The Fleet', {
					version: '0.10.0',
					pointer: 'Feature: #900.'
				}),
				entry('2026-11-20 — Added — Sweeps', {
					version: '0.9.9',
					pointer: 'Decision: docs/decisions/two.md.'
				})
			)
		);
		expect(entries.map((e) => [e.date, e.kind, e.name, e.anchor, e.version, e.line])).toEqual([
			['2026-12-11', 'Added', 'The Changelog', '2026-12-11-the-changelog', null, 5],
			['2026-12-02', 'Fixed', 'A stuck run', '2026-12-02-a-stuck-run', '0.10.0', 15],
			['2026-11-20', 'Improved', 'The Fleet', '2026-11-20-the-fleet', '0.10.0', 23],
			['2026-11-20', 'Added', 'Sweeps', '2026-11-20-sweeps', '0.9.9', 33]
		]);
		const [first] = entries;
		expect(plain(first?.lead ?? [])).toBe('Read what each release of Nightjar added.');
		expect(first?.rest.map((b) => b.line)).toEqual([9, 11]);
		expect(plain(first?.pointer ?? [])).toBe('Feature: #1086. Decision: docs/decisions/one.md.');
		expect(entries[1]?.pointer).toBeNull();
	});

	it('reads a file with no entries as none', () => {
		expect(read(TOP)).toEqual([]);
	});

	it('reads the real CHANGELOG.md and entry files with no fault', () => {
		expect(() => allEntries(readChangelogSources('.'))).not.toThrow();
	});

	describe('fails, with the file and line,', () => {
		it.each([
			['hyphens for em dashes', '2026-12-11 - Added - The Changelog'],
			['a kind that is none of the three', '2026-12-11 — Changed — The Changelog'],
			['no name', '2026-12-11 — Added — '],
			['a date out of form', '11 Dec 2026 — Added — The Changelog'],
			['a day the calendar lacks', '2026-02-30 — Added — The Changelog']
		])('on a heading with %s', (_, heading) => {
			expect(() => read(file(entry('2026-12-12 — Added — Fine'), entry(heading)))).toThrow(
				/^CHANGELOG\.md:11: /
			);
		});

		it.each([['0.11'], ['v0.11.0'], ['0.11.0-rc.1'], ['next']])(
			'on a Version: line of %s',
			(version) => {
				expect(() => read(file(entry('2026-12-11 — Added — X', { version })))).toThrow(
					`CHANGELOG.md:7: a Version: line names X.Y.Z: "Version: ${version}" does not`
				);
			}
		);

		it('on a Version: line below the lead', () => {
			expect(() =>
				read(file(entry('2026-12-11 — Added — X', { rest: 'Version: 0.11.0' })))
			).toThrow('CHANGELOG.md:9: a Version: line goes right under the heading');
		});

		it('on an entry with no lead', () => {
			expect(() =>
				read(file(entry('2026-12-11 — Added — X', { lead: '', rest: '', pointer: 'Feature: #1.' })))
			).toThrow('CHANGELOG.md:5: an entry with no lead');
			expect(() =>
				read(file(entry('2026-12-11 — Added — X', { lead: '- a list', version: '0.1.0' })))
			).toThrow('CHANGELOG.md:9: an entry with no lead');
		});

		it('on a lead of more than one sentence', () => {
			expect(() =>
				read(file(entry('2026-12-11 — Added — X', { lead: 'You read it. You like it.' })))
			).toThrow('CHANGELOG.md:7: a lead of more than one sentence');
		});

		it('on a lead of more than 25 words', () => {
			const lead = `${Array.from({ length: 26 }, () => 'word').join(' ')}.`;
			expect(() => read(file(entry('2026-12-11 — Added — X', { lead })))).toThrow(
				'CHANGELOG.md:7: a lead of 26 words: it holds at most 25'
			);
			const fits = `${Array.from({ length: 25 }, () => 'word').join(' ')}.`;
			expect(() => read(file(entry('2026-12-11 — Added — X', { lead: fits })))).not.toThrow();
		});

		it('on no sentence after the lead', () => {
			expect(() => read(file(entry('2026-12-11 — Added — X', { rest: '' })))).toThrow(
				'CHANGELOG.md:7: 0 sentences after the lead: an entry has one to 5'
			);
			expect(() =>
				read(file(entry('2026-12-11 — Added — X', { rest: '', pointer: 'Feature: #1.' })))
			).toThrow('CHANGELOG.md:7: 0 sentences after the lead');
		});

		it('on more than five sentences after the lead', () => {
			const rest = 'One. Two. Three.\n\nFour! Five? Six.';
			expect(() => read(file(entry('2026-12-11 — Added — X', { rest })))).toThrow(
				'CHANGELOG.md:9: 6 sentences after the lead: an entry has one to 5'
			);
			expect(() =>
				read(file(entry('2026-12-11 — Added — X', { rest: 'One. Two. Three.\n\nFour! Five?' })))
			).not.toThrow();
		});

		it('on anything but paragraphs after the lead', () => {
			expect(() =>
				read(file(entry('2026-12-11 — Added — X', { rest: 'One.\n\n- a list' })))
			).toThrow('CHANGELOG.md:11: an entry is written in sentences');
		});

		it('on a ### heading inside an entry', () => {
			expect(() =>
				read(file(entry('2026-12-11 — Added — X', { rest: '### More\n\nOne.' })))
			).toThrow('CHANGELOG.md:9: a ### heading inside an entry');
		});

		it('on a pointer line out of form', () => {
			expect(() =>
				read(file(entry('2026-12-11 — Added — X', { pointer: 'Feature: 1086' })))
			).toThrow('CHANGELOG.md:11: a pointer line is');
			expect(() =>
				read(file(entry('2026-12-11 — Added — X', { pointer: 'Decision: a.md. Feature: #1.' })))
			).toThrow('CHANGELOG.md:11: a pointer line is');
		});

		it('on two entries with the same anchor', () => {
			expect(() =>
				read(
					file(
						entry('2026-12-11 — Added — The Changelog'),
						entry('2026-12-11 — Fixed — The changelog')
					)
				)
			).toThrow(
				'CHANGELOG.md:11: a second entry with the anchor 2026-12-11-the-changelog: the first is on line 5'
			);
		});

		it('on entries not newest first', () => {
			expect(() =>
				read(file(entry('2026-12-01 — Added — Old'), entry('2026-12-11 — Added — New')))
			).toThrow('CHANGELOG.md:11: an entry of 2026-12-11 below one of 2026-12-01');
		});

		it('on what the Articles reader refuses, such as raw HTML', () => {
			expect(() =>
				read(file(entry('2026-12-11 — Added — X', { rest: '<div>One.</div>' })))
			).toThrow('CHANGELOG.md:9: raw HTML');
		});
	});

	describe('counts sentences', () => {
		const rest = (text: string) => () =>
			read(file(entry('2026-12-11 — Added — X', { lead: text, rest: 'One.' })));

		it('with no end at a stop inside inline code', () => {
			expect(rest('You run `npm run site. then look` and see it.')).not.toThrow();
		});

		it('with no end at a stop inside a number', () => {
			expect(rest('You run Nightjar 0.11.0 or later to see it.')).not.toThrow();
		});

		it('with no end at the stop after "e.g." or "i.e."', () => {
			expect(rest('You see a release, e.g. 0.11.0, i.e. a version.')).not.toThrow();
		});

		it('with an end at a stop before a space', () => {
			expect(rest('You see it. Then you do not.')).toThrow('a lead of more than one sentence');
		});
	});
});

describe('a release as the docs site and `nightjar ui` name it', () => {
	it('heads Unreleased and each version, its anchor never one an entry (a date first) can have', () => {
		expect([releaseName(null), releaseAnchor(null)]).toEqual(['Unreleased', 'unreleased']);
		expect([releaseName('0.11.0'), releaseAnchor('0.11.0')]).toEqual(['0.11.0', 'v0-11-0']);
	});

	it('links each #N of a pointer line to its issue, and leaves code and the rest as written', () => {
		const pointer = read(
			file(
				entry('2026-12-11 — Added — The Changelog', {
					pointer: 'Feature: #1086. Decision: `docs/agents/changelog.md`.'
				})
			)
		)[0]?.pointer;
		expect(linkIssues(pointer ?? [], 7, 'https://example.test/issues')).toEqual([
			{ kind: 'text', text: 'Feature: ' },
			{
				kind: 'link',
				href: 'https://example.test/issues/1086',
				line: 7,
				children: [{ kind: 'text', text: '#1086' }]
			},
			{ kind: 'text', text: '. Decision: ' },
			{ kind: 'code', text: 'docs/agents/changelog.md' },
			{ kind: 'text', text: '.' }
		]);
	});
});

describe('entryAnchor', () => {
	it("is the date, a hyphen and GitHub's slug of the name", () => {
		expect(entryAnchor('2026-12-11', 'The Changelog')).toBe('2026-12-11-the-changelog');
		expect(entryAnchor('2026-12-11', 'The `nightjar ui` Changelog, at last!')).toBe(
			'2026-12-11-the-nightjar-ui-changelog-at-last'
		);
	});
});

describe('excuseIn', () => {
	it('gives the line of an answer that excuses the branch, as written', () => {
		expect(excuseIn('No entry is due.\n\n  Changelog: none, a typo in install.md  \n')).toBe(
			'Changelog: none, a typo in install.md'
		);
	});

	it('gives none for a line with no reason, or an answer with no such line', () => {
		expect(excuseIn('Changelog: none')).toBeNull();
		expect(excuseIn('Changelog: none,')).toBeNull();
		expect(excuseIn('The entry exists already.')).toBeNull();
		expect(excuseIn('See Changelog: none, in the middle of a line')).toBeNull();
	});
});

describe('byRelease', () => {
	const at = (version: string | null, name: string): ChangelogEntry => ({
		date: '2026-12-01',
		kind: 'Added',
		name,
		anchor: name,
		version,
		lead: [],
		rest: [],
		pointer: null,
		file: 'CHANGELOG.md',
		line: 1,
		markdown: ''
	});
	const groups = (entries: ChangelogEntry[]) =>
		byRelease(entries).map((g) => [g.version, g.entries.map((e) => e.name)]);

	it('puts Unreleased first, then each version newest first, 0.10.0 above 0.9.9, each in file order', () => {
		expect(
			groups([
				at(null, 'a'),
				at('0.9.9', 'b'),
				at(null, 'c'),
				at('0.10.0', 'd'),
				at('0.9.9', 'e'),
				at('0.10.0', 'f'),
				at('1.0.0', 'g')
			])
		).toEqual([
			[null, ['a', 'c']],
			['1.0.0', ['g']],
			['0.10.0', ['d', 'f']],
			['0.9.9', ['b', 'e']]
		]);
	});

	it('leaves out an empty Unreleased group', () => {
		expect(groups([at('0.10.0', 'a'), at('0.9.9', 'b')])).toEqual([
			['0.10.0', ['a']],
			['0.9.9', ['b']]
		]);
		expect(groups([])).toEqual([]);
	});

	it('groups the entries of a real read', () => {
		const entries = read(
			file(
				entry('2026-12-11 — Added — New'),
				entry('2026-12-02 — Fixed — Older', { version: '0.9.9' }),
				entry('2026-12-01 — Fixed — Newer', { version: '0.10.0' })
			)
		);
		expect(groups(entries)).toEqual([
			[null, ['New']],
			['0.10.0', ['Newer']],
			['0.9.9', ['Older']]
		]);
	});
});
