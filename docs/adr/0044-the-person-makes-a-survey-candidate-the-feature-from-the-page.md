# The person makes a Survey's candidate the Feature from the page

A Survey ranks up to five refactors, each with a Feature file of its own, and `nightjar survey --create` makes only the top one. The Survey tab of `nightjar ui` shows every candidate with its evidence, so the person can weigh them, but a page that only reads would leave them copying a Feature file out of a JSON file to run `nightjar create` on it. The person picks what is built next; Nightjar never does.

So each candidate's card has **Make this the Feature**, which makes that candidate's Feature file a Feature and its Tickets on the Tracker, through the same `makeFeature` `nightjar create` uses, in the person's own name. This widens docs/adr/0021, under which the page's only Tracker writes were Signals on a Feature: the page now also makes a Feature, and only this way.

- **Only the person's press makes it.** `POST /survey/make` is refused from another site, as the Fleet's actions are (docs/adr/0021), and nothing makes a candidate on a timer, from a Survey or from `--watch`.
- **The Feature carries no Signal.** As `nightjar create` makes it: its Tickets are ready and linked to their blockers, and the Feature is assigned to no one, so nothing builds until the person gives it the Go.
- **The press names the Survey and a rank, never a file.** The Feature file is read from the newest Survey's own file, so a request cannot point the page at any other file, and an older Survey's candidates cannot be made from the page.
- **The Survey file records what was made.** Its `made` list names the Feature each candidate made, so the card links it and a second press is refused. A Tracker that fails part way records nothing and says so on the card; what it made before the fault is named, and not undone, as with `nightjar create`.

## Considered Options

- **Keep the page read only, and show each candidate's `nightjar create` line.** Rejected: only the top candidate has a `.md` file to give it, and copying a Feature file out of JSON is the chore the tab exists to remove.
- **Make every candidate at once.** Rejected: each is a Feature of its own and a draft pull request to review; the person decides which are worth that.
- **Name the Feature file in the request.** Rejected: the page would then read any file a request names.

## Consequences

- The page holds a Tracker that makes Features (the Adapters' `writer`); a Tracker module without `createFeature`, `createTicket` and `block` gets no button, and each card says why.
- A Feature made from the page is a Feature like any other: it builds only once a person assigns it and gives it the Go.
- **The button asks first.** Making a Feature writes several items the person must close by hand to undo, so the first press says what it makes ("Make 1 Feature and 3 Tickets?") and the second makes it, as Give the Go does. Escape, a click elsewhere or leaving the button calls it off.
