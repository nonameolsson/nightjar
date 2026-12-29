// The Shortlist tab's one write (docs/adr/1658): Close, `POST /shortlist/close?shortlist=<name>&issue=<id>` with `{ comment }`, which posts the person's comment on an issue the newest Shortlist proposes to close, then closes it as done or as not planned, as its row says. The press names the Shortlist and the issue, never how to close it: that is read from the newest Shortlist's file. The issue is read again first, and one that closed or changed since the Shortlist was made is left alone. The page refuses a press from another site before it calls this (`fromAnotherSite`, src/ui-fleet-actions.ts).
import { z } from 'zod';
import { why } from './say.js';
import { readNewestShortlist } from './shortlist-file.js';
import type { ItemId, ManyRead, Tracker } from './tracker.js';
import {
	CLOSE_COMMENT_MOST,
	closeKey,
	CLOSES_AS,
	issueChanges,
	sentence,
	type ClosePresses
} from './ui-shortlist.js';
import { idText } from './view-text.js';

// The Tracker as one that closes an issue for a person: it says how the issue stands now, takes their comment and closes it
export type ItemCloser = Pick<Tracker, 'comment'> &
	Required<Pick<Tracker, 'closeItem' | 'readMany'>>;

// The Tracker as an `ItemCloser`, else why it is none
export function closerOf(tracker: Tracker | undefined): ItemCloser | string {
	if (tracker === undefined) return 'The page holds no Tracker';
	const closeItem = tracker.closeItem?.bind(tracker);
	const readMany = tracker.readMany?.bind(tracker);
	if (closeItem === undefined || readMany === undefined)
		return 'This Tracker can’t close an issue from the page';
	return {
		comment: (id, body) => tracker.comment(id, body),
		closeItem,
		readMany
	};
}

// The most a request's body holds: the longest comment, each character as JSON may escape it
export const CLOSE_MOST = CLOSE_COMMENT_MOST * 6 + 64;

const InputSchema = z.object({ comment: z.string() });

// The comment of a request's body, or null for a body that holds none
export function closeInput(raw: string): string | null {
	try {
		return InputSchema.parse(JSON.parse(raw)).comment;
	} catch {
		return null;
	}
}

export interface CloseAnswer {
	readonly status: number;
	readonly body: { readonly ok: boolean; readonly why?: string; readonly said?: string };
}

export interface CloseDeps {
	// the repo root, whose .factory/plans/ holds the Shortlist
	readonly root: string;
	// the Tracker that closes the issue, or why it cannot
	readonly closer: () => Promise<ItemCloser | string>;
	readonly presses: ClosePresses;
	readonly now: () => Date;
}

const refused = (status: number, said: string): CloseAnswer => ({
	status,
	body: { ok: false, why: said }
});

const NOTHING = 'Nothing was written.';

// One press of Close on the row of `issue` in the Shortlist `shortlist`, both as the request names them. Each refusal before the comment writes nothing and says so. Once the comment is posted, a close that fails is said on the row (`presses.half`), and the page offers no second press there, as it would post the comment again.
export async function closeShortlisted(
	d: CloseDeps,
	shortlist: string | null,
	issue: ItemId | null,
	given: string | null
): Promise<CloseAnswer> {
	const read = readNewestShortlist(d.root);
	if (read.kind !== 'read' || shortlist === null || read.name !== shortlist)
		return refused(
			409,
			`the page closes only what the newest Shortlist proposes, and this is not it. ${NOTHING} Reload the page.`
		);
	const row = read.plan.close.find((r) => r.issue === issue);
	if (row === undefined)
		return refused(404, `the newest Shortlist does not propose to close this issue. ${NOTHING}`);
	const comment = given?.trim() ?? '';
	if (comment === '')
		return refused(400, `the comment is empty, and it says why the issue is closed. ${NOTHING}`);
	if (comment.length > CLOSE_COMMENT_MOST)
		return refused(400, `the comment is over ${String(CLOSE_COMMENT_MOST)} characters. ${NOTHING}`);
	const key = closeKey(read.name, row.issue);
	const { closing, half, closed } = d.presses;
	const before = half.get(key);
	if (before !== undefined) return refused(409, before);
	if (closing.has(key))
		return refused(409, 'a press is closing it already, so this one wrote nothing.');
	closing.add(key);
	try {
		const opened = await ready(d, row.issue);
		if ('status' in opened) return opened;
		const { closer, item } = opened;
		if (item.standing.closed === true)
			return refused(409, `it was closed since the Shortlist was made. ${NOTHING}`);
		if (item.state === undefined)
			return refused(
				409,
				`the Tracker does not say when it last changed, so it may have changed since. ${NOTHING}`
			);
		const how = issueChanges(row.state, {
			closed: false,
			signals: item.standing.signals,
			state: item.state
		});
		if (how.length > 0)
			return refused(409, `it changed since the Shortlist was made: ${how.join(', ')}. ${NOTHING}`);
		try {
			await closer.comment(row.issue, comment);
		} catch (fault) {
			return refused(
				502,
				`the comment could not be posted: ${sentence(why(fault))} The issue is still open.`
			);
		}
		const as = CLOSES_AS[row.as];
		try {
			await closer.closeItem(row.issue, as);
		} catch (fault) {
			const said = `the comment is posted on ${idText(row.issue)}, but the issue could not be closed: ${sentence(why(fault))}`;
			half.set(key, said);
			return refused(502, said);
		}
		closed.set(key, d.now());
		return { status: 200, body: { ok: true, said: `Closed ${idText(row.issue)} as ${as}.` } };
	} finally {
		closing.delete(key);
	}
}

// The closer and the issue as it stands now, or the answer that says which could not be had.
async function ready(
	d: CloseDeps,
	issue: ItemId
): Promise<{ readonly closer: ItemCloser; readonly item: ManyRead } | CloseAnswer> {
	let closer: ItemCloser | string;
	try {
		closer = await d.closer();
	} catch (fault) {
		return refused(502, `the Tracker could not be opened: ${sentence(why(fault))} ${NOTHING}`);
	}
	if (typeof closer === 'string') return refused(409, `${sentence(closer)} ${NOTHING}`);
	try {
		const item = (await closer.readMany([issue], { state: true })).get(issue);
		return item === undefined
			? refused(502, `the Tracker could not say how it stands now. ${NOTHING}`)
			: { closer, item };
	} catch (fault) {
		return refused(
			502,
			`the Tracker could not say how it stands now: ${sentence(why(fault))} ${NOTHING}`
		);
	}
}
