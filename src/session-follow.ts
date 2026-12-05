// Following a Session live, for `nightjar logbook --session ID --follow` and the page's `/sessions/<id>` events: which of its Transcript lines are new since the last look, and whether it is still going. One rule for both, so the terminal and the page cannot disagree.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { logsPath } from './coding-agent.js';
import { ledgerPath, readEntries } from './ledger.js';
import { isSessionId, sessionFromReads, type SessionView } from './logbook-reader.js';
import { renderSession, type SessionLine } from './session-render.js';
import { buildOfSession, readStatus, statusPath } from './status.js';

// Where a follower is: passed back to `followSession` on its next call. A follower follows one run of a Session; a fix round that resumes it is a new follow, with no cursor.
export interface FollowCursor {
	// When the step that runs the Session began (ms), fixed by the first call that finds a build naming it, so a newer step resuming the Session does not move it; null until then
	readonly start: number | null;
	// How many of the Transcript's rendered lines the follower has been given
	readonly given: number;
}

export interface Followed {
	// the Session as of this read, for a page's head: all its lines, not only the new ones
	readonly session: SessionView;
	// the rendered lines added since the cursor
	readonly lines: readonly SessionLine[];
	// passed back on the next call
	readonly cursor: FollowCursor;
	// going: a build's step names the Session, the run's process is alive, and the ledger has no line for it from the step's start on. ended: the ledger has that line, or no build names the Session any more, as after a run killed mid-Session and started again. stopped: the run's process is gone, or status.json is missing, before either of those.
	readonly state: 'going' | 'ended' | 'stopped';
}

// The Session `id` as of now, with the lines it gained since `cursor` (null: a first look, which gives every line); null when this machine has no Transcript for the id. The ledger is read first, then status.json, then the Transcript, so a line written as the Session ends is in the lines of the read that says it ended. A fix round resumes a Session the ledger already has a line for, so only a ledger line from the step's start on says this run of it ended.
export function followSession(
	root: string,
	id: string,
	cursor: FollowCursor | null,
	alive: (pid: number) => boolean
): Followed | null {
	if (!isSessionId(id)) return null;
	const entries = readEntries(ledgerPath(root));
	const status = readStatus(statusPath(root));
	let text: string;
	try {
		text = readFileSync(join(logsPath(root), `${id}.jsonl`), 'utf8');
	} catch {
		return null;
	}
	// a line still being written does not parse, so it renders to nothing now and to its lines once whole
	const all = renderSession(text.split('\n'), 'full');
	const build = buildOfSession(status, id);
	const start = cursor?.start ?? (build === undefined ? null : Date.parse(build.startedAt));
	// with no step to start from, any line of the ledger's for the Session ends it
	const from = start ?? -Infinity;
	const over = entries.some((e) => e.session === id && Date.parse(e.at) >= from);
	let state: Followed['state'];
	if (over) state = 'ended';
	else if (status === null || !alive(status.pid)) state = 'stopped';
	else if (build === undefined) state = 'ended';
	else state = 'going';
	return {
		session: sessionFromReads(root, id, entries, all),
		lines: all.slice(cursor?.given ?? 0),
		cursor: { start, given: all.length },
		state
	};
}
