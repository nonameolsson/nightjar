# A run lets go of a Feature last, and owes what it could not write

A run took #562 for a Feedback round, then removed its working Signal nine minutes later and wrote nothing else: no Go back, no needs info, no comment, no commit, and a Status note still saying Building. The likeliest path was a stop whose Status note write never landed: the stop takes working off first and writes the note after, a second Ctrl-C exits during that write, and a failed write is swallowed. A hand-back after a fault takes working off first too, and silences every write after it. Removing a label notifies nobody, so the person who walked away saw a Feature that looked calm and had been dropped. Three calls follow.

- **Every path that ends a run on a Feature removes `working` last.** The end of a build, a stop, a Pause and a hand-back write the Status note and the Signal first. A run that dies partway leaves `working` on, which shows and can be repaired, never a Feature with no Signal.
- **A write that fails is owed, not swallowed.** The Logbook records it as owed, and the same run makes it on its next tick.
- **A run takes in its machine's Stranded Features before it takes work** (GLOSSARY.md, Stranded): a Feature whose last local run started and never ended, held by no live process, that the Tracker still shows working, Building or Paused, or with no Signal. It gets needs info, a Status note headline saying the run that took it ended without an outcome, and a comment naming the last reason the Logbook recorded and that nothing was pushed.

## Considered Options

- **Catch every way a run can die.** Rejected: a second Ctrl-C, a kill or a power cut cannot be caught, and the person asked for a second Ctrl-C to stop at once.
- **Ignore or delay the second Ctrl-C until the writes land.** Rejected: a stop must stop; the repair makes an early exit safe.
- **Repair any Feature that shows working with no run, from any machine.** Rejected: a machine cannot tell whether another machine's run is still going, so it would hand back a Feature someone else is building.
- **Needs a person for a Stranded Feature.** Rejected: nothing in it is a person's to settle; the Go alone sends it on.
- **A Standing of its own for "ended without an outcome".** Rejected for now: needs info and Waiting on you already say whose move it is, and the comment says why.
- **Let `nightjar ui` repair what it shows.** Rejected: the page writes nothing to the Tracker; only a run does.

## Consequences

- A new path that ends a run on a Feature must follow the order; nothing in the code shows it, which is why this is an ADR.
- A repaired Feature notifies the person through the comment, since a Signal change does not.
- `nightjar ui` shows a Stranded Feature in Waiting on you with "Stranded: the next run repairs it, or give the Go again.", so a stopped build no longer drops off the Board.
- The Logbook gains an owed entry, and the repair reads the last local entries of a Feature to name why its run ended.
