# The Coding agent is an adapter

Nightjar runs every Session on Claude Code, so a person who pays for another Coding agent, such as Codex, cannot use Nightjar at all. The build loop never needed Claude Code itself: every Session already goes through one function, and what is Claude's is what that function is handed and reads back (its settings, its schema flag, its budget flag, its Transcript, its usage-limit events, its login folder).

So the Coding agent becomes an adapter, as the Tracker and the Code host are (ADR 0001):

- **A Coding agent adapter per agent, shipped by Nightjar.** It starts one Session from an agent-neutral request, reads what the agent prints, settles it into the outcomes the build loop already knows, resumes a Session, reads the login, and says what it can do (a schema answer, a budget cap, usage windows, Helpers). No repo brings its own yet, and there is no contract suite for one. Claude Code is the first; Codex is the second.
- **The goal is running Nightjar on the agent a person pays for.** Mixing agents inside one build follows from it at little cost.
- **`agent` goes wherever `model` goes in `factory.json`** (the repo's defaults, `review`, `preflight`, a Workflow, a Step), and a model may name its agent as `agent:model` (`codex:gpt-5.5`), which counts only when the prefix is a known agent name, since some model ids hold a colon. The order of precedence is the one model and effort already have, now over agent, model and effort together. A repo with no `agent` runs on Claude Code, for good. The Ticket contract gains no line: `**Model:**` and `**Takes:**` carry an agent through the shorthand.
- **`effort` takes the agent's own words**, and config and `doctor` refuse one the resolved agent does not know.
- **The Review, the judge and the Preflight may run on another agent than the build.** This supersedes ADR 0013's rejection of a reviewer from another vendor inside Nightjar, which turned on the cost of a second Coding agent; running Nightjar on the agent a person pays for pays that cost anyway. It stays a choice, never the default, and ADR 0013's advice of a stronger `review.model` stands.
- **A Ticket's Takes may run on different agents**, and the judge stays blind to the agent as it is to the model (ADR 0027).
- **A Pause is the agent login's.** ADR 0019's Pause per Claude login becomes a Pause per login of each Coding agent, and the whole run still pauses. The Usage reserve and overage hold only where an agent reports its usage windows. Where an agent can read them without a Session (Codex, through `codex app-server`), Nightjar reads them before each Session; ADR 0019 rejected a probe only because on Claude a probe is a Session that spends the reserve.
- **Money an agent does not report is estimated.** Where an agent gives tokens but no dollars, Nightjar prices them from its own price list, counts the estimate against `dailyUsd` (one number per repo across every agent) and each Session's cap, stops a Session at its cap where the agent has no cap of its own, and marks the figure as an estimate wherever it shows.
- **A Session's agent is recorded beside its id**, as a `Factory-Agent` trailer next to `Factory-Session`; a commit with none is Claude Code's, so a branch built before this still resumes. Every place that names a Session's model names its agent with it, except the judge's view of a Take.
- **The Transcript stays what the agent wrote.** Each adapter brings a reader that makes its Passages and Tool calls.
- **The sandbox is the agent's own, held to Nightjar's guarantees** (ADR 0046).

## Considered Options

- **Stay on Claude Code alone.** Rejected: it shuts out every person on another Coding agent, for a seam the code already has.
- **One protocol for every agent (the Agent Client Protocol).** Rejected for now: it carries no schema answer, cost, budget or usage windows, which the build loop leans on. A generic ACP adapter may come later, beside the others.
- **An `**Agent:**` line in the Ticket contract.** Rejected: the shorthand in `**Model:**` and `**Takes:**` says the same with one line fewer.
- **A Nightjar scale of effort mapped onto each agent.** Rejected: it hides what actually runs, and the words most Tickets use (low, medium, high) are shared already.
- **A normalized Nightjar Transcript.** Rejected: the Transcript is what the agent wrote, and a reader per adapter keeps it that way.
- **Pause only the agent whose limit was reached.** Rejected for now: a Feature mixing agents would stop halfway anyway, and a whole-run Pause already says whose limit it is.

## Consequences

- The glossary's Coding agent is one of several, no longer "today only Claude Code", and a Helper is something a Coding agent may lack; an adapter for an agent with no subagents hands Nightjar's Helpers over as skills.
- `plugins` stays Claude Code's; a `skills` key names Agent Skills folders (`.agents/skills` by default) that each adapter hands its agent.
- Each Coding agent's login is the person's, in their own config (`agents.<agent>.profile`), never in `factory.json`.
- `nightjar init` looks for the installed agents and writes `agent` only when it picks one other than Claude Code.
