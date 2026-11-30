// The Review threads contract (docs/custom-adapters.md): run over a Code host that has the optional `postReview`.
import assert from 'node:assert/strict';
import type { CodeHost, PostedReview, Pull, Review } from '../code-host.js';
import { endsWithFooter } from '../footer.js';
import type { ContractCase } from './case.js';
import type {
	CodeHostHarness,
	CodeHostSubject,
	DiffFile,
	ReviewBench,
	ShownReview,
	ShownThread
} from './code-host.js';

type Reviewing = CodeHost & { postReview: (pull: Pull, review: Review) => Promise<PostedReview> };

interface Opened {
	readonly subject: CodeHostSubject;
	readonly host: Reviewing;
	readonly bench: ReviewBench;
	// a draft pull request on a Nightjar branch whose diff is DIFF, with nothing said on it yet
	readonly pull: Pull;
	// one more such draft, on `branch`
	readonly open: (branch: string) => Promise<Pull>;
}

// src/a.ts has lines 1 to 10 and 40 to 45 on the new side of the diff, src/b.ts lines 3 to 5; src/c.ts is not in it.
const DIFF: readonly DiffFile[] = [
	{
		path: 'src/a.ts',
		hunks: [
			{ from: 1, to: 10 },
			{ from: 40, to: 45 }
		]
	},
	{ path: 'src/b.ts', hunks: [{ from: 3, to: 5 }] }
];

// someone other than the signed-in account
const PERSON = 'bea';

function reviewCase(
	name: string,
	check: (opened: Opened) => Promise<void>
): ContractCase<CodeHostHarness> {
	return {
		name,
		run: async (harness) => {
			const subject = await harness();
			try {
				const { codeHost, reviews: bench } = subject;
				assert.ok(codeHost.postReview !== undefined, 'the Code host has postReview');
				assert.ok(
					bench !== undefined,
					"the harness gives a review bench, to set a pull request's diff and read its reviews and threads"
				);
				const open = async (branch: string) => {
					await codeHost.push((await subject.commit()).folder, branch);
					const pull = await codeHost.createDraft({
						title: branch,
						head: branch,
						base: subject.base,
						body: `Body of ${branch}`
					});
					await bench.diff(pull, DIFF);
					return pull;
				};
				const pull = await open('factory/1-a');
				await check({ subject, host: codeHost as Reviewing, bench, pull, open });
			} finally {
				await subject.close?.();
			}
		}
	};
}

function only<T>(list: readonly T[], what: string): T {
	const [first] = list;
	assert.ok(
		first !== undefined && list.length === 1,
		`exactly one ${what}; got ${String(list.length)}`
	);
	return first;
}

// the one review posted, which the link postReview gave names
async function posted(bench: ReviewBench, pull: Pull, got: PostedReview): Promise<ShownReview> {
	assert.ok(got.url !== '', 'postReview gives the link of the review it posted');
	const review = only(await bench.reviews(pull), 'review on the pull request');
	assert.equal(review.url, got.url, 'the link postReview gave is the posted review');
	assert.ok(endsWithFooter(review.body), `the top text ends with the footer:\n${review.body}`);
	return review;
}

const where = (t: ShownThread) => `${t.path}:${String(t.line)}`;

const byPlace = (list: readonly ShownThread[]) =>
	[...list].sort((a, b) => where(a).localeCompare(where(b)) || a.id.localeCompare(b.id));

// each thread as Nightjar started it: on its line, with one comment that holds the problem and ends with the footer, open
function started(list: readonly ShownThread[]): { place: string; problem: string }[] {
	return byPlace(list).map((t) => {
		const first = only(t.comments, `comment in the thread on ${where(t)}`);
		assert.ok(
			endsWithFooter(first.body),
			`the thread's comment ends with the footer:\n${first.body}`
		);
		assert.equal(t.resolved, false, `the thread on ${where(t)} is open`);
		return { place: where(t), problem: first.body };
	});
}

