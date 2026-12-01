# Tab Freeze / Unload

A context menu item that drops an unused tab out of memory while keeping it in the tab strip.

Chrome calls this **discarding**. The tab's renderer is destroyed, memory is released, and selecting the tab reloads it from its URL.

## Enable it

Settings → QOL → **Tab Freeze / Unload**. Off by default; enable it to create the menu item.

When enabled, the worker creates one context menu item, **Unload This Tab**, shown on tab right-click and on the extension action icon. Turning the setting off clears all extension context menus.

## Use it

Right-click the tab (or the toolbar icon) and choose **Unload This Tab**.

What happens:

1. If the target tab is the active tab, the worker activates a nearby tab first. Preference order: the next non-discarded tab to the right, then any non-discarded tab, then the first tab in the window. Discarding the active tab is allowed by Chrome, but switching first avoids a visible blank flash. If the window has only one tab, the operation aborts.
2. The worker replaces the tab's favicon with a generated "unloaded" icon: the site icon at 45% opacity with a blue dot in the bottom-right corner. If the favicon cannot be fetched within one second, a grey circle is drawn instead.
3. `chrome.tabs.discard(tabId)` runs. The favicon injection and snapshot are given 350 ms, capped at 1.5 s total, so a blocked injection cannot stall the discard.
4. The tab reloads on next activation.

The blue dot is drawn from a canvas at 16–64 px depending on the source favicon size, so it stays legible in the tab strip.

## What it does not do

- It does not close tabs and does not delete history.
- It does not restore scroll position or form state. Chrome reloads the URL; anything held only in the page's memory is gone.
- It does not run on non-HTTP(S) tabs. `chrome://`, `edge://`, extension pages, and `about:` URLs are skipped before any favicon work.

## When discard is refused

`chrome.tabs.discard` rejects for protected and system tabs, pinned tabs in some configurations, tabs with an active modal or capture, and tabs Chrome itself considers ineligible. The worker catches the rejection and leaves the tab intact. There is no error dialog.

Chrome may also auto-discard tabs on its own under memory pressure. The unloaded icon is only added by this extension; tabs Chrome discards on its own keep their normal favicon.

## Interaction with Sound Control

When a tab is discarded, `handleTabUpdatedAudioSync` sees `changeInfo.discarded === true` and stops that tab's audio pipeline. The stored volume config is removed, so the tab starts at 100% after reload. A discarded solo owner also releases solo via the tab-removal cleanup path.

## Configuration

| Setting | Storage | Default |
| --- | --- | --- |
| `qol.tabFreezeMenu` | `chrome.storage.local` | `false` |

Changing the toggle sends `SYNC_QOL`, which removes existing menus and recreates the item only if the setting is still on. `chrome.contextMenus.ContextType.TAB` is feature-detected; browsers without it still get the item on the action icon.
