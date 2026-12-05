---
name: Nightjar UI
description: A colourful ledger of the Queue on warm paper greys, light or dark by the machine's scheme, where each Standing's hue washes the region it holds and always travels with a mark of its own shape.
colors:
  light:
    bg: "#ffffff"
    surface-2: "#f7f7f5"
    surface-3: "#efeeec"
    ink: "#37352f"
    muted: "#66655f"
    line: "#e9e9e7"
    accent: "#1d76cf"
    built: "#1d7f52"
    fault: "#be353a"
    ask: "#956a0a"
    pending: "#a3a29e"
    blue: "#337ea9"
    blue-ink: "#306e92"
    purple: "#9065b0"
    gray: "#787774"
    on-fill: "#ffffff"
    scrim: "rgba(15, 15, 15, 0.25)"
  dark:
    bg: "#191919"
    surface-2: "#202020"
    surface-3: "#2c2c2c"
    ink: "#d4d4d2"
    muted: "#a3a3a1"
    line: "#2f2f2f"
    accent: "#2a7fd8"
    built: "#4cc38a"
    fault: "#ff6369"
    ask: "#e2b93d"
    pending: "#5f5e5b"
    blue: "#5e9fd1"
    blue-ink: "#71abd7"
    purple: "#9d68d3"
    gray: "#9b9b9b"
    on-fill: "#191919"
    scrim: "rgba(0, 0, 0, 0.5)"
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
    lineHeight: 1.4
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
  pill: "9999px"
  round: "50%"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
components:
  view-tab:
    backgroundColor: "transparent"
    textColor: "{colors.light.muted}"
    rounded: "{rounded.md}"
    padding: "0 10px"
    height: "28px"
  view-tab-active:
    backgroundColor: "color-mix(in oklab, {colors.light.accent} 20%, transparent)"
    textColor: "{colors.light.ink}"
  chip:
    backgroundColor: "transparent"
    textColor: "{colors.light.muted}"
    rounded: "{rounded.pill}"
    padding: "2px 12px"
  chip-on:
    backgroundColor: "{colors.light.surface-3}"
    textColor: "{colors.light.ink}"
  action-link:
    backgroundColor: "transparent"
    textColor: "{colors.light.ink}"
    rounded: "{rounded.md}"
    padding: "0 10px"
    height: "28px"
  fold-button:
    backgroundColor: "{colors.light.bg}"
    textColor: "{colors.light.muted}"
    rounded: "{rounded.md}"
    size: "24px"
  mat-folded:
    width: "44px"
  card:
    backgroundColor: "{colors.light.bg}"
    rounded: "{rounded.lg}"
    padding: "12px 14px"
  mover-mark:
    size: "10px"
  status-mark:
    rounded: "{rounded.round}"
    size: "14px"
  drawer:
    backgroundColor: "{colors.light.bg}"
    textColor: "{colors.light.ink}"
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

**Creative North Star: "The Colourful Ledger"**

The page is one design, drawn on warm paper greys and light or dark by the machine's own scheme: there is no theme to pick and no switch in the bar. It reads like a ledger: one card or one line per Feature, a hairline for every rule, the platform sans at 13px with tabular figures so clocks and tallies hold still on a live update. A person glancing at it learns where each Feature stands, and whose move it is, from the colour of the region it sits in, its marks and a Standing's words, then reads the text to confirm.

Each Standing owns its hue across a region: a Mat is washed in it, its cards are edged in it, its count is a pill filled with it. A Workflow map's box is washed in the hue of who runs it, and a Logbook part's box in the hue of how it stands. The five state hues and Focus Blue are still the only hues; they are used broadly, not sparingly. Blue for focus and selection stays. The page is dense and glanceable, colourful by Standing and far from a dashboard's chrome: it rejects the removed night-shift HUD look, so no banner image, no glow, no corner brackets, no uppercase tracked labels and no coloured left edge.

The same stylesheet draws every page: Today, the Board, the Table, the Overview and the Fleet, the Feature drawer, the Session page, the Logbook page and the Workflows pages. A person who moves from the Board to a Logbook stays in one tool.

**Key Characteristics:**

- White ground in the light scheme and near-black (#191919) in the dark one, with warm grey surfaces, one hairline colour for every rule
- Six Mats, one per Standing, side by side on a wide Board and stacked with what needs the person first on a narrow one
- Each Standing owns its hue across its region (a washed Mat, edged cards, a filled count); a mark of its own shape and its words go with it
- The platform sans at 13px with tabular figures; monospace only for code, commands and Transcripts
- A 6px radius on controls, 8px on cards and boxes, pills for chips and the state tag
- Flat: depth is a hairline border, with one shadow only under the modal drawer

## Colors

A warm paper-grey palette in two schemes, with five state hues that each own a region. Every colour is a token on `:root`: the light values first, the dark values under `@media (prefers-color-scheme: dark)`. A spec rejects a literal colour outside `:root`. Each Mat sets its hue once, through `--h`, and its wash, its edges, its count pill, its mark and its Table dot all read it. A wash is `color-mix(in oklab, var(--h) var(--wash), var(--bg))`; an edge mixes `--h` into the Hairline by `--edge`. `--wash` (9% light, 14% dark), `--wash-strong` (13%, 20%) and `--edge` (40%, 50%) are tokens in both `:root` blocks; they stop where Muted text on the strongest wash of the darkest hue still meets 4.5:1. A count pill is its hue mixed 20% toward Ink, so its Paper-coloured figure meets 4.5:1 in both schemes.

### Primary

- **Focus Blue** (`accent`): focus rings, text selection (at 20%), the active view tab and the open Workflow's link (on the same 20% wash), checked boxes and the diamond that marks where a Feature is now on the drawer's track.

### Secondary

- **Needs-Person Amber** (`ask`): Waiting on you. Its Mat's diamond, its Mat's strong wash and 2px edge while a Feature waits, a Ticket that waits for a person (its mark and its words), the Pull request facts that ask for the person, the run header's your move figure (at 600), the state pill and the line under the header of a run held until the person acts, an 8% (12% dark) tint behind the help box that a waiting card's `what to do` toggle opens, and the `--ask-bg` pill that tags a Tool call a Session's settings refused, which waits on the person to allow it in `allowedCommands`.

### Tertiary

- **Building Blue** (`blue`; `blue-ink` for text, and for the skip link, where Focus Blue falls under 4.5:1 on the dark Paper): Building. Its Mat's half-filled ring, a building Ticket's mark, the live blip dot, a build's progress ring and its running arc, the in-flight build in a Logbook, and a running check's words and the run's state word in the header (in `blue-ink`).
- **Built Green** (`built`): Pull request. Its Mat's triangle, built Tickets, a published pull request's square, green checks, a passed Steps-bar segment, a passed Standing on the drawer's track and the run header's built today figure (at 600).
- **Queue Violet** (`purple`): Queue's region (its Mat's rounded square, wash, edges and count, its chip and its Table rows), a Queued Build's mark on the Fleet, the Queue line on Today, Nightjar's next-mover hexagon and the wash of a Workflow map's box that Nightjar runs, so Nightjar is one hue wherever it acts.
- **Shelf Grey** (`gray`): the Shelf Mat's hollow ring, a draft pull request's dashed ring, a closed one's struck ring, a Stopped Build's hollow square, the Sweep's release marks and a Logbook decision's mark.
- **Fault Red** (`fault`): a failed Feature, red checks, a conflict, failed Steps-bar segments and faults, in words as well as colour.

### Neutral

- **Paper** (`bg`): the page, cards, the bar and the drawer.
- **Paper Wash** (`surface-2`): hover rows, meters, the drawer's move box, code blocks, the hover of a control.
- **Paper Shade** (`surface-3`): a pressed chip that names no Standing, the state tag and the `default` pill, inline code.
- **Ink** (`ink`): text, the Merged Mat's disc and the person's next-mover disc. **Muted** (`muted`): secondary text, labels, meta, the dashed ring of a Standing ahead on the drawer's track.
- **Hairline** (`line`): every rule and border. **Pending** (`pending`): the dashed ring of a waiting Ticket, the rule under the Table's header row, the not-reached and not-needed Steps-bar segments, the dashed edge of a map box the repo turns off and a Logbook part's in-between dot.
- **On Fill** (`on-fill`): the check and bang drawn inside a filled mark.
- **Scrim** (`scrim`): the backdrop behind the drawer.

