## 2026-12-28 — Fixed — A time in a test's name

A failing test no longer passes as red on your base when only a time in its name differs.

A base that failed `waits 5s` used to excuse a Feature that failed `waits 10s`, so the check could pass on a real failure. Each is now a test of its own, as [When the check fails](docs/articles/red-check.md) says.
