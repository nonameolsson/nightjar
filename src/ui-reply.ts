// The Feature page's one write to the Code host (docs/adr/0054): a person picks a Choice on one of their Open issues, adds a note if they like, and the page posts it as their reply, in the issue's Review thread or, for a Decision, on the pull request. An issue with no Choices is answered in words, posted on the pull request under a quote of the issue (`postWords`). The words are those `readPick` and `pickedInDecision` read back as the person's pick (`pickText`), so the reply counts exactly as one typed on the Code host. The question and the letter are checked against what the Code host lists now, so a press on a page drawn before the next Review asks nothing of an issue that is gone.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { z } from 'zod';
import type { ChoiceQuestion, CodeHost, Pull, QuestionScope } from './code-host.js';
import type { OpenIssue } from './status-shape.js';
import { pickText } from './review-threads.js';
import { answerKey, hasChoices, WORDS_KEY } from './step-state.js';

// What the page needs of the Code host to post a reply: the questions it lists, and the write
export type ReplyPoster = Required<Pick<CodeHost, 'questions' | 'answer' | 'comment'>>;

// The most a note may hold, so a pasted log does not end up on the pull request
export const NOTE_MOST = 2000;

export interface ReplyAnswer {
	readonly status: number;
	readonly body: { readonly ok: boolean; readonly why?: string; readonly said?: string };
}

// What the press sent: the Choice's letter, empty for an answer in words, and the note, read from the request's JSON; null for anything else
export function replyInput(raw: string): { letter: string; note: string } | null {
	let read: unknown;
	try {
		read = JSON.parse(raw);
	} catch {
		return null;
	}
	if (typeof read !== 'object' || read === null) return null;
	const letter = 'letter' in read ? read.letter : undefined;
	const note = 'note' in read ? read.note : '';
	if (typeof letter !== 'string' || typeof note !== 'string') return null;
	return { letter: letter.trim().toUpperCase(), note };
}

// How long a read of a pull request's questions serves the replies after it: a press of Send posts each pick as a request of its own, and each checks its question against the Code host, which on GitHub is three listings or more. One read serves the picks sent together, so three replies cost one round of listings, not three. A Review posts its questions minutes apart at the least, so a read this young still lists what the Code host does.
export const QUESTIONS_FRESH_MS = 20_000;

// A Code host whose `questions` is read once for `fresh` ms per pull request and scope, shared by the requests that ask meanwhile, those still waiting on it included; a read that fails is dropped, so the next asks again. Keep the result across requests: `wrap` each request's host with it.
export function sharedQuestions(
	fresh = QUESTIONS_FRESH_MS,
	now: () => number = Date.now
): (host: ReplyPoster) => ReplyPoster {
	const kept = new Map<string, { readonly at: number; readonly read: Promise<ChoiceQuestion[]> }>();
	return (host) => ({
		answer: (pull, question, body) => host.answer(pull, question, body),
		comment: (pull, body) => host.comment(pull, body),
		questions: (pull: Pull, scope?: QuestionScope) => {
			const key = `${pull.url} ${scope ?? 'last'}`;
			const at = now();
			for (const [k, v] of kept) if (at - v.at >= fresh) kept.delete(k);
			const hit = kept.get(key);
			if (hit !== undefined) return hit.read;
			const read = host.questions(pull, scope);
			kept.set(key, { at, read });
			read.catch(() => {
				if (kept.get(key)?.read === read) kept.delete(key);
			});
			return read;
		}
	});
}

// The pull request a Build's draft url names, by its number at the url's end; null where it names none
export function pullOf(url: string | null): Pull | null {
	const number = url === null ? undefined : /(\d+)\/?$/.exec(url)?.[1];
	return url === null || number === undefined ? null : { id: Number(number), url };
}

// Post the person's pick on `question` of `pull`, once it is one of the questions the Code host lists now and `letter` one of its Choices; the answer says what was posted, or why nothing was.
export async function postReply(
	host: ReplyPoster,
	pull: Pull,
	question: string,
	input: { letter: string; note: string }
): Promise<ReplyAnswer> {
	if (input.note.length > NOTE_MOST)
		return {
			status: 400,
			body: { ok: false, why: `a note holds at most ${String(NOTE_MOST)} characters` }
		};
	const asked = (await host.questions(pull)).find((q) => q.id === question);
	if (asked === undefined)
		return {
			status: 409,
			body: { ok: false, why: 'the last Review no longer asks this; open the page again' }
		};
	if (!asked.choices.some((c) => c.letter === input.letter))
		return { status: 400, body: { ok: false, why: 'pick one of its Choices first' } };
	const said = pickText(input.letter, input.note, asked.decision);
	await host.answer(pull, question, said);
	return { status: 200, body: { ok: true, said } };
}

