# Multitools

Multitools is a Manifest V3 browser extension combining per-tab audio controls, browser quality-of-life utilities, site unlockers, Bing automation, and privacy/security guards in one popup and settings page.

Settings and protection rules run locally without analytics or remote configuration. Update checks query GitHub Releases only on demand or via the 12-hour background alarm.

## Features

| Feature | Location | Default |
| --- | --- | --- |
| **Sound Control** | Popup / Tools Arrange | Available |
| **Tab Unload** | Settings -> QOL / Tab context menu | Off |
| **Tab Freeze** (Experimental) | Settings -> QOL / Tab context menu | Off |
| **Auto Bypass Blocked Page** | Settings -> QOL | Off |
| **Block Ctrl+S / Ctrl+D / Mouse Side Nav** | Settings -> QOL | Off |
| **YouTube Short & Video Controls** | Settings -> QOL | Off |
| **Spotify / Chessigma / Mobbin Unlockers** | Settings -> Unlocker | Off |
| **Inf Human Move** | Settings -> Unlocker | Off |
| **Bing Automate** | Popup / Settings -> Automation | Off |
| **Fingerprint Blending** | Settings -> Protection | Standard |
| **Unicode Domain Warning** | Settings -> Protection | On |
| **Clipboard & Hidden-Text Copy Guard** | Settings -> Protection | Off |
| **Cross-Origin Credential Form Guard** | Settings -> Protection | On |
| **Secret & API-Key Paste Guard** | Settings -> Protection | Off |
| **Fullscreen Login Spoof Guard** | Settings -> Protection | Off |
| **ClickFix / Fake CAPTCHA Payload Guard** | Settings -> Protection | On |
| **OAuth Consent & Device-Code Scope Guard** | Settings -> Protection | On |
| **Blob & Data URL Credential Guard** | Settings -> Protection | On |
| **Click-Time Link Swap Guard** | Settings -> Protection | Off |
| **Wildcard postMessage Token Leak Guard** | Settings -> Protection | Off |
| **Reverse Tabnabbing & Background Nav Guard** | Settings -> Protection | On |
| **Extra Anti-Tracking** | Settings -> Protection | Off |
| **Trusted Sites** | Settings -> Protection / Popup | Empty |
| **Theme & Accent Color** | Settings -> Appearance / Popup | Dark |
| **Backup, Restore & Release Updates** | Settings -> About | Enabled |

Fresh installs enable standard fingerprint protection, Unicode domain warnings, and the cross-origin form, ClickFix, OAuth scope, blob/data URL, and reverse tabnabbing guards. Tools shown in the popup are configured under **Settings -> Tools Arrange**.

## Install

