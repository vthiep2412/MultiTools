# Unicode Domain Warning

A full-page warning shown before you open a domain whose browser encoding can hide its real name.

Homograph attacks use characters that look like Latin letters: `apple.com` spelled with a Cyrillic `a` (`U+0430`), or a right-to-left override that makes `evil.com` display as `moc.elive`. Chrome renders these as Punycode (`xn--...`) or, in some cases, as readable Unicode. This guard decodes the hostname locally and stops the navigation when the result looks disguised.

## Enable it

Settings -> Protection -> **Unicode Domain Warning**. On by default.

The setting is `protection.unicodeDomainWarning` in `chrome.storage.local`.

## What counts as suspicious

`inspectUrlDomain()` in `shared/punycode.js` inspects the URL and records a reason for each match:

| Reason | Trigger |
| --- | --- |
| `Punycode (IDN) domain` | Any hostname label starts with `xn--` |
| `Non-ASCII Unicode characters in domain` | Non-ASCII characters in the raw hostname or in the decoded hostname |
| `Right-to-left or bidirectional Unicode detected` | Bidi control characters (`U+061C`, `U+200E`, `U+200F`, `U+202A`-`U+202E`, `U+2066`-`U+2069`) anywhere in the URL, or RTL script characters (`U+0590`-`U+08FF`, `U+FB1D`-`U+FDFF`, `U+FE70`-`U+FEFF`) in the decoded hostname |

Decoding is a local implementation of RFC 3492. No DNS lookup and no network request is involved, so the check still runs offline and cannot leak the URL to a third party.

## When it fires

The worker listens on `chrome.webNavigation.onBeforeNavigate` and acts only when all of these hold:

- The navigation is in the outermost frame (`frameId === 0`, and `frameType` is absent or `outermost_frame`).
- The URL scheme is `http` or `https`.
- The protection toggle is on.
- The inspection returns at least one reason.
- The raw hostname is not already in the session allow-list.

The tab is then replaced with `protection/unicode-warning.html` and four query parameters: `target` (the original URL), `current` (the decoded display form), `actual` (the raw Punycode hostname), and `reasons`.

## The warning page

- **Current domain** - the decoded form: Punycode expanded and bidi controls stripped.
- **Actual domain** - the raw hostname from the URL, lowercased.
- **Reason pill** - why it was flagged.
- **Close Tab** - closes the tab.
- **Enter** - opens a confirmation modal naming the raw domain. **Go Back** cancels; **Confirm & Enter** allow-lists the domain for the session and navigates to the original URL.

`Enter` is disabled when the target is not a valid HTTP(S) URL. The tab is closed through the worker (`CLOSE_WARNING_TAB`), falling back to `window.close()` if messaging fails.

## The allow-list

Confirming entry writes the raw hostname to `chrome.storage.session` under `allowedUnicodeDomains`. It is:

- **Session-scoped** - cleared when the browser restarts.
- **Per exact hostname** - allowing `xn--80ak6aa92e.com` does not allow any other Punycode domain, and does not cover subdomains.
- **Not revocable from the UI** - there is no list or remove button. Restart the browser to clear it.

## Limitations

- Only top-level `http`/`https` navigations are checked. Iframes, subresources, `chrome://` pages, extension pages, and `file://` URLs are not.
- Only detected patterns are caught. A pure-ASCII lookalike such as `paypa1.com` or `rnicrosoft.com` has nothing to decode, so it passes.
- Pages already open when you enable the toggle are not re-inspected. The next navigation is.
- The allow-list is keyed by hostname only, not by path, port, or scheme.
- A full-page redirect to the flagged URL is still caught, because it is another top-level navigation. History API route changes inside an already-loaded page are not.
- Zone identifiers and non-standard host formats are not specifically handled beyond what the URL parser produces.
