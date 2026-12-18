import { describe, expect, it } from 'vitest';
import { isOffline, offlineWords } from './offline.js';

describe('offlineWords', () => {
	it('says a lost connection in a few words, with what failed and the host it could not reach', () => {
		expect(
			offlineWords(
				'gh could not list the assigned issues: Get "https://api.github.com/repos/o/app/issues?state=open&per_page=100": dial tcp 4.225.11.201:443: connect: network is unreachable'
			)
		).toBe('gh could not list the assigned issues: no connection to api.github.com');
	});

	it('knows a name lookup that fails and a timeout as a lost connection too', () => {
		expect(
			offlineWords(
				'gh could not read issue #5: Get "https://api.github.com/x": dial tcp: lookup api.github.com: no such host'
			)
		).toBe('gh could not read issue #5: no connection to api.github.com');
		expect(offlineWords('getaddrinfo ENOTFOUND dev.azure.com')).toBe(
			'no connection to the network'
		);
		expect(
			offlineWords(
				'az could not read work items: Post "https://dev.azure.com/o/_apis/wit": dial tcp 1.2.3.4:443: i/o timeout'
			)
		).toBe('az could not read work items: no connection to dev.azure.com');
	});

	it('knows a refused or reset connection and a TLS handshake that timed out as a lost connection', () => {
		for (const dialer of [
			'connect: connection refused',
			'read: connection reset by peer',
			'net/http: TLS handshake timeout'
		]) {
			expect(
				offlineWords(
					`gh could not read the signed-in user: Get "https://api.github.com/user": ${dialer}`
				)
			).toBe('gh could not read the signed-in user: no connection to api.github.com');
		}
	});

	it('says the same of a line cut short after its address', () => {
		expect(
			offlineWords(
				'gh could not list the comments on #1071: Get "https://api.github.com/repos/o/app/issues/1071/comments": dial tcp 4.225.11.201:443:…'
			)
		).toBe('gh could not list the comments on #1071: no connection to api.github.com');
	});

	it('leaves any other fault as it is', () => {
		expect(offlineWords('gh: Bad Gateway')).toBe('gh: Bad Gateway');
		expect(offlineWords('gh could not read issue #5: HTTP 404: Not Found')).toBe(
			'gh could not read issue #5: HTTP 404: Not Found'
		);
	});
});

describe('isOffline', () => {
	it('knows a lost connection in the dialer’s words and in offlineWords’', () => {
		const raw =
			'gh could not read the signed-in user: Get "https://api.github.com/user": dial tcp 4.225.11.201:443: connect: network is unreachable';
		expect(isOffline(raw)).toBe(true);
		expect(isOffline(offlineWords(raw))).toBe(true);
	});

	it('does not take a refusal of the sign-in for one', () => {
		expect(isOffline('gh could not read the signed-in user: HTTP 401: Bad credentials')).toBe(
			false
		);
		expect(isOffline('To get started with GitHub CLI, please run:  gh auth login')).toBe(false);
	});
});
