// The worktree's in-memory adapter, which the build loop's specs run over in place of real git: a branch is a list of commits, and what a Session leaves is files written to it.
import {
	CONFLICTS_TRAILER,
	FEEDBACK_ASKED_TRAILER,
	FEEDBACK_TRAILER,
	PULL_FIX_TRAILER,
	SETUP_INPUTS,
	BASE_WORKTREE,
	TRAILER_PREFIX,
	attemptBranch,
	baseMergeCommitMessage,
	catchUpCommitMessage,
	conflictFixCommitMessage,
	feedbackCommitMessage,
	feedbackIds,
	folderFor,
	pagesOn,
	pushAttemptBranch,
	pullFixCommitMessage,
	reviewCommitMessage,
	secretAttemptBranch,
	stepCommitMessage,
	ticketAssumptionsOf,
	ticketCommitMessage,
	ticketTestsOf,
	trailersOf,
	undoCommitMessage,
	type BaseMerge,
	type CatchUpResult,
	type FeatureBranch,
	type MergeOutcome,
	type OpenBaseWorktree,
	type OpenWorktree,
	type PushOutcome,
	type SetupStatus,
	type StepCommit,
	type TakeOf,
	type TestShown,
	type TicketTest,
	type BranchChanges,
	type Worktree
} from '../worktree.js';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { z } from 'zod';
import { PULL_LOGS, pullLogPath } from '../check.js';
import type { MergedPull } from '../code-host.js';
import type { Page } from '../prompt.js';

// a snapshot's dirty files, as `snapshot` wrote them: each path with its text
const Dirty = z.array(z.tuple([z.string(), z.string()]));

interface Commit {
	readonly message: string;
	readonly files: ReadonlyMap<string, string>;
	// what its trailer names, if it has one
	readonly ticket?: string;
	readonly step?: string;
	// for a merge commit, how many commits of the base it holds
	readonly mergedBase?: number;
	// the files it deletes, as an undo of a file the base lacks does; the model deletes no other file
	readonly deletes?: ReadonlySet<string>;
}

// A text's content id: the model has no blobs, so it is a hash of the text.
const idOf = (text: string) => createHash('sha1').update(text).digest('hex');

// A merge begun and not yet committed: the base commits it takes in, up to this many.
interface PendingMerge {
	readonly upTo: number;
}

// A catch-up result a spec forces: see `MemoryWorktrees.forceCatchUp`.
export type ForcedCatchUp = 'conflicts' | 'none' | 'pending';

interface Folder {
	commits: Commit[];
	// what is written and not yet committed
	dirty: Map<string, string>;
	// what a Nightjar pass wrote in a folder no commit holds, such as a Pull check's whole log
	saved: Map<string, string>;
	// 'lost': set up once, and a folder the setup left has gone since; 'stale': a lock file, .nvmrc or mise.toml changed since
	setUp: 'none' | 'done' | 'lost' | 'stale';
	// the base's commits when the branch was made, which the branch holds from the start
	forkedAt: number | null;
	merge: PendingMerge | null;
	// the merge commits on the base of the merged pull requests the branch took in
	caughtUp: Set<string>;
	// what the catch-up returns whatever the base holds, while a spec forces one; null leaves it to the model
	catchUp: ForcedCatchUp | null;
	// the note of a Session the usage limit cut off, while the worktree keeps one
	cut: string | null;
}

// One commit of a base branch: the files it writes.
type BaseCommit = ReadonlyMap<string, string>;

