# Architecture

`Multitools` is a Manifest V3 extension with one service worker, one popup, one options page, one offscreen document, and two kinds of content injection.

## Runtime pieces

| Piece | Entry | Lifetime |
| --- | --- | --- |
| Service worker | `background.js` (`"type": "module"`) | Started on demand, killed when idle |
| Popup | `popup/popup.html` + `popup.js` | Open while the toolbar popup is visible |
| Options page | `settings/settings.html` + `settings.js` | Open while the tab is visible |
| Offscreen document | `offscreen/offscreen.html` + `offscreen.js` | Created on first capture, closed by Chrome when idle |
| Warning page | `protection/unicode-warning.html` | Rendered in place of a blocked navigation |
| Spotify content script | `content/spotify-unlocker.js` | Registered dynamically, runs on `https://open.spotify.com/*` |

State lives in `chrome.storage`, never in service-worker globals, because the worker can be torn down between any two messages.

- `chrome.storage.local` — user settings: enabled tools, tool order, QOL toggles, protection toggles, theme.
- `chrome.storage.session` — per-tab audio config (`tabVolumes`), solo state (`soloState`), and the Unicode allow-list (`allowedUnicodeDomains`). Cleared on browser restart.

`shared/tools-registry.js` owns the shape of that state: `TOOLS`, `DEFAULT_STATE`, `normalizeState`, `getState`, `saveState`, plus the theme controller. Reading state through `getState()` means new fields get defaults without a migration.

## Audio pipeline

The popup never touches audio. It sends a message, the worker configures capture, and the offscreen document holds the Web Audio graph.

```
popup / user action
      │  SET_TAB_VOLUME | SET_TAB_AUDIO | FOCUS_AND_SET_AUDIO
      ▼
background.js ── chrome.tabCapture.getMediaStreamId() ──▶ offscreen/offscreen.js
      │                                                      │
      │  START_CAPTURE { streamId, volume, mono }            │  MediaStreamSource
      │  UPDATE_VOLUME { volume, mono }                      │    → mono node (optional)
      ▼                                                      │    → GainNode
chrome.storage.session.tabVolumes                            │    → limiter (above 100% only)
                                                             ▼
                                                     audioCtx.destination
```

Details that matter:

- Capture needs a stream ID minted by `chrome.tabCapture.getMediaStreamId` for a specific tab. Chrome only allows that for a tab the user has focused at least once in the current session, which is why the popup surfaces **Focus & Apply** instead of failing silently.
- The limiter is a `DynamicsCompressorNode`. At or below 100% it is neutralized (threshold 0, knee 0, ratio 1); above 100% it engages with a −1 dB threshold, 6 dB knee, 20:1 ratio, 2 ms attack, 80 ms release. That keeps boosted audio loud without hard clipping.
- Mono downmix is done by forcing the inline gain node to a single channel (`channelCount = 1`, `channelCountMode = 'explicit'`), so stereo content is summed before the volume stage. Switching it off restores `channelCount = 2` with `'max'`.
- Per-tab volume operations run through a promise queue (`enqueueTabVolume`) so rapid slider drags cannot interleave read-modify-write on `tabVolumes`.
- Solo is stored as `{ ownerTabId, windowId, mutedTabIds }`. Enabling solo mutes every other relevant tab; disabling it restores exactly the tabs it muted, including partially-altered volumes.
- When a tab is removed, discarded, or unmuted by the user, the worker reconciles solo state so a stale owner cannot leave tabs muted forever.
- `OFFSCREEN_STREAM_ENDED` is the offscreen document telling the worker that a stream died (tab closed, capture revoked). The worker clears the stored config and refreshes the badge.

## Badge and action icon

`updateActionBadge` reflects the active tab on the toolbar: muted icon when the tab is Chrome-muted or its gain is 0, otherwise a percentage badge when the volume is not 100%. A sequence counter (`badgeUpdateSeq`) discards stale async results when tabs change quickly.

## QOL registration

- **Spotify Unlocker** — `chrome.scripting.registerContentScripts` registers id `spotify-unlocker` with `matches: ['https://open.spotify.com/*']`, `runAt: 'document_start'`, and `world: 'MAIN'`. Toggling also injects the same file into already-open Spotify tabs, and on disable injects a call to `window.__multitoolsSpotifyUnlocker.disable()` so open players return to normal. The toggle is applied at startup and on change through `enqueueQolSync`, which serializes calls with `qolSyncQueue`.
- **Tab Freeze** — `syncTabFreezeMenu` clears all context menus and recreates one item, id `freeze-this-tab`, title **Unload This Tab**, on `action` and (when supported) `tab` contexts. `chrome.contextMenus.ContextType.TAB` is feature-detected because not every Chromium build exposes it.

## Navigation guard

`chrome.webNavigation.onBeforeNavigate` fires for top-level, outermost-frame HTTP(S) navigations. The handler:

1. Reads state and bails if `protection.unicodeDomainWarning` is off.
2. Calls `inspectUrlDomain(url)` from `shared/punycode.js`.
3. Bails if the result is not suspicious or the decoded domain is already allow-listed.
4. Rewrites the tab to `protection/unicode-warning.html?target=…&current=…&actual=…&reasons=…`.

`shared/punycode.js` implements the RFC 3492 decoder locally, so no network resolution is involved. It flags bidirectional control characters, right-to-left script mixed into a left-to-right label, and non-ASCII labels that decode to a different display form.

## Message protocol

Messages are plain objects with a `type` field, sent via `chrome.runtime.sendMessage` and handled in the worker's `onMessage` listener.

| Type | Direction | Purpose |
| --- | --- | --- |
| `GET_AUDIO_OVERVIEW` | popup → worker | Active tab, other audible/altered tabs, solo owner |
| `GET_TAB_VOLUME` | popup → worker | One tab's volume, mono flag, mute state |
| `SET_TAB_VOLUME` / `SET_TAB_AUDIO` | popup → worker | Set gain and mono for a tab |
| `FOCUS_AND_SET_AUDIO` | popup → worker | Focus the tab, then apply, for tabs not yet capturable |
| `RESET_ALL_AUDIO` | popup → worker | Restore every tab to 100%, clear solo |
| `TOGGLE_SOLO` | popup → worker | Enable or release solo for a tab |
| `TOGGLE_CHROME_MUTE` | popup → worker | Toggle the browser-level tab mute |
| `OFFSCREEN_STREAM_ENDED` | offscreen → worker | Capture stream closed |
| `SYNC_QOL` | settings → worker | Re-apply Spotify registration and context menu |
| `ALLOW_UNICODE_DOMAIN` | warning page → worker | Session allow-list a decoded domain |
| `CLOSE_WARNING_TAB` | warning page → worker | Close the current tab |
| `START_CAPTURE` / `UPDATE_VOLUME` / `STOP_CAPTURE` | worker → offscreen | Web Audio graph control |

## Adding a tool

1. Add an entry to `TOOLS` in `shared/tools-registry.js` with `id`, `name`, `description`, and `hiddenInPopup`.
2. Add any new settings fields to `DEFAULT_STATE` and `normalizeState` so existing installs pick up defaults.
3. Render the tool in `popup/popup.js`. `hiddenInPopup: true` keeps a tool arrangeable in Settings without appearing in the popup.
4. If the tool needs a background behaviour, gate it on `state.enabledTools.includes('<id>')` inside the worker and re-run the sync on state change.
