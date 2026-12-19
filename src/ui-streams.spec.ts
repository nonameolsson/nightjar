import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { pageStreams, type StreamResponse } from './ui-streams.js';
import { viewPatch, viewPatched } from './view-patch.js';

// A response whose client can stop reading: while it does, what is written is held (as Node holds it) and `write` says so, until the client reads again and the response drains.
class SlowResponse implements StreamResponse {
	reading = true;
	ended = false;
	writableNeedDrain = false;
	// what the client has read, and what the response holds for a client that is not reading
	readonly received: string[] = [];
	readonly held: string[] = [];
	private readonly events = new EventEmitter();
	writeHead() {
		return this;
	}
	write(chunk: string) {
		if (this.reading) {
			this.received.push(chunk);
			return true;
		}
		this.held.push(chunk);
		this.writableNeedDrain = true;
		return false;
	}
	end() {
		this.ended = true;
	}
	on(event: 'close' | 'drain', listener: () => void) {
		this.events.on(event, listener);
		return this;
	}
	stopReading() {
		this.reading = false;
	}
	// the client reads what is held, and the response drains
	read() {
		this.reading = true;
		this.received.push(...this.held.splice(0));
		this.writableNeedDrain = false;
		this.events.emit('drain');
	}
	close() {
		this.events.emit('close');
	}
	get heldBytes() {
		return this.held.reduce((sum, chunk) => sum + chunk.length, 0);
	}
}

// a page's text, as it is sent: `data: <JSON string>`
const panelsOf = (chunk: string | undefined) =>
	z.string().parse(JSON.parse((chunk ?? '').replace(/^data: /, '')));

// a drawing of about 10 KB that changes with `n`
const drawing = (n: number) => `<p>${String(n)}</p>${'x'.repeat(10_000)}`;

