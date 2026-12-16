// What the release workflow does with CHANGELOG.md (RELEASING.md, "Each release"): lists the entries no release holds yet, stamps `Version: X.Y.Z` under the heading of the ones a release ships, and writes their Markdown release notes. The workflow lists the anchors on the release's tag, then stamps those anchors only on main, so an entry merged after the tag stays Unreleased.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { CHANGE_KINDS, readChangelog, type ChangelogEntry } from '../src/changelog.js';
import { GITHUB } from '../src/ui-handbook.js';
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

// A release's tag, as the workflow takes it: vX.Y.Z, or a prerelease's vX.Y.Z-rc.1
const TAG = /^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

// A link written in CHANGELOG.md, as a release's page on GitHub must lead it: an address with a scheme as written; a file of the repo, or an anchor of the Changelog itself, to that file at the tag, since a path read from under /releases/ leads nowhere.
function atTag(href: string, tag: string): string {
	if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return href;
	const hash = href.indexOf('#');
	const target = hash < 0 ? href : href.slice(0, hash);
	const anchor = hash < 0 ? '' : href.slice(hash);
	const path = target === '' ? CHANGELOG : posix.normalize(target).replace(/\/+$/, '');
	return `${GITHUB}/blob/${tag}/${path}${anchor}`;
}

// `markdown` with the address of each inline link and image led to the file at the tag; a code span is left as written, as a `](` in it is no link.
function linksAtTag(markdown: string, tag: string): string {
	return markdown
		.split(/(`+[\s\S]*?`+)/)
		.map((part, i) =>
			i % 2 === 1
				? part
				: part.replace(/\]\((\s*)(<[^>\n]*>|[^)\s]+)/g, (_, space: string, href: string) =>
						href.startsWith('<')
							? `](${space}<${atTag(href.slice(1, -1), tag)}>`
							: `](${space}${atTag(href, tag)}`
					)
		)
		.join('');
}

// The release notes of the listed entries: a `### <kind> — <name>` section each, with its lead and the rest, Added first, then Improved, then Fixed, each kind in file order. A link to a file of the repo leads to it on GitHub at `tag`. Empty when no entry is listed.
export function notes(text: string, anchors: readonly string[], tag: string): string {
	if (!TAG.test(tag)) throw new Error(`a tag is vX.Y.Z: "${tag}" is not`);
	const entries = read(text);
	const lines = text.split('\n');
	const sections = CHANGE_KINDS.flatMap((kind) =>
		entries.flatMap((entry, i) =>
			entry.kind === kind && anchors.includes(entry.anchor)
				? [
						`### ${entry.kind} — ${entry.name}\n\n${linksAtTag(body(lines, entry, entries[i + 1]?.line), tag)}`
					]
				: []
		)
	);
	return sections.length === 0 ? '' : `${sections.join('\n\n')}\n`;
}

function readAnchors(file: string): string[] {
	const anchors = z.array(z.string()).safeParse(JSON.parse(readFileSync(file, 'utf8')));
	if (!anchors.success)
		throw new Error(`${file} is a JSON array of anchors, as --unreleased prints`);
	return anchors.data;
}

export const USAGE = [
	'usage: npm run changelog:release -- <mode>',
	'  --unreleased                           print, as JSON, the anchors of the entries with no Version: line',
	'  --stamp X.Y.Z --anchors <file>         write Version: X.Y.Z under each listed entry that has none',
	'  --notes --anchors <file> --tag vX.Y.Z  print Markdown release notes for the listed entries, their links to the repo at the tag'
].join('\n');

// Runs one mode over CHANGELOG.md in `cwd`; what it prints, or throws a message.
export function run(argv: readonly string[], cwd = process.cwd()): string {
	const { values } = parseArgs({
		args: [...argv],
		options: {
			unreleased: { type: 'boolean' },
			stamp: { type: 'string' },
			notes: { type: 'boolean' },
			anchors: { type: 'string' },
			tag: { type: 'string' }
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
	if (values.tag === undefined) throw new Error(`--tag vX.Y.Z is needed\n${USAGE}`);
	return notes(text, anchors, values.tag);
}

if (import.meta.filename === process.argv[1]) {
	try {
		process.stdout.write(run(process.argv.slice(2)));
	} catch (error) {
		console.error(error instanceof Error ? error.message : String(error));
		process.exit(1);
	}
}
