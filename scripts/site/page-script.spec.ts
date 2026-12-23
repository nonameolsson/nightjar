import { Script } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { pageScript } from './page-script.js';

describe('pageScript', () => {
	// what it does is driven in a browser by `npm run site:test`
	it('compiles as a classic script', () => {
		expect(() => new Script(pageScript())).not.toThrow();
	});
});
