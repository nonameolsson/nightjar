import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { answer, contentType, sitePath } from './serve.js';

describe('sitePath', () => {
	it("serves a folder's index.html under /nightjar/", () => {
		expect(sitePath('/nightjar/')).toBe('index.html');
		expect(sitePath('/nightjar/run/')).toBe('run/index.html');
		expect(sitePath('/nightjar/run/?q=1#the-go')).toBe('run/index.html');
		expect(sitePath('/nightjar/search.json')).toBe('search.json');
		expect(sitePath('/nightjar/pictures/board%2Ddark.png')).toBe('pictures/board-dark.png');
	});

	it('names no file outside the site', () => {
		expect(sitePath('/')).toBeNull();
		expect(sitePath('/other/index.html')).toBeNull();
		expect(sitePath('/nightjar/../package.json')).toBeNull();
		expect(sitePath('/nightjar/%2e%2e/package.json')).toBeNull();
		expect(sitePath('/nightjar/%E0%A4%A')).toBeNull();
	});
});

describe('answer', () => {
	const root = mkdtempSync(join(tmpdir(), 'nightjar-serve-'));
	afterAll(() => rmSync(root, { recursive: true, force: true }));
	mkdirSync(join(root, 'run'));
	writeFileSync(join(root, 'index.html'), 'home');
	writeFileSync(join(root, 'run/index.html'), 'run');
	writeFileSync(join(root, '404.html'), 'lost');

	it('serves a file the site has', () => {
		expect(answer(root, '/nightjar/run/')).toEqual({
			kind: 'file',
			status: 200,
			file: join(root, 'run/index.html')
		});
	});

	it('sends a folder named without its slash on to it', () => {
		expect(answer(root, '/nightjar/run')).toEqual({ kind: 'redirect', to: '/nightjar/run/' });
	});

	it('serves 404.html with the status 404 for an address the site lacks', () => {
		const lost = { kind: 'file', status: 404, file: join(root, '404.html') };
		expect(answer(root, '/nightjar/no-such-page/')).toEqual(lost);
		expect(answer(root, '/elsewhere')).toEqual(lost);
	});
});

describe('contentType', () => {
	it('types the files the site holds', () => {
		expect(contentType('run/index.html')).toBe('text/html; charset=utf-8');
		expect(contentType('search.js')).toBe('text/javascript; charset=utf-8');
		expect(contentType('pictures/board.png')).toBe('image/png');
	});
});
