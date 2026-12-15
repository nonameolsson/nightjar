// What the release workflow does with CHANGELOG.md (RELEASING.md, "Each release"): lists the entries no release holds yet, stamps `Version: X.Y.Z` under the heading of the ones a release ships, and writes their Markdown release notes. The workflow lists the anchors on the release's tag, then stamps those anchors only on main, so an entry merged after the tag stays Unreleased.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { CHANGE_KINDS, readChangelog, type ChangelogEntry } from '../src/changelog.js';
import { RELEASE_VERSION } from '../src/version.js';

const CHANGELOG = 'CHANGELOG.md';

const read = (text: string): ChangelogEntry[] => readChangelog(CHANGELOG, text);

// The anchors of the entries with no `Version:` line, in file order.
export const unreleased = (text: string): string[] =>
	read(text)
		.filter((entry) => entry.version === null)
		.map((entry) => entry.anchor);

// `text` with `Version: <version>` under the heading of each entry whose anchor is listed and that has none. Every other byte stays.
export function stamp(text: string, anchors: readonly string[], version: string): string {
	if (!RELEASE_VERSION.test(version)) throw new Error(`a version is X.Y.Z: "${version}" is not`);
	const lines = text.split('\n');
	// last entry first, so a line inserted below leaves the line numbers above it right
	for (const entry of read(text).reverse()) {
		if (entry.version !== null || !anchors.includes(entry.anchor)) continue;
		const next = lines[entry.line] ?? '';
		lines.splice(entry.line, 0, '', `Version: ${version}`, ...(next.trim() === '' ? [] : ['']));
	}
	return lines.join('\n');
}

// An entry's lead and the paragraphs after it, as they stand in the file: not its Version: line, and not its pointer line.
function body(lines: readonly string[], entry: ChangelogEntry, end: number | undefined): string {
	const paragraphs = lines
		.slice(entry.line, end === undefined ? undefined : end - 1)
		.join('\n')
		.trim()
		.split(/\n[ \t]*\n/);
	if (entry.version !== null) paragraphs.shift();
	if (entry.pointer !== null) paragraphs.pop();
	return paragraphs.join('\n\n').trim();
}

// The release notes of the listed entries: a `### <kind> — <name>` section each, with its lead and the rest, Added first, then Improved, then Fixed, each kind in file order. Empty when no entry is listed.
export function notes(text: string, anchors: readonly string[]): string {
	const entries = read(text);
	const lines = text.split('\n');
	const sections = CHANGE_KINDS.flatMap((kind) =>
		entries.flatMap((entry, i) =>
			entry.kind === kind && anchors.includes(entry.anchor)
				? [`### ${entry.kind} — ${entry.name}\n\n${body(lines, entry, entries[i + 1]?.line)}`]
				: []
		)
	);
	return sections.length === 0 ? '' : `${sections.join('\n\n')}\n`;
}

function readAnchors(file: string): string[] {
	const anchors: unknown = JSON.parse(readFileSync(file, 'utf8'));
	if (!Array.isArray(anchors) || !anchors.every((a) => typeof a === 'string'))
		throw new Error(`${file} is a JSON array of anchors, as --unreleased prints`);
	return anchors;
}

export const USAGE = [
	'usage: npm run changelog:release -- <mode>',
	'  --unreleased                           print, as JSON, the anchors of the entries with no Version: line',
	'  --stamp X.Y.Z --anchors <file>         write Version: X.Y.Z under each listed entry that has none',
	'  --notes --anchors <file>               print Markdown release notes for the listed entries'
].join('\n');

// Runs one mode over CHANGELOG.md in `cwd`; what it prints, or throws a message.
export function run(argv: readonly string[], cwd = process.cwd()): string {
	const { values } = parseArgs({
		args: [...argv],
		options: {
			unreleased: { type: 'boolean' },
			stamp: { type: 'string' },
			notes: { type: 'boolean' },
			anchors: { type: 'string' }
		},
		strict: true
	});
	const file = join(cwd, CHANGELOG);
	const modes = [values.unreleased === true, values.stamp !== undefined, values.notes === true];
	if (modes.filter(Boolean).length !== 1) throw new Error(USAGE);
	if (values.unreleased === true) {
		return `${JSON.stringify(unreleased(readFileSync(file, 'utf8')))}\n`;
	}
	if (values.anchors === undefined) throw new Error(`--anchors <file> is needed\n${USAGE}`);
	const anchors = readAnchors(values.anchors);
	const text = readFileSync(file, 'utf8');
	if (values.stamp !== undefined) {
		const stamped = stamp(text, anchors, values.stamp);
		if (stamped !== text) writeFileSync(file, stamped);
		return '';
	}
	return notes(text, anchors);
}

if (import.meta.filename === process.argv[1]) {
	try {
		process.stdout.write(run(process.argv.slice(2)));
	} catch (error) {
		console.error(error instanceof Error ? error.message : String(error));
		process.exit(1);
	}
}
