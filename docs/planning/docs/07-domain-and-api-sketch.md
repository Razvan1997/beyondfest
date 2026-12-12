# 07 — Conceptual domain and integration sketch

This is a non-executable conceptual model, not an ERD implementation, SQL schema, OpenAPI definition or final API contract. Claude should simplify it and decide exact schemas during the authorized build window.

## Domain concepts

| Concept | Meaning and principal relationships |
|---|---|
| Festival | Event identity, perimeter, schedule and timezone; owns stages, zones, players and spawns |
| Zone / Stage | Authorized location/radius or boundary; stage hosts performances |
| Performance | Fictional or authorized artist, stage and start/end |
| Player | Festival membership, nickname, session identity, avatar configuration |
| Avatar configuration | Selected compatible catalog option IDs |
| Resource definition | Item/chest/NPC type, asset key and metadata; collectible value and rarity |
| World spawn | Festival placement of one resource; coordinates, interaction radius, active window, claim policy |
| Collection claim | Player and world spawn; records unique grant and outcome |
| Owned item | Distinct item instance with definition, owner, value snapshot and optional duel lock |
| NPC / Quest | NPC offers approved quest definitions with target references and reward policy |
| Player quest | Player's acceptance, state, progress, evidence summary and reward issuance |
| Question | Reviewed prompt, answer options, correct option and provenance |
| Duel | Challenger, opponent, status, deadlines, agreed stakes and result |
| Duel stake / answer | Locked item references, per-player answer records |
| Reward/grant history | Explains collection/quest grants and duel transfers; can be simplified to domain records |

Leaderboard is a derived view of item ownership rather than a separately writable score. Keep XP independent if included. The resource catalog may be seeded and referenced by stable identifiers. World spawns, NPCs and item definitions are not interchangeable. Avoid separate tables for every minor feature unless justified by invariants.

## Required integration capabilities

| Capability | Client | Conceptual input / result |
|---|---|---|
| Join event / resume | Mobile | Event code, nickname, avatar selections → server-issued session and profile |
| Update avatar | Mobile | Allowed options → validated profile |
| Read world | Mobile/Admin | Event and optional nearby location → published markers or editable world |
| Publish placement | Admin | Resource, position, radius, schedule and quest association → saved placement |
| Collect | Mobile | Placement identifier, fresh location evidence, request identity → confirmed reward or rejection |
| Interact with NPC | Mobile | NPC placement and eligibility → dialogue and available quests |
| Accept quest | Mobile | Quest identifier → active progress |
| Submit progress evidence | Mobile | Location sample or action, where relevant → server-evaluated progress |
| Claim reward | Mobile | Player quest identifier → once-only award or already-claimed status |
| Inventory / rank / player list | Mobile/Admin | Authorized view of relevant event data |
| Generate / review / publish quest | Admin | Organizer objective and festival context → validated draft, approved published quest |
| Challenge / accept / answer | Mobile | Target, owned stakes, question identifier, selected answer → authoritative duel state |
| Poll / subscribe | Both | Latest world, profile, quest and duel states or change notices |

Use stable identity per participant, never trust client-provided player ID as proof of ownership. State-changing calls must enforce role and event membership. Map domain errors consistently (invalid data, not authorized, not found, conflict, unavailable); user sees actionable messages. Server sends snapshots or version identifiers after reconnect. Do not send correct answers to players before scoring.

## Integration decisions for Claude

Choose minimal REST endpoints, authentication and payload contracts once implementation is authorized. Decide whether to use SignalR only for invalidation notifications with REST snapshots or simpler polling for all. Align naming, timestamp units, coordinate convention, enum states and asset keys across Unity/React/.NET. Avoid separate client implementations of game logic. Determine transaction/uniqueness strategy for claim, reward and duel settlement, especially with SQLite concurrency. Keep data model small but preserve the stated invariants.