export interface MemoryWorktrees {
	readonly open: OpenWorktree;
	// The base worktree, whose setup is kept as a Feature worktree's is; the commit it is at is the Base run's to name.
	readonly openBase: OpenBaseWorktree;
	// A Session writing a file in the worktree at `folder`.
	loseSetup(folder: string): void;
	// A lock file, .nvmrc or mise.toml changed in the worktree since its setup ran, as a merge of the base can bring.
	moveSetupInputs(folder: string): void;
	write(folder: string, file: string, text?: string): void;
	// Whether the file is in the worktree now, committed or not.
	has(folder: string, file: string): boolean;
	// The files written and not committed, which a clean worktree has none of.
	left(folder: string): string[];
	// A file Nightjar saved in a folder no commit holds, such as a Pull check's whole log; undefined when it saved none there.
	saved(folder: string, file: string): string | undefined;
	// The branch's commit messages, newest first.
	messages(folder: string): string[];
	// The first line of each, newest first.
	subjects(folder: string): string[];
	// The side branches failed attempts were kept on, with the files each kept.
	readonly sides: ReadonlyMap<string, string[]>;
	// The commit messages of a side branch `keep` made, such as a Take's, newest first; null when there is no such branch.
	keptMessages(side: string): string[] | null;
	// A person's own commit on the branch, of one file, with no trailer.
	commitAsPerson(folder: string, message: string, file: string): void;
	// A commit of one file on a base branch, which a Feature's branch holds only once merged in; a branch is made on its first.
	moveBase(baseBranch: string, file: string, text: string): void;
	// Makes the catch-up of a merged pull request in the worktree at `folder` return, with the branch as it was: `conflicts` (what the branch did since clashes with the base), `none` (nothing outstanding: the branch was rebuilt from the base or already holds the merge commit) or `pending` (`none`, with the merged work still not taken in: the branch holds the merged head and not its merge commit); `null` leaves it to the model. A clashing Base merge is made with `moveBase` on a file the branch wrote.
	forceCatchUp(folder: string, got: ForcedCatchUp | null): void;
}

// The messages of the commits the Code host holds on a branch, oldest first, or null for one it lacks.
export type RemoteBranch = (branch: string) => readonly string[] | null;

// With no `remote`, the model has one copy of each branch, which is the remote's too.
export function memoryWorktrees(remote?: RemoteBranch): MemoryWorktrees {
	const folders = new Map<string, Folder>();
	const sides = new Map<string, string[]>();
	// the side branches `keep` made, by name: the commits each holds
	const kept = new Map<string, Commit[]>();
	const bases = new Map<string, BaseCommit[]>();
	const baseOf = (name: string): BaseCommit[] => {
		let got = bases.get(name);
		if (got === undefined) {
			got = [];
			bases.set(name, got);
		}
		return got;
	};
	const state = (folder: string): Folder => {
		let got = folders.get(folder);
		if (got === undefined) {
			got = {
				commits: [],
				dirty: new Map(),
				saved: new Map(),
				setUp: 'none',
				forkedAt: null,
				merge: null,
				caughtUp: new Set(),
				catchUp: null,
				cut: null
			};
			folders.set(folder, got);
		}
		return got;
	};

	const open: OpenWorktree = (_root, worktrees, branch, baseBranch) => {
		const at: FeatureBranch = {
			branch,
			folder: folderFor(worktrees, branch),
			base: `origin/${baseBranch}`
		};
		const folder = state(at.folder);
		// a worktree a stopped run left dirty, or in a merge, is cleaned, as the real one is; one that keeps a cut Session is left as it stands
		if (folder.cut === null) {
			folder.dirty.clear();
			folder.merge = null;
		}
		const base = baseOf(baseBranch);
		folder.forkedAt ??= base.length;
		return Promise.resolve(new MemoryWorktree(at, folder, sides, kept, remote, base));
	};

	// A file of the worktree at `folder` as it stands, committed or not; undefined when it has none.
	const fileOf = (folder: string, file: string): string | undefined => {
		const got = state(folder);
		return (
			got.dirty.get(file) ??
			got.saved.get(file) ??
			[...got.commits]
				.reverse()
				.find((c) => c.files.has(file))
				?.files.get(file)
		);
	};

	const openBase: OpenBaseWorktree = (_root, worktrees) => {
		const at = { folder: join(worktrees, BASE_WORKTREE) };
		const folder = state(at.folder);
		folder.dirty.clear();
		return Promise.resolve({
			at,
			setupStatus: () => Promise.resolve(folder.setUp === 'none' ? 'fresh' : folder.setUp),
			markSetUp: () => {
				folder.setUp = 'done';
				return Promise.resolve();
			},
			// what is copied in is written and not committed, as `left` shows
			copyIn: (from, files) => {
				const copied: string[] = [];
				for (const file of files) {
					const text = fileOf(from, file);
					if (text === undefined) continue;
					folder.dirty.set(file, text);
					copied.push(file);
				}
				return Promise.resolve(copied);
			},
			putBack: () => {
				folder.dirty.clear();
				return Promise.resolve();
			}
		});
	};

	return {
		open,
		openBase,
		// a folder the setup left, such as node_modules, is gone from the worktree
		loseSetup: (folder) => {
			const got = state(folder);
			if (got.setUp === 'done') got.setUp = 'lost';
		},
		moveSetupInputs: (folder) => {
			const got = state(folder);
			if (got.setUp === 'done') got.setUp = 'stale';
		},
		write: (folder, file, text = 'work\n') => {
			state(folder).dirty.set(file, text);
		},
		has: (folder, file) => {
			const got = state(folder);
			return got.dirty.has(file) || got.commits.some((c) => c.files.has(file));
		},
		left: (folder) => [...state(folder).dirty.keys()],
		saved: (folder, file) => state(folder).saved.get(file),
		messages: (folder) => [...state(folder).commits].reverse().map((c) => c.message),
		subjects: (folder) =>
			[...state(folder).commits].reverse().map((c) => c.message.split('\n')[0] ?? ''),
		sides,
		keptMessages: (side) => {
			const commits = kept.get(side);
			return commits === undefined ? null : [...commits].reverse().map((c) => c.message);
		},
		commitAsPerson: (folder, message, file) => {
			state(folder).commits.push({ message, files: new Map([[file, 'by hand\n']]) });
		},
		moveBase: (baseBranch, file, text) => {
			baseOf(baseBranch).push(new Map([[file, text]]));
		},
		forceCatchUp: (folder, got) => {
			state(folder).catchUp = got;
		}
	};
}

