# A check red only on the base passes, and the base is run to tell

When a check's Flake re-run stays red and every failing test it names is outside the Feature's change, Nightjar runs the check once on the base commit the branch holds, the Base run, in a base worktree of its own outside the sandbox (ADR 0005). A failing test the base passes is the Feature's and gets fix rounds; one the base also fails is a Base failure, and a check whose only failing tests are Base failures passes, so the Feature goes on to its next Ticket and is not handed back. It never publishes as complete while a Base failure remains: once a Base run on a moved base is green on them, Nightjar merges the base into the branch, runs the check and publishes again. Its draft still references the Feature beside its Tickets, as a complete one does, so a person who merges it anyway closes the Feature with them: the Feature is built, and a red base is no reason to leave it open. One Base run per base commit serves every Feature on that machine for the run, and one Feature, found by a marker, tells the person the base is red and whether the Code host's checks pass on that commit.

This reverses #480's "never on the base". That choice kept a slow check from running twice for a case it called rare. A shared base that many runs merge into is red for an hour often enough, and a test that fails only on the person's machine (an OS limit, a tool version) is red on every Feature built there; each then stopped at its first Ticket and waited for a person, as https://github.com/nonameolsson/nightjar/pull/652 did. One more check per red base commit costs less than a stopped Fleet.

## Considered Options

- **Wait for a green base before building on.** Rejected: a Feature that is fully buildable stalls on someone else's fix. Building on masks a new break of a test already red on the base only until the green base is taken in, when the check runs again.
- **Take in the base before every check.** Rejected: it adds a merge commit per Ticket, and the base commit the branch holds already answers whose a failure is.
- **A `factory.json` key to turn the Base run off.** Rejected until a repo asks: it runs only after a red Flake re-run outside the change, once per base commit.
- **Stop taking Features in a repo whose base is red.** Rejected: a new Feature builds fine on the Base failures already recorded.
- **Share Base runs across machines.** Rejected: a failure only one machine has must not read as the base's on another.
