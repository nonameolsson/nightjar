// A static server of site-dist/ for `npm run site:test` (scripts/site/site-test.ts), standing in for GitHub Pages: the site sits under `/nightjar/`, a folder's address serves its index.html, a folder named without its slash is sent on to it, and an address the site lacks serves 404.html with the status 404.
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';

// where GitHub Pages serves the site
export const BASE = '/nightjar/';

const TYPES: Readonly<Record<string, string>> = {
	'.html': 'text/html; charset=utf-8',
	'.js': 'text/javascript; charset=utf-8',
	'.json': 'application/json; charset=utf-8',
	'.png': 'image/png',
	'.jpg': 'image/jpeg',
	'.woff2': 'font/woff2',
	'.svg': 'image/svg+xml',
	'.css': 'text/css; charset=utf-8'
};

export const contentType = (file: string): string =>
	TYPES[extname(file)] ?? 'application/octet-stream';

// The file under the site's folder an address names, as a relative path; null for an address outside the site or one that climbs out of it.
export function sitePath(address: string): string | null {
	const path = address.split(/[?#]/)[0] ?? '';
	if (!path.startsWith(BASE)) return null;
	let rest: string;
	try {
		rest = decodeURIComponent(path.slice(BASE.length));
	} catch {
		return null;
	}
	const parts = rest.split('/');
	if (parts.some((p) => p === '..' || p === '.' || p.includes('\\')) || rest.includes('\0'))
		return null;
	return rest === '' || rest.endsWith('/') ? `${rest}index.html` : rest;
}

// What the server answers to an address: a file with its status, or a redirect to the folder's address.
export type Answer =
	| { readonly kind: 'file'; readonly status: 200 | 404; readonly file: string }
	| { readonly kind: 'redirect'; readonly to: string };

export function answer(root: string, address: string): Answer {
	const notFound: Answer = { kind: 'file', status: 404, file: join(root, '404.html') };
	const path = sitePath(address);
	if (path === null) return notFound;
	const file = join(root, path);
	if (!existsSync(file)) return notFound;
	if (statSync(file).isDirectory()) {
		// built from the checked path under BASE, never from the raw address, so the redirect stays on the site
		const to = `${BASE}${path.split('/').map(encodeURIComponent).join('/')}/`;
		return existsSync(join(file, 'index.html')) ? { kind: 'redirect', to } : notFound;
	}
	return { kind: 'file', status: 200, file };
}

// Serves `root` on a free port of 127.0.0.1 until closed.
export async function serveSite(
	root: string
): Promise<{ readonly origin: string; readonly close: () => Promise<void> }> {
	const server = createServer((req, res) => {
		const found = answer(root, req.url ?? '/');
		if (found.kind === 'redirect') {
			res.writeHead(301, { location: found.to }).end();
			return;
		}
		res.writeHead(found.status, { 'content-type': contentType(found.file) });
		createReadStream(found.file).pipe(res);
	});
	await new Promise<void>((done, fail) => {
		server.once('error', fail);
		server.listen(0, '127.0.0.1', () => done());
	});
	const address = server.address();
	const port = typeof address === 'object' && address !== null ? address.port : 0;
	return {
		origin: `http://127.0.0.1:${String(port)}`,
		close: () =>
			new Promise<void>((done) => {
				server.closeAllConnections();
				server.close(() => done());
			})
	};
}