class MemoryWorktree implements Worktree {
	// how many commits the base branch had when the worktree opened
	private readonly seen: number;

	constructor(
		readonly at: FeatureBranch,
		private readonly folder: Folder,
		private readonly sides: Map<string, string[]>,
		private readonly kept: Map<string, Commit[]>,
		private readonly remote: RemoteBranch | undefined,
		// the commits of the base branch, which the worktree sees as of when it opened
		private readonly base: readonly BaseCommit[]
	) {
		this.seen = base.length;
	}

	setupStatus = (): Promise<SetupStatus> =>
		Promise.resolve(this.folder.setUp === 'none' ? 'fresh' : this.folder.setUp);

	markSetUp = () => {
		this.folder.setUp = 'done';
		return Promise.resolve();
	};

	cutNote = () => Promise.resolve(this.folder.cut);

	writeCutNote = (text: string | null) => {
		this.folder.cut = text;
		return Promise.resolve();
	};

	// the number of commits, which `reset` goes back to
	head = () => Promise.resolve(String(this.folder.commits.length));

	ahead = () => Promise.resolve(this.folder.commits.length);

	built = () =>
		Promise.resolve(
			new Set(this.folder.commits.flatMap((c) => (c.ticket === undefined ? [] : [c.ticket])))
		);

	// Kept apart from the files a commit takes, as the real folder's .gitignore keeps them out.
	savePullLogs(logs: readonly (string | undefined)[]) {
		for (const path of [...this.folder.saved.keys()]) {
			if (path.startsWith(`${PULL_LOGS}/`)) this.folder.saved.delete(path);
		}
		return Promise.resolve(
			logs.map((log, i) => {
				if (log === undefined) return undefined;
				const path = pullLogPath(i + 1);
				this.folder.saved.set(path, log);
				return path;
			})
		);
	}

