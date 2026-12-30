// The Notifications tab of the Settings page (docs/adr/0074): the button that turns them on for the device in hand, the test, and the page's two writes behind them. Only the browser knows whether it is one of the devices, so the page names each by its id and src/browser/settings.ts says which this one is. No address and no key of a device is in the page or in an answer.
import type { IncomingHttpHeaders } from 'node:http';
import { z } from 'zod';
import {
	addDevice,
	deviceId,
	deviceName,
	DEVICES_MOST,
	devicesPath,
	publicKeyNow,
	readDevices,
	removeDevice
} from './devices.js';
import type { Env } from './git.js';
import { escape, html, type Html } from './html.js';
import { why } from './say.js';
import { fromAnotherSite } from './ui-fleet-actions.js';
import { docsLink, fault, groupHead, scopeFacts, SETTINGS_PATH } from './ui-settings-parts.js';
import { sendPush, tagOf, type Notification, type PushPost } from './web-push.js';

// Where a device is added, and where a test to one is asked for
export const DEVICES_PATH = '/settings/devices';
export const DEVICE_TEST_PATH = '/settings/devices/test';

// The most either post's body may hold: an address, its keys and little more
export const DEVICES_BODY_MOST = 8192;

const TEST: Notification = {
	title: 'Notifications work',
	text: 'This is the test you sent from Nightjar.',
	path: `${SETTINGS_PATH}#notifications`,
	tag: tagOf('test')
};

// The tab's panel. The script fills the line on this device and shows the button that applies, so a browser that runs none offers no press that does nothing.
export function notificationsPart(env: Env): Html {
	const scope = scopeFacts(
		html`<code>${escape(devicesPath(env))}</code> on the machine Nightjar runs on, for your own user alone.`,
		html`At once.`
	);
	let body: Html;
	try {
		const ids = (readDevices(env)?.devices ?? []).map((d) => deviceId(d.address));
		body = html`<div class="set-group" data-notify data-key="${escape(publicKeyNow(env))}" data-devices="${escape(JSON.stringify(ids))}">${groupHead('notifications', 'This device')}<p class="wm-line">Nightjar can reach you on this phone or computer, also while this page is closed. Turn it on once on each device you want it on.</p><p class="set-device" data-notify-state>Turning this on needs a browser that runs scripts.</p><div class="set-notify"><button type="button" class="fact" data-notify-on hidden>Notify me on this device</button><button type="button" class="fact" data-notify-test hidden>Send a test</button></div><p class="set-said" role="status" data-notify-said></p></div>`;
	} catch (caught) {
		body = fault(
			html`Nightjar cannot read your devices, so none can be turned on and none gets a Notification.`,
			caught
		);
	}
	const more = docsLink(
		'notifications',
		'settings-page',
		'turn-on-notifications',
		html`How Notifications work`
	);
	return html`<section class="set-part" role="tabpanel" id="notifications-panel" aria-labelledby="notifications-tab" hidden><h2 class="sr">Notifications</h2>${scope}${body}<p class="set-docs">${more}</p></section>`;
}

const Added = z.strictObject({
	address: z.string(),
	p256dh: z.string(),
	auth: z.string(),
	// the public key the browser asked for the address with
	key: z.string(),
	// the id of the address this device had before
	was: z.string().optional()
});
const Tested = z.strictObject({ id: z.string() });

function bodyOf<T>(schema: z.ZodType<T>, raw: string): T | null {
	try {
		return schema.safeParse(JSON.parse(raw)).data ?? null;
	} catch {
		return null;
	}
}

export interface DeviceAnswer {
	readonly status: number;
	readonly body: {
		readonly ok: boolean;
		readonly why?: string;
		// once added: the device's id
		readonly id?: string;
		// the public key to ask for an address with, where it was asked for with another
		readonly key?: string;
		// the device is no longer on the list, as its push service does not know it any more
		readonly gone?: boolean;
	};
}

export interface DevicePost {
	readonly env: Env;
	readonly headers: IncomingHttpHeaders;
	readonly port: number;
	readonly allowHost?: string | undefined;
	// null for a body over `DEVICES_BODY_MOST`
	readonly raw: string | null;
	readonly now: Date;
	readonly push: PushPost;
}

const no = (status: number, reason: string, more: object = {}): DeviceAnswer => ({
	status,
	body: { ok: false, why: reason, ...more }
});

// The body a post holds, or the refusal of one from another site, one too large and one that is not what the path takes. Both writes work through the `--allow-host` name, which is how a phone reaches the page.
function taken<T>(o: DevicePost, schema: z.ZodType<T>): { input: T } | { refusal: DeviceAnswer } {
	if (fromAnotherSite(o.headers, o.port, o.allowHost))
		return { refusal: no(403, 'the request came from another site') };
	if (o.raw === null) return { refusal: no(413, 'the request is too large') };
	const input = bodyOf(schema, o.raw);
	return input === null ? { refusal: no(400, 'not a device') } : { input };
}

// The answer to `POST /settings/devices` with `{ address, p256dh, auth, key, was }`, what the browser gave once the person allowed Notifications.
export function deviceAnswer(o: DevicePost): DeviceAnswer {
	const got = taken(o, Added);
	if ('refusal' in got) return got.refusal;
	try {
		const name = deviceName(o.headers['user-agent'] ?? '');
		const added = addDevice(o.env, { ...got.input, name }, o.now);
		if (added.kind === 'added') return { status: 200, body: { ok: true, id: added.id } };
		if (added.kind === 'full')
			return no(409, `${String(DEVICES_MOST)} devices are on already, and that is the most`);
		if (added.kind === 'otherKey')
			return no(409, 'the page is older than Nightjar’s key. Reload it and press again', {
				key: added.key
			});
		return no(422, 'this browser’s push service is not one Nightjar knows');
	} catch (caught) {
		return no(500, why(caught));
	}
}

// The answer to `POST /settings/devices/test` with `{ id }`: one Notification to that device, and why where it was not taken. A device its push service no longer knows is taken off the list.
export async function deviceTestAnswer(o: DevicePost): Promise<DeviceAnswer> {
	const got = taken(o, Tested);
	if ('refusal' in got) return got.refusal;
	const { id } = got.input;
	try {
		const held = readDevices(o.env);
		const to = held?.devices.find((d) => deviceId(d.address) === id);
		if (held === null || to === undefined)
			return no(409, 'this device is not on any more. Turn it on again', { gone: true });
		const sent = await sendPush({
			notification: TEST,
			to,
			keys: held.keys,
			post: o.push,
			now: o.now
		});
		if (sent.kind === 'sent') return { status: 200, body: { ok: true } };
		if (sent.kind === 'failed') return no(502, sent.why);
		removeDevice(o.env, id);
		return no(410, `${sent.why}. Turn it on again`, { gone: true });
	} catch (caught) {
		return no(500, why(caught));
	}
}
