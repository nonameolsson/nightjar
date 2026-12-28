import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import * as fc from 'fast-check';
import { afterAll, describe, expect, it } from 'vitest';
import { holds } from './fakes/property.js';
import { fingerprinter } from './fingerprint.js';
import type { WorkflowConfig } from './workflow.js';

const env = {
	...process.env,
	GIT_CONFIG_GLOBAL: '/dev/null',
	GIT_CONFIG_NOSYSTEM: '1',
	GIT_AUTHOR_NAME: 'Test',
	GIT_AUTHOR_EMAIL: 'test@example.com',
	GIT_COMMITTER_NAME: 'Test',
	GIT_COMMITTER_EMAIL: 'test@example.com'
};

const made: string[] = [];
afterAll(() => {
	for (const root of made) rmSync(root, { recursive: true, force: true });
});

// A repo whose files are written, linked and committed to origin/main, as a fetch leaves it
function repo() {
	const root = mkdtempSync(join(tmpdir(), 'nightjar-fingerprint-properties-'));
	made.push(root);
	const git = (...args: string[]) =>
		execFileSync('git', ['-C', root, ...args], { env, stdio: 'pipe' });
	git('init', '-q');
	const write = (path: string, text: string) => {
		mkdirSync(dirname(join(root, path)), { recursive: true });
		writeFileSync(join(root, path), text);
	};
	const link = (path: string, to: string) => {
		mkdirSync(dirname(join(root, path)), { recursive: true });
		symlinkSync(relative(dirname(path), to), join(root, path));
	};
	const merge = () => {
		git('add', '-A');
		git('commit', '-q', '--allow-empty', '-m', 'change');
		git('update-ref', 'refs/remotes/origin/main', 'HEAD');
	};
	return { root, write, link, merge };
}

// The answer for each input made up once, as each one starts git several times
function once<A extends unknown[], T>(of: (...input: A) => Promise<T>) {
	const known = new Map<string, Promise<T>>();
	return (...input: A) => {
		const key = JSON.stringify(input);
		const got = known.get(key) ?? of(...input);
		known.set(key, got);
		return got;
	};
}

const PROMPTS = [
	'CLAUDE.md',
	'missing.md',
	'.claude/skills/x/SKILL.md',
	'.claude/skills/y/SKILL.md'
];

describe("a fingerprint's guidance, for any prompt files the Workflow names", () => {
	it('is what it is with no Workflow', async () => {
		const at = repo();
		for (const path of PROMPTS) if (path !== 'missing.md') at.write(path, path);
		at.merge();
		const read = fingerprinter({ root: at.root, env, baseBranch: 'main', config: {} });
		const under = once(async (prompts: string[]) => {
			const workflow: WorkflowConfig = {
				steps: prompts.map((path, i) => ({
					name: `s${String(i)}`,
					prompt: `@${path}`,
					point: 'afterAllTickets'
				}))
			};
			return (await read({ name: 'w', workflow })).guidance;
		});
		const plain = (await read()).guidance;
		await holds(
			fc.property(fc.subarray(PROMPTS, { minLength: 1 }), async (prompts) => {
				expect(await under(prompts)).toEqual(plain);
			}),
			200
		);
	}, 60_000);
});

// how the skills folder holds a skill: as files, or through a link, as `npx skills` installs them
const SHAPES = ['files', 'linkedSkill', 'linkedFolder', 'linkedFile'] as const;

describe('a fingerprint, for a skill the base branch holds in any of these ways', () => {
	it('changes when the text of the skill does, and only then', async () => {
		// a name git would quote
		const name = 'a b é';
		const seen = once(async (home: string, shape: (typeof SHAPES)[number]) => {
			const at = repo();
			const skills = `${home}/skills`;
			const file =
				shape === 'files' ? `${skills}/${name}/SKILL.md` : `.agents/skills/${name}/SKILL.md`;
			at.write(file, 'one');
			if (shape === 'linkedSkill') at.link(`${skills}/${name}`, `.agents/skills/${name}`);
			if (shape === 'linkedFolder') at.link(skills, '.agents/skills');
			if (shape === 'linkedFile') at.link(`${skills}/${name}/SKILL.md`, file);
			at.merge();
			const read = fingerprinter({
				root: at.root,
				env,
				baseBranch: 'main',
				config: { plugins: ['tools'] }
			});
			const before = (await read()).guidance?.['skills'];
			at.write('unrelated.md', 'x');
			at.merge();
			const same = (await read()).guidance?.['skills'];
			at.write(file, 'two');
			at.merge();
			return { before, same, after: (await read()).guidance?.['skills'] };
		});
		await holds(
			fc.property(
				fc.constantFrom('.claude', 'tools'),
				fc.constantFrom(...SHAPES),
				async (home, shape) => {
					const { before, same, after } = await seen(home, shape);
					expect(before).toBeDefined();
					expect(same).toBe(before);
					expect(after).not.toBe(before);
				}
			),
			200
		);
	}, 60_000);
});
