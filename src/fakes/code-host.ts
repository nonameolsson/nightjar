// A Code host kept in memory, for the build loop's specs and for anyone testing against the seam.
import { failedCheckBody } from '../check-output.js';
import type {
	BotPull,
	ChangeRequest,
	CodeHost,
	CommitCheckState,
	ConflictState,
	DraftRequest,
	DraftsListing,
	EvidenceLink,
	Feedback,
	MergedNightjarPull,
	MergedPull,
	NightjarDraft,
	OpenPull,
	PostedReview,
	Pull,
	PullChecks,
	PullCommit,
	PullState,
	ChoiceQuestion,
	QuestionScope,
	PushProtection,
	ReleaseState,
	Review
} from '../code-host.js';
import { answerText, endsWithFooter, REPLY_ARTICLE, withFooter } from '../footer.js';
import { publishedByNightjar } from '../publish.js';
import { splitReferences } from '../references-block.js';
import {
	decisionText,
	pickedIn,
	pickedInDecision,
	placeIssues,
	questionsWith,
	readDecision,
	readQuestion,
	resolvedByLaterReview,
	reviewText,
	threadText,
	type AskedDecision
} from '../review-threads.js';
import { SecretRefused, type SecretSpot } from '../secret-refused.js';
import type { TicketReference } from '../tracker.js';
import { BRANCH_PREFIX } from '../worktree.js';
import type { DiffFile } from '../contract/code-host.js';
import { DiePoint } from './die.js';

// A Review the fake posted as a code review.
export interface FakeReview {
	readonly pull: number;
	// the Review it was given
	readonly review: Review;
	readonly url: string;
	// its top text
	readonly body: string;
}

// A comment in a Review thread, with the feedback id the fake reads it back by.
export interface FakeThreadComment {
	readonly id: string;
	readonly author: string;
	readonly body: string;
}

// A thread on a line of the diff: a Review thread, one issue of a posted Review, or one a person's line comment started; and the replies in it.
export interface FakeLineThread {
	readonly pull: number;
	// the url of the review that started it; none for a thread a person started
	readonly review?: string;
	readonly path: string;
	// null for a line the head commit lost
	readonly line: number | null;
	// the comment that started it, then each reply, oldest first
	readonly comments: FakeThreadComment[];
	// set once a later Review resolves it
	resolved: boolean;
}

// The login the fake is signed in as: Nightjar's own words are written as it.
const SIGNED_IN = 'ann';

// A pull request as `FakeCodeHost` holds it: the draft it was opened as, and what happened on it since.
export interface FakePull extends Pull, DraftRequest {
	// false once a person marks it ready for review, or Nightjar publishes it
	readonly draft: boolean;
	// false once it is closed or merged
	readonly open: boolean;
	readonly references: readonly TicketReference[];
	// the comments Nightjar left
	readonly comments: readonly string[];
	// the Pull checks on its head commit; none until a spec sets them
	readonly checks: PullChecks;
	// whether a person other than Nightjar reviewed or commented on it
	readonly personEngaged: boolean;
	// the login that opened it, which the fake's drafts list; a spec sets it through `openedBy`, and it is left out until then, as from a Code host module that does not say
	readonly author?: string;
	// when it opened
	readonly openedAt: string;
	// how many Pull checks its head commit has; none until the Code host registers some
	readonly checkCount: number;
	// what the host says of a conflict with the base; `no` until a spec says otherwise
	readonly conflict: ConflictState;
	// whether its head branch is on a fork of the repo; a spec sets it
	readonly fromFork?: boolean;
	// whether a person merged it; a spec sets it
	readonly merged?: boolean;
	// when it merged; a spec sets it through `merge`
	readonly mergedAt?: string;
	// when it merged by the fake's own clock, which dates a merge whose spec gave no `mergedAt`
	readonly closedAt?: string;
	// once merged, the commit its branch was at and the commit the merge made on the base, as a squash merge makes it
	readonly mergedAs?: MergedPull;
}

