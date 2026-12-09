# The Logbook

A Feature's **Logbook** is every session Nightjar spent on it and each decision it made between them, in order: each red check with the gate report its fix round was handed, a flake and a Base run's verdict on each failing test, work thrown away and why, each Step's verdict, the Review's issues, each Feedback round, the Signals it put on or took off, the draft pull request, a pause or a hand-over to a person, a `stopped` entry when a person stops a Build (with Ctrl-C as from the Fleet), and a fault that stopped the build with where it happened, as the sentence its comment says and as a `where` (the kind of work and its round), and its stack trace. It stays on your machine: nothing of it is posted to the pull request or the Tracker. `nightjar ui` shows it at `/features/<id>`, from each Feature's card on the Board and from the list of all Logbooks.

Here a Feature's Review, on two axes, asked for changes, and its Review round is running:

![The Logbook of a Feature in nightjar ui, with a Review that asked for changes and the Review round in flight](https://nonameolsson.github.io/nightjar/pictures/review-round.png)

And here its draft pull request has a conflict with its base branch, and a Conflict fix is running:

![The Logbook of a Feature in nightjar ui while a Conflict fix runs on its pull request](https://nonameolsson.github.io/nightjar/pictures/conflict-fix.png)

## On a terminal: `nightjar logbook`

From anywhere inside the repo, with no login (it reads `.factory/` and calls neither the Tracker nor the Code host):

```bash
nightjar logbook 42                         # the Logbook of Feature 42, with each session's Transcript path
nightjar logbook --session SESSION_ID       # one session: the agent's text and a line per tool call
nightjar logbook --session SESSION_ID --full  # the same, with each tool call's result (Failed: where the call failed)
nightjar logbook 42 --follow                # the Logbook, then each new decision and the running session's lines, until the build ends
nightjar logbook --session SESSION_ID --follow  # one running session's lines, until it ends
```

`--follow` only reads: it never steers a session. With a Feature it moves from session to session as the build goes on and exits when the build ends. A Feature that is not building prints its Logbook, says so and exits. If Nightjar's process is gone in the middle of a build it prints a line saying the run stopped and exits 1.

`nightjar logbook` for a Feature or a session it has nothing about prints a message and exits 1; a wrong argument exits 2. A Feature built before the Logbook existed shows its sessions from `.factory/runs.jsonl`, with a note that its decisions were not recorded.

## A Session's page

Each session in a Logbook links to its page, `/sessions/<id>`, which shows its Transcript as Passages: what the Coding agent said (in the timeline as plain sentences, three lines at most, with the Markdown markers dropped), then a line for each Tool call it made before it next spoke (its kind, what it acted on, done or failed, and the time where the Transcript records it; a file it read, edited or wrote shows the file name first and the folder after it in muted ink, so a cut line keeps the name, with the whole path in the line's title; the tokens a message spent sit on the words' line and in the pane, never on a Tool call's line), split at each resume under the ledger's name for it (the build, a fix round).

### The header

A header above says what the Session was and where it sits: its kind and how it ended (or that it is running, with its Feature, Ticket and kind from the Slot that holds it), its Feature and Ticket linked to the Tracker, its cost and duration, the repo, the base branch and the Feature's branch, which Build of the Feature it belongs to ("4th Build", counted from the Feature's Logbook as the Fleet counts Builds), its try when it retried after a passing fault, its model (the ledger line's, else the one the Transcript's start names), and its effort (the ledger line's: the one it was started with, or Claude Code's default when none was named; a line written before Nightjar recorded effort leaves the field out). It links to the Feature's Logbook at that Build, to the commit its Ticket built on the Code host (or, while the Build runs, the branch's compare view) and to the draft pull request, each where it exists. Any other field neither the ledger nor the Logbook has is left out rather than guessed.

Under the header sit the Fleet's own actions on the Session's Build, offered only where that Build is the Feature's latest and its pull request has not merged, and only where the page can write to the Tracker: **Stop** on a Building Build whose run is alive, **Give the Go** and **Take over** on the Builds the Fleet offers them on. Stop and Give the Go ask for a second press. Each is the Fleet's own write (`POST /fleet/<action>`), with its checks: the press is checked again against the Fleet as it is now, and a request from another site is refused. The page adds no other write. See [The Fleet](ui.md#the-fleet-stop-give-the-go-take-over).

### The timeline and the pane

Runs of Tool calls that only read, and one command repeated with the same result, fold into one line. Selecting the words or a Tool call shows it whole in a pane beside the timeline: an edit as its diff, a command and its output, a subagent's prompt and answer. The Coding agent's words, and a subagent's prompt and answer, are drawn as Markdown, the same safe subset the Feature page uses for Tracker text (headings, lists, code spans, fenced blocks, quotes and emphasis; only an `http(s)` address becomes a link, which opens in a new tab with `rel="noreferrer noopener"`, any other scheme stays text, and raw HTML is dropped, never run), each keeping its own text direction.

The code in the pane is highlighted in monochrome (a Bash command line, the contents a Read returned, and a fenced block in the words, which the Feature page's Tracker text gets too: strings, comments, numbers and the keywords most languages share, told apart by ink strength, weight and italic and never by a hue, the same for every language and picked from no file extension; a command's output is left plain, and so is the timeline), with the thinking before it folded and **Copy as text** for pasting into an issue (it copies the raw words, Markdown markers and all).

In a Tool call that failed, each line of its output that looks like an error carries the fault mark and hue and the words "looks like an error" (for a screen reader and on hover): a line with `error`, `fail` or `failed` as a whole word in any case (`errorHandler` does not count), or one that starts a stack trace (its first word is `at`, or it starts with `Traceback`). It is Nightjar's guess about output from any toolchain, so it marks and decides nothing and the build loop never reads it; a Tool call that did not fail is never marked, and the output is otherwise plain. An output longer than 24 lines offers **Jump to the end of the output**, a link the keyboard reaches, where the error usually is.

A bar above the timeline jumps to the first failed Tool call and the first loop (one call repeated three times, an edit undone, one command failing the same way twice) and lists each loop. Known secrets (GitHub tokens, Anthropic and AWS keys, private keys, and the value of any variable whose name holds TOKEN, SECRET, KEY, PASSWORD or PAT) are hidden on the page and in the copied text; the Transcript file is left as it was. `#passage-<n>` and `#call-<n>` link to one line. Up and Down move through the lines, Enter opens one in the pane and Escape comes back. While the session runs the page follows its end; selecting a line or scrolling up pauses that, and **Follow** goes back.

### Context and Results

A Context section above the timeline shows what the Session was given, apart from the Passages so a bad instruction can be told from a bad Tool call: the prompt its first process was given (the Ticket, its acceptance criteria, the Trusted comments and a Workflow's prompt as that prompt holds them), folded, and the tools it was allowed, with secrets hidden as in the Transcript.

A Results tab under the timeline shows what the check said of the Session's work, as the Feature's Logbook holds it: each red check with the gate report its fix round was handed, a Flake re-run, and the Quick command when it failed. A fix round resumes the Session it fixes, so its results are the Session's; the entries of another Session of the Feature are not. A Session with none says so in the tab.

### Compare two tries

**Compare with…**, under the header, lists the other Sessions of the same Feature, Ticket and kind (for a Review, the same axis), newest first, and is left out where there is none. `/sessions/<id>?with=<other>` shows the two tries side by side, each with its own header and its Transcript's timeline in a region that scrolls on its own, with no alignment between them; each line links to that Tool call on its own Session's page, where it is read whole. A `with` naming a Session of another Feature, Ticket or kind, itself, more than one Session, or something that is not a Session id, gets a 400 with a plain message. The compared page follows nothing: a running Session is shown as it stood when the page was drawn.

## Refused tool calls

A session runs with nobody to ask, so a tool call its settings do not allow, such as a command `allowedCommands` does not list, is refused. Each session that had a call refused says so: `nightjar logbook` prints a `refused: Bash: npm test -- src/a.spec.ts` line under it, and its Logbook entry and its page in `nightjar ui` have a **Refused** field listing each call. In the transcript, `nightjar logbook --session` ends a refused call's line with ` (refused)`, and the session's page tags it **refused**. The transcript marks them only once the session has ended, as Claude Code names them in its last line.

## Unreadable lines

The Logbook page in `nightjar ui` says when lines of a Feature's Logbook file could not be read (a line that is not JSON, or that the schema rejects): "N Logbook lines unreadable", under the Feature's heading. The notice is absent when every line read. `/run` does not carry the count.

When a Feature is stuck, its Case file holds its Logbook with everything else Nightjar knows of it: see [Diagnose a stuck Feature](troubleshooting.md#diagnose-a-stuck-feature-nightjar-diagnose).

Next: [Check a Feature before the Go](preflight.md)
