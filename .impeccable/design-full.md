---
name: Nightjar UI
description: A quiet workspace in the register of Linear, Notion and Claude. One content panel inset on a warm neutral canvas, a sidebar of drawn icons, cards on quiet column fields, and state told by a mark's shape and hue and its words. Light, dark, or the machine's scheme, by a switch.
colors:
  light:
    canvas: "#f6f5f3"
    bg: "#ffffff"
    surface-2: "#f7f6f4"
    surface-3: "#eeede9"
    side-hover: "#ecebe7"
    side-on: "#e6e5e0"
    nav-orange: "#c2571a"
    nav-blue: "#2f74b5"
    nav-teal: "#13807a"
    nav-purple: "#8a4fc0"
    nav-green: "#2f8a3e"
    nav-rose: "#c23d6e"
    nav-brown: "#8b5e3c"
    ink: "#262522"
    muted: "#66655f"
    line: "#ebe9e5"
    line-strong: "#dcdad4"
    accent: "#5753c6"
    on-accent: "#ffffff"
    built: "#1d7f52"
    fault: "#be353a"
    ask: "#956a0a"
    pending: "#a3a29e"
    blue: "#337ea9"
    blue-ink: "#306e92"
    purple: "#9065b0"
    gray: "#787774"
    on-fill: "#ffffff"
    code-keyword: "#1f1e1b"
    code-string: "#54534e"
    code-number: "#54534e"
    code-comment: "#5e5d58"
    scrim: "rgba(24, 23, 20, 0.18)"
  dark:
    canvas: "#131312"
    bg: "#1b1b1a"
    surface-2: "#222221"
    surface-3: "#2b2b29"
    side-hover: "#1e1e1d"
    side-on: "#262625"
    nav-orange: "#f0884a"
    nav-blue: "#6aa6e8"
    nav-teal: "#4cc2b6"
    nav-purple: "#b48af0"
    nav-green: "#6cc87c"
    nav-rose: "#f07aa4"
    nav-brown: "#c9a27f"
    ink: "#e6e5e1"
    muted: "#9e9d97"
    line: "#2b2b29"
    line-strong: "#3a3a37"
    accent: "#8f8bf2"
    on-accent: "#131312"
    built: "#4cc38a"
    fault: "#ff6369"
    ask: "#e2b93d"
    pending: "#5f5e5b"
    blue: "#5e9fd1"
    blue-ink: "#71abd7"
    purple: "#9d68d3"
    gray: "#9b9b9b"
    on-fill: "#1b1b1a"
    code-keyword: "#f0efeb"
    code-string: "#c2c1bc"
    code-number: "#c2c1bc"
    code-comment: "#b0afaa"
    scrim: "rgba(0, 0, 0, 0.45)"
typography:
  title:
    fontFamily: "ui-sans-serif, -apple-system, BlinkMacSystemFont, 'Segoe UI Variable Text', 'Segoe UI', Helvetica, Arial, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1.4
  name:
    fontFamily: "ui-sans-serif, -apple-system, BlinkMacSystemFont, 'Segoe UI Variable Text', 'Segoe UI', Helvetica, Arial, sans-serif"
    fontSize: "14px"
    fontWeight: 600
    lineHeight: 1.4
  body:
    fontFamily: "ui-sans-serif, -apple-system, BlinkMacSystemFont, 'Segoe UI Variable Text', 'Segoe UI', Helvetica, Arial, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.45
    fontFeature: "'tnum' 1"
  label:
    fontFamily: "ui-sans-serif, -apple-system, BlinkMacSystemFont, 'Segoe UI Variable Text', 'Segoe UI', Helvetica, Arial, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.4
  code:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.5
rounded:
  hair: "1px"
  mark: "2px"
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "10px"
  panel: "12px"
  pill: "9999px"
  round: "50%"
spacing:
  "0_5": "2px"
  "1": "4px"
  "1_5": "6px"
  "2": "8px"
  "2_5": "10px"
  "3": "12px"
  "3_5": "14px"
  "4": "16px"
  "5": "20px"
  "6": "24px"
  "8": "32px"
  "10": "40px"
type-scale:
  "2xs": "11.5px"
  "xs": "12px"
  "sm": "12.5px"
  "base": "13px"
  "md": "13.5px"
  "lg": "14px"
  "xl": "16px"
  "2xl": "20px"
  "3xl": "32px"
components:
  panel:
    backgroundColor: "{colors.light.bg}"
    rounded: "{rounded.panel}"
  sidebar:
    backgroundColor: "{colors.light.canvas}"
    width: "232px"
  nav-entry:
    backgroundColor: "transparent"
    textColor: "{colors.light.ink}"
    rounded: "{rounded.md}"
    padding: "0 8px"
    height: "30px"
  nav-entry-hover:
    backgroundColor: "{colors.light.side-hover}"
  nav-entry-active:
    backgroundColor: "{colors.light.side-on}"
    textColor: "{colors.light.ink}"
  nav-icon:
    size: "16px"
    textColor: "{colors.light.nav-orange}"
  theme-switch:
    backgroundColor: "{colors.light.surface-3}"
    rounded: "{rounded.lg}"
    padding: "2px"
  theme-switch-on:
    backgroundColor: "{colors.light.bg}"
    textColor: "{colors.light.ink}"
  chip:
    backgroundColor: "{colors.light.bg}"
    textColor: "{colors.light.muted}"
    rounded: "{rounded.md}"
    padding: "2px 12px"
  chip-on:
    backgroundColor: "{colors.light.surface-3}"
    textColor: "{colors.light.ink}"
  action-link:
    backgroundColor: "{colors.light.bg}"
    textColor: "{colors.light.ink}"
    rounded: "{rounded.md}"
    padding: "0 10px"
    height: "28px"
  fold-button:
    backgroundColor: "transparent"
    textColor: "{colors.light.muted}"
    rounded: "{rounded.md}"
    size: "24px"
  mat:
    backgroundColor: "{colors.light.surface-2}"
    rounded: "{rounded.xl}"
    padding: "6px 6px 8px"
  mat-folded:
    width: "44px"
  card:
    backgroundColor: "{colors.light.bg}"
    rounded: "{rounded.lg}"
    padding: "10px 12px"
  list:
    backgroundColor: "{colors.light.bg}"
    rounded: "{rounded.xl}"
  mover-mark:
    size: "10px"
  status-mark:
    rounded: "{rounded.round}"
    size: "14px"
  drawer:
    backgroundColor: "{colors.light.bg}"
    textColor: "{colors.light.ink}"
    rounded: "{rounded.panel}"
    padding: "14px 24px 32px"
    width: "640px"
  move-box:
    backgroundColor: "{colors.light.surface-2}"
    rounded: "{rounded.lg}"
    padding: "10px 14px"
  meter:
    backgroundColor: "{colors.light.surface-2}"
    rounded: "{rounded.md}"
    padding: "6px 10px"
---

# Design System: Nightjar UI

## Overview

**Creative North Star: "The Quiet Workspace"**

A quiet workspace in the register of Linear, Notion and Claude: Linear's frame, Notion's paper greys, Claude's warmth. Every page is one content panel inset on a warm neutral Canvas, with a sidebar of drawn line icons beside it on the same Canvas. Inside the panel, the Board's Mats are quiet column fields, cards and rows sit on Paper, and a Feature's state is told by its mark's shape, its hue and its words, never by a washed region. The platform sans at 13px with tabular figures keeps clocks, costs and tallies still on a live update. The page is light, dark, or the machine's scheme, by a switch at the sidebar's foot.

Colour is wayfinding, not territory. The five state hues and the Indigo accent are the only hues, and they sit on marks, counts and a faint 5% field, so the one region that keeps a full field of its hue is Waiting on you, the person's move. One button is filled, Give the Go; every other action is an outlined button on Paper. Depth is a 1px soft shadow on the panel, a card and a pressed switch; only the drawer is lifted. The page rejects the removed night-shift HUD look (no banner image, glow, corner brackets, grid texture, uppercase tracked labels or coloured left edge), and since December 2026 it also rejects "The Colourful Ledger" it replaced, where each Standing washed the whole region it held.

The same stylesheet (the CSS files in `src/styles/`, joined in `src/ui-style.ts`) draws every page: Today, the Board, the Table, the Overview, the Fleet, Measures and the Survey, the Feature drawer, the Session page, the Logbook page, the Workflows pages and the Handbook. A person who moves from the Board to a Logbook stays in one tool.

**Key Characteristics:**

- One content panel inset on a warm Canvas, a sidebar beside it
- State told by a mark's shape, hue and words, never colour alone
- Quiet fields: Mats on Surface 2, cards and rows on Paper
- One filled button (Give the Go) in the Indigo accent
- 1px soft shadows at most; only the drawer is lifted
- Light, dark or the machine's scheme, by a switch

## Colors

Warm neutral greys in two schemes, five state hues used as marks and faint fields, and one Indigo accent kept for the one filled button, focus, selection and the current place. Every colour is a token on `:root`: the light values first, the dark values under `@media (prefers-color-scheme: dark)`, and the same two sets again, word for word, under `:root[data-theme="light"]` and `:root[data-theme="dark"]` for a held theme (a spec holds the copies equal, and another rejects a literal colour outside `:root`). The frontmatter's `light` and `dark` groups are normative.

Each Mat, band and Table group sets its hue once, through `--h`, and its field, its count and its mark read it. Four mixing strengths are tokens in both schemes: `--tint` (8% light, 12% dark), `--wash` (6%, 9%), `--wash-strong` (10%, 14%) and `--edge` (32%, 40%). A Mat's field is its hue at 5% over Surface 2; a Table group head is `--wash` of its hue over Paper; a count (`.tally`, `.gn`) is a 6px-radius pill on its hue's 14% wash with the figure in the hue drawn 62% toward Ink, at least 6:1 in both schemes.

### Primary

- **Indigo** (`accent`; `on-accent` for words on it): Give the Go, the page's only filled button (6:1 in both schemes; its hover mixes 12% Ink in); the 2px focus ring on every control; text selection (`--accent-bg`, the accent at 20%); the current sidebar entry's icon and the app mark's crescent tile; the Handbook's Read more; the stroke of a hovered or focused Survey candidate. Nothing decorative.

### Secondary

- **Needs-Person Amber** (`ask`): Waiting on you. Its Mat's diamond and its full field while it holds a Feature, the Your move band's mark and count, a Ticket that waits for a person, the Pull request facts that ask for the person, the run header's your move figure and the state chip of a run held until the person acts, and `--ask-bg` (amber at `--tint`), behind a waiting card's help box and the tag of a Tool call a Session's settings refused.

### Tertiary

- **Building Blue** (`blue`; `blue-ink` for text, where `blue` falls under 4.5:1 on dark Paper): Building. Its Mat's half-filled ring, a building Ticket's mark, the live blip, a build's progress ring and running arc, the in-flight part of a Logbook, a running check's words and the run's state word.
- **Built Green** (`built`): Pull request. Its Mat's triangle, built Tickets, a published pull request's flag, green checks, a passed Steps-bar segment, a passed Standing on the drawer's track and the run header's built today figure.
- **Queue Violet** (`purple`): the Queue's rounded square, a Queued Build's mark on the Fleet, and Nightjar's next-mover hexagon and the Workflow map's boxes Nightjar runs, so Nightjar is one hue wherever it acts.
- **Shelf Grey** (`gray`): the Shelf Mat's hollow ring, a draft pull request's folded page, a closed one's struck ring, a Stopped Build's short bar, a Paused Build's two strokes, the Sweep's release marks and a Logbook decision's mark.
- **Fault Red** (`fault`): a failed Feature, red checks, a conflict, failed Steps-bar segments and faults, always with words, and the Measures' money lost or reworked.

