// The browsers' push services in memory, behind the one call that posts to them (`PushPost` in src/web-push.ts), and the browsers they carry to. A post is held to what a real one asks: a signature by the key the browser gave its address for, made for this service and not for more than a day. What it takes it decrypts with the device's own keys, so a spec reads what a phone would show.
import {
	createDecipheriv,
	createECDH,
	createPublicKey,
	hkdfSync,
	randomBytes,
	verify
} from 'node:crypto';
import type { ECDH } from 'node:crypto';
import type { PushAddress, PushPost, PushReply } from '../web-push.js';

// A message a device got
export interface Pushed {
	readonly address: string;
	// what the device decrypts it to
	readonly message: unknown;
	readonly headers: Readonly<Record<string, string>>;
	// whom the signature names to turn to
	readonly contact: unknown;
}

interface Subscriber {
	readonly keys: ECDH;
	readonly auth: Buffer;
	// the key its browser asked for the address with; undefined takes any
	readonly signer: string | undefined;
}

const DAY_SECONDS = 24 * 60 * 60;
const bytesOf = (text: string) => Buffer.from(text, 'base64url');

export class FakePushService {
	// every message a device got, the oldest first
	readonly got: Pushed[] = [];
	// every address posted to, taken or not
	readonly posts: string[] = [];
	// what it does with a post: take it, say the address is gone, answer with this instead, or give no answer
	answers: 'take' | 'gone' | 'unreachable' | PushReply = 'take';

	private readonly subscribers = new Map<string, Subscriber>();

	constructor(private readonly now: () => Date = () => new Date()) {}

	// A browser that allowed Notifications: its address, by default at Google's, and the keys a message to it is encrypted with. `signer` is the public key it asked for the address with.
	device(o: { readonly address?: string; readonly signer?: string | undefined } = {}): PushAddress {
		const address =
			o.address ?? `https://fcm.googleapis.com/fcm/send/${randomBytes(16).toString('base64url')}`;
		const keys = createECDH('prime256v1');
		keys.generateKeys();
		const auth = randomBytes(16);
		this.subscribers.set(address, { keys, auth, signer: o.signer });
		return {
			address,
			p256dh: keys.getPublicKey().toString('base64url'),
			auth: auth.toString('base64url')
		};
	}

	readonly post: PushPost = (url, { headers, body }) => {
		this.posts.push(url);
		if (this.answers === 'unreachable')
			return Promise.reject(
				new TypeError('fetch failed', {
					cause: Object.assign(new Error(`no way to ${url}`), { code: 'ENOTFOUND' })
				})
			);
		if (typeof this.answers === 'object') return Promise.resolve(this.answers);
		const to = this.subscribers.get(url);
		if (this.answers === 'gone' || to === undefined)
			return Promise.resolve({ status: 410, text: '' });
		const contact = this.signedBy(url, headers.authorization ?? '', to.signer);
		if (contact === null) return Promise.resolve({ status: 403, text: '{"reason":"BadJwtToken"}' });
		const message: unknown = JSON.parse(decrypted(Buffer.from(body), to));
		this.got.push({ address: url, message, headers, contact });
		return Promise.resolve({ status: 201, text: '' });
	};

	// The contact the signature names, null for one a real push service refuses
	private signedBy(url: string, authorization: string, signer: string | undefined): unknown {
		const [, said = '', signed = '', key = ''] =
			/^vapid t=([\w-]+\.[\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(authorization) ?? [];
		const point = bytesOf(key);
		if (point.length !== 65 || (signer !== undefined && signer !== key)) return null;
		const publicKey = createPublicKey({
			format: 'jwk',
			key: {
				kty: 'EC',
				crv: 'P-256',
				x: point.subarray(1, 33).toString('base64url'),
				y: point.subarray(33).toString('base64url')
			}
		});
		const how = { key: publicKey, dsaEncoding: 'ieee-p1363' } as const;
		if (!verify('sha256', Buffer.from(said), how, bytesOf(signed))) return null;
		const claims: unknown = JSON.parse(bytesOf(said.split('.')[1] ?? '').toString('utf8'));
		if (typeof claims !== 'object' || claims === null) return null;
		const { aud, exp, sub } = Object.fromEntries(Object.entries(claims));
		const left = Number(exp) - this.now().getTime() / 1000;
		return aud === new URL(url).origin && left > 0 && left <= DAY_SECONDS ? sub : null;
	}
}

// What the browser reads in a message: the header names the sender's key and the salt, and the last record ends with a 2.
function decrypted(body: Buffer, { keys, auth }: Subscriber): string {
	const salt = body.subarray(0, 16);
	const sender = body.subarray(21, 21 + (body[20] ?? 0));
	const sealed = body.subarray(21 + sender.length);
	const step = (key: Buffer, by: Buffer, info: Buffer, length: number) =>
		Buffer.from(hkdfSync('sha256', key, by, info, length));
	const info = Buffer.concat([Buffer.from('WebPush: info\0'), keys.getPublicKey(), sender]);
	const secret = step(keys.computeSecret(sender), auth, info, 32);
	const key = step(secret, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
	const nonce = step(secret, salt, Buffer.from('Content-Encoding: nonce\0'), 12);
	const open = createDecipheriv('aes-128-gcm', key, nonce);
	open.setAuthTag(sealed.subarray(-16));
	const text = Buffer.concat([open.update(sealed.subarray(0, -16)), open.final()]);
	if (text.at(-1) !== 2) throw new Error('the message does not end where its last record does');
	return text.subarray(0, -1).toString('utf8');
}
