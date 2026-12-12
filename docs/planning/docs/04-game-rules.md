# 04 — Game mechanics and invariants

All quantities, timing and values in this document are illustrative tuning proposals. Claude may simplify them after analysis. Server is authoritative for ownership, eligibility, scoring, time and rewards.

## Treasure collection

A resource definition is a reusable item or chest type; a world spawn is an occurrence with position, validity window and claim policy. An inventory item is a distinct owned instance. Do not confuse these concepts.

Proposed MVP: each spawn has a fixed number of claims (default one globally, or explicit one per player for shared quests). Choose one policy if time is short; surface it in admin/UI. Validate active window, player/event membership, proximity, and remaining claims. A unique claim and inventory grant must commit together. Duplicate requests return the existing outcome or conflict; no duplicate rewards. Chest contents fixed for demo. Collecting a chest grants contents rather than counting both the chest and contents toward wealth. Collectibles can also be placed directly.

Example catalog: coin bundle 100 G, emerald 500 G, diamond 1,500 G, crown 5,000 G. Rarity is presentation and scarcity, not monetary value. G is a fictional value unit; no buying, conversion, transfer to cash or prizes linked to paid stakes.

## Quests

NPC offers an approved quest. Player accepts once per quest (MVP), progress is tracked per player, and reward can be granted once. States: offered → accepted → in progress → eligible for reward → completed; expired/cancelled are terminal alternatives. Backend owns state changes. A quest that expires cannot issue reward unless completion evidence and rules allow it; define behavior explicitly.

| Type | Objective | Evidence |
|---|---|---|
| Attendance | Be in a performance zone within a scheduled window for a required duration | Server-timed eligible location samples; approximate presence only |
| Collection | Collect a required number of specified items/spawns after accepting | Server collection events, not client-reported counts |
| Visit | Interact with a specified NPC or enter an approved zone | Server proximity check / NPC interaction record |
| Duel win (optional) | Win a specified number of duels after accepting | Server finalized duel results |

Attendance example: fictional artist Nova Echo at Main Stage 20:00–20:30, accumulate 20 minutes in the stage zone. For demo use a fictional 30–60 second performance window. Do not keep the camera on. Use consented foreground check-ins (background tracking not required), server receipt time, reasonable accuracy threshold and maximum gap between accepted samples. Count only eligible intervals overlapping the scheduled window and within the approved zone. Stop accumulating outside the zone, with stale/poor samples or after expiration. No claim of actually watching the concert; location is spoofable and approximate. Consider manual demo mode separately, visibly labeled.

## Virtual economy

Wealth = sum of values of owned inventory instances (including locked items while still owned). If points/XP also exist, keep XP separate from wealth and avoid double counting. Optional wallet only if required; otherwise represent coins as inventory items. Value is fixed at grant or via immutable definition for demo; no retroactive revaluation ambiguity. XP can derive level with simple thresholds. Tie on wealth: equal rank or deterministic display ordering, not hidden unfair advantage. Ranking scoped to current festival.

## Trivia duels

Challenge only another active player in same event. Each selects one owned, unlocked item, sees both stakes and confirms. Optionally require similar stake values; MVP can use a configurable limit or equal value. No cash, no real-world betting. Both must consent; decline/cancel before acceptance. Server locks each stake atomically when applicable; release on decline/expiration/cancellation. Prevent double-staking, self-duel, multiple active duels per player if easier.

Questions selected from reviewed pool; both get identical questions and deadline, correct answers never sent before resolution. Suggested 3 questions, score by correct answer count; tie returns both stakes (no speed tiebreaker needed). Server timestamps answers, accepts at most one answer per question/player, rejects late and unauthorized responses. A disconnect follows an explicit timeout policy; safe MVP default cancel and unlock on unresolved match. Server finalizes once, transfers opponent's stake to winner in one transaction, releases both locks; tie/cancel release without transfer. No loss on unaccepted challenge. Reconnect obtains server snapshot. Notify both players and refresh ranking.

## Critical invariants

- Every item has at most one owner at a time; total ownership changes explained by grants or transfers.
- No repeat spawn claim beyond policy, no repeated quest reward, no repeated duel payout.
- Expired/unpublished entities cannot be collected or accepted.
- Player cannot modify own wealth, score, position eligibility or reward amount by client request.
- Avoid ambiguous real-value incentives; no financial mechanism included.