### Neutral

- **Canvas** (`canvas`): the window behind the content panel, and the sidebar, which sits on it with no rule of its own.
- **Paper** (`bg`): the content panel, cards, rows, Today's lists, the drawer and every outlined button.
- **Surface 2, Paper Wash** (`surface-2`): the Mats' columns, a Table group head's ground, a hovered row, meters, the drawer's move box, code blocks.
- **Surface 3, Paper Shade** (`surface-3`): the theme switch's track, the run header's state chip, a pressed chip, the `default` pill, inline code.
- **Sidebar Hover and Sidebar On** (`side-hover`, `side-on`): a sidebar entry under the pointer, and a current entry with no hue of its own (a Handbook Article); a view's current entry takes its own hue's wash instead.
- **Sidebar hues** (`nav-orange`, `nav-blue`, `nav-teal`, `nav-purple`, `nav-green`, `nav-rose`, `nav-brown`): one per place in the sidebar, its icon's colour and, at `--nav-wash`, its current entry's field. Wayfinding only: no state is told by them.
- **Ink** (`ink`): text, the Merged disc and the person's next-mover disc. **Muted** (`muted`): secondary text, labels, meta, the sidebar's icons.
- **Hairline** (`line`): every rule and border. **Hairline Strong** (`line-strong`): an outlined button's edge, a card's hover edge and the **?** button's ring. **Pending** (`pending`): the dashed ring of a waiting Ticket, the not-reached and not-needed Steps-bar segments, the dashed edge of a map box the repo turns off.
- **On Fill** (`on-fill`): the check and bang drawn inside a filled mark.
- **Code greys** (`code-keyword`, `code-string`, `code-number`, `code-comment`): the Session page's highlighter, told apart by ink strength, weight and italic (The Code In Greys Rule).
- **Scrim** (`scrim`): the backdrop behind the drawer.

The other mixes are derived, not new colours: `--ask-bg` of Needs-Person Amber, `--accent-bg` of the Indigo accent at 20%, and `--bar`, the Measures and Survey bars and the chart baseline, Ink at 55% into Paper, over the 3:1 a graphic needs in both schemes.

### Named Rules

**The Hue-Plus-Shape Rule.** State colour never travels alone. A Mat's mark differs in form: a hollow ring (Shelf), a rounded square (Queue), a half-filled ring (Building), a diamond (Waiting on you), a triangle (Pull request), a bare check (Merged). A Ticket's mark is a green disc with a check (built), a blue half-filled ring (building), an amber disc with a bang (needs a person) or a dashed ring (waiting). The next mover is a disc (you) or a hexagon (Nightjar). A pull request is an outlined page with a folded corner (draft) or a filled flag on a pole (published). A Build's state on the Fleet is a line glyph: three dots (Queued), an open arc (Building), a return arrow (Handed back), an arrow up out of a line (Draft opened), a cross (Failed), a short bar (Stopped) or two strokes (Paused). A Steps-bar segment is solid (passed), hatched (passed after a retry), broken by a gap (failed), half-filled with a ring (running), a bar inside an amber frame (the Preflight stopped the build), dashed (not reached) or a thin line (not needed). A Standing's words always come with its mark.

**The Marks Carry State Rule.** A Standing is told by its mark, its hue and its words, not by a washed region: Mats are columns on Surface 2 with a 5% field of their hue, cards and rows sit on Paper, a Table row is Paper with its group's head on `--wash`. Only Waiting on you keeps a full field of its hue (its Mat and the Overview's Waiting on you section; Your move keeps the amber on its band's mark and count), as it is the person's move; the Fleet's Failed and Handed back lines and the Measures lead keep their faint wash as the state they report.

**The One Filled Button Rule.** Give the Go is the page's only filled button, in the Indigo accent with `on-accent` words. Every other action is an outlined button on Paper.

**The Both Schemes Rule.** Every text and state mark meets WCAG AA contrast in the light scheme and in the dark one. A new colour is added to every `:root` block, never to one.

## Typography

