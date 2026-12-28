# The page is where a person acts; the Tracker never misleads

A build recorded one Cause per hand-back, chosen in a fixed order: a red check, then a Tripwire, then a Review not satisfied, then a Workflow's note. When a build left a person more than one thing to do, only the first was shown. On #1328 the build ended with a Tripwire on `package.json` and a Review issue with Choices: `nightjar ui` showed the Feature under Held for safety with a Give the Go button, the Status note and the comment said Tripwire, and the question was only in the pull request body. A Go from the card would have built again without the person's pick.

ADR 0003 and ADR 0009 kept every action in the Tracker: the Go is given there alone, and the page only links to it. A Tracker cannot show a list of moves or hold a button back until a question is answered, so a page that only mirrors it hides what the build is waiting on.

So the page is where a person acts, and the Tracker never misleads:

- **A hand-back records every move, not one Cause.** It records an ordered list of Hand-back steps, each with its Cause and what it points at: the Review's issues, the Tripwire's file and content id, the Ticket the check went red after, the Workflow's note. The `needs-info` event in `status.json` and the Logbook's `handed` entry carry it, and `@nonameolsson/nightjar/run` reads it.
- **The order is fixed, in `src/cause.ts` (`STEP_RANK`).** Questions come first (a Review's Choices, the Preflight's questions), as a pick can change the branch and with it what a Tripwire is about. Then the holds for safety (a Tripwire, a secret found). Then everything else to read or fix.
- **The first step is the Feature's Cause.** It decides the family on Today and the one Signal on the Tracker. Your move counts Features, not steps. A Review's questions come first, but their Signal stays needs a person, not needs info, as every Review hand-back's always has.
- **Old hand-backs read as one step of their Cause.** Nothing is migrated.
- **Some moves may exist only on the page.** Keep or undo a Tripwire, and a Go held back while a step is open, are the page's. The Tracker keeps telling the truth: its labels are right, and the Status note lists every step and links to the page. A Go put on the Tracker while a step is open is handed straight back, with a comment naming the open steps, since a label cannot be disabled.
- **A Review's questions and Tripwires hold the Go.** A question waits for a pick, made on the page or read back from the Code host. A Tripwire waits for Keep or Undo on each file. A step only a build can settle (a red check, a note) holds nothing, as holding it would leave no way to run that build, and neither does a Ticket's question, which is answered on the Tracker, where Nightjar cannot tell that it was. The page holds the Go for a Review's questions in a hand-back of one step too; a lone Tripwire holds nothing there, as the Go is one of the ways to lift it (ADR 0050). The page holds no Go it could not free: none for another repo's Feature, where it takes and reads neither.
- **Only a Go or a call lifts a Tripwire that was shown.** ADR 0050 lifts a file once a person was shown it. The last pick can start a Feedback round with no Go, while a Tripwire waits, and nobody has then said a word about its file. So such a round hands the Feature back for it again.

ADR 0073 changes what the comments say: the one comment of a hand-back with several steps lists each of them in this order, one line each, then says how to restart, where it only counted them and pointed at the Status note. The comment on a Go handed straight back says what to do for each open step. The Status note still lists the steps, ticks them and links to the page.

This supersedes the parts of ADR 0003 and ADR 0009 that keep every action in the Tracker. The Go is still a person's (ADR 0003): the page gives it in their name, as the Fleet's Give the Go does (ADR 0021). The rest of both stands.

## Considered Options

- **Keep one Cause and put the more urgent one first.** Rejected: any fixed choice hides the other move, and the person learns of it only by reading the pull request body.
- **Keep every action in the Tracker, and list the steps in the Status note only.** Rejected: a Tracker cannot hold the Go back until the question is answered, so a Go there still builds without the pick.

## Consequences

- A hand-back at the end of a build writes `steps` beside `cause`; a reader that finds none reads one step of the `cause` (`stepsOf`).
- The page and the Status note show the steps in order, with the Go last; the pull request body stays a record of what the build left (ADR 0049).
