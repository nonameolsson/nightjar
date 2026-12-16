// The docs' cross-links, held to the code: every inline mention of a command, a flag, a `factory.json` key, a Signal or a view of `nightjar ui` in an Article links to its entry in docs/articles/reference/.
// The surface comes from the code, as scripts/site/reference.ts reads it, so no list here is kept by hand. A mention is inline code only; fenced blocks, headings, code already inside a link and the reference Articles are left alone.
// A name that is also an ordinary word is matched only where nothing else could be meant (see `mentionOf`), so a correct sentence never fails: a few mentions are missed instead.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, posix } from 'node:path';
import { slug } from '../src/handbook/reader.js';
import { DEFAULT_SIGNAL_NAMES, SIGNALS } from '../src/signals.js';
import { VIEWS } from '../src/ui-views.js';
import { COMMANDS, REFERENCE, commandNames, keysOf, toNode } from './site/reference.js';
import { configJsonSchemaText } from '../src/config.js';

// The pages held to this: every Article outside the reference, the Ticket contract and the adapter guide.
export const LINK_PAGES = ['docs/articles', 'docs/ticket-contract.md', 'docs/custom-adapters.md'];

// Where a mention should link: a reference Article, and the anchor of its entry.
export interface Target {
	readonly page: 'cli.md' | 'factory-json.md' | 'signals.md';
	readonly anchor: string;
}

export interface LinkSurface {
	// a command's name (`build`) to its entry
	readonly commands: ReadonlyMap<string, Target>;
	// a flag (`--watch`) to its command's entry, for a flag only one command has
	readonly flags: ReadonlyMap<string, Target>;
	// a key's full path (`limits.ticketUsd`) to its entry
	readonly keys: ReadonlyMap<string, Target>;
	// a Signal's default name (`factory-go`) to its entry
	readonly signals: ReadonlyMap<string, Target>;
	// a view's address (`/#fleet`) to its entry under `nightjar ui`
	readonly views: ReadonlyMap<string, Target>;
	// the top-level keys a nested key also ends with (`allowedCommands`, as `workflows.<name>.allowedCommands`)
	readonly nested: ReadonlySet<string>;
}

const OVERVIEW = '`nightjar --help`';
const cliEntry = (heading: string): Target => ({ page: 'cli.md', anchor: slug(heading) });

// The flags a usage text names: `--watch`, `--allow-host`.
const flagsIn = (usage: string): string[] => [
	...new Set([...usage.matchAll(/(?<![\w-])--[a-z]+(?:-[a-z]+)*/g)].map((m) => m[0]))
];

// The surface the Articles link to, read from the code.
export function linkSurface(): LinkSurface {
	const commands = new Map<string, Target>();
	const owners = new Map<string, Target[]>();
	const inOverview = new Set<string>();
	for (const [heading, usage] of COMMANDS) {
		if (heading === OVERVIEW) {
			for (const f of flagsIn(usage)) inOverview.add(f);
			continue;
		}
		for (const c of commandNames(heading)) commands.set(c, cliEntry(heading));
		for (const f of flagsIn(usage)) owners.set(f, [...(owners.get(f) ?? []), cliEntry(heading)]);
	}
	// A flag of one command links to it; one only the overview names (`--version`) to the overview; one of several commands to none, unless its command is named with it.
	const flags = new Map<string, Target>();
	for (const [f, of] of owners) if (of.length === 1 && of[0] !== undefined) flags.set(f, of[0]);
	for (const f of inOverview) if (!owners.has(f)) flags.set(f, cliEntry(OVERVIEW));
	const keys = new Map<string, Target>();
	const paths = [...keysOf(toNode(JSON.parse(configJsonSchemaText()))).keys()];
	for (const path of paths)
		keys.set(path, { page: 'factory-json.md', anchor: slug(`\`${path}\``) });
	const nested = new Set(
		paths.filter((p) => p.includes('.')).map((p) => p.slice(p.lastIndexOf('.') + 1))
	);
	const signals = new Map<string, Target>(
		SIGNALS.map((s) => [
			DEFAULT_SIGNAL_NAMES[s],
			{ page: 'signals.md', anchor: slug(`\`${DEFAULT_SIGNAL_NAMES[s]}\``) }
		])
	);
	const views = new Map<string, Target>(
		VIEWS.map(([view, word]) => [`/#${view}`, { page: 'cli.md', anchor: slug(word) }])
	);
	return { commands, flags, keys, signals, views, nested };
}

// A bare top-level key that is one ordinary word (`check`, `setup`, `model`), or that a nested key also ends with (`allowedCommands`, which a Workflow has too), counts only right beside factory.json: "`factory.json`'s `trusted`", or "`sources` in `factory.json`" when no other key comes before it with "and" or "or" (a Workflow's "`model` and `effort` in `factory.json`" is not the top-level `effort`).
const ORDINARY = /^[a-z]+$/;
const OWNED_BY_FACTORY = /factory\.json`?'s\s+$/;
const IN_FACTORY = /^\s+(?:in|from)\s+`?factory\.json/;
const LISTED = /(?:\band|\bor|,)\s+$/;