// The writes a run can be made to die at, by the method that makes each.
export type CodeHostWrite =
	| 'push'
	| 'createDraft'
	| 'editBody'
	| 'placeReferences'
	| 'comment'
	| 'postReview'
	| 'reply'
	| 'publish';

const NO_CHECKS: PullChecks = { pending: false, failed: [] };

// the fake's own clock for when a pull request opens: from 31 October 2026, a minute apart
const openedAfter = (opened: number) => new Date(Date.UTC(2026, 9, 31, 0, opened)).toISOString();

// A Code host held in memory, which meets the Code host contract: for a spec or a harness that needs one without a network.
export class FakeCodeHost implements CodeHost {
	// the write a run dies at, as one killed before the write lands
	readonly dies = new DiePoint<CodeHostWrite>();
	readonly pushes: { readonly folder: string; readonly branch: string }[] = [];
	pulls: FakePull[] = [];
	// what the fake calls the commit a push from `folder` puts on a branch; a harness that names its commits sets it
	commitAt = (folder: string, push: number): string => `${folder}@${String(push)}`;
	// the messages of the commits a push from `folder` leaves on a branch, oldest first; a harness that keeps commits sets it
	commitsAt = (_folder: string): readonly string[] => [];
	// what the host says of a conflict on each pull request it opens from now on
	conflictOnOpen: ConflictState = 'no';
	// the commit each branch points at
	private readonly heads = new Map<string, string>();
	// the commits each branch holds, each dated when a push first brought it
	private readonly branchCommits = new Map<string, readonly PullCommit[]>();

	private change(id: number, over: (p: FakePull) => Partial<FakePull>) {
		const known = this.pulls.some((p) => p.id === id);
		if (!known) throw new Error(`the fake Code host has no pull request ${String(id)}`);
		this.pulls = this.pulls.map((p) => (p.id === id ? { ...p, ...over(p) } : p));
	}

	// a push that fails as a network or auth fault would, with `why`; `lands` is one whose commits reached the branch first
	failPushes: { readonly why: string; readonly lands: boolean } | null = null;

	// a push the host refuses because it holds a secret at these places, as GitHub's push protection does; nothing lands
	refusePushesForSecret: readonly SecretSpot[] | null = null;

	// a new head commit has its Pull checks queued, as a real Code host starts them on a push
	push = (folder: string, branch: string): Promise<void> => {
		const dead = this.dies.reached('push');
		if (dead !== null) return dead;
		if (this.refusePushesForSecret !== null) {
			return Promise.reject(new SecretRefused('The fake Code host', this.refusePushesForSecret));
		}
		const fault = this.failPushes;
		if (fault !== null && !fault.lands) return Promise.reject(new Error(fault.why));
		// never forced: a branch holding a commit the push lacks rejects it, as git does
		const had = this.branchCommits.get(branch) ?? [];
		const pushing = this.commitsAt(folder);
		if (had.some((c, i) => pushing[i] !== c.message)) {
			return Promise.reject(
				new Error(`git push failed: ! [rejected] ${branch} -> ${branch} (fetch first)`)
			);
		}
		this.pushes.push({ folder, branch });
		const head = this.commitAt(folder, this.pushes.length);
		this.heads.set(branch, head);
		this.branchCommits.set(branch, this.dated(branch, this.commitsAt(folder), head));
		const queued = (p: FakePull): FakePull => ({
			...p,
			checks: { pending: true, failed: [] },
			checkCount: 1
		});
		this.pulls = this.pulls.map((p) => (p.open && p.head === branch ? queued(p) : p));
		return fault === null ? Promise.resolve() : Promise.reject(new Error(fault.why));
	};

	// the messages of the commits the branch holds, oldest first; null for a branch never pushed
	branchMessages = (branch: string): readonly string[] | null =>
		this.branchCommits.get(branch)?.map((c) => c.message) ?? null;

	openPull = (branch: string): Promise<Pull | null> => {
		const found = this.pulls.find((p) => p.open && p.head === branch);
		return Promise.resolve(found ? { id: found.id, url: found.url } : null);
	};

