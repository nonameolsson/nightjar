## 2026-12-28 — Fixed — The Review knows your check passed

You are no longer asked to check by hand that a command passes when Nightjar's own check already ran it.

The Review runs nothing, so it called a criterion such as "`npm test` passes" unverified, though the check had just passed. Nightjar now tells it which check passed, and on which commit. [Standards and Spec](docs/articles/learn/the-review.md#standards-and-spec-two-readers-who-never-meet) says how each criterion is answered.
