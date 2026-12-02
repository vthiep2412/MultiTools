# Multitools

Multitools is a Manifest V3 browser extension that combines per-tab audio controls and browser protection utilities in one popup and settings page.

Everything runs locally. The extension does not use analytics or remote configuration. Protection logic is applied through dynamically registered content scripts and stored in `chrome.storage`.

## Features

| Feature | Location | Default |
| --- | --- | --- |
| **Sound Control** | Popup | Off / available |
| **Tab Freeze / Unload** | Browser tab context menu | Off |
| **Spotify Unlocker** | Spotify web player | Off |
| **Fingerprint Blending** | Settings → Protection | Standard |
| **Unicode Domain Warning** | Top-level navigation guard | On |
| **Clipboard & Hidden-Text Copy Guard** | Settings → Protection | On |
| **Cross-Origin Credential Form Guard** | Settings → Protection | On |
| **Secret & API-Key Paste Guard** | Settings → Protection | Off |
| **Fullscreen Login Spoof Guard** | Settings → Protection | Off |
| **Trusted Sites** | Settings → Protection | Empty |
| **Theme switcher** | Popup and Settings | Dark |

The fresh-install state includes standard fingerprint protection, Unicode domain warnings, the clipboard copy guard, and the cross-origin form guard. Tools are arranged separately under **Settings → Tools Arrange**.

## Install

The extension is not published to a browser store. Load it unpacked:

1. Open `chrome://extensions` or `edge://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked**.
4. Select this repository folder, the folder containing `manifest.json`.
5. Pin Multitools in the browser toolbar.

No build step is required. Reload the unpacked extension after code changes.

## Sound Control

Enable **Sound Control** under **Settings → Tools Arrange**, then open the popup.

- Adjust any tab from `0%` to `200%`.
- Use `0%`, `100%`, and `200%` presets.
- Scroll over the slider for `±5%` adjustments.
- Double-click the slider to reset to `100%`.
- Enter a custom percentage in the percentage badge.
- Enable mono downmix for single-earbud or single-speaker listening.
- Solo a tab to mute every other relevant tab and restore them when disabled.
- Toggle Chrome's built-in tab mute independently.
- Reset all altered tabs to `100%`.

Audio uses `tabCapture` plus an offscreen Web Audio document. Chrome may require a tab to be focused once before capture begins; the popup then shows **Focus & Apply**. Above `100%`, a soft limiter reduces clipping without changing pitch.

Chrome-enforced volume limits may vary by platform and browser build. Per-tab and solo state reset when the browser restarts.

Full details: [docs/sound-control.md](docs/sound-control.md)

## Tab Freeze / Unload

Enable **Tab Freeze / Unload** under **Settings → QOL**.

Right-click a tab or the extension action and choose **Unload This Tab**. Chrome discards the tab's content to release memory; the tab remains in the tab strip and reloads when activated again. The unloaded tab receives a generated unloaded icon.

Chrome refuses to discard protected pages and certain system tabs.

Full details: [docs/tab-freeze.md](docs/tab-freeze.md)

## Spotify Unlocker

Enable **Spotify Unlocker** under **Settings → QOL**.

The extension dynamically registers a main-world content script for `https://open.spotify.com/*`. It removes Premium upsell overlays in the web player and Spotify Document Picture-in-Picture windows, including overlays that appear after DOM changes.

Full details: [docs/spotify-unlocker.md](docs/spotify-unlocker.md)

## Protection

The Protection settings page contains a fingerprint profile, page and input guards, and a trusted-site allowlist.

### Fingerprint Blending

Choose one of four profiles:

- **Off** — no fingerprint flags are injected.
- **Standard** — the recommended baseline for hardware, media-device, WebRTC, screen, WebGL, Canvas, and Audio normalization.
- **Strict** — adds the standard profile plus screen-resolution bucketing and local font-probing restrictions.
- **Custom** — enables individual shields with per-option risk labels.

Available custom shields include:

| Shield | Risk | Purpose |
| --- | --- | --- |
| Hardware & Battery Blending | Safe | Normalizes CPU, touch, network hints, and battery reporting |
| Media Device Count Masking | Safe | Reports generic microphone, speaker, and camera counts until permission is granted |
| WebRTC Local Candidate Guard | Safe | Filters private and local ICE candidates |
| Screen Depth & Chrome Alignment | Safe | Normalizes display depth and browser chrome dimensions |
| WebGL GPU Profile Blending | Moderate | Reports a common OS-matched GPU profile and limits shader noise |
| Session-Consistent Canvas Farbling | Moderate | Applies deterministic 1-bit canvas perturbation per site and session |
| Session-Consistent Audio Farbling | Moderate | Applies inaudible deterministic AudioContext offsets per site and session |
| Screen Resolution Bucketing | Risky | Clamps reported viewport screen dimensions to `1920x1080` |
| Font Restriction | Risky | Limits local font probing to core system fonts and site-loaded fonts |

Canvas and Audio perturbation is intended to remain consistent for a site within the browser session. Strict and custom protections may affect games, editors, verification services, fullscreen layouts, or typography.

