// The Notifications tab of the Settings page, from the press of its button in a browser to the message a device decrypts: src/browser/settings.ts over the page's own markup, its posts answered by the server's own answers, and a fake push service behind them. The posts are also made straight to the server, for what it refuses.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { IncomingHttpHeaders } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { HTMLElement, Window } from 'happy-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEVICES_MOST, deviceId, devicesPath, publicKeyNow, readDevices } from './devices.js';
import { FakePushService } from './fakes/push-service.js';
import { ownLogin } from './fakes/login.js';
import { SERVICE_WORKER_PATH } from './service-worker.js';
import { settingsPage, startUi, type Ui } from './ui.js';
import {
	DEVICE_TEST_PATH,
	deviceAnswer,
	DEVICES_BODY_MOST,
	DEVICES_PATH,
	deviceTestAnswer
} from './ui-notifications.js';
import { SETTINGS_SCRIPT } from './ui-settings.js';
import { tagOf, type PushAddress } from './web-push.js';

// the machine's own Claude login and its Pause never reach a page
ownLogin();

const NOW = new Date('2026-12-30T08:00:00.000Z');
const PORT = 4545;
const NAME = 'box.tail1.ts.net';
const HERE = { host: `127.0.0.1:${String(PORT)}`, origin: `http://127.0.0.1:${String(PORT)}` };
const AWAY = { host: NAME, origin: `https://${NAME}`, 'x-forwarded-for': '100.64.0.7' };
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Mobile Safari/604.1';

let home: string;
let root: string;
let service: FakePushService;
const windows: Window[] = [];
beforeEach(() => {
	home = mkdtempSync(join(tmpdir(), 'nightjar-ui-notify-home-'));
	root = mkdtempSync(join(tmpdir(), 'nightjar-ui-notify-repo-'));
	service = new FakePushService(() => NOW);
});
afterEach(async () => {
	await Promise.all(windows.splice(0).map((w) => w.happyDOM.close()));
	rmSync(home, { recursive: true, force: true });
	rmSync(root, { recursive: true, force: true });
});

const env = () => ({ HOME: home, XDG_CONFIG_HOME: home });
const devices = () => readDevices(env())?.devices ?? [];

const answer = async (
	path: string,
	body: unknown,
	headers: IncomingHttpHeaders = HERE,
	raw: string | null = JSON.stringify(body)
) =>
	(path === DEVICES_PATH ? deviceAnswer : deviceTestAnswer)({
		env: env(),
		headers: { 'sec-fetch-site': 'same-origin', 'user-agent': IPHONE, ...headers },
		port: PORT,
		allowHost: NAME,
		raw,
		now: NOW,
		push: service.post
	});
// a device added as the page's script adds one
const add = (more: object = {}, headers?: IncomingHttpHeaders) => {
	const key = publicKeyNow(env());
	return answer(DEVICES_PATH, { ...service.device({ signer: key }), key, ...more }, headers);
};

describe('POST /settings/devices', () => {
	it('keeps the device, by the name its browser goes by', async () => {
		const { status, body } = await add();
		expect([status, body.ok]).toEqual([200, true]);
		// the id the page knows it by is a digest, not its address
		expect(body.id).toMatch(/^[a-f0-9]{64}$/);
		expect(devices().map((d) => [d.name, d.added])).toEqual([['iPhone', NOW.toISOString()]]);
	});

	it('refuses, and keeps nothing of, a write from another site, one too large and one that is no device', async () => {
		for (const headers of [
			{ 'sec-fetch-site': 'cross-site' },
			{ origin: 'https://evil.example' },
			{ host: NAME, origin: 'https://evil.example' }
		])
			for (const path of [DEVICES_PATH, DEVICE_TEST_PATH])
				expect((await answer(path, {}, { ...HERE, ...headers })).status).toBe(403);
		for (const path of [DEVICES_PATH, DEVICE_TEST_PATH]) {
			expect((await answer(path, {}, HERE, null)).status).toBe(413);
			for (const raw of ['no', '{}', '[]', 'null'])
				expect((await answer(path, {}, HERE, raw)).status).toBe(400);
		}
		expect(existsSync(devicesPath(env()))).toBe(false);
	});

	it.each(['http://fcm.googleapis.com/fcm/send/a', 'https://evil.example/a'])(
		'refuses the address %s, and does not keep it or repeat it',
		async (address) => {
			const got = await add({ address });
			expect(got.status).toBe(422);
			expect(JSON.stringify(got.body)).not.toContain(address);
			expect(existsSync(devicesPath(env()))).toBe(false);
		}
	);

	it('refuses one more than the most devices', async () => {
		for (let i = 0; i < DEVICES_MOST; i++) expect((await add()).status).toBe(200);
		const { status, body } = await add();
		expect(status).toBe(409);
		expect(body.why).toContain(`${String(DEVICES_MOST)} devices are on already`);
		expect(devices()).toHaveLength(DEVICES_MOST);
	});
});

