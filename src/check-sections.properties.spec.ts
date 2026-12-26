import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { BaseFailures } from './base-run.js';
import { COST_MARK } from './build-cost.js';
import {
	flakeSection,
	redOnBaseSection,
	withPassedOn,
	type FlakyTests,
	type PassedOn
} from './check-sections.js';
import { holds } from './fakes/property.js';
import { footer } from './footer.js';
import { publishMark, type PublishMark } from './publish.js';

const ref = (id: string) => `#${id}`;

// a failing test's name: any one line, some of them looking like a part of the body
const testName = fc.oneof(
	fc.string({ unit: 'grapheme', minLength: 1, maxLength: 200 }).filter((t) => !/[\r\n]/.test(t)),
	fc.constantFrom(
		'src/a.spec.ts > a > works',
		'- a',
		'  - b',
		'$& $1 $$',
		'`',
		'## Red on the base too',
		'## The check had a flake',
		'On the base commit `abc`, 1 test:',
		'a\u2028b',
		COST_MARK,
		publishMark({ complete: true, approved: true, tripwire: false })
	)
);
const tests = fc.uniqueArray(testName, { minLength: 1, maxLength: 4 });

// factory.json takes any command that is not blank, one of several lines too
const check = fc.constantFrom(
	'npm run check',
	'make check',
	'echo `date` && make',
	"grep '$&' x",
	'npm run lint\nnpm test'
);

// few commits, so that fixes often meet one the body lists already
const failures: fc.Arbitrary<BaseFailures> = fc.record({
	commit: fc.constantFrom('0'.repeat(40), 'abc123', 'f00'),
	tests
});

const passedOn: fc.Arbitrary<PassedOn> = fc.record(
	{ flaky: tests, base: failures },
	{ requiredKeys: [] }
);

const draft = fc.record({
	check,
	// what a build listed, when it did
	flaky: fc.array(fc.record({ ticket: fc.constantFrom('2', '31', null), tests }), {
		maxLength: 3
	}),
	onBase: fc.uniqueArray(failures, { selector: (b) => b.commit, maxLength: 3 }),
	before: fc.subarray(['## Assumptions\n\n- one', '## The check fails\n\n```\n- x\n```']),
	after: fc.subarray(['## Paused\n\n- not a test', '## Feedback\n\n  - not a test']),
	cost: fc.constantFrom(`${COST_MARK}\n<details>\n\n- $1\n\n</details>`, '## Cost\n\n- $1'),
	complete: fc.boolean(),
	approved: fc.boolean(),
	tripwire: fc.boolean()
});

type Draft = typeof draft extends fc.Arbitrary<infer T> ? T : never;

// A body as a build writes it: `early` is where it has its check sections, `late` where a section it did not have is put.
function bodyOf(
	d: Draft,
	early: readonly string[],
	late: readonly string[],
	mark: PublishMark
): string {
	const parts = ['Ended.', ...d.before, ...early, ...d.after, ...late, d.cost, publishMark(mark)];
	return `${parts.join('\n\n')}${footer('pull-request')}`;
}

const flakeOf = (d: Draft, flaky: readonly FlakyTests[]) =>
	flaky.length === 0 ? [] : [flakeSection(d.check, flaky, ref)];
const onBaseOf = (d: Draft, onBase: readonly BaseFailures[]) =>
	onBase.length === 0 ? [] : [redOnBaseSection(d.check, onBase)];

// The body a draft should have once every one of `fixes` is pushed: written at once, from all the entries.
function written(d: Draft, fixes: readonly PassedOn[]): string {
	const flaky = [
		...d.flaky,
		...fixes.flatMap((f) => (f.flaky === undefined ? [] : [{ ticket: null, tests: f.flaky }]))
	];
	const added = fixes.flatMap((f) => (f.base === undefined ? [] : [f.base]));
	const all = [...d.onBase, ...added];
	const onBase = [...new Set(all.map((b) => b.commit))].map((commit) => ({
		commit,
		tests: [...new Set(all.filter((b) => b.commit === commit).flatMap((b) => b.tests))]
	}));
	const hadFlaky = d.flaky.length > 0;
	const hadOnBase = d.onBase.length > 0;
	const flake = flakeOf(d, flaky);
	const red = onBaseOf(d, onBase);
	// a new flake section goes ahead of Base failures listed already, and every other new section before the Cost section
	const early = [...(hadFlaky || hadOnBase ? flake : []), ...(hadOnBase ? red : [])];
	const late = [...(hadFlaky || hadOnBase ? [] : flake), ...(hadOnBase ? [] : red)];
	return bodyOf(d, early, late, { ...d, complete: d.complete && added.length === 0 });
}

describe('withPassedOn, for any draft a build wrote and any fixes pushed to it', () => {
	it.each([
		['\n', 'LF'],
		['\r\n', 'CRLF']
	])(
		'leaves each section once, with every entry, and the rest as it was, with %j line ends (%s)',
		async (end) => {
			await holds(
				fc.property(draft, fc.array(passedOn, { maxLength: 4 }), (d, fixes) => {
					const early = [...flakeOf(d, d.flaky), ...onBaseOf(d, d.onBase)];
					let body = bodyOf(d, early, [], d).replaceAll('\n', end);
					for (const fix of fixes) body = withPassedOn(body, d.check, fix);
					expect(body.replaceAll('\r\n', '\n')).toBe(written(d, fixes));
				})
			);
		}
	);
});