### Unicode Domain Warning

Top-level HTTP(S) navigation is inspected before a suspicious Punycode, non-ASCII, or reverse-Unicode domain loads. The interstitial shows:

- the decoded display hostname;
- the raw hostname;
- reasons the domain was flagged;
- the option to close the tab or continue.

Continuing requires a second confirmation. Exact-domain confirmation allow-lists the decoded hostname for the current browser session.

Full details: [docs/unicode-domain-warning.md](docs/unicode-domain-warning.md)

### Clipboard & Hidden-Text Copy Guard

The clipboard guard observes copy events and detects:

- hidden text or invisible characters differing from visible selection text;
- page JavaScript replacing the clipboard payload;
- modified text or hidden traps inside the copied selection.

The modal lets you keep clean visible text, use the page's attempted text after confirmation, or trust the site.

### Cross-Origin Credential Form Guard

The form guard intercepts password and payment-card submissions where the form destination uses a different root domain. It provides:

- cancel;
- submit once after confirmation;
- permanently allow that source-domain → destination-domain pair.

Allowed form targets are stored in extension settings and can be cleared in **Trusted Sites**.

### Secret & API-Key Paste Guard

This guard is disabled by default. When enabled, it blocks paste operations that match private-key headers or known API-token patterns. The confirmation preview masks most of the pasted secret.

### Fullscreen Login Spoof Guard

This guard is disabled by default. It observes fullscreen content and shows a persistent warning bar if a password or login field appears in fullscreen mode. The bar can exit fullscreen or be dismissed.

### Trusted Sites

Adding a trusted domain disables fingerprint blending and page/input guards on that exact domain and matching subdomains. Open tabs should be reloaded after changing the list.

The trust controls are available in:

- Settings → Protection → Trusted Sites;
- the popup's **Site Protection** bar;
- clipboard, secret-paste, and other guard confirmations.

## Settings

Open Settings from the popup header.

- **Tools Arrange** — drag tools between Enabled and Available, reorder enabled tools, or remove them from the popup.
- **QOL** — Spotify Unlocker and Tab Freeze / Unload.
- **Protection** — fingerprint mode and custom shields, Unicode navigation warning, page/input guards, and trusted sites.
- **Theme** — dark, light, or follow system.

`shared/tools-registry.js` is the source of truth for tool metadata and normalized settings state.

## Permissions

| Permission | Use |
| --- | --- |
| `storage` | Store settings, tab audio state, session seed, and session exceptions |
| `tabs` | Enumerate tabs, read tab state, discard tabs, and focus tabs |
| `tabCapture` | Capture tab audio for the sound-control pipeline |
| `offscreen` | Host the Web Audio graph that the service worker cannot host |
| `scripting` | Register Spotify, fingerprint, and protection content scripts |
| `contextMenus` | Create the unload-tab context menu |
| `webNavigation` | Inspect top-level navigations for lookalike domains |
| `*://*/*` host access | Apply protection and tab-audio controls across web pages |

The extension does not capture audio until a tab-capture action is requested.

## Project Structure

```text
manifest.json               MV3 manifest
background.js               Service worker and dynamic content-script coordination
popup/                      Toolbar popup UI and sound controls
settings/                   Tools Arrange, QOL, Protection, and theme settings
offscreen/                  Web Audio capture and volume graph
protection/                 Unicode-domain warning interstitial
content/
  fingerprint-shield.js     Main-world browser fingerprint guards
  protection-guards.js      Isolated-world copy, form, paste, and fullscreen guards
  fp-flags/                 Individual fingerprint-shield modules
  spotify-unlocker.js       Spotify Premium overlay cleanup
shared/
  punycode.js               Local Punycode/domain inspection
  theme.css                 Shared light/dark/system theme tokens
  tools-registry.js         Tool metadata and normalized state
icons/                      Extension icons
docs/                       Feature and architecture documentation
SpotifyPremiumRemover/      Independent legacy standalone extension
```

Architecture and message flow: [docs/architecture.md](docs/architecture.md)

## Storage Behavior

- `chrome.storage.local` stores user settings and trusted/form-target lists.
- `chrome.storage.session` stores tab volume, mute/solo state and the fingerprint session seed.
- The Unicode-domain session allow-list also uses session storage.
- Browser restart clears session storage.

## Development Notes

- Edit source files and reload the unpacked extension from `chrome://extensions`.
- `background.js` is an ES module service worker.
- Dynamic content scripts are re-registered when settings change or the browser restarts.
- Open tabs may need to be reloaded after protection settings or trusted-site changes.
- `SpotifyPremiumRemover/` is separate and does not belong to the main `manifest.json`.

## Known Limitations

- Tab capture requires user interaction and may require the tab to be focused once.
- Chrome may reject discarding protected or system tabs.
- Unicode checks run for top-level navigations, not every script-generated subframe or in-page navigation.
- Strict font and resolution protections may alter layouts or break browser-based checks.
- Protection selectors and detection rules depend on current browser and page behavior.
- Spotify markup and upsell implementations can change and require selector updates.

## License

No license file is present in this repository. Add a license before distributing or publishing the extension.
