// The repo is a Claude Code plugin marketplace: its file names each plugin, and each plugin's manifest and skills exist and are well formed.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { MCP_USAGE } from '../src/mcp-command.js';
import { repoFiles } from './leak-check.js';

const Marketplace = z.object({
	name: z.string(),
	owner: z.object({ name: z.string() }),
	plugins: z.array(z.object({ name: z.string(), source: z.string(), description: z.string() }))
});
const Manifest = z.object({ name: z.string(), version: z.string(), description: z.string() });

const readJson = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));

const marketplace = Marketplace.parse(readJson('.claude-plugin/marketplace.json'));
const entry = (name: string) => marketplace.plugins.find((p) => p.name === name);

describe('the plugin marketplace', () => {
	it('is named nightjar and lists the nightjar and nightjar-status plugins', () => {
		expect(marketplace.name).toBe('nightjar');
		expect(marketplace.owner.name).toMatch(/\S/);
		expect(marketplace.plugins.map((p) => p.name)).toEqual(['nightjar', 'nightjar-status']);
	});

	it('points each plugin at its folder, with a description', () => {
		expect(entry('nightjar')?.source).toBe('./plugin/nightjar');
		expect(entry('nightjar-status')?.source).toBe('./plugin/nightjar-status');
		for (const p of marketplace.plugins) expect(p.description).toMatch(/\S/);
	});

	it.each(['nightjar', 'nightjar-status'])('has a manifest for %s that names it', (name) => {
		const dir = entry(name)?.source ?? '';
		const manifest = Manifest.parse(readJson(join(dir, '.claude-plugin', 'plugin.json')));
		expect(manifest.name).toBe(name);
		expect(manifest.version).toMatch(/^\d+\.\d+\.\d+$/);
		expect(manifest.description).toMatch(/\S/);
	});
});

