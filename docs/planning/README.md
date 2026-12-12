# BeyondFest — project discovery pack

**Team:** RG Digital Technologies  
**Event:** HACKSTAGE 2026, 12–13 December 2026, Bucharest  
**Target challenge:** Live & Festivals (category change requested; approval not established)  
**Status:** concept / preliminary research only — no application or source code.  
**Version:** 2.0, 7 December 2026

BeyondFest is an AI-powered, location-based multiplayer festival game. Participants create a customizable cartoon avatar, explore a festival through a live AR camera, collect administrator-placed chests and items, interact with virtual NPCs, complete AI-generated missions, challenge other participants to trivia duels and compete on a virtual wealth leaderboard. Organizers manage the experience using a web map and an AI Game Master.

## Start here

Open this directory in Claude Code in Plan Mode. Read `CLAUDE.md`, then the documents below. The package is a brief for technical discovery, not a binding implementation blueprint. No project scaffolding, assets, generated application code, database migrations, or executable scripts are included. English is used for technical handoff; Claude can discuss decisions with the team in Romanian.

| Document | Purpose |
|---|---|
| `CLAUDE.md` | Persistent project instructions and decision boundaries |
| `docs/01-product.md` | Product vision, users, business impact, scope |
| `docs/02-mobile-experience.md` | Avatar creator, camera-first AR HUD, NPC and duel flows |
| `docs/03-admin-and-world.md` | React admin, map editor, resource catalog, festival context |
| `docs/04-game-rules.md` | Collection, missions, inventory, economy, duels and ranking |
| `docs/05-ai-game-master.md` | AI responsibilities, output validation and fallbacks |
| `docs/06-architecture-options.md` | Candidate stack, alternatives and decisions for Claude |
| `docs/07-domain-and-api-sketch.md` | Conceptual domain, data boundaries and API capabilities |
| `docs/08-mvp-delivery.md` | Timebox, dependency order, acceptance and demo |
| `docs/09-safety-and-testing.md` | Privacy, safety, reliability, test scenarios |
| `docs/10-rules-and-resources.md` | Rules, external references, licensing and preparation limits |
| `docs/11-open-decisions.md` | Decision register and analysis deliverable expected from Claude |
| `docs/12-remote-development-and-release.md` | AnyDesk, ngrok, Android, web opponent, release and fallback |
| `docs/13-judging-and-impact.md` | Official criteria, impact metrics, business case and priorities |
| `docs/14-pitch-and-live-demo.md` | Four-minute narrative, five slide sketches and Romanian speech |
| `docs/15-jury-questions-and-submission.md` | Jury answers, rehearsal, submission and compliance |

## Operating principle

The owner has chosen the product name BeyondFest, a .NET monolithic backend and a non-Blazor admin interface (React preferred). Claude is expected to challenge the remaining technical assumptions, identify blockers, compare AR/mobile approaches and propose the smallest coherent end-to-end implementation. The feature vision must preserve both independent treasure collection and NPC-driven quests; these are not alternatives.

During the official build window, the team can authorize implementation after reviewing the plan. Before then, only conceptual review and permitted preliminary research should occur; ask the organizer about ambiguous preparation activities. See document 10.

## Version 2 additions

The owner prefers remote development through AnyDesk on the home workstation and one public ngrok HTTPS origin serving the .NET/React release. One Android phone is planned; a lightweight browser player can demonstrate real two-player duels. These are preferred deployment choices subject to feasibility and organizer approval. Prioritize actual end-to-end evidence and measurable engagement for jury review. Documents 12–15 expand the original discovery pack; the refined pitch timing in document 14 supersedes the earlier indicative timing in document 08.
