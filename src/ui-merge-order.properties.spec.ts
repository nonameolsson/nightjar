import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { holds } from './fakes/property.js';
import type { TestMergeAnswer } from './test-merges.js';
import {
	mergeOrderHtml,
	mergeOrderShown,
	mergePlaceHtml,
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