	createDraft = (request: DraftRequest): Promise<Pull> => {
		const dead = this.dies.reached('createDraft');
		if (dead !== null) return dead;
		const id = 100 + this.pulls.length;
		const url = `https://code.example/pull/${String(id)}`;
		this.pulls.push({
			...request,
			id,
			url,
			draft: true,
			open: true,
			references: [],
			comments: [],
			checks: NO_CHECKS,
			personEngaged: false,
			openedAt: openedAfter(this.pulls.length),
			checkCount: 0,
			conflict: this.conflictOnOpen
		});
		return Promise.resolve({ id, url });
	};

	editBody = (pull: Pull, body: string): Promise<void> => {
		const dead = this.dies.reached('editBody');
		if (dead !== null) return dead;
		// the fake keeps references apart from the body, so a references block in `body` is cut out
		const { text } = splitReferences(body, (line) => line !== '' && !line.startsWith('<'));
		this.change(pull.id, () => ({ body: text }));
		return Promise.resolve();
	};

	placeReferences = (pull: Pull, references: readonly TicketReference[]): Promise<void> => {
		const dead = this.dies.reached('placeReferences');
		if (dead !== null) return dead;
		this.change(pull.id, (p) => ({
			references: [
				...p.references,
				...references.filter((r) => !p.references.some((q) => q.id === r.id))
			]
		}));
		return Promise.resolve();
	};

	comment = (pull: Pull, body: string): Promise<void> => {
		const dead = this.dies.reached('comment');
		if (dead !== null) return dead;
		this.change(pull.id, (p) => ({ comments: [...p.comments, body] }));
		return Promise.resolve();
	};

	// the ids of the pull requests that carry the Nightjar mark; adding it twice is no fault
	readonly marked = new Set<number>();

	markPull = (pull: Pull): Promise<void> => {
		if (!this.pulls.some((p) => p.id === pull.id)) {
			return Promise.reject(new Error(`the fake Code host has no pull request ${String(pull.id)}`));
		}
		this.marked.add(pull.id);
		return Promise.resolve();
	};

	// the reviews asked for, in order, each as the pull request's id and the login asked
	readonly reviewRequests: { readonly pull: number; readonly reviewer: string }[] = [];
	// why the host refuses every review request from now on, as one to a pull request's author is refused; null takes them
	refuseReviews: string | null = null;

	// says the pull request was opened by `login`, as one Nightjar opened as its owner before a Nightjar App
	openedBy(pull: Pull, login: string): void {
		this.change(pull.id, () => ({ author: login }));
	}

	requestReview = (pull: Pull, reviewer: string): Promise<void> => {
		if (this.refuseReviews !== null) return Promise.reject(new Error(this.refuseReviews));
		if (!this.pulls.some((p) => p.id === pull.id)) {
			return Promise.reject(new Error(`the fake Code host has no pull request ${String(pull.id)}`));
		}
		this.reviewRequests.push({ pull: pull.id, reviewer });
		return Promise.resolve();
	};

	// how many times each pull request's conflict state was asked
	readonly conflictReads = new Map<number, number>();

	conflicts = (pull: Pull): Promise<ConflictState> => {
		this.conflictReads.set(pull.id, (this.conflictReads.get(pull.id) ?? 0) + 1);
		const found = this.pulls.find((p) => p.id === pull.id);
		return Promise.resolve(found?.conflict ?? 'unknown');
	};

	// how many times each pull request's state was asked
	readonly stateReads = new Map<number, number>();

	pullState = (pull: Pull): Promise<PullState> => {
		this.stateReads.set(pull.id, (this.stateReads.get(pull.id) ?? 0) + 1);
		const found = this.pulls.find((p) => p.id === pull.id);
		if (found === undefined) {
			return Promise.reject(new Error(`the fake Code host has no pull request ${String(pull.id)}`));
		}
		return Promise.resolve({
			merged: found.merged === true,
			...(found.mergedAt === undefined ? {} : { mergedAt: found.mergedAt }),
			title: found.title,
			commits: this.branchCommits.get(found.head) ?? []
		});
	};

