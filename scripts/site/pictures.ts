// The `nightjar ui` pictures the Articles show (`npm run pictures -- --out DIR`), shot with Playwright from the `ui:dev` scenarios at deploy time and never committed. An Article writes one as `![alt](https://nonameolsson.github.io/nightjar/pictures/<name>.png)`, so GitHub shows it from the site; the reader (scripts/site/reader.ts) fails a name this list lacks, and the site build shows it as a `<picture>` with its dark twin. Playwright loads only when the pictures are shot, so `npm run check` and the site build need no browser.
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import type { Browser } from 'playwright';
import { UI_NOW_ENV } from '../ui-dev-clock.js';

// where an Article points at a picture: the deployed site's own copy
export const PICTURES_URL = 'https://nonameolsson.github.io/nightjar/pictures/';

// the instant the page and its made-up history stand at, so two runs on one commit shoot the same pixels
export const PICTURE_NOW = '2026-11-02T09:30:00.000Z';

export interface Viewport {
	readonly width: number;
	readonly height: number;
}

export const VIEWPORT: Viewport = { width: 1280, height: 800 };

export interface Picture {
	// its file, `<name>.png` and `<name>-dark.png`
	readonly name: string;
	// the `npm run ui:dev` scenario it is shot from
	readonly scenario: string;
	// the page's address, such as `/#today` or `/features/272`
	readonly route: string;
	// a Feature whose drawer is opened from its title on the route's view
	readonly drawer?: string;
	readonly viewport?: Viewport;
}

export const PICTURES: readonly Picture[] = [
	{ name: 'today', scenario: 'building', route: '/#today' },
	{ name: 'board', scenario: 'building', route: '/#board' },
	{ name: 'drawer', scenario: 'building', route: '/#board', drawer: '272' },
	{ name: 'review-round', scenario: 'review-round', route: '/features/272' },
	{ name: 'conflict-fix', scenario: 'conflict-fix', route: '/features/272' },
	{ name: 'fleet', scenario: 'fleet', route: '/#fleet' }
];

// The picture an address in an Article names: the listed picture, or why the name is none of the list's; null for an address outside the pictures.
export function pictureAt(
	href: string,
	pictures: readonly Picture[] = PICTURES
): { readonly picture: Picture } | { readonly unlisted: string } | null {
	if (!href.startsWith(PICTURES_URL)) return null;
	const file = href.slice(PICTURES_URL.length);
	const name = /^([a-z0-9-]+)\.png$/.exec(file)?.[1];
	const picture = pictures.find((p) => p.name === name);
	if (picture !== undefined) return { picture };
	const names = pictures.map((p) => `${p.name}.png`).join(', ');
	return {
		unlisted: `a picture ${file} that scripts/site/pictures.ts does not list: name one of ${names}`
	};
}

// the files one picture is shot to, by scheme
export const pictureFiles = (name: string) =>
	({ light: `${name}.png`, dark: `${name}-dark.png` }) as const;

// The pictures by the scenario they are shot from, in the list's order, so each scenario's page starts once.
export function byScenario(pictures: readonly Picture[] = PICTURES): Map<string, Picture[]> {
	const out = new Map<string, Picture[]>();
	for (const p of pictures) out.set(p.scenario, [...(out.get(p.scenario) ?? []), p]);
	return out;
}

// A port no one listens on, for one scenario's page.
async function freePort(): Promise<number> {
	return new Promise((done, fail) => {
		const server = createServer();
		server.once('error', fail);
		server.listen(0, '127.0.0.1', () => {
			const address = server.address();
			const port = typeof address === 'object' && address !== null ? address.port : 0;
			server.close(() => done(port));
		});
	});
}

// Starts one scenario's page on `port` at the fixed instant, and resolves with its address once it has read the fake Tracker (ui-dev prints the address only then).
async function startScenario(
	scenario: string,
	port: number
): Promise<{ child: ChildProcess; url: string }> {
	const child = spawn(process.execPath, ['--import', 'tsx', 'scripts/ui-dev.ts', scenario], {
		stdio: ['ignore', 'pipe', 'inherit'],
		// served once, with no watcher to restart it; the server's times in UTC, as the browser's
		env: {
			...process.env,
			PORT: String(port),
			[UI_NOW_ENV]: PICTURE_NOW,
			NIGHTJAR_UI_DEV_WATCHED: '1',
			TZ: 'UTC'
		}
	});
	const url = await new Promise<string>((done, fail) => {
		let seen = '';
		child.stdout.on('data', (chunk: Buffer) => {
			seen += chunk.toString();
			const found = /(http:\/\/127\.0\.0\.1:\d+)/.exec(seen)?.[1];
			if (found !== undefined) done(found);
		});
		child.once('exit', (code) =>
			fail(new Error(`ui:dev ${scenario} exited with ${String(code)} before it served`))
		);
	});
	return { child, url };
}

async function stopScenario(child: ChildProcess): Promise<void> {
	if (child.exitCode !== null) return;
	const exited = new Promise<void>((done) => child.once('exit', () => done()));
	child.kill('SIGTERM');
	await exited;
}

// Shoots one picture in both schemes into `out`.
async function shoot(browser: Browser, base: string, picture: Picture, out: string): Promise<void> {
	const files = pictureFiles(picture.name);
	for (const scheme of ['light', 'dark'] as const) {
		const context = await browser.newContext({
			viewport: picture.viewport ?? VIEWPORT,
			deviceScaleFactor: 2,
			colorScheme: scheme,
			reducedMotion: 'reduce',
			timezoneId: 'UTC',
			locale: 'en-US'
		});
		try {
			const page = await context.newPage();
			await page.clock.setFixedTime(new Date(PICTURE_NOW));
			await page.goto(`${base}${picture.route}`, { waitUntil: 'load' });
			if (picture.drawer !== undefined) {
				await page.locator(`button[data-feature="${picture.drawer}"]:visible`).first().click();
				await page.locator('#feature[open]').waitFor();
				// the drawer reads the Feature from the fake Tracker after it opens
				await page
					.locator('#feature-body')
					.filter({ hasNotText: 'loading from the Tracker' })
					.waitFor();
			}
			// Playwright waits for the page's fonts before it shoots
			await page.screenshot({ path: join(out, files[scheme]), animations: 'disabled' });
		} finally {
			await context.close();
		}
	}
}

// Shoots every picture of the list into `out`, starting each scenario's page once.
export async function shootPictures(
	out: string,
	pictures: readonly Picture[] = PICTURES
): Promise<void> {
	mkdirSync(out, { recursive: true });
	const { chromium } = await import('playwright');
	const browser = await chromium.launch();
	try {
		for (const [scenario, shots] of byScenario(pictures)) {
			const { child, url } = await startScenario(scenario, await freePort());
			try {
				for (const picture of shots) {
					await shoot(browser, url, picture, out);
					console.log(`pictures: ${picture.name} (${scenario} ${picture.route})`);
				}
			} finally {
				await stopScenario(child);
			}
		}
	} finally {
		await browser.close();
	}
}

if (import.meta.filename === process.argv[1]) {
	const { values } = parseArgs({ options: { out: { type: 'string' } } });
	if (values.out === undefined || values.out === '') {
		console.error('usage: npm run pictures -- --out DIR');
		process.exit(2);
	}
	await shootPictures(values.out);
	console.log(`pictures: ${String(PICTURES.length * 2)} files in ${values.out}/`);
}
