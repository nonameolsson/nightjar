import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GRANDFATHERED, hasBehaviour, isSource, NO_SPEC_CHANGE, specOf } from './specs-beside.js';

const sources = () =>
	execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', 'src'], {
		encoding: 'utf8'
	})
		.split('\0')
		.filter(isSource);

describe('specs beside code (CODING_STANDARDS.md)', () => {
	const modules = sources().filter((p) => existsSync(p) && hasBehaviour(readFileSync(p, 'utf8')));

	it('gives every module with behaviour its own *.spec.ts', () => {
		const missing = modules.filter((p) => !GRANDFATHERED.has(p) && !existsSync(specOf(p)));
		expect(missing).toEqual([]);
	});

	it('drops a grandfathered module once it has a spec or is gone', () => {
		const stale = [...GRANDFATHERED].filter((p) => !modules.includes(p) || existsSync(specOf(p)));
		expect(stale).toEqual([]);
	});

	it('gives each module that needs no spec change a reason, and drops it once it is gone', () => {
		const bare = Object.entries(NO_SPEC_CHANGE)
			.filter(([p, why]) => why.trim() === '' || !modules.includes(p))
			.map(([p]) => p);
		expect(bare).toEqual([]);
	});
});
