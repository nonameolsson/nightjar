// The one place that runs the repo's check on a Feature's branch: after a piece of work and in its fix rounds, again after `setup` ran again, as a Flake re-run, on a Conflict fix's clean merge, and on a guarded file put back. Each one it runs leaves a `check` entry in the Feature's Logbook: what it was, how it ended and how long it took. A build makes one of these, and so does each pass over an open draft. The Base run, the Proof run and the Verifier's specs run on another commit or command, and `nightjar init` on no branch, so none of them goes through it.
import type { Deps, Setup } from './build.js';
import type { CheckResult } from './check.js';
import { envOf } from './coding-agent.js';
import type { Decision, Note } from './logbook.js';
import { checkEnv } from './ticket-check.js';
import type { ItemId } from './tracker.js';
import type { Worktree } from './worktree.js';

type CheckEntry = Extract<Decision, { kind: 'check' }>;

// The work a check runs on, as it stands in the worktree.
export interface CheckedWork {
	readonly run: CheckEntry['run'];
	// null for work on the whole Feature
	readonly ticket: ItemId | null;
	// the Session that did the work; left out where none did, as for a guarded file put back
	readonly session?: string;
	// whether the check is told that it runs on a Ticket's work (src/ticket-check.ts)
	readonly forTicket: boolean;
}

export interface BranchCheck {
	run(work: CheckedWork): Promise<CheckResult>;
}

const endOf = (check: CheckResult): CheckEntry['end'] =>
	check.ok ? 'green' : check.broken === true ? 'broken' : 'red';

export function branchCheck(
	deps: Pick<Deps, 'runCheck' | 'now'>,
	setup: Pick<Setup, 'check' | 'env' | 'portEnv' | 'signal'>,
	tree: Pick<Worktree, 'at'>,
	note: Note
): BranchCheck {
	return {
		async run({ run, ticket, session, forTicket }) {
			const began = deps.now().getTime();
			const env = checkEnv(envOf(setup), forTicket);
			const check = await deps.runCheck(setup.check, tree.at.folder, env);
			// what a person's stop cut short says nothing of the work, nor of how long its check takes
			if (setup.signal?.aborted === true) return check;
			note({
				kind: 'check',
				run,
				end: endOf(check),
				durationMs: deps.now().getTime() - began,
				...(ticket === null ? {} : { ticket }),
				...(session === undefined ? {} : { session })
			});
			return check;
		}
	};
}