	read(path: string) {
		const dirty = this.folder.dirty.get(path) ?? this.folder.saved.get(path);
		if (dirty !== undefined) return Promise.resolve(dirty);
		const commit = [...this.folder.commits]
			.reverse()
			.find((c) => c.files.has(path) || c.deletes?.has(path) === true);
		return Promise.resolve(commit?.files.get(path) ?? null);
	}

	stepsDone = () =>
		Promise.resolve(
			new Set(this.folder.commits.flatMap((c) => (c.step === undefined ? [] : [c.step])))
		);

	// Only the folder's name: the Steps' notes are not part of the model.
	notes = () => Promise.resolve(`${this.at.folder}/.factory/notes`);

	diff(limit: number) {
		return this.diffOf(this.folder.commits, limit);
	}

	diffSince(before: string, limit: number) {
		return this.diffOf(this.folder.commits.slice(Number(before)), limit);
	}

	// Each file the commits write, as a diff that adds it.
	private diffOf(commits: readonly Commit[], limit: number) {
		const text = commits
			.flatMap((c) => [...c.files])
			.map(([file, body]) => `diff --git a/${file} b/${file}\n+++ b/${file}\n+${body}`)
			.join('\n');
		return Promise.resolve(
			text.length > limit
				? { text: text.slice(0, limit), truncated: true }
				: { text, truncated: false }
		);
	}

	// `empty` makes a commit with no change in it, as `git commit --allow-empty` does
	private commit(commit: Omit<Commit, 'files'>, empty = false): boolean {
		if (this.folder.dirty.size === 0 && !empty) return false;
		this.folder.commits.push({ ...commit, files: this.folder.dirty });
		this.folder.dirty = new Map();
		return true;
	}

	assumptions = () =>
		Promise.resolve(ticketAssumptionsOf(this.folder.commits.map((c) => c.message)));

	testsShown = () => Promise.resolve(ticketTestsOf(this.folder.commits.map((c) => c.message)));

	commitTicket(
		id: string,
		title: string,
		summary: string,
		session: string,
		take?: TakeOf,
		assumptions: readonly string[] = [],
		pages?: readonly Page[],
		shown: readonly TestShown[] = [],
		empty = false
	) {
		const message = ticketCommitMessage(
			id,
			title,
			summary,
			session,
			take,
			assumptions,
			pages,
			shown
		);
		return Promise.resolve(this.commit({ message, ticket: id }, empty));
	}

	pages = () => Promise.resolve(pagesOn(this.folder.commits));

	keep(side: string) {
		this.kept.set(side, [...this.folder.commits]);
		return Promise.resolve();
	}

	adopt(side: string) {
		const commits = this.kept.get(side);
		if (commits === undefined) return Promise.reject(new Error(`no side branch ${side}`));
		this.folder.commits = [...commits];
		this.folder.dirty.clear();
		this.folder.merge = null;
		this.kept.delete(side);
		return Promise.resolve();
	}

	// each file a commit since `before` writes counts its lines, as a new file's lines are all added
	linesSince(before: string) {
		const files = this.folder.commits.slice(Number(before)).flatMap((c) => [...c.files.values()]);
		return Promise.resolve(
			files.reduce((n, text) => n + text.split('\n').filter((l) => l !== '').length, 0)
		);
	}

	commitStep(o: StepCommit) {
		return Promise.resolve(
			this.commit({ message: stepCommitMessage(o), step: o.key }, o.empty === true)
		);
	}

	private reset(before: string) {
		this.folder.commits.length = Number(before);
		this.folder.dirty.clear();
		this.folder.merge = null;
	}

	snapshot = () => Promise.resolve(JSON.stringify([...this.folder.dirty]));

	restore(mark: string) {
		this.folder.dirty = new Map(Dirty.parse(JSON.parse(mark)));
		return Promise.resolve();
	}

