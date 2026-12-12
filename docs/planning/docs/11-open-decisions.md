# 11 — Decisions Claude should make after analysis

## Already chosen by owner

- BeyondFest name; RG Digital Technologies team; festival-oriented RPG platform.
- .NET monolith; no Blazor; React is preferred for admin.
- Snapchat-inspired original avatar creator and full-screen camera-first AR HUD.
- Organizer places NPCs AND chests/items; participants can collect independently and complete NPC quests.
- AI-driven missions tied to festival program, including attendance-style objectives.
- Virtual inventory, wealth, multiplayer trivia duels and final leaderboard as product vision.
- Claude Code will assist development; competition rules must be respected.

## Open decisions and evidence needed

| Decision | Options / evidence |
|---|---|
| Mobile stack | Unity / native AR / web fallback; skills, compatible devices, SDK readiness, deployment cost |
| Avatar | 2D layers vs modular 3D; available legally usable assets and integration effort |
| Backend organization | Single project vs internal projects; minimum useful modularity |
| Database | SQLite vs PostgreSQL; deployment readiness and concurrency tests |
| Admin UI | React preferred; minimal library selection; avoid setup overhead |
| Map | Leaflet online tiles vs authorized festival image; network, geo-reference, terms |
| Real-time | SignalR vs polling; Unity compatibility, sync quality and time |
| Auth | Server-issued participant identity, admin role; simplest secure flow |
| Quest model | One or two supported objective types initially; deterministic validation |
| Attendance evidence | Foreground location samples vs explicit check-ins; privacy and indoor GPS limitations |
| Claims | Unique global spawn vs once-per-player; safety, competition fairness, transaction strategy |
| Economy | Inventory-only wealth vs wallet; avoid double counting |
| Runtime AI | Provider, availability, schema support, cost, credentials; independent of coding assistant |
| Hosting | Approved local network vs hosted endpoint; phone connectivity, TLS, firewall |
| Scope | Can full duel fit in 12 hours? What to cut without losing product identity? |
| Team | Confirm number of members, skills, Android phones, machine OS and installed tools |
| Compliance | Confirm category, permitted preparation, device network use, any updated instructions |

## Requested first response from Claude (conceptual analysis only)

Provide a short executive recommendation, then compare architecture/mobile alternatives and explain tradeoffs. Explicitly identify fixed vs proposed decisions. State a recommended primary stack, fallback stack, smallest playable MVP and dependencies. Include a high-level module/data sketch, test strategy, 12-hour schedule for different team sizes, and major risks. Indicate where the initial brief is too ambitious and which features should be cut first. Preserve the two independent core loops (chests and NPC/quests) and real AI value. List essential unanswered questions but offer a plan under labeled assumptions instead of blocking on every unknown. End with a proposed decision register for owner review.

Before the contest, return analysis in conversation only; no code/scaffolding/assets/scripts. During authorized build phase, after explicit owner approval, convert the approved plan into vertical slices and implement/test incrementally. Never claim an untested feature works. Use Romanian for discussion if preferred; keep technical names in English.

## v2 decisions to evaluate

Preferred remote workstation + ngrok single-origin release, fallback on laptop, one Android model (unknown) plus browser opponent, AI/AR real-device smoke tests, minimum analytics and pitch aligned with judging. Confirm actual team size and organizer approval. Decide whether duel can fit without jeopardizing primary loops. Include an evidence matrix for every claim in the proposed demo. See docs 12–15.
