# One fold reads how a Build ended, from what the writers record

Each surface worked out a Build's end on its own from the same Logbook entries and ledger lines, and they disagreed (#630). The Fleet called a stopped Conflict fix Stopped and Standing ignored it. The Logbook page called every thrown-away Ticket an end. The week counted drafts, faults and hand-backs with no notion of a Build. Several of them found a person's Stop by matching the words "stopped by a person" in a Session's outcome, and found a Pull-check fix or Conflict fix by matching a fault's sentence. So one pure fold, in `src/builds.ts`, now turns a Feature's Logbook entries, its ledger lines and whether a process holds it into its Builds, each with its kind, start, end state and reason. The Fleet, Standing, the Logbook page, the week, the Measures, Stranded and owed writes all read that one answer. The fold reads structure, and the writers record it:

- **Every stop writes a `stopped` entry**, from Ctrl-C at the terminal as from the Fleet's Stop. A Build that ends because a person merged its pull request or closed its Feature writes one too, with `by` saying which (#1356).
- **A ledger line says how its Session ended** in a field of its own, not only in its outcome's words.
- **A fault keeps where it happened** (its kind of work and its round) beside the sentence that says so.

Matching the old words stays in the fold for Logbooks and ledgers written before this, behind one spec of old lines, for as long as such files exist. Nothing in the reader's code shows a writer what to record, which is why this is an ADR: a new way to end a Build must write its end as structure, or the fold reads it wrong.

The end rule itself is GLOSSARY.md's, under **Build**. It adds one end, Paused, so `/run`'s Build states (ADR 0015, format 2) gain `paused`. Because the files only gain fields, `format` does not rise. While the package is 0.x this is a minor release that names the change in its notes.

## Considered Options

- **Keep prose matching, fixed in one place.** Rejected: an outcome is free text from about nine writers, and a reworded one would quietly turn a Stop into a Failed Build.
- **Write a Build id on every entry.** Rejected: a Feature is never in two Slots, so its Builds never overlap and order tells them apart. An id would touch every writer for nothing.
- **Fold inside `logbook-reader.ts`, which reads the files.** Rejected: a pure fold is tested as entries in, Builds out, with no tmp dir. Reading each file once is #631's work on `readFactory`.
- **Report a Pause as Stopped with a reason, as before.** Rejected: GLOSSARY says a Pause is neither a failure nor a hand-back and is not to be called stopped. The Fleet would tell the person they stopped what the run's limit paused.

## Consequences

- A Build with no end that no live process holds reads as Failed, "the run that took it ended without an outcome", until the Stranded repair (ADR 0024) writes its entry and the Build turns Handed back.
- The fold counts the Logbook lines that fail the schema rather than dropping them unsaid, and the page shows the count. `/run` does not carry it.
- `status.json`'s `recent` adds only a fault that no Logbook recorded, so an outcome no longer counts twice.