	// Every file as `commits`, and then what is written and not committed in `dirty`, leave it, in one text.
	private filesAt(commits: readonly Commit[], dirty: ReadonlyMap<string, string>): string {
		const now = this.onBase();
		for (const c of commits) {
			for (const [file, text] of c.files) now.set(file, text);
			for (const file of c.deletes ?? []) now.delete(file);
		}
		for (const [file, text] of dirty) now.set(file, text);
		return JSON.stringify([...now].sort(([a], [b]) => (a < b ? -1 : 1)));
	}

	fingerprint = () => Promise.resolve(this.filesAt(this.folder.commits, this.folder.dirty));

	committedOn(files: string) {
		const { commits } = this.folder;
		const head = commits.at(-1);
		const before = commits.slice(0, -1);
		const own =
			head !== undefined &&
			head.mergedBase === undefined &&
			[...trailersOf(head.message).keys()].some((key) => key.startsWith(TRAILER_PREFIX)) &&
			this.filesAt(commits, new Map()) === files &&
			this.filesAt(before, new Map()) !== files;
		return Promise.resolve(own ? String(before.length) : null);
	}

	revert(before: string) {
		this.reset(before);
		return Promise.resolve();
	}

	// How many commits the branch here shares with the remote's from the start, by message, and the remote's; null for a branch the remote lacks.
	private fetched(): { theirs: readonly string[]; same: number } | null {
		const theirs = this.remote?.(this.at.branch) ?? null;
		if (theirs === null) return null;
		const ours = this.folder.commits;
		let same = 0;
		while (same < ours.length && same < theirs.length && ours[same]?.message === theirs[same]) {
			same += 1;
		}
		return { theirs, same };
	}

	// The branch here as the remote's: the commits they share, then the remote's own, which carry no file of the model.
	private takeRemote(theirs: readonly string[], same: number) {
		this.folder.commits.length = same;
		this.folder.commits.push(
			...theirs.slice(same).map((message) => ({ message, files: new Map() }))
		);
		this.folder.dirty.clear();
	}

	toRemote = () => {
		if (this.remote === undefined) return Promise.resolve(true);
		const got = this.fetched();
		if (got === null || got.same < this.folder.commits.length) return Promise.resolve(false);
		this.takeRemote(got.theirs, got.same);
		return Promise.resolve(true);
	};

	pushOutcome = (): Promise<PushOutcome> => {
		const got = this.fetched();
		if (got === null) return Promise.resolve('fault');
		if (got.same === this.folder.commits.length) return Promise.resolve('pushed');
		return Promise.resolve(got.same === got.theirs.length ? 'fault' : 'diverged');
	};

	holdsUnpushedTicket = () => {
		if (this.remote === undefined) return Promise.resolve(false);
		const same = this.fetched()?.same ?? 0;
		return Promise.resolve(this.folder.commits.slice(same).some((c) => c.ticket !== undefined));
	};

	setAsidePush = () => {
		const got = this.fetched();
		if (got === null) return Promise.resolve(null);
		const side = pushAttemptBranch(this.at.branch);
		this.sides.set(
			side,
			this.folder.commits.slice(got.same).flatMap((c) => [...c.files.keys()])
		);
		this.takeRemote(got.theirs, got.same);
		return Promise.resolve(side);
	};

	// a copy of the branch's commits, files and all; the branch stays as it is
	setAsideSecret = () => {
		const side = secretAttemptBranch(this.at.branch);
		this.sides.set(
			side,
			this.folder.commits.flatMap((c) => [...c.files.keys()])
		);
		return Promise.resolve(side);
	};

	headTrailers = (): Promise<ReadonlyMap<string, string>> => {
		const head = this.folder.commits.at(-1);
		return Promise.resolve(head === undefined ? new Map() : trailersOf(head.message));
	};

	pullFixes = () =>
		Promise.resolve(
			this.folder.commits.filter((c) => trailersOf(c.message).has(PULL_FIX_TRAILER)).length
		);

	commitPullFix(round: number, summary: string, session: string) {
		return Promise.resolve(this.commit({ message: pullFixCommitMessage(round, summary, session) }));
	}

