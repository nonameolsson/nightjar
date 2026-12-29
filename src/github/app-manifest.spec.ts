// GitHub's App manifest flow, over a faked `request`: the manifest, the new-App page, and the trade of GitHub's code for the App.
import { describe, expect, it } from 'vitest';
import type { AzureDevOpsCall } from '../azure-devops/api.js';
import {
	APP_PERMISSIONS,
	missingPermissions,
	appManifest,
	ConversionFailure,
	convertManifest,
	installLink,
	newAppPage,
	settingsPage
} from './app-manifest.js';
import type { AppRequest } from './app-token.js';

// A request that answers each call with `status` and `body`, and keeps what was asked.
function answering(status: number, body: unknown) {
	const asked: { url: string; call: AzureDevOpsCall }[] = [];
	const request: AppRequest = (url, call) => {
		asked.push({ url, call });
		return Promise.resolve({ status, text: JSON.stringify(body) });
	};
	return { asked, request };
}

const CONVERTED = {
	id: 123456,
	slug: 'nightjar-ann',
	name: 'nightjar-ann',
	owner: { login: 'ann' },
	pem: "the App's private key, as PEM\n",
	client_secret: 'kept by GitHub'
};

describe('the App manifest', () => {
	it('names the callback, write on issues, pull requests and contents, read on checks, statuses, Actions and metadata, and no webhook', () => {
		const manifest = appManifest('nightjar-ann', 'http://127.0.0.1:4547/callback');
		expect(manifest.redirect_url).toBe('http://127.0.0.1:4547/callback');
		expect(manifest.default_permissions).toEqual({
			issues: 'write',
			pull_requests: 'write',
			contents: 'write',
			checks: 'read',
			statuses: 'read',
			actions: 'read',
			metadata: 'read'
		});
		expect(APP_PERMISSIONS).toBe(manifest.default_permissions);
		expect(manifest.public).toBe(false);
		expect(manifest).not.toHaveProperty('hook_attributes');
		expect(manifest).not.toHaveProperty('default_events');
	});

	it('names each permission an App made earlier lacks, and none of an App with them all or more', () => {
		expect(
			missingPermissions({
				issues: 'write',
				pull_requests: 'read',
				contents: 'write',
				metadata: 'read'
			})
		).toEqual(['Pull requests: write', 'Checks: read', 'Commit statuses: read', 'Actions: read']);
		expect(missingPermissions({ ...APP_PERMISSIONS, checks: 'write' })).toEqual([]);
	});

	it("posts to the person's new-App page, or the organization's with one, carrying the state", () => {
		expect(newAppPage(undefined, 's1')).toBe('https://github.com/settings/apps/new?state=s1');
		expect(newAppPage('acme', 's2')).toBe(
			'https://github.com/organizations/acme/settings/apps/new?state=s2'
		);
	});

	it("links to the App's settings page, under the person or the organization", () => {
		expect(settingsPage(undefined, 'nightjar-ann')).toBe(
			'https://github.com/settings/apps/nightjar-ann'
		);
		expect(settingsPage('acme', 'nightjar-acme')).toBe(
			'https://github.com/organizations/acme/settings/apps/nightjar-acme'
		);
	});

	it("links to the App's install page by its slug", () => {
		expect(installLink('nightjar-ann')).toBe(
			'https://github.com/apps/nightjar-ann/installations/new'
		);
	});
});

describe('convertManifest', () => {
	it('trades the code for the App, unsigned, and keeps what Nightjar uses', async () => {
		const { asked, request } = answering(201, CONVERTED);
		expect(await convertManifest(request, 'c0de')).toEqual({
			id: 123456,
			slug: 'nightjar-ann',
			name: 'nightjar-ann',
			owner: 'ann',
			pem: CONVERTED.pem
		});
		expect(asked).toHaveLength(1);
		expect(asked[0]?.url).toBe('https://api.github.com/app-manifests/c0de/conversions');
		expect(asked[0]?.call.method).toBe('POST');
		expect(asked[0]?.call.headers).not.toHaveProperty('Authorization');
	});

	it("says GitHub's refusal in its own words", async () => {
		const { request } = answering(404, { message: 'Not Found' });
		const tried = convertManifest(request, 'used');
		await expect(tried).rejects.toThrow(ConversionFailure);
		await expect(tried).rejects.toThrow(
			"GitHub refused to give the new App's key: HTTP 404: Not Found"
		);
	});

	it('refuses an answer that holds no key', async () => {
		const { request } = answering(201, { ...CONVERTED, pem: undefined });
		await expect(convertManifest(request, 'c0de')).rejects.toThrow('HTTP 201');
	});

	it('says when GitHub could not be reached', async () => {
		const request: AppRequest = () => Promise.reject(new Error('network is unreachable'));
		await expect(convertManifest(request, 'c0de')).rejects.toThrow(
			"could not reach GitHub to fetch the new App's key: network is unreachable"
		);
	});
});
