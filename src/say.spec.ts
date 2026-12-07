import { describe, expect, it } from 'vitest';
import { withoutSecrets } from './say.js';

describe('withoutSecrets', () => {
	it('hides keys, tokens and header values, and keeps the words around them', () => {
		const said = [
			`key sk-ant-api03-${'a'.repeat(30)}`,
			`gh ghp_${'b'.repeat(36)}`,
			`hook whsec_${'c'.repeat(24)}`,
			'Authorization: Bearer abcdefghijkl',
			'token=abcd1234 and "api_key": "zyxw9876"'
		].join('\n');
		expect(withoutSecrets(said)).toBe(
			[
				'key [hidden]',
				'gh [hidden]',
				'hook [hidden]',
				'Authorization: Bearer [hidden]',
				'token=[hidden] and "api_key": "[hidden]"'
			].join('\n')
		);
	});

	it('leaves text with no credential as it is', () => {
		const said = 'API Error: 529 Overloaded; the prompt is too long';
		expect(withoutSecrets(said)).toBe(said);
	});
});
