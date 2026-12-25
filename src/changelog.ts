// The Changelog read as data: one entry per Feature, newest first, each held to the form docs/agents/changelog.md sets. A release's entries stand in CHANGELOG.md; an entry no release holds yet is a file of its own in changelog/, until the release workflow moves it there (docs/adr/0069-a-changelog-entry-is-a-file-of-its-own-until-its-release.md). The one reader of both, for the docs site, `nightjar ui`, the branch check and the release workflow. It reads them with the Articles' own reader, so the Markdown is read once, the same way; a fault in the form throws `ArticleError` with the file and line.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CHANGELOG } from './handbook/handbook.js';
import {
	ArticleError,
	plain,
	readArticle,
	readFragment,
	slug,
	type Block,
	type Inline
} from './handbook/reader.js';
import { isOlder, RELEASE_VERSION } from './version.js';

// the folder of the entries no release holds yet, one file each
export const CHANGELOG_ENTRIES = 'changelog';

// whether a path under the repo is an entry's own file
export const isEntryFile = (path: string): boolean =>
	path.startsWith(`${CHANGELOG_ENTRIES}/`) &&
	path.endsWith('.md') &&
	!path.slice(CHANGELOG_ENTRIES.length + 1).includes('/');

export const CHANGE_KINDS = ['Added', 'Improved', 'Fixed'] as const;
export type ChangeKind = (typeof CHANGE_KINDS)[number];

export interface ChangelogEntry {
	// the day the entry was written, YYYY-MM-DD
	readonly date: string;
	readonly kind: ChangeKind;
	readonly name: string;
	// the date and a slug of the name, which never changes once the entry has a version
	readonly anchor: string;
	// the release that shipped it, written only by the release workflow; null while it is Unreleased
	readonly version: string | null;
	// one sentence of at most 25 words
	readonly lead: readonly Inline[];
	// one to five sentences, as paragraphs
	readonly rest: readonly Block[];
	// the `Feature: #N.` and `Decision: <path>.` line, or null when the entry has none
	readonly pointer: readonly Inline[] | null;
	// the file that holds it, CHANGELOG.md or its own under changelog/, and the line of its `##` heading there
	readonly file: string;
	readonly line: number;
	// its section as written, from its heading to the next entry's, trimmed
	readonly markdown: string;
}

export interface ChangelogRelease {
	// null for the entries no release holds yet, Unreleased
	readonly version: string | null;
	readonly entries: readonly ChangelogEntry[];
}

