import { describe, expect, it } from 'vitest';
import { FOOTER } from './fakes/footer.js';
import { STATUS_MARKER, statusNoteOf } from './tracker.js';

const note = (author: string, words: string, footer = true) => ({
	author,
	body: `${STATUS_MARKER}\n**Building**: ${words}${footer ? FOOTER : ''}`
});

describe('statusNoteOf', () => {
	it("finds the first note of the login Nightjar acts as, and no one else's", () => {
		const comments = [note('bea', 'hers'), note('ann', 'first'), note('ann', 'second')];
		expect(statusNoteOf(comments, 'ann')?.body).toContain('first');
		expect(statusNoteOf([note('bea', 'hers')], 'ann')).toBeUndefined();
	});

	it("takes the owner's note, marker and footer both, while a Nightjar App's bot has written none", () => {
		const owners = note('ann', 'from before the App');
		expect(statusNoteOf([owners], 'nightjar-ann[bot]', 'Ann')).toBe(owners);
		expect(statusNoteOf([owners], 'nightjar-ann[bot]')).toBeUndefined();
	});

	it("takes the bot's own note over the owner's", () => {
		const comments = [note('ann', 'from before the App'), note('nightjar-ann[bot]', 'its own')];
		expect(statusNoteOf(comments, 'nightjar-ann[bot]', 'ann')?.author).toBe('nightjar-ann[bot]');
	});

	it("takes no note of the owner's without the footer, as a person's copy of one", () => {
		const copied = note('ann', 'pasted', false);
		expect(statusNoteOf([copied], 'nightjar-ann[bot]', 'ann')).toBeUndefined();
	});

	it("takes no note of anyone but the owner's in the bot's place", () => {
		expect(statusNoteOf([note('bea', 'hers')], 'nightjar-ann[bot]', 'ann')).toBeUndefined();
	});
});
