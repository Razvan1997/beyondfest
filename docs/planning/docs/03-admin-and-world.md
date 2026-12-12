# 03 — Organizer dashboard and world authoring

## Admin concept

A React web dashboard (non-Blazor), optimized for a laptop. Use a map-centered editor, sidebar for resource catalog and configuration, and simple stats. Avoid building six independent sophisticated pages; tabs or panels are enough.

## Festival context

Organizer configures event name, start/end and timezone, perimeter, authorized zones and stages. Add a small fictional lineup with performance identifiers, artist names, stage and start/end. Zones can be circles or polygons; decide based on time. Store coordinates consistently (WGS84 latitude/longitude) and display local times. No real artist names, logos or copyrighted music unless authorized.

## World map editor

- Show festival perimeter, allowed zones/stages, and existing world markers.
- Select resource type: chest, direct collectible or NPC. Click map to set location; configure allowed radius, activation time, expiration, quantity/collection policy, and linked resource/NPC quests.
- Preview before publication. Publish, edit, deactivate or remove unclaimed spawns; preserve history of already issued items/rewards.
- NPCs and chests must be first-class, independently placeable entities. NPC interaction radius differs from quest target zone if needed. World map remains source of truth for location.
- Backend rejects locations outside authorized area, invalid schedules, missing references and unsafe/excluded zones. No participant-level tracking heatmap required for MVP.
- Mobile receives published changes by polling or SignalR. Admin sees collection status and aggregate counters.

## Resource catalog (not a separate runtime service)

| Kind | Example | Data |
|---|---|---|
| Collectible definition | Coin bundle, diamond, crown | Name, rarity, virtual value, icon, asset key |
| Chest definition | Starter chest, rare chest | Visual asset key and deterministic contents for demo |
| NPC definition | The DJ, The Explorer | Visual asset key, name, persona, dialogue, offered quest references |
| Avatar option | Hair, outfit, accessory | Stable ID, asset key, compatible base |
| Question | Trivia prompt | Four choices, correct answer, category, difficulty, source/review status |

Use a small seeded catalog with 3–5 collectibles and 1–2 NPCs. Admin may configure world placements and rewards using the catalog; do not require a full asset-upload pipeline. Client uses bundled models/2D assets keyed by catalog IDs; server may serve icons. Unknown asset key falls back safely. Model licenses tracked in doc 10 or a submission manifest built during contest.

## AI Game Master panel

Provide free-text organizer objective and structured context preview (lineup, stages, catalog). Generate draft quests, display NPC association, objective, time window, target zone, rewards and validation status; allow approve/edit/reject. Publish only validated drafts. Show error and retry if provider is unavailable; manually authored quests remain usable.

## Monitoring

Minimal metrics: registered players, active spawns, collected items, accepted/completed quests, duel count and leaderboard. Label sample metrics as sample, never fabricate live data. Admin role required for edits/publishing; participant tokens cannot create rewards or modify world. Optional export or sponsor analytics later.
