# BeyondFest — Claude Code project instructions

## Context and phase gate

This folder contains preliminary concept notes for RG Digital Technologies at HACKSTAGE 2026. Read README.md and every file in docs/ before recommending a solution. No working code exists here. Treat these notes as product requirements and candidate approaches, not a command to implement.

**Default phase: PLAN ONLY.** Until the team explicitly confirms that the organizer's authorized construction window has opened and approves implementation, do not create or modify source code, scaffold projects, install project dependencies, generate assets, run builds, create migrations or prepare executable implementation prompts. Only read and analyze the notes, research public documentation and propose conceptual alternatives. Do not treat a system clock or a date alone as authorization. If a request conflicts with the competition rules, explain the conflict and wait for an authorized build phase. During the build window, work incrementally and preserve a working demo.

## Fixed product requirements

- Product name: BeyondFest. Team: RG Digital Technologies. Target challenge: Live & Festivals, pending organizer confirmation of change.
- ASP.NET Core/.NET backend in one deployable modular monolith; one persistent database; no microservices. React with TypeScript preferred for the web admin; no Blazor. The exact mobile/AR stack, libraries, hosting and DB choices remain open to evidence-based recommendation.
- Camera-first participant app: Snapchat-inspired customizable original avatar, live camera with AR models, mini-map and HUD overlays, inventory, quest journal, player challenges and ranking. Do not copy Snapchat/Bitmoji assets.
- Organizer map supports independently placing collectible chests/items AND NPCs. Both are essential product mechanics. Participants collect treasures without needing a quest; NPCs offer missions. Participant-created chests are not a core MVP requirement.
- AI creates useful missions based on actual festival schedule, allowed zones, available rewards and organizer goals. Include at least one attendance-style mission and a simple collection mission in the intended demo. AI may also generate trivia and NPC dialogue. AI never grants items or validates completion itself.
- Participants have a virtual economy; consensual trivia duels transfer virtual stakes to the winner. No real money, paid stakes, cash-out or trade for real-world value. Ranking reflects server-calculated wealth.
- Work budget: plan for 12 hours of construction, not 24, unless organizer confirms a different authorized schedule. One Android phone is planned; exact device capabilities and team size unknown. Optimize for an honest, reliable live demo rather than maximal scope.

## Current deployment and jury priorities (v2)

- Preferred development: home Windows PC accessed via AnyDesk by team members physically present at the contest; single ngrok HTTPS tunnel to the .NET release serving React admin. Treat organizer permission as pending. Do not assume remote work is allowed. See doc 12 for fallback and equipment.
- One Android phone plus a minimal independent browser player for real PvP if feasible. Use scrcpy via USB to present the phone. Preserve an approved local release fallback. No project-specific setup before authorized start.
- Prioritize judging evidence: impact (30%) and functionality (25%) together dominate. The core demonstration must prove organizer intent → structured AI mission → approved NPC → participant action → validated reward → real analytics, plus independent chest collection. See docs 13–15. Do not invent results or claim an untested feature works.
- Refine the four-minute Romanian pitch/English slide sketches and Q&A according to actual implementation and organizer instructions. Do not create final pitch artifacts before authorization. Do not treat numerical examples as measured impact.

## Decision process

1. Distinguish fixed requirements, candidate decisions, assumptions and unresolved questions.
2. Compare mobile AR options and establish a real-device feasibility gate. Do not assume Unity or a particular SDK is installed or compatible. Prefer genuine local AR; if unavailable, label camera-overlay or simulated modes clearly and describe their limitations.
3. Recommend a small stack, integration shape, vertical slices and scope cut lines with reasons. Respect .NET monolith and non-Blazor admin constraints.
4. Identify data invariants, privacy and crowd-safety risks; design server-authoritative collection, quest rewards and duel resolution.
5. Produce a dependency-aware 12-hour plan with scenarios for 2, 3 and 4–6 team members. Identify the first integration milestone, external prerequisites, and rollback/demo alternatives.
6. State open decisions and what evidence would change the recommendation. Do not invent team members, devices, credentials, approvals, dataset permissions or AR accuracy.
7. Include an evidence-based jury strategy, release topology, one-phone duel option, failure recovery and minimum analytics. Review whether the 4-minute demo is practical; challenge unnecessary features.
8. Deliver the conceptual review in the conversation first. Do not write application files or detailed implementation artifacts in pre-event phase.

## Build-phase guidance (only after explicit authorization)

Prefer complete vertical slices over layers built in isolation. Keep API secrets on server. Validate authorization and input on every state-changing action. Use server time and atomic inventory transfers. Label all simulated data and fallback demonstrations. Track dependency/asset licenses and AI assistance for submission. Run small smoke tests after each slice and avoid unsafe broad permission bypasses. Use English identifiers and docs; communicate with owner in Romanian if requested.

Primary references: https://hackstage.ai/rules and docs/10-rules-and-resources.md. Official rules and written organizer clarifications supersede these notes.
