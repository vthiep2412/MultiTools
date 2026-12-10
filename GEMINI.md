# Project Constraints

## Extension Stealth (Mandatory)

All content scripts, injected DOM nodes, and cross-world bridges must remain undetectable to website anti-bot, fingerprinting, and anti-extension scripts:

1. **Zero `MAIN`-world global leaks:** Never leave properties, branded names, or `Symbol.for(...)` keys on `window` / `globalThis` in `world: 'MAIN'` scripts (`Object.getOwnPropertyNames(window)` and `Object.getOwnPropertySymbols(window)` + `Symbol.keyFor` must not reveal extension state).
2. **Native-identical `MAIN`-world hooks:** Every patched method, getter, or setter in `world: 'MAIN'` must:
   - Mask `Function.prototype.toString` (chaining onto any existing `toString` wrapper).
   - Use concise object-method / accessor syntax so wrapped functions do not expose an own `.prototype` property.
   - Preserve native `.name` (`get <prop>`, `set <prop>`, or `<method>`).
   - Never clobber another extension script's masked property with an unmasked wrapper.
3. **Authenticated, non-static cross-world bridge:** Never use static `CustomEvent` names or trust unauthenticated `MAIN`-world events for config/decisions. Bootstrap per-document random event names and an auth token at `document_start`, and remove any temporary bootstrap attributes before page scripts run.
4. **Zero DOM signatures:**
   - Do not add branded `id`, `class`, or `data-*` attributes to page DOM elements; track injected `<style>` elements and modified nodes in `Set` / `Map` / `WeakMap` closures.
   - Mount any injected UI inside `attachShadow({ mode: 'closed' })` with unbranded host elements.
   - Randomize temporary element names (e.g. `iframe.name`) per session/page and restore any mutated page attributes (e.g. `anchor.target`) immediately after use.
5. **Prefer `ISOLATED` world:** Keep all scripts that do not need to patch page JS APIs in `world: 'ISOLATED'`, and avoid branded identifiers even in `ISOLATED`-world scripts.
