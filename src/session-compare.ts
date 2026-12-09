// Which Sessions a Session may be compared with: the other tries of the same work, by the ledger. Two tries are two Sessions of one Feature, Ticket and kind (and, for a Review, its axis, as two axes are two pieces of work). A Retro or a Survey works on no Feature and has no other try. Pure over the ledger's lines and the Session's own.
import { isSessionId, type SessionView } from './logbook-reader.js';
import { onNoFeature, type Entry } from './spend.js';

// The other tries of the Session's work, one ledger line each, newest first. A Session's work is what its first line says: a fix round resumes the Session it fixes and adds a line of its own kind, so a build resumed by a fix round is still a build, whichever of the two is compared. Its latest line stands for it in the list, as that says how it ended. None for a Session the ledger has no line for.
export function triesOf(entries: readonly Entry[], session: SessionView): Entry[] {
	const run = session.runs[0];
	if (run === undefined || onNoFeature(run.kind)) return [];
	const first = new Map<string, Entry>();
	const latest = new Map<string, Entry>();
	for (const e of entries) {
		if (e.session === session.id || !isSessionId(e.session)) continue;
		const had = first.get(e.session);
		if (had === undefined || e.at < had.at) first.set(e.session, e);
		const last = latest.get(e.session);
		if (last === undefined || e.at >= last.at) latest.set(e.session, e);
	}
	const tries: Entry[] = [];
	for (const [id, e] of first) {
		const last = latest.get(id);
		if (
			last !== undefined &&
			e.feature === run.feature &&
			e.ticket === run.ticket &&
			e.step === run.kind &&
			e.axis === run.axis
		)
			tries.push(last);
	}
	return tries.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}

// What `?with=` asks: the Session to put beside this one, or why that is refused, in a plain message for a 400.
export type Compared =
	{ readonly ok: true; readonly other: string } | { readonly ok: false; readonly message: string };

export function compareWith(
	entries: readonly Entry[],
	session: SessionView,
	asked: readonly string[]
): Compared {
	const [other = '', ...more] = asked;
	if (more.length > 0) return { ok: false, message: 'Compare with one Session at a time' };
	if (!isSessionId(other)) return { ok: false, message: 'Not a Session id' };
	if (other === session.id) return { ok: false, message: 'A Session is not compared with itself' };
	if (session.runs.length === 0)
		return {
			ok: false,
			message: 'This Session has no ledger line yet, so it has no other try to compare with'
		};
	if (!triesOf(entries, session).some((e) => e.session === other))
		return {
			ok: false,
			message:
				'Not another try of this Session: compare it only with a Session of the same Feature, Ticket and kind'
		};
	return { ok: true, other };
}
