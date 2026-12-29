// The `nightjar ui` pictures the Articles show, by name: the list scripts/site/pictures.ts shoots with Playwright at deploy time, and how an Article's address names one. The reader (src/handbook/reader.ts) fails a name this list lacks, and the Handbook in `nightjar ui` shows one as a link to the site's copy.

// where an Article points at a picture: the deployed site's own copy
export const PICTURES_URL = 'https://nonameolsson.github.io/nightjar/pictures/';

export interface Viewport {
	readonly width: number;
	readonly height: number;
}

export const VIEWPORT: Viewport = { width: 1280, height: 800 };

export interface Picture {
	// its file, `<name>.png` and `<name>-dark.png`
	readonly name: string;
	// the `npm run ui:dev` scenario it is shot from
	readonly scenario: string;
	// the page's address, such as `/#today` or `/features/272`
	readonly route: string;
	// a Feature whose drawer is opened from its title on the route's view
	readonly drawer?: string;
	readonly viewport?: Viewport;
}

export const PICTURES: readonly Picture[] = [
	{ name: 'today', scenario: 'building', route: '/#today' },
	{ name: 'board', scenario: 'building', route: '/#board' },
	{ name: 'drawer', scenario: 'building', route: '/#board', drawer: '272' },
	{ name: 'table', scenario: 'causes', route: '/#table' },
	{ name: 'to-settle', scenario: 'steps', route: '/features/264#settle' },
	{ name: 'factory', scenario: 'wall', route: '/factory' },
	{ name: 'settings', scenario: 'building', route: '/settings' },
	{ name: 'summary', scenario: 'many-builds', route: '/features/294' },
	{
		name: 'summary-phone',
		scenario: 'many-builds',
		route: '/features/294',
		viewport: { width: 390, height: 844 }
	},
	{ name: 'review-round', scenario: 'review-round', route: '/features/272#map' },
	{ name: 'conflict-fix', scenario: 'conflict-fix', route: '/features/272#map' },
	{ name: 'fleet', scenario: 'fleet', route: '/#fleet' }
];

// The picture an address in an Article names: the listed picture, or why the name is none of the list's; null for an address outside the pictures.
export function pictureAt(
	href: string,
	pictures: readonly Picture[] = PICTURES
): { readonly picture: Picture } | { readonly unlisted: string } | null {
	if (!href.startsWith(PICTURES_URL)) return null;
	const file = href.slice(PICTURES_URL.length);
	const name = /^([a-z0-9-]+)\.png$/.exec(file)?.[1];
	const picture = pictures.find((p) => p.name === name);
	if (picture !== undefined) return { picture };
	const names = pictures.map((p) => `${p.name}.png`).join(', ');
	return {
		unlisted: `a picture ${file} that src/handbook/pictures.ts does not list: name one of ${names}`
	};
}

// the files one picture is shot to, by scheme
export const pictureFiles = (name: string) =>
	({ light: `${name}.png`, dark: `${name}-dark.png` }) as const;
