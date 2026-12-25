// The Features the `wall` scenario of `npm run ui:dev` adds to the eleven every scenario has, so the factory's wall holds 60 (docs/adr/0071): more than 12 on the Shelf and merged, so both are cut, and a building Feature with no Ticket planned yet and with none, some and all of its Tickets built.
import type { Cause } from '../src/cause.js';
import type { WallGroupKey } from '../src/ui-wall.js';

// The wall's group of each Feature every scenario has: #262, #264 and #269; #271; #275 and #281; #300 and #302; #260, #266 and #268
export const EVERY_SCENARIO: Readonly<Record<WallGroupKey, readonly string[]>> = {
	yours: ['262', '264', '269'],
	building: [],
	pull: ['271'],
	queue: ['275', '281'],
	shelf: ['300', '302'],
	merged: ['260', '266', '268']
};

export interface WallFeature {
	readonly id: string;
	readonly title: string;
}

const from = (first: number, titles: readonly string[]): WallFeature[] =>
	titles.map((title, i) => ({ id: String(first + i), title }));

const YOURS: readonly (readonly [string, Cause])[] = [
	['Faster search', 'tripwire'],
	['Export API', 'secretFound'],
	['Team invites', 'question'],
	['Usage alerts', 'outOfReach'],
	['Audit log retention, with a title long enough that the foot of the wall cuts it', 'contract'],
	['Login page', 'review'],
	['Webhook signatures', 'check'],
	['Invoice PDFs', 'machine']
];

// each handed back, with the Cause its Status note names
export const HANDED_BACK = YOURS.map(([title, cause], i) => ({
	id: String(701 + i),
	title,
	cause
}));

// each building, with how many of its Tickets are built, of how many
export const BUILDING = [
	{ id: '711', title: 'Weekly digest', built: 0, of: 0 },
	{ id: '712', title: 'Custom views', built: 0, of: 3 },
	{ id: '713', title: 'Bulk rename', built: 1, of: 3 },
	{ id: '714', title: 'Slack threads', built: 4, of: 4 }
] as const;

export const DRAFTS = from(721, ['API tokens', 'Keyboard shortcuts', 'Rate limits per team']);

export const QUEUED = from(731, ['Two-factor sign-in', 'Saved searches']);

export const SHELVED = from(741, [
	'Dark charts',
	'Archive a project',
	'Print a report',
	'Undo a delete',
	'Sort by owner',
	'Pin a view',
	'Mute a thread',
	'Import from CSV',
	'Copy a filter',
	'Follow a tag',
	'Share by QR code',
	'Offline drafts',
	'Merge two contacts',
	'Snooze a task',
	'Rename a workspace',
	'Hide done items',
	'Group by week',
	'Export to PDF'
]);

export const MERGED = from(771, [
	'Empty states',
	'Faster first load',
	'Session timeout',
	'Avatar upload',
	'Search by date',
	'Row density',
	'Better 404 page',
	'Retry failed mail',
	'Sticky headers',
	'Team roles',
	'Currency format',
	'Delete an account',
	'Release notes link',
	'Paste an image'
]);
