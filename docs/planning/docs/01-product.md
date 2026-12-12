# 01 — Product vision and scope

## Product

BeyondFest transforms a music festival into a real-world multiplayer RPG. The physical site is the game world. Virtual characters, treasures and tasks create reasons to explore, discover music and meet other fans, while the organizer controls the experience.

Suggested tagline: **The adventure beyond the music.** Name availability and trademark status have not been checked.

## Users and outcomes

| Actor | Need | BeyondFest value |
|---|---|---|
| Festival participant | Something engaging between performances, discovery, social interaction | Personalized avatar, AR exploration, quests, collectibles, friendly competition |
| Organizer | Engage audiences and promote programmed experiences | Map-based world control, AI-assisted quest creation, measurable completion and engagement |
| Artist | More discovery, especially for emerging acts | Optional time- and location-based missions related to their performances |
| Sponsor (future customer) | Meaningful booth activation | Optional themed NPCs and quests, aggregate engagement metrics |

These are hypotheses, not proven outcomes. Do not invent commercial validation or attendance uplift. Demonstrate measurable prototype events: unique participants, collections, quest acceptances/completions, dwell evidence, completed duels and engagement by quest/zone. A production pilot would compare outcomes with a baseline.

## Core loops

1. Join festival → customize avatar → enter camera-first explorer.
2. Find chest or item → approach → see virtual asset → collect/open → receive inventory item(s) → wealth changes.
3. Find NPC → interact → read and accept quest → satisfy objective → claim/receive reward → progress changes.
4. Find or select player → send challenge → both agree to stakes → answer same trivia → winner receives opponent's item → ranking changes.
5. Admin creates festival context and places world entities → AI suggests quests → admin approves → clients see published world.

## Priorities for discovery

- P0: one festival, two participant sessions, original customizable avatar, camera-first interface, proximity and AR visualization, admin map, independent chest and NPC placement, treasure collection, NPC dialogue, at least one AI-generated playable quest, inventory and leaderboard. Aim for collection and attendance quest types.
- P1: full two-player trivia duel with item stakes (core product ambition; implement if P0 is stable), second quest type if not yet available, richer avatar options, real-time notifications, polished stats. Claude should assess whether duel can fit in P0 without threatening the two main loops; do not silently remove it from the vision.
- Deferred: user-created chests, complex 3D character editor, dynamic NPC movement, unrestricted NPC chat/voice, multiple festivals UI, cash commerce, sponsor integrations, precise shared geo-anchors, store publishing, advanced anti-cheat, scalable production infra.

A minimal avatar still needs visible customization choices, not just a generic static profile. A minimal NPC still needs a functional mission and reward. A chest must be collectable independently from quests. MVP can simplify each feature, but not misrepresent a mock as working functionality.

## Scope boundaries

Single event, one admin role, participant guest-style login with server-issued identity, Android-first if Unity/native AR chosen. All resources virtual. Audience engagement must not incentivize crowd surges or distract from safety. No required camera use during performances. Future expansion beyond festivals is possible but out of scope.
