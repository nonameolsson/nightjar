## 2026-12-29 — Fixed — Sessions told they could write output to a file

Sessions no longer lose calls to commands that write their output to a file, which Claude Code refuses.

Nightjar told each Session that this was fine. Now it says to run the command alone. In `nightjar ui`, a Session's page and the Measures tab say why such a call was refused, and no longer point you to `allowedCommands` for it. See [Refused tool calls](docs/articles/logbook.md#refused-tool-calls).
