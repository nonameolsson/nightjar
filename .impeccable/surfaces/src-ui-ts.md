---
version: 1
slug: "src-ui-ts"
primary_target: "src/ui.ts"
related_targets: ["src/ui-command.ts"]
---

# Surface brief: nightjar ui

Scope: the `nightjar ui` page (src/ui.ts; the one stylesheet is the `STYLE` const in src/ui-style.ts, which the Board, the Session page and the Logbook page all inline). Mode: Operate. Visitor: a developer checking their own overnight Queue in seconds. Build path: code-led; the shipped CSS is the source of truth and DESIGN.md is derived from it.

Constraints: single self-contained page, no network or CDN (CSP is default-src 'none'), live updates over server-sent events, GLOSSARY terms, WCAG AA, keyboard operable. The page palette is DESIGN.md's; the brand icon palette (`docs/design/color-scheme.md`) is reference only.

## Direction contract

THESIS: A colourful ledger. One card or line per Feature; each Standing owns its hue across its region (a Mat washed in it, cards edged in it, a filled count pill), a Workflow box washed by who runs it, a Logbook box by how it stands. Only the five state hues and Focus Blue, used broadly; a mark's shape says the state too.
OWN-WORLD: The platform sans at 13px with tabular figures, one hairline for every rule, a 6px radius, light or dark by the machine's scheme; blue for focus and selection.
STORY: The person sees in seconds where each Feature stands and whose move it is from the Mats, the marks and the Standing's words, then reads the text to confirm; a Feature's title opens the drawer with whose move it is, where it is among the six Standings and, while it builds, Building now with its Steps, elapsed time, cost and Session log.
FIRST VIEWPORT: A bare `nightjar ui` lands on Today. At its left, the sidebar every page shares: a 176px column on Paper with a Hairline on its right and no shadow, holding the mark, the Views (Today / Board / Table / Overview / Fleet / Measures, each at its own URL, the one in view on Focus Blue's wash), the Pages (Workflows) and, at its foot, the Tracker and pull requests marked as opening elsewhere; below 1100px it is a top bar, and at 760px and below a compact bar whose entries scroll sideways in one row. To its right, the run header and its numbers, then three bands in one column: Your move (Waiting on you's cards and pull requests that ask more than a review, in the amber wash and 2px edge), Done since you left (the Pull request and Merged cards whose pull request opened or merged in a window that moves on by itself, on Paper, each card in its own Standing's hue and mark), Running (the build cards in flight, what the run is doing, the Queue in a line). The run header's numbers end with "your move", the same count as Today's Your move band and the tab's title. On the Board (`/#board`): the six Mats, one per Standing: Shelf, Queue, Building, Waiting on you, Pull request, Merged, side by side as columns when the Board is at least 1200px wide (a 1440px window, beside the sidebar), stacked below that with Waiting on you first (then Building, Pull request, Queue, Shelf, Merged). Each Mat's head holds its mark, name, count and fold button; its sentence is in the folded Key. Merged starts folded. Text is the last resort: a mark, a hue or a fold says it first. No banner.
FORM: State hue is set once per Mat through `--h`, and each Mat's mark has its own shape; one 14px mark per Ticket, marks differ in form as well as colour (solid built, half-filled building, a bang for needs a person, dashed for waiting); the next mover is a disc (you) or a hexagon (Nightjar).
SIGNATURE: 14px status marks that keep the Hue-Plus-Shape Rule; a build's progress ring that is its own measure; Today saying what finished since the person left, with nothing to press to clear it, and the tab's title and amber dot saying who waits. Motion is the 2s blip on the live dot, a single landing for a card that moved into Pull request or Waiting on you, and one loop per building Feature (its progress ring's running arc, or its running Step's shuttle where it has no ring; the Logbook's dashed ring round its part in flight) so the eye finds what is being built; Waiting on you holds still and outweighs it with a strong wash and a 2px amber edge; all motion off under reduced motion.
FINISH: DESIGN.md and `.impeccable/design.json` are regenerated from the shipped CSS (`src/ui-style.ts`) whenever it changes; known drift is listed in DESIGN.md, not hidden.
