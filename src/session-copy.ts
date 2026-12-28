// The command that opens a copy of a Session in Claude Code, for the Session page and `nightjar logbook`.
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { configFolder, profileEnv } from './account.js';
import type { Env } from './git.js';
import { fileLogbook } from './logbook.js';
import type { SessionView } from './logbook-reader.js';
import { loadPersonConfig } from './person-config.js';
import { resumeName } from './session.js';
import { onNoFeature } from './spend.js';
import { buildOfSession, readStatus, statusPath } from './status.js';
import type { ItemId } from './tracker.js';
import { folderFor, worktreesFor } from './worktree.js';

// A word for a POSIX shell: as it is when it holds only plain characters, else in single quotes with each quote written `'\''`.
export function shellQuote(word: string): string {
	if (/^[\w@%+=:,./-]+$/.test(word)) return word;
	return `'${word.replace(/'/g, `'\\''`)}'`;
}

// `cd <worktree> && claude --resume <id> --fork-session --permission-mode plan`, with the transcript's path in place of the id for a Session `resumeName` gives by it: Claude Code finds a Session by the folder it starts in; the fork gives the copy its own id, so the Session a fix round resumes is untouched; plan mode keeps the copy reading, since it shares the worktree with a running build.
export function copyCommand(worktree: string, session: string): string {
	return `cd ${shellQuote(worktree)} && claude --resume ${shellQuote(session)} --fork-session --permission-mode plan`;
}

// The config folder of each login in the person's Login pool; none with no pool, or a config.json that does not read.
function poolFolders(env: Env): readonly string[] {
	try {
		const { profiles = [] } = loadPersonConfig(env);
		return profiles.map((name) => configFolder(profileEnv(name, env)));
	} catch {
		return [];
	}
}

// The command for a Session of a Feature, or null when no login of this terminal or of the person's Login pool keeps the Session any more, the Logbook names no branch for the Feature, or its worktree is gone.
export function copyCommandForFeature(
	root: string,
	feature: ItemId,
	id: string,
	env: Env = process.env,
	home: string = env.HOME ?? homedir()
): string | null {
	const at = { ...env, HOME: home };
	const session = resumeName(id, configFolder(at), poolFolders(at));
	if (session === null) return null;
	const started = (fileLogbook(root).read(feature) ?? []).filter((e) => e.kind === 'buildStarted');
	const last = started.at(-1);
	if (last?.kind !== 'buildStarted') return null;
	const folder = folderFor(worktreesFor(home, root), last.branch);
	return existsSync(folder) ? copyCommand(folder, session) : null;
}

// The same for a Session read alone: its Feature is the one its first ledger line names, or, while it runs and the ledger has none, the one whose build status.json says it belongs to. A Retro or a Survey works on no Feature and so has no worktree.
export function copyCommandForSession(
	root: string,
	session: SessionView,
	env: Env = process.env,
	home: string = env.HOME ?? homedir()
): string | null {
	if (session.runs.length > 0) {
		const run = session.runs.find((r) => !onNoFeature(r.kind));
		return run === undefined
			? null
			: copyCommandForFeature(root, run.feature, session.id, env, home);
	}
	// a status file that does not say what is building offers no command
	const build = buildOfSession(readStatus(statusPath(root)), session.id);
	return build === undefined
		? null
		: copyCommandForFeature(root, build.feature, session.id, env, home);
}
