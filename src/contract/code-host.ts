// The Code host contract (docs/adr/0001): what every Code host Adapter must do, fake, built in or a repo's own.
import assert from 'node:assert/strict';
import type { CodeHost, CommitCheckState, Pull, PullChecks, PushProtection } from '../code-host.js';
import { REFERENCES_MARK } from '../references-block.js';
import type { ContractCase } from './case.js';

// A pull request as the host shows it to a person.
export interface PullView {
	readonly title: string;
	readonly head: string;
	readonly base: string;
	readonly body: string;
	readonly draft: boolean;
	// the Ticket references the host links the pull request to, by their text
	readonly references: readonly string[];
	readonly comments: readonly string[];
}

// Feedback as a person or a check puts it on a pull request; the harness makes the host show it so.
export type Given =
	| {
			readonly kind: 'comment';
			readonly author: string;
			readonly body: string;
			// whether the host trusts the author, as its own rule would say
			readonly trusted: boolean;
			// a line comment: its file, and its line, null for a line the head commit lost
			readonly on?: { readonly path: string; readonly line: number | null };
	  }
	| {
			readonly kind: 'review';
			readonly author: string;
			// an approval's may be empty
			readonly body: string;
			readonly trusted: boolean;
			readonly approval?: boolean;
			// a review that requests changes
			readonly changes?: boolean;
	  }
	| {
			readonly kind: 'check';
			readonly name: string;
			readonly output: string;
			readonly conclusion: 'failure' | 'timed_out' | 'success' | 'skipped' | 'neutral';
			// whether the host trusts what ran the check
			readonly trusted: boolean;
	  };

// What a harness adds for a Code host that has `feedback` and `reply`.
export interface FeedbackBench {
	// puts `given` on the pull request; resolves to the id the Code host reads it back by
	readonly give: (pull: Pull, given: Given) => Promise<string>;
	// the bodies of the replies in the thread of line comment `id`, oldest first
	readonly thread: (pull: Pull, id: string) => Promise<readonly string[]>;
	// Optional, both or neither, so a harness written before them still loads and the cases that need them are left out. A person resolves, or reopens, the Review thread that holds the line comment `id` (the one that starts it or a reply), as the Code host lets them: the thread's own state, not a comment on it.
	readonly resolve?: (pull: Pull, id: string) => Promise<void>;
	readonly reopen?: (pull: Pull, id: string) => Promise<void>;
}

// A file of a pull request's diff: the lines of its new side that its hunks hold, `from` to `to`.
export interface DiffFile {
	readonly path: string;
	readonly hunks: readonly { readonly from: number; readonly to: number }[];
}

// A review posted on a pull request, as a person sees it.
export interface ShownReview {
	readonly url: string;
	// its top text
	readonly body: string;
}

// A thread on a line of a pull request's diff, as a person sees it.
export interface ShownThread {
	// what the bench's `reply` takes
	readonly id: string;
	readonly path: string;
	readonly line: number;
	// the comment that started it, then each reply, oldest first
	readonly comments: readonly { readonly author: string; readonly body: string }[];
	readonly resolved: boolean;
}

// Where a person's issue with Choices and no line on the diff is answered, as a person sees it: a `Decision N` comment on GitHub, a thread with no file on Azure Repos.
export interface ShownDecision {
	// the comment that asks it, as Nightjar wrote it
	readonly body: string;
}

// What a harness adds for a Code host that has `postReview`.
export interface ReviewBench {
	// the pull request's diff becomes `files`, as the host shows it
	readonly diff: (pull: Pull, files: readonly DiffFile[]) => Promise<void>;
	// the reviews posted on the pull request, oldest first
	readonly reviews: (pull: Pull) => Promise<readonly ShownReview[]>;
	// the threads on lines of the pull request's diff, oldest first
	readonly threads: (pull: Pull) => Promise<readonly ShownThread[]>;
	// `said.author`, a person other than the one the Adapter is signed in as, replies in thread `thread`; resolves to the id the Code host's feedback reads the reply back by
	readonly reply: (
		pull: Pull,
		thread: string,
		said: { readonly author: string; readonly body: string; readonly trusted: boolean }
	) => Promise<string>;
	// Optional, both or neither, so a harness written before them still loads and the cases that need them are left out. `decisions` is the places the pull request has for an issue with Choices and no line on the diff, oldest first, so the Review's order; none of Nightjar's other comments is one.
	readonly decisions?: (pull: Pull) => Promise<readonly ShownDecision[]>;
	// `said.author`, a person other than the one the Adapter is signed in as, picks Choice `letter`, in either case, of the `number`th of `decisions`, counting from 1, then writes `note` when it is not empty, in the words the Code host takes it in: a conversation comment `2B note` on GitHub, a reply `B note` in the thread on Azure Repos. Resolves to the id the Code host's feedback reads the reply back by.
	readonly decide?: (
		pull: Pull,
		number: number,
		said: {
			readonly author: string;
			readonly letter: string;
			readonly note: string;
			readonly trusted: boolean;
		}
	) => Promise<string>;
}

