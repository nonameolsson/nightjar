# Open the page on your phone

See your Fleet, and give the Go, from your phone.

[`nightjar ui`](reference/cli.md#nightjar-ui) listens on 127.0.0.1, so only the machine it runs on can open it. [`--allow-host`](reference/cli.md#nightjar-ui) lets one more name in, and Tailscale carries your phone to that name. Nightjar still listens on 127.0.0.1 only.

## Before you start

- Nightjar and your phone are both signed in to the same Tailscale network (a **tailnet**).
- HTTPS is turned on for your tailnet (Tailscale admin console, DNS page).

> [!WARNING]
> The page has **no sign-in**, so keep it to your own devices. Anyone Tailscale lets through can:
>
> - read the Fleet
> - **give the Go**, which starts builds that spend money
> - **reply** to Open issues on your pull requests as you
> - **change your limits**, such as how much a run may spend a day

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

## Find your way around

On a phone the page works like an app:

- **The tabs at the bottom** open [Today](reference/cli.md#today), the [Board](reference/cli.md#board), the [Fleet](reference/cli.md#fleet) and [Measures](reference/cli.md#measures). Each keeps its place while you look at another.
- **A tap on the open tab** takes you back to its top.
- **More** has every other page, and the look and theme. Swipe it down or use **Close** to put it away.
- **A Feature's title** opens a sheet over the page. Swipe it down to put it away, or use **Close** or your phone's own Back.
- **The arrow under the page's name** shows which accounts the run uses and when the page last read your Tracker.

To open it without the browser's bars, add the page to your home screen from the browser's share menu.

## Try the factory on your phone

Answer everything that waits on you from one page. [The factory](try-the-factory.md) is a new page of [`nightjar ui`](reference/cli.md#nightjar-ui) to try, beside [Today](reference/cli.md#today).

1. Add `/factory` to the address. The wall comes first, then the list of what waits on you, which **Go to the list** at the top jumps to.
2. Press a window or a title. Its Feature opens on a screen of its own.

   Only **Your move** and **Building** have windows on a phone. **Pull request**, **Queue**, **Shelf** and **Merged** show a count: press the name to list its Features.
3. Do its steps there: pick a Choice, keep or undo a guarded change, and give the Go. The next Feature that waits on you opens on the same screen.
4. Press **Back to the list**, or use your phone's own Back. You return to the same place in the list.

**Menu**, at the top, holds the other pages. **Today's page**, beside it, takes you back to the page you had.

You can turn your phone while you answer. The Feature stays open, and so does a pick you have not sent.

## What your phone can change

Open **Settings** to change your own limits and pace. Change a field, read what will change, and press **Save** ([Settings](settings-page.md)). These keys have fields on your phone:

- `dailyUsd`, the Daily limit, and `usageReserve`, the Usage reserve
- `parallel`, how many Features are built at once, and `parallelChecks`, how many checks run at once
- `pollSeconds`, `pauseMinutes` and `backoffSeconds`, how long a run waits
- `stuckMinutes` and `costlyShare`, when the Fleet shows a Build as Stuck or Costly

Your other settings are read-only there. They decide who Nightjar acts as and what is billed past your plan, so change them on the machine Nightjar runs on. [Every key](settings.md#every-key) says what each one does.

[Repo settings](settings-page.md#change-repo-settings) are read-only on your phone too, as they hold the commands Nightjar runs on your machine.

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
