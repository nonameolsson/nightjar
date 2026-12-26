import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as fc from 'fast-check';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { holds } from './fakes/property.js';
import {
	copyName,
	planSkillUpdates,
	renderSkill,
	SKILLS,
	skillLines,
	writeSkillUpdate
} from './skill-copies.js';
import { runningRelease } from './stamp.js';

let root: string;
beforeAll(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-skill-copies-properties-'));
	for (const folder of SKILLS)
		mkdirSync(join(root, '.claude', 'skills', copyName(folder)), { recursive: true });
});
afterAll(() => {
	rmSync(root, { recursive: true, force: true });
});

const folder = fc.constantFrom(...SKILLS);
const fileOf = (name: (typeof SKILLS)[number]) =>
	join(root, '.claude', 'skills', copyName(name), 'SKILL.md');

// one copy in the repo at a time
function put(name: (typeof SKILLS)[number], text: string): void {
	for (const other of SKILLS) rmSync(fileOf(other), { force: true });
	writeFileSync(fileOf(name), text);
}
const held = (name: (typeof SKILLS)[number]) => readFileSync(fileOf(name), 'utf8');

function upgrade(): void {
	for (const update of planSkillUpdates(root))
		if (update.kind === 'rewrite') writeSkillUpdate(root, update);
}

// older, and newer, than this release whatever its version is
const older = fc.nat({ max: 999 }).map((n) => `0.0.${String(n)}`);
const [major = 0] = runningRelease().split('.').map(Number);
const newer = fc
	.tuple(
		fc.integer({ min: major + 1, max: major + 200 }),
		fc.nat({ max: 999 }),
		fc.nat({ max: 999 })
	)
	.map((parts) => parts.join('.'));

// which of a text's lines end `\r\n`: none, all, or a mix
const lineEnds = fc.oneof(
	fc.constant([false]),
	fc.constant([true]),
	fc.array(fc.boolean(), { minLength: 2, maxLength: 7 })
);
const withEnds = (text: string, ends: readonly boolean[]) => {
	let at = 0;
	return text.replace(/\n/g, () => (ends[at++ % ends.length] === true ? '\r\n' : '\n'));
};
const lf = (text: string) => text.replaceAll('\r\n', '\n');

// what a person, or their editor, may do to a file: cut some of it and put something else there
const chunk = fc.oneof(
	fc.string({ unit: 'grapheme', maxLength: 30 }),
	fc.constantFrom(
		'',
		' ',
		'\n',
		'\r',
		'\r\n',
		'\u2028',
		'\uFEFF',
		'---\n',
		'-->',
		'<!-- nightjar:skill release=0.0.1 hash=000000000000 -->\n'
	)
);
const edit = fc.record({
	at: fc.oneof(fc.nat(), fc.constantFrom(0, Number.MAX_SAFE_INTEGER)),
	cut: fc.oneof(fc.constant(0), fc.nat({ max: 40 })),
	insert: chunk
});
// by whole characters: a file cannot hold half of one
function apply(text: string, { at, cut, insert }: { at: number; cut: number; insert: string }) {
	const chars = Array.from(text);
	const from = at === Number.MAX_SAFE_INTEGER ? chars.length : at % (chars.length + 1);
	chars.splice(from, cut, insert);
	return chars.join('');
}

const RECORD = /<!-- nightjar:skill .*\n/;

describe('a skill copy, for any release that wrote it and any line ends', () => {
	it('is brought to this release when it is older, keeping its line ends, and then has nothing left to do', async () => {
		await holds(
			fc.property(folder, older, lineEnds, (name, release, ends) => {
				put(name, withEnds(renderSkill(name, release), ends));
				expect(planSkillUpdates(root).map((u) => u.kind)).toEqual(['rewrite']);
				upgrade();
				const upgraded = held(name);
				expect(lf(upgraded)).toBe(renderSkill(name));
				if (ends.length === 1) expect(upgraded).toBe(withEnds(renderSkill(name), ends));
				expect(planSkillUpdates(root)).toEqual([]);
				expect(skillLines(root)).toEqual([]);
			})
		);
	});

	it('is left as it is when this release or a newer one wrote it', async () => {
		await holds(
			fc.property(
				folder,
				fc.oneof(fc.constant(runningRelease()), newer),
				lineEnds,
				(name, release, ends) => {
					const text = withEnds(renderSkill(name, release), ends);
					put(name, text);
					upgrade();
					expect(held(name)).toBe(text);
					expect(skillLines(root)).toEqual([]);
				}
			)
		);
	});

	it('is never rewritten once its text was changed, on either side of the record', async () => {
		await holds(
			fc.property(
				folder,
				older,
				lineEnds,
				fc.constantFrom('above', 'below'),
				fc.array(edit, { minLength: 1, maxLength: 3 }),
				(name, release, ends, side, edits) => {
					const written = renderSkill(name, release);
					const record = RECORD.exec(written)?.[0] ?? '';
					const [above = '', below = ''] = written.split(record);
					const change = (text: string) => edits.reduce(apply, text);
					const top = side === 'above' ? change(above) : above;
					const bottom = side === 'below' ? change(below) : below;
					// line ends alone are no change
					fc.pre(lf(top + bottom) !== above + below);
					const text = withEnds(top + record + bottom, ends);
					put(name, text);
					upgrade();
					expect(held(name)).toBe(text);
				}
			)
		);
	});

	it('is never rewritten when something else is in its place', async () => {
		const other = fc
			.array(fc.oneof(chunk, fc.constant('<!-- nightjar:skill ')), { maxLength: 8 })
			.map((parts) => parts.join(''));
		await holds(
			fc.property(folder, other, (name, text) => {
				put(name, text);
				upgrade();
				expect(held(name)).toBe(text);
			})
		);
	});
});
