import { describe, expect, it } from 'vitest';
import { redirectPage } from './redirects.js';

describe('redirectPage', () => {
	it('escapes the targets it holds, so a target cannot open a tag', () => {
		const page = redirectPage('../run/"><b>', { a: '../x/"<' });
		expect(page).not.toContain('<b>');
		expect(page).toContain('data-to="../run/&#34;&#62;&#60;b&#62;"');
	});
});
