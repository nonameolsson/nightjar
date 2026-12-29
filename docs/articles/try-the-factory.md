# Try the factory

The factory is a new page of [`nightjar ui`](reference/cli.md#nightjar-ui) to try. It shows every Feature at once, and may one day replace [the other views](ui.md). Those stay as they are, so you can go back at any time.

![The factory in nightjar ui: a window for each Feature, with the list of Your move and the open Feature under it](https://nonameolsson.github.io/nightjar/pictures/factory.png)

## Work through what needs you

1. Press **Try the factory** at the foot of the sidebar, or open `/factory`.
2. Read the line at the top: how many Features need you, and whether Nightjar builds.
3. Read the open Feature under the wall. It is the first one that waits on you, and its heading says what it asks.
4. Do its steps in order, right there. Pick a Choice for each Open issue and press **Send**, and press **Keep this change** or **Undo it** under each guarded change.
5. Press **Give the Go**, and press it again to confirm. It is grey while a Choice, or one of several steps, still needs you.

   The next Feature that waits on you then opens.

6. Press another window or title to open that Feature instead.

**Today's page**, in the top bar, takes you back.

## The wall

Every Feature is one window, in one group:

- **Your move** comes first. It counts the same Features as Your move on [Today](ui.md#today), and only its windows are butter yellow.
- **Building**: the window fills as Tickets are built, and says how many, such as `1/3`.
- **Pull request**, **Queue**, **Shelf** and **Merged** hold the rest. Each shows at most 12 windows, then a link such as **and 5 more**.

Point at a window, or reach it with the Tab key, to read its title and state. A window of another repo has the repo's name under its number.

On a phone, or in a narrow window, those last four groups show only their name and count. Press the name to list the Features.

## The list

Under the wall, at the left, is the list of one group. It starts with Your move, in the same order as [Today](ui.md#today).

- **To list another group**, press its name on the wall, or its **and 5 more**.
- **To find a Feature**, type its title or number in **Find a Feature**, and press Enter to open the first one found. It looks in every group, and names a list it could not read under **Not searched**.
- **To move with the keyboard**, press `j` or the down arrow for the next Feature, and `k` or the up arrow for the one before. Press Enter to go into it.

## The open Feature

At the right is one Feature. Its heading, its state and the links to its issue and pull request stay over its tabs:

- **Your move** is there, and opens first, while the Feature waits on you.
- **Summary** opens first for any other Feature: where it is, its figures and [its story](logbook.md#what-the-summary-says).
- **Map** draws [the build's parts](logbook.md#what-the-map-shows), such as each Ticket and the Review. Press a part, a Review round or a fix to read it under the Map.
- **Entries** holds every entry of its Logbook, in order.
- **Details** holds its Builds, its costs, its spec and its Tickets.

Summary, Map, Entries and Details say the same as on [the Logbook page](logbook.md#open-it). Press a row's name in the Summary to open its part on the Map.

**While you read another tab**, Your move keeps its mark and says **asks you**. A pick you have not sent waits for you there. The Map keeps the part you opened.

**To move between tabs with the keyboard**, Tab to the row, then use the left and right arrows, Home and End. Inside the Map, the arrow keys scroll it.

**If a Feature has no Logbook here**, a line under the tabs says why. Map and Entries are then left out.

### What Your move shows

- **What it asks**, then why it stopped, with the whole reason, such as the log of a failed check.
- **The steps**, in their order. A step you did shows your answer, and you can still change it.
- **See what failed**, after a red check: it opens the check's output in Entries. Under it is the branch that holds the work, with a button to copy its name.
- **Each guarded change**, line by line. If your clone of the repo does not have it, **See the change** opens it on the pull request.
- **A Session can fix**, on an Open issue that asks nothing of you.

**Stop** and **Take over** are there when [the Fleet](fleet.md#stop-give-the-go-take-over) has them for the Feature.

### Read a Session

Press a Session in any tab to read it there, in place of the tabs. It shows the same as [its own page](logbook.md#a-sessions-page): how it ended, what it cost, its results and its Transcript.

- **To go back**, press the link at the top, such as **Back to Entries**, or use the browser's Back. The tab is as you left it.
- **To read the Feature's other Sessions**, press **Before** or **After**. They follow the order in which the Sessions started.
- **To read one line whole**, press it, and press it again or Escape to close it. Its detail opens under it, and the up and down arrows go to the next line.

The row at the top also says what the Session worked on, which one of them it is, and what failed in it.

**While a Session runs**, the page follows its end. Scroll up or press a line to stop that, and press **Follow** to go on. **Stop** and **Take over** are here too, and each asks for a second press.

**Give the Go** is not here, so you give it beside the questions it depends on. **Compare with…** opens on its own page, where **Factory** leads back to the Session.

## Your answers

A pick or a note you have not sent stays, also while you look at another tab, a Session or another Feature. The Feature itself stays open until you give the Go.

- **If an answer can't be sent**, your pick stays, and the reason shows beside it. The same goes for **Keep this change** and **Undo it**.
- **If the page can't post at all**, as for a Feature of another repo, each step links to where you can answer.
- **If you gave the Go too soon**, press **Take it back**, on the line over the next Feature.
- **If a Feature stops waiting on you by itself**, it stays open. The line says where it stands now.

After the last Feature, the page says that nothing waits on you. It also names what is building and which pull requests are ready to read.

You can bookmark a group, an open Feature, one of its tabs, a part of its Map or a line of a Session, as each has an address of its own. The browser's Back button works too. The address of a Feature merged long ago still opens it, though the wall no longer has a window for it.

**On a phone**, or in a narrow window, the open Feature has a screen of its own, and so has a Session. Back leads from the Session to its tab, and from the Feature to the list. See [Try the factory on your phone](phone.md#try-the-factory-on-your-phone).

## Leave it open

You can leave the page on. It follows the Features as they move, and keeps yours open.

- **If your Tracker can't be read**, the page keeps the last answer and says how old it is. With no earlier answer, the groups say **could not be read**, and the page says why.
- **If the page can't tell all that waits on you**, it says that nothing **is known to** need you. There may be more.
- **If [`nightjar ui`](reference/cli.md#nightjar-ui) stops**, a line at the top says so after about 2 seconds, with the time the page last heard from it. Start it again in your repo, and the page connects by itself.

The factory always has the colours of Dusk 2, and follows the theme you chose.

Next: [A Feature's drawer and page](feature-page.md)
