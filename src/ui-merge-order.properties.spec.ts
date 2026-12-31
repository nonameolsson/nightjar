import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { featureMarker, markConflictsHandedOver, mayGetConflictFix } from './build.js';
import type { NightjarDraft, OpenPull } from './code-host.js';
import { holds } from './fakes/property.js';
import { draftPlace } from './handed-draft.js';
import type { LogbookEntry } from './logbook.js';
import { dryRun } from './queue.js';
import type { Signal } from './signals.js';
import type { TestMergeAnswer } from './test-merges.js';
import { FakeTracker } from './fakes/tracker.js';
import {
	conflictTurns,
	mergeOrderHtml,
	mergeOrderShown,
	mergePlaceHtml,
	type PullForTurn,
	type PullInLine
} from './ui-merge-order.js';

const number = fc.integer({ min: 1, max: 8 });
// any title, file name or reason, markup among them
const text = fc.oneof(
	fc.string({ unit: 'binary', minLength: 1, maxLength: 30 }),
	fc.constantFrom('<b>', '</code><script>x</script>', '"><img src=x>', '&amp;', 'a$&b')
);
const files = fc.uniqueArray(text, { maxLength: 6 });

const inLine: fc.Arbitrary<PullInLine[]> = fc.uniqueArray(
	fc.record(
		{
			number,
			conflicting: fc.boolean(),
			url: fc.oneof(
				fc.webUrl({ withQueryParameters: true, withFragments: true }),
				text,
				fc.constant('https://x/"><b>')
			),
			feature: fc.stringMatching(/^[1-9][0-9]{0,3}$/),
			title: text
		},
		{ requiredKeys: ['number', 'conflicting', 'url', 'feature'] }
	),
	{ selector: (p) => p.number, maxLength: 8 }
);

const merges = fc.record({
	kind: fc.constant('merges' as const),
	tips: fc.constant({ base: 'base', branches: {} }),
	pulls: fc.uniqueArray(
		fc.record({ number, branch: fc.constant('factory/1-x'), conflicts: files }),
		{ selector: (p) => p.number, maxLength: 8 }
	),
	clashes: fc.uniqueArray(
		fc.record({
			pulls: fc
				.tuple(number, number)
				.filter(([a, b]) => a !== b)
				.map(([a, b]): [number, number] => (a < b ? [a, b] : [b, a])),
			files
		}),
		{ selector: (c) => c.pulls.join('-'), maxLength: 16 }
	),
	unread: fc.constant([])
});

const answer: fc.Arbitrary<TestMergeAnswer> = fc.oneof(
	merges,
	fc.record({ kind: fc.constant('fault' as const), reason: text })
);

// What a Feature with an open pull request waits on: its Signals and the hand-back its Logbook ends in
const WAITS = {
	nobody: { signals: [], cause: undefined },
	review: { signals: ['needsInfo'], cause: 'review' },
	tripwire: { signals: ['human'], cause: 'tripwire' },
	check: { signals: ['human'], cause: 'check' },
	go: { signals: ['go'], cause: undefined }
} as const satisfies Record<
	string,
	{ signals: readonly Signal[]; cause: 'review' | 'tripwire' | 'check' | undefined }
>;

interface Open {
	readonly number: number;
	// still a draft: a published one counts in the order and gets no fix
	readonly draft: boolean;
	readonly conflicting: boolean;
	readonly engaged: boolean;
	readonly handedOver: boolean;
	readonly waits: keyof typeof WAITS;
}

const openOne: fc.Arbitrary<Open> = fc.record({
	number,
	draft: fc.boolean(),
	conflicting: fc.boolean(),
	engaged: fc.boolean(),
	handedOver: fc.boolean(),
	waits: fc.constantFrom<Open['waits']>('nobody', 'nobody', 'review', 'tripwire', 'check', 'go')
});

const open = fc.uniqueArray(openOne, { selector: (p) => p.number, maxLength: 8 });

const urlOf = (n: number) => `u/${String(n)}`;
const logbookOf = ({ number: n, waits }: Open): readonly LogbookEntry[] => {
	const { cause } = WAITS[waits];
	if (cause === undefined) return [];
	const at = '2026-12-18T00:00:00Z';
	return [{ at, feature: String(n), kind: 'handed', to: 'human', why: 'w', cause }];
};
const draftOf = (p: Open): NightjarDraft => ({
	pull: { id: p.number, url: urlOf(p.number) },
	branch: `factory/${String(p.number)}-x`,
	headCommit: 'h',
	body: p.handedOver
		? markConflictsHandedOver(featureMarker(String(p.number)))
		: featureMarker(String(p.number)),
	checks: { pending: false, failed: [] },
	personEngaged: p.engaged,
	conflicts: p.conflicting ? 'yes' : 'no'
});

