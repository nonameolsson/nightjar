# A check is skipped on files already green, and a known red base excuses less

Nightjar ran the whole check after every Session, even one that changed nothing, such as a Review round that declines every issue. It also used what it knew of a red base loosely. A failing test in a file the Feature changed goes to fix rounds when nothing is known of the base, but it passed as a Base failure once another build had the Base run on record. So a Feature meant to fix that test could pass without fixing it. A result Nightjar already has now saves a check only where a new check could tell it nothing, and it never excuses a test the Feature may have broken.

- **When a check is skipped.** Every file is the same as at the build's last green check, and the only commit since is Nightjar's own commit of the work that check ran on. The check must have run the same command in the same environment, with no `setup` since. `quickCheck` is skipped with it.
- **Files, not the commit.** A check runs on work that is not committed yet, so its result never belongs to the commit that holds the work. Any other new commit means a new check, as a repo's check may read commit messages.
- **What counts as green.** A check that passed on its Flake re-run does. One that passed on Base failures does not, as it was red. A red result is never reused this way.
- **What a Base failure excuses.** Only a test outside the files the Feature changed, whether the Base run is new or on record. A test inside them goes to the fix rounds, and the Session is told it was already red on the base. When the rounds cannot fix it, the Feature is handed back as on any red check, and the draft says the test was red on the base too. A fix round that leaves only tests outside those files red is judged the same way, so the base is run then when it has no answer on record.
- **How long a result is kept.** A green check is kept for its build, and a Base run until the run ends.
- **It is said.** The Logbook and the terminal say when a check was skipped, and why.

This amends ADR 0029, where a check red only on Base failures passed whatever files the Feature had changed. The rest of it stands.

## Considered Options

- **Skip on the same commit only.** Rejected: the commit is made after the check, so this would almost never skip one.
- **Keep Base runs across restarts.** Rejected: from 7 to 25 December 2026, builds of this repo ran the check on 34 base commits, and a restart made only 3 of them run again. The machine may have changed in between, and an old red result could then excuse a real failure.
- **Wait for another build's Base run before a Flake re-run.** Rejected: in the same weeks it would have saved a check for two builds and only delayed four.
- **Let a known Base failure excuse every test.** Rejected: the same failure passed or got fix rounds depending on which build came first.

## Consequences

- The message of Nightjar's own commit of the checked work may go unread by the check until the Code host's checks run.
- A Feature that changes a file with a test already red on the base may spend fix rounds on it, and may be handed back for it.
