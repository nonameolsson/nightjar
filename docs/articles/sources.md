# Make Features from Sources

Some work starts outside a person's head: an alert, a red dependency bump, Monday morning. A **Source** makes a [Feature](learn/features-and-tickets.md) from such an event with nobody writing it, from a template. It leaves the [Go](learn/signals-and-the-go.md) to a person, unless you set [a standing Go](#a-standing-go).

An event can be an alert, or a message from a script or from a tool such as Zapier or n8n. Sources live under [`sources`](reference/factory-json.md#sources) in `factory.json`:

```json
"sources": {
	"alerts": {
		"type": "webhook",
		"template": ".nightjar/alerts.md",
		"key": "data.alert.id",
		"secretEnv": "ALERTS_HOOK_SECRET",
		"maxPerDay": 3
	}
}
```

| Field       | What it does |
| ----------- | ------------ |
| `type`      | `webhook` takes a signed webhook of the [Standard Webhooks](https://www.standardwebhooks.com/) scheme; `sentry` takes a Sentry alert (set up below); `schedule` fires from a `cron` time; `botPulls` reads a dependency bot's red pull requests at a `cron` time (set up below); `alertmanager` reads Alertmanager's firing alert groups at a `cron` time (set up below). |
| `cron`      | A schedule's time, required for a `schedule`, a `botPulls` and an `alertmanager` Source and refused on anything else: five fields (minute, hour, day of month, month, day of week; numbers, ranges `1-5`, lists `1,15`, steps `*/15`), or `@daily` (midnight) or `@weekly` (Sunday midnight). It is read in the machine's local time zone. As in cron, a day of the month and a day of the week that are both named make a time on either. A bad one is refused when `factory.json` loads, naming the Source. |
| `template`  | A Feature file, in the shape of [Write a Feature](write-a-feature.md), as a path from the repo's root, or the name of a template Nightjar ships (`sentry`, `weekly-deps`, `bot-pull`, `alertmanager`). Placeholders are plain paths into the payload, as `{{ data.alert.title }}`, plus `{{ date }}` and `{{ source }}`; there is no logic. A template may name a Workflow with a `**Workflow:**` line, which must be one of [`workflows`](reference/factory-json.md#workflows) in `factory.json`, matched exactly or ignoring case, as a build matches it; [`nightjar intake`](reference/cli.md#nightjar-intake) refuses to start, and [`nightjar doctor`](reference/cli.md#nightjar-doctor) fails the Source, naming the Source, the Workflow and the Workflows known, when it is not. |
| `branchPrefixes` | For `botPulls` only, and required there: the branches the bot opens its pull requests from, as `["dependabot/", "renovate/"]`. |
| `url`, `tokenEnv` | For `alertmanager` only, and required there: Alertmanager's base URL, and the environment variable that holds its read-only token. |
| `receiver`, `matchers` | For `alertmanager` only: the receiver pattern and the label matchers an alert group must match. Name one or both. |
| `key`       | A path into the payload that says when two events are the same. While a Feature with the same key is open, no new one is made. Left out, every event is a new one; a `sentry` Source's key is the Sentry issue id, `data.event.issue_id`. An `alertmanager` Source refuses `key`: its key is the alert group. |
| `secretEnv` | The environment variable that holds the webhook secret, as the sender gives it (`whsec_` and base64); for a `sentry` Source, the integration's client secret. The secret is never in `factory.json`. |
| `maxPerDay` | The most Features the Source makes in a day; 3 when left out. |
| `go`, `owner` | `"go": true` gives each Feature the Go, assigned to `owner`, who must be trusted (see [A standing Go](#a-standing-go)). Left out, the Go stays with a person. |

The payload is untrusted. Each value a placeholder takes is cut to one line of at most 200 characters, with Markdown and HTML escaped, and the whole payload, cut to 8 KB, is added to the Feature in a block headed "Event payload (untrusted data)". Each Feature carries a `**Source:** <name>` line and a hidden marker, by which Nightjar finds it on the Tracker again. A Source makes its Features with no Signal and no assignee: as with [`nightjar create`](reference/cli.md#nightjar-create), a person gives the Go, unless the Source has `"go": true`.

## Run the Sources: `nightjar intake`

Run the Sources with [`nightjar intake`](reference/cli.md#nightjar-intake), from anywhere inside the repo, on a machine signed in to the Tracker:

```bash
ALERTS_HOOK_SECRET=whsec_... nightjar intake            # http://127.0.0.1:4546
nightjar intake --port 8080 --host 0.0.0.0              # for a reverse proxy on another machine
```

Each webhook Source is served at `POST /sources/<name>`. Intake makes Features and never builds: [`--watch`](reference/cli.md#nightjar-build) builds them as always, beside it or on another machine. It refuses to start when the Tracker cannot make Features (`createFeature`) or find a Source's Features (`featuresFrom`), when a Source's secret or token is not set, or when a `go: true` Source's owner is not trusted or the Tracker cannot assign (`assign`); [`nightjar doctor`](reference/cli.md#nightjar-doctor) checks each Source too.

Intake answers a delivery only after the Tracker has:

| Answer | When |
| ------ | ---- |
| 201    | the Feature was made |
| 200    | a Feature with the same key is open, or the Source has made `maxPerDay` Features today; nothing is made. On the open Feature, intake writes "happened again" (how many times, since when) into the history of its Status note, and posts no comment; on a Tracker without a Status note it comments at most once a day. |
| 401    | the signature is wrong, or its timestamp is more than 5 minutes off |
| 413    | the body is over 256 KB |
| 429    | the Source has had 20 bad signatures in the last minute |
| 503    | the Tracker failed; the sender retries, and the key keeps a retry from making a second Feature |

The open Features and the day's count are read from the Tracker, so two intakes on two machines share them. Each delivery is logged to `.factory/intake.log` with the Source, the delivery id, the answer and the Feature, never with the payload.

## A standing Go

A Source with `"go": true` and an `owner` gives each Feature it makes the Go. Intake assigns the Feature to the owner, then adds the Go, and the owner's [`--watch`](reference/cli.md#nightjar-build) builds it.

```json
"sources": {
	"weekly-deps": {
		"type": "schedule",
		"cron": "0 6 * * 1",
		"template": "weekly-deps",
		"go": true,
		"owner": "ann"
	}
}
```

This is the one place Nightjar gives a Feature a Go no person gave. Elsewhere it only passes on a person's Go: a [Retry](learn/spending-and-waiting.md#a-retry-the-build-tries-again-later) puts it back after a passing fault, and a run moves [a Go on a Ticket](the-go.md#a-go-on-a-ticket) to its Feature. Whoever commits such a Source to `factory.json` gives a standing Go, ahead of time, to every Feature it makes ([ADR 0003](../adr/0003-a-source-may-give-a-standing-go.md)). It is bounded by the Source's `maxPerDay`, the [limits](limits.md) of each Ticket, and the owner's own `dailyUsd`.

The owner must be trusted: on `factory.json`'s [`trusted`](reference/factory-json.md#trusted) list, or if there is no list, by the Tracker's own default. That default is write access on GitHub, or the project's Contributors group on Azure DevOps Boards. [`nightjar intake`](reference/cli.md#nightjar-intake) refuses to start, and [`nightjar doctor`](reference/cli.md#nightjar-doctor) fails the Source, while the owner is not trusted, or while the Tracker has no `assign` (a [Tracker module](../custom-adapters.md) written before it). If assigning a Feature fails, intake still answers 201 and leaves the Feature with no Signal, for a person to give the Go.

## Sentry

A `sentry` Source takes the alerts of Sentry's issue alert rules. Set it up once:

1. In Sentry, open Settings, Developer Settings, and create an **internal integration**. Under Webhooks, put the public HTTPS address of the Source as its webhook URL (`https://<your address>/sources/sentry`, see [Public HTTPS](#public-https) below), and tick **alert rule action**. Give it the permission Read for Issue & Event. Save it, and copy its **Client Secret**.
2. Put the client secret in the variable the Source names as `secretEnv`, where intake runs: `SENTRY_HOOK_SECRET=... nightjar intake`.
3. In the project's **Alerts**, make an issue alert rule (or edit one), and under actions pick **Send a notification via** your integration. The rule decides which errors reach Nightjar: filter by environment, level or frequency there, as Nightjar takes every alert the rule sends.

```json
"sources": {
	"sentry": { "type": "sentry", "template": "sentry", "secretEnv": "SENTRY_HOOK_SECRET" }
}
```

Intake checks `Sentry-Hook-Signature`, the HMAC SHA-256 of the raw body with the client secret, and answers 401 when it is wrong. It takes `event_alert` deliveries only (the `triggered` alert): a delivery of any other `Sentry-Hook-Resource` that Sentry sends to the same URL gets 200 and makes nothing. The key is the Sentry issue id, so while the Feature of an issue is open, a new alert for it makes no second Feature and only says "happened again" in the Feature's Status note (a comment, at most once a day, on a Tracker without one). The shipped `sentry` template fills the Feature from the alert (`data.event.title`, `culprit`, `level`, `web_url` and `data.triggered_rule`) with one Ticket: reproduce the error in a spec, then fix it so the spec passes.

## Shipped templates

Name one in a Source's `template`. `sentry` is the one above. `weekly-deps` goes with a schedule, and has one Ticket: move the code off the APIs that the installed versions of its dependencies mark as deprecated, so the next update has less to change:

```json
"sources": {
	"weekly-deps": { "type": "schedule", "cron": "0 6 * * 1", "template": "weekly-deps" }
}
```

It updates no dependency. A Session has no network, so it can't fetch a new version, and a lockfile edited by hand does not install. `setup` installs from the lockfile on the branch, outside the sandbox, once before a run's first Ticket, never between two Tickets ([`setup`](configure.md#setup-install-what-the-build-needs)). Its Ticket works from the versions already installed: the deprecation warnings the check prints, and the deprecated tags, changelogs and docs of the packages under `node_modules` or the vendor directory. It leaves the manifest and the lockfile as they are. A week with nothing to replace hands the Feature back as a Session that changed no file: close it.

The updates themselves come from a dependency bot (Dependabot, Renovate) on its own schedule, which has the network. A [`botPulls` Source](#red-dependency-bot-pull-requests) has Nightjar fix the bot's pull requests that go red. A larger move, such as a major upgrade, is a Feature for the [`migrate` Workflow](workflows.md#migrate-move-the-code-to-a-new-library-version-or-api).

## Schedules

Intake fires each `schedule` Source at its due time, through the same path as a webhook, from the template with no payload. The Source's name is its key, so a schedule whose last Feature is still open makes nothing, and says nothing on it. `maxPerDay` holds as for a webhook. Times that pass while intake is down are not made up, and a machine that sleeps through several makes one Feature when it wakes, not one for each. Only [`nightjar intake`](reference/cli.md#nightjar-intake) fires schedules, never [`--watch`](reference/cli.md#nightjar-build). A schedule needs no secret, so intake with schedules only starts and serves nothing. [`nightjar doctor`](reference/cli.md#nightjar-doctor) prints each schedule's next due time, and intake prints it as it starts.

## Red dependency-bot pull requests

A dependency bot (Dependabot, Renovate) finds new versions and opens a pull request for each; when its check goes red, a `botPulls` Source has Nightjar fix the code on top of it. The bot keeps the network; Nightjar only repairs what the bump broke.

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

At each due time intake asks the Code host for the open pull requests of the repo's own branches under the prefixes. It makes one Feature, with one Ticket, for each whose Pull checks finished red and that has no open Feature of its own: the pull request's id is the key. A pull request under no prefix, from a fork, still running or green makes nothing, and so does one whose failed checks never started (no job, no step and no log, as when the runners were down). Polling again while its Feature is open makes nothing and says nothing. `maxPerDay`, `go` and `owner` hold as for any Source.

A red pull request whose branch is behind `main` makes nothing either. Its red may be a fault `main` has fixed since the bot branched, and a Feature cut from the bot's branch would fix it again, or stop to ask. Intake writes `behind base` for it to `.factory/intake.log`, once for each head commit, and makes its Feature at the first read after the branch is brought up to date and is still red. Dependabot rebases a pull request by itself only when it conflicts, so one that is only behind waits until someone comments `@dependabot rebase` on it, or a workflow does, as the `rebase-dependabot` workflow in Nightjar's own repo does. Renovate rebases a pull request that is behind when its `rebaseWhen` setting asks it to.

The Feature carries a `**Base:**` line naming the bot's branch, and a hidden mark naming its pull request. The build cuts the Feature's branch from the bot's branch, not from `main`, so `setup` (as `npm ci`) installs the new versions before the Coding agent fixes the code offline. Nightjar opens its own draft pull request against `main`, holding the bot's commits and the fix, and never pushes to the bot's branch, so the bot's own rebases go on. When the draft opens, Nightjar comments on the bot's pull request with a link to it. A person merges Nightjar's draft and closes the bot's; Nightjar closes nothing. Its draft holds a commit with no `Factory-` trailer, the bot's, so it is never published by Nightjar.

The shipped `bot-pull` template fills the Feature from the bot's title, its branch and its link, and the payload holds those and the failed checks with the end of their logs. The bot's description and release notes stay out: they are outside text. Its one Ticket says to make the check pass on the new versions, never to move a dependency back or pin it, and to say so in the pull request when the bump cannot pass with a small change. A bump that needs more, such as a major upgrade, is a Feature for the [`migrate` Workflow](workflows.md#migrate-move-the-code-to-a-new-library-version-or-api), with its `**Base:**` line naming the bot's branch. A `botPulls` Source needs no secret. Intake refuses to start it on a Code host without `botPulls` (both built-in ones have it; see [Custom Adapter modules](../custom-adapters.md)), and [`nightjar doctor`](reference/cli.md#nightjar-doctor) lists its prefixes and its next read. A read of the pull requests that fails is written to `.factory/intake.log` as `read failed`, with why, and intake reads again at the next due time.

## Alertmanager alerts

An `alertmanager` Source turns the alerts your Prometheus Alertmanager fires into Features. Intake asks Alertmanager at each `cron` time, so it needs no public address, and an alert that fired while your laptop slept still makes its Feature at the next read.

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

Set it up once through Grafana:

1. Find the uid of Grafana's Alertmanager data source: open it under Connections, Data sources; the uid ends its address. The Source's `url` is `<your Grafana>/api/alertmanager/<uid>`. Without Grafana, `url` is Alertmanager's own address, such as `http://alertmanager:9093`.
2. In Grafana, under Administration, Service accounts, add a service account with the **Viewer** role, and add a token to it. Viewer reads alerts and nothing more.
3. Put the token in the variable `tokenEnv` names, where intake runs: `GRAFANA_TOKEN=... nightjar intake`. It is sent as a bearer token, and never written to `factory.json`, the log or a Feature.
4. Copy the `exploration` Workflow into [`workflows`](reference/factory-json.md#workflows) in `factory.json`, from the [Workflows page](workflows.md). The shipped `alertmanager` template names it, and intake refuses to start without it.
5. Run [`nightjar doctor`](reference/cli.md#nightjar-doctor), with the token variable set. It reads Alertmanager once and lists the alert groups the Source takes now, each by its labels and its alert count, so you can tune `receiver` and `matchers` before a Feature is made. It also prints the Source's next read, and says whether its template is in shape. It writes nothing, and never prints the token.

```text
  ok    Source cluster: alertmanager at https://grafana.example.com/api/alertmanager/abc123, next read 2026-11-03 12:05, template alertmanager is in shape
        1 group match now:
          alertname=KubePodCrashLooping, namespace=shop (3 alerts)
```

When no group fires that the Source takes, `doctor` says `none match now`. It fails the Source, with the reason, when the token variable is not set or holds a space or line break inside the token, when Alertmanager refuses the token (401 or 403: check the token and that its Grafana service account has the Viewer role), when Alertmanager cannot be reached, or when its answer is not a list of alert groups.

### What intake makes

Intake makes one Feature for each alert group that is firing, and neither silenced nor inhibited. Alertmanager's routing makes the groups, so a crash-looping Deployment with five pods is one Feature. A group's key is its receiver and its group labels. While its Feature is open, the group makes no second Feature, and nothing is written on it while it keeps firing. `maxPerDay`, `go` and `owner` hold as for any Source.

### When an alert resolves and returns

When a read finds a group no longer firing, intake writes "Resolved at" and the time into the history of its open Feature's Status note, under Earlier runs. It writes it once: later reads with the group still gone write nothing more. If the group fires again while the Feature is open, intake writes "Happened again" there, with how many times it came back and since when. Each line is kept to one: the next resolve or return writes it over and moves it last, so the last line says where the alert stands now.

Neither line changes a Signal or closes the Feature, whether it waits, has the Go or is building: whether to build, keep or close it stays your call. Only a read that worked can say a group is gone, so a failed read writes no resolved line. On a Tracker without a Status note, intake comments instead, at most once a day each. The Feature's Logbook, and [`nightjar logbook`](reference/cli.md#nightjar-logbook), record each resolve and each return.

The Feature carries the group's receiver and labels, and up to 10 of its alerts: their labels, annotations, start time, rule link and fingerprint. It counts the alerts left out. The shipped `alertmanager` template titles it with the alert name and namespace (`{{ labels.alertname }}`, `{{ labels.namespace }}`). Its one Ticket asks for findings, not a fix: the likely causes, what to check outside the repo, and whether a code change here would help. For a repo whose alerts are code bugs, point `template` at your own template that asks for a fix.

A read that fails is printed and written to `.factory/intake.log` as `read failed`, with why: Alertmanager unreachable, the token refused, or an answer that is not a list of groups. It touches no Feature, and intake reads again at the next due time. Intake refuses to start while the `tokenEnv` variable is not set, and [`nightjar doctor`](reference/cli.md#nightjar-doctor) fails the Source. Both print its next read. `doctor` also lists the groups the Source takes now (step 5 above).

### Choose the alerts a repo takes

Name a `receiver`, `matchers`, or both: `factory.json` refuses a Source with neither, so it never takes every alert in the cluster. `receiver` takes what Alertmanager already routes to that receiver, so you reuse your team's routing. `matchers` are Alertmanager label matchers, such as `namespace!~"preview-.*"`.

With Nightjar in several repos, each repo's matchers decide which alerts it takes. Two repos that take the same group each make a Feature for it.

Start without `"go": true`. Read a few findings first, then give the Source a standing Go once they prove useful.

**On a public Tracker, alert labels and links name your infrastructure**: namespaces, pods, hosts and internal addresses. Keep an `alertmanager` Source to a private Tracker, or match only alerts whose labels you are willing to publish.

## Public HTTPS

Intake listens on 127.0.0.1 and speaks plain HTTP. A sender on the internet needs a public HTTPS address: put a tunnel (such as Cloudflare Tunnel or ngrok) or a reverse proxy (such as Caddy or nginx) in front of it, pointed at `http://127.0.0.1:4546`. Use [`--host`](reference/cli.md#nightjar-intake) only when the proxy runs on another machine, and never expose the port without TLS in front of it.

**Deliveries while intake is down are lost**, unless the sender retries them. Run intake on a machine that stays on, under a service manager such as systemd or launchd, and pick a sender that retries a failed delivery.

Next: [The Ticket contract](../ticket-contract.md)