// What the test merges answer of the pull requests asked about, as git would
const askedOf = (said: TestMergeAnswer, asked: ReadonlySet<number>): TestMergeAnswer =>
	said.kind === 'fault'
		? said
		: {
				...said,
				pulls: said.pulls.filter((p) => asked.has(p.number)),
				clashes: said.clashes.filter((c) => c.pulls.every((n) => asked.has(n)))
			};

// The turns as `nightjar doctor` says them, which is as the Conflict fix pass takes them
async function passTurns(all: readonly Open[], said: TestMergeAnswer) {
	const of = (id: string) => all.find((p) => String(p.number) === id);
	const lines: string[] = [];
	const tracker = new FakeTracker();
	tracker.standing = (id) =>
		Promise.resolve({ assignees: ['alice'], signals: [...WAITS[of(id)?.waits ?? 'go'].signals] });
	tracker.feature = () => Promise.reject(new Error('no title'));
	const published: OpenPull[] = all
		.filter((p) => !p.draft)
		.map((p) => ({
			pull: draftOf(p).pull,
			branch: draftOf(p).branch,
			body: draftOf(p).body,
			commits: [],
			changesRequested: []
		}));
	await dryRun({
		tracker,
		person: 'alice',
		say: (line) => lines.push(line),
		logbook: {
			read: (id) => {
				const found = of(id);
				return found === undefined ? [] : [...logbookOf(found)];
			},
			write: () => {
				throw new Error('doctor writes nothing');
			}
		},
		conflicts: {
			drafts: () => Promise.resolve(all.filter((p) => p.draft).map(draftOf)),
			fix: () => Promise.reject(new Error('doctor fixes nothing')),
			line: () => ({
				repo: 'o/app',
				pulls: () => Promise.resolve(published),
				conflicts: (pull) =>
					Promise.resolve(all.find((p) => p.number === pull.id)?.conflicting ? 'yes' : 'no'),
				testMerges: (asked) => Promise.resolve(askedOf(said, new Set(asked.map((p) => p.number))))
			})
		}
	});
	return lines.flatMap((line) => {
		const url = / on (u\/\d+)/.exec(line)?.[1];
		if (url === undefined || line.startsWith('would not')) return [];
		const [, until, how] = /until (u\/\d+) (is merged|has had)/.exec(line) ?? [];
		if (until === undefined) return [`${url} now`];
		return [`${url} after ${until} is ${how === 'is merged' ? 'merged' : 'fixed'}`];
	});
}

// The same turns as the page works them out
function pageTurns(all: readonly Open[], said: TestMergeAnswer) {
	const counted = all.flatMap((p): PullForTurn[] => {
		const { kind } = draftPlace(WAITS[p.waits].signals, () => logbookOf(p));
		if (kind !== 'inLine' && kind !== 'handedBack') return [];
		return [
			{
				number: p.number,
				conflicting: p.conflicting,
				url: urlOf(p.number),
				place: kind,
				fixable: p.draft && mayGetConflictFix(draftOf(p))
			}
		];
	});
	return [...conflictTurns(counted, said)].map(([url, { waitsFor }]) =>
		waitsFor === undefined
			? `${url} now`
			: `${url} after ${urlOf(waitsFor.number)} is ${waitsFor.until}`
	);
}

describe('the conflicts the page says Nightjar resolves', () => {
	it('are those the Conflict fix pass takes or holds back, each waiting for the same one', async () => {
		await holds(
			fc.property(open, answer, async (all, said) => {
				expect((await passTurns(all, said)).sort()).toEqual(pageTurns(all, said).sort());
			}),
			2_000
		);
	});

	it('do not hang on the order of the pull requests, and no handed-back one holds one in line back', async () => {
		await holds(
			fc.property(
				open.chain((all) =>
					fc.tuple(
						fc.constant(all),
						fc.shuffledSubarray(all, { minLength: all.length, maxLength: all.length })
					)
				),
				answer,
				([all, shuffled], said) => {
					const turns = pageTurns(all, said);
					expect(pageTurns(shuffled, said).sort()).toEqual(turns.sort());
					const free = all.filter((p) => p.waits === 'nobody');
					for (const line of pageTurns(free, said)) expect(turns).toContain(line);
				}
			),
			2_000
		);
	});
});