describe('through the --allow-host name', () => {
	it('adds a device and sends it a test', async () => {
		const { status, body } = await add({}, AWAY);
		expect(status).toBe(200);
		expect((await answer(DEVICE_TEST_PATH, { id: body.id }, AWAY)).status).toBe(200);
		expect(service.got).toHaveLength(1);
	});
});

// What a browser keeps between two visits to the page: the permission, the service worker and the address it gave for it
class StandInBrowser {
	permission: 'default' | 'granted' | 'denied' = 'default';
	// what the person presses when it asks
	willSay: 'default' | 'granted' | 'denied' = 'granted';
	asked = 0;
	registered: string[] = [];
	held: (PushAddress & { readonly key: string }) | null = null;
	// the addresses it gave up
	readonly dropped: string[] = [];

	readonly pushManager = {
		getSubscription: () =>
			Promise.resolve(this.held === null ? null : this.subscription(this.held)),
		subscribe: (o: { readonly applicationServerKey: string }) => {
			if (this.permission !== 'granted') return Promise.reject(new Error('not allowed'));
			const key = o.applicationServerKey;
			this.held = { ...service.device({ signer: key }), key };
			return Promise.resolve(this.subscription(this.held));
		}
	};

	private subscription({ address, p256dh, auth }: PushAddress) {
		return {
			endpoint: address,
			toJSON: () => ({ endpoint: address, keys: { p256dh, auth } }),
			unsubscribe: () => {
				this.dropped.push(address);
				this.held = null;
				return Promise.resolve(true);
			}
		};
	}

	// opens Settings in it, as the server draws the page now
	open(markup = settingsPage(root, env())) {
		const window = new Window({
			url: `http://127.0.0.1:${String(PORT)}/settings#notifications`,
			settings: { enableJavaScriptEvaluation: true }
		});
		windows.push(window);
		const doc = window.document;
		const drawn = new Window();
		windows.push(drawn);
		drawn.document.write(markup);
		doc.body.innerHTML = drawn.document.querySelector('main')?.innerHTML ?? '';
		const registration = { pushManager: this.pushManager };
		const worker = {
			getRegistration: () =>
				Promise.resolve(this.registered.length === 0 ? undefined : registration),
			register: (path: string) => {
				this.registered.push(path);
				return Promise.resolve(registration);
			},
			ready: Promise.resolve(registration)
		};
		Object.defineProperty(window.navigator, 'serviceWorker', { value: worker });
		const fetch = async (path: string, init: { body: string }) => {
			const got = await answer(path, JSON.parse(init.body));
			return {
				ok: got.status < 400,
				status: got.status,
				json: () => Promise.resolve(JSON.parse(JSON.stringify(got.body)))
			};
		};
		Object.assign(window, {
			fetch,
			crypto,
			PushManager: this.pushManager,
			Notification: {
				requestPermission: () => {
					this.asked += 1;
					if (this.permission === 'default') this.permission = this.willSay;
					return Promise.resolve(this.permission);
				}
			}
		});
		window.eval(SETTINGS_SCRIPT.source);
		const find = (selector: string): HTMLElement => {
			const found = doc.querySelector(selector);
			if (found instanceof HTMLElement) return found;
			throw new Error(`no ${selector}`);
		};
		const state = () => find('[data-notify-state]').textContent;
		const said = () => find('[data-notify-said]').textContent;
		return {
			state,
			said,
			window,
			on: find('[data-notify-on]'),
			test: find('[data-notify-test]'),
			// the page, opened here at the tab an address names
			panel: find('#notifications-panel'),
			says: (words: string) => vi.waitFor(() => expect(said()).toContain(words)),
			stands: (words: string) => vi.waitFor(() => expect(state()).toContain(words))
		};
	}
}

const ON = 'Notifications are on for this device.';
const OFF = 'Notifications are off for this device.';

