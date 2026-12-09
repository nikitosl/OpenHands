# F01 — API key screen and app frame

What a user sees around the normal app shell. There is no onboarding flow or
telemetry consent: a local launch opens straight into the app. In public mode
a browser with no stored key (or a stored key the server now rejects) gets a
full-screen API-key screen instead of the app. Unknown routes render an in-app
"Page not found" page inside the app shell, and the tab title follows the open
conversation or app page.

Source: `src/root.tsx`, `src/components/features/backends/api-key-entry-screen.tsx`, `src/routes/root-layout.tsx`, `src/routes/not-found.tsx`, `src/hooks/use-app-title.ts`.

Server: F18.

## Sub-features

- `F01.api-key-entry`: in public mode with no usable key (no key stored yet, the last backend removed, or a stored key the server now rejects), a full-screen "Add a backend" card appears. The host is read-only and set to the origin, and Connect stays disabled until the name and key are filled. A wrong key shows "Invalid API key. Please check the key and try again." The right key opens the app shell, which survives a reload.
- `F01.route-error-boundary`: an unknown URL renders a "Page not found" page inside the app shell, with the sidebar and a **Home** link back to `/`, and logs no page errors.
- `F01.document-title`: the tab title is `OpenHands`. On a conversation it is `<status emoji> <conversation title> | OpenHands`; on an enabled Canvas app page it is `<page title> | OpenHands` (F20.page-render).
- `F01.bootstrap-loading`: a centered spinner card shows while `/server_info` loads (transient, not-run).

## How to get to it (user POV)

- Public mode: `control-openhands launch --new --public` serves the UI without the injected key, so the first paint is the API-key screen. It also appears after removing the last backend under backend selector → Manage backends (see F25), or when the server's key changes under a stored one.
- Not-found page: any unknown direct URL, such as `/this-route-does-not-exist`. Its **Home** button returns to `/`.
- There is no command-menu entry or keyboard shortcut for the API-key screen.

## Driving it with control-openhands

Preconditions:

- A fresh run you launched yourself: `control-openhands launch --new` (local) or `control-openhands launch --new --public`, then `export OH_VERIFY_RUN=<run from the launch JSON>` and `control-openhands doctor`.
- Local and public mode need separate runs. Stop each one with `control-openhands stop` when done.
- Desktop viewport unless stated.

Local run (`launch --new`):

- **Tab title (`F01.document-title`).** On `/` run `control-openhands browser url`; `title` is `OpenHands`. `control-openhands browser eval 'document.title'` reads `OpenHands` on the not-found page and, at phone width, on `/` and `/settings/app` too. On `/conversations/<id>` (after a reload, once the title is generated) the title is `<emoji> <conversation title> | OpenHands`, for example `✅ … | OpenHands` for a finished conversation. A local conversation with no generated title (an empty one from the sidebar picker) shows its fallback name, `<emoji> Conversation <first 5 id characters> | OpenHands`. App pages are checked in F20's Render the page bullet: `Hello from an extension | OpenHands`, back to `OpenHands` after leaving.
- **Error page (`F01.route-error-boundary`).** Run `control-openhands browser errors --clear`, `control-openhands browser goto /this-route-does-not-exist` and `control-openhands browser snapshot 'testid=not-found-screen'`. It shows `heading "Page not found"`, the paragraph `This address does not match any page. Check the URL, or go back to the home page.` and `link "Home"` (`/url: /`). `control-openhands browser count 'aside[data-collapsed]'` is `1`: the sidebar stays. `control-openhands browser screenshot --feature F01.route-error-boundary --name not-found` shows the message and the Home button centered beside the sidebar. `control-openhands browser errors --app-only` reports `pageErrors` `0` and `appErrors` `0`. Run `control-openhands browser click 'testid=not-found-home-link' --expect-url '/$'`; `control-openhands browser count 'testid=home-screen'` is `1`.

Public run (`launch --new --public`):

