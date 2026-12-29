// Vitest's setup for each spec file: a spec reads none of the settings of the machine it runs on, so it passes or fails the same on every one. A spec that sets a value of its own wins.
import { randomUUID } from 'node:crypto';
import { mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll } from 'vitest';

// a real path, as a person's home folder is one and macOS's temporary folder is behind a symlink
const base = join(realpathSync(tmpdir()), `nightjar-spec-${randomUUID()}`);
const home = join(base, 'home');
const xdg = join(home, '.config');
const gitconfig = join(base, 'gitconfig');

// set as this file loads, not in a hook: a spec may read the environment at its top level
process.env.HOME = home;
process.env.XDG_CONFIG_HOME = xdg;
process.env.GIT_CONFIG_GLOBAL = gitconfig;
process.env.GIT_CONFIG_NOSYSTEM = '1';
for (const name of Object.keys(process.env)) {
	if (name === 'CLAUDE_CONFIG_DIR' || name.startsWith('NIGHTJAR_')) {
		Reflect.deleteProperty(process.env, name);
	}
}

// made in a hook: a file whose specs are all skipped runs no `afterAll`, and no `beforeAll` either
beforeAll(() => {
	mkdirSync(xdg, { recursive: true });
	writeFileSync(gitconfig, '');
});
// a process a spec left behind may still be writing here
afterAll(() => rmSync(base, { recursive: true, force: true, maxRetries: 3 }));
