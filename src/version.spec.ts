import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PACKAGE_DIR, packageVersion } from './version.js';

describe('packageVersion', () => {
	it("is the version in this checkout's package.json", () => {
		const pkg = JSON.parse(readFileSync(join(PACKAGE_DIR, 'package.json'), 'utf8')) as {
			name: string;
			version: string;
		};
		expect(pkg.name).toBe('@nonameolsson/nightjar');
		expect(packageVersion()).toBe(pkg.version);
		expect(packageVersion()).toMatch(/^\d+\.\d+\.\d+/);
	});
});
