import * as fc from 'fast-check';
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { browserScript } from './browser-script.js';
import { holds } from './fakes/property.js';

// src/browser/tripwire.ts over the guarded files of several Features, each with its buttons and its line, pressed, answered and drawn again in any order
const FILES = ['package.json', 'a b.json', 'x"y<z>.ts', 'é/🌙.yml'];
const POSTS = ['/features/8/tripwire', '/features/o%2Fapp%239/tripwire'];
const post = fc.constantFrom(...POSTS);
const file = fc.constantFrom(...FILES);
type How = 'kept' | 'refused' | 'no JSON' | 'not reached';
type Action =
	| { do: 'press'; post: string; file: string }
	| { do: 'answer'; answer: How }
	| { do: 'redraw'; files: string[] };
const answer = fc.constantFrom<How>('kept', 'refused', 'no JSON', 'not reached');
const action: fc.Arbitrary<Action> = fc.oneof(
	{ weight: 3, arbitrary: fc.record({ do: fc.constant('press' as const), post, file }) },
	{ weight: 3, arbitrary: fc.record({ do: fc.constant('answer' as const), answer }) },
	{
		weight: 1,
		arbitrary: fc.record({
			do: fc.constant('redraw' as const),
			// a run may move a file between steps, or take one away and bring it back
			files: fc.shuffledSubarray(FILES)
		})
	}
);

const wordsFor = (name: string, how: How) =>
	({
		kept: `${name}: Kept.`,
		refused: `Could not save the call on ${name}: it has changed`,
		'no JSON': `Could not save the call on ${name}: the page answered 502`,
		'not reached': `Could not save the call on ${name}: the page did not answer. Is \`nightjar ui\` still running?`
	})[how];
const settled = () => new Promise((done) => setTimeout(done, 0));

// `oneLine`: the Feature page, whose one line stands for every file; else the drawer and the factory, with a line under each file of each Feature
// a run that fails closes its window too, or the windows of a shrink fill the memory
async function follows(actions: readonly Action[], oneLine: boolean) {
	const window = new Window({
		url: 'http://127.0.0.1/',
		settings: {
			enableJavaScriptEvaluation: true,
			suppressInsecureJavaScriptEnvironmentWarning: true
		}
	});
	try {
		await plays(window, actions, oneLine);
	} finally {
		await window.happyDOM.close();
	}
}

async function plays(window: Window, actions: readonly Action[], oneLine: boolean) {
	const doc = window.document;
	const posts = oneLine ? POSTS.slice(0, 1) : POSTS;
	const panels = doc.createElement('main');
	panels.id = 'panels';
	doc.body.append(panels);
	const lineFor = (to: string | null, name: string | null) => {
		const line = doc.createElement('p');
		line.setAttribute('data-call-said', to ?? '');
		if (name !== null) line.setAttribute('data-file', name);
		panels.append(line);
	};
	const draw = (files: readonly string[]) => {
		panels.textContent = '';
		for (const to of posts)
			for (const name of files) {
				const button = doc.createElement('button');
				button.setAttribute('data-tripwire-call', 'keep');
				button.setAttribute('data-file', name);
				button.setAttribute('data-post', to);
				panels.append(button);
				if (!oneLine) lineFor(to, name);
			}
		if (oneLine) lineFor(null, null);
		panels.dispatchEvent(new window.Event('head-drawn'));
	};
	// what ends each post that waits for its answer
	const waiting: ((how: How) => void)[] = [];
	const fetch = () =>
		new Promise((done, fail) => {
			waiting.push((how) => {
				if (how === 'not reached') fail(new Error('offline'));
				else
					done({
						ok: how === 'kept',
						status: how === 'kept' ? 200 : how === 'refused' ? 409 : 502,
						json: () =>
							how === 'no JSON'
								? Promise.reject(new Error('no JSON'))
								: Promise.resolve({ said: 'Kept.', why: how === 'kept' ? '' : 'it has changed' })
					});
			});
		});
	Object.assign(window, { fetch });
	draw(FILES);
	window.eval(browserScript('tripwire').source);

	// what each file of each Feature was last told, and what the last press of all was
	const told = new Map<string, string>();
	let last = '';
	let saving: { to: string; name: string } | null = null;
	const tell = (to: string, name: string, words: string) => {
		told.set(`${to} ${name}`, words);
		last = words;
	};
	for (const act of actions) {
		if (act.do === 'press') {
			const to = oneLine ? POSTS[0] : act.post;
			const button = [...panels.querySelectorAll('button')].find(
				(b) => b.getAttribute('data-post') === to && b.getAttribute('data-file') === act.file
			);
			if (button === undefined || to === undefined) continue;
			button.click();
			// one call at a time: a press while one is saved does nothing
			if (saving === null) {
				saving = { to, name: act.file };
				tell(to, act.file, 'Saving…');
			}
		} else if (act.do === 'answer') {
			if (saving === null) continue;
			waiting.shift()?.(act.answer);
			await settled();
			tell(saving.to, saving.name, wordsFor(saving.name, act.answer));
			saving = null;
		} else draw(act.files);

		for (const line of panels.querySelectorAll('p')) {
			const to = line.getAttribute('data-call-said') ?? '';
			const name = line.getAttribute('data-file');
			expect(line.textContent, `${to} ${name ?? ''}`).toBe(
				name === null ? last : (told.get(`${to} ${name}`) ?? '')
			);
		}
		for (const button of panels.querySelectorAll('button'))
			expect(button.getAttribute('aria-disabled') === 'true').toBe(saving !== null);
	}
}

const actions = fc.array(action, { maxLength: 24, size: 'max' });

describe('the line a call on a Tripwire says', () => {
	it('under each file says what the last press on that file came to, whatever is pressed and drawn', async () => {
		await holds(
			fc.property(actions, (all) => follows(all, false)),
			1_000
		);
	}, 60_000);

	it('where one line stands for every file, says what the last press came to', async () => {
		await holds(
			fc.property(actions, (all) => follows(all, true)),
			1_000
		);
	}, 60_000);
});
