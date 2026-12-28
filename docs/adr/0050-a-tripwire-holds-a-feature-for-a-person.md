# A Tripwire holds a Feature for a person; a Ticket naming the file lifts it

A Session can weaken what judges it: edit the `check` script or a linter's config, add a `.skip(` or an `eslint-disable`, change a workflow, `factory.json` or a rules file the Standards axis reads. #463 decided to flag such changes in the draft and refuse nothing, so the Review could still approve the Feature and Nightjar could still Publish it, while nobody had read the flag. Software factories that let a model judge a change keep a check in plain code beside it that no model's answer can lift ([machinist's tripwire](https://github.com/owainlewis/machinist/blob/main/docs/merge-policies.md)).

So a **Tripwire** is a change that no Ticket asked for to a guarded file or pattern, found by Nightjar's code and never by a Session. The guarded list is the check files (the list `src/touched-tests.ts` already holds), `.github/workflows/`, `factory.json`, the rules files the Standards axis reads, and an added line that skips a test or quiets a check (`.skip(`, `.only(`, `xit(`, `@pytest.mark.skip`, `t.Skip`, `eslint-disable`, `@ts-expect-error` and their like). A repo may add globs in `factory.json` and never remove Nightjar's own.

- **What it does.** It refuses nothing: the Review still runs and the draft still opens, so the person reads the Review and the Tripwires together. The Feature gets needs a person with the Cause *tripwire*, and Publish is withheld while one holds.
- **When.** Over the branch's whole diff with its base, before every push Nightjar makes: a build, a Feedback round, a Review round, a Pull-check fix, a Conflict fix. It runs whether the Review or Publish is on or off.
- **What is no change.** A file that stands as the base has it now, though the branch was cut before the base wrote it. Merging the branch leaves the base's file as it is, so there is nothing for a person to judge.
- **What lifts it.** A Ticket or the Feature naming the file, before the build. After a hand-back, a file whose content is the same as when the person was shown it does not fire again on their next Go; the Logbook records each Tripwire shown. A Feedback round that starts with no Go lifts none (ADR 0066).
- **Tests.** An edit or delete of an existing test stays a flag, as #463 had it: a Ticket can rightly change a test, and the Proof run and the Spec axis judge what the tests show.

A secret is a separate case. A push cannot be taken back, so it is refused before it lands, and Nightjar leaves that to the Code host's own push protection rather than a scan of its own. Nightjar recognises the refusal, keeps the work on a side branch, and hands the Feature back with the Cause *secret found* and the file and line the Code host names; `nightjar doctor` warns when the repo has push protection off.

This supersedes #463's "flag, never refuse" for the guarded list, decided in the grilling of #1079.

## Considered Options

- **Keep the flag (#463).** Rejected: a flag nobody reads holds nothing back, and Publish asked a person to read a branch that had changed its own check.
- **Refuse the build, as a red check does.** Rejected: the change may be right, and the person decides that faster with the draft and the Review in front of them.
- **Let the Review judge it.** Rejected: a model's answer is what the Tripwire stands beside; text in the diff could talk it out of the call.
- **A secret scan of Nightjar's own.** Rejected: GitHub's and Azure's push protection already refuse a known secret before it lands, and a list in Nightjar would need an allow list for every repo whose specs hold fake tokens, Nightjar's own among them.
