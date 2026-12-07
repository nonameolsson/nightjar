# An MCP client may do what the page does, over stdio

A person who works in Claude Code wants to ask it what Nightjar is building, why a Feature failed, and to give it the Go again, without opening `nightjar ui` or a terminal. MCP is how Claude Code, Claude Desktop and other agents reach a tool.

So `nightjar mcp` is an MCP server. It reads what `nightjar logbook` and `nightjar diagnose` print, and its only writes are the page's three (ADR 0021): Give the Go, Take over and Stop, checked by the page's own rule (`stillOffered`) across the same repos: this one and each repo the person's runs build in. One gap: the Code host reaches this repo alone, so a Feature reads merged only where its draft in this repo merged. An MCP client can do no more than the person could press on the page, and nothing in it assigns, comments or moves a Tracker state (ADR 0002). Making Features and answering a Feature's questions are left out until each has a design of its own.

It serves stdio, not HTTP. The client starts it in the repo as the person, so it holds the person's own logins and needs no sign-in, token or port of its own: whoever can start it could already run `nightjar` there. An HTTP server would need the sign-in the page does not have (ADR 0031), and a client on another machine reaches the page already, through `--allow-host`.

It serves one repo, the one it starts in, like `nightjar logbook` and `nightjar diagnose`; a Stop reaches the person's other repos, as the page's does.

It is made with `@modelcontextprotocol/server`, the protocol's own SDK, rather than by hand: the protocol changed its handshake in 2026-07-28 (no `initialize`, a version on each request, `server/discover`), and the SDK's `serveStdio` answers clients of both revisions. Its only dependency is zod, which Nightjar already has.
