// devices.json: who may read it, the one key pair it keeps, one entry for a device however often it is added, and what is refused and never kept.
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	rmSync,
	statSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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
import { FakePushService } from './fakes/push-service.js';

const NOW = new Date('2026-12-30T08:00:00.000Z');
const LATER = new Date('2026-12-31T08:00:00.000Z');

let home: string;
const service = new FakePushService(() => NOW);
beforeEach(() => {
	home = mkdtempSync(join(tmpdir(), 'nightjar-devices-'));
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

const env = () => ({ HOME: home, XDG_CONFIG_HOME: home });
const add = (o: Partial<Parameters<typeof addDevice>[1]> = {}, at = NOW) =>
	addDevice(env(), { ...service.device(), name: 'iPhone', key: publicKeyNow(env()), ...o }, at);
const addresses = () => readDevices(env())?.devices.map((d) => d.address);

describe('devices.json', () => {
	it('is not there, nor is its folder, until a device is added, whoever asked for the key', () => {
		expect(publicKeyNow(env())).toMatch(/^[\w-]{87}$/);
		expect(readDevices(env())).toBeNull();
		expect(add({ address: 'https://evil.example/a' })).toEqual({ kind: 'refused' });
		expect(existsSync(dirname(devicesPath(env())))).toBe(false);
	});

	it('is readable by the person’s own user alone, with nothing left beside it', () => {
		const phone = service.device();
		expect(add(phone)).toEqual({ kind: 'added', id: deviceId(phone.address) });
		add();
		expect(statSync(devicesPath(env())).mode & 0o777).toBe(0o600);
		expect(readdirSync(dirname(devicesPath(env())))).toEqual(['devices.json']);
		expect(readDevices(env())?.devices[0]).toEqual({
			...phone,
			name: 'iPhone',
			added: NOW.toISOString()
		});
	});

	it('keeps the first device’s key pair for the second, and when no device is left', () => {
		const key = publicKeyNow(env());
		const phone = service.device();
		add(phone);
		const keys = readDevices(env())?.keys;
		expect(keys?.publicKey).toBe(key);
		add();
		expect(readDevices(env())?.keys).toEqual(keys);
		for (const address of addresses() ?? []) removeDevice(env(), deviceId(address));
		expect(readDevices(env())).toEqual({ keys, devices: [] });
	});

	it('refuses an address made for another key, and gives the one to ask with', () => {
		add();
		expect(add({ key: 'another' })).toEqual({ kind: 'otherKey', key: publicKeyNow(env()) });
		expect(addresses()).toHaveLength(1);
	});

	it('has one entry for a device added twice, and for one whose browser gave it a new address', () => {
		const phone = service.device();
		add(phone);
		add({ ...phone, name: 'Chrome on Mac' }, LATER);
		expect(readDevices(env())?.devices).toEqual([
			{ ...phone, name: 'Chrome on Mac', added: NOW.toISOString() }
		]);
		const moved = service.device();
		add({ ...moved, was: deviceId(phone.address) }, LATER);
		expect(addresses()).toEqual([moved.address]);
	});

	it.each([
		['over plain HTTP', { address: 'http://fcm.googleapis.com/a' }],
		['of no known push service', { address: 'https://evil.example/a' }],
		['with keys nothing can be encrypted with', { p256dh: 'AAAA' }]
	])('refuses a device %s, and does not keep it', (_, wrong) => {
		add();
		expect(add(wrong)).toEqual({ kind: 'refused' });
		expect(addresses()).toHaveLength(1);
	});

	it('takes no more than the most devices, but still changes one that is on it', () => {
		const phone = service.device();
		add(phone);
		for (let i = 1; i < DEVICES_MOST; i++) add();
		expect(add()).toEqual({ kind: 'full' });
		expect(addresses()).toHaveLength(DEVICES_MOST);
		expect(add(phone).kind).toBe('added');
	});

	it('that does not read is said without a word of what it holds, and is never written over', () => {
		mkdirSync(dirname(devicesPath(env())), { recursive: true });
		writeFileSync(devicesPath(env()), '{"keys":"SECRET-KEY"');
		for (const act of [
			() => readDevices(env()),
			() => publicKeyNow(env()),
			() => add({ key: 'k' })
		]) {
			expect(act).toThrow(devicesPath(env()));
			expect(act).not.toThrow('SECRET');
		}
	});
});

describe('deviceName', () => {
	const MAC =
		'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko)';
	it.each([
		[
			'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
			'iPhone'
		],
		[`${MAC} Chrome/143.0.0.0 Safari/537.36`, 'Chrome on Mac'],
		[`${MAC} Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0`, 'Edge on Mac'],
		[
			'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36',
			'Chrome on Android'
		],
		['Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0', 'Firefox on Linux'],
		['<b>curl</b>', 'A browser']
	])('reads %s as %s', (agent, name) => {
		expect(deviceName(agent)).toBe(name);
	});
});