	// where each merged pull request's change stands against the release branches, by pull request id; a spec sets it, and a pull request it never set has no release branch to be on
	private readonly releases = new Map<number, ReleaseState>();
	// how many times each pull request's release state was asked
	readonly releaseReads = new Map<number, number>();

	releaseState = (pull: Pull): Promise<ReleaseState> => {
		this.releaseReads.set(pull.id, (this.releaseReads.get(pull.id) ?? 0) + 1);
		return Promise.resolve(this.releases.get(pull.id) ?? 'no release branch');
	};

	// what the host says of the pull request's change against the newest release/ branch
	setRelease(pull: Pull, state: ReleaseState): void {
		this.releases.set(pull.id, state);
	}

	// what the Code host's own checks say of each commit, by commit; a commit a spec never set has none
	private readonly commitStates = new Map<string, CommitCheckState>();
	// every commit whose checks were asked, in the order asked
	readonly commitCheckReads: string[] = [];

	commitChecks = (commit: string): Promise<CommitCheckState> => {
		this.commitCheckReads.push(commit);
		return Promise.resolve(this.commitStates.get(commit) ?? 'none');
	};

	// what the host's own checks say of the commit, which a person's or a pull request's makes no difference to
	setCommitChecks(commit: string, state: CommitCheckState): void {
		this.commitStates.set(commit, state);
	}

	private protection: PushProtection = 'unknown';

	// what the repo's settings say of push protection; unknown until a spec sets it
	pushProtection = (): Promise<PushProtection> => Promise.resolve(this.protection);

	setPushProtection(state: PushProtection): void {
		this.protection = state;
	}

	// none until a spec sets it, so the fake shows the Evidence as a Code host written before it does
	attachEvidence?: (
		folder: string,
		branch: string,
		files: readonly string[]
	) => Promise<EvidenceLink[]>;

	// in the order they were opened, which is the order of their ids
	nightjarDrafts = (listing: DraftsListing = {}): Promise<NightjarDraft[]> => {
		const mine = (p: FakePull) =>
			p.open && p.head.startsWith(BRANCH_PREFIX) && (p.draft || publishedByNightjar(p.body));
		const listed = this.pulls.filter(mine).map((p): NightjarDraft => ({
			pull: { id: p.id, url: p.url },
			branch: p.head,
			headCommit: this.heads.get(p.head) ?? '',
			body: p.body,
			checks: p.checks,
			personEngaged: p.personEngaged,
			...(p.author === undefined ? {} : { author: p.author }),
			openedAt: p.openedAt,
			checkCount: p.checkCount,
			conflicts: p.conflict,
			...(listing.commits === true ? { commits: this.branchCommits.get(p.head) ?? [] } : {})
		}));
		return Promise.resolve(listed);
	};

	// Nightjar takes its own draft out of draft
	publish = (pull: Pull): Promise<void> => {
		const dead = this.dies.reached('publish');
		if (dead !== null) return dead;
		this.change(pull.id, () => ({ draft: false }));
		return Promise.resolve();
	};

	// in the order they were opened, which is the order of their ids
	openPulls = (prefix: string): Promise<OpenPull[]> => {
		const open = this.pulls.filter((p) => p.open && p.head.startsWith(prefix));
		const listed = open.map((p): OpenPull => {
			const headCommit = this.heads.get(p.head);
			return {
				pull: { id: p.id, url: p.url },
				branch: p.head,
				title: p.title,
				body: p.body,
				...(headCommit === undefined ? {} : { headCommit }),
				commits: this.branchCommits.get(p.head) ?? [],
				changesRequested: this.asked.get(p.id) ?? []
			};
		});
		return Promise.resolve(listed);
	};

