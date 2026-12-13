import { describe, expect, it } from 'vitest';
import { secretSpots } from './push-protection.js';

// what `git push` prints when GitHub's push protection refuses it, as GitHub words it; GitHub never prints the secret, so the stand-in value is planted in a line to show nothing but the paths is read (and is no token's shape, so no scanner stops this file)
const TOKEN = 'not-a-token-just-a-value-0123';
const REFUSED = [
	'remote: error: GH013: Repository rule violations found for refs/heads/factory/1-a.',
	'remote: Review all repository rules at https://github.com/o/r/rules?ref=refs%2Fheads%2Ffactory%2F1-a',
	'remote: ',
	'remote: - GITHUB PUSH PROTECTION',
	'remote:   —————————————————————————————————————————',
	'remote:     Resolve the following violations before pushing again',
	'remote: ',
	'remote:     - Push cannot contain secrets',
	'remote: ',
	'remote:      ',
	'remote:       —— GitHub Personal Access Token ——————————————————————',
	'remote:        locations:',
	'remote:          - commit: 1a2b3c4d5e6f',
	'remote:            path: src/client.ts:12',
	'remote:          - commit: 1a2b3c4d5e6f',
	'remote:            path: .env',
	'remote:          - commit: 9f8e7d6c5b4a',
	'remote:            path: src/client.ts:12',
	'remote:      ',
	`remote:        (?) To push, remove secret from commit(s) or follow this URL to allow the secret. ${TOKEN}`,
	'remote:        https://github.com/o/r/security/secret-scanning/unblock-secret/2xYz',
	'remote: ',
	'To github.com:o/r.git',
	' ! [remote rejected] HEAD -> factory/1-a (push declined due to repository rule violations)',
	"error: failed to push some refs to 'github.com:o/r.git'"
].join('\n');

describe('secretSpots', () => {
	it('reads each file and line push protection named, once each, and nothing else', () => {
		const spots = secretSpots(REFUSED);
		expect(spots).toEqual([
			{ file: 'src/client.ts', line: 12 },
			{ file: '.env', line: null }
		]);
		expect(JSON.stringify(spots)).not.toContain(TOKEN);
	});

	it('answers an empty list for a refusal that names no place', () => {
		expect(
			secretSpots(
				'remote: error: GH013: Repository rule violations found\nremote: - GITHUB PUSH PROTECTION'
			)
		).toEqual([]);
	});

	it('is not a refusal of a rule that has nothing to do with secrets', () => {
		const branchRule = [
			'remote: error: GH013: Repository rule violations found for refs/heads/main.',
			'remote: - Changes must be made through a pull request.',
			' ! [remote rejected] HEAD -> main (push declined due to repository rule violations)'
		].join('\n');
		expect(secretSpots(branchRule)).toBeNull();
	});

	it('is not a refusal of a push that failed for another reason', () => {
		expect(secretSpots('remote: Permission denied\nfatal: unable to access')).toBeNull();
		expect(secretSpots(' ! [rejected] HEAD -> factory/1-a (fetch first)')).toBeNull();
	});
});
