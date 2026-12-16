import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { serverValues } from './browser-script.js';
import { isOlder, PACKAGE_DIR, packageVersion, releaseOf, VERSION_FUNCTIONS } from './version.js';

describe('isOlder', () => {
	it('compares X.Y.Z as numbers', () => {
		expect(isOlder('0.9.1', '0.9.3')).toBe(true);
		expect(isOlder('0.9.9', '0.10.0')).toBe(true);
		expect(isOlder('0.10.0', '0.9.9')).toBe(false);
		expect(isOlder('0.99.99', '1.0.0')).toBe(true);
		expect(isOlder('0.9.3', '0.9.3')).toBe(false);
	});

	it('compares a prerelease on its X.Y.Z alone', () => {
		expect(isOlder('0.9.3-rc.1', '0.9.3')).toBe(false);
		expect(isOlder('0.9.3-rc.1', '0.9.4')).toBe(true);
	});

	it('is never older than a version it cannot read', () => {
		expect(isOlder('0.9.1', 'latest')).toBe(false);
		expect(isOlder('dev', '0.9.1')).toBe(false);
	});
});

describe('releaseOf', () => {
	it('keeps the X.Y.Z and drops a suffix', () => {
		expect(releaseOf('0.9.3')).toBe('0.9.3');
		expect(releaseOf('0.9.3-rc.1')).toBe('0.9.3');
		expect(releaseOf('latest')).toBeNull();
	});
});

describe('VERSION_FUNCTIONS', () => {
	it('runs on its own as serverValues writes it for the browser, comparing as isOlder does', () => {
		const shipped = `${serverValues(VERSION_FUNCTIONS).source}isOlder(have, want)`;
		const older = (have: string, want: string): unknown => runInNewContext(shipped, { have, want });
		for (const [have, want, answer] of [
			['0.9.9', '0.10.0', true],
			['0.10.0', '0.9.9', false],
			['0.9.3-rc.1', '0.9.3', false],
			['0.9.3-rc.1', '0.9.4', true],
			['dev', '0.9.1', false]
		] as const)
			expect(older(have, want)).toBe(answer);
	});
});

describe('packageVersion', () => {
	it("is the version in this checkout's package.json", () => {
		const pkg = z
			.object({ name: z.string(), version: z.string() })
			.parse(JSON.parse(readFileSync(join(PACKAGE_DIR, 'package.json'), 'utf8')));
		expect(pkg.name).toBe('@nonameolsson/nightjar');
		expect(packageVersion()).toBe(pkg.version);
		expect(packageVersion()).toMatch(/^\d+\.\d+\.\d+/);
	});
});
