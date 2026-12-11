# Every Session runs in its Coding agent's sandbox, held to Nightjar's guarantees

ADR 0005 put every Session in Claude Code's OS sandbox, because Claude Code was the only Coding agent. Once Nightjar can run a Session on another Coding agent (ADR 0047), naming one agent's sandbox would either shut every other agent out or leave their Sessions unguarded. What ADR 0005 promises is the guarantees, not whose sandbox keeps them.

So every Session runs in the OS sandbox of the Coding agent it runs on, which Nightjar configures for that Session to the guarantees of ADR 0005:

- **No network**, and localhost alone for a Step of a `localNetwork` Workflow.
- **Writes only to the worktree and the temp folder.**
- **Credential paths cannot be read**: the one shared list in `src/settings.ts`, plus each Coding agent's own login folders (`~/.claude*`, `~/.codex*`), which the agent reads outside the sandbox.
- **No hooks**, and none of the person's own settings, MCP servers or rules: the Session runs on what Nightjar hands it.
- **It fails closed.** A machine where the agent's sandbox cannot start gets no build, and no flag opts out.

Every Session is configured by Nightjar and never by the person's or the repo's own agent config, so a Workflow still cannot loosen any of it. Each Coding agent adapter compiles one agent-neutral policy (what the Session may run, what stays denied, where it may write, the network) into its agent's own form: Claude Code's settings JSON as today; for Codex, a config written to a `CODEX_HOME` of the Session's own, with its deny-read paths, the network off (or its proxy allowing localhost alone), and execpolicy rules that forbid the git and network commands ADR 0005's deny rules name.

A Coding agent whose sandbox cannot be held to every one of these gets no adapter. Codex qualifies. Agents with no OS sandbox of their own (opencode, Kilo, Kiro today) wait until Nightjar can sandbox an agent's whole process itself, which is a decision of its own.

This amends ADR 0005's "runs in Claude Code's OS sandbox"; the rest of 0005, its guarantees and its rejected options, stands.

## Considered Options

- **Keep Claude Code's sandbox as the only one.** Rejected: it would keep Nightjar on one Coding agent, which ADR 0047 decides against.
- **Let a Coding agent with no sandbox run unsandboxed, behind a flag.** Rejected for the reason ADR 0005 rejects failing open: the guarantee would become a hope, on the machines least able to say so.
- **Containers for every agent.** Still out of scope, as in ADR 0005: Nightjar names no sandbox provider.
- **Trust the agent's own permission prompts in a non-interactive mode.** Rejected: they match command names, not what a command does, which is why ADR 0005 made the sandbox part of the deny rules.

## Consequences

- `doctor` checks the sandbox of each Coding agent `factory.json` names, as it checks Claude Code's today.
- A Coding agent that later gains a sandbox is admitted by checking it against this list, never by loosening the list.
