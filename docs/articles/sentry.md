# Fix errors from Sentry

Get a Feature for each error Sentry alerts on. Its Ticket reproduces the error in a spec, then fixes it.

## Set it up

You need [`nightjar intake`](reference/cli.md#nightjar-intake) running at [a public HTTPS address](sources.md#public-https).

1. Add the [Source](sources.md) to `factory.json`:

   ```json
   "sources": {
   	"sentry": { "type": "sentry", "template": "sentry", "secretEnv": "SENTRY_HOOK_SECRET" }
   }
   ```

2. In Sentry, open Settings, Developer Settings, and create an **internal integration**:
   - Set its webhook URL to `https://<your address>/sources/sentry`.
   - Tick **alert rule action**.
   - Give it the permission Read for Issue & Event.
3. Save it, and copy its **Client Secret**. Start intake with it:

   ```bash
   SENTRY_HOOK_SECRET=... nightjar intake
   ```

4. In the project's **Alerts**, make or edit an issue alert rule. Under actions, pick **Send a notification via** your integration.

## Choose which errors reach Nightjar

Filter by environment, level or frequency in Sentry's alert rule. Nightjar takes every alert the rule sends, up to [the Source's daily limit](sources.md#limit-what-a-source-makes).

While the Feature of a Sentry issue is open, a new alert for that issue makes no second one. It adds "happened again" to the Feature's Status note.

## When no Feature is made

- **Sentry gets a 401.** The client secret in `SENTRY_HOOK_SECRET` is not the integration's.
- **Sentry gets a 200, and there is no Feature.** One is open for the issue, or the Source reached its daily limit. Sentry's other webhooks also get a 200 and make nothing: only an alert rule's do.

Next: [Make Features from Sources](sources.md)
