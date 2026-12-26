import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { notes, run, stamp, unreleased } from './changelog-release.js';

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const INTRO = '# Changelog\n\nWhat each release added.\n\n';

// one well-formed entry; a version makes it a shipped one
function entry(
	kind: 'Added' | 'Improved' | 'Fixed',
	name: string,
	date: string,
	options: { version?: string; pointer?: string } = {}
) {
	const stamped = options.version === undefined ? '' : `Version: ${options.version}\n\n`;
	const pointer = options.pointer === undefined ? '' : `\n${options.pointer}\n`;
	return `## ${date} — ${kind} — ${name}\n\n${stamped}You see ${name}.\n\nIt works. It reads well.\n${pointer}`;
}

const SHIPPED = entry('Added', 'The sweep', '2026-12-01', { version: '0.10.0' });
const FIXED = entry('Fixed', 'The leak', '2026-12-09');
const ADDED = entry('Added', 'The mop', '2026-12-08', { pointer: 'Feature: #7.' });
const IMPROVED = entry('Improved', 'The bucket', '2026-12-05');
const ADDED_TOO = entry('Added', 'The brush', '2026-12-04');
const FILE = INTRO + [FIXED, ADDED, IMPROVED, ADDED_TOO, SHIPPED].join('\n');

// CHANGELOG.md alone, and with entries in files of their own
const only = (log: string) => ({ log, entries: [] });
const withFiles = (log: string, files: Readonly<Record<string, string>>) => ({
	log,
	entries: Object.entries(files).map(([file, text]) => ({ file, text }))
});
const stampLog = (log: string, anchors: readonly string[], version: string) =>
	stamp(only(log), anchors, version).log;

describe('--unreleased', () => {
	it('lists exactly the entries with no Version: line, newest first', () => {
		expect(unreleased(only(FILE))).toEqual([
			'2026-12-09-the-leak',
			'2026-12-08-the-mop',
			'2026-12-05-the-bucket',
			'2026-12-04-the-brush'
		]);
	});

	it('lists the entries in files too', () => {
		const sources = withFiles(INTRO + SHIPPED, { 'changelog/7.md': FIXED });
		expect(unreleased(sources)).toEqual(['2026-12-09-the-leak']);
	});

	it('lists nothing for a changelog whose entries all shipped', () => {
		expect(unreleased(only(INTRO + SHIPPED))).toEqual([]);
		expect(unreleased(only(INTRO))).toEqual([]);
	});
});

