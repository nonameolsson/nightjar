# Your first Feature from Claude Code

Set up Nightjar and build one small Feature in a Claude Code conversation. Claude runs the commands and you make the decisions. The build runs on your Claude plan.

## Before you start

- Your machine has [what Nightjar needs](install.md#what-you-need).
- You are in a git checkout whose `origin` is on GitHub or Azure DevOps.
- You have a command that checks your repo, such as `npm test`, and it passes on a clean checkout.

## Steps

1. Install the plugin. In Claude Code, run:

   ```text
   /plugin marketplace add nonameolsson/nightjar
   /plugin install nightjar@nightjar
   ```

2. Start a new Claude Code session in your repo. The plugin loads when a session starts.

3. Start the setup:

   ```text
   /nightjar:setup
   ```

   Claude installs Nightjar if you agree, checks your machine, and shows the setup it found.

4. **Confirm the setup**, or say what to change. Claude then writes `factory.json` and runs your check once.

5. **Agree on a small first Feature.** Claude suggests one, shows it with its Ticket, and makes both on your Tracker when you say yes.

6. **Give the Go yourself.** Open the link Claude gives you, assign the Feature to yourself and add [`factory-go`](reference/signals.md#factory-go). It is a label on GitHub and a tag on Azure DevOps. Then tell Claude it is done: Claude never gives the Go for you.

7. **Let it build.** Claude runs [`nightjar --once`](reference/cli.md#nightjar-build) and gives you the link to the draft pull request. If Claude Code's own sandbox stops the command, run it in a terminal in the repo:

   ```bash
   nightjar --once
   ```

8. **Commit** `factory.json`, `.gitignore` and the agent file that `init` changed.

## Share the plugin with your team

Install it for the repo, so it is recorded in the repo's `.claude/settings.json`. Run this in a terminal, in the repo:

```bash
claude plugin install nightjar@nightjar --scope project
```

`--scope` takes `user`, `project` or `local`; `user` is the default.

Your teammates need the marketplace too. Add it to the same file, and Claude Code offers it when they trust the folder:

```json not factory.json: Claude Code's .claude/settings.json
{
  "extraKnownMarketplaces": {
    "nightjar": {
      "source": { "source": "github", "repo": "nonameolsson/nightjar" }
    }
  }
}
```

## Which Nightjar the plugin runs

The plugin works with a global install and with a dev dependency.

- **The skills** run the `nightjar` on your `PATH`, else the one in the repo's `node_modules`.
- **The MCP server** runs the one in the repo's `node_modules`, else the global one. It starts as `npx --no-install nightjar mcp`, which never downloads anything.

## Next

- Write real work with `/nightjar:feature`: [The Nightjar skills](write-a-feature.md#the-nightjar-skills).
- Go through what waits on you with `/nightjar:today`: [The Nightjar skills](write-a-feature.md#the-nightjar-skills).
- Ask what Nightjar is building: [Talk to Nightjar from Claude Code](mcp.md).
- See the builds in your status line: [Nightjar in your Claude Code status line](status-line.md).