describe('the live streams of nightjar ui', () => {
	it('holds one update for a client that stops reading, however many refreshes come', () => {
		const { listen, refresh } = pageStreams();
		let n = 0;
		let drawn = 0;
		const res = new SlowResponse();
		listen(res, '/', () => {
			drawn += 1;
			return drawing(n);
		});
		res.stopReading();
		for (let i = 1; i <= 200; i += 1) {
			n = i;
			refresh();
		}
		// the first update that found it backed up is held; the 199 after it are not written, nor drawn for it
		expect(res.held).toHaveLength(1);
		expect(res.heldBytes).toBeLessThan(drawing(200).length * 1.1);
		expect(drawn).toBe(2);
	});

	it('sends the latest drawing, and only that, once the client reads again', () => {
		const { listen, refresh } = pageStreams();
		let n = 0;
		const res = new SlowResponse();
		listen(res, '/', () => drawing(n));
		res.stopReading();
		for (let i = 1; i <= 20; i += 1) {
			n = i;
			refresh();
		}
		res.read();
		// what it was already held, then the latest drawing: not the 18 between
		expect(res.received).toHaveLength(3);
		expect(panelsOf(res.received[1])).toBe(drawing(1));
		expect(panelsOf(res.received[2])).toBe(drawing(20));
		// and it is current: nothing more to send until the drawing changes
		refresh();
		expect(res.received).toHaveLength(3);
		n = 21;
		refresh();
		expect(panelsOf(res.received[3])).toBe(drawing(21));
	});

	it('gets the next drawing where it stopped reading before it was sent one', () => {
		const { listen, refresh } = pageStreams();
		let n = 0;
		const res = new SlowResponse();
		res.stopReading();
		listen(res, '/', () => drawing(n));
		// the first drawing itself found it backed up
		expect(res.held).toHaveLength(1);
		for (let i = 1; i <= 5; i += 1) {
			n = i;
			refresh();
		}
		expect(res.held).toHaveLength(1);
		res.read();
		expect(res.received.map(panelsOf)).toEqual([drawing(0), drawing(5)]);
	});

	it('draws nothing on a drain that follows no skipped refresh', () => {
		const { listen, refresh } = pageStreams();
		let n = 0;
		let drawn = 0;
		const res = new SlowResponse();
		listen(res, '/', () => {
			drawn += 1;
			return drawing(n);
		});
		// an update too large for the response's buffer: `write` says false, and the client reads it before the next refresh
		res.stopReading();
		n = 1;
		refresh();
		expect(drawn).toBe(2);
		res.read();
		expect(drawn).toBe(2);
		expect(res.received.map(panelsOf)).toEqual([drawing(0), drawing(1)]);
		// the next refresh draws and sends as before
		n = 2;
		refresh();
		expect(drawn).toBe(3);
		expect(res.received.map(panelsOf)).toEqual([drawing(0), drawing(1), drawing(2)]);
	});

	it('sends a client that reads normally each changed drawing once', () => {
		const { listen, refresh } = pageStreams();
		let n = 0;
		const res = new SlowResponse();
		listen(res, '/', () => drawing(n));
		refresh();
		expect(res.received).toHaveLength(1);
		for (let i = 1; i <= 3; i += 1) {
			n = i;
			refresh();
			refresh();
		}
		expect(res.received.map(panelsOf)).toEqual([drawing(0), drawing(1), drawing(2), drawing(3)]);
	});

	it('draws a page once for the clients that share it, and does not hold a reader back for one that is not reading', () => {
		const { listen, refresh } = pageStreams();
		let n = 0;
		let drawn = 0;
		const draw = () => {
			drawn += 1;
			return drawing(n);
		};
		const stalled = new SlowResponse();
		const reader = new SlowResponse();
		listen(stalled, '/', draw);
		listen(reader, '/', draw);
		stalled.stopReading();
		drawn = 0;
		n = 1;
		refresh();
		// the stalled one found it backed up on its first write; the reader got the same drawing
		expect(drawn).toBe(1);
		n = 2;
		refresh();
		expect(reader.received.map(panelsOf)).toEqual([drawing(0), drawing(1), drawing(2)]);
		expect(stalled.held.map(panelsOf)).toEqual([drawing(1)]);
	});

	it('forgets a client that closes at once', () => {
		const { listen, refresh } = pageStreams();
		let drawn = 0;
		const res = new SlowResponse();
		listen(res, '/', () => {
			drawn += 1;
			return String(drawn);
		});
		res.close();
		refresh();
		expect(drawn).toBe(1);
		expect(res.received).toHaveLength(1);
		// a drain after it closed sends nothing
		res.read();
		expect(res.received).toHaveLength(1);
	});

	describe('a Session stream, whose drawings are patches', () => {
		const viewOf = (n: number) =>
			Array.from(
				{ length: 50 },
				(_, i) => `<li id="line-${String(i)}">${i === n % 50 ? String(n) : 'same'}</li>`
			).join('\n');
		// what `streamSession` does: each drawing is a patch of the view the stream last drew, and the stream ends once the Session has
		const session = () => {
			const state = { view: viewOf(0), ended: false };
			let sent = '';
			let done = false;
			let previous = '';
			const render = () => {
				done = state.ended;
				if (previous !== '' && state.view === sent && !done) return previous;
				const view = viewPatch(sent, state.view);
				sent = state.view;
				previous = JSON.stringify({ view, done });
				return previous;
			};
			return { state, render, over: () => done };
		};
		const parse = z.object({ view: z.array(z.union([z.number(), z.string()])), done: z.boolean() });
		// the view the client has made of what it read, as the page does
		const viewRead = (res: SlowResponse) =>
			res.received.reduce(
				(view, chunk) =>
					viewPatched(view, parse.parse(JSON.parse(chunk.replace(/^data: /, ''))).view),
				''
			);

		it('sends a backed-up client a patch that applies to the view it last received', () => {
			const { listen, refresh } = pageStreams();
			const watched = session();
			const res = new SlowResponse();
			listen(res, '/sessions/s#0', watched.render, { over: watched.over, json: true });
			watched.state.view = viewOf(1);
			refresh();
			expect(viewRead(res)).toBe(viewOf(1));
			res.stopReading();
			// four changes while it reads nothing: the first is held, the others are not drawn
			for (let n = 2; n <= 5; n += 1) {
				watched.state.view = viewOf(n);
				refresh();
			}
			expect(res.held).toHaveLength(1);
			res.read();
			expect(viewRead(res)).toBe(viewOf(5));
			// and it goes on from there
			watched.state.view = viewOf(6);
			refresh();
			expect(viewRead(res)).toBe(viewOf(6));
		});

		it('still delivers the last update, and ends the response, of a Session that ends while its client is backed up', () => {
			const { listen, refresh } = pageStreams();
			const watched = session();
			const res = new SlowResponse();
			listen(res, '/sessions/s#0', watched.render, { over: watched.over, json: true });
			res.stopReading();
			watched.state.view = viewOf(1);
			refresh();
			watched.state.view = viewOf(2);
			watched.state.ended = true;
			refresh();
			// it ends when it is sent its last, not before
			expect(res.ended).toBe(false);
			res.read();
			const last = parse.parse(JSON.parse((res.received.at(-1) ?? '').replace(/^data: /, '')));
			expect(last.done).toBe(true);
			expect(viewRead(res)).toBe(viewOf(2));
			expect(res.ended).toBe(true);
			// nothing is sent after it
			const count = res.received.length;
			refresh();
			expect(res.received).toHaveLength(count);
		});

		it('ends the response of a Session that ends while its client reads', () => {
			const { listen, refresh } = pageStreams();
			const watched = session();
			const res = new SlowResponse();
			listen(res, '/sessions/s#0', watched.render, { over: watched.over, json: true });
			watched.state.ended = true;
			refresh();
			expect(res.ended).toBe(true);
			expect(parse.parse(JSON.parse((res.received.at(-1) ?? '').replace(/^data: /, ''))).done).toBe(
				true
			);
		});
	});
});
