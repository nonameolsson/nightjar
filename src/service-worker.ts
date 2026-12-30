// The one service worker of `nightjar ui` (docs/adr/0074), which a browser keeps so that it can show a Notification with the page closed. It shows the Notification and opens its path on a tap. It listens for no request, so every page still comes from the server as it is now (docs/adr/0032), and it caches nothing.
// It is typed here, over the little of the browser it uses, and sent as its own source (`serverValues` in src/browser-script.ts): it uses nothing from outside itself.
import { serverValues } from './browser-script.js';

// At the root, as a service worker may open only what is under its own folder
export const SERVICE_WORKER_PATH = '/service-worker.js';

interface WorkerEvent {
	// keeps the worker alive until the work is done
	readonly waitUntil: (work: Promise<unknown>) => void;
}

interface WorkerWindow {
	readonly visibilityState: string;
	// null where the browser does not say which window it became
	readonly navigate: (url: string) => Promise<WorkerWindow | null>;
	readonly focus: () => Promise<unknown>;
}

// What the worker uses of a ServiceWorkerGlobalScope
export interface WorkerScope {
	readonly location: { readonly origin: string };
	readonly clients: {
		readonly claim: () => Promise<unknown>;
		readonly matchAll: (o: {
			readonly type: 'window';
			readonly includeUncontrolled: boolean;
		}) => Promise<readonly WorkerWindow[]>;
		readonly openWindow: (url: string) => Promise<unknown>;
	};
	readonly registration: {
		readonly showNotification: (title: string, options: object) => Promise<unknown>;
	};
	readonly skipWaiting: () => Promise<unknown>;
	addEventListener(type: 'install' | 'activate', heard: (event: WorkerEvent) => void): void;
	addEventListener(
		type: 'push',
		heard: (event: WorkerEvent & { readonly data: { json(): unknown } | null }) => void
	): void;
	addEventListener(
		type: 'notificationclick',
		heard: (
			event: WorkerEvent & {
				readonly notification: { readonly data: unknown; readonly close: () => void };
			}
		) => void
	): void;
}

// No function in it has a name: `npm run ui:dev` compiles a named one into a call of a helper the browser lacks
function serviceWorker(scope: WorkerScope): void {
	scope.addEventListener('install', (event) => event.waitUntil(scope.skipWaiting()));
	// a window opened before the worker is its own from here, so a tap can move it
	scope.addEventListener('activate', (event) => event.waitUntil(scope.clients.claim()));

	scope.addEventListener('push', (event) => {
		let sent: unknown = null;
		try {
			sent = event.data?.json();
		} catch {
			// a message that does not read is still shown, as a browser takes the permission away from a page that gets one and shows none
		}
		const said = new Map<string, unknown>(
			typeof sent === 'object' && sent !== null ? Object.entries(sent) : []
		);
		const [title, text, path, tag] = ['title', 'text', 'path', 'tag'].map((name) => {
			const value = said.get(name);
			return typeof value === 'string' && value !== '' ? value : undefined;
		});
		event.waitUntil(
			scope.registration.showNotification(title ?? 'Nightjar', {
				body: text ?? 'Open the page to see what needs you',
				icon: '/app-192.png',
				tag: tag ?? 'nightjar',
				// one that replaces an older one is news too
				renotify: true,
				data: path ?? '/'
			})
		);
	});

	scope.addEventListener('notificationclick', (event) => {
		event.notification.close();
		const { data } = event.notification;
		const { origin } = scope.location;
		const asked = new URL(typeof data === 'string' ? data : '/', origin);
		const url = asked.origin === origin ? asked.href : `${origin}/`;
		event.waitUntil(
			(async () => {
				const windows = await scope.clients.matchAll({ type: 'window', includeUncontrolled: true });
				const inSight = windows.filter((w) => w.visibilityState === 'visible');
				for (const window of [...inSight, ...windows.filter((w) => !inSight.includes(w))]) {
					let moved: WorkerWindow | null;
					try {
						// moved before it is focused: a browser lets one tap focus or open one window, and a window that will not move leaves that to the next
						moved = await window.navigate(url);
					} catch {
						continue;
					}
					await (moved ?? window).focus();
					return;
				}
				await scope.clients.openWindow(url);
			})()
		);
	});
}

export const SERVICE_WORKER = `${serverValues({ serviceWorker }).source}serviceWorker(self);\n`;