**Body Font:** ui-sans-serif, -apple-system, BlinkMacSystemFont, 'Segoe UI Variable Text', 'Segoe UI', Helvetica, Arial, sans-serif (the platform's own face)
**Mono Font:** ui-monospace, SFMono-Regular, Menlo, Consolas, monospace

**Character:** The reader's own system face, quiet and tight, so the page feels native on every machine. Numerals are tabular everywhere (`font-feature-settings: 'tnum' 1` on the body), so clocks, costs and counts do not jitter as the page updates live. A heading of 14px or more tightens by -0.01em; nothing is tracked open.

### Hierarchy

- **Title** (600, 16px, 1.4): the run header's repo, a page's heading, Today's section heads and the drawer's Feature title.
- **Name** (600, 14px, 1.4): the app mark's name, a card's heading, a Feature's title on a Fleet shelf (13.5px in a Board card).
- **Body** (400, 13px, 1.45): everything else; secondary lines are 12 to 13.5px in Muted.
- **Label** (500, 12px, 1.4, Muted): a Mat's name beside its mark (600, 13px, Ink), the next-mover word, section and column heads, the run header's facts, meter captions (11.5px). No text a person reads to act on is under 12px. Sentence case, never uppercase, never tracked.
- **Code** (400, 12px, 1.5, mono): code, commands, Tool calls and Transcripts.
- **Read surfaces** set their type a step larger, as they are read rather than glanced at: the Measures tab a 14px body and 13px secondary lines; the Handbook's prose 14px at a 46rem measure.

### Type ramp

The CSS uses only 11.5, 12, 12.5, 13, 13.5, 14 and 16px, plus `1em` headings, and two display sizes kept for the Measures tab's figures: 20px for its headline figures and Flow counts, 32px for its lead's dollars. A spec holds the ramp.

### Named Rules

**The Mono Means Code Rule.** Monospace marks what is typed or logged: a Signal's name, a command, a Tool call, a Transcript. Names, counts, times and costs stay in the sans with tabular figures.

## Layout

The window never scrolls as a whole. From 1100px of window width the body is a two-column grid: the sidebar, a 232px column on the Canvas (12px from the top, 10px from its sides, scrolling on its own if it runs out of room), and beside it the content panel. **The Panel Rule:** every page is one content panel on the Canvas, 8px from the window's top, right and bottom edges, with a 12px radius, a Hairline and the 1px panel shadow; its head (the run header, or a page's trail bar) and its scroll (`#scroll`, which takes the panel's bottom corners) are the panel's two parts, and only the scroll moves. Below 1100px the sidebar becomes a top bar over a Hairline and the panel fills the window with no inset, radius or shadow; at 760px and below that bar is the compact bar (the mark at its left, then the views, Workflows and the links elsewhere in one row that scrolls sideways and never wraps). Below 480px of height or 400px of width (a landscape phone, 400% zoom) the bar and the run header scroll with the content, so the Features stay reachable.

Content fills the panel's width with no cap. The gutter (`--gut`) is 28px, 32px from 1800px and 12px at 760px and below. The UI is a desktop tool, so wide screens give the Board's Mats, the Workflow map and the Logbook more room instead of empty margins. Prose alone keeps a measure: a Step's prompt and a Workflow's line stop at 75ch, a Transcript's words at 72ch, the Measures' ledes at about 70 characters. On the Workflow and Logbook pages a side column grows with the window from 20rem to 28rem beside the main card from 1100px. No view scrolls sideways on a phone: a wide table scrolls inside its own region, with a 36rem minimum. A visually hidden `role="status"` region announces a rise in waiting or failed Features, and a skip link, "Skip to content", jumps to the panel, whose scrolling region is named for the view it holds.

Every padding, margin and gap is a `--space` step, N × 4px as Tailwind counts them (2, 4, 6, 8, 10, 12, 14, 16, 20, 24, 32 and 40px), with the 28px gutter, and every font size a `--text` step (11.5 to 16px, then 20 and 32px), both on `:root` (ADR 0052); a Hairline (1px) and a 3px nudge that sets a mark on a line stay literal; Today's sections stand 40px apart and a stacked Mat's bottom margin is 20px. Interactive controls are at least 24px tall, and 44px under `pointer: coarse`.

**What waits on the person is said first, in every view.** On Today it is the first section, **Your move**. The run header's numbers end with "your move" and its count, in every view: each Feature in Waiting on you and each pull request that asks the person for more than a review (a request for changes, a conflict, red Pull checks), the same set Today's Your move holds, so the header, the section's count and the tab's title never disagree. The stacked Board puts Waiting on you first. The Overview's sections and the Table's groups follow the stacked Board's order: Waiting on you, Building, Pull request, Queue, Shelf, Merged. Only the wide Board keeps the order a Feature moves.

**Today is where the page lands.** A bare `nightjar ui` opens **Today** (`/#today`), whatever view the person used last: one reading column of at most 60rem, its sections 40px apart, each a 16px, 600 head 8px above its list, in the order a person who comes back asks their questions. Before the first section, while the run is paused or a usage window is nearly full, come the **notices**, the one place the page says them: a Pause as a Paper Wash box on a Hairline with an 8px radius, led by two bars, in Ink 13px with "Paused." in 600 and then the core's words (`runBanners`); a warning as a quieter line on Paper in Muted 12.5px, led by one short bar, headed "Nearly at a limit." or "Past your plan." in 600. A notice takes no hue: its shape and its words say what it is. **Your move**, **Running** and **Done since you left** are flat rows (The Flat Rows Rule): no box, radius or shadow round a list, a Hairline between rows, Surface 2 on hover. Your move groups its rows by Cause only at two rows or more; its actions are quiet text buttons that show on hover or focus, Give the Go filled. With nothing there it says "Nothing needs you." in Muted. Done lists, newest first, every Feature whose pull request opened or merged inside the window, each with its Standing's mark beside its words, at most 8 and then one link to the Table; its head says the window ("Done since 6:02 PM", "Done today" on a first visit). A Feature shows in one section only, and Done's count still counts a pull request that sits in Your move ("2 pull requests opened (1 in Your move), 2 merged"). Running holds each build in flight as a row, then a line for what the run is doing where no row says it, then the Queue after its violet square. The window moves on by itself: back after half an hour or more, it starts when the person left; back sooner, it stays. Each live event redraws Today with the other views.

The tab says who waits: its title leads with the your move count ("(2) nightjar · o/app"), and its icon, a crescent tile drawn from the page's own tokens, carries an amber dot while that count is above zero.

**The Board is for triage.** It holds six Mats, one per Standing, in the order a Feature moves: Shelf, Queue, Building, Waiting on you, Pull request, Merged. That is their order in the source, so Tab and a screen reader meet them left to right. The Board is a size container (`board`): from 1080px of Board width the Mats stand side by side, 12px apart, an empty Mat growing at half the rate of one that holds Features and a folded one 44px wide; below it they stack 20px apart in the order that puts what needs the person first, Waiting on you, Building, Pull request, Queue, Shelf, Merged, by CSS `order` alone. Each Mat holds its cards in a one-column grid, 6px apart.

**The Table is for comparing**: one 40px line per Feature under a 32px group head per Standing (its name a fold button, its hue at `--wash`), no cell wraps, the title cut with an ellipsis (the whole text in its `title`), time and cost right-aligned (The Quiet Table Row Rule). **The Overview** is a section of plain lines per Standing, Waiting on you first, under a 13px, 600 heading led by the Mat's mark and its count; only Waiting on you's section keeps its full field. **The Fleet is for the Builds**, read by their Features: a shelf per repo, one 32px line per Feature in the Table's style (see Fleet).

The sidebar says where a person is needed before they press anything: Today's entry carries the Your move count beside Waiting on you's amber diamond, the Fleet's the Features to look at, each count in Ink at the entry's right and nothing at zero. A run that builds in more than one repo adds **Repos** between the views and Workflows. The Session page, the Logbook page and the Workflows pages share the sidebar and the panel; the Handbook keeps the panel with a sidebar of its own.

## Elevation & Depth

Soft and nearly flat. Surfaces are told apart by tone first (the Canvas, Paper, Surface 2 and Surface 3) and a 1px Hairline; three things take a 1px-offset soft shadow with their Hairline, and one is lifted.

### Shadow Vocabulary

- **Panel** (`--shadow-panel`: `0 1px 3px` of warm Ink at 4%; black at 30% in the dark scheme): the content panel on the Canvas.
- **Card** (`--shadow-card`: `0 1px 2px` of warm Ink at 5%; black at 30% dark): a Board card, an outlined button and the pressed theme button.
- **Lifted** (`--shadow-pop`: a 1px ring at 5%, then `0 4px 8px` at 6% and `0 16px 40px` at 14%; a white 6% ring and black 30% and 50% in the dark scheme): the Feature drawer, the How this works box, and a card while it glides between Mats on a live event.

Three other `box-shadow`s are not elevation: the expanding ring on the live blip dot, a pulse; an inset 1.5px Paper ring that parts a building mark's half-fill from its rim; and an inset 1px Hairline that rules the Fleet's sticky Actions column off from the row it scrolls over. Nor is the fade at a map's clipped edge, a mask on the scrolling region.

### Named Rules

**The Soft Depth Rule.** The content panel, a card and a pressed theme button take one 1px-offset soft shadow with their Hairline; a Mat, a list, a row, a box and a fold take none; only the drawer, a panel of its own inset 8px from the window's edges, is lifted.

## Shapes

Soft, small radii on one scale. The content panel, the drawer and the How this works box are 12px; a Mat and a Today section are 10px; a card, the drawer's move box, a Logbook or Workflow page's card, the Survey's candidate card and the theme switch's track are 8px; controls (sidebar entries, outlined buttons, chips, the fold button, the run header's state chip, a count pill, meters, code blocks, tool-call lines, the help box) are 6px; inline `code` and the Table / Map switch's buttons 4px; Steps-bar segments 2px. Pills (9999px) are kept for tags: the refused tag, the `default` pill. The **?** button, Ticket marks and the person's mover disc are circles; Nightjar's mover is a hexagon; a Mat's mark takes its Standing's shape. The 10px state marks of a Build and of Stuck and Costly round their corners by 1 or 2px, so a square reads as a mark and not a box; these are part of a mark's shape, outside the radius scale.

Rules and borders are the 1px Hairline, the Hairline Strong of an outlined button and a hovered card, Waiting on you's amber edge (`--edge`) round its Mat while it holds a Feature, and the Pending rule of what is not reached. A mark or a Steps-bar segment draws its own 1 to 1.5px ring in its state's hue, dashed for waiting, not reached and a draft: the ring is part of its shape, never a container's edge. No card, row or box has a coloured left edge.

## Components

Native and restrained: every control is the platform face on Paper, a text button or an outlined button, and a hover is one tonal step, never a colour. Focus is a 2px Indigo outline, 1px offset, on every control.

### Navigation

One sidebar on every page, drawn by one function given the page it is on, so a person reading a Logbook can still go to any view. It is one `nav` landmark, after the skip link and before the panel. In source order: the mark (the app icon's crescent cut from an 8px-radius tile in the accent, 20px, beside "nightjar" at 14px, 600); the views under no label (Today, Board, Table, Overview, Fleet, Measures, Survey), each a link to its view's own URL (`/#today` … `/#survey`), so a view can be bookmarked and Back returns to the last one; then, only when the run builds in more than one repo, **Repos** (the one labelled section, 12px, 500 Muted), each repo's name with its need-you count, opening the Fleet filtered to it, a long list scrolling in its own section and a native select below 1100px; then Workflows; and at its foot the Tracker and pull requests, led away by the opens-elsewhere mask and read as "opens in a new tab", over the theme switch. The Handbook (`/handbook`) has its own sidebar on the Canvas: the way back first, then the Articles by group.

An entry is 30px high (44px on touch), 8px side padding (14px on touch), 6px radius, 10px between its icon and its words, in Ink; hover steps to Sidebar Hover in 120ms; the current entry (`aria-current="page"`) is on a wash of its own hue at 500, its words in Ink. Each entry carries a 16px line icon on one 1.5 stroke, drawn as a CSS mask in its place's hue (The Drawn Icon Rule); the same icon in the same hue marks the place wherever it is named (the open view's head in the run header, a trail's start, How this works, a link to a pull request or the Tracker), so the markup stays the entry's words; no emoji or glyph stands in for an icon. The sidebar has no collapse button and no rule of its own; only the window's width changes its shape.

**Theme switch.** The sidebar's foot holds one segmented switch (The Theme Switch Rule): a Surface 3 track, 8px radius, 2px padding, 2px gaps, holding System, Light and Dark as 24px icon buttons (14px icons, 6px radius), each with its word for a screen reader; the pressed one is on Paper with the card shadow in Ink. System follows the machine's scheme; the others hold one, kept in the browser as `nightjar-theme` and set by the head's one script (`src/browser/theme.ts`) before the body is drawn.

### Buttons

- **Give the Go** (filled): the accent with `on-accent` words and edge, 28px high, 10px side padding, 6px radius, 12.5px at 500; hover mixes 12% Ink into the accent. The only filled button on any page.
- **Outlined** (`a.act`, `button.act`, the Fleet's `button.fact`): Paper, a Hairline Strong edge, the card shadow, Ink at 12.5px 500, 28px high (24px at least), 6px radius; hover steps to Surface 2 in 120ms. A suggested action on the Fleet takes an Ink edge and semibold words, never a fill.
- **Plain** (`a.act.plain`): an underlined text link, 12px Ink, its underline Ink at 40% turning full on hover; used for Open pull request under a Pull request card.
- **Quiet row actions**: text buttons at the right of a Today row, at opacity 0 until the row is hovered or holds focus (so Tab still reaches them), always shown under `hover: none`.
- **?** (`.how-open`): a 28px round button, a Hairline Strong ring, Muted ? at 600, ending each view's and page's head; it opens How this works (`.how`), a 360px box on Paper with the lifted shadow (The Help Not Legends Rule).

### Mat

One Standing's Features: a column on Surface 2 with a 5% field of its hue, 10px radius, 6px padding (8px at its foot), no edge and no shadow. Its head is a line at least 28px tall: a 10px mark in the Standing's hue and shape, the name (13px, 600), its count as the Standing's pill, and the fold button at the right. The sentence that says what puts a Feature there ("Has the Go. Waits for a free Slot.") is for a screen reader only. Then its cards, 6px apart; with none, a Muted line on its field says why. Waiting on you, while it holds a Feature, takes its hue at `--wash-strong` over Paper and an amber edge at `--edge`, the one full field on the Board. Its head also counts the Features handed back with their pull request open (`p.also`, the amber diamond), which stand in Pull request.

### Fold

Every Mat folds. The fold button is 24px square (44px on touch), 6px radius, with a 1.5px chevron in Muted that points down while the Mat is open and right while it is folded (`aria-expanded`); inside a Mat it has no edge and steps to Surface 3 on hover. A folded Mat keeps only its head; as a column it narrows to 44px, its name set vertically. Merged starts folded; the browser keeps what the person chose for each Mat, so a live update never reopens one. A Mat folded by hand moves to its new place in 260ms (The Quiet Motion Rule).

### Card

One Feature in a Mat (`.entry`): Paper, a Hairline, 8px radius, the card shadow, 10px by 12px padding, its Hairline turning Hairline Strong on hover. It reads: its id (12px Muted) inline before its title (13.5px, 600; "title not read yet" in Muted at 400 where the page has not read one), a button that opens the drawer, underlined at rest in Ink mixed 40% into Paper, 3px below; its time and cost or its action at the card's end; then what it says, its Tickets' marks and count and its Steps bar under it. A card does not repeat its Mat: no "On the Shelf", "Queued" or "Building" word. A building card leads with the Ticket alone ("Ticket #3 (2 of 3)", beside the progress ring), the Ticket's title under it, and names every stage of its Steps bar under its segment in 11.5px Muted, the running one in Blue Ink at 500 with "now" after it; a Feature with a Workflow names its Steps under the bar, each led by its Logbook mark. A waiting card says what it stopped on (the recorded reason's first line, in Ink at 500, 12.5px, cut past 160 characters, the whole under a **Full reason** fold), then its move (its Next step's first line, else one plain sentence from what the page knows), then its action; its `what to do` toggle opens a 6px help box on `--ask-bg`. A Pull request card is two lines (The Two Line Pull Request Rule); a card whose Feature waits on a Blocking Feature carries one Muted "Waits on Feature #471" line (The Waits On Line Rule). Its full facts are in the drawer.

### Next-Mover Mark

Who moves next, on every row but a Merged one, as a 10px mark and a 12px Muted word 5px beside it: a solid Ink disc and "you", or a Queue Violet hexagon and "Nightjar". A screen reader hears "Moves next: You" (or "Nightjar") instead. It sits at the end of a Board row's second line, at the top right of a row on Today, and in the Table after the Standing's word, the mark alone. The drawer repeats it larger.

### Status Mark

14px, circular, one per Ticket, the Hue-Plus-Shape forms above. Waiting is a dashed 1.5px Pending ring. Building now's stepper in the drawer uses the same 14px marks; the drawer's track uses 12px ones.

A build in flight leads its row's Building word, and the Logbook's Building now line, with a progress ring: a 14px ring whose Building Blue arc runs clockwise from the top by its Tickets built out of all (2 of 3 is two thirds round), over a track of Building Blue mixed into Paper by `--edge`. The ring is the measure, never fuller than the count, and says it in its label ("2 of 3 Tickets built"). A build with no Tickets has no ring, and the Logbook falls back to the half-filled mark. A Mat's head keeps the half-filled ring: it marks the Standing, not one build.

### Steps Bar

One 18 by 8px, 2px-radius segment per stage of a Feature's latest build (Tickets, Steps, Review, Review rounds, Pull checks, Feedback), 2px apart, in an `<ol>` beneath the Tickets on a card and in the Table's Progress cell. It keeps the Hue-Plus-Shape Rule. Each segment's `title` and a visually hidden text name the stage, its state, its Sessions and their cost. On the card of a build in flight each segment stretches to its stage's name, set under it in 11.5px Muted ("Preflight", "Tickets", "Steps", ...), 10px apart, wrapping to a second row where the card is narrow; the running stage's name is Blue Ink at 500 with "now" after it. How this works, the view's **?**, names the forms; no legend sits on the page.

### Chips and Table

Chips are 24px-tall, 12.5px outlined buttons on Paper with a Hairline and a 6px radius, in Muted, stepping to Surface 2 on hover; the pressed chip is on Surface 3 in Ink at 500, `aria-pressed`. A chip that names a Standing washes in its hue on hover and, pressed, takes `--wash-strong` and the full hue as its edge. A Muted line says `Showing n of m Features` while a filter is on, with Clear filters after it.

The Table groups its rows by Standing in the stacked Board's order: each group a 32px head (`tr.group`) on its hue's `--wash`, a Hairline under it and 12px of Paper above it, whose name is a fold button (`.gfold`) with a 6px chevron that turns 90° in 180ms, followed by its count pill. A row is Paper, 40px, a Hairline under it, Surface 2 on hover, and says nothing its group's head says (The Quiet Table Row Rule): its Standing's mark (`.gm`) leads its title only while a column's sort hides the heads; Waiting on you's Answer or Give the Go is the one control at rest; the pull request and Logbook links lie over the row's end on a Surface 2 fade, shown on hover or focus and always under `hover: none`. Column heads are 12px Muted buttons that turn Ink when sorted, with a rotated-border chevron. A rule that sets `display` on a row carries `:not([hidden])` (The Hidden Row Rule).

### Fleet

The Fleet is a roster of the Features in play, one line per Feature on its repo's shelf; a settled Feature (its draft opened or merged) has left it for the Board, the Table and Measures. A Build's state is a 10px line glyph and its word at the start of its cell, in its own hue and shape, so hue never tells it alone, and a filled shape is left to the Standings (the Marks table in DESIGN.md lists every mark): Queued three dots in a row in Queue Violet, Building an open arc (a ring with a quarter gap) in Building Blue, Handed back a return arrow in Needs-Person Amber, Draft opened an arrow up out of a line in Built Green, Failed a cross with no ring in Fault Red, Stopped a short filled bar in Shelf Grey (9px by 4px, a stop button's shape, so it never reads as Costly's wide bar) and Paused two upright strokes in Shelf Grey, so a Pause never reads as a person's Stop. Merged's Standing mark is a bare check in Ink, never the "you" mover's disc. A Failed Build turns only its state cell Fault Red; its reason stays Ink. A Feature's line is 32px: its latest Build's state, led by a 24px button with a Muted chevron that opens its Builds and points down while they show (`aria-expanded`); its id as the Tracker link, with a faint Ink underline at rest so it is not told by colour alone, and the opens-elsewhere arrow, as it opens a new tab (a screen reader hears "opens in a new tab"); its title as the link to its Logbook, at least 14ch wide before anything beside it takes room, or "title not read yet" in Muted where neither its Build nor the Tracker has given one, never the id a second time; the Workflow Steps of a Building Build folded to the one it is on ("lint-fix, Step 1 of 3", its mark first, each Step's standing in the `title`), in the Standing cell where that is blank and under the title where it is not; after the title, else, the latest Build's kind and ordinal ("Feedback round, 4th Build", hidden below 760px), and nothing for a first Build from the Go; Its Builds, the run of marks: up to 12 Build marks oldest first, one for a Feature with one Build, each centred in a 24px link box that opens the Logbook at that Build and is out of the Tab order (the opened Builds hold the same links), "n earlier" in Muted before them when there are more, the latest underlined 1.5px in Ink and named "the latest" in its label beside its ordinal, kind and state; its Standing, blank where it says what the state says already (a Queued Build in the Queue, a Building one in Building); When, how long ago the latest Build ended for one that ended today (counted in the browser, the day and time in its `title`), the day and time for an earlier one, or "running 20m 05s" while it builds; the cost of all its Builds, blank for a Feature with only a Queued Build and a Muted "—" ("not known until its first Session ends") for one building with nothing on its ledger and no estimate yet, never "$0.00"; and Actions.

A line whose latest Build Failed or was Handed back keeps its 32px and has a reason row beneath it on the same wash, from the title's column to the end: the Cause its Logbook recorded in semibold ("Machine problem:", "Stranded:", "Check failed:"), the reason in Ink clamped to two lines (a Review's first Open issue for a Build handed back for its Review), then the Cause's move in Muted ("Fix what failed on the machine that ran Nightjar (its setup, git, signing or the sandbox), then give the Go again."), always on a line of its own beneath the reason, so every reason row has one left edge. Where more than one Feature in play shares the Cause and each offers Give the Go, the row ends with a 24px outlined button, "Give the Go to the 2 Features with this Cause", which asks as a line's own buttons do and gives the Go to each in turn; the notice says how each went. A Build no entry ended and no live process holds reads as Stranded. The Cause is never guessed from the reason's words; a reason with no Cause recorded is said alone. Where a line stacks, the reason row goes and the same words sit in the line between its title and its buttons. An opened line shows its Builds beneath it, newest first, as a nested table of 28px rows inset under the line on Paper, its columns at fixed widths shared by every opened Feature (Build 10.5rem, State 9rem, Base 4.5rem, Started 8rem, Time 4.5rem, Cost 4rem, Links 8rem, the reason the rest, at least 12rem, the table scrolling sideways below that), the latest Build's state mark underlined as in the run: the Build's kind ("From the Go", "Pull-check fix", "Conflict fix" or "Feedback round") with "4th Build" in Muted beside it, its state, its base branch in `code`, when it started, its time ("<1m", "3m 20s" under ten minutes, "41m", "1h 02m", the seconds in its `title`), its cost, what it is doing now (the running Session's last tool call, in `code`) or why it ended, its Cause first and the reason whole, wrapped, and its links (the Logbook at that Build, the draft pull request on the newest Build that shows it and on no older one, and the branch's compare view while it builds) as plain underlined links. A reason an older Build repeats is said once, by the newer: the older says "Same reason as the 6th Build" in Muted, the whole reason in its `title`. A running Build's time is counted by the browser, as the Table's is. A repo with no Build has no shelf; a Fleet with none says "no Builds yet" in Muted.

The Fleet puts the Features that need the person first, by each Feature's latest Build, those spending money now first: Costly, Stuck, then Failed, Handed back and the rest that wait on the person; then Building, Queued, then the rest, the latest to begin first in each (the Queued in the Queue's order); the shelves follow, the repo with the worst trouble first. A Building Build is **Stuck** once it has written no Logbook entry and no Transcript line for 10 minutes, and **Costly** once its running work has passed 80% of its cap, the Session in flight estimated from its Transcript; the person sets both (`stuckMinutes`, `costlyShare`) in their own config. Each says so after the state's word, in a 10px mark of its own shape in Needs-Person Amber and its word in Ink at 500, so the hue never tells it alone: Stuck an hourglass, a shape no Build state has (Paused is two upright strokes), Costly a bordered bar filled to four fifths. A Stuck or Costly line gets a reason row as a Failed one does: "Stuck: nothing written to its Logbook or its Transcript for 10 minutes or more" with "Open its Logbook to see what it did last, and Stop it if it hangs.", and "Costly: about $12.60 of its $15.00 cap (84%), the Session in flight estimated from its Transcript" with "Stop it now, or let it run on: at its cap Nightjar hands it back to you." A Building line's cost adds the Session in flight, estimated from its Transcript, marked `~$13.85`. A Build both Stuck and Costly shows both and ranks as Costly. Their words name them, so they need no Key; their tooltips hold no clock time, so the page does not change between events.

The Fleet spans every repo the person's run builds in, the Home repo and each repo recorded in `~/.nightjar/repos.json`. Each repo's shelf names it, cut with an ellipsis and whole in its `title`, and says "missing" in place of its spend when its folder is gone; each line links its title to its Feature's Logbook in its own repo, and each mark of its run to that Logbook at its Build (another repo's at `/features/<id>?repo=<name>`, read from the root the run recorded for it), and its compare view to that repo's own Code host; a repo whose .factory/ cannot be read names its Feature in plain text and its marks link nowhere. The health strip opens the Fleet. First its switches, in a group, each a chip at rest as More filters is (a Hairline pill, 12.5px Muted label, Ink figure at 500, Surface 3 while pressed, 44px tall to a finger): to look at, which leads with the strip's largest figure, 16px semibold Ink beside Waiting on you's amber diamond while it is above zero; building now; and queued. Pressed together they add up: a line shows when it is any pressed switch's. Then, after a wider gap and in plain text, the two facts that are no switch: failed in the last 24 hours, its figure Fault Red at 600 beside Failed's mark while it is above zero, and spent today across repos, plain text with one repo, else a native `<details>` whose summary is the dollars and a chevron that turns; open, it lists each repo with its spend beneath the strip on Paper inside a Hairline, so opening it moves nothing, and Escape or a click anywhere else closes it, the one that spent most first, a missing repo saying "missing". It counts Features, each by its latest Build, as the lines do; to look at counts the Features whose line is washed (GLOSSARY.md: To look at: those that wait on the person as Today's Your move counts them, a Failed one not back in the Queue, a Stuck or Costly one; where the page cannot place a Feature, a Failed, Handed back or Stopped Build), its wash Fault Red for a Failed Build and Needs-Person Amber otherwise, and the sidebar's Fleet entry carries the same count beside the amber diamond, its words in its `title`. On the Fleet the run header's own numbers are hidden, so the strip's spend across repos is the one dollar figure on screen. A repo that cannot be listed gets a line in Needs-Person Amber under the strip.

