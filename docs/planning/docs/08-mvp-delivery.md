# 08 — Delivery strategy, acceptance and demonstration

## Timebox

Official scheduled construction: 12 December 2026, 10:00–22:00 Bucharest time. Treat as 12 hours. No overnight development assumed. Submission 13 December 10:00–11:00, selected live demos 11:00–13:00. Verify updated organizer communications. Reserve at least the last 2 hours for integration, smoke tests and demo packaging. Team size and hardware are not confirmed.

## Dependency order (indicative, not promises)

| Elapsed | Target outcome | Gate / cut line |
|---|---|---|
| 0–1 h | Agree contracts and primary stack; initialize during authorized window; first real-device AR and network smoke test | If primary AR setup fails, switch to approved fallback early |
| 1–3 h | One server and DB, two identities, minimal admin placement, mobile reads published world | First integration: admin places marker, participant sees it |
| 3–5 h | Collect one chest, server grants item, inventory and rank update | Prove two-device ownership and duplicate-claim protection |
| 5–7 h | Place NPC, generate/review AI quest, accept and finish one objective | Prioritize the AI-to-playable-quest path over polish |
| 7–9 h | Second quest type (attendance/collection), avatar/HUD polish, duel if feasible | If unstable, cut animations, additional screens and realtime push first |
| 9–10 h | Complete minimal duel if core is stable; otherwise document as deferred | Do not compromise both central loops |
| 10–12 h | Freeze scope, end-to-end testing, backup demo, submission materials | No new features after freeze |

Parallel ownership options: 2 people — one .NET/AI/admin, one mobile/AR/UI; strict cuts and minimal admin. 3 people — .NET game core, React/AI, Unity/AR. 4–6 people — split backend/game mechanics, mobile AR, avatar/HUD, admin, AI/quests and integration/testing as skills permit. Only actual team members implement. Claude should propose a realistic plan for the confirmed team rather than assume staff or uninterrupted coding time.

## Definition of done / acceptance

| ID | Scenario | Evidence |
|---|---|---|
| A1 | Participant joins and customizes avatar | Saved selections survive restart; visible preview and profile |
| A2 | Admin publishes a chest and an NPC | Both appear on map; client sees both without rebuild |
| A3 | Participant approaches chest and collects | Local AR or explicitly labeled fallback, server eligibility check, item appears once |
| A4 | NPC offers AI-generated mission | AI response is validated and approved; NPC shows actionable quest |
| A5 | Player completes mission and receives reward | Objective evidence accepted by server; retry cannot grant twice |
| A6 | Attendance mission follows a scheduled interval and zone | Eligible samples advance progress; out-of-zone or expired samples do not |
| A7 | Wealth and ranking reflect grants | Values match inventory; second player sees consistent ranking |
| A8 | Duel if implemented | Both consent, answer same questions, winner gets opponent item once; tie releases both |
| A9 | Failure recovery | Denied permissions, AI timeout, network reconnect, unavailable spawn do not corrupt state |

Target A1–A7, A9 first. A8 is an important product goal, conditional on stable implementation. Report missing acceptance scenarios honestly. A simulated location mode cannot count as proof of real-world presence; an example AI draft cannot count as a successful provider call.

## Four-minute live demo concept

- 0:00–0:25: problem — low interaction between shows, artist discovery, measurable organizer engagement.
- 0:25–0:55: join and customize avatar; camera-first world HUD.
- 0:55–1:35: admin places chest and NPC, requests an AI mission based on fictional schedule; approve draft.
- 1:35–2:15: participant sees/collects chest in AR, inventory and wealth change; approach NPC and accept quest.
- 2:15–3:10: complete short demo attendance or collection quest; show reward. If stable, demonstrate quick duel with second participant and leaderboard change.
- 3:10–4:00: admin metrics, business application, transparent technical limits and next steps.

Have an authorized backup demonstration or recording of working prototype if live connectivity fails; capture only consenting team members and safe environment. Label sample data and simulations. Prepare answers about AR accuracy, AI role, safety, anti-cheat, business model and scalability. Do not invent engagement figures.

## Submission during event

Document the actual stack, build/run steps, third-party packages, assets/datasets and licenses, AI tools and what they assisted/generated, known limitations, demo account instructions without secrets, and demo links. Ensure organizer/jury read access and required repository availability. Create and submit materials during authorized work/submission intervals; this note is only preliminary planning. Check organizer category-change response and phone/network authorization.

## v2 demo and judging refinement

See docs 13–15 for judging evidence, revised pitch timing (supersedes the indicative timeline above), Romanian speech and Q&A. A2 must demonstrate both chest and NPC placement; A4–A5 should visibly change actual acceptance/completion metrics. A8 may be tested with one Android phone and a separate browser client rather than two phones. Show jurors incremental working slices during construction. Reserve last two hours for release, integration and rehearsal; do not assume overnight coding.
