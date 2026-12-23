#!/usr/bin/env bash
# Sets up a Claude Code cloud session to work on Nightjar, or to run it: the sandbox's bubblewrap and socat, Node 24 (mise.toml), this checkout's dependencies, and the laws-of-ux plugin.
# An environment's setup script runs it as root, one folder above the checkout: `if [ -d nightjar ]; then bash nightjar/scripts/cloud-setup.sh; fi`
# (docs/articles/install.md, "In a Claude Code cloud session"). Each step is skipped when its work is already done, so it is safe to run again.
set -euo pipefail
cd "$(dirname "$0")/.."

# Claude Code's sandbox needs both on Linux; without them Nightjar refuses to build (README, Platforms and requirements).
if ! command -v bwrap >/dev/null || ! command -v socat >/dev/null; then
	apt-get update -qq
	apt-get install -y -qq bubblewrap socat
fi

# The plugin .claude/settings.json turns on: a cloud session does not install it by itself. Only UI work needs it, so a failure here does not stop the setup.
if command -v claude >/dev/null && ! claude plugin list 2>/dev/null </dev/null | grep -q 'laws-of-ux@laws-of-ux'; then
	{ claude plugin marketplace add nonameolsson/laws-of-ux && claude plugin install laws-of-ux@laws-of-ux; } </dev/null ||
		echo 'cloud-setup: could not install the laws-of-ux plugin; going on without it' >&2
fi

# Node 24, through mise, onto the PATH a session's shell reads.
if ! node --version 2>/dev/null | grep -q '^v24\.'; then
	mise=$(command -v mise || echo "$HOME/.local/bin/mise")
	[ -x "$mise" ] || curl -fsSL https://mise.run | sh
	"$mise" use -g node@24
	for t in node npm npx; do ln -sf "$HOME/.local/share/mise/shims/$t" "$HOME/.local/bin/$t"; done
	export PATH="$HOME/.local/bin:$PATH"
fi

npm ci --no-audit --no-fund
