// One Notification to one device by Web Push (docs/adr/0074), straight to the address its browser gave: encrypted for that browser (RFC 8291), so the push service that carries it cannot read it, and signed as Nightjar's (RFC 8292), with Node's own crypto. No address and no key is ever in what this module says.
import {
	createCipheriv,
	createECDH,
	createHash,
	createPrivateKey,
	ECDH,
	hkdfSync,
	randomBytes,
	sign
} from 'node:crypto';

// What a device receives, and all it receives: the move, the Feature, the path a tap opens, and the tag that has a newer Notification replace the older.
export interface Notification {
	readonly title: string;
	readonly text: string;
	readonly path: string;
	readonly tag: string;
}

// Where a browser is reached and what a message to it is encrypted with, as it gave them, the keys in base64url
export interface PushAddress {
	readonly address: string;
	readonly p256dh: string;
	readonly auth: string;
}

// Nightjar's own key pair, which signs each message, in base64url: the uncompressed public point and the private number
export interface PushKeys {
	readonly publicKey: string;
	readonly privateKey: string;
}

export interface PushCall {
	readonly headers: Readonly<Record<string, string>>;
	readonly body: Uint8Array;
}

export interface PushReply {
	readonly status: number;
	readonly text: string;
}

// One POST to a push service; throws only when no answer came. A spec passes a fake push service's.
export type PushPost = (url: string, call: PushCall) => Promise<PushReply>;

const WAIT_MS = 10_000;

// A redirect is an answer like any other here, never followed: only a known push service's address is posted to.
export const fetchPush: PushPost = async (url, call) => {
	const reply = await fetch(url, {
		method: 'POST',
		headers: { ...call.headers },
		body: Buffer.from(call.body),
		redirect: 'manual',
		signal: AbortSignal.timeout(WAIT_MS)
	});
	return { status: reply.status, text: await reply.text() };
};

// The push services of the browsers, by the domain their addresses are under
const SERVICES: readonly (readonly [domain: string, name: string])[] = [
	['push.apple.com', 'Apple’s push service'],
	['fcm.googleapis.com', 'Google’s push service'],
	['push.services.mozilla.com', 'Mozilla’s push service'],
	['notify.windows.com', 'Microsoft’s push service']
];

// The longest address taken; the known services give one of a few hundred characters
const ADDRESS_MOST = 2000;

// The name of the known push service an address is at, or null for any other address, which Nightjar neither keeps nor posts to. An address is taken only as a browser writes it, so what is checked here is what is posted to.
export function pushServiceOf(address: string): string | null {
	if (address.length > ADDRESS_MOST || !URL.canParse(address)) return null;
	const url = new URL(address);
	if (
		url.href !== address ||
		url.protocol !== 'https:' ||
		url.port !== '' ||
		url.username !== '' ||
		url.password !== ''
	)
		return null;
	const found = SERVICES.find(
		([domain]) => url.hostname === domain || url.hostname.endsWith(`.${domain}`)
	);
	return found?.[1] ?? null;
}

const bytesOf = (text: string) => Buffer.from(text, 'base64url');

// Whether the two are keys a message can be encrypted with: a point on the curve, and 16 bytes
export function areDeviceKeys(p256dh: string, auth: string): boolean {
	const point = bytesOf(p256dh);
	if (point.length !== 65 || point[0] !== 4 || bytesOf(auth).length !== 16) return false;
	try {
		ECDH.convertKey(point, 'prime256v1');
		return true;
	} catch {
		return false;
	}
}

// The one record's size, as its header says it: the most every push service takes
const RECORD = 4096;

const derive = (key: Uint8Array, salt: Uint8Array, info: Uint8Array | string, length: number) =>
	Buffer.from(hkdfSync('sha256', key, salt, info, length));

// The body of a push message (RFC 8291 over RFC 8188's aes128gcm), one record long. `sender` is a key pair made for this message alone, and `salt` 16 bytes that are too.
export function encrypted(o: {
	readonly text: string;
	readonly to: Pick<PushAddress, 'p256dh' | 'auth'>;
	readonly sender: ECDH;
	readonly salt: Uint8Array;
}): Buffer {
	const device = bytesOf(o.to.p256dh);
	const own = o.sender.getPublicKey();
	const info = Buffer.concat([Buffer.from('WebPush: info\0'), device, own]);
	const secret = derive(o.sender.computeSecret(device), bytesOf(o.to.auth), info, 32);
	const key = derive(secret, o.salt, 'Content-Encoding: aes128gcm\0', 16);
	const nonce = derive(secret, o.salt, 'Content-Encoding: nonce\0', 12);
	const cipher = createCipheriv('aes-128-gcm', key, nonce);
	const size = Buffer.alloc(4);
	size.writeUInt32BE(RECORD);
	return Buffer.concat([
		o.salt,
		size,
		Buffer.from([own.length]),
		own,
		cipher.update(o.text, 'utf8'),
		// the mark of the last record
		cipher.update(Buffer.from([2])),
		cipher.final(),
		cipher.getAuthTag()
	]);
}

