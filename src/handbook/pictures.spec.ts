import { describe, expect, it } from 'vitest';
import { PICTURES_URL, pictureAt, pictureFiles, type Picture } from './pictures.js';

describe('pictureAt', () => {
	const list: Picture[] = [{ name: 'board', scenario: 'building', route: '/#board' }];

	it('finds a listed picture by its address on the site', () => {
		expect(pictureAt(`${PICTURES_URL}board.png`, list)).toEqual({ picture: list[0] });
	});

	it('says why a name the list lacks is none, naming the list', () => {
		expect(pictureAt(`${PICTURES_URL}gone.png`, list)).toEqual({
			unlisted:
				'a picture gone.png that src/handbook/pictures.ts does not list: name one of board.png'
		});
		expect(pictureAt(`${PICTURES_URL}board-dark.png`, list)).toHaveProperty('unlisted');
		expect(pictureAt(`${PICTURES_URL}board.jpg`, list)).toHaveProperty('unlisted');
	});

	it('leaves any other address alone', () => {
		expect(pictureAt('https://example.com/board.png', list)).toBeNull();
		expect(pictureAt('board.png', list)).toBeNull();
	});
});

describe('pictureFiles', () => {
	it('names a light and a dark file for a picture', () => {
		expect(pictureFiles('fleet')).toEqual({ light: 'fleet.png', dark: 'fleet-dark.png' });
	});
});
