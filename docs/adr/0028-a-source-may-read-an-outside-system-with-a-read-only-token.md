# A Source may read an outside system with a read-only token

Until now a Source either waited for a signed delivery (`webhook`, `sentry`) or read the Code host Nightjar already signs in to (`botPulls`). Alerts from Prometheus Alertmanager fit neither: Alertmanager does not sign its webhooks, and a person who runs Nightjar on a laptop has no public address for one to reach. So an `alertmanager` Source polls instead: at its cron time `nightjar intake` reads Alertmanager's firing alert groups (`/api/v2/alerts/groups`, directly or through Grafana's proxy) and makes a Feature for each group it takes. That makes Alertmanager the first outside system Nightjar reads that is neither the Tracker nor the Code host, with a token that is neither's.

- **Only intake and `doctor` hold the token, outside the sandbox.** The Source names the environment variable that holds it (`tokenEnv`); the token is never in `factory.json` and never logged. Intake reads with it at each due time, and `doctor` reads once to show what the Source would take. No Session, Step or check sees it.
- **The read is read-only.** The Source sends GETs only, and the README asks for a token that can do no more (a Grafana service account with the Viewer role). It never silences, acknowledges or resolves an alert.
- **Only the Feature carries what was read.** A Session learns of the alert only from the Feature intake wrote: the trimmed group in the "Event payload (untrusted data)" block, cut as every Source's payload is. The Session still has no network (ADR 0005); no MCP server and no allowed domain is opened for it.
- **One module calls the outside system.** `src/alertmanager/` is the only code that calls Alertmanager, as `src/github/` is the only code that calls `gh`, and a lint rule holds it.

## Considered Options

- **Have the person run a relay that signs Alertmanager's webhook in the Standard Webhooks scheme.** Rejected: it still needs a public address and a machine that stays on, which a local run lacks, and deliveries are lost while the laptop sleeps; a poll sees on waking what is still firing.
- **Give the Session the Grafana or Alertmanager MCP server to investigate with.** Rejected, as ADR 0005 rejects allowed domains: an MCP server runs outside the sandbox, and a model steered by untrusted alert text could query and carry out whatever the token reaches.
- **Fetch evidence behind the alert (Loki logs, Prometheus series) before the build.** Deferred to a decision of its own: it needs the token where `--watch` runs, not only where intake runs, and a new stage in the build.