	// in the order they were opened, which is the order of their ids; one from a fork is left out
	botPulls = (prefixes: readonly string[]): Promise<BotPull[]> => {
		const under = (p: FakePull) =>
			p.open && p.fromFork !== true && prefixes.some((prefix) => p.head.startsWith(prefix));
		const listed = this.pulls.filter(under).map((p): BotPull => ({
			pull: { id: p.id, url: p.url },
			title: p.title,
			branch: p.head,
			headCommit: this.heads.get(p.head) ?? '',
			checks: p.checks,
			behind: this.behindHeads.has(this.heads.get(p.head) ?? '')
		}));
		return Promise.resolve(listed);
	};

	// The branch's commits after a push that leaves it at `head`: those it had keep their ids and dates, while they come first in the same order; the rest are dated now. The last one is `head`.
	private dated(branch: string, messages: readonly string[], head: string): PullCommit[] {
		const had = this.branchCommits.get(branch) ?? [];
		const out: PullCommit[] = [];
		let same = true;
		for (const [i, message] of messages.entries()) {
			const before = had[i];
			same = same && before?.message === message;
			const back = messages.length - 1 - i;
			const id = back === 0 ? head : `${head}~${String(back)}`;
			const kept = same && before !== undefined ? before : { id, message, at: this.tick() };
			out.push(back === 0 ? { ...kept, id } : kept);
		}
		return out;
	}

	// the fake's clock: one minute on for each thing that happens, from 31 October 2026
	private tick(): string {
		this.lastId += 1;
		return new Date(Date.UTC(2026, 9, 31, 0, this.lastId)).toISOString();
	}

	// What the Code host's own runs and a person do to a pull request, which a spec plays.

	// the Pull checks on the pull request's head commit; `ran` false is a head commit the Code host has registered none on
	setChecks(pull: Pull, checks: PullChecks, ran = true): void {
		this.change(pull.id, () => ({
			checks,
			checkCount: ran ? Math.max(1, checks.failed.length) : 0
		}));
	}

	// a person pushes a commit of their own to the pull request's branch
	pushedByPerson(pull: Pull, message = 'Fix a typo'): void {
		const found = this.pulls.find((p) => p.id === pull.id);
		if (found === undefined)
			throw new Error(`the fake Code host has no pull request ${String(pull.id)}`);
		this.branchMovedByPerson(found.head, message);
	}

	// a person pushes a commit of their own to a branch, which may have no pull request yet
	branchMovedByPerson(branch: string, message = 'Fix a typo'): void {
		const had = this.branchCommits.get(branch) ?? [];
		const at = this.tick();
		const id = `person@${at}`;
		this.heads.set(branch, id);
		this.branchCommits.set(branch, [...had, { id, message, at }]);
	}

	// what the host says of a conflict between the pull request and its base
	setConflict(pull: Pull, conflict: ConflictState): void {
		this.change(pull.id, () => ({ conflict }));
	}

	// a person other than Nightjar reviews or comments
	engage(pull: Pull): void {
		this.change(pull.id, () => ({ personEngaged: true }));
	}

	markReady(pull: Pull): void {
		this.change(pull.id, () => ({ draft: false }));
	}

	close(pull: Pull): void {
		this.change(pull.id, () => ({ open: false }));
	}

	// a person merges it, which closes it, at `at` when a spec says when
	merge(pull: Pull, at?: string): void {
		// a clock of its own, so a merge moves no feedback id
		this.merges += 1;
		const closedAt = new Date(Date.UTC(2026, 9, 31, 12, this.merges)).toISOString();
		this.change(pull.id, (p) => ({
			open: false,
			merged: true,
			...(at === undefined ? {} : { mergedAt: at }),
			closedAt,
			mergedAs: {
				head: this.heads.get(p.head) ?? '',
				mergeCommit: `merge-of-${String(p.id)}`,
				url: p.url,
				mergedAt: at ?? closedAt
			}
		}));
	}

	mergedPulls = (branch: string): Promise<MergedPull[]> =>
		Promise.resolve(
			this.pulls
				.filter((p) => p.head === branch && p.mergedAs !== undefined)
				.reverse()
				.flatMap((p) => (p.mergedAs === undefined ? [] : [p.mergedAs]))
		);

	private merges = 0;

	// the `since` of each read of the merged pull requests, in the order asked
	readonly mergedReads: string[] = [];