1. Open `chrome://extensions` or `edge://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked**.
4. Select this repository folder containing `manifest.json`.
5. Pin Multitools in the browser toolbar.

No build step is required. Reload the unpacked extension after code changes.

## Sound Control

Enable **Sound Control** under **Settings -> Tools Arrange**, then open the popup.

- Adjust any tab from `0%` to `200%`.
- Use `0%`, `100%`, and `200%` presets.
- Scroll over the slider for `+/-5%` adjustments.
- Double-click the slider to reset to `100%`.
- Enter a custom percentage in the percentage badge.
- Enable mono downmix for single-earbud or single-speaker listening.
- Solo a tab to mute other audible or altered tabs in the window and restore them when disabled.
- Toggle Chrome's built-in tab mute independently.
- Reset all altered tabs in the current window to `100%` and release solo.

Audio uses `tabCapture` plus an offscreen Web Audio document. Chrome may require focusing a tab once before capture begins; the popup then shows **Focus & Apply**. Above `100%`, a soft limiter reduces clipping without changing pitch.

Chrome-enforced volume limits may vary by platform and browser build. Per-tab and solo state reset when the browser restarts.

Full details: [docs/sound-control.md](docs/sound-control.md)

## Tab Unload & Freeze

Enable **Tab Unload** (or experimental **Tab Freeze** when **Show Experimental Features** is enabled) under **Settings -> QOL**.

Right-click a tab or the extension action icon and choose **Unload This Tab** (discards the renderer to free memory) or **Freeze This Tab** (freezes background execution via the debugger API without unloading). Unloaded and frozen tabs receive generated state icons and reload or unfreeze on activation.

Full details: [docs/tab-freeze.md](docs/tab-freeze.md)

## Unlockers

Configured under **Settings -> Unlocker**:

- **Spotify Unlocker** - hides Premium upsell overlays in `open.spotify.com` and Document Picture-in-Picture windows. Details: [docs/spotify-unlocker.md](docs/spotify-unlocker.md)
- **Chessigma Unlocker** & **Mobbin Unlocker** - removes blur overlays on supported pages.
- **Inf Human Move** - resets client usage tracking and clears `cs_board*` cookies after human-move requests on `chessigma.com`.

## Automation

Configure **Bing Automate** under **Settings -> Automation** and add it to the popup under **Tools Arrange**:

- Automated Bing searches with configurable search count, delay range (`1-60s`), optional random rests (`1-15m`, `1-4` rests), and daily alarm scheduling.
- Optional Rewards earn/dashboard card automation and automatic closing of automation tabs.

## Protection

Configured under **Settings -> Protection**:

### Fingerprint Blending

Choose one of four profiles:

- **Off** - no fingerprint flags are injected.
- **Standard** - recommended baseline for hardware, media-device, WebRTC, screen depth, WebGL, Canvas, and Audio normalization.
- **Strict** - adds screen-resolution bucketing (`1920x1080`) and local font-probing restrictions.
- **Custom** - enables individual shields with per-option risk labels.

| Shield | Risk | Purpose |
| --- | --- | --- |
| Hardware & Battery Blending | Safe | Normalizes CPU, touch, network hints, and battery reporting |
| Media Device Count Masking | Safe | Reports generic microphone, speaker, and camera counts until permission is granted |
| WebRTC Local Candidate Guard | Safe | Filters private and local ICE candidates |
| Screen Depth & Chrome Alignment | Safe | Normalizes display depth and window chrome dimensions |
| WebGL GPU Profile Blending | Moderate | Reports a common OS-matched GPU profile and caps shader limits |
| Session-Consistent Canvas Farbling | Moderate | Applies deterministic 1-bit canvas perturbation per site and session |
| Session-Consistent Audio Farbling | Moderate | Applies inaudible deterministic AudioContext offsets per site and session |
| Screen Resolution Bucketing | Risky | Sets reported `screen` dimensions to `1920x1080` |
| Local Font Probing Restriction | Risky | Limits `document.fonts.check()` probing to core system fonts and loaded page fonts |

### Page & Input Guards

- **Unicode Domain Warning** - intercepts top-level HTTP(S) navigations to Punycode, non-ASCII, or bidirectional lookalike domains. Details: [docs/unicode-domain-warning.md](docs/unicode-domain-warning.md)
- **Clipboard & Hidden-Text Copy Guard** - warns when copied text differs from visible selection or is rewritten on copy.
- **Cross-Origin Credential Form Guard** - warns before submitting password or payment-card fields to a different root domain.
- **Secret & API-Key Paste Guard** - warns before pasting private keys or known API token patterns.
- **Fullscreen Login Spoof Guard** - displays a warning bar if a password input appears inside fullscreen mode.
- **ClickFix / Fake CAPTCHA Payload Guard** - blocks pages from silently writing shell or loader commands to the clipboard.
- **OAuth Consent & Device-Code Scope Guard** - summarizes high-privilege scopes on Google, Microsoft, and GitHub consent pages.
- **Blob & Data URL Credential Guard** - blocks credential forms rendered inside `blob:` or `data:` URLs.
- **Click-Time Link Swap Guard** - warns if a link's root domain changes between hover/press and click.
- **Wildcard postMessage Token Leak Guard** - redacts or prompts on tokens sent with `targetOrigin: "*"`.
- **Reverse Tabnabbing & Background Nav Guard** - strips `window.opener` on cross-origin tabs and warns on unexpected background redirects.

### Extra Anti-Tracking & Trusted Sites

- **Extra Anti-Tracking** (`Off`, `On` for listed sites, or `All` sites) spoofs visibility/fullscreen properties, locks `outerWidth`/`outerHeight` to viewport dimensions, blocks telemetry events/inline handlers, and neutralizes `debugger` intervals.
- **Trusted Sites** disables fingerprint blending and page/input guards on listed domains and subdomains.

## Permissions

| Permission | Use |
| --- | --- |
| `storage` | Store settings, tab audio state, session seeds, and allowlists |
| `cookies` | Clear `cs_board*` session cookies when Inf Human Move is enabled |
| `tabs` | Enumerate tabs, read tab state, discard tabs, and focus tabs |
| `tabCapture` | Capture tab audio for the sound-control pipeline |
| `offscreen` | Host the Web Audio graph that the service worker cannot host |
| `scripting` | Dynamically register QOL, unlocker, automation, fingerprint, and protection scripts |
| `contextMenus` | Create extension action and tab context menus |
| `webNavigation` | Inspect top-level navigations, detect failed loads, and monitor background redirects |
| `notifications` | Show tab-action error notifications and release update alerts |
| `debugger` | Pause background execution for the experimental Tab Freeze feature |
| `alarms` | Schedule daily Bing Automate runs and periodic update checks |
| `downloads` | Download `.crx` or `.zip` release updates from Settings -> About |
| `*://*/*` host access | Apply protection, QOL, and tab-audio controls across web pages |

