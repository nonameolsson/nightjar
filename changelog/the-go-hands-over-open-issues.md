## 2026-12-29 — Improved — The Go fixes what the last Review left

Give the Go on a handed back Feature, and the new build starts with the issues its last Review left for a Session.

Before, the new build reviewed the whole branch afresh, and could miss an issue you had already seen. If you fixed one yourself, the build notes that and moves on. See [When rounds run out](docs/articles/learn/the-review.md#when-rounds-run-out).

Decision: `docs/adr/0077-a-new-build-starts-its-review-with-the-issues-the-last-one-left.md`.
