# `nightjar ui`

A page about the repo's builds, served on your own machine: what builds now, what waits on you, and how well the factory has worked.

## Start it

```bash
nightjar ui [--port PORT] [--allow-host NAME]
```

`nightjar ui` serves the page on 127.0.0.1 (default port 4545). It listens on 127.0.0.1 only, and answers only a request whose `Host` is that address or `localhost`; `--allow-host NAME` adds one lowercase DNS name (no scheme, port, wildcard or IP address) for a proxy that carries a private network to it, as `tailscale serve` does, and then also takes a write whose `Origin` is `https://NAME`. The page has no sign-in: whoever the proxy lets through can give the Go, so keep the name on a network only your own devices join ([Open the page on your phone](phone.md), ADR 0031).

The page is one panel on a warm neutral canvas, with the views down a sidebar at its left. At the sidebar's foot, a switch picks its theme: **System** (the default) follows the machine's light or dark scheme, **Light** and **Dark** hold one. The browser keeps the choice, so each browser has its own.

## What the page shows

Building, spend and the Transcripts come from `.factory/`. The Queue, Waiting on you and the Shelf come from the Tracker `factory.json` names, read as a run reads it, for the person a run builds for, when the page opens and once a minute, so all three show while Nightjar is off.

The sidebar lists the views: **Today**, the **Board**, the **Table**, the **Overview**, the **Fleet**, **Measures** and the **Survey**, then the pages of their own, such as **Workflows**. Each place has an icon and a colour of its own, and keeps them wherever the page names it: in the sidebar, at the head of the open view, at the start of a page's way back, in its **How this works**, and on a link that opens it (a pull request's in rose, the Tracker's in teal). The colours only help you find a place; a Feature's state is told by its filled marks and their words. The page explains none of its marks in place: the **?** button at the top of every view and page opens **How this works**, which says what that page is for, links to each part of the Handbook that covers it, and opens the whole of it with **Read more** (see [The Handbook](#the-handbook)).

A Feature's title on Waiting on you, the Queue or the Shelf opens its detail panel (Escape or Close shuts it), read from the Tracker as it opens: the spec, then its Tickets in Build order, each open or closed with its Signals, what blocks it, and its acceptance criteria folded until opened. A Ticket that waits on a Ticket of another Feature says which Feature in a Muted line, such as `Waits on #472, a Ticket of Feature #471 · draft open · #520`, with the pull request linked and where the Blocking Feature stands in words (the states are listed in [A Feature that waits on another Feature](troubleshooting.md#a-feature-that-waits-on-another-feature)); the Ticket contract tally's fault names the same, as `nightjar doctor` does. With a Tracker module that cannot find a Ticket's Feature, the line says only that the blocker is of another Feature. A Lone issue's body is both its spec and its one Ticket. Tracker text shows as Markdown with its HTML stripped, so a body cannot run anything on the page; a failed read says why in the panel, with a link to the Feature on the Tracker. The page reads the Tracker and never assigns, comments or moves a Tracker state (ADR 0009, ADR 0002).

## Today

Today (`/#today`, the page that opens) is what needs you now, what builds, and what got done today.

### Your move

**Your move** lists the Features that wait on you in a few families of Cause, each under a heading with its icon, its colour and its count:

| Family | Colour | Causes |
|---|---|---|
| Answer or decide | amber | Question to answer, Out of reach, Review not satisfied, Changes requested, Note to read |
| Fix the code | red | Check failed, Pull checks red, Merge conflict |
| Fix the machine | blue | Machine problem, Passing fault, Stranded |
| Held for safety | purple | Tripwire, Secret found |
| Cause unknown | grey | a hand-back with no Cause recorded |

A row is the Feature and its Cause, and nothing more: an icon of its own for the Cause in its family's colour, the Feature's id and title, and the Cause's name in that colour. What to do lives in the drawer its title opens, and in the Cause's tooltip. A row whose Feature has a sentence of its own says it in place of the Cause's name: a Feature that waits on a Blocking Feature, and a Cause unknown row, which says the first line of its recorded reason. A row's buttons show when you point at it or tab to it (always, on a touch screen):

| Cause | Buttons |
|---|---|
| Question to answer | Answer, on the Tracker |
| Out of reach | Open on the Tracker (it says the Tracker's name, as Open on GitHub) |
| Review not satisfied, Pull checks red, Note to read | Open pull request |
| Changes requested | Open pull request, Give the Go |
| Check failed, Merge conflict | Give the Go, then Open pull request when there is one |
| Machine problem, Passing fault | Give the Go |
| Stranded | Give the Go |
| Tripwire | Open pull request, Give the Go |
| Secret found | Give the Go |
| Cause unknown | Answer, where `needs-info` or `ready-for-human` asks you |

A Feature that waits for other Features to merge first gives Give the Go, whatever its Cause, and its row says which Features it waits on. A pull request's row always links it. A Cause unknown row shows the first line of the recorded reason. A pull request handed back with no Cause recorded goes in the group of its Code host facts, as one not handed back does. The drawer starts with the Cause's move, one sentence of what to do, then the whole reason and the Next step.

### Running

**Running** lists what builds now and what waits for a Slot, with any Feature waiting for a retry and its Cause.

### Done today

**Done today** counts the pull requests opened and merged today, then lists each with its Logbook, its time and its cost.

### The run's header

The header over every view names the open view, with its icon, before the repo, and says whether Nightjar is watching, when the Tracker and the Code host were last read, and today's spend, Features built and Features that wait on you; spend past the Daily limit is marked with its amber cross.

## The Board

The Board (`/#board`) sets each Feature on the Mat of its **Standing**, the one place it stands now. Each Mat has how many it holds beside its name:

- **Shelf**: yours, with no Go yet. Give the Go to build it.
- **Queue**: has the Go. Waits for a free Slot.
- **Building**: a Slot holds it. Nightjar is building it now.
- **Waiting on you**: needs info, needs a person, or its last build failed.
- **Pull request**: its pull request is open, draft or published.
- **Merged**: its pull request merged in the last 7 days. It starts folded; the browser keeps whether you fold a Mat.

A Mat widens or narrows into place when you fold it, and a card that moves to another Mat as its Feature's Standing changes slides there, so you can follow it. With your system set to reduce motion, they change in place and fade instead.

The Shelf is the person's open Features that carry no Signal yet, a stray ready aside, work they could give the Go: newest update first, at most 50, then "and N more in the Tracker" as a link. An item with no Tickets is marked as a Lone issue. A Tracker that cannot list a Shelf ([Custom adapters](../custom-adapters.md)) gets "Shelf is not available from this Tracker", and the rest of the page works. The page says when it last read them. When a read fails, it keeps the last lists and marks their age. A read that fails because the machine has no network says what failed and "no connection to" the host, such as `gh could not list the assigned issues: no connection to api.github.com`; hover it for the whole fault. A Feature that waits for its next try after a Passing fault says the same.

A card whose Feature has a Ticket that waits on a Ticket of another Feature, a Blocking Feature, says so in one Muted line among its facts: `Waits on Feature #471`, or `Waits on Features #471, #480`. It shows on Shelf, Queue and Waiting on you cards, and on a Pull request card whose draft is partial because of the wait; a Building or Merged card has none. `#471` opens that Feature's drawer when it is on the page, else its page on the Tracker; where it stands is in the drawer of the Feature that waits, not on the card. To find them the page reads each of those Features' Tickets when it reads the Tracker, a few at a time, and each Blocking Feature once however many cards name it. A Tracker module that cannot find a Ticket's Feature ([Custom adapters](../custom-adapters.md)) gets no line.

A Feature that Nightjar handed back because every open Ticket of it waits on a Blocking Feature is not asking a question, so its Waiting on you card, its drawer's move box and its Your move row on Today say so: `Another Feature has to merge first: see to Feature #471, then give the Go again.`, naming each Blocking Feature when there are several (`Other Features have to merge first: see to Features #471 and #480, then give the Go again.`). The card's Next step line is the Status note's, with each number said for what it is; the steps are in [A Feature that waits on another Feature](troubleshooting.md#a-feature-that-waits-on-another-feature). Any other needs info keeps `Nightjar could not go on without an answer`. The page tells the two apart by the Blocking Features the build recorded with the hand-back, so a hand-back from before this has no such sentence.

### Its marks

A card's mark says where its Ticket stands: a filled disc is **built**, a turning one is **building**, an amber one **needs a person**, and an empty slot is **waiting**. Beside it, an arrow says who moves next: **you** or **Nightjar**.

A card that has built shows its **Steps bar**, one segment per part of the build, in order: **passed**, **passed after a retry or a round**, **failed**, **running** (marked now), **stopped the build**, **not reached** and **not needed**. Each segment names its part and its state in its tooltip.

### A Pull request row

A Pull request row on the Board, and in Today's Done, is two lines: the Feature's id and title, then its pull request's draft or published mark, the one worst fact the Code host gave of it, with the mark the Table gives it (a conflict, else red Pull checks, else changes requested, else Pull checks running, else green) and how long ago it opened (`2h ago`, the exact time in its tooltip), with Open pull request as a link under them. Who moves next shows only when it is Nightjar, as a pull request otherwise waits on you. Everything else is in the drawer its title opens: when it opened, every fact the Code host gave, how many recent runs built it, the last run's time and cost, its Tickets and Steps bar, and the cost by part of the build and by model. A Feature handed back while its pull request is open ([ADR 0042](../adr/0042-a-handed-back-pull-request-says-so-on-its-row-and-in-waiting-on-you.md)) leads its row with its Cause beside Waiting on you's amber diamond and one short line of why (a Review's Open issues counted, as `2 Open issues (Standards, Spec)`, else its reason's first line), then the buttons of its Cause before Open pull request ([Your move](#your-move) lists them); the drawer lists its Open issues, its whole reason and every line of its Next step. Waiting on you's Mat says how many such Features stand in Pull request (`+1 handed back, in Pull request`), so its count never reads as nothing waiting while one does. On a wide Board a Mat with nothing in it takes half a column, leaving the room to the Mats that hold Features.

## The Table

The Table (`/#table`) lists every Feature as one row, under a head row for each Standing. Each head has the Standing's mark, its name and how many of its rows show.

- **Folding.** A head's name folds its rows away under it, and pressing it again brings them back, with a short fade (none when your system asks for reduced motion). The page remembers which Standings you folded; a column's sort shows every row again.
- **Sorting.** The heads hide while a column's sort mixes the Standings, and each row then shows its Standing's mark before its title.
- **Quiet rows.** A row says nothing its head already says: there is no State column, a Merged row gives only when it merged, and a row with no Ticket count leaves Progress empty. Who moves next shows only where it is not the Standing's usual, as for a pull request Nightjar is fixing.
- **Controls.** The one control a row shows at rest is Waiting on you's Answer or Give the Go. Its pull request and its Logbook appear at the row's end when you point at it or tab into it (on a touch screen they stay in view, and a title that opens the drawer leaves the Logbook to it).

### The marks of a pull request

A Pull request row's Outcome marks each fact of its pull request with a shape as well as a colour:

| Fact | Mark |
|---|---|
| Conflict | a red square with a bang |
| Pull checks red | a ring with a cross |
| Changes requested | an amber diamond |
| Pull checks running | a half-filled ring |
| Pull checks green | a green disc with a tick |

The first three sit on a tinted chip, as each one stands in the way. Rows to fix (a conflict or red Pull checks) come first, then changes requested, then running checks, then green ones. The Pull request head counts each fact by its mark, such as "1 conflict" and "2 Pull checks green". Whether a pull request is a draft is in its link.

The same marks appear elsewhere:

- The Board's Pull request Mat draws them on its cards, lists those to fix first, and counts each fact beside its name.
- On Today, a pull request in Done shows its facts by their marks. (Your move draws every Cause, these three among them, with its family's icons, as [Your move](#your-move) says.)
- The Overview's Pull request section does as the Table does: rows to fix first, each fact by its mark at the row's end, and a count of each fact beside its name.
- On the Fleet, a Feature in Pull request that is still in play there (its Build handed back or failed after its draft opened) shows the marks after its Standing, worst first. A Sweep grid's Pull request column draws them too: its Pull checks, and a conflict with its base or a trusted request for changes beside them, worst first.

The Table's rows carry the same Steps bar as the Board's cards ([Its marks](#its-marks)).

## The Overview

The Overview (`/#overview`) is the whole run on one page: the run's current build, what waits on you, the Queue, the open pull requests, the Last seven days counts with one line of the last 30 days, and every Logbook. Its Pull request section reads as the Table's does, and a count of the Last seven days opens the Table filtered by its outcome.

## The Fleet

The Fleet (`/#fleet`) finds a Build that is stuck or failing and acts on it: Stop, Give the Go, Take over. Its lines, reasons, filters and keys are in [The Fleet](fleet.md).

## Measures

The **Measures** tab (`/#measures`) says how well the factory has worked over the last 7, 30 or 90 days: what it lost or reworked, what to change first, what it cost and how long it took. Every figure and where it comes from is in [Measures](measures.md).

## Survey

The **Survey** tab (`/#survey`) shows the newest Survey that `nightjar survey` wrote: where the code is large, busy and untested, and every candidate the Survey ranked, each on a card. A card's **Make this the Feature** makes that candidate a Feature on the Tracker with no Signal, only when you press it ([Make this the Feature](survey.md#make-this-the-feature)). What it draws is in [The Survey tab](survey.md#the-survey-tab).

## The Workflows page

The **Workflows** page (`/workflows`) draws each Workflow of `factory.json` as a map of the build loop, with the Workflow's Steps at their points. It reads `factory.json` on every request and shows no live state. The page lists each Workflow in a line, and a Workflow's own page (`/workflows/<name>`) holds its map and what it adds to the loop. They show:

- The Workflow's `description`, one line under its name on both, when it has one ([A Workflow's description](workflows.md#a-workflows-description)).
- **Runs on**, on both: the `model` and `effort` the Workflow sets, such as `opus` at `high`, or "the repo's model and effort" when it sets neither, and "the repo's model, at `low`" when it sets an effort alone ([A Workflow's model and effort](workflows.md#a-workflows-model-and-effort)).
- On each box of the map that starts a Session, its budget, time limit, model and effort, when the box is opened. The boxes that run on the build's defaults (Build each Ticket, the Feedback round, the Conflict fix and the Pull-check fix) show the Workflow's `model` and `effort` where it sets them, else the top-level ones; the Review, the Review rounds and the Preflight show their own, never the Workflow's ([A Workflow's model and effort](workflows.md#a-workflows-model-and-effort)).
- For a Step, its own `description` when its box is opened.
- The **default** mark on the `defaultWorkflow`, which a Feature with no `**Workflow:**` line gets as well as one that names it.
- The line under the map gives the check's fix rounds once: every box whose Session runs the check (each Ticket, each Step, the Feedback round, the Review rounds, the Conflict fix and the Pull-check fix) gets up to that many when the check goes red, within that box's own budget. A box's detail lists only the rounds it has on top of that.
- The table gives a stage once, at its first box, and **Who** only for a box the Coding agent does not do (the draft pull request and Publish are Nightjar's own). On a phone the page opens on the table; **Map** brings the drawing back.
- **Where a person comes in**: the Go, or a standing Go from a Source with `"go": true`, starts a build before its first stage; a trusted request for changes on the draft pull request comes in at the Feedback round. **Where it hands the Feature back** lists what leads to needs info and to needs a person.

The page leaves out what holds for every Workflow alike. No Workflow can loosen the sandbox's deny rules ([What no setting changes](limits.md#what-no-setting-changes)). A build that runs out of the day's budget or minutes pauses: that is no hand-back, and the run goes on by itself when it can.

### Templates

Under the list, **Templates** lists the [Workflows Nightjar ships](workflows.md#use-a-shipped-workflow), read from the Nightjar you run, not from the repo, so it matches your version. Each one your `factory.json` lacks comes first, as a line of its name, its one-line description and a **Copy JSON** button; what it adds (its Steps, **Runs on**, its output and what it adds to the sandbox) is on its own page, so each line stays short to scan. The button copies the template's entry keyed by its name, such as `"qa": { … }`, ready to paste as one entry of `workflows` in `factory.json`. A template that serves the app, such as `design-review`, also says the `ports` it needs beside it, as `factory.json` refuses a `serve` without them, and asks you to check that its `serve` command runs your app.

A template's name opens its own page (`/workflows/templates/<name>`), with what it adds and its map drawn as a Workflow's is, on your `factory.json`'s budgets, models and stages, so it shows what a build on it would do in this repo. Under the map, its entry is shown in full beside its own Copy JSON button. A name Nightjar ships no template by answers 404.

A template whose name your `factory.json` already uses is listed after the others, marked **added**. Its name opens your own Workflow's page, as your copy may differ from the template now.

The page never writes `factory.json`: you paste the entry and change it through the repo's own pull request, then pick it in a Feature with a `**Workflow:**` line. Everything but the Copy JSON button works with JavaScript off: the links are plain links, and a template's page shows its entry to select and copy by hand. Where the browser refuses the copy (a page opened over an address that is not this machine's), the button on a template's page selects the entry beside it, and the one in the list opens that page at the entry.

## A Feature's page: Copy Case file

A Feature's page (`/features/42`) has a **Copy Case file** button over its content, at the right, which puts the Feature's Case file on the clipboard: the button reads "Copying…" while the page reads the Tracker and the Code host, then "Copied". If the browser refuses the copy, the page shows the Case file selected in a read-only box, to copy with Ctrl+C (Cmd+C on a Mac) beside a link to the file, and a read that fails says what the page answered; it can be reached and pressed from the keyboard.

The page serves the same Markdown at `/features/42/case-file.md` as `text/markdown`, made by the module `nightjar diagnose` prints from, so the button and the command never differ ([Diagnose a stuck Feature](diagnose.md)). It reads the Tracker and the Code host the page already holds, and writes nothing; a read that fails says `could not read` in its section and the rest still prints. A Feature nothing was recorded for on this machine has no button, and its Case file answers 404.

The Feature's Logbook, and each Session's page, are in [The Logbook](logbook.md).

## The Handbook

The **?** button at the top of every view and page opens **How this works**: a short box with what the page is for, read from its part of the Handbook, a link to each section under that part, and **Read more**. Escape, the button again, or a click outside it closes it.

Read more, and each link, opens the Handbook (`/handbook`), these Articles served by `nightjar ui` itself from the copy installed with Nightjar, so they match the version you run and need no network. Its sidebar starts with the way back to the page you came from (a Feature's page by its number, such as **Back to Feature #42**), then lists every Article in the groups of [the docs' index](README.md), with the open Article's sections under it: the section you are reading is marked as you scroll, and the open Article is brought into view when it opens. An Article with many sections shows its first eight and an **All n sections** button. The open Article shows when to read it under its name; another shows its while you hover it or move to it with the keyboard, and **Skip to this Article's sections**, the list's first stop for the keyboard, leads past the other Articles. **Search** (press `/`, or Cmd/Ctrl+K) is the docs site's own: it finds every Article and every heading whose words start with the ones you type, the situation each Article is for, and the key terms (the bold words and code spans) of each section, so the name of a tool finds the sections that name it; a term nearly every section names finds them by their titles and headings alone. Quotes around your words are ignored. A title or heading that holds your words ranks above one found by its terms or situation, your words as one phrase rank first, a whole word above one it only starts, and a term a section defines in bold above one it only mentions as code. Each result marks your words in it, shows a page for an Article or a hash for a section, and names the term it was found by. The words a question carries (why, did, my) are dropped, the dialog says what it searched for, and the Help Articles come first. Where few results hold every word, those whose own words hold some of them follow under a note, which names any word nothing holds, and then those that hold every word only through their Article, situation or terms. A word nothing holds, where one letter put right would find it, is offered as **Did you mean**. The count stands at the dialog's foot, such as **30 of 39** where it shows the first 30. Opened with nothing typed, Search lists the Help Articles (Diagnose a stuck Feature first when you came from a Feature or a Session) and the open Article's sections. The arrow keys move through the results (on a touch screen the first arrow chooses the first, and the result Enter opens carries a return mark), Enter opens one, a result is a link (Cmd/Ctrl-click opens it in a new tab), and Escape clears the field, then closes, as does the **×** button. An address the Handbook lacks lists the Articles closest to its words and offers Search for them. The theme switch stays at the foot of the sidebar. In a window narrower than 1100px the list is under the **Contents** button at the end of the top bar, which names the open Article and the section you are reading while there is room; on a phone the list rises from the bottom of the screen over a veil; a click outside, Escape, or moving focus out of it closes it, and on a phone the bar stays at the top of the screen as you read. A link to another Article stays in the Handbook; a link to any other file opens it on GitHub, and a picture of the page opens the docs site's copy.

## The page in a window of its own

`nightjar ui` serves the page at `http://127.0.0.1:4545`. Chrome and Edge can install it as an app: open the page, then the install icon at the end of the address bar (or the menu's **Cast, save and share → Install page as app**). It opens in a window with no tabs and no address bar, which you can keep on a monitor of its own: a link to the Tracker or the Code host opens in your browser, not in that window, and launching the app again brings the open window forward. The app is the address, so it opens whatever repo's `nightjar ui` is on that port; the window's title names the repo. It shows nothing while `nightjar ui` is not running.

Next: [Open the page on your phone](phone.md)
