# `nightjar ui`

A page about the repo's builds, served on your own machine: what builds now, what waits on you, and how well the factory has worked.

## Start it

```bash
nightjar ui [--port PORT] [--allow-host NAME]
```

The page opens at `http://127.0.0.1:4545`. It listens on 127.0.0.1 only, and answers only requests for that address or `localhost`.

To reach it through a private network proxy such as `tailscale serve`, add `--allow-host NAME` with one lowercase DNS name. The page has no sign-in, so anyone the proxy lets through can give the Go. Keep the name on a network only your own devices join ([Open the page on your phone](phone.md), ADR 0031).

The views are down a sidebar at the left. At its foot, a switch picks the theme: **System** (the default), **Light** or **Dark**. Each browser keeps its own choice.

## What the page shows

What is building, what it cost and the Transcripts come from `.factory/`. The Queue, Waiting on you and the Shelf come from your Tracker, read when the page opens and once a minute. So the page works while Nightjar is off.

The sidebar lists the views: **Today**, the **Board**, the **Table**, the **Overview**, the **Fleet**, **Measures**, the **Survey**, then pages such as **Workflows**. Each has its own icon and colour, which it keeps wherever the page names it. The colours only help you find your way; a Feature's state is told by its marks and their words.

The **?** button at the top of every view opens **How this works**, which explains that view and links to [the Handbook](#the-handbook).

**A Feature's drawer.** Click a Feature's title on Waiting on you, the Queue or the Shelf to open its drawer, read from the Tracker. It shows the spec, then the Tickets in Build order, each with its Signals, what blocks it and its acceptance criteria. Escape closes it.

A Ticket that waits on a Ticket of another Feature says so in a muted line, such as `Waits on #472, a Ticket of Feature #471 · draft open · #520` ([A Feature that waits on another Feature](troubleshooting.md#a-feature-that-waits-on-another-feature)).

Tracker text shows as Markdown with its HTML stripped, so a body can't run anything on the page. The page only reads the Tracker. It never assigns, comments or changes a state (ADR 0009, ADR 0002).

## Today

Today (`/#today`, the page that opens) is what needs you now, what builds, and what got done today.

### Your move

**Your move** lists the Features waiting on you, grouped by the kind of **Cause**:

| Family | Colour | Causes |
|---|---|---|
| Answer or decide | amber | Question to answer, Out of reach, Review not satisfied, Changes requested, Note to read |
| Fix the code | red | Check failed, Pull checks red, Merge conflict |
| Fix the machine | blue | Machine problem, Passing fault, Stranded |
| Held for safety | purple | Tripwire, Secret found |
| Cause unknown | grey | a hand-back with no Cause recorded |

Each row shows the Cause's icon, the Feature, the Cause's name and, after it, one sentence of what to do. Click anywhere on the row to open the drawer, with the whole reason and the Next step.

Each row's buttons, at its right end:

| Cause | Buttons |
|---|---|
| Question to answer | Answer, on the Tracker |
| Out of reach | Open on the Tracker (as Open on GitHub) |
| Review not satisfied, Pull checks red, Note to read | Open pull request |
| Changes requested | Open pull request, Give the Go |
| Check failed, Merge conflict | Give the Go, then Open pull request when there is one |
| Machine problem, Passing fault | Give the Go |
| Stranded | Give the Go |
| Tripwire | Open pull request, Give the Go |
| Secret found | Give the Go |
| Cause unknown | Answer, where `needs-info` or `ready-for-human` asks you |

A Feature waiting for another Feature to merge always offers Give the Go, and its row names the Features it waits on. A Cause unknown row shows the first line of its reason.

### Building

**Building** lists what builds now, what waits for a Slot, and any Feature waiting to retry after a passing fault.

### Done today

**Done today** lists the pull requests opened and merged today, each with its pull request, its Logbook, and its time and cost. Its count is of the rows it lists. A pull request opened today that waits on you is listed in Your move instead, and the line under the heading names it by its id, as "#269 is in Your move", linked to its row there.

### The run's header

The header over every view says whether Nightjar is watching, when the Tracker and Code host were last read, and today's spend, Features built and **your move**, the one count of what waits on you. Where it differs from the Waiting on you Mat, it says what it is made of: "your move 3 · 2 waiting, 1 pull request" counts two Features in Waiting on you and one pull request that asks more of you than a review. Spend past the daily limit is marked.

## The Board

The Board (`/#board`) puts each Feature on the Mat of its **Standing**, the one place it stands now.


- **Shelf**: yours, with no Go yet. Give the Go to build it.
- **Queue**: has the Go, and waits for a free Slot.
- **Building**: Nightjar is building it now.
- **Waiting on you**: needs info, needs a person, or its last build failed.
- **Pull request**: its pull request is open.
- **Merged**: merged in the last 7 days. It starts folded.

Each Mat shows its count. Fold a Mat to make room; the browser remembers. A card slides to its new Mat when its Standing changes, or fades if your system asks for reduced motion.

### Last Build

A Standing says where a Feature is now. A Build says how Nightjar's last piece of work on it ended. A card of a Feature that has a Build shows a line, **Last Build**, with that Build's mark and state, such as `Last Build ↩ Handed back`. Click it to open the Logbook at that Build. A Feature with no Build, as most of the Shelf, shows no line. Today's cards, the Overview's rows and the Table's rows show the same mark and state, the Table's after the title.

A Build's mark is a line shape, never a filled one, so a filled shape always means a Standing. Which Standing a Build state leads to depends on the Signal the Feature carries and on its pull request:

| Build state | Mark | Standings it can lead to |
|---|---|---|
| Queued | three dots in a row | **Queue** while it carries the Go |
| Building | an open arc | **Building** while a Slot holds it |
| Handed back | a return arrow | **Waiting on you** while a Signal asks for you and no pull request is open; **Pull request** while its pull request is open; **Queue** once it carries the Go; **Merged** once its pull request merges; **Shelf** when no Signal is on it |
| Draft opened | an arrow up from a line | **Pull request** while its draft is open; **Merged** once it merges; **Waiting on you** when a Signal asks for you and no pull request is open; **Queue** once it carries the Go; **Shelf** once its pull request closed unmerged |
| Failed | a cross | **Waiting on you** while it has no Go; **Queue** once it carries the Go; **Pull request** when a Signal asks for you and its pull request is open; **Merged** once its pull request merges |
| Stopped | a short bar | **Waiting on you** while a Signal asks for you and no pull request is open; **Pull request** while its pull request is open; **Queue** once it carries the Go; **Merged** once its pull request merges; **Shelf** when no Signal is on it |
| Paused | two strokes | **Waiting on you** while a Signal asks for you and no pull request is open; **Pull request** while its pull request is open; **Queue** once it carries the Go; **Merged** once its pull request merges; **Shelf** when no Signal is on it |

The Fleet's lines say the same of each Feature, with the rule that put it where it stands ([What a line shows](fleet.md#what-a-line-shows)).

The Table's Outcome filter reads the same Last Build word as its rows do: **Draft opened**, **Failed** or **Handed back** shows the rows whose Last Build says so, whatever Mat they stand in.

**The Shelf** holds your open Features with no Signal yet, newest first, up to 50. An item with no Tickets is marked as a Lone issue. If a Tracker read fails, the page keeps the last lists and marks their age. With no network, it says which host it couldn't reach.

**Waiting on another Feature.** A card whose Ticket waits on another Feature says `Waits on Feature #471`. Click the number to open that Feature. A Feature handed back because all its open Tickets wait says: `Another Feature has to merge first: see to Feature #471, then give the Go again.`

### Its marks

A card's mark says where each Ticket stands: a filled disc is **built**, a turning one is **building**, an amber one **needs a person**, and an empty slot is **not started**. An arrow beside it says who moves next: **you** or **Nightjar**.

A card that has built shows a **Steps bar**, one segment per part of the build: **passed**, **passed after a retry or a round**, **failed**, **running**, **stopped the build**, **not reached** and **not needed**. Each segment's tooltip names it, and the part running now is named after the bar, such as `Tickets now`.

### A card with an open pull request outside Pull request

A Queue card, and a Stranded Feature's Waiting on you card, can have an open pull request. Its card says so as a Pull request card does: draft or published, and any conflict, Pull checks or changes requested, beside the `N Tickets built on pull request #N` line. Where the page knows the pull request only from a Logbook, it says `its state is not read yet`. The Table's Outcome cell and Today's row for a Stranded Feature say the same. A card with no pull request shows none of this.

### A Waiting on you card

A Waiting on you card leads with its Cause, what it stopped on and the Next step, then the one button that makes the move: Answer for a question, Give the Go for a problem on the machine. Click the Feature's title to open the drawer. **what to do** opens the steps on the Tracker, in your repo's Signal names.

### A Pull request row

A Pull request card shows the Feature, whether it is a draft, its worst fact from the Code host (see [the marks](#the-marks-of-a-pull-request)), and how long ago it opened. Open pull request is a link under it. Everything else is in its drawer: every fact from the Code host, its Tickets, its Steps bar and its cost.

A Feature handed back while its pull request is open stays here, not in Waiting on you, since the pull request is where you act ([ADR 0042](../adr/0042-a-handed-back-pull-request-says-so-on-its-row-and-in-waiting-on-you.md)). Its card leads with its Cause and one line of why, such as `2 Open issues (Standards, Spec)`, with its buttons at the end of its first line. A pull request that asks more of you than a review, such as a conflict, red Pull checks or a request for changes, is marked the same way, with its Cause and what to do, as Today counts it in Your move. Waiting on you's head counts both, as `+2 waiting on you, in Pull request`.

## The Table

The Table (`/#table`) lists every Feature as one row, grouped under a head for each Standing with its count.

- **Folding.** Click a head to fold its rows; the page remembers.
- **Sorting.** Sort by a column to mix the Standings. Each row then shows its Standing's mark.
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

The Overview (`/#overview`) is the whole run on one page: the last seven days and the last 30 days' measures (each under a heading that names its window), what waits on you, what is **Building**, the Queue, the open pull requests, what merged in the last 7 days (its heading says so), and every Logbook. A count of the last seven days reads **opened a draft**, **failed** or **handed back**, the Build words. Click one to open the Table filtered to that outcome, from any day, not only the week's.

## The Fleet

The Fleet (`/#fleet`) finds a stuck or failing Build and acts on it: Stop, Give the Go, Take over. See [The Fleet](fleet.md).

Each line shows its latest Build's state and the Feature's Standing. Where the two do not plainly agree, a short phrase after the Standing says why the Feature stands there, such as "Queue · it has the Go". A Feature on no Mat reads **Not on the Board**, with why. See [What a line shows](fleet.md#what-a-line-shows).

## Measures

**Measures** (`/#measures`) says how well the factory has worked over the last 7, 30 or 90 days: what it lost or reworked, what to change first, cost and time. See [Measures](measures.md).

## Survey

The **Survey** tab (`/#survey`) shows the newest `nightjar survey`: where the code is large, busy and untested, and each ranked candidate on a card. **Make this the Feature** creates it on the Tracker, with no Signal ([The Survey tab](survey.md#the-survey-tab)).

## The Workflows page

The **Workflows** page (`/workflows`) lists each Workflow in `factory.json`. A Workflow's own page (`/workflows/<name>`) draws its build loop as a map, with its Steps where they run. It reads `factory.json` on every request.

Each Workflow shows:

- its [`description`](workflows.md#a-workflows-description);
- **Runs on**: the [model and effort](workflows.md#a-workflows-model-and-effort) it sets, or "the repo's model and effort";
- the **default** mark, on your `defaultWorkflow`.

Open a box on the map for its budget, time limit, model and effort, and a Step's own description. The line under the map gives the check's fix rounds once, as every box that runs the check gets them.

**Where a person comes in** lists the Go and a request for changes. **Where it hands the Feature back** lists what leads to `needs-info` and `ready-for-human`.

On a phone the page opens on the table; **Map** brings the drawing back.

### Templates

**Templates** lists the [Workflows Nightjar ships](workflows.md#use-a-shipped-workflow), from the Nightjar you run. Those your `factory.json` lacks come first, each with its description and a **Copy JSON** button. Those you already have come last, marked **added**.

The button copies the entry, such as `"qa": { … }`, to paste into `workflows`. A template that serves the app, such as `design-review`, also tells you the `ports` it needs.

A template's name opens its page (`/workflows/templates/<name>`): its map, drawn with your repo's budgets and models, and its full entry.

The page never writes `factory.json`: you paste the entry and commit it yourself. It all works with JavaScript off, except the copy button. If the browser refuses the copy, the button selects the entry for you to copy by hand.

## A Feature's page: Copy Case file

A Feature's page (`/features/42`) has a **Copy Case file** button. It puts the Feature's Case file on the clipboard, after reading the Tracker and Code host. If the browser refuses the copy, the page shows the Case file selected, to copy with Ctrl+C (Cmd+C on a Mac).

It is the same Markdown `nightjar diagnose` prints, also at `/features/42/case-file.md` ([Diagnose a stuck Feature](diagnose.md)). A Feature with nothing recorded on this machine has no button.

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

Chrome and Edge can install the page as an app: open it, then click the install icon at the end of the address bar. It opens in a window with no tabs or address bar, which you can keep on a monitor of its own. Links to the Tracker or Code host open in your browser. The window's title names the repo. It shows nothing while `nightjar ui` is not running.

Next: [Open the page on your phone](phone.md)
