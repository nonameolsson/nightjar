// Reads what `git push` printed when GitHub's push protection refused it for a secret. It is the one place Nightjar sorts a push failure by what the Code host said and not by git (docs/adr/0010, 0050), and it stays inside the adapter: the caller gets a SecretRefused.
import type { SecretSpot } from '../secret-refused.js';

// GitHub's rule-violation answer (GH013) whose rule is secret scanning's push protection; a refusal on another rule, such as a protected branch, is not this one.
const PROTECTION = /GH013[\s\S]*(?:push protection|cannot contain secrets)/i;

// A place GitHub names under "locations:", as `path: src/a.ts:3`, behind the `remote:` git puts on each line.
const LOCATION = /^(?:remote:)?\s*path:\s*(.+?)\s*$/;

// The files and lines push protection named, or null when `err` is not its refusal. A refusal that names none gives an empty list. Only the `path:` lines are read, so no secret type, commit or value is carried out of it (GitHub does not print the value).
export function secretSpots(err: string): SecretSpot[] | null {
	if (!PROTECTION.test(err)) return null;
	const spots: SecretSpot[] = [];
	for (const text of err.split('\n')) {
		const path = LOCATION.exec(text.trim())?.[1];
		if (path === undefined) continue;
		const at = /^(.*):(\d+)$/.exec(path);
		const spot: SecretSpot =
			at?.[1] === undefined || at[2] === undefined
				? { file: path, line: null }
				: { file: at[1], line: Number(at[2]) };
		if (!spots.some((s) => s.file === spot.file && s.line === spot.line)) spots.push(spot);
	}
	return spots;
}