	// newest merge first; one from a fork, or on a branch outside `factory/`, is left out
	mergedNightjarPulls = (since: string): Promise<MergedNightjarPull[]> => {
		this.mergedReads.push(since);
		const listed = this.pulls.flatMap((p): MergedNightjarPull[] => {
			const at = p.mergedAt ?? p.closedAt;
			if (p.merged !== true || at === undefined || Date.parse(at) < Date.parse(since)) return [];
			if (p.fromFork === true || !p.head.startsWith(BRANCH_PREFIX)) return [];
			return [{ pull: { id: p.id, url: p.url }, branch: p.head, body: p.body, mergedAt: at }];
		});
		return Promise.resolve(listed.sort((a, b) => Date.parse(b.mergedAt) - Date.parse(a.mergedAt)));
	};

	// its head branch moves to a fork, as a pull request opened from a fork has it
	fork(pull: Pull): void {
		this.change(pull.id, () => ({ fromFork: true }));
	}

	// the head commits the base branch has moved past; a push to the branch, as a bot's rebase, moves it to a commit that is not
	private readonly behindHeads = new Set<string>();

	// the base branch gains a commit the pull request's head lacks
	fallBehind(pull: Pull): void {
		const p = this.pulls.find((q) => q.id === pull.id);
		if (p === undefined)
			throw new Error(`the fake Code host has no pull request ${String(pull.id)}`);
		this.behindHeads.add(this.heads.get(p.head) ?? '');
	}

	// the feedback of each pull request, by its id, as people and checks gave it
	private readonly given = new Map<number, Feedback[]>();
	// the replies in the thread of each line comment, by pull request and feedback id
	readonly threads: { readonly pull: number; readonly id: string; readonly body: string }[] = [];
	private lastId = 0;
	// the reviews that requested changes, by pull request
	private readonly asked = new Map<number, ChangeRequest[]>();

	// Puts feedback on a pull request, with the next id of its kind; a comment in the conversation shows there too, a line comment starts a thread, and a review with `changes` requests changes.
	give = (pull: Pull, feedback: Omit<Feedback, 'id' | 'at'>, changes = false): string => {
		const id = this.record(pull, feedback, changes);
		if (feedback.kind === 'comment' && feedback.path !== undefined) {
			this.lineThreads.push({
				pull: pull.id,
				path: feedback.path,
				line: feedback.line ?? null,
				comments: [{ id, author: feedback.author, body: feedback.body }],
				resolved: false
			});
		}
		return id;
	};

	private record(pull: Pull, feedback: Omit<Feedback, 'id' | 'at'>, changes = false): string {
		const at = this.tick();
		const id = `${feedback.kind}:${String(this.lastId)}`;
		this.given.set(pull.id, [...(this.given.get(pull.id) ?? []), { ...feedback, id, at }]);
		if (feedback.kind === 'comment' && feedback.path === undefined) {
			this.change(pull.id, (p) => ({ comments: [...p.comments, feedback.body] }));
		}
		if (feedback.kind === 'review' && changes) {
			const { author, trusted } = feedback;
			this.asked.set(pull.id, [...(this.asked.get(pull.id) ?? []), { id, author, at, trusted }]);
		}
		return id;
	}

	// A review by `author` that requests changes; gives its id.
	requestChanges = (
		pull: Pull,
		review: { author: string; trusted: boolean; body?: string }
	): string => {
		const { author, trusted, body = 'Please change it.' } = review;
		return this.give(pull, { kind: 'review', author, trusted, body }, true);
	};

	// A failed check by `author`, the app that ran it; its body is its name and the end of its output.
	giveCheck = (
		pull: Pull,
		check: { name: string; output: string; author: string; trusted: boolean }
	): string =>
		this.give(pull, {
			kind: 'check',
			author: check.author,
			trusted: check.trusted,
			body: failedCheckBody(check.name, check.output)
		});

