// The skills as `init` copies them: what each copy records, that its frontmatter stays one Claude Code loads, and how a later run tells an untouched copy from an edited one.
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
	copySkill,
	planSkillUpdates,
	renderSkill,
	SHIPPED_SKILLS,
	SKILLS,
	skillLines,
	writeSkillUpdate
} from './skill-copies.js';
import { hashOf, runningRelease } from './stamp.js';

let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-skill-copies-'));
});
afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

const file = () => join(root, '.claude', 'skills', 'nightjar-setup', 'SKILL.md');
// the copy an older release left
const older = () => {
	copySkill(root, 'setup');
	writeFileSync(file(), renderSkill('setup', '0.0.1'));
};

it('copies every skill the plugin ships', () => {
	expect([...SKILLS].sort()).toEqual(readdirSync(SHIPPED_SKILLS).sort());
});

describe.each(SKILLS)('the copy of the %s skill', (folder) => {
	const read = () =>
		readFileSync(join(root, '.claude', 'skills', `nightjar-${folder}`, 'SKILL.md'), 'utf8');

	it('keeps its frontmatter at the start, named as its folder, and records its release and a hash of its text', () => {
		copySkill(root, folder);
		const text = read();
		expect(text).toMatch(
			new RegExp(`^---\\nname: nightjar-${folder}\\ndescription: \\S[^\\n]*\\n(.+\\n)*---\\n`)
		);
		const record =
			/\n---\n\n<!-- nightjar:skill release=(\d+\.\d+\.\d+) hash=([0-9a-f]{12}) -->\n/.exec(text);
		expect(record?.[1]).toBe(runningRelease());
		expect(record?.[2]).toBe(hashOf(text.replace(/^<!-- nightjar:skill .*\n/m, '')));
	});

	// the record covers SKILL.md alone, so a skill that gains a second file needs it covered too
	it('is one file', () => {
		expect(readdirSync(join(SHIPPED_SKILLS, folder))).toEqual(['SKILL.md']);
	});
});

describe('a copy an older release wrote', () => {
	it('is rewritten when untouched, and then has nothing left to do', () => {
		older();
		const [update] = planSkillUpdates(root);
		if (update?.kind !== 'rewrite') throw new Error('expected a rewrite');
		writeSkillUpdate(root, update);
		expect(readFileSync(file(), 'utf8')).toBe(renderSkill('setup'));
		expect(planSkillUpdates(root)).toEqual([]);
		expect(skillLines(root)).toEqual([]);
	});

	it('is untouched when saved with other line ends, which it keeps', () => {
		older();
		writeFileSync(file(), renderSkill('setup', '0.0.1').replace(/\n/g, '\r\n'));
		const [update] = planSkillUpdates(root);
		if (update?.kind !== 'rewrite') throw new Error('expected a rewrite');
		expect(update.text).toBe(renderSkill('setup').replace(/\n/g, '\r\n'));
	});

	it.each([
		['its text', (t: string) => `${t}Mine.\n`],
		['its frontmatter', (t: string) => t.replace('description: ', 'description: Mine. ')]
	])('counts as edited when %s changed', (_what, edit) => {
		older();
		writeFileSync(file(), edit(renderSkill('setup', '0.0.1')));
		expect(planSkillUpdates(root)).toMatchObject([
			{ kind: 'by-hand', copy: { standing: { kind: 'edited' } } }
		]);
	});
});

describe('a copy with nothing to update', () => {
	it.each([
		['a newer release wrote it', renderSkill('setup', '99.0.0')],
		['a newer release wrote it and it was edited', `${renderSkill('setup', '99.0.0')}Mine.\n`],
		['this release wrote it and it was edited', `${renderSkill('setup')}Mine.\n`]
	])('has no update and no doctor line: %s', (_what, text) => {
		copySkill(root, 'setup');
		writeFileSync(file(), text);
		expect(planSkillUpdates(root)).toEqual([]);
		expect(skillLines(root)).toEqual([]);
	});

	it('is none where the repo has no copy', () => {
		expect(planSkillUpdates(root)).toEqual([]);
		expect(skillLines(root)).toEqual([]);
	});
});