// Post the person's own words on an issue of theirs with no Choices, named by `key` (`answerKey`), once it is one the last hand-back left open: a comment on the pull request that quotes the issue, as the Code host has no question to reply to. It carries no footer, so the next Feedback round reads it as the person's.
export async function postWords(
	host: ReplyPoster,
	pull: Pull,
	open: readonly OpenIssue[],
	key: string,
	note: string
): Promise<ReplyAnswer> {
	const words = note.trim();
	if (words === '') return { status: 400, body: { ok: false, why: 'write your answer first' } };
	if (note.length > NOTE_MOST)
		return {
			status: 400,
			body: { ok: false, why: `an answer holds at most ${String(NOTE_MOST)} characters` }
		};
	const issue = open.find((i) => i.fix === 'person' && !hasChoices(i) && answerKey(i) === key);
	if (issue === undefined)
		return {
			status: 409,
			body: { ok: false, why: 'the last Review no longer asks this; open the page again' }
		};
	const quoted = issue.text
		.trim()
		.split('\n')
		.map((line) => `> ${line}`.trimEnd())
		.join('\n');
	await host.comment(pull, `${quoted}\n\n${words}`);
	return { status: 200, body: { ok: true, said: words } };
}

// Where the page keeps the replies it posted, so a Feature page drawn again, or opened again, says what was sent rather than offering the form blank (`.factory/replies.json`). Each Review posts its questions afresh, so a question's id names one Review's issue and an older reply never shows on a newer one.
export const repliesPath = (root: string) => join(root, '.factory', 'replies.json');

// A reply the page posted: the words, the Choice's letter and the note, and when
export interface SentReply {
	readonly said: string;
	readonly letter: string;
	readonly note: string;
	readonly at: string;
}

const SentSchema = z.object({
	said: z.string(),
	letter: z.string(),
	note: z.string(),
	at: z.string()
});

// every Feature's sent replies by question; an entry that does not read is left out, so one bad one costs only itself
const RepliesSchema = z.record(z.string(), z.record(z.string(), z.unknown())).catch({});

function readAll(root: string): Record<string, Record<string, SentReply>> {
	let raw: unknown;
	try {
		raw = JSON.parse(readFileSync(repliesPath(root), 'utf8'));
	} catch {
		return {};
	}
	const out: Record<string, Record<string, SentReply>> = {};
	for (const [feature, questions] of Object.entries(RepliesSchema.parse(raw))) {
		const kept: Record<string, SentReply> = {};
		for (const [question, value] of Object.entries(questions)) {
			const read = SentSchema.safeParse(value);
			if (read.success) kept[question] = read.data;
		}
		out[feature] = kept;
	}
	return out;
}

// The replies the page posted on `feature`'s Open issues, by `answerKey`; none where it posted none or the file does not read. An answer in words is left out once a later hand-back came (`handedAt`, asked only when there is one), as its key does not name the Review that asked: a Review that asks the same again wants a new answer.
export function sentReplies(
	root: string,
	feature: string,
	handedAt: () => string | undefined = () => undefined
): ReadonlyMap<string, SentReply> {
	const all = Object.entries(readAll(root)[feature] ?? {});
	if (!all.some(([key]) => key.startsWith(WORDS_KEY))) return new Map(all);
	const since = Date.parse(handedAt() ?? '');
	return new Map(
		all.filter(([key, sent]) => !key.startsWith(WORDS_KEY) || !(Date.parse(sent.at) < since))
	);
}

// Keep the reply the page just posted on `question` of `feature`, replacing an earlier one there, as the Code host reads the later pick. The file is written whole, so a page drawing it meanwhile never reads half of it.
export function recordSent(root: string, feature: string, question: string, sent: SentReply): void {
	const all = readAll(root);
	all[feature] = { ...all[feature], [question]: sent };
	const path = repliesPath(root);
	mkdirSync(join(path, '..'), { recursive: true });
	const part = `${path}.${randomUUID()}.part`;
	writeFileSync(part, `${JSON.stringify(all, null, 2)}\n`);
	renameSync(part, path);
}
