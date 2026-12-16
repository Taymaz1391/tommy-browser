# Tommy Browser

Tommy is a fork of [Zen Browser](https://github.com/zen-browser/desktop) (itself
built on Firefox 162). Licensed MPL-2.0, like its parents. Keep the license
files and the MPL headers.

## What Tommy adds on top of Zen

| Feature | Where |
|---|---|
| Tommy brand: name, icons, installer art, wordmark (black + violet neon) | `configs/branding/tommy/`, `surfer.json` |
| **Lite Mode**: auto-detects ≤4 GB RAM or no GPU and switches to 2 content processes, tab unloading, small caches, no UI animations/blur/shadows | `src/zen/tommy/TommyLiteMode.mjs`, `tommy-lite.css` |
| Violet neon accent and focus glow (off in Lite Mode) | `src/zen/tommy/tommy-theme.css`, `prefs/zen/theme.yaml` |
| Privacy by default: strict tracking protection, HTTPS-only, cookie partitioning, fingerprinting protection | `prefs/zen/tommy.yaml` |
| **TommySetup**: ~5.5 MB online installer for Windows, macOS and Linux. Downloads the right build from GitHub Releases, resumes broken downloads, checks SHA-256, installs per-user (no admin), adds shortcuts, launches | `tools/tommy-setup/` |
| One-click release pipeline on GitHub Actions | `.github/workflows/tommy-release.yml` |

Inherited from Zen (things Chrome does not have built in): Spaces with their
own themes, split view (up to 4 pages), Glance link previews, compact mode,
Essentials, tab folders and live folders, Boosts (restyle any site), Mods
(community themes), Little Window, keyboard-shortcut editor, vertical tabs.

## Lite Mode prefs

- `tommy.lite-mode.mode`: `auto` (default), `on`, `off`
- `tommy.lite-mode.ram-threshold-mb`: default `4096`

Memory settings are applied to the default pref branch on startup, so nothing
is written to the profile and any value the user changes still wins.

## Releasing

1. Push this tree to a new GitHub repo (e.g. `you/tommy-browser`).
2. Replace `Taymaz1391/tommy-browser` in `surfer.json` and
   `configs/common/mozconfig`.
3. Actions → **Tommy release** → Run workflow → version `1.0.0`.
4. The release gets the full packages plus `TommySetup-*` installers. Give
   people the TommySetup file for their system; it fetches the rest.

Builds take hours (Firefox). The workflow disables LTO to stay inside the
6-hour GitHub-hosted runner limit. The original Zen workflows are parked in
`.github/zen-workflows-disabled/`.

## Before shipping publicly

- Code-sign the Windows and macOS builds (otherwise SmartScreen/Gatekeeper warn).
- Set up an update server and point `updateHostname` in `surfer.json` at it
  (currently set to an invalid host so Tommy never pulls Zen updates).
- Firefox's own minimum is about 2 GB RAM; Lite Mode makes that usable, but
  very heavy sites will still be slow on such machines.
