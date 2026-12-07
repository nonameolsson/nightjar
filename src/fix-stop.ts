// Why the fix rounds ended with the check still red: one cause from a closed set, which the build loop hands to the draft, the Status note and the Logbook alike. A new cause is one more name in STOP_CAUSES and one more sentence in CAUSE_TEXT; TypeScript fails on the second until it is written.

// not view-text's: the Logbook's schema imports this file, and the Logbook sits below the views
const dollars = (usd: number) => `$${usd.toFixed(2)}`;

export const STOP_CAUSES = ['money cap', 'round count', 'same failure'] as const;

export type StopCause = (typeof STOP_CAUSES)[number];

// What ended the fix rounds, with the numbers every sentence about it draws on.
export interface FixStop {
	readonly cause: StopCause;
	// the fix rounds that began before it, one that gave up too
	readonly rounds: number;
	// the most fix rounds the work may have
	readonly limit: number;
	// what the whole piece of work had spent, and the most it may spend
	readonly spent: number;
	readonly cap: number;
}

const ofRounds = (s: FixStop) => `${String(s.rounds)} of ${String(s.limit)} fix rounds`;

// How each cause says what stopped the rounds, with the rounds that ran of the limit, so a person knows which limit to change.
const CAUSE_TEXT: Readonly<Record<StopCause, (stop: FixStop) => string>> = {
	'money cap': (s) =>
		`the money cap (${dollars(s.spent)} of ${dollars(s.cap)}) was reached after ${ofRounds(s)}`,
	'round count': (s) =>
		s.rounds >= s.limit
			? `Nightjar ran all ${String(s.limit)} fix rounds`
			: `Nightjar ran out of fix rounds after ${ofRounds(s)}`,
	// the last round left the failure the one before it left (src/gate.ts says what the same failure is), so another would likely leave it too
	'same failure': (s) =>
		`a fix round left the same failure as before, so Nightjar stopped after ${ofRounds(s)}`
};

// The cause as a clause, lower case and with no full stop: `the money cap ($14.00 of $15.00) was reached after 1 of 3 fix rounds`.
export const stopClause = (stop: FixStop): string => CAUSE_TEXT[stop.cause](stop);

// The cause as a sentence of its own.
export const stopSentence = (stop: FixStop): string => {
	const clause = stopClause(stop);
	return `${clause.charAt(0).toUpperCase()}${clause.slice(1)}.`;
};
