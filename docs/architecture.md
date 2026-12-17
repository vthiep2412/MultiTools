# Architecture

`Multitools` is a Manifest V3 extension with a service worker, a popup, an options page, an offscreen document, warning/bypass pages, and dynamically registered content scripts.

## Runtime pieces

| Piece | Entry | Lifetime |
| --- | --- | --- |
| Service worker | `background.js` (`"type": "module"`) | Started on demand, killed when idle |
| Popup | `popup/popup.html` + `popup.js` | Open while the toolbar popup is visible |
| Options page | `settings/settings.html` + `settings.js` | Open while the tab is visible |
| Offscreen document | `offscreen/offscreen.html` + `offscreen.js` | Created on first capture, closed when idle |
| Warning page | `protection/unicode-warning.html` | Rendered in place of a flagged navigation |
| Bypass banner page | `protection/bypass-banner.html` | Rendered when a supported network error occurs |
| Dynamic content scripts | `content/*.js` | Registered and injected based on settings |

State lives in `chrome.storage`, never in service-worker globals, because the worker can terminate between messages.

- `chrome.storage.local` - user settings (`enabledTools`, `availableTools`, `qol`, `automation`, `protection`, `showExperimental`, `devMode`, `theme`, `primaryColor`) and runtime/update keys (`NON_SETTINGS_STORAGE_KEYS`).
- `chrome.storage.session` - per-tab audio config (`tabVolumes`), solo state (`soloState`), `fpSessionSeed`, `allowedUnicodeDomains`, `ignoredBypassDomains`, and `bingAutomationTabs`. Cleared on browser restart.

`shared/tools-registry.js` owns the settings schema: `TOOLS`, `DEFAULT_STATE`, `normalizeState`, `getState`, `saveState`, import/export helpers, and the theme controller. Reading state through `getState()` applies defaults without a migration.

## Audio pipeline

The popup sends messages to the worker, which configures tab capture and drives the Web Audio graph in the offscreen document.

```text
popup / user action
      |  SET_TAB_VOLUME | SET_TAB_AUDIO | FOCUS_AND_SET_AUDIO
      v
background.js -- chrome.tabCapture.getMediaStreamId() --> offscreen/offscreen.js
      |                                                      |
      |  START_CAPTURE { streamId, volume, mono }            |  MediaStreamSource
      |  UPDATE_VOLUME { volume, mono }                      |    -> mono node (optional)
      v                                                      |    -> GainNode
chrome.storage.session.tabVolumes                            |    -> limiter (above 100% only)
                                                             v
                                                     audioCtx.destination
```

Key behaviors:

- Capture requires a stream ID minted by `chrome.tabCapture.getMediaStreamId` for a tab the user has focused at least once in the session; otherwise the popup surfaces **Focus & Apply**.
- The limiter is a `DynamicsCompressorNode`. At or below 100% it is bypassed (threshold 0, knee 0, ratio 1); above 100% it engages (-1 dB threshold, 6 dB knee, 20:1 ratio, 2 ms attack, 80 ms release).
- Mono downmix sets the inline gain node to a single channel (`channelCount = 1`, `channelCountMode = 'explicit'`) before the volume stage. Switching it off restores `channelCount = 2` with `'max'`.
- Per-tab volume operations run sequentially through `enqueueTabVolume` so rapid slider updates cannot interleave read-modify-write on `tabVolumes`.
- Solo is stored as `{ ownerTabId, windowId, mutedTabIds }`. Enabling solo mutes other relevant tabs in the window; disabling it restores only the tabs it muted.
- When a tab is removed, discarded, or manually unmuted, the worker reconciles solo state so tabs are not left muted.
- `OFFSCREEN_STREAM_ENDED` notifies the worker when a capture stream ends, clearing the stored config and refreshing the badge.

## Badge and action icon

`updateActionBadge` reflects the active tab on the toolbar when `sound-control` is enabled: muted icon when Chrome-muted or gain is 0, percentage/MONO badge when altered, or count of other altered tabs in the window. A sequence counter (`badgeUpdateSeq`) discards stale async updates.

## Dynamic script registration

The worker serializes dynamic registrations through `enqueueQolSync`, `enqueueProtectionSync`, and `enqueueBingAutomationSync`:

- **QOL & Unlockers** - `spotify-unlocker` (`MAIN`), `chessigma-unlocker` and `mobbin-unlocker` (`content/blur-unlocker.js`, `ISOLATED`), `inf-human-move-main` (`MAIN`) + `inf-human-move-bridge` (`ISOLATED`), `qol-guards` (`ISOLATED`), `youtube-controls` (`ISOLATED`), and `auto-bypass` (`ISOLATED`).
- **Context menus** - `syncTabFreezeMenu` clears menus and always creates `open-settings` on `action`, plus `debug-freeze-this-tab` (**Freeze This Tab**) and `freeze-this-tab` (**Unload This Tab**) on `action` and `tab` (when supported) if enabled.
- **Protection** - `fingerprint-shield` (`MAIN`), `main-guards` (`MAIN`), `protection-guards` (`ISOLATED`), and `extra-anti-tracking` (`MAIN`, `On` allowlisted sites or `All` sites), all excluding `protectionAllowlist` domains.
- **Automation** - `bing-automate` (`content/bing-automate.js`) on `bing.com` and `rewards.bing.com` when `automation.bing.enabled` is true, plus daily scheduling via `chrome.alarms`.