	// a trusted reply in a Review thread with Choices that picks one carries its pick, and so does a trusted conversation comment that picks a Choice of a Decision above it
	feedback = (pull: Pull): Promise<Feedback[]> => {
		const said = (f: Feedback) => f.body.trim() !== '' && !endsWithFooter(f.body);
		const picked = (f: Feedback) => {
			const thread = this.threadOf(pull, f.id);
			const first = thread?.review === undefined ? undefined : thread.comments[0];
			if (first === undefined || first.id === f.id) return f;
			const asked = readQuestion(first.body);
			return asked === null ? f : pickedIn(f, { id: first.id, choices: asked.choices });
		};
		const above: (AskedDecision & { readonly id: string })[] = [];
		const found: Feedback[] = [];
		for (const f of this.given.get(pull.id) ?? []) {
			const conversation = f.kind === 'comment' && f.path === undefined;
			const asked = conversation && f.author === SIGNED_IN ? readDecision(f.body) : null;
			if (asked !== null) above.push({ id: f.id, ...asked });
			else if (said(f)) found.push(conversation ? pickedInDecision(f, above) : picked(f));
		}
		return Promise.resolve(found);
	};

	// the person's issues with Choices of the pull request's last posted review (of every one, oldest first, for `every`): the Review threads in the order it started them, then its Decisions by their numbers
	questions = async (pull: Pull, scope: QuestionScope = 'last'): Promise<ChoiceQuestion[]> => {
		const posted = this.reviews.filter((r) => r.pull === pull.id);
		const chosen = scope === 'every' ? posted : posted.slice(-1);
		const asked = chosen.flatMap((review) => {
			const threads = this.lineThreads.flatMap((t) => {
				const first = t.comments[0];
				if (t.pull !== pull.id || t.review !== review.url || first === undefined) return [];
				const question = readQuestion(first.body);
				return question === null
					? []
					: [{ id: first.id, ...question, url: `${pull.url}#${first.id}` }];
			});
			const decisions = (this.given.get(pull.id) ?? [])
				.flatMap((f) => {
					const decided =
						f.kind === 'comment' && f.author === SIGNED_IN ? readDecision(f.body) : null;
					return decided === null || decided.review !== review.url
						? []
						: [{ id: f.id, ...decided, url: `${pull.url}#${f.id}` }];
				})
				.sort((a, b) => a.number - b.number);
			return [...threads, ...decisions];
		});
		return asked.length === 0 ? [] : questionsWith(asked, await this.feedback(pull));
	};

	reply = (pull: Pull, feedbackId: string, body: string): Promise<void> => {
		const dead = this.dies.reached('reply');
		if (dead !== null) return dead;
		const answered = (this.given.get(pull.id) ?? []).find((f) => f.id === feedbackId);
		if (answered === undefined) {
			return Promise.reject(
				new Error(`the fake Code host has no feedback ${feedbackId} on ${String(pull.id)}`)
			);
		}
		const said =
			answered.path === undefined
				? answerText(answered.body, body)
				: withFooter(body, REPLY_ARTICLE);
		if (answered.path === undefined) {
			this.change(pull.id, (p) => ({ comments: [...p.comments, said] }));
		} else {
			this.threads.push({ pull: pull.id, id: feedbackId, body: said });
		}
		// a real Code host lists the reply among the comments, as the signed-in person's, so only its footer keeps it out of the feedback
		const at = this.tick();
		const reply: Feedback = {
			id: `comment:${String(this.lastId)}`,
			kind: 'comment',
			author: SIGNED_IN,
			body: said,
			at,
			trusted: true,
			...(answered.path === undefined ? {} : { path: answered.path })
		};
		this.given.set(pull.id, [...(this.given.get(pull.id) ?? []), reply]);
		// a reply to a comment in a Review thread lands in that thread
		this.threadOf(pull, feedbackId)?.comments.push({ id: reply.id, author: SIGNED_IN, body: said });
		return Promise.resolve();
	};

	// the diff of each pull request, by its id; none until a spec sets one
	private readonly diffs = new Map<number, readonly DiffFile[]>();
	// every Review posted as a code review, oldest first
	readonly reviews: FakeReview[] = [];
	// every thread on a line of a diff, Review threads and those a person started, oldest first
	readonly lineThreads: FakeLineThread[] = [];