describe('the nightjar plugin', () => {
	const skills = join('plugin', 'nightjar', 'skills');

	it('holds the diagnose, feature, setup and today skills', () => {
		expect(readdirSync(skills).sort()).toEqual(['diagnose', 'feature', 'setup', 'today']);
	});

	it.each(['setup', 'feature', 'diagnose', 'today'])(
		'states the runner rule once in the %s skill, before its first command',
		(folder) => {
			const text = readFileSync(join(skills, folder, 'SKILL.md'), 'utf8').replace(
				/^---\n[\s\S]*?\n---\n/,
				''
			);
			const rule =
				/use `nightjar` when `command -v nightjar` finds it, else `npx --no-install nightjar`/gi;
			const found = [...text.matchAll(rule)];
			expect(found).toHaveLength(1);
			// The intro names commands to say what the skill is for; the steps run them.
			const steps = text.indexOf('\n## ');
			const firstCommand = steps + text.slice(steps).search(/`nightjar [a-z-]/);
			expect(firstCommand).toBeGreaterThan(found[0]?.index ?? Infinity);
			expect(text).toContain('npx --no-install nightjar --version');
		}
	);

	describe('diagnose skill', () => {
		const text = readFileSync(join(skills, 'diagnose', 'SKILL.md'), 'utf8');

		it('runs the command, or asks for its file', () => {
			expect(text).toContain('nightjar diagnose <id>');
			expect(text).toContain('nightjar diagnose <id> --out case-file.md');
		});

		it('reads the Case file by its section headings', () => {
			for (const heading of [
				'Where it stands',
				'Logbook',
				'Last gate report',
				'Refused calls',
				'Failed Sessions',
				'Faults',
				'Cost',
				'Worktree',
				'Branch',
				'Tracker',
				'Pull request',
				'Versions'
			])
				expect(text).toContain(`\`${heading}\``);
		});
	});

	describe('setup skill', () => {
		const text = readFileSync(join(skills, 'setup', 'SKILL.md'), 'utf8');

		it('drives the CLI through the dry run, init, create, doctor and the build', () => {
			for (const command of [
				'nightjar init --dry-run',
				'nightjar init --yes',
				'nightjar create',
				'nightjar doctor FEATURE',
				'nightjar --once'
			])
				expect(text).toContain(command);
		});

		it('asks for a global install only when neither runner works', () => {
			const step = /## 1\. Find `nightjar`([\s\S]*?)## 2\./.exec(text)?.[1] ?? '';
			expect(step).toContain('`npx --no-install nightjar --version` prints a version');
			expect(step).toContain('needs no global install');
			expect(step).toMatch(/When neither works, [^\n]*`npm i -g @nonameolsson\/nightjar`/);
			expect(step).not.toMatch(/^When it prints nothing/m);
		});

		it('leaves the Go to the person', () => {
			expect(text).toContain('**The person gives the Go, never you.**');
		});

		it('relays the recap init printed', () => {
			expect(text).toMatch(/recap[^\n]*word for word/);
		});

		it('names only flags init knows', () => {
			const known = new Set([
				'--dry-run',
				'--yes',
				'--use-api-key',
				'--check',
				'--setup',
				'--allowed-commands',
				'--tracker',
				'--code-host',
				'--tracker-',
				'--code-host-',
				'--once',
				'--watch'
			]);
			const named = [...text.matchAll(/`(--[a-z-]+)/g)].map((m) => m[1] ?? '');
			expect(named.filter((flag) => !known.has(flag))).toEqual([]);
		});
	});

	describe('today skill', () => {
		const text = readFileSync(join(skills, 'today', 'SKILL.md'), 'utf8');

		it('writes nothing in the person’s name, the Go included, without their yes to that item', () => {
			expect(text).toContain(
				'each write (a comment, a Signal, the Go) needs their yes to that item'
			);
		});

		it('checks whether each wait is over before it lists it', () => {
			const step = /## 1\. Gather([\s\S]*?)## 2\./.exec(text)?.[1] ?? '';
			expect(step).toContain('**An answer**');
			expect(step).toContain('**A blocker**');
		});

		it('lists what needs only the Go in a group of its own, and settles it without asking again', () => {
			const show = /## 2\. Show Your move([\s\S]*?)## 3\./.exec(text)?.[1] ?? '';
			expect(show).toMatch(/^1\. \*\*Only the Go\*\*/m);
			const settle = /## 3\. Settle one item([\s\S]*?)## 4\./.exec(text)?.[1] ?? '';
			expect(settle).toContain('- **Only the Go**');
		});

		it('hands a Ticket back before it gives its Feature the Go', () => {
			const step = /## 4\. Hand it back([\s\S]*?)## 5\./.exec(text)?.[1] ?? '';
			const ticket = step.indexOf('On each Ticket that was handed back');
			expect(ticket).toBeGreaterThan(-1);
			expect(step.indexOf('Give the Go with the `give_go` tool')).toBeGreaterThan(ticket);
		});
	});

	it('names each skill as its folder, with a description, in its frontmatter', () => {
		for (const folder of readdirSync(skills)) {
			const text = readFileSync(join(skills, folder, 'SKILL.md'), 'utf8');
			expect(text, folder).toMatch(
				new RegExp(`^---\\nname: ${folder}\\ndescription: \\S[^\\n]*\\n---\\n`)
			);
		}
	});

	it('starts `nightjar mcp` in the session’s repo through `npx --no-install`, so a local or a global install serves it with no `claude mcp add`', () => {
		const servers = z
			.object({
				mcpServers: z.record(
					z.string(),
					z.object({ command: z.string(), args: z.array(z.string()) })
				)
			})
			.parse(readJson(join('plugin', 'nightjar', '.mcp.json')));
		expect(servers.mcpServers).toEqual({
			nightjar: { command: 'npx', args: ['--no-install', 'nightjar', 'mcp'] }
		});
	});

	describe('feature skill', () => {
		const text = readFileSync(join(skills, 'feature', 'SKILL.md'), 'utf8');

		it('picks a Workflow with the person and writes its line', () => {
			expect(text).toContain('## 2. Pick the Workflow');
			expect(text).toContain('**Workflow:** <name');
			expect(text).toContain('defaultWorkflow');
		});

		it("reads each Workflow's description first, and names its model and effort", () => {
			const step = /## 2\. Pick the Workflow([\s\S]*?)## 3\./.exec(text)?.[1] ?? '';
			expect(step).toContain("Read each Workflow's `description` first");
			expect(step).toContain('fall back to what its Steps and prompt do');
			expect(step).toContain("the Workflow's `model` and `effort`");
		});

		it("compares a Ticket's model and effort with the Workflow's, then the repo's", () => {
			const step = /## 3\. Slice the idea into Tickets([\s\S]*?)## 4\./.exec(text)?.[1] ?? '';
			expect(step).toContain("than the Feature's Workflow sets");
			expect(step).toContain("else than the repo's default");
		});

		it('checks with the dry run, then makes it', () => {
			expect(text).toContain('nightjar create --dry-run .factory/plans/<short-name>.md');
			expect(text).toContain('nightjar create .factory/plans/<short-name>.md');
		});
	});

	it('leaves the status line to nightjar-status, which keeps its own hooks', () => {
		expect(existsSync(join('plugin', 'nightjar', 'hooks'))).toBe(false);
		expect(existsSync(join('plugin', 'nightjar-status', 'hooks'))).toBe(true);
	});
});

describe('the nightjar-session plugin', () => {
	const dir = join('plugin', 'nightjar-session');

	it('is named nightjar-session by its manifest, and is no plugin a person installs', () => {
		const manifest = Manifest.parse(readJson(join(dir, '.claude-plugin', 'plugin.json')));
		expect(manifest.name).toBe('nightjar-session');
		expect(manifest.version).toMatch(/^\d+\.\d+\.\d+$/);
		expect(entry('nightjar-session')).toBeUndefined();
	});

	it('holds the check reader and no skill yet', () => {
		expect(readdirSync(join(dir, 'agents'))).toEqual(['check-reader.md']);
		expect(existsSync(join(dir, 'skills'))).toBe(false);
	});

	describe('check reader', () => {
		const text = readFileSync(join(dir, 'agents', 'check-reader.md'), 'utf8');
		const frontmatter = /^---\n([\s\S]*?)\n---\n/.exec(text)?.[1] ?? '';
		const field = (name: string) =>
			new RegExp(`^${name}: (.*)$`, 'm').exec(frontmatter)?.[1]?.trim();

		it('is named check-reader', () => {
			expect(field('name')).toBe('check-reader');
			expect(field('description')).toMatch(/\S/);
		});

		it('may read and search files and nothing else', () => {
			expect(field('tools')).toBe('Read, Grep');
		});

		it('runs on the smallest model, with no memory', () => {
			expect(field('model')).toBe('haiku');
			expect(field('memory')).toBeUndefined();
		});

		it('reads the file it is given, answers with each failure and its cause, and changes nothing', () => {
			const body = text.slice(frontmatter.length);
			expect(body).toContain('failing test');
			expect(body).toContain('likely cause');
			expect(body).toContain('Change nothing');
			expect(body).toContain('Quote no more of the log than the answer needs');
		});
	});
});

describe('the commands the docs give for the plugin and a local install', () => {
	const quickStart = readFileSync(join('docs', 'articles', 'claude-code.md'), 'utf8');
	const mcp = readFileSync(join('docs', 'articles', 'mcp.md'), 'utf8');

	it('installs at project scope a plugin this marketplace lists, by the marketplace`s name', () => {
		const [, plugin, market, scope] =
			/^claude plugin install ([a-z-]+)@([a-z-]+) --scope ([a-z]+)$/m.exec(quickStart) ?? [];
		expect(entry(plugin ?? '')).toBeDefined();
		expect(market).toBe(marketplace.name);
		expect(scope).toBe('project');
		expect(quickStart).toContain(
			'`--scope` takes `user`, `project` or `local`; `user` is the default'
		);
	});

	it('adds, under extraKnownMarketplaces, the marketplace `/plugin marketplace add` adds', () => {
		const repo = /^\s*\/plugin marketplace add (\S+)$/m.exec(quickStart)?.[1];
		const block =
			/```json[^\n]*\n(\{\n {2}"extraKnownMarketplaces"[\s\S]*?)```/.exec(quickStart)?.[1] ?? '';
		const settings = z
			.object({
				extraKnownMarketplaces: z.record(
					z.string(),
					z.object({ source: z.object({ source: z.literal('github'), repo: z.string() }) })
				)
			})
			.parse(JSON.parse(block));
		expect(settings.extraKnownMarketplaces).toEqual({
			[marketplace.name]: { source: { source: 'github', repo } }
		});
	});

	it('adds the MCP server through npx --no-install, which runs the package`s own bin', () => {
		expect(mcp).toContain('\nclaude mcp add nightjar -- nightjar mcp\n');
		expect(mcp).toContain('\nclaude mcp add nightjar -- npx --no-install nightjar mcp\n');
		const pkg = z.object({ bin: z.record(z.string(), z.string()) }).parse(readJson('package.json'));
		expect(Object.keys(pkg.bin)).toEqual(['nightjar']);
		expect(MCP_USAGE).toMatch(/^usage: nightjar mcp\b/);
	});
});

describe('the package', () => {
	it('ships the marketplace and the plugins', () => {
		const pkg = z.object({ files: z.array(z.string()) }).parse(readJson('package.json'));
		expect(pkg.files).toEqual(
			expect.arrayContaining([
				'.claude-plugin',
				'plugin/nightjar',
				'plugin/nightjar-status',
				'plugin/nightjar-session'
			])
		);
	});

	it('is named by no file under the old skill path', () => {
		const old = ['skills', 'nightjar-feature'].join('/');
		const named = repoFiles()
			.filter((f) => !f.path.startsWith('.agents/') && f.text.includes(old))
			.map((f) => f.path);
		expect(named).toEqual([]);
	});
});
