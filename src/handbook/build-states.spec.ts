// The Key of Build states: the table in the Fleet's Article (the Board's links to it) that says which Standings each Build state can lead to. It is held to `standingOf`, the one rule, so it cannot drift: it claims no pair the rule never gives and leaves out none it does.
import { describe, expect, it } from 'vitest';
import { BUILD_STATE_WORDS } from '../ui-fleet.js';
import { STANDING_WORDS } from '../ui.js';
import type { BuildState } from '../builds.js';
import {
	standingOf,
	type BuildEnd,
	type History,
	type PullFact,
	type Standing,
	type StandingInput
} from '../standing.js';
import { readHandbook } from './handbook.js';
import { links, plain, type Article, type Block, type Inline } from './reader.js';

const NOW = '2026-10-30T12:00:00.000Z';
const URL = 'https://code.example/pull/9';
const DRAFTED = { url: URL, at: '2026-10-29T08:00:00.000Z' };

// The blocks under the heading at `anchor`, down to the next heading of its level or above; the whole Article for ''
function sectionBlocks(article: Article, anchor: string): readonly Block[] {
	if (anchor === '') return article.blocks;
	const at = article.blocks.findIndex((b) => b.kind === 'heading' && b.anchor === anchor);
	const head = article.blocks[at];
	if (head?.kind !== 'heading') throw new Error(`${article.file} has no heading ${anchor}`);
	const rest = article.blocks.slice(at + 1);
	const end = rest.findIndex((b) => b.kind === 'heading' && b.level <= head.level);
	return end < 0 ? rest : rest.slice(0, end);
}

// What the Code host may say of a Feature's pull request: nothing, open as a draft or published, merged lately or long ago, closed unmerged
const PULLS: readonly (PullFact | undefined)[] = [
	undefined,
	{ state: 'open', url: URL, draft: true },
	{ state: 'open', url: URL, draft: false },
	{ state: 'merged', url: URL, at: '2026-10-29T09:00:00.000Z' },
	{ state: 'merged', url: URL, at: '2026-09-01T09:00:00.000Z' },
	{ state: 'closed', url: URL }
];

const ENDED = [
	'handedBack',
	'draftOpened',
	'failed',
	'stopped',
	'paused'
] as const satisfies readonly BuildEnd['state'][];

// Every Standing the rule gives a Feature whose latest Build is in `state`, over every Signal it can carry, whether the Tracker lists it, what the Code host says of its pull request, and whether a Logbook says a draft opened
function reached(state: BuildState): Set<Standing> {
	const found = new Set<Standing>();
	const give = (i: StandingInput) => {
		const answer = standingOf(i);
		if (answer !== null) found.add(answer.standing);
	};
	const base: StandingInput = {
		held: null,
		signal: null,
		listed: true,
		history: { last: null, pull: null },
		pause: null,
		now: NOW
	};
	// a Slot holds a Feature whose Build is Building, whatever else it carries
	if (state === 'building') {
		for (const signal of [null, 'go', 'waiting'] as const)
			give({ ...base, held: '2026-10-30T11:00:00.000Z', signal });
		return found;
	}
	const ends: readonly (BuildEnd | null)[] =
		state === 'queued'
			? // a Queued Build follows any earlier end
				[null, ...ENDED.map((s): BuildEnd => ({ state: s, reason: null, at: NOW }))]
			: [{ state, reason: null, at: NOW }];
	// a Queued Build is a Feature of the Tracker's Queue, so it carries the Go; any other state may carry any Signal
	const signals = state === 'queued' ? (['go'] as const) : ([null, 'go', 'waiting'] as const);
	// and the Tracker lists it, in the Queue
	const listings = state === 'queued' ? [true] : [true, false];
	for (const last of ends)
		for (const listed of listings)
			for (const signal of signals)
				for (const pull of PULLS)
					for (const drafted of [null, DRAFTED]) {
						// a Draft opened Build is the draft's own
						if (state === 'draftOpened' && drafted === null) continue;
						const history: History = { last, pull: drafted };
						give({ ...base, signal, listed, history, ...(pull === undefined ? {} : { pull }) });
					}
	return found;
}

type Table = Extract<Block, { kind: 'table' }>;

const strong = (inlines: readonly Inline[]): string[] =>
	inlines.flatMap((i) =>
		i.kind === 'strong'
			? [plain(i.children)]
			: i.kind === 'text' || i.kind === 'code'
				? []
				: strong(i.children)
	);

// The Build-state table of an Article's section: its one table whose first column is headed "Build state"
function keyOf(slug: string, anchor: string): Table {
	const article = readHandbook().articles.get(slug);
	if (article === undefined) throw new Error(`no Article ${slug}`);
	const tables = sectionBlocks(article, anchor).filter(
		(b): b is Table => b.kind === 'table' && plain(b.head[0] ?? []) === 'Build state'
	);
	const [table] = tables;
	if (tables.length !== 1 || table === undefined)
		throw new Error(`${slug}#${anchor} has ${String(tables.length)} Build-state tables, not one`);
	return table;
}

// The words of each row: its Build state, its mark, and the Standings it names in bold
const rowsOf = (table: Table) =>
	table.rows.map((r) => ({
		state: plain(r[0] ?? []),
		mark: plain(r[1] ?? []),
		leads: strong(r[2] ?? [])
	}));

// The Key is written once, in the Fleet's Article; the Board's Article links to it
const KEY = { slug: 'fleet', anchor: 'what-each-build-state-leads-to' } as const;

// every Build state, in the order the Key lists them
const states: readonly BuildState[] = [
	'queued',
	'building',
	'handedBack',
	'draftOpened',
	'failed',
	'stopped',
	'paused'
];

describe('the Build-state Key in the Fleet Article', () => {
	const key = rowsOf(keyOf(KEY.slug, KEY.anchor));

	it('has one row for each Build state, in its word, with a mark of its own', () => {
		expect(Object.keys(BUILD_STATE_WORDS)).toEqual(states);
		expect(key.map((r) => r.state)).toEqual(states.map((s) => BUILD_STATE_WORDS[s]));
		for (const r of key) expect(r.mark).not.toBe('');
		expect(new Set(key.map((r) => r.mark)).size).toBe(key.length);
	});

	it.each(states)('names for %s exactly the Standings the rule gives', (state) => {
		const row = key.find((r) => r.state === BUILD_STATE_WORDS[state]);
		const named = (row?.leads ?? []).sort();
		const given = [...reached(state)].map((s) => STANDING_WORDS[s]).sort();
		expect(named).toEqual(given);
	});
});

describe('the Build-state Key', () => {
	it('is written once: the Board Article holds no copy and links to the Fleet Article’s', () => {
		const board = readHandbook().articles.get('ui');
		if (board === undefined) throw new Error('no Article ui');
		const blocks = sectionBlocks(board, 'the-board');
		expect(blocks.some((b) => b.kind === 'table' && plain(b.head[0] ?? []) === 'Build state')).toBe(
			false
		);
		expect(links(blocks).map((l) => l.href)).toContain(`${KEY.slug}.md#${KEY.anchor}`);
	});

	it('reads every Standing out of the rule, so a Build state cannot lead to a Standing it never gives', () => {
		// the rule itself: a held Feature is Building, and a Queued Build's Feature is in the Queue
		expect([...reached('building')]).toEqual(['building']);
		expect([...reached('queued')]).toEqual(['queue']);
		// no Build state leads to Building by a Signal or a pull request
		for (const s of ENDED) expect(reached(s).has('building')).toBe(false);
	});
});
