import { describe, expect, it } from 'vitest';
import { answerKey } from './step-state.js';
import type { ChoiceQuestion, Pull } from './code-host.js';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	NOTE_MOST,
	postReply,
	postWords,
	pullOf,
	recordSent,
	replyInput,
	repliesPath,
	sentReplies,
	sharedQuestions,
	type ReplyPoster
} from './ui-reply.js';

const pull: Pull = { id: 9, url: 'https://example.test/pull/9' };
const choices = [
	{ letter: 'A', label: 'Keep it', consequence: 'Nothing changes.', recommended: true },
	{ letter: 'B', label: 'Halve it', consequence: 'It fits.', recommended: false }
];
// a Code host that lists one question in a thread and one Decision, and keeps what it is asked to post
const host = () => {
	const posted: { question: string; body: string }[] = [];
	const questions: ChoiceQuestion[] = [
		{ id: 'comment:1', problem: 'Pick a size.', choices },
		{ id: 'comment:2', problem: 'Pick a name.', choices, decision: 3 }
	];
	const poster: ReplyPoster = {
		questions: () => Promise.resolve(questions),
		answer: (_pull, question, body) => {
			posted.push({ question, body });
			return Promise.resolve();
		},
		comment: (_pull, body) => {
			posted.push({ question: 'the pull request', body });
			return Promise.resolve();
		}
	};
	return { poster, posted };
};

describe('a person’s pick, posted from the page', () => {
	it('posts the letter and the note in the thread, as a reply typed there would be', async () => {
		const { poster, posted } = host();
		expect(
			await postReply(poster, pull, 'comment:1', { letter: 'B', note: ' and say why ' })
		).toEqual({
			status: 200,
			body: { ok: true, said: 'B, and say why' }
		});
		expect(posted).toEqual([{ question: 'comment:1', body: 'B, and say why' }]);
	});

	it('posts a Decision’s number with the letter', async () => {
		const { poster, posted } = host();
		await postReply(poster, pull, 'comment:2', { letter: 'A', note: '' });
		expect(posted).toEqual([{ question: 'comment:2', body: '3A' }]);
	});

	it('posts nothing for a question the Code host no longer lists, a letter that is no Choice, or a note too long', async () => {
		const { poster, posted } = host();
		expect((await postReply(poster, pull, 'comment:7', { letter: 'A', note: '' })).status).toBe(
			409
		);
		expect((await postReply(poster, pull, 'comment:1', { letter: 'C', note: '' })).status).toBe(
			400
		);
		expect(
			(await postReply(poster, pull, 'comment:1', { letter: 'A', note: 'x'.repeat(NOTE_MOST + 1) }))
				.status
		).toBe(400);
		expect(posted).toEqual([]);
	});

	it('reads the press’s letter and note, and nothing that is not them', () => {
		expect(replyInput('{"letter":"b","note":"n"}')).toEqual({ letter: 'B', note: 'n' });
		expect(replyInput('{"letter":"a"}')).toEqual({ letter: 'A', note: '' });
		for (const raw of ['', 'null', '[]', '{"letter":1}', '{"letter":"a","note":2}'])
			expect(replyInput(raw)).toBeNull();
	});

	it('reads the pull request from the draft’s url, and none from no url', () => {
		expect(pullOf('https://example.test/pull/9')).toEqual(pull);
		expect(pullOf('https://dev.azure.com/o/p/_git/r/pullrequest/42')).toEqual({
			id: 42,
			url: 'https://dev.azure.com/o/p/_git/r/pullrequest/42'
		});
		expect(pullOf(null)).toBeNull();
		expect(pullOf('https://example.test/pull/')).toBeNull();
	});

	it('keeps each reply it sent by Feature and question, a later one on a question replacing the earlier', () => {
		const root = mkdtempSync(join(tmpdir(), 'replies-'));
		expect(sentReplies(root, '9')).toEqual(new Map());
		const at = '2026-01-01T00:00:00Z';
		recordSent(root, '9', 'comment:1', { said: 'A', letter: 'A', note: '', at });
		recordSent(root, '9', 'comment:2', { said: 'B, x', letter: 'B', note: 'x', at });
		recordSent(root, '9', 'comment:1', { said: 'B', letter: 'B', note: '', at });
		recordSent(root, '10', 'comment:3', { said: 'A', letter: 'A', note: '', at });
		expect(sentReplies(root, '9')).toEqual(
			new Map([
				['comment:1', { said: 'B', letter: 'B', note: '', at }],
				['comment:2', { said: 'B, x', letter: 'B', note: 'x', at }]
			])
		);
	});

	it('reads none from a file that does not read, and leaves out an entry that does not', () => {
		const root = mkdtempSync(join(tmpdir(), 'replies-'));
		mkdirSync(join(root, '.factory'));
		writeFileSync(repliesPath(root), 'not json');
		expect(sentReplies(root, '9')).toEqual(new Map());
		writeFileSync(
			repliesPath(root),
			JSON.stringify({
				9: {
					'comment:1': { said: 'A' },
					'comment:2': { said: 'B', letter: 'B', note: '', at: 'x' }
				}
			})
		);
		expect([...sentReplies(root, '9').keys()]).toEqual(['comment:2']);
	});
});

