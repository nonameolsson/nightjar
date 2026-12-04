// The page as an app of its own: the web app manifest and icons that let Chrome or Edge install `nightjar ui` in a window with no tabs and no address bar, so a link elsewhere opens in the browser and the page stays where it is.
import { crc32, deflateSync } from 'node:zlib';

export const MANIFEST_PATH = '/app.webmanifest';
export const ICON_SIZES = [192, 512] as const;
export const iconPath = (size: number) => `/app-${String(size)}.png`;

// the light palette's Ink and Paper (`ui-style.ts`), the tile the tab's icon draws
const INK = [0x37, 0x35, 0x2f] as const;
const PAPER = [0xff, 0xff, 0xff] as const;

// The manifest. The app is the origin, `http://127.0.0.1:<port>`, whatever repo serves it, so its name is Nightjar's; the window's title names the repo. A second launch focuses the window already open.
export function appManifest(): string {
	return JSON.stringify({
		id: '/',
		name: 'nightjar',
		short_name: 'nightjar',
		description: 'The Features Nightjar builds, live.',
		start_url: '/',
		scope: '/',
		display: 'standalone',
		launch_handler: { client_mode: 'focus-existing' },
		background_color: '#ffffff',
		theme_color: '#ffffff',
		icons: ICON_SIZES.map((size) => ({
			src: iconPath(size),
			sizes: `${String(size)}x${String(size)}`,
			type: 'image/png',
			purpose: 'any'
		}))
	});
}

// What covers the pixel at (x, y) of a tile `size` wide: the tab icon's shapes on its 32-unit grid, a crescent of Paper on a rounded Ink tile.
function shade(x: number, y: number, size: number): readonly number[] | null {
	const u = (x * 32) / size;
	const v = (y * 32) / size;
	const r = 7;
	const cx = Math.min(Math.max(u, r), 32 - r);
	const cy = Math.min(Math.max(v, r), 32 - r);
	if ((u - cx) ** 2 + (v - cy) ** 2 > r * r) return null;
	const moon = (u - 15) ** 2 + (v - 17) ** 2 <= 81;
	const bite = (u - 19.5) ** 2 + (v - 13.5) ** 2 <= 64;
	return moon && !bite ? PAPER : INK;
}

function chunk(type: string, data: Buffer): Buffer {
	const head = Buffer.alloc(8);
	head.writeUInt32BE(data.length, 0);
	head.write(type, 4, 'latin1');
	const crc = Buffer.alloc(4);
	crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
	return Buffer.concat([head, data, crc]);
}

// The icon as a PNG `size` pixels square, each pixel sampled 4 × 4 times so the edges are smooth.
export function appIcon(size: number): Buffer {
	const n = 4;
	const rows = Buffer.alloc(size * (1 + size * 4));
	for (let y = 0; y < size; y++) {
		const row = y * (1 + size * 4);
		for (let x = 0; x < size; x++) {
			let ink = 0;
			let paper = 0;
			for (let j = 0; j < n; j++)
				for (let i = 0; i < n; i++) {
					const c = shade(x + (i + 0.5) / n, y + (j + 0.5) / n, size);
					if (c === INK) ink++;
					else if (c === PAPER) paper++;
				}
			const at = row + 1 + x * 4;
			const hits = ink + paper;
			// colour averaged over the samples that hit, so the edge fades in alpha alone
			for (let k = 0; k < 3; k++)
				rows[at + k] =
					hits === 0 ? 0 : Math.round(((INK[k] ?? 0) * ink + (PAPER[k] ?? 0) * paper) / hits);
			rows[at + 3] = Math.round((hits * 255) / (n * n));
		}
	}
	const header = Buffer.alloc(13);
	header.writeUInt32BE(size, 0);
	header.writeUInt32BE(size, 4);
	header[8] = 8; // bit depth
	header[9] = 6; // RGBA
	return Buffer.concat([
		Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
		chunk('IHDR', header),
		chunk('IDAT', deflateSync(rows)),
		chunk('IEND', Buffer.alloc(0))
	]);
}
