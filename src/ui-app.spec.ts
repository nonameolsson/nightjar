import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { appIcon, appManifest, iconPath, MANIFEST_PATH } from './ui-app.js';

describe('the page as an app', () => {
	it('has a manifest a browser installs: a window of its own, with icons of 192 and 512 pixels', () => {
		const manifest = JSON.parse(appManifest()) as Record<string, unknown>;
		expect(MANIFEST_PATH).toBe('/app.webmanifest');
		expect(manifest).toMatchObject({
			name: 'nightjar',
			start_url: '/',
			scope: '/',
			display: 'standalone',
			launch_handler: { client_mode: 'focus-existing' }
		});
		expect(manifest.icons).toEqual([
			{ src: '/app-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
			{ src: '/app-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' }
		]);
		expect(iconPath(192)).toBe('/app-192.png');
	});

	it('draws its icon as a PNG of the size asked: Ink at the tile, Paper in the crescent, clear past the corners', () => {
		const png = appIcon(64);
		expect(png.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]));
		expect(png.readUInt32BE(16)).toBe(64);
		expect(png.readUInt32BE(20)).toBe(64);
		const idat = png.indexOf('IDAT');
		const rows = inflateSync(png.subarray(idat + 4, idat + 4 + png.readUInt32BE(idat - 4)));
		const pixel = (x: number, y: number) => {
			const at = y * (1 + 64 * 4) + 1 + x * 4;
			return [...rows.subarray(at, at + 4)];
		};
		expect(pixel(0, 0)).toEqual([0, 0, 0, 0]);
		expect(pixel(32, 2)).toEqual([0x37, 0x35, 0x2f, 255]);
		// the crescent's lower left, inside the moon and past the bite
		expect(pixel(18, 44)).toEqual([255, 255, 255, 255]);
	});
});
