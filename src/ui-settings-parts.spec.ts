// What the Settings page's two forms share: which requests came through the `--allow-host` name, how a value and a description are said, and a Save bar whose ids are its own.
import { describe, expect, it } from 'vitest';
import { html } from './html.js';
import { originHtml, said, saveBar, settingText, throughAllowHost } from './ui-settings-parts.js';

describe('throughAllowHost', () => {
	const here = { host: '127.0.0.1:4545' };

	it('is false for a request made on this machine, by either of its names', () => {
		expect(throughAllowHost(here, 4545)).toBe(false);
		expect(throughAllowHost({ host: 'localhost:4545' }, 4545)).toBe(false);
		expect(throughAllowHost({ ...here, origin: 'http://127.0.0.1:4545' }, 4545)).toBe(false);
	});

	it('is true for another name, another port, and what a proxy adds or the page’s own address gives away', () => {
		for (const headers of [
			{},
			{ host: 'box.tail1.ts.net' },
			{ host: '127.0.0.1:4546' },
			{ ...here, origin: 'https://box.tail1.ts.net' },
			{ ...here, 'x-forwarded-for': '100.64.0.7' },
			{ ...here, 'x-forwarded-host': 'box.tail1.ts.net' },
			{ ...here, forwarded: 'for=100.64.0.7' }
		])
			expect(throughAllowHost(headers, 4545), JSON.stringify(headers)).toBe(true);
	});
});

describe('the words of a setting', () => {
	it('says a value with its unit', () => {
		expect(settingText(false, '')).toBe('off');
		expect(settingText(15, '$')).toBe('$15');
		expect(settingText(1, 'minutes')).toBe('1 minute');
		expect(settingText('npm test', '')).toBe('npm test');
	});

	it('draws a description’s code and its named line, and escapes the rest', () => {
		expect(String(said('Run `npm test` on a **Workflow:** line <b>'))).toBe(
			'Run <code>npm test</code> on a <strong>Workflow:</strong> line &#60;b&#62;'
		);
	});

	it('marks a value as set or the default', () => {
		const origin = String(originHtml(html`x-by`, true, html`set by the repo`, 'default: on'));
		expect(origin).toContain('id="x-by"');
		expect(origin).toContain('data-origin="set"');
		expect(origin).toContain('default: on');
	});
});

describe('saveBar', () => {
	it('names what its button does, with Undo where a save can be put back and Discard where not', () => {
		const yours = String(saveBar('set', html`Save`, 'undo'));
		const repo = String(saveBar('repo', html`Save as a draft pull request`, 'discard'));
		expect(yours).toContain('data-set-undo');
		expect(yours).not.toContain('data-set-discard');
		expect(repo).not.toContain('data-set-undo');
		expect(repo).toContain('data-set-discard');
		expect(repo).toContain('>Save as a draft pull request</button>');
		// both stand on one page, so no id is in both
		const ids = (bar: string) => [...bar.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
		expect(ids(yours)).toHaveLength(2);
		expect(ids(repo).filter((id) => ids(yours).includes(id))).toEqual([]);
	});
});
