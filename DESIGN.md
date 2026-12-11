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
    code-keyword: "#1f1e1b"
    code-string: "#54534e"
    code-number: "#54534e"
    code-comment: "#5e5d58"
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
    code-keyword: "#ececea"
    code-string: "#bcbcba"
    code-number: "#bcbcba"
    code-comment: "#acacaa"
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
  nav-entry:
    backgroundColor: "transparent"
    textColor: "{colors.light.muted}"
    rounded: "{rounded.md}"
    padding: "0 10px"
    height: "28px"
  nav-entry-active:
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
- The Standing Owns Its Region Rule. A Standing's hue washes the whole region it holds: a Mat's field, its ledger's edge, its count, a Table row, a map box.
- The Both Schemes Rule. Every text and state mark meets WCAG AA contrast in the light scheme and in the dark one.
- The Mono Means Code Rule. Monospace marks what is typed or logged: a Signal's name, a command, a Tool call, a Transcript.
- The Code In Greys Rule. Code on the Session page is told apart by ink strength, weight and italic, never by a hue: a keyword is the strongest ink in semibold, a string and a number a second ink step (a number in medium weight), a comment the muted ink in italic. One highlighter serves every language and picks none from a file extension; the tokens are `code-keyword`, `code-string`, `code-number` and `code-comment`, each meeting AA in both schemes. Only code is highlighted (a command line, a file's contents), never a program's output or the timeline.
- The Transcript Marks Rule. Five marks of the Session page's Transcript, each drawn with what the rest of this file already names and adding no hue. `.tx-err` is the fault tint on an output line that looks like an error, in a Tool call that failed only; it sits beside the fault mark and the words "looks like an error", so the hue never travels alone. `.tx-jump` is the "Jump to the end of the output" link above an output of more than 24 lines, a link the keyboard reaches, with the Focus Blue ring. `.tx-dir` is the folder of a path target, in the muted ink after the file name, so a cut takes the folder and keeps the name. Markdown in the detail pane (the Coding agent's words, a Helper's prompt and answer) keeps its headings the size of body text, in semibold ink, so a heading never looks like a section label of the page. A Helper's Moves (`.tx-helper` in the pane, `.helper` in the Logbook's summary) nest under the `Agent` call that started them on a quiet tint of the muted ink over the page (`--tint`, a Flat Page region with no border, no shadow and no side stripe), so what a Helper read is told from what the Session did by that region and its heading, and no hue is added.
- The Open Issues Stay In The Banner Rule. A Feature handed back for its Review lists its Open issues inside the one Standing box of the Feature page's banner (`.lb-open`), under the headline and above the "Review rounds used: N of M" line (`.lb-rounds`), in the Review's order: the axis in semibold, the text, the file and line in monospace, and in the muted ink, small, who clears it ("a Session should fix it" or "a person must settle it"). The words carry the difference and no hue is added, so a person's issue is told from a Session's by its words alone. Under the rounds line come, when they hold, the conflict line and the stale line ("The branch changed after this Review; these may be fixed."), both in the same muted small ink (`.lb-note`) and read live from the Code host. A hand-back recorded without Open issues keeps its headline, and a Build handed back for anything but its Review keeps its one line.
- The One Button Rule. The banner ends with the person's choices (`.lb-choices`): each a name in semibold and, in the muted ink, small, the one line that says what it starts (`reviewChoices`, src/review-choices.ts, the one place their words are). Give the Go is the only button, in its own item, where the Fleet offers it, as the page writes only Signals; the other choices are plain words with a link to the draft pull request. When every Open issue is a Session's, Give the Go leads; when one is a person's, the reply in the Review thread does. The last run's cost sits under them in the same muted small ink, a fact said as such, never a forecast.
- The Flat Page Rule. A card, a Mat, a row, a box and a fold sit on the page with a Hairline and no shadow.
- The Two Line Pull Request Rule. A Pull request row, on the Board and in Today's Done, is its id and title, then one line in Muted of its draft or published mark (`.prk`), the one worst fact the Code host gave with its own mark, hue and words (`.pf`, as the Table marks it) and how long ago it opened (`2h ago`, the exact time in its tooltip), set apart by 12px and no separator, with Open pull request under them as a plain underlined link (`a.act.plain`). Who moves next shows only when it is Nightjar. Its runs, time and cost, Tickets, Steps bar and cost split are in the drawer (`.pullfacts`). A Feature handed back with its pull request open (`.entry.pull.handed`, ADR 0042) leads with Waiting on you's 8px amber diamond (`.ask-mark`) beside its Cause in Ink semibold, one short line of why in Muted under it, then its action as the row's one box before the plain link; Waiting on you's Mat names how many such Features stand in Pull request on a line of its own (`p.also`, the same diamond). On a wide Board an empty Mat grows at half the rate of one that holds Features.
- The Waits On Line Rule. A Shelf, Queue, Waiting on you or Pull request card whose Feature waits on a Blocking Feature carries one Muted line among its facts (`p.meta.waits`): "Waits on Feature #471", or "Waits on Features #471, #480", with no glyph and no hue, so nothing competes with the Standing's hue or Waiting on you's amber. Each id is a link with a faint underline at rest (the title's own): a button that opens that Feature's drawer when it is on the page, else a link to its page on the Tracker. A Building or Merged card has no such line, and the state of the Blocking Feature shows in the drawer, not on the card.
- The Fleet Roster Rule. The Fleet lists only the Features in play, so its controls stay one strip and one row. The health strip's switches, need you, building now and queued, are chips at rest (`button.stat`: a Hairline pill, as More filters is, Surface 3 when pressed, 44px tall to a finger), and pressed together they add up; need you (GLOSSARY.md) leads with the strip's largest figure, 16px semibold Ink beside Waiting on you's amber diamond, the count the sidebar's Fleet entry carries too, and its lines are the washed ones, listed first, those spending money now (Costly, Stuck) before Failed, Handed back and the rest that wait on the person. The two facts after them, failed in the last 24 hours (its figure in Fault beside Failed's mark) and spent today, are plain text after a wider gap, so nothing that is not a switch looks like one; with more than one repo, spent today opens each repo's spend beneath the strip on Paper inside a Hairline, so opening it moves nothing, and with one it is plain text. Beside the count of Features in play, on a baseline, Show every Feature's Builds, the Repo menu where there is more than one repo, More filters, a chip (`.fleetfilters > summary`) with a chevron that turns when it opens, 44px tall to a finger, whose menus open beneath it so nothing before it moves, then the Showing line and Clear filters while a filter is on, and About the Fleet at the row's end. The notice (`.fnotice`, Paper inside a Hairline, sticky at the foot of the view so it shows wherever the press was and moves no line) says where a line a press took off the Fleet went, with Give the Go to undo it and Dismiss, until dismissed or the next press. Then one line in Muted says what the run of marks means: each mark a line draws with its word, a ring around a Muted dot for the latest, and the keys (j, k, o, and g, t, s for the actions), which a touch screen and a phone leave out. The Actions cell gives each button a 6rem slot of its own on every line, all one width, Take over in the first and Give the Go or Stop in the second, so a press lands where the same button stood on the line above; the one the line's Cause names in its move (`data-suggested`) has an Ink border and semibold words, no fill, so an armed ask still outshouts it. A press's words take a row of their own beneath the line on its wash (`tr.fres`), so a long fault never grows the line. On a phone the buttons pack from the left and the suggested one leads, as wide as the row allows. The column heads are drawn once, over the first shelf; a later shelf keeps them at no height for a screen reader and for the widths that line the shelves up, and every opened Feature's Builds share fixed column widths too. A Feature's id is a link with a faint underline at rest and, as it opens the Tracker in a new tab, the opens-elsewhere arrow; only a link that opens elsewhere carries it.
- The Reason Row Rule. A line whose latest Build Failed or was Handed back, or is Stuck or Costly, keeps its 32px and gets a row beneath it on the same wash (`tr.fwhy`), from the title's column to the end: the Cause's label (or Stuck, or Costly) in semibold and what was seen in Ink, clamped to two lines, then the move in Muted, beside it where it fits and under it where it does not; a Build both Stuck and Costly has a line for each. Stuck's mark is an hourglass, a shape no Build state has. The opened Builds give each reason whole, wrapped. Where the line stacks (760px and below) the row goes and the line's title cell shows the same words between the title and the buttons.
Elevation:
- Drawer: --shadow-pop
Don't:
- Don't add a banner image, a glow, corner brackets, a grid texture or any HUD framing; that look is removed. (Today's notices for a Pause and a warning are plain boxes of words on Paper Wash or Paper, with no hue.)
- Don't fill a card with a hue (it stays on Paper inside its washed Mat), set body text in a light hue, or draw a coloured left edge, on a card or on a ledger row (a Board, Running or Done row says its Standing by its mark and words, inside its Mat's or band's edge).
- Don't use uppercase or tracked labels.
- Don't shadow a card, a Mat or a box; only the modal drawer is lifted.
- Don't rely on colour alone for state.
- Don't add a theme, a toggle or a stored preference beyond a Mat's fold and the Key's: the page follows the machine's scheme and nothing else. The sidebar has no collapse button and stores nothing; only the window's width changes it.
- Don't add a hue outside the set of the five states plus Focus Blue.
Do:
- Do draw state with a mark's shape plus its hue, and say the state in words (Hue-Plus-Shape).
- Do let each Standing own its hue across its region: the Mat's wash, its ledger's edge, its count pill, its map boxes.
- Do keep the Mats in the order a Feature moves in the source, and reorder them for the stacked Board with CSS `order` only.
- Do give a new Standing or mover a mark that differs in shape from every other.
- Do draw each fact of an open pull request with its own 14px mark (`.pf` and `factMark`: a conflict a Fault Red square with a bang, Pull checks red a ring with a cross, changes requested an amber diamond with a bang, running a half-filled blue ring, green a disc with a tick), put the three that stand in the way on their hue's wash in Ink, and list them worst first; the Table, the Board's Pull request Mat and the Overview's Pull request section list the pull requests to fix first and count each fact at their head (`pullTally`); the Fleet shows a Pull request line's facts after its Standing and draws a Sweep grid's Pull request column with the same marks, its Pull checks with a conflict and changes requested as chips beside them, worst first; Today's Your move gives a Cause that is a pull request's fact (Pull checks red, Merge conflict, Changes requested) that fact's chip on its group's name; a Logbook page puts its pull request's facts on a wrapping line under This build's link, and leads the banner's conflict line with the conflict chip; a Session's page puts them after its draft pull request's link; on Measures, Lost or reworked's Pull-check fixes and Conflict fixes wear the red-checks and conflict marks in Fault Red, a mark alone, as they count past rework, not a fact standing now; on a Workflow's map, the Conflict fix and Pull-check fix boxes lead their name with the conflict and red-checks marks (Muted on a box that is off), and their detail says "Answers" beside the fact's chip; the Feedback round wears no changes-requested diamond, as a person's amber diamond stays the one amber mark on the map.
- Do draw one sidebar on every page (a 176px column from 1100px of window width, a top bar below, a compact bar at 760px and below), with its counts beside their Standing's mark and nothing at zero.
- Do add every colour as a token to both `:root` blocks, and use it as `var(--token)` elsewhere.
- Do draw the Measures tab's Retros tables in Hairline-ruled rows with tabular figures, and show a change as the Muted triangle and words, never red or green, as a lower number is not always the Retro's doing; a side of fewer than five Builds shows counts and no change.
- Do draw the Survey tab's scatter (`.survey .plot`) with no hue: each file a 3px dot in the bars' 55% Ink, solid where a test names it and hollow (Paper inside a 1.5px edge) where none does, the medians dashed in Muted, the axes in the bars' Ink, labels 12px Muted; each candidate's files a 9px Ink disc with its rank in Paper semibold, ringed in Paper so two that touch stay apart, and a Focus Blue ring on a hovered or focused one. A key sits under it and a sentence for a screen reader names what it shows; the scatter scrolls sideways inside its box below 600px rather than shrink its text.
- Do draw a Survey candidate's card (`.survey .scard`) on Paper inside a Hairline with the 8px radius and no shadow, led by its rank in the same Ink disc the scatter numbers it with (`.srank`), its title at 16px semibold and its kind as a Muted Hairline chip; under them why in 14px at 1.5, the ADR line in Muted 13px, its files in Hairline-ruled rows with tabular figures, and its Tickets in a fold with the daily table's chevron. Last, **Make this the Feature** (`.smake`) as the Fleet's quiet action button (`button.fact`), with what a failed press said beside it in Fault (`.fresult`); once made, the button gives way to a 13px line linking the Feature on the Tracker, and where the page cannot make one, a Muted line says why.
- Do draw a Survey file the tab cannot read (`.survey .sfault`) as one line of Ink text, no louder than the page's body text, led by the amber Waiting on you diamond (`--ask`, 8px, turned 45°) and ending with the command that writes a new one: a fault the person acts on, so it takes Waiting on you's mark and neither Fault's red nor a banner.
- (+4 more)
Map: src/next-step.ts
Map: factory.json
Full: .impeccable/design-full.md (read a section when you need its detail)