const HEADING = new RegExp(`^(\\d{4}-\\d{2}-\\d{2}) — (${CHANGE_KINDS.join('|')}) — (\\S.*)$`);
const VERSION = /^Version:/;
const POINTER = /^(?:Feature|Decision):/;
const POINTER_FORM = /^(?:Feature: #\d+\.(?: Decision: \S+\.)?|Decision: \S+\.)$/;
const MAX_LEAD_WORDS = 25;
const MAX_SENTENCES = 5;

// An entry's anchor: its date, a hyphen, and GitHub's slug of its name (`2026-12-11-the-changelog`).
export const entryAnchor = (date: string, name: string): string => `${date}-${slug(name)}`;

// `Changelog: none, <why>`: a line of a commit message that excuses a branch which changes an Article and adds no entry; the reason after the comma is what excuses it.
export const excuses = (line: string): boolean => /^\s*Changelog:\s*none\s*,\s*\S/i.test(line);

// The first line of `text` that excuses, as written, or null when none does. The `changelog` Step ends its answer with one when no entry is due, and Nightjar commits it.
export const excuseIn = (text: string): string | null =>
	text.split('\n').find(excuses)?.trim() ?? null;

// A date that names a real day of the calendar.
const realDay = (date: string): boolean => {
	const day = new Date(`${date}T00:00:00Z`);
	return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === date;
};

// The words of inline text with each code span as one word, so a stop inside code ends no sentence.
const prose = (inlines: readonly Inline[]): string =>
	inlines
		.map((i) => (i.kind === 'text' ? i.text : i.kind === 'code' ? 'code' : prose(i.children)))
		.join('');

// The sentences of prose: each ends at a `.`, `!` or `?` (and any closing quote or bracket) before a space or the end. A stop inside a number, as in 0.11.0, or after "e.g." or "i.e." ends none.
const sentences = (text: string): number =>
	text
		.replace(/\b(?:e\.g|i\.e)\./gi, 'eg')
		.trim()
		.split(/(?<=[.!?]["'”’)\]]*)\s+/)
		.filter((s) => s.trim() !== '').length;

const words = (text: string): number => text.split(/\s+/).filter((w) => w !== '').length;

const paragraphText = (block: Block | undefined): string | null =>
	block?.kind === 'paragraph' ? plain(block.text).replace(/\s+/g, ' ').trim() : null;

type Heading = Extract<Block, { kind: 'heading' }>;

// One entry: its `##` heading and the blocks under it, up to the next.
function readEntry(
	file: string,
	heading: Heading,
	body: readonly Block[]
): Omit<ChangelogEntry, 'markdown'> {
	const fail = (line: number, why: string) => new ArticleError(file, line, why);
	const title = plain(heading.text).trim();
	const form = HEADING.exec(title);
	const kind = CHANGE_KINDS.find((k) => k === form?.[2]);
	if (form === null || kind === undefined)
		throw fail(
			heading.line,
			`an entry's heading is "<YYYY-MM-DD> — <${CHANGE_KINDS.join('|')}> — <name>", with em dashes: "${title}" is not`
		);
	const [, date = '', , name = ''] = form;
	if (!realDay(date)) throw fail(heading.line, `${date} is not a day of the calendar`);
	const inner = body.find((b) => b.kind === 'heading');
	if (inner !== undefined)
		throw fail(inner.line, 'a ### heading inside an entry: an entry has none');

	let at = 0;
	let version: string | null = null;
	const first = paragraphText(body[0]);
	if (first !== null && VERSION.test(first)) {
		version = first.replace(VERSION, '').trim();
		if (!RELEASE_VERSION.test(version))
			throw fail(body[0]?.line ?? heading.line, `a Version: line names X.Y.Z: "${first}" does not`);
		at = 1;
	}
	const stray = body.slice(at).find((b) => VERSION.test(paragraphText(b) ?? ''));
	if (stray !== undefined)
		throw fail(stray.line, 'a Version: line goes right under the heading, and only once');

	const last = body.at(-1);
	const pointerText = body.length > at ? paragraphText(last) : null;
	const hasPointer = pointerText !== null && POINTER.test(pointerText);
	if (hasPointer && !POINTER_FORM.test(pointerText))
		throw fail(
			last?.line ?? heading.line,
			'a pointer line is "Feature: #N.", "Decision: <path>.", or both in that order'
		);
	const blocks = body.slice(at, hasPointer ? -1 : undefined);

	const lead = blocks[0];
	if (lead?.kind !== 'paragraph')
		throw fail(lead?.line ?? heading.line, 'an entry with no lead: it starts with one sentence');
	const leadText = prose(lead.text);
	if (sentences(leadText) > 1)
		throw fail(lead.line, 'a lead of more than one sentence: the rest goes in the next paragraph');
	if (words(leadText) > MAX_LEAD_WORDS)
		throw fail(
			lead.line,
			`a lead of ${String(words(leadText))} words: it holds at most ${String(MAX_LEAD_WORDS)}`
		);

	const rest = blocks.slice(1);
	const other = rest.find((b) => b.kind !== 'paragraph');
	if (other !== undefined)
		throw fail(
			other.line,
			'an entry is written in sentences: no list, table, code, quote or image'
		);
	const count = rest.reduce(
		(n, b) => n + (b.kind === 'paragraph' ? sentences(prose(b.text)) : 0),
		0
	);
	if (count < 1 || count > MAX_SENTENCES)
		throw fail(
			rest[0]?.line ?? lead.line,
			`${String(count)} sentences after the lead: an entry has one to ${String(MAX_SENTENCES)}`
		);

	return {
		date,
		kind,
		name,
		anchor: entryAnchor(date, name),
		version,
		lead: lead.text,
		rest,
		pointer: hasPointer && last?.kind === 'paragraph' ? last.text : null,
		file,
		line: heading.line
	};
}

// The lines of `text` from the line `from` to the one before `to`, both counted from 1, trimmed.
const section = (text: string, from: number, to?: number): string =>
	text
		.replace(/\r\n?/g, '\n')
		.split('\n')
		.slice(from - 1, to === undefined ? undefined : to - 1)
		.join('\n')
		.trim();

// The entries of a changelog, in file order. Its `# ` title and the text before the first `##` are the file's own; each `##` section is an entry.
export function readChangelog(file: string, text: string): ChangelogEntry[] {
	const { blocks } = readArticle(file, text);
	const sections: { heading: Heading; body: Block[] }[] = [];
	for (const block of blocks) {
		if (block.kind === 'heading' && block.level === 2) sections.push({ heading: block, body: [] });
		else sections.at(-1)?.body.push(block);
	}
	const entries: ChangelogEntry[] = [];
	const seen = new Map<string, number>();
	for (const [i, { heading, body }] of sections.entries()) {
		const entry = {
			...readEntry(file, heading, body),
			markdown: section(text, heading.line, sections[i + 1]?.heading.line)
		};
		const twin = seen.get(entry.anchor);
		if (twin !== undefined)
			throw new ArticleError(
				file,
				entry.line,
				`a second entry with the anchor ${entry.anchor}: the first is on line ${String(twin)}`
			);
		seen.set(entry.anchor, entry.line);
		const above = entries.at(-1);
		if (above !== undefined && entry.date > above.date)
			throw new ArticleError(
				file,
				entry.line,
				`an entry of ${entry.date} below one of ${above.date}: entries go newest first`
			);
		entries.push(entry);
	}
	return entries;
}

// The entry of a file of its own: one `##` section and nothing before it.
export function readEntryFile(file: string, text: string): ChangelogEntry {
	const lines = text.replace(/\r\n?/g, '\n').split('\n');
	const top = lines.findIndex((l) => l.trim() !== '');
	const alone = (line: number) =>
		new ArticleError(file, line, 'an entry file holds one entry, which starts at its ## heading');
	if (!lines[top]?.startsWith('## ')) throw alone(Math.max(top, 0) + 1);
	const [heading, ...body] = readFragment(file, text);
	if (heading?.kind !== 'heading') throw alone(top + 1);
	const second = body.find((b) => b.kind === 'heading' && b.level === 2);
	if (second !== undefined) throw alone(second.line);
	return { ...readEntry(file, heading, body), markdown: section(text, heading.line) };
}

export interface ChangelogSource {
	// its path under the repo
	readonly file: string;
	readonly text: string;
}

// The Changelog as it stands in a repo or an install: CHANGELOG.md's text, null where there is none, and each entry file.
export interface ChangelogSources {
	readonly log: string | null;
	readonly entries: readonly ChangelogSource[];
}

export function readChangelogSources(root: string): ChangelogSources {
	const absent = <T>(read: () => T, none: T): T => {
		try {
			return read();
		} catch (error) {
			if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return none;
			throw error;
		}
	};
	const names = absent(() => readdirSync(join(root, CHANGELOG_ENTRIES)), []);
	return {
		log: absent<string | null>(() => readFileSync(join(root, CHANGELOG), 'utf8'), null),
		entries: names
			.map((name) => `${CHANGELOG_ENTRIES}/${name}`)
			.filter(isEntryFile)
			.sort()
			.map((file) => ({ file, text: readFileSync(join(root, file), 'utf8') }))
	};
}

// Every entry, newest first: CHANGELOG.md's and each file's. On one day the files stand above CHANGELOG.md's, a later Feature's number above an earlier one's, which is where a release puts them.
export function allEntries(sources: ChangelogSources): ChangelogEntry[] {
	const log = sources.log ?? '';
	const released = log.trim() === '' ? [] : readChangelog(CHANGELOG, log);
	const files = [...sources.entries]
		.sort((a, b) => b.file.localeCompare(a.file, 'en', { numeric: true }))
		.map(({ file, text }) => readEntryFile(file, text));
	const seen = new Map(released.map((e) => [e.anchor, e]));
	for (const entry of files) {
		const twin = seen.get(entry.anchor);
		if (twin !== undefined)
			throw new ArticleError(
				entry.file,
				entry.line,
				`a second entry with the anchor ${entry.anchor}: the first is in ${twin.file}, line ${String(twin.line)}`
			);
		seen.set(entry.anchor, entry);
	}
	// the sort keeps the order of entries of one day
	return [...files, ...released].sort((a, b) => b.date.localeCompare(a.date));
}

// The anchor of a release's heading, on the docs site and in `nightjar ui`: `unreleased`, or the version with its stops hyphens, `v0-11-0`, which no entry's anchor (a date first) can be.
export const releaseAnchor = (version: string | null): string =>
	version === null ? 'unreleased' : `v${version.replace(/\./g, '-')}`;

// A release as its heading names it.
export const releaseName = (version: string | null): string => version ?? 'Unreleased';

// A pointer line's `#N` as a link to that issue under `issues` (the repo's issues on GitHub); the rest of it as it is written.
export function linkIssues(inlines: readonly Inline[], line: number, issues: string): Inline[] {
	return inlines.flatMap((i): Inline[] => {
		if (i.kind === 'text') {
			return i.text
				.split(/(#\d+)/)
				.filter((part) => part !== '')
				.map((part): Inline => {
					const issue = /^#(\d+)$/.exec(part)?.[1];
					return issue === undefined
						? { kind: 'text', text: part }
						: {
								kind: 'link',
								href: `${issues}/${issue}`,
								line,
								children: [{ kind: 'text', text: part }]
							};
				});
		}
		return i.kind === 'code' || i.kind === 'link'
			? [i]
			: [{ ...i, children: linkIssues(i.children, line, issues) }];
	});
}

// The entries by release: Unreleased first, left out when it holds none, then each version newest first, each group's entries in file order.
export function byRelease(entries: readonly ChangelogEntry[]): ChangelogRelease[] {
	const groups = new Map<string | null, ChangelogEntry[]>();
	for (const entry of entries) {
		const group = groups.get(entry.version);
		if (group === undefined) groups.set(entry.version, [entry]);
		else group.push(entry);
	}
	const versions = [...groups.keys()]
		.filter((v): v is string => v !== null)
		.sort((a, b) => (isOlder(a, b) ? 1 : isOlder(b, a) ? -1 : 0));
	const unreleased = groups.get(null);
	return [
		...(unreleased === undefined ? [] : [{ version: null, entries: unreleased }]),
		...versions.map((version) => ({ version, entries: groups.get(version) ?? [] }))
	];
}