## Navigation and redirect listeners

- `chrome.webNavigation.onBeforeNavigate` checks outermost-frame HTTP(S) navigations with `inspectUrlDomain(url)` from `shared/punycode.js` and redirects suspicious non-allowlisted domains to `protection/unicode-warning.html`. It also closes unexpected non-HTTP(S) popups opened by Bing automation.
- `chrome.webNavigation.onErrorOccurred` handles failed outermost-frame HTTP(S) loads when `qol.autoBypassBlocked` is enabled, redirecting silent errors to RemovePaywall or others to `protection/bypass-banner.html`.
- `chrome.webNavigation.onCommitted` and `onCompleted` track per-tab origins and queue `BG_TAB_REDIRECT_ALERT` when an inactive tab redirects cross-origin without user initiation.

## Message protocol

Messages are plain objects with a `type` field sent via `chrome.runtime.sendMessage`:

| Type | Direction | Purpose |
| --- | --- | --- |
| `GET_AUDIO_OVERVIEW` | popup -> worker | Active tab, other audible/altered tabs, solo owner |
| `GET_TAB_VOLUME` | popup -> worker | One tab's volume, mono flag, mute state |
| `SET_TAB_VOLUME` / `SET_TAB_AUDIO` | popup -> worker | Set gain and mono for a tab |
| `FOCUS_AND_SET_AUDIO` | popup -> worker | Focus the tab, then apply audio capture |
| `RESET_ALL_AUDIO` | popup -> worker | Restore altered tabs in window to 100%, release solo |
| `TOGGLE_SOLO` | popup -> worker | Enable or release solo for a tab |
| `TOGGLE_CHROME_MUTE` | popup -> worker | Toggle browser-level tab mute |
| `OFFSCREEN_STREAM_ENDED` | offscreen -> worker | Capture stream closed |
| `SYNC_QOL` / `SYNC_PROTECTION` / `SYNC_BING_AUTOMATION` | settings -> worker | Re-apply dynamic content scripts, menus, and alarms |
| `SET_SITE_TRUST` | popup / settings / guard -> worker | Add or remove a domain from `protectionAllowlist` |
| `ALLOW_FORM_TARGET` | protection guard -> worker | Permanently allow a source -> target form pair |
| `ALLOW_UNICODE_DOMAIN` | warning page -> worker | Session allow-list a decoded domain |
| `CLOSE_WARNING_TAB` | warning / banner / guard -> worker | Close the sender tab |
| `IGNORE_BYPASS_DOMAIN` | bypass banner -> worker | Session ignore a domain for auto-bypass |
| `CLEAR_CHESSIGMA_COOKIES` | inf-human-move bridge -> worker | Remove `cs_board*` cookies on Chessigma |
| `RUN_BING_AUTOMATION` / `STOP_BING_AUTOMATION` | popup -> worker | Start or stop Bing Automate |
| `RUN_BING_PAGE_TEST` | settings -> worker | Run Bing card automation on Earn or Dashboard (dev mode) |
| `GET_BING_AUTOMATION_TAB_ROLE` / `MARK_BING_SEED_DONE` / `OPEN_AUTOMATION_TAB` / `CLOSE_AUTOMATION_TAB` | bing-automate -> worker | Verify tracked Bing automation tab role, transition seed tab, open Rewards tabs, and close tracked tabs |
| `GET_UPDATE_STATUS` / `CHECK_FOR_UPDATES` | settings -> worker | Read cached update state or check GitHub Releases |
| `BG_TAB_REDIRECT_ALERT` | worker -> protection guard | Notify active tab of prior background redirect |
| `DISABLE_BLUR_UNLOCKER` | worker -> blur unlocker | Restore modified blur styles when toggled off |
| `START_CAPTURE` / `UPDATE_VOLUME` / `STOP_CAPTURE` | worker -> offscreen | Web Audio graph control |

## Adding a tool

1. Add an entry to `TOOLS` in `shared/tools-registry.js` with `id`, `name`, `description`, and `hiddenInPopup`.
2. Add any new settings fields to `DEFAULT_STATE` and `normalizeState` so existing installs receive defaults.
3. Render the tool in `popup/popup.js`. `hiddenInPopup: true` keeps a tool arrangeable in Settings without appearing in the popup.
4. Gate any background behavior on `state.enabledTools.includes('<id>')` inside `background.js` and re-sync on state change.
