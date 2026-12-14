// Where a Build that Failed or was Handed back went wrong (GLOSSARY.md: Failure class, Recovered): the Session that ended it, and that Session's last unrecovered failure, named by its class. Pure: it is worked out on reading from a Session's Passages and writes nothing, so the Logbook holds no entry of its own for it. `readEndedIn` in src/logbook-reader.ts reads the Transcript; the Fleet, the Logbook page and `nightjar logbook` say it in the words of `endedInText`.
import { FAILURE_WORDS, type FailureClass } from './failures.js';
import type { SessionPassages } from './passages.js';
import type { Entry } from './spend.js';
import { KIND_TEXT } from './view-text.js';

// The Tool call a Build ended at, or why it has none: its Session has no Transcript on this machine, or no Tool call of it failed that the Session did not recover from (it ran out of budget or time, or the check was red outside any Session).
export type EndCall =
	| { readonly kind: 'call'; readonly n: number; readonly class: FailureClass }
	| { readonly kind: 'none'; readonly why: 'transcript' | 'failure' };

export interface EndedIn {
	// the Session that ended the Build: the last one its Logbook entries name
	readonly session: string;
	// the kind of work the ledger records that Session as; absent where the ledger has no line for it
	readonly step?: Entry['step'];
	readonly call: EndCall;
}

// The last Tool call of a Session that failed and was not recovered from; none where there is not one. A failure in a Session's last Passage is never recovered (src/failures.ts), so a Session that died on one has it here.
export function endCallOf(found: SessionPassages): EndCall {
	const last = found.calls.findLast(
		(c) => c.failed && c.failure !== undefined && c.failure.recovered === null
	);
	return last?.failure === undefined
		? { kind: 'none', why: 'failure' }
		: { kind: 'call', n: last.n, class: last.failure.class };
}

// The Session as the sentence names it: the Review and the Preflight by their names, any other kind as "a" and its words.
const PLACE: Readonly<Partial<Record<Entry['step'], string>>> = {
	review: 'the Review',
	preflight: 'the Preflight'
};

const placeOf = (step: Entry['step'] | undefined): string | null =>
	step === undefined ? null : (PLACE[step] ?? `a ${KIND_TEXT[step]}`);

const WHY_NONE = {
	transcript: 'its Transcript is not on this machine',
	failure: 'none of its Tool calls failed without recovering'
} as const satisfies Readonly<Record<'transcript' | 'failure', string>>;

// What a Build ended in, in one sentence: "Ended in a fix round, at Tool call 214 (check red)", or, with no Tool call, why it has none. `withSession` names the Session by its id, as the text a person copies does.
export function endedInText(e: EndedIn, withSession = false): string {
	const place = placeOf(e.step);
	const named = `Session ${e.session}`;
	const where = withSession ? (place === null ? named : `${named}, ${place}`) : (place ?? named);
	if (e.call.kind === 'none') return `Ended in ${where}; ${WHY_NONE[e.call.why]}`;
	return `Ended in ${where}, at Tool call ${String(e.call.n)} (${FAILURE_WORDS[e.call.class]})`;
}
