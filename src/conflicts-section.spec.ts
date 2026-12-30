import { describe, expect, it } from 'vitest';
import {
	hasConflictFixes,
	withConflictFix,
	withoutConflictsNotice,
	type ConflictFix
} from './conflicts-section.js';

const BODY = 'Nightjar built all of #1 One.\n\n## Built\n\n- #2 Two';

const fix = (round: number, over: Partial<ConflictFix> = {}): ConflictFix => ({
	round,
	outcome: 'fixed',
	summary: 'Kept both sides.',
	files: ['src/a.ts', 'src/b.ts'],
	usd: 1.5,
	...over
});

// what an earlier version wrote while the draft conflicted, which went stale once a person merged the base
const OLD_NOTICE =
	'## Conflicts with main\n\nThis pull request conflicts with `main`: merge or rebase `main` before review.';
const section = (inner: string) =>
	`<!-- nightjar-conflicts-section -->\n${inner}\n<!-- /nightjar-conflicts-section -->`;
const withOld = (inner = OLD_NOTICE) =>
	`Nightjar built all of #1 One.\n\n${section(inner)}\n\n## Built\n\n- #2 Two`;

describe('the Conflicts section', () => {
	const RECORD = section(
		'## Conflicts\n\n### Conflict fix 1: fixed, $1.50\n\nKept both sides.\n\nResolved files:\n\n- `src/a.ts`\n- `src/b.ts`'
	);

	it('adds a block to a body written before the folds, before its cost, under a plain heading: the round, how it ended, what it cost, its summary and the files it resolved', () => {
		expect(withConflictFix(BODY, fix(1))).toBe(`${BODY}\n\n${RECORD}`);
		const cost = '<!-- nightjar-cost -->\n<details>\n<summary>Cost: $1.00</summary>\n\n</details>';
		expect(withConflictFix(`${BODY}\n\n${cost}`, fix(1))).toBe(`${BODY}\n\n${RECORD}\n\n${cost}`);
	});

	it('adds to the section an earlier version put above Your move, and moves it below', () => {
		const block = '### Conflict fix 1: gave up, $1.50\n\nIt gave up.';
		const old = `Ended.\n\n${section(`## Conflicts\n\n${block}`)}\n\n> **Your move**\n>\n> - Look.\n\n## Cost\n\n$1.00`;
		const got = withConflictFix(old, fix(2, { files: [] }));
		expect(got).toBe(
			`Ended.\n\n> **Your move**\n>\n> - Look.\n\n${section(`## Conflicts\n\n${block}\n\n### Conflict fix 2: fixed, $1.50\n\nKept both sides.`)}\n\n## Cost\n\n$1.00`
		);
	});

	it('finds the section of a body a person saved with CRLF line ends', () => {
		const saved = withConflictFix(BODY, fix(1)).replaceAll('\n', '\r\n');
		expect(withConflictFix(saved, fix(2)).match(/## Conflicts/g)).toHaveLength(1);
	});

	it('never says whether the draft conflicts, whichever way the fix ended', () => {
		for (const outcome of ['fixed', 'gave up'] as const) {
			const got = withConflictFix(BODY, fix(1, { outcome }));
			expect(got).not.toContain('Conflicts with');
			expect(got).not.toContain('before review');
		}
	});

	it('adds a later fix after the earlier ones, which stay as they were', () => {
		const once = withConflictFix(BODY, fix(1, { outcome: 'gave up' }));
		const twice = withConflictFix(once, fix(2, { summary: 'Took theirs.', usd: 0.25 }));
		const text = twice.slice(twice.indexOf('### Conflict fix 1'));
		expect(text).toMatch(
			/^### Conflict fix 1: gave up, \$1\.50[\s\S]*\n\n### Conflict fix 2: fixed, \$0\.25\n\nTook theirs\./
		);
		expect(twice.match(/^### Conflict fix /gm)).toHaveLength(2);
		expect(twice.match(/<!-- nightjar-conflicts-section -->/g)).toHaveLength(1);
		expect(twice.replace(/\n\n### Conflict fix 2[\s\S]*?(?=\n<!-- \/)/, '')).toBe(once);
	});

	it('tells a fix that gave up by the files the merge stopped on, not as resolved', () => {
		const got = withConflictFix(
			BODY,
			fix(1, {
				outcome: 'gave up',
				summary: 'It gave up: the Session is blocked.',
				files: ['x.ts']
			})
		);
		expect(got).toContain(
			'### Conflict fix 1: gave up, $1.50\n\nIt gave up: the Session is blocked.\n\nFiles the merge stopped on:\n\n- `x.ts`'
		);
		expect(got).not.toContain('Resolved files');
	});

	it('lists no files for a merge that had none to resolve', () => {
		const got = withConflictFix(BODY, fix(1, { files: [] }));
		expect(got).toContain('### Conflict fix 1: fixed, $1.50\n\nKept both sides.\n');
		expect(got).not.toMatch(/files/i);
	});

	it('does not let a summary close the section early', () => {
		const once = withConflictFix(
			BODY,
			fix(1, { summary: 'a <!-- /nightjar-conflicts-section -->' })
		);
		const twice = withConflictFix(once, fix(2));
		expect(twice).toContain('### Conflict fix 1');
		expect(twice).toContain('### Conflict fix 2');
		expect(twice.match(/<!-- \/nightjar-conflicts-section -->/g)).toHaveLength(1);
	});

	it('keeps the hidden give-up mark, and whatever else ends the body, through every update', () => {
		const mark = '<!-- nightjar-conflicts: handed to a person -->';
		const added = withConflictFix(`${BODY}\n\n${mark}`, fix(1, { outcome: 'gave up' }));
		expect(added.endsWith(`\n\n${mark}`)).toBe(true);
		expect(withConflictFix(added, fix(2)).endsWith(`\n\n${mark}`)).toBe(true);
		expect(withoutConflictsNotice(added).endsWith(`\n\n${mark}`)).toBe(true);
	});

	it('works in a body of one paragraph', () => {
		const got = withConflictFix('Hello.', fix(1));
		expect(got.startsWith('Hello.\n\n<!-- nightjar-conflicts-section -->\n## Conflicts\n\n')).toBe(
			true
		);
	});

	it('says whether the body holds a record of any Conflict fix', () => {
		expect(hasConflictFixes(BODY)).toBe(false);
		expect(hasConflictFixes(withOld())).toBe(false);
		expect(hasConflictFixes(withConflictFix(BODY, fix(1)))).toBe(true);
	});
});

describe('a body that still holds the notice an earlier version wrote', () => {
	it('loses the notice when Nightjar next writes the body, leaving it as though it never had one', () => {
		expect(withoutConflictsNotice(withOld())).toBe(BODY);
		expect(withoutConflictsNotice(BODY)).toBe(BODY);
	});

	it('loses the notice and keeps its Conflict fix blocks, under the plain heading and no longer first', () => {
		const block = '### Conflict fix 1: gave up, $1.50\n\nIt gave up.';
		const got = withoutConflictsNotice(withOld(`${OLD_NOTICE}\n\n${block}`));
		expect(got).toBe(`${BODY}\n\n${section(`## Conflicts\n\n${block}`)}`);
		expect(withoutConflictsNotice(got)).toBe(got);
	});

	it('loses the notice when a Conflict fix adds its block, the earlier blocks staying', () => {
		const block = '### Conflict fix 1: gave up, $1.50\n\nIt gave up.';
		const got = withConflictFix(withOld(`${OLD_NOTICE}\n\n${block}`), fix(2));
		expect(got).not.toContain('Conflicts with');
		expect(got).not.toContain('before review');
		expect(got).toContain(
			`## Conflicts\n\n${block}\n\n### Conflict fix 2: fixed, $1.50\n\nKept both sides.`
		);
		expect(got.match(/## Conflicts/g)).toHaveLength(1);
	});
});