Under the strip, on a baseline, the count ("9 Features in play" in Muted: Builds are not counted, as nothing acts on them), then Show every Feature's Builds, a chip whose words turn to Hide every Feature's Builds while every line is open; the Repo menu, where the Fleet lists more than one repo; the Showing line and Clear filters while a filter is on; and last More filters, a chip with a chevron that takes what is left of the row and opens beneath itself the Started range (Any time, Last hour, Last 24 hours, Last 7 days), Feature (an untitled one as "#280 (title not read yet)"), Base and Sweep menus, each a native select with a Muted 12.5px label and a 6px-radius control that takes the page focus ring, so opening it moves nothing before it. At the foot of the Fleet, sticky 12px above the view's bottom edge so it shows wherever the press was and moves no line, the notice, hidden until a press takes its line off the Fleet or a reason row gives the Go to several: Paper inside a Hairline, 12.5px, "Taken over #275, Saved filters v2. It left the Fleet and waits on you on Today." (Today a link), an outlined Give the Go that undoes it in one press (`aria-disabled` while it is on its way), and Dismiss as a Muted underlined button; it stays until dismissed or the next press, never on a clock, and the page's live region says it. No line explains the marks or the keys (j, k, o, g, t, s): How this works, the view's **?**, does (ADR 0045). The menus and the switches combine with each other; a Feature whose latest Build is in a Slot, or Queued for one, is current, so no time range hides it. A shelf whose every line is hidden goes, its heading with it; with every line hidden, "No Feature matches these filters." stands where the lines were, with Clear filters beside it. While any filter is on, a Muted "Showing 2 of 6 Features" line says so, with a "Clear filters" chip after it. The choices and the opened lines live in local storage and are applied again after each live swap; a repo, Feature or base that the Fleet no longer lists is dropped. j and k (or the arrows on a line's open button) move focus to the next or previous line shown, onto its open button, o opens or closes it, and g, t and s move onto its Give the Go, Take over or Stop and ask, the same key again pressing it, so a line is three stops to Tab through and its marks none.

