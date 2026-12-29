// A push the Code host refused because it holds a secret (GLOSSARY.md: Cause *secret found*, docs/adr/0050): the Code host's own push protection found one. The adapter reads the refusal and throws this; the build loop catches it by type, as it catches a RateLimit, and never reads a Code host's words. It names each file and line the Code host gave and never the secret's value, so nothing it says leaks one.

// Where the Code host found a secret: a repo-relative file and its line, `null` when the Code host named none.
export interface SecretSpot {
	readonly file: string;
	readonly line: number | null;
}

// One spot as a person reads it: `src/a.ts:3`, or the file alone.
export const spotText = (spot: SecretSpot): string =>
	spot.line === null ? spot.file : `${spot.file}:${String(spot.line)}`;

export class SecretRefused extends Error {
	constructor(
		// the adapter's own words for the Code host, such as "GitHub"
		readonly host: string,
		// each place the Code host named; may be empty when it named none
		readonly spots: readonly SecretSpot[]
	) {
		super(
			`${host}'s push protection refused the push: it holds a secret${spots.length === 0 ? '' : ` (${spots.map(spotText).join(', ')})`}`
		);
		this.name = 'SecretRefused';
	}
}
