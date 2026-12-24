import { once } from 'node:events';
import { createServer, get, type IncomingMessage, type RequestListener } from 'node:http';
import { createGunzip, gunzipSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { sendText, streamTo } from './ui-gzip.js';
import { pageStreams } from './ui-streams.js';

const PAGE = '<p>Saved views</p>'.repeat(2000);
const closers: (() => void)[] = [];
afterEach(() => {
	for (const close of closers.splice(0)) close();
});

// asks a server of one handler, taking only what the header names: `fetch` would unpack the answer and hide how it came
async function ask(
	handler: RequestListener,
	accept?: string,
	method = 'GET'
): Promise<IncomingMessage> {
	const server = createServer(handler);
	server.listen(0, '127.0.0.1');
	await once(server, 'listening');
	closers.push(() => {
		server.closeAllConnections();
		server.close();
	});
	const address = server.address();
	if (address === null || typeof address === 'string') throw new Error('the server has no port');
	const { port } = address;
	const headers = accept === undefined ? {} : { 'accept-encoding': accept };
	return new Promise((resolve, reject) => {
		get({ host: '127.0.0.1', port, headers, method }, resolve).on('error', reject);
	});
}
async function body(res: IncomingMessage): Promise<Buffer> {
	const parts: Uint8Array[] = [];
	for await (const part of res) parts.push(z.instanceof(Uint8Array).parse(part));
	return Buffer.concat(parts);
}
const page: RequestListener = (req, res) => {
	sendText(req, res, 200, { 'content-type': 'text/html' }, PAGE);
};

describe('sendText', () => {
	it.each(['gzip', 'gzip, deflate, br', 'br;q=1.0, GZIP;q=0.5', '*'])(
		'packs the page for a browser that sends "%s"',
		async (accept) => {
			const res = await ask(page, accept);
			expect(res.headers['content-encoding']).toBe('gzip');
			expect(res.headers.vary).toBe('accept-encoding');
			const packed = await body(res);
			expect(packed.length).toBeLessThan(PAGE.length / 10);
			expect(gunzipSync(packed).toString()).toBe(PAGE);
		}
	);

	it.each([undefined, 'br', 'gzip;q=0', '*, gzip;q=0'])(
		'sends the page as it is to one that sends %s',
		async (accept) => {
			const res = await ask(page, accept);
			expect(res.headers['content-encoding']).toBeUndefined();
			expect((await body(res)).toString()).toBe(PAGE);
		}
	);

	it('answers a HEAD with the headers alone', async () => {
		const res = await ask(page, 'gzip', 'HEAD');
		expect(res.headers['content-encoding']).toBe('gzip');
		expect((await body(res)).length).toBe(0);
	});
});

describe('streamTo', () => {
	it('sends each packed update at once, and ends the stream after the last', async () => {
		const streams = pageStreams();
		let drawn = 'first';
		const res = await ask((req, response) => {
			streams.listen(streamTo(req, response), '/', () => drawn, { over: () => drawn === 'last' });
		}, 'gzip');
		expect(res.headers['content-type']).toBe('text/event-stream');
		expect(res.headers['content-encoding']).toBe('gzip');
		const read = res.pipe(createGunzip())[Symbol.asyncIterator]();
		const next = async () => String((await read.next()).value);
		expect(await next()).toBe('data: "first"\n\n');
		drawn = 'last';
		streams.refresh();
		expect(await next()).toBe('data: "last"\n\n');
		expect((await read.next()).done).toBe(true);
	});

	it('holds back the updates of a browser that stops reading, and sends it the latest once it reads again', async () => {
		const streams = pageStreams();
		let drawings = 0;
		// text that does not pack, so the connection fills as it does with a real page's updates over hours
		const noise = () =>
			Array.from({ length: 60_000 }, () => Math.random().toString(36).slice(2, 12)).join('');
		let drawn = noise();
		const res = await ask((req, response) => {
			streams.listen(streamTo(req, response), '/', () => {
				drawings += 1;
				return drawn;
			});
		}, 'gzip');
		res.pause();
		for (let i = 0; i < 60; i += 1) {
			drawn = noise();
			streams.refresh();
			await new Promise((resolve) => setTimeout(resolve, 5));
		}
		// a client that is behind is not drawn for, so far fewer were drawn than asked
		expect(drawings).toBeLessThan(45);
		drawn = 'the latest';
		streams.refresh();
		let text = '';
		for await (const part of res.pipe(createGunzip())) {
			text = (text + String(part)).slice(-200);
			if (text.endsWith('data: "the latest"\n\n')) break;
		}
		expect(text).toContain('data: "the latest"');
	});
});
