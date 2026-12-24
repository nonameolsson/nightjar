// The Feature page's write to the Logbook (docs/adr/0066): a person's call on a Tripwire of the Feature's latest hand-back, Keep this change or Undo it, recorded as theirs with the file's content id the hand-back recorded. The call is checked against the hand-back's steps as they stand now, so a press on a page drawn before the next build asks nothing of a file that is gone. The build reads it back (`calledOnBranch`, src/tripwires.ts).
import { userInfo } from 'node:os';
import type { LatestBuild } from './builds.js';
import type { LogbookEntry } from './logbook.js';
import { TRIPWIRE_CALLS, type TripwireCall } from './tripwires.js';

// The path a call is posted to, the Feature's id in it
export const TRIPWIRE_PATH = /^\/features\/([^/]+)\/tripwire$/;

// The most a request's body may hold: a file's path and a call
export const CALL_MOST = 8192;

// What the press sent, read from the request's JSON: the file and the call; null for anything else
export function tripwireCallInput(raw: string): { file: string; call: TripwireCall } | null {
	let read: unknown;
	try {
		read = JSON.parse(raw);
	} catch {
		return null;
	}
	if (typeof read !== 'object' || read === null) return null;
	const file = 'file' in read ? read.file : undefined;
	const call = 'call' in read ? read.call : undefined;
	if (typeof file !== 'string' || file === '') return null;
	const known = TRIPWIRE_CALLS.find((c) => c === call);
	return known === undefined ? null : { file, call: known };
}

export interface CallAnswer {
	readonly status: number;
	readonly body: { readonly ok: boolean; readonly why?: string };
}

// The Logbook entry of the call, as of `at` and by `by`, where the Feature's latest Build is a hand-back with a Tripwire step on `file`: its content id is the one that step recorded; else the answer that refuses it.
export function tripwireCallEntry(
	feature: string,
	latest: Pick<LatestBuild, 'state' | 'handBackSteps'> | null | undefined,
	input: { file: string; call: TripwireCall },
	by: string,
	at: string
): { entry: LogbookEntry } | CallAnswer {
	const stepped =
		latest?.state === 'handedBack'
			? (latest.handBackSteps ?? [])
					.flatMap((s) => (s.cause === 'tripwire' ? (s.tripwires ?? []) : []))
					.find((t) => t.file === input.file)
			: undefined;
	if (stepped === undefined)
		return {
			status: 409,
			body: { ok: false, why: 'the last build asks nothing of this file; open the page again' }
		};
	return {
		entry: {
			kind: 'tripwireCall',
			file: input.file,
			content: stepped.content,
			call: input.call,
			by,
			at,
			feature
		}
	};
}

// Who makes a call from the page: the person the page runs as, as the machine names them
export function caller(env: Readonly<Record<string, string | undefined>> = process.env): string {
	const named = env.USER ?? env.USERNAME;
	if (named !== undefined && named !== '') return named;
	try {
		return userInfo().username;
	} catch {
		return 'a person at this machine';
	}
}

// What a call did, in the words the page says beside it
export const CALL_DONE: Readonly<Record<TripwireCall, string>> = {
	keep: 'Kept: the next build raises no Tripwire for it while it stays as it is.',
	undo: 'Undo asked: the next build puts it back as the base has it, before anything else.'
};
