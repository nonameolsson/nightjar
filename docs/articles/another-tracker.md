# Another Tracker or Code host

GitHub Issues and Azure DevOps Boards are the Trackers built in, and GitHub and Azure Repos the Code hosts. For anything else, name your own Adapter in `factory.json` as a module, resolved from the repo's root, and check it before a build:

```json
{
	"tracker": { "type": "module", "path": "./tools/my-tracker.js" },
	"codeHost": { "type": "github" }
}
```

```bash
nightjar contract ./tools/my-tracker.contract.js
```

[`nightjar contract`](reference/cli.md#nightjar-contract) runs the same contract suite the built-in Adapters meet over the harnesses a module exports, prints every behaviour, names each one that fails, and exits 1 if any does. Nightjar refuses to start when a named module cannot be loaded or lacks a method of the interface. [Custom Adapter modules](../custom-adapters.md) has a minimal module and a test harness.

Next: [See your Features in a GitHub Project](github-project.md)
