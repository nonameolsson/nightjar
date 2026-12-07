// What the Tracker and the Code host say of a Feature, for its Case file (src/case-file.ts). Every read goes through the `Tracker` and `CodeHost` interfaces alone, and each part is read apart, so one that fails or is left out by the Adapter says so in its own place and the rest still print. Nothing here writes.
import type { CodeHost, MergedPull, NightjarDraft, Pull, PullState } from './code-host.js';
import { endsWithFooter } from './footer.js';
import { publishedByNightjar } from './publish.js';
import { why } from './say.js';
import {
	isStatusNote,
	type Comment,
	type Feature,
	type ItemId,
	type Standing,
	type Ticket,
	type Tracker
} from './tracker.js';
import { branchFor, builtOn } from './worktree.js';

// One thing asked of the Tracker or the Code host, and what came of it.
export type Read<T> =
	| { readonly kind: 'read'; readonly value: T }
	// the call failed, or the login or config it needs is missing: the reason, as the call said it
	| { readonly kind: 'failed'; readonly reason: string }
	// the Adapter has no such optional method, so it cannot say
	| { readonly kind: 'missing'; readonly method: string }
	// `--offline` made no call
	| { readonly kind: 'offline' };

// Who answers the Tracker and Code host reads: the Adapters, or why there are none (no factory.json, no login), or no call at all (`--offline`).
export type Remote =
	| { readonly kind: 'hosts'; readonly tracker: Tracker; readonly codeHost: CodeHost }
	| { readonly kind: 'failed'; readonly reason: string }
	| { readonly kind: 'offline' };

// The most of Nightjar's own comments the Case file holds, the latest.
export const NIGHTJAR_COMMENTS = 5;

export interface CommentFacts {
	// whether this Tracker keeps a Status note at all (it has `statusNote`)
	readonly writesNote: boolean;
	// the Status note, found by the mark Nightjar opens it with; null when the Feature has none
	readonly note: Comment | null;
	// Nightjar's other comments, found by the signature it ends each with, latest first, at most NIGHTJAR_COMMENTS
	readonly nightjar: readonly Comment[];
	// every one of them, the ones left out too
	readonly nightjarTotal: number;
	// the comments of people, not shown
	readonly people: number;
}

// A Ticket and whether a commit of the branch built it: its `Factory-Ticket` trailer is on the pull request's commits or on the branch in git here; `unknown` when neither could be read.
export interface TicketFacts {
	readonly ticket: Ticket;
	readonly commit: 'yes' | 'no' | 'unknown';
}

export interface TrackerFacts {
	readonly feature: Read<Feature>;
	readonly standing: Read<Standing>;
	readonly comments: Read<CommentFacts>;
	readonly tickets: Read<readonly TicketFacts[]>;
}

// Whether a pull request is still a draft, as `nightjarDrafts` lists it: `draft`, `published` (Nightjar took it out of draft, ADR 0006), or `ready` (a person did, or it is no pull request of Nightjar's branches).
export type Draftness = 'draft' | 'published' | 'ready';

export interface PullFacts {
	readonly pull: Pull;
	// its state and commits; `merged` is false for a pull request still open
	readonly state: Read<PullState>;
	readonly draftness: Read<Draftness>;
}

export interface CodeHostFacts {
	// the branch asked about: the one the latest Build named, else the one the Feature's title gives
	readonly branch: string | null;
	// the open pull request of the branch; null when none is open
	readonly pull: Read<PullFacts | null>;
	// the pull requests of the branch that a person merged, newest first
	readonly merged: Read<readonly MergedPull[]>;
}

export interface RemoteFacts {
	readonly tracker: Read<TrackerFacts>;
	readonly codeHost: Read<CodeHostFacts>;
}

export interface RemoteReads {
	readonly feature: ItemId;
	// the branch the Feature's latest Build named; null when none did
	readonly branch: string | null;
	// the Tickets the branch's commits built, as git here shows them; null when git could not say
	readonly builtHere: readonly string[] | null;
}

async function attempt<T>(read: () => Promise<T>): Promise<Read<T>> {
	try {
		return { kind: 'read', value: await read() };
	} catch (fault) {
		return { kind: 'failed', reason: why(fault) };
	}
}

// An optional method's answer: `missing` when the Adapter has none, `failed` when the call fails.
async function askOptional<T>(
	method: string,
	has: boolean,
	call: () => Promise<T> | undefined
): Promise<Read<T>> {
	if (!has) return { kind: 'missing', method };
	return attempt(async () => {
		const got = await call();
		if (got === undefined) throw new Error(`${method} gave no answer`);
		return got;
	});
}

