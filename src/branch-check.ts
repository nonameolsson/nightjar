// The one place that runs the repo's check on a Feature's branch: after a piece of work and in its fix rounds, again after `setup` ran again, as a Flake re-run, on a Conflict fix's clean merge, and on a guarded file put back. Each one leaves a `check` entry in the Feature's Logbook: what it was, how it ended and how long it took, or why it was skipped. A build makes one of these, and so does each pass over an open draft, so what it remembers of the last green check goes with them (docs/adr/0070). The Base run, the Proof run and the Verifier's specs run on another commit or command, and `nightjar init` on no branch, so none of them goes through it.
import type { Deps, Setup } from './build.js';
import type { CheckResult } from './check.js';
import { envOf } from './coding-agent.js';
import type { Decision, Note } from './logbook.js';
import type { GreenCheck } from './prompt.js';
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
	// Runs the check, whatever is known of the files.
	run(work: CheckedWork): Promise<CheckResult>;
	// Whether the check on `work`, which the run calls `name`, is skipped, as a green one, because it could tell nothing new; a skip is said in the terminal and the Logbook. Asked before `quickCheck`, which a skip leaves out too.
	skips(work: CheckedWork, name: string): Promise<boolean>;
	// The last check, when it was green and on the very files the head commit holds, for the Review to cite; null when none is known. One that passed on Base failures is none, as it was red.
	greenAtHead(): Promise<GreenCheck | null>;
	// `setup` ran in the worktree, so the next check runs.
	setupRan(): void;
}

// The last green check, and what it was green on.
interface Green {
	// the worktree's files as the check started
	readonly files: string;
	// the commit the branch stood at, which moves on with Nightjar's own commit of those files
	readonly commit: string;
	readonly command: string;
	readonly forTicket: boolean;
}

const UNCHANGED = 'no file changed since it last passed';

const endOf = (check: CheckResult): CheckEntry['end'] =>
	check.ok ? 'green' : check.broken === true ? 'broken' : 'red';

export function branchCheck(
	deps: Pick<Deps, 'runCheck' | 'now' | 'say'>,
	setup: Pick<Setup, 'check' | 'env' | 'portEnv' | 'signal'>,
	tree: Pick<Worktree, 'at' | 'head' | 'fingerprint' | 'committedOn' | 'changed'>,
	note: Note
): BranchCheck {
	let green: Green | null = null;
	const place = ({ ticket, session }: CheckedWork) => ({
		...(ticket === null ? {} : { ticket }),
		...(session === undefined ? {} : { session })
	});
	const stopped = () => setup.signal?.aborted === true;
	// The head commit, when the files are still those `on` was green on; null once they differ, or a commit but Nightjar's own of them was made.
	const stillAt = async (on: Green): Promise<string | null> => {
		if ((await tree.fingerprint()) !== on.files) return null;
		const head = await tree.head();
		// a repo's check may read commit messages, so any commit but Nightjar's own of the checked files means a new check
		return head === on.commit || (await tree.committedOn(on.files)) === on.commit ? head : null;
	};
	return {
		async run(work) {
			const { run, forTicket } = work;
			// the last result is the one that counts, so an earlier green ends here
			green = null;
			// read before the check, which may write files itself
			const command = setup.check;
			const on = { files: await tree.fingerprint(), commit: await tree.head(), command, forTicket };
			const began = deps.now().getTime();
			const env = checkEnv(envOf(setup), forTicket);
			const check = await deps.runCheck(command, tree.at.folder, env);
			// what a person's stop cut short says nothing of the work, nor of how long its check takes
			if (stopped()) return check;
			if (check.ok) green = on;
			note({
				kind: 'check',
				run,
				end: endOf(check),
				durationMs: deps.now().getTime() - began,
				...place(work)
			});
			return check;
		},
		async skips(work, name) {
			if (green === null || stopped()) return false;
			if (green.command !== setup.check || green.forTicket !== work.forTicket) return false;
			const head = await stillAt(green);
			if (head === null) return false;
			green = { ...green, commit: head };
			deps.say(`${name}: the check is skipped, as ${UNCHANGED}`);
			note({ kind: 'check', run: work.run, end: 'green', skipped: UNCHANGED, ...place(work) });
			return true;
		},
		async greenAtHead() {
			if (green === null) return null;
			const { command, forTicket } = green;
			const commit = await stillAt(green);
			// files not committed yet are not the commit the Review reads
			if (commit === null || (await tree.changed()).length > 0) return null;
			return { command, commit, forTicket };
		},
		setupRan() {
			green = null;
		}
	};
}
