# Join a repo that uses Nightjar

Someone on your team already set up Nightjar, so `factory.json` is committed. Here is how to start building your own Features in it.

## Steps

1. **Get your machine ready.** Follow [Install](install.md): Node 24, `claude` signed in, `gh` (or `az`) signed in, and `npm i -g @nonameolsson/nightjar`.

2. **Run `init` in the repo:**

   ```bash
   nightjar init
   ```

   When `factory.json` is already there, `init` keeps it and asks nothing. It checks your machine and your sign-ins against that file, creates any missing labels, and prints what to do next.

3. **Check everything:**

   ```bash
   nightjar doctor
   ```

   Fix each line that says `FAIL`. Each one says how.

4. **Set your own daily limit** if $60 a day is not right for you, in `~/.config/nightjar/config.json`:

   ```json not factory.json: your own settings, config.json
   { "dailyUsd": 25 }
   ```

5. **Write a Feature, give it the Go, and run.** See [Write a Feature](write-a-feature.md) and [Run it](run.md).

## Good to know

- **You only build your own Features.** Nightjar builds Features assigned to the person who runs it. A teammate's Features with the Go are theirs; your run leaves them alone.
- **Your spend is your own.** Nightjar bills the Claude plan of whoever runs it, and the daily limit is per person.
- **Change `factory.json` like any code.** It is shared, so open a pull request for it. Run [`nightjar doctor`](reference/cli.md#nightjar-doctor) before you commit.
- **Old issues are safe.** Nightjar ignores every issue until a person gives it the Go, so nothing already in the Tracker gets built by accident.

More detail: [Onboard a repo](onboard.md).

Next: [Troubleshooting](troubleshooting.md)
