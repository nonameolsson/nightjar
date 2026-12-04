// A Rate limit (GLOSSARY.md): the Tracker or the Code host refused a call because the person's quota of requests ran out. Each adapter throws it in its own words; the build loop and the Queue catch it by type and pause the run, never naming a host.
export class RateLimit extends Error {
	constructor(
		// the adapter's own words for the limit, such as "GitHub's rate limit"
		readonly why: string,
		// when the limit lifts, in epoch milliseconds; left out when the host did not say
		readonly resetsAt?: number
	) {
		super(why);
		this.name = 'RateLimit';
	}
}
