// The shipped skill and the Ticket contract doc show Feature files `nightjar create` takes.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { readFeatureFile } from './feature-file.js';

const PACKAGE = join(import.meta.dirname, '..');
const SKILL = join(PACKAGE, 'plugin', 'nightjar', 'skills', 'feature', 'SKILL.md');
const CONTRACT = join(PACKAGE, 'docs', 'ticket-contract.md');

// The Markdown blocks a document shows, each whole.
const markdownBlocks = (text: string) =>
	[...text.matchAll(/^```markdown\n([\s\S]*?)^```$/gm)].map((m) => m[1] ?? '');

const featureFiles = (path: string) =>
	markdownBlocks(readFileSync(path, 'utf8')).filter((block) => block.startsWith('# '));

describe('the feature skill of the nightjar plugin', () => {
	it('ships in the package', () => {
		const pkg = z
			.object({ files: z.array(z.string()) })
			.parse(JSON.parse(readFileSync(join(PACKAGE, 'package.json'), 'utf8')));
		expect(pkg.files).toContain('plugin/nightjar');
	});

	it('is named as its folder, makes the Feature with nightjar create, and calls on no other skill', () => {
		const text = readFileSync(SKILL, 'utf8');
		expect(text).toMatch(/^---\nname: feature\ndescription: \S/);
		expect(text).toContain('nightjar create --dry-run');
		expect(text).not.toMatch(/\/[a-z]+-[a-z-]+|Skill tool|invoke the/i);
	});

	it('finds its runner before its first command, global or local', () => {
		const text = readFileSync(SKILL, 'utf8');
		const rule = text.indexOf('## The runner');
		expect(rule).toBeGreaterThan(-1);
		expect(rule).toBeLessThan(text.indexOf('## 1. Read the repo'));
		expect(text).toContain('`command -v nightjar`');
		expect(text).toContain('`npx --no-install nightjar`');
	});

	it('can start from existing Tracker issues and replace them', () => {
		const text = readFileSync(SKILL, 'utf8');
		expect(text).toMatch(/^description: .*existing issues/m);
		expect(text).toContain('Replaces <reference>.');
		expect(text).toMatch(/issue and its comments/);
		expect(text).toContain('nightjar doctor FEATURE');
		expect(text).toContain('not planned');
	});

	it('shows a Feature file the reader takes', () => {
		const [shape] = featureFiles(SKILL);
		expect(shape).toBeDefined();
		const plan = readFeatureFile(shape ?? '');
		expect(plan.tickets.map((t) => t.blockedBy)).toEqual([[], [1]]);
	});
});

describe('docs/ticket-contract.md', () => {
	it('shows a Feature file the reader takes', () => {
		const [example] = featureFiles(CONTRACT);
		const plan = readFeatureFile(example ?? '');
		expect(plan.feature.title).toBe('Share one HTML escape');
		expect(plan.tickets.map((t) => [t.title, t.blockedBy])).toEqual([
			['Move the escape into one module', []],
			['Use it in the comment renderer', [1]]
		]);
	});
});
