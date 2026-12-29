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

At the right is one Feature. If it waits on you, it shows:

- **What it asks**, then why it stopped, with the whole reason, such as the log of a failed check.
- **The steps**, in their order. A step you did shows your answer, and you can still change it.
- **Each guarded change**, line by line. If your clone of the repo does not have it, **See the change** opens it on the pull request.
- **A Session can fix**, on an Open issue that asks nothing of you.

If it does not wait on you, it shows where it is, its Tickets and what it has cost.

Each Feature links to its Logbook, its issue and its pull request, where it has them. **Stop** and **Take over** are there when [the Fleet](fleet.md#stop-give-the-go-take-over) has them for the Feature.

## Your answers

A pick or a note you have not sent stays, also while you look at another Feature. The Feature itself stays open until you give the Go.

- **If an answer can't be sent**, your pick stays, and the reason shows beside it. The same goes for **Keep this change** and **Undo it**.
- **If the page can't post at all**, as for a Feature of another repo, each step links to where you can answer.
- **If you gave the Go too soon**, press **Take it back**, on the line over the next Feature.
- **If a Feature stops waiting on you by itself**, it stays open. The line says where it stands now.

After the last Feature, the page says that nothing waits on you. It also names what is building and which pull requests are ready to read.

You can bookmark a group or an open Feature, as each has an address of its own. The browser's Back button works too.

**On a phone**, or in a narrow window, the open Feature has a screen of its own, and the other pages are behind **Menu**. See [Try the factory on your phone](phone.md#try-the-factory-on-your-phone).

## Leave it open

You can leave the page on. It follows the Features as they move, and keeps yours open.

- **If your Tracker can't be read**, the page keeps the last answer and says how old it is. With no earlier answer, the groups say **could not be read**, and the page says why.
- **If the page can't tell all that waits on you**, it says that nothing **is known to** need you. There may be more.
- **If [`nightjar ui`](reference/cli.md#nightjar-ui) stops**, a line at the top says so after about 2 seconds, with the time the page last heard from it. Start it again in your repo, and the page connects by itself.

The factory always has the colours of Dusk 2, and follows the theme you chose.

Next: [A Feature's drawer and page](feature-page.md)