## Project Structure

```text
manifest.json                 MV3 manifest
background.js                 Service worker, dynamic script sync, and tab actions
popup/                        Toolbar popup UI and Sound Control / Bing Automate cards
settings/                     Settings UI, theme/color controls, backup, and update modal
offscreen/                    Web Audio capture and volume graph
protection/                   Unicode-domain warning and blocked-page bypass interstitials
content/
  fingerprint-shield.js       Main-world browser fingerprint guards
  main-guards.js              Main-world ClickFix, postMessage, and reverse-tabnab guards
  protection-guards.js        Isolated-world copy, form, paste, OAuth, blob, and link-swap guards
  extra-anti-tracking.js      Main-world visibility, fullscreen, bounds, and telemetry blocking
  qol-guards.js               Ctrl+S, Ctrl+D, and mouse side-button blockers
  youtube-controls.js         YouTube Shorts and watch seek/frame-step shortcuts
  auto-bypass.js              Paywall/block detection and RemovePaywall bypass banner
  bypass-rules-data.js        Shared block signatures and bypass URL helpers
  blur-unlocker.js            Blur overlay remover for Chessigma and Mobbin
  inf-human-move-main.js      Main-world hook for Chessigma human-move tracking
  inf-human-move-bridge.js    Isolated-world bridge for Inf Human Move cookie clearing
  spotify-unlocker.js         Spotify Premium overlay cleanup
  bing-automate.js            Bing search and Rewards automation runner
  fp-flags/, guard-flags/, qol-flags/
shared/
  punycode.js                 Local Punycode/domain inspection
  theme.css                   Shared light/dark/system theme tokens
  tools-registry.js           Tool metadata, defaults, and state normalization
  update-checker.js           GitHub Releases version check and asset URL builder
scripts/pack-release.mjs      Release ZIP and signed CRX3 packager
test/                         Manual test lab pages and Bun unit tests
icons/                        Extension icons
docs/                         Feature and architecture documentation
SpotifyPremiumRemover/        Independent legacy standalone extension
LICENSE                       Apache-2.0 license
```

Architecture and message flow: [docs/architecture.md](docs/architecture.md)

## Storage Behavior

- `chrome.storage.local` stores user settings, trusted/form-target lists, Bing automation runtime/meta, and update check cache.
- `chrome.storage.session` stores tab volume, mute/solo state, fingerprint session seed, ignored bypass domains, tracked automation tabs, and Unicode session allowlists.
- Browser restart clears session storage.

## Development Notes

- Edit source files and reload the unpacked extension from `chrome://extensions`.
- `background.js` is an ES module service worker.
- Run unit tests with `rtk bun test`.
- `SpotifyPremiumRemover/` is standalone and does not belong to the root `manifest.json`.

## License

Licensed under the [Apache License 2.0](LICENSE).
