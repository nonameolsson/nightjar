import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { holds } from './fakes/property.js';
import { branchMovedWhy, saysBranchMoved } from './next-step.js';

// a git branch name, which holds no space
const branch = fc.stringMatching(/^[^\s~^:?*[\\]{1,120}$/, { size: 'max' });

describe('saysBranchMoved', () => {
	it('knows the reason a push wrote for any branch', async () => {
		await holds(
			fc.property(branch, (b) => {
				expect(saysBranchMoved(branchMovedWhy(b))).toBe(true);
			})
		);
	});

	it('takes no Conflict fix that gave up for it, whatever its Session said', async () => {
		const said = fc.oneof(
			fc.string(),
			fc.string().map((s) => `${s} moved on the Code host`),
			fc.string().map((s) => branchMovedWhy(s))
		);
		await holds(
			fc.property(fc.integer({ min: 1, max: 10 }), said, (n, why) => {
				expect(saysBranchMoved(`Conflict fix ${String(n)} gave up: ${why}`)).toBe(false);
			})
		);
	});
});
