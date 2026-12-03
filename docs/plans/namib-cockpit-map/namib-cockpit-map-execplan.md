# NAMIB cockpit map

## Outcome

Open the existing site in a browser without a backend and play the same Sesriem mission shown in the approved NAMIB mockups. Select a destination and route, finish the departure checklist, follow the explorer and two simulated rovers, investigate a scout report, and preview or apply an alternate route.

## Context and scope

Team repository `ndi-2026-khaliha-ala-claude/ndi-2026`. The first prototype was built on `main` at `322e752`, local branch `feat/namib-cockpit-map`. The integration candidate is `feat/namib-map-python`, based on the coworker's `feat/python-namib-scaffold` at `b6392d2`. That branch already has cockpit, checklist, vigilance, HQ and admin log pages. Add the map as the **Carte** link at `#/map`. Keep those pages as authored. This unit changes the frontend, its dependencies, and local demo documentation.

Visual reference: the agreed map-first NAMIB mockups from the team briefing. Use real Sesriem satellite imagery with an open license and maintain the roles, palette, visual hierarchy, and simulation labels that the team already reviewed.

## Active unit and plan

1. Add a local georeferenced satellite image and geographic route fixtures.
2. Implement a responsive, map-led cockpit with deterministic mission playback, clickable actors, and robot evidence.
3. Verify the app against the built production preview at desktop and mobile sizes, then update this plan with the handoff evidence.

## Decisions

- Leaflet renders one local satellite overlay, geographic lines, and three interactive markers without requiring credentials or a GPU-dependent map renderer.
- Coordinates, telemetry, and route choice are local demo data. Keep that boundary in `frontend/src/namib/mission.ts` so the backend can replace the fixture separately.
- The wildlife event identifies a simulated observation. The preview is illustrative, with no claim about the animal's current position or route safety.
- Preserve the Python scaffold's current homepage and API consumers. The demo map runs without calling their API. The data adapter for backend-driven position and alert events is a separate integration after the team agrees on route and incident ownership.

## Run and show the map

From `frontend/`, run `npm ci` and `npm run dev`. Open `http://localhost:5173/#/map`, or use **Carte** in the existing cockpit navigation. For a build check run `npm run build`, then `npm run preview`.

The recorded Python-served demo used `cd backend && .venv/bin/uvicorn app.main:create_app --factory --host 127.0.0.1 --port 4182`.

1. Select Sesriem Canyon and Main access road. Mark all three departure checks and start the mission.
2. The explorer and both rovers move on the map. At the CH2019 observation, playback pauses and opens the evidence. Expand the source receipts to see the two deliveries of `obs-001`.
3. Preview and apply the alternate route. Resume to continue or use **Reset mission** to start again. The **Base camp** view shows the mission snapshot and both rover markers.

### Map and media provenance

