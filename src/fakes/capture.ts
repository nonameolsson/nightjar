// A stand-in for the browser capture: it records each request and answers each page at each viewport as taken, writing no file, unless told to act as though no browser were found or a page never rendered.
import { join } from 'node:path';
import { NO_BROWSER, SHOT_MS, type Capture, type CaptureRequest, type Shot } from '../capture.js';

export interface FakeCapture {
	readonly capture: Capture;
	// each request, in order
	readonly requests: CaptureRequest[];
	// answers every page as the real one does when findBrowser found none, whatever browser it is given
	browserless: boolean;
	// the paths whose page times out, as one that never renders does
	readonly slow: Set<string>;
}

export function fakeCapture(): FakeCapture {
	const fake: FakeCapture = {
		requests: [],
		browserless: false,
		slow: new Set(),
		capture: (request) => {
			fake.requests.push(request);
			const shots = request.paths.flatMap((path, index) =>
				request.viewports.map((viewport): Shot => {
					const at = { path, viewport: viewport.name };
					if (fake.browserless) return { ...at, why: NO_BROWSER };
					if (fake.slow.has(path)) {
						return { ...at, why: `the page took more than ${String(SHOT_MS / 1000)} seconds` };
					}
					const file = join(request.folder, `${String(index + 1)}-${viewport.name}.png`);
					return { ...at, file };
				})
			);
			return Promise.resolve(shots);
		}
	};
	return fake;
}
