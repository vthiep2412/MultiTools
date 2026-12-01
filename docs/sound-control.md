# Sound Control

Per-tab volume from 0% to 200%, with optional mono downmix and a solo mode that silences everything else.

## How to use it

Open the toolbar popup. The **Sound Control** card shows two groups:

- **Current** — the active tab in the focused window.
- **Other pages** — tabs that are audible, muted in Chrome, or have a non-default volume or mono setting.

Click a tab row to expand its editor, or use the quick controls inline.

### Controls

| Control | Behaviour |
| --- | --- |
| Volume slider | 0–200, step 1. Keyboard arrows work when focused. Scroll wheel moves ±5%. Double-click resets to 100%. |
| Percentage badge | Click to type an exact value between 0 and 200. |
| `0%` / `100%` / `200%` | Presets for mute, default, and maximum boost. |
| `Mono` | Forces a single output channel. The badge appends `· Mono`. |
| `Solo` / `Unsolo` | Mutes every other audible or altered tab in the window. Solo is disabled when no other tab qualifies. |
| Speaker icon | Toggles Chrome's own tab mute, independent of the gain setting. The gain config is preserved. |
| `Reset All` | Appears when any tab is altered or solo is active. Restores every tab to 100%, mono off, solo released. |

The popup stays in sync with itself: changes made in one row refresh the others, and the popup listens for `chrome.storage.session` changes plus tab update/removal events.

## Why "Focus & Apply" appears

`chrome.tabCapture.getMediaStreamId()` requires the target tab to have been the active tab at least once. If the popup is opened over a tab Chrome has never let the extension capture, the first volume change returns `CAPTURE_NEEDS_FOCUS` and the card shows a **Focus & Apply** button.

Clicking it focuses the tab, then applies the pending volume. After that the capture stays attached until the tab closes, is discarded, or the stream ends.

A one-time focus is the only friction. There is no prompt, no permission dialog, and no capture indicator beyond Chrome's standard tab-capture icon.

## Error states

- **Browser internal pages cannot be audio-captured.** Shown for `chrome:`, `chrome-extension:`, `edge:`, `about:`, `devtools:`, and `view-source:` URLs. The controls are disabled for those tabs.
- **Stream ended.** When a captured tab closes, unloads, or loses its stream, the offscreen document reports `OFFSCREEN_STREAM_ENDED`. The worker clears the stored config and refreshes the badge.

## How 200% works without pitch shift

The audio is never resampled. Chrome captures the tab's media stream, the offscreen document constructs a Web Audio graph:

```
MediaStreamSource → gain (channel count 1 or 2) → GainNode → DynamicsCompressor → destination
```

- Volume is applied as linear gain: `volume / 100`, so 200% is a gain of 2.0.
- Gain changes are applied with `setTargetAtTime(value, now, 0.015)` to avoid zipper noise while dragging.
- Above 100% a limiter engages: threshold −1 dB, knee 6 dB, ratio 20:1, attack 2 ms, release 80 ms. At or below 100% the compressor is neutralized (threshold 0, knee 0, ratio 1) so normal playback is untouched.

Boosted audio is therefore louder and softly limited rather than clipped. Extremely loud source material will still sound compressed at 200%; that is the limiter working as intended.

## Solo mode

Solo state is stored as `{ ownerTabId, windowId, mutedTabIds }` in `chrome.storage.session`.

- Enabling solo on tab A mutes every other audible or altered tab in the window and records the exact IDs it muted.
- Releasing solo restores those tabs and clears the record. Tabs you muted yourself before solo are untouched.
- If the owner tab closes or is discarded, solo is released automatically.
- If a solo-muted tab is unmuted by you in Chrome's UI, it is removed from the record so a later release cannot re-mute it.

Solo is per-window in effect (the popup only offers tabs from the focused window), but the stored state is global to the browser session.

## Persistence

Tab volume, mono, and solo live in `chrome.storage.session`. They survive service-worker restarts but not browser restarts. That is deliberate: a remembered 200% boost on the next launch is a support problem, not a feature.

## Limitations

- Capture is one stream per tab; there is no mixing across tabs.
- Chrome's tab-capture icon appears while a tab is captured. It cannot be suppressed.
- A tab playing audio in a cross-origin iframe is captured as a whole; per-frame control is not possible.
- Volume changes apply to the tab's audio output only. System volume and other applications are unaffected.
- 0% is a gain of zero, not Chrome's mute. The Chrome mute button stays independent so you can distinguish "muted by gain" from "muted by browser".
