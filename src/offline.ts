// A fault that says the machine could not reach a host, as the page shows it: what failed, then "no connection to" the host, in place of the request's address and the dialer's words. Any other fault stays as it is.

// gh's and az's dialer, Node's lookup codes, and a line cut short after "dial tcp"
const LOST =
	/network is unreachable|no such host|connection refused|connection reset|TLS handshake timeout|ENOTFOUND|EAI_AGAIN|ENETUNREACH|EHOSTUNREACH|ECONNREFUSED|ECONNRESET|ETIMEDOUT|i\/o timeout|dial tcp/i;

// the words offlineWords puts in place of the dialer's
const SAID = /(?:^|: )no connection to /;

// Whether a fault says the machine could not reach a host, in the dialer's words or in offlineWords': a passing fault, which a later try may get past.
export const isOffline = (why: string): boolean => LOST.test(why) || SAID.test(why);

// where the words about the request begin: Go's `Get "https://…"`, or the dialer and the lookup when no request is named
const REQUEST =
	/(?:^|: )(?:(?:GET|POST|PUT|PATCH|DELETE|HEAD|Get|Post|Put|Patch|Delete|Head) "|dial tcp|getaddrinfo|lookup )/;

export function offlineWords(why: string): string {
	if (!LOST.test(why)) return why;
	const at = REQUEST.exec(why);
	const what = at === null ? '' : why.slice(0, at.index);
	const host = /https?:\/\/([^/"\s:]+)/.exec(why)?.[1];
	const lost = host === undefined ? 'no connection to the network' : `no connection to ${host}`;
	return what === '' ? lost : `${what}: ${lost}`;
}
