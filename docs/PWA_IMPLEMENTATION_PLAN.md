# SmartSBA PWA Implementation Plan

## Goal

Make SmartSBA installable and useful during connectivity loss. Offline use is **read-only** and limited to dashboards and records the signed-in user has previously viewed. Users cannot create, edit, delete, submit, or queue changes while offline. When connectivity is lost on a data-entry page, tell the user that internet access is required to continue.

## Current state

The working tree already contains an initial PWA implementation:

- `src/app/manifest.ts` and `public/icons/` define the manifest and app icons.
- `src/components/providers/pwa-service-worker.tsx` registers the worker and offers a user-confirmed update.
- `public/sw.js` caches only `/offline.html` and shows it when a navigation request fails. It does not cache private app pages or data.
- `src/app/install/page.tsx` describes installation and the current offline limitation.
- `src/components/providers/online-status-provider.tsx` detects connectivity, shows offline status, and attempts to make form-based pages read-only.
- `tests/service-worker.test.ts` and form-draft tests exist, but the PWA behavior still needs browser-level verification.

This is an installable PWA foundation, not yet offline access to previously viewed dashboards or records. Also review the current read-only enforcement: it disables form fields and submit buttons, but custom mutation controls outside forms may still be active. The offline dialog and banner should be checked for correct behavior on entry pages, read-only pages, and route changes.

## Decisions and boundaries

- **Offline scope:** dashboards and records the user has previously viewed. Start with an explicit route and data allowlist; do not attempt to make every route work offline.
- **Data policy:** no offline mutations, queued writes, or background synchronization.
- **Privacy:** never cache authenticated HTML, Next.js RSC payloads, API responses, or Supabase responses wholesale in the service worker Cache API. Store only explicitly approved data snapshots in an app-managed local store, scoped to the authenticated user, role, and school. Offline snapshots are unavailable once the locally persisted Supabase session expiry passes; revocation still requires reconnecting because it cannot be checked offline.
- **Freshness:** show when cached information was last refreshed. Treat it as potentially stale and never present cached data as live.
- **Retention:** set a documented expiry and size limit. Clear local snapshots on logout, account change, school/tenant change, or explicit cache clearing.
- **Network requirement:** service workers require a secure context in production (HTTPS, except localhost during development).

## Phased implementation

### 1. Stabilize and define the online/offline contract

- Review the uncommitted PWA changes separately from the form-autosave changes; keep their commits independent.
- Define the initial offline route/data allowlist by role. Include only dashboards and record views that have clear read-only behavior.
- Refine connection state messaging: keep the current screen visible when possible, show a non-blocking offline status on read-only screens, and show a clear prompt when connectivity drops during data entry.
- Enforce read-only behavior for every mutation path, including form submits, `type="button"` action handlers, server actions, and destructive controls. Preserve field values while offline and re-enable actions after connectivity returns.
- Ensure autosave does not imply offline saving: queued network saves should not run offline, and the UI must explain if unsaved work could not be persisted.

**Exit criteria:** users can continue viewing the already-rendered page after disconnection; entry pages prompt them; no mutation action can run offline; reconnect restores online behavior without losing the entered values still held in the page.

### 2. Add a private, bounded offline snapshot store

- Use IndexedDB (or a small maintained wrapper if the project chooses to add one) for approved normalized dashboard and record snapshots. Do not use the service worker cache for private user data.
- Include owner identity, role, school identity, resource type/id, schema version, session expiry, and `cachedAt` metadata with every snapshot.
- Save snapshots only after successful authenticated online reads. Do not persist secrets, session tokens, privileged credentials, or data outside the allowlist.
- Set retention and capacity limits, and evict expired/least-recently-viewed entries.
- Clear snapshots on sign-out, user or school switch, and an explicit “Clear offline data” action. Handle IndexedDB unavailable/quota errors without breaking online use.

**Exit criteria:** local data cannot cross user or school boundaries, expired data is removed, storage failures degrade safely, and cached content carries a visible last-updated time.

### 3. Render approved views from snapshots while offline

