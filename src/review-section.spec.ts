import { describe, expect, it } from 'vitest';
import type { Declined, Review, ReviewIssue, Settled } from './prompt.js';
import { reviewSection, type ReviewSession } from './review-section.js';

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

describe('the Review section of a pull request', () => {
	it('lists each Review and Review round in order, each round with its cost', () => {
		expect(reviewSection([review(changes), fixed, review(approve)])).toBe(
			[
				'## Review',
				'### Review 1: Changes asked\n\nOne bug.',
				'### Review round 1: fixed, $2.50\n\nEscaped once.',
				'### Review 2: Approve\n\nGood.'
			].join('\n\n')
		);
	});

	it('lists the criteria under the Review, ticked when met and with the status in words otherwise', () => {
		const criteria = [
			{ ticket: 101, criterion: 'it escapes', status: 'met', evidence: 'src/a.ts:2' },
			{ ticket: 101, criterion: 'it keeps', status: 'not met', evidence: 'src/a.ts:9' },
			{ ticket: 102, criterion: 'it logs', status: 'unverified', evidence: '' }
		] as const;
		expect(reviewSection([review({ ...changes, criteria: [...criteria] })])).toContain(
			'One bug.\n\n- [x] #101 it escapes (src/a.ts:2)\n- [ ] #101 not met: it keeps (src/a.ts:9)\n- [ ] #102 unverified: it logs'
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
			'- [x] #101 it escapes (src/a.ts:2) [Verifier, spec `v/a.spec.ts`: met]\n' +
				'- [ ] #101 not met: it keeps [Verifier, spec `v/b.spec.ts`: not met, FAIL v/b.spec.ts]\n' +
				'- [ ] #102 unverified: it logs [Verifier, no spec: not verified, prose]\n' +
				'- [x] #103 it names [Verifier, spec `v/c.spec.ts`: met]'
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
		expect(section).toContain(
			'### Review round 1: thrown away, $1.00\n\nIt reports itself blocked.'
		);
		expect(section).toContain('### Still open\n\n- `src/marks.ts:3`: It escapes twice.');
	});

	it('says a Review that did not finish did not, and leaves nothing open after it', () => {
		const section = reviewSection([review(changes), fixed, review(null)]);
		expect(section).toContain('### Review 2: did not finish');
		expect(section).not.toContain('Still open');
	});

	it('ends with the issues declined, each with its reason, after those still open', () => {
		const section = reviewSection([review(changes)], DECLINED);
		expect(
			section.endsWith(
				'### Issues declined\n\n- `README.md`: Not described.\n  Reason: It is internal.'
			)
		).toBe(true);
		expect(section.indexOf('### Still open')).toBeLessThan(section.indexOf('### Issues declined'));
	});

	it('lists no declined issues when there are none', () => {
		expect(reviewSection([review(approve)])).not.toContain('Issues declined');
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
			expect(linked).toContain('### Review 1: Changes asked\n\nOne bug.\n\n### Review round 1');
			expect(linked).toContain('### Still open');
			expect(linked).toContain('### Issues declined');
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