The Fleet's last column, Actions, holds the buttons a Feature's line offers, each acting on its latest Build: **Stop** on a Building Build (a Build is Building only while its run is alive); **Give the Go** on a Failed, Handed back, Stopped or Paused Build whose Feature has no Go and has no Build in a Slot; and **Take over** on a Queued, Building, Failed or Draft opened Build. The Builds beneath a line have no Actions, and Give the Go and Take over never show on a Feature that has merged. Each button's `title` says what it does in a sentence, and its label names the Feature by id and title. Each is a native button in the page's outlined style (Paper background, one Hairline, 6px radius, 12.5px Ink, 28px high and 24px at least) in a 6rem slot of its own on every line, each filling its slot, Take over in the first and Give the Go or Stop in the second (no line offers both), so a press lands where the same button stood on the line above; the one the line's Cause names in its move (Give the Go for most, Take over for Out of reach, Stop on a Costly Build) has an Ink border and semibold words; pressed by the person and never by the page; the column is absent where the page has no Tracker to write to. The column sticks to the table's right edge, on its line's background behind a Hairline, so Stop stays in view while the table scrolls sideways on a narrow window. Every action asks for a second press: the first turns the button to "Stop it?", "Give the Go?" or "Take it over?" in Fault Red at 600 on a Fault Red wash, and the button's label adds how to answer ("Press again to stop it, Escape to keep it running"); Escape, a click elsewhere or focus moving to another control call it off, never a clock. A press marks the line's buttons `aria-disabled`, so focus stays on the one pressed (and comes back to it, or to the next line's open button where the line left, after a live swap), and a row beneath the line, on its wash, says what is on its way, "Stopping #283, Invoice PDFs…" in Ink after the Building half ring, then what happened in 12px across the row: "Stopping #283, Invoice PDFs…" still (the half ring kept until the line turns Stopped, when the row goes), "Go given" or "Taken over", or, when the Tracker refused or the run said the Build had ended meanwhile, the reason in Fault Red at 500 behind a 10px cross, so the fault is not told by its hue alone; where the page itself gave no reason, the line says what to do next in words (check that `nightjar ui` still runs, reload and press again), never a bare status code. A stopped Build turns Stopped on the next live swap. A row whose line has moved on to another state goes; a fault stays until then or until its Muted Dismiss is pressed. The row's words are a `role="status"` region, so a screen reader hears them, and they are written again after each live swap.

A Sweep is a grid above the count: a 13px 600 heading (the Sweep's id, its title cut with an ellipsis, and a Muted count of repos, with "n no longer in the Sweep" when a repo was taken off) over a table in the Fleet's style, one 40px row per Feature under it, so one per repo, on Paper, washed only when its latest Build is in trouble, as the Feature lines are. Its columns are Repo (Muted, cut with an ellipsis), Feature, Build, Draft, Pull checks, Release and Links. Build is the latest Build's state, mark and word as a Feature's line has it, with Stuck and Costly beside it, or Muted "No Build yet". Draft says Draft (an outlined page with a folded corner), Published (a filled flag on a pole), Merged (a bare check in Ink) or Closed (a ring struck through), the marks a pull request wears on the Board; Pull checks says Green (a Built Green disc), Red (a ring with a cross, the cell turning Fault Red) or Running (a half-filled ring in Building Blue); Release says In release (a filled bar in Built Green), Not yet (a dashed bar) or No release branch (a thin line), and speaks only of a merged change, so any cell with nothing to say is a Muted hyphen. The rows are problems first as the Feature lines are, by each Feature's latest Build, a Feature with no Build last, then by repo. A repo taken off the Sweep's `**Repos:**` line keeps its row and says "no longer in the Sweep" after its name in Needs-Person Amber at 500, a word and not a hue alone. A Sweep the Tracker cannot read leaves the last grids and a Needs-Person Amber line saying why. The Sweep menu among the Fleet's filters, a native select like its siblings, narrows the shelves to one Sweep's Features and shows only that Sweep's grid; it is there only while the page reads a Sweep.

### Run Header

The panel's head. It reads as identity at its left, the repo's name (Title) and its state chip (Surface 3, 6px radius, 12px Ink at 500, 20px line), and freshness at its right, when the Tracker and the Code host were read, in Muted 12px; its numbers sit on the line under them, Muted 12px with their figures in Ink at 500, built today's figure Built Green and your move's Needs-Person Amber, both at 600. On a phone the freshness wraps under the identity. A run that nothing moves until the person acts (off, stopped, or Paused on the Daily limit) is their move, so its chip takes Needs-Person Amber at `--wash-strong` with a 1px amber outline, and under the header a hold line (`.held`), as wide as its words, on the same wash inside an amber edge at `--edge` and an 8px radius, holds Waiting on you's diamond, the state in 600 Ink and what to do in Ink 12.5px: the `nightjar --watch` command with its copy button, or, on the Daily limit, raising `dailyUsd`. It is not a banner: it spans only its words and has no glow and no coloured side. A Pause on a Usage limit or a Rate limit goes on by itself, so its chip stays Surface 3. When the Tracker could not be read, that fact turns Needs-Person Amber and says when and why. Once the day's spend reaches the Daily limit, the spend turns Needs-Person Amber at 600 with a plus mark of its own and says it in words ("spent today $20.20, over the Daily limit of $8.00"); below it, it reads "$3.50 of $8.00".

### Drawer

A Feature's title, on any view, is a button that opens the drawer: a `<dialog>` that is a panel of its own, 640px wide (the window less 16px at most), inset 8px from the window's top, right and bottom edges, on Paper with a Hairline, a 12px radius and the lifted shadow, over a Scrim. It slides 32px in from the right in 260ms and back out in 160ms. It holds, top to bottom: a Close button; the Feature's id and title (16px, 600); the move box, on Surface 2 with a Hairline and an 8px radius, saying "Your move" or "Nightjar's move" beside the mover's mark with the action to take, or "Nothing left to do" in Muted; "Where it is", the six Standings in a wrapping line, those passed a green disc with a check, the current one in Ink at 600 with `aria-current` and its mark a small accent diamond, those ahead a dashed Muted ring; then, while a Slot holds the Feature, Building now; then a pull request's facts (`.pullfacts`, its runs, time and cost, Tickets, Steps bar and cost split) under a Hairline. A Feature the page reads from the Tracker adds its spec and its Tickets in Build order, each Ticket's acceptance criteria folded under a `<summary>`, and its Logbook section last. Sections are ruled by Hairlines.

### Building Now

A Hairline-ruled section of the drawer: a Muted caption with the live blip dot (a 2s ring, off under reduced motion), the Feature's title, a vertical stepper of Ticket marks, the card's own eggs (a Ticket that waits for another is the dashed ring with its reason in Muted; only one left for a person gets the amber bang and amber words), a 2-up grid of elapsed and cost meters on Surface 2, the cost fold, the tail of the Session's Transcript as a code block, and links to the Session and the Logbook.

### Cost Fold

A build's cost opens into its stages and its models as a native `<details>`, folded by default, under a Pull request row, under Building now's meters and in a Table row's Cost cell, whose summary is the dollars with a dotted underline. A fold stays open, and focus stays on its summary, across a live swap.

### Last seven days

The Overview opens with one wrapping row of four counts: Features completed, failed and handed back, and the dollars spent, each a 16px 600 number and its words. The three counts of Features link to the Table's outcome filter; where they come from is the heading's tooltip. A zero is a zero, never an empty section. The Measures' line of the last 30 days follows straight under it, in the run header's quieter stat style (12px Muted labels, 500 Ink values), so the Overview's figures sit together above what needs the person.

### Measures

The Measures tab (`/#measures`) is a ledger read in three passes, in Ink, with hue kept for state: money lost or reworked owns Fault Red (the lead's wash and figure, Lost or reworked's bars, the bars of rework), what to change first owns Waiting on you's amber, as the Your move band does, and every other bar is one ink. It sets its own type, a step larger than the rest of the page as it is read rather than glanced at: a 14px body at 1.45, secondary lines one step down at 13px, labels 13px 500 Muted, section heads 16px 600, the tab's title, the figures and the Flow's counts 20px, the lead's dollars 32px, and its prose (ledes, what to change) at 1.5, to about 70 characters a line. Its heading, the 20px 600 Ink title, carries a 13px Muted "merges read 02:05 PM, once an hour", the hourly read of merges and not the run header's read of the open pull requests (its "once an hour" says when the merges are read again, so the Merged figure does not repeat it), and, to its right, the view's **?** (How this works), then a native button group named "Period" (7 days, 30 days, 90 days; before the first Session, when there is nothing to pick between, the group is left out and a Muted line says how the numbers fill in) in the Table's chip style with `aria-pressed`, the picked one on Paper Shade in Ink at 500 with a Muted edge (5.0:1 on its fill and more on the group's, in both schemes) and no outline of its own, so the page focus ring shows on it, 30 at first; the choice is the panels' `data-window`, so a live swap keeps it, and the URL's (`/#measures/90`; `/#measures` alone is 30), written in place so Back still returns to the view before, so a reload keeps it and it can be bookmarked; the sidebar's Measures link carries it too, and stays current. On this view alone the keys 7, 3 and 9 pick a period as its button does, named on each button by `aria-keyshortcuts` and a "Key 7" title, and shown to the eye before the group as a Muted 13px "Press 7, 3 or 9", each digit a small mono key cap on Surface 2 with a Hairline edge, 2px at its foot (hidden from a screen reader, which has the keys already, and left out on touch and below 760px), and ignored in a field or with a modifier. Every window is drawn at once and only the picked one shows. Every section runs to the tab's one 76rem edge; its ledes and fix lines keep to about 70 characters a line.

