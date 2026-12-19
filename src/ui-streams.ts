// The live streams of `nightjar ui`: each page that listens is a client, sent its drawing again whenever it changes. A client that stops reading (a background tab the browser froze, a stalled connection) holds one update, however long it stops: Node buffers every write it is not read, so nothing more is written until the response drains, and then only the latest drawing.

/** The part of a server response a stream uses; Node's `ServerResponse` is one. */
export interface StreamResponse {
	writeHead(status: number, headers: Record<string, string>): unknown;
	/** false when the client has not read what it was sent and the response holds it */
	write(chunk: string): boolean;
	end(): unknown;
	readonly writableNeedDrain: boolean;
	on(event: 'close' | 'drain', listener: () => void): unknown;
}

/** How a page listens: `over` says its last update has been drawn, after which it ends; `json` says `render` gives JSON already, not text to encode. */
export interface ListenHow {
	over?: () => boolean;
	json?: boolean;
}

interface Client {
	// what it shows: drawn once per refresh for all its listeners that share it
	readonly key: string;
	readonly render: () => string;
	readonly over: (() => boolean) | undefined;
	readonly json: boolean;
	// what it was sent last
	last: string;
	// it has not read its last update: nothing more is written until its response drains
	backedUp: boolean;
}

/** The streams of one page server. */
export interface Streams {
	/** Opens a stream on a response and sends the first drawing. */
	listen: (res: StreamResponse, key: string, render: () => string, how?: ListenHow) => void;
	/** Sends each client its drawing again where it changed. A client that is backed up is skipped, and gets the latest drawing once it reads again. */
	refresh: () => void;
}

const frame = (panels: string, json: boolean) =>
	`data: ${json ? panels : JSON.stringify(panels)}\n\n`;

export function pageStreams(): Streams {
	const clients = new Map<StreamResponse, Client>();
	// draws for one client and sends it when it changed
	const push = (res: StreamResponse, client: Client, drawn: Map<string, string>) => {
		if (client.backedUp || res.writableNeedDrain) {
			client.backedUp = true;
			return;
		}
		// a Session stream's drawing is a patch against what it sent last, so it is drawn only when it is to be sent: the one a backed-up client gets is a patch against what it last received
		const now = drawn.get(client.key) ?? client.render();
		drawn.set(client.key, now);
		if (now === client.last) return;
		client.last = now;
		if (!res.write(frame(now, client.json))) client.backedUp = true;
		// the last update is written before the response ends, so a client that is behind still gets it
		if (client.over?.() === true) {
			clients.delete(res);
			res.end();
		}
	};
	return {
		listen(res, key, render, how = {}) {
			res.writeHead(200, {
				'content-type': 'text/event-stream',
				'cache-control': 'no-store'
			});
			const first = render();
			const json = how.json === true;
			const taken = res.write(frame(first, json));
			if (how.over?.() === true) {
				res.end();
				return;
			}
			const client: Client = { key, render, over: how.over, json, last: first, backedUp: !taken };
			clients.set(res, client);
			res.on('close', () => clients.delete(res));
			res.on('drain', () => {
				if (!clients.has(res)) return;
				client.backedUp = false;
				push(res, client, new Map());
			});
		},
		refresh() {
			const drawn = new Map<string, string>();
			for (const [res, client] of clients) push(res, client, drawn);
		}
	};
}
