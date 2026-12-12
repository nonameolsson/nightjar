// A Nightjar App's tokens (docs/adr/0050): a JWT signed with the App's private key, swapped for each repo's installation token, kept and renewed before it expires. It calls GitHub through the `request` seam, as gh cannot send a JWT; `appGh` hands each gh call its repo's token.
import { createPrivateKey, sign, type KeyObject } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { z } from 'zod';
import type { AzureDevOpsRequest } from '../azure-devops/api.js';
import type { Env } from '../git.js';
import { PassingFault } from '../passing-fault.js';
import type { AppSetting } from '../person-config.js';
import { why } from '../say.js';
import type { GhRunner } from './api.js';

// One HTTP exchange, the same seam the Azure DevOps Adapter calls through; a spec answers it from a fake.
export type AppRequest = AzureDevOpsRequest;

// A Nightjar App token Nightjar cannot get: the key, the installation or GitHub's refusal, said with how to fix it.
export class AppTokenFailure extends Error {}

const API = 'https://api.github.com';

// GitHub refuses a JWT that lives past ten minutes; its issue time is set a minute back for a clock that runs ahead of GitHub's.
const JWT_LIFE_S = 9 * 60;
const JWT_SKEW_S = 60;

// A token is renewed this long before it expires (an installation token lasts an hour), so no call carries one that runs out on the way.
export const RENEW_MS = 10 * 60_000;

const InstallationSchema = z.looseObject({ id: z.int() });
const TokenSchema = z.looseObject({ token: z.string(), expires_at: z.string() });
const AppSchema = z.looseObject({ slug: z.string() });
const MessageSchema = z.looseObject({ message: z.string() });

// An installation token, and when it expires in epoch milliseconds.
export interface AppToken {
	readonly token: string;
	readonly expiresAt: number;
}

// What GitHub answered: its status, and its JSON, null for none.
interface Answer {
	readonly status: number;
	readonly json: unknown;
}

const base64url = (text: string): string => Buffer.from(text).toString('base64url');

// GitHub's own words of a refusal, else its status alone.
function refusal(status: number, json: unknown): string {
	const parsed = MessageSchema.safeParse(json);
	return `HTTP ${String(status)}${parsed.success ? `: ${parsed.data.message}` : ''}`;
}

// The JSON of an answer's text, null for none.
function jsonOf(text: string): unknown {
	try {
		const json: unknown = JSON.parse(text);
		return json;
	} catch {
		return null;
	}
}

// Why the App's key file at `path` cannot be used, or null when it is a file only its owner can read; `platform` leaves the mode unread on Windows, which has none.
export function keyFileFault(path: string, platform: NodeJS.Platform): string | null {
	let mode: number;
	try {
		const stat = statSync(path);
		if (!stat.isFile())
			return `${path} is not a file: point the App's key setting at its private key file.`;
		mode = stat.mode;
	} catch {
		return `${path} is missing: save the Nightjar App's private key there, or point the App's key setting at where it is.`;
	}
	if (platform !== 'win32' && (mode & 0o077) !== 0) {
		const shown = (mode & 0o777).toString(8);
		return `${path} can be read by others (mode ${shown}): run \`chmod 600 ${path}\`, so only you can read the App's private key.`;
	}
	try {
		createPrivateKey(readFileSync(path, 'utf8'));
	} catch (fault) {
		return `${path} holds no private key Nightjar can read: ${why(fault)}. Download a new one from the App's settings on GitHub.`;
	}
	return null;
}

export class AppTokens {
	private key: KeyObject | undefined;
	// each repo's installation, found once
	private readonly installations = new Map<string, Promise<number>>();
	// each installation's token, until it is due for renewal
	private readonly tokens = new Map<number, Promise<AppToken>>();
	private slug: Promise<string> | undefined;

	constructor(
		readonly setting: AppSetting,
		private readonly request: AppRequest,
		// the clock the JWT and a token's expiry are read by, injected so a spec can move it
		private readonly now: () => number = Date.now
	) {}

	// A token for `repo` that is good for at least RENEW_MS more, renewed when the one kept is not.
	async token(repo: string): Promise<string> {
		return (await this.fresh(repo)).token;
	}

	// The token `token` gives, with its expiry.
	async fresh(repo: string): Promise<AppToken> {
		const installation = await this.installation(repo);
		const kept = this.tokens.get(installation);
		if (kept !== undefined) {
			const got = await kept.catch(() => null);
			if (got !== null && got.expiresAt - this.now() > RENEW_MS) return got;
			// another call may have renewed it meanwhile
			if (this.tokens.get(installation) !== kept) return this.fresh(repo);
		}
		const asked = this.exchange(installation);
		this.tokens.set(installation, asked);
		asked.catch(() => {
			if (this.tokens.get(installation) === asked) this.tokens.delete(installation);
		});
		return asked;
	}

	// The App's installation on `repo`, found once; a refusal is not kept, so the next call asks again.
	installation(repo: string): Promise<number> {
		const kept = this.installations.get(repo);
		if (kept !== undefined) return kept;
		const found = this.findInstallation(repo);
		this.installations.set(repo, found);
		found.catch(() => {
			if (this.installations.get(repo) === found) this.installations.delete(repo);
		});
		return found;
	}