describe('an answer in words, to an issue with no Choices', () => {
	const issue = { text: 'Is 30 days right?\nSay why.', fix: 'person' } as const;
	const key = answerKey(issue);

	it('is posted on the pull request under a quote of the issue, with no footer', async () => {
		const { poster, posted } = host();
		expect(await postWords(poster, pull, [issue], key, ' Yes, keep it. ')).toEqual({
			status: 200,
			body: { ok: true, said: 'Yes, keep it.' }
		});
		expect(posted).toEqual([
			{ question: 'the pull request', body: '> Is 30 days right?\n> Say why.\n\nYes, keep it.' }
		]);
	});

	it('is not posted empty, too long, or to an issue the last hand-back does not leave the person in words', async () => {
		const { poster, posted } = host();
		const status = async (open: Parameters<typeof postWords>[2], note: string) =>
			(await postWords(poster, pull, open, key, note)).status;
		expect(await status([issue], '  ')).toBe(400);
		expect(await status([issue], 'x'.repeat(NOTE_MOST + 1))).toBe(400);
		expect(await status([], 'Yes.')).toBe(409);
		expect(await status([{ ...issue, fix: 'agent' }], 'Yes.')).toBe(409);
		expect(await status([{ ...issue, choices }], 'Yes.')).toBe(409);
		expect(posted).toEqual([]);
	});

	it('is left out once a later hand-back came, which asks anew, while a pick stays', () => {
		const root = mkdtempSync(join(tmpdir(), 'replies-'));
		const at = '2026-01-02T00:00:00Z';
		recordSent(root, '9', key, { said: 'Yes.', letter: '', note: 'Yes.', at });
		recordSent(root, '9', 'comment:1', { said: 'A', letter: 'A', note: '', at });
		expect([...sentReplies(root, '9', () => '2026-01-01T00:00:00Z').keys()]).toEqual([
			key,
			'comment:1'
		]);
		expect([...sentReplies(root, '9', () => '2026-01-03T00:00:00Z').keys()]).toEqual(['comment:1']);
	});
});

describe('the picks sent together', () => {
	// a Code host that counts its reads of the questions, and fails the first when told to
	const counted = (failFirst = false) => {
		let reads = 0;
		const poster: ReplyPoster = {
			questions: () => {
				reads += 1;
				return failFirst && reads === 1
					? Promise.reject(new Error('gh could not list the reviews'))
					: Promise.resolve([{ id: 'comment:1', problem: 'Pick a size.', choices }]);
			},
			answer: () => Promise.resolve(),
			comment: () => Promise.resolve()
		};
		return { poster, reads: () => reads };
	};

	it('check their questions against one read of the Code host, the requests still waiting on it included', async () => {
		const { poster, reads } = counted();
		const askedOnce = sharedQuestions(20_000, () => 0);
		const answers = await Promise.all(
			['A', 'B', 'A'].map((letter) =>
				postReply(askedOnce(poster), pull, 'comment:1', { letter, note: '' })
			)
		);
		expect(answers.map((a) => a.status)).toEqual([200, 200, 200]);
		expect(reads()).toBe(1);
	});

	it('read the questions again once the last read is older than its freshness, or failed', async () => {
		let at = 0;
		const { poster, reads } = counted(true);
		const askedOnce = sharedQuestions(20_000, () => at);
		await expect(askedOnce(poster).questions(pull)).rejects.toThrow('could not list');
		await askedOnce(poster).questions(pull);
		expect(reads()).toBe(2);
		at = 19_999;
		await askedOnce(poster).questions(pull);
		expect(reads()).toBe(2);
		at = 20_000;
		await askedOnce(poster).questions(pull);
		expect(reads()).toBe(3);
		await askedOnce(poster).questions({ id: 10, url: 'https://example.test/pull/10' });
		expect(reads()).toBe(4);
	});
});
