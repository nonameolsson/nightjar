# Another Tracker or Code host

Use Nightjar with a system it does not support by itself.

Nightjar works with these from the start:

- **Trackers**, where your Features and Tickets are: GitHub Issues and Azure DevOps Boards.
- **Code hosts**, where your pull requests are: GitHub and Azure Repos.

For any other system, you write an **Adapter**: a JavaScript module that connects Nightjar to it. The Tracker and the Code host are separate, so you can write one and keep a built-in one for the other.

1. Write the module. [Custom Adapter modules](../custom-adapters.md) has a small one to start from.
2. Name it in `factory.json`, with its path from the repo's root:

   ```json
   {
   	"tracker": { "type": "module", "path": "./tools/my-tracker.js" },
   	"codeHost": { "type": "github" }
   }
   ```

3. Write a small test file for it ([Test the module](../custom-adapters.md#test-the-module)). Then run [`nightjar contract`](reference/cli.md#nightjar-contract) before your first build:

   ```bash
   nightjar contract ./tools/my-tracker.contract.js
   ```

   You see each thing your Adapter must do, and which ones fail. They are the same tests that the built-in Adapters pass.

   In a script, read the exit code: it is 1 when any test fails.

If Nightjar can't load your module, or a required method is missing, it says so and refuses to start.

Next: [See your Features in a GitHub Project](github-project.md)