The mixes are derived, not new colours: `--ask-bg` is `color-mix()` of Needs-Person Amber, and `--accent-bg` of Focus Blue at 20%.

Known drift: the track's diamond puts Focus Blue on a place in a Feature's life. Everywhere else Focus Blue stays off state.

### Named Rules

**The Hue-Plus-Shape Rule.** State colour never travels alone. A Mat's mark differs in form: a hollow ring (Shelf), a rounded square (Queue), a half-filled ring (Building), a diamond (Waiting on you), a triangle (Pull request), a solid disc (Merged). A Ticket's mark is a green disc with a check (built), a blue half-filled ring (building), an amber disc with a bang (needs a person) or a dashed ring (waiting); the card's eggs, the drawer's Tickets, the Overview's current build and the Feature panel's Tickets all draw these same marks, and only a Ticket that needs a person has amber words. The next mover is a disc (you) or a hexagon (Nightjar). A pull request is a dashed ring (draft) or a filled square (published). A Build's state on the Fleet is a rounded square (Queued), a half-filled ring (Building), a diamond (Handed back), a triangle (Draft opened), a ring with a cross (Failed) or a hollow square (Stopped). A Steps-bar segment is solid (passed), hatched (passed after a retry), broken by a gap (failed), half-filled with a ring (running), a bar inside an amber frame (the Preflight stopped the build), dashed (not reached) or a thin line (not needed). A Standing's words always come with its mark.

**The Standing Owns Its Region Rule.** A Standing's hue washes the whole region it holds: a Mat's field, its cards' edges, its count, a Table row, a map box. A card stays on Paper inside its washed Mat, so text keeps its contrast; text is never set in a light hue on a wash. Hue still never travels alone (Hue-Plus-Shape).

**The Both Schemes Rule.** Every text and state mark meets WCAG AA contrast in the light scheme and in the dark one. A new colour is added to both `:root` blocks, never to one.

## Typography

**Body Font:** ui-sans-serif, -apple-system, BlinkMacSystemFont, 'Segoe UI Variable Text', 'Segoe UI', Helvetica, Arial, sans-serif (the platform's own face)
**Mono Font:** ui-monospace, SFMono-Regular, Menlo, Consolas, monospace

**Character:** The reader's own system face, quiet and tight, so the page feels native on every machine. Numerals are tabular everywhere (`font-feature-settings: 'tnum' 1`), so clocks, costs and counts do not jitter as the page updates live. Monospace is kept for code: Signals, commands, tool calls and logs.

### Hierarchy

- **Title** (600, 16px, 1.4): the run header and the drawer's Feature title.
- **Name** (600, 14px, 1.4): a Feature's title on a card.
- **Body** (400, 13px, 1.4): everything else; secondary lines are 12 to 13.5px in Muted.
- **Label** (500, 12px, 1.4, Muted): Mat names beside their mark (600, 13px, Ink), a Mat's sentence (400), the drawer's next-mover words (Ink), a card's mover word and running-segment caption (400), section heads, column heads, meter captions (11.5px). No text a person reads to act on is under 12px. Sentence case, never uppercase, never tracked. The drawer's "Your move" line is 13.5px, 600.
- **Code** (400, 12px, 1.5, mono): code, commands, Tool calls and the folded Transcripts.

### Type ramp

The CSS uses only 11.5, 12, 12.5, 13, 13.5, 14 and 16px, plus `1em` headings. A spec holds the ramp.

### Named Rules

**The Mono Means Code Rule.** Monospace marks what is typed or logged: a Signal's name, a command, a Tool call, a Transcript. Names, counts, times and costs stay in the sans with tabular figures.

## Layout

The page never scrolls as a whole: the bar (the mark, Today / Board / Table / Overview / Fleet / Measures, and links to the Tracker and pull requests) and the run header with its numbers stay fixed, and only the content beneath scrolls. Below 480px height or 400px width (a landscape phone, 400% zoom) the bar and header scroll with the content, so the Features stay reachable. Content fills the window's full width, with no cap: 24px side padding, 32px from 1800px. The UI is a desktop tool, so wide screens give the Board's Mats, the Workflow map and the Logbook more room instead of empty margins. Prose alone keeps a measure: a Step's prompt and a Workflow's line stop at 75ch. On the Workflow and Logbook pages the side column grows with the window, from 20rem to 28rem. At 760px and below the padding drops to 12px, the bar wraps (the mark stays at its left on every page, 12px from the nav, so the Board, a Logbook and a Workflow page keep one bar), the view tabs narrow to 8px side padding so all six fit one line at 390px and wrap within the nav, never past the window, where it is narrower still, and the run numbers pack tighter. No view scrolls sideways on a phone: a wide table scrolls inside its own region. A visually hidden `role="status"` region announces a rise in waiting or failed Features, and a skip link jumps to the panels.

**What waits on the person is said first, in every view.** On Today it is the first band, **Your move**. The run header's numbers end with "your move" and its count, in every view: each Feature in Waiting on you and each pull request that asks the person for more than a review (a request for changes, a conflict, red Pull checks), the same set Today's Your move band holds, so the header, the band's count pill and the tab's title never disagree. The stacked Board puts Waiting on you first, so it needs no line of its own. The Overview's sections and the Table's default row order follow the stacked Board's order, what needs the person first: Waiting on you, Building (the Current build), Pull request, Queue, Shelf, Merged. Only the wide Board keeps the order a Feature moves, below.

**The Board is for triage.** It holds six Mats, one per Standing, in the order a Feature moves: Shelf, Queue, Building, Waiting on you, Pull request, Merged. That is their order in the page's source, so Tab and a screen reader meet them left to right. The Board is a size container (`board`). When it is at least 1200px wide, the Mats stand side by side, each an equal share of the width with a 12px gap; each Mat holds one card per row, a card's parts stack (title, time and cost, Standing, what it says, Tickets) (a Waiting on you card puts its Answer after its reason and Next step, so the action follows the explanation) with its clock on the left, and its Steps bar wraps. Below 1200px the Mats stack, 20px apart, in the order that puts what needs the person first: Waiting on you, Building, Pull request, Queue, Shelf, Merged. CSS `order` moves them; the source order stays. Stacked, a Mat's cards fill a grid of as many as fit, at least 280px each (420px in Waiting on you, whose cards carry a reason and a Next step).

**Today is where the page lands.** A bare `nightjar ui` opens **Today** (`/#today`), whatever view the person used last: three bands in one column at every width, in the order a person who comes back asks their questions. **Your move** holds each Feature in Waiting on you as its Board card, then each pull request that asks the person for more than a review (a request for changes, a conflict, red Pull checks); while it holds a card it takes Waiting on you's strong wash and 2px amber edge, as that Mat does, the only amber band, and its cards leave their Tickets row to the Board. With nothing there it says "Nothing needs you." in Muted, with no wash. **Done since you left** lists, newest first in a grid of cards at least 320px wide, every Feature whose pull request opened or merged inside the window, as its Pull request or Merged card, short of its Tickets row and its cost by stage (they are on the Board), so that at 1440 by 900, with a row of cards in Your move and one in Done, Running's heading and the top of its first card show without a scroll. A Feature shows in one band only: a pull request in Your move has no card in Done, yet Done still counts it, as it did open, and says where it is ("2 pull requests opened (1 in Your move), 2 merged"), so the count and the cards agree. Each card keeps its own Standing's hue on its edge and its Mat's mark beside its words (a green triangle, an Ink disc), as the band, holding two Standings, stays on Paper. Its heading says the window ("Done since 6:02 PM", the weekday for another day, the date for a week or more, "Done today" on a first visit) with a count pill, and a Muted line counts them ("2 pull requests opened, 1 merged"). At most 8 show; the rest are one link to the Table's completed filter. With none it keeps its place and says "Nothing finished since 6:02 PM." A Code host that cannot say which pull requests merged is said in a Muted line. **Running** holds each build in flight as its Board card, says in a line what the run is doing where no card says it (off or stopped, the command to start it being the run header's to say; paused, until when and why, though not the next look of a Pause on the Daily limit; idle, with the next poll's countdown), then the Queue in a line after its purple square: how many, and the next Feature, with a link to the Board. The window moves on by itself, and nothing clears it: the browser keeps, by repo and nowhere else, where it starts and when the person last had the page in view. Back after half an hour or more, it starts when they left; back sooner (a reload, a look at another tab) it stays. Each live event redraws Today with the other views.

The tab says who waits: its title leads with the run header's your move count, the Features in Waiting on you and the pull requests that ask more than a review ("(2) nightjar · o/app"), and its icon, a Paper crescent on an Ink tile drawn from the page's own tokens, carries an amber dot while that count is above zero. Neither changes while nothing is the person's move.

When a live event moves a Feature into Pull request or Waiting on you, its card lands there once (it drops 8px into place and fades in, 480ms, ease-out) and that Mat's count pill pulses once (a 2px ring of the Mat's hue widens and fades, 900ms). No other move animates; both are off under reduced motion.

