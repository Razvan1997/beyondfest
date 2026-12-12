# AI disclosure (HACKSTAGE 2026, Art. 5.2 / 9)

## Development tools

| Tool | Account | Used for |
|---|---|---|
| Claude Code (Anthropic) | team's own subscription | code generation and review, scaffolding, tests, documentation; the code of the pitch's motion design films (`pitch/`: the films and, if written during the event, the small frame-by-frame render engine), built from real captures; the procedural 3D models of the AR objects (`client/src/play/models/`) and their tooling (`tools/models/`) |
| ChatGPT image generation (OpenAI) | team member's own account (owner to confirm) | concept reference images generated during the build window (12 Dec, 10:24–10:39). Two treasure chest images serve only as visual reference for the procedural `chest_rare` model, which is rebuilt from simple shapes in the project palette. The images themselves are not part of the product or of the repository. Avatar and badge studies from the same session were not used |

Prepared **before** the event (planning, not product code): `docs/planning/`, `docs/analiza/`, `CLAUDE.md`, `.claude/` (Claude Code agents, commands, notes). No application source code existed before the build window.

## Runtime AI (inside the product)

**None.** The AI Game Master runs in **scripted demo mode**: the organizer picks one of the prepared scenarios (S1–S4) and the server returns that scenario's pre-written quest draft (`ScriptedQuestGenerator`). The draft then goes through the real server-side validator, admin approval and publishing. The UI labels this as "Demo mode — prepared scenarios". NPC dialogue and duel trivia are fixed, team-reviewed text. A language model could later be plugged in behind `IQuestGenerator`; this was not done during the event.

## Generated or assisted parts

| Area | Generated / assisted | Human review |
|---|---|---|
| Project scaffold (12 Dec, 10:10–10:25): server `Program.cs`, health endpoint, empty SignalR hub, `AppDbContext`, development-only client log endpoint, first tests; client routing, theme tokens, home pages | Generated with Claude Code on top of the standard `dotnet new`, `create-vite` and `shadcn init` templates | Build and tests run by Claude Code; owner review pending |
| M0 AR test page (`client/src/play/ArTestPage.tsx`) | Generated with Claude Code (API checked against the installed `@react-three/xr` 6.6 type definitions) | Tested by the owner on the Android demo phone through the public URL (12 Dec, 10:34): AR session started, cube placed and visible |
| Slice 1 `identity-world` (12 Dec, 10:40–11:00): join and organizer sign-in (JWT), the seeded demo festival with polygon zones, the world endpoints, the point-in-zone geometry, the schema-version check, the typed API client, the join and sign-in screens, 42 tests | Generated with Claude Code; architecture and contract reviewed by Claude Code agents (`bf-architect`, `bf-contract-guardian`); screens rebuilt in new code after the team's own design mock-ups | Tests run by Claude Code (45 green); screens checked in desktop Chrome; confirmed by the owner on the phone through the public URL (12 Dec, 11:35) |
| AR models, first batch (12 Dec, 10:25–11:00): the asset registry, the fallback object, `chest_starter` with its animated lid, `coin_bundle`, the NPC wrapper around the CC0 robot model, the development contact-sheet page and the two scripts in `tools/models/` | Generated with Claude Code (`bf-3d-artist` agent), procedural three.js geometry; the NPC mesh and animations are a third-party CC0 model (see `LICENSES.md`) | Checked by the agent on rendered contact sheets (4 angles, animation moments); **not yet seen on a phone or in AR** |
| Slice 2 `admin-map` (12 Dec, 11:07–11:30): the catalog, draft placement with the server-side zone rule, publishing, removal, the "world changed" SignalR notice, the organizer's world editor (catalog, Google Maps satellite map, properties, publish), the participant's live map and list, 17 tests | Generated with Claude Code; contract reviewed by a Claude Code agent (`bf-contract-guardian`, verdict: compatible); the Google Maps API surface checked against the installed package's type definitions; the Google Cloud setup (billing, terms, key) done by the owner himself | Tests run by Claude Code (62 green); placing, the Backstage refusal, publishing and the live update checked by Claude Code in desktop Chrome on the dev machine; confirmed by the owner on the phone through the public URL (12 Dec, 11:35): what the organizer publishes appears live |
| _(fill in per slice)_ | | |
