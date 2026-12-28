// A fake of GitHub's App endpoints behind the `request` seam: it checks each JWT against the App's public key, finds installations and gives installation tokens, `ghs_1`, `ghs_2` and on, each lasting an hour by its clock.
import { generateKeyPairSync, verify, type KeyObject } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { APP_PERMISSIONS } from './app-manifest.js';
import type { AppRequest } from './app-token.js';

// An installation token lasts an hour, as GitHub's do.
const TOKEN_LIFE_MS = 60 * 60_000;

// A new key pair for an App: its private key written to `dir`/app.pem, readable only by its owner, and the public key the fake checks JWTs with.
export function appKey(dir: string): { readonly keyFile: string; readonly publicKey: KeyObject } {
	const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
	const keyFile = join(dir, 'app.pem');
	writeFileSync(keyFile, privateKey.export({ type: 'pkcs1', format: 'pem' }), { mode: 0o600 });
	return { keyFile, publicKey };
}

const PayloadSchema = z.looseObject({ iss: z.number(), iat: z.number(), exp: z.number() });

export interface AppCall {
	readonly method: string;
	// the path on api.github.com, such as /app
	readonly path: string;
}

const json = (status: number, value: unknown) =>
	Promise.resolve({ status, text: JSON.stringify(value) });

export class FakeGitHubApp {
	readonly asked: AppCall[] = [];
	private readonly installed = new Map<string, number>();
	private issued = 0;
	// the status each token exchange is refused with, null while GitHub gives tokens
	private refusing: number | null = null;
	private permissions: Readonly<Record<string, string>> = APP_PERMISSIONS;

	constructor(
		readonly id: number,
		private readonly publicKey: KeyObject,
		readonly slug = 'nightjar-ann',
		// the clock a token's expiry and a JWT's are read by
		private readonly now: () => number = Date.now
	) {}

	// Installs the App on `repo`, as installation `installation`.
	install(repo: string, installation = 40 + this.installed.size): void {
		this.installed.set(repo, installation);
	}

	// From now on GitHub refuses each token exchange with `status`; null gives tokens again.
	refuse(status: number | null): void {
		this.refusing = status;
	}

	// From now on each token may do `permissions` alone, as an App made with fewer.
	permit(permissions: Readonly<Record<string, string>>): void {
		this.permissions = permissions;
	}

	// How many installation tokens GitHub has given.
	get tokens(): number {
		return this.issued;
	}

	readonly request: AppRequest = (url, call) => {
		const { pathname } = new URL(url);
		this.asked.push({ method: call.method, path: pathname });
		if (!this.signed(call.headers.Authorization ?? '')) {
			return json(401, { message: 'A JSON web token could not be decoded' });
		}
		if (call.method === 'GET' && pathname === '/app') {
			return json(200, { id: this.id, slug: this.slug });
		}
		const repo = /^\/repos\/([^/]+\/[^/]+)\/installation$/.exec(pathname)?.[1];
		if (call.method === 'GET' && repo !== undefined) {
			const installation = this.installed.get(repo);
			return installation === undefined
				? json(404, { message: 'Not Found' })
				: json(200, { id: installation });
		}
		const exchange = /^\/app\/installations\/(\d+)\/access_tokens$/.exec(pathname)?.[1];
		if (call.method === 'POST' && exchange !== undefined) {
			if (![...this.installed.values()].includes(Number(exchange))) {
				return json(404, { message: 'Not Found' });
			}
			if (this.refusing !== null) return json(this.refusing, { message: 'Forbidden' });
			this.issued += 1;
			const expires = new Date(this.now() + TOKEN_LIFE_MS).toISOString();
			return json(201, {
				token: `ghs_${String(this.issued)}`,
				expires_at: expires,
				permissions: this.permissions
			});
		}
		return json(404, { message: 'Not Found' });
	};

	// Whether `authorization` is a bearer JWT this App's key signed, naming the App, not yet expired.
	private signed(authorization: string): boolean {
		const [header = '', payload = '', signature = ''] = authorization
			.replace(/^Bearer /, '')
			.split('.');
		const good = verify(
			'sha256',
			Buffer.from(`${header}.${payload}`),
			this.publicKey,
			Buffer.from(signature, 'base64url')
		);
		if (!good) return false;
		const claims = PayloadSchema.safeParse(
			JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
		);
		const seconds = this.now() / 1000;
		return claims.success && claims.data.iss === this.id && claims.data.exp > seconds;
	}
}