	answeredFeedback = () =>
		Promise.resolve(
			new Set(
				this.folder.commits.flatMap((c) =>
					feedbackIds(trailersOf(c.message).get(FEEDBACK_TRAILER) ?? '')
				)
			)
		);

	feedbackAsked = (): Promise<number> =>
		Promise.resolve(
			this.folder.commits.filter((c) => trailersOf(c.message).has(FEEDBACK_ASKED_TRAILER)).length
		);

	// each answered id to the short id `commitFeedback` gave its commit
	feedbackCommits = (): Promise<ReadonlyMap<string, string>> =>
		Promise.resolve(
			new Map(
				this.folder.commits.flatMap((c, at) =>
					feedbackIds(trailersOf(c.message).get(FEEDBACK_TRAILER) ?? '').map(
						(id) => [id, `c0ffee${String(at + 1)}`] as const
					)
				)
			)
		);

	// a short id made of the commit's place on the branch, as git's is made of its hash
	commitFeedback(
		answered: readonly string[],
		summary: string,
		session: string,
		asked?: string,
		empty = false
	) {
		const message = feedbackCommitMessage(answered, summary, session, asked);
		const made = this.commit({ message }, empty);
		return Promise.resolve(made ? `c0ffee${String(this.folder.commits.length)}` : null);
	}

	commitReview(round: number, summary: string, session: string, shown?: readonly TicketTest[]) {
		return Promise.resolve(
			this.commit({ message: reviewCommitMessage(round, summary, session, shown) })
		);
	}

	// How many commits of the base the branch holds: those it forked from, and those a merge commit took in.
	private holdsOfBase(): number {
		const merged = this.folder.commits.map((c) => c.mergedBase ?? 0);
		return Math.max(this.folder.forkedAt ?? 0, ...merged);
	}

	// A file both sides wrote differently is a conflict, and holds both sides between markers, as git leaves it; a file only the base wrote is taken in.
	mergeBase(): Promise<MergeOutcome> {
		this.folder.dirty.clear();
		const held = this.holdsOfBase();
		if (this.seen <= held) {
			this.folder.merge = null;
			return Promise.resolve({ kind: 'clean' });
		}
		this.folder.merge = { upTo: this.seen };
		const ours = new Map(this.folder.commits.flatMap((c) => [...c.files]));
		const conflicts: string[] = [];
		for (const commit of this.base.slice(held, this.seen)) {
			for (const [file, theirs] of commit) {
				const mine = ours.get(file);
				if (mine === undefined) {
					this.folder.dirty.set(file, theirs);
				} else if (mine !== theirs) {
					const markers = `<<<<<<< HEAD\n${mine}=======\n${theirs}>>>>>>> ${this.at.base}\n`;
					this.folder.dirty.set(file, markers);
					conflicts.push(file);
				}
			}
		}
		this.staleAfterTakingIn(held);
		return Promise.resolve(
			conflicts.length === 0 ? { kind: 'clean' } : { kind: 'conflicts', files: conflicts.sort() }
		);
	}

	// a lock file, .nvmrc or mise.toml the base commits since `held` wrote leaves the install behind it, as git's worktree finds by the file
	private staleAfterTakingIn(held: number): void {
		const inputs: readonly string[] = SETUP_INPUTS;
		const tookIn = this.base
			.slice(held, this.seen)
			.some((c) => [...c.keys()].some((f) => inputs.includes(f)));
		if (tookIn && this.folder.setUp === 'done') this.folder.setUp = 'stale';
	}

	// A Base merge: the base's commits the branch lacks as one commit, or undone on a conflict, the files and the merge state as they were; a branch with no commit of its own moves to the base with none.
	async baseMerge(): Promise<BaseMerge> {
		const held = this.holdsOfBase();
		if (this.seen <= held) return 'none';
		if (this.folder.commits.length === 0) {
			this.folder.forkedAt = this.seen;
			this.staleAfterTakingIn(held);
			return 'merged';
		}
		const dirty = new Map(this.folder.dirty);
		const merge = this.folder.merge;
		const setUp = this.folder.setUp;
		const got = await this.mergeBase();
		if (got.kind === 'conflicts') {
			this.folder.dirty = dirty;
			this.folder.merge = merge;
			this.folder.setUp = setUp;
			return 'conflicts';
		}
		const commit = `${this.at.base}@${String(this.seen)}`;
		const message = baseMergeCommitMessage(this.at.base, commit);
		this.folder.commits.push({ message, files: this.folder.dirty, mergedBase: this.seen });
		this.folder.dirty = new Map();
		this.folder.merge = null;
		return 'merged';
	}