- **API-key screen first (`F01.api-key-entry`).** Run `control-openhands browser goto /` and `control-openhands browser wait 'testid=api-key-entry-screen'`. After `sleep 12`, `control-openhands browser toasts --history` is `[]`: the screen raises no error toast. Run `control-openhands browser reload`, `control-openhands browser wait 'testid=api-key-entry-screen'`, `sleep 12` and `control-openhands browser toasts --history` again: still `[]` when the API-key screen is the first paint (the toast these checks guard against reads `No backend is configured.`; `control-openhands browser count 'text=No backend is configured'` is `0`). Run `control-openhands browser value 'testid=api-key-entry-host'` (the origin; the field is disabled) and `control-openhands browser enabled 'testid=api-key-entry-submit'` (`false`). Fill only the key with `control-openhands browser fill 'testid=api-key-entry-api-key' qa-wrong-key`; `enabled` is still `false` because Host Name is required. Run `control-openhands browser fill 'testid=api-key-entry-name' 'QA Public'` (`enabled` turns `true`), `control-openhands browser click 'testid=api-key-entry-submit'` and `control-openhands browser text 'testid=api-key-entry-status'`. It reads `Invalid API key. Please check the key and try again.`, the screen stays, and `control-openhands browser screenshot --feature F01.api-key-entry --name wrong-key` shows the red line above Connect. While the screen is still up, run `control-openhands browser viewport phone` and `control-openhands browser bbox 'testid=api-key-entry-form'`. It gives `insideViewport` `true` and `pageHorizontalOverflow` `false`. Return with `control-openhands browser viewport desktop`.
- **Connect (`F01.api-key-entry`).** Run `control-openhands browser fill 'testid=api-key-entry-name' 'QA Public'`, `control-openhands browser fill 'testid=api-key-entry-api-key' --value-file "$OH_VERIFY_RUN/private/session-key"`, `control-openhands browser click 'testid=api-key-entry-submit'` and `control-openhands browser wait 'testid=api-key-entry-screen' --state detached`. `testid=root-layout` is shown and `control-openhands browser snapshot 'testid=backend-selector'` shows `combobox "QA Public"`. After `control-openhands browser reload`, `testid=api-key-entry-screen` counts `0` and `testid=root-layout` counts `1`.
- **Last backend removed (`F01.api-key-entry`).** Run `control-openhands browser click 'testid=backend-selector'`, `control-openhands browser click 'testid=manage-backends-menu-item'`, `control-openhands browser click 'testid=manage-backends-remove-Local'` and `control-openhands browser click 'testid=confirmation-modal >> testid=confirm-button'`. `control-openhands browser wait 'testid=api-key-entry-screen'` succeeds. Restore with the Connect recipe above.
- **Stale key re-prompt (`F01.api-key-entry`).** Run `control-openhands restart --rotate-key` (`rotatedKey` `true`), then `control-openhands browser reload` and `control-openhands browser wait 'testid=api-key-entry-screen'`; `testid=root-layout` counts `0`. Connect again as above with the new `$OH_VERIFY_RUN/private/session-key`. After a reload, `testid=root-layout` counts `1`, and `control-openhands browser eval "JSON.parse(localStorage.getItem('openhands-backends')).length"` is `1`, so no duplicate backend is added.

Not reachable locally:

- **Bootstrap spinner (`F01.bootstrap-loading`).** Blocked on the 2026-10-09 run: the agent attempted a fresh first paint, but the spinner lasted under a second on the healthy stack; slowing `/server_info` would require request interception rather than the real service response.

## Gotchas

- `control-openhands login` passes the API-key screen and names the backend `Local` when Host Name is empty (also after `restart --rotate-key`, with no duplicate backend). Use it when the screen is only in the way. To check the screen itself (the disabled Connect, the wrong-key line, a chosen name), use the explicit fills above.
- The tab title prefixes a status emoji to the stored title. A generated title that already starts with an emoji therefore shows twice (`✅ ✅ Reply hello without tools | OpenHands`). Right after launch the title is `Conversation <id prefix>` until a reload picks up the generated one.
- `browser toasts --history` lists every status or alert text (toasts and alert banners) seen since the page loaded, including success toasts and progress lines such as `Checking your backend connection…`. Read it on a page that has just loaded (or reloaded) to check that no error toast appeared. A page with a standing banner never reads `[]`: the app shell of a backend with no LLM lists the `Your LLM isn't set up yet` alert.
