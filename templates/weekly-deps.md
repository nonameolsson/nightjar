# Move off deprecated dependency APIs, {{ date }}

The weekly upkeep of this repo's dependencies, made by {{ source }}. A Session has no network, so this Feature updates no dependency: it works with the versions the lockfile already installs, so that the next update, from a dependency bot or a person, has less code to change.

## Ticket 1: Replace the uses of what the installed dependencies deprecate

Find where this repo's code uses an API that the installed version of one of its dependencies marks as deprecated: a deprecation warning the check prints, a deprecated tag in the package's type definitions, or a note in its changelog or docs under node_modules or the vendor directory. Move each use to the replacement that same installed version names, keeping behaviour the same.

Do not change a dependency's version, the manifest's dependencies or the lockfile: you have no network, and a lockfile edited by hand does not install. Leave a use whose replacement would change behaviour or a public interface, or that the installed version names no replacement for, and say in the pull request which and why.

### Acceptance criteria

- [ ] each use of a deprecated API with a replacement in the installed version is moved to it, or the pull request says why not
- [ ] no dependency's version, manifest entry or lockfile line changes
- [ ] the repo's check passes
