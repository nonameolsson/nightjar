// The docs pages' drawings, flat SVG in the showcase page's world (website/index.html, ADR 0061): the nightjar on the factory roof. The bird is a file of its own, bird.svg beside this one, so a page does not carry its hundred shapes; the site ships it awake and asleep, and each drawing places it where the showcase page's roof has it.
import { readFileSync } from 'node:fs';
import { escape, html, type Html } from '../../src/html.js';

// The part of the night a page belongs to, which gives it its sky: you write in the evening, Nightjar builds at night, you look in the morning, and the reference is the factory itself.
export type Sky = 'evening' | 'night' | 'morning' | 'factory';

const SKIES: Readonly<Record<string, Sky>> = {
	'get-started': 'evening',
	learn: 'night',
	'write-work': 'evening',
	build: 'night',
	'watch-the-builds': 'morning',
	'go-further': 'evening',
	configure: 'factory',
	reference: 'factory',
	help: 'morning'
};

// The sky of a group of the index, by its heading's anchor; a new group has the evening until it is given one.
export const skyOf = (group: string): Sky =>
	Object.hasOwn(SKIES, group) ? (SKIES[group] ?? 'evening') : 'evening';

// The address of the docs' folder from a page: '' for its index, '../' for a page, the whole path for the 404 page, which is served at any address.
export type DocsAt = '' | '../' | '/nightjar/docs/';

export const BIRD = 'bird.svg';
export const BIRD_ASLEEP = 'bird-asleep.svg';

// bird.svg holds the eye and the closed lid; each file the site ships hides one of them.
export function birdFiles(): { readonly path: string; readonly html: string }[] {
	const drawn = readFileSync(new URL('./bird.svg', import.meta.url), 'utf8');
	const without = (part: 'eye' | 'lid') =>
		drawn.replace(`class="${part}"`, `class="${part}" display="none"`);
	return [
		{ path: BIRD, html: without('lid') },
		{ path: BIRD_ASLEEP, html: without('eye') }
	];
}

// the bird on its legs, asleep in the evening, before the shift
const bird = (docs: DocsAt, sky: Sky): Html =>
	html`<path d="M1016 246l-10-22M1036 250l-8-24" stroke="#3f0a1f" stroke-width="8" stroke-linecap="round"/><image href="${docs}${escape(sky === 'evening' ? BIRD_ASLEEP : BIRD)}" x="790" y="0" width="650" height="352"/>`;

// The start page's drawing, the width of the page: the factory's roofs, its chimney and the bird.
export const factory = (docs: DocsAt, sky: Sky): Html =>
	html`<svg class="scene" viewBox="0 0 1440 352" role="img" aria-label="A nightjar resting on the roof of a factory.">
<circle class="disc" cx="1050" cy="190" r="185"/>
<path d="M700 330V112H750V330Z" fill="#1a2799"/>
<path d="M692 100H758V122H692Z" fill="#2233c4"/>
<path d="M0 360V278L80 320V215L280 320V215L480 320V215L680 320H800V200L1440 320V360Z" fill="#2233c4"/>
<path d="M98 246L238 320H98ZM298 246L438 320H298ZM498 246L638 320H498Z" fill="#1a2799"/>
<path d="M800 200L1440 320V334L800 214Z" fill="#1a2799"/>
${bird(docs, sky)}
</svg>`;

// The drawing at the head of every other page: the last roof, and the bird on it.
export const perch = (docs: DocsAt, sky: Sky): Html =>
	html`<svg class="perch" viewBox="790 0 650 334" aria-hidden="true">
<circle class="disc" cx="1050" cy="190" r="185"/>
<path class="wall" d="M800 340V200L1440 320V340Z"/>
<path class="eave" d="M800 200L1440 320V334L800 214Z"/>
${bird(docs, sky)}
</svg>`;