describe('the Notifications tab in the browser', () => {
	it('asks the browser for permission on the press, and nothing before it', async () => {
		const phone = new StandInBrowser();
		const page = phone.open();
		expect(page.panel.hidden).toBe(false);
		await page.stands(OFF);
		expect(page.on.textContent).toBe('Notify me on this device');
		expect(page.test.hidden).toBe(true);
		expect(phone.asked).toBe(0);
		expect(phone.registered).toEqual([]);
		page.on.click();
		await page.says('Turned on.');
		expect(phone.asked).toBe(1);
		expect(phone.registered).toEqual([SERVICE_WORKER_PATH]);
	});

	it('says this device is on once allowed, after a reload too, and on no other device', async () => {
		const phone = new StandInBrowser();
		const page = phone.open();
		page.on.click();
		await page.stands(ON);
		expect(page.on.hidden).toBe(true);
		// the pressed button is gone, so the keyboard is at the next one
		expect(page.window.document.activeElement).toBe(page.test);
		// the page drawn again reads the file again, as one a new `nightjar ui` draws does
		const again = phone.open();
		await again.stands(ON);
		expect(again.test.hidden).toBe(false);
		expect(phone.asked).toBe(1);
		await new StandInBrowser().open().stands(OFF);
	});

	it('leaves one device where it is turned on twice, from a page that did not know it was on', async () => {
		const phone = new StandInBrowser();
		const stale = settingsPage(root, env());
		const page = phone.open(stale);
		page.on.click();
		await page.says('Turned on.');
		const again = phone.open(stale);
		await again.stands(OFF);
		again.on.click();
		await again.says('Turned on.');
		expect(devices().map((d) => d.address)).toEqual([phone.held?.address]);
	});

	it('asks for its address again where Nightjar goes by another key than the page was drawn with', async () => {
		await add();
		const page = new StandInBrowser().open(
			settingsPage(root, env()).replaceAll(publicKeyNow(env()), `B${'A'.repeat(86)}`)
		);
		page.on.click();
		await page.says('Turned on.');
		page.test.click();
		await page.says('Sent.');
		expect(devices()).toHaveLength(2);
		expect(service.got).toHaveLength(1);
	});

	it('says so, and turns nothing on, when the person or the browser refuses', async () => {
		for (const willSay of ['denied', 'default'] as const) {
			const phone = new StandInBrowser();
			phone.willSay = willSay;
			const page = phone.open();
			page.on.click();
			await page.says('Not turned on: your browser');
			expect(page.on.hidden).toBe(false);
			expect(phone.registered).toEqual([]);
		}
		expect(existsSync(devicesPath(env()))).toBe(false);
	});

	it('gives the address up, and says why, where Nightjar does not keep it', async () => {
		for (let i = 0; i < DEVICES_MOST; i++) await add();
		const phone = new StandInBrowser();
		const page = phone.open();
		page.on.click();
		await page.says(`Not turned on: ${String(DEVICES_MOST)} devices are on already`);
		await page.stands(OFF);
		expect(phone.held).toBeNull();
	});

	it('offers no button in a browser that cannot', () => {
		const phone = new StandInBrowser();
		const markup = settingsPage(root, env());
		const window = new Window({ settings: { enableJavaScriptEvaluation: true } });
		windows.push(window);
		window.document.write(markup.replace(/<script[\s\S]*?<\/script>/g, ''));
		window.eval(SETTINGS_SCRIPT.source);
		expect(window.document.querySelector('[data-notify-state]')?.textContent).toContain(
			'cannot turn Notifications on'
		);
		expect(window.document.querySelectorAll('.set-notify button:not([hidden])')).toHaveLength(0);
		expect(phone.asked).toBe(0);
	});

	it('sends one message on Send a test, which the device reads as a title, a text, a path and a tag alone', async () => {
		const page = new StandInBrowser().open();
		page.on.click();
		await page.says('Turned on.');
		expect(service.posts).toEqual([]);
		page.test.click();
		await page.says('Sent.');
		expect(service.got.map((g) => g.message)).toEqual([
			{
				title: 'Notifications work',
				text: 'This is the test you sent from Nightjar.',
				path: '/settings#notifications',
				tag: tagOf('test')
			}
		]);
		expect(service.posts).toHaveLength(1);
	});

	it('shows why a test the push service refuses, or that cannot reach it, was not sent', async () => {
		const page = new StandInBrowser().open();
		page.on.click();
		await page.says('Turned on.');
		service.answers = { status: 403, text: '{"reason":"BadJwtToken"}' };
		page.test.click();
		await page.says('The test was not sent: Google’s push service refused it (403 BadJwtToken)');
		service.answers = 'unreachable';
		await vi.waitFor(() => expect(page.test.hasAttribute('aria-disabled')).toBe(false));
		page.test.click();
		await page.says('The test was not sent: could not reach Google’s push service (ENOTFOUND)');
		await page.stands(ON);
		// a redirect is refused like any other answer, and nothing is posted after it
		service.answers = { status: 307, text: '' };
		await vi.waitFor(() => expect(page.test.hasAttribute('aria-disabled')).toBe(false));
		page.test.click();
		await page.says('refused it (307)');
		expect(service.posts).toHaveLength(3);
	});

	it('turns the device off where its push service no longer knows it, and on again with a new address', async () => {
		const phone = new StandInBrowser();
		const page = phone.open();
		page.on.click();
		await page.says('Turned on.');
		const first = phone.held?.address ?? '';
		service.answers = 'gone';
		page.test.click();
		await page.says('no longer knows this device. Turn it on again');
		await page.stands(OFF);
		expect(devices()).toEqual([]);
		service.answers = 'take';
		await vi.waitFor(() => expect(page.on.hasAttribute('aria-disabled')).toBe(false));
		page.on.click();
		await page.says('Turned on.');
		expect(phone.dropped).toEqual([first]);
		expect(devices().map((d) => d.address)).toEqual([phone.held?.address]);
	});
});