// What a harness adds for a Code host that has `attachEvidence`.
export interface EvidenceBench {
	// what a person who opens `url` gets, as text; null when it shows them nothing
	readonly open: (url: string) => Promise<string | null>;
	// a stamp of the worktree `folder` as git sees it: its HEAD, its index and its working tree, which attachEvidence leaves as they were
	readonly worktree: (folder: string) => Promise<string>;
}

// What a harness adds for a Code host that has `releaseState`: the release branches of the repo, which a person cuts and cherry-picks onto.
export interface ReleaseWorld {
	// a branch `name` (`release/1.2`) is cut from the base as it stands, so it holds every pull request merged so far and none merged later
	readonly cut: (name: string) => Promise<void>;
	// a commit lands on branch `name`, which was cut already, with `message`
	readonly commit: (name: string, message: string) => Promise<void>;
	// merged pull request `pull`'s change is cherry-picked onto branch `name`, which makes a commit of its own; with `line`, `git cherry-pick -x` adds `(cherry picked from commit <the merge commit>)` to its message, else the message names no commit
	readonly pick: (name: string, pull: Pull, line: boolean) => Promise<void>;
}

// A Code host under test, made by a `CodeHostHarness`, with what the contract needs to look behind it: the branches, commits and pull requests on the host itself.
export interface CodeHostSubject {
	readonly codeHost: CodeHost;
	// a branch on the host that pull requests can target
	readonly base: string;
	// makes one more commit in a worktree of the repo, ready to push, on the ones made before; the openPulls suite gives its message
	readonly commit: (
		message?: string
	) => Promise<{ readonly folder: string; readonly commit: string }>;
	// the commit `branch` points at on the host, else null
	readonly branch: (name: string) => Promise<string | null>;
	readonly pull: (pull: Pull) => Promise<PullView>;
	// what the Code host's own runs and a person do to a pull request; the nightjarDrafts suite needs it
	readonly drafts?: DraftsWorld;
	// needed when the Code host has `feedback` and `reply`
	readonly bench?: FeedbackBench;
	// needed when the Code host has `postReview`
	readonly reviews?: ReviewBench;
	// needed when the Code host has `attachEvidence`
	readonly evidence?: EvidenceBench;
	// needed for the `releaseState` suite, which runs only when the harness gives it
	readonly release?: ReleaseWorld;
	// called after the case, pass or fail
	readonly close?: () => Promise<void>;
}

// What happens to a pull request outside Nightjar, which a Code host Adapter only reads back.
export interface DraftsWorld {
	// the Pull checks on the pull request's head commit: still running, or finished with these failed
	readonly checks: (pull: Pull, checks: PullChecks) => Promise<void>;
	// one Pull check finishes green on the pull request's head commit
	readonly passed: (pull: Pull) => Promise<void>;
	// one Pull check, and no other, is finished red on the pull request's head commit, its detail in annotations on lines of files, as code scanning reports its alerts; left out for a Code host that reads none
	readonly annotated?: (
		pull: Pull,
		failed: {
			readonly check: string;
			readonly summary: string;
			readonly annotations: readonly {
				readonly path: string;
				readonly line: number;
				readonly title: string;
				readonly message: string;
			}[];
		}
	) => Promise<void>;
	// an account other than the one the Adapter is signed in as reviews or comments on it
	readonly engage: (pull: Pull) => Promise<void>;
	// a person marks it ready for review
	readonly ready: (pull: Pull) => Promise<void>;
	// a person closes it
	readonly closePull: (pull: Pull) => Promise<void>;
	// the pull request's head branch moves to a fork of the repo, as one opened from a fork has it; the botPulls suite needs it
	readonly fork?: (pull: Pull) => Promise<void>;
	// the base branch gains a commit the pull request's head lacks, as when a fix reaches it after the bot branched; the botPulls suite needs it
	readonly behind?: (pull: Pull) => Promise<void>;
	// a person merges it, which closes it; the pullState suite needs it
	readonly merge?: (pull: Pull) => Promise<void>;
	// the Code host's own checks on a commit reach `state`, as `commitChecks` reads them; the commitChecks suite needs it
	readonly commitChecks?: (commit: string, state: CommitCheckState) => Promise<void>;
	// the repo's push protection reaches `state` (`unknown`: the Code host does not show the setting); the pushProtection suite needs it
	readonly pushProtection?: (state: PushProtection) => Promise<void>;
}