describe('--stamp', () => {
	it('moves the listed entry files into CHANGELOG.md, newest first, and names them for deletion', () => {
		const files = {
			'changelog/7.md': ADDED,
			'changelog/8.md': FIXED,
			'changelog/9.md': ADDED_TOO
		};
		const out = stamp(
			withFiles(INTRO + [IMPROVED, SHIPPED].join('\n'), files),
			['2026-12-08-the-mop', '2026-12-04-the-brush'],
			'0.11.0'
		);
		expect(out.log).toBe(
			INTRO +
				[
					entry('Added', 'The mop', '2026-12-08', { version: '0.11.0', pointer: 'Feature: #7.' }),
					IMPROVED,
					entry('Added', 'The brush', '2026-12-04', { version: '0.11.0' }),
					SHIPPED
				].join('\n')
		);
		expect(out.moved).toEqual(['changelog/7.md', 'changelog/9.md']);
	});

	it('moves an entry whose lead starts with a no-break space as it is written', () => {
		// text to the reader, but a list once that space is trimmed off
		const file = '## 2026-12-09 — Fixed — The dash\n\n\u00a0- You see it.\n\nIt works.\n';
		const { log } = stamp(
			withFiles(INTRO, { 'changelog/7.md': file }),
			['2026-12-09-the-dash'],
			'0.11.0'
		);
		expect(log).toContain('\n\n\u00a0- You see it.\n\n');
		expect(unreleased(only(log))).toEqual([]);
	});

	it('keeps the order of the entries of one day, ahead of what CHANGELOG.md has of that day', () => {
		const day = (name: string, version?: string) =>
			entry('Added', name, '2026-12-01', version === undefined ? {} : { version });
		const sources = withFiles(INTRO + SHIPPED, {
			'changelog/9.md': day('Nine'),
			'changelog/10.md': day('Ten')
		});
		const listed = unreleased(sources);
		expect(listed).toEqual(['2026-12-01-ten', '2026-12-01-nine']);
		expect(stamp(sources, listed, '0.11.0').log).toBe(
			INTRO + [day('Ten', '0.11.0'), day('Nine', '0.11.0'), SHIPPED].join('\n')
		);
	});

	it('moves an entry older than all of CHANGELOG.md to its end', () => {
		const old = entry('Fixed', 'The old one', '2026-11-01');
		const out = stamp(
			withFiles(INTRO + SHIPPED, { 'changelog/7.md': old }),
			['2026-11-01-the-old-one'],
			'0.11.0'
		);
		expect(out.log).toBe(
			INTRO +
				[SHIPPED, entry('Fixed', 'The old one', '2026-11-01', { version: '0.11.0' })].join('\n')
		);
	});

	it('puts the Version: line right under the heading of each listed entry', () => {
		const out = stampLog(FILE, ['2026-12-08-the-mop', '2026-12-04-the-brush'], '0.11.0');
		expect(out).toBe(
			INTRO +
				[
					FIXED,
					entry('Added', 'The mop', '2026-12-08', { version: '0.11.0', pointer: 'Feature: #7.' }),
					IMPROVED,
					entry('Added', 'The brush', '2026-12-04', { version: '0.11.0' }),
					SHIPPED
				].join('\n')
		);
		expect(unreleased(only(out))).toEqual(['2026-12-09-the-leak', '2026-12-05-the-bucket']);
	});

	it('leaves an unlisted entry, and an anchor no entry holds, alone', () => {
		expect(stampLog(FILE, ['2026-12-01-nothing'], '0.11.0')).toBe(FILE);
		expect(stampLog(FILE, [], '0.11.0')).toBe(FILE);
	});

	it('is a no-op on an entry already stamped', () => {
		expect(stampLog(FILE, ['2026-12-01-the-sweep'], '0.11.0')).toBe(FILE);
		const once = stampLog(FILE, ['2026-12-09-the-leak'], '0.11.0');
		expect(stampLog(once, ['2026-12-09-the-leak'], '0.12.0')).toBe(once);
	});

	it('changes no other byte: the file with the added lines taken out is the file', () => {
		const anchors = unreleased(only(FILE));
		const out = stampLog(FILE, anchors, '0.11.0');
		const lines = out.split('\n').filter((l, i, all) => {
			if (l === 'Version: 0.11.0') return false;
			// the blank line the stamp adds ahead of its Version: line
			return !(l === '' && all[i + 1] === 'Version: 0.11.0');
		});
		// each stamp adds one blank line and a Version: line; the blank that follows is the entry's own
		expect(lines.join('\n')).toBe(FILE);
	});

	it('keeps a file with no final newline as it is', () => {
		const text = (INTRO + FIXED).trimEnd();
		const out = stampLog(text, ['2026-12-09-the-leak'], '1.0.0');
		expect(out.startsWith(INTRO + '## 2026-12-09 — Fixed — The leak\n\nVersion: 1.0.0\n\n')).toBe(
			true
		);
		expect(out.endsWith('It works. It reads well.')).toBe(true);
	});

	it('refuses a version that is not X.Y.Z', () => {
		expect(() => stampLog(FILE, ['2026-12-09-the-leak'], '1.0.0-rc.1')).toThrow('X.Y.Z');
	});
});

describe('--notes', () => {
	it('prints the listed entries that are files, as a prerelease’s tag holds them', () => {
		const sources = withFiles(INTRO, { 'changelog/7.md': ADDED });
		expect(notes(sources, ['2026-12-08-the-mop'], 'v0.11.0-rc.1')).toBe(
			'### Added — The mop\n\nYou see The mop.\n\nIt works. It reads well.\n'
		);
	});

	it('prints a section per listed entry, Added, then Improved, then Fixed', () => {
		const out = notes(only(FILE), unreleased(only(FILE)), 'v0.11.0');
		expect(out).toBe(
			[
				'### Added — The mop\n\nYou see The mop.\n\nIt works. It reads well.',
				'### Added — The brush\n\nYou see The brush.\n\nIt works. It reads well.',
				'### Improved — The bucket\n\nYou see The bucket.\n\nIt works. It reads well.',
				'### Fixed — The leak\n\nYou see The leak.\n\nIt works. It reads well.'
			].join('\n\n') + '\n'
		);
	});

	it('prints only the listed entries, with no Version: line and no pointer line', () => {
		const out = notes(only(FILE), ['2026-12-01-the-sweep', '2026-12-08-the-mop'], 'v0.11.0');
		expect(out).toBe(
			[
				'### Added — The mop\n\nYou see The mop.\n\nIt works. It reads well.',
				'### Added — The sweep\n\nYou see The sweep.\n\nIt works. It reads well.'
			].join('\n\n') + '\n'
		);
		expect(out).not.toContain('Version:');
		expect(out).not.toContain('Feature:');
	});

	it('prints nothing for an empty list', () => {
		expect(notes(only(FILE), [], 'v0.11.0')).toBe('');
	});

	it('leads a link to a file of the repo to that file on GitHub at the tag', () => {
		const text =
			INTRO +
			'## 2026-12-10 — Added — The links\n\n' +
			'You read [Run](docs/articles/run.md#flags) and [the top](#2026-12-10-the-links).\n\n' +
			'The [site](https://example.com/a.md) stays, as does `[code](docs/x.md)` and [Install](<./docs/articles/install.md>).\n';
		expect(notes(only(text), ['2026-12-10-the-links'], 'v0.11.0')).toBe(
			'### Added — The links\n\n' +
				'You read [Run](https://github.com/nonameolsson/nightjar/blob/v0.11.0/docs/articles/run.md#flags) and [the top](https://github.com/nonameolsson/nightjar/blob/v0.11.0/CHANGELOG.md#2026-12-10-the-links).\n\n' +
				'The [site](https://example.com/a.md) stays, as does `[code](docs/x.md)` and [Install](<https://github.com/nonameolsson/nightjar/blob/v0.11.0/docs/articles/install.md>).\n'
		);
	});

	it('refuses a tag that is not vX.Y.Z', () => {
		expect(() => notes(only(FILE), [], '0.11.0')).toThrow('vX.Y.Z');
		expect(notes(only(FILE), ['2026-12-09-the-leak'], 'v0.11.0-rc.1')).toContain(
			'### Fixed — The leak'
		);
	});
});

