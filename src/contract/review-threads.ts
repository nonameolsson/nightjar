// The Review threads contract (docs/custom-adapters.md): run over a Code host that has the optional `postReview`.
import assert from 'node:assert/strict';
import type { Choice, CodeHost, PostedReview, Pull, Review } from '../code-host.js';
import { endsWithFooter } from '../footer.js';
import { has, type ContractCase } from './case.js';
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
				assert.ok(has(codeHost, 'postReview'), 'the Code host has postReview');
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
				await check({ subject, host: codeHost, bench, pull, open });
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

// the review just posted, the `count`th on the pull request, which the link postReview gave names
async function posted(
	bench: ReviewBench,
	pull: Pull,
	got: PostedReview,
	count = 1
): Promise<ShownReview> {
	assert.ok(got.url !== '', 'postReview gives the link of the review it posted');
	const all = await bench.reviews(pull);
	assert.equal(all.length, count, `${String(count)} review(s) on the pull request`);
	const review = all.at(-1);
	assert.ok(review !== undefined);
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
		{ file: 'src/b.ts', line: 4, problem: 'Off by one in `$(i)` & "j".', fix: 'agent' },
		{ file: 'src/a.ts', line: 3, problem: 'Escape the title.', fix: 'agent' }
	]
};

// a later build's Review, with one issue on a line of the diff
const ONE_LEFT: Review = {
	verdict: 'changes',
	summary: 'One bug left.',
	issues: [{ file: 'src/a.ts', line: 8, problem: 'Still slow.', fix: 'agent' }]
};

// two Choices for a person's issue, the recommended one first as Nightjar letters them
const TWO_WAYS: readonly Choice[] = [
	{
		letter: 'A',
		label: 'Accept the gap',
		consequence: 'The entry stays unwritten.',
		recommended: true
	},
	{
		letter: 'B',
		label: 'Write the entry',
		consequence: 'The Queue writes it on each pass.',
		recommended: false
	}
];

// a Review with two person's issues with Choices on lines of the diff, then an agent's issue and a person's issue with none
const TWO_CALLS: Review = {
	verdict: 'changes',
	summary: 'Two calls for a person.',
	issues: [
		{
			file: 'src/b.ts',
			line: 4,
			problem: 'Accept the gap, or have the Queue write the entry?',
			fix: 'person',
			axis: 'spec',
			choices: TWO_WAYS
		},
		{ file: 'src/a.ts', line: 2, problem: 'Off by one.', fix: 'agent' },
		{ file: 'src/a.ts', line: 5, problem: 'Pick a cache size.', fix: 'person' },
		{
			file: 'src/a.ts',
			line: 9,
			problem: 'Resume at once, or back off?',
			fix: 'person',
			choices: [
				{ letter: 'A', label: 'Back off', consequence: 'It waits a minute.', recommended: true },
				{ letter: 'B', label: 'Resume', consequence: 'It goes on at once.', recommended: false },
				{ letter: 'C', label: 'Ask', consequence: 'It asks a person.', recommended: false }
			]
		}
	]
};

// a Review whose person's issues with Choices are not all on a line of the diff: a line in a file the diff lacks, a line between its hunks, and one with a line that is on it; then a person's issue and an agent's with no line and no Choices
const OFF_THE_DIFF: Review = {
	verdict: 'changes',
	summary: 'Calls for a person, some off the diff.',
	issues: [
		{
			file: 'src/c.ts',
			line: 2,
			problem: 'Keep the old flag?',
			fix: 'person',
			choices: TWO_WAYS
		},
		{
			file: 'src/b.ts',
			line: 4,
			problem: 'Accept the gap, or have the Queue write the entry?',
			fix: 'person',
			axis: 'spec',
			choices: TWO_WAYS
		},
		{
			file: 'src/a.ts',
			line: 30,
			problem: 'Resume at once, or back off?',
			fix: 'person',
			choices: [
				{ letter: 'A', label: 'Back off', consequence: 'It waits a minute.', recommended: true },
				{ letter: 'B', label: 'Resume', consequence: 'It goes on at once.', recommended: false },
				{ letter: 'C', label: 'Ask', consequence: 'It asks a person.', recommended: false }
			]
		},
		{ file: 'src/a.ts', problem: 'Who owns this file?', fix: 'person' },
		{ file: 'src/a.ts', problem: 'The whole file is slow.', fix: 'agent' }
	]
};

