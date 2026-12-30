import { describe, expect, it } from 'vitest';
import type { Declined, Review, ReviewIssue, Settled } from './prompt.js';
import { termLink } from './footer.js';
import { firstSentence, reviewSection, stillOpen, type ReviewSession } from './review-section.js';

// the section's first use of the term, which links to the Words page
const ROUND = termLink('Review round');

const ISSUE: ReviewIssue = {
	file: 'src/marks.ts',
	line: 3,
	problem: 'It escapes twice.',
	fix: 'agent'
};
const DECLINED: Declined[] = [
	{ file: 'README.md', problem: 'Not described.', fix: 'agent', reason: 'It is internal.' }
];
const changes: Review = { verdict: 'changes', summary: 'One bug.', issues: [ISSUE] };
const approve: Review = { verdict: 'approve', summary: 'Good.', issues: [] };
const review = (r: Review | null): ReviewSession => ({ kind: 'review', review: r });
const fixed: ReviewSession = {
	kind: 'round',
	round: 1,
	outcome: 'fixed',
	text: 'Escaped once.',
	usd: 2.5
};

describe('what the build leaves open', () => {
	const CALL: ReviewIssue = { file: 'a.ts', problem: 'Pick a size.', fix: 'person' };
	const both: Review = { verdict: 'changes', summary: 'Two.', issues: [ISSUE, CALL] };

	it('is the last Review’s issues, none once a round fixed them, and none after an approval', () => {
		expect(stillOpen([review(both)])).toEqual([ISSUE, CALL]);
		expect(stillOpen([review(both), fixed])).toEqual([]);
		expect(stillOpen([review(both), fixed, review(approve)])).toEqual([]);
	});

	it('leaves out an issue a person settled by picking a Choice', () => {
		const settled: Settled = {
			problem: 'Pick a size.',
			choice: { letter: 'A', label: 'Keep', consequence: 'It stays.', recommended: true },
			note: '',
			by: 'bea',
			commit: 'abc1234'
		};
		expect(stillOpen([review(both)], [settled])).toEqual([ISSUE]);
	});
});

