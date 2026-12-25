# Open the page on your phone

See your Fleet, and give the Go, from your phone.

[`nightjar ui`](reference/cli.md#nightjar-ui) listens on 127.0.0.1, so only the machine it runs on can open it. [`--allow-host`](reference/cli.md#nightjar-ui) lets one more name in, and Tailscale carries your phone to that name. Nightjar still listens on 127.0.0.1 only.

## Before you start

- Nightjar and your phone are both signed in to the same Tailscale network (a **tailnet**).
- HTTPS is turned on for your tailnet (Tailscale admin console, DNS page).
- The page has **no sign-in**. Keep it to your own devices. Anyone Tailscale lets through can:
  - read the Fleet
  - **give the Go**, which starts builds that spend money
  - **reply** to Open issues on your pull requests as you
  - **change your limits**, such as how much a run may spend a day

## Steps

1. **Find the machine's name** on the machine that runs Nightjar:

   ```bash
   tailscale status --self --json | grep -m1 '"DNSName"'
   ```

   It looks like `my-mac.tail1234.ts.net.` Drop the trailing dot: `my-mac.tail1234.ts.net`.

2. **Start the page with that name:**

   ```bash
   nightjar ui --allow-host my-mac.tail1234.ts.net
   ```

3. **Serve it on your tailnet**, in a second terminal:

   ```bash
   tailscale serve --bg 4545
   ```

   Use the port [`nightjar ui`](reference/cli.md#nightjar-ui) printed if you gave `--port`.

4. **Open `https://my-mac.tail1234.ts.net` on your phone.**

[The factory](ui.md#try-the-factory), a new page to try, works on your phone too. Add `/factory` to the address, and find the other pages behind **Menu**. The open Feature is under the list, and **Back to the list** takes you up again. You can pick a Choice, and keep or undo a guarded change, right there. After you give the Go, the next Feature that waits on you opens.

## What your phone can change

Open **Settings** to change your own limits and pace. Change a field, read what will change, and press **Save** ([Settings](ui.md#settings)). These keys have fields on your phone:

- `dailyUsd`, the Daily limit, and `usageReserve`, the Usage reserve
- `parallel`, how many Features are built at once
- `pollSeconds`, `pauseMinutes` and `backoffSeconds`, how long a run waits
- `stuckMinutes` and `costlyShare`, when the Fleet shows a Build as Stuck or Costly

Your other settings are read-only there. They decide who Nightjar acts as and what is billed past your plan, so change them on the machine Nightjar runs on. [Every key](settings.md#every-key) says what each one does.

## Keep it private

- Use `tailscale serve`, never `tailscale funnel`: Funnel opens the page to the whole internet.
- If other people or shared devices are on your tailnet, limit who may reach this machine with Tailscale's access rules.
- To stop sharing, run `tailscale serve reset`, and stop [`nightjar ui`](reference/cli.md#nightjar-ui).

## If the page does not open

| You see                              | Because                                                                                    |
| ------------------------------------ | ------------------------------------------------------------------------------------------ |
| A blank page, or `403`               | The name in the address is not the one you gave [`--allow-host`](reference/cli.md#nightjar-ui). They must match exactly.  |
| The page loads but a button says "the request came from another site" | The address is not `https://` plus the name you gave [`--allow-host`](reference/cli.md#nightjar-ui), with nothing else. |
| Nothing loads                        | [`nightjar ui`](reference/cli.md#nightjar-ui) or `tailscale serve` is not running, or the phone is off the tailnet.       |

[`nightjar ui`](reference/cli.md#nightjar-ui) says what it also answers when it starts. More: [`nightjar ui`](ui.md#start-it) and ADR 0031.

Next: [Talk to Nightjar from Claude Code](mcp.md)
