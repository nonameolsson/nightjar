## 2026-12-28 — Improved — Faster pages while Nightjar builds

Move between the pages of `nightjar ui` with a shorter wait, also while a build runs.

The page used to draw everything again every two seconds. It now draws again only when something changed, and less often while a build writes a lot. The figures of the [Measures](docs/articles/measures.md) load when you open their tab, so the first page is much smaller.