	// The model has no hashes: a merged pull request is taken in once, as one merge commit that holds the base.
	catchUpMerged(merged: MergedPull): Promise<CatchUpResult> {
		// a result a spec forced: the branch is left as it was, and nothing is marked taken in
		const forced = this.folder.catchUp;
		if (forced !== null) {
			return Promise.resolve({
				end: forced === 'pending' ? 'none' : forced,
				pending: forced !== 'none'
			});
		}
		if (this.folder.caughtUp.has(merged.mergeCommit)) {
			return Promise.resolve({ end: 'none', pending: false });
		}
		this.folder.caughtUp.add(merged.mergeCommit);
		const message = catchUpCommitMessage(this.at.base, merged);
		this.folder.commits.push({ message, files: new Map(), mergedBase: this.seen });
		return Promise.resolve({ end: 'merged', pending: false });
	}

	commitConflictFix(round: number, summary: string, session: string) {
		const merge = this.folder.merge;
		if (merge === null) return Promise.resolve(false);
		const message = conflictFixCommitMessage(round, this.at.base, summary, session);
		this.folder.commits.push({ message, files: this.folder.dirty, mergedBase: merge.upTo });
		this.folder.dirty = new Map();
		this.folder.merge = null;
		return Promise.resolve(true);
	}

	conflictFixes = () =>
		Promise.resolve(
			this.folder.commits.filter((c) => trailersOf(c.message).has(CONFLICTS_TRAILER)).length
		);

	// Each base commit the branch lacks, by its place on the base and the files it writes: the model's base commits have no message.
	baseCommits(limit: number) {
		const held = this.holdsOfBase();
		const text = this.base
			.slice(held, this.seen)
			.map((c, i) => `base commit ${String(held + i + 1)}: writes ${[...c.keys()].join(', ')}`)
			.join('\n');
		return Promise.resolve(
			text.length > limit
				? { text: text.slice(0, limit), truncated: true }
				: { text, truncated: false }
		);
	}

	behindBase = () => Promise.resolve(this.seen > this.holdsOfBase());

	// the model's base commits have no hash: one is named by the base and how many of its commits it is
	baseCommit = () =>
		Promise.resolve(`${this.at.base}@${String(this.folder.merge?.upTo ?? this.holdsOfBase())}`);

	changed = () => Promise.resolve([...this.folder.dirty.keys()].sort());

	branchFiles = () => {
		const { commits, dirty, merge } = this.folder;
		// of what a merge wrote, a file that stands as the base commits it took in have it is the base's change
		const written = (files: ReadonlyMap<string, string>, upTo: number | undefined) => {
			if (upTo === undefined) return [...files.keys()];
			const onBase = this.onBase(upTo);
			return [...files].filter(([file, text]) => onBase.get(file) !== text).map(([file]) => file);
		};
		const files = [
			...commits.flatMap((c) => written(c.files, c.mergedBase)),
			...written(dirty, merge?.upTo)
		];
		return Promise.resolve([...new Set(files)].sort());
	};

	filesSince = (before: string) =>
		Promise.resolve(
			[
				...new Set([
					...this.folder.commits.slice(Number(before)).flatMap((c) => [...c.files.keys()]),
					...this.folder.dirty.keys()
				])
			].sort()
		);

