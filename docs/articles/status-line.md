# Nightjar in your Claude Code status line

See what Nightjar builds now, and the day's spend, in Claude Code's status line. The `nightjar-status` plugin shows them, and toasts when Nightjar builds a Ticket, opens a pull request or needs a person.

## Install it

From inside Claude Code:

```text
/plugin marketplace add nonameolsson/nightjar
/plugin install nightjar-status@nightjar
```

It is a plugin of its own, so installing `nightjar` does not turn it on.

To load it from the installed package instead, without the marketplace:

```bash
claude --plugin-dir "$(npm root -g)/@nonameolsson/nightjar/plugin/nightjar-status"
```

## Where it reads from

It reads `.factory/status.json` ([The `.factory/` folder](factory-folder.md)). So it works in any Claude Code session opened in a checkout Nightjar runs in, and Nightjar works the same without it.

The file's shape is defined once, in `src/status-shape.ts`, which the package ships beside the plugin.
