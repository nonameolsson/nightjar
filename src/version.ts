// Which Nightjar is running, read from its package.json.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

// where this Nightjar is installed or checked out: src/ and dist/ both sit one level down
export const PACKAGE_DIR = fileURLToPath(new URL('..', import.meta.url));

// package.json sits at PACKAGE_DIR from both src/ and dist/
export function packageVersion(): string {
	return z
		.object({ version: z.string() })
		.parse(JSON.parse(readFileSync(join(PACKAGE_DIR, 'package.json'), 'utf8'))).version;
}

// A plain release version, as `factory.json` names one: three numbers, no range, no suffix.
export const RELEASE_VERSION = /^\d+\.\d+\.\d+$/;

// The X.Y.Z at the start of a version, so `0.9.3-rc.1` counts as `0.9.3`; null when there is none.
export function releaseOf(version: string): string | null {
	return /^\d+\.\d+\.\d+/.exec(version)?.[0] ?? null;
}

// Whether `running` is older than `needed`, compared on X.Y.Z as numbers (`0.10.0` is newer than `0.9.9`).
// A version with no X.Y.Z is never older.
export function isOlder(running: string, needed: string): boolean {
	const have = parts(running);
	const want = parts(needed);
	if (have === null || want === null) return false;
	for (const [i, number] of have.entries()) {
		const other = want[i] ?? 0;
		if (number !== other) return number < other;
	}
	return false;
}

const parts = (version: string): number[] | null =>
	releaseOf(version)?.split('.').map(Number) ?? null;
