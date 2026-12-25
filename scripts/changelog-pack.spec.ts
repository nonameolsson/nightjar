// The packed package holds the entries no release holds yet, files of changelog/, as `npm pack` reads this repo's own `files` list.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe('the packed package', () => {
	it('holds CHANGELOG.md and each entry file of changelog/', () => {
		const root = mkdtempSync(join(tmpdir(), 'nightjar-changelog-pack-'));
		roots.push(root);
		copyFileSync('package.json', join(root, 'package.json'));
		writeFileSync(join(root, 'CHANGELOG.md'), '# Changelog\n');
		mkdirSync(join(root, 'changelog'));
		writeFileSync(join(root, 'changelog', '7.md'), '## An entry\n');

		const out = execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], {
			cwd: root,
			encoding: 'utf8',
			// a cache in the temp folder, which a sandboxed Session can write
			env: { ...process.env, npm_config_cache: join(root, '.npm-cache') },
			stdio: ['ignore', 'pipe', 'ignore']
		});
		const [packed] = z
			.array(z.object({ files: z.array(z.object({ path: z.string() })) }))
			.parse(JSON.parse(out));
		const names = packed?.files.map((f) => f.path);

		expect(names).toContain('CHANGELOG.md');
		expect(names).toContain('changelog/7.md');
	}, 60_000);
});
