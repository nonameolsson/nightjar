// The docs site's one stylesheet, inlined in every page. Its colours are the two `:root` token blocks of `nightjar ui`'s stylesheet (src/ui-style.ts), taken from it as they stand, so the site and the page share every colour in both schemes; no colour literal appears outside them. A link is the accent in the light scheme and the blue ink in the dark one, where the accent on the page's background falls short of WCAG AA for running text. The system sans, tabular figures in tables, one Hairline for every rule, a 6px radius, and the mono for code only.
import { withTokens } from '../../src/stylesheet.js';

// Where the sidebar fits beside the text; below it the sidebar is the Contents button.
const SIDEBAR = '860px';
// Where the on-page headings fit as a third column.
const WIDE = '1180px';

// The tokens come first (`withTokens`); these rules follow them. A literal, so `withTokens` takes it as a string this program wrote.
export const SITE_STYLE = withTokens(
	`:root { --accent-bg: color-mix(in oklab, var(--accent) 20%, transparent); --term-target: color-mix(in oklab, var(--accent) 8%, transparent); --radius: 6px; --link: var(--accent); }
@media (prefers-color-scheme: dark) {
:root { --link: var(--blue-ink); }
}
* { box-sizing: border-box; }
html { scroll-padding-top: 16px; }
body { background-color: var(--bg); color: var(--ink); font: 15px/1.6 var(--sans); margin: 0; }
::selection { background: var(--accent-bg); }
a { color: var(--link); text-underline-offset: 2px; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: var(--radius); }
code, pre { font-family: var(--mono); font-size: 0.9em; }
code { background: var(--surface-2); border: 1px solid var(--line); border-radius: var(--radius); padding: 0 4px; }
pre { background: var(--surface-2); border: 1px solid var(--line); border-radius: var(--radius); padding: 12px 14px; overflow-x: auto; line-height: 1.5; }
pre code { background: none; border: 0; padding: 0; font-size: inherit; }
a code { background: none; }
.layout { display: grid; grid-template-columns: 260px minmax(0, 1fr); max-width: 1400px; margin: 0 auto; }
.sidebar { position: sticky; top: 0; align-self: start; height: 100vh; height: 100dvh; overflow-y: auto; padding: 24px 16px; border-right: 1px solid var(--line); font-size: 14px; }
.sidebar ul, .contents ul { list-style: none; margin: 0; padding: 0; }
.nav > a { display: block; font-weight: 600; color: var(--ink); text-decoration: none; padding: 4px 8px; margin-bottom: 12px; }
.nav .group { margin: 16px 8px 4px; color: var(--muted); font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; }
.nav a { display: block; color: var(--ink); text-decoration: none; padding: 3px 8px; border-radius: var(--radius); }
.nav a:hover { background: var(--surface-2); }
.nav a[aria-current='page'] { background: var(--surface-3); font-weight: 600; }
.nav ul ul { margin: 2px 0 6px 12px; padding-left: 8px; border-left: 1px solid var(--line); }
.nav ul ul a { color: var(--muted); font-size: 13px; }
.contents { display: none; margin: 12px 16px; border: 1px solid var(--line); border-radius: var(--radius); }
.contents summary { cursor: pointer; padding: 8px 12px; font-weight: 600; }
.contents .nav { padding: 8px 12px 12px; border-top: 1px solid var(--line); font-size: 14px; }
.main { display: grid; grid-template-columns: minmax(0, 1fr); gap: 32px; padding: 32px 40px 64px; }
.article { max-width: 760px; min-width: 0; }
.toc { display: none; font-size: 13px; }
.toc p { margin: 0 0 8px; color: var(--muted); font-weight: 600; }
.toc ul { list-style: none; margin: 0; padding: 0; position: sticky; top: 24px; }
.toc a { display: block; color: var(--muted); text-decoration: none; padding: 2px 0; }
.toc a:hover { color: var(--ink); }
.toc .sub a { padding-left: 12px; }
h1 { font-size: 30px; line-height: 1.2; margin: 0 0 16px; }
h2 { font-size: 21px; margin: 40px 0 12px; padding-top: 24px; border-top: 1px solid var(--line); }
h3 { font-size: 16px; margin: 28px 0 8px; }
h2 .anchor, h3 .anchor { margin-left: 8px; font-weight: 400; text-decoration: none; opacity: 0; }
h2:hover .anchor, h3:hover .anchor, .anchor:focus-visible { opacity: 1; }
table { border-collapse: collapse; width: 100%; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1; display: block; overflow-x: auto; }
th, td { text-align: left; padding: 6px 12px; border-bottom: 1px solid var(--line); vertical-align: top; }
th { color: var(--muted); font-weight: 600; font-size: 13px; }
blockquote { margin: 16px 0; padding: 0 16px; border-left: 1px solid var(--line); color: var(--muted); }
img { max-width: 100%; height: auto; border: 1px solid var(--line); border-radius: var(--radius); }
li.task { list-style: none; margin-left: -20px; }
.foot { margin-top: 56px; padding-top: 16px; border-top: 1px solid var(--line); }
.pager { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.pager a { display: block; border: 1px solid var(--line); border-radius: var(--radius); padding: 10px 14px; text-decoration: none; color: var(--ink); }
.pager a:hover { background: var(--surface-2); }
.pager small { display: block; color: var(--muted); }
.pager .next { grid-column: 2; text-align: right; }
.meta { margin: 16px 0 0; color: var(--muted); font-size: 13px; display: flex; gap: 16px; flex-wrap: wrap; }
.nav .more { margin-top: 16px; }
.entry { margin-top: 28px; }
.entry h3 { margin: 4px 0 2px; }
.kind-line, .entry .date, .entry .lead { margin: 0; }
.kind { display: inline-block; padding: 0 8px; font-size: 12px; font-weight: 600; line-height: 20px; color: var(--ink); background: var(--surface-2); border: 1px solid var(--kind-edge, var(--line-strong)); border-radius: var(--radius); }
.kind-added { --kind-edge: var(--built); }
.kind-improved { --kind-edge: var(--blue); }
.kind-fixed { --kind-edge: var(--ask); }
.entry .date { color: var(--muted); font-size: 13px; }
.entry .lead { margin-top: 8px; font-weight: 600; }
.entry .pointer { color: var(--muted); font-size: 13px; }
.lost { max-width: 520px; margin: 20vh auto; padding: 0 24px; }
[hidden] { display: none !important; }
.search-open { display: flex; justify-content: space-between; align-items: center; width: 100%; margin-bottom: 12px; padding: 6px 10px; font: inherit; color: var(--muted); background: var(--surface-2); border: 1px solid var(--line); border-radius: var(--radius); cursor: pointer; }
.search-open:hover { color: var(--ink); }
kbd { font: inherit; font-size: 12px; }
.search-dialog { width: min(560px, calc(100vw - 32px)); margin: 12vh auto auto; padding: 0; color: var(--ink); background: var(--bg); border: 1px solid var(--line); border-radius: var(--radius); }
.search-dialog::backdrop { background: color-mix(in oklab, var(--ink) 40%, transparent); }
.search-dialog input { display: block; width: 100%; padding: 12px 14px; font: inherit; color: var(--ink); background: transparent; border: 0; border-bottom: 1px solid var(--line); }
.search-dialog input:focus-visible { outline-offset: -2px; }
.search-dialog ul { list-style: none; margin: 0; padding: 4px; max-height: 50vh; overflow-y: auto; }
.search-dialog li { display: flex; justify-content: space-between; gap: 12px; padding: 6px 10px; border-radius: var(--radius); cursor: pointer; }
.search-dialog li small { color: var(--muted); }
.search-dialog mark { background: none; color: var(--accent); font-weight: 600; }
.search-dialog li[aria-selected='true'] { background: var(--surface-3); outline: 1px solid var(--accent); outline-offset: -1px; }
.search-dialog .note { color: var(--muted); font-size: 0.875rem; margin: 0; padding: 8px 14px 2px; }
.search-dialog li[role='group'] { display: block; padding: 0; cursor: default; }
.search-dialog li[role='group'] .note { padding: 8px 10px 2px; }
.search-dialog ul ul { max-height: none; overflow: visible; padding: 0; }
.term { color: inherit; text-decoration: underline dotted; text-decoration-color: var(--muted); text-decoration-thickness: 1px; text-underline-offset: 3px; }
.term.read { text-decoration-color: transparent; }
.term:hover { text-decoration-style: solid; text-decoration-color: currentColor; }
.term:focus-visible { outline-offset: 1px; border-radius: 3px; }
.term-tip { position: fixed; z-index: 10; max-width: min(360px, calc(100vw - 16px)); margin: 0; padding: 8px 12px; color: var(--ink); background: var(--surface-2); border-radius: 8px; box-shadow: var(--shadow-pop); font-size: 13.5px; line-height: 1.5; }
.term-tip code { font-size: 0.9em; }
.term-tip-more { display: block; margin-top: 4px; color: var(--muted); font-size: 12.5px; }
.term-tip-sheet { left: 8px; right: 8px; bottom: 8px; max-width: none; padding: 12px 16px; border-radius: 12px; }
li[id^='term-'] { scroll-margin-top: 30vh; }
li[id^='term-']:target { position: relative; isolation: isolate; }
li[id^='term-']:target::before { content: ''; position: absolute; inset: -2px -8px -2px -24px; z-index: -1; border-radius: var(--radius); background: var(--term-target); animation: term-target 1.6s ease-out; }
@keyframes term-target { from { background-color: color-mix(in oklab, var(--accent) 22%, transparent); } }
.search-suggest { background: none; border: 0; padding: 0; font: inherit; font-weight: 600; color: var(--accent); text-decoration: underline; cursor: pointer; }
@media (min-width: ${WIDE}) {
.main { grid-template-columns: minmax(0, 760px) 200px; }
.toc { display: block; }
}
@media (max-width: ${SIDEBAR}) {
.layout { display: block; }
.sidebar { display: none; }
.contents { display: block; }
.main { padding: 16px 20px 48px; }
}
@media (prefers-reduced-motion: no-preference) {
.nav a, .pager a, .anchor { transition: background-color 0.12s, opacity 0.12s; }
}
@media (prefers-reduced-motion: reduce) {
li[id^='term-']:target::before { animation: none; }
}
` as const
);