// What one inline code span names, and where it links; null for anything else. `before` and `after` are the text of its line on either side of it.
//
// - `nightjar <command> ...` is that command; `nightjar --watch` is the flag's command; `nightjar 42` is `nightjar build`.
// - A flag alone (`--watch`, `--poll 60`) is its command's, when only one command has it.
// - A Signal by its default name (`factory-go`), unless the word after it is "event".
// - A view of `nightjar ui` by its address (`/#fleet`).
// - A key by its full path (`limits.ticketUsd`, `explore.serve`), or a top-level key that is neither one ordinary word nor a nested key's name too (`defaultWorkflow`, `$schema`). Any other top-level key (`check`, `allowedCommands`) counts only right beside factory.json (`ORDINARY`), and a leaf on its own (`ticketUsd`) never does.
export function mentionOf(
	code: string,
	surface: LinkSurface,
	before = '',
	after = ''
): Target | null {
	const text = code.trim();
	const words = text.split(/\s+/);
	const [first = '', second = ''] = words;
	if (first === 'nightjar' && words.length > 1) {
		if (surface.commands.has(second)) return surface.commands.get(second) ?? null;
		if (second === '--help' || second === '-h') return cliEntry(OVERVIEW);
		if (second.startsWith('--')) return surface.flags.get(second.split('=')[0] ?? '') ?? null;
		if (/^#?\d+$/.test(second)) return surface.commands.get('build') ?? null;
		return null;
	}
	if (first.startsWith('--') && words.length <= 2)
		return surface.flags.get(first.split('=')[0] ?? '') ?? null;
	if (words.length > 1) return null;
	const view = surface.views.get(text);
	if (view !== undefined) return view;
	const signal = surface.signals.get(text);
	// "the `needs-info` event" is the ledger's event of that name, not the Signal
	if (signal !== undefined) return /^\s+event\b/.test(after) ? null : signal;
	const key = surface.keys.get(text);
	if (key === undefined) return null;
	if (!ORDINARY.test(text) && !surface.nested.has(text)) return key;
	if (OWNED_BY_FACTORY.test(before)) return key;
	return IN_FACTORY.test(after) && !LISTED.test(before) ? key : null;
}

export interface Mention {
	readonly line: number;
	readonly code: string;
	readonly target: Target;
}

// The inline code spans of a line, each with where it starts and ends (backticks included), as CommonMark reads them: a run of n backticks closes on the next run of n.
export function codeSpans(line: string): { start: number; end: number; code: string }[] {
	const spans: { start: number; end: number; code: string }[] = [];
	const runs = [...line.matchAll(/`+/g)];
	for (let i = 0; i < runs.length; i++) {
		const open = runs[i];
		if (open === undefined) continue;
		const at = runs.findIndex((r, j) => j > i && r[0].length === open[0].length);
		if (at < 0) continue;
		const close = runs[at];
		if (close === undefined) continue;
		const start = open.index;
		const end = close.index + close[0].length;
		spans.push({ start, end, code: line.slice(start + open[0].length, close.index) });
		i = at;
	}
	return spans;
}

// The ranges of a line that are a link's label: `[label](href)`, `[label][ref]`, and the text of an `<a>`. Code spans are masked first, so a `]` in code does not end a label.
function linkLabels(masked: string): { start: number; end: number }[] {
	const out: { start: number; end: number }[] = [];
	for (const m of masked.matchAll(/\[([^\]]*)\](?:\([^)]*\)|\[[^\]]*\])/g))
		out.push({ start: m.index, end: m.index + 1 + (m[1] ?? '').length });
	for (const m of masked.matchAll(/<a\s[^>]*>.*?<\/a>/g))
		out.push({ start: m.index, end: m.index + m[0].length });
	return out;
}

// Every mention of a surface item in a Markdown page that is not inside a link, outside fenced blocks and headings.
export function unlinkedMentions(source: string, surface: LinkSurface): Mention[] {
	const lines = source.replace(/\r\n?/g, '\n').split('\n');
	const found: Mention[] = [];
	let fence = '';
	let comment = false;
	lines.forEach((line, i) => {
		const marker = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
		if (fence !== '') {
			if (marker !== undefined && marker[0] === fence[0] && marker.length >= fence.length)
				fence = '';
			return;
		}
		if (marker !== undefined) {
			fence = marker;
			return;
		}
		if (comment || line.includes('<!--')) {
			comment = !line.includes('-->');
			return;
		}
		if (/^ {0,3}#{1,6}\s/.test(line)) return;
		const spans = codeSpans(line);
		let masked = line;
		for (const s of spans)
			masked = masked.slice(0, s.start) + 'x'.repeat(s.end - s.start) + masked.slice(s.end);
		const labels = linkLabels(masked);
		for (const s of spans) {
			if (labels.some((l) => s.start >= l.start && s.end <= l.end)) continue;
			const target = mentionOf(s.code, surface, line.slice(0, s.start), line.slice(s.end));
			if (target !== null) found.push({ line: i + 1, code: s.code, target });
		}
	});
	return found;
}

// The link a page writes to a target: the reference Article's path from the page's folder, and the anchor.
export function hrefFrom(file: string, target: Target): string {
	const page = posix.relative(posix.dirname(file), `${REFERENCE}/${target.page}`);
	return target.anchor === '' ? page : `${page}#${target.anchor}`;
}

// What is wrong with one page: each unlinked mention, with the file, the line and the link it should have.
export function linkFaults(
	file: string,
	surface: LinkSurface,
	source: string = readFileSync(file, 'utf8')
): string[] {
	return unlinkedMentions(source, surface).map(
		(m) =>
			`${file}:${String(m.line)}: \`${m.code}\` is not a link; write it as [\`${m.code}\`](${hrefFrom(file, m.target)})`
	);
}

// The Markdown files under a path, the reference Articles left out.
export function linkPages(paths: readonly string[] = LINK_PAGES): string[] {
	const walk = (path: string): string[] =>
		statSync(path).isDirectory()
			? readdirSync(path)
					.sort()
					.flatMap((name) => walk(join(path, name)))
			: path.endsWith('.md')
				? [path]
				: [];
	return paths.flatMap(walk).filter((p) => !p.startsWith(`${REFERENCE}/`));
}