const holds = (text: string, part: string) =>
	assert.ok(text.includes(part), `holds ${part}:\n${text}`);

const lacks = (text: string, part: string) =>
	assert.ok(!text.includes(part), `does not hold ${part}:\n${text}`);

// whether a person engaged in the pull request, as Nightjar's drafts say; null for a Code host that does not list them
async function engaged(host: CodeHost, pull: Pull): Promise<boolean | null> {
	if (host.nightjarDrafts === undefined) return null;
	const draft = (await host.nightjarDrafts()).find((d) => d.pull.id === pull.id);
	assert.ok(draft !== undefined, "the draft is among Nightjar's drafts");
	return draft.personEngaged;
}

const TWO_BUGS: Review = {
	verdict: 'changes',
	summary: 'Two bugs, and `$(x)` & "y".',
	issues: [
		{ file: 'src/b.ts', line: 4, problem: 'Off by one in `$(i)` & "j".' },
		{ file: 'src/a.ts', line: 3, problem: 'Escape the title.' }
	]
};

export const reviewThreadsContract: readonly ContractCase<CodeHostHarness>[] = [
	reviewCase(
		'posts the Review as one review whose top text is the verdict and the summary, with a Review thread for each issue on a line of the diff',
		async ({ host, bench, pull }) => {
			const review = await posted(bench, pull, await host.postReview(pull, TWO_BUGS));
			holds(review.body, '**Nightjar review: changes**');
			holds(review.body, 'Two bugs, and `$(x)` & "y".');
			lacks(review.body, 'Escape the title.');
			lacks(review.body, 'Off by one');
			const threads = started(await bench.threads(pull));
			assert.deepEqual(
				threads.map((t) => t.place),
				['src/a.ts:3', 'src/b.ts:4']
			);
			holds(threads[0]?.problem ?? '', 'Escape the title.');
			holds(threads[1]?.problem ?? '', 'Off by one in `$(i)` & "j".');
		}
	),

	reviewCase('gives two issues on one line two threads', async ({ host, bench, pull }) => {
		await host.postReview(pull, {
			verdict: 'changes',
			summary: 'Two things on one line.',
			issues: [
				{ file: 'src/a.ts', line: 7, problem: 'Name it better.' },
				{ file: 'src/a.ts', line: 7, problem: 'And test it.' }
			]
		});
		const threads = started(await bench.threads(pull));
		assert.deepEqual(
			threads.map((t) => t.place),
			['src/a.ts:7', 'src/a.ts:7']
		);
		const problems = threads.map((t) => t.problem).join('\n');
		holds(problems, 'Name it better.');
		holds(problems, 'And test it.');
	}),

	reviewCase(
		'lists an issue with no line, on a line outside the diff, or in a file outside the diff in the top text as `file:line`, and still posts the review',
		async ({ host, bench, pull }) => {
			const got = await host.postReview(pull, {
				verdict: 'changes',
				summary: 'Some issues are off the diff.',
				issues: [
					{ file: 'src/a.ts', problem: 'The whole file is slow.' },
					{ file: 'src/a.ts', line: 11, problem: 'Just past the first hunk.' },
					{ file: 'src/a.ts', line: 30, problem: 'Between the hunks.' },
					{ file: 'src/c.ts', line: 2, problem: 'Not in the diff.' },
					{ file: 'src/a.ts', line: 10, problem: 'Last line of a hunk.' },
					{ file: 'src/a.ts', line: 40, problem: 'First line of a hunk.' }
				]
			});
			const review = await posted(bench, pull, got);
			holds(review.body, '`src/a.ts`: The whole file is slow.');
			holds(review.body, '`src/a.ts:11`: Just past the first hunk.');
			holds(review.body, '`src/a.ts:30`: Between the hunks.');
			holds(review.body, '`src/c.ts:2`: Not in the diff.');
			lacks(review.body, 'Last line of a hunk.');
			lacks(review.body, 'First line of a hunk.');
			const threads = started(await bench.threads(pull));
			assert.deepEqual(
				threads.map((t) => t.place),
				['src/a.ts:10', 'src/a.ts:40']
			);
		}
	),

	reviewCase(
		'posts a Review with no issue on a line, an approve with no issues too, as a review with top text only',
		async ({ host, bench, pull, open }) => {
			const approve = await posted(
				bench,
				pull,
				await host.postReview(pull, { verdict: 'approve', summary: 'Reads well.', issues: [] })
			);
			holds(approve.body, '**Nightjar review: approve**');
			holds(approve.body, 'Reads well.');
			assert.deepEqual(await bench.threads(pull), []);

			const other = await open('factory/2-b');
			const changes = await posted(
				bench,
				other,
				await host.postReview(other, {
					verdict: 'changes',
					summary: 'One issue, off the diff.',
					issues: [{ file: 'src/c.ts', line: 1, problem: 'Not in the diff.' }]
				})
			);
			holds(changes.body, '`src/c.ts:1`: Not in the diff.');
			assert.deepEqual(await bench.threads(other), []);
		}
	),

	reviewCase(
		'starts a Review thread for the issue of an approving Review on a line',
		async ({ host, bench, pull }) => {
			const review = await posted(
				bench,
				pull,
				await host.postReview(pull, {
					verdict: 'approve',
					summary: 'Good, one nit.',
					issues: [{ file: 'src/b.ts', line: 5, problem: 'A nit.' }]
				})
			);
			holds(review.body, '**Nightjar review: approve**');
			const thread = only(started(await bench.threads(pull)), 'Review thread');
			assert.equal(thread.place, 'src/b.ts:5');
			holds(thread.problem, 'A nit.');
		}
	),

	reviewCase(
		"never reads Nightjar's Review threads or its review as Feedback, nor as a person engaging",
		async ({ host, pull }) => {
			const before = await engaged(host, pull);
			await host.postReview(pull, TWO_BUGS);
			if (host.feedback !== undefined) assert.deepEqual(await host.feedback(pull), []);
			if (before !== null) {
				assert.equal(before, false, 'nobody engaged in a new draft');
				assert.equal(await engaged(host, pull), false, "Nightjar's own review engages nobody");
			}
		}
	),

	reviewCase(
		"reads a trusted person's reply in a Review thread as a line comment, which engages them, and answers it in the thread",
		async ({ host, bench, pull }) => {
			await host.postReview(pull, TWO_BUGS);
			const first = byPlace(await bench.threads(pull))[0];
			assert.ok(first !== undefined, 'the review started a thread');
			const id = await bench.reply(pull, first.id, {
				author: PERSON,
				body: 'This one is intended.',
				trusted: true
			});
			const shown = byPlace(await bench.threads(pull))[0];
			assert.deepEqual(
				shown?.comments.slice(1).map((c) => [c.author, c.body]),
				[[PERSON, 'This one is intended.']]
			);
			if (host.nightjarDrafts !== undefined) {
				assert.equal(await engaged(host, pull), true, 'a reply in a Review thread engages');
			}
			if (host.feedback === undefined || host.reply === undefined) return;
			const said = only(await host.feedback(pull), 'piece of feedback');
			assert.deepEqual(
				[said.id, said.kind, said.author, said.body, said.trusted, said.path, said.line],
				[id, 'comment', PERSON, 'This one is intended.', true, 'src/a.ts', 3]
			);
			await host.reply(pull, id, 'Kept as it is.');
			const answered = byPlace(await bench.threads(pull))[0]?.comments ?? [];
			const last = answered.at(-1)?.body ?? '';
			assert.equal(answered.length, 3, 'the answer is in the thread');
			holds(last, 'Kept as it is.');
			assert.ok(endsWithFooter(last), `the answer ends with the footer:\n${last}`);
			assert.deepEqual(
				(await host.feedback(pull)).map((f) => f.id),
				[id]
			);
		}
	)
];
