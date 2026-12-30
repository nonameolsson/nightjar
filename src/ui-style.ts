// The page's one stylesheet, which every page links to and the browser keeps (src/stylesheet.ts).
// A quiet workspace in the register of Linear, Notion and Claude: one content panel inset on a warm neutral Canvas, the sidebar on the Canvas with drawn icons, a Board of cards on quiet column fields (six columns where the Board is wide, stacked where it is not), a Table of one line per Feature, a 13px platform face with tabular figures.
// A Standing is told by its mark's shape, its hue and its words; only Waiting on you keeps a field of its hue. One indigo accent for focus and selection.
// Every colour is a token on :root, light first and dark second by the machine's scheme, then the same two under a theme the switch holds, so a line outside :root holds no literal. The Dusk look (dusk.css, ADR 0063) holds its own two token sets the same way, over the same rules, and Dusk 2 (dusk2.css, ADR 0068) lays its own over Dusk's.
// A Logbook's entries sit on hairlines, each with a small mark whose shape tells its kind.
// It is written as CSS files in src/styles/, one a part of the page, which `npm run build` copies to dist/styles/. Their order is the cascade's: a later file outranks an earlier one where two rules match alike, so a file keeps its place in SHEETS (ADR 0052).
import { readFileSync } from 'node:fs';

export const SHEETS = [
	'tokens', // the colour tokens, light and dark and under a held theme, and the spacing and type scales
	'base', // the box model, the body's grid, links, focus and the scrollbars
	'sidebar', // the sidebar: its entries and their drawn icons, the mark, counts, the look and theme switches and the Repos
	'panel', // the content panel and the head of a page of its own
	'handbook', // the Handbook's Articles
	'changelog', // the Changelog page's releases and entries, in the Handbook's prose
	'trail', // the trail back to where the person came from
	'compact', // below 1100px: the sidebar as a top bar, and the Handbook's Contents
	'header', // the run header, a held run, the case file dialog and the page's small type
	'cards', // marks, Mats, cards, a pull request's facts, a Standing's head row, causes and next steps, chips
	'table', // the Table
	'overview', // the Overview
	'measures', // the Measures tab
	'survey', // the Survey tab
	'drawer', // actions, the Feature drawer, Markdown and the Steps bar
	'session', // a Session's page: its head, its log and its Transcript, and Compare
	'book', // a Logbook's entries
	'workflows', // the Workflows pages and the Workflow map
	'settings', // the Settings page's form and its two lists
	'logbook', // a Feature's Logbook page
	'board', // the Board
	'merge-order', // the Merge order, over the Board's Pull request cards and in the drawer
	'today', // Today, and the run's notice
	'fleet', // the Fleet
	'map', // the map's and the Logbook's hues
	'motion', // what moves, and how
	'wide', // wide windows and the Board's columns
	'touch', // a coarse pointer and a short window
	'phone', // a phone, at 760px and below
	'fleet-stack', // the Fleet's lines stacked, where a shelf is too narrow for its columns
	'forced-colors', // a forced palette: marks and what is chosen, in the system's colours
	'dusk', // the Dusk look: its tokens, its typefaces and what it draws its own way, which Dusk 2 starts from
	'dusk2', // the Dusk 2 look: the site's type sizes, spacing, sky head, buttons and lists, over Dusk
	'app', // a phone's shell, over all three looks: the tab bar, the bar at the top, the sheets and the larger type
	'factory', // the factory, a page of its own in Dusk 2 (ADR 0072): its top bar, its wall and the list under it
	'reduced-motion' // last, so it outranks every rule that moves
] as const;

// Read beside this module: src/styles/ from a checkout (the specs, `npm run ui:dev`), dist/styles/ from a built package.
const sheet = (name: string) =>
	readFileSync(new URL(`./styles/${name}.css`, import.meta.url), 'utf8');

export const STYLE = `\n${SHEETS.map(sheet).join('')}`;
