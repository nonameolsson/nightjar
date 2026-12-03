// A gh that sends each plain read's last ETag back: GitHub answers 304 when nothing changed, and a 304 costs no rate limit.
import type { Run } from '../git.js';
import type { GhRunner } from './api.js';

// enough for every list and pull request a page polls; the oldest read is forgotten first
const MAX_KEPT = 1000;

interface Kept {
	readonly etag: string;
	readonly body: string;
}

interface Answer {
	readonly status: number;
	readonly etag: string | undefined;
	readonly body: string;
}

// `gh api -i` prints the status line and headers, a blank line, then the body
function split(out: string): Answer | null {
	const end = /\r?\n\r?\n/.exec(out);
	if (end === null) return null;
	const head = out.slice(0, end.index);
	const status = /^HTTP\/\S+ (\d{3})/.exec(head)?.[1];
	if (status === undefined) return null;
	const etag = /^etag:\s*(.+?)\s*$/im.exec(head)?.[1];
	return { status: Number(status), etag, body: out.slice(end.index + end[0].length) };
}

// a GET of one path, with no method, field or header of its own
const plainRead = (args: readonly string[]): string | null => {
	const [command, path, ...rest] = args;
	if (command !== 'api' || path === undefined || rest.length > 0) return null;
	if (path.startsWith('-') || path === 'graphql') return null;
	return path;
};

export function conditionalGh(gh: GhRunner): GhRunner {
	const kept = new Map<string, Kept>();
	return async (args) => {
		const path = plainRead(args);
		if (path === null) return gh(args);
		const before = kept.get(path);
		const asked = before === undefined ? [] : ['-H', `If-None-Match: ${before.etag}`];
		const got = await gh(['api', '-i', ...asked, path]);
		const answer = split(got.out);
		if (answer === null) return got;
		if (answer.status === 304 && before !== undefined) {
			return { ok: true, out: before.body, err: '', missing: false } satisfies Run;
		}
		kept.delete(path);
		if (got.ok && answer.etag !== undefined) {
			kept.set(path, { etag: answer.etag, body: answer.body });
			if (kept.size > MAX_KEPT) kept.delete(kept.keys().next().value ?? path);
		}
		return { ...got, out: answer.body };
	};
}
