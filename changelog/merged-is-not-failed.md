## 2026-12-29 — Fixed — A merged Feature is not shown as Failed

`nightjar ui` no longer lists a Feature as Failed when its pull request has merged and the page cannot read the Tracker.

Before, when the page could not read your issues, a merged Feature whose last Build had stopped on a fault came back under Waiting on you. It now stands in Merged for 7 days after its merge, then leaves the page.
