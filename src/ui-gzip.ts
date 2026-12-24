// What `nightjar ui` sends, gzipped for a browser that takes it: a page is about 600 KB and each live update about 200 KB of repeating markup, which matters where the page is read over a phone's connection (docs/articles/phone.md) and costs a few milliseconds where it is not.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { constants, createGzip, gzip } from 'node:zlib';
import type { StreamResponse } from './ui-streams.js';

// `gzip` or `*` in the header, unless given a weight of zero
function takesGzip(req: IncomingMessage): boolean {
	const weights = new Map<string, number>();
	for (const part of (req.headers['accept-encoding'] ?? '').split(',')) {
		const [name = '', ...params] = part.split(';').map((p) => p.trim().toLowerCase());
		const q = params.find((p) => p.startsWith('q='));
		weights.set(name, q === undefined ? 1 : Number(q.slice(2)));
	}
	return (weights.get('gzip') ?? weights.get('*') ?? 0) > 0;
}

/** Answers with a whole text, gzipped where the browser takes it; a HEAD gets the same headers and no text. */
export function sendText(
	req: IncomingMessage,
	res: ServerResponse,
	status: number,
	headers: Readonly<Record<string, string>>,
	text: string
): void {
	const plain = { ...headers, vary: 'accept-encoding' };
	if (!takesGzip(req)) {
		res.writeHead(status, plain).end(req.method === 'HEAD' ? undefined : text);
		return;
	}
	const packed = { ...plain, 'content-encoding': 'gzip' };
	if (req.method === 'HEAD') {
		res.writeHead(status, packed).end();
		return;
	}
	gzip(text, { level: constants.Z_BEST_SPEED }, (error, body) => {
		if (error === null) res.writeHead(status, packed).end(body);
		else res.writeHead(status, plain).end(text);
	});
}

/** The response a live stream writes to: the response itself, or one that gzips each write and sends it at once. Its backpressure is the browser's: a browser that stops reading fills the response, then the gzip, whose `write` then says so (src/ui-streams.ts). */
export function streamTo(req: IncomingMessage, res: ServerResponse): StreamResponse {
	if (!takesGzip(req)) return res;
	const packed = createGzip({ level: constants.Z_BEST_SPEED });
	// the browser left: nothing more is packed for it
	res.on('close', () => packed.destroy());
	packed.on('error', () => res.destroy());
	return {
		writeHead(status, headers) {
			res.writeHead(status, { ...headers, 'content-encoding': 'gzip', vary: 'accept-encoding' });
			packed.pipe(res);
		},
		write(chunk) {
			const taken = packed.write(chunk);
			// without a flush the gzip would hold the update's end until the next one
			packed.flush(constants.Z_SYNC_FLUSH);
			return taken;
		},
		end() {
			packed.end();
		},
		get writableNeedDrain() {
			return packed.writableNeedDrain;
		},
		on(event, listener) {
			if (event === 'close') res.on('close', listener);
			else packed.on('drain', listener);
		}
	};
}
