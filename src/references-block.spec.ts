import { describe, expect, it } from 'vitest';
import { REFERENCES_MARK, splitReferences, unionLines } from './references-block.js';

const closes = (line: string) => /^Closes #\d+$/.test(line);

describe('splitReferences', () => {
	it('gives a body with no block as its text', () => {
		expect(splitReferences('Built it.\n', closes)).toEqual({ text: 'Built it.', lines: [] });
	});

	it('cuts the block out of the text and gives its lines', () => {
		const body = `Built it.\n\n${REFERENCES_MARK}\nCloses #1\nCloses #2`;
		expect(splitReferences(body, closes)).toEqual({
			text: 'Built it.',
			lines: ['Closes #1', 'Closes #2']
		});
	});

	it('keeps the marks of Nightjar below the block in the text, and out of the lines', () => {
		const body = `Built it.\n\n${REFERENCES_MARK}\nCloses #1\n<!-- nightjar-published -->`;
		expect(splitReferences(body, closes)).toEqual({
			text: 'Built it.\n\n<!-- nightjar-published -->',
			lines: ['Closes #1']
		});
	});

	it('gives several blocks, as #1058 piled up, as one text and each line once', () => {
		const block = `${REFERENCES_MARK}\nCloses #1044`;
		const body = [
			'Built it.',
			block,
			'<!-- nightjar-published -->',
			block,
			'<!-- nightjar-conflicts: handed to a person -->',
			block
		].join('\n\n');
		expect(splitReferences(body, closes)).toEqual({
			text: 'Built it.\n\n<!-- nightjar-published -->\n\n<!-- nightjar-conflicts: handed to a person -->',
			lines: ['Closes #1044']
		});
	});

	it('leaves a line after a blank line to the text', () => {
		const body = `${REFERENCES_MARK}\nCloses #1\n\nCloses #2 is said here`;
		expect(splitReferences(body, closes)).toEqual({
			text: 'Closes #2 is said here',
			lines: ['Closes #1']
		});
	});
});

describe('unionLines', () => {
	it('gives the first lines, then the others it lacks', () => {
		expect(unionLines(['a', 'b'], ['b', 'c'])).toEqual(['a', 'b', 'c']);
	});
});
