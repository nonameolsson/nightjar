import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fingerprinter, type FingerprintSetup } from './fingerprint.js';
import { packageVersion } from './version.js';
import type { WorkflowConfig } from './workflow.js';

let root: string;
let env: Record<string, string | undefined>;

const git = (...args: string[]) =>
	execFileSync('git', ['-C', root, ...args], { env, stdio: 'pipe' });

// Writes the files and moves origin/main to a commit that holds them, as a fetch after a merge does
function merged(files: Readonly<Record<string, string>>) {
	for (const [path, text] of Object.entries(files)) {
		mkdirSync(dirname(join(root, path)), { recursive: true });
		writeFileSync(join(root, path), text);
	}
	git('add', '-A');
	git('commit', '-q', '--allow-empty', '-m', 'change');
	git('update-ref', 'refs/remotes/origin/main', 'HEAD');
}

const read = (over: Partial<FingerprintSetup> = {}) =>
	fingerprinter({ root, env, baseBranch: 'main', config: {}, ...over });

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-fingerprint-'));
	env = {
		...process.env,
		GIT_CONFIG_GLOBAL: '/dev/null',
		GIT_CONFIG_NOSYSTEM: '1',
		GIT_AUTHOR_NAME: 'Test',
		GIT_AUTHOR_EMAIL: 'test@example.com',
		GIT_COMMITTER_NAME: 'Test',
		GIT_COMMITTER_EMAIL: 'test@example.com'
	};
	git('init', '-q');
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

describe('fingerprinter', () => {
	it('names the model, the effort and the version, a flag before factory.json', async () => {
		merged({});
		expect(await read()()).toEqual({
			model: 'default',
			effort: 'default',
			guidance: {},
			nightjar: packageVersion()
		});
		const set = read({ config: { model: 'sonnet', effort: 'low' }, flags: { model: 'opus' } });
		expect(await set()).toMatchObject({ model: 'opus', effort: 'low' });
	});

	it('hashes each guidance file and the skills as the base branch holds them, not the checkout', async () => {
		merged({ 'CLAUDE.md': 'one', 'docs/standards.md': 'a', '.claude/skills/x/SKILL.md': 'x' });
		const under = read({ config: { review: { standards: './docs/standards.md' } } });
		const before = (await under()).guidance ?? {};
		expect(Object.keys(before).sort()).toEqual(['CLAUDE.md', 'docs/standards.md', 'skills']);

		writeFileSync(join(root, 'CLAUDE.md'), 'edited, not merged');
		expect((await under()).guidance).toEqual(before);

		merged({ '.claude/skills/x/SKILL.md': 'y' });
		const after = (await under()).guidance ?? {};
		expect(after['skills']).not.toBe(before['skills']);
		expect(after['docs/standards.md']).toBe(before['docs/standards.md']);
	});

	it("hashes the Workflow's settings and the prompt files its Steps name", async () => {
		merged({ 'prompts/critique.md': 'look' });
		const workflow: WorkflowConfig = {
			steps: [{ name: 'critique', prompt: '@prompts/critique.md', point: 'afterAllTickets' }]
		};
		const hash = async () => (await read()({ name: 'design', workflow })).workflow;
		const before = await hash();
		expect(before?.name).toBe('design');
		expect(await hash()).toEqual(before);
		merged({ 'prompts/critique.md': 'look harder' });
		expect((await hash())?.hash).not.toBe(before?.hash);
	});

	it('keeps the skills when a Step prompt is a file in a skills folder', async () => {
		merged({ '.claude/skills/y/SKILL.md': 'y' });
		const workflow: WorkflowConfig = {
			steps: [{ name: 'y', prompt: '@.claude/skills/y/SKILL.md', point: 'afterAllTickets' }]
		};
		const got = await read()({ name: 'w', workflow });
		expect(got.guidance).toEqual((await read()()).guidance);
		expect(got.guidance?.['skills']).toBeDefined();
	});

	it('follows a link, so an edit to a skill that is linked into the folder is seen', async () => {
		mkdirSync(join(root, '.claude'), { recursive: true });
		symlinkSync('../.agents/skills', join(root, '.claude/skills'));
		merged({ '.agents/skills/pr/SKILL.md': 'one' });
		const before = (await read()()).guidance?.['skills'];
		merged({ '.agents/skills/pr/SKILL.md': 'two' });
		expect((await read()()).guidance?.['skills']).not.toBe(before);
	});

	it('leaves the guidance out when the base branch cannot be read', async () => {
		const got = await read({ baseBranch: 'nowhere' })();
		expect(got.guidance).toBeUndefined();
		expect(got.model).toBe('default');
	});
});
