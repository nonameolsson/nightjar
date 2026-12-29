import { describe, expect, it } from 'vitest';
import {
	PICTURES,
	PICTURES_URL,
	VIEWPORT,
	pictureAt,
	pictureFiles,
	type Picture
} from './pictures.js';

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

describe('PICTURES', () => {
	it('shoots the Summary where a Logbook page opens on it, and the map by its tab’s address', () => {
		const route = (name: string) => PICTURES.find((p) => p.name === name)?.route;
		expect(route('summary')).toBe('/features/294');
		expect(route('review-round')).toBe('/features/272#map');
		expect(route('conflict-fix')).toBe('/features/272#map');
		expect(route('to-settle')).toBe('/features/264#settle');
	});

	it('shoots the Summary at a desktop’s width and at a phone’s, of the same Feature', () => {
		const [wide, phone] = ['summary', 'summary-phone'].map((name) =>
			PICTURES.find((p) => p.name === name)
		);
		expect((wide?.viewport ?? VIEWPORT).width).toBe(1280);
		expect(phone).toEqual({
			name: 'summary-phone',
			scenario: wide?.scenario,
			route: wide?.route,
			viewport: { width: 390, height: 844 }
		});
	});
});

describe('pictureFiles', () => {
	it('names a light and a dark file for a picture', () => {
		expect(pictureFiles('fleet')).toEqual({ light: 'fleet.png', dark: 'fleet-dark.png' });
	});
});
