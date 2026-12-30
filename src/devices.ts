// ~/.config/nightjar/devices.json: the devices that get a person's Notifications (docs/adr/0074), with Nightjar's own key pair, which is made when the first is added and kept, as another would cut every device off. It is beside config.json, where no Session can read (`CREDENTIAL_PATHS` in src/settings.ts), and is the one file that holds a device's address or keys: no fault said here quotes it.
import { createHash, generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import type { Env } from './git.js';
import { personConfigPath } from './person-config.js';
import { areDeviceKeys, pushServiceOf, type PushAddress, type PushKeys } from './web-push.js';

const DeviceSchema = z.looseObject({
	address: z.string(),
	p256dh: z.string(),
	auth: z.string(),
	// what the person knows it by, read from its browser: `iPhone`, `Chrome on Mac`
	name: z.string(),
	added: z.string()
});
const DevicesSchema = z.looseObject({
	keys: z.looseObject({ publicKey: z.string(), privateKey: z.string() }),
	devices: z.array(DeviceSchema)
});
export type Device = z.infer<typeof DeviceSchema>;
export type Devices = z.infer<typeof DevicesSchema>;

// The most devices one person may turn on
export const DEVICES_MOST = 10;

export const devicesPath = (env: Env): string =>
	join(dirname(personConfigPath(env)), 'devices.json');

// What the file holds, null where there is none. One that does not read throws, so that no write takes it for a missing one and its key pair is not lost.
export function readDevices(env: Env): Devices | null {
	const path = devicesPath(env);
	if (!existsSync(path)) return null;
	const text = readFileSync(path, 'utf8');
	let value: unknown;
	try {
		value = JSON.parse(text);
	} catch {
		value = undefined;
	}
	const parsed = DevicesSchema.safeParse(value);
	if (parsed.success) return parsed.data;
	throw new Error(
		`${path} does not hold what Nightjar wrote there. Put it back, or delete it and turn each device on again`
	);
}

// Written beside the file and renamed over it, so a run never reads half of one; made for the person's own user alone
function writeDevices(env: Env, devices: Devices): void {
	const path = devicesPath(env);
	mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
	const written = `${path}.${String(process.pid)}.tmp`;
	try {
		rmSync(written, { force: true });
		writeFileSync(written, `${JSON.stringify(devices, null, '\t')}\n`, { mode: 0o600 });
		renameSync(written, path);
	} catch (fault) {
		rmSync(written, { force: true });
		throw fault;
	}
}

function newKeys(): PushKeys {
	const { x, y, d } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey.export({
		format: 'jwk'
	});
	if (x === undefined || y === undefined || d === undefined)
		throw new Error('the machine made no key pair');
	const point = [Buffer.from([4]), Buffer.from(x, 'base64url'), Buffer.from(y, 'base64url')];
	return { publicKey: Buffer.concat(point).toString('base64url'), privateKey: d };
}

// The pair this process offers a browser while there is no file: a browser needs the public key before it gives an address, and nothing is written until it has
let offered: PushKeys | undefined;

// The public key a browser is to ask for its address with
export const publicKeyNow = (env: Env): string =>
	(readDevices(env)?.keys ?? (offered ??= newKeys())).publicKey;

// What the page and its script know a device by in place of its address, which stays in the file. The script works it out in the browser too (`notifyId` in src/browser/settings.ts).
export const deviceId = (address: string): string =>
	createHash('sha256').update(address).digest('hex');

// The name a person knows a device by, from what its browser says of itself. It is made of these words alone, never of the browser's own.
export function deviceName(userAgent: string): string {
	const said = (words: readonly (readonly [RegExp, string])[]) =>
		words.find(([is]) => is.test(userAgent))?.[1];
	const phone = said([
		[/\biPhone\b/, 'iPhone'],
		[/\biPad\b/, 'iPad']
	]);
	if (phone !== undefined) return phone;
	const browser =
		said([
			[/\bEdgA?\//, 'Edge'],
			[/\bOPR\//, 'Opera'],
			[/\bSamsungBrowser\//, 'Samsung Internet'],
			[/\bFirefox\//, 'Firefox'],
			[/\bChrome\//, 'Chrome'],
			[/\bSafari\//, 'Safari']
		]) ?? 'A browser';
	const system = said([
		[/\bAndroid\b/, 'Android'],
		[/\bMacintosh\b/, 'Mac'],
		[/\bWindows\b/, 'Windows'],
		[/\bCrOS\b/, 'ChromeOS'],
		[/\bLinux\b/, 'Linux']
	]);
	return system === undefined ? browser : `${browser} on ${system}`;
}

export type DeviceAdded =
	| { readonly kind: 'added'; readonly id: string }
	// not an address of a known push service, or keys nothing can be encrypted with
	| { readonly kind: 'refused' }
	// the browser gave its address for another key pair than the one kept: it has to ask again with this one
	| { readonly kind: 'otherKey'; readonly key: string }
	| { readonly kind: 'full' };

// Adds a device, or changes the entry it has: a device is known by its address, and by the id of the one it had before (`was`) where its browser gave it a new one. `key` is the public key its browser asked for the address with.
export function addDevice(
	env: Env,
	device: PushAddress & {
		readonly name: string;
		readonly key: string;
		readonly was?: string | undefined;
	},
	now: Date
): DeviceAdded {
	const { address, p256dh, auth, name } = device;
	if (pushServiceOf(address) === null || !areDeviceKeys(p256dh, auth)) return { kind: 'refused' };
	const held = readDevices(env);
	const keys = held?.keys ?? (offered ??= newKeys());
	if (device.key !== keys.publicKey) return { kind: 'otherKey', key: keys.publicKey };
	const devices = held?.devices ?? [];
	const isIt = (d: Device) => d.address === address || deviceId(d.address) === device.was;
	const before = devices.find(isIt);
	const others = devices.filter((d) => !isIt(d));
	if (others.length >= DEVICES_MOST) return { kind: 'full' };
	const added = before?.added ?? now.toISOString();
	const next = { ...before, address, p256dh, auth, name, added };
	writeDevices(env, { ...held, keys: { ...keys }, devices: [...others, next] });
	return { kind: 'added', id: deviceId(address) };
}

// Takes a device off the list, by its id; one that is not on it is no fault. The key pair stays, for the devices that are left and the next one.
export function removeDevice(env: Env, id: string): void {
	const held = readDevices(env);
	if (held === null) return;
	const devices = held.devices.filter((d) => deviceId(d.address) !== id);
	if (devices.length < held.devices.length) writeDevices(env, { ...held, devices });
}
