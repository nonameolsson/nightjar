# Investigate Alertmanager alerts

Get a Feature for each group of alerts your Prometheus Alertmanager fires. Its Ticket looks for the cause and writes down what it found. It changes no code.

> [!WARNING]
> **Use a private Tracker.** Alert labels and links name your namespaces, pods, hosts and internal addresses. On a public Tracker, match only alerts whose labels you are willing to publish.

## Set it up

1. Find Alertmanager's address, for the `url` key:

   - **With Grafana**: open its data source under Connections, Data sources. The uid ends the page's address, and the `url` is `<your Grafana>/api/alertmanager/<uid>`.
   - **Without Grafana**: use Alertmanager's own, such as `http://alertmanager:9093`.
2. In Grafana, under Administration, Service accounts, add an account with the **Viewer** role and a token.
3. Add the [Source](sources.md) to `factory.json`:

   ```json
   "sources": {
   	"cluster": {
   		"type": "alertmanager",
   		"url": "https://grafana.example.com/api/alertmanager/abc123",
   		"tokenEnv": "GRAFANA_TOKEN",
   		"cron": "*/5 * * * *",
   		"receiver": "critical",
   		"matchers": ["namespace=\"shop\"", "namespace!~\"preview-.*\""],
   		"template": "alertmanager"
   	}
   }
   ```

4. Copy the [`exploration` Workflow](shipped-workflows.md#exploration-answer-a-question-change-no-code) into [`workflows`](reference/factory-json.md#workflows). The template needs it.
5. Set the token, and see which alerts the Source would take now:

   ```bash
   GRAFANA_TOKEN=... nightjar doctor
   ```

   ```text
     ok    Source cluster: alertmanager at https://grafana.example.com/api/alertmanager/abc123, next read 2026-11-03 12:05, template alertmanager is in shape
           1 group match now:
             alertname=KubePodCrashLooping, namespace=shop (3 alerts)
   ```

6. When the list is right, start [`nightjar intake`](reference/cli.md#nightjar-intake) with the same token. It reads Alertmanager itself, so it needs no public address.

## Choose the alerts a repo takes

Name a `receiver`, `matchers`, or both. `factory.json` refuses a Source with neither.

- `receiver` takes what Alertmanager already routes there, so you reuse your team's routing.
- `matchers` are Alertmanager's label matchers, such as `namespace!~"preview-.*"`.

Two repos that match the same alerts each make a Feature.

## What intake makes

Alertmanager's routing makes the groups, so a crash-looping Deployment with five pods is one Feature. A silenced or inhibited group makes none.

The Feature holds the group's labels and up to 10 of its alerts. If your alerts are mostly code bugs, write [a template of your own](sources.md#write-a-template) that asks for a fix.

### When an alert resolves and returns

While the Feature is open, its Status note says where the alert stands: "Resolved at" and the time, or "Happened again" and how often. Neither closes the Feature nor stops a build. That is your call.

## When it cannot read Alertmanager

[`nightjar doctor`](reference/cli.md#nightjar-doctor) says why:

- **The token variable is not set**, or has a space or a line break in it.
- **401 or 403**: check the token, and that its service account has the Viewer role.
- **It cannot be reached**, or the answer is not a list of alert groups: check the `url`.

While intake runs, it writes `read failed` to `.factory/intake.log` and tries again at the next due time.

Next: [Run unattended](unattended.md)