// the tags the block and the drawer's section are made of
const TAGS = new Set(['div', 'h3', 'ul', 'ol', 'li', 'p', 'span', 'a', 'code', 'svg', 'section']);
const tagsOf = (html: string) =>
	[...html.matchAll(/<\/?([a-zA-Z!][\w-]*)/g)].map((m) => m[1] ?? '');

describe('the Merge order the page shows', () => {
	it('places each pull request in line once, and never has one wait for itself', async () => {
		await holds(
			fc.property(inLine, merges, (pulls, said) => {
				const shown = mergeOrderShown(pulls, said);
				if (pulls.length < 2) {
					expect(shown).toBeUndefined();
					return;
				}
				if (shown?.kind !== 'order') throw new Error('no order');
				expect(shown.pulls.map((p) => p.number).sort()).toEqual(pulls.map((p) => p.number).sort());
				expect(shown.pulls.map((p) => p.at)).toEqual(pulls.map((_, i) => i + 1));
				const then = shown.pulls.filter((p) => p.place === 'then').map((p) => p.at);
				// numbered by the browser from the first, so they stand together
				expect(then).toEqual(then.map((_, i) => (then[0] ?? 0) + i));
				const acted = shown.pulls.filter((p) => p.place === 'next' || p.place === 'resolve');
				expect(acted.length).toBeLessThanOrEqual(1);
				const clean = shown.pulls.filter((p) => p.ordered.clean).map((p) => p.number);
				for (const p of shown.pulls) {
					if (p.waitsFor === undefined) continue;
					expect(p.conflicting).toBe(true);
					expect(p.waitsFor).not.toBe(p.number);
					expect(clean.length > 0 ? clean : pulls.map((o) => o.number)).toContain(p.waitsFor);
				}
			})
		);
	});

	it('shows any title, address, file name or reason as text', async () => {
		await holds(
			fc.property(inLine, answer, (pulls, said) => {
				const shown = mergeOrderShown(pulls, said);
				const places = shown?.kind === 'order' ? shown.pulls : [];
				const all = [mergeOrderHtml(shown), ...places.map(mergePlaceHtml)].map(String).join('');
				// the mark of a conflict is the page's own drawing
				const drawn = all.replace(/<svg.*?<\/svg>/gs, '');
				expect(tagsOf(drawn).filter((t) => !TAGS.has(t) || t === 'svg')).toEqual([]);
				expect(drawn).not.toMatch(/<(?:b|img|script)\b/);
			})
		);
	});

	it('names or counts every file on the Board, and names every one in the drawer', async () => {
		// two that clash and conflict with nothing
		const names = fc.uniqueArray(fc.stringMatching(/^[a-z]{1,8}\.ts$/), {
			minLength: 1,
			maxLength: 40
		});
		await holds(
			fc.property(names, (clashing) => {
				const pull = (n: number) => ({
					number: n,
					conflicting: false,
					url: `https://x/pull/${String(n)}`,
					feature: String(n)
				});
				const shown = mergeOrderShown([pull(1), pull(2)], {
					kind: 'merges',
					tips: { base: 'base', branches: {} },
					pulls: [1, 2].map((n) => ({ number: n, branch: 'b', conflicts: [] })),
					clashes: [{ pulls: [1, 2], files: clashing }],
					unread: []
				});
				if (shown?.kind !== 'order') throw new Error('no order');
				const named = (html: string) =>
					[...html.matchAll(/<code>([^<]*)<\/code>/g)].map((m) => m[1]);
				for (const why of String(mergeOrderHtml(shown)).match(/<p class="mo-why">.*?<\/p>/g) ??
					[]) {
					const more = Number(/ and (\d+) more/.exec(why)?.[1] ?? 0);
					expect(named(why)).toEqual(clashing.slice(0, named(why).length));
					expect(named(why).length + more).toBe(clashing.length);
				}
				for (const place of shown.pulls) {
					expect(named(String(mergePlaceHtml(place)))).toEqual(clashing);
				}
			})
		);
	});
});