describe('what the Review also noticed', () => {
	const typo: ReviewIssue = { file: 'b.ts', problem: 'A typo.', fix: 'person', axis: 'spec' };
	const noted: Review = { ...approve, advisory: [typo] };

	it('is listed apart, with nothing to settle, and is not open', () => {
		const section = reviewSection([review(changes), fixed, review(noted)]);
		expect(section).toMatch(/### Also noticed\n\n.*\n\n- Spec: `b.ts`: A typo\.\n/);
		expect(section).not.toContain('Still open');
		expect(section).not.toContain("a person's to settle");
		expect(stillOpen([review(noted)])).toEqual([]);
	});

	it('is still listed when the Review after it did not finish', () => {
		expect(reviewSection([review(noted), fixed, review(null)])).toContain('A typo.');
	});

	it('is no heading where there is none', () => {
		expect(reviewSection([review(approve)])).not.toContain('Also noticed');
	});
});

describe('the first sentence of a text', () => {
	it('ends at the first full stop that a new sentence follows, on one line', () => {
		expect(firstSentence('It escapes twice.\nSee src/a.ts. It is old.')).toBe('It escapes twice.');
		expect(firstSentence('Use docs/pages.json, e.g. its heading.')).toBe(
			'Use docs/pages.json, e.g. its heading.'
		);
		expect(firstSentence('No full stop')).toBe('No full stop');
		expect(firstSentence('It says "no." Then it stops.')).toBe('It says "no."');
	});
});

describe('the Review section of a pull request', () => {
	const criteria = (status: 'met' | 'not met') => [
		{ ticket: 101, criterion: 'it escapes', status: 'met' as const, evidence: 'src/a.ts:2' },
		{ ticket: 101, criterion: 'it keeps', status, evidence: 'src/a.ts:9' }
	];
	const round = (n: number, text: string): ReviewSession => ({
		kind: 'round',
		round: n,
		outcome: 'fixed',
		text,
		usd: n / 2
	});
	// 3 Reviews and 2 rounds, each Review with its criteria, the rounds declining two issues
	const threeReviews: ReviewSession[] = [
		{
			kind: 'review',
			review: {
				...changes,
				summary: 'Two criteria unverified. More here.',
				criteria: criteria('not met')
			},
			usd: 1.2
		},
		round(1, 'Added a spec.\n\nIt reads the file.'),
		{ kind: 'review', review: { ...changes, criteria: criteria('not met') }, usd: 0.9 },
		round(2, 'Took the number out.'),
		{
			kind: 'review',
			review: { ...changes, summary: 'One issue is yours.', criteria: criteria('met') },
			usd: 0.8
		}
	];
	const twoDeclined: Declined[] = [
		{
			file: '#101',
			problem:
				'Acceptance criterion of #101 is unverified, nothing in the diff or the specs shows it: "it logs". Add or change the test, or the code, that shows it, and name it.',
			fix: 'agent',
			reason: 'The specs show it already. See build.spec.ts:713 for the case.'
		},
		{ file: 'README.md', problem: 'Not described.', fix: 'agent', reason: 'It is internal.' }
	];

	it('prints the acceptance criteria once, from the last Review, of 3 Reviews and 2 rounds', () => {
		const section = reviewSection(threeReviews, twoDeclined);
		expect(section.split('#101 it escapes')).toHaveLength(2);
		// each met, so all folded under how many they are, which the summary's table counts too
		expect(
			section.startsWith(
				'## Review\n\n### Review 3: Changes asked\n\nOne issue is yours.\n\n<details>\n<summary>Criteria met (2 of 2)</summary>\n\n- [x] #101 it escapes (src/a.ts:2)\n- [x] #101 it keeps (src/a.ts:9)\n\n</details>'
			)
		).toBe(true);
		expect(section).not.toContain('not met');
	});

	it('folds the earlier Reviews, the rounds and the declined issues into one <details>, a line each', () => {
		const section = reviewSection(threeReviews, twoDeclined);
		// the met criteria's fold, then the history's
		expect(section.split('<details>')).toHaveLength(3);
		const fold = section.slice(section.lastIndexOf('<details>'));
		expect(fold).toBe(
			[
				'<details>\n<summary>Review history (3 Reviews, 2 rounds)</summary>',
				[
					'- **Review 1**: changes asked, $1.20. Two criteria unverified.',
					`- **${ROUND} 1**: fixed, $0.50. Added a spec.`,
					'- **Review 2**: changes asked, $0.90. One bug.',
					'- **Review round 2**: fixed, $1.00. Took the number out.'
				].join('\n'),
				'**Declined by the rounds (2)**',
				[
					'- `#101`: Acceptance criterion of #101 is unverified, nothing in the diff or the specs shows it: "it logs". Reason: The specs show it already.',
					'- `README.md`: Not described. Reason: It is internal.'
				].join('\n'),
				'</details>'
			].join('\n\n')
		);
		expect(section).not.toContain('Add or change the test');
		expect(section.endsWith('</details>')).toBe(true);
	});

	it('lists an issue the rounds declined again once, with the reason it was last declined for', () => {
		const again: Declined = {
			file: 'README.md',
			problem: 'Not described.',
			fix: 'agent',
			reason: 'Still internal. It always was.'
		};
		const section = reviewSection(threeReviews, [...twoDeclined, again]);
		expect(section).toContain('**Declined by the rounds (2)**');
		expect(section).toContain('- `README.md`: Not described. Reason: Still internal.');
		expect(section).not.toContain('It is internal.');
	});

	it('says what each axis that reviewed found on a Review’s line, not an axis it skipped', () => {
		const axes: Review = {
			...changes,
			summary: '**Standards**: skipped.\n\n**Spec**: One bug. More.',
			axes: {
				standards: { kind: 'skipped' },
				spec: { kind: 'reviewed', summary: 'One bug. More.', issues: [ISSUE] }
			}
		};
		expect(reviewSection([review(axes), fixed, review(approve)])).toContain(
			'- **Review 1**: changes asked. Spec: One bug.\n'
		);
	});

	it('keeps Still open in view under the last Review, before the fold', () => {
		const section = reviewSection(threeReviews, twoDeclined);
		expect(section).toContain('### Still open\n\n- `src/marks.ts:3`: It escapes twice.');
		expect(section.indexOf('### Still open')).toBeLessThan(section.indexOf('Review history'));
	});

	it('folds nothing for one Review with no rounds and nothing declined', () => {
		expect(reviewSection([review(approve)])).toBe('## Review\n\n### Review 1: Approve\n\nGood.');
	});

	it('names a Review that did not finish in the fold, and one with no cost measured without a cost', () => {
		const section = reviewSection([review(null), fixed, review(approve)]);
		expect(section).toContain(
			`- **Review 1**: did not finish.\n- **${ROUND} 1**: fixed, $2.50. Escaped once.`
		);
		expect(section).toContain('### Review 2: Approve\n\nGood.');
	});

	it('lists the criteria under the Review, each not met in view with its status in words, and the met ones ticked in a fold', () => {
		const criteria = [
			{ ticket: 101, criterion: 'it escapes', status: 'met', evidence: 'src/a.ts:2' },
			{ ticket: 101, criterion: 'it keeps', status: 'not met', evidence: 'src/a.ts:9' },
			{ ticket: 102, criterion: 'it logs', status: 'unverified', evidence: '' }
		] as const;
		expect(reviewSection([review({ ...changes, criteria: [...criteria] })])).toContain(
			'One bug.\n\n- [ ] #101 not met: it keeps (src/a.ts:9)\n- [ ] #102 unverified: it logs\n\n<details>\n<summary>Criteria met (1 of 3)</summary>\n\n- [x] #101 it escapes (src/a.ts:2)\n\n</details>'
		);
	});

	it('names each spec and its result beside its criterion, and lists a criterion the Spec axis did not list as it words it', () => {
		const verified = (result: 'met' | 'not met' | 'not verified', over = {}) => ({
			ticket: '101',
			criterion: 'it escapes',
			result,
			...over
		});
		const criteria = [
			{
				ticket: 101,
				criterion: 'it escapes',
				status: 'met',
				evidence: 'src/a.ts:2',
				verified: verified('met', { spec: 'v/a.spec.ts' })
			},
			{
				ticket: 101,
				criterion: 'it keeps',
				status: 'not met',
				evidence: '',
				verified: verified('not met', {
					criterion: 'it keeps',
					spec: 'v/b.spec.ts',
					reason: 'FAIL v/b.spec.ts\nAssertionError'
				})
			},
			{
				ticket: 102,
				criterion: 'it logs',
				status: 'unverified',
				evidence: '',
				verified: verified('not verified', { ticket: '102', criterion: 'it logs', reason: 'prose' })
			}
		] as const;
		const unlisted = [
			verified('met', { ticket: '103', criterion: 'it names', spec: 'v/c.spec.ts' })
		];
		const section = reviewSection([review({ ...changes, criteria: [...criteria], unlisted })]);
		expect(section).toContain(
			'- [ ] #101 not met: it keeps [Verifier, spec `v/b.spec.ts`: not met, FAIL v/b.spec.ts]\n' +
				'- [ ] #102 unverified: it logs [Verifier, no spec: not verified, prose]\n\n' +
				'<details>\n<summary>Criteria met (2 of 4)</summary>\n\n' +
				'- [x] #101 it escapes (src/a.ts:2) [Verifier, spec `v/a.spec.ts`: met]\n' +
				'- [x] #103 it names [Verifier, spec `v/c.spec.ts`: met]\n\n</details>'
		);
	});

	it('lists what the last Review still asks for as open', () => {
		const section = reviewSection([review(changes)]);
		expect(section).toContain('### Still open\n\n- `src/marks.ts:3`: It escapes twice.');
	});

	it("marks an issue that is a person's to settle in the open list", () => {
		const call: ReviewIssue = { file: 'src/cache.ts', problem: 'Pick a size.', fix: 'person' };
		const section = reviewSection([review({ ...changes, issues: [ISSUE, call] })]);
		expect(section).toContain(
			"### Still open\n\n- `src/marks.ts:3`: It escapes twice.\n- `src/cache.ts`: Pick a size. (a person's to settle)"
		);
	});

	it("lists a person's Choices under its issue in the open list, and an issue with none as before", () => {
		const call: ReviewIssue = {
			file: 'src/cache.ts',
			problem: 'Pick a size.',
			fix: 'person',
			choices: [
				{ letter: 'A', label: 'Small', consequence: 'Fits in memory.', recommended: true },
				{ letter: 'B', label: 'Large', consequence: 'Needs a disk.', recommended: false }
			]
		};
		const open = { file: 'src/open.ts', problem: 'Keep it?', fix: 'person' as const };
		const section = reviewSection([review({ ...changes, issues: [call, open] })]);
		expect(section).toContain(
			[
				"### Still open\n\n- `src/cache.ts`: Pick a size. (a person's to settle)",
				'  - **A** (recommended): Small. Fits in memory.',
				'  - **B**: Large. Needs a disk.',
				"- `src/open.ts`: Keep it? (a person's to settle)"
			].join('\n')
		);
	});

	it('lists nothing as open when a round fixed the issues and no Review read the result', () => {
		expect(reviewSection([review(changes), fixed])).not.toContain('Still open');
	});

	it('keeps the issues of the Review before a round that was thrown away open', () => {
		const thrown: ReviewSession = {
			kind: 'round',
			round: 1,
			outcome: 'thrown away',
			text: 'It reports itself blocked.',
			usd: 1
		};
		const section = reviewSection([review(changes), thrown]);
		expect(section).toContain(`- **${ROUND} 1**: thrown away, $1.00. It reports itself blocked.`);
		expect(section).toContain('### Still open\n\n- `src/marks.ts:3`: It escapes twice.');
	});

	it('says a Review that did not finish did not, and leaves nothing open after it', () => {
		const section = reviewSection([review(changes), fixed, review(null)]);
		expect(section).toContain('### Review 2: did not finish');
		expect(section).not.toContain('Still open');
	});

	it('ends with the issues declined, each with its reason on its line, after those still open', () => {
		const section = reviewSection([review(changes)], DECLINED);
		expect(
			section.endsWith(
				'**Declined by the rounds (1)**\n\n- `README.md`: Not described. Reason: It is internal.\n\n</details>'
			)
		).toBe(true);
		expect(section).toContain('<summary>Review history (1 Review, 0 rounds)</summary>');
		expect(section.indexOf('### Still open')).toBeLessThan(section.indexOf('Declined by'));
	});

	it('lists no declined issues when there are none', () => {
		expect(reviewSection([review(changes), fixed, review(approve)])).not.toContain('Declined');
	});

	describe('with issues a person settled', () => {
		const PICKED: Settled = {
			problem: 'Pick a size.',
			choice: { letter: 'B', label: 'Large.', consequence: 'Needs a disk.', recommended: false },
			note: 'but cap it',
			by: 'bea',
			commit: 'abc1234'
		};
		const SETTLED = [PICKED];
		const call: ReviewIssue = { file: 'src/cache.ts', problem: 'Pick a size.', fix: 'person' };

		it('lists each after those still open, with its Choice, who picked it and the commit', () => {
			const section = reviewSection([review(changes)], [], undefined, SETTLED);
			expect(section).toContain(
				'### Settled\n\n- Pick a size.\n  Picked B: Large (by bea, in abc1234)\n  Note: but cap it'
			);
			expect(section.indexOf('### Still open')).toBeLessThan(section.indexOf('### Settled'));
		});

		it('leaves a settled issue out of those still open', () => {
			const section = reviewSection(
				[review({ ...changes, issues: [ISSUE, call] })],
				[],
				undefined,
				SETTLED
			);
			expect(section).toContain('### Still open\n\n- `src/marks.ts:3`: It escapes twice.\n\n###');
			expect(section.split('### Settled')[0]).not.toContain('Pick a size.');
		});

		it('lists no open issues when the only one is settled, and no note when there is none', () => {
			const section = reviewSection([review({ ...changes, issues: [call] })], [], undefined, [
				{ ...PICKED, note: '' }
			]);
			expect(section).not.toContain('Still open');
			expect(section).toContain('Picked B: Large (by bea, in abc1234)');
			expect(section).not.toContain('Note:');
		});

		it('lists none when none is settled', () => {
			expect(reviewSection([review(changes)])).not.toContain('Settled');
		});
	});

	describe('with the link to the posted review', () => {
		const url = 'https://code.example/pull/1#review-2';

		it('gives the last Review its issue count and the link, and leaves every other block as it was', () => {
			const sessions = [review(changes), fixed, review(changes)];
			const plain = reviewSection(sessions, DECLINED);
			const linked = reviewSection(sessions, DECLINED, url);
			expect(linked).toBe(
				plain.replace(
					'### Review 2: Changes asked\n\nOne bug.',
					`### Review 2: Changes asked\n\nOne bug.\n\n1 issue on [the posted review](${url}).`
				)
			);
			expect(linked).toContain(`- **Review 1**: changes asked. One bug.\n- **${ROUND} 1**`);
			expect(linked).toContain('### Still open');
			expect(linked).toContain('**Declined by the rounds (1)**');
		});

		it('says no issues for a Review that raised none, and counts several', () => {
			expect(reviewSection([review(approve)], [], url)).toBe(
				`## Review\n\n### Review 1: Approve\n\nGood.\n\nNo issues on [the posted review](${url}).`
			);
			const two: Review = { ...changes, issues: [ISSUE, ISSUE] };
			expect(reviewSection([review(two)], [], url)).toContain(
				`2 issues on [the posted review](${url}).`
			);
		});

		it('names no issue in the Review block itself', () => {
			const block = reviewSection([review(changes)], [], url).split('### Still open')[0];
			expect(block).not.toContain('It escapes twice.');
		});

		it('links nothing for a Review that did not finish', () => {
			expect(reviewSection([review(changes), review(null)], [], url)).not.toContain(url);
		});
	});
});
