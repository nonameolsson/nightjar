import { describe, expect, it } from 'vitest';
import { flakeSection, redOnBaseSection, withPassedOn } from './check-sections.js';

const ref = (id: string) => `#${id}`;
const COST = '<!-- nightjar-cost -->\n<details>\n<summary>Cost: $1.00</summary>\n\n</details>';
const mark = (complete: string) =>
	`<!-- nightjar-publish: complete=${complete} approved=yes tripwire=no -->`;
const bodyOf = (...parts: string[]) => ['Ended.', ...parts, COST, mark('yes')].join('\n\n');
const FLAKE = flakeSection('make check', [{ ticket: '2', tests: ['a', 'b'] }], ref);
const ON_BASE = redOnBaseSection('make check', [{ commit: 'abc', tests: ['c'] }]);

describe('withPassedOn', () => {
	it('leaves a body as it is when the check passed cleanly', () => {
		const body = bodyOf(FLAKE, ON_BASE);
		expect(withPassedOn(body, 'make check', {})).toBe(body);
	});

	it('makes each section before the Cost section, the flaky tests first, and marks Base failures not complete', () => {
		const got = withPassedOn(bodyOf(), 'make check', {
			flaky: ['d'],
			base: { commit: 'def', tests: ['e'] }
		});
		expect(got).toBe(
			[
				'Ended.',
				flakeSection('make check', [{ ticket: null, tests: ['d'] }], ref),
				redOnBaseSection('make check', [{ commit: 'def', tests: ['e'] }]),
				COST,
				mark('no')
			].join('\n\n')
		);
	});

	it('puts a new flake section ahead of the Base failures the body already lists', () => {
		const got = withPassedOn(bodyOf(ON_BASE), 'make check', { flaky: ['d'] });
		expect(got).toBe(
			bodyOf(flakeSection('make check', [{ ticket: null, tests: ['d'] }], ref), ON_BASE)
		);
	});

	it('keeps the entries a section already has, adds the new ones, and holds each section once', () => {
		const body = bodyOf(FLAKE, ON_BASE, '## Paused\n\n- not a test');
		const got = withPassedOn(
			withPassedOn(body, 'make check', {
				flaky: ['d'],
				base: { commit: 'def', tests: ['e'] }
			}),
			'make check',
			{ base: { commit: 'abc', tests: ['c', 'f'] } }
		);
		expect(got).toBe(
			[
				'Ended.',
				`${FLAKE}\n- 1 test:\n  - d`,
				redOnBaseSection('make check', [
					{ commit: 'abc', tests: ['c', 'f'] },
					{ commit: 'def', tests: ['e'] }
				]),
				'## Paused\n\n- not a test',
				COST,
				mark('no')
			].join('\n\n')
		);
	});
});
