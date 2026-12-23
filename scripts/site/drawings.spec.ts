import { describe, expect, it } from 'vitest';
import { birdFiles, factory, perch, skyOf } from './drawings.js';

describe('birdFiles', () => {
	it('ships the bird awake with its lid hidden, and asleep with its eye hidden', () => {
		const [awake, asleep] = birdFiles();
		expect(awake?.path).toBe('bird.svg');
		expect(awake?.html).toContain('class="lid" display="none"');
		expect(awake?.html).not.toContain('class="eye" display="none"');
		expect(asleep?.path).toBe('bird-asleep.svg');
		expect(asleep?.html).toContain('class="eye" display="none"');
		expect(asleep?.html).not.toContain('class="lid" display="none"');
	});
});

describe('the drawings', () => {
	it('show the bird asleep in the evening and awake after it, from the page it is on', () => {
		expect(factory('', 'evening')).toContain('href="bird-asleep.svg"');
		expect(perch('../', 'night')).toContain('href="../bird.svg"');
		expect(perch('/nightjar/docs/', 'morning')).toContain('href="/nightjar/docs/bird.svg"');
	});
});

describe('skyOf', () => {
	it('gives a group its part of the night, and a new one the evening', () => {
		expect(skyOf('build')).toBe('night');
		expect(skyOf('a-new-group')).toBe('evening');
		expect(skyOf('constructor')).toBe('evening');
	});
});