A Muted line says what each arrow compares with, or that no Session is recorded before these days, and, when a figure has none, the rule: a figure gets no arrow while it rests on fewer than 3 merges or drafts, in either period, or on fewer merges than drafts not read yet. Then the window's lead, its weightiest, a region with 16px above and below it, 8px-radius, washed in Fault Red by `--wash-strong` with a Fault edge mixed by `--edge`, as a Mat is in its Standing's hue: what it lost or reworked as the page's one 32px figure, 650 in Fault Red on a line of its own (5.0:1 on the wash in light, 4.9:1 in dark), the sentence going on under it at 16px with its share of spend in 600, then the spend in 400, and when some of it no change to the repo prevents, what is yours to fix in 600 ("$38.77 lost or reworked, 52% of the $73.88 spent; $24.50 of it yours to fix"; "none of it yours to fix"; "Nothing lost or reworked of the $12.00 spent"; "Nothing spent in the last 7 days"), and under it at 13px the change in Ink with its triangle, saying "than the 30 days before" for everyone, and the share then (when the days before spent nothing, "nothing spent the 30 days before" with no triangle). A window that spent and lost nothing ran clean, the one good news the tab has to give, so its lead takes Built Green's wash and edge and its "Nothing" is Built Green (4.2:1 on the wash in light, a large figure's 3:1 passed); one that spent nothing has nothing to praise, so its lead sits on Surface 2 over a Hairline.

Beside it from 900px (the lead three fifths, it two, both as tall as the taller) and under it below, so the answer and what to do about it share the first screen, **Change first**: the person's move, so a region in Waiting on you's amber wash and edge, as the Your move band is, with a 14px 600 Ink heading led by its amber diamond, then the one or two rows of Lost or reworked with the most dollars yours to fix, a 24px line each, its name a link in 500 that opens its fold, scrolls it into view and washes its summary in the accent's `--accent-bg` for a moment (held, then fading over 1.8s; none under reduced motion), the URL staying on the tab, and those dollars in 600 8px after it (a Muted "yours to fix" after them when the row holds more), kept on the link's last line where the link wraps. What to change is said once, in the row the link opens, which ends on a "Back to Change first" link that scrolls back and focuses the line that named it. A fault in reading the Code host comes next, over the figures it leaves stale and apart from the tab's note under them: in Ink 13px, led by Waiting on you's amber diamond as a fault the person acts on, with what to do (`nightjar doctor`, and for GitHub `gh auth status`).

The headline is a `<dl>` of six figures (three where the Code host cannot say what merged), three to a row, all on one row from 1180px, in a grid ruled by 1px Hairline gaps; each figure's name, value, change and definition sit on rows it shares with the figures beside it, the name set to the bottom of its row, so a name that wraps to two lines leaves every value and every change on one line. A figure is a Muted 13px label (on Merged pull requests, Autonomy, both costs and Time to merge, the summary of a native `<details>` with a dotted underline, as the Cost fold's dollars have, that opens the figure's definition under the figure's change in Ink 13px, so the value does not move, "Everything these days spent, failed work included, divided by the pull requests that merged."; its reach is a box around the name, 24px tall and 44px on touch, so the figure does not move, and it stays open, focus on its summary, across a live swap; nothing is said on hover alone), a 20px 600 Ink figure on a line of its own with a 13px Muted small under it ("of 12 drafts" beside the Median cost per pull request, which names its statistic as the Spend per merged pull request does, "$41.20 spent ÷ 9 merged", "of 19 drafts, 6 not read yet", "median of 11 merges" under Time to merge, the wait from a draft to its merge on the person's review, which under 3 merges says "1 merge" or "average of 2 merges"; a median time in whole minutes under an hour, "38 min", then "15h 21m", then "1d 12h"), and the change, a small triangle that points up or down, its words short in Muted 13px ("$1.30 more") with "than the 30 days before" for a screen reader alone. A figure too small to compare has no triangle, only Muted words in its place ("1 merge, too few to compare", "2 drafts before, too few to compare", "4 drafts not read yet, too soon to compare"; on Merged pull requests, whose small already counts them, "too soon to compare"). A change is never red or green: more spend is not always worse, and the words carry it. A share that rounds to 0% without being nothing reads "<1%".

**Lost or reworked**, named as the lead and the Overview name it, has at its heading's right an Open all text button (Muted 13px) that opens every row and reads Close all once all are open, following the folds as they are opened by hand and across a swap. It opens on a Muted lede ("Costliest first. Open a row for what is behind it and what to change.") with how each Session is counted folded after it on its line, as a figure's definition is ("How each Session is counted": in one row only, a round inside a Build that did not land counting with that Build), then a list of native `<details>` rows, the costliest first: a summary of what it is (its column capped at 25rem, so the row reads as one line), its dollars or count, its share of spend and its change, over a 6px Fault Red bar as long as its share of the window's spend (a row that cost nothing draws no bar and says "none" for its share), and under its amount a Muted 13px line of what of it no change to the repo prevents ("$13.99 of it stopped or failed on a passing fault"), which goes under the name below 760px. Opened, the row says what to change, or plainly that there is nothing to change, in Ink 14px at 1.5 (setting names in `code`), by what the window shows: the refused calls offer only the commands `allowedCommands` can allow, as one wrapping `code` fragment with the run header's copy button, why the rest cannot be added starting a line of its own after it, and each call it cannot allow is marked ("1 time, stays denied: git writes"); the Fix rounds point at the repo's guidance, not at a `quickCheck`, once the repo has one. It then lists up to eight Features, Sessions, calls or tests, each linked to its Logbook or Session page and named by its title where the page knows one (a "last Session" link names its call or failure to a screen reader), each item's dollars ending where the row's dollars end (below 760px, at the row's edge), then a Muted fold of their own, "and 4 more", with the chevron the rows use, that opens the rest in place and stays open across a swap. The Builds that did not land list their reasons instead, the costliest first: each reason in Ink ("Failed: git commit failed: the index is locked") with its count of Builds in Muted and its dollars in 500 on the right, and under it, indented, its Features as one wrapping line of links, each with its dollars in Muted. A kind with nothing in this window but something in the one before gets no row: a 13px Muted line under the list names them ("None this time: Flaky tests (1 before), Pauses (1 before)"). With no row at all the lead has already said nothing was lost or reworked, so the list says only "No refused tool calls, flaky tests, failed setups or pauses either." The folds stay open, and focus stays on a summary, across a live swap.

**Where the money went** draws two ranked bar lists (by kind of work, "Building Tickets", "Reviewing the diff", "Review rounds" and the rest, a kind of rework's small saying what of it was spent in Builds that did not land, "5 Sessions, $2.00 of it in Builds that did not land"; by model with its cache share, and a Muted "83 of 86 Sessions recorded their models" when some did not; below 760px a bar's dollars stay on its name's line) (each bar as long as its share of the window's spend, as a Lost row's is; a bar for a kind that cost nothing is left out; a kind of rework's bar is Fault Red, as Lost or reworked's are, and the list's heading says so with a short Fault Red bar and "rework, counted in Lost or reworked", so the hue never tells it alone) and each day's spend as a row of `--bar` columns on a `--bar` baseline, under a dashed Needs-Person Amber line at the Daily limit; a day over it is Needs-Person Amber with the run header's plus mark above it, so hue never tells it alone, and the heading says the limit and how many days passed it. A scale on the chart's left labels, in Muted 12px, the costliest day's dollars and "limit $8.00", each at its height (two close enough to touch part, the higher above its height and the lower below it), and dates run under the columns: each day over 7 days, each week over 30 and each fortnight over 90, counted back from "today" at the right, every other one left out below 760px where more than six would crowd. Under the chart a Muted "Every day" fold, with the chevron the rows use, opens a table of every day's dollars, a day over the limit saying ", over the Daily limit", so a keyboard, a finger and a screen reader read a day the columns only show; it stays open across a swap.

**Flow**, its heading's Muted small saying "of the Builds that began from the Go in these 30 days", follows those Builds as stages ("25 Builds began", "of them, 14 opened a draft", "9 merged"), so its count of drafts reads as a set apart from the figures', each in its Standing's mark (began a Queue square, opened a draft a Pull request triangle, merged a Merged disc), a chevron leading each stage after the first so a narrow window wraps the two together, with its off-ramps beside them in their own marks (handed back, failed, stopped, still building), their counts at 20px 600 (16px on the off-ramps), and a Muted line of the Sessions by how they ended with the median a Session ran ("86 Sessions: 75 done, 10 failed, 1 stopped."). The time from a draft to its merge is a headline figure, not a line of the Flow.

**Retros** comes once, under every period, set apart from the windows by a Hairline above it, as it counts its own 30 days either side of each merge whichever period is picked, and its heading's Muted small says so. Each Retro whose Feature merged gets a 14px 500 Ink heading led by its Feature, a link with its number and title, then a Muted 13px "from `retro-2026-11-02`, merged Nov 3", over a small 13px table, its rows ruled by Hairlines: a Muted label column (12rem, none below 600px), then Before and After, their heads saying the days and Builds each side spans ("12 days so far" until the after side has its 30), each cell right-aligned in tabular figures, the figure in 600 Ink over its counts in Muted ("25%" over "5 of 20 Sessions"), or the counts alone on a side of fewer than five Builds; then Change, left-aligned, the tab's Muted triangle and short words ("15 points lower", "0.1 fewer per Build", "the same"), never red or green, as a lower number is not always the Retro's doing. A table with a side of fewer than five Builds draws no change, its head saying "too few Builds to compare". A Retro whose Feature is not linked is listed under the tables in Muted 13px, each with its `nightjar create` command as a wrapping `code` fragment and the run header's copy button, and once, a Muted line that one made without its file cannot be linked. Lost or reworked's advice to run `nightjar retro` links here, scrolling to the section and focusing it, the URL staying on the tab.

Below 760px the headline stacks to two columns, an odd last figure taking the whole row, and a bar's figures wrap under its name, a long small wrapping within its own column so the name keeps its words; a ranked bar goes under its name, and a bar under 5% of the spend is left out rather than drawn as a tick. The Overview keeps one line of it under the Last seven days counts, named as the tab names them (Lost or reworked with its share of the 30 days' spend, "$38.77, 52% of $73.88", Merged pull requests, Autonomy, both costs), and a link to the tab on the same baseline. Without a Code host that says what merged, the tab draws Draft pull requests in place of Merged pull requests, leaves out Autonomy, the spend per merged pull request and Time to merge, and says so in plain words under the figures.

### Session Page

