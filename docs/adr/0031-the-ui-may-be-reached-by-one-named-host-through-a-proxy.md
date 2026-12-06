# The ui may be reached by one named host through a proxy

`nightjar ui` listens on 127.0.0.1 and answers only a request whose `Host` names this machine (`127.0.0.1` or `localhost` with the port); a write also needs an `Origin` of the same two. The first stops a DNS name rebound to 127.0.0.1 from reading the page from another site; the second stops a page of another site from making the person's browser give the Go. Both hold the page to this machine, so a person cannot open it from a phone, even through a private network such as Tailscale: the proxy forwards the network name as `Host`, and the browser sends it as `Origin`, so every request is refused with a 403.

`nightjar ui --allow-host <name>` lets a person name one extra host. Nightjar still binds 127.0.0.1 only; the person runs the proxy (for Tailscale, `tailscale serve`) that carries the network to that port.

- **One name, exact.** `<name>` is a lowercase DNS name: no scheme, port, path, IP address or wildcard, and not `localhost`. The page then also answers a `Host` of `<name>` or `<name>:<port>`, and takes a write whose `Origin` is `https://<name>`. Nothing else widens: `Sec-Fetch-Site` must still be `same-origin`, and any other `Host` or `Origin` is refused as before.
- **Off unless asked.** Without the flag the checks are as they were. Nothing in `factory.json` turns it on, so a repo cannot open the page to a network for the person who runs it; the person types it at the command.
- **The network is the authentication.** The page has none, and the flag adds none: whoever the proxy lets through can read the Fleet and give the Go, which starts builds that spend money. The guide says to use a private network that only the person's own devices join, to restrict it with the network's access rules, and never to publish it to the internet (for Tailscale, `serve`, never `funnel`).
- **Nightjar does not start or check the proxy.** It cannot tell whether the name reaches it, or who else can. `doctor` does not look at it.

## Considered Options

- **Bind 0.0.0.0 (`--host`).** Rejected: it opens the page to every network the machine is on, with no authentication, and the `Host` check would still refuse the phone's address unless it were switched off.
- **Add a token or login to the page.** Deferred: it is the right answer for a page on a shared network, but it needs a place to keep the secret, a sign-in page and a story for the installed app (`src/ui-app.ts`). A private network that identifies each device does the job for one person.
- **Have the person's proxy rewrite `Host` and `Origin` to 127.0.0.1.** Rejected: it works today, but it switches both checks off for everything that reaches the proxy, including a rebound DNS name, and asks each reader to know that.
- **A key in `factory.json` (`ui.allowHosts`).** Rejected: the file is committed and shared, so a teammate's checkout could open the page to a network without being asked.
