// The Feature page's one write to the Code host (docs/adr/0053): a person picks a Choice on one of their Open issues, adds a note if they like, and the page posts it as their reply, in the issue's Review thread or, for a Decision, on the pull request. The words are those `readPick` and `pickedInDecision` read back as the person's pick (`pickText`), so the reply counts exactly as one typed on the Code host. The question and the letter are checked against what the Code host lists now, so a press on a page drawn before the next Review asks nothing of an issue that is gone.
import type { CodeHost, Pull } from './code-host.js';
import { pickText } from './review-threads.js';

// What the page needs of the Code host to post a reply: the questions it lists, and the write
export type ReplyPoster = Required<Pick<CodeHost, 'questions' | 'answer'>>;

// The most a note may hold, so a pasted log does not end up on the pull request
export const NOTE_MOST = 2000;

export interface ReplyAnswer {
	readonly status: number;
	readonly body: { readonly ok: boolean; readonly why?: string; readonly said?: string };
}

// What the press sent: the Choice's letter and the note, read from the request's JSON; null for anything else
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
