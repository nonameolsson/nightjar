## 2026-12-28 — Fixed — No Tripwire on a file your base already has

A guarded file that is the same as on your base branch no longer holds a Feature for you.

It happened when the base changed the file after the branch was cut, and a Session copied that change. You were asked to keep or undo a change your base already had. [Tripwires](docs/articles/pull-request.md#what-trips-one) says what trips one.