The bundled basemap is a bounded WMS render of [EOxCloudless 2016](https://maps.eox.at/), by EOX IT Services GmbH, containing modified Copernicus Sentinel data from 2016–2017. The 2016 layer is licensed [CC BY 4.0](https://cloudless.eox.at/license-non-commercial). This viewport fetch uses layer `s2cloudless_3857`, EPSG:3857, and bounds from `mission.ts`. Attribution appears on the map. The three actor sprites and illustrative camera frame are generated artwork. The app does not perform wildlife inference.

## Testing checkpoint

- Touched surfaces: frontend home route, mission simulation, Leaflet interactions, responsive cockpit, and a bundled still of Sesriem.
- Risk class: interactive state and responsive navigation. No backend, credential, or deployment change.
- Required validation: frontend lint, Vitest and production build. Browser checks for desktop and mobile, route selection, departure checklist, moving markers, scout event/evidence, detour confirmation and reset. Check map-local assets and the existing Python scaffold’s frontend routes.
- Deferred validation: Python API contract, real detector sample, cross-device shared state and any production release smoke.
- Release smoke required: no release requested. The built frontend preview is the demo gate for this unit.

## Progress

- [x] Retrieved the team repository and confirmed the frontend and build entry points.
- [x] Verified the downloaded Sesriem basemap and recorded its provenance.
- [x] Implemented the standalone map and exercised the mission on desktop and mobile.
- [x] Found the Python branch's new frontend. Created a separate local integration candidate to preserve it and added a tested map route.
- [x] Verified the Python-based version in Chromium desktop and mobile, both through Vite preview and through the Python server serving the built frontend.

## Receipt and handoff

- Frontend lint, production build, and all 46 Vitest tests passed. Local frontend line coverage is 96.64%. The new cockpit tests exercise the real Leaflet adapter in jsdom, plus an actual interactive browser replay was checked separately.
- The Python scaffold's Ruff checks and 90 backend tests passed. The integration candidate makes no backend code changes.
- The desktop and mobile browser checks exercised imagery loading with no external requests, actor movement, the checklist, the observation and source receipts, route preview and application, pause/reset, and navigation back to the existing Python cockpit and checklist.
- Scope checkpoint complete for a local frontend handoff. Remote integration and the live mission API remain separate work. The local feature worktree is based on the coworker's Python branch at `b6392d2`.

## Completed unit — map and movement polish

### Assessment and decision

Reviewed the running `#/map` desktop mission through departure, alert, and alternate-route preview. Keep the media and operational hierarchy that already work: real Sesriem imagery, scout evidence on the map, direct route choice, and one readable mission panel. At mission zoom the image is soft and the path bends look angular. The explorer and rover labels crowd near camp during playback. In the detour view the dashed line is cream on pale sand, while the legend shows a darker dashed swatch.

Keep Leaflet and the bundled imagery for the judged mission. Use Google Earth as an optional visual reference only. Google's guidelines say the Earth app may not be embedded, and the Google Maps Platform coverage table lists Namibia for 2D tiles while leaving its Maps 3D column blank. The Google Map Tiles API would also introduce a credential, billing setup, and content-use restrictions. A higher-detail, redistributable Sesriem raster can be assessed independently if the current image still limits readability after the motion and route improvements.

### Proposed implementation order

1. **Make routes readable.** Work in `frontend/src/namib/MissionMap.tsx` and `cockpit.css`. Give the remaining route, traveled trail, and alternate clearly different line treatments. Use a casing for the dashed alternate that survives both bright dunes and dark ridges. Make legend swatches match the map. Prioritize the hazard, selected actor, and destination labels when labels compete. On phones keep the chosen action and hazard area visible together.
2. **Make the three actors behave differently.** In `mission.ts`, interpolate by distance along each path and use short, explicit movement phases. Render marker positions between playback updates in `MissionMap.tsx`. Derive a heading cue from movement. Have CH2019 lead and stop at the observation, QrX16 stage and trail with a separation from the explorer, and the explorer stop at the decision point. Keep figures upright and legible as markers. Favor a clear heading indicator and grounded contact point over animated wheels or a modeled gait in this unit.
3. **Add a predictable camera.** Start with the mission overview, keep the desktop camera steady during playback, and add an opt-in follow control in the field view if it improves phone legibility. Manual panning should disengage follow. On the alert, keep the explorer, observation and route choice in view without jumping the camera during a user's pan. Respect reduced-motion preferences.

### Validation and stop rule

- Surfaces: local playback math, Leaflet marker and camera rendering, CSS route hierarchy, desktop and mobile layout. Frontend behavior and visual regression risk.
- Required when implemented: frontend lint, unit tests, production build, and Chromium playback at 1440×900 and 390×844. Add focused tests that sample movement across unequal segments, confirm CH2019 is stationary after its report, and verify that switching routes preserves the explorer's geographic position. Verify the manual-pan and reduced-motion flows in a real browser.
- Pin the current regression scenario: **Sesriem Canyon → Main access road → departure checklist → CH2019 observation → alternate route → resume → arrival**. Check that one person can identify who stopped, where the report came from, and which path will be used before pressing resume. Confirm that home, checklist and other Python scaffold routes still open.
- Deferred: live coordinates, rover command/control, real inference, hosted-map credentials and deployment smoke.

References: [Google Earth geo guidelines](https://about.google/brand-resource-center/products-and-services/geo-guidelines/) · [Google Maps Platform country coverage](https://developers.google.com/maps/coverage) · [Map Tiles API setup](https://developers.google.com/maps/documentation/tile/get-api-key) · [Map Tiles API policies](https://developers.google.com/maps/documentation/tile/policies)

### Implementation and verification

- The map shows the traveled segment in green, the remaining route in blue, and the alternate in dashed amber. The explorer stops at the shared junction when the scout reports. CH2019 stays at the observation, and QrX16 stages and follows behind the explorer. Applying the detour preserves the explorer's position.
- The field view has an opt-in **Follow explorer** control. Dragging or zooming disengages it. **Recenter on route** restores the overview. Reduced-motion mode keeps position updates and skips marker tweening, heading cues, and camera animation.
- `make lint`, `make test`, and `make build` passed. The suite includes 48 frontend tests and 90 backend tests. Chromium exercised the production build on desktop and mobile, including the alert, alternate route, reduced motion, manual panning, and navigation back to the cockpit and checklist. The desktop run verified arrival and the scout remaining at the observation.
- The local build is available at `http://localhost:4182/#/map` on `feat/namib-map-python`. The movement and rover readings are simulated. The preview uses the existing Satellite imagery for Sesriem.

## Active unit — tiled basemaps and touch navigation

Replace the bounded single-image camera with a pannable online satellite layer and a street layer. Keep the bundled image beneath the satellite tiles for an offline start around Sesriem. Leaflet remains responsible for actor and route overlays. Add an external Google Earth link centered on the mission area. Google Earth has no supported embed or client API, and Namibia is not listed for Maps JavaScript 3D. Satellite tiles are dated imagery. Requests update as the viewport moves, and actors remain the existing simulation.

1. Use the public EOxMaps 2025 WMTS and OpenStreetMap tiles with their attribution. Set an independent native tile zoom for the satellite provider. Allow inspection to zoom 19 and explain the satellite detail limit by offering streets.
2. Enable direct wheel, pinch, double-click, and drag gestures. Manual navigation disengages follow. Keep route overview and follow controls, add 44px touch targets, and offer a larger map on phones without losing the panel below it.
3. Run repo lint, tests and build. Check layer changes and offline fallback, wheel/pinch zoom at 1440×900 and 390×844, panning beyond the old bounds, route reframe, and the pinned scout-detour mission. Verify Windows can open the preview on port 4182.

Testing checkpoint. Touched surfaces are Leaflet basemap and gesture configuration, mobile layout, and layer controls. Main risks are network loss, incorrect attribution, camera resets, and mobile gesture regressions. Require unit and real Chromium tests with actual network and blocked tiles. Physical-device and production smoke remain outside this local preview unit.

Sources: [EOxMaps reuse and attribution](https://maps.eox.at/) · [OSM raster tile usage policy](https://operations.osmfoundation.org/policies/tiles/) · [Google Earth quick reference](https://developers.google.com/maps/documentation/earth/quick-reference)

### Product audit and next additions

The team app already has a simulated cockpit snapshot and forecast, alert rules and acknowledgement, departure and equipment checks, vigilance tests, a base-camp summary, logs and MCP. The map remains a self-contained replay. That leaves the user with two departure and alert flows backed by different state. The next product unit should replace the map's independent state with a shared mission snapshot used by the cockpit, base camp and MCP. Start with API-backed departure readiness, route progress, last-known actor positions with timestamps, and one durable observation with a source URL or receipt. Keep one alert identity across the scout pin, field workflow and QG. Use position age to signal a lost link and keep showing the last known coordinates.

For phones, put active mission status, the next action and the map in one thumb-reachable view. Surface only the most urgent alert during playback. Leave full sensor history and the detailed rover logs a tap away, and put the wider evidence and timeline side by side on the desktop QG. Localize the map labels to match the existing French cockpit. Defer automated snake inference until the core scenario is shared across views. A clearly marked recorded observation is already enough to prove the detection-to-decision loop. The next challenge tie-in is a safe, confirmed MCP acknowledgement or check-in using the same backend action, with provenance visible in the event log.

### Integration checkpoint

The team merged the Python scaffold and switched the current frontend to Preact. The local `feat/namib-map-refresh` candidate starts at `origin/main` commit `cb66799` and preserves those dependencies, the lockfiles and both coverage formats. The older prototype remains in its original worktree. Preview stays on `http://127.0.0.1:4182/#/map`.

### Verification receipt

- On the Preact integration candidate, `make lint`, `make test` and `make build` passed. 49 frontend and 95 backend tests passed. Frontend LCOV line coverage is 96.77%. The worktree changes are local.
- Chromium at 1440×900 and 390×844 loaded the real EOX and OSM tile endpoints. The desktop wheel and mobile pinch both changed map scale and disengaged follow. Recenter restored the route overview. The pinned scout-and-detour flow passed on both layouts, and blocking satellite requests left the bundled map and controls usable. Windows returned HTTP 200 from the systemd user preview.
- Refreshed screenshots are in Windows Downloads under `NAMIB Working App` as `NAMIB-tiles-desktop.png`, `NAMIB-tiles-mobile.png`, and `NAMIB-streets-mobile.png`.

### Staging handoff

Publish the tested map as the `feat/namib-map-refresh` PR into `develop`, the team's staging integration branch. Begin from the team's `main` and land the existing CI YAML fix separately before merging the map. Verify the PR's backend, frontend and Docker checks. The staging branch is the shared test source. The local preview is the running test instance until a staging host is selected.
