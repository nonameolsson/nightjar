## 2026-12-28 — Fixed — Builds through a Nightjar App

A run for every repo of an owner now finds your Features when Nightjar acts through a Nightjar App.

Before, each poll failed with `Not Found (HTTP 404)` and nothing was built. New Apps also ask to read checks, so Nightjar can read and fix the checks on its drafts. If your App is older, `nightjar doctor` names the permissions it lacks and [where to add them](docs/articles/nightjar-app.md#add-a-permission-the-app-lacks).

Decision: `docs/adr/0051-nightjar-acts-on-github-through-a-nightjar-app.md`.
