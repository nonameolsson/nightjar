// What Publish reads of a pull request (docs/adr/0006): the body Nightjar wrote, never a Signal, so the pull request stays the record.
import type { NightjarDraft } from './code-host.js';
import { DEFAULT_NO_CHECKS_MINUTES } from './config.js';
import { TRAILER_PREFIX, trailersOf } from './worktree.js';

// What the build that wrote a pull request's body found, as Publish needs it.
export interface PublishMark {
	// every Ticket built, the check green and the build not paused
	readonly complete: boolean;
	// the last Review of the build said approve; false when it said changes, did not finish or is switched off
	readonly approved: boolean;
	// a Tripwire holds the Feature for a person (docs/adr/0050)
	readonly tripwire: boolean;
}

// The third field came with Tripwires: a mark written before them has two, and reads as no Tripwire.
const MARK =
	/<!-- nightjar-publish: complete=(yes|no) approved=(yes|no)(?: tripwire=(yes|no))? -->/g;

const yesNo = (value: boolean) => (value ? 'yes' : 'no');

// The hidden line the build writes into the pull request body.
export function publishMark(mark: PublishMark): string {
	return `<!-- nightjar-publish: complete=${yesNo(mark.complete)} approved=${yesNo(mark.approved)} tripwire=${yesNo(mark.tripwire)} -->`;
}

// The mark a pull request body carries, the last one when it has several; null for a body written without one, which Publish never takes out of draft.
export function publishMarkOf(body: string): PublishMark | null {
	const last = [...body.matchAll(MARK)].at(-1);
	if (last === undefined) return null;
	return { complete: last[1] === 'yes', approved: last[2] === 'yes', tripwire: last[3] === 'yes' };
}

// The body with its mark's `tripwire` field set, for a round that finds a Tripwire on a draft whose build wrote the mark without one; a body with no mark is as it was.
export function withTripwireMark(body: string, tripwire: boolean): string {
	return body.replace(
		MARK,
		(_all, complete: string, approved: string) =>
			`<!-- nightjar-publish: complete=${complete} approved=${approved} tripwire=${yesNo(tripwire)} -->`
	);
}

// The body with its mark's `complete` field set to no, for a pushed fix whose check passed on Base failures; `approved` and `tripwire` stay, and a body with no mark is as it was.
export function withIncompleteMark(body: string): string {
	return body.replace(
		// a line that is the mark and nothing else: a listed test's name may hold one
		new RegExp(`^${MARK.source}$`, 'gm'),
		(_all, _complete: string, approved: string, tripwire: string | undefined) =>
			`<!-- nightjar-publish: complete=no approved=${approved}${tripwire === undefined ? '' : ` tripwire=${tripwire}`} -->`
	);
}

// Whether the mark lets Publish take the draft out of draft: complete, approved, and no Tripwire holding it.
export const markPublishable = (mark: PublishMark | null): boolean =>
	mark !== null && mark.complete && mark.approved && !mark.tripwire;

const PUBLISHED = '<!-- nightjar-published -->';

// Whether Nightjar published this pull request itself: a person marking one ready leaves no such mark, so only Nightjar's own Publish keeps the Pull-check pass on it (docs/adr/0004).
export function publishedByNightjar(body: string): boolean {
	return body.includes(PUBLISHED);
}

// The body with the hidden mark that Nightjar took the pull request out of draft.
export function markPublished(body: string): string {
	return publishedByNightjar(body) ? body : `${body}\n\n${PUBLISHED}`;
}

// How long after a pull request opened a head commit with no Pull checks counts as green (docs/adr/0006): a Code host registers its checks a little after the push.
export const NO_CHECKS_WAIT_MS = DEFAULT_NO_CHECKS_MINUTES * 60_000;

// The commit message carries a trailer of Nightjar's, as every commit it makes does; it is how Publish and the Measures tell its commits from a person's.
export const hasTrailer = (message: string) =>
	[...trailersOf(message).keys()].some((k) => k.startsWith(TRAILER_PREFIX));

// Whether a draft meets the conditions of Publish: the Feature was complete, the last Review approved and no Tripwire holds (the body's mark), the Pull checks on the head commit finished green, and no person has engaged by reviewing, commenting or pushing. One Nightjar published already is no draft to publish; with the Conflict fix on (`conflicts`), neither is one the Code host says conflicts, which waits for that fix.
export function readyToPublish(
	draft: NightjarDraft,
	now: Date,
	o: { readonly conflicts?: boolean; readonly noChecksMs?: number } = {}
): boolean {
	if (publishedByNightjar(draft.body)) return false;
	if (o.conflicts === true && draft.conflicts === 'yes') return false;
	if (!markPublishable(publishMarkOf(draft.body))) return false;
	if (draft.personEngaged) return false;
	// a Code host that does not list the commits cannot say a person did not push
	if (draft.commits === undefined || draft.commits.some((c) => !hasTrailer(c.message)))
		return false;
	const { checks } = draft;
	if (checks.pending || checks.failed.length > 0) return false;
	if ((draft.checkCount ?? 0) > 0) return true;
	// none yet: a Code host that registers its checks late is not mistaken for one with none
	const opened = Date.parse(draft.openedAt ?? '');
	return !Number.isNaN(opened) && now.getTime() - opened >= (o.noChecksMs ?? NO_CHECKS_WAIT_MS);
}
