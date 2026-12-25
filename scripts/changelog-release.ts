// What the release workflow does with the Changelog (RELEASING.md, "Each release"): lists the entries no release holds yet; moves the ones a release ships from their files in changelog/ into CHANGELOG.md, with `Version: X.Y.Z` under each heading; and writes their Markdown release notes. The workflow lists the anchors on the release's tag, then stamps those anchors only on main, so an entry merged after the tag stays a file, Unreleased.
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import {
	allEntries,
	CHANGE_KINDS,
	readChangelog,
	readChangelogSources,
	type ChangelogEntry,
	type ChangelogSources
} from '../src/changelog.js';
import { CHANGELOG } from '../src/handbook/handbook.js';
import { GITHUB } from '../src/ui-handbook.js';
import { RELEASE_VERSION } from '../src/version.js';

// The anchors of the entries with no `Version:` line, newest first.
export const unreleased = (sources: ChangelogSources): string[] =>
	allEntries(sources)
		.filter((entry) => entry.version === null)
		.map((entry) => entry.anchor);

// `log` with `entry`, which stands in a file of its own, put ahead of the first entry no newer than it, with its Version: line.
function insert(log: string, entry: ChangelogEntry, version: string): string {
	const [heading = '', ...rest] = entry.markdown.split('\n');
	// only whole blank lines go: trimming the lead would take a no-break space off its start, and a `- ` behind one would read as a list
	const under = rest.join('\n').replace(/^(?:[^\S\n]*\n)+/, '');
	const section = [heading, '', `Version: ${version}`, '', ...under.split('\n')];
	const below = readChangelog(CHANGELOG, log).find((e) => e.date <= entry.date);
	if (below === undefined) return `${log.trimEnd()}\n\n${section.join('\n')}\n`;
	const lines = log.split('\n');
	lines.splice(below.line - 1, 0, ...section, '');
	return lines.join('\n');
}

// What a release of the listed entries leaves: CHANGELOG.md with `Version: <version>` under the heading of each of them that has none, those in files moved into it, and the files to delete. Every other byte of CHANGELOG.md stays.
export function stamp(
	sources: ChangelogSources,
	anchors: readonly string[],
	version: string
): { readonly log: string; readonly moved: readonly string[] } {
	if (!RELEASE_VERSION.test(version)) throw new Error(`a version is X.Y.Z: "${version}" is not`);
	// reads every entry first, so a fault in any of them stops the release before anything is written
	const listed = allEntries(sources).filter(
		(entry) => entry.version === null && anchors.includes(entry.anchor)
	);
	const lines = (sources.log ?? '').split('\n');
	// last entry first, so a line inserted below leaves the line numbers above it right
	for (const entry of listed.filter((e) => e.file === CHANGELOG).reverse()) {
		const next = lines[entry.line] ?? '';
		lines.splice(entry.line, 0, '', `Version: ${version}`, ...(next.trim() === '' ? [] : ['']));
	}
	const files = listed.filter((e) => e.file !== CHANGELOG);
	// oldest first, each put ahead of those of its day, so they end up in the order listed
	const log = files.reduceRight((text, entry) => insert(text, entry, version), lines.join('\n'));
	return { log, moved: files.map((e) => e.file) };
}

// An entry's lead and the paragraphs after it, as they stand in its file: not its Version: line, and not its pointer line.
function body(entry: ChangelogEntry): string {
	const paragraphs = entry.markdown
		.split('\n')
		.slice(1)
		.join('\n')
		.trim()
		.split(/\n[ \t]*\n/);
	if (entry.version !== null) paragraphs.shift();
	if (entry.pointer !== null) paragraphs.pop();
	return paragraphs.join('\n\n').trim();
}

// A release's tag, as the workflow takes it: vX.Y.Z, or a prerelease's vX.Y.Z-rc.1
const TAG = /^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

// A link written in an entry, from the repo's root, as a release's page on GitHub must lead it: an address with a scheme as written; a file of the repo, or an anchor of the Changelog itself, to that file at the tag, since a path read from under /releases/ leads nowhere.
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

// The release notes of the listed entries: a `### <kind> — <name>` section each, with its lead and the rest, Added first, then Improved, then Fixed, each kind newest first. A link to a file of the repo leads to it on GitHub at `tag`. Empty when no entry is listed.
export function notes(sources: ChangelogSources, anchors: readonly string[], tag: string): string {
	if (!TAG.test(tag)) throw new Error(`a tag is vX.Y.Z: "${tag}" is not`);
	const entries = allEntries(sources);
	const sections = CHANGE_KINDS.flatMap((kind) =>
		entries.flatMap((entry) =>
			entry.kind === kind && anchors.includes(entry.anchor)
				? [`### ${entry.kind} — ${entry.name}\n\n${linksAtTag(body(entry), tag)}`]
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
	'  --stamp X.Y.Z --anchors <file>         write Version: X.Y.Z under each listed entry that has none, moving those in changelog/ into CHANGELOG.md',
	'  --notes --anchors <file> --tag vX.Y.Z  print Markdown release notes for the listed entries, their links to the repo at the tag'
].join('\n');

// Runs one mode over the Changelog in `cwd`; what it prints, or throws a message.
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
	const modes = [values.unreleased === true, values.stamp !== undefined, values.notes === true];
	if (modes.filter(Boolean).length !== 1) throw new Error(USAGE);
	const sources = () => {
		const read = readChangelogSources(cwd);
		if (read.log === null) throw new Error(`no ${CHANGELOG} in ${cwd}`);
		return read;
	};
	if (values.unreleased === true) return `${JSON.stringify(unreleased(sources()))}\n`;
	if (values.anchors === undefined) throw new Error(`--anchors <file> is needed\n${USAGE}`);
	const anchors = readAnchors(values.anchors);
	if (values.stamp !== undefined) {
		const before = sources();
		const { log, moved } = stamp(before, anchors, values.stamp);
		if (log !== before.log) writeFileSync(join(cwd, CHANGELOG), log);
		for (const file of moved) rmSync(join(cwd, file));
		return '';
	}
	if (values.tag === undefined) throw new Error(`--tag vX.Y.Z is needed\n${USAGE}`);
	return notes(sources(), anchors, values.tag);
}

if (import.meta.filename === process.argv[1]) {
	try {
		process.stdout.write(run(process.argv.slice(2)));
	} catch (error) {
		console.error(error instanceof Error ? error.message : String(error));
		process.exit(1);
	}
}