	// a file the branch's own commits write that a base commit it forked from or took in wrote too
	branchEdits = () => {
		const onBase = new Set(this.base.slice(0, this.holdsOfBase()).flatMap((c) => [...c.keys()]));
		const own = this.folder.commits.filter((c) => c.mergedBase === undefined);
		return Promise.resolve(
			[...new Set(own.flatMap((c) => [...c.files.keys()]))].filter((f) => onBase.has(f)).sort()
		);
	};

	// The base's text of each file at its first `upTo` commits, those the branch holds unless it is given.
	private onBase(upTo = this.holdsOfBase()): Map<string, string> {
		const onBase = new Map<string, string>();
		for (const c of this.base.slice(0, upTo)) for (const [file, text] of c) onBase.set(file, text);
		return onBase;
	}

	// The file as the first `commit` commits left it, over the base they hold, as a hash of its text.
	contentAt = (commit: string, file: string, side?: 'before') => {
		const upTo = commit === 'HEAD' ? this.folder.commits.length : Number(commit);
		const commits = this.folder.commits.slice(0, side === undefined ? upTo : upTo - 1);
		const held = Math.max(this.folder.forkedAt ?? 0, ...commits.map((c) => c.mergedBase ?? 0));
		let text = this.onBase(held).get(file);
		for (const c of commits) {
			if (c.deletes?.has(file) === true) text = undefined;
			text = c.files.get(file) ?? text;
		}
		return Promise.resolve(text === undefined ? null : idOf(text));
	};

	// Each file the branch's commits write, with a hash of its latest text as its content id, and each line of that text its base's text of the file lacks, numbered where it stands; a file a later commit put back as the base has it, or deleted where the base lacks it, is no change, and nor is one that stands as the base has it now.
	branchChanges = (): Promise<BranchChanges> => {
		const onBase = this.onBase();
		const latest = new Map<string, string>();
		for (const c of this.folder.commits) {
			for (const [file, text] of c.files) {
				if (onBase.get(file) !== text) latest.set(file, text);
				else latest.delete(file);
			}
			for (const file of c.deletes ?? []) latest.delete(file);
		}
		const baseNow = new Map(this.base.slice(0, this.seen).flatMap((c) => [...c]));
		const files = [...latest.keys()].filter((f) => baseNow.get(f) !== latest.get(f)).sort();
		return Promise.resolve({
			changed: files.map((file) => ({ file, content: idOf(latest.get(file) ?? '') })),
			added: files.flatMap((file) => {
				const before = new Set((onBase.get(file) ?? '').split('\n'));
				return (latest.get(file) ?? '')
					.split('\n')
					.map((text, i) => ({ file, line: i + 1, text }))
					.filter((l) => l.text !== '' && !before.has(l.text));
			})
		});
	};

	// One commit of each file back as the base has it, a file the base lacks deleted; a short id made of the commit's place on the branch, as `commitFeedback`'s is, or null when each already stood as its base.
	undoFiles(files: readonly string[]) {
		const onBase = this.onBase();
		const now = new Map<string, string>();
		for (const c of this.folder.commits) {
			for (const [file, text] of c.files) now.set(file, text);
			for (const file of c.deletes ?? []) now.delete(file);
		}
		const writes = new Map<string, string>();
		const deletes = new Set<string>();
		for (const file of files) {
			const base = onBase.get(file);
			if (base === undefined && now.has(file)) deletes.add(file);
			else if (base !== undefined && now.has(file) && now.get(file) !== base)
				writes.set(file, base);
		}
		if (writes.size === 0 && deletes.size === 0) return Promise.resolve(null);
		this.folder.commits.push({ message: undoCommitMessage(files), files: writes, deletes });
		return Promise.resolve(`c0ffee${String(this.folder.commits.length)}`);
	}

	discard(before: string, ticket: string) {
		const kept = [
			...this.folder.commits.slice(Number(before)).flatMap((c) => [...c.files.keys()]),
			...this.folder.dirty.keys()
		];
		this.reset(before);
		if (kept.length === 0) return Promise.resolve(null);
		const side = attemptBranch(this.at.branch, ticket);
		this.sides.set(side, kept);
		return Promise.resolve(side);
	}
}
