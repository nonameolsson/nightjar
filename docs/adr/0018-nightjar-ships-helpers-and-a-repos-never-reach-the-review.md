# Nightjar ships Helpers to its Sessions; a repo's never reach the Preflight, the Review or the Retro

A Session's context fills with what it reads, and a red check's output is the worst of it: a fix round gets the output cut from the middle to fit. A Helper takes such work out of the Session's context and hands back only its answer, inside the Session's sandbox and deny rules (ADR 0005), with what it spends counted against the Session's budget. So Nightjar ships its own Helpers, in a plugin of its own (`nightjar-session`) that Sessions load from Nightjar's install, with nothing committed to the repo. That plugin is separate from the person's `nightjar` plugin, whose skills write to the Tracker. The first and only one is the check reader, offered to the Quick round, the fix round and the Pull-check fix when the check's output was cut. A repo adds Helpers of its own the way it adds skills, through `factory.json`'s `plugins`, and a Workflow's Step names them in its prompt. Those reach every Session that loads the repo's plugins, and never the Preflight, the Review or the Retro, whose tools stay as they are, with no way to hand work off.

The Review is what holds a build to its spec and the repo's rules, and it stays Nightjar's one Session on the one Coding agent (ADR 0013). A repo's Helper inside it could weaken that check from the branch under review. The Preflight and the Retro read in the same closed way.

## Considered Options

- **Ship no Helpers, and let each repo bring its own.** Rejected: every repo then writes the same check reader, and a repo that writes none keeps fix rounds that see only part of a red output.
- **Build on a published skill pack.** Rejected: Nightjar's Sessions would change whenever that pack does, and its instructions assume a person at the keyboard.
- **Let a repo's Helpers into the Review.** Rejected, as above: the branch under review would get a say in how it is reviewed.
- **A per-Step key naming the Helpers a Step loads.** Deferred: a Step already names what it wants, and the key earns its place only when a Workflow needs two Steps kept apart.
- **A switch that turns off a shipped Helper.** Deferred: a Helper's name carries its plugin's, so a repo's own sits beside a shipped one rather than over it, and nothing yet needs one kept away.

## Consequences

- The fixed Sessions' instructions stay in Nightjar's prompts, where specs test them; shipped skills are a library a Step names, and the first ships when a Workflow template needs it.
- The check reader runs on the smallest model, reads only, and has no `factory.json` setting; a repo that wants another adds its own Helper.
- A Helper's Tool calls show under the Tool call that started them on the Session page; cost stays one number per Session.