`/sessions/<id>`: one hairline-bordered `.run` block per ledger line, 6px radius, holds its Feature, Ticket, kind, outcome, cost and duration as a wrapping grid of 12px Muted labels over values. A Session that had Tool calls refused gets a Refused field across the whole grid: each refused call in `code`, then a hint naming `allowedCommands` in `factory.json`; on a Logbook page, whose `.run` line hides its labels, the Refused label shows, so the calls never read as the outcome. It links back to its Feature's Logbook. Under the header, the Fleet's actions on the Session's Build sit in one wrapping row (`.sactions`, 6px gap), the Fleet line's own `fact` buttons (Stop with its `stop` look), and a press's result shows below them as the Fleet's result line (`.fresult.sresult`: 12px Muted, or 500 Fault Red after a 10px cross where it failed, up to 40rem wide), kept outside the header so what a press said stays when a push draws the header again. "Compare with…" follows as a closed `<details>` (`.tx-compare`) with a 12.5px summary at least 24px tall (44px on touch), opening to an unbulleted list of the other tries, each its time and id as a link with its outcome, cost and duration in a `small`. A Context section (`.tx-context`) sits above the timeline under 12px, 500 Muted subheadings: the prompt folded under a 12.5px summary (`.tx-prompt`), opening to prose in a Hairline box, 6px radius, at most 24rem tall and scrolling, and the allowed tools as a wrapping row of 12px chips (`.tx-tools`) on Paper Shade in a Hairline edge, 4px radius. Under the timeline, the Results tab (`.tx-results`): a tab list over a Hairline, its one tab 13px Muted, the selected tab Ink at 500 with a 2px accent underline (28px tall), and a panel at most 20rem tall that scrolls, listing each result under a 12px, 500 Muted heading with a Hairline between results and its gate report or output as a code block at most 14rem tall. The compare view (`/sessions/<id>?with=<other>`) is a grid (`.cmp`, 16px gap) of two sides, stacked below 900px and two equal columns from there, each its own header and timeline in a Hairline box, 8px radius (`.cmp-scroll`), scrolling on its own up to 70dvh (the viewport less 120px from 900px), with the accent's focus outline when it has focus. Below, under the heading "Transcript" with its count of Passages and Tool calls in Muted, the Session's Transcript: a timeline and the selected line in full beside it, two columns from 900px (the timeline about two fifths) and the pane stacked under the timeline below that; the timeline comes first in the source. The timeline has a 13px, 600 heading per resume (the ledger's name for it, then its outcome and Passages in Muted), then a Hairline-ruled list of Passages. Each Passage has a mark in a 22px gutter, the Logbook's marks in their hues, as the Logbook's Transcript summary has them, so the column reads as a timeline: a Fault Red ring with a cross where one of its Tool calls failed, a Built Green disc where one changed a file (an edit or a write), Building's half-filled blue ring on the newest Passage while the Session runs (the view is marked `live` until the last event), and a 6px grey dot otherwise; a failure outweighs the rest. In a forced palette the marks keep their shapes in the system's text colour. A Passage leads with a line of the Coding agent's words: its number in 12px Muted, the words in Ink, in the sans at a 72ch measure, cut to three lines (`dir="auto"`, keeping to the page's side), which say what the Session was doing, then the tokens of the message they came in, in Muted, where the Transcript has them; then one line per Tool call, which are how. A Tool call's line is at least 24px tall (44px on touch), 6px radius: its number and kind in 12px Muted, its target in 12px mono cut with an ellipsis, how it came out ("done" in Muted, or "failed" in 500 Ink after a 10px Fault Red ring with a cross), then, for a call the Session's settings refused, a "refused" tag, 11.5px Ink at 500 on an `--ask-bg` pill, so it reads apart from a call that ran and failed, then its duration and tokens in Muted where the Transcript has them. A hover steps to Paper Wash; the selected line is on Paper Shade with `aria-current`. A fold is a run of Tool calls drawn as one closed `<details>` line in the place of the calls it holds: its range of numbers and "reads" or "repeat" in 12px Muted, then what it holds in Muted mono ("read 14 files, 3 searches", or the command and "ran 3 times, same result"), and a 5px chevron of 1.5px Muted strokes that turns down when the fold is open. Open, its Tool calls keep their own lines, indented 12px. The pane is a Hairline box, 8px radius, sticky in the scrolling region on a wide page and scrolling on its own: "Passage n" with "the Coding agent's words" in Muted, or "Tool call n" with its kind and tool in Muted, at 14px, 600; how it came out; a "Copy as text" button (the Board's hairline `copy` button) with a Muted 12px status line that says "Copied."; the thinking folded under a 12px Muted summary; then the words as prose at a 75ch measure, a command and its output as code blocks in Ink, a subagent's prompt and answer as prose, or any other call's input and result as code blocks, each whole and never capped in height. An edit or a write shows its change as a code block of whole lines in Ink, each led by `+ `, `- ` or two spaces, added lines on `--accent-bg` (the accent at 20%) and removed ones on a 16% Fault Red tint, so the sign says what the hue says; a MultiEdit has one block per edit ("Edit 2 of 3"), a write says what the file held before is not recorded, and an edit that changed every match says so in Muted. A secret the page knows stands as plain text in its place, `[secret hidden: $NAME]` or `[secret hidden: a GitHub token]`, on the page and in the copied text alike. Up and Down move through the lines, Home and End go to the ends, Enter opens one in the pane and Escape goes back to it; only the selected line is in the Tab order, and a Tool call in a closed fold is passed over for the fold's own line. Above the timeline's lines, a Hairline bar, 6px radius, at 12.5px: "First failure" and "First loop" as links with their Tool call in Muted (each selects its Tool call, opening the fold it is in), or "No Tool call failed." and "No loop." in Muted; under a Hairline, one line per loop: its mark, what went round in 12px mono, and its Tool calls as links in Muted (the first eight, then how many more). A loop's mark is words, "loop 1" (or "loops 1, 2"), in 11.5px, 500 Ink inside a dashed 1px Muted edge with a 4px radius, the Logbook map's dashed loop in small; it sits after the target on each of the loop's lines, on a fold's line when the fold holds one, and in the pane under the Tool call's facts with what the loop is. No hue marks a loop. While the Session runs, a Follow bar sits stuck to the bottom of the scrolling region under a Hairline, on the page's background: a hairline "Follow" button, 6px radius, 12px Ink (44px on touch), then a Muted 12px status, "Following the end of the Transcript." or "Paused. Follow goes back to the end of the Transcript."; selecting a line or scrolling up pauses following, and the bar hides once the Session ends. A Session's summary in a Logbook draws its Transcript as the same Hairline-ruled list of Passages with the same gutter marks, folded tighter: the words at a 72ch measure, then the Tool calls folded under one 12px Muted summary with a chevron ("3 tool calls · Bash ×2, Edit", ending "· 1 failed" in Fault Red where one failed; 44px on touch); opened, each Tool call is a 12px mono line with the tool's name in Ink and weight 600 (Built Green for a call that changes a file), a call the Session's settings refused ends in the same "refused" tag, and each result is folded again ("Output · 4 lines"), opening a code block 24rem tall; a failed one says "Failed" in Fault Red and its block is washed in Fault Red with a Fault edge, and one that printed nothing says "Failed · no output" with nothing to unfold.

### Logbook Page

`/features/<id>` follows the build live, in the run view the Workflow page set: under the Feature's id and title as the 16px, 600 heading, named as the Board names it, from the run's own files (the .factory/ folder it writes in the repo), else the Tracker's last read ("#id Title", the id in Muted at 400; "#id" alone when the page knows no title) with "Logbook of #id" beside it in Muted, then its Sessions and cost ("3 Sessions, $3.00"; while it builds, "3 Sessions done, 1 running, $3.00 so far", as the part building now says it, and the drawer's Logbook section says the same), one line says where the build stands (Building now with its step, written as every build's position is on the page, the drawer and the Overview alike (the Board card splits it, the Ticket leading and its step under its title): the Ticket by its id, as the lists name it, and its place among the Feature's Tickets in brackets, "Ticket #3 (2 of 3), build, round 1 of 3", so the place never reads as an id; or how its latest Build ended, in the Fleet's words for it and with its reason: Draft opened with the pull request's address as a link, Handed back ended with the same Answer link the Board's card gives it, Failed, Stopped or Paused; a Stranded Feature says "Waiting on you" with its Board card's words), led by its state mark, in a box washed and edged in that state's hue (8px radius, as wide as its words). Then, two columns from 1100px: "The build" card and a side that grows with the window from 20rem to 28rem. The card has the Table / Map switch; the map runs the parts of the build left to right as the Workflow map's boxes do (Start, each Ticket, a Step by its name (a Step running now too, named as the status file names it, its earlier rounds joined to it; "Step" from an older file), the Review, the Review rounds, the draft pull request, the Feedback round and the fixes after it), each with its name, how it stands as a 12px Muted line led by a state mark of its own shape (a filled Built Green disc for done, a half-filled Building Blue ring for building now, a Needs-Person Amber disc with a bang for with a person, a Fault Red ring with a cross for did not pass, a small Pending dot for started or in between), and its Sessions and cost; a part that went round again has the dashed loop over it ("3 fix rounds", "×2 visits"). The part building now and a part whose failure ended the build stand out from the rest, so the eye finds what is active and what stopped it: their box takes the strong wash and a 2px edge of their hue (Building Blue, Fault Red), and their words go to weight 600 (in Ink, since red text on its own wash would fall under AA); the part building now also wears a dashed Building Blue ring 4px outside its box that runs round it while the build works (off under reduced motion, where the dashed ring stays still). A failure the build got past (a later part was done, handed to a person or is building now) keeps its 1px Fault Red edge, its mark and its words in Muted, on the light wash every settled part has, and its words stay at their usual weight, so an old failure never outshouts where the build stands now. Its words also say what came of it, in the box (on a line of its own under how it stands), the table row and the detail alike: "setup failed, then passed" when the Logbook shows the part ran again and passed, else "then went on"; never a retry the Logbook does not show. Picking a box still draws its edge in Ink; the wash, the ring and the mark keep its state. The map's region fades at each clipped side and opens with the open part in view, as the Workflow map does. The part building now never shows a zero for the Session it runs, which the ledger has no line for until it ends: its box says "Session running" (or "2 done, 1 running"), and its row and detail say Sessions "1 running" ("2 done, 1 running"), Time "4m 18s running" ticking from when its step began (after the time of those done, "6m 00s done, 4m 18s running"), and Cost "known when it ends" ("$1.20, more when it ends"). The table has a row per part, the row of a part building now or of a failure that ended the build washed in its hue, a failure the build got past left unwashed with its mark. Under a Hairline, the open part's detail (the part building now, else the failure that ended the build, else the last): its Sessions, cost, time and rounds as fields, every figure a digit ("Rounds 1", never "one"); a part that ran no Session (Start, the draft pull request) says Sessions "none, so no cost" in place of a zero of each, and its table row "none" with empty cost and time, then its own entries in the Logbook's list style. A part the person opened, and the view, stay across each live swap. The side's card, "This build", gives how it started, its branch, the Workflow of its last build (the one its Steps are of) and its pull request (both underlined links, as the page's text links are); while the Feature builds with a Workflow, a "Steps" heading follows with the drawer's list of its Steps, each with its mark, when it runs and how it stands, so a Step not run yet shows before the map has a box for it; once the build is over, the same list says how each Step of its last build's Workflow stood when it ended, a Step it never ran said "not run" (a Logbook from before builds recorded their Steps lists the Steps its verdicts name); then a cost table by kind of Session with the total and time. While the Feature builds, the total is "Total so far" of the Sessions done, and a Muted line under it says "1 Session running: its cost is known when it ends.", as the heading counts them. Below the build card, in the same main column, the "Every entry" card folds the whole Logbook shut behind its heading and a Muted count (the open part's entries are under the map already; the fold keeps its state across a live swap); open, it holds one list of entries sits on Hairlines, each with a small mark whose shape tells its kind: a grey dot for a decision, a grey ring for a Session, an amber disc with a bang for a hand-over to a person, a Fault Red ring with a cross for a decision that did not pass (a fault, setup failed, thrown away, a Step not done, a fix that gave up), a half-filled blue ring for the build in flight (with its state word). A Session is a quiet `.run` block: when and a link to its page (which names its kind), then one 12.5px Muted line of its Ticket, outcome, cost and duration joined by middle dots, their labels for a screen reader only, with its summary folded; a decision is one 12.5px line with its time, a Signal's name or a command set as `code`, an opened pull request's address as an underlined link, and what it holds (a red check's gate report, the Review's issues, the Feedback left) folded beneath it as a code block. A fold stays open, and focus stays on its link or summary, across a live swap. A Feature with no Logbook file shows a quiet note above its Sessions.

### Workflows Page

`/workflows` is a ledger: one Hairline-ruled line per Workflow in the checkout's `factory.json` (and "No Workflow" first when no `defaultWorkflow` is set), read again on every request, with no event stream. Every page's sidebar links here, under the views, and on this page Workflows is its current entry. Each line holds, on the left, the Workflow's name in 14px, 600 as the link to its page, the `default` pill (Paper Shade, 11.5px, 500) and a 12px Muted line on which Features get it; on the right (beside it from 900px, under it below) what sets it apart from the others as labelled fields (12px, 500 Muted label over Ink): its Steps with each point in Muted, its output, and what it adds to the sandbox, "nothing" and "No Steps" in Muted. The loop every Workflow shares is drawn on no ledger line.

`/workflows/<name>` is one Workflow's page; Workflows stays the sidebar's current entry, here and on the 404 of an address no Workflow has, and leads back to the ledger. With more than one Workflow it opens on a row of the others as links, like the Board's views (Muted, the open one on Sidebar On in 500 Ink). Then its name as the 16px heading with the `default` pill and the Muted line on which Features get it. Below, two columns from 1100px (stacked below that): the build loop's card, and a side of two cards that grows with the window from 20rem to 28rem. A card is a Hairline box with an 8px radius and no shadow, with a 14px, 600 heading.

"The build loop" card has a Table / Map switch at the head's right (a Paper Wash track, the shown one on Paper with a Hairline edge in 500 Ink), and opens on the map. The map is inline SVG at its own size, left to right in the order a build reaches it, in a region that scrolls sideways so the page never does. The region fades out over 56px at each side the map runs on past (a mask on the region, not a shadow or a hue), so a box cut off at either edge reads as more to scroll to; the page opens, and a chosen box scrolls, with the open box in the middle of the region, clear of the fades, whenever it would be cut off or under a fade (a live page keeps the sideways scroll where the person left it). A long map, such as a Workflow with several Steps at 1440px beside the side column, is clipped honestly this way rather than squeezed. A person's amber diamond and "Go" at its left has a Muted arrow into the first box; Muted arrows join each box to the next. Each box is 140 wide, washed in the hue of who runs it (Building Blue for the Coding agent, Queue Violet for Nightjar, Needs-Person Amber for a person) and edged in that hue mixed into the Hairline, with a 6px radius, all the same height: its name in Ink at 13px over at most two lines (ending in an ellipsis; the whole name is its `<title>` and its detail's heading), then who does it as a 12px Muted line led by a mark of its own shape, so hue never tells them apart (a 1.5px Muted ring for the Coding agent, a hollow 1.5px Muted square for Nightjar, the filled Needs-Person Amber diamond only for a person), then a Step's point in Muted and the one state it is in in 11.5px, 500 Ink: "under --watch only", or on a box that is off only "off in factory.json", in 400 Muted so its name still leads (whether it would run under `--watch` is its detail's to say). A Step whose `@file` prompt the checkout lacks adds "✕ prompt file missing" in 12px, 500 Fault Red, the cross so the hue is never alone, and says it on its line in the side card, its row of the table and its line of the ledger too. The No Steps box, where a Workflow has no Steps, turns nothing off and names no one: it has no who line and no mark. The Workflow's own Steps take the strong wash and the full hue as their edge, with a 600 name, so the part it adds stands out of the shared loop. A box the repo turns off goes back to Paper with a dashed Pending edge and a Muted name, and keeps the dash when it is picked. A box's own round is a dashed 1px Muted line out of its top, over and back down into the box it returns to (itself, or the Review for the Review rounds), with its words above it in 11.5px Muted ("up to 2 rounds", "again on each Go"); on a box that is off the line is dotted with a hollow head. The check's fix rounds, which every box that runs the check has, are said once in a Muted line under the map (`.wm-line`), shown with the map and the table alike, instead of drawn on each box or repeated in each row. Under the boxes, a Muted bracket under each run one stage of the Steps bar counts, with the stage's name in the 12px, 500 Label. The Table view is a row per box (stage, box, who, rounds, state) in the Board's table style, a box that is off in Muted; below 760px each row stacks as a block of labelled lines (a 12px Muted label beside its words), so no column sits off-screen. A Hairline under the map, then the open box's detail: its name at 16px, 600, who does it with its mark and any state as a Paper Shade pill, then what the box does in one sentence at 14px, 1.5, to 75 characters a line (a Step's `description`, else Nightjar's own words for each box of the loop; a box that is off leads it with "Off in factory.json, so a build skips it." in 600, then "When on:"; a Step with no `description` says, in Muted, how to give it one), its rounds (Muted label, 500 words), then its facts as labelled fields in columns (a fact that says nothing is set, such as "none" or "none, one round", goes unsaid) (12px, 500 Muted label over Ink), a prompt taking the whole row. A Session's facts are its Budget, its Time limit, and its Model and Effort, said once as "Model and effort: the Coding agent's defaults" when neither is set; a box that starts no Session has none. A Step whose prompt file is missing ends on a 13px Fault Red line saying which file to add or what to change. A box in the map, its row in the table or a Step's name in the side card opens its detail and marks its box with a 2px Ink edge; a row of the table also scrolls the detail into view, and a polite live region tells a screen reader which box now shows. The page opens on the Workflow's first Step, else the first box.

The side's first card, "What it adds to the loop", lists the Steps (each a link that opens its box), the prompt for each Ticket, the output and what it adds to the sandbox. The second, "Where a person comes in", lists the Go, a standing Go from a Source and a request for changes, each led by the amber diamond, its name alone (what it is and where it enters, in its tooltip and for a screen reader); then "Where it hands the Feature back": needs info and needs a person, each with its causes as a bulleted 12.5px list, a cause on a box that is off in Muted and ending "off in factory.json"; a Workflow with `output: "note"` adds a third, "needs a person: read the note". Under a Hairline, the pause as a Muted note led by two bars, never an exit. A `factory.json` that does not load shows its error in Fault Red in place of the ledger or the page; an address no Workflow has is a 404 page with a link to every Workflow.

## Do's and Don'ts

### Do:

- **Do** draw state with a mark's shape plus its hue, and say the state in words (Hue-Plus-Shape).
- **Do** let a Standing's mark and words say it; keep a hue's field for Waiting on you, the person's move.
- **Do** keep the Mats in the order a Feature moves in the source, and reorder them for the stacked Board with CSS `order` only.
- **Do** give a new Standing, mover or Build state a mark that differs in shape from every row of the Marks table: a Standing's mark is a filled shape (Merged's a bare check) and a Build's a line glyph.
- **Do** draw each fact of an open pull request with its own 14px mark (`.pf` and `factMark`: a conflict a Fault Red square with a bang, Pull checks red a ring with a cross, changes requested an amber diamond with a bang, running a half-filled blue ring, green a disc with a tick), put the three that stand in the way on their hue's wash in Ink, and list them worst first; the Table, the Board's Pull request Mat and the Overview's Pull request section list the pull requests to fix first and count each fact at their head (`pullTally`); the Fleet shows a Pull request line's facts after its Standing and draws a Sweep grid's Pull request column with the same marks, its Pull checks with a conflict and changes requested as chips beside them, worst first; Today's Your move gives a Cause that is a pull request's fact (Pull checks red, Merge conflict, Changes requested) that fact's mark, with no wash, on its group's name or its lone row's label; a Logbook page puts its pull request's facts on a wrapping line under This build's link, and leads the banner's conflict line with the conflict chip; a Session's page puts them after its draft pull request's link; on Measures, Lost or reworked's Pull-check fixes and Conflict fixes wear the red-checks and conflict marks in Fault Red, a mark alone, as they count past rework, not a fact standing now; on a Workflow's map, the Conflict fix and Pull-check fix boxes lead their name with the conflict and red-checks marks (Muted on a box that is off), and their detail says "Answers" beside the fact's chip; the Feedback round wears no changes-requested diamond, as a person's amber diamond stays the one amber mark on the map.
- **Do** draw one sidebar on every page (a 232px column on the Canvas from 1100px of window width, a top bar below, a compact bar at 760px and below), with its counts beside their Standing's mark and nothing at zero, and the Board's Mats side by side from 1080px of Board width.
- **Do** add every colour as a token to both `:root` blocks, and use it as `var(--token)` elsewhere.
- **Do** draw the Measures tab's Retros tables in Hairline-ruled rows with tabular figures, and show a change as the Muted triangle and words, never red or green, as a lower number is not always the Retro's doing; a side of fewer than five Builds shows counts and no change.
- **Do** draw the Survey tab's scatter (`.survey .plot`) with no hue: each file a 3px dot in the bars' 55% Ink, solid where a test names it and hollow (Paper inside a 1.5px edge) where none does, the medians dashed in Muted, the axes in the bars' Ink, labels 12px Muted; each candidate's files a 9px Ink disc with its rank in Paper semibold, ringed in Paper so two that touch stay apart, and the accent's focus ring on a hovered or focused one. A sentence for a screen reader names what it shows, and no key sits under it (the Survey Article says what each mark is); the scatter scrolls sideways inside its box below 600px rather than shrink its text.
- **Do** draw a Survey candidate's card (`.survey .scard`) on Paper inside a Hairline with the 8px radius and no shadow, led by its rank in the same Ink disc the scatter numbers it with (`.srank`), its title at 16px semibold and its kind as a Muted Hairline chip; under them why in 14px at 1.5, the ADR line in Muted 13px, its files in Hairline-ruled rows with tabular figures, and its Tickets in a fold with the daily table's chevron. Last, **Make this the Feature** (`.smake`) as the Fleet's quiet action button (`button.fact`), with what a failed press said beside it in Fault (`.fresult`); once made, the button gives way to a 13px line linking the Feature on the Tracker, and where the page cannot make one, a Muted line says why.
- **Do** draw a Survey file the tab cannot read (`.survey .sfault`) as one line of Ink text, no louder than the page's body text, led by the amber Waiting on you diamond (`--ask`, 8px, turned 45°) and ending with the command that writes a new one: a fault the person acts on, so it takes Waiting on you's mark and neither Fault's red nor a banner.
- **Do** keep every text and state mark at WCAG AA contrast in the light scheme and the dark one, and in a held theme (The Both Schemes Rule).
- **Do** set sizes from the ramp (11.5, 12, 12.5, 13, 13.5, 14, 16px, and 20 and 32px for the Measures figures) and keep tabular figures.
- **Do** make every control at least 24px tall, 44px under `pointer: coarse`, and show the accent's 2px ring on keyboard focus. An issue or pull request link in a card's head or a table cell reaches 24px tall on touch and below 760px through padding cancelled by a negative margin, so the line does not move; a link inside a sentence keeps its own height.
- **Do** honour `prefers-reduced-motion`: nothing moves (a Mat folds at once, a card that lands fades in, the drawer and a fold fade, the running arc is hidden and every loop stops); colour changes stay. The reduced-motion rules are the stylesheet's last rule, so they outrank every rule that moves.

### Don't:

- **Don't** add a banner image, a glow, corner brackets, a grid texture or any HUD framing; that look is removed. (Today's notices for a Pause and a warning are plain boxes of words on Paper Wash or Paper, with no hue.)
- **Don't** fill a card with a hue (it stays on Paper), set body text in a light hue, or draw a coloured left edge, on a card or on a list row (a Board, Running or Done row says its Standing by its mark and words).
- **Don't** use uppercase or tracked labels.
- **Don't** give a Mat, a row or a box a shadow, or a card a wide one: depth is a 1px soft shadow at most, and only the drawer is lifted.
- **Don't** rely on colour alone for state.
- **Don't** draw a Build's state as a filled shape or in a Standing's silhouette: Build marks are line glyphs (only Queued's dots and Stopped's short bar are small solid forms) and Standing marks are filled shapes (Shelf's hollow ring and Building's half-filled ring are the two that show their edge), so a Fleet line's two states never read as one. Don't give a Standing the "you" disc: Merged is a check.
- **Don't** add a stored preference beyond a Mat's fold and the theme: the theme switch is the one control the sidebar holds. The sidebar has no collapse button; only the window's width changes its shape.
- **Don't** add a hue outside the set of the five states plus the Indigo accent (focus, selection, the caret).
