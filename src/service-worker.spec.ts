// The service worker as a browser runs it, from the text the page serves: what it shows of a push, where a tap goes, and that it listens for nothing else.
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { SERVICE_WORKER } from './service-worker.js';

const ORIGIN = 'https://box.tail1.ts.net';

interface Shown {
	readonly title: string;
	readonly options: Readonly<Record<string, unknown>>;
}

// A browser with these windows of the page open, each by whether it is in sight and whether it can be moved
function browser(
	...open: { readonly url: string; readonly seen?: boolean; readonly stuck?: boolean }[]
) {
	const heard = new Map<string, (event: object) => void>();
	const shown: Shown[] = [];
	const opened: string[] = [];
	const windows = open.map((w) => ({ ...w, focused: false }));
	const scope = {
		location: { origin: ORIGIN },
		addEventListener: (type: string, act: (event: object) => void) => heard.set(type, act),
		skipWaiting: vi.fn(() => Promise.resolve()),
		registration: {
			showNotification: (title: string, options: Shown['options']) => {
				shown.push({ title, options });
				return Promise.resolve();
			}
		},
		clients: {
			claim: vi.fn(() => Promise.resolve()),
			matchAll: () =>
				Promise.resolve(
					windows.map((w) => ({
						visibilityState: w.seen === true ? 'visible' : 'hidden',
						navigate: (url: string) => {
							if (w.stuck === true) return Promise.reject(new TypeError('not this worker’s'));
							w.url = url;
							return Promise.resolve(null);
						},
						focus: () => {
							w.focused = true;
							return Promise.resolve();
						}
					}))
				),
			openWindow: (url: string) => {
				opened.push(url);
				return Promise.resolve(null);
			}
		}
	};
	runInNewContext(SERVICE_WORKER, { self: scope, URL });
	const send = async (type: string, event: object = {}) => {
		const work: Promise<unknown>[] = [];
		heard.get(type)?.({ ...event, waitUntil: (p: Promise<unknown>) => work.push(p) });
		await Promise.all(work);
	};
	const close = vi.fn();
	return {
		scope,
		heard,
		shown,
		opened,
		windows,
		send,
		close,
		push: (json: () => unknown) => send('push', { data: { json } }),
		tap: (path: unknown) => send('notificationclick', { notification: { data: path, close } })
	};
}

describe('the service worker', () => {
	it('answers no request for the page: it listens for a push, a tap and its own start alone', async () => {
		const b = browser();
		expect([...b.heard.keys()].sort()).toEqual([
			'activate',
			'install',
			'notificationclick',
			'push'
		]);
		await b.send('install');
		await b.send('activate');
		expect(b.scope.skipWaiting).toHaveBeenCalled();
		expect(b.scope.clients.claim).toHaveBeenCalled();
	});

	it('shows a push by its title, text and tag', async () => {
		const b = browser();
		await b.push(() => ({
			title: 'Review the draft',
			text: '#42 Export an issue as CSV',
			path: '/features/42',
			tag: 't42'
		}));
		expect(b.shown).toHaveLength(1);
		expect(b.shown[0]).toMatchObject({
			title: 'Review the draft',
			options: { body: '#42 Export an issue as CSV', tag: 't42', data: '/features/42' }
		});
	});

	it('still shows a push it cannot read, as a browser asks of every one', async () => {
		const b = browser();
		await b.push(() => {
			throw new SyntaxError('not JSON');
		});
		await b.send('push', { data: null });
		await b.push(() => ({ title: 7 }));
		expect(b.shown.map((s) => s.title)).toEqual(['Nightjar', 'Nightjar', 'Nightjar']);
		expect(b.shown[0]?.options.data).toBe('/');
	});

	it('opens the path on the address the device uses, in the page’s own window where one is open, the one in sight first', async () => {
		const b = browser({ url: `${ORIGIN}/` }, { url: `${ORIGIN}/docs`, seen: true });
		await b.tap('/features/42');
		expect(b.windows).toEqual([
			{ url: `${ORIGIN}/`, focused: false },
			{ url: `${ORIGIN}/features/42`, seen: true, focused: true }
		]);
		expect(b.opened).toEqual([]);
		expect(b.close).toHaveBeenCalled();
	});

	it('opens a window where none is open, or none can be moved', async () => {
		const none = browser();
		await none.tap('/features/42');
		expect(none.opened).toEqual([`${ORIGIN}/features/42`]);
		const stuck = browser({ url: `${ORIGIN}/`, seen: true, stuck: true });
		await stuck.tap('/settings#notifications');
		expect(stuck.opened).toEqual([`${ORIGIN}/settings#notifications`]);
		expect(stuck.windows[0]?.focused).toBe(false);
	});

	it('never leaves the page’s own address', async () => {
		for (const path of ['https://evil.example/a', '//evil.example/a', undefined]) {
			const b = browser();
			await b.tap(path);
			expect(b.opened).toEqual([`${ORIGIN}/`]);
		}
	});
});
