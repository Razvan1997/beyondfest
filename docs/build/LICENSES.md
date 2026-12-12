# Third-party components and assets

## Packages

| Package | Version | License | Where |
|---|---|---|---|
| `Microsoft.AspNetCore.OpenApi` | 10.0.13 | MIT | server |
| `Microsoft.AspNetCore.Authentication.JwtBearer` | 10.0.16 | MIT | server |
| `Microsoft.EntityFrameworkCore.Sqlite`, `Microsoft.EntityFrameworkCore.Design` | 10.0.16 | MIT | server |
| `Microsoft.Bcl.Cryptography` | 10.0.16 | MIT | server; direct reference only to lift a transitive dependency past advisory GHSA-jhxf-6qff-p2jg |
| `Microsoft.AspNetCore.Mvc.Testing` | 10.0.16 | MIT | tests |
| `Microsoft.AspNetCore.SignalR.Client` | 10.0.16 | MIT | tests (the live-update test connects to the hub) |
| `xunit`, `xunit.runner.visualstudio` | 2.9.3 / 3.1.4 | Apache-2.0 | tests |
| `Microsoft.NET.Test.Sdk`, `coverlet.collector` | 17.14.1 / 6.0.4 | MIT | tests |
| `react`, `react-dom` | 19.3.1 | MIT | client |
| `react-router-dom` | 7.18.7 | MIT | client |
| `@tanstack/react-query` | 5.108.7 | MIT | client |
| `@microsoft/signalr` | 11.0.0 | MIT | client |
| `three` | 0.187.0 | MIT | client (AR) |
| `@react-three/fiber`, `@react-three/drei` | 9.8.2 / 10.7.9 | MIT | client (AR) |
| `@react-three/xr` | 6.6.32 | MIT (package `LICENSE` file) | client (AR) |
| `leaflet` | 1.9.4 | BSD-2-Clause | client (participant map when the main map cannot be shown; organizer map when Google Maps is not configured) |
| `react-leaflet` | 5.0.0 | Hippocratic-2.1 | client (participant map when the main map cannot be shown; organizer map when Google Maps is not configured) |
| `tailwindcss`, `@tailwindcss/vite` | 4.3.5 | MIT | client (styling) |
| `shadcn` (generated UI components), `radix-ui`, `cn`, `tw-animate-css` | 4.24.1 / 1.8.4 / 0.5.2 / 1.4.0 | MIT | client (UI) |
| `class-variance-authority` | 0.7.1 | Apache-2.0 | client (UI) |
| `maplibre-gl` | 6.22.0 | BSD-3-Clause | client (the map of the participant and of the organizer; loaded as its own chunk only when a map is opened) |
| `lucide-react` | 1.91.0 | ISC | client (icons) |
| `qrcode-generator` | 2.0.4 | MIT (package `package.json` and the header of its type file, read on 12 Dec) | client (participant: draws the QR of the exchange code shown at the prize stand; the QR holds only the code) |
| `jsqr` | 1.4.0 | Apache-2.0 (package `LICENSE` file, read on 12 Dec) | client (organizer's stand view: reads the QR from the camera picture where the browser has no `BarcodeDetector`; loaded as its own chunk only then) |
| `@fontsource-variable/inter`, `@fontsource-variable/jetbrains-mono` | 5.3.1 | OFL-1.1 | client (fonts, self-hosted); the same two typefaces set the words of the pitch film |
| `vite`, `@vitejs/plugin-react`, `oxlint` | 8.4.2 / 6.3.1 / 1.97.0 | MIT | client build tooling, not shipped |
| `typescript` | 7.0.2 | Apache-2.0 | client build tooling, not shipped |
| `openapi-typescript` (run through `npx`) | 7.13.0 | MIT | generates `client/src/api/schema.d.ts`; not shipped |
| `@types/*` (node, react, react-dom, three, leaflet) | see `client/package.json` | MIT | type definitions, not shipped |
| `puppeteer-core` (pitch film: the RGScreens motion tooling, used as the team's own external tool with the organizer's consent; also `pitch/tools/` capture scripts), `esbuild` (bundled by that tooling) | 23.11.1 / as installed with it | Apache-2.0 / MIT | rendering and capturing for the pitch video only, not shipped in the product |
| `@gltf-transform/cli` (tool, run through `npx`) | 4.5.1 | MIT | compressing the `.glb` models (`optimize --compress meshopt`); not shipped |
| ffmpeg (tool, Gyan.dev full build via winget) | 9.0.2 | GPL-3.0 (this build) | encoding and checking the pitch videos; not distributed |
| Music and sound effects of the pitch films | _(source URL or "composed in code")_ | _(e.g. Pixabay Content License)_ | pitch videos only |

## 3D models, icons, sounds, fonts

| Asset | Author / source (URL) | License | Attribution required | Used as |
|---|---|---|---|---|
| Procedural models (chest, coin bundle, fallback object, the NPC's headphones) | written by the team with Claude Code during the event (`client/src/play/models/`) | project license | no | AR objects; the map marker images in `client/public/models/markers/` are renders of these models |
| NPC character "RobotExpressive" (organizer approved question 10 on 12 Dec) | Tomás Laulhé (Quaternius), modifications by Don McCurdy — https://github.com/mrdoob/three.js/tree/r187/examples/models/gltf/RobotExpressive (license read in that folder's README on 12 Dec) | CC0 1.0 | no | NPC `npc_dj`: `client/public/models/npc_dj.glb`, compressed with meshopt, recolored at load time, headphones added in code; its map marker `client/public/models/markers/npc_dj.png` is a render of the recolored model. The same file is also used for `npc_explorer` (hat and backpack added in code) and `npc_barista` (apron and cap added in code), with map markers `npc_explorer.png` and `npc_barista.png` rendered the same way |
| | | | | |

## Map services

| Service | Terms | Attribution | Used as |
|---|---|---|---|
| OpenFreeMap public instance (`tiles.openfreemap.org`): vector tiles in the OpenMapTiles schema, and the label fonts (Noto Sans glyphs) | OpenFreeMap terms of service and front page, read on 12 Dec (https://openfreemap.org/tos/, https://openfreemap.org): free, no key, no registration, no limit on map views, provided as-is with no availability guarantee, no automated bulk collection. Map data © OpenStreetMap contributors, ODbL 1.0; tile schema © OpenMapTiles (CC-BY 4.0); Noto Sans is SIL OFL 1.1 | "OpenFreeMap © OpenMapTiles · © OpenStreetMap", always visible on the map, with links | participant map (drawn with `maplibre-gl`; the map style is written by the team in `client/src/play/map/mapStyle.ts`). If the service does not answer in 5 seconds, the app shows the OpenStreetMap map instead |
| OpenStreetMap standard tiles (`tile.openstreetmap.org`) | map data © OpenStreetMap contributors, ODbL 1.0; OSMF tile usage policy | "© OpenStreetMap contributors", shown on the map with a link | participant map when the main map cannot be shown (labelled "Hartă simplă"); organizer map when Google Maps is not configured |
| Google Maps Platform — Maps JavaScript API (satellite and road maps) | Google Maps Platform Terms of Service (EEA terms accepted by the project owner on 12 Dec in his own Google Cloud project, with billing linked by him) | logo and imagery credits drawn by the map itself | organizer map. The browser key lives only in `client/.env.local`, outside git. Nothing from Google's imagery is stored or exported; the positions saved are the organizer's own clicks |
| Esri World Imagery (one tile) | Esri terms of use — **not verified by the team** | "Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community" | visible only inside the pre-event design mock-ups (`docs/design/mockups/`, AR mini-map frames). Reference images, not part of the product |

## Data

All festival data (artists, stages, schedule, players) is fictional test data created during the event.