// Makes a Code host with an empty repo that has only its base branch.
export type CodeHostHarness = () => Promise<CodeHostSubject>;

function codeHostCase(
	name: string,
	check: (subject: CodeHostSubject) => Promise<void>
): ContractCase<CodeHostHarness> {
	return {
		name,
		run: async (harness) => {
			const subject = await harness();
			try {
				await check(subject);
			} finally {
				await subject.close?.();
			}
		}
	};
}

const count = (text: string, part: string) => text.split(part).length - 1;

// A body holds at most one references block (a host that keeps its references apart from the body holds none), and nothing of Nightjar's hidden marks below it.
function assertOneBlock(body: string): void {
	assert.ok(
		count(body, REFERENCES_MARK) <= 1,
		`at most one references block in the body:\n${body}`
	);
	const at = body.indexOf(REFERENCES_MARK);
	if (at >= 0) {
		assert.ok(
			!body.slice(at + REFERENCES_MARK.length).includes('<!--'),
			`the block is the end of the body:\n${body}`
		);
	}
}

// The cases every Code host meets, fake, built in or a repo's own (docs/adr/0001). `nightjar contract` runs them over a module's harness.
export const codeHostContract: readonly ContractCase<CodeHostHarness>[] = [
	codeHostCase(
		"pushes a worktree's HEAD to a branch, and moves it on with a later push",
		async ({ codeHost, commit, branch }) => {
			const first = await commit();
			await codeHost.push(first.folder, 'factory/1-a');
			assert.equal(await branch('factory/1-a'), first.commit);
			assert.equal(await branch('factory/2-b'), null);
			const second = await commit();
			await codeHost.push(second.folder, 'factory/1-a');
			assert.equal(await branch('factory/1-a'), second.commit);
		}
	),

	codeHostCase(
		'opens a draft pull request with the title, branch, base and body it is given',
		async ({ codeHost, commit, base, pull }) => {
			await codeHost.push((await commit()).folder, 'factory/1-a');
			const body = 'Nightjar built all of it.\n\n## Built\n\n- `$(x)` "quoted" & <b>more</b>';
			const opened = await codeHost.createDraft({
				title: 'One $(escape)',
				head: 'factory/1-a',
				base,
				body
			});
			assert.ok(opened.url !== '', 'the pull request has a URL');
			const shown = await pull(opened);
			assert.deepEqual(
				{ title: shown.title, head: shown.head, base: shown.base, draft: shown.draft },
				{ title: 'One $(escape)', head: 'factory/1-a', base, draft: true }
			);
			assert.ok(shown.body.includes(body), `the body holds what it was given:\n${shown.body}`);
			assert.deepEqual(shown.references, []);
			assert.deepEqual(shown.comments, []);
		}
	),

	codeHostCase(
		'finds the open pull request of a branch, and none for a branch without one',
		async ({ codeHost, commit, base }) => {
			const { folder } = await commit();
			assert.equal(await codeHost.openPull('factory/1-a'), null);
			await codeHost.push(folder, 'factory/1-a');
			await codeHost.push(folder, 'factory/2-b');
			await codeHost.push(folder, 'factory/3-c');
			const one = await codeHost.createDraft({ title: 'A', head: 'factory/1-a', base, body: 'a' });
			const two = await codeHost.createDraft({ title: 'B', head: 'factory/2-b', base, body: 'b' });
			assert.notEqual(one.id, two.id);
			assert.deepEqual(await codeHost.openPull('factory/1-a'), one);
			assert.deepEqual(await codeHost.openPull('factory/2-b'), two);
			assert.equal(await codeHost.openPull('factory/3-c'), null);
		}
	),

	codeHostCase('replaces the body of a pull request', async ({ codeHost, commit, base, pull }) => {
		await codeHost.push((await commit()).folder, 'factory/1-a');
		const opened = await codeHost.createDraft({
			title: 'A',
			head: 'factory/1-a',
			base,
			body: 'First body'
		});
		await codeHost.editBody(opened, 'Second body, with `$(x)` & "quotes"');
		const { body } = await pull(opened);
		assert.ok(body.includes('Second body, with `$(x)` & "quotes"'), `the new body:\n${body}`);
		assert.ok(!body.includes('First body'), `the old body is gone:\n${body}`);
	}),

	codeHostCase(
		'places each Ticket reference once, and keeps them all when the body is replaced',
		async ({ codeHost, commit, base, pull }) => {
			await codeHost.push((await commit()).folder, 'factory/1-a');
			const opened = await codeHost.createDraft({
				title: 'A',
				head: 'factory/1-a',
				base,
				body: 'First body'
			});
			const sorted = async () => [...(await pull(opened)).references].sort();
			await codeHost.placeReferences(opened, [
				{ id: '2', text: '#2' },
				{ id: '3', text: '#3' }
			]);
			assert.deepEqual(await sorted(), ['#2', '#3']);
			await codeHost.placeReferences(opened, [
				{ id: '1', text: '#1' },
				{ id: '3', text: '#3' }
			]);
			assert.deepEqual(await sorted(), ['#1', '#2', '#3']);
			await codeHost.editBody(opened, 'Second body');
			assert.deepEqual(await sorted(), ['#1', '#2', '#3']);
			await codeHost.placeReferences(opened, []);
			assert.deepEqual(await sorted(), ['#1', '#2', '#3']);
			assert.ok((await pull(opened)).body.includes('Second body'));
		}
	),

	codeHostCase(
		'keeps one references block when the body is edited with the body read back, and keeps the marks added',
		async ({ codeHost, commit, base, pull }) => {
			await codeHost.push((await commit()).folder, 'factory/1-a');
			const opened = await codeHost.createDraft({
				title: 'A',
				head: 'factory/1-a',
				base,
				body: 'First body'
			});
			await codeHost.placeReferences(opened, [
				{ id: '1', text: '#1' },
				{ id: '2', text: '#2' }
			]);
			const marks = [
				'<!-- nightjar-published -->',
				'<!-- nightjar-conflicts: handed to a person -->',
				'<!-- nightjar-publish -->'
			];
			for (const mark of marks) {
				const { body } = await pull(opened);
				await codeHost.editBody(opened, `${body}\n\n${mark}`);
			}
			const { body, references } = await pull(opened);
			assertOneBlock(body);
			assert.deepEqual([...references].sort(), ['#1', '#2']);
			for (const mark of marks) {
				assert.equal(count(body, mark), 1, `${mark} stays once in the body:\n${body}`);
			}
			assert.equal(count(body, 'First body'), 1, `the text stays once:\n${body}`);
		}
	),

	codeHostCase(
		'cleans a body that holds several references blocks, with marks between them, down to one',
		async ({ codeHost, commit, base, pull }) => {
			await codeHost.push((await commit()).folder, 'factory/1-a');
			const opened = await codeHost.createDraft({
				title: 'A',
				head: 'factory/1-a',
				base,
				body: 'First body'
			});
			await codeHost.placeReferences(opened, [
				{ id: '1', text: '#1' },
				{ id: '2', text: '#2' }
			]);
			// the block as the host writes it, else (a host that keeps references apart from the body) as lines
			const read = (await pull(opened)).body;
			const at = read.indexOf(REFERENCES_MARK);
			const block = at < 0 ? `${REFERENCES_MARK}\n#1\n#2` : read.slice(at);
			const piled = [
				'Built it.',
				block,
				'<!-- nightjar-published -->',
				block,
				'<!-- nightjar-conflicts: handed to a person -->',
				block
			].join('\n\n');
			await codeHost.editBody(opened, piled);
			const { body, references } = await pull(opened);
			assertOneBlock(body);
			assert.deepEqual([...references].sort(), ['#1', '#2']);
			assert.equal(count(body, 'Built it.'), 1, `the text stays once:\n${body}`);
			assert.equal(count(body, '<!-- nightjar-published -->'), 1, `the mark stays:\n${body}`);
			assert.equal(
				count(body, '<!-- nightjar-conflicts: handed to a person -->'),
				1,
				`the mark stays:\n${body}`
			);
		}
	),

	codeHostCase(
		'comments on a pull request, oldest first, with the body unchanged',
		async ({ codeHost, commit, base, pull }) => {
			await codeHost.push((await commit()).folder, 'factory/1-a');
			const opened = await codeHost.createDraft({
				title: 'A',
				head: 'factory/1-a',
				base,
				body: 'a'
			});
			const review = '**Nightjar review: changes**\n\n- `src/a.ts:3`: $(x) & "y"';
			await codeHost.comment(opened, review);
			await codeHost.comment(opened, 'Second');
			assert.deepEqual((await pull(opened)).comments, [review, 'Second']);
		}
	)
];