	// the pull request's diff, as the host shows it
	setDiff(pull: Pull, files: readonly DiffFile[]): void {
		if (!this.pulls.some((p) => p.id === pull.id)) {
			throw new Error(`the fake Code host has no pull request ${String(pull.id)}`);
		}
		this.diffs.set(pull.id, files);
	}

	postReview = (pull: Pull, review: Review): Promise<PostedReview> => {
		const dead = this.dies.reached('postReview');
		if (dead !== null) return dead;
		const found = this.pulls.find((p) => p.id === pull.id);
		if (found === undefined) {
			return Promise.reject(new Error(`the fake Code host has no pull request ${String(pull.id)}`));
		}
		const files = this.diffs.get(pull.id) ?? [];
		const onDiff = (file: string, line: number) =>
			files.some((f) => f.path === file && f.hunks.some((h) => h.from <= line && line <= h.to));
		const { threads, apart, decisions } = placeIssues(review.issues, onDiff);
		// the new review replaces the earlier one: the earlier Review's threads no person replied in are resolved, with no reply in them
		const earlier = this.reviews.findLast((r) => r.pull === pull.id);
		for (const t of this.lineThreads) {
			if (t.pull === pull.id && !t.resolved && resolvedByLaterReview(t.comments, SIGNED_IN)) {
				t.resolved = true;
			}
		}
		const url = `${found.url}#review-${String(this.reviews.length + 1)}`;
		const top = reviewText(review, apart, earlier?.url);
		this.reviews.push({ pull: pull.id, review, url, body: top });
		for (const issue of threads) {
			const body = threadText(issue);
			// a real Code host lists the thread's first comment among the line comments, as the signed-in person's, so only its footer keeps it out of the feedback
			const id = this.record(pull, {
				kind: 'comment',
				author: SIGNED_IN,
				body,
				trusted: true,
				path: issue.file,
				line: issue.line
			});
			this.lineThreads.push({
				pull: pull.id,
				review: url,
				path: issue.file,
				line: issue.line,
				comments: [{ id, author: SIGNED_IN, body }],
				resolved: false
			});
		}
		// each Decision is a conversation comment of the signed-in account, which names the review it is from
		for (const issue of decisions) {
			this.record(pull, {
				kind: 'comment',
				author: SIGNED_IN,
				body: decisionText(issue, url),
				trusted: true
			});
		}
		return Promise.resolve({ url });
	};

	// the person's replies `nightjar ui` posted, in order
	readonly answers: { pull: number; question: string; body: string }[] = [];

	// A person's reply to their issue, posted by the signed-in account: in the issue's thread, else on the conversation, trusted and with no footer.
	answer = (pull: Pull, question: string, body: string): Promise<void> => {
		this.answers.push({ pull: pull.id, question, body });
		const thread = this.threadOf(pull, question);
		if (thread !== undefined)
			this.replyInThread(pull, thread, { author: SIGNED_IN, body, trusted: true });
		else this.record(pull, { kind: 'comment', author: SIGNED_IN, body, trusted: true });
		return Promise.resolve();
	};

	// A person replies in a thread on a line, which engages them in the pull request; gives the reply's feedback id.
	replyInThread(
		pull: Pull,
		thread: FakeLineThread,
		said: { author: string; body: string; trusted: boolean }
	): string {
		const id = this.record(pull, {
			kind: 'comment',
			author: said.author,
			body: said.body,
			trusted: said.trusted,
			path: thread.path,
			...(thread.line === null ? { outdated: true as const } : { line: thread.line })
		});
		thread.comments.push({ id, author: said.author, body: said.body });
		if (said.author !== SIGNED_IN) this.engage(pull);
		return id;
	}

	private threadOf(pull: Pull, commentId: string): FakeLineThread | undefined {
		return this.lineThreads.find(
			(t) => t.pull === pull.id && t.comments.some((c) => c.id === commentId)
		);
	}
}
