// A Claude login of the spec's own: an empty folder each spec gets afresh, so a read of the login's Pause (`readFactory`, `watchFactory`, the page) never meets the machine's own `~/.claude/nightjar-pause.json`. `CLAUDE_CONFIG_DIR` names the login, and `XDG_CONFIG_HOME` keeps the person's own config.json, which may pick a profile, out of it.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, vi } from 'vitest';

// Call once at the top of a spec file: before each spec it points the process's environment at a new, empty login, and after each it puts the environment back and removes the folder. `folder` gives the current spec's login.
export function ownLogin(): { readonly folder: () => string } {
	let folder = '';
	beforeEach(() => {
		folder = mkdtempSync(join(tmpdir(), 'nightjar-login-'));
		vi.stubEnv('CLAUDE_CONFIG_DIR', folder);
		vi.stubEnv('XDG_CONFIG_HOME', folder);
	});
	afterEach(() => {
		vi.unstubAllEnvs();
		rmSync(folder, { recursive: true, force: true });
	});
	return { folder: () => folder };
}
