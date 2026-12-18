# Changelog

What each release of Nightjar added, improved and fixed. Each entry is one Feature, newest first, under a heading of its date, its kind and its name. An entry with no `Version:` line is Unreleased: it is on `main` and no release holds it yet. How to write one is in `docs/agents/changelog.md`.

## 2026-12-18 — Improved — A Feature names the tool it must install

Write a Feature that needs a tool outside `node_modules`, and the guide now tells you to say how that tool is installed.

Such a tool is Playwright, for example. The build runs only the commands your `factory.json` allows, so a tool nobody installed fails the build instead of being guessed. Put the install commands in the Feature, as Write a Feature shows.

Feature: #1005.
