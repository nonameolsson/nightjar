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

<!-- impeccable:design-map -->
Name: Nightjar UI
Colors: primary: light.accent #1d76cf; secondary: light.ask #956a0a; tertiary: light.blue #337ea9; neutral: light.bg #ffffff; tertiary: light.blue-ink #306e92; tertiary: light.built #1d7f52 (+9 more in the sidecar)
Fonts: ui-sans-serif (title, name, body, label); ui-monospace (code)
Spacing: xs 4px, sm 8px, md 12px, lg 16px, xl 24px
Radius: hair 1px, mark 2px, sm 4px, md 6px, lg 8px, pill 9999px, round 50%
North Star: "The Colourful Ledger"
Rules:
- The Hue-Plus-Shape Rule. State colour never travels alone.
- The Standing Owns Its Region Rule. A Standing's hue washes the whole region it holds: a Mat's field, its cards' edges, its count, a Table row, a map box.
- The Both Schemes Rule. Every text and state mark meets WCAG AA contrast in the light scheme and in the dark one.
- The Mono Means Code Rule. Monospace marks what is typed or logged: a Signal's name, a command, a Tool call, a Transcript.
- The Flat Page Rule. A card, a Mat, a row, a box and a fold sit on the page with a Hairline and no shadow.
Elevation:
- Drawer: --shadow-pop
Don't:
- Don't add a banner, a glow, corner brackets, a grid texture or any HUD framing; that look is removed.
- Don't fill a card with a hue (it stays on Paper inside its washed Mat), set body text in a light hue, or draw a coloured left edge.
- Don't use uppercase or tracked labels.
- Don't shadow a card, a Mat or a box; only the modal drawer is lifted.
- Don't rely on colour alone for state.
- Don't add a theme, a toggle or a stored preference beyond a Mat's fold and the Key's: the page follows the machine's scheme and nothing else.
- Don't add a hue outside the set of the five states plus Focus Blue.
- Don't draw a Build's mark as a filled shape, or a Standing's as a line glyph.
Do:
- Do draw state with a mark's shape plus its hue, and say the state in words (Hue-Plus-Shape).
- Do let each Standing own its hue across its region: the Mat's wash, its cards' edges, its count pill, its map boxes.
- Do keep the Mats in the order a Feature moves in the source, and reorder them for the stacked Board with CSS `order` only.
- Do give a new Standing or mover a mark that differs in shape from every other.
- Do draw a Build's state as a line glyph and a Standing as a filled shape, so a filled shape always means a Standing (see Marks below).
- Do add every colour as a token to both `:root` blocks, and use it as `var(--token)` elsewhere.
- (+4 more)
Map: src/next-step.ts
Map: factory.json
Full: .impeccable/design-full.md (read a section when you need its detail)

## Marks

Every mark on the page, with its shape and what it means. A shape means one idea: two marks share a shape only where they mean the same thing (a Ticket's building mark is Building's half ring). A Standing's mark is a filled shape (Shelf's hollow ring is the one exception, as the Standing with nothing in it yet; Merged's check has no inside to fill). A Build's mark is a line glyph: strokes or dots on no ground, never a closed filled area larger than a dot, in the hue of the Standing it most often leads to. A Standing draws its own shape wherever it is marked: on its Mat's tab, in the Table's and the Fleet's Standing cell, and on the drawer's track of the six Standings (in its hue where the Feature is, in muted elsewhere). Each mark is `aria-hidden` and sits beside its word.

| Mark | Shape | Hue | Means |
|---|---|---|---|
| Standing: Shelf | hollow ring | Shelf Grey | no Signal yet |
| Standing: Queue | rounded square | Queue Violet | has the Go |
| Standing: Building | half-filled ring | Building Blue | a Slot holds it |
| Standing: Waiting on you | diamond | Needs-Person Amber | needs info, needs a person, or its last build failed |
| Standing: Pull request | triangle | Built Green | its pull request is open |
| Standing: Merged | bare check ✓ | Ink | its pull request merged |
| Build: Queued | three dots in a row | Queue Violet | waits for a Slot |
| Build: Building | open arc (a ring with a quarter gap) | Building Blue | a Slot holds it |
| Build: Handed back | return arrow ↩ | Needs-Person Amber | needs info or needs a person |
| Build: Draft opened | arrow up out of a line | Built Green | opened a draft pull request |
| Build: Failed | bare cross ✕ (also a refused action's mark on the Fleet) | Fault Red | ended in a fault, or the Tracker refused the Signal |
| Build: Stopped | short thick bar ▬, one stroke | Shelf Grey | a person stopped it |
| Build: Paused | hourglass | Shelf Grey | a limit paused it |
| Mover: you | solid disc | Ink | you move next |
| Mover: Nightjar | hexagon | Queue Violet | Nightjar moves next |
| Ticket: built | disc with a check inside | Built Green | built |
| Ticket: building | half-filled ring (the Standing's) | Building Blue | being built |
| Ticket: needs a person | disc with a bang inside | Needs-Person Amber | needs a person |
| Ticket: not started, empty Slot | dashed ring | Pending | not started |
| Standing track (drawer) | each Standing's own mark from the first six rows, in its hue where the Feature is, muted elsewhere | Standing hue, Muted | where the Feature is |
| Trouble: Stuck | square split by a gap | Needs-Person Amber | a Building Build has written nothing for the set time |
| Trouble: Costly | wide outlined bar, part filled | Needs-Person Amber | a Building Build passed the set share of its cap |
| Pull request: draft | dashed square | Shelf Grey | a draft |
| Pull request: published | pointing tag | Built Green | published |
| Pull request: merged | bare check (Merged's) | Ink | merged |
| Pull request: closed | struck ring | Shelf Grey | closed unmerged |
| Checks: pending, passed | small disc (grey, green) | Shelf Grey, Built Green | not run, green |
| Checks: failed, running | ring with a cross, half-filled ring | Fault Red, Building Blue | red, running |

Do:
- Do draw a Build's state as a line glyph and a Standing as a filled shape, so a filled shape always means a Standing.
- Do give a new mark a shape no mark in the table above has, unless it means what that mark means.

Don't:
- Don't draw a Build's mark as a filled shape, or a Standing's as a line glyph.
- Don't reuse a mark's shape for another idea: Merged's check is not the "you" disc.