describe('the command', () => {
	function folder(text: string) {
		const root = mkdtempSync(join(tmpdir(), 'changelog-release-'));
		roots.push(root);
		writeFileSync(join(root, 'CHANGELOG.md'), text);
		return root;
	}

	it('prints the Unreleased anchors, then stamps and prints notes for them from a file', () => {
		const root = folder(FILE);
		const anchorsFile = join(root, 'anchors.json');
		const printed = run(['--unreleased'], root);
		expect(JSON.parse(printed)).toEqual(unreleased(only(FILE)));

		writeFileSync(anchorsFile, JSON.stringify(['2026-12-05-the-bucket']));
		expect(run(['--notes', '--anchors', anchorsFile, '--tag', 'v0.11.0'], root)).toBe(
			'### Improved — The bucket\n\nYou see The bucket.\n\nIt works. It reads well.\n'
		);
		expect(run(['--stamp', '0.11.0', '--anchors', anchorsFile], root)).toBe('');
		expect(readFileSync(join(root, 'CHANGELOG.md'), 'utf8')).toBe(
			stampLog(FILE, ['2026-12-05-the-bucket'], '0.11.0')
		);
	});

	it('moves the listed entry files into CHANGELOG.md with their Version: line, deletes them, and leaves one not listed', () => {
		const root = folder(INTRO + SHIPPED);
		mkdirSync(join(root, 'changelog'));
		writeFileSync(join(root, 'changelog', '7.md'), ADDED);
		writeFileSync(join(root, 'changelog', '8.md'), FIXED);
		const anchorsFile = join(root, 'anchors.json');
		writeFileSync(anchorsFile, JSON.stringify(['2026-12-08-the-mop']));

		run(['--stamp', '0.11.0', '--anchors', anchorsFile], root);

		const moved =
			INTRO +
			[
				entry('Added', 'The mop', '2026-12-08', { version: '0.11.0', pointer: 'Feature: #7.' }),
				SHIPPED
			].join('\n');
		expect(readFileSync(join(root, 'CHANGELOG.md'), 'utf8')).toBe(moved);
		expect(existsSync(join(root, 'changelog', '7.md'))).toBe(false);
		expect(readFileSync(join(root, 'changelog', '8.md'), 'utf8')).toBe(FIXED);
		// a second run of the release finds nothing left to move
		run(['--stamp', '0.11.0', '--anchors', anchorsFile], root);
		expect(readFileSync(join(root, 'CHANGELOG.md'), 'utf8')).toBe(moved);
	});

	it('asks for one mode, and for an anchors file where a mode reads one', () => {
		const root = folder(FILE);
		expect(() => run([], root)).toThrow('usage:');
		expect(() => run(['--unreleased', '--notes'], root)).toThrow('usage:');
		expect(() => run(['--notes'], root)).toThrow('--anchors <file> is needed');
		const anchorsFile = join(root, 'anchors.json');
		writeFileSync(anchorsFile, '[]');
		expect(() => run(['--notes', '--anchors', anchorsFile], root)).toThrow(
			'--tag vX.Y.Z is needed'
		);
	});

	it('refuses an anchors file that is not a list of anchors', () => {
		const root = folder(FILE);
		const anchorsFile = join(root, 'anchors.json');
		writeFileSync(anchorsFile, '{"a": 1}');
		expect(() => run(['--notes', '--anchors', anchorsFile], root)).toThrow('JSON array of anchors');
	});
});
