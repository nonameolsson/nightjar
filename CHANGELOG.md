# Changelog

## Unreleased

- `BuildState`, exported by `@nonameolsson/nightjar/run`, gained `'paused'`. A Build a limit paused (the Daily limit) was `'stopped'`, the state of a Build a person stopped; it is now `'paused'`, with the same `reason`. A client that switches over `BuildState` must handle it.