	// The login the App acts as on GitHub: its bot, `<slug>[bot]`.
	async login(): Promise<string> {
		return `${await this.appSlug()}[bot]`;
	}

	// Where the owner installs the App on more repos.
	async installLink(): Promise<string> {
		return `https://github.com/apps/${await this.appSlug()}/installations/new`;
	}

	private appSlug(): Promise<string> {
		if (this.slug === undefined) {
			const asked = this.call('read the Nightjar App', 'GET', '/app').then((answer) => {
				const parsed = AppSchema.safeParse(answer.json);
				if (answer.status !== 200 || !parsed.success)
					throw this.refused('read the Nightjar App', answer);
				return parsed.data.slug;
			});
			this.slug = asked;
			asked.catch(() => {
				if (this.slug === asked) this.slug = undefined;
			});
		}
		return this.slug;
	}

	private async findInstallation(repo: string): Promise<number> {
		const what = `find the Nightjar App's installation on ${repo}`;
		const answer = await this.call(what, 'GET', `/repos/${repo}/installation`);
		if (answer.status === 404) {
			let link: string;
			try {
				link = `install it at ${await this.installLink()}`;
			} catch {
				link = "install it from the App's page on GitHub";
			}
			throw new AppTokenFailure(
				`the Nightjar App ${String(this.setting.id)} is not installed on ${repo}: ${link}, and give it that repo.`
			);
		}
		const parsed = InstallationSchema.safeParse(answer.json);
		if (answer.status !== 200 || !parsed.success) throw this.refused(what, answer);
		return parsed.data.id;
	}

	private async exchange(installation: number): Promise<AppToken> {
		const what = `get an installation token for the Nightjar App ${String(this.setting.id)}`;
		const answer = await this.call(
			what,
			'POST',
			`/app/installations/${String(installation)}/access_tokens`
		);
		const parsed = TokenSchema.safeParse(answer.json);
		const expiresAt = parsed.success ? Date.parse(parsed.data.expires_at) : Number.NaN;
		if (answer.status !== 201 || !parsed.success || Number.isNaN(expiresAt)) {
			throw this.refused(what, answer);
		}
		return { token: parsed.data.token, expiresAt };
	}

	private refused(what: string, answer: Answer): AppTokenFailure {
		const hint =
			answer.status === 401
				? `; GitHub did not take the App's key, so check that ${this.setting.keyFile} is the private key of App ${String(this.setting.id)}`
				: '';
		return new AppTokenFailure(
			`GitHub refused to ${what}: ${refusal(answer.status, answer.json)}${hint}.`
		);
	}

	private async call(what: string, method: 'GET' | 'POST', path: string): Promise<Answer> {
		const jwt = this.jwt();
		let reply;
		try {
			reply = await this.request(`${API}${path}`, {
				method,
				headers: {
					Accept: 'application/vnd.github+json',
					Authorization: `Bearer ${jwt}`,
					'X-GitHub-Api-Version': '2022-11-28',
					'User-Agent': 'nightjar'
				}
			});
		} catch (fault) {
			throw new AppTokenFailure(`could not reach GitHub to ${what}: ${why(fault)}`);
		}
		return { status: reply.status, json: jsonOf(reply.text) };
	}

	// A JWT that names the App, signed RS256 with its private key.
	private jwt(): string {
		const seconds = Math.floor(this.now() / 1000);
		const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
		const payload = base64url(
			JSON.stringify({ iat: seconds - JWT_SKEW_S, exp: seconds + JWT_LIFE_S, iss: this.setting.id })
		);
		const signature = sign('sha256', Buffer.from(`${header}.${payload}`), this.privateKey());
		return `${header}.${payload}.${signature.toString('base64url')}`;
	}

	private privateKey(): KeyObject {
		if (this.key === undefined) {
			const { keyFile } = this.setting;
			let text: string;
			try {
				text = readFileSync(keyFile, 'utf8');
			} catch (fault) {
				throw new AppTokenFailure(
					`cannot read the Nightjar App's private key ${keyFile}: ${why(fault)}`
				);
			}
			try {
				this.key = createPrivateKey(text);
			} catch (fault) {
				throw new AppTokenFailure(
					`${keyFile} holds no private key Nightjar can sign with: ${why(fault)}`
				);
			}
		}
		return this.key;
	}
}

// A token for `repo`, as a call that gives one; a token it cannot get is a passing fault (docs/adr/0038), never a call through the person's login.
export function tokenFor(tokens: AppTokens, repo: string): () => Promise<string> {
	return async () => {
		try {
			return await tokens.token(repo);
		} catch (fault) {
			throw new PassingFault(
				`the Nightjar App got no token for ${repo}, and Nightjar does not call GitHub as you instead: ${why(fault)}`,
				{ cause: fault }
			);
		}
	};
}

// A gh whose every call about `repo` carries that repo's installation token as GH_TOKEN, so it acts as the App and never as the person gh is signed in as.
export function appGh(gh: GhRunner, tokens: AppTokens, repo: string): GhRunner {
	const token = tokenFor(tokens, repo);
	return async (args, env?: Env) => gh(args, { ...env, GH_TOKEN: await token() });
}
