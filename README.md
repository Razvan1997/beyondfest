# BeyondFest — RG Digital Technologies @ HACKSTAGE 2026

> **Status: PRE-EVENT.** This repository contains planning documents and Claude Code configuration only. No application source code exists yet. The product is built during the official build window (12 Dec 2026, 10:00–22:00), per HACKSTAGE rules Art. 5.2.

## What is here

| Path | Content |
|---|---|
| `docs/planning/` | Product brief and discovery pack (docs 01–15) |
| `docs/analiza/` | Stack analysis, 12-hour plan, design sketch, open questions and decision register, AI demo mode, pitch films plan, 3D assets plan, zones and proximity (Romanian) |
| `docs/design/` | Design brief for screen mock-ups (participant mobile app + organizer back-office), in Romanian. Mock-ups are reference sketches only; no generated markup is reused in the product. Also the written description (prompt) for the AR 3D models, used during the build |
| `CLAUDE.md` | Project rules for Claude Code: phase gate, stack, invariants, time-box |
| `.claude/agents/` | 10 agents (`bf-*`): 8 review/planning agents + `bf-motion-designer` (the pitch's motion design films, writes only in `pitch/`) + `bf-3d-artist` (the AR 3D models, procedural in R3F, writes only in `client/src/play/models/`, `client/public/models/`, `tools/models/`); both work only during the build |
| `.claude/skills/` | Workflow commands: `/setup`, `/start`, `/slice`, `/smoke`, `/status`, `/tunnel`, `/release`, `/pitch`, `/motion`, `/submit`, `/save-memory`, `/load-session` |
| `.claude/knowledge/` | Per-agent lessons (self-learning) |
| `.claude/memory/` | Shared project state (`STARE.md`) and session logs |
| `.claude/hooks/` | SessionStart hook: phase, clock vs. milestones, next step |

## Quick start (team)

1. Copy this folder to the home PC (the git repository is created by `/start` on contest day, so the first commit holds only these pre-event materials).
2. Open Claude Code in the folder once interactively and accept the trust prompt; run `/setup` (home PC) or `/setup laptop` (contest laptop), then `/start repetitie` (preflight only).
3. Contest day, 12 Dec 10:00, after the official start: `/start` (creates the private GitHub repo, then the scaffold).
4. During the day: `/slice <name>`, `/smoke`, `/status`; end every session with `/save-memory`; start every new session with `/load-session`.
