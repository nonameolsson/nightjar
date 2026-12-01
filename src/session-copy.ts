// The command that opens a copy of a Session in Claude Code, for the Session page and `nightjar logbook`.
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import type { Env } from './git.js';
import { fileLogbook } from './logbook.js';
import type { SessionView } from './logbook-reader.js';
import { sessionExists } from './session.js';
import { buildsOf, readStatus, statusPath, type Building } from './status.js';
import type { ItemId } from './tracker.js';
import { BRANCH_PREFIX, folderFor, worktreesFor } from './worktree.js';

// A word for a POSIX shell: as it is when it holds only plain characters, else in single quotes with each quote written `'\''`.
export function shellQuote(word: string): string {
	if (/^[\w@%+=:,./-]+$/.test(word)) return word;
	return `'${word.replace(/'/g, `'\\''`)}'`;
}

// `cd <worktree> && claude --resume <id> --fork-session --permission-mode plan`: Claude Code finds a Session by the folder it starts in; the fork gives the copy its own id, so the Session a fix round resumes is untouched; plan mode keeps the copy reading, since it shares the worktree with a running build.
export function copyCommand(worktree: string, id: string): string {
	return `cd ${shellQuote(worktree)} && claude --resume ${shellQuote(id)} --fork-session --permission-mode plan`;
}

// The command for a Session of a Feature, or null when Claude Code no longer keeps the Session on this machine, the Logbook names no branch for the Feature, or its worktree is gone.
export function copyCommandForFeature(
	root: string,
	feature: ItemId,
	id: string,
	env: Env = process.env,
	home: string = env.HOME ?? homedir()
): string | null {
	if (!sessionExists(id, env, home)) return null;
	const started = (fileLogbook(root).read(feature) ?? []).filter((e) => e.kind === 'buildStarted');
	const last = started.at(-1);
	if (last?.kind !== 'buildStarted' || !last.branch.startsWith(BRANCH_PREFIX)) return null;
	const folder = folderFor(worktreesFor(home, root), last.branch);
	return existsSync(folder) ? copyCommand(folder, id) : null;
}

// The same for a Session read alone: its Feature is the one its first ledger line names, or, while it runs and the ledger has none, the one whose build status.json says it belongs to. A Retro works on no Feature and so has no worktree.
export function copyCommandForSession(
	root: string,
	session: SessionView,
	env: Env = process.env,
	home: string = env.HOME ?? homedir()
): string | null {
	if (session.runs.length > 0) {
		const run = session.runs.find((r) => r.kind !== 'retro');
		return run === undefined
			? null
			: copyCommandForFeature(root, run.feature, session.id, env, home);
	}
	// a status file that does not say what is building offers no command
	let build: Building | undefined;
	try {
		const status = readStatus(statusPath(root));
		build = status === null ? undefined : buildsOf(status).find((b) => b.session === session.id);
	} catch {
		build = undefined;
	}
	return build === undefined
		? null
		: copyCommandForFeature(root, build.feature, session.id, env, home);
}
