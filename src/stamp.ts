// The record a text Nightjar copied into a repo carries: the release that wrote it and a hash of the text, so a later run can tell an untouched copy, which it may bring up to date, from one a person edited, which it leaves alone. The agent section (src/agent-file.ts) and the copied skills (src/skill-copies.ts) carry it.
import { createHash } from 'node:crypto';
import { isOlder, packageVersion, releaseOf } from './version.js';

// the release this Nightjar is, as a copy records it
export const runningRelease = () => releaseOf(packageVersion()) ?? packageVersion();

// the hash of a copy's text, line ends read as `\n`, so a file saved with other line ends is the same text
export const hashOf = (text: string) =>
	createHash('sha256').update(text.replace(/\r\n/g, '\n')).digest('hex').slice(0, 12);

// A copy as a file holds it: what its record says, the text the hash covers, and whether the copy's end is there.
export interface Recorded {
	readonly release: string | null;
	readonly hash: string | null;
	readonly body: string;
	readonly closed: boolean;
}

// How a copy stands against the record it carries: `untouched` when its text still hashes to what the record says, `edited` when it does not, `unmarked` when there is no record (an older release wrote it) or the copy's end is gone, so nothing can say whether it was edited.
export interface Standing {
	readonly kind: 'untouched' | 'edited' | 'unmarked';
	// the release the record names; null when it names none
	readonly release: string | null;
	// whether that release is older than the one running
	readonly older: boolean;
	// whether that release is newer than the one running, which must not rewrite it
	readonly newer: boolean;
	// for an unmarked copy, why: there is no release or hash, or the end is gone
	readonly unmarked: 'no-stamp' | 'no-end' | null;
}

export function standingOf(found: Recorded): Standing {
	const running = runningRelease();
	const newer = found.release !== null && isOlder(running, found.release);
	if (found.release === null || found.hash === null)
		return { kind: 'unmarked', release: found.release, older: true, newer, unmarked: 'no-stamp' };
	if (!found.closed)
		return {
			kind: 'unmarked',
			release: found.release,
			older: !newer,
			newer,
			unmarked: 'no-end'
		};
	return {
		kind: hashOf(found.body) === found.hash ? 'untouched' : 'edited',
		release: found.release,
		older: isOlder(found.release, running),
		newer,
		unmarked: null
	};
}