- Add an offline data access path for each approved dashboard/record view. Prefer rendering a purpose-built read-only snapshot view over trying to replay cached Next.js server-rendered pages.
- On connectivity loss, keep the current view usable from its in-memory data and make its controls read-only.
- On a reload or a previously visited route while offline, render the matching local snapshot where available. If none exists, show the static offline page with a clear explanation.
- Clearly label stale data and provide a retry/refresh action that is available only when online.
- Do not treat the worker’s generic navigation fallback as evidence that application data is available offline.

**Exit criteria:** a user can disconnect, reload, and revisit an approved previously viewed dashboard/record and see its last saved snapshot; unvisited or unsupported routes show an honest offline fallback.

### 4. Complete service-worker lifecycle and install experience

- Confirm `/manifest.webmanifest`, icons, scope, theme color, and standalone launch behavior across supported browsers/devices.
- Review worker scope and middleware behavior so the worker script, manifest, offline page, and required icons are served correctly without unwanted auth redirects.
- Keep the current explicit update prompt; verify waiting-worker updates, user deferral, activation, and reload behavior. Version and clean only SmartSBA-owned static caches.
- Provide practical install guidance for supported platforms. Treat browser-native install prompts as optional because support differs by browser.
- Confirm the app works when installed and opened directly to supported routes.

**Exit criteria:** install succeeds on the supported browser matrix, app identity/assets render correctly, and worker updates do not silently discard a user’s current work.

### 5. Verify security, reliability, and release readiness

- Cover worker behavior for online navigation, offline fallback, non-GET requests, API requests, same-origin checks, and cache cleanup.
- Cover offline data isolation, expiry, logout/account switch cleanup, missing snapshots, quota errors, stale labels, and read-only enforcement.
- Manually verify real browser behavior: install, disconnect while viewing, disconnect while entering data, reload offline, navigate to cached and uncached routes, reconnect, and accept/defer an update.
- Check keyboard and screen-reader access for connection status and data-entry warnings; ensure the prompt does not trap users on non-entry screens.
- Verify production HTTPS and deploy the worker only after the offline snapshot policy and route allowlist are reviewed.

**Exit criteria:** supported browsers pass the install/offline/update flows; no private response is cached by the service worker; offline mutations are blocked; cached data is correctly scoped, labeled, and cleared.

## Recommended initial delivery

Deliver the foundation and safe offline read-only behavior in two milestones:

1. Stabilize the current manifest/worker/status behavior and enforce view-only mode consistently.
2. Add snapshots for a small approved set of high-value dashboards and records, then expand the allowlist only after privacy and role behavior are verified.

This avoids claiming that every SmartSBA screen works offline before its data model and access rules have been designed for local storage.

## Remaining decisions and release checks

- Review the initial route allowlist against each role’s actual data and school access rules.
- Confirm the seven-day retention and 50 MB / 200 view limits against device storage and representative record sizes.
- Decide whether the plain-text offline presentation is acceptable for the first release or should be replaced by route-specific read-only layouts before release.
- Run the browser/device checks in phase 5 and confirm production HTTPS before release.

## Implementation progress

- **Phase 1 — online/offline contract:** implemented a view-only banner, data-entry prompt with a “Continue viewing” action, disabled native controls, blocked form submission, and blocked custom button/menuitem actions while offline. Browser verification remains pending.
- **Phase 2 — local snapshots:** added an IndexedDB store scoped by user, role, and school, a seven-day TTL, 50 MB / 200 snapshot bounds, account/school/role-change cleanup, logout cleanup, and clear-data controls. Snapshots contain rendered plain text only, not HTML or network responses.
- **Phase 3 — offline views:** added a route allowlist for student, parent, teacher, school-admin, and super-admin dashboard/record views. The offline fallback renders the matching saved text snapshot or links to other saved views. This is a basic read-only presentation; it does not preserve the full online layout or interactions.
- **Phase 4 — install and worker lifecycle:** manifest, icons, install page, service-worker registration/update prompt, static fallback, route injection, cache versioning, and manifest middleware bypass are in place. Device/browser install and update checks remain pending.
- **Phase 5 — verification:** pending. No test suite or production/browser check has been run as part of this implementation pass.

The initial allowlist and local storage behavior are implemented but still need review against real role/school data and browser behavior before release. A richer snapshot renderer can replace the plain-text view incrementally without changing the user/school isolation and retention policy.
