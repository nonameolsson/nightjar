// Which Nightjar is running, read from its package.json.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// where this Nightjar is installed or checked out: src/ and dist/ both sit one level down
export const PACKAGE_DIR = fileURLToPath(new URL('..', import.meta.url));

// package.json sits at PACKAGE_DIR from both src/ and dist/
export function packageVersion(): string {
	const pkg = JSON.parse(readFileSync(join(PACKAGE_DIR, 'package.json'), 'utf8')) as {
		version: string;
	};
	return pkg.version;
}
