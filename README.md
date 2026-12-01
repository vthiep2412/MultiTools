# Multitools

A Manifest V3 browser extension that bundles small, self-contained browser utilities: per-tab audio control, tab unloading, a lookalike-domain guard, and a Spotify web player clean-up.

Everything runs locally. No analytics, no remote configuration, no network calls outside the pages you already visit.

## Features

| Feature | Where it lives | Default |
| --- | --- | --- |
| **Sound Control** — per-tab volume from 0% to 200%, mono downmix, solo, reset all | Popup tool card | Off |
| **Spotify Unlocker** — hides Premium upsell overlays in the web player and Document Picture-in-Picture | Settings → QOL | Off |
| **Tab Freeze / Unload** — "Unload This Tab" context menu item that discards a tab to release memory | Settings → QOL | Off |
| **Unicode Domain Warning** — interstitial warning before opening Punycode, non-ASCII, or bidirectional lookalike domains | Settings → Protection | On |
| **Theme switcher** — dark, light, follow system | Popup header button | Dark |

A fresh install enables only the Unicode Domain Warning. The other tools stay in **Available** until you move them to **Enabled** under Settings → Tools Arrange.

## Install

The extension is not published to a store. Load it unpacked:

1. Open `chrome://extensions` (or `edge://extensions`).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select this repository folder — the one containing `manifest.json`.
4. Pin the extension so the popup is reachable from the toolbar.

Requires Chrome 116 or newer: the worker uses `chrome.runtime.getContexts` to detect the offscreen document.

## Usage

### Sound Control

Open the popup. The `Sound Control` card lists the active tab plus every other tab that is audible, muted, or has an altered volume. Enable the tool first under Settings → Tools Arrange, otherwise the card is hidden.

- **Volume slider** — 0% to 200%. Above 100% the audio passes through a soft limiter so boosted tabs do not clip.
- **Presets** — `0%`, `100%`, `200%`. The slider also responds to the scroll wheel (±5%) and double-click (reset to 100%), and the percentage badge accepts a typed value.
- **Mono** — downmixes stereo to mono, useful for single-earbud listening.
- **Solo** — mutes every other audible tab except this one. Toggle again to restore.
- **Chrome mute** — flips the browser's own tab mute.
- **Reset All** — restores every tab to 100% and clears solo.

Chrome requires a tab to be focused once before its audio can be captured. When the popup shows **Focus & Apply**, click it once; the pipeline starts and stays attached.

Full details: [docs/sound-control.md](docs/sound-control.md)

### Tab Freeze / Unload

Right-click any tab (or the extension action) and choose **Unload This Tab**. Chrome discards the tab: its content is dropped from memory, the tab stays in the strip, and it reloads when selected. The tab keeps a generated unloaded icon so it is identifiable.

Chrome refuses to discard protected and system tabs; the tab stays loaded. Details and limits: [docs/tab-freeze.md](docs/tab-freeze.md)

### Unicode Domain Warning

When a top-level navigation targets a hostname that looks like a spoof, the tab is redirected to a local warning page. The page shows the decoded display form, the raw hostname, and the reasons it was flagged. Buttons: **Close Tab** and **Enter**.

**Enter** opens a confirmation naming the raw hostname; **Confirm & Enter** allow-lists that exact hostname for the current browser session only. Restarting the browser clears the list.

Details: [docs/unicode-domain-warning.md](docs/unicode-domain-warning.md)

### Spotify Unlocker

When enabled, the extension registers a content script on `https://open.spotify.com/*` that hides the Premium upsell overlay in the web player and in Spotify's Document Picture-in-Picture window. The script re-checks on DOM mutations, so late-rendered overlays are hidden too.

Details: [docs/spotify-unlocker.md](docs/spotify-unlocker.md)

## Settings

Open Settings from the popup header. Three tabs:

- **Tools Arrange** — move tools between Enabled and Available, reorder them, and control what the popup shows. Ordering is stored and applied on the next popup open.
- **QOL** — Spotify Unlocker and Tab Freeze / Unload switches.
- **Protection** — Unicode Domain Warning switch.

Tool visibility is driven by `shared/tools-registry.js`. `dummy-1` and `dummy-2` stay registered but carry `hiddenInPopup: true`, so they exist for arranging without appearing in the popup.

## Permissions

| Permission | Why |
| --- | --- |
| `storage` | Persist settings (`storage.local`) and transient audio/solo state (`storage.session`) |
| `tabs` | Enumerate tabs, read audible/muted/discarded state, discard tabs, focus tabs |
| `tabCapture` | Capture a tab's audio stream for volume control |
| `offscreen` | Run the Web Audio graph that a service worker cannot host |
| `scripting` | Register the Spotify content script and rewrite the unloaded tab favicon |
| `contextMenus` | The "Unload This Tab" menu item |
| `webNavigation` | Inspect top-level navigations for lookalike domains |
| `*://*/*` host access | Volume control and navigation checks are not limited to a fixed host list |

The service worker only captures audio for tabs the user acts on. It does not read page content except where a content script is explicitly registered (Spotify) or injected (the favicon swap).

## Project structure

```
manifest.json               MV3 manifest
background.js               Service worker: audio routing, QOL sync, navigation guard
popup/                      Toolbar popup (HTML, CSS, JS)
settings/                   Options page with Tools Arrange / QOL / Protection tabs
offscreen/                  Offscreen document hosting the Web Audio graph
protection/                 Unicode warning interstitial page
content/                    Content scripts (Spotify unlocker)
shared/                     Tool registry, theme tokens, Punycode helper
icons/                      Extension icons 16–128 px
SpotifyPremiumRemover/      Standalone predecessor extension, not part of the build
```

Architecture, message types, and data flow: [docs/architecture.md](docs/architecture.md)

## Development notes

- No build step. Edit files and reload the extension from `chrome://extensions`.
- `background.js` is an ES module service worker; `shared/tools-registry.js` is the single source of truth for tool metadata, default state, and theme handling.
- All mutable runtime state is in `chrome.storage`. There is no in-memory state that survives a service worker restart, by design.
- `SpotifyPremiumRemover/` is an independent legacy extension with its own manifest. It is unused by the Multitools build and can be deleted without affecting functionality.
- Timers and long-lived audio pipelines rely on the offscreen document; the service worker re-creates it on demand after an idle shutdown.

## Known limitations

- A tab must be focused once before capture can start, per Chrome's capture rules.
- `chrome.tabs.discard` is refused on protected and system tabs.
- The Unicode check runs on top-level navigation only; it does not scan subframes or script-initiated rewrites after load.
- Volume state is stored in `storage.session`, so tab volume and solo state reset when the browser restarts.
- The Spotify unlocker targets current Spotify web markup plus text-based upsell detection; a major redesign will need selector updates.

## License

No license file is present in this repository. Add one before distributing.