describe('what is said of a device', () => {
	it('holds no address and no key of one, on the page, in an answer or in a log line', async () => {
		const lines: string[] = [];
		for (const way of ['log', 'error', 'warn'] as const)
			vi.spyOn(console, way).mockImplementation((...a: unknown[]) => void lines.push(a.join(' ')));
		try {
			const { body } = await add();
			const said = [JSON.stringify(body)];
			for (const answers of ['take', 'unreachable', { status: 400, text: '' }, 'gone'] as const) {
				service.answers = answers;
				said.push(settingsPage(root, env()));
				const [device] = devices();
				if (device !== undefined) {
					const got = await answer(DEVICE_TEST_PATH, { id: deviceId(device.address) });
					said.push(JSON.stringify(got.body));
				}
				const text = [...said, ...lines].join('\n');
				for (const secret of [
					device?.address,
					device?.p256dh,
					device?.auth,
					readDevices(env())?.keys.privateKey
				])
					if (secret !== undefined) expect(text).not.toContain(secret);
			}
			expect(said).toHaveLength(9);
		} finally {
			vi.restoreAllMocks();
		}
	});

	it('is a fault in the tab alone where the file does not read, with nothing of what it holds', () => {
		mkdirSync(join(home, 'nightjar'), { recursive: true });
		writeFileSync(devicesPath(env()), '{"keys":"SECRET-KEY"');
		const page = settingsPage(root, env());
		expect(page).toContain('Nightjar cannot read your devices');
		expect(page).not.toContain('SECRET-KEY');
		expect(page).toContain('data-set-form="person"');
		expect(readFileSync(devicesPath(env()), 'utf8')).toBe('{"keys":"SECRET-KEY"');
	});
});

describe('the server', () => {
	let ui: Ui | null = null;
	afterEach(async () => {
		await ui?.close();
		ui = null;
	});
	const open = async () => {
		ui = await startUi({
			root,
			port: 0,
			env: { ...process.env, ...env() },
			now: () => NOW,
			push: service.post
		});
		return `http://127.0.0.1:${String(ui.port)}`;
	};

	it('takes a device and a test, keeps it over a restart, and refuses another site and a body too large', async () => {
		let base = await open();
		const post = (path: string, body: object, headers: Record<string, string> = {}) =>
			fetch(`${base}${path}`, { method: 'POST', headers, body: JSON.stringify(body) });
		const key = publicKeyNow(env());
		const device = { ...service.device({ signer: key }), key };
		const evil = { origin: 'https://evil.example' };
		expect((await post(DEVICES_PATH, device, evil)).status).toBe(403);
		const large = { ...device, was: 'a'.repeat(DEVICES_BODY_MOST) };
		expect((await post(DEVICES_PATH, large)).status).toBe(413);
		expect(existsSync(devicesPath(env()))).toBe(false);
		expect((await post(DEVICES_PATH, device)).status).toBe(200);
		await ui?.close();
		base = await open();
		const id = deviceId(device.address);
		const page = await fetch(`${base}/settings`);
		// the page may give the browser its own service worker, and no other script
		expect(page.headers.get('content-security-policy')).toContain("worker-src 'self'");
		expect(await page.text()).toContain(id);
		expect((await post(DEVICE_TEST_PATH, { id })).status).toBe(200);
		expect(service.got).toHaveLength(1);
	});
});