// Whom a push service may turn to about these messages: the project, never the person
const CONTACT = 'https://github.com/nonameolsson/nightjar';

// How long a signature holds; a push service refuses one of more than a day
const SIGNED_SECONDS = 12 * 60 * 60;

const jsonPart = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

// The Authorization header that says the message is Nightjar's, for the push service at `origin` alone
function signature(origin: string, keys: PushKeys, now: Date): string {
	const point = bytesOf(keys.publicKey);
	const key = createPrivateKey({
		format: 'jwk',
		key: {
			kty: 'EC',
			crv: 'P-256',
			x: point.subarray(1, 33).toString('base64url'),
			y: point.subarray(33).toString('base64url'),
			d: keys.privateKey
		}
	});
	const claims = {
		aud: origin,
		exp: Math.floor(now.getTime() / 1000) + SIGNED_SECONDS,
		sub: CONTACT
	};
	const said = `${jsonPart({ typ: 'JWT', alg: 'ES256' })}.${jsonPart(claims)}`;
	const signed = sign('sha256', Buffer.from(said), { key, dsaEncoding: 'ieee-p1363' });
	return `vapid t=${said}.${signed.toString('base64url')}, k=${keys.publicKey}`;
}

// The tag of what a Notification is about. The push service sees it, so it is a digest that names nothing.
export const tagOf = (about: string): string =>
	createHash('sha256').update(about).digest('base64url').slice(0, 32);

// A Notification waits a day for a device that is off
const DAY_SECONDS = 24 * 60 * 60;

export type PushResult =
	| { readonly kind: 'sent' }
	// the push service no longer knows the address, and never will again
	| { readonly kind: 'gone'; readonly why: string }
	| { readonly kind: 'failed'; readonly why: string };

// The one word a push service gives for a refusal, as Apple's `{"reason":"BadJwtToken"}`. The rest of its answer may repeat the address, so it is never said.
function reasonIn(text: string): string {
	return /"reason"\s*:\s*"([A-Za-z]{1,40})"/.exec(text)?.[1] ?? '';
}

// The code of a call that got no answer, as ENOTFOUND, which fetch puts on the cause; its message may hold the address
function codeOf(fault: unknown): string {
	if (!(fault instanceof Error)) return 'no answer';
	if (fault.name === 'TimeoutError') return 'no answer in time';
	const { cause } = fault;
	for (const at of [fault, cause])
		if (at instanceof Error && 'code' in at && /^[A-Z_]{1,40}$/.test(String(at.code)))
			return String(at.code);
	return 'no answer';
}

// Sends one Notification to one device and says how it went, never throwing for the network or the push service.
export async function sendPush(o: {
	readonly notification: Notification;
	readonly to: PushAddress;
	readonly keys: PushKeys;
	readonly post: PushPost;
	readonly now: Date;
}): Promise<PushResult> {
	const { title, text, path, tag } = o.notification;
	const service = pushServiceOf(o.to.address);
	if (service === null)
		return {
			kind: 'failed',
			why: 'the device’s address is not one of a push service Nightjar knows'
		};
	const sender = createECDH('prime256v1');
	sender.generateKeys();
	const body = encrypted({
		text: JSON.stringify({ title, text, path, tag }),
		to: o.to,
		sender,
		salt: randomBytes(16)
	});
	const headers = {
		authorization: signature(new URL(o.to.address).origin, o.keys, o.now),
		'content-encoding': 'aes128gcm',
		'content-type': 'application/octet-stream',
		ttl: String(DAY_SECONDS),
		urgency: 'high',
		topic: tag
	};
	let reply: PushReply;
	try {
		reply = await o.post(o.to.address, { headers, body });
	} catch (fault) {
		return { kind: 'failed', why: `could not reach ${service} (${codeOf(fault)})` };
	}
	const { status } = reply;
	if (status >= 200 && status < 300) return { kind: 'sent' };
	if (status === 404 || status === 410)
		return { kind: 'gone', why: `${service} no longer knows this device` };
	const reason = [String(status), reasonIn(reply.text)].filter((part) => part !== '').join(' ');
	return { kind: 'failed', why: `${service} refused it (${reason})` };
}
