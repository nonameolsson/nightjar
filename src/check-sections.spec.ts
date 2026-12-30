import { describe, expect, it } from 'vitest';
import { COST_MARK } from './build-cost.js';
import { flakeSection, ownOnBaseText, redOnBaseSection, withPassedOn } from './check-sections.js';
import { foldOf } from './draft-folds.js';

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

	it('writes the flaky tests in the Tests fold and the Base failures in the Build fold of a body that has them', () => {
		const tests = foldOf('tests', 'Tests: 1 of 1 file proven', ['## Proof']) ?? '';
		const build = foldOf('build', 'Build: 1 Ticket, $1.00', ['## Built', COST_MARK]) ?? '';
		const got = withPassedOn(`Ended.\n\n${tests}\n\n${build}\n\n${mark('yes')}`, 'make check', {
			flaky: ['d'],
			base: { commit: 'def', tests: ['e'] }
		});
		expect(got).toBe(
			[
				'Ended.',
				foldOf('tests', 'Tests: 1 of 1 file proven, 1 flaky', [
					'## Proof',
					flakeSection('make check', [{ ticket: null, tests: ['d'] }], ref)
				]),
				foldOf('build', 'Build: 1 Ticket, 1 test red on the base too, $1.00', [
					'## Built',
					redOnBaseSection('make check', [{ commit: 'def', tests: ['e'] }]),
					COST_MARK
				]),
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

	it('adds to the sections of a body saved with CRLF line ends, as to any other', () => {
		const got = withPassedOn(bodyOf(FLAKE).replaceAll('\n', '\r\n'), 'make check', {
			flaky: ['d'],
			base: { commit: 'def', tests: ['e'] }
		});
		expect(got).toBe(
			withPassedOn(bodyOf(FLAKE), 'make check', {
				flaky: ['d'],
				base: { commit: 'def', tests: ['e'] }
			})
		);
	});

	it('holds a section once when the check command is of more than one line', () => {
		const check = 'make lint\nmake test';
		const once = withPassedOn(bodyOf(), check, {
			flaky: ['d'],
			base: { commit: 'def', tests: ['e'] }
		});
		const twice = withPassedOn(once, check, {
			flaky: ['f'],
			base: { commit: 'def', tests: ['g'] }
		});
		expect(twice.split('## The check had a flake')).toHaveLength(2);
		expect(twice.split('## Red on the base too')).toHaveLength(2);
		expect(twice).toContain('- 1 test:\n  - d\n- 1 test:\n  - f');
		expect(twice).toContain('2 tests:\n\n- e\n- g');
	});

	it('takes no test the failing check’s section names as red on the base for an excused one', () => {
		const fails = `## The check fails\n\n${ownOnBaseText({ commit: 'abc', tests: ['mine'] })}`;
		const got = withPassedOn(bodyOf(fails), 'make check', {
			base: { commit: 'abc', tests: ['e'] }
		});
		expect(got).toBe(
			[
				'Ended.',
				fails,
				redOnBaseSection('make check', [{ commit: 'abc', tests: ['e'] }]),
				COST,
				mark('no')
			].join('\n\n')
		);
	});

	it('lists a test whose name holds a publish mark under the name it has', () => {
		const name = `keeps ${mark('yes')}`;
		const got = withPassedOn(bodyOf(), 'make check', {
			flaky: [name],
			base: { commit: 'def', tests: ['e'] }
		});
		expect(got).toContain(`  - ${name}\n`);
		expect(got.endsWith(`\n\n${mark('no')}`)).toBe(true);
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
