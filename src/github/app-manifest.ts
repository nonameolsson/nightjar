// GitHub's App manifest flow (docs/adr/0051): the manifest `nightjar app` posts to GitHub's new-App page, and the trade of the code GitHub sends back for the new App's credentials. The trade goes through the `request` seam, as the App's tokens do (src/github/app-token.ts).
import { z } from 'zod';
import { why } from '../say.js';
import type { AppRequest } from './app-token.js';

const API = 'https://api.github.com';

// where the App's homepage points: Nightjar's docs
const HOMEPAGE = 'https://nonameolsson.github.io/nightjar/';

// what the App's own page on GitHub says it is
const DESCRIPTION =
	'Nightjar builds GitHub issues into draft pull requests. It comments on the issues it works on and never merges on its own.';

// What a Nightjar App may do: read and write the issues, pull requests and contents it acts on; read the checks, commit statuses and Actions logs on its drafts, for the Pull-check pass; and read the metadata every App reads. Nothing more. An App made before a permission was added lacks it until its owner adds it, which `missingPermissions` tells.
export const APP_PERMISSIONS = {
	issues: 'write',
	pull_requests: 'write',
	contents: 'write',
	checks: 'read',
	statuses: 'read',
	actions: 'read',
	metadata: 'read'
} as const;

// GitHub's own names of the permissions, as an App's settings page lists them.
const PERMISSION_NAMES: Readonly<Record<string, string>> = {
	issues: 'Issues',
	pull_requests: 'Pull requests',
	contents: 'Contents',
	checks: 'Checks',
	statuses: 'Commit statuses',
	actions: 'Actions',
	metadata: 'Metadata'
};

const LEVELS = ['read', 'write', 'admin'];

// The permissions Nightjar needs that `granted`, what GitHub says a token may do, lacks, as the App's settings page names them with the level to pick: `Checks: read`.
export function missingPermissions(granted: Readonly<Record<string, string>>): string[] {
	return Object.entries(APP_PERMISSIONS)
		.filter(([key, level]) => LEVELS.indexOf(granted[key] ?? '') < LEVELS.indexOf(level))
		.map(([key, level]) => `${PERMISSION_NAMES[key] ?? key}: ${level}`);
}

// The manifest GitHub reads to make the App. It names no webhook and no events: Nightjar asks GitHub, nothing calls it.
export interface AppManifest {
	readonly name: string;
	readonly url: string;
	readonly description: string;
	// where GitHub sends the person back with the code, once the App is made
	readonly redirect_url: string;
	readonly public: false;
	readonly default_permissions: typeof APP_PERMISSIONS;
}

export function appManifest(name: string, callback: string): AppManifest {
	return {
		name,
		url: HOMEPAGE,
		description: DESCRIPTION,
		redirect_url: callback,
		public: false,
		default_permissions: APP_PERMISSIONS
	};
}

// GitHub's page that makes an App from a manifest: under the person's account, or under the organization `org`. GitHub hands `state` back with the code.
export function newAppPage(org: string | undefined, state: string): string {
	const page =
		org === undefined
			? 'https://github.com/settings/apps/new'
			: `https://github.com/organizations/${encodeURIComponent(org)}/settings/apps/new`;
	return `${page}?state=${encodeURIComponent(state)}`;
}

// The App's General settings page, under the person's account or the organization `org`: the only place its logo can be set, as GitHub's manifest and API take none.
export const settingsPage = (org: string | undefined, slug: string): string =>
	`https://github.com/${org === undefined ? '' : `organizations/${encodeURIComponent(org)}/`}settings/apps/${encodeURIComponent(slug)}`;

// The App GitHub made, as the conversion gives it.
export interface MadeApp {
	readonly id: number;
	readonly slug: string;
	readonly name: string;
	// the account or organization that owns it
	readonly owner: string;
	// the App's private key, PEM
	readonly pem: string;
}

// Where the owner installs the App on their repos.
export const installLink = (slug: string): string =>
	`https://github.com/apps/${slug}/installations/new`;

// A conversion GitHub refused, or one that never reached it; its message says why.
export class ConversionFailure extends Error {}

const ConversionSchema = z.looseObject({
	id: z.int().positive(),
	slug: z.string().min(1),
	name: z.string(),
	owner: z.looseObject({ login: z.string() }),
	pem: z.string().min(1)
});
const MessageSchema = z.looseObject({ message: z.string() });

// Trades the code GitHub sent back for the App it made (`POST /app-manifests/{code}/conversions`, which takes no sign-in). A code is good once, for an hour.
export async function convertManifest(request: AppRequest, code: string): Promise<MadeApp> {
	let reply;
	try {
		reply = await request(`${API}/app-manifests/${encodeURIComponent(code)}/conversions`, {
			method: 'POST',
			headers: {
				Accept: 'application/vnd.github+json',
				'X-GitHub-Api-Version': '2022-11-28',
				'User-Agent': 'nightjar'
			}
		});
	} catch (fault) {
		throw new ConversionFailure(`could not reach GitHub to fetch the new App's key: ${why(fault)}`);
	}
	let json: unknown = null;
	try {
		json = JSON.parse(reply.text);
	} catch {
		// said below as GitHub's status alone
	}
	const parsed = ConversionSchema.safeParse(json);
	if (reply.status !== 201 || !parsed.success) {
		const message = MessageSchema.safeParse(json);
		throw new ConversionFailure(
			`GitHub refused to give the new App's key: HTTP ${String(reply.status)}${message.success ? `: ${message.data.message}` : ''}`
		);
	}
	const { id, slug, name, owner, pem } = parsed.data;
	return { id, slug, name, owner: owner.login, pem };
}
