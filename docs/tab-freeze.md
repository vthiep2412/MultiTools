# Tab Unload & Freeze

Context menu actions that drop an unused tab out of memory (**Unload This Tab**) or pause background execution (**Freeze This Tab**) while keeping the tab in the tab strip.

Chrome calls unloading **discarding**: the tab's renderer is destroyed, memory is released, and selecting the tab reloads it from its URL. **Tab Freeze** (experimental) uses the Chrome Debugger `Page.setWebLifecycleState` command to pause scripts without unloading RAM, and automatically unfreezes when you switch back to the tab.

## Enable it

Settings -> QOL:

- **Tab Unload** (`qol.tabFreezeMenu`) - off by default; creates **Unload This Tab** on tab right-click and on the extension action icon.
- **Tab Freeze** (`qol.tabDebugFreezeMenu`, shown when **Show Experimental Features** is enabled) - off by default; creates **Freeze This Tab** on tab right-click and on the extension action icon.

Turning these settings off recreates only the default **Open Settings** action menu item.

## Use it

Right-click the tab (or the toolbar icon) and choose **Unload This Tab** or **Freeze This Tab**.

What happens for **Unload This Tab**:

1. If the target tab is active, the worker switches to another tab first (next non-discarded tab to the right, any non-discarded tab, or the first tab in the window). If the window has only one tab, the operation aborts and shows an error notification.
2. The worker replaces the tab's favicon with a generated unloaded icon: the site icon at 45% opacity with a blue dot in the bottom-right corner. If the favicon cannot be fetched within one second, a grey circle is drawn instead.
3. `chrome.tabs.discard(tabId)` runs. The favicon injection and snapshot are given 350 ms, capped at 1.5 s total, so a blocked injection cannot stall the discard.
4. The tab reloads on next activation.

What happens for **Freeze This Tab**:

1. Switches away from the tab if active (aborting with a notification if it is the only open tab or already unloaded).
2. Prepends `[Frozen] ` to the page title and sets a purple-dot favicon.
3. Attaches `chrome.debugger` (`1.3`) and sets `Page.setWebLifecycleState` to `frozen`.
4. Restores `active` state, detaches the debugger, and restores the original title and favicon when the tab is activated, navigated, or focused.

The indicator dot is drawn from a canvas at 16-64 px depending on the source favicon size so it stays legible in the tab strip.

## What it does not do

- It does not close tabs and does not delete history.
- **Unload This Tab** does not restore scroll position or in-memory form state; Chrome reloads the URL on activation.
- Favicon/title marking does not run on non-HTTP(S) tabs (`chrome://`, `edge://`, extension pages, `about:` URLs).

## When actions fail

`chrome.tabs.discard` and `chrome.debugger.attach` can reject on protected/system pages, pinned or captured tabs, or already-attached targets. The worker catches failures, cleans up temporary freeze markers, and displays a browser notification via `chrome.notifications.create`.

Chrome may also auto-discard tabs under memory pressure; those tabs keep their normal favicon.

## Interaction with Sound Control

When a tab is discarded, `handleTabUpdatedAudioSync` sees `changeInfo.discarded === true` and stops that tab's audio pipeline. The stored volume config is removed, so the tab starts at 100% after reload. A discarded solo owner also releases solo via the tab-removal cleanup path.

## Configuration

| Setting | Storage | Default |
| --- | --- | --- |
| `qol.tabFreezeMenu` | `chrome.storage.local` | `false` |
| `qol.tabDebugFreezeMenu` | `chrome.storage.local` | `false` |

Changing either toggle sends `SYNC_QOL`, which removes existing menus, creates `Open Settings`, and creates the enabled tab menu items. `chrome.contextMenus.ContextType.TAB` is feature-detected; browsers without it still get the items on the action icon.
