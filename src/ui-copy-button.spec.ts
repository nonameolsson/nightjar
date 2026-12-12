import { describe, expect, it } from 'vitest';
import { browserScript } from './browser-script.js';
import { runInStandIn } from './fakes/browser.js';

// The copy button of the page's shell script, over a stand-in page: what it says to a screen reader and on itself, and where it goes when the browser refuses the clipboard.
function press(options: {
	dataset: Record<string, string>;
	clipboard: 'allowed' | 'refused';
	// the `code` element beside the button, when it has one
	code?: boolean;
}) {
	const status = { textContent: '' };
	const assigned: string[] = [];
	const selected: string[] = [];
	const timers: (() => void)[] = [];
	const code = options.code ? { id: 'code' } : null;
	const button = {
		dataset: { ...options.dataset },
		textContent: 'Copy JSON',
		parentElement: { querySelector: (sel: string) => (sel === 'code' ? code : null) },
		closest: () => button
	};
	let click: ((e: { target: unknown }) => void) | undefined;
	runInStandIn(browserScript('shell').source, {
		matchMedia: () => ({ matches: false, addEventListener: () => {} }),
		location: { assign: (to: string) => assigned.push(to) },
		setTimeout: (f: () => void) => timers.push(f),
		clearTimeout: () => {},
		getSelection: () => ({
			removeAllRanges: () => {},
			addRange: () => selected.push('range')
		}),
		navigator: {
			clipboard: {
				writeText: () =>
					options.clipboard === 'allowed' ? Promise.resolve() : Promise.reject(new Error('refused'))
			}
		},
		document: {
			getElementById: (id: string) => (id === 'copy-said' ? status : null),
			createElement: () => ({}),
			createRange: () => ({ selectNodeContents: () => {} }),
			addEventListener: (type: string, f: (e: { target: unknown }) => void) => {
				if (type === 'click') click ??= f;
			}
		}
	});
	click?.({ target: button });
	return {
		button,
		status,
		assigned,
		selected,
		// the promises the press waits on settle, then the moment the word stays for passes
		settled: async () => {
			for (let n = 0; n < 5; n += 1) await Promise.resolve();
		},
		later: () => {
			for (const f of timers.splice(0)) f();
		}
	};
}

describe('the copy button', () => {
	it('says what it copied, the command unless the button names something else, and goes back to its label', async () => {
		const command = press({ dataset: { copy: 'nightjar --watch' }, clipboard: 'allowed' });
		await command.settled();
		expect(command.button.textContent).toBe('copied');
		expect(command.status.textContent).toBe('Copied the command.');
		command.later();
		expect(command.button.textContent).toBe('Copy JSON');

		const json = press({
			dataset: { copy: '{}', copyWhat: 'the JSON' },
			clipboard: 'allowed'
		});
		await json.settled();
		expect(json.status.textContent).toBe('Copied the JSON.');
	});

	it('selects the text beside the button when the browser refuses the copy, and names what is selected', async () => {
		const json = press({
			dataset: { copy: '{}', copyWhat: 'the JSON', copyElse: '/workflows/templates/qa#entry' },
			clipboard: 'refused',
			code: true
		});
		await json.settled();
		expect(json.selected).toEqual(['range']);
		expect(json.button.textContent).toBe('selected');
		expect(json.status.textContent).toBe(
			'Could not copy it: the JSON is selected, press Command or Control C.'
		);
		// text to select beside it, so it stays on the page
		expect(json.assigned).toEqual([]);
	});

	it('opens the page that shows the text when a refused copy has none beside it and the button points to one', async () => {
		const row = press({
			dataset: { copy: '{}', copyWhat: 'the JSON', copyElse: '/workflows/templates/qa#entry' },
			clipboard: 'refused'
		});
		await row.settled();
		expect(row.assigned).toEqual(['/workflows/templates/qa#entry']);
		expect(row.status.textContent).toBe(
			'Could not copy it: opening the page that shows the JSON to select.'
		);
		// it leaves the page, so the button does not say "not copied"
		expect(row.button.textContent).toBe('Copy JSON');
	});

	it('says it could not copy when a refused copy has no text beside it and nowhere to point to', async () => {
		const lone = press({ dataset: { copy: 'x' }, clipboard: 'refused' });
		await lone.settled();
		expect(lone.assigned).toEqual([]);
		expect(lone.button.textContent).toBe('not copied');
		expect(lone.status.textContent).toBe('Could not copy it.');
	});
});