// the thread on `place`, as `file:line`
function at(list: readonly ShownThread[], place: string): ShownThread {
	return only(
		list.filter((t) => where(t) === place),
		`thread on ${place}`
	);
}

// The cases a Code host with the optional `postReview` meets: how a Review's threads are posted and read back.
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
				{ file: 'src/a.ts', line: 7, problem: 'Name it better.', fix: 'agent' },
				{ file: 'src/a.ts', line: 7, problem: 'And test it.', fix: 'agent' }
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
					{ file: 'src/a.ts', problem: 'The whole file is slow.', fix: 'agent' },
					{ file: 'src/a.ts', line: 11, problem: 'Just past the first hunk.', fix: 'agent' },
					{ file: 'src/a.ts', line: 30, problem: 'Between the hunks.', fix: 'agent' },
					{ file: 'src/c.ts', line: 2, problem: 'Not in the diff.', fix: 'agent' },
					{ file: 'src/a.ts', line: 10, problem: 'Last line of a hunk.', fix: 'agent' },
					{ file: 'src/a.ts', line: 40, problem: 'First line of a hunk.', fix: 'agent' }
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
					issues: [{ file: 'src/c.ts', line: 1, problem: 'Not in the diff.', fix: 'agent' }]
				})
			);
			holds(changes.body, '`src/c.ts:1`: Not in the diff.');
			assert.deepEqual(await bench.threads(other), []);
		}
	),

	reviewCase(
		"marks a person's issue as theirs to settle, in its Review thread and in the top text",
		async ({ host, bench, pull }) => {
			const review = await posted(
				bench,
				pull,
				await host.postReview(pull, {
					verdict: 'changes',
					summary: 'Two calls for a person.',
					issues: [
						{ file: 'src/b.ts', line: 5, problem: 'Pick a cache size.', fix: 'person' },
						{ file: 'src/c.ts', problem: 'Keep the old flag?', fix: 'person' }
					]
				})
			);
			holds(review.body, "`src/c.ts`: Keep the old flag? (a person's to settle)");
			const thread = only(started(await bench.threads(pull)), 'Review thread');
			assert.equal(thread.place, 'src/b.ts:5');
			holds(thread.problem, "Pick a cache size. (a person's to settle)");
		}
	),

	reviewCase(
		"lists a person's Choices in the first comment of its Review thread, then how to reply, ending with the footer",
		async ({ host, bench, pull }) => {
			await host.postReview(pull, {
				verdict: 'changes',
				summary: 'One call for a person.',
				issues: [
					{
						file: 'src/b.ts',
						line: 5,
						problem: 'Accept the gap, or have the Queue write the entry?',
						fix: 'person',
						choices: [
							{
								letter: 'A',
								label: 'Accept the gap',
								consequence: 'The entry stays unwritten.',
								recommended: true
							},
							{
								letter: 'B',
								label: 'Write the entry',
								consequence: 'The Queue writes it on each pass.',
								recommended: false
							}
						]
					}
				]
			});
			const thread = only(started(await bench.threads(pull)), 'Review thread');
			assert.equal(thread.place, 'src/b.ts:5');
			holds(
				thread.problem,
				"Accept the gap, or have the Queue write the entry? (a person's to settle)"
			);
			holds(thread.problem, '**A** (recommended): Accept the gap. The entry stays unwritten.');
			holds(thread.problem, '**B**: Write the entry. The Queue writes it on each pass.');
			holds(thread.problem, 'Reply with a letter, or in your own words.');
			assert.ok(
				thread.problem.indexOf('**A**') < thread.problem.indexOf('**B**') &&
					thread.problem.indexOf('**B**') < thread.problem.indexOf('Reply with a letter'),
				`the Choices come in order, then the reply line:\n${thread.problem}`
			);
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
		"resolves the earlier Review's threads no person replied in when a later Review is posted, with no reply in them, and links the earlier review from the new one",
		async ({ host, bench, pull, open }) => {
			// another pull request's review and threads, which this pull request's reviews never touch
			const other = await open('factory/2-b');
			const elsewhere = await posted(bench, other, await host.postReview(other, TWO_BUGS));

			const first = await posted(bench, pull, await host.postReview(pull, TWO_BUGS));
			lacks(first.body, elsewhere.url);
			lacks(first.body, pull.url);
			const replied = at(await bench.threads(pull), 'src/a.ts:3');
			await bench.reply(pull, replied.id, {
				author: PERSON,
				body: 'This one is intended.',
				trusted: true
			});

			const second = await posted(bench, pull, await host.postReview(pull, ONE_LEFT), 2);
			holds(second.body, '**Nightjar review: changes**');
			holds(second.body, first.url);
			assert.equal(
				(await bench.reviews(pull))[0]?.body,
				first.body,
				"the earlier review's top text is unchanged"
			);

			const threads = await bench.threads(pull);
			const resolved = at(threads, 'src/b.ts:4');
			assert.equal(resolved.resolved, true, 'the thread nobody replied in is resolved');
			assert.equal(resolved.comments.length, 1, 'with no reply in it');
			const kept = at(threads, 'src/a.ts:3');
			assert.equal(kept.resolved, false, 'the thread a person replied in stays open');
			assert.deepEqual(
				kept.comments.slice(1).map((c) => [c.author, c.body]),
				[[PERSON, 'This one is intended.']]
			);
			const fresh = only(started([at(threads, 'src/a.ts:8')]), 'thread of the new Review');
			holds(fresh.problem, 'Still slow.');

			for (const t of await bench.threads(other)) {
				assert.equal(t.resolved, false, `the other pull request's thread on ${where(t)} is open`);
			}
		}
	),

	reviewCase(
		'never resolves a thread a person started, nor one Nightjar answered in a Feedback round',
		async ({ subject, host, bench, pull }) => {
			const feedbackBench = subject.bench;
			if (feedbackBench === undefined || host.reply === undefined) return;
			const asked = await feedbackBench.give(pull, {
				kind: 'comment',
				author: PERSON,
				body: 'Why this name?',
				trusted: true,
				on: { path: 'src/a.ts', line: 2 }
			});
			await host.reply(pull, asked, 'Renamed it.');
			await feedbackBench.give(pull, {
				kind: 'comment',
				author: PERSON,
				body: 'Looks fine.',
				trusted: true,
				on: { path: 'src/b.ts', line: 3 }
			});

			await host.postReview(pull, TWO_BUGS);
			await host.postReview(pull, ONE_LEFT);

			const threads = await bench.threads(pull);
			const answered = at(threads, 'src/a.ts:2');
			assert.equal(answered.resolved, false, 'the thread Nightjar answered in stays open');
			assert.equal(answered.comments.length, 2, 'with the question and its answer');
			assert.equal(at(threads, 'src/b.ts:3').resolved, false, "the person's thread stays open");
			assert.equal(at(threads, 'src/b.ts:4').resolved, true, "the earlier Review's thread is not");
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
	),

	reviewCase(
		"reads a trusted reply whose first word is a letter of its Review thread's Choices as Feedback that picks it, the rest of the reply its note; any other reply picks nothing",
		async ({ host, bench, pull }) => {
			if (host.feedback === undefined || host.questions === undefined) return;
			await host.postReview(pull, TWO_CALLS);
			const threads = await bench.threads(pull);
			const choices = at(threads, 'src/b.ts:4');
			const open = at(threads, 'src/a.ts:5');
			const say = (thread: ShownThread, body: string, author = PERSON, trusted = true) =>
				bench.reply(pull, thread.id, { author, body, trusted });
			const picked = await say(choices, 'b) keep the log line');
			const bare = await say(choices, 'A');
			const why = await say(choices, 'Because the log is noisy.');
			const other = await say(choices, 'C: neither');
			const untrusted = await say(choices, 'B', 'mallory', false);
			const none = await say(open, 'A');
			const [question] = await host.questions(pull);
			assert.ok(question !== undefined, 'the Review thread with Choices is a question');
			const got = await host.feedback(pull);
			const pickOf = (id: string) => {
				const found = got.find((f) => f.id === id);
				assert.ok(found !== undefined, `the feedback holds ${id}`);
				return found.pick;
			};
			assert.deepEqual(pickOf(picked), {
				question: question.id,
				letter: 'B',
				note: 'keep the log line'
			});
			assert.deepEqual(pickOf(bare), { question: question.id, letter: 'A', note: '' });
			for (const id of [why, other, untrusted, none]) {
				assert.equal(pickOf(id), undefined, `${id} picks nothing`);
			}
		}
	),

	reviewCase(
		'leaves out each reply in a Review thread a person resolved, but a trusted reply that picks a Choice, and reads the replies again once the thread is reopened',
		async ({ subject, host, bench, pull }) => {
			const resolve = subject.bench?.resolve;
			const reopen = subject.bench?.reopen;
			if (host.feedback === undefined || host.questions === undefined) return;
			if (resolve === undefined || reopen === undefined) return;
			await host.postReview(pull, TWO_CALLS);
			const threads = await bench.threads(pull);
			const choices = at(threads, 'src/b.ts:4');
			const open = at(threads, 'src/a.ts:5');
			const say = (thread: ShownThread, body: string) =>
				bench.reply(pull, thread.id, { author: PERSON, body, trusted: true });
			const picked = await say(choices, 'B: keep the log line');
			const plain = await say(choices, 'Fixed in abc1234.');
			const elsewhere = await say(open, 'Settled, see the Choice.');
			const kept = await say(open, 'Still wrong.');
			const feedback = host.feedback.bind(host);
			const ids = async () => (await feedback(pull)).map((f) => f.id).sort();
			assert.deepEqual(await ids(), [picked, plain, elsewhere, kept].sort(), 'open threads');

			await resolve(pull, plain);
			await resolve(pull, elsewhere);
			const got = await host.feedback(pull);
			assert.deepEqual(
				got.map((f) => f.id),
				[picked],
				'only the pick is left, the other replies of both resolved threads gone'
			);
			assert.equal(got[0]?.pick?.letter, 'B', 'the pick is still a pick');
			const [question] = await host.questions(pull);
			assert.equal(question?.pick?.id, picked, 'and the Choice stays picked');

			await reopen(pull, plain);
			assert.deepEqual(await ids(), [picked, plain].sort(), 'the reopened thread counts again');
			await reopen(pull, kept);
			assert.deepEqual(
				await ids(),
				[picked, plain, elsewhere, kept].sort(),
				'and so does the other'
			);
		}
	),

	reviewCase(
		"lists each person's issue with Choices of the last posted Review in its order, with its latest trusted pick",
		async ({ host, bench, pull }) => {
			if (host.feedback === undefined || host.questions === undefined) return;
			assert.deepEqual(await host.questions(pull), [], 'no Review posted, no questions');
			await host.postReview(pull, TWO_CALLS);
			const threads = await bench.threads(pull);
			const first = at(threads, 'src/b.ts:4');
			await bench.reply(pull, first.id, { author: PERSON, body: 'a', trusted: true });
			const latest = await bench.reply(pull, first.id, {
				author: PERSON,
				body: 'B: but keep the log line',
				trusted: true
			});
			await bench.reply(pull, first.id, { author: 'mallory', body: 'A', trusted: false });
			const third = at(threads, 'src/a.ts:9');
			await bench.reply(pull, third.id, { author: 'mallory', body: 'C', trusted: false });

			const listed = await host.questions(pull);
			assert.deepEqual(
				listed.map((q) => [q.problem, q.choices.map((c) => c.letter)]),
				[
					['Accept the gap, or have the Queue write the entry?', ['A', 'B']],
					['Resume at once, or back off?', ['A', 'B', 'C']]
				]
			);
			const [gap, resume] = listed;
			assert.ok(gap !== undefined && resume !== undefined);
			assert.deepEqual(gap.choices, TWO_WAYS);
			assert.notEqual(gap.id, resume.id);
			const { pick } = gap;
			assert.deepEqual(
				[pick?.id, pick?.author, pick?.trusted, pick?.pick],
				[latest, PERSON, true, { question: gap.id, letter: 'B', note: 'but keep the log line' }]
			);
			assert.equal(resume.pick, undefined, 'an untrusted pick is none');

			await host.postReview(pull, {
				verdict: 'changes',
				summary: 'One call left.',
				issues: [
					{
						file: 'src/a.ts',
						line: 40,
						problem: 'Keep the old flag?',
						fix: 'person',
						choices: TWO_WAYS
					}
				]
			});
			const later = await host.questions(pull);
			assert.deepEqual(
				later.map((q) => [q.problem, q.pick]),
				[['Keep the old flag?', undefined]],
				"only the last Review's questions are listed"
			);
			assert.deepEqual(
				(await host.questions(pull, 'last')).map((q) => q.id),
				later.map((q) => q.id),
				"'last' is the default"
			);
			const every = await host.questions(pull, 'every');
			assert.deepEqual(
				every.map((q) => q.problem),
				[...listed.map((q) => q.problem), 'Keep the old flag?'],
				"'every' lists each Review's questions, the oldest Review first"
			);
			assert.deepEqual(
				every.slice(0, listed.length).map((q) => q.pick?.id),
				listed.map((q) => q.pick?.id),
				'an earlier Review keeps the picks made on it'
			);
		}
	),

	reviewCase(
		"gives a person's issue with Choices and no line on the diff a place to be answered, in the Review's order, and none to an issue with no Choices, on a line, or an agent's, still listing each off the diff in the top text",
		async ({ host, bench, pull }) => {
			const { decisions } = bench;
			if (decisions === undefined) return;
			const review = await posted(bench, pull, await host.postReview(pull, OFF_THE_DIFF));
			holds(review.body, "`src/c.ts:2`: Keep the old flag? (a person's to settle)");
			holds(review.body, "`src/a.ts:30`: Resume at once, or back off? (a person's to settle)");
			holds(review.body, "`src/a.ts`: Who owns this file? (a person's to settle)");
			holds(review.body, '`src/a.ts`: The whole file is slow.');
			const shown = await decisions(pull);
			assert.equal(shown.length, 2, 'a place for each of the two issues with Choices off the diff');
			const [flag, resume] = shown;
			holds(flag?.body ?? '', "Keep the old flag? (a person's to settle)");
			holds(flag?.body ?? '', '**A** (recommended): Accept the gap. The entry stays unwritten.');
			holds(flag?.body ?? '', '**B**: Write the entry. The Queue writes it on each pass.');
			holds(resume?.body ?? '', "Resume at once, or back off? (a person's to settle)");
			holds(resume?.body ?? '', '**C**: Ask. It asks a person.');
			for (const d of shown) {
				holds(d.body, 'Reply with');
				assert.ok(endsWithFooter(d.body), `the place ends with the footer:\n${d.body}`);
			}
			assert.deepEqual(
				started(await bench.threads(pull)).map((t) => t.place),
				['src/b.ts:4'],
				'the issue on a line of the diff has its Review thread and no more'
			);
		}
	),

	reviewCase(
		"reads a trusted reply that picks a Choice of a person's issue with no line on the diff as Feedback that picks it, the rest its note, and lists the issue among the questions after the Review threads",
		async ({ subject, host, bench, pull }) => {
			const { decide } = bench;
			if (host.feedback === undefined || host.questions === undefined || decide === undefined) {
				return;
			}
			await host.postReview(pull, OFF_THE_DIFF);
			const picked = await decide(pull, 1, {
				author: PERSON,
				letter: 'b',
				note: 'but keep the log line',
				trusted: true
			});
			const earlier = await decide(pull, 2, {
				author: PERSON,
				letter: 'A',
				note: '',
				trusted: true
			});
			const latest = await decide(pull, 2, {
				author: PERSON,
				letter: 'C',
				note: '',
				trusted: true
			});
			const untrusted = await decide(pull, 1, {
				author: 'mallory',
				letter: 'A',
				note: '',
				trusted: false
			});
			const missing = await decide(pull, 2, {
				author: PERSON,
				letter: 'D',
				note: '',
				trusted: true
			});

			const listed = await host.questions(pull);
			assert.deepEqual(
				listed.map((q) => [q.problem, q.choices.map((c) => c.letter)]),
				[
					['Accept the gap, or have the Queue write the entry?', ['A', 'B']],
					['Keep the old flag?', ['A', 'B']],
					['Resume at once, or back off?', ['A', 'B', 'C']]
				]
			);
			const [thread, flag, resume] = listed;
			assert.ok(thread !== undefined && flag !== undefined && resume !== undefined);
			assert.equal(thread.pick, undefined, 'the Review thread has no pick');
			assert.notEqual(flag.id, resume.id);
			assert.deepEqual(
				[flag.pick?.id, flag.pick?.author, flag.pick?.trusted, flag.pick?.pick],
				[picked, PERSON, true, { question: flag.id, letter: 'B', note: 'but keep the log line' }],
				"an untrusted author's pick does not count"
			);
			assert.deepEqual(
				[resume.pick?.id, resume.pick?.pick],
				[latest, { question: resume.id, letter: 'C', note: '' }],
				'the latest pick wins'
			);

			const got = await host.feedback(pull);
			const pickOf = (id: string) => {
				const found = got.find((f) => f.id === id);
				assert.ok(found !== undefined, `the feedback holds ${id}`);
				return found.pick;
			};
			assert.equal(pickOf(earlier)?.letter, 'A');
			assert.equal(pickOf(untrusted), undefined, 'an untrusted reply picks nothing');
			assert.equal(pickOf(missing), undefined, 'a letter the Decision lacks picks nothing');

			if (host.reply === undefined) return;
			await host.reply(pull, picked, 'Kept the log line in abc1234.');
			const said = (await subject.pull(pull)).comments.at(-1) ?? '';
			holds(said, 'Kept the log line in abc1234.');
			assert.ok(endsWithFooter(said), `the answer ends with the footer:\n${said}`);
		}
	),

	reviewCase(
		"leaves an earlier Review's places for issues off the diff as they were when a later Review is posted, and lists only the last Review's",
		async ({ host, bench, pull }) => {
			const { decisions, decide } = bench;
			if (decisions === undefined || decide === undefined || host.questions === undefined) return;
			await host.postReview(pull, OFF_THE_DIFF);
			const before = await decisions(pull);
			await decide(pull, 1, { author: PERSON, letter: 'B', note: '', trusted: true });

			await host.postReview(pull, {
				verdict: 'changes',
				summary: 'One call left.',
				issues: [
					{
						file: 'src/c.ts',
						problem: 'Keep the new flag?',
						fix: 'person',
						choices: TWO_WAYS
					}
				]
			});
			const after = await decisions(pull);
			assert.deepEqual(
				after.slice(0, before.length),
				before,
				"the earlier Review's places are as they were"
			);
			assert.equal(after.length, before.length + 1, 'the later Review has a place of its own');
			holds(after.at(-1)?.body ?? '', 'Keep the new flag?');

			const listed = await host.questions(pull);
			assert.deepEqual(
				listed.map((q) => [q.problem, q.pick]),
				[['Keep the new flag?', undefined]],
				"only the last Review's issues are listed, and a pick on an earlier place is none of theirs"
			);
		}
	)
];
