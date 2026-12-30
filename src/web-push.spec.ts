// One Notification to one device: the bytes RFC 8291 prints, whose addresses are posted to, what the fake push service makes of a post, and what is said when it goes wrong.
import { createECDH, generateKeyPairSync } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { FakePushService } from './fakes/push-service.js';
import {
	areDeviceKeys,
	encrypted,
	fetchPush,
	pushServiceOf,
	sendPush,
	tagOf,
	type PushKeys
} from './web-push.js';

const NOW = new Date('2026-12-30T08:00:00.000Z');
const NEWS = {
	title: 'Answer 2 questions',
	text: '#42 Export an issue as CSV',
	path: '/features/42',
	tag: tagOf('o/app#42')
};

function newKeys(): PushKeys {
	const {
		x = '',
		y = '',
		d = ''
	} = generateKeyPairSync('ec', {
		namedCurve: 'prime256v1'
	}).privateKey.export({ format: 'jwk' });
	const point = [Buffer.from([4]), Buffer.from(x, 'base64url'), Buffer.from(y, 'base64url')];
	return { publicKey: Buffer.concat(point).toString('base64url'), privateKey: d };
}

describe('encrypted', () => {
	it('gives the bytes of the worked example in RFC 8291, section 5', () => {
		const sender = createECDH('prime256v1');
		sender.setPrivateKey(Buffer.from('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', 'base64url'));
		const body = encrypted({
			text: 'When I grow up, I want to be a watermelon',
			to: {
				p256dh:
					'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
				auth: 'BTBZMqHH6r4Tts7J_aSIgg'
			},
			sender,
			salt: Buffer.from('DGv6ra1nlYgDCS1FRnbzlw', 'base64url')
		});
		expect(body.toString('base64url')).toBe(
			'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN'
		);
	});
});

describe('pushServiceOf', () => {
	it.each([
		['https://web.push.apple.com/QOb1', 'Apple’s push service'],
		['https://fcm.googleapis.com/fcm/send/abc:APA91b', 'Google’s push service'],
		['https://updates.push.services.mozilla.com/wpush/v2/gAAA', 'Mozilla’s push service'],
		['https://wns2-par02p.notify.windows.com/w/?token=BQ%3d', 'Microsoft’s push service']
	])('knows %s', (address, service) => {
		expect(pushServiceOf(address)).toBe(service);
	});

	it.each([
		'http://fcm.googleapis.com/fcm/send/abc',
		'https://evil.example/fcm.googleapis.com',
		'https://fcm.googleapis.com.evil.example/a',
		'https://evilfcm.googleapis.com/a',
		'https://googleapis.com/a',
		'https://fcm.googleapis.com:8443/a',
		'https://ann:pw@fcm.googleapis.com/a',
		'https://fcm.googleapis.com@evil.example/a',
		'https://127.0.0.1/a',
		'https://fcm.googleapis.com./a',
		// one a URL reads otherwise than it is written
		'https://FCM.googleapis.com/a',
		' https://fcm.googleapis.com/a',
		`https://fcm.googleapis.com/${'a'.repeat(3000)}`,
		'fcm.googleapis.com',
		''
	])('refuses %s', (address) => {
		expect(pushServiceOf(address)).toBeNull();
	});
});

describe('areDeviceKeys', () => {
	it('takes a point on the curve and 16 bytes, and nothing else', () => {
		const { p256dh, auth } = new FakePushService().device();
		expect(areDeviceKeys(p256dh, auth)).toBe(true);
		expect(areDeviceKeys(p256dh, 'AAAA')).toBe(false);
		expect(areDeviceKeys(p256dh.slice(0, 40), auth)).toBe(false);
		const offCurve = Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 1)]).toString('base64url');
		expect(areDeviceKeys(offCurve, auth)).toBe(false);
	});
});

describe('sendPush', () => {
	it('sends the four words of a Notification alone, waiting a day at most, signed for the project’s public address', async () => {
		const service = new FakePushService(() => NOW);
		const keys = newKeys();
		const to = service.device({ signer: keys.publicKey });
		// what a caller has beside them stays here
		const notification = { ...NEWS, reason: 'npm test failed' };
		const sent = await sendPush({ notification, to, keys, post: service.post, now: NOW });
		expect(sent).toEqual({ kind: 'sent' });
		expect(service.got).toHaveLength(1);
		const [got] = service.got;
		expect(got?.message).toEqual(NEWS);
		expect(got?.contact).toBe('https://github.com/nonameolsson/nightjar');
		expect(got?.headers).toMatchObject({ ttl: '86400', urgency: 'high', topic: NEWS.tag });
	});

	it('is refused by the push service when another key signs it', async () => {
		const service = new FakePushService(() => NOW);
		const to = service.device({ signer: newKeys().publicKey });
		const o = { notification: NEWS, to, keys: newKeys(), post: service.post, now: NOW };
		expect(await sendPush(o)).toEqual({
			kind: 'failed',
			why: 'Google’s push service refused it (403 BadJwtToken)'
		});
	});

	it('says why a send failed, and never the address, whatever the push service or the network said', async () => {
		const service = new FakePushService(() => NOW);
		const to = service.device();
		const send = () =>
			sendPush({ notification: NEWS, to, keys: newKeys(), post: service.post, now: NOW });
		service.answers = 'unreachable';
		expect(await send()).toEqual({
			kind: 'failed',
			why: 'could not reach Google’s push service (ENOTFOUND)'
		});
		service.answers = { status: 500, text: `no luck with ${to.address}` };
		expect(await send()).toEqual({
			kind: 'failed',
			why: 'Google’s push service refused it (500)'
		});
		service.answers = 'gone';
		expect(await send()).toEqual({
			kind: 'gone',
			why: 'Google’s push service no longer knows this device'
		});
	});

	it('posts nothing to an address of no known push service', async () => {
		const service = new FakePushService(() => NOW);
		const to = service.device({ address: 'https://evil.example/a' });
		const sent = await sendPush({
			notification: NEWS,
			to,
			keys: newKeys(),
			post: service.post,
			now: NOW
		});
		expect(sent.kind).toBe('failed');
		expect(service.posts).toEqual([]);
	});
});

describe('tagOf', () => {
	it('is the same for the same thing, names nothing of it, and fits a push service’s topic', () => {
		expect(tagOf('o/app#42')).toBe(NEWS.tag);
		expect(tagOf('o/app#43')).not.toBe(NEWS.tag);
		expect(NEWS.tag).toMatch(/^[\w-]{1,32}$/);
		expect(NEWS.tag).not.toContain('42');
	});
});

describe('fetchPush', () => {
	let server: Server | null = null;
	afterEach(async () => {
		await new Promise((done) => (server === null ? done(null) : server.close(done)));
		server = null;
	});

	it('follows no redirect: it gives the redirect back as the answer', async () => {
		const asked: string[] = [];
		const listening = createServer((req, res) => {
			asked.push(`${req.method ?? ''} ${req.url ?? ''}`);
			req.resume();
			res.writeHead(307, { location: '/elsewhere' }).end();
		});
		await new Promise<void>((ready, fail) => {
			listening.once('error', fail);
			listening.listen(0, '127.0.0.1', ready);
		});
		server = listening;
		const where = listening.address();
		const port = typeof where === 'object' ? where?.port : undefined;
		const reply = await fetchPush(`http://127.0.0.1:${String(port)}/send`, {
			headers: { ttl: '60' },
			body: Buffer.from('sealed')
		});
		expect(reply.status).toBe(307);
		expect(asked).toEqual(['POST /send']);
	});
});
