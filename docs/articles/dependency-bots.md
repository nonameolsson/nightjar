# Fix red dependency bumps

Dependabot or Renovate opens a pull request for a new version, and its check goes red. A `botPulls` Source has Nightjar fix the code on top of the bump, and open a draft of its own.

## Set it up

1. Add the [Source](sources.md) to `factory.json`, with the branches your bot uses:

   ```json
   "sources": {
   	"deps": {
   		"type": "botPulls",
   		"branchPrefixes": ["dependabot/", "renovate/"],
   		"cron": "*/30 * * * *",
   		"template": "bot-pull"
   	}
   }
   ```

2. Run [`nightjar doctor`](reference/cli.md#nightjar-doctor). It lists the prefixes and the time of the next read.
3. Start [`nightjar intake`](reference/cli.md#nightjar-intake). It needs no secret and no public address.

## What happens to a red pull request

1. Intake makes one Feature for it, with one Ticket: make the check pass on the new versions.
2. You give it the Go, or the Source has [a standing Go](sources.md#a-standing-go).
3. Nightjar builds from the bot's branch, so [`setup`](configure.md#setup-install-what-the-build-needs) installs the new versions.
4. It opens its own draft against `main`, with the bot's commits and the fix, and links to it from the bot's pull request.
5. You merge Nightjar's draft and close the bot's.

Nightjar never pushes to the bot's branch, and never [takes this draft out of draft](learn/talk-back.md#publish-out-of-draft) by itself.

The Ticket may not move a dependency back or pin it. When a small change is not enough, the draft says so. Write a Feature on the [`migrate` Workflow](workflows.md#migrate-move-the-code-to-a-new-library-version-or-api) for a larger upgrade, with a `**Base:**` line naming the bot's branch.

## When no Feature is made

Intake skips a pull request that comes from a fork, or whose checks are still running or never started. It also skips one that is behind `main`, as `main` may have fixed the fault already. `.factory/intake.log` then says `behind base`.

To bring the branch up to date:

- **Dependabot**: comment `@dependabot rebase` on the pull request. By itself, it rebases only on a conflict.
- **Renovate**: set `rebaseWhen` so it rebases a branch that is behind.

If the check is still red after that, the next read makes the Feature. A line `read failed` in the log means intake could not read your pull requests, with why. It tries again at the next due time.

Next: [Make Features from Sources](sources.md)
