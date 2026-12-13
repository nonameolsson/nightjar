// The page's one stylesheet, inlined by the Board, the Session page, the Logbook page and the Workflows page.
// A quiet workspace in the register of Linear, Notion and Claude: one content panel inset on a warm neutral Canvas, the sidebar on the Canvas with drawn icons, a Board of cards on quiet column fields (six columns where the Board is wide, stacked where it is not), a Table of one line per Feature, a 13px platform face with tabular figures.
// A Standing is told by its mark's shape, its hue and its words; only Waiting on you keeps a field of its hue. One indigo accent for focus and selection.
// Every colour is a token on :root, light first and dark second by the machine's scheme, then the same two under a theme the switch holds, so a line outside :root holds no literal.
// A Logbook's entries sit on hairlines, each with a small mark whose shape tells its kind.
export const STYLE = `
:root { color-scheme: light; --canvas: #f6f5f3; --bg: #ffffff; --surface-2: #f7f6f4; --surface-3: #eeede9; --side-hover: #ecebe7; --side-on: #e6e5e0; --ink: #262522; --muted: #66655f; --line: #ebe9e5; --line-strong: #dcdad4; --accent: #5753c6; --on-accent: #ffffff; --built: #1d7f52; --fault: #be353a; --ask: #956a0a; --pending: #a3a29e; --blue: #337ea9; --blue-ink: #306e92; --purple: #9065b0; --gray: #787774; --on-fill: #ffffff; --code-keyword: #1f1e1b; --code-string: #54534e; --code-number: #54534e; --code-comment: #5e5d58; --tint: 8%; --wash: 6%; --wash-strong: 10%; --edge: 32%; --scrim: rgba(24, 23, 20, 0.18); --shadow-pop: 0 0 0 1px rgba(24, 23, 20, 0.05), 0 4px 8px rgba(24, 23, 20, 0.06), 0 16px 40px rgba(24, 23, 20, 0.14); --shadow-card: 0 1px 2px rgba(24, 23, 20, 0.05); --shadow-panel: 0 1px 3px rgba(24, 23, 20, 0.04); --sans: ui-sans-serif, -apple-system, BlinkMacSystemFont, 'Segoe UI Variable Text', 'Segoe UI', Helvetica, Arial, sans-serif; --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
@media (prefers-color-scheme: dark) {
:root { color-scheme: dark; --canvas: #131312; --bg: #1b1b1a; --surface-2: #222221; --surface-3: #2b2b29; --side-hover: #1e1e1d; --side-on: #262625; --ink: #e6e5e1; --muted: #9e9d97; --line: #2b2b29; --line-strong: #3a3a37; --accent: #8f8bf2; --on-accent: #131312; --built: #4cc38a; --fault: #ff6369; --ask: #e2b93d; --pending: #5f5e5b; --blue: #5e9fd1; --blue-ink: #71abd7; --purple: #9d68d3; --gray: #9b9b9b; --on-fill: #1b1b1a; --code-keyword: #f0efeb; --code-string: #c2c1bc; --code-number: #c2c1bc; --code-comment: #b0afaa; --tint: 12%; --wash: 9%; --wash-strong: 14%; --edge: 40%; --scrim: rgba(0, 0, 0, 0.45); --shadow-pop: 0 0 0 1px rgba(255, 255, 255, 0.06), 0 4px 8px rgba(0, 0, 0, 0.3), 0 16px 40px rgba(0, 0, 0, 0.5); --shadow-card: 0 1px 2px rgba(0, 0, 0, 0.3); --shadow-panel: 0 1px 3px rgba(0, 0, 0, 0.3); }
}
/* a theme the switch holds (src/browser/theme.ts) outranks the machine's scheme: the same two token sets, which a spec holds equal to the blocks above */
:root[data-theme="light"] { color-scheme: light; --canvas: #f6f5f3; --bg: #ffffff; --surface-2: #f7f6f4; --surface-3: #eeede9; --side-hover: #ecebe7; --side-on: #e6e5e0; --ink: #262522; --muted: #66655f; --line: #ebe9e5; --line-strong: #dcdad4; --accent: #5753c6; --on-accent: #ffffff; --built: #1d7f52; --fault: #be353a; --ask: #956a0a; --pending: #a3a29e; --blue: #337ea9; --blue-ink: #306e92; --purple: #9065b0; --gray: #787774; --on-fill: #ffffff; --code-keyword: #1f1e1b; --code-string: #54534e; --code-number: #54534e; --code-comment: #5e5d58; --tint: 8%; --wash: 6%; --wash-strong: 10%; --edge: 32%; --scrim: rgba(24, 23, 20, 0.18); --shadow-pop: 0 0 0 1px rgba(24, 23, 20, 0.05), 0 4px 8px rgba(24, 23, 20, 0.06), 0 16px 40px rgba(24, 23, 20, 0.14); --shadow-card: 0 1px 2px rgba(24, 23, 20, 0.05); --shadow-panel: 0 1px 3px rgba(24, 23, 20, 0.04); }
:root[data-theme="dark"] { color-scheme: dark; --canvas: #131312; --bg: #1b1b1a; --surface-2: #222221; --surface-3: #2b2b29; --side-hover: #1e1e1d; --side-on: #262625; --ink: #e6e5e1; --muted: #9e9d97; --line: #2b2b29; --line-strong: #3a3a37; --accent: #8f8bf2; --on-accent: #131312; --built: #4cc38a; --fault: #ff6369; --ask: #e2b93d; --pending: #5f5e5b; --blue: #5e9fd1; --blue-ink: #71abd7; --purple: #9d68d3; --gray: #9b9b9b; --on-fill: #1b1b1a; --code-keyword: #f0efeb; --code-string: #c2c1bc; --code-number: #c2c1bc; --code-comment: #b0afaa; --tint: 12%; --wash: 9%; --wash-strong: 14%; --edge: 40%; --scrim: rgba(0, 0, 0, 0.45); --shadow-pop: 0 0 0 1px rgba(255, 255, 255, 0.06), 0 4px 8px rgba(0, 0, 0, 0.3), 0 16px 40px rgba(0, 0, 0, 0.5); --shadow-card: 0 1px 2px rgba(0, 0, 0, 0.3); --shadow-panel: 0 1px 3px rgba(0, 0, 0, 0.3); }
/* the spacing and type scales (ADR 0052, DESIGN.md): a padding, margin or gap is a --space step, n × 4px as Tailwind counts them, and a font size a --text step; a spec holds the stylesheet to them */
:root { --space-0_5: 2px; --space-1: 4px; --space-1_5: 6px; --space-2: 8px; --space-2_5: 10px; --space-3: 12px; --space-3_5: 14px; --space-4: 16px; --space-5: 20px; --space-6: 24px; --space-8: 32px; --space-10: 40px; --text-2xs: 11.5px; --text-xs: 12px; --text-sm: 12.5px; --text-base: 13px; --text-md: 13.5px; --text-lg: 14px; --text-xl: 16px; --text-2xl: 20px; --text-3xl: 32px; }
:root { --ask-bg: color-mix(in oklab, var(--ask) var(--tint), transparent); --accent-bg: color-mix(in oklab, var(--accent) 20%, transparent); --bar: color-mix(in oklab, var(--ink) 55%, var(--bg)); }
* { box-sizing: border-box; }
body { background-color: var(--canvas); color: var(--ink); font: var(--text-base)/1.45 var(--sans); font-feature-settings: 'tnum' 1; -webkit-font-smoothing: antialiased; margin: 0; display: grid; grid-template-areas: "side top" "side main"; grid-template-columns: 232px minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); height: 100vh; height: 100dvh; overflow: hidden; --gut: 28px; }
::selection { background: var(--accent-bg); }
a { color: inherit; text-underline-offset: 2px; }
a:focus-visible, button:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
/* the scrollbars and the caret take the page's greys and accent, not the browser's */
html { accent-color: var(--accent); caret-color: var(--accent); scrollbar-color: var(--line-strong) transparent; }
/* every page's one navigation: a 232px column on the Canvas down the left, with no rule of its own (the panel beside it is the edge), the Tracker, the Code host and the theme switch at its foot; below 1100px the same markup is a top bar */
.side { background: var(--canvas); display: flex; flex-direction: column; gap: var(--space-2_5); grid-area: side; min-height: 0; overflow-y: auto; padding: var(--space-3) var(--space-2_5) var(--space-2_5); }
.mark { align-items: center; display: flex; font-size: var(--text-lg); font-weight: 600; gap: var(--space-2_5); height: 32px; letter-spacing: -0.01em; margin: 0; padding: 0 var(--space-2); }
/* the sidebar's icons: 16px line drawings on one 1.5 stroke, each a mask in the entry's Muted ink (its own ink when current), so the entry's markup is its words alone */
.side :is(a[data-view], .side-pages a, a.away, .side-repos a)::before, .theme button::before { background: currentColor; color: var(--muted); content: ""; flex: none; height: 16px; mask: var(--ico) center / 16px 16px no-repeat; width: 16px; }
.side a[aria-current="page"]::before { color: var(--accent); }
.side a[data-view="today"] { --ico: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='black' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='2.5' y='3' width='11' height='10.5' rx='2'/%3E%3Cpath d='M2.5 6.5h11M5.5 1.5v3M10.5 1.5v3'/%3E%3C/svg%3E"); }
.side a[data-view="board"] { --ico: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='black' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='2' y='2.5' width='12' height='11' rx='2'/%3E%3Cpath d='M6 2.5v11M10 2.5v11'/%3E%3C/svg%3E"); }
.side a[data-view="table"] { --ico: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='black' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M2.5 4h11M2.5 8h11M2.5 12h11'/%3E%3C/svg%3E"); }
.side a[data-view="overview"] { --ico: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='black' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='2.5' y='2.5' width='4.5' height='4.5' rx='1'/%3E%3Crect x='9' y='2.5' width='4.5' height='4.5' rx='1'/%3E%3Crect x='2.5' y='9' width='4.5' height='4.5' rx='1'/%3E%3Crect x='9' y='9' width='4.5' height='4.5' rx='1'/%3E%3C/svg%3E"); }
.side a[data-view="fleet"] { --ico: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='black' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M8 2.25 14 5.25 8 8.25 2 5.25Z'/%3E%3Cpath d='M2 8.25l6 3 6-3M2 11.25l6 3 6-3'/%3E%3C/svg%3E"); }
.side a[data-view="measures"] { --ico: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='black' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M3 13.5V9M8 13.5V3M13 13.5V6.5'/%3E%3C/svg%3E"); }
.side .side-pages a { --ico: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='black' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='4' cy='4' r='1.75'/%3E%3Ccircle cx='4' cy='12' r='1.75'/%3E%3Ccircle cx='12' cy='8' r='1.75'/%3E%3Cpath d='M4 5.75v4.5M5.6 4.8l4.8 2.4'/%3E%3C/svg%3E"); }
.side .side-repos a { --ico: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='black' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M3.5 12.5v-9a1 1 0 0 1 1-1h8v9h-8a1 1 0 0 0 0 2h8'/%3E%3C/svg%3E"); }
.theme [data-theme-set="system"] { --ico: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='black' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='2' y='2.75' width='12' height='8.5' rx='1.5'/%3E%3Cpath d='M5.5 13.75h5'/%3E%3C/svg%3E"); }
.theme [data-theme-set="light"] { --ico: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='black' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='8' cy='8' r='2.75'/%3E%3Cpath d='M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1.06 1.06M11.54 11.54l1.06 1.06M3.4 12.6l1.06-1.06M11.54 4.46l1.06-1.06'/%3E%3C/svg%3E"); }
.theme [data-theme-set="dark"] { --ico: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='black' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M13.5 9.6A5.75 5.75 0 1 1 6.4 2.5a4.5 4.5 0 0 0 7.1 7.1Z'/%3E%3C/svg%3E"); }
.side a.away[title^="Open the Features"] { --ico: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='black' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='8' cy='8' r='5.5'/%3E%3Ccircle cx='8' cy='8' r='1.25'/%3E%3C/svg%3E"); }
.side a.away[title^="Open the pull"] { --ico: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='black' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='4.5' cy='3.5' r='1.5'/%3E%3Ccircle cx='4.5' cy='12.5' r='1.5'/%3E%3Ccircle cx='11.5' cy='12.5' r='1.5'/%3E%3Cpath d='M4.5 5v6M11.5 11V6.5a2 2 0 0 0-2-2H7.5M9 3 7.5 4.5 9 6'/%3E%3C/svg%3E"); }
/* the mark: the app icon's crescent cut from a rounded Ink tile (ui-app.ts), 20px, then the name */
.mark::before { background: var(--accent); content: ""; flex: none; height: 20px; mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='white'/%3E%3Ccircle cx='15' cy='17' r='9' fill='black'/%3E%3Ccircle cx='19.5' cy='13.5' r='8' fill='white'/%3E%3C/svg%3E") center / 20px 20px no-repeat luminance; width: 20px; }
.side-in { display: flex; flex: 1; flex-direction: column; min-height: 0; }
.side-h { color: var(--muted); font-size: var(--text-xs); font-weight: 500; margin: 18px var(--space-2) var(--space-1); }
.side ul { display: flex; flex-direction: column; gap: var(--space-0_5); margin: 0; }
.side a { align-items: center; border-radius: 6px; color: var(--ink); display: flex; gap: var(--space-2_5); min-height: 24px; height: 30px; padding: 0 var(--space-2); text-decoration: none; transition: background-color 120ms ease-out; white-space: nowrap; }
.side a:hover { background: var(--side-hover); }
.side a[aria-current="page"] { background: var(--side-on); color: var(--ink); font-weight: 500; }
/* a count beside an entry, at its right: its state's mark (Waiting on you's amber diamond, Failed's red ring and cross) and its figure in Ink, so the hue is never all that says it; its slot has nothing in it at zero, so it takes no room and no gap */
.side [data-count]:empty { display: none; }
.side [data-count] { margin-left: auto; }
.cnt { align-items: center; color: var(--ink); display: inline-flex; font-size: var(--text-xs); font-weight: 600; gap: var(--space-1_5); }
.cnt .held-mark, .cnt .bmark { margin: 0; }
.side .side-pages { margin-top: var(--space-4); }
.side-foot { display: flex; flex-direction: column; gap: var(--space-2_5); margin-top: auto; padding-top: var(--space-3); }
/* the theme switch: three icon buttons in one segmented control on the Canvas, the pressed one raised on Paper */
.theme { align-self: flex-start; background: var(--surface-3); border-radius: 8px; display: inline-flex; gap: var(--space-0_5); margin: 0 var(--space-2); padding: var(--space-0_5); }
.theme button { align-items: center; background: none; border: 0; border-radius: 6px; color: var(--muted); cursor: pointer; display: inline-flex; height: 24px; justify-content: center; min-width: 24px; padding: 0; transition: background-color 120ms ease-out, color 120ms ease-out; width: 30px; }
.theme button:hover::before { color: var(--ink); }
.theme button[aria-pressed="true"] { background: var(--bg); box-shadow: var(--shadow-card); color: var(--ink); }
.theme button::before { height: 14px; mask-size: 14px 14px; width: 14px; }
.theme button[aria-pressed="true"]::before { color: var(--ink); }
/* the Repos: a long list scrolls inside its own section, which gives up height before the views and Workflows do, so both stay in reach with twenty repos; a repo's name is what follows the last slash, the project it shares with the rest left to its title; the select is for the compact bar */
.side-repos { flex: 0 1 auto; min-height: 58px; overflow-y: auto; scrollbar-width: thin; }
.side-repos a:focus-visible { outline-offset: -2px; }
.side-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.side-org { display: none; }
.side-org.side-dup { display: inline; }
/* the Home repo says why it leads the list, and a repo the Fleet cannot read says in a word what is wrong, in Muted beside its mark */
.side-home, .cnt-why { color: var(--muted); font-size: var(--text-xs); font-weight: 400; }
.side-home { flex: none; }
.side-pick { display: none; }
/* the content is one panel inset on the Canvas: a 12px radius, a Hairline and a soft shadow; its head (the run header or a page's bar) and its scroll are the panel's two parts */
#top, .pagebar { background: var(--bg); border: 1px solid var(--line); border-bottom-color: var(--line); border-radius: 12px 12px 0 0; margin: var(--space-2) var(--space-2) 0 0; }
#top { border-bottom: 1px solid var(--line); grid-area: top; padding: 0 var(--gut); }
/* the head of a page of its own, over the content and outside what a live page redraws: the trail back to where the person came from at its left, what the page does for the person (its Case file) at its right */
.pagebar { align-items: center; display: flex; flex-wrap: wrap; gap: var(--space-1_5) var(--space-3); grid-area: top; justify-content: space-between; min-height: 48px; padding: var(--space-2) var(--gut); }
.pagebar-do { align-items: center; display: flex; gap: var(--space-1_5); margin-left: auto; }
.pagebar button.copy { margin-left: 0; }
.how-open { align-items: center; background: var(--bg); border: 1px solid var(--line-strong); border-radius: 50%; color: var(--muted); cursor: pointer; display: inline-flex; flex: none; font-family: inherit; font-size: var(--text-base); font-weight: 600; height: 28px; justify-content: center; margin-left: var(--space-3); padding: 0; transition: border-color 120ms ease-out, color 120ms ease-out; width: 28px; }
.how-open:hover { border-color: var(--muted); color: var(--ink); }
.how-open:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.how-open[data-how] { display: none; }
body:has(#panels[data-view="today"]) .how-open[data-how="today"], body:has(#panels[data-view="board"]) .how-open[data-how="board"], body:has(#panels[data-view="table"]) .how-open[data-how="table"], body:has(#panels[data-view="overview"]) .how-open[data-how="overview"], body:has(#panels[data-view="fleet"]) .how-open[data-how="fleet"], body:has(#panels[data-view="measures"]) .how-open[data-how="measures"], body:has(#panels[data-view="survey"]) .how-open[data-how="survey"] { display: inline-flex; }
#top header:not(:has(> .state + .read)) > .how-open { margin-left: auto; }
.pagebar > .how-open { margin-left: auto; }
.pagebar-do + .how-open { margin-left: 0; }
.how { background: var(--bg); border: 1px solid var(--line); border-radius: 12px; box-shadow: var(--shadow-pop); color: var(--ink); inset: 56px 16px auto auto; margin: 0; max-height: calc(100dvh - 72px); overflow: auto; padding: var(--space-4) 18px; position: fixed; width: min(360px, calc(100vw - 32px)); }
.how::backdrop { background: transparent; }
.how-title { font-size: var(--text-lg); font-weight: 600; margin: 0 0 var(--space-1_5); }
.how-lead { color: var(--muted); font-size: var(--text-base); line-height: 1.5; margin: 0 0 var(--space-3); }
.how-lead a { color: inherit; }
.how-links { border-top: 1px solid var(--line); list-style: none; margin: 0 0 var(--space-2_5); padding: var(--space-2) 0 0; }
.how-links a { border-radius: 6px; color: var(--ink); display: block; font-size: var(--text-base); margin: 0 calc(-1 * var(--space-2)); padding: 5px var(--space-2); text-decoration: none; }
.how-links a:hover { background: var(--surface-2); }
.how-links a:focus-visible, .how-more:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.how-more { color: var(--accent); font-size: var(--text-base); font-weight: 500; text-underline-offset: 3px; }
.hb-side a { height: auto; min-height: 28px; padding: 5px var(--space-2); white-space: normal; }
.hb-back { color: var(--muted); font-size: var(--text-base); margin-bottom: var(--space-2); }
.side a.hb-back:hover { color: var(--ink); }
.hb-back::before { content: "←"; }
.hb-home { font-weight: 600; }
.hb-group { color: var(--muted); font-size: var(--text-xs); font-weight: 500; margin: var(--space-4) var(--space-2) var(--space-1); }
.hb-groups ul { list-style: none; padding: 0; }
/* beside a column sidebar the groups are in it, whatever their popover says; the Contents button that opens them shows only where the sidebar is a top bar */
.hb-groups { background: none; border: 0; color: inherit; display: block; height: auto; inset: auto; margin: 0; overflow: visible; padding: 0; position: static; width: auto; }
.hb-contents, .side .hb-index { display: none; }
.hb-sections { padding: var(--space-0_5) 0 var(--space-1) var(--space-3); }
.hb-sections a { color: var(--muted); font-size: var(--text-sm); }
.side .hb-sections a:hover { color: var(--ink); }
/* code and tables may take the column's 46rem; the words keep to a 60ch measure, about 80 characters of this sans */
.prose { font-size: var(--text-lg); line-height: 1.65; max-width: 46rem; padding: var(--space-8) 0 64px; }
.prose :is(p, ul, ol, blockquote) { max-width: 60ch; }
.prose :is(p, li) { text-wrap: pretty; }
.prose h1 { font-size: var(--text-3xl); font-weight: 600; letter-spacing: -0.01em; line-height: 1.2; margin: 0 0 var(--space-4); }
.prose h2 { border-top: 1px solid var(--line); font-size: var(--text-2xl); font-weight: 600; line-height: 1.3; margin: var(--space-10) 0 var(--space-3); padding-top: var(--space-6); scroll-margin-top: 16px; }
.prose h3 { font-size: var(--text-xl); font-weight: 600; margin: 28px 0 var(--space-2); scroll-margin-top: 16px; }
.prose :is(h2, h3) .anchor { color: var(--muted); margin-left: var(--space-2); opacity: 0; text-decoration: none; }
.prose :is(h2, h3):hover .anchor, .prose .anchor:focus-visible { opacity: 1; }
.prose :is(h2, h3):target { color: var(--accent); }
.prose p, .prose ul, .prose ol, .prose pre, .prose table, .prose blockquote { margin: 0 0 var(--space-3_5); }
.prose ul, .prose ol { padding-left: 22px; }
.prose ul { list-style: disc; }
.prose ol { list-style: decimal; }
.prose li + li { margin-top: var(--space-1); }
.prose li.task { list-style: none; margin-left: -22px; }
.prose a { color: var(--accent); text-underline-offset: 3px; }
.prose code { background: var(--surface-2); border: 1px solid var(--line); border-radius: 4px; font-family: var(--mono); font-size: var(--text-sm); padding: 1px var(--space-1); }
/* an Article's code shows whole, in Ink, one line a line: none of the page's capped, Muted log box */
.prose pre { background: var(--surface-2); border: 1px solid var(--line); border-radius: 8px; color: var(--ink); font: var(--text-sm)/1.55 var(--mono); max-height: none; overflow-x: auto; padding: var(--space-3) var(--space-3_5); white-space: pre; }
.prose pre code { background: none; border: 0; font-size: inherit; padding: 0; }
/* code in a heading takes the heading's size, so a title such as nightjar ui reads as the title */
.prose :is(h1, h2, h3) code { font-size: inherit; padding: 0 5px; }
.prose table { border-collapse: collapse; display: block; font-size: var(--text-base); overflow-x: auto; }
/* an Article's table wraps its words, in Ink: none of the view tables' one-line cells or Muted first column */
.prose :is(th, td) { border-bottom: 1px solid var(--line); overflow-wrap: break-word; padding: var(--space-1_5) var(--space-3) var(--space-1_5) 0; text-align: left; vertical-align: top; white-space: normal; }
.prose :is(th, td):last-child { padding-right: 0; }
.prose td:first-child { color: inherit; }
.prose th { color: var(--muted); font-weight: 500; }
.prose blockquote { border-left: 2px solid var(--line-strong); color: var(--muted); padding-left: var(--space-3_5); }
/* a short trail on one line of Muted entries, the page itself last in Ink: each part but the last a link, a chevron between them that a screen reader does not read */
.trail { min-width: 0; }
.trail ol { align-items: center; display: flex; gap: 0 var(--space-1_5); margin: 0; }
/* the trail keeps to one line: its second part (the Feature and its title, or a Workflow's name) gives way with an ellipsis, the short parts around it never do */
.trail li { align-items: center; color: var(--muted); display: inline-flex; flex: none; gap: var(--space-1_5); min-width: 0; }
.trail li:nth-child(2) { flex: 0 1 auto; }
.trail li > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.trail li + li::before { content: "›"; content: "›" / ""; color: var(--muted); }
.trail a { color: var(--muted); display: block; line-height: 24px; max-width: 24rem; min-height: 24px; min-width: 0; overflow: hidden; text-decoration: none; text-overflow: ellipsis; white-space: nowrap; }
.trail a:hover { color: var(--ink); text-decoration: underline; }
.trail [aria-current="page"] { color: var(--ink); font-weight: 500; }
#scroll { background: var(--bg); border: 1px solid var(--line); border-radius: 0 0 12px 12px; border-top: 0; box-shadow: var(--shadow-panel); grid-area: main; margin: 0 var(--space-2) var(--space-2) 0; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
/* a page with no head: the scroll is the whole panel */
.side + #scroll { border-radius: 12px; border-top: 1px solid var(--line); grid-row: 1 / -1; margin-top: var(--space-2); }
#scroll:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
@media (max-width: 1099px) {
	body { background-color: var(--bg); grid-template-areas: "side" "top" "main"; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto auto minmax(0, 1fr); }
	/* the panel fills the window: no inset, no radius, no shadow; the bar and the head are ruled off by Hairlines */
	#top, .pagebar, #scroll, .side + #scroll { border: 0; border-radius: 0; box-shadow: none; grid-row: auto; margin: 0; }
	#top, .pagebar { border-bottom: 1px solid var(--line); }
	.side { align-items: center; border-bottom: 1px solid var(--line); flex-direction: row; gap: var(--space-4); min-height: 44px; overflow: visible; padding: var(--space-1_5) var(--gut); }
	.side :is(a[data-view], .side-pages a, a.away, .side-repos a)::before { content: none; }
	.theme { margin: 0; }
	.mark { flex: none; padding: 0; }
	/* one row that scrolls sideways where it does not fit, never a second line; its padding keeps the focus ring inside the scroll, and it holds what is placed in it (a link's words for a screen reader), so nothing in it widens the page */
	.side-in { align-items: center; flex-direction: row; gap: var(--space-0_5); margin: -3px 0; min-width: 0; overflow-x: auto; padding: 3px var(--space-0_5); position: relative; scrollbar-width: thin; }
	.side-in .side-h { display: none; }
	.side ul, .side-foot { align-items: center; display: flex; flex-direction: row; }
	/* the repos are one select in the row, so a bare name is never taken for a view and Workflows and the links elsewhere stay in the row's reach */
	.side-repos { display: none; }
	.side-pick { background: var(--bg); border: 1px solid var(--line); border-radius: 6px; color: var(--ink); display: block; flex: none; font: inherit; font-size: var(--text-sm); height: 28px; max-width: 12rem; padding: 0 var(--space-1_5); }
	.side-pick:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
	.side a { flex: none; }
	.side-pages { margin-left: auto; }
	.side .side-pages { margin-top: 0; }
	.side-foot { flex-direction: row; gap: var(--space-2); margin-top: 0; padding-top: 0; }
	/* a row that runs on past an edge fades there, so the cut-off entry reads as more to scroll to: a mask, not a shadow or a hue */
	.side-in.side-more { mask-image: linear-gradient(to right, var(--ink) calc(100% - 32px), transparent); }
	.side-in.side-less { mask-image: linear-gradient(to left, var(--ink) calc(100% - 32px), transparent); }
	.side-in.side-less.side-more { mask-image: linear-gradient(to right, transparent, var(--ink) 32px, var(--ink) calc(100% - 32px), transparent); }
}
/* the Handbook where its sidebar is a top bar: the way back, the Handbook and a Contents button, which opens every Article by group, and the open one's sections, as a popover under it */
@media (max-width: 1099px) {
	.hb-back { margin-bottom: 0; }
	.side a.hb-back, .side a.hb-home { flex: none; }
	.hb-contents { align-items: center; background: var(--bg); border: 1px solid var(--line-strong); border-radius: 6px; color: var(--ink); cursor: pointer; display: inline-flex; flex: none; font: inherit; font-size: var(--text-base); font-weight: 500; gap: var(--space-1_5); height: 30px; margin-left: auto; padding: 0 var(--space-2_5); }
	.hb-contents::after { border: solid currentColor; border-width: 0 1.5px 1.5px 0; content: ""; height: 5px; margin-top: -3px; transform: rotate(45deg); width: 5px; }
	.hb-contents:hover { border-color: var(--muted); }
	.hb-groups:not(:popover-open) { display: none; }
	.hb-groups:popover-open { background: var(--bg); border: 1px solid var(--line); border-radius: 12px; box-shadow: var(--shadow-pop); inset: 52px 8px auto auto; max-height: calc(100dvh - 64px); overflow: auto; overscroll-behavior: contain; padding: var(--space-1) var(--space-2_5) var(--space-3); position: fixed; width: min(320px, calc(100vw - 16px)); }
	.hb-groups::backdrop { background: transparent; }
	.side .hb-groups ul { align-items: stretch; flex-direction: column; }
	.side .hb-groups a { white-space: normal; }
}
@media (max-width: 1099px) and (pointer: coarse) {
	.hb-contents { height: 44px; }
}
#panels { min-width: 0; padding: var(--space-6) var(--gut) 64px; }
h1, h2 { font-size: 1em; margin: 0; }
header { align-items: center; display: flex; flex-wrap: wrap; gap: var(--space-1) var(--space-3); min-height: 44px; padding: var(--space-2_5) 0 var(--space-0_5); }
h1 { font-size: var(--text-xl); font-weight: 600; letter-spacing: -0.01em; }
header span { color: var(--muted); font-size: var(--text-xs); }
/* a page's id sits in its heading, so a list of headings says which Session it is, in the muted small ink the id had beside it */
header :is(h1, h2) > :is(span, a) { color: var(--muted); font-size: var(--text-xs); font-weight: 400; margin-inline-start: var(--space-1_5); }
header h2 > a { text-decoration: none; }
header h2 > a:hover { text-decoration: underline; text-underline-offset: 3px; }
h1 b { color: var(--muted); font-weight: 400; margin-right: var(--space-0_5); }
/* the Session page's one move (Give the Go, Take over, Stop) ends its heading's line rather than taking a line of its own between the heading and its facts */
header > .sactions { margin: 0 0 0 auto; }
header .state { background: var(--surface-3); border-radius: 6px; color: var(--ink); font-size: var(--text-xs); font-weight: 500; line-height: 20px; padding: 0 var(--space-2); }
header .stale { color: var(--ask); }
/* the run header reads as identity at its left (the repo and how the run stands) and freshness at its right (when the Tracker and the Code host were read), its numbers on the line under them */
#top header > .state + .read { margin-left: auto; }
/* A run held until the person acts (off, stopped, or Paused on the Daily limit) is theirs to move, so its state chip and the line under the header take Waiting on you's amber: its strong wash, its 2px edge and its diamond, as the Your move band does while it holds a card */
header .state[data-yours] { background: color-mix(in oklab, var(--ask) var(--wash-strong), var(--bg)); color: var(--ink); outline: 1px solid var(--ask); outline-offset: -1px; }
.held { align-items: baseline; background: color-mix(in oklab, var(--ask) var(--wash-strong), var(--bg)); border: 1px solid color-mix(in oklab, var(--ask) var(--edge), var(--line)); border-radius: 8px; color: var(--ink); display: flex; font-size: var(--text-sm); gap: var(--space-2); margin: var(--space-1) 0 var(--space-2_5); max-width: 100%; padding: var(--space-1_5) var(--space-2_5); text-wrap: pretty; width: fit-content; }
.held b { font-weight: 600; }
.held button.copy { background: var(--bg); }
.held button.copy:hover { background: var(--surface-2); }
button.copy[aria-busy="true"] { cursor: progress; opacity: 0.7; }
dialog.case-file-copy { background: var(--bg); border: 1px solid var(--line); border-radius: 8px; color: var(--ink); max-width: min(48rem, 92vw); padding: var(--space-3) var(--space-3_5); width: 100%; }
dialog.case-file-copy h2 { font-size: var(--text-base); font-weight: 600; margin: 0 0 var(--space-1); }
dialog.case-file-copy p { margin: 0 0 var(--space-2); }
dialog.case-file-copy textarea { background: var(--surface-2); border: 1px solid var(--line); border-radius: 6px; box-sizing: border-box; color: var(--ink); font: var(--text-xs)/1.5 var(--mono); height: 50vh; resize: none; width: 100%; }
dialog.case-file-copy div { align-items: center; display: flex; gap: var(--space-3); margin-top: var(--space-2); }
.held-mark { background: var(--ask); border-radius: 1px; flex: none; height: 8px; margin: 0 1px; transform: rotate(45deg) translateY(-1px); width: 8px; }
#cards, #measures-line .stats, .fleetstrip .stats { color: var(--muted); display: flex; flex-wrap: wrap; font-size: var(--text-xs); gap: var(--space-1) var(--space-5); margin: 0; padding: var(--space-0_5) 0 var(--space-2_5); }
.stat b { color: var(--ink); font-weight: 500; }
/* the Overview's Measures line sets its link to the tab on the stats' baseline, not centred in its 24px reach */
#measures-line .stats { align-items: baseline; }
.empty, small, .meta { color: var(--muted); }
small { font-size: var(--text-xs); }
.empty { margin: var(--space-2) 0; }
.note { font-size: var(--text-sm); }
ul, ol { list-style: none; margin: var(--space-1) 0; padding: 0; }
pre { background: var(--surface-2); border: 1px solid var(--line); border-radius: 6px; color: var(--muted); font: var(--text-xs)/1.5 var(--mono); margin: var(--space-2) 0 0; max-height: 14rem; overflow: auto; padding: var(--space-2) var(--space-2_5); white-space: pre-wrap; }
#panels[data-view="today"] :is(.board, .table, .overview, .fleet, .measures, .survey), #panels[data-view="board"] :is(.today, .table, .overview, .fleet, .measures, .survey), #panels[data-view="table"] :is(.today, .board, .overview, .fleet, .measures, .survey), #panels[data-view="overview"] :is(.today, .board, .table, .fleet, .measures, .survey), #panels[data-view="fleet"] :is(.today, .board, .table, .overview, .measures, .survey), #panels[data-view="measures"] :is(.today, .board, .table, .overview, .fleet, .survey), #panels[data-view="survey"] :is(.today, .board, .table, .overview, .fleet, .measures) { display: none; }
.egg, .slot:empty { border-radius: 50%; display: inline-block; flex: none; height: 14px; position: relative; vertical-align: middle; width: 14px; }
.egg { background: var(--built); }
.egg::after { border: solid var(--on-fill); border-width: 0 1.5px 1.5px 0; content: ""; height: 6px; left: 5px; position: absolute; top: 2.5px; transform: rotate(45deg); width: 3px; }
.egg.building { background: conic-gradient(var(--blue) 0 50%, transparent 0); border: 1.5px solid var(--blue); box-shadow: inset 0 0 0 1.5px var(--bg); }
.egg.need { background: var(--ask); }
.egg.need::before, .egg.need::after { background: var(--on-fill); border: 0; content: ""; left: 6px; position: absolute; transform: none; width: 2px; }
.egg.need::before { height: 5px; top: 3px; }
.egg.need::after { height: 2px; top: 9px; }
.egg.waiting, .slot:empty { background: none; border: 1.5px dashed var(--pending); }
.egg.building::after, .egg.waiting::after { content: none; }
.slot { display: inline-grid; place-items: center; }
.eggs { align-items: center; display: flex; flex-wrap: wrap; gap: var(--space-1); }
.cols { display: block; }
.left { container: board / inline-size; min-width: 0; }
.head { display: none; }
.mats { display: flex; flex-direction: column; }
.mat[data-state="waiting"] { order: 1; }
.mat[data-state="building"] { order: 2; }
.mat[data-state="pull"] { order: 3; }
.mat[data-state="queue"] { order: 4; }
.mat[data-state="shelf"] { order: 5; }
.mat[data-state="merged"] { order: 6; }
.mat { --h: var(--blue); margin-bottom: var(--space-5); }
.mat[data-state="waiting"] { --h: var(--ask); }
.mat[data-state="queue"] { --h: var(--purple); }
.mat[data-state="shelf"] { --h: var(--gray); }
.mat[data-state="pull"] { --h: var(--built); }
.mat[data-state="merged"] { --h: var(--ink); }
.tab { align-items: center; display: flex; gap: var(--space-2); min-height: 28px; padding: 0 var(--space-0_5); }
.tab::before { background: var(--h); border-radius: 50%; content: ""; flex: none; height: 10px; width: 10px; }
.mat[data-state="shelf"] .tab::before { background: none; border: 1.5px solid var(--h); }
.mat[data-state="queue"] .tab::before { border-radius: 2px; }
.mat[data-state="building"] .tab::before { background: conic-gradient(var(--h) 0 50%, transparent 0); border: 1.5px solid var(--h); }
.mat[data-state="waiting"] .tab::before { border-radius: 1px; height: 8px; transform: rotate(45deg); width: 8px; }
.mat[data-state="pull"] .tab::before { border-radius: 0; clip-path: polygon(50% 0, 100% 100%, 0 100%); }
.tab h2 { font-size: var(--text-base); font-weight: 600; }
.tally { color: var(--muted); font-size: var(--text-xs); font-style: normal; font-weight: 500; }
.sentence { color: var(--muted); font-size: var(--text-xs); margin: 0; padding: 0 var(--space-0_5) var(--space-1); }
button.fold { align-items: center; background: none; border: 1px solid var(--line); border-radius: 6px; color: var(--muted); cursor: pointer; display: inline-flex; flex: none; height: 24px; justify-content: center; margin-left: auto; min-height: 24px; min-width: 24px; padding: 0; width: 24px; }
button.fold:hover { background: var(--surface-2); color: var(--ink); }
button.fold::before { border: solid currentColor; border-width: 0 1.5px 1.5px 0; content: ""; height: 6px; margin-top: -3px; transform: rotate(45deg); width: 6px; }
button.fold[aria-expanded="false"]::before { margin-top: 0; transform: rotate(-45deg); }
.mat[data-folded="true"] :is(.sentence, .lines) { display: none; }
.mat[data-folded="true"] { margin-bottom: var(--space-2); }
.lines { display: grid; gap: var(--space-2_5); grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr)); padding: var(--space-1_5) 0 0; }
.mat[data-state="waiting"] .lines, .band[data-band="yours"] .lines { grid-template-columns: repeat(auto-fill, minmax(min(100%, 420px), 1fr)); }
.lines > :not(.entry) { grid-column: 1 / -1; }
.entry { align-content: start; align-items: first baseline; background: var(--bg); border: 1px solid var(--line); border-radius: 8px; display: grid; gap: var(--space-2) var(--space-3); grid-template-areas: "who clock" "now now" "eggs eggs"; grid-template-columns: minmax(0, 1fr) auto; overflow-wrap: anywhere; padding: var(--space-3) var(--space-3_5); }
.entry:hover { border-color: var(--pending); }
.lines > .empty { margin: 0; padding: var(--space-1) var(--space-0_5); }
.more { color: var(--muted); font-size: var(--text-xs); margin: 0; padding: var(--space-0_5); }
.table .more { padding: var(--space-2_5) var(--space-3) 0; }
.detail .more { display: flex; flex-wrap: wrap; gap: var(--space-1) var(--space-4); }
.entry p { margin: 0; }
.who { grid-area: who; }
.eggcell { grid-area: eggs; }
.now { grid-area: now; }
.clock { grid-area: clock; }
.entry:has(> .under) { grid-template-areas: "who clock" "now now" "under under" "eggs eggs"; }
.who { font-size: var(--text-md); font-weight: 500; }
.who b { color: var(--muted); display: block; font-size: var(--text-xs); font-weight: 400; margin-bottom: var(--space-0_5); }
.eggcell { border-top: 1px solid var(--line); padding-top: var(--space-2); }
.eggcell:empty { display: none; }
.eggcell .meta { font-size: var(--text-xs); margin-top: var(--space-1); }
.now .label { align-items: center; display: flex; font-size: var(--text-sm); font-weight: 500; }
.now .label .egg { margin-right: var(--space-1_5); }
.ring { flex: none; overflow: visible; }
.now .label .ring { margin-right: var(--space-1_5); }
.entry.building .now .label:has(.ring) ~ :is(p.ticket-title, p.ticket-now) { padding-left: var(--space-5); }
.ring-track { fill: none; stroke: color-mix(in oklab, var(--blue) var(--edge), var(--bg)); stroke-width: 2; }
.ring-done { fill: none; stroke: var(--blue); stroke-linecap: round; stroke-width: 2; }
.now p:not(.label) { color: var(--muted); font-size: var(--text-xs); }
.mover { align-items: center; color: var(--ink); display: inline-flex; font-size: var(--text-xs); font-weight: 500; gap: var(--space-1_5); }
.now p.mover { color: var(--ink); font-size: var(--text-xs); margin-bottom: var(--space-1); }
.mover .mv { display: inline-block; flex: none; height: 10px; width: 10px; }
.now p.ticket-title { color: var(--ink); font-size: var(--text-sm); margin-top: var(--space-0_5); }
.now p.ticket-now { margin-top: var(--space-0_5); }
.who .untitled { color: var(--muted); font-weight: 400; }
.mover.you .mv { background: var(--ink); border-radius: 50%; }
.mover.nightjar .mv { background: var(--purple); clip-path: polygon(25% 0, 75% 0, 100% 50%, 75% 100%, 25% 100%, 0 50%); }
.mover .mw { color: var(--muted); font-size: var(--text-xs); font-weight: 400; line-height: 1; }
.facts { align-items: center; display: flex; flex-wrap: wrap; gap: var(--space-0_5) var(--space-2); }
.kind { align-items: center; color: var(--ink); display: inline-flex; gap: var(--space-1_5); }
.prk { border: 1.5px solid var(--gray); display: inline-block; flex: none; height: 10px; width: 10px; }
.prk.draft { background: none; border-radius: 50%; border-style: dashed; }
.prk.published { background: var(--built); border-color: var(--built); border-radius: 2px; }
.chk.green { color: var(--built); }
.chk.red, .cf { color: var(--fault); }
.chk.running { color: var(--blue-ink); }
.now .facts .ask { color: var(--ask); font-weight: 500; }
/* a fact of an open pull request: its own mark, so a conflict, red Pull checks and changes asked for read apart from green ones at a glance; those that stand in the way sit on their hue's wash, in Ink, with the mark in the hue */
.pf { align-items: center; display: inline-flex; gap: var(--space-1); vertical-align: middle; white-space: nowrap; }
.pf.ask { color: var(--ask); }
.fm { flex: none; }
.fm-fill { fill: currentColor; }
.fm-ring { fill: none; stroke: currentColor; stroke-width: 1.5; }
.fm-line { fill: none; stroke: currentColor; stroke-linecap: round; stroke-width: 1.5; }
.fm-on { fill: none; stroke: var(--on-fill); stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.6; }
.pf:is(.cf, .red, .ask) { --f: var(--fault); background: color-mix(in oklab, var(--f) var(--wash-strong), var(--bg)); border: 1px solid color-mix(in oklab, var(--f) var(--edge), var(--bg)); border-radius: 4px; color: var(--ink); font-weight: 500; line-height: 18px; padding: 0 var(--space-1_5) 0 3px; }
.pf.ask { --f: var(--ask); }
.pf:is(.cf, .red) .fm { color: var(--fault); }
.pf.ask .fm { color: var(--ask); }
.pfs .pf + .pf { margin-left: var(--space-2); }
/* a card's facts wrap inside a narrow Mat, the mark at the first line's start */
.facts .pf { white-space: normal; }
.facts .pf .fm { align-self: flex-start; margin-top: var(--space-0_5); }
.facts .pf:is(.cf, .red, .ask) { line-height: 18px; }
/* Pull request's head: how many cards have each fact, the mark and the number, on the line beside the count */
.facts-tally { display: inline-flex; flex-wrap: wrap; font-size: var(--text-xs); font-variant-numeric: tabular-nums; gap: var(--space-1); }
.facts-tally .pf:is(.cf, .red, .ask) { padding: 0 5px 0 3px; }
.mat[data-folded="true"] .facts-tally { display: none; }
/* the head row of each Standing in the Table's own order: its mark, name and count, and for Pull request how many of each fact */
.table tbody tr.group { background: color-mix(in oklab, var(--h) var(--wash), var(--bg)); height: 32px; }
.table tbody tr.group th { border-bottom: 1px solid var(--line); padding: var(--space-1) var(--space-3); }
.table tbody tr.group:not([data-lead="true"]) th { border-top: 12px solid var(--bg); }
.gh { align-items: center; color: var(--ink); display: flex; flex-wrap: wrap; font-size: var(--text-sm); font-weight: 600; gap: var(--space-1) var(--space-2); }
.gm { background: var(--h); border-radius: 50%; flex: none; height: 10px; width: 10px; }
tr:is([data-group="shelf"], [data-state="shelf"]) .gm { background: none; border: 1.5px solid var(--h); }
tr:is([data-group="queue"], [data-state="queue"]) .gm { border-radius: 2px; }
tr:is([data-group="building"], [data-state="building"]) .gm { background: conic-gradient(var(--h) 0 50%, transparent 0); border: 1.5px solid var(--h); }
tr:is([data-group="waiting"], [data-state="waiting"]) .gm { border-radius: 1px; height: 8px; transform: rotate(45deg); width: 8px; }
tr:is([data-group="pull"], [data-state="pull"]) .gm { border-radius: 0; clip-path: polygon(50% 0, 100% 100%, 0 100%); }
.gn { font-variant-numeric: tabular-nums; }
/* a head's name folds its Standing's rows away and back: a chevron that turns, the rows fading up as they go and down, one after another, as they come back */
.gfold { align-items: center; background: none; border: 0; border-radius: 4px; color: inherit; cursor: pointer; display: inline-flex; font: inherit; gap: var(--space-2); margin-left: calc(-1 * var(--space-1_5)); min-height: 24px; padding: 0 var(--space-1_5); }
.gfold:hover { background: color-mix(in oklab, var(--h) 12%, transparent); }
.gfold:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.chev { border: solid var(--muted); border-width: 0 1.5px 1.5px 0; display: inline-block; flex: none; height: 6px; margin: -3px 1px 0; transform: rotate(45deg); transition: transform 180ms cubic-bezier(0.16, 1, 0.3, 1), margin 180ms cubic-bezier(0.16, 1, 0.3, 1); width: 6px; }
tr.group[data-folded="true"] .chev { margin: 0 var(--space-0_5) 0 0; transform: rotate(-45deg); }
@keyframes row-in { from { opacity: 0; transform: translateY(-6px); } }
@keyframes row-out { to { opacity: 0; transform: translateY(-6px); } }
.table tbody tr[data-motion="in"] { animation: row-in 220ms cubic-bezier(0.16, 1, 0.3, 1) calc(var(--i, 0) * 16ms) both; }
.table tbody tr[data-motion="out"] { animation: row-out 140ms cubic-bezier(0.5, 0, 0.75, 0) both; }
.gt { display: inline-flex; flex-wrap: wrap; font-size: var(--text-xs); font-weight: 400; gap: var(--space-0_5) var(--space-2); margin-left: var(--space-2); }
.clock { color: var(--muted); font-size: var(--text-xs); text-align: right; }
.under { grid-area: under; }
.under > p { font-size: var(--text-sm); margin-top: var(--space-0_5); text-wrap: pretty; }
.under > .plain { color: var(--ink); }
.cause { color: var(--ink); overflow-wrap: anywhere; }
.under > .cause { font-weight: 500; }
.under > .causelabel { color: var(--ink); font-weight: 650; margin: 0 0 var(--space-0_5); }
.raw p, .move .cause { margin: var(--space-0_5) 0 var(--space-1); overflow-wrap: anywhere; text-wrap: pretty; white-space: pre-wrap; }
.move .cause { font-size: var(--text-sm); }
.move .open-issues { font-size: var(--text-sm); list-style: disc; margin: var(--space-0_5) 0 var(--space-1_5); padding-left: 1.4em; }
.move .open-issues li { overflow-wrap: anywhere; padding: 1px 0; }
.move .open-issues b { font-weight: 600; }
.move .pullfacts { border-top: 1px solid var(--line); display: flex; flex-direction: column; gap: var(--space-1); margin-top: var(--space-2_5); padding-top: var(--space-2); }
.move .pullfacts p { color: var(--muted); font-size: var(--text-xs); margin: 0; }
.move .pullfacts .eggcell { align-items: center; border-top: 0; display: flex; flex-wrap: wrap; gap: var(--space-0_5) var(--space-2); padding-top: var(--space-0_5); }
.move .pullfacts .facts { color: var(--muted); }
.move .nexts { margin-bottom: var(--space-1_5); }
.nexts .first { color: var(--ink); font-size: var(--text-sm); margin-top: var(--space-1); text-wrap: pretty; }
.nexts .first > span { color: var(--muted); font-weight: 500; margin-right: var(--space-0_5); }
.next, .raw { color: var(--muted); font-size: var(--text-sm); margin: 0; }
.next summary, .raw > summary { align-items: center; cursor: pointer; display: inline-flex; gap: var(--space-1_5); list-style: none; min-height: 24px; }
.next summary::-webkit-details-marker, .raw > summary::-webkit-details-marker { display: none; }
.next summary::before, .raw > summary::before { border: solid currentColor; border-width: 0 1.5px 1.5px 0; content: ""; height: 5px; transform: rotate(-45deg); width: 5px; }
:is(.next, .raw)[open] > summary::before { transform: translateY(-2px) rotate(45deg); }
.next summary:hover, .raw > summary:hover { color: var(--ink); }
.next summary:focus-visible, .raw > summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
:is(.next, .nexts) ol { font-size: var(--text-sm); list-style: decimal; margin: 0; padding-left: 1.6em; }
:is(.next, .nexts) li { padding: 1px 0; }
.tickets .reason { color: var(--muted); font-size: var(--text-sm); }
.tickets .next { margin-left: var(--space-1); }
.entry.waiting .now .label { color: var(--ask); }
.entry.building .now .label { color: var(--blue-ink); }
.entry.pull .now .label { color: var(--built); }
.entry.failed .now .label { color: var(--fault); }
.tickets li { font-size: var(--text-sm); padding: var(--space-0_5) 0 var(--space-0_5) var(--space-1); }
.tickets li.waiting { color: var(--ask); }
.detail { border-top: 1px solid var(--line); margin-top: var(--space-4); padding-top: var(--space-2_5); }
.dk { align-items: center; color: var(--muted); display: flex; font-size: var(--text-xs); font-weight: 500; gap: var(--space-2); margin: 0; }
.dk i { animation: blip 2s ease-out infinite; background: var(--blue); border-radius: 50%; height: 8px; width: 8px; }
@keyframes blip { 0% { box-shadow: 0 0 0 0 color-mix(in oklab, var(--blue) 50%, transparent); } 100% { box-shadow: 0 0 0 7px transparent; } }
.detail h3 { font-size: var(--text-lg); font-weight: 600; margin: var(--space-2) 0 var(--space-0_5); overflow-wrap: anywhere; }
.detail h3 b { color: var(--muted); font-size: var(--text-sm); font-weight: 400; margin-right: var(--space-1_5); }
.sub { color: var(--muted); font-size: var(--text-xs); margin: 0; }
.steps { margin: var(--space-3) 0; }
.steps li { padding: var(--space-1) 0 var(--space-1) 22px; position: relative; }
.steps > li > .egg { left: 0; position: absolute; top: 5px; }
#current li > .egg { margin-right: var(--space-1_5); }
.steps li.built { color: var(--muted); }
.steps li.building { font-weight: 500; }
.steps li.need small { color: var(--ask); }
/* Building now's lists, each named: its Tickets, then its Workflow's Steps */
.dlist { color: var(--muted); font-size: var(--text-xs); font-weight: 500; margin: var(--space-3) 0 0; }
.dlist + .steps { margin-top: var(--space-1); }
.steps > li > .wf-mark { left: 0; position: absolute; top: 6px; }
.wflist li.wf-live { font-weight: 500; }
.wflist li.wf-live small { color: var(--blue-ink); }
.wflist li small { color: var(--muted); }
/* a building row's Workflow Steps, after where it stands: each by its mark and name, the running one in Blue Ink */
.wfrow + .wfrow { margin-left: var(--space-2_5); }
.wfrow .wf-mark { height: 11px; margin-right: var(--space-1); vertical-align: -1px; width: 11px; }
.wfrow.wf-live { color: var(--blue-ink); font-weight: 500; }
.meters { display: grid; gap: var(--space-2); grid-template-columns: 1fr 1fr; margin-bottom: var(--space-3); }
.meters div { background: var(--surface-2); border-radius: 6px; padding: var(--space-1_5) var(--space-2_5); }
.meters small { display: block; font-size: var(--text-2xs); }
.meters b { font-size: var(--text-md); font-weight: 600; }
.chips { display: flex; flex-wrap: wrap; gap: var(--space-1_5); margin: var(--space-1) 0 var(--space-3); }
.chips button { background: var(--bg); border: 1px solid var(--line); border-radius: 6px; color: var(--muted); cursor: pointer; font: inherit; font-size: var(--text-sm); min-height: 24px; padding: var(--space-0_5) var(--space-3); }
.chips button:hover { background: var(--surface-2); }
.chips button[data-on="true"] { background: var(--surface-3); border-color: var(--surface-3); color: var(--ink); font-weight: 500; }
.filters { align-items: center; display: flex; flex-wrap: wrap; gap: 0 var(--space-5); }
.chips-label { align-self: center; color: var(--muted); font-size: var(--text-sm); }
[data-shown], [data-fshown] { font-size: var(--text-sm); margin: 0 0 var(--space-2); }
[data-shown]:empty, [data-fshown]:empty { display: none; }
.week { display: flex; flex-wrap: wrap; gap: var(--space-1_5) 28px; margin: var(--space-1) 0; }
.week li { padding: 0; }
.week b { color: var(--ink); font-size: var(--text-xl); font-weight: 600; margin-right: var(--space-1); }
a.count { align-items: center; color: var(--ink); display: inline-flex; min-height: 24px; text-decoration: none; }
a.count:hover { text-decoration: underline; }
/* positioned, so a visually hidden span in a wide table is clipped with it rather than widening the page */
.scroll { overflow-x: auto; position: relative; }
.sr, .skip:not(:focus) { clip: rect(0 0 0 0); clip-path: inset(50%); height: 1px; overflow: hidden; position: absolute; white-space: nowrap; width: 1px; }
.skip { background: var(--bg); color: var(--blue-ink); left: 8px; padding: var(--space-2) var(--space-3); position: absolute; top: 8px; z-index: 4; }
.scroll:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
table { border-collapse: collapse; width: 100%; }
th, td { border-bottom: 1px solid var(--line); padding: var(--space-1_5) var(--space-2_5); text-align: left; vertical-align: middle; white-space: nowrap; }
thead th { border-bottom-color: var(--line-strong); padding-block: var(--space-1); }
tbody tr { height: 40px; }
tbody tr:hover { background: var(--surface-2); }
td:first-child { color: var(--muted); }
.cell { align-items: center; display: flex; gap: var(--space-2); min-width: 0; }
.clip { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.clip p, .clip .meta { display: inline; margin: 0 0 0 var(--space-2); }
td.col-title { max-width: 0; min-width: 11rem; width: 28%; }
td.col-outcome { color: var(--muted); max-width: 0; min-width: 12rem; width: 30%; }
td.progress { max-width: 0; min-width: 15rem; width: 24%; }
td.progress p { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
td.col-outcome a.act { flex: none; }
tr { --h: var(--blue); }
tr:is([data-state="waiting"], [data-group="waiting"]) { --h: var(--ask); }
tr:is([data-state="queue"], [data-group="queue"]) { --h: var(--purple); }
tr:is([data-state="shelf"], [data-group="shelf"]) { --h: var(--gray); }
tr:is([data-state="pull"], [data-group="pull"]) { --h: var(--built); }
tr:is([data-state="merged"], [data-group="merged"]) { --h: var(--ink); }
tr[data-failed] { --h: var(--fault); }
tr[data-failed] td.col-outcome { color: var(--fault); }
:is(th, td).col-time, td.cost, th.col-cost { text-align: right; }
th.col-time button, th.col-cost button { flex-direction: row-reverse; }
td.progress .cell { gap: var(--space-2_5); }
td.progress .eggs { flex: none; flex-wrap: nowrap; gap: 3px; }
td.progress .stepsbar { flex: none; margin: 0; order: 1; }
td.progress p { color: var(--muted); font-size: var(--text-xs); margin: 0; order: 2; }
/* the Table's rows: 32px, not 40, on 4px by 8px cells; the Title gives room to the Outcome, which says why a Feature stands where it does */
.table :is(th, td) { padding: var(--space-1) var(--space-2); }
.table thead th { padding-block: var(--space-0_5); }
.table tbody tr { height: 32px; }
.table td.col-title { width: 22%; }
.table td.col-outcome { width: 34%; }
/* Answer or Give the Go, the one thing a row asks of the person, is the only control a row shows at rest, 24px tall */
.table td.col-outcome a.act { height: 24px; padding: 0 var(--space-2); }
/* a row's mark stands in for its Standing only while a column's sort mixes the Standings and their heads hide */
.table td.col-title .gm { display: none; }
.table:has(th button[data-sort][data-on="true"]) td.col-title .gm { display: inline-block; }
/* who moves next, only where it is not the Standing's usual (Nightjar fixing a pull request) */
.table td.col-outcome .mover { color: var(--muted); flex: none; font-size: var(--text-xs); font-weight: 400; }
/* the links every row has, its pull request and its Logbook, laid over the row's end on hover or focus, so at rest a row is only its facts */
.table td.progress { position: relative; }
.ra { align-items: center; background: linear-gradient(to right, transparent, var(--surface-2) 24px); display: flex; gap: var(--space-3_5); opacity: 0; padding: 0 var(--space-2) 0 var(--space-8); position: absolute; right: 0; top: 50%; transform: translateY(-50%); transition: opacity 120ms cubic-bezier(0.16, 1, 0.3, 1); }
.table tbody tr:is(:hover, :focus-within) .ra { opacity: 1; }
.table tbody tr:focus-within { background: var(--surface-2); }
.ra a.act { background: none; border: 0; border-radius: 0; color: var(--ink); font-size: var(--text-xs); gap: var(--space-1); height: auto; padding: 0; text-decoration: underline 1px color-mix(in oklab, var(--ink) 40%, var(--bg)); text-underline-offset: 3px; }
.ra a.act:hover { background: none; text-decoration-color: currentColor; }
.ra a.book-link { margin-left: 0; }
/* with no pointer to hover, the links stay in view, but a title that opens the drawer already reaches the Logbook */
@media (hover: none) {
	.ra { background: none; opacity: 1; padding-left: 0; position: static; transform: none; }
	.table tr:has(td.col-title button.open) .ra a.book-link { display: none; }
	.table tr:has(td.col-title button.open) .ra:not(:has(> :not(.book-link))) { display: none; }
}
.table .filters { gap: 0 var(--space-4); margin-bottom: var(--space-2); }
.table .chips { gap: var(--space-1); margin: 0; }
.table .chips button { padding: 1px var(--space-2_5); }
th button { align-items: center; background: none; border: 0; color: var(--muted); cursor: pointer; display: inline-flex; font: inherit; font-size: var(--text-xs); font-weight: 500; min-height: 24px; padding: 0; }
th button[data-on="true"] { color: var(--ink); }
th button[data-on="true"]::after { border: solid currentColor; border-width: 0 1.5px 1.5px 0; content: ""; display: inline-block; height: 0.4em; margin-left: 0.6em; transform: rotate(45deg) translateY(-0.2em); width: 0.4em; }
th button[data-dir="asc"]::after { transform: rotate(-135deg) translate(-0.1em, -0.1em); }
tr[hidden] { display: none; }
.overview section { border-top: 1px solid var(--line); margin-top: var(--space-5); padding-top: var(--space-2_5); }
.overview > section:first-child { border-top: 0; margin-top: 0; padding-top: 0; }
.overview h2 { color: var(--muted); font-size: var(--text-xs); font-weight: 500; margin-bottom: var(--space-1); }
.overview li { padding: 3px 0; }
.overview #shelf { --h: var(--gray); }
.overview #queue { --h: var(--purple); }
.overview #current { --h: var(--blue); }
.overview #waiting { --h: var(--ask); }
.overview #pull { --h: var(--built); }
.overview #merged { --h: var(--ink); }
.overview section:is(#current, #shelf, #queue, #waiting, #pull, #merged) { background: var(--bg); border: 1px solid var(--line); border-radius: 10px; box-shadow: var(--shadow-card); margin-top: var(--space-3); padding: var(--space-2_5) var(--space-3) var(--space-2); }
.overview section#waiting:has(li) { background: color-mix(in oklab, var(--h) var(--wash), var(--bg)); border-color: color-mix(in oklab, var(--h) var(--edge), var(--line)); }
.overview section:is(#current, #shelf, #queue, #waiting, #pull, #merged) > h2 { align-items: center; color: var(--ink); display: flex; flex-wrap: wrap; font-size: var(--text-base); font-weight: 600; gap: var(--space-2); margin-bottom: var(--space-1_5); }
.overview section:is(#current, #shelf, #queue, #waiting, #pull, #merged) > h2::before { background: var(--h); border-radius: 50%; content: ""; flex: none; height: 10px; width: 10px; }
.overview section#shelf > h2::before { background: none; border: 1.5px solid var(--h); }
.overview section#queue > h2::before { border-radius: 2px; }
.overview section#current > h2::before { background: conic-gradient(var(--h) 0 50%, transparent 0); border: 1.5px solid var(--h); }
.overview section#waiting > h2::before { border-radius: 1px; height: 8px; transform: rotate(45deg); width: 8px; }
.overview section#pull > h2::before { border-radius: 0; clip-path: polygon(50% 0, 100% 100%, 0 100%); }
.overview pre { background: var(--bg); }
/* the Overview's Standings: one washed region each, tighter, whose Features are rows split by a Hairline tinted by its hue, not text floating on the wash; no second box inside */
.overview section:is(#current, #shelf, #queue, #waiting, #pull, #merged) { margin-top: var(--space-3); padding: var(--space-2) var(--space-3_5); }
.overview section:is(#current, #shelf, #queue, #waiting, #pull, #merged) > h2 { margin-bottom: var(--space-0_5); min-height: 24px; }
.overview section:is(#current, #shelf, #queue, #waiting, #pull, #merged) > .empty { margin: 0 0 var(--space-0_5); }
.overview section:is(#shelf, #queue, #waiting, #pull, #merged) > ul { margin: 0; }
.overview section:is(#shelf, #queue, #waiting, #pull, #merged) > ul > li { border-top: 1px solid var(--line); padding: var(--space-1) 0; }
/* a Pull request or Merged row: the id and title, then its facts in Muted and its pull request as a plain link at the row's end; nothing waits to be pressed there */
.overview :is(#pull, #merged) li { align-items: center; display: flex; flex-wrap: wrap; gap: 0 var(--space-1_5); }
.overview :is(#pull, #merged) li > .end { align-items: center; display: inline-flex; gap: var(--space-2); margin-left: auto; white-space: nowrap; }
.overview :is(#pull, #merged) .end small { font-variant-numeric: tabular-nums; }
.overview :is(#pull, #merged) .end a.act { border: 0; border-radius: 0; font-size: var(--text-xs); gap: var(--space-1); height: auto; padding: 0; text-decoration: underline 1px color-mix(in oklab, var(--ink) 40%, var(--bg)); text-underline-offset: 3px; }
.overview :is(#pull, #merged) .end a.act:hover { background: none; text-decoration-color: currentColor; }
/* the Current build: each build's line with its clock and cost at its end, the Ticket it is on beneath, its Tickets and the end of its Transcript; a second build starts under a Hairline */
.overview #current > p { margin: 0; }
.overview #current > p:has(> small > time) { align-items: center; display: flex; flex-wrap: wrap; gap: 0 var(--space-1_5); min-height: 24px; }
.overview #current > p:has(> small > time) > small { font-variant-numeric: tabular-nums; margin-left: auto; }
.overview #current > p:has(> small > time):not(:first-of-type) { border-top: 1px solid color-mix(in oklab, var(--h) 18%, var(--line)); margin-top: var(--space-2); padding-top: var(--space-1); }
.overview #current > ul { margin: var(--space-0_5) 0 0; }
.overview #current li { padding: 0; }
.overview #current > pre { margin: var(--space-1_5) 0 var(--space-0_5); }
/* All Logbooks: one Hairline-split row each, its Sessions, cost and last time at the row's end, in as many columns of at least 30rem as the width holds */
.overview #logbooks > ul { column-gap: var(--space-8); column-width: 30rem; margin: 0; }
.overview #logbooks li { align-items: center; border-bottom: 1px solid var(--line); break-inside: avoid; display: flex; flex-wrap: wrap; gap: 0 var(--space-3); padding: 1px 0; }
.overview #logbooks li > small { font-variant-numeric: tabular-nums; margin-left: auto; }
/* The Measures tab: a window switch, then each window led by what it lost or reworked and the one or two rows to change first, six figures on hairlines, Lost or reworked as a ranked ledger of folds, where the money went, and the flow with its Sessions. A hue on this tab is always a state: money lost or reworked in Fault Red (the lead's wash, its dollars, Lost or reworked's bars and the rework bars), what to change first in Waiting on you's amber, as the Your move band is, the Daily limit's amber, and the marks of the Flow, which wear their Build state's hue and shape; every other bar is one ink */
/* the tab's type: a 14px body at 1.45, secondary lines one step down at 13px, labels 13px 500 Muted, section heads 16px, the title, the figures and the Flow's counts 20px, the lead's dollars 32px; prose at 1.5 to about 70 characters */
.measures { font-size: var(--text-lg); line-height: 1.45; max-width: 76rem; }
.measures small { font-size: var(--text-base); }
.measures code { font-size: var(--text-base); }
.mhead { align-items: center; display: flex; flex-wrap: wrap; gap: var(--space-2) var(--space-4); justify-content: space-between; margin: 0 0 var(--space-0_5); }
.mhead h2 { align-items: baseline; color: var(--ink); display: flex; flex-wrap: wrap; font-size: var(--text-2xl); font-weight: 600; gap: var(--space-0_5) var(--space-3); letter-spacing: -0.01em; }
.mhead h2 small { font-weight: 400; letter-spacing: 0; }
.mtools { align-items: center; display: flex; flex-wrap: wrap; gap: var(--space-2) var(--space-4); }
/* the period keys, shown where a keyboard is likely: each a small key cap in the mono that marks what is typed */
.mtools kbd { background: var(--surface-2); border: 1px solid var(--line); border-bottom-width: 2px; border-radius: 4px; color: var(--ink); display: inline-block; font: var(--text-xs)/1.4 var(--mono); min-width: 1.6em; padding: 0 var(--space-1); text-align: center; }
.windows { background: var(--surface-2); border: 1px solid var(--line); border-radius: 6px; display: inline-flex; gap: var(--space-0_5); padding: var(--space-0_5); }
.windows button { background: none; border: 1px solid transparent; border-radius: 4px; color: var(--muted); cursor: pointer; font: inherit; min-height: 24px; padding: 0 var(--space-2_5); }
.windows button:hover { color: var(--ink); }
/* the picked period as the Table's chips show a pressed one, on Surface 3, with a Muted edge at least 3:1 on both fills in both schemes; no outline of its own, so the page focus ring shows on it */
.windows button[aria-pressed="true"] { background: var(--surface-3); border-color: var(--muted); color: var(--ink); font-weight: 500; }
.mwin { display: none; }
#panels:not([data-window]) .mwin[data-window="30"], #panels[data-window="7"] .mwin[data-window="7"], #panels[data-window="30"] .mwin[data-window="30"], #panels[data-window="90"] .mwin[data-window="90"] { display: grid; }
/* a window is one column of sections; from 900px the lead and Change first share a row, each its own washed region, the lead the wider */
.mwin { column-gap: var(--space-4); grid-template-columns: minmax(0, 1fr); }
.mwin > * { grid-column: 1 / -1; min-width: 0; }
.mwin .compared { margin: 0 0 var(--space-2_5); }
/* the window's weightiest line, a region washed in Fault Red as a Mat is in its Standing's hue: what it lost or reworked as the page's one 32px figure in Fault Red, the sentence going on under it at 16px, so the figures below read as its context. A window that lost nothing sits on Paper Wash, its figure in Ink */
.lead { background: color-mix(in oklab, var(--fault) var(--wash-strong), var(--bg)); border: 1px solid color-mix(in oklab, var(--fault) var(--edge), var(--bg)); border-radius: 8px; margin: var(--space-4) 0; padding: var(--space-4) var(--space-5) 18px; }
.lead p { margin: 0; text-wrap: pretty; }
.lead > p:first-child { font-size: var(--text-xl); }
.lead b { font-weight: 600; }
.lead > p:first-child > b:first-child { color: var(--fault); display: block; font-size: var(--text-3xl); font-weight: 650; letter-spacing: -0.02em; line-height: 1.1; margin-bottom: var(--space-1); }
/* a window that spent and lost nothing ran clean: Built Green's wash and edge, its Nothing in Built Green; one that spent nothing sits on Paper Wash */
.lead[data-lost="clean"] { background: color-mix(in oklab, var(--built) var(--wash-strong), var(--bg)); border-color: color-mix(in oklab, var(--built) var(--edge), var(--bg)); }
.lead[data-lost="clean"] > p:first-child > b:first-child { color: var(--built); }
.lead[data-lost="idle"] { background: var(--surface-2); border-color: var(--line); }
.lead .since { margin-top: var(--space-1_5); }
.lead .delta { color: var(--ink); font-size: var(--text-base); }
.lead .since small { color: var(--ink); font-size: var(--text-base); }
/* six figures, or three where the Code host cannot say what merged: three to a row, all on one row on a wide window, so no row is left with an empty, Hairline-filled cell. Each figure's name, value, change and definition sit on rows it shares with the figures beside it, so a name that wraps to two lines leaves every value on one line */
.headline { background: var(--line); border-block: 1px solid var(--line); display: grid; gap: 1px; grid-template-columns: repeat(3, minmax(0, 1fr)); margin: 0; }
.figure { background: var(--bg); display: grid; grid-row: span 4; grid-template-rows: subgrid; padding: var(--space-3) var(--space-4) var(--space-3_5) 0; row-gap: var(--space-1); }
.figure + .figure { padding-left: var(--space-4); }
.figure dt { align-self: end; color: var(--muted); font-size: var(--text-base); font-weight: 500; }
.figure dd { margin: 0; }
.figure dd b { display: block; font-size: var(--text-2xl); font-weight: 600; letter-spacing: -0.01em; line-height: 1.2; }
.figure dd small { display: block; margin-top: var(--space-0_5); text-wrap: pretty; }
/* a figure's definition: its name with a dotted underline, as the Cost fold's dollars have, opening a line under it; its reach, 24px to a pointer and 44px to a finger, is a box around it, so the figure does not move and the focus ring keeps to the name */
.define > summary { cursor: pointer; display: inline-block; list-style: none; position: relative; text-decoration: underline dotted; text-underline-offset: 3px; }
.define > summary::after { content: ""; inset: -4px 0; position: absolute; }
.define > summary::-webkit-details-marker { display: none; }
.define > summary:hover, .define[open] > summary { color: var(--ink); }
.define > summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
/* the definition opens under the figure's change, so its value stays where it was; a screen reader hears it in the fold, where it opens */
.figure > .def { color: var(--ink); display: none; font-size: var(--text-base); margin: var(--space-1) 0 var(--space-0_5); max-width: 40ch; text-wrap: pretty; }
.figure:has(.define[open]) > .def { display: block; }
.delta { align-items: baseline; color: var(--muted); display: inline-flex; font-size: var(--text-base); gap: 5px; text-wrap: pretty; }
.arrow { align-self: center; background: currentColor; clip-path: polygon(50% 0, 100% 100%, 0 100%); flex: none; height: 7px; width: 8px; }
.arrow[data-way="down"] { transform: rotate(180deg); }
.measures h3 { align-items: baseline; display: flex; flex-wrap: wrap; font-size: var(--text-xl); font-weight: 600; gap: var(--space-0_5) var(--space-2_5); letter-spacing: -0.005em; margin: 36px 0 var(--space-2); text-wrap: balance; }
.measures h3 small { font-weight: 400; }
.measures h4 { color: var(--muted); font-size: var(--text-base); font-weight: 500; margin: var(--space-3) 0 var(--space-1_5); }
.measures h4 small { font-weight: 400; }
.measures .lede { color: var(--muted); font-size: var(--text-base); line-height: 1.5; margin: 0 0 var(--space-2_5); max-width: 70ch; text-wrap: pretty; }
/* the lede's one sentence, then how each Session is counted, folded on the same line as a figure's definition is */
.measures .lede > p, .measures .lede > .define { display: inline; margin: 0; }
.lost { border-top: 1px solid var(--line); }
.lost:last-child { border-bottom: 1px solid var(--line); }
.lost > summary { align-items: center; cursor: pointer; display: grid; gap: var(--space-0_5) var(--space-4); grid-template-columns: 12px minmax(0, 25rem) 6rem 9.5rem 6.5rem minmax(9rem, 1fr); list-style: none; min-height: 36px; padding: var(--space-1_5) var(--space-2) var(--space-1_5) 0; }
.lost > summary::-webkit-details-marker { display: none; }
.lost > summary::before { border: solid var(--muted); border-width: 0 1.5px 1.5px 0; content: ""; height: 5px; justify-self: center; transform: rotate(-45deg); width: 5px; }
.lost[open] > summary::before { transform: translateY(-2px) rotate(45deg); }
.lost > summary:hover { background: var(--surface-2); }
.lost > summary:hover::before { border-color: var(--ink); }
.lost > summary:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.lost .what { font-weight: 500; }
.lost .amount { text-align: right; white-space: nowrap; }
.lost .amount b { font-weight: 600; }
.lost .share { color: var(--muted); font-size: var(--text-base); text-align: right; white-space: nowrap; }
.lost summary .delta { justify-self: start; }
.lost .what .fm { color: var(--fault); margin-right: var(--space-1_5); vertical-align: -2px; }
/* what of a row's dollars no change to the repo prevents, on a line under the row that ends where its dollars do */
.lost .notyours { color: var(--muted); font-size: var(--text-base); grid-column: 2 / 5; grid-row: 2; text-align: right; }
/* as long as the row's share of the window's spend, in Fault Red as the lead's dollars are; the other bars' --bar is 55% Ink, at least 3:1 on Paper in both schemes */
/* in a column of its own between the name and the dollars, so a row is one line; the name, the dollars, the share and the change fall in the columns around it */
.lostbar { align-self: center; display: block; grid-column: 3; grid-row: 1; height: 6px; }
.lostbar i, .meter i { background: var(--bar); border-radius: 2px; display: block; height: 100%; }
.lostbar i, .ranked li[data-rework] .meter i { background: var(--fault); }
/* the key in the heading of the bars by kind of work: a short Fault Red bar, then its words */
.rework-key { background: var(--fault); border-radius: 2px; display: inline-block; height: 8px; margin-right: var(--space-1_5); vertical-align: 0; width: 14px; }
.lost .body { padding: 0 var(--space-2) var(--space-3) 28px; }
.lost .fix { font-size: var(--text-lg); line-height: 1.5; margin: var(--space-0_5) 0 var(--space-2); max-width: 70ch; text-wrap: pretty; }
.lost .fix code { white-space: nowrap; }
/* the commands to copy into allowedCommands, which may run long, wrap where they must */
.measures .fix code.paste { overflow-wrap: anywhere; white-space: normal; }
/* why the other refused calls cannot be added starts a line of its own, so the copy button ends the list it copies rather than sitting mid-sentence */
.lost .fix .denied { display: block; margin-top: var(--space-1); }
/* an item's dollars end where the row's amount does: under a capped name, its 25rem, the bar's 6rem and two 16px gaps past the 28px the body is indented, the amount's 9.5rem on; and where the name is squeezed, 15.5rem and 32px of the share and change columns short of the row's end */
.lost .items { margin: 0; }
.lost .body > .items, .lost .rest { max-width: min(calc(40.5rem + 32px), calc(100% - 15.5rem - 32px)); }
.lost .items li { align-items: center; border-top: 1px solid var(--line); display: flex; flex-wrap: wrap; gap: 0 var(--space-2_5); min-height: 28px; padding: var(--space-0_5) 0; }
.lost .items li > b { font-weight: 500; margin-left: auto; }
.lost .items .said { color: var(--muted); font-size: var(--text-base); min-width: 0; overflow-wrap: anywhere; }
.lost .items code { overflow-wrap: anywhere; }
.lost .items .reason { align-items: baseline; padding: var(--space-1) 0; }
.lost .items .why { flex: 1 1 0; min-width: 0; overflow-wrap: anywhere; }
.lost .items .why .said { margin-left: var(--space-1_5); white-space: nowrap; }
.lost .items .builds { display: flex; flex-basis: 100%; flex-wrap: wrap; gap: 0 18px; margin: 0; padding: 0 0 0 var(--space-3_5); }
.lost .items .builds li { border-top: 0; gap: 0 var(--space-1_5); min-height: 24px; padding: 0; }
.lost .items .builds small { color: var(--muted); }
.lost .rest > summary { align-items: center; border-top: 1px solid var(--line); color: var(--muted); cursor: pointer; display: flex; font-size: var(--text-base); gap: var(--space-2); list-style: none; min-height: 28px; }
.lost .rest > summary::-webkit-details-marker { display: none; }
.lost .rest > summary::before { border: solid currentColor; border-width: 0 1.5px 1.5px 0; content: ""; height: 4px; transform: rotate(-45deg); width: 4px; }
.lost .rest[open] > summary::before { transform: translateY(-2px) rotate(45deg); }
.lost .rest > summary:hover { color: var(--ink); }
.lost .rest > summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
/* by kind of work, then by model under it, so each list has the width for its bars and its notes */
.mspend { display: grid; gap: var(--space-1); grid-template-columns: minmax(0, 1fr); }
.ranked li { align-items: center; display: grid; gap: var(--space-0_5) var(--space-3); grid-template-columns: minmax(7rem, 10rem) minmax(4rem, 1fr) minmax(5rem, auto); min-height: 26px; }
.ranked .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ranked .name code { background: none; padding: 0; }
.meter { display: block; height: 8px; }
.ranked .val { text-align: right; white-space: nowrap; }
.ranked .val b { font-weight: 500; }
@media (min-width: 761px) {
	/* each row one line: the name, the bar in what width is left, the dollars in tabular figures down one edge, then its note in Muted, left-aligned in a column of its own, so a long note neither squeezes the bar nor pushes the dollars about */
	.ranked ul { column-gap: var(--space-3); display: grid; grid-template-columns: minmax(7rem, 10rem) minmax(3rem, 1fr) auto minmax(0, 22rem); }
	.ranked li { grid-column: 1 / -1; grid-template-columns: subgrid; }
	.ranked .val { display: contents; }
	.ranked .val b { font-variant-numeric: tabular-nums; text-align: right; white-space: nowrap; }
	.ranked .val small { color: var(--muted); text-align: left; white-space: normal; }
}
.daily { margin-top: var(--space-3_5); }
/* every day's dollars as a table, in a fold under the chart, so a keyboard and a finger read a day the columns only show */
.days > summary { align-items: center; color: var(--muted); cursor: pointer; display: inline-flex; font-size: var(--text-base); gap: var(--space-2); list-style: none; margin-top: var(--space-1_5); min-height: 28px; }
.days > summary::-webkit-details-marker { display: none; }
.days > summary::before { border: solid currentColor; border-width: 0 1.5px 1.5px 0; content: ""; height: 4px; transform: rotate(-45deg); width: 4px; }
.days[open] > summary::before { transform: translateY(-2px) rotate(45deg); }
.days > summary:hover { color: var(--ink); }
.days > summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.days table { font-size: var(--text-base); width: auto; }
.days tbody tr { height: 26px; }
.days th { color: var(--muted); font-weight: 400; padding: var(--space-0_5) var(--space-8) var(--space-0_5) 0; }
.days td { padding: var(--space-0_5) 0; text-align: right; }
/* the daily chart: its scale on the left (the costliest day and the Daily limit, each at its height), the columns, and a date every so often under them */
.chart { column-gap: var(--space-2); display: grid; grid-template-columns: auto minmax(0, 1fr); margin-top: var(--space-3_5); }
.scale { block-size: 96px; color: var(--muted); display: grid; font-size: var(--text-xs); grid-template-rows: minmax(0, 1fr); justify-items: end; }
.scale span { align-self: end; grid-area: 1 / 1; line-height: 1.2; position: relative; transform: translateY(50%); white-space: nowrap; }
.scale span[data-place="above"] { transform: none; }
.scale span[data-place="below"] { transform: translateY(100%); }
.columns { block-size: 96px; border-bottom: 1px solid var(--bar); position: relative; }
.columns ol { align-items: stretch; display: flex; gap: clamp(1px, 0.25%, var(--space-0_5)); height: 100%; margin: 0; }
.columns li { align-items: flex-end; display: flex; flex: 1; min-width: 0; }
.columns li i { background: var(--bar); border-radius: 2px 2px 0 0; display: block; position: relative; width: 100%; }
.columns li:hover i { background: var(--ink); }
/* a day over the Daily limit: Waiting on you's amber, and the run header's plus mark above it */
.columns li[data-over] i { background: var(--ask); }
.columns li[data-over] i::before { background: var(--ask); clip-path: polygon(35% 0, 65% 0, 65% 35%, 100% 35%, 100% 65%, 65% 65%, 65% 100%, 35% 100%, 35% 65%, 0 65%, 0 35%, 35% 35%); content: ""; height: 7px; left: 50%; position: absolute; top: -10px; transform: translateX(-50%); width: 7px; }
.dlimit { border-top: 1px dashed var(--ask); left: 0; pointer-events: none; position: absolute; right: 0; }
.ticks { block-size: 18px; color: var(--muted); font-size: var(--text-xs); grid-column: 2; position: relative; }
.ticks span { position: absolute; top: 3px; transform: translateX(-50%); white-space: nowrap; }
.ticks span[data-end] { right: 0; transform: none; }
.stages { align-items: center; display: flex; flex-wrap: wrap; gap: var(--space-1_5) var(--space-3_5); margin: var(--space-1_5) 0; }
.stage { align-items: baseline; display: inline-flex; gap: var(--space-1_5); }
.stage b { font-size: var(--text-2xl); font-weight: 600; letter-spacing: -0.01em; line-height: 1.2; }
.stages.off { color: var(--muted); font-size: var(--text-base); }
.stages.off .stage b { color: var(--ink); font-size: var(--text-xl); font-weight: 600; line-height: 1.2; }
/* the chevron leads the stage it points at, 14px from the stage before it as the gap is */
.then { align-self: center; border: solid var(--muted); border-width: 0 1.5px 1.5px 0; flex: none; height: 6px; margin-right: var(--space-2); transform: rotate(-45deg); width: 6px; }
.shape { align-self: center; background: var(--h); flex: none; height: 10px; width: 10px; }
.stage[data-shape="began"] { --h: var(--purple); }
.stage[data-shape="began"] .shape { border-radius: 2px; }
.stage[data-shape="building"] { --h: var(--blue); }
.stage[data-shape="building"] .shape { background: conic-gradient(var(--h) 0 50%, transparent 0); border: 1.5px solid var(--h); border-radius: 50%; }
.stage[data-shape="pull"] { --h: var(--built); }
.stage[data-shape="pull"] .shape { clip-path: polygon(50% 0, 100% 100%, 0 100%); }
.stage[data-shape="merged"] { --h: var(--ink); }
.stage[data-shape="merged"] .shape { border-radius: 50%; }
.stage[data-shape="waiting"] { --h: var(--ask); }
/* turned, the 8px diamond spans 11.3px: its margin keeps its points inside the column */
.stage[data-shape="waiting"] .shape { border-radius: 1px; height: 8px; margin-inline: var(--space-0_5); transform: rotate(45deg); width: 8px; }
.stage[data-shape="failed"] { --h: var(--fault); }
.stage[data-shape="failed"] .shape { background: linear-gradient(45deg, transparent 42%, var(--h) 42% 58%, transparent 58%), linear-gradient(-45deg, transparent 42%, var(--h) 42% 58%, transparent 58%); border: 1.5px solid var(--h); border-radius: 50%; }
.stage[data-shape="stopped"] { --h: var(--gray); }
.stage[data-shape="stopped"] .shape { background: none; border: 1.5px solid var(--h); border-radius: 2px; }
.lostlist .quiet { font-size: var(--text-base); margin: var(--space-2) 0 0; text-wrap: pretty; }
.flow .sessions { margin: var(--space-2_5) 0 0; }
/* beside the lead from 900px, under it below: what to change first, the person's move, so a region in Waiting on you's amber wash and edge with its diamond, as the Your move band is; a line a row, its name linked to the row and its dollars 8px after it (the space and 4px), the dollars kept on the link's last line where it wraps on a phone; each line 24px tall, so the links stand a finger apart; what to change is in the row the link opens */
.measures .first { background: color-mix(in oklab, var(--ask) var(--wash-strong), var(--bg)); border: 1px solid color-mix(in oklab, var(--ask) var(--edge), var(--bg)); border-radius: 8px; margin: 0 0 var(--space-4); padding: var(--space-3_5) 18px var(--space-4); }
.measures .first h3 { align-items: center; color: var(--ink); font-size: var(--text-lg); font-weight: 600; gap: var(--space-2); margin: 0 0 var(--space-1_5); }
.measures .first h3::before { background: var(--ask); border-radius: 1px; content: ""; flex: none; height: 8px; margin-inline: var(--space-0_5); transform: rotate(45deg); width: 8px; }
.measures .first ol { list-style: none; margin: 0; padding: 0; }
.measures .first li { padding-block: 3px; text-wrap: pretty; }
.measures .first li > a { display: inline; font-weight: 500; }
.measures .first li > b { font-weight: 600; margin-left: var(--space-1); white-space: nowrap; }
.measures .first li > b small { color: var(--ink); font-weight: 400; }
/* the Code host could not be read: in Ink over the figures it leaves stale, led by Waiting on you's amber diamond, as a fault the person acts on */
.mwin .fault { align-items: baseline; display: flex; font-size: var(--text-lg); gap: var(--space-2); margin: 0 0 var(--space-3); max-width: 75ch; text-wrap: pretty; }
.mwin .fault::before { background: var(--ask); border-radius: 1px; content: ""; flex: none; height: 8px; margin-inline: var(--space-0_5); transform: rotate(45deg); width: 8px; }
.mwin .fault code { white-space: nowrap; }
/* Lost or reworked's heading, with Open all at its right, a text button whose words follow the rows */
.losthead { align-items: baseline; display: flex; flex-wrap: wrap; gap: var(--space-1) var(--space-4); justify-content: space-between; margin: 28px 0 var(--space-1); }
.measures .losthead h3 { margin: 0; }
.openall { background: none; border: 0; border-radius: 4px; color: var(--muted); cursor: pointer; font: inherit; font-size: var(--text-base); margin-right: calc(-1 * var(--space-2)); min-height: 24px; padding: 0 var(--space-2); }
.openall:hover { color: var(--ink); }
.lost .back { font-size: var(--text-base); margin-top: var(--space-1_5); }
/* a row a Change first link opened: its summary in Focus Blue's wash for a moment, so the eye finds it, then back to Paper */
.lost > summary[data-flash] { animation: flash 1800ms cubic-bezier(0.16, 1, 0.3, 1); }
@keyframes flash { 0%, 25% { background: var(--accent-bg); } }
/* a period picked draws its bars from nothing: a ledger bar grows from its left end, a day's column from the baseline, 560ms on the one curve; a live swap redraws none */
.mwin[data-drawn] :is(.lostbar i, .meter i) { animation: grow-across 560ms cubic-bezier(0.16, 1, 0.3, 1) backwards; transform-origin: left center; }
.mwin[data-drawn] .columns li i { animation: grow-up 560ms cubic-bezier(0.16, 1, 0.3, 1) backwards; transform-origin: center bottom; }
@keyframes grow-across { from { transform: scaleX(0); } }
@keyframes grow-up { from { transform: scaleY(0); } }
.measures .meta b { color: var(--ink); font-weight: 500; }
.measures .firstrun { line-height: 1.5; max-width: 70ch; text-wrap: pretty; }
/* a lower number is not always the Retro's doing, so the change is shown in Ink and Muted alone, with no colour */
.measures .retros { border-top: 1px solid var(--line); margin-top: 36px; }
.measures .retros > h3 { margin-top: var(--space-3); }
.retros > .meta { font-size: var(--text-base); margin: 0 0 var(--space-1); max-width: 70ch; text-wrap: pretty; }
.measures .retros h4 { align-items: baseline; color: var(--ink); display: flex; flex-wrap: wrap; font-size: var(--text-lg); gap: var(--space-0_5) var(--space-2); margin: 18px 0 var(--space-1); }
.retros h4 small { color: var(--muted); font-size: var(--text-base); font-weight: 400; }
.retros table { font-size: var(--text-base); width: auto; }
.retros tbody tr { border-top: 1px solid var(--line); height: auto; }
.retros :is(th, td) { padding: 5px 0 5px var(--space-6); vertical-align: top; }
.retros :is(th, td):first-child { padding-left: 0; }
.retros thead :is(th, td) { padding-bottom: var(--space-1_5); }
.retros thead th { font-weight: 500; text-align: right; }
.retros thead th small, .retros td small { color: var(--muted); display: block; font-weight: 400; }
.retros tbody th { color: var(--muted); font-weight: 400; min-width: 12rem; text-align: left; white-space: normal; }
.retros td { font-variant-numeric: tabular-nums; text-align: right; }
.retros td b { font-weight: 600; }
.retros td.change { text-align: left; }
.retros thead th:last-child { text-align: left; }
.retros .unlinked { color: var(--muted); font-size: var(--text-base); margin: 18px 0 0; max-width: 75ch; }
.retros .unlinked p { margin: 0; text-wrap: pretty; }
.retros .unlinked ul { list-style: none; margin: var(--space-1) 0; padding: 0; }
.retros .unlinked li { align-items: baseline; display: flex; flex-wrap: wrap; gap: var(--space-0_5) var(--space-2); padding-block: var(--space-0_5); }
.retros .unlinked code.paste { overflow-wrap: anywhere; white-space: normal; }
@media (min-width: 761px) {
	/* a Retro's side on one line: the counts it rests on in Muted at the cell's start, its figure at the end, so the figures line up down the column and a row is one line, not two */
	.retros td small { float: left; margin-right: var(--space-3); }
}
/* The Survey tab: a head of what was surveyed and the Session's summary, a scatter of every measured file, a card per candidate and the measures as tables. Its one hue is Focus Blue on a focused or hovered number; a file's dots are one ink, solid where a test names it and hollow where none does, and a candidate's files are Ink discs numbered by its rank, the same disc its card leads with. Its type keeps the Measures' ramp: a 14px body, 13px secondary lines, 16px section heads and card titles, the title 20px */
.survey { font-size: var(--text-lg); line-height: 1.45; max-width: 76rem; }
.survey small, .survey code { font-size: var(--text-base); }
.survey .shead h2 { align-items: baseline; display: flex; flex-wrap: wrap; font-size: var(--text-2xl); font-weight: 600; gap: var(--space-0_5) var(--space-3); letter-spacing: -0.01em; }
.survey .shead h2 small { font-weight: 400; letter-spacing: 0; }
.survey .sfacts { color: var(--muted); display: flex; flex-wrap: wrap; font-size: var(--text-base); gap: var(--space-0_5) var(--space-4); margin: var(--space-1) 0 0; }
.survey .sfacts b { color: var(--ink); font-weight: 500; }
.survey .ssummary { font-size: var(--text-xl); line-height: 1.5; margin: var(--space-4) 0 0; max-width: 70ch; text-wrap: pretty; }
.survey .slede { font-size: var(--text-base); margin: var(--space-1_5) 0 0; max-width: 70ch; text-wrap: pretty; }
.survey .empty { line-height: 1.5; max-width: 70ch; text-wrap: pretty; }
.survey h3 { align-items: baseline; display: flex; flex-wrap: wrap; font-size: var(--text-xl); font-weight: 600; gap: var(--space-0_5) var(--space-2_5); letter-spacing: -0.005em; margin: var(--space-8) 0 var(--space-2); }
.survey h3 small { font-weight: 400; }
/* the newest Survey cannot be read: in Ink, led by Waiting on you's amber diamond, as a fault the person acts on */
.survey .sfault { align-items: baseline; display: flex; gap: var(--space-2); margin: var(--space-3) 0; max-width: 75ch; text-wrap: pretty; }
.survey .sfault::before { background: var(--ask); border-radius: 1px; content: ""; flex: none; height: 8px; margin-inline: var(--space-0_5); transform: rotate(45deg); width: 8px; }
/* a table or the scatter scrolls sideways inside its own box where the window is narrower, so its text never shrinks past reading */
.survey .swide { max-width: 100%; overflow-x: auto; }
/* the scatter: the axes and ticks in the bars' 55% Ink, the medians dashed in Muted, labels 12px Muted */
.survey .plot { margin: 0; }
.survey .plot svg { display: block; height: auto; max-width: 54rem; min-width: 600px; overflow: visible; width: 100%; }
.survey .plot text { fill: var(--muted); font-family: var(--sans); font-size: var(--text-xs); }
.survey .axis line { stroke: var(--bar); stroke-width: 1; }
.survey .medians line { stroke: var(--muted); stroke-dasharray: 4 4; stroke-width: 1; }
.survey .tested circle { fill: var(--bar); }
.survey .untested circle { fill: var(--bg); stroke: var(--bar); stroke-width: 1.5; }
/* a candidate's file: an Ink disc with its rank in Paper, ringed in Paper so two that touch stay apart; hovered or focused, a Focus Blue ring */
.survey .pick circle { fill: var(--ink); stroke: var(--bg); stroke-width: 1.5; }
.survey .pick text { dominant-baseline: central; fill: var(--bg); font-size: var(--text-2xs); font-weight: 600; pointer-events: none; text-anchor: middle; }
.survey .pick a:hover circle { stroke: var(--accent); stroke-width: 2; }
.survey .pick a:focus-visible { outline: none; }
.survey .pick a:focus-visible circle { stroke: var(--accent); stroke-width: 3; }
/* the scatter's key, under it: each mark it draws and its words */
.survey .srank { align-items: center; background: var(--ink); border-radius: 50%; color: var(--bg); display: inline-flex; flex: none; font-size: var(--text-xs); font-style: normal; font-weight: 600; height: 20px; justify-content: center; width: 20px; }
/* a candidate's card: on Paper inside a Hairline, as a card is, led by its rank's disc, its title and its kind as a Muted chip */
.survey .scards { display: grid; gap: var(--space-3); margin: 0; }
.survey .scard { border: 1px solid var(--line); border-radius: 8px; padding: var(--space-3) var(--space-3_5) var(--space-2_5); scroll-margin-top: 16px; }
.survey .scard:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.survey .schead { align-items: center; display: flex; flex-wrap: wrap; gap: var(--space-1) var(--space-2_5); }
.survey .schead h4 { color: var(--ink); font-size: var(--text-xl); font-weight: 600; margin: 0; text-wrap: balance; }
.survey .skind { border: 1px solid var(--line); border-radius: 9999px; color: var(--muted); font-size: var(--text-xs); padding: 1px var(--space-2); }
.survey .swhy { line-height: 1.5; margin: var(--space-2) 0 0; max-width: 70ch; text-wrap: pretty; }
.survey .sadr { color: var(--muted); font-size: var(--text-base); margin: var(--space-1) 0 0; max-width: 70ch; text-wrap: pretty; }
.survey .sadr span { color: var(--ink); font-weight: 500; margin-right: var(--space-1); }
/* Make this the Feature, under the Tickets; the Feature it made, or why the page cannot make it, in its place */
.survey .smake { align-items: center; display: flex; flex-wrap: wrap; gap: var(--space-1_5) var(--space-3); margin: var(--space-2_5) 0 var(--space-0_5); }
.survey .smake p { font-size: var(--text-base); margin: 0; max-width: 70ch; text-wrap: pretty; }
.survey .smake .fresult { max-width: 70ch; }
/* the card's files and the measures: Hairline-ruled rows with tabular figures, as the Retros' tables are */
.survey table { font-size: var(--text-base); margin-top: var(--space-2); width: auto; }
.survey tbody tr { height: auto; }
.survey :is(th, td) { padding: var(--space-1) var(--space-6) var(--space-1) 0; }
.survey :is(th, td):last-child { padding-right: 0; }
.survey thead th { color: var(--muted); font-weight: 500; }
.survey tbody th { font-weight: 400; text-align: left; }
.survey td:first-child { color: var(--ink); }
.survey :is(th, td).n { font-variant-numeric: tabular-nums; text-align: right; }
.survey .stable h4 { color: var(--muted); font-size: var(--text-base); font-weight: 500; margin: var(--space-4) 0 var(--space-1); }
.survey .stable h4 small { font-weight: 400; }
/* a card's Tickets, folded as the daily table is, numbered in the Feature file's order */
.survey .stickets > summary { align-items: center; color: var(--muted); cursor: pointer; display: inline-flex; font-size: var(--text-base); gap: var(--space-2); list-style: none; margin-top: var(--space-1_5); min-height: 28px; }
.survey .stickets > summary::-webkit-details-marker { display: none; }
.survey .stickets > summary::before { border: solid currentColor; border-width: 0 1.5px 1.5px 0; content: ""; height: 4px; transform: rotate(-45deg); width: 4px; }
.survey .stickets[open] > summary::before { transform: translateY(-2px) rotate(45deg); }
.survey .stickets > summary:hover { color: var(--ink); }
.survey .stickets > summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.survey .stickets ol { list-style: decimal; margin: var(--space-0_5) 0 var(--space-1); padding-left: 22px; }
.survey .stickets li { padding-block: var(--space-0_5); text-wrap: pretty; }
.entry > .who { align-items: baseline; column-gap: var(--space-2); display: flex; flex-wrap: wrap; }
.entry > .who > b { flex-basis: 100%; }
.entry > .who a.book-link { margin-left: 0; }
a.ext { color: inherit; text-decoration: none; }
a.ext:hover { text-decoration: underline; }
/* an action is a link out, or a button that opens the drawer (Open the Feature): one look for both */
a.act, button.act { align-items: center; background: var(--bg); border: 1px solid var(--line-strong); border-radius: 6px; box-shadow: var(--shadow-card); color: var(--ink); cursor: pointer; display: inline-flex; font-family: inherit; font-size: var(--text-sm); font-weight: 500; gap: var(--space-1_5); min-height: 24px; height: 28px; padding: 0 var(--space-2_5); text-decoration: none; transition: background-color 120ms ease-out; white-space: nowrap; }
a.act:hover, button.act:hover { background: var(--surface-2); text-decoration: none; }
/* Give the Go, the one action that starts work, is the page's one filled button, in the accent */
a.act[aria-label^="Give the Go"] { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
a.act[aria-label^="Give the Go"]:hover { background: color-mix(in oklab, var(--accent) 88%, var(--ink)); }
a.act.ext[aria-label^="Give the Go"]::after { color: inherit; }
a.act.ext::after, .side a.away::after { background: currentColor; color: var(--muted); content: ""; height: 12px; mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='black' stroke-width='1.6'%3E%3Cpath d='M6 3H3v10h10v-3M9 2h5v5M14 2 7 9'/%3E%3C/svg%3E") center / contain no-repeat; width: 12px; }
.clock a.act { margin-left: auto; }
button.why { align-items: center; flex-wrap: wrap; background: none; border: 0; color: inherit; cursor: pointer; display: inline-flex; font: inherit; padding: var(--space-0_5) 0; text-align: left; }
button.why span { color: var(--muted); flex-basis: 100%; font-weight: 400; padding: var(--space-0_5) 0 0 var(--space-5); text-decoration: underline dotted; text-underline-offset: 2px; white-space: nowrap; }
button.why[aria-expanded="true"] span { color: var(--ink); }
.entry > .help { background: var(--ask-bg); border-radius: 6px; font-size: var(--text-sm); grid-column: 1 / -1; margin: 0; padding: var(--space-2) var(--space-3); }
.help p { margin: var(--space-1) 0; }
.help p:last-child { color: var(--muted); }
.help ol { list-style: decimal; margin: var(--space-1_5) 0; padding-left: 1.3rem; }
.help li { padding: var(--space-0_5) 0; }
code { background: var(--surface-3); border-radius: 4px; font: var(--text-xs) var(--mono); padding: 1px var(--space-1); }
.hint { color: var(--muted); display: block; font-size: var(--text-xs); margin-top: var(--space-0_5); }
.hint.fail { color: var(--fault); }
.hint.fail::before { background: linear-gradient(45deg, transparent 42%, currentColor 42% 58%, transparent 58%), linear-gradient(-45deg, transparent 42%, currentColor 42% 58%, transparent 58%); border: 1.5px solid currentColor; border-radius: 50%; content: ''; display: inline-block; height: 9px; margin-right: var(--space-1_5); vertical-align: -1px; width: 9px; }
button.copy { background: var(--bg); border: 1px solid var(--line-strong); border-radius: 6px; color: var(--ink); cursor: pointer; font: inherit; font-size: var(--text-xs); margin-left: var(--space-1); min-height: 24px; padding: 1px var(--space-2); }
button.copy:hover { background: var(--surface-2); }
button.open { background: none; border: 0; color: inherit; cursor: pointer; font: inherit; min-height: 24px; padding: 0; text-align: left; }
button.open:hover { text-decoration: underline; text-underline-offset: 2px; }
:is(.who, .col-title, .waits) button.open { font-weight: 500; text-decoration: underline 1px transparent; text-underline-offset: 3px; }
:is(.who, .col-title, .waits) button.open:hover { text-decoration-color: currentColor; }
a.open { align-items: center; display: inline-flex; min-height: 24px; }
a.book-link { color: var(--muted); font-size: var(--text-xs); font-weight: 400; margin-left: var(--space-2); text-decoration-color: color-mix(in oklab, var(--muted) 30%, var(--bg)); }
a.book-link:hover { color: var(--ink); text-decoration-color: currentColor; }
#feature { background: var(--bg); border: 1px solid var(--line); border-radius: 12px; box-shadow: var(--shadow-pop); color: var(--ink); height: calc(100% - 16px); inset: 8px 8px 8px auto; margin: 0; max-height: none; max-width: calc(100% - 16px); overflow-y: auto; overscroll-behavior: contain; padding: 0; width: 640px; }
#feature::backdrop { background: var(--scrim); }
.fp { min-height: 100%; padding: var(--space-3_5) var(--space-6) var(--space-8); }
.fp-bar { align-items: center; display: flex; gap: var(--space-2); justify-content: space-between; }
button.close { background: var(--bg); border: 1px solid var(--line-strong); border-radius: 6px; color: var(--ink); cursor: pointer; font: inherit; font-size: var(--text-sm); min-height: 24px; height: 28px; padding: 0 var(--space-2_5); }
button.close:hover { background: var(--surface-2); }
#feature h2 { font-size: var(--text-xl); font-weight: 600; margin: var(--space-2) 0 var(--space-1); overflow-wrap: anywhere; }
#feature h2 b { color: var(--muted); font-size: var(--text-base); font-weight: 400; margin-right: var(--space-1_5); }
#feature .sub { margin: 0 0 var(--space-1_5); }
#feature-body > h2 { display: none; }
.move { background: var(--surface-2); border: 1px solid var(--line); border-radius: 8px; margin-top: var(--space-3); padding: var(--space-2_5) var(--space-3_5); }
.move p { margin: var(--space-1) 0; }
/* the drawer's actions sit side by side: a gap between them, so they never touch */
.move .act + .act { margin-left: var(--space-2); }
.move .mover { font-size: var(--text-md); font-weight: 600; margin: 0 0 var(--space-0_5); }
.move .mover.done { color: var(--muted); }
.track { display: flex; flex-wrap: wrap; gap: var(--space-1_5) var(--space-4); margin: var(--space-1) 0 0; }
.track li { align-items: center; color: var(--muted); display: inline-flex; gap: var(--space-1_5); }
.track li.here { color: var(--ink); font-weight: 600; }
.tm { display: inline-block; flex: none; height: 12px; position: relative; width: 12px; }
.track .passed .tm { background: var(--built); border-radius: 50%; }
.track .passed .tm::after { border: solid var(--on-fill); border-width: 0 1.5px 1.5px 0; content: ""; height: 6px; left: 4px; position: absolute; top: 1.5px; transform: rotate(45deg); width: 3px; }
.track .here .tm { background: var(--accent); border-radius: 2px; transform: rotate(45deg) scale(0.85); }
.track .ahead .tm { border: 1.5px dashed var(--muted); border-radius: 50%; }
#feature section { border-top: 1px solid var(--line); margin-top: var(--space-4); padding-top: var(--space-2_5); }
#feature h3 { color: var(--muted); font-size: var(--text-xs); font-weight: 500; margin: 0 0 var(--space-1_5); }
#feature .fault { color: var(--fault); }
.md { overflow-wrap: anywhere; }
.md p { margin: var(--space-1_5) 0; }
#feature .md :is(h3, h4, h5, h6) { color: var(--ink); font-size: var(--text-md); font-weight: 600; margin: var(--space-3_5) 0 var(--space-1); }
.md ul { list-style: disc; padding-left: 1.4em; }
.md ol { list-style: decimal; padding-left: 1.6em; }
.md li { padding: 1px 0; }
.md li.task { list-style: none; margin-left: -1.2em; }
.md input[type="checkbox"] { accent-color: var(--accent); margin: 0 var(--space-1_5) 0 0; vertical-align: middle; }
.md blockquote { border-left: 2px solid var(--line); color: var(--muted); margin: var(--space-2) 0; padding-left: var(--space-3); }
.md hr { border: 0; border-top: 1px solid var(--line); margin: var(--space-3) 0; }
#feature .steps { margin: var(--space-1) 0 0; }
#feature .steps li p { margin: var(--space-0_5) 0; }
#feature .steps li.closed { color: var(--muted); }
#feature .steps > li > .egg { top: 7px; }
.tk b { color: var(--muted); font-size: var(--text-sm); font-weight: 400; margin-right: var(--space-1_5); }
.blockers { color: var(--muted); }
#feature .contract { font-size: var(--text-xs); margin: var(--space-1_5) 0; }
#feature .contract.ok, #feature .verdict.ok { color: var(--built); }
#feature .contract.bad, #feature .verdict.bad { color: var(--fault); }
#feature .verdict { font-size: var(--text-xs); }
#feature ul.faults { color: var(--fault); font-size: var(--text-sm); list-style: disc; margin: var(--space-0_5) 0 var(--space-1); padding-left: 1.4em; }
.criteria summary { color: var(--muted); cursor: pointer; font-size: var(--text-xs); min-height: 24px; padding: var(--space-0_5) 0; }
.criteria summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.cost summary { color: var(--muted); cursor: pointer; font-size: var(--text-xs); min-height: 24px; padding: var(--space-0_5) 0; }
.cost summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
td.cost summary { color: inherit; display: inline-flex; font-size: var(--text-base); list-style: none; padding: 0; text-decoration: underline dotted var(--muted); text-underline-offset: 3px; }
td.cost summary::-webkit-details-marker { display: none; }
td.cost .split { text-align: left; white-space: normal; width: 22rem; }
.entry > .cost { grid-column: 1 / -1; }
.split { font-size: var(--text-xs); font-variant-numeric: tabular-nums; max-width: 40rem; padding: var(--space-0_5) 0; }
.split-head { color: var(--muted); font-size: var(--text-xs); font-weight: 500; margin: var(--space-2) 0 var(--space-0_5); }
.split dl { margin: 0; }
.split dl div { border-top: 1px solid var(--line); display: grid; gap: var(--space-0_5) var(--space-3); grid-template-columns: minmax(0, 10rem) minmax(0, 1fr); padding: 3px 0; }
.split dt { overflow-wrap: anywhere; }
.split dd { margin: 0; overflow-wrap: anywhere; }
.split .empty { margin: var(--space-1) 0; }
.stepsbar { display: flex; gap: var(--space-0_5); list-style: none; margin: var(--space-1_5) 0 0; padding: 0; }
/* a build in flight names its stages under their segments: one row of words that wraps, the stage it is in in Blue Ink and said to be now */
.stepsbar.named { flex-wrap: wrap; gap: var(--space-2) var(--space-2_5); margin-top: var(--space-2_5); }
.stepsbar.named li { display: flex; flex: none; flex-direction: column; gap: var(--space-1); min-width: 0; }
.stepsbar.named .seg { width: 100%; }
.segname { color: var(--muted); font-size: var(--text-2xs); line-height: 1.2; white-space: nowrap; }
.stepsbar.named li.running .segname { color: var(--blue-ink); font-weight: 500; }
.segnow { margin-left: var(--space-1); }
/* the Feature's Workflow under its Steps bar: its name and its Steps at each point, each led by the Logbook's mark of how it stands, the running one in Blue Ink */
.wfsteps { color: var(--muted); column-gap: var(--space-2_5); display: grid; font-size: var(--text-xs); grid-template-columns: max-content minmax(0, 1fr); margin: var(--space-2) 0 0; row-gap: var(--space-1); }
.wfsteps dt { color: var(--muted); }
.wfsteps dd { color: var(--ink); margin: 0; min-width: 0; overflow-wrap: normal; }
.wfsteps ul { display: flex; flex-wrap: wrap; gap: var(--space-0_5) var(--space-3); list-style: none; margin: 0; padding: 0; }
.wfsteps li { align-items: center; display: inline-flex; flex-wrap: wrap; gap: 0 5px; min-width: 0; }
.wfsteps .wfname { align-items: center; display: inline-flex; gap: 5px; white-space: nowrap; }
.wfsteps li .wf-mark { height: 12px; width: 12px; }
.wfsteps li small { color: var(--muted); font-size: var(--text-2xs); }
.wfsteps li.wf-live { color: var(--blue-ink); font-weight: 500; }
.wfsteps li.wf-live .segnow { margin-left: 0; }
/* on a narrow card, as in a Board column, each point's words stand over its Steps */
.entry .eggcell { container-type: inline-size; }
@container (max-width: 260px) { .wfsteps { grid-template-columns: minmax(0, 1fr); } .wfsteps dd + dt { margin-top: var(--space-1); } }
.seg { border-radius: 2px; display: inline-block; flex: none; height: 8px; width: 18px; }
.seg.passed { background: var(--built); }
.seg.retried { background: repeating-linear-gradient(135deg, var(--built) 0 2px, transparent 2px 4px); border: 1px solid var(--built); }
.seg.failed { background: linear-gradient(90deg, var(--fault) 0 40%, transparent 40% 60%, var(--fault) 60%); }
.seg.running { background: linear-gradient(var(--blue), var(--blue)) 0 0 / 50% 100% no-repeat; border: 1px solid var(--blue); }
.seg.stopped { background: linear-gradient(var(--ask), var(--ask)) center / 4px 100% no-repeat; border: 2px solid var(--ask); }
.seg.notReached { border: 1px dashed var(--pending); }
.seg.notNeeded { background: linear-gradient(var(--pending), var(--pending)) center / 100% 2px no-repeat; }
.part { border-top: 1px solid var(--line); color: var(--muted); font-size: var(--text-xs); font-weight: 500; margin: var(--space-5) 0 var(--space-1); padding-top: var(--space-2_5); }
header span.state[role="status"] { color: var(--blue-ink); font-weight: 600; margin-left: var(--space-1_5); }
/* beside running: how long it has run and when it last wrote, in figures that do not jump as they tick; Stuck, once it is, in the Fleet's hourglass and Ink */
header .alive time { font-variant-numeric: tabular-nums; }
header span.stuck { align-items: center; color: var(--ink); display: inline-flex; font-weight: 500; }
header span.stuck:empty { display: none; }
.run { border: 1px solid var(--line); border-radius: 6px; margin: var(--space-3) 0; padding: var(--space-2_5) var(--space-3_5); }
.run dl { display: grid; gap: var(--space-1_5) var(--space-5); grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr)); margin: 0; }
.run dt { color: var(--muted); font-size: var(--text-xs); font-weight: 500; }
.run dd { margin: 0; overflow-wrap: anywhere; }
.run .more { margin: var(--space-2) 0 0; padding: 0; }
/* the head's links on read as links, the Code host's as plainly as the Logbook's */
.run .more a.ext { text-decoration: underline; text-decoration-color: color-mix(in oklab, currentColor 40%, transparent); text-underline-offset: 3px; }
.run .more a.ext:hover { text-decoration-color: currentColor; }
/* the command that opens a copy in Claude Code: its label and copy button on one line, the command under them as a block that wraps anywhere, so a long worktree path never runs off the panel */
.resume { align-items: center; color: var(--muted); display: grid; font-size: var(--text-xs); gap: var(--space-1) var(--space-2); grid-template-columns: auto auto 1fr; margin: var(--space-2) 0 var(--space-1); max-width: 64rem; }
.resume button.copy { margin-left: 0; }
.resume code { color: var(--ink); display: block; grid-column: 1 / -1; line-height: 1.6; overflow-wrap: anywhere; padding: var(--space-1_5) var(--space-2_5); white-space: pre-wrap; }
/* the Session page's head (and each side of a compare): the ledger's facts and where it sits, each a line of name and value pairs, no box; a Hairline under the last one */
:is(#panels, #session-head, .cmp-side) > .run { align-items: baseline; border: 0; border-radius: 0; display: flex; flex-wrap: wrap; gap: var(--space-0_5) var(--space-4); margin: 0; padding: var(--space-1) 0; }
:is(#panels, #session-head, .cmp-side) > .run dl { display: flex; flex-wrap: wrap; gap: var(--space-0_5) var(--space-4); }
:is(#panels, #session-head, .cmp-side) > .run dl > div { align-items: baseline; display: flex; gap: var(--space-1_5); min-width: 0; }
:is(#panels, #session-head, .cmp-side) > .run dt { flex: none; }
:is(#panels, #session-head, .cmp-side) > .run dl > div.refused { flex-basis: 100%; }
:is(#panels, #session-head, .cmp-side) > .run .more { display: flex; flex-wrap: wrap; gap: 0 var(--space-4); margin: 0; }
:is(#panels, #session-head, .cmp-side) > .run .more a.open { gap: var(--space-1); }
:is(#panels, #session-head, .cmp-side) > .run + .empty { margin: 0; padding: var(--space-0_5) 0 var(--space-1); }
.book .run dl { color: var(--muted); display: flex; flex-wrap: wrap; font-size: var(--text-sm); gap: var(--space-0_5) 0; margin: var(--space-0_5) 0 0; }
.book .run dl > div + div::before { content: "·"; padding: 0 var(--space-1_5); }
.book .run dl > div:first-child + div::before { content: none; }
.book .run dl > div { display: flex; }
.book .run dt, .book .run dl > div:first-child { clip: rect(0 0 0 0); clip-path: inset(50%); height: 1px; overflow: hidden; position: absolute; white-space: nowrap; width: 1px; }
.log { margin: var(--space-1) 0 0; }
.log li { overflow-wrap: anywhere; }
.log > li { padding: var(--space-2_5) 0; }
.log > li + li { border-top: 1px solid var(--line); }
.log > li.say, .tx-passage { --mk: var(--gray); --mk-bg: var(--bg); padding-inline-start: 22px; position: relative; }
.log > li.say.changed, .tx-passage.changed { --mk: var(--muted); }
.log.live > li.say:last-child, .live .tx-part:last-child .tx-passage:last-child { --mk: var(--blue); }
.log > li.say.failed, .tx-passage.failed { --mk: var(--fault); }
.log > li.say::before, .tx-passage::before { background: var(--mk); border-radius: 50%; box-sizing: border-box; content: ""; height: 6px; inset-inline-start: 7px; position: absolute; top: var(--mk-top, 20px); translate: -50% -50%; width: 6px; }
[dir="rtl"] .log > li.say::before, [dir="rtl"] .tx-passage::before { translate: 50% -50%; }
/* a Passage that changed a file is a Muted square, a shape of its own: green is for done alone */
.log > li.say.changed::before, .tx-passage.changed::before { border-radius: 1.5px; height: 7px; width: 7px; }
.log.live > li.say:last-child:not(.failed)::before, .live .tx-part:last-child .tx-passage:last-child:not(.failed)::before { background: conic-gradient(var(--mk) 0 50%, transparent 0); border: 1.5px solid var(--mk); box-shadow: inset 0 0 0 1.5px var(--mk-bg); height: 11px; width: 11px; }
.log > li.say.failed::before, .tx-passage.failed::before { background: linear-gradient(45deg, transparent calc(50% - 0.75px), var(--mk) 0 calc(50% + 0.75px), transparent 0) center / 5px 5px no-repeat, linear-gradient(-45deg, transparent calc(50% - 0.75px), var(--mk) 0 calc(50% + 0.75px), transparent 0) center / 5px 5px no-repeat; border: 1.5px solid var(--mk); height: 11px; width: 11px; }
/* in a forced palette the marks keep their shapes in the system's text colour; the fold's words still say which failed or changed a file */
@media (forced-colors: active) {
	.log > li.say, .tx-passage, .log > li.say.changed, .tx-passage.changed, .log.live > li.say:last-child, .live .tx-part:last-child .tx-passage:last-child, .log > li.say.failed, .tx-passage.failed { --mk: CanvasText; --mk-bg: Canvas; }
	.log > li.say::before, .tx-passage::before { forced-color-adjust: none; }
}
.log .say > p { line-height: 1.5; margin: 0; max-width: 72ch; text-wrap: pretty; }
/* words in a right-to-left language read in their own direction but keep to the page's side, by their mark */
.log [dir="auto"] { text-align: -webkit-match-parent; text-align: match-parent; }
.log .calls { margin-top: var(--space-0_5); }
.log .say.cont > .calls { margin-top: 0; }
.log summary { align-items: center; color: var(--muted); column-gap: var(--space-1_5); cursor: pointer; display: inline-flex; flex-wrap: wrap; font-size: var(--text-xs); list-style: none; min-height: 24px; }
.log summary::-webkit-details-marker { display: none; }
.log summary::before { border: solid currentColor; border-width: 0 1.5px 1.5px 0; content: ""; flex: none; height: 5px; transform: rotate(-45deg); width: 5px; }
.log details[open] > summary::before { transform: translateY(-2px) rotate(45deg); }
.log summary:hover { color: var(--ink); }
.log summary small { font-size: inherit; }
.log summary small::before, .log summary em::before, .log .out > span small::before { color: var(--muted); content: "·"; content: "·" / ""; margin-inline-end: var(--space-1_5); }
.log summary em { color: var(--fault); font-style: normal; font-weight: 500; }
.run dl > div.refused { grid-column: 1 / -1; }
/* a Session's end leads its Outcome as a 10px mark in the end's hue, the word beside it: done Built's green disc, failed Fault Red's ring with a cross, questions and gave up the person's amber diamond, stopped and paused a Muted ring */
.run dd[data-end]::before { border-radius: 50%; content: ""; display: inline-block; flex: none; height: 10px; margin-inline-end: var(--space-1_5); vertical-align: -1px; width: 10px; }
.run dd[data-end="done"]::before { background: var(--built); }
.run dd[data-end="failed"]::before { background: linear-gradient(45deg, transparent 42%, var(--fault) 42% 58%, transparent 58%), linear-gradient(-45deg, transparent 42%, var(--fault) 42% 58%, transparent 58%); box-shadow: inset 0 0 0 1.5px var(--fault); }
.run dd:is([data-end="questions"], [data-end="gaveUp"])::before { background: var(--ask); border-radius: 1px; height: 8px; margin-inline: 1px 7px; transform: rotate(45deg); width: 8px; }
.run dd:is([data-end="stopped"], [data-end="paused"])::before { box-shadow: inset 0 0 0 1.5px var(--muted); }
/* the head's lead when the check or the Quick command ran red on the Session's work: Failed's ring with a cross and the words in Fault Red, linking down to the result */
.verdict { margin: 0; padding: var(--space-0_5) 0; }
.verdict a { align-items: center; color: var(--fault); display: inline-flex; font-weight: 500; gap: var(--space-1_5); min-height: 24px; text-decoration: none; }
.verdict a:hover { text-decoration: underline; text-underline-offset: 3px; }
.verdict a:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.verdict a::before { background: linear-gradient(45deg, transparent 42%, var(--fault) 42% 58%, transparent 58%), linear-gradient(-45deg, transparent 42%, var(--fault) 42% 58%, transparent 58%); border-radius: 50%; box-shadow: inset 0 0 0 1.5px var(--fault); content: ""; flex: none; height: 10px; width: 10px; }
.verdict small { color: var(--muted); font-size: var(--text-xs); font-weight: 400; }
/* in a forced palette the end marks and the lead's ring keep their shapes in the system's text colour, rather than leaving a blank before the words */
@media (forced-colors: active) {
	.run dd[data-end]::before, .verdict a::before { --ask: CanvasText; --built: CanvasText; --fault: CanvasText; --muted: CanvasText; forced-color-adjust: none; }
}
/* Refused is the timeline's refused tag, the amber wash of a move the person makes (allowing a command), so the head and the timeline name it alike */
.run .refused dt { background: var(--ask-bg); border-radius: 9999px; color: var(--ink); font-size: var(--text-2xs); padding: 0 var(--space-2); }
.run .refused dd > code { display: block; margin: 0 0 var(--space-0_5); max-width: 100%; overflow-wrap: anywhere; width: fit-content; }
.run .refused dt { align-self: start; line-height: 20px; }
.book .run dl > div.refused { flex-basis: 100%; }
.book .run dl > div.refused::before { content: none; }
.book .run dl > div.refused dt { clip: auto; clip-path: none; height: auto; margin-inline-end: var(--space-1_5); overflow: visible; position: static; white-space: normal; width: auto; }
.log summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.log .calls > ol { margin: var(--space-0_5) 0 var(--space-1); padding-inline-start: 13px; }
.log .call { color: var(--muted); font: var(--text-xs)/1.6 var(--mono); padding: var(--space-0_5) 0; }
.log .call b { color: var(--ink); font-weight: 600; }
.log .call .tag { background: var(--ask-bg); border-radius: 9999px; color: var(--ink); font: 500 var(--text-2xs) var(--sans); margin-inline-start: var(--space-1_5); padding: 0 var(--space-2); }
.log .call > .helper { background: color-mix(in oklab, var(--muted) var(--tint), var(--bg)); border-radius: 6px; list-style: none; margin: var(--space-1) 0 var(--space-0_5); padding: var(--space-1) var(--space-2); }
.log .helper .said p { color: var(--ink); font: var(--text-xs)/1.5 var(--sans); margin: var(--space-0_5) 0; }
.tx-helper { background: color-mix(in oklab, var(--muted) var(--tint), var(--bg)); border-radius: 6px; list-style: none; margin: 0 0 var(--space-3); padding: var(--space-1_5) var(--space-2_5); }
.tx-helper li { padding: var(--space-0_5) 0; }
.tx-helper .said p { margin: var(--space-0_5) 0; }
.tx-helper .call { color: var(--muted); font: var(--text-xs)/1.6 var(--mono); }
.tx-helper .out.failed summary { color: var(--fault); }
.log .out { padding-inline-start: 13px; }
.log .out > span { align-items: center; display: inline-flex; font-size: var(--text-2xs); gap: var(--space-1_5); min-height: 20px; }
.log .out > span small { color: var(--muted); font-size: inherit; }
.log .out.failed > span { color: var(--fault); }
.log .out summary { font-size: var(--text-2xs); min-height: 20px; }
.log pre { margin: var(--space-0_5) 0 var(--space-1_5); max-height: 24rem; }
.log .out.failed summary { color: var(--fault); }
.log .out.failed pre { background: color-mix(in oklab, var(--fault) var(--tint), var(--bg)); border-color: color-mix(in oklab, var(--fault) var(--edge), var(--bg)); color: var(--ink); }
.tx-view { display: grid; gap: var(--space-4); }
.tx-timeline { min-width: 0; }
.tx-keys { margin: 0 0 var(--space-1); }
.tx-part h3 { font-size: var(--text-base); font-weight: 600; margin: var(--space-3) 0 var(--space-1); }
.tx-part h3 small { font-weight: 400; }
.tx-list { margin: 0; }
.tx-passage { --mk-top: 18px; overflow-wrap: anywhere; padding-block: var(--space-1_5); }
.tx-passage + .tx-passage { border-top: 1px solid var(--line); }
.tx-words { margin: 0; }
.tx-list .tx-words a { color: var(--ink); line-height: 1.5; }
.tx-said { flex: 1; min-width: 0; -webkit-box-orient: vertical; -webkit-line-clamp: 3; display: -webkit-box; max-width: 72ch; overflow: hidden; text-align: match-parent; text-wrap: pretty; }
.tx-calls { margin: 0; }
.tx-list a { align-items: baseline; border-radius: 6px; display: flex; gap: var(--space-2); min-height: 24px; padding: var(--space-0_5) var(--space-2); text-decoration: none; }
.tx-fold summary { align-items: baseline; border-radius: 6px; cursor: pointer; display: flex; gap: var(--space-2); list-style: none; min-height: 24px; padding: var(--space-0_5) var(--space-2); }
.tx-fold summary::-webkit-details-marker { display: none; }
.tx-fold summary::after { border: solid var(--muted); border-width: 0 1.5px 1.5px 0; content: ""; flex: none; height: 5px; transform: translateY(-2px) rotate(-45deg); width: 5px; }
.tx-fold details[open] > summary::after { transform: translateY(-3px) rotate(45deg); }
.tx-fold summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.tx-fold summary .tx-target { color: var(--muted); }
.tx-fold-list { margin: 0 0 0 var(--space-3); }
.tx-bar { font-size: var(--text-sm); margin: 0 0 var(--space-1); }
.tx-jumps { display: flex; flex-wrap: wrap; gap: 0 var(--space-4); margin: 0; }
.tx-jumps a, .tx-jumps .tx-none { align-items: center; display: inline-flex; gap: var(--space-1_5); min-height: 24px; }
.tx-jumps small, .tx-none, .tx-loop-calls { color: var(--muted); }
.tx-loops { margin: var(--space-0_5) 0 var(--space-1_5); }
.tx-loops-fold summary { align-items: baseline; cursor: pointer; display: inline-flex; gap: var(--space-1_5); list-style: none; min-height: 24px; }
.tx-loops-fold summary::-webkit-details-marker { display: none; }
.tx-loops-fold summary::after { border: solid var(--muted); border-width: 0 1.5px 1.5px 0; content: ""; height: 5px; transform: translateY(-2px) rotate(-45deg); width: 5px; }
.tx-loops-fold[open] > summary::after { transform: translateY(-3px) rotate(45deg); }
.tx-loops-fold summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.tx-loops li { padding: var(--space-0_5) 0; }
.tx-loop-text { font: var(--text-xs)/1.5 var(--mono); overflow-wrap: anywhere; }
.tx-loop { border: 1px dashed var(--muted); border-radius: 4px; color: var(--ink); flex: none; font-size: var(--text-2xs); font-weight: 500; padding: 0 var(--space-1); white-space: nowrap; }
.tx-in-loops { font-size: var(--text-xs); margin: var(--space-1_5) 0 0; }
.tx-in-loops li { padding: 1px 0; }
.tx-list a:hover, .tx-fold summary:hover { background: var(--surface-2); }
.tx-list a[aria-current="true"] { background: var(--surface-3); }
.tx-n, .tx-kind, .tx-came, .tx-spent { color: var(--muted); flex: none; font-size: var(--text-xs); }
.tx-n { min-width: 3ch; text-align: right; }
.tx-kind { max-width: 40%; min-width: 4.5rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* a Tool call with no target (an MCP tool's call) gives its long name the line; the pane's heading says it whole */
.tx-kind:has(+ .tx-target:empty) { flex: 0 1 auto; max-width: none; }
.tx-target:empty { flex: 1 0 0; }
.tx-target { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tx-call .tx-target, .tx-fold .tx-target { font: var(--text-xs)/1.5 var(--mono); }
.tx-dir { color: var(--muted); }
.tx-came.failed { color: var(--ink); font-weight: 500; }
.tx-refused { background: var(--ask-bg); border-radius: 9999px; color: var(--ink); flex: none; font: 500 var(--text-2xs) var(--sans); padding: 0 var(--space-2); }
.tx-fail { border: 1.5px solid var(--fault); border-radius: 50%; display: inline-block; height: 10px; margin-right: var(--space-1); position: relative; vertical-align: -1px; width: 10px; }
.tx-fail::before, .tx-fail::after { background: var(--fault); content: ""; height: 1.5px; left: 1px; position: absolute; top: 2.75px; width: 5px; }
.tx-fail::before { transform: rotate(45deg); }
.tx-fail::after { transform: rotate(-45deg); }
.tx-follow { align-items: center; background: var(--bg); border-top: 1px solid var(--line); bottom: 0; display: flex; gap: var(--space-2); margin: var(--space-3) 0 0; padding: var(--space-1_5) 0; position: sticky; z-index: 1; }
.tx-follow[hidden] { display: none; }
.tx-follow button { background: none; border: 1px solid var(--line); border-radius: 6px; color: var(--ink); cursor: pointer; font: inherit; font-size: var(--text-xs); min-height: 24px; padding: 1px var(--space-2_5); }
.tx-follow button:hover { background: var(--surface-2); }
.tx-follow button:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
#follow-said { color: var(--muted); font-size: var(--text-xs); }
.tx-pane { border-top: 1px solid var(--line); min-width: 0; padding: var(--space-2) 0 0; }
.tx-pane:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.tx-compare { margin: var(--space-2) 0 0; }
.tx-compare summary { cursor: pointer; font-size: var(--text-sm); min-height: 24px; padding: var(--space-0_5) 0; }
.tx-compare summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.tx-compare ul { list-style: none; margin: var(--space-1) 0 0; padding: 0; }
.tx-compare li { padding: var(--space-0_5) 0; }
.cmp { display: grid; gap: var(--space-4); }
.cmp-side { min-width: 0; }
/* each side's timeline is flat rows on the page, scrolling with it: no box, and no scroller of its own to catch a thumb on a phone */
.cmp-tl { border-top: 1px solid var(--line); margin-top: var(--space-2); padding-top: var(--space-1); }
.cmp-both { margin: var(--space-1) 0 var(--space-3); }
.tx-detail h2 { font-size: var(--text-lg); font-weight: 600; }
.tx-detail h2 small { font-weight: 400; }
.tx-detail h3 { color: var(--muted); font-size: var(--text-xs); font-weight: 500; margin: var(--space-3) 0 0; }
.tx-facts { color: var(--muted); font-size: var(--text-xs); margin: var(--space-0_5) 0 0; }
.tx-copy { margin: var(--space-1_5) 0 0; }
.tx-copy button.copy { margin-left: 0; }
.tx-copied { color: var(--muted); font-size: var(--text-xs); }
.tx-prose { margin: var(--space-2) 0 0; max-width: 75ch; overflow-wrap: anywhere; white-space: pre-wrap; }
.tx-prose.md { white-space: normal; }
.tx-detail .md :is(h3, h4, h5, h6) { color: var(--ink); font-size: var(--text-md); font-weight: 600; margin: var(--space-3_5) 0 var(--space-1); }
.tx-detail .md pre { color: var(--ink); }
.tx-detail .md pre code { background: none; padding: 0; }
.tx-detail pre { max-height: none; overflow-wrap: anywhere; }
.tx-detail pre:is(.tx-term, .tx-code) { color: var(--ink); }
.tx-err { background: color-mix(in oklab, var(--fault) 16%, transparent); border-radius: 2px; }
.tx-jump { font-size: var(--text-xs); margin: var(--space-1) 0 0; }
.tx-jump a { align-items: center; display: inline-flex; min-height: 24px; }
.tx-jump small { color: var(--muted); margin-left: var(--space-1_5); }
.tx-jump a:focus-visible, .tx-pane [id$="-end"]:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.tk-keyword { color: var(--code-keyword); font-weight: 600; }
.tk-string { color: var(--code-string); }
.tk-number { color: var(--code-number); font-weight: 500; }
.tk-comment { color: var(--code-comment); font-style: italic; }
.tx-detail pre.tx-diff { color: var(--ink); padding: var(--space-2) 0; }
.tx-diff > span { display: block; padding: 0 var(--space-2_5); white-space: pre-wrap; }
.tx-diff .tx-add { background: var(--accent-bg); }
.tx-diff .tx-remove { background: color-mix(in oklab, var(--fault) 16%, transparent); }
.tx-thinking summary { color: var(--muted); cursor: pointer; font-size: var(--text-xs); margin-top: var(--space-2); min-height: 24px; padding: var(--space-0_5) 0; }
.tx-thinking summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.tx-thinking .tx-prose { color: var(--muted); }
.tx-context h3, .tx-results-list h3 { color: var(--muted); font-size: var(--text-xs); font-weight: 500; margin: var(--space-3) 0 0; }
.tx-prompt summary { cursor: pointer; font-size: var(--text-sm); min-height: 24px; padding: var(--space-0_5) 0; }
.tx-prompt summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.tx-prompt .tx-prose { border: 1px solid var(--line); border-radius: 6px; max-height: 24rem; overflow: auto; padding: var(--space-2) var(--space-2_5); }
.tx-tools { display: flex; flex-wrap: wrap; gap: var(--space-1) var(--space-1_5); margin: var(--space-1) 0 0; }
.tx-tools li { font-size: var(--text-xs); }
/* the tools sit on their name's line, as the head's facts do */
.tx-context h3:has(+ .tx-tools, + .empty) { display: inline-block; margin: var(--space-2) var(--space-3) 0 0; }
.tx-context h3 + :is(.tx-tools, .empty) { display: inline-flex; margin: 0; vertical-align: baseline; }
.tx-results { margin: var(--space-4) 0 0; }
.tx-results [role="tablist"] { border-bottom: 1px solid var(--line); display: flex; gap: var(--space-1); }
.tx-results [role="tab"] { background: none; border: 0; border-bottom: 2px solid transparent; color: var(--muted); cursor: pointer; font: inherit; font-size: var(--text-base); min-height: 28px; padding: var(--space-0_5) var(--space-2_5); }
.tx-results [role="tab"][aria-selected="true"] { border-bottom-color: var(--accent); color: var(--ink); font-weight: 500; }
.tx-results [role="tab"]:focus-visible, .tx-results [role="tabpanel"]:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.tx-results [role="tabpanel"] { max-height: 20rem; overflow: auto; padding: var(--space-1) var(--space-0_5); }
.tx-results-list { margin: 0; }
.tx-results-list > li + li { border-top: 1px solid var(--line); margin-top: var(--space-2); padding-top: var(--space-1); }
.tx-results-list h3 small { font-weight: 400; }
.tx-results-list > li > h3::before { border-radius: 50%; content: ""; display: inline-block; height: 10px; margin-inline-end: var(--space-1_5); vertical-align: -1px; width: 10px; }
.tx-results-list > li:is([data-result="check"], [data-result="quick"]) > h3::before { background: linear-gradient(45deg, transparent 42%, var(--fault) 42% 58%, transparent 58%), linear-gradient(-45deg, transparent 42%, var(--fault) 42% 58%, transparent 58%); box-shadow: inset 0 0 0 1.5px var(--fault); }
.tx-results-list > li[data-result="flaky"] > h3::before { background: var(--built); }
.tx-results-list > li > h3 { color: var(--ink); }
.tx-results-list p { margin: var(--space-1) 0 0; }
.tx-results-list ul { margin: var(--space-1) 0 0; padding-inline-start: 18px; }
.tx-results-list pre { max-height: 14rem; }
.book { margin: var(--space-3) 0 0; }
.book > li { border-top: 1px solid var(--line); overflow-wrap: anywhere; padding: var(--space-2) 0 var(--space-2) var(--space-6); position: relative; }
.book > li:first-child { border-top: 0; }
.book > li::before { background: var(--gray); border-radius: 50%; box-sizing: border-box; content: ""; height: 6px; left: 4px; position: absolute; top: 14px; width: 6px; }
.book > li.review::before { background: none; border: 1.5px solid var(--gray); height: 10px; left: 2px; top: 15px; width: 10px; }
.book > li.session::before { background: none; border: 1.5px solid var(--gray); height: 10px; left: 2px; top: 15px; width: 10px; }
.book > li.handed::before { background: linear-gradient(var(--on-fill), var(--on-fill)) 6px 3px / 2px 5px no-repeat, linear-gradient(var(--on-fill), var(--on-fill)) 6px 9px / 2px 2px no-repeat, var(--ask); height: 14px; left: 0; top: 10px; width: 14px; }
.book > li.live::before { background: conic-gradient(var(--blue) 0 50%, transparent 0); border: 1.5px solid var(--blue); box-shadow: inset 0 0 0 1.5px var(--bg); height: 14px; left: 0; top: 13px; width: 14px; }
.book > li > p { font-size: var(--text-sm); margin: 0; }
.book time { color: var(--muted); font-size: var(--text-xs); margin-right: var(--space-2); }
.book .when { margin: 0 0 var(--space-1_5); }
.book .run { border: 0; border-radius: 0; margin: 0; padding: 0; }
#feature .book .run { border-top: 0; margin-top: 0; padding-top: 0; }
.book .axes, .book .axis-sessions { list-style: none; margin: var(--space-1) 0 0; padding: 0; }
.book .axes > li { border-top: 1px solid var(--line); margin: var(--space-2) 0 0; padding: var(--space-2) 0 0 var(--space-3); }
.book .axes > li > p { font-size: var(--text-sm); margin: 0; }
.book .axes small { color: var(--muted); font-size: var(--text-xs); margin-left: var(--space-1); }
.book .axis-summary { color: var(--muted); margin-top: var(--space-0_5); }
.book .axis-sessions > li { padding: var(--space-1_5) 0 0; }
.book .label { color: var(--blue-ink); font-weight: 600; margin-right: var(--space-1_5); }
.book summary { color: var(--muted); cursor: pointer; font-size: var(--text-xs); min-height: 24px; padding: var(--space-1) 0 var(--space-0_5); }
.book summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.book pre { max-height: 24rem; }
.wf-ledger { list-style: none; margin: var(--space-4) 0 0; padding: 0; }
.wf-row { border-top: 1px solid var(--line); display: grid; gap: var(--space-2) var(--space-8); padding: var(--space-3_5) 0; scroll-margin-top: 12px; }
.wf-row:last-child { border-bottom: 1px solid var(--line); }
.wf-row :is(h2, h3) { align-items: baseline; display: flex; flex-wrap: wrap; font-size: var(--text-lg); font-weight: 600; gap: var(--space-1) var(--space-2); margin: 0; overflow-wrap: anywhere; }
.wf-row :is(h2, h3) a { text-decoration-color: var(--line); }
.wf-row :is(h2, h3) a:hover { text-decoration-color: currentColor; }
/* the Workflow templates Nightjar ships, under the ledger: the same rows, under a heading of their own */
.wf-templates { margin-top: var(--space-8); }
.wf-templates > h2 { font-size: var(--text-xl); font-weight: 600; margin: 0; }
.wf-act { margin: var(--space-2) 0 0; }
.wf-act button.copy, .wf-paste button.copy { margin-left: 0; }
.wf-entry { border-top: 1px solid var(--line); margin-top: 0; padding: var(--space-3_5) 0 var(--space-4); }
.wf-entry h2 { font-size: var(--text-lg); font-weight: 600; }
.wf-entry > h2 + * { margin-top: var(--space-3); }
.wf-paste { display: grid; gap: var(--space-2); justify-items: start; }
.wf-paste pre { color: var(--ink); max-height: 24rem; tab-size: 2; width: 100%; }
.wf-gets { color: var(--muted); font-size: var(--text-xs); margin: var(--space-1) 0 0; }
.wf-desc { font-size: var(--text-base); margin: var(--space-1) 0 0; max-width: 75ch; overflow-wrap: anywhere; }
header + .wf-desc { margin: 0 0 var(--space-4); }
.wf-sum { display: grid; gap: var(--space-2_5) var(--space-6); grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr)); margin: 0; }
.wf-sum dt { color: var(--muted); font-size: var(--text-xs); font-weight: 500; margin-bottom: var(--space-0_5); }
.wf-sum dd { margin: 0; overflow-wrap: anywhere; }
.wf-sum a.ext, .decision.pullOpened a.ext, .md a.ext { text-decoration: underline; }
.wf-wide { grid-column: 1 / -1; }
.wf-prompt { white-space: pre-wrap; }
.wf-none { color: var(--muted); }
.wf-steps { list-style: none; margin: 0; padding: 0; }
.wf-steps li + li { margin-top: var(--space-0_5); }
.wf-steps span { color: var(--muted); font-size: var(--text-xs); }
.wf-nav { display: flex; flex-wrap: wrap; gap: var(--space-0_5); margin: 0 0 var(--space-1); }
.wf-nav a { align-items: center; border-radius: 6px; color: var(--muted); display: inline-flex; font-size: var(--text-sm); height: 28px; overflow-wrap: anywhere; padding: 0 var(--space-2_5); text-decoration: none; }
.wf-nav a:hover { background: var(--surface-2); color: var(--ink); }
.wf-nav a[aria-current="page"] { background: var(--surface-3); color: var(--ink); font-weight: 500; }
header :is(.wm-default, .wf-pill) { color: var(--ink); display: inline; font-size: var(--text-2xs); font-weight: 500; }
.wm-default { background: var(--surface-3); border-radius: 9999px; font-size: var(--text-2xs); font-weight: 500; padding: 1px var(--space-2); }
.wf-body { display: grid; gap: var(--space-4); margin-top: var(--space-4); }
.wf-main { display: grid; gap: var(--space-4); min-width: 0; }
header + .meta { margin: var(--space-0_5) 0 0; }
.wf-side { display: grid; gap: var(--space-4); min-width: 0; }
.wf-card { border: 1px solid var(--line); border-radius: 8px; min-width: 0; padding: var(--space-3_5) var(--space-4) var(--space-4); }
.wf-card h2 { font-size: var(--text-lg); font-weight: 600; }
.wf-card > h2 + * { margin-top: var(--space-3); }
.wf-card h3 { font-size: var(--text-base); font-weight: 600; margin: var(--space-4) 0 0; }
.wf-card-head { align-items: center; display: flex; flex-wrap: wrap; gap: var(--space-2); justify-content: space-between; }
.wf-views { background: var(--surface-2); border-radius: 6px; display: flex; gap: var(--space-0_5); padding: var(--space-0_5); }
.wf-views button { background: none; border: 1px solid transparent; border-radius: 4px; color: var(--muted); cursor: pointer; font: inherit; font-size: var(--text-xs); min-height: 24px; padding: 0 var(--space-2_5); }
.wf-views button:hover { color: var(--ink); }
.wf-views button[aria-pressed="true"] { background: var(--bg); border-color: var(--line); color: var(--ink); font-weight: 500; }
.wf-map { margin: var(--space-2) calc(-1 * var(--space-4)) 0; overflow-x: auto; padding: 0 var(--space-4) var(--space-1); }
/* a map clipped by its region fades out on each side it runs on past, so the cut-off box reads as more to scroll to; a mask on the region's edge, not a shadow and not a hue, so the Flat Page Rule holds */
.wf-map.wf-more { mask-image: linear-gradient(to right, var(--ink) calc(100% - 56px), transparent); }
.wf-map.wf-less { mask-image: linear-gradient(to left, var(--ink) calc(100% - 56px), transparent); }
.wf-map.wf-less.wf-more { mask-image: linear-gradient(to right, transparent, var(--ink) 56px, var(--ink) calc(100% - 56px), transparent); }
.wf-map:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.wf-table { margin-top: var(--space-3); }
.wf-table td:nth-child(4) { white-space: normal; }
/* a Logbook's fourth column is its parts' cost, a figure or a few words while a Session runs, which stays on one line like the rest of the row */
.lb-table td:nth-child(4) { white-space: nowrap; }
.wf-row-off td { color: var(--muted); }
.wf-table tr:has(a.wm-on) { background: var(--surface-2); }
.wf-table a.wm-on { font-weight: 600; }
.wf-loop[data-view="map"] .wf-table, .wf-loop[data-view="table"] .wf-map { display: none; }
.wf-mark { flex: none; overflow: visible; }
.wf-boxes { border-top: 1px solid var(--line); margin-top: var(--space-4); padding-top: var(--space-4); }
.wf-box { scroll-margin-top: 12px; }
.wf-box h3 { font-size: var(--text-xl); font-weight: 600; margin: 0; overflow-wrap: anywhere; }
.wf-box-who { align-items: center; color: var(--muted); display: flex; flex-wrap: wrap; font-size: var(--text-sm); gap: var(--space-1_5); margin: var(--space-1) 0 0; }
.wf-pill { background: var(--surface-3); border-radius: 9999px; color: var(--ink); font-size: var(--text-2xs); font-weight: 500; padding: 1px var(--space-2); }
.wf-about { font-size: var(--text-lg); line-height: 1.5; margin: var(--space-2) 0 0; max-width: 75ch; text-wrap: pretty; }
.wf-rounds { font-size: var(--text-sm); list-style: none; margin: var(--space-2_5) 0 0; padding: 0; }
.wf-rounds li + li { margin-top: var(--space-0_5); }
.wm-cap-label { color: var(--muted); }
.wm-cap { font-weight: 500; }
.wf-facts { display: grid; gap: var(--space-3) var(--space-6); grid-template-columns: repeat(auto-fill, minmax(8rem, 1fr)); margin: var(--space-3_5) 0 0; }
.wf-facts dt { color: var(--muted); font-size: var(--text-xs); font-weight: 500; margin-bottom: var(--space-0_5); }
.wf-facts dd { margin: 0; overflow-wrap: anywhere; white-space: pre-wrap; }
.wf-facts .wf-wide { grid-column: 1 / -1; }
.wf-facts .wf-wide dd, .wf-gets { max-width: 75ch; }
.wm-missing { font-weight: 600; }
.wf-fix { color: var(--fault); font-size: var(--text-base); margin: var(--space-3) 0 0; max-width: 75ch; }
.wf-steps .wm-fault { font-size: var(--text-xs); font-weight: 500; }
.wf-loop > .wm-line { margin-bottom: 0; }
.wf-steps a { text-decoration-color: var(--line); }
.wf-steps a:hover, .wf-steps a.wm-on { text-decoration-color: currentColor; }
.wf-steps a.wm-on { font-weight: 600; }
.wf-ways { display: grid; gap: var(--space-2_5); list-style: none; margin: var(--space-2) 0 0; padding: 0; }
.wf-way { align-items: flex-start; display: flex; gap: var(--space-2); }
.wf-way .wf-mark { margin-top: 3px; }
.wm-way { fill: var(--ink); font-weight: 500; }
.wm-way-note { color: var(--muted); font-size: var(--text-xs); }
.wf-causes { font-size: var(--text-sm); list-style: disc; margin: var(--space-0_5) 0 0; padding-left: var(--space-4); }
.wm-way-cause { color: var(--ink); }
.wm-way-cause-off { color: var(--muted); }
/* A Workflow's page has no boxes: the build loop runs across the page, its drawing out to the gutters so more of it shows, and what the Workflow adds and where a person comes in sit under it, each under a Hairline. The Logbook page keeps its cards */
header > .wf-nav { flex-basis: 100%; margin: var(--space-1) 0 0; }
.wf-plan { gap: 0; margin-top: var(--space-2); }
.wf-plan .wf-card { border: 0; border-radius: 0; padding: 0; }
.wf-plan > .wf-loop { padding: var(--space-2) 0 var(--space-4); }
.wf-plan .wf-map { margin: var(--space-1) calc(-1 * var(--gut)) 0; padding: 0 var(--gut) var(--space-1); }
.wf-plan .wf-side { gap: 0; }
.wf-plan .wf-side > .wf-card { border-top: 1px solid var(--line); padding: var(--space-3_5) 0 var(--space-4); }
.wf-plan .wf-ways { gap: var(--space-1_5); }
.wf-plan .wf-facts { grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr)); max-width: 60rem; }
@media (min-width: 761px) {
	.wf-plan .wf-table tbody tr { height: 32px; }
	.wf-plan .wf-table :is(th, td) { padding: var(--space-1) var(--space-2); }
}
/* the Workflows list: a row a line, its facts' names said once, over the first row, where the columns line up */
.wf-row { padding: var(--space-2_5) 0; }
.wm-svg { display: block; overflow: visible; }
.wm-svg a { cursor: pointer; }
.wm-svg a:hover .wm-box { stroke: var(--muted); }
.wm-svg a:focus-visible { outline: 2px solid var(--ink); outline-offset: 1px; }
.wm-box { fill: var(--bg); stroke: var(--line); }
.wm-own .wm-box { fill: var(--surface-3); }
.wm-own .wm-name { font-weight: 600; }
.wm-off .wm-box { stroke: var(--pending); stroke-dasharray: 4 3; }
.wm-off .wm-name { fill: var(--muted); }
.wm-svg .wm-on .wm-box { stroke: var(--ink); stroke-dasharray: none; stroke-width: 2; }
/* a box that is off keeps its dashed edge when picked, so picking it never makes it look on */
.wm-svg .wm-off .wm-on .wm-box { stroke-dasharray: 4 3; }
.wm-name { fill: var(--ink); font: var(--text-base) var(--sans); }
.wm-note, .wm-who { fill: var(--muted); font: var(--text-xs) var(--sans); }
.wm-state { fill: var(--ink); font: 500 var(--text-xs) var(--sans); }
/* on a box that is off, its state is said in Muted, so the name still leads */
.wm-off .wm-state { fill: var(--muted); font-weight: 400; }
.wm-miss { fill: var(--fault); font: 500 var(--text-xs) var(--sans); }
.wm-loop { fill: var(--muted); font: var(--text-xs) var(--sans); }
.wm-go text { font: 500 var(--text-base) var(--sans); }
.wm-return { fill: none; stroke: var(--muted); stroke-dasharray: 4 3; }
.wm-return-off { stroke-dasharray: 1 4; }
.wm-return-head { fill: var(--muted); }
.wm-head-off { fill: none; stroke: var(--muted); }
.wm-agent, .wm-nightjar { fill: none; stroke: var(--muted); stroke-width: 1.5; }
/* a box that answers a fact of the draft wears that fact's mark in its hue, as every view draws it */
.wm-fact-conflict, .wm-fact-red { color: var(--fault); }
.wm-off .wm-fact, .wf-row-off .wm-fact { color: var(--muted); }
span.wm-fact .fm { vertical-align: -2px; }
.wf-answers { margin: var(--space-1_5) 0 0; }
.wm-person { fill: var(--ask); stroke: var(--ask); stroke-width: 1.5; }
.wm-stage { fill: var(--muted); font: 500 var(--text-xs) var(--sans); }
.wm-bracket, .wm-flow { fill: none; stroke: var(--muted); }
.wm-head { fill: var(--muted); }
.lb-standing { align-items: center; display: flex; flex-wrap: wrap; font-size: var(--text-base); gap: var(--space-1) var(--space-2); margin: var(--space-3) 0 0; }
.lb-standing strong { font-weight: 600; }
.lb-standing a.act { background: var(--bg); margin-left: var(--space-1); }
/* a hand-back for its Review: the headline, then each Open issue and the Review rounds used, in the one box; a person's issue is marked by its words, not its colour */
.lb-standing.lb-has-open { align-items: stretch; flex-direction: column; gap: var(--space-1_5); }
.lb-standing .lb-head { align-items: center; display: flex; flex-wrap: wrap; gap: var(--space-1) var(--space-2); margin: 0; }
.lb-open { display: flex; flex-direction: column; gap: var(--space-1); list-style: none; margin: 0; padding: 0; }
.lb-open li { overflow-wrap: anywhere; }
.lb-open b { font-weight: 600; }
.lb-open small { color: var(--muted); font-size: var(--text-xs); }
.lb-rounds, .lb-note { color: var(--muted); font-size: var(--text-xs); margin: 0; }
.lb-note .pf { margin-right: var(--space-1); }
/* a merged Feature: the merge leads, how its last build ended is a muted line under it, and a hand-back's Open issues wait in a fold; no choices */
.lb-standing.lb-merged { align-items: stretch; flex-direction: column; gap: var(--space-1_5); }
.lb-was summary { color: var(--muted); cursor: pointer; font-size: var(--text-xs); }
.lb-was .lb-open { margin-top: var(--space-1); }
/* the choices: each its name and the line that says what it starts; Give the Go is the one button, whose own row (.sactions) sits inline in its item */
.lb-choices { display: flex; flex-direction: column; gap: var(--space-1); list-style: none; margin: var(--space-1) 0 0; padding: 0; }
.lb-choices li { align-items: center; display: flex; flex-wrap: wrap; gap: var(--space-0_5) var(--space-2); }
.lb-choices li > span { color: var(--muted); font-size: var(--text-xs); }
.lb-choices .sactions { margin: 0; }
.lb-last { color: var(--muted); font-size: var(--text-xs); margin: 0; }
.lb-done { fill: var(--built); }
.lb-live { fill: none; stroke: var(--blue); stroke-width: 1.5; }
.lb-live-half { fill: var(--blue); }
.lb-handed { fill: var(--ask); }
.lb-bang { fill: none; stroke: var(--on-fill); stroke-linecap: round; stroke-width: 1.6; }
.lb-failed { fill: none; stroke: var(--fault); stroke-width: 1.5; }
.lb-cross { stroke: var(--fault); stroke-linecap: round; stroke-width: 1.5; }
.lb-neutral { fill: var(--pending); }
.lb-now .wm-name { font-weight: 600; }
/* A Logbook's part in flight and a part that failed stand out from the rest: a strong wash and a 2px edge of their hue, their words in weight; the part in flight also wears a dashed ring that runs round it. A failure the build got past (.lb-past) keeps only its edge in full red and its mark, so an old failure never outshouts where the build is now */
.wm-svg g[class]:is(.lb-is-live, .lb-is-failed:not(.lb-past)) > a > .wm-box { fill: color-mix(in oklab, var(--h) var(--wash-strong), var(--bg)); stroke: var(--h); stroke-width: 2; }
.wm-svg g.lb-is-failed.lb-past > a > .wm-box { stroke: var(--h); }
.wm-svg g:is(.lb-is-live, .lb-is-failed:not(.lb-past)) .wm-who, .lb-is-failed:not(.lb-past) .wm-name { font-weight: 600; }
.wm-run { animation: march 1.2s linear infinite; fill: none; stroke: var(--blue); stroke-dasharray: 1.6 1; stroke-linecap: round; stroke-width: 1.5; }
.wf-table tr:is(.lb-is-live, .lb-is-failed:not(.lb-past)) { background: color-mix(in oklab, var(--h) var(--wash), var(--bg)); }
.wf-table tr:is(.lb-is-live, .lb-is-failed:not(.lb-past)) td { font-weight: 500; }
.book > li.failed::before { background: linear-gradient(45deg, transparent 44%, var(--fault) 44% 56%, transparent 56%), linear-gradient(-45deg, transparent 44%, var(--fault) 44% 56%, transparent 56%); border: 1.5px solid var(--fault); height: 14px; left: 0; top: 10px; width: 14px; }
@keyframes march { to { stroke-dashoffset: -5.2; } }
.lb-cost { font-size: var(--text-sm); margin-top: var(--space-1_5); }
.lb-cost :is(td, th) { padding: 5px 0; white-space: normal; }
.lb-cost td:last-child { text-align: right; }
.lb-cost td span { color: var(--muted); }
.lb-cost tbody tr { height: auto; }
.lb-cost tbody tr:hover { background: none; }
.lb-cost tfoot th { border-bottom: 0; font-weight: 600; text-align: left; }
.lb-cost tfoot td { border-bottom: 0; font-weight: 600; }
.lb-all summary { align-items: baseline; cursor: pointer; display: flex; gap: var(--space-2); list-style: none; min-height: 24px; }
.lb-all summary::-webkit-details-marker { display: none; }
.lb-all summary::before { border: solid var(--muted); border-width: 0 1.5px 1.5px 0; content: ""; height: 6px; transform: translateY(-2px) rotate(-45deg); width: 6px; }
.lb-all details[open] > summary::before { transform: translateY(-4px) rotate(45deg); }
.lb-all summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
/* The Logbook page has no boxes: its sections split by a Hairline, the map's boxes and the Standing's box the only washed regions. The open part's name and state share a line, its facts one Muted line under it; This build's facts a label and a value a line. The Workflows pages keep their own rules (.wf-plan) */
.lb-body { gap: 0; margin-top: var(--space-3); }
.lb-body .wf-card { border: 0; border-radius: 0; padding: 0; }
.lb-body > .wf-main { gap: 0; }
.lb-body > .wf-main > .wf-loop { padding: var(--space-2) 0 var(--space-1); }
/* the map runs into the gutter at its start and half the gap at its end, so its fade falls outside the column */
.lb-body .wf-map { margin-inline: calc(-1 * var(--gut)) calc(-1 * var(--space-3)); padding-inline: var(--gut) var(--space-3); }
.lb-body .wf-boxes { margin-top: var(--space-3); padding-top: var(--space-3); }
.lb-body .wf-box:not([hidden]) { align-items: baseline; column-gap: var(--space-3); display: flex; flex-wrap: wrap; }
.lb-body .wf-box > :not(h3, .wf-box-who) { flex-basis: 100%; min-width: 0; }
.lb-body .wf-box h3 { font-size: var(--text-lg); }
.lb-body .wf-box-who { margin: 0; }
.lb-body .wf-facts { color: var(--muted); display: flex; flex-wrap: wrap; font-size: var(--text-sm); gap: var(--space-0_5) var(--space-4); margin: var(--space-1) 0 0; }
.lb-body .wf-facts > div { display: flex; gap: var(--space-1); }
.lb-body .wf-facts dt { font-size: inherit; font-weight: 400; margin: 0; }
.lb-body .wf-facts dd { color: var(--ink); }
.lb-body .wf-box > .book { margin-top: var(--space-2); }
.lb-body .lb-all { border-top: 1px solid var(--line); margin-top: var(--space-3); padding: var(--space-2) 0 0; }
.lb-body > .wf-side { border-top: 1px solid var(--line); margin-top: var(--space-4); padding-top: var(--space-3); }
.lb-body .wf-side > .wf-card > h2 + * { margin-top: var(--space-2); }
.lb-body .wf-side .wf-card h3 { margin-top: var(--space-3_5); }
.lb-body .wf-sum { display: block; }
.lb-body .wf-sum > div { align-items: baseline; display: grid; gap: var(--space-3); grid-template-columns: 5.5rem minmax(0, 1fr); padding: var(--space-0_5) 0; }
.lb-body .wf-sum dt { margin: 0; }
.lb-body .wf-sum .pfs { display: flex; flex-wrap: wrap; gap: var(--space-1_5); margin-top: var(--space-1_5); }
.lb-body .wf-sum .pfs .pf + .pf { margin-left: 0; }
@media (min-width: 1100px) {
	.lb-body { gap: 0 var(--space-6); }
	.lb-body > .wf-side { align-self: stretch; border-left: 1px solid var(--line); border-top: 0; margin-top: 0; padding: var(--space-2) 0 0 var(--space-6); }
}
@media (max-width: 1099px) {
	/* one column: the map runs out to the gutters, so more of the build shows */
	.lb-body .wf-map { margin-inline: calc(-1 * var(--gut)); padding-inline: var(--gut); }
}
@media (min-width: 761px) {
	.lb-body .lb-table tbody tr { height: 32px; }
	.lb-body .lb-table :is(th, td) { padding: var(--space-1) var(--space-2); }
}
.lb-all .book { margin-top: var(--space-3); }
.wf-box .book { margin-top: var(--space-3); }
.wm-line { color: var(--muted); font-size: var(--text-sm); margin: var(--space-2) 0; }
.wm-fault { color: var(--fault); }
/* a Mat is a column on a quiet field of Surface 2, its Standing told by the mark and name at its head; its cards sit on Paper */
/* a Mat's field takes a breath of its Standing's hue over Surface 2, so the eye finds a column by colour as well as by its mark and name */
.mat { background: color-mix(in oklab, var(--h) 5%, var(--surface-2)); border: 1px solid transparent; border-radius: 10px; padding: var(--space-1_5) var(--space-1_5) var(--space-2); }
/* a count is a small pill in its Standing's hue: the wash under it, the figure in the hue drawn toward Ink so it keeps 4.5:1 in both schemes */
.tally, .gn { background: color-mix(in oklab, var(--h) 14%, var(--bg)); border-radius: 6px; color: color-mix(in oklab, var(--h) 62%, var(--ink)); font-weight: 600; line-height: 18px; min-width: 20px; padding: 0 var(--space-1_5); text-align: center; }
.mat .sentence { clip: rect(0 0 0 0); clip-path: inset(50%); height: 1px; overflow: hidden; padding: 0; position: absolute; white-space: nowrap; width: 1px; }
.mat button.fold { background: none; border-color: transparent; }
.mat button.fold:hover { background: var(--surface-3); border-color: transparent; color: var(--ink); }
.mat .tab { padding: 0 var(--space-1) 0 var(--space-1_5); }
:is(.mat, .band) .entry { border-color: var(--line); }
:is(.mat, .band) .entry:hover { border-color: var(--line-strong); }
/* On a Today card the next mover, its mark and its word, sits in the card's top right corner, so it never falls onto a line of its own; the card's clock gives it room. A Board row says it at the end of its second line instead */
.band .entry { position: relative; }
.band .entry .now .mover { gap: 5px; margin: 0; position: absolute; right: 14px; top: 13px; }
.band .entry .now:has(> .mover:only-child) { height: 0; margin-top: calc(-1 * var(--space-2)); }
.band .entry:has(.now > .mover.you) .clock { padding-right: var(--space-10); }
.band .entry:has(.now > .mover.nightjar) .clock { padding-right: 70px; }
/* A Shelf row's clock holds its date and the Go, and a Pull request row's its Open pull request and the run's time and cost: the two 12px apart, the second wrapping under the first where the row is narrow */
.mat:is([data-state="shelf"], [data-state="pull"]) .clock, .band .entry.pull .clock { align-items: center; display: flex; flex-wrap: wrap; gap: var(--space-1) var(--space-3); text-align: left; }
.mat:is([data-state="shelf"], [data-state="pull"]) .clock a.act, .band .entry.pull .clock a.act { margin-left: 0; }
.entry.pull .clock > span { white-space: nowrap; }
/* a Merged card's link and when it merged sit 12px apart, as a Pull request card's do */
.now p.merged-pr { align-items: center; display: flex; flex-wrap: wrap; gap: var(--space-1) var(--space-3); }
/* Waiting on you holds still and stands out by weight: with a Feature in it, its Mat takes a strong wash and a 2px edge of its hue all round, as a Logbook's part in flight does; the padding gives back the extra pixel */
.mat[data-state="waiting"]:has(.entry) { background: color-mix(in oklab, var(--h) var(--wash-strong), var(--bg)); border-color: color-mix(in oklab, var(--h) var(--edge), var(--line)); }
/* The Board: each Mat's Features as one ledger on Paper inside the Mat's wash, not a card each. One row a Feature split by Hairlines, its id inline before its title and Logbook, its Standing's words and the next mover on a second line, its clock and action at the row's end, its Tickets' marks and count in one strip under it. The ledger's edge takes the Mat's hue, so the Standing still owns its region; a row draws no coloured edge of its own. A Mat with nothing in it says none on its wash, with no ledger. The first row's Hairline is clipped by the ledger's edge */
.mat .lines { display: grid; gap: var(--space-1_5); grid-template-columns: minmax(0, 1fr); margin-top: var(--space-1); padding: 0; }
.mat .lines:not(:has(.entry)) { background: none; border: 0; margin-top: 0; }
.mat .lines > :not(.entry) { margin: 0; padding: var(--space-1_5) var(--space-3); }
.mat .lines:not(:has(.entry)) > .empty { padding: var(--space-1) var(--space-0_5); }
.mat[data-state] .entry, .mat[data-state] .entry:has(> .under) { align-items: baseline; background: var(--bg); border: 1px solid var(--line); border-radius: 8px; box-shadow: var(--shadow-card); gap: var(--space-1) var(--space-4); grid-template-areas: "who clock" "now clock" "under under" "eggs eggs"; grid-template-columns: minmax(0, 1fr) auto; margin: 0; padding: var(--space-2_5) var(--space-3); transition: border-color 120ms ease-out; }
.mat[data-state] .entry:hover { background: var(--bg); border-color: var(--line-strong); }
.mat .entry > .who { column-gap: var(--space-1_5); font-size: var(--text-md); }
.mat .entry > .who > b { display: inline; flex-basis: auto; font-size: var(--text-xs); margin: 0; }
.mat .now { align-items: center; display: flex; flex-wrap: wrap; gap: var(--space-0_5) var(--space-2_5); }
.mat .now p { margin: 0; }
.mat .now .mover { order: 9; }
.mat .now p.ticket-title, .mat .now p.ticket-now { flex-basis: 100%; }
.mat .entry.building .now .label:has(.ring) ~ :is(p.ticket-title, p.ticket-now) { padding-left: var(--space-5); }
.mat .clock { align-self: start; }
/* a Shelf row's only words are who moves next: they stand before its date and Go */
.mat[data-state="shelf"] .entry { grid-template-areas: "who now clock" "eggs eggs eggs"; grid-template-columns: minmax(0, 1fr) auto auto; }
/* a Feature handed back in Pull request reads its Cause before its Answer, as a Waiting on you row does */
.mat[data-state="pull"] .entry.handed { grid-template-areas: "who" "now" "under" "clock"; grid-template-columns: minmax(0, 1fr); }
.mat[data-state="shelf"] .now { align-self: start; }
.mat .under > p { color: var(--muted); }
.mat .under > :is(.causelabel, .cause) { color: var(--ink); }
/* its Tickets, their count and the Steps bar in one strip; the Steps bar's names, the Workflow's Steps and the cost split are in the drawer and the Logbook, and each segment keeps its words for a screen reader and its title */
.mat .entry .eggcell { align-items: center; border-top: 0; display: flex; flex-wrap: wrap; gap: var(--space-0_5) var(--space-2); padding-top: var(--space-0_5); }
.mat .eggcell .meta { color: var(--muted); margin: 0; }
.mat .eggcell .stepsbar.named { gap: var(--space-0_5); margin: 0; }
.mat .eggcell .stepsbar.named .segname { display: none; }
.mat .eggcell .stepsbar.named .seg { width: 18px; }
.mat .eggcell .wfsteps { display: none; }
.mat .entry > details.cost { grid-column: 1 / -1; }
/* a Waiting on you row keeps its reason, Cause and Next step under its line in full: they are the person's move. Its what to do sits beside its reason, and a Cause's name leads its words on one line */
.mat .now button.why span { flex-basis: auto; padding: var(--space-0_5) 0 0 var(--space-1_5); }
.mat .under > :is(.causelabel, .cause) { display: inline; }
.mat .under > .causelabel { margin-right: var(--space-1_5); }
.mat .under > .nexts { margin: var(--space-0_5) 0 0; }
/* a Pull request row is two lines: its title, then draft or published, the one worst fact and how long ago it opened, set apart by space alone, so no separator is left at a line's start or end; its one action under them. Its runs, time and cost, Tickets and Steps bar are in the drawer */
.facts.status { gap: var(--space-0_5) var(--space-3); }
.facts.status .unsure { color: var(--muted); }
/* a Feature handed back with its pull request open (docs/adr/0042) leads with its Cause beside Waiting on you's diamond, its why under it in Muted, then Answer before the pull request */
.ask-mark { background: var(--ask); border-radius: 1px; display: inline-block; flex: none; height: 8px; margin: 0 var(--space-2) 1px 1px; transform: rotate(45deg); vertical-align: middle; width: 8px; }
.mat .entry.pull .under > p { font-size: var(--text-xs); }
.mat .entry.pull .under > .causelabel { display: block; font-weight: 600; margin: 0; }
.mat .entry.pull .under > .cause { color: var(--muted); display: block; font-weight: 400; padding-left: 17px; }
.mat .lines > p.also { color: var(--ink); font-size: var(--text-xs); font-weight: 500; }
.mat .lines:not(:has(.entry)) > p.also { padding: var(--space-1) var(--space-0_5) 0; }
/* inside the Pull request and Merged Mats a row needs no Standing word of its own: the Mat's head says it, and its facts lead the line */
.mat:is([data-state="pull"], [data-state="merged"]) .now > .label { display: none; }
/* Today: three bands in one column at every width, in the order a person comes back to them. Only Your move carries Waiting on you's amber, its strong wash and 2px edge while it holds a card, as that Mat does; Done and Running each hold more than one Standing, so they stay on Paper, and each card keeps its own Standing's hue on its edge and its Mat's mark beside its words. */
.today { display: flex; flex-direction: column; gap: var(--space-10); max-width: 60rem; }
.band { --h: var(--muted); border: 0; border-radius: 10px; padding: 0; }
.band[data-band="yours"] { --h: var(--ask); }
.band[data-band="running"] { --h: var(--blue); }
.band[data-band="yours"]:has(.yrow) { background: none; }
.band .tab { padding: 0 var(--space-0_5); }
.band .tab h2 { font-size: var(--text-xl); letter-spacing: -0.01em; }
.band[data-band="yours"] .tab::before { border-radius: 1px; height: 8px; transform: rotate(45deg); width: 8px; }
.band[data-band="running"] .tab::before { background: conic-gradient(var(--h) 0 50%, transparent 0); border: 1.5px solid var(--h); }
.band[data-band="done"] .tab::before { content: none; }
/* Done and Running: each one ledger on Paper, as Your move is, not a grid of cards: a row a Feature split by Hairlines, its id inline before its title and Logbook, its Standing's mark and words, when and its pull request's facts on a second line in Muted, its pull request link, time and cost at the row's end (Running: what it builds now on the second line, its Tickets and Steps bar on a third). A row says its Standing by its mark and words, with no coloured edge. A row the window hides takes no room; the first row's Hairline is clipped by the ledger's edge */
.band:is([data-band="done"], [data-band="running"]) .lines { border-top: 1px solid var(--line); display: block; margin-top: var(--space-2); padding: 0; }
.band:is([data-band="done"], [data-band="running"]) .lines > .empty { padding: var(--space-2) var(--space-1_5); }
.band:is([data-band="done"], [data-band="running"]) .entry, .band:is([data-band="done"], [data-band="running"]) .entry:has(> .under) { align-items: center; background: none; border: 0; border-radius: 0; border-bottom: 1px solid var(--line); gap: var(--space-0_5) var(--space-4); grid-template-areas: "who clock" "now clock"; grid-template-columns: minmax(0, 1fr) auto; margin: 0; padding: 9px var(--space-1_5); }
.band:is([data-band="done"], [data-band="running"]) .entry:hover { background: var(--surface-2); border-color: var(--line); }
.band:is([data-band="done"], [data-band="running"]) .entry > .who { column-gap: var(--space-1_5); }
.band:is([data-band="done"], [data-band="running"]) .entry > .who > b { display: inline; flex-basis: auto; padding-right: 0; }
.band:is([data-band="done"], [data-band="running"]) .now { align-items: center; display: flex; flex-wrap: wrap; gap: var(--space-0_5) var(--space-2_5); height: auto; margin: 0; }
.band:is([data-band="done"], [data-band="running"]) .now p { margin: 0; }
.band:is([data-band="done"], [data-band="running"]) .now .label { font-size: var(--text-xs); }
.band:is([data-band="done"], [data-band="running"]) .entry .now .mover { order: 9; position: static; }
.band:is([data-band="done"], [data-band="running"]) .clock { align-items: center; display: flex; gap: var(--space-3); padding-right: 0; }
.band:is([data-band="done"], [data-band="running"]) .clock a.act { margin-left: 0; }
.band:is([data-band="done"], [data-band="running"]) .clock > span { white-space: nowrap; }
/* a build's row: what it builds now in a line, its Tickets, their count and the Steps bar as one strip under it, the mover with the elapsed time at the row's end; its Workflow's Steps are on the Board's card and in the drawer */
.band[data-band="running"] .entry .eggcell { align-items: center; border-top: 0; display: flex; flex-wrap: wrap; gap: var(--space-1) var(--space-3); padding-top: var(--space-1); }
.band[data-band="running"] .eggcell .meta { margin: 0; }
.band[data-band="running"] .eggcell .stepsbar.named { margin: 0 0 0 var(--space-1); }
.band[data-band="running"] .eggcell .wfsteps { display: none; }
.band[data-band="running"] .entry.building .now .label:has(.ring) ~ :is(p.ticket-title, p.ticket-now) { padding-left: 0; }
.band[data-band="running"] .now p.ticket-title, .band[data-band="running"] .now p.ticket-now { margin: 0; }
.band[data-band="running"] .entry, .band[data-band="running"] .entry:has(> .under) { grid-template-areas: "who clock" "now clock" "eggs eggs"; }
/* a Merged row's pull request, on Today and on the Board, is a plain link in its line, not a button: its row is done, so nothing on it asks to be pressed; 24px tall, so it stays a target */
:is(.band[data-band="done"], .mat[data-state="merged"]) .now .merged-pr a.act { border: 0; border-radius: 0; color: var(--ink); font-size: var(--text-xs); gap: var(--space-1); height: 24px; padding: 0; text-decoration: underline 1px color-mix(in oklab, var(--ink) 40%, var(--bg)); text-underline-offset: 3px; }
:is(.band[data-band="done"], .mat[data-state="merged"]) .now .merged-pr a.act:hover { background: none; text-decoration-color: currentColor; }
/* a pull request link that is not the row's main action reads as a link in its line, as on the Table and the Overview */
.entry a.act.plain { border: 0; border-radius: 0; color: var(--ink); font-size: var(--text-xs); gap: var(--space-1); height: 24px; padding: 0; text-decoration: underline 1px color-mix(in oklab, var(--ink) 40%, var(--bg)); text-underline-offset: 3px; }
.entry a.act.plain:hover { background: none; text-decoration-color: currentColor; }
/* a Today card reads top to bottom, as on the wide Board: its clock or action under its title, the mover's room on the id line, and a waiting card's Answer after its reason and Next step */
.band .lines { align-items: start; }
.band .entry { --h: var(--blue); grid-template-areas: "who" "clock" "now" "eggs"; grid-template-columns: minmax(0, 1fr); }
.band .entry:has(> .under) { grid-template-areas: "who" "clock" "now" "under" "eggs"; }
.band .entry.waiting, .band .entry.waiting:has(> .under) { grid-template-areas: "who" "now" "under" "clock" "eggs"; }
.band .clock { text-align: left; }
/* what needs the person is read for its reason and its Answer, and what got done for what it is and where it went; their Tickets, and a finished run's cost by stage, are a click away, on the Board and in the drawer, so Done stays short enough that Running starts above the fold */
.band:is([data-band="yours"], [data-band="done"]) .eggcell, .band[data-band="done"] .entry > details.cost { display: none; }
.band .entry:has(.now > .mover.you, .now > .mover.nightjar) .clock { padding-right: 0; }
.band .entry:has(.now > .mover.you) .who > b { padding-right: var(--space-10); }
.band .entry:has(.now > .mover.nightjar) .who > b { padding-right: 70px; }
/* a Done row says who moves next in its second line, so its id keeps no room for the mover */
.band:is([data-band="done"], [data-band="running"]) .entry:has(.now > .mover) .who > b { padding-right: 0; }
.band[data-band="running"] .entry:has(.now > .mover) .clock { padding-right: 0; }
.band .entry.waiting { --h: var(--ask); }
.band .entry.pull { --h: var(--built); }
.band .entry.merged { --h: var(--ink); }
.entry[hidden], .band [hidden] { display: none; }
.band .entry:is(.pull, .merged) .now .label::before { background: var(--h); content: ""; flex: none; height: 10px; margin-right: var(--space-1_5); width: 10px; }
.band .entry.pull .now .label::before { clip-path: polygon(50% 0, 100% 100%, 0 100%); }
.band .entry.merged .now .label::before { border-radius: 50%; }
/* Your move: one ledger on Paper inside the amber band, not a card a row: a Cause's label and count as a quiet subhead, then one row a Feature split by Hairlines, its id inline before its title, the Cause's move under it in Muted, its actions at the row's end. Proximity groups it, so no row takes a box of its own; the ledger's edge takes the band's amber */
.causes { display: grid; gap: 0; padding: var(--space-1_5) 0 0; }
/* Your move is flat rows, as Linear lists issues: each Cause a quiet head over a Hairline, each Feature one row split from the next by a Hairline; the amber stays on the band's mark and count */
.causes:has(.yrow) { margin-top: var(--space-2); padding: 0; }
.causes > .empty { margin: 0; padding: var(--space-1) var(--space-0_5); }
.cgroup h3 { align-items: center; border-bottom: 1px solid var(--line); color: var(--ink); display: flex; font-size: var(--text-sm); font-weight: 600; gap: var(--space-1); margin: 0; padding: var(--space-1_5) 0; }
/* a group of one row has no head: the row starts the group, on a Hairline of its own */
.cgroup.lone { border-top: 1px solid var(--line); }
.cgroup.lone + .cgroup.lone { border-top: 0; }
.cgroup + .cgroup:not(.lone) h3, .cgroup:not(.lone) + .cgroup.lone { margin-top: var(--space-4); }
.cgroup h3 .tally { background: none; color: var(--muted); font-weight: 500; min-width: 0; padding: 0; }
.cgroup h3 .tally::before { content: "· " / ""; }
/* a pull request's Cause wears its fact's mark, with no wash: in Ink at the head's size and weight, as every other Cause's label, so no group outshouts the ones above it */
:is(.cgroup h3, .yrow .clabel) .pf { background: none; border: 0; color: var(--ink); font-size: inherit; font-weight: inherit; line-height: inherit; padding: 0; }
.cgroup .rows { display: grid; }
.yrow { align-items: center; border-bottom: 1px solid var(--line); display: grid; gap: var(--space-0_5) var(--space-4); grid-template-areas: "who move act"; grid-template-columns: auto minmax(0, 1fr) auto; min-height: 40px; padding: var(--space-1_5); }
.yrow:hover { background: var(--surface-2); }
.yrow p { margin: 0; }
.yrow .who { grid-area: who; white-space: nowrap; }
.yrow .who b { display: inline; font-size: var(--text-xs); margin: 0 var(--space-1_5) 0 0; }
/* the row's move is a sentence, not the drawer's move box that shares its class: in Ink, as it is what the person came for; a lone row's Cause label leads it, in Ink semibold */
.yrow .move { background: none; border: 0; border-radius: 0; color: var(--ink); font-size: var(--text-base); grid-area: move; margin: 0; overflow: hidden; padding: 0; text-overflow: ellipsis; white-space: nowrap; }
.yrow .act { align-items: center; display: flex; gap: var(--space-1_5); grid-area: act; }
.yrow .clabel { font-weight: 600; margin-right: var(--space-1); }
.yrow .act .act { margin-left: 0; }
.yrow .act .act:not([aria-label^="Give the Go"]) { background: none; border: 0; box-shadow: none; color: var(--muted); font-size: var(--text-base); height: 28px; padding: 0 var(--space-1_5); }
.yrow .act .act:not([aria-label^="Give the Go"]):hover { background: var(--surface-3); color: var(--ink); }
.yrow.arrived { animation: land 480ms cubic-bezier(0.16, 1, 0.3, 1); }
@media (hover: hover) { .yrow .act { opacity: 0; transition: opacity 120ms ease-out; } .yrow:is(:hover, :focus-within) .act { opacity: 1; } }
/* what the run says before anything else: a Pause on Paper Wash with a Hairline and Ink words, a warning quieter still, on Paper in Muted. Neither takes a hue (a Pause notifies no one, so it is not Waiting on you's amber) and neither is any HUD framing: the Pause is told by two bars, the warning by a short bar, so shape and words say it, not colour */
.notice { align-items: flex-start; border: 1px solid var(--line); border-radius: 8px; display: flex; font-size: var(--text-base); gap: var(--space-2); padding: var(--space-2) var(--space-3); }
.notice[data-notice="pause"] { background: var(--surface-2); color: var(--ink); }
.notice[data-notice="warning"] { color: var(--muted); font-size: var(--text-sm); }
.notice p { margin: 0; text-wrap: pretty; }
.notice b { font-weight: 600; }
.notice-bar { flex: none; margin-top: var(--space-1); }
.notice[data-notice="pause"] .notice-bar { border-inline: 2px solid var(--ink); height: 9px; margin-inline: 3px; width: 7px; }
.notice[data-notice="warning"] .notice-bar { background: var(--muted); border-radius: 1px; height: 3px; margin-top: 7px; width: 10px; }
.band .said { color: var(--muted); font-size: var(--text-sm); margin: 0 var(--space-0_5) var(--space-1); text-wrap: pretty; }
.band .said:empty { display: none; }
.band .queue { align-items: center; display: flex; flex-wrap: wrap; font-size: var(--text-sm); gap: var(--space-1) var(--space-2); margin: var(--space-2_5) var(--space-0_5) 0; }
.band .queue a.open { color: var(--muted); }
.band .queue.retry { margin-top: var(--space-1_5); }
.band .queue.retry + .queue { margin-top: var(--space-1_5); }
.sm { display: inline-block; flex: none; height: 10px; width: 10px; }
.sm[data-state="queue"] { background: var(--purple); border-radius: 2px; }
.band > .more { padding: var(--space-2) var(--space-0_5) 0; }
/* a row sits on Paper, as a list in Linear does: its Standing is its group's head, its mark and its words; the pointer's row takes Surface 2 */
tbody tr[data-state] { background: var(--bg); }
tbody tr[data-state]:hover { background: var(--surface-2); }
.chips button[data-chip] { --h: var(--blue); border-color: var(--line); color: var(--ink); }
.chips button[data-chip="waiting"] { --h: var(--ask); }
.chips button[data-chip="queue"] { --h: var(--purple); }
.chips button[data-chip="shelf"] { --h: var(--gray); }
.chips button[data-chip="pull"] { --h: var(--built); }
.chips button[data-chip="merged"] { --h: var(--ink); }
.chips button[data-chip]:hover { background: color-mix(in oklab, var(--h) var(--wash), var(--bg)); }
.chips button[data-chip][data-on="true"] { background: color-mix(in oklab, var(--h) var(--wash-strong), var(--bg)); border-color: var(--h); }
.wf-nav a[aria-current="page"] { background: var(--accent-bg); }
#cards .stat.limit, #cards .stat.limit b { color: var(--ask); }
#cards .stat.limit b { font-weight: 600; }
#cards .stat.limit span { color: var(--muted); }
.over-mark { background: var(--ask); clip-path: polygon(35% 0, 65% 0, 65% 35%, 100% 35%, 100% 65%, 65% 65%, 65% 100%, 35% 100%, 35% 65%, 0 65%, 0 35%, 35% 35%); display: inline-block; height: 9px; margin-right: 5px; vertical-align: -1px; width: 9px; }
.fleet th { color: var(--muted); font-size: var(--text-xs); font-weight: 500; }
.fleet tbody tr { background: var(--bg); }
.fleet tbody tr:hover { background: var(--surface-2); }
/* a line that needs the person (data-need, GLOSSARY.md: need you) is washed, with its reason and result rows: Fault where its latest Build Failed, Waiting on you's amber otherwise; a Sweep grid's row by its Build's state */
.fleet tbody tr:is([data-sstate="failed"], :is(.fline, .fwhy, .fres)[data-need][data-lstate="failed"]) { --pw: var(--fault); }
.fleet tbody tr:is([data-sstate="handedBack"], [data-sstate]:has(.tmark), :is(.fline, .fwhy, .fres)[data-need]:not([data-lstate="failed"])) { --pw: var(--ask); }
.fleet tbody tr:is(:is(.fline, .fwhy, .fres)[data-need], [data-sstate]:is([data-sstate="failed"], [data-sstate="handedBack"], :has(.tmark))) { background: color-mix(in oklab, var(--pw) var(--wash), var(--bg)); }
.fleet tbody tr:is(.fline[data-need], [data-sstate]:is([data-sstate="failed"], [data-sstate="handedBack"], :has(.tmark))):hover { background: color-mix(in oklab, var(--pw) var(--wash-strong), var(--bg)); }
.fleet :is(th, td).col-act { background: inherit; box-shadow: inset 1px 0 0 var(--line); position: sticky; right: 0; }
.fleet th.col-act { background: var(--bg); }
.fleet tr:not([data-standing]) { --h: var(--gray); }
.fleet tr[data-standing="waiting"] { --h: var(--ask); }
.fleet tr[data-standing="queue"] { --h: var(--purple); }
.fleet tr[data-standing="shelf"] { --h: var(--gray); }
.fleet tr[data-standing="pull"] { --h: var(--built); }
.fleet tr[data-standing="merged"] { --h: var(--ink); }
.fleet td.col-kind small { margin-left: var(--space-1); }
.fleet td.col-base code { display: inline-block; max-width: 11rem; overflow: hidden; text-overflow: ellipsis; vertical-align: bottom; }
.fleet td.col-outcome code { background: none; padding: 0; }
.fleet td.col-links { width: 1%; }
.fleet td.col-links a.act { flex: none; }
.fleet td.col-act { width: 1%; }
/* each action in a slot of its own on every line, all one width: Take over in the first, Give the Go or Stop in the second (no line offers both); what a press said takes a row beneath the line */
.fleet td.col-act .cell { align-items: center; display: grid; gap: var(--space-1) var(--space-2); grid-template-columns: 6rem 6rem; }
.fleet td.col-act button.fact { margin-left: 0; padding-inline: var(--space-2); width: 100%; }
.fleet td.col-act button.fact.take { grid-column: 1; }
.fleet td.col-act button.fact:is(.go, .stop) { grid-column: 2; }
/* the action its Cause's move names: an Ink border and semibold, the one to press, without a fill that would outshout an armed ask */
/* Give the Go on a Session's page is the page's one filled button, as everywhere (The One Filled Button Rule); armed for its second press it takes the fault wash like any action */
.sactions button.fact.go:not([data-armed="true"]) { background: var(--accent); border-color: var(--accent); color: var(--on-accent); font-weight: 500; }
.sactions button.fact.go:not([data-armed="true"]):hover { background: color-mix(in oklab, var(--accent) 88%, var(--ink)); }
.fleet button.fact[data-suggested]:not([data-armed="true"]) { border-color: var(--ink); font-weight: 600; }
.fleet button.fact[aria-disabled="true"] { color: var(--muted); cursor: progress; }
/* a reason row's Give the Go to every Feature with its Cause: a quiet bordered button, as the line's own */
.fleet button.fbatch { background: var(--bg); border: 1px solid var(--line); border-radius: 6px; color: var(--ink); cursor: pointer; font: inherit; font-size: var(--text-xs); min-height: 24px; padding: 0 var(--space-2); }
.fleet button.fbatch:hover { background: var(--surface-2); }
.fleet button.fbatch[data-armed="true"] { background: color-mix(in oklab, var(--fault) var(--wash), var(--bg)); border-color: var(--fault); color: var(--fault); font-weight: 600; }
.fleet button.fbatch:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
/* the notice: where a line a press took off the Fleet went, and Give the Go to undo it, pinned at the foot of the view while the lines scroll, so it shows wherever the press was and moves no line; Paper inside a Hairline, as the spend's fold that also lies over the lines, Fault ink for a fault */
.fleet .fnotice { align-items: center; background: var(--bg); border: 1px solid var(--line); border-radius: 6px; bottom: 12px; display: flex; flex-wrap: wrap; font-size: var(--text-sm); gap: var(--space-1_5) var(--space-3); margin: var(--space-3) 0 0; max-width: 48rem; padding: var(--space-1_5) var(--space-2) var(--space-1_5) var(--space-3); position: sticky; z-index: 4; }
.fleet .fnotice[hidden] { display: none; }
.fleet .fnotice p { flex: 1 1 18rem; margin: 0; }
.fleet .fnotice[data-ok="false"] p { color: var(--fault); font-weight: 500; }
.fleet .fnotice button.fdismiss { background: none; border: 0; color: var(--muted); cursor: pointer; font: inherit; font-size: var(--text-xs); min-height: 24px; padding: 0 var(--space-1); text-decoration: underline 1px; text-underline-offset: 3px; }
.fleet .fnotice button.fdismiss:hover { color: var(--ink); }
.fleet .fnotice :is(button, a):focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
button.fact { background: var(--bg); border: 1px solid var(--line); border-radius: 6px; color: var(--ink); cursor: pointer; flex: none; font: inherit; font-size: var(--text-sm); height: 28px; min-height: 24px; padding: 0 var(--space-2_5); white-space: nowrap; }
button.fact:hover { background: var(--surface-2); }
button.fact:disabled { color: var(--muted); cursor: default; }
button.fact.stop { margin-left: var(--space-2); }
button.fact[data-armed="true"] { background: color-mix(in oklab, var(--fault) var(--wash), var(--bg)); border-color: var(--fault); color: var(--fault); font-weight: 600; }
.fresult { color: var(--muted); font-size: var(--text-xs); max-width: 22rem; white-space: normal; }
.fresult[data-ok="false"] { color: var(--fault); font-weight: 500; }
.sactions { align-items: center; display: flex; flex-wrap: wrap; gap: var(--space-1_5); margin: var(--space-1) 0 var(--space-2); }
.fresult.sresult { margin: 0 0 var(--space-2); max-width: 40rem; }
.fresult[data-ok="false"]::before { background: linear-gradient(45deg, transparent 42%, currentColor 42% 58%, transparent 58%), linear-gradient(-45deg, transparent 42%, currentColor 42% 58%, transparent 58%); content: ""; display: inline-block; height: 10px; margin-right: var(--space-1_5); vertical-align: -1px; width: 10px; }
.fleet tr:is(.fline[data-lstate="failed"], [data-bstate="failed"]) td.col-bstate { color: var(--fault); }
.fleet tr[data-sstate="failed"] td.col-bstate { color: var(--fault); }
/* a Pull request line's facts after its Standing, and the Sweep grid's draft mark before its word */
.fleet td.col-state .pfs { margin-left: var(--space-1_5); }
.fleet td.col-draft .prk { margin-right: var(--space-1_5); vertical-align: -1px; }
.bmark { --bh: var(--gray); background: var(--bh); border-radius: 50%; display: inline-block; flex: none; height: 10px; margin-right: var(--space-2); vertical-align: -1px; width: 10px; }
.bmark[data-bstate="queued"] { --bh: var(--purple); border-radius: 2px; }
.bmark[data-bstate="building"] { --bh: var(--blue); background: conic-gradient(var(--bh) 0 50%, transparent 0); border: 1.5px solid var(--bh); }
.bmark[data-bstate="handedBack"] { --bh: var(--ask); border-radius: 1px; height: 8px; transform: rotate(45deg); width: 8px; }
.bmark[data-bstate="draftOpened"] { --bh: var(--built); border-radius: 0; clip-path: polygon(50% 0, 100% 100%, 0 100%); }
.bmark[data-bstate="failed"] { --bh: var(--fault); background: linear-gradient(45deg, transparent 42%, var(--bh) 42% 58%, transparent 58%), linear-gradient(-45deg, transparent 42%, var(--bh) 42% 58%, transparent 58%); border: 1.5px solid var(--bh); }
.bmark[data-bstate="stopped"] { --bh: var(--gray); background: linear-gradient(var(--bh), var(--bh)) center / 4px 4px no-repeat; border: 1.5px solid var(--bh); border-radius: 0; }
.bmark[data-bstate="paused"] { --bh: var(--gray); background: linear-gradient(90deg, var(--bh) 0 35%, transparent 35% 65%, var(--bh) 65%); border-radius: 0; }
.fleet .fpick { align-items: center; display: inline-flex; gap: var(--space-1_5); }
.fleet .fpick select { background: var(--bg); border: 1px solid var(--line); border-radius: 6px; color: var(--ink); font: inherit; font-size: var(--text-sm); max-width: 16rem; min-height: 24px; padding: var(--space-0_5) var(--space-1_5); }
.fleet .fpick select:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.fleet .shelf { margin: 0 0 var(--space-5); }
.fleet .shelf[hidden] { display: none; }
.fleet .shelf h3 { align-items: baseline; display: flex; flex-wrap: wrap; font-size: var(--text-lg); font-weight: 600; gap: var(--space-1) var(--space-2_5); margin: var(--space-4) 0 var(--space-1_5); }
.fleet .shelf h3 small { color: var(--muted); font-size: var(--text-xs); font-weight: 400; }
.fleet .shelf h3 .clip { max-width: 40rem; }
.fleet tr.fline td.col-bstate .cell { gap: var(--space-1_5); }
/* a Stuck or Costly word goes under the state where the window is narrow, whole, so the state column never pushes the When and Cost columns under the sticky Actions */
.fleet tr.fline td.col-bstate .cell > span { white-space: normal; }
.fleet tr.fline td.col-title { width: 34%; }
.fleet tr.fline td.col-title .clip { min-width: 14ch; }
.fleet tr.fline td.col-title small.fsteps { flex: 0 1 auto; }
.fleet tr.fline td.col-steps { max-width: 0; overflow: hidden; text-overflow: ellipsis; }
.fleet tr.fline td.col-steps small.fsteps { color: var(--muted); font-size: var(--text-xs); }
.fleet tr.fline td.col-title small { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* why a Failed or Handed back Build ended, on a row of its own under its line and on its wash, from the title's column to the end, so the line keeps its 32px: the Cause's label in semibold and the reason in Ink, wrapped to two lines, then the Cause's move in Muted, beside it where it fits and beneath where it does not; the opened Builds hold the reason whole */
.fleet tbody tr.fline:has(+ tr.fwhy:not([hidden])) > td { border-bottom: 0; }
.fleet tbody tr.fwhy { height: auto; }
.fleet tbody tr.fwhy > td { padding: 0 var(--space-2) 7px; vertical-align: top; white-space: normal; }
.fleet tbody tr.fwhy[data-need]:hover, .fleet tbody tr.fline[data-need]:has(+ tr.fwhy:hover), .fleet tbody tr.fline[data-need]:hover + tr.fwhy { background: color-mix(in oklab, var(--pw, var(--ask)) var(--wash-strong), var(--bg)); }
/* the move always on its own line under the reason, so every reason row has one left edge and one shape */
.fleet .whyline { display: flex; flex-direction: column; gap: 1px; max-width: 64rem; }
.fleet .whyline button.fbatch { align-self: flex-start; margin-top: var(--space-1); }
.fleet tbody tr.fline:has(+ tr.fwhy:not([hidden]), + tr.fres:not([hidden])) > td, .fleet tbody tr.fwhy:has(+ tr.fres:not([hidden])) > td { border-bottom: 0; }
/* what a press said, on a row of its own under the line (and its reason) on the line's wash, so a long fault wraps across the row and the line keeps its 32px; a press on its way, and a Stop until its Build ends, carries the Building half ring */
.fleet tbody tr.fres { height: auto; }
.fleet tbody tr.fres > td { padding: 0 var(--space-2) 7px; vertical-align: top; white-space: normal; }
.fleet tbody tr.fres .fresult { display: inline; max-width: 64rem; }
.fresult[data-working="true"]::before { background: conic-gradient(var(--blue) 0 50%, transparent 0); border: 1.5px solid var(--blue); border-radius: 50%; box-sizing: border-box; content: ""; display: inline-block; height: 10px; margin-right: var(--space-1_5); vertical-align: -1px; width: 10px; }
.fresult[data-working="true"] { color: var(--ink); }
.fleet .whyline + .whyline { margin-top: var(--space-0_5); }
.fleet .whyline small, .fleet tr.fline td.col-title .whyline small { white-space: normal; }
.fleet .whyline small.why { -webkit-box-orient: vertical; color: var(--ink); display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; text-wrap: pretty; }
.fleet small.why b, .fleet .said b { font-weight: 600; }
.fleet .whyline small.fmove { color: var(--muted); }
/* the title cell's copy of the reason is for the stacked line only */
.fleet tr.fline td.col-title .whys { display: none; }
.fleet table.builds td.col-outcome { white-space: normal; }
.fleet table.builds td.col-outcome .said { overflow-wrap: anywhere; }
.fleet .untitled { color: var(--muted); }
.fleet .fleetcount { align-items: baseline; column-gap: var(--space-3); }
.fleet .fleetcount .meta { margin: 0; }
button.fclear { background: none; border: 0; color: var(--accent); cursor: pointer; font: inherit; min-height: 24px; padding: 0 var(--space-1); text-decoration: underline; text-underline-offset: 3px; }
button.fclear[hidden] { display: none; }
/* Clear filters among the chips is a link-style button, so a chip's hover wash would drop its Focus Blue below 4.5:1: its hover thickens the underline instead */
.chips button.fclear:hover { background: none; text-decoration-thickness: 2px; }
button.fclear:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.fleet tr.fline .trouble { margin-left: var(--space-1_5); }
button.fopen { align-items: center; background: none; border: 1px solid transparent; border-radius: 6px; color: var(--muted); cursor: pointer; display: inline-flex; flex: none; height: 24px; justify-content: center; padding: 0; width: 24px; }
button.fopen::after { border: solid currentColor; border-width: 0 1.5px 1.5px 0; content: ""; height: 6px; transform: rotate(-45deg); width: 6px; }
button.fopen[aria-expanded="true"]::after { transform: translateY(-2px) rotate(45deg); }
button.fopen:hover { background: var(--surface-2); border-color: var(--line); color: var(--ink); }
button.fopen:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.fleet .buildrun { align-items: center; display: inline-flex; margin-left: -7px; }
.fleet .buildrun .bhit { align-items: center; border-radius: 6px; display: inline-flex; height: 24px; justify-content: center; width: 24px; }
.fleet .buildrun a.bhit:hover { background: var(--surface-2); }
.fleet .buildrun a.bhit:focus-visible { outline: 2px solid var(--accent); outline-offset: 0; }
.fleet .buildrun .bmark { margin-right: 0; }
.fleet .buildrun small { margin: 0 3px 0 7px; }
.fleet .buildrun [data-last] .bmark { outline: 1.5px solid var(--ink); outline-offset: 2px; }
.fleet .buildrun [data-last] .bmark[data-bstate="handedBack"] { outline-offset: 1px; }
.fleet tbody tr.fbuilds, .fleet tbody tr.fbuilds:hover { background: var(--bg); }
.fleet tr.fbuilds > td { padding: var(--space-0_5) var(--space-2_5) var(--space-3) 44px; white-space: normal; }
.fleet table.builds th { border-bottom-color: var(--line); padding-top: var(--space-1); }
.fleet table.builds :is(th, td) { padding-left: var(--space-2); padding-right: var(--space-2); }
.fleet table.builds td:first-child { color: var(--ink); }
.fleet table.builds tr:last-child td { border-bottom: 0; }
.fleet table.builds tbody tr { height: 32px; }
.fleet table.builds td.col-outcome { width: auto; }
/* every opened Feature's Builds share their column widths, as the shelves do, so Started and Cost stand at one x down the page and the reason takes what is left */
.fleet table.builds { min-width: 62rem; table-layout: fixed; width: 100%; }
.fleet table.builds > thead th:nth-child(1) { width: 10.5rem; }
.fleet table.builds > thead th:nth-child(2) { width: 11rem; }
.fleet table.builds > thead th:nth-child(3) { width: 4.5rem; }
.fleet table.builds > thead th:nth-child(4) { width: 8rem; }
.fleet table.builds > thead th:nth-child(5) { width: 4.5rem; }
.fleet table.builds > thead th:nth-child(6) { width: 4rem; }
.fleet table.builds > thead th:nth-child(8) { width: 8rem; }
.fleet table.builds td:is(.col-kind, .col-bstate, .col-base) { overflow: hidden; text-overflow: ellipsis; }
.fleet table.builds td.col-links .cell { flex-wrap: wrap; row-gap: 0; }
/* the latest Build's row rings its state mark, as the run of marks rings the latest */
.fleet table.builds tr[data-last] td.col-bstate .bmark { outline: 1.5px solid var(--ink); outline-offset: 2px; }
.fleet table.builds tr[data-last] td.col-bstate .bmark[data-bstate="handedBack"] { outline-offset: 1px; }
.fleet .same { color: var(--muted); font-style: normal; }
.tmark { --th: var(--ask); background: var(--th); display: inline-block; flex: none; height: 10px; margin-right: 5px; vertical-align: -1px; width: 10px; }
/* Stuck is an hourglass, a shape no Build state has (Paused is two upright bars) */
.tmark[data-trouble="stuck"] { clip-path: polygon(0 0, 100% 0, 58% 50%, 100% 100%, 0 100%, 42% 50%); height: 11px; width: 9px; }
.tmark[data-trouble="costly"] { background: linear-gradient(90deg, var(--th) 0 80%, transparent 80%); border: 1.5px solid var(--th); border-radius: 2px; height: 8px; vertical-align: 0; width: 14px; }
.fleet .trouble { font-weight: 500; margin-left: var(--space-2); white-space: nowrap; }
.fleet td.col-repo { max-width: 0; min-width: 9rem; width: 14%; }
.fleet td.col-repo .clip { color: var(--muted); }
/* the health strip: its switches first, chips at rest as More filters is (a Hairline pill), then the two facts that are no switch, in plain text after a wider gap; need you leads with the largest figure, in Ink beside Waiting on you's amber diamond */
.fleetstrip .stats { align-items: center; gap: var(--space-2) 28px; }
.fleetstrip .ftoggles { align-items: center; display: flex; flex-wrap: wrap; gap: var(--space-1_5); }
.fleetstrip .facts { align-items: baseline; display: flex; flex-wrap: wrap; gap: var(--space-1) var(--space-5); }
button.stat { align-items: center; background: none; border: 1px solid var(--line); border-radius: 9999px; color: var(--muted); cursor: pointer; display: inline-flex; font: inherit; font-size: var(--text-sm); gap: var(--space-1_5); min-height: 24px; padding: 1px var(--space-2_5); }
button.stat b { color: var(--ink); font-weight: 500; }
button.stat.need b { align-items: center; display: inline-flex; font-size: var(--text-xl); font-weight: 600; gap: var(--space-1_5); line-height: 1.25; }
button.stat.need b .held-mark { margin: 0 1px; }
button.stat:hover { background: var(--surface-2); }
button.stat[aria-pressed="true"] { background: var(--surface-3); border-color: var(--surface-3); color: var(--ink); }
button.stat:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.fleetstrip .stat[data-hot] b { align-items: center; color: var(--fault); display: inline-flex; font-weight: 600; }
.fleetstrip .stat[data-hot] b .bmark { margin-right: 5px; }
body:has(#panels[data-view="fleet"]) #cards { display: none; }
.fleetstrip details.spend summary { align-items: center; border-radius: 6px; cursor: pointer; display: inline-flex; gap: var(--space-1_5); list-style: none; min-height: 24px; }
.fleetstrip details.spend summary::-webkit-details-marker { display: none; }
.fleetstrip details.spend summary::after { align-self: center; border: solid currentColor; border-width: 0 1.5px 1.5px 0; content: ""; height: 5px; margin-top: -3px; transform: rotate(45deg); width: 5px; }
.fleetstrip details.spend[open] summary::after { margin-top: 3px; transform: rotate(-135deg); }
.fleetstrip details.spend summary:hover { color: var(--ink); }
.fleetstrip details.spend summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
/* each repo's spend opens beneath the strip, over the lines, so opening it moves nothing */
.fleetstrip .stat[data-stat="spent"] { position: relative; }
.fleetstrip .spend ul { background: var(--bg); border: 1px solid var(--line); border-radius: 6px; left: -10px; list-style: none; margin: 0; max-width: calc(100vw - 24px); min-width: 16rem; padding: var(--space-0_5) var(--space-2_5); position: absolute; top: calc(100% + 4px); z-index: 3; }
.fleetstrip .spend li:last-child { border-bottom: 0; }
.fleetstrip .spend li { align-items: baseline; border-bottom: 1px solid var(--line); display: flex; gap: var(--space-4); justify-content: space-between; padding: 3px 0; }
.fleetstrip .spend li .clip { max-width: 24rem; }
.fleetnote { color: var(--ask); font-size: var(--text-xs); margin: 0 0 var(--space-1); }
.fleetnote code { background: none; padding: 0; }
.sweepgrid { margin: 0 0 var(--space-5); }
.sweepgrid[hidden] { display: none; }
.sweepgrid h3 { align-items: baseline; display: flex; flex-wrap: wrap; font-size: var(--text-base); font-weight: 600; gap: var(--space-1) var(--space-2); margin: var(--space-3) 0 var(--space-1_5); }
.sweepgrid h3 small { color: var(--muted); font-weight: 400; }
.sweepgrid h3 .clip { max-width: 40rem; }
.fleet td:is(.col-draft, .col-checks, .col-release) { white-space: nowrap; }
.fleet .none { color: var(--muted); }
.fleet td.col-title .cell { gap: var(--space-2); }
/* the Fleet's lines: 32px, not 40, on 4px by 8px cells, as the Table's */
.fleet :is(th, td) { padding: var(--space-1) var(--space-2); }
.fleet thead th { padding-block: var(--space-0_5); }
.fleet tbody tr { height: 32px; }
/* each repo's table gives its columns the same widths, so the shelves line up under one another and the title takes what is left */
.fleet .shelf > .scroll > table > thead th:nth-child(1) { min-width: 9.5rem; width: 9.5rem; }
.fleet .shelf > .scroll > table > thead th:nth-child(2) { min-width: 4.25rem; width: 4.25rem; }
.fleet .shelf > .scroll > table > thead th:nth-child(3) { width: 100%; }
.fleet .shelf > .scroll > table > thead th:nth-child(4) { min-width: 6.5rem; width: 6.5rem; }
.fleet .shelf > .scroll > table > thead th:nth-child(5) { min-width: 7rem; width: 7rem; }
.fleet .shelf > .scroll > table > thead th:nth-child(6) { min-width: 6.5rem; width: 6.5rem; }
.fleet .shelf > .scroll > table > thead th:nth-child(7) { min-width: 4rem; width: 4rem; }
/* the Actions hold Give the Go and Take over on one line at most, so every shelf gives them that width and the shelves line up whichever buttons each holds */
.fleet .shelf > .scroll > table > thead th.col-act { min-width: 13.5rem; width: 13.5rem; }
/* one row of column heads for the Fleet: a later shelf keeps its heads for a screen reader and for the widths that line the shelves up, drawn as a hairline */
.fleet .shelf:not([hidden]) ~ .shelf > .scroll > table > thead th { font-size: 0; height: 0; line-height: 0; padding-block: 0; }
.fleet tr.fline td.col-title { width: auto; }
.fleet .shelf h3 { margin: var(--space-3) 0 var(--space-1); }
/* a Build's or a Sweep row's Logbook, pull request and compare are plain links, as the Table's: nothing waits to be pressed there */
.fleet td.col-links .cell { gap: var(--space-3); justify-content: flex-end; }
.fleet td.col-links a.act { border: 0; border-radius: 0; color: var(--ink); font-size: var(--text-xs); gap: var(--space-1); height: 24px; padding: 0; text-decoration: underline 1px color-mix(in oklab, var(--ink) 40%, var(--bg)); text-underline-offset: 3px; }
.fleet td.col-links a.act:hover { background: none; text-decoration-color: currentColor; }
.fleet table.builds tbody tr { height: 28px; }
.fleet table.builds :is(th, td) { padding-block: var(--space-0_5); }
.fleet tr.fbuilds > td { padding: 0 var(--space-2) var(--space-2) 38px; }
/* the filters past the health strip: folded behind one chip, and opened onto a line of their own */
.fleet .fleetfilters > summary { align-items: center; border: 1px solid var(--line); border-radius: 9999px; color: var(--muted); cursor: pointer; display: inline-flex; font-size: var(--text-sm); gap: var(--space-1_5); list-style: none; min-height: 24px; padding: 1px var(--space-2_5); }
.fleet .fleetfilters > summary::-webkit-details-marker { display: none; }
.fleet .fleetfilters > summary::after { border: solid currentColor; border-width: 0 1.5px 1.5px 0; content: ""; height: 5px; margin-top: -3px; transform: rotate(45deg); width: 5px; }
.fleet .fleetfilters[open] > summary::after { margin-top: 3px; transform: rotate(-135deg); }
.fleet .fleetfilters > summary:hover { background: var(--surface-2); }
.fleet .fleetfilters > summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
/* More filters is the row's last item and takes what is left of it, so its menus open beneath its chip and nothing before it moves */
.fleet .fleetfilters { flex: 1 1 12rem; min-width: 0; }
.fleet .fleetfilters[open] > summary { color: var(--ink); }
.fleet .fleetfilters .chips { gap: var(--space-1_5) var(--space-4); margin: var(--space-2) 0 0; }
.fleet .fleetcount { margin: var(--space-2_5) 0 var(--space-1_5); row-gap: var(--space-1_5); }
/* what the run of marks says, on one line under the count: each state's mark and word, the ring, and the keys */
.fleet tr.fres button.fdismiss { background: none; border: 0; color: var(--muted); cursor: pointer; font: inherit; font-size: var(--text-xs); min-height: 24px; padding: 0 var(--space-1); text-decoration: underline 1px; text-underline-offset: 3px; }
.fleet tr.fres button.fdismiss[hidden] { display: none; }
.fleet tr.fres button.fdismiss:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.fleet .fnone .fclear { margin-left: var(--space-2); }
/* a Feature's id is a link to the Tracker, so it carries a faint underline at rest, not colour alone */
.fleet td.col-id a.ext { text-decoration: underline 1px color-mix(in oklab, var(--ink) 30%, var(--bg)); text-underline-offset: 3px; }
.fleet td.col-id a.ext:hover { text-decoration-color: currentColor; }
/* it opens the Tracker in a new tab, so it carries the opens-elsewhere arrow, after the underline */
.fleet td.col-id a.ext { align-items: center; display: inline-flex; gap: 3px; }
.fleet td.col-id a.ext::after { background: currentColor; color: var(--muted); content: ""; flex: none; height: 10px; mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='black' stroke-width='1.6'%3E%3Cpath d='M6 3H3v10h10v-3M9 2h5v5M14 2 7 9'/%3E%3C/svg%3E") center / contain no-repeat; opacity: 0.7; width: 10px; }
.fleet .fleetcount button { padding: 1px var(--space-2_5); }
.outsweep { color: var(--ask); font-size: var(--text-xs); font-weight: 500; margin-left: var(--space-2); white-space: nowrap; }
.prk.merged { background: var(--ink); border-color: var(--ink); border-radius: 50%; }
.prk.closed { background: linear-gradient(135deg, transparent 42%, var(--gray) 42% 58%, transparent 58%); border-radius: 50%; }
.rmark { display: inline-block; flex: none; margin-right: var(--space-1_5); vertical-align: -1px; }
.rmark { background: var(--gray); border-radius: 1px; height: 4px; width: 14px; vertical-align: 2px; }
.rmark[data-release="in-release"] { background: var(--built); }
.rmark[data-release="not-yet"] { background: none; border: 1.5px dashed var(--gray); height: 6px; vertical-align: 1px; }
.rmark[data-release="no-release-branch"] { background: none; border-top: 1.5px solid var(--gray); border-radius: 0; height: 0; vertical-align: 3px; }
#cards .stat:nth-child(2) b { color: var(--built); font-weight: 600; }
#cards .stat:nth-child(3) b { color: var(--ask); font-weight: 600; }
.wm-by-agent { --h: var(--blue); }
.wm-by-nightjar { --h: var(--purple); }
.wm-by-person { --h: var(--ask); }
.lb-is-done { --h: var(--built); }
.lb-is-live { --h: var(--blue); }
.lb-is-handed { --h: var(--ask); }
.lb-is-failed { --h: var(--fault); }
.wm-svg g[class] > a > .wm-box { fill: color-mix(in oklab, var(--h, var(--bg)) var(--wash), var(--bg)); stroke: color-mix(in oklab, var(--h, var(--line)) var(--edge), var(--line)); }
.wm-svg g.wm-own > a > .wm-box { fill: color-mix(in oklab, var(--h) var(--wash-strong), var(--bg)); stroke: var(--h); }
.wm-svg g.wm-off > a > .wm-box { fill: var(--bg); stroke: var(--pending); }
.wm-svg g[class] > a:hover > .wm-box { stroke: var(--h, var(--muted)); }
.wm-svg .wm-on > .wm-box, .wm-svg g[class] > a.wm-on > .wm-box { stroke: var(--ink); }
/* in a forced palette the map takes the system's colours, as its HTML does: boxes on Canvas, words and lines in CanvasText, what is quiet or off in GrayText, the open box in Highlight; the shapes and words still tell who and what */
@media (forced-colors: active) {
	.wm-svg g[class] > a > .wm-box, .wm-svg g.wm-own > a > .wm-box, .wm-svg g.wm-off > a > .wm-box { fill: Canvas; stroke: CanvasText; }
	.wm-svg g[class] > a.wm-on > .wm-box { stroke: Highlight; }
	.wm-name, .wm-state, .wm-miss, .wm-go text, .wm-head, .wm-return-head, .wm-person { fill: CanvasText; }
	.wm-note, .wm-who, .wm-loop, .wm-stage, .wm-off .wm-name, .wm-off .wm-state { fill: GrayText; }
	.wm-flow, .wm-bracket, .wm-return, .wm-head-off, .wm-agent, .wm-nightjar, .wm-person { stroke: CanvasText; }
	.wm-fact-conflict, .wm-fact-red { color: CanvasText; }
}
.lb-standing { background: color-mix(in oklab, var(--h, var(--muted)) var(--wash), var(--bg)); border: 1px solid color-mix(in oklab, var(--h, var(--muted)) var(--edge), var(--line)); border-radius: 8px; padding: var(--space-2) var(--space-3); width: fit-content; }
/* Merged is nobody's move, so it takes no wash: its mark carries the state */
.lb-standing.lb-merged { background: var(--bg); border-color: var(--line); }
.entry.arrived { animation: land 480ms cubic-bezier(0.16, 1, 0.3, 1); }
.tally.pulse { animation: pulse 900ms cubic-bezier(0.16, 1, 0.3, 1); }
@keyframes land { from { opacity: 0; transform: translateY(-8px); } }
@keyframes fade-in { from { opacity: 0; } }
@keyframes pulse { from { outline: 2px solid var(--h); outline-offset: 0; } to { outline: 2px solid transparent; outline-offset: 6px; } }
button, a.act, a.book-link, .wf-nav a, .side a, .entry, .mat button.fold { transition: background-color 120ms ease-out, border-color 120ms ease-out, color 120ms ease-out, text-decoration-color 120ms ease-out; }
.wm-box { transition: fill 150ms ease-out, stroke 150ms ease-out; }
button.fold::before, .next summary::before, .raw > summary::before, .lb-all summary::before, .lost > summary::before, .lost .rest > summary::before, .days > summary::before { transition: transform 150ms cubic-bezier(0.16, 1, 0.3, 1); }
/* The drawer slides in from the right edge and back out to it, faster out than in; the page script empties it only once it is gone (src/browser/feature.ts) */
#feature { opacity: 0; transform: translateX(24px); transition: opacity 120ms ease-in, transform 160ms cubic-bezier(0.4, 0, 1, 1), overlay 160ms allow-discrete, display 160ms allow-discrete; }
#feature[open] { opacity: 1; transform: none; transition: opacity 120ms ease-out, transform 260ms cubic-bezier(0.16, 1, 0.3, 1), overlay 260ms allow-discrete, display 260ms allow-discrete; }
#feature::backdrop { opacity: 0; transition: opacity 160ms ease-in, overlay 160ms allow-discrete, display 160ms allow-discrete; }
#feature[open]::backdrop { opacity: 1; transition-duration: 200ms; transition-timing-function: ease-out; }
@starting-style {
	#feature[open] { opacity: 0; transform: translateX(32px); }
	#feature[open]::backdrop { opacity: 0; }
}
.wf-box.wf-in { animation: panel-in 220ms cubic-bezier(0.16, 1, 0.3, 1); }
@keyframes panel-in { from { opacity: 0.35; transform: translateY(4px); } }
/* Work in flight moves, once per building Feature: the progress ring's arc runs round its track; a card with no ring (no Tickets counted) and a Table row shuttle the running Step's fill instead. Every other building mark stands still, and a Logbook's one loop is the dashed ring round its part in flight */
.ring-run { animation: turn 1.6s linear infinite; fill: none; stroke: var(--blue); stroke-linecap: round; stroke-opacity: 0.8; stroke-width: 2; transform-box: fill-box; transform-origin: center; }
.lb-standing .ring-run { animation: none; display: none; }
:is(.entry.building:not(:has(.ring)), tr[data-state="building"]) .seg.running { animation: shuttle 1.1s ease-in-out infinite alternate; }
@keyframes turn { to { transform: rotate(1turn); } }
@keyframes shuttle { to { background-position: 100% 0; } }
@supports (interpolate-size: allow-keywords) {
	:root { interpolate-size: allow-keywords; }
	:is(.next, .raw, .lb-all details, .lost, .lost .rest, .days)::details-content { block-size: 0; overflow: clip; opacity: 0; transition: block-size 200ms cubic-bezier(0.2, 0, 0, 1), opacity 140ms ease-in, content-visibility 200ms allow-discrete; }
	:is(.next, .raw, .lb-all details, .lost, .lost .rest, .days)[open]::details-content { block-size: auto; opacity: 1; transition: block-size 240ms cubic-bezier(0.16, 1, 0.3, 1), opacity 200ms 40ms ease-out, content-visibility 240ms allow-discrete; }
}
@container board (min-width: 1080px) {
	.mats { align-items: flex-start; flex-direction: row; gap: var(--space-3); }
	.mat { flex: 1 1 0; margin-bottom: 0; min-width: 0; }
	.mat[data-state] { order: 0; }
	.mat[data-folded="true"] { flex: none; margin-bottom: 0; width: 44px; }
	.mat[data-folded="true"] .tab { flex-direction: column; padding: var(--space-1_5) 0; }
	.mat[data-folded="true"] button.fold { order: -1; }
	.mat[data-folded="true"] .tab h2 { writing-mode: vertical-rl; }
	.lines, .mat[data-state="waiting"] .lines { grid-template-columns: minmax(0, 1fr); }
	.clock { text-align: left; }
	/* a column is too narrow for a row's clock beside its title: it stands under the row's line, a waiting row's action after its reason */
	.mat[data-state] .entry, .mat[data-state] .entry:has(> .under) { grid-template-areas: "who" "now" "clock" "under" "eggs"; grid-template-columns: minmax(0, 1fr); padding: var(--space-2) var(--space-2_5) var(--space-2) var(--space-3); }
	.mat[data-state="waiting"] .entry, .mat[data-state="waiting"] .entry:has(> .under), .mat[data-state="pull"] .entry.handed { grid-template-areas: "who" "now" "under" "clock" "eggs"; }
	/* a Mat with nothing in it takes half a column, so the Mats that hold Features get the room */
	.mat:not([data-folded="true"]):not(:has(.entry)) { flex-grow: 0.5; }
	/* a Shelf row's who moves next stands at the end of its date and Go */
	.mat[data-state="shelf"] .entry { grid-template-areas: "who who" "clock now" "eggs eggs"; grid-template-columns: minmax(0, 1fr) auto; }
	.mat .clock { align-items: center; display: flex; flex-wrap: wrap; gap: var(--space-1) var(--space-3); }
	.mat .clock a.act { margin-left: 0; }
	.stepsbar { flex-wrap: wrap; }
	/* a column is too narrow for Pull request's tally beside its name: it takes a line of its own under the head */
	.mat .tab:has(.facts-tally) { flex-wrap: wrap; padding-bottom: var(--space-0_5); }
	.mat .facts-tally { order: 1; width: 100%; }
}
@media (min-width: 1100px) {
	.wf-body { align-items: start; grid-template-columns: minmax(0, 1fr) clamp(20rem, 22vw, 28rem); }
	header > .wf-nav { flex-basis: auto; margin: 0 0 0 auto; }
	.wf-plan { grid-template-columns: minmax(0, 1fr); }
	.wf-plan .wf-side { border-top: 1px solid var(--line); gap: 0 var(--space-8); grid-template-columns: repeat(2, minmax(0, 1fr)); }
	.wf-plan .wf-side > .wf-card { border-top: 0; }
}
@media (min-width: 1800px) {
	body { --gut: 32px; }
}
@media (min-width: 900px) {
	.wf-row { grid-template-columns: minmax(14rem, 1fr) minmax(0, 2.4fr); }
	.wf-row + .wf-row .wf-sum dt { clip: rect(0 0 0 0); clip-path: inset(50%); height: 1px; overflow: hidden; position: absolute; white-space: nowrap; width: 1px; }
	.tx-view { align-items: start; gap: 0; grid-template-columns: minmax(22rem, 1fr) minmax(0, 1fr); }
	.tx-timeline { padding-inline-end: var(--space-4); }
	/* the pane starts at the Transcript's rule, its heading on the Transcript heading's line, rather than 20px above both */
	.tx-pane { border-inline-start: 1px solid var(--line); border-top: 0; margin-top: var(--space-5); max-height: calc(100dvh - 72px); overflow: auto; padding-block: var(--space-2_5) var(--space-2); padding-inline: var(--space-4) 0; position: sticky; top: 0; }
	.cmp { align-items: start; grid-template-columns: repeat(2, minmax(0, 1fr)); }
	.mwin { grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); }
	.mwin > .lead:has(+ .first) { grid-column: 1; }
	.mwin > .lead + .first { align-self: stretch; grid-column: 2; margin-top: var(--space-4); }
}
@media (min-width: 761px) and (max-width: 1179px) {
	.figure:nth-child(3n + 1) { padding-left: 0; }
}
@media (min-width: 1180px) {
	.headline { grid-auto-columns: minmax(0, 1fr); grid-auto-flow: column; grid-template-columns: none; }
}
@media (pointer: coarse) {
	th button, .side a, .trail a, .chips button, .fleet .fpick select, button.copy, button.fold, a.act, button.act, button.fact, button.stat, .fleetstrip details.spend summary, a.open, a.count, button.open, button.close, .criteria summary, .raw > summary, .cost summary, .log summary, .log .out summary, .book summary, .lb-all summary, .wf-views button, .wf-nav a, .tx-list a, .tx-fold summary, .tx-thinking summary, .tx-compare summary, .tx-jumps a, .tx-loops-fold summary, .tx-follow button, .windows button, .fleet .fleetfilters > summary, .openall, .lost > summary, .lost .rest > summary, .days > summary { min-height: 44px; }
	.side a, .chips button { padding-inline: var(--space-3_5); }
	.trail a { line-height: 44px; }
	.side-pick { min-height: 44px; }
	button.fold { height: 44px; min-width: 44px; width: 44px; }
	.define > summary::after { inset-block: -14px; }
	/* the Fleet's strip switches are 44px chips; a line's open button, its marks, its id and the notice's buttons are 44px tall to a finger (a line grows to hold them) */
	button.stat { padding-inline: var(--space-3_5); }
	button.fopen, .fleet .buildrun .bhit { height: 44px; min-width: 44px; }
	.fleet .buildrun .bhit { min-width: 32px; width: 32px; }
	.fleet td.col-id a.ext, .fleet button.fbatch, .fleet .fnotice button, .fleet .fnotice button.fdismiss, .fleet tr.fres button.fdismiss { min-height: 44px; }
	/* an item's short link, a bare issue number, reaches 44px wide to a finger without moving the line */
	.lost .items a.open { position: relative; }
	.lost .items a.open::after { content: ""; inset-block: 0; left: 50%; min-width: 44px; position: absolute; transform: translateX(-50%); width: 100%; }
	.tab { min-height: 44px; }
	dialog.case-file-copy a { align-items: center; display: inline-flex; min-height: 44px; }
	dialog.case-file-copy div { gap: var(--space-4); }
}
/* an issue or pull request link in a card's head or a table cell reaches 24px tall to a finger without moving the line; a link inside a sentence keeps its own line (WCAG 2.5.8's inline exception) */
@media (pointer: coarse), (max-width: 760px) {
	a.ext:not(.act, :is(.md, .wf-sum, .decision) a) { margin-block: -5px; padding-block: 5px; }
	/* a card's id sits right over its title's button, so its reach goes up into the card's padding, not down onto the title */
	.who > b a.ext { margin-block: -9px 0; padding-block: 9px 0; }
}
@media (max-height: 480px), (max-width: 400px) {
	body { height: auto; overflow: visible; }
	#scroll { overflow: visible; }
	/* the navigation scrolls away with the content, as tall as its entries and no taller */
	.side { align-self: start; }
}
@media (max-width: 760px) {
	/* on a phone the Handbook's bar holds the mark without its word, the way back and Contents; the Handbook's own link moves into the popover */
	.hb-side { gap: var(--space-3); }
	.hb-side .mark { font-size: 0; gap: 0; }
	.side a.hb-home { display: none; }
	.side .hb-groups a.hb-index { display: flex; font-weight: 600; margin-top: var(--space-2); }
	.how { inset: 52px 8px auto 8px; width: auto; }
	.prose { padding-top: var(--space-5); }
	.prose h1 { font-size: var(--text-2xl); }
	#top header > .state + .read { margin-left: 0; }
	.fleet tr.fline td.col-title small:not(.why, .fmove) { display: none; }
	/* a Workflows row on a phone: each fact a line, its name in Muted before it */
	.wf-row .wf-sum { gap: var(--space-1); grid-template-columns: minmax(0, 1fr); }
	.wf-row .wf-sum > div { display: grid; gap: var(--space-2); grid-template-columns: 7.5rem minmax(0, 1fr); }
	.wf-row .wf-sum dt { margin: 1px 0 0; }
	body { --gut: 12px; }
	.yrow { grid-template-areas: "who who" "move act"; grid-template-columns: minmax(0, 1fr) auto; padding: var(--space-2_5) 0; }
	.yrow .who { white-space: normal; }
	.yrow .move { white-space: normal; }
	.yrow .act .act:not([aria-label^="Give the Go"]) { padding: 0 var(--space-3) 0 0; }
	.yrow .act { flex-wrap: wrap; justify-content: flex-end; }
	.band:is([data-band="done"], [data-band="running"]) .entry, .band:is([data-band="done"], [data-band="running"]) .entry:has(> .under) { grid-template-areas: "who" "now" "clock"; grid-template-columns: minmax(0, 1fr); }
	.band[data-band="running"] .entry, .band[data-band="running"] .entry:has(> .under) { grid-template-areas: "who" "now" "eggs" "clock"; }
	.band:is([data-band="done"], [data-band="running"]) .clock { flex-wrap: wrap; margin-top: var(--space-1); }
	.mat[data-state] .entry, .mat[data-state] .entry:has(> .under) { grid-template-areas: "who" "now" "clock" "under" "eggs"; grid-template-columns: minmax(0, 1fr); padding: var(--space-2) var(--space-2_5) var(--space-2) var(--space-3); }
	.mat[data-state="waiting"] .entry, .mat[data-state="waiting"] .entry:has(> .under), .mat[data-state="pull"] .entry.handed { grid-template-areas: "who" "now" "under" "clock" "eggs"; }
	.mat .clock { align-items: center; display: flex; flex-wrap: wrap; gap: var(--space-1) var(--space-3); margin-top: var(--space-0_5); text-align: left; }
	.mat[data-state="shelf"] .entry { grid-template-areas: "who who" "clock now" "eggs eggs"; grid-template-columns: minmax(0, 1fr) auto; }
	.mat .clock a.act { margin-left: 0; }
	#cards, #measures-line .stats { gap: var(--space-0_5) var(--space-3_5); }
	/* the compact bar: the mark, then the views, the pages and the links elsewhere in one row that scrolls sideways, never wrapping */
	.side { gap: var(--space-3); }
	.side a { padding-inline: var(--space-2); }
	.side-pages { margin-left: 0; }
	#panels { padding: var(--space-3) var(--space-3) var(--space-10); }
	.scroll table { min-width: 36rem; }
	/* the Table stacks each row as a block: the id before the title, then its Outcome with time and cost at the end, then its Progress and its links, each a line across the phone; the column heads stay as a row of sort buttons */
	.table .scroll table { min-width: 0; }
	.table :is(table, thead, tbody) { display: block; }
	.table thead tr:not([hidden]) { align-items: center; border-bottom: 1px solid var(--pending); display: flex; flex-wrap: wrap; gap: 0 var(--space-3_5); padding: var(--space-0_5) var(--space-2); }
	.table thead tr::before { color: var(--muted); content: "Sort" / ""; font-size: var(--text-xs); }
	.table thead th { border: 0; padding: 0; }
	.table tbody tr.group:not([hidden]) { display: block; height: auto; }
	.table tbody tr.group th { display: block; }
	.table tbody tr[data-state]:not([hidden]) { align-items: center; border-bottom: 1px solid var(--line); display: grid; gap: var(--space-0_5) var(--space-2); grid-template-areas: "id title title title" "out out time cost" "prog prog prog prog"; grid-template-columns: auto minmax(0, 1fr) auto auto; height: auto; padding: var(--space-1_5) var(--space-2); }
	.table tbody td { border: 0; max-width: none; min-width: 0; padding: 0; width: auto; }
	.table tbody td:empty { display: none; }
	.table tbody td:nth-child(1) { grid-area: id; }
	.table tbody td.col-title { grid-area: title; width: auto; }
	.table tbody td.col-time { grid-area: time; }
	.table tbody td.cost { grid-area: cost; }
	.table tbody td.col-outcome { font-size: var(--text-sm); grid-area: out; width: auto; }
	.table tbody td.progress { grid-area: prog; }
	.table td.progress .cell:empty { display: none; }
	.table td.progress { display: flex; flex-direction: column; gap: var(--space-1); }
	.table td.progress:not(:has(.cell:not(:empty))):not(:has(.ra)) { display: none; }
	/* the Fleet stacks each line as a block, not a table that scrolls sideways: the latest Build's state with when it ended and its cost, then the id and title, then the run of marks and the Standing, then the actions; the column heads go, as each line says what it holds */
	.fleet .scroll table { min-width: 0; }
	.fleet .scroll > table, .fleet .scroll > table > tbody, .fleet tr.fbuilds > td, .fleet table.builds, .fleet table.builds > tbody { display: block; }
	.fleet .scroll > table > thead, .fleet table.builds > thead { display: none; }
	.fleet .scroll > table > tbody > tr:not([hidden]) > td, .fleet table.builds > tbody > tr > td { border: 0; max-width: none; min-width: 0; padding: 0; width: auto; }
	.fleet :is(.scroll > table > tbody > tr, table.builds > tbody > tr) > td:empty { display: none; }
	.fleet .scroll > table > tbody > tr:not([hidden]) { align-items: center; border-bottom: 1px solid var(--line); display: grid; gap: var(--space-0_5) var(--space-2); height: auto; padding: var(--space-1_5) var(--space-2); }
	/* the id and the title share one line on a baseline; what is under the title (why it ended, its Steps) takes a line of its own from the line's left edge */
	.fleet tr.fline:not([hidden]) { grid-template-areas: "state state time cost" "id title title title" "steps steps steps steps" "sub sub sub sub" "run run stand stand" "act act act act"; grid-template-columns: auto minmax(0, 1fr) auto auto; }
	.fleet tr.fline > td:nth-child(1) { grid-area: state; }
	.fleet tr.fline > td:nth-child(2) { align-self: baseline; grid-area: id; }
	.fleet tr.fline > td.col-title, .fleet tr.fline > td.col-title > .cell { display: contents; }
	.fleet tr.fline > td.col-title > .cell > .clip { align-self: baseline; grid-area: title; }
	.fleet tr.fline > td.col-title > .cell > :not(.clip, .whys) { grid-area: steps; max-width: none; }
	.fleet tr.fline > td.col-title > .cell > .whys { display: block; grid-area: sub; padding-top: var(--space-0_5); }
	.fleet .scroll > table > tbody > tr.fwhy { display: none; }
	.fleet tr.fline > td.col-run { grid-area: run; }
	.fleet tr.fline > td:nth-child(5) { grid-area: stand; justify-self: end; }
	.fleet tr.fline > td.col-time { grid-area: time; }
	.fleet tr.fline > td.cost { grid-area: cost; }
	.fleet tr.fline > td.col-act { background: none; box-shadow: none; grid-area: act; position: static; }
	/* a stacked line's actions pack from its left edge in the slots' order, no gap kept for a button that is not there; the one its Cause's move names takes the row's spare width */
	.fleet tr.fline > td.col-act .cell { display: flex; flex-wrap: wrap; gap: var(--space-1_5) var(--space-2); }
	.fleet tr.fline > td.col-act button.fact { flex: 0 0 auto; min-width: 6rem; width: auto; }
	.fleet tr.fline > td.col-act button.fact[data-suggested] { flex: 1 1 auto; }
	/* what a press said follows its line as a block of its own, on the line's wash, the line's rule beneath it */
	.fleet .scroll > table > tbody > tr.fres:not([hidden]) { display: block; padding: 0 var(--space-2) var(--space-2); }
	.fleet .scroll > table > tbody > tr.fline:has(+ tr.fres:not([hidden]), + tr.fwhy + tr.fres:not([hidden])) { border-bottom: 0; }
	.fleet .buildrun { margin-left: calc(-1 * var(--space-1)); }
	.fleet .scroll > table > tbody > tr.fbuilds:not([hidden]) { display: block; padding: 0; }
	.fleet tr.fbuilds > td { padding: 0 0 var(--space-1_5) var(--space-4); }
	.fleet table.builds > tbody > tr:not([hidden]) { align-items: center; border-top: 1px solid var(--line); display: grid; gap: var(--space-0_5) var(--space-2); grid-template-areas: "kind kind started started" "state base time cost" "out out out out" "links links links links"; grid-template-columns: minmax(0, 1fr) auto auto auto; height: auto; padding: var(--space-1_5) var(--space-2) var(--space-1_5) 0; }
	.fleet table.builds > tbody > tr > td:nth-child(1) { grid-area: kind; }
	.fleet table.builds > tbody > tr > td:nth-child(2) { grid-area: state; }
	.fleet table.builds > tbody > tr > td:nth-child(3) { grid-area: base; }
	.fleet table.builds > tbody > tr > td:nth-child(4) { grid-area: started; justify-self: end; }
	.fleet table.builds > tbody > tr > td:nth-child(5) { grid-area: time; }
	.fleet table.builds > tbody > tr > td:nth-child(6) { grid-area: cost; }
	.fleet table.builds > tbody > tr > td.col-outcome { grid-area: out; }
	.fleet table.builds > tbody > tr > td.col-links { grid-area: links; }
	.fleet table.builds > tbody > tr > td.col-links .cell, .sweepgrid tr > td.col-links .cell { justify-content: flex-start; }
	.sweepgrid tbody tr:not([hidden]) { grid-template-areas: "title title title title" "repo repo repo repo" "state draft checks release" "links links links links"; grid-template-columns: auto auto auto minmax(0, 1fr); }
	.sweepgrid tbody td.col-repo { grid-area: repo; }
	.sweepgrid tbody td.col-title { grid-area: title; }
	.sweepgrid tbody td.col-bstate { grid-area: state; }
	.sweepgrid tbody td.col-draft { grid-area: draft; }
	.sweepgrid tbody td.col-checks { grid-area: checks; }
	.sweepgrid tbody td.col-release { grid-area: release; }
	.sweepgrid tbody td.col-links { grid-area: links; }
	/* the Overview's Pull request and Merged rows: where the facts and the pull request do not fit beside the title they start the next line together, from the left, not hanging at the right */
	.overview :is(#pull, #merged) li > .end { flex-wrap: wrap; margin-left: 0; row-gap: var(--space-1); white-space: normal; }
	.overview :is(#pull, #merged) li > button.open { flex: 1 1 auto; }
	.split dl div { grid-template-columns: 1fr; }
	/* the loop's table stacks each box as its own block of labelled lines, so nothing sits off-screen */
	.wf-stack table { min-width: 0; }
	.wf-stack :is(table, tbody, td) { display: block; }
	.wf-stack tr:not([hidden]) { display: block; }
	.wf-stack thead { display: none; }
	.wf-stack tr { border-top: 1px solid var(--line); height: auto; padding: var(--space-2) 0; }
	.wf-stack td { border: 0; display: grid; gap: var(--space-2); grid-template-columns: 5rem minmax(0, 1fr); padding: 1px 0; white-space: normal; }
	.wf-stack td::before { color: var(--muted); content: attr(data-label); font-size: var(--text-xs); }
	.wf-stack td:empty { display: none; }
	.wf-stack .wf-cell { min-width: 0; }
	/* a Lost row on a phone: the name and the dollars, what no change prevents, then the share with the change at the line's end, then the bar */
	.lost > summary { grid-template-columns: 12px minmax(0, 1fr) auto; }
	.lost .notyours, .lostbar { grid-column: 2 / -1; grid-row: auto; text-align: left; }
	.lost .share { grid-column: 2; text-align: left; }
	.lost summary .delta { grid-column: 3; justify-self: end; }
	/* a Retro's table stacks: each measure's name across the phone, then Before, After and the change in three columns under the heads, so nothing scrolls sideways */
	.retros :is(table, thead, tbody) { display: block; }
	.retros tr:not([hidden]) { column-gap: var(--space-3); display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); padding: var(--space-1) 0; }
	.retros thead tr { border-bottom: 1px solid var(--line); }
	.retros thead td:empty { display: none; }
	.retros :is(th, td), .retros :is(th, td):first-child, .retros thead :is(th, td) { border: 0; padding: 0; }
	.retros tbody th { grid-column: 1 / -1; min-width: 0; }
	.retros :is(th, td) { min-width: 0; overflow-wrap: anywhere; white-space: normal; }
	/* a change that wraps keeps its triangle on its first line */
	.retros .delta { display: block; }
	.retros .delta .arrow { display: inline-block; margin-right: 5px; vertical-align: 0.05em; }
	.lost .body { padding-left: 0; }
	/* the desktop's cap ends an item's dollars under the row's amount column, which a phone does not have; here they end at the row's edge */
	.lost .body > .items, .lost .rest { max-width: none; }
	.headline { grid-template-columns: repeat(2, minmax(0, 1fr)); }
	.figure, .figure + .figure { padding-inline: 0 var(--space-3); }
	.figure:nth-child(even) { padding-inline: var(--space-3) 0; }
	/* an odd last figure takes the whole row, so no empty cell shows the Hairline's fill */
	.figure:last-child:nth-child(odd) { grid-column: 1 / -1; }
	/* the name keeps room for its words; a long small, such as a kind of rework's share in Builds that did not land, wraps within its column rather than squeezing the name, and the dollars, wrapped over two or three lines, stay on the name's line */
	.ranked li { align-items: baseline; grid-template-columns: minmax(0, 1fr) minmax(0, 11rem); padding-block: var(--space-0_5); }
	/* the bar goes under its name, as wide as the name's column, so a small share draws more than a tick; the dollars stand beside both */
	.ranked .meter { align-self: start; grid-column: 1; grid-row: 2; }
	.ranked .val { grid-row: 1 / span 2; white-space: normal; }
	.ranked .val small { display: block; }
	/* a bar under 5% of the spend would be a stray tick this narrow, so it goes; its dollars are said beside it */
	.lostbar[data-small], .meter i[data-small] { display: none; }
	/* where the dates would crowd, every other one goes */
	.ticks span[data-minor] { display: none; }
	/* the parts' table on a phone: a part a block, its name and state on a line, its Sessions, cost, time and rounds in Muted under it, so nothing scrolls sideways */
	.lb-body .lb-table { overflow: visible; }
	.lb-body .lb-table thead { clip: rect(0 0 0 0); clip-path: inset(50%); height: 1px; overflow: hidden; position: absolute; white-space: nowrap; width: 1px; }
	.lb-body .lb-table :is(table, tbody) { display: block; min-width: 0; }
	.lb-body .lb-table tbody tr:not([hidden]) { border-bottom: 1px solid var(--line); display: flex; flex-wrap: wrap; gap: 0 var(--space-3); height: auto; padding: var(--space-1_5) var(--space-2); }
	.lb-body .lb-table td { border: 0; padding: 0; white-space: normal; }
	.lb-body .lb-table tbody tr::after { content: ""; flex-basis: 100%; order: 1; }
	.lb-body .lb-table td:nth-child(n + 3) { color: var(--muted); font-size: var(--text-sm); order: 2; }
	.lb-body .lb-table td:nth-child(3)::before { content: "Sessions "; }
	.lb-body .lb-table td:nth-child(4)::before { content: "Cost "; }
	.lb-body .lb-table td:empty { display: none; }
}
/* last, so it outranks every rule that moves */
@media (prefers-reduced-motion: reduce) { .chev { transition: none; } .ra { transition: none; } .table tbody tr[data-motion="in"] { animation: none; } .table tbody tr[data-motion="out"] { animation: none; } .dk i { animation: none; } .entry.arrived { animation: fade-in 240ms ease-out; } .yrow.arrived { animation: fade-in 240ms ease-out; } .tally.pulse { animation: none; } #feature, #feature[open] { transform: none; } .wf-box.wf-in { animation: none; } .ring-run { animation: none; display: none; } .wm-run { animation: none; } :is(.entry.building:not(:has(.ring)), tr[data-state="building"]) .seg.running { animation: none; } :is(.next, .raw, .lb-all details, .lost, .lost .rest, .days):is(*, [open])::details-content { transition: opacity 160ms ease-out, content-visibility 160ms allow-discrete; } button.fold::before, .next summary::before, .raw > summary::before, .lb-all summary::before, .lost > summary::before, .lost .rest > summary::before, .days > summary::before { transition: none; } .lost > summary[data-flash] { animation: none; } .mwin[data-drawn] :is(.lostbar i, .meter i) { animation: none; } .mwin[data-drawn] .columns li i { animation: none; } }
`;