async function readComments(tracker: Tracker, feature: ItemId): Promise<Read<CommentFacts>> {
	return attempt(async () => {
		const all = await tracker.comments(feature);
		const note = all.find((c) => isStatusNote(c.body)) ?? null;
		const own = all.filter((c) => c !== note && endsWithFooter(c.body));
		return {
			writesNote: tracker.statusNote !== undefined,
			note,
			nightjar: own.slice(-NIGHTJAR_COMMENTS).reverse(),
			nightjarTotal: own.length,
			people: all.length - own.length - (note === null ? 0 : 1)
		};
	});
}

const draftnessOf = (own: NightjarDraft | undefined): Draftness =>
	own === undefined ? 'ready' : publishedByNightjar(own.body) ? 'published' : 'draft';

async function readPull(host: CodeHost, branch: string): Promise<Read<PullFacts | null>> {
	const found = await attempt(() => host.openPull(branch));
	if (found.kind !== 'read') return found;
	const pull = found.value;
	if (pull === null) return { kind: 'read', value: null };
	const state = await askOptional('pullState', host.pullState !== undefined, () =>
		host.pullState?.(pull)
	);
	const listed = await askOptional('nightjarDrafts', host.nightjarDrafts !== undefined, () =>
		host.nightjarDrafts?.()
	);
	const draftness: Read<Draftness> =
		listed.kind !== 'read'
			? listed
			: {
					kind: 'read',
					value: draftnessOf(listed.value.find((d) => d.pull.id === pull.id))
				};
	return { kind: 'read', value: { pull, state, draftness } };
}

async function readCodeHost(host: CodeHost, branch: string | null): Promise<Read<CodeHostFacts>> {
	if (branch === null) {
		const reason =
			'no branch is known: no Build here named one, and the Feature could not be read to work one out';
		return {
			kind: 'read',
			value: {
				branch: null,
				pull: { kind: 'failed', reason },
				merged: { kind: 'failed', reason }
			}
		};
	}
	const merged = await askOptional('mergedPulls', host.mergedPulls !== undefined, () =>
		host.mergedPulls?.(branch)
	);
	return { kind: 'read', value: { branch, pull: await readPull(host, branch), merged } };
}

// The Tickets a read of the pull request's commits shows the branch built, null when the pull request's commits were not read.
function builtOnPull(code: Read<CodeHostFacts>): Set<string> | null {
	if (code.kind !== 'read' || code.value.pull.kind !== 'read') return null;
	const state = code.value.pull.value?.state;
	return state?.kind === 'read' ? builtOn(state.value.commits) : null;
}

async function readTracker(
	tracker: Tracker,
	o: RemoteReads,
	feature: Read<Feature>,
	pullBuilt: ReadonlySet<string> | null
): Promise<TrackerFacts> {
	const [standing, comments, tickets] = await Promise.all([
		attempt(() => tracker.standing(o.feature)),
		readComments(tracker, o.feature),
		attempt(() => tracker.tickets(o.feature))
	]);
	const known = pullBuilt !== null || o.builtHere !== null;
	const built = new Set([...(pullBuilt ?? []), ...(o.builtHere ?? [])]);
	const flagged: Read<readonly TicketFacts[]> =
		tickets.kind !== 'read'
			? tickets
			: {
					kind: 'read',
					value: tickets.value.map((ticket) => ({
						ticket,
						commit: built.has(ticket.id) ? 'yes' : known ? 'no' : 'unknown'
					}))
				};
	return { feature, standing, comments, tickets: flagged };
}

// The Tracker's and the Code host's side of the Feature's Case file. Pass `{ kind: 'offline' }` and nothing is called.
export async function readRemote(remote: Remote, o: RemoteReads): Promise<RemoteFacts> {
	if (remote.kind === 'offline') {
		return { tracker: { kind: 'offline' }, codeHost: { kind: 'offline' } };
	}
	if (remote.kind === 'failed') {
		const failed = { kind: 'failed', reason: remote.reason } as const;
		return { tracker: failed, codeHost: failed };
	}
	const { tracker, codeHost } = remote;
	const feature = await attempt(() => tracker.feature(o.feature));
	const branch =
		o.branch ?? (feature.kind === 'read' ? branchFor(o.feature, feature.value.title) : null);
	const code = await readCodeHost(codeHost, branch);
	const facts = await readTracker(tracker, o, feature, builtOnPull(code));
	return { tracker: { kind: 'read', value: facts }, codeHost: code };
}
