# `nightjar ui`

A page about the repo's builds, served on your own machine: what builds now, what waits on you, and how well the factory has worked.

## Start it

```bash
nightjar ui
```

The page opens at `http://127.0.0.1:4545`. It listens on 127.0.0.1 only, and answers only requests for that address or `localhost`.

To reach it through a private network proxy such as `tailscale serve`, add [`--allow-host NAME`](reference/cli.md#nightjar-ui) with one lowercase DNS name. The page has no sign-in, so anyone the proxy lets through can give the Go and change your limits. Keep the name on a network only your own devices join ([Open the page on your phone](phone.md), ADR 0031).

The views are down a sidebar at the left. At its foot are two switches, and each browser keeps its own choices:

- **The look**: **Quiet** (the default) is plain greys. **Dusk** has the colours, the typefaces and the nightjar of the docs site. **Dusk 2** is Dusk with the site's larger type, wider spacing, big headings, buttons and tables too, so less fits on a screen. In Dusk and Dusk 2, in a wide, tall window, the bird sits at the foot of the sidebar: it is awake while Nightjar builds and asleep while it does not.
- **The theme**: **System** (the default) follows your machine, **Light** and **Dark** hold one. Every look has a light and a dark version.

## What the page shows

What is building, what it cost and the Transcripts come from `.factory/`. The Queue, Waiting on you and the Shelf come from your Tracker, read when the page opens and once a minute. So the page works while Nightjar is off.

The sidebar lists the views: **Today**, the **Board**, the **Table**, the **Overview**, the **Fleet**, **Measures**, the **Survey**, then the pages **Workflows**, **Changelog** and **Settings**. Each has its own icon and colour, which it keeps wherever the page names it. In Dusk and Dusk 2 the icons share one colour. Today's entry counts Your move beside Waiting on you's amber diamond; the Fleet's counts the Features to look at, as a plain number. The colours only help you find your way; a Feature's state is told by its marks and their words.

The **?** button at the top of every view opens **How this works**, which explains that view and links to [the Handbook](#the-handbook).

**A Feature's drawer.** Click a Feature's title in any list to open its drawer. From top to bottom it shows:

- **Your move**: each step in order, with Give the Go last. You can press Keep, Undo and Give the Go right there. When Nightjar is off, it says so and how to start it.
- **Open issues**: what the Review left, yours first. Click one to read all of it.
- **Where it is** and **The build**: how far the Feature has come, and what its last run took and cost.
- **Tickets that would not build**, when there are any: up to three, each with what it lacks.
- **Spec**, **Tickets** and **Logbook**, folded. The Tickets are in Build order, each with its Signals, what blocks it and its acceptance criteria.

The arrows at its top go to the previous and the next Feature of the list you came from, and so do **k** and **j**. Escape or the browser's Back closes it.

**On a narrow window** the sidebar is a bar at the top. It keeps the first views; **More** opens the rest, the repos and the two switches.

A Ticket that waits on a Ticket of another Feature says so in a muted line, such as `Waits on #472, a Ticket of Feature #471 · draft open · #520` ([A Feature that waits on another Feature](troubleshooting.md#a-feature-that-waits-on-another-feature)).

Tracker text shows as Markdown with its HTML stripped, so a body can't run anything on the page. The page writes to the Tracker only when you press a button that says so, such as Give the Go, Take over or **Make this the Feature**. The one other write ticks a step in the Status note, after you send a pick or press Keep or Undo. It never assigns a Feature or changes a state (ADR 0002). On your machine, **Save** on [the Settings page](#settings) writes your own `config.json`.

### Give the Go from any view

**Give the Go** starts a build. Today, the Board, the Table, the drawer and [the Fleet](fleet.md#stop-give-the-go-take-over) all have it.

1. Press **Give the Go**. The button asks **Give the Go?** For a Tripwire or a found secret it asks about that first, as in **Secret removed? Give the Go**.
2. Press it again. A double-click counts as one press. Nightjar puts [`factory-go`](reference/signals.md#factory-go) on the Feature, in your name.

Gave it too soon? Press **Take it back**, on the line that stands in the row's place on Today or in the Feature's drawer. It is there while the Feature waits in the Queue, for a Go you gave from this page. The Feature then waits on you again, as it did before. Once a build has started, end it with [Stop](fleet.md#stop-give-the-go-take-over).

Press Escape or click elsewhere to call it off. If your Tracker refuses, its reason shows under the row, or beside the button.

When two or more Features in Your move stopped for the same machine Cause, the group's heading has one button for them all, such as **Give the Go to all 2: Machine problem**. Fix the cause once, then press it. It leaves out a Feature that also asks another move of you.

When the page cannot write to your Tracker, the button is a link that says where it leads, such as **Give the Go on GitHub**.

### Keys

On Today, the Board and the Table:

- **j** and **k** move to the next and the previous Feature.
- **o** opens its drawer. **j** and **k** then move the open drawer through the same list.
- **g** is its Give the Go. Press it again to confirm.

**?** opens How this works on every view, which lists these keys on Today, the Board and the Table. The Fleet has [keys of its own](fleet.md#keys).

## Today

Today ([`/#today`](reference/cli.md#today), the page that opens) is what needs you now, what builds, and what got done today.

When the run is paused, one notice at the top says why. When your Daily limit is reached, that comes first, as it holds until tomorrow, and any other limit follows it. The banner of a Pause on the Daily limit or on the Usage reserve links to that setting on [the Settings page](#settings). The page opens with the keyboard in its field. A Pause on Claude's own usage limit has no link, as no setting of yours ends it.

### Your move

**Your move** lists the Features waiting on you, grouped by the family of their [Cause](learn/the-cause.md#five-families-what-kind-of-move). It also lists each pull request that asks more of you than a review, or whose latest Build failed. Each family is a heading with its icon, colour and count:

| Family | Colour | Causes |
|---|---|---|
| Held for safety | purple | Tripwire, Secret found |
| Answer or decide | amber | Question to answer, Out of reach, Ticket to fix, Review not satisfied, Changes requested, Note to read |
| Fix the code | red | Check failed, Pull checks red, Merge conflict |
| Fix the machine | blue | Machine problem, Passing fault, Stranded |
| Cause unknown | grey | a hand-back with no Cause recorded |

Each row shows the Cause's icon, the Feature, the Cause's name, what to do and why the build stopped. A row that needs no Go says what happens instead. When several rows of one Cause ask the same of you, what to do stands once, above them. A family of seven rows or more shows its first five, with a button for the rest. Click anywhere on the row to open the drawer, with the whole reason and the Next step. There, **What this means** opens the Handbook at the Cause.

Each row's buttons, at its right end:

| Cause | Buttons |
|---|---|
| Question to answer | Answer, on the Tracker, then Give the Go |
| Out of reach | Open on the Tracker (as Open on GitHub), then Give the Go |
| Ticket to fix | Open on the Tracker, then Give the Go |
| Review not satisfied | Open pull request, or See the Review, then Give the Go when there is none |
| Pull checks red | Open pull request |
| Note to read | Open pull request, or Read the note when there is none |
| Changes requested | Open pull request, Give the Go |
| Check failed, Merge conflict, Tripwire | Open pull request, or See why when there is none, then Give the Go |
| Machine problem, Stranded, Secret found | See why, Give the Go |
| Passing fault | Give the Go |
| Cause unknown | Answer, where [`needs-info`](reference/signals.md#needs-info) or [`ready-for-human`](reference/signals.md#ready-for-human) asks you |

The outlined button is what to do first. Give the Go stands plain after it, and is filled where it is all that is left to do.

**See why** opens the drawer. It comes before Give the Go wherever there is something to fix first. A Review, a note and a Tripwire name it for what it shows: See the Review, Read the note, See the Tripwires.

After you give the Go, a line stands in the row's place, with **Take it back**. It names the Feature and its place in the Queue. It goes once your pointer and the keyboard have left Your move.

Last comes **Not building**: each open item that carries the Go and that a run will not build, with the reason and the fix, as [`nightjar doctor`](reference/cli.md#nightjar-doctor) lists them. These rows open no drawer. Their one button opens the item on the Tracker. When your Tracker cannot list the items that are not assigned to you, or the page could not read the list, the group says so. [A Feature isn't being built](troubleshooting.md#a-feature-isnt-being-built) says what to do about each reason.

A Feature waiting for another Feature to merge always offers Give the Go, and its row names the Features it waits on. The drawer says what a Go would do before they merge. A Cause unknown row shows the first line of its reason. Where the Status note on the Tracker names no Cause, the row takes the one the Logbook recorded, so Today and the Fleet name the same Cause.

A pull request that asks more of you than a review takes its Cause from the Code host: Merge conflict, else Pull checks red, else Changes requested. So does one handed back with no Cause recorded. A Feature handed back while its pull request is open keeps its hand-back's Cause, and sits in that Cause's family here, though the Board shows it in Pull request ([ADR 0039](../adr/0039-a-feature-handed-back-with-an-open-pull-request-stands-in-pull-request.md)). The one exception is [a merge conflict that is gone](#when-a-merge-conflict-is-gone).

### When a merge conflict is gone

Once your Code host says a pull request no longer conflicts, the page stops asking you to resolve the conflict, or to give the Go for it. The Feature leaves **Your move**, unless its pull request or a Ticket asks something else of you, such as red Pull checks. Its Logbook page says that there is no conflict now.

For a Feature that builds in another repo, the page asks that repo's Code host.

The recorded hand-back stays in these cases:

- Your Code host cannot say yet whether the pull request conflicts.
- The page has not read your Code host since the hand-back, such as while it is down.
- The pull request is one that you marked ready for review, as the page does not read its conflicts.
- Someone pushed to the branch while Nightjar worked. Nightjar's work then still waits on a side branch.

### A Feature with more than one step

A build can leave you [more than one move](the-go.md#when-a-build-leaves-you-more-than-one-move). The Feature's row then lists them, numbered, after the first step's Cause: "Review not satisfied 1 Pick a Choice · 2 Keep or undo `package.json`". The same line shows on the Board and the Table.

- **Its family** is the first step's. The Feature is one row, and Your move counts it once.
- **Pick a Choice** comes first whenever one step is a Review question.
- **Give the Go** comes last. While a Review question or a Tripwire is still open it is greyed out, with why beside it: "Pick a Choice first". It frees up once you do those steps on the [Feature's page](#a-features-page-its-steps), or pick on the pull request.

A Feature with one step has no numbered line. If that step is a Review question, Give the Go still waits for your pick in the drawer and on the Feature's page.

### Building

**Building** lists what builds now, what waits for a [Slot](learn/watching.md#a-slot-one-feature-at-a-time), and any Feature waiting to retry after a passing fault.

### Done today

**Done today** lists the pull requests opened and merged today, each with its pull request, its Logbook, and its time and cost. Its count is of the rows it lists. A pull request opened today that waits on you is listed in Your move instead, and the line under the heading names it by its id, as "#269 is in Your move", linked to its row there.

### The run's header

The header over every view names the view and the repo. It says whether Nightjar is watching and in how many minutes it next looks for work. At its right it says when the Tracker and the Code host were last read. If a read failed, it says since when; click that to read why. Under them stand today's spend, Tickets built and **your move**, the one count of what waits on you. Where it differs from the Waiting on you Mat, it says what it is made of: "your move 4 · 2 waiting, 1 pull request, 1 not building" counts two Features in Waiting on you, one pull request that asks more of you than a review, and one item under Not building. Spend past the daily limit is marked.

On Today, the header leaves out **your move**, as the sidebar and the first list count it. It says how many Features are **building now** instead: click it to go to Building. **done today** does the same for Done today.

## The Board

The Board ([`/#board`](reference/cli.md#board)) puts each Feature on the Mat of its [Standing](learn/watching.md#standing-where-each-feature-stands), the one place it stands now: Shelf, Queue, Building, Waiting on you, Pull request and Merged.

The Merged Mat holds the last 7 days, and starts folded. Each Mat shows its count. Fold a Mat to make room; the browser remembers. A card slides to its new Mat when its Standing changes, or fades if your system asks for reduced motion.

### Last Build

A card of a Feature that has a Build shows a line, **Last Build**, with its latest Build's mark and state, such as `Last Build ↩ Handed back`. Click it to open the Logbook at that Build. A Feature with no Build, as most of the Shelf, shows no line. A merged Feature shows none either. Today's cards, the Overview's rows and the Table's rows show the same mark and state, the Table's after the title. How a Build differs from a Standing: [What a line shows](fleet.md#what-a-line-shows). Each Build state's mark, and the Standings it leads to: [What each Build state leads to](fleet.md#what-each-build-state-leads-to).

The Table's Outcome filter reads the same Last Build word as its rows do: **Draft opened**, **Failed** or **Handed back** shows the rows whose Last Build says so, whatever Mat they stand in.

**The Shelf** holds your open Features with no Signal yet, newest first, up to 50. An item with no Tickets is marked as a Lone issue. If a Tracker read fails, the page keeps the last lists and marks their age. With no network, it says which host it couldn't reach.

**Waiting on another Feature.** A card whose Ticket waits on another Feature says `Waits on Feature #471`. Click the number to open that Feature. A Feature handed back because all its open Tickets wait says: `Another Feature has to merge first: see to Feature #471, then give the Go again.`

### Its marks

A card's mark says where each Ticket stands: a filled disc is **built**, a turning one is **building**, an amber one **needs a person**, and an empty slot is **not started**. An arrow beside it says who moves next: **you** or **Nightjar**.

A card that has built shows a **Steps bar**, one segment per part of the build: **passed**, **passed after a retry or a round**, **failed**, **running**, **stopped the build**, **not reached** and **not needed**. Each segment's tooltip names it, and the part running now is named after the bar, such as `Tickets now`.

### A card with an open pull request outside Pull request

A Queue card, and a Stranded Feature's Waiting on you card, can have an open pull request. Its card says so as a Pull request card does: draft or published, and any conflict, Pull checks or changes requested, beside the `N Tickets built on pull request #N` line. Where the page knows the pull request only from a Logbook, it says `its state is not read yet`. The Table's Outcome cell and Today's row for a Stranded Feature say the same. A card with no pull request shows none of this.

### A Waiting on you card

A Waiting on you card leads with its Cause, what it stopped on and the Next step, then the one button that makes the move: Answer for a question, Give the Go for a problem on the machine. A card with more than one step lists them under its Cause, with Give the Go last ([A Feature with more than one step](#a-feature-with-more-than-one-step)). Click the Feature's title to open the drawer. **what to do** opens the steps on the Tracker, in your repo's Signal names.

### A Pull request row

A Pull request card shows the Feature, whether it is a draft, its worst fact from the Code host (see [the marks](#the-marks-of-a-pull-request)), and how long ago it opened. Open pull request is a link under it. Everything else is in its drawer: every fact from the Code host, its Tickets, its Steps bar and its cost.

A Feature handed back while its pull request is open stays here, not in Waiting on you, since the pull request is where you act ([ADR 0042](../adr/0042-a-handed-back-pull-request-says-so-on-its-row-and-in-waiting-on-you.md)). Its card leads with its Cause and one line of why, such as `2 Open issues (Standards, Spec)`, with its buttons at the end of its first line. A pull request that asks more of you than a review, such as a conflict, red Pull checks or a request for changes, is marked the same way, with its Cause and what to do, as Today counts it in Your move. Waiting on you's head counts both, as `+2 waiting on you, in Pull request`.

## The Table

The Table ([`/#table`](reference/cli.md#table)) lists every Feature as one row, grouped under a head for each Standing with its count.

- **Folding.** Click a head to fold its rows; the page remembers.
- **Sorting.** Sort by a column to mix the Standings. Each row then shows its Standing's mark.
- **Filtering.** Pick Standings, an Outcome, or both; the page remembers. The Outcomes are the Build words: **Draft opened**, **Failed** and **Handed back** each keep the rows whose [Last Build](#last-build) says that word, whatever Standing they are in. When nothing matches, **Clear filters** shows every row again. On a phone the filters fold behind one **Filters** button, which says how many are on.
- **Outcome.** A Feature that waits on you names its Cause, such as Machine problem, as Today does, and its numbered steps where it has more than one. So does a Feature in Pull request that waits on you, handed back or with a conflict, red Pull checks or changes requested: its row leads with Waiting on you's diamond, its Cause and its move, with Answer or Give the Go, as on the Board. Waiting on you's head counts them ("+2 waiting on you, in Pull request"), so the Table adds up to the header's your move.
- **Progress.** A row counts its Tickets built ("2 of 4 Tickets"; point at it for the whole sentence). A row that is building names the stage in flight instead, such as "Tickets now". An estimated time starts with `~`.
- **Quiet rows.** A row repeats nothing its head says. Who moves next shows only when it is unusual for that Standing.
- **Controls.** At rest a row shows only Answer or Give the Go. Its pull request and Logbook links appear when you point at the row.

### The marks of a pull request

Each fact of a pull request has a shape as well as a colour:

| Fact | Mark |
|---|---|
| Conflict | a red square with a bang |
| Pull checks red | a ring with a cross |
| Changes requested | an amber diamond |
| Pull checks running | a half-filled ring |
| Pull checks green | a green disc with a tick |

The first three sit on a tinted chip, as each stands in the way. Rows to fix come first. The Pull request head counts each fact, such as "1 conflict".

The same marks show on the Board, in Done today, on the Overview and on the Fleet. The Table's rows carry the same [Steps bar](#its-marks) as the Board's cards.

## The Overview

The Overview ([`/#overview`](reference/cli.md#overview)) is the whole run on one page: the last seven days and the last 30 days' measures (each under a heading that names its window), what waits on you, what is **Building**, the Queue, the open pull requests, what merged in the last 7 days (its heading says so), and every Logbook. A count of the last seven days reads **opened a draft**, **failed** or **handed back**, the Build words. Click one to open the Table filtered to that Build word, read from each Feature's latest Build, from any day, not only the week's.

## The Fleet

The Fleet ([`/#fleet`](reference/cli.md#fleet)) finds a stuck or failing Build and acts on it: Stop, Give the Go, Take over. See [The Fleet](fleet.md), and [What a line shows](fleet.md#what-a-line-shows) for why a Feature stands where it does, or is **Not on the Board**.

## Measures

**Measures** ([`/#measures`](reference/cli.md#measures)) says how well the factory has worked over the last 7, 30 or 90 days: what it lost or reworked, what to change first, cost and time. See [Measures](measures.md).

## Survey

The **Survey** tab ([`/#survey`](reference/cli.md#survey)) shows the newest [`nightjar survey`](reference/cli.md#nightjar-survey): where the code is large, busy and untested, and each ranked candidate on a card. **Make this the Feature**, pressed twice, creates it on the Tracker, with no Signal ([The Survey tab](survey.md#the-survey-tab)).

## The Workflows page

The **Workflows** page (`/workflows`) lists each Workflow in `factory.json`. A Workflow's own page (`/workflows/<name>`) draws its build loop as a map, with its Steps where they run. It reads `factory.json` on every request.

Each Workflow shows:

- its [`description`](workflows.md#a-workflows-description);
- **Runs on**: the [model and effort](workflows.md#a-workflows-model-and-effort) it sets, or "the repo's model and effort";
- the **default** mark, on your [`defaultWorkflow`](reference/factory-json.md#defaultworkflow).

Open a box on the map for its budget, time limit, model and effort, and a Step's own description. The line under the map gives the check's fix rounds once, as every box that runs the check gets them.

**Where a person comes in** lists the Go and a request for changes. **Where it hands the Feature back** lists what leads to [`needs-info`](reference/signals.md#needs-info) and [`ready-for-human`](reference/signals.md#ready-for-human).

On a phone the page opens on the table; **Map** brings the drawing back.

### Templates

**Templates** lists the [Workflows Nightjar ships](workflows.md#use-a-shipped-workflow), from the Nightjar you run. Those your `factory.json` lacks come first, each with its description and a **Copy JSON** button. Those you already have come last, marked **added**.

The button copies the entry, such as `"qa": { … }`, to paste into `workflows`. A template that serves the app, such as `design-review`, also tells you the `ports` it needs.

A template's name opens its page (`/workflows/templates/<name>`): its map, drawn with your repo's budgets and models, and its full entry.

The page never writes `factory.json`: you paste the entry and commit it yourself. It all works with JavaScript off, except the copy button. If the browser refuses the copy, the button selects the entry for you to copy by hand.

## Changelog

The **Changelog** page (`/changelog`) shows what each release of Nightjar added, improved and fixed. It reads the Changelog installed with the Nightjar you run, so it needs no network.

Entries are grouped by release: **Unreleased** first, then each version, newest first. Each entry shows its kind (**Added**, **Improved** or **Fixed**), its name, its date and what you can now do. A link to an Article opens it in [the Handbook](#the-handbook).

**New** marks what changed since you last looked. After you upgrade, the sidebar's Changelog link shows **New** until you open the page. There, each entry of a release newer than the one you last saw is marked **New**. An Unreleased entry is never marked.

Each browser keeps its own place, so another browser or a cleared one starts fresh. The first time a browser opens any page, it marks nothing.

## Settings

The **Settings** page (`/settings`) shows what Nightjar runs with here, and lets you change your own settings. It reads both files on every request.

**Your settings** lists every key of [your own settings](settings.md), with its value, its default and one line on what it does. Each is marked **default** or **set by you**. They stand in four groups: **Limits**, **Pace**, **Fleet** and **Who Nightjar acts as**. To change them:

1. Change the fields you want. Clear a field to go back to its default. Nothing is saved while you type.
2. Read the list of changes beside **Save**, such as "Daily limit $60 → $80". On a phone, more than three changes show as their count: press it to read them.
3. Press **Save**. The page says what it saved.
4. Press **Undo** to put back the values from before that save. The page offers it until you save again or leave the page.

If you leave the page with a change you have not saved, your browser asks first.

Whether a run picks up a save by itself or needs a restart depends on the key: see [When a change counts](settings.md#when-a-change-counts).

While a run goes, the page notes beside a setting why the run uses another value than your file:

- **This run was started with [`--parallel 3`](reference/cli.md#nightjar-build), which wins over this setting until the run ends.** The page says the same of [`--poll`](reference/cli.md#nightjar-build) and `--profile`.
- **Counts after a restart of this run.** You changed the setting since the run started, and [that run does not pick it up](settings.md#when-a-change-counts).

With no run, the page notes neither.

When your file does not load, the page shows what is wrong in place of the fields. While a run goes on with the last settings that loaded, the top of Today says "Settings not loaded" too.

- When a value is not allowed, nothing is saved, and what the setting needs shows under its field. A decimal comma counts as a point, so `0,8` is 0.8.
- When the file changed after the page was drawn, such as by hand, Save and Undo leave it as it is. Press **Reload**, then make your change again.
- Through the name you gave [`--allow-host`](reference/cli.md#nightjar-ui), only limits and pace have fields ([What your phone can change](phone.md#what-your-phone-can-change)).
- `app` is read-only. It shows the App's ID and the path of its private key file, never the key. [`nightjar app`](reference/cli.md#nightjar-app) changes it.
- When `NIGHTJAR_APP_ID` and `NIGHTJAR_APP_KEY_FILE` are set for [`nightjar ui`](reference/cli.md#nightjar-ui), the page says they win.

**Repo settings** lists the keys your [`factory.json`](configure.md) sets, with their values. The page does not change them: edit the file and commit it. Beside the Workflows' names, **See the Workflows** opens [the Workflows page](#the-workflows-page).

When a file does not load, its part of the page says why, and the other part still shows.

## A Feature's page: Copy Case file

A Feature's page (`/features/42`) has a **Copy Case file** button, which puts the Feature's [Case file](diagnose.md), everything Nightjar knows of a stuck Feature as one Markdown document, on the clipboard.

The page reads the Tracker and Code host first. If the browser refuses the copy, the page shows the Case file selected, to copy with Ctrl+C (Cmd+C on a Mac). The Case file is also served at `/features/42/case-file.md`. A Feature with nothing recorded on this machine has no button.

## A Feature's page: its steps

When a build leaves you more than one move, or a Tripwire, the Feature's page opens with them. Its heading counts what is left, such as "Waiting on you: 2 steps, then the Go". Under it, the steps are numbered in the order to do them. Click one to open it where you act on it:

- **Pick a Choice** opens the Review's questions, each with its Choices and **Send**.
- **Keep or undo** opens each guarded file the Tripwire names, with a link to its change on the pull request, and two buttons. **Keep this change** marks the step done. **Undo it** has the next build revert the file first, and the step shows **Undo on the next build** ([Tripwires](pull-request.md#tripwires)).
- Any other step says what its Cause asks.

**Then the Go** comes last. Give the Go is greyed out, and says why, until:

- Each of your questions with Choices has a pick. A pick you make on the pull request counts too, once the page has read it, within about a minute.
- Each guarded file of a Tripwire has your **Keep this change** or **Undo it**.

Steps that only a build can settle, such as a red check, leave the button free. So does a Ticket's question, which you answer on your Tracker.

For a Feature of another repo, the page takes and reads neither, so the button is never greyed out. There, [a Go while a step is still open](the-go.md#a-go-while-a-step-is-still-open) starts no build.

A pick you send, and a Keep or Undo, also tick that step in the Feature's Status note on your Tracker ([When it asks you more than one thing](learn/one-build.md#when-it-asks-you-more-than-one-thing)).

The Logbook and each Session's page are in [The Logbook](logbook.md).

## The Handbook

The **?** button on every page opens **How this works**: what the page is for, links to its sections here, and **Read more**. Escape or a click outside closes it.

**Read more** opens the Handbook (`/handbook`): these Articles, served from the copy installed with Nightjar, so they match your version and need no network.

- **The sidebar** starts with the way back to where you came from, then lists every Article, with the open one's sections. It marks the section you are reading.
- **Search** opens with `/` or Cmd/Ctrl+K. It finds Articles, headings and key terms, and ranks titles first. It offers **Did you mean** for a typo. Opened empty, it lists the Help Articles. Arrow keys move, Enter opens, Escape closes.
- **A word with a dotted underline** is one of Nightjar's own words. Point at it, or move to it with Tab, to see what it means. On a phone, tap it once and its meaning rises from the foot of the screen; tap the word again to open its entry in [Words you'll meet](words.md). A word you have looked up before loses its underline, so the new ones stand out.
- **On a narrow window**, the list is under the **Contents** button. On a phone it rises from the bottom of the screen.

A link to another Article stays in the Handbook. A link to any other file opens it on GitHub.

## The page in a window of its own

Chrome and Edge can install the page as an app: open it, then click the install icon at the end of the address bar. It opens in a window with no tabs or address bar, which you can keep on a monitor of its own. Links to the Tracker or Code host open in your browser. The window's title names the repo. It shows nothing while [`nightjar ui`](reference/cli.md#nightjar-ui) is not running.

Next: [The Fleet](fleet.md)
