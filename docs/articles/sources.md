# Make Features from Sources

Some work starts outside a person's head: an alert, a red dependency bump, Monday morning. A **Source** turns such an event into a [Feature](learn/features-and-tickets.md), from a template. You still give the [Go](learn/signals-and-the-go.md), unless you set [a standing Go](#a-standing-go).

| To make Features from | Use |
| --- | --- |
| Sentry alerts | [Fix errors from Sentry](sentry.md) |
| Dependabot's or Renovate's red pull requests | [Fix red dependency bumps](dependency-bots.md) |
| Prometheus alerts | [Investigate Alertmanager alerts](alertmanager.md) |
| A time of the week | [A schedule](#schedules) |
| Your own script, Zapier or n8n | [A webhook](#a-webhook) |

## Set one up

1. Add the Source under [`sources`](reference/factory-json.md#sources) in `factory.json`. This one makes a Feature every Monday at 6:00:

   ```json
   "sources": {
   	"weekly-deps": { "type": "schedule", "cron": "0 6 * * 1", "template": "weekly-deps" }
   }
   ```

2. Run [`nightjar doctor`](reference/cli.md#nightjar-doctor). It checks each Source, and says when a schedule is due next.
3. Start [`nightjar intake`](reference/cli.md#nightjar-intake) on a machine that stays on and is signed in to your Tracker.
4. When a Feature arrives, read it and [give it the Go](the-go.md).

Intake only makes Features. [`nightjar --watch`](reference/cli.md#nightjar-build) builds them, beside it or on another machine.

## Schedules

A `schedule` Source makes a Feature at each time its `cron` names, in the machine's local time. Write five fields, such as `0 6 * * 1`, or `@daily` or `@weekly`.

While its last Feature is still open, a schedule makes no new one. Times that pass while intake is down are not made up.

## A webhook

A `webhook` Source takes messages signed by the [Standard Webhooks](https://www.standardwebhooks.com/) scheme:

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

1. Set the variable `secretEnv` names to the sender's secret, and start intake:

   ```bash
   ALERTS_HOOK_SECRET=whsec_... nightjar intake
   ```

   It listens on `http://127.0.0.1:4546`.

2. Point the sender at `POST /sources/alerts`, the Source's name. A sender on the internet needs [a public HTTPS address](#public-https).

`key` is the path to the value that says two events are the same. While a Feature with that key is open, a new event makes no second one. It adds "happened again" to the Feature's Status note.

Intake answers once the Tracker has:

| Answer | What it means |
| ------ | ---- |
| 201    | The Feature was made. |
| 200    | Nothing was made: a Feature with the same key is open, or the Source reached its `maxPerDay`. |
| 401    | The signature is wrong, or more than 5 minutes old. |
| 413    | The body is over 256 KB. |
| 429    | The Source had 20 bad signatures in the last minute. |
| 503    | The Tracker failed. The sender can safely try again. |

## Write a template

A template is a Feature file, in the shape of [Write a Feature](write-a-feature.md). Give its path from the repo's root. Placeholders take values from the event:

```markdown
# Fix {{ data.alert.title }}

Reported on {{ date }} by {{ source }}.
```

- A placeholder is a plain path into the event. There is no logic.
- A `**Workflow:**` line must name one of `factory.json`'s [`workflows`](reference/factory-json.md#workflows).
- What the event holds is untrusted, so Nightjar escapes each value and cuts it to 200 characters. It adds the whole event, up to 8 KB, in a block marked as untrusted data.

### Shipped templates

Name one of these in place of a path:

| Template | What its Ticket does |
| --- | --- |
| `sentry` | Reproduces the error in a spec, then fixes it. |
| `bot-pull` | Makes the check pass on the new versions. |
| `alertmanager` | Finds the likely causes, and changes no code. |
| `weekly-deps` | Moves the code off APIs its installed dependencies mark as deprecated. |

`weekly-deps` updates no dependency, as a Session has no network. Leave the updates to a [dependency bot](dependency-bots.md). In a week with nothing to replace, the Feature comes back with no change: close it.

## Limit what a Source makes

A Source makes at most 3 Features a day. Change that with `maxPerDay`. The count is read from the Tracker, so two machines running intake share it.

Every field and its default is under [`sources`](reference/factory-json.md#sources) in the Reference.

## A standing Go

With `"go": true` and an `owner`, each Feature a Source makes gets the Go at once. It is assigned to the owner, and the owner's [`--watch`](reference/cli.md#nightjar-build) builds it.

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

> [!WARNING]
> **This spends money with nobody asked.** What bounds it is the Source's `maxPerDay`, the [limits](limits.md) of each Ticket and the owner's own `dailyUsd`. Read a few of the Source's Features before you turn it on.

The owner must be [trusted](configure.md#trusted-whose-comments-and-go-count). If assigning a Feature fails, it waits for a person to give the Go.

## Public HTTPS

Intake listens on `127.0.0.1` and speaks plain HTTP. For a sender on the internet, put a tunnel (Cloudflare Tunnel, ngrok) or a reverse proxy (Caddy, nginx) in front of `http://127.0.0.1:4546`.

Use [`--host`](reference/cli.md#nightjar-intake) only when the proxy runs on another machine. Never expose the port without TLS in front of it.

**An event sent while intake is down is lost**, unless the sender tries again. Run intake under a service manager such as systemd or launchd.

## When no Feature is made

Look in `.factory/intake.log`. Each event has a line with its Source, the answer and the Feature. When intake refuses to start, run [`nightjar doctor`](reference/cli.md#nightjar-doctor): it names the Source and what is wrong with it.

Next: [Fix errors from Sentry](sentry.md)