**Motion explains change, and nothing else.** One curve, `cubic-bezier(0.16, 1, 0.3, 1)`, for every arrival. The focal moment: when a live event builds a Ticket, its card's progress ring sweeps from the share it had to the share it has (700ms), the one place the page marks work landing. The Feature drawer slides 32px in from the right and is opaque by a third of its 260ms, over a Scrim that fades in 200ms. A box picked on a map brings its detail in from 35% opacity and 4px below (220ms); the box's fill and stroke ease 150ms. The Key, a Next step and Every entry ease their height open (220ms, `::details-content` with `interpolate-size`), their chevrons turning 150ms. Controls, chips, tabs and cards ease their colour on hover in 120ms. A live swap replays none of these: a map's detail keeps still when the event redraws it.

**Work in flight moves once, so the eye finds it; what needs the person holds still and stands out.** Static words such as "Building" are easy to miss, so each Feature Nightjar is building now has one thing that moves while it builds, and only one: its progress ring carries a fainter Building Blue arc that runs round its track, one turn in 1.6s, linear, under the built share. A building card with no ring (no Tickets counted) and a building row in the Table, which has no ring, shuttle the half-fill of their Steps bar's running segment from side to side instead (1.1s, ease-in-out). Every other building mark stands still: the Building Mat's mark, a building Ticket's mark, the drawer's building Step and the Table's dot. On a Logbook page the one loop is the dashed ring round the map's part in flight; its Building now line shows the ring without its running arc, and its marks stand still. A mark in a Key stays still, and nothing moves on a card that is not Building, so a stopped or paused run is still. Waiting on you gets no loop: while it holds a Feature, its Mat takes the strong wash and a 2px edge of Needs-Person Amber all round (as a Logbook's part in flight does), so the person's Mat is the heaviest on the Board without moving; its card still lands once when it arrives. All of it stops under reduced motion, where the running arc is hidden and the half-filled shape alone says building.

**The Table is for comparing**: one 40px line per Feature, what needs the person first until a column head sorts it, no cell wraps, the title and outcome cut with an ellipsis (the whole text in their `title`) while an action always stays in view; the Standing is its word after a dot of its hue, then the next mover; time and cost are right-aligned; the Progress cell lays the Tickets, the Steps bar and its words on one line. It scrolls sideways below a 36rem minimum. **The Overview** is a section of plain lines per Standing, Waiting on you first, each washed and edged in its Standing's hue like its Mat, under a 13px, 600 heading led by the Mat's mark and followed by the same count pill; the Current build takes Building's hue and mark. The week's counts above them stay on Paper.

**The Fleet is for the Builds**, read by their Features: a shelf per repo, headed, when there is more than one repo, by the repo's name in a 14px, 600 heading with "3 Features, 9 Builds, $4.20 today" beside it in Muted 12px, holding one 40px line per Feature in the Table's style (a table that scrolls sideways below a 36rem minimum, the title cut with an ellipsis and the whole text in its `title`, time and cost right-aligned). A line speaks for its Feature's latest Build; the others open beneath it. A healthy line stays on Paper, its Feature's Standing in its word after a dot of its hue; only a line in trouble is washed, so the few that need the person stand out even when a filter reorders them: a Failed line in Fault Red, a Handed back, Stuck or Costly one in Needs-Person Amber. The Builds beneath a line are never washed. The Build's own state has a mark and its words (see Fleet below). It follows the page's live swap and holds no state of its own.

The Session page and the Logbook page share the bar (with a way back to the Board) and the scrolling region, and use the same column. Spacing steps are 4, 8, 12, 16 and 24px (off the scale: a stacked Mat's bottom margin is 20px and the gap between its cards 10px). Interactive controls are at least 24px tall, and 44px under `pointer: coarse`.

## Elevation & Depth

Flat. Surfaces are told apart by a 1px Hairline and, for a hover or a selection, a step to Paper Wash or Paper Shade. The one shadow is under the Feature drawer, which floats over the page above a Scrim. Three other `box-shadow`s are not elevation: the expanding ring on the live blip dot, a pulse; an inset 1.5px Paper ring that parts a building mark's half-fill from its rim; and an inset 1px Hairline that rules the Fleet's sticky Actions column off from the row it scrolls over. Nor is the fade at a map's clipped edge: a mask on the scrolling region that lets the map run out to transparent, with no shadow, no hue and nothing lifted.

### Shadow Vocabulary

- **Drawer** (`--shadow-pop`: a 1px ink ring at 5%, then 3px/6px and 9px/24px drops at 10% and 20%; white 7% and black 30%/45% in the dark scheme): the Feature drawer only.

### Named Rules

**The Flat Page Rule.** A card, a Mat, a row, a box and a fold sit on the page with a Hairline and no shadow. Only the modal drawer is lifted. A scroll-edge fade is not elevation and does not break it.

## Shapes

Soft, small radii. Controls (view tabs, action links, fold, copy and close buttons), meters, code blocks, tool-call lines, the amber help box and the Session page's `.run` blocks are 6px. Cards, Mats, Today's bands, the Overview's Standing sections, a Workflow page's cards, the Logbook's where-it-stands box and the drawer's move box are 8px; inline `code` and the Table / Map switch's buttons 4px; Steps-bar segments 2px. The 10px state marks of a Build and of Stuck and Costly round their corners by 1 or 2px, so a square reads as a mark and not a box; these are part of a mark's shape, outside the radius scale, and the detector's advisories on them are expected. The drawer is square, flush to the right edge with a Hairline on its left. Chips and the run header's state tag are pills. Ticket marks and the person's mover disc are circles; Nightjar's mover is a hexagon; a Mat's mark takes its Standing's shape.

Rules and borders are the 1px Hairline (2px at a quote's left edge in a spec), the Hairline mixed with a Standing's hue by `--edge` round a Mat and its cards (the full hue on a card's hover), the 2px Needs-Person Amber edge of a holding Waiting on you Mat and Your move band, and the Pending rule under the Table's header row. A mark or a Steps-bar segment draws its own 1 to 1.5px ring in its state's hue, dashed for waiting, not reached and a draft: the ring is part of its shape, never a container's edge.

## Components

Native and restrained: every control is the platform face on Paper, a text button or a Hairline outline, and a hover is one tonal step, never a colour.

### Navigation

A 40px bar on Paper over a Hairline. The mark is 13px, 600, in Ink. View tabs are links, each to its view's own URL (`/#today`, `/#board`, `/#table`, `/#overview`, `/#fleet`, `/#measures`), so a view can be bookmarked and Back returns to the last one; a bare `/` always opens Today, and no view is remembered. They are 28px high (44px on touch), 10px side padding (14px on touch, 8px at 760px and below), 6px-radius, undecorated text in Muted; hover steps to Paper Wash and Ink; the active view, `aria-current="page"`, is on Focus Blue's 20% wash in Ink at weight 500. The Session, Logbook and Workflows pages link back to `/#board`. The links to the Tracker and pull requests sit at the right as bordered action links with a small external-link mask icon. Focus is a 2px Focus Blue outline, 1px offset.

### Mat

One Standing's Features. Its head is a line at least 28px tall: a 10px mark in the Standing's hue and shape, the name (13px, 600), the count as a pill of the Standing's hue in On Fill at 600 (at least 20px wide), and the fold button at the right. The sentence that says what puts a Feature there ("Has the Go. Waits for a free Slot.") is for a screen reader only; a sighted person finds it in the Board's Key. Then its cards, or a Muted line that says why there are none.

**Marks and colour speak; words are kept for what they cannot say, and a mark a glance needs carries its word.** A card does not repeat its Mat: no "On the Shelf", "Queued" or "Building" word (the Mat's name, hue and mark say it; a building card's progress ring stands in its place, and only "Finishing" is said). The next mover is its mark with a short 12px Muted word beside it, "you" or "Nightjar", at the card's top-right corner at every width (stacked, the card's clock steps aside 40px for "you", 70px for "Nightjar"; on the wide Board, and on a Shelf card at every width, the id line does), so it never falls onto a line of its own, with "Moves next: You" as its tooltip and for a screen reader (the word itself is `aria-hidden`). The Table keeps the mark alone: its one no-wrap line already says the Standing beside it ("Waiting on you"), and the Key sits over its chips. A Board card names its Steps bar's running segment in a 12px Muted caption beside the bar ("Tickets, running"), only that one; the Table's bar has none. No line counts the Tickets again over their eggs. A Queue card's place is "1st in line". A Next step shows its first line and folds the rest; a waiting card shows only its first line, and leaves the rest and its plain sentence to the drawer. The legends of the marks, the Steps bar's segments, the two movers and each Standing's sentence sit under one **Key** at the top of the Board (and of the Table, the Logbook's map and a Workflow's map): a 12px Muted summary with a chevron. It is open on a person's first visit and folded on every visit after, so the cards come first; a person who opens it again keeps it open, as the browser keeps the fold they last chose, one choice for every page's Key, and a live swap keeps it.

### Fold

Every Mat folds. The fold button is 24px square (44px on touch), 6px radius, on Paper in Muted, edged in the Mat's hue mixed into the Hairline, its edge turning the full hue and its chevron Ink on hover; its chevron points down while the Mat is open and right while it is folded, and `aria-expanded` says which. A folded Mat keeps only its head: mark, name and count. As a column, a folded Mat narrows to 44px, its fold button on top and its name set vertically. Merged starts folded; the browser keeps what the person chose for each Mat, so a live update never reopens one.

### Feature Card

Paper, 8px radius, 12 by 14px padding, a 1px edge of its Standing's hue mixed into the Hairline by `--edge` that turns the full hue on hover. It reads top to bottom: its id (12px Muted) over its title (14px, 600; a Feature whose title the page has not read says "title not read yet" in Muted at 400, rather than repeat the id), which opens the drawer and says so at rest with a 1px underline of Ink mixed 40% into Paper, 3px below, turning full Ink on hover (as a title in the Table does); beside it, its Logbook link stays quieter, 12px Muted at 400 over an underline of Muted mixed 30% into Paper, turning Ink on hover; with its time and cost or its action (Answer, Open pull request) at the top right (a Shelf card's date and Give the Go, and a Pull request card's Open pull request and its run's time and cost, are too wide to share the title's row, so they sit under the title at every width, as on the wide Board, 12px apart, the second wrapping under the first where the card is narrow, the time and cost kept together; a Pull request card in a Today band keeps the same spacing); the next-mover mark; its Standing in words in the Standing's hue; what it says; then, past a Hairline, its Tickets and Steps bar. A building card names the Ticket it is on by its title, in a 12.5px Ink line under its step, set in 20px when a progress ring leads the step so it lines up with the step's words. A waiting card is about three lines under its hand-back's words and their dotted `what to do` toggle: what it stopped on, the person's move, and its action. What it stopped on is the recorded reason's first line, in Ink at 500, 12.5px ("git commit failed: error: 1Password: agent returned an error"; a Stranded Feature's reads "Last recorded: …"), cut with an ellipsis past 160 characters; when that line does not hold the whole reason, often a raw log, the whole folds beneath it under a 12.5px Muted **Full reason** summary in the Next step's fold style, open across a live swap, its lines kept. Then its Tickets handed back, and its move: its Next step's first line after a Muted "Next step", else, with no Next step, one plain sentence in Ink taken only from what the page knows (the Signal, else the failed build): "Nightjar could not go on without an answer: answer what it asked, then give the Go again.", "Nightjar reached something only a person can do: do it, then give the Go again." or "Look into why the last build failed, then give the Go again." Its action follows: Answer, or Give the Go on a Stranded Feature, whose label already says its move. The drawer's move box keeps all the card leaves out: the plain sentence (a Stranded Feature's label sentence first), the whole reason, every line of the Next step numbered under a Muted "Next step", then the same action. The Next step is the Tracker comment's, worded for the comment's layout; a line that points "above" or "here" is worded for the page instead, in one mapping beside the comment's words (`pageStepLine` in `src/next-step.ts`, keyed by those words, so an older status file reads the same): at the reason the card and the drawer show over it ("Fix the cause it stopped on."), never into a fold, at the pull request that holds the Review's issues or the failing Pull checks, else at Nightjar's comment on the Tracker ("Reply on the Tracker to the questions in Nightjar's comment."). A line already true on the card, such as the waiting Tickets above it, stays as written. The toggle opens a 6px help box on the amber tint with the steps in the repo's Signal names. The sentence, the reason and the first Next step set `text-wrap: pretty`, so no word strands on a last line. A Pull request card says when it opened and how long ago, then its facts in one Muted line split by middots: draft or published (a dashed Shelf Grey ring or a filled green square), its checks in their hue's words, a conflict in Fault Red, a request for the person in amber. A Merged card says when it merged, links its pull request (the link and when sit 12px apart, wrapping where the card is narrow) and shows what all its Sessions took.

### Next-Mover Mark

Who moves next, on every card but a Merged one, as a 10px mark and a 12px Muted word 5px beside it: a solid Ink disc and "you", or a Queue Violet hexagon and "Nightjar". A screen reader hears "Moves next: You" (or "Nightjar") instead. It sits in the card's top-right corner, and in the Table after the Standing's word, the mark alone. The drawer repeats it larger.

### Status Mark

14px, circular, one per Ticket, the Hue-Plus-Shape forms above. Waiting is a dashed 1.5px Pending ring. Building now's stepper in the drawer uses the same 14px marks; the drawer's track uses 12px ones.

A build in flight leads its card's Building word, and the Logbook's Building now line, with a progress ring: a 14px ring whose Building Blue arc runs clockwise from the top by its Tickets built out of all (2 of 3 is two thirds round), over a track of Building Blue mixed into Paper by `--edge`. The ring is the measure, never fuller than the count, and says it in its label ("2 of 3 Tickets built"). A build with no Tickets has no ring, and the Logbook falls back to the half-filled mark. A Mat's head keeps the half-filled ring: it marks the Standing, not one build.

### Steps Bar

One 18 by 8px, 2px-radius segment per stage of a Feature's latest build (Tickets, Steps, Review, Review rounds, Pull checks, Feedback), 2px apart, in an `<ol>` beneath the Tickets on a card and in the Table's Progress cell. It keeps the Hue-Plus-Shape Rule. Each segment's `title` and a visually hidden text name the stage, its state, its Sessions and their cost. On a Board card the running segment is also named beside the bar in a 12px Muted caption ("Review rounds, running"), wrapping under it where the card is narrow. A legend of the forms, folded under the Key, sits once above the Board and once above the Table's chips.

### Chips and Table

Chips are 24px-tall, 12.5px pills on a Hairline in Muted; the pressed chip is on Paper Shade in Ink, weight 500. A chip that names a Standing is Ink on an edge of its hue, washes on hover and, pressed, takes the strong wash and the full hue as its edge. State chips are followed by an `Outcome` group, one pressed at a time, with `aria-pressed`, and a Muted line says `Showing n of m Features` while a filter is on. Table headers are 12px Muted buttons that turn Ink when sorted, with a rotated-border chevron, over a Pending rule; rows have Hairline bottom borders and are washed in their Standing's hue, stepping to its strong wash on hover. A row's Standing dot takes its Mat's hue; a failed Feature's row turns its wash, dot, Standing and outcome Fault Red.

### Fleet

A Key (folded, like the other views') shows only the Stuck and Costly marks, since the state chips name each state beside its mark. A Build's state is a 10px mark and its word at the start of its cell, in its own hue and shape, so hue never tells it alone: Queued a rounded square in Queue Violet, Building a half-filled ring in Building Blue, Handed back a diamond in Needs-Person Amber, Draft opened a triangle in Built Green, Failed a ring with a cross in Fault Red and Stopped a hollow square in Shelf Grey, so it never reads as Queued's filled one. A Failed Build turns only its state cell Fault Red; its reason stays Ink. A Feature's line holds its latest Build's state (the reason in its `title`), led by a 24px button with a Muted chevron that opens its Builds and points down while they show (`aria-expanded`); its id as the Tracker link; its title as the link to its Logbook, with a Muted small after it: why a Failed or Handed back latest Build ended, cut with an ellipsis and whole in its `title`, kept at every width; else the latest Build's kind and ordinal ("Feedback round, 4th Build"), hidden below 760px, and nothing for a first Build from the Go; Its Builds, the run of marks, empty for a Feature with one Build, whose mark would repeat its state: up to 12 Build marks oldest first, each centred in a 24px link box that opens the Logbook at that Build, "n earlier" in Muted before them when there are more, the latest outlined 1.5px in Ink and named "the latest" in its label beside its ordinal, kind and state; its Standing; Ended, when the latest Build ended, or "running 20m" while it builds; the cost of all its Builds; and Actions. An opened line shows its Builds beneath it, newest first, as a nested table of 32px rows inset under the line on Paper: the Build's kind ("From the Go", "Pull-check fix", "Conflict fix" or "Feedback round") with "4th Build" in Muted beside it, its state, its base branch in `code`, when it started, its time, its cost, what it is doing now (the running Session's last tool call, in `code`) or why it ended, and its links (the Logbook at that Build, the draft pull request, and the branch's compare view while it builds) as bordered action links. A reason an older Build repeats is said once, by the newer: the older says "Same reason as the 6th Build" in Muted, the whole reason in its `title`. A running Build's time is counted by the browser, as the Table's is. A repo with no Build has no shelf; a Fleet with none says "no Builds yet" in Muted.

The Fleet puts problems first, by each Feature's latest Build: Failed, Handed back, Stuck, Costly, Building, Queued, then the rest, the latest to begin first in each (the Queued in the Queue's order); the shelves follow, the repo with the worst trouble first. A Building Build is **Stuck** once it has written no Logbook entry and no Transcript line for 10 minutes, and **Costly** once its running work has passed 80% of its cap, the Session in flight estimated from its Transcript; the person sets both (`stuckMinutes`, `costlyShare`) in their own config. Each says so after the state's word, in a 10px mark of its own shape in Needs-Person Amber and its word in Ink at 500, so the hue never tells it alone: Stuck two upright bars, Costly a bordered bar filled to four fifths. A Build both Stuck and Costly shows both and ranks as Stuck. The Key shows the two marks. Their tooltips hold no clock time, so the page does not change between events.

The Fleet spans every repo the person's run builds in, the Home repo and each repo recorded in `~/.nightjar/repos.json`. Each repo's shelf names it, cut with an ellipsis and whole in its `title`, and says "missing" in place of its spend when its folder is gone; each line links its title to its Feature's Logbook in its own repo, and each mark of its run to that Logbook at its Build (the title the latest Build recorded, else the Tracker's as the Board names it, else the Feature's `#id`) (another repo's at `/features/<id>?repo=<name>`, read from the root the run recorded for it), and its compare view to that repo's own Code host; a repo whose .factory/ cannot be read names its Feature in plain text and its marks link nowhere. A health strip sits above the Key, in the numbers' style of the run header: Muted 12px labels with Ink figures at 500 on one wrapping line (building now, queued, failed in the last 24 hours, need you, and spent today across repos). It counts Features, each by its latest Build, as the lines do. Failed in the last 24 hours turns its figure Fault Red at 600 while it is above zero; need you counts the Features whose line is washed (Failed, Handed back, Stuck or Costly) and turns its figure Needs-Person Amber at 600 while it is above zero. Building now, queued and need you are native buttons, their figures dotted-underlined as the spend's is: building now and queued press the matching state chip, and need you shows only the washed lines; each shows the Table's filled style while pressed. On the Fleet the run header's own numbers (the Home repo's spend, built today and waiting on you) are hidden, so the strip's spend across repos is the one dollar figure on screen. Spent today is a native `<details>` whose summary is the dollars with a dotted underline, as a Table row's cost is; open, it lists each repo with its spend, the one that spent most first, and a repo that is missing says "missing" in its place. Its fold stays open, and focus stays on its summary, across a live swap. A repo that cannot be listed gets a line in Needs-Person Amber under the figures: its folder is gone from disk (missing), its .factory/ could not be read, or the run has not fetched it yet and only a Queued Feature names it; the Tracker's Queued Builds for it are listed in every case.

The Fleet filters its lines in the browser, in the Table's chip style, above the count. The latest Build's state is one chip per state, each with its 10px mark so no state is told by hue alone; the time range (Started: Any time, Last hour, Last 24 hours, Last 7 days), the repo, the Feature and the base branch (any of a Feature's Builds) are four native selects, one control each so the bar stays short above the rows, each a Muted 12.5px label and a 6px-radius control that takes the page focus ring. Every one is a native button or select, so a keyboard reaches and presses it and a screen reader hears its pressed state, and each keeps its focus across a live swap. A chip pressed shows the Table's filled style; a select left on "Any" filters nothing. The filters combine, a line must pass every one. A Feature whose latest Build is in a Slot, or Queued for one, is current, so no time range hides it. A shelf whose every line is hidden goes, its heading with it. The count says "4 Features, 11 Builds" in Muted, and beside it, not among the filters, an "Open every Feature" chip opens every line's Builds and shows pressed while it holds; each line's chevron opens its own. While any filter is on, a Muted "Showing 2 of 6 Features" line says so, with a "Clear filters" link-style button after it that takes every filter off; both are gone when none is on. The choices and the opened lines live in local storage and are applied again after each live swap; a repo, Feature or base that the Fleet no longer lists is dropped rather than left to hide every line.

The Fleet's last column, Actions, holds the buttons a Feature's line offers, each acting on its latest Build: **Stop** on a Building Build (a Build is Building only while its run is alive), last in the line and 8px apart from Take over; **Give the Go** on a Failed, Handed back or Stopped Build whose Feature has no Go and has no Build in a Slot; and **Take over** on a Queued, Building, Failed or Draft opened Build. The Builds beneath a line have no Actions, and Give the Go and Take over never show on a Feature that has merged, where they would act on finished work. Each button's `title` says what it does in a sentence, and its label names the Feature by id and title. Each is a native button in the page's outlined style (Paper background, one Hairline, 6px radius, 12.5px Ink, 28px high and 24px at least), pressed by the person and never by the page; the column is absent where the page has no Tracker to write to. The column sticks to the table's right edge, on its line's background behind a Hairline, so Stop stays in view while the table scrolls sideways on a narrow window. Stop ends a running Session and Give the Go starts paid work, so each asks for a second press: the first turns the button to "Stop it?" or "Give the Go?" in Fault Red at 600 on a Fault Red wash, and any other click calls it off. Take over, which only hands the Feature to the person, goes on the first press. A press disables the line's buttons and the line says "Working", then what happened in a 12px line beside them: Muted "Stopping", "Go given" or "Taken over", or, when the Tracker refused, the run said the Build had ended meanwhile, or the page or the run did not answer, the reason in Fault Red at 500 behind a 10px cross, so the fault is not told by its hue alone. A stopped Build turns Stopped on the next live swap. The line is a `role="status"` region, so a screen reader hears it, and it is written again after each live swap.

A Sweep is a grid above the shelves, after the Key: a 13px 600 heading (the Sweep's id, its title cut with an ellipsis, and a Muted count of repos, with "n no longer in the Sweep" when a repo was taken off) over a table in the Fleet's style, one 40px row per Feature under it, so one per repo, on Paper, washed only when its latest Build is in trouble, as the Feature lines are. Its columns are Repo (Muted, cut with an ellipsis), Feature, Build, Draft, Pull checks, Release and Links. Build is the latest Build's state, mark and word as a Feature's line has it, with Stuck and Costly beside it, or Muted "No Build yet". Draft says Draft (a dashed ring), Published (a filled square), Merged (a solid disc in Ink) or Closed (a ring struck through), the marks a pull request wears on the Board; Pull checks says Green (a Built Green disc), Red (a ring with a cross, the cell turning Fault Red) or Running (a half-filled ring in Building Blue); Release says In release (a filled bar in Built Green), Not yet (a dashed bar) or No release branch (a thin line), and speaks only of a merged change, so any cell with nothing to say is a Muted hyphen. The rows are problems first as the Feature lines are, by each Feature's latest Build, a Feature with no Build last, then by repo. A repo taken off the Sweep's `**Repos:**` line keeps its row and says "no longer in the Sweep" after its name in Needs-Person Amber at 500, a word and not a hue alone. A Sweep the Tracker cannot read leaves the last grids and a Needs-Person Amber line saying why. The Sweep menu among the Fleet's filters, a native select like its siblings, narrows the shelves to one Sweep's Features and shows only that Sweep's grid; it is there only while the page reads a Sweep.

### Run Header

The run's name (Title), a Paper Shade pill with the run's state (12px Ink at 500), and Muted 12px facts on one wrapping baseline. A run that nothing moves until the person acts (off, stopped, or Paused on the Daily limit, which starts no new build before tomorrow) is their move, so it is as loud as Waiting on you: its pill takes Needs-Person Amber's strong wash and a 1px amber edge, and under the header a line, as wide as its words, holds Waiting on you's amber diamond, the state in 600 Ink ("Nightjar stopped, so nothing is built until you start it again.") and what to do in Ink 12.5px: the `nightjar --watch` command with its copy button, or, on the Daily limit, raising `dailyUsd` in `~/.config/nightjar/config.json` and starting Nightjar again. The line takes the strong wash and the 2px amber edge with a 6px radius; it is not a banner, as it spans only its words, and has no glow and no coloured side. That Pause's own why and its next look are left out of the header facts, as the line says when it goes on. A Pause on a Usage limit or a Rate limit goes on by itself, so its pill stays Paper Shade. When the Tracker could not be read, that fact turns Needs-Person Amber and says when and why. The numbers beneath are Muted 12px with their figures in Ink at 500, but built today's figure is Built Green and waiting on you's Needs-Person Amber, both at 600. Once the day's spend reaches the daily limit, the spend number turns Needs-Person Amber at 600 with a plus mark of its own shape, and says it in words, naming the limit ("spent today $20.20, over the Daily limit of $8.00", "at" when equal); below the limit it reads "$3.50 of $8.00". A pause for the limit is the header's fact, not this number's.

### Drawer

A Feature's title, on the Board or in the Table, is a button that opens the drawer: a `<dialog>`, 640px wide (full width on a phone), flush right over a Scrim, the one lifted surface. It holds, top to bottom: a Close button; the Feature's id and title (16px, 600); the move box, on Paper Wash with a Hairline and an 8px radius, saying "Your move" or "Nightjar's move" beside the mover's mark with the action to take, or "Nothing left to do" in Muted; "Where it is", the six Standings in a wrapping line, those passed a green disc with a check, the current one a Focus Blue diamond in Ink at 600 with `aria-current`, those ahead a dashed Muted ring; then, while a Slot holds the Feature, Building now. A Feature the page reads from the Tracker adds its spec and its Tickets in Build order, each led by the card's egg (a closed Ticket built, an open one the dashed waiting ring), each Ticket's acceptance criteria folded under a `<summary>`, and its Logbook section last; a link in the spec or the criteria is underlined, as the page's other text links are; any other Feature has a link to its Logbook. Sections are ruled by Hairlines.

### Building Now

A Hairline-ruled section of the drawer: a Muted caption with the live blip dot (a 2s ring, off under reduced motion), the Feature's title, a vertical stepper of Ticket marks, the card's own eggs (a Ticket that waits for another is the dashed ring with its reason in Muted; only one left for a person gets the amber bang and amber words), a 2-up grid of elapsed and cost meters on Paper Wash, the cost fold, the tail of the Session's Transcript as a code block, and links to the Session and the Logbook.

### Cost Fold

A build's cost opens into its stages and its models as a native `<details>`, folded by default, under a Pull request card, under Building now's meters and in a Table row's Cost cell, whose summary is the dollars with a dotted underline. A fold stays open, and focus stays on its summary, across a live swap.

### Last seven days

The Overview opens with one wrapping row of four counts: Features completed, failed and handed back, and the dollars spent, each a 16px 600 number and its words. The three counts of Features link to the Table's outcome filter; where they come from is the heading's tooltip. A zero is a zero, never an empty section. The Measures' line of the last 30 days follows straight under it, in the run header's quieter stat style (12px Muted labels, 500 Ink values), so the Overview's figures sit together above what needs the person.

### Measures

The Measures tab (`/#measures`) is a ledger read in three passes, all in Ink, with hue kept for state. Its heading carries a Muted "merges read 02:05 PM, once an hour", the hourly read of merges and not the run header's read of the open pull requests, and, to its right, a native button group named "Period" (7 days, 30 days, 90 days) in the Table's chip style with `aria-pressed`, 30 at first; the choice is the panels' `data-window`, so a live swap keeps it, and the URL's (`/#measures/90`; `/#measures` alone is 30), written in place so Back still returns to the view before, so a reload keeps it and it can be bookmarked; the bar's Measures link carries it too, and stays current. Every window is drawn at once and only the picked one shows. A Muted line says what each arrow compares with, or that the ledger reaches no further back, and, when a figure has none, the rule: a figure gets no arrow while it rests on fewer than 3 merges or drafts, in either period, or on fewer merges than drafts not read yet. Then the window's lead, its one 16px line and so its weightiest: what it lost or reworked in 600 Ink, its share of spend in 600, then the spend in 400 ("$38.77 lost or reworked, 52% of the $73.88 spent"; "Nothing lost or reworked of the $12.00 spent"; "Nothing spent in the last 7 days"), and under it at 13px the change in Ink with its triangle, saying "than the 30 days before" for everyone, and the share then in Muted (when the days before spent nothing, "nothing spent the 30 days before" with no triangle). The headline is a `<dl>` of five figures in a grid ruled by 1px Hairline gaps: a Muted 12px label, a 14px 600 Ink figure with a Muted small beside it ("median of 12 drafts", "$41.20 spent ÷ 9 merged", "of 19 drafts, 6 not read yet; next read 10:56 PM", a median time in whole minutes under an hour, "38 min", then "15h 21m", then "1d 12h"), and the change, a small triangle that points up or down, its words short in Muted ("$1.30 more") with "than the 30 days before" for a screen reader alone. A figure too small to compare has no triangle, only Muted words in its place ("1 merge, too few to compare", "2 drafts before, too few to compare", "4 drafts not read yet, too soon to compare"; on Merged pull requests, whose small already counts them, "too soon to compare"). A change is never red or green: more spend is not always worse, and the words carry it. A share that rounds to 0% without being nothing reads "<1%". **Lost and reworked** opens on a Muted lede that says each Session is counted in one row only, a round inside a Build that did not land counting with that Build, then a list of native `<details>` rows, the costliest first: a summary of what it is, its dollars or count, its share of spend and its change, over a 4px bar in Ink at 45% as long as its share; opened, the row says what to change in Ink 13px (setting names in `code`) and lists up to eight Features, Sessions, calls or tests, each linked to its Logbook or Session page and named by its title where the page knows one, then a Muted fold of their own, "and 4 more", with the chevron the rows use, that opens the rest in place and stays open across a swap. The Builds that did not land list their reasons instead, the costliest first: each reason in Ink ("Failed: git commit failed: the index is locked") with its count of Builds in Muted and its dollars in 500 on the right, and under it, indented, its Features as one wrapping line of links, each with its dollars in Muted. A kind with nothing in this window but something in the one before gets no row: a 12.5px Muted line under the list names them ("None this time: Flaky tests (1 before), Pauses (1 before)"). With no row at all the lead has already said nothing was lost or reworked, so the list says only "No refused tool calls, flaky tests, failed setups or pauses either." The folds stay open, and focus stays on a summary, across a live swap. **Where the money went** draws two ranked bar lists (by kind of work, "Building Tickets", "Reviewing the diff", "Review rounds" and the rest, a kind of rework's small saying what of it was spent in Builds that did not land, "5 Sessions, $2.00 of it in Builds that did not land"; by model with its cache share, and a Muted "83 of 86 Sessions recorded their models" when some did not) and each day's spend as a row of Ink columns over a dashed Needs-Person Amber line at the Daily limit; a day over it is Needs-Person Amber with the run header's plus mark above it, so hue never tells it alone, and the heading says the limit and how many days passed it; a visually hidden table holds every day. **Flow** follows the Builds that began from the Go in the window as stages ("25 Builds began from the Go in these 30 days"), each in its Standing's mark (began a Queue square, opened a draft a Pull request triangle, merged a Merged disc), a chevron leading each stage after the first so a narrow window wraps the two together, with its off-ramps beside them in their own marks (handed back, failed, stopped, still building), their counts at 14px 600, a Muted line when the figures' count of drafts differs ("Merged pull requests above counts the 19 drafts opened in these days, whenever their Builds began."), the median from a draft to its merge, and a Muted line of the Sessions by how they ended with the median a Session ran ("86 Sessions: 75 done, 10 failed, 1 stopped."). **Change first** closes the window: the one or two costliest rows of Lost and reworked, each on a Hairline as a link in 500 that opens its fold and scrolls it into view (the URL stays on the tab), its dollars in 600 and its fix line in 12.5px Ink. Below 760px the headline stacks to two columns, an odd last figure taking the whole row, and a bar's figures wrap under its name, a long small wrapping within its own column so the name keeps its words. The Overview keeps one line of it under the Last seven days counts, named as the tab names them (Lost or reworked with its share of spend, Merged pull requests, Autonomy, both costs), and a link to the tab.

### Session Page

`/sessions/<id>`: one hairline-bordered `.run` block per ledger line, 6px radius, holds its Feature, Ticket, kind, outcome, cost and duration as a wrapping grid of 12px Muted labels over values. A Session that had Tool calls refused gets a Refused field across the whole grid: each refused call in `code`, then a hint naming `allowedCommands` in `factory.json`; on a Logbook page, whose `.run` line hides its labels, the Refused label shows, so the calls never read as the outcome. The Transcript below, under the heading "Transcript", is a Hairline-ruled list of Passages: the Coding agent's own words in the sans at a 72ch measure, which say what the Session was doing, then the Tool calls it made before it next spoke, folded under one 12px Muted summary with a chevron ("3 tool calls · Bash ×2, Edit"; 44px on touch). Each Passage has a mark in a 22px gutter, the Logbook's marks in their hues, so the column reads as a timeline: a Fault Red ring with a cross where one of its Tool calls failed (the fold's summary then ends "· 1 failed" in Fault Red), a Built Green disc where it changed a file (Edit, Write), Building's half-filled blue ring on the newest Passage while the Session runs, and a 6px grey dot otherwise; a failure outweighs the rest. Opened, each Tool call is a 12px mono line with the tool's name in Ink and weight 600 (Built Green for a call that changes a file), a call the Session's settings refused ends in a "refused" tag, 11.5px Ink at 500 on an `--ask-bg` pill, so it reads apart from a call that ran and failed, and each result is folded again ("Output · 4 lines"), opening a code block 24rem tall; a failed one says "Failed" in Fault Red and its block is washed in Fault Red with a Fault edge, and one that printed nothing says "Failed · no output" with nothing to unfold. The words and outputs take their own direction (`dir="auto"`) but keep to the page's side, by their mark. In a forced palette (Windows High Contrast) the marks keep their shapes in the system's text colour, and the fold's words still say which call failed or changed a file. On touch, every fold's summary is 44px tall. A followed Session joins Tool calls that arrive in a later event to the Passage already on the page and counts them again. It links back to its Feature's Logbook.

### Logbook Page

`/features/<id>` follows the build live, in the run view the Workflow page set: under the Feature's id and title as the 16px, 600 heading, named as the Board names it, from the run's own files (the .factory/ folder it writes in the repo), else the Tracker's last read ("#id Title", the id in Muted at 400; "#id" alone when the page knows no title) with "Logbook of #id" beside it in Muted, then its Sessions and cost ("3 Sessions, $3.00"; while it builds, "3 Sessions done, 1 running, $3.00 so far", as the part building now says it, and the drawer's Logbook section says the same), one line says where the build stands (Building now with its step, written as every build's position is on the page, the Board card, the drawer and the Overview alike: the Ticket by its id, as the lists name it, and its place among the Feature's Tickets in brackets, "Ticket #3 (2 of 3), build, round 1 of 3", so the place never reads as an id; or the last decision that left it with a person, named by its Standing "Waiting on you" and ended with the same Answer link the Board's card gives it (none where the card has none, as for a failed build), stopped it, opened its pull request or paused it), led by its state mark, in a box washed and edged in that state's hue (8px radius, as wide as its words). Then, two columns from 1100px: "The build" card and a side that grows with the window from 20rem to 28rem. The card has the Table / Map switch; the map runs the parts of the build left to right as the Workflow map's boxes do (Start, each Ticket, a Step by its name, the Review, the Review rounds, the draft pull request, the Feedback round and the fixes after it), each with its name, how it stands as a 12px Muted line led by a state mark of its own shape (a filled Built Green disc for done, a half-filled Building Blue ring for building now, a Needs-Person Amber disc with a bang for with a person, a Fault Red ring with a cross for did not pass, a small Pending dot for started or in between), and its Sessions and cost; a part that went round again has the dashed loop over it ("3 fix rounds", "×2 visits"). The part building now and a part whose failure ended the build stand out from the rest, so the eye finds what is active and what stopped it: their box takes the strong wash and a 2px edge of their hue (Building Blue, Fault Red), and their words go to weight 600 (in Ink, since red text on its own wash would fall under AA); the part building now also wears a dashed Building Blue ring 4px outside its box that runs round it while the build works (off under reduced motion, where the dashed ring stays still). A failure the build got past (a later part was done, handed to a person or is building now) keeps its 1px Fault Red edge, its mark and its words in Muted, on the light wash every settled part has, and its words stay at their usual weight, so an old failure never outshouts where the build stands now. Its words also say what came of it, in the box (on a line of its own under how it stands), the table row and the detail alike: "setup failed, then passed" when the Logbook shows the part ran again and passed, else "then went on"; never a retry the Logbook does not show. Picking a box still draws its edge in Ink; the wash, the ring and the mark keep its state. The map's region fades at each clipped side and opens with the open part in view, as the Workflow map does. The part building now never shows a zero for the Session it runs, which the ledger has no line for until it ends: its box says "Session running" (or "2 done, 1 running"), and its row and detail say Sessions "1 running" ("2 done, 1 running"), Time "4m 18s running" ticking from when its step began (after the time of those done, "6m 00s done, 4m 18s running"), and Cost "known when it ends" ("$1.20, more when it ends"). The table has a row per part, the row of a part building now or of a failure that ended the build washed in its hue, a failure the build got past left unwashed with its mark; the legend names each mark. Under a Hairline, the open part's detail (the part building now, else the failure that ended the build, else the last): its Sessions, cost, time and rounds as fields, every figure a digit ("Rounds 1", never "one"); a part that ran no Session (Start, the draft pull request) says Sessions "none, so no cost" in place of a zero of each, and its table row "none" with empty cost and time, then its own entries in the Logbook's list style. A part the person opened, and the view, stay across each live swap. The side's card, "This build", gives how it started, its branch, its Workflow and its pull request (both underlined links, as the page's text links are), then a cost table by kind of Session with the total and time. While the Feature builds, the total is "Total so far" of the Sessions done, and a Muted line under it says "1 Session running: its cost is known when it ends.", as the heading counts them. Below the build card, in the same main column, the "Every entry" card folds the whole Logbook shut behind its heading and a Muted count (the open part's entries are under the map already; the fold keeps its state across a live swap); open, it holds one list of entries sits on Hairlines, each with a small mark whose shape tells its kind: a grey dot for a decision, a grey ring for a Session, an amber disc with a bang for a hand-over to a person, a Fault Red ring with a cross for a decision that did not pass (a fault, setup failed, thrown away, a Step not done, a fix that gave up), a half-filled blue ring for the build in flight (with its state word). A Session is a quiet `.run` block: when and a link to its page (which names its kind), then one 12.5px Muted line of its Ticket, outcome, cost and duration joined by middle dots, their labels for a screen reader only, with its summary folded; a decision is one 12.5px line with its time, a Signal's name or a command set as `code`, an opened pull request's address as an underlined link, and what it holds (a red check's gate report, the Review's issues, the Feedback left) folded beneath it as a code block. A fold stays open, and focus stays on its link or summary, across a live swap. A Feature with no Logbook file shows a quiet note above its Sessions.

### Workflows Page

`/workflows` is a ledger: one Hairline-ruled line per Workflow in the checkout's `factory.json` (and "No Workflow" first when no `defaultWorkflow` is set), read again on every request, with no event stream. The bar has "Back to the Board"; the Board's "Open elsewhere" nav links here. Each line holds, on the left, the Workflow's name in 14px, 600 as the link to its page, the `default` pill (Paper Shade, 11.5px, 500) and a 12px Muted line on which Features get it; on the right (beside it from 900px, under it below) what sets it apart from the others as labelled fields (12px, 500 Muted label over Ink): its Steps with each point in Muted, its output, and what it adds to the sandbox, "nothing" and "No Steps" in Muted. The loop every Workflow shares is drawn on no ledger line.

`/workflows/<name>` is one Workflow's page; the bar adds "All Workflows". With more than one Workflow it opens on a row of the others as links, like the Board's views (Muted, the open one on Focus Blue's 20% wash in 500 Ink). Then its name as the 16px heading with the `default` pill and the Muted line on which Features get it. Below, two columns from 1100px (stacked below that): the build loop's card, and a side of two cards that grows with the window from 20rem to 28rem. A card is a Hairline box with an 8px radius and no shadow, with a 14px, 600 heading.

"The build loop" card has a Table / Map switch at the head's right (a Paper Wash track, the shown one on Paper with a Hairline edge in 500 Ink), and opens on the map. The map is inline SVG at its own size, left to right in the order a build reaches it, in a region that scrolls sideways so the page never does. The region fades out over 56px at each side the map runs on past (a mask on the region, not a shadow or a hue), so a box cut off at either edge reads as more to scroll to; the page opens, and a chosen box scrolls, with the open box in the middle of the region, clear of the fades, whenever it would be cut off or under a fade (a live page keeps the sideways scroll where the person left it). A long map, such as a Workflow with several Steps at 1440px beside the side column, is clipped honestly this way rather than squeezed. A person's amber diamond and "Go" at its left has a Muted arrow into the first box; Muted arrows join each box to the next. Each box is 140 wide, washed in the hue of who runs it (Building Blue for the Coding agent, Queue Violet for Nightjar, Needs-Person Amber for a person) and edged in that hue mixed into the Hairline, with a 6px radius, all the same height: its name in Ink at 13px over at most two lines (ending in an ellipsis; the whole name is its `<title>` and its detail's heading), then who does it as a 12px Muted line led by a mark of its own shape, so hue never tells them apart (a 1.5px Muted ring for the Coding agent, a hollow 1.5px Muted square for Nightjar, the filled Needs-Person Amber diamond only for a person), then a Step's point in Muted and the states it is in ("off in factory.json", "under --watch only") in 11.5px, 500 Ink. The Workflow's own Steps take the strong wash and the full hue as their edge, with a 600 name, so the part it adds stands out of the shared loop. A box the repo turns off goes back to Paper with a dashed Pending edge and a Muted name. A box's own round is a dashed 1px Muted line out of its top, over and back down into the box it returns to (itself, or the Review for the Review rounds), with its words above it in 11.5px Muted ("up to 2 rounds", "again on each Go"); on a box that is off the line is dotted with a hollow head. The check's fix rounds, which every box that runs the check has, are said once under the legend instead of drawn on each box. Under the boxes, a Muted bracket under each run one stage of the Steps bar counts, with the stage's name in the 12px, 500 Label. The legend under the map gives each mark, the Step swatch, the off swatch and the dashed line in 12px Muted. The Table view is a row per box (stage, box, who, rounds, state) in the Board's table style, a box that is off in Muted. A Hairline under the legend, then the open box's detail: its name at 16px, 600, who does it with its mark and any state as a Paper Shade pill, its rounds (Muted label, 500 words), then its facts as labelled fields in columns (a fact that says nothing is set, such as "none" or "none, one round", goes unsaid) (12px, 500 Muted label over Ink), a prompt taking the whole row. A box in the map, its row in the table or a Step's name in the side card opens its detail and marks its box with a 2px Ink edge; the page opens on the Workflow's first Step, else the first box.

The side's first card, "What it adds to the loop", lists the Steps (each a link that opens its box), the prompt for each Ticket, the output and what it adds to the sandbox. The second, "Where a person comes in", lists the Go, a standing Go from a Source and a request for changes, each led by the amber diamond, its name alone (what it is and where it enters, in its tooltip and for a screen reader); then "Where it hands the Feature back": needs info and needs a person, each with its causes as a bulleted 12.5px list, a cause on a box that is off in Muted and ending "off in factory.json"; a Workflow with `output: "note"` adds a third, "needs a person: read the note". Under a Hairline, the pause as a Muted note led by two bars, never an exit. A `factory.json` that does not load shows its error in Fault Red in place of the ledger or the page; an address no Workflow has is a 404 page with a link to every Workflow.

## Do's and Don'ts

### Do:

- **Do** draw state with a mark's shape plus its hue, and say the state in words (Hue-Plus-Shape).
- **Do** let each Standing own its hue across its region: the Mat's wash, its cards' edges, its count pill, its map boxes.
- **Do** keep the Mats in the order a Feature moves in the source, and reorder them for the stacked Board with CSS `order` only.
- **Do** give a new Standing or mover a mark that differs in shape from every other.
- **Do** add every colour as a token to both `:root` blocks, and use it as `var(--token)` elsewhere.
- **Do** keep every text and state mark at WCAG AA contrast in the light scheme and the dark one.
- **Do** set sizes from the ramp (11.5, 12, 12.5, 13, 13.5, 14, 16px) and keep tabular figures.
- **Do** make every control at least 24px tall, 44px under `pointer: coarse`, and show Focus Blue's 2px ring on keyboard focus. An issue or pull request link in a card's head or a table cell reaches 24px tall on touch and below 760px through padding cancelled by a negative margin (upward only on a card's id, which sits over its title), so the line does not move; a link inside a sentence keeps its own height.
- **Do** honour `prefers-reduced-motion`: the live blip, a card's landing, a count's pulse, the ring's sweep, the drawer's slide, the ring's running arc (hidden), a running Step's shuttle, the ring round a Logbook's part in flight, a map detail's entrance, a fold's height and a chevron's turn all stop; colour changes stay. The reduced-motion rules are the stylesheet's last line, so they outrank every rule that moves.

### Don't:

- **Don't** add a banner, a glow, corner brackets, a grid texture or any HUD framing; that look is removed.
- **Don't** fill a card with a hue (it stays on Paper inside its washed Mat), set body text in a light hue, or draw a coloured left edge.
- **Don't** use uppercase or tracked labels.
- **Don't** shadow a card, a Mat or a box; only the modal drawer is lifted.
- **Don't** rely on colour alone for state.
- **Don't** add a theme, a toggle or a stored preference beyond a Mat's fold and the Key's: the page follows the machine's scheme and nothing else.
- **Don't** add a hue outside the set of the five states plus Focus Blue.
