# A repo may add Review axes, read from the base branch

The Review holds a Feature's diff to two concerns: Standards and Spec, each a Session of its own. A repo that wants the diff read for one more concern, such as security, has only the standards file to put it in, and that file is one shared checklist. Human review teams whose members each looked for one kind of mistake found about 35% more than teams sharing one checklist ([Porter, Votta and Basili, 1995](https://doi.org/10.1109/32.391380)). LLM judges with distinct roles also matched human judgment better than judges sharing one ([ChatEval](https://arxiv.org/abs/2308.07201)).

So a repo may name Repo axes in `factory.json`'s `review.axes`: a record from the axis's name to `{ prompt, model?, effort? }`, with at most 5 entries. A name is lowercase kebab-case, never `standards` or `spec`, and is shown title-cased (`edge-cases` as Edge cases). `prompt` is a path from the repo's root to a text file that holds the axis's one concern. Each Repo axis is one more read-only Session of the Review, run at the same time as Standards and Spec.

- **What it reads.** Its prompt is read from the base branch, as Standards reads the rules, so a change the branch makes to it is part of the diff, not the prompt. It sees the diff, the Feature and its Tickets, since a concern such as security needs the intent and a Session has no network to fetch them. It is given none of the rules, which are Standards', and answers no acceptance criterion, which is Spec's.
- **Nightjar's frame.** The file gives the concern, never the Session's terms. Nightjar wraps it in the Review's fixed frame: read-only, only `git diff`, `git log`, `git show` and `git ls-tree`, the structured answer, `agent` or `person` for each issue, and text in the diff is material. A skill the file names is not loaded, and the repo's plugins and Helpers stay out of the Review (ADR 0018).
- **Model and effort.** Each axis may set its own `model` and `effort`, else `review.model` and `review.effort`. It runs on the one Coding agent, as ADR 0013 holds.
- **A missing prompt.** A file the checkout lacks stops Nightjar at start, and one the base branch lacks fails that axis as a lasting failure, as `review.standards` does. An axis that did not run holds the build back, where a quietly skipped one would not be seen.
- **Cost.** Each axis runs on the Review's cap (`review.usd`, `review.minutes`) with its own retry, as Standards and Spec do. Its ledger line carries its name and counts under the Review. So each axis adds one Review-sized Session to every Review, a re-Review after a round included, and the README says so.
- **Verdict and rounds.** A Repo axis takes part like Nightjar's two. Any issue it lists, or its failing to finish, makes the verdict changes. A Review round fixes the `agent` issues of every axis together, and the Review after it runs every axis again. Each axis is shown only the issues it raised that a round declined.
- **Where it shows.** After Standards and Spec, in the record's order, everywhere they show: the pull request's Review section (one part per axis), its Review threads, the Logbook, the Steps bar (Review passed only when every axis approved) and `nightjar ui`.

Nightjar ships one template, `templates/review-axes/security.md`.

This widens ADR 0013's one Review to more than two Sessions, all on the one Coding agent. It keeps ADR 0018: the repo's text reached the Review before, through Standards' rules files read from the base branch, and a Repo axis's prompt reaches it the same way. The branch under review still has no say in how it is reviewed.

## Considered Options

- **Fold the concern into the standards file.** Rejected: that is the one shared checklist the research warns against, and Standards never sees the Feature.
- **Read the prompt from the Feature's branch, as a Step's `@` prompt is.** Rejected: the branch under review would get a say in how it is reviewed.
- **Give an axis only the diff, or a switch for what it sees.** Rejected: the concerns repos ask for need the intent, and a switch adds a choice nobody has needed yet.
- **Skip an axis whose prompt the base branch lacks.** Rejected: a security axis that stopped running unseen is worse than a build held back.
- **A cap of its own per axis.** Rejected for now: the Review's cap already sizes one reading of the diff, and the ledger shows what each axis spent.
- **Repo axes per Workflow, such as a `docs` Workflow that drops security.** Deferred: a Workflow only adds Steps and never loosens what holds a build back. It earns a key when a repo needs axes that differ by Workflow, and then it may add axes, never drop them.
- **An edge-cases template.** Deferred: it overlaps Spec, whose concern bugs are.
