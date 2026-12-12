# 15 — Jury Q&A, evidence and submission checklist

Prepare brief answers (roughly 10–20 seconds each), adapting claims to verified features. These are suggested answers, not statements of completed work.

| Likely question | Suggested answer |
|---|---|
| How is it different from Pokémon GO? | BeyondFest targets organizers: configure a festival-specific world, turn actual schedule and business goals into quests, and measure engagement. We do not claim exclusive invention of AR or quests. |
| Why is AI necessary? | AI maps organizer intent and festival context to structured quests, dialogue and optional questions; it reduces manual content authoring. Validation and rewards remain deterministic. |
| How do you validate attendance? | Approximate presence in a permitted stage zone and time window, using eligible location samples or check-ins. It cannot verify listening or exact indoor position. Demo duration is accelerated if indicated. |
| Why would organizers pay? | A reusable engagement and sponsor-activation tool, with measurable interactions. Event licensing is a hypothesis; a pilot is the next validation step. |
| Can this run for 100,000 users? | Not demonstrated. A modular monolith can evolve, but capacity requires load tests, storage/network optimization, production infrastructure and monitoring. |
| What about weak connectivity? | Essential AR assets bundled on phone; reconnect and cached approved content where implemented. A remote tunnel needs connectivity, with approved local fallback. No offline authoritative reward claims unless implemented safely. |
| How do you prevent cheating? | Server-authoritative collection, quest and duel rules; atomic transfers, idempotency, ownership checks. GPS spoofing defense beyond baseline remains future work unless tested. |
| How is it safe in a crowd? | Safe zone allowlist, no reward for entering restricted areas, no speed-based races, ability to pause spawns. Do not require camera use throughout concerts. |
| What personal data is used? | Minimal player identifier and location needed for game mechanics with clear notice. Camera frames remain local; avoid exporting precise location histories. |
| Are duels gambling? | No real-money stakes, paid entry to duels, redemption or cash-out in intended MVP. Virtual objects only; legal review before any commercial change. |
| What did Claude Code do? | Explain actual implementation assistance, identify generated/assisted portions and list tools/dependencies. Do not imply manually written work if AI generated it. |
| What is the next milestone? | A small real festival pilot, validating engagement, artist discovery and sponsor value, then robustness and scalability. |
| Why is your AR not pinned to exact coordinates? | MVP may use geographic eligibility plus local AR surface placement. Shared geospatial precision is a separate capability, not a demonstrated feature unless tested. |
| What if you have only one phone? | A real second player uses the minimal browser client against the same authoritative backend; only the primary client needs AR. |

## Demo readiness and submission (during authorized intervals)

- Confirm category switch, device/network/remote access permissions, actual team roles, organizer instructions and relevant IP conditions.
- Freeze scope early enough to test. Record commit/release ID and actual feature status. No secrets in repository, video, release or pitch.
- Verify backend, admin React SPA, Android APK, phone compatibility, ngrok HTTPS, admin authorization, browser second-player session, USB mirror, safe demo coordinates and fallback. Test full flow at least three times if time permits.
- Check AI account/quota, real provider response and approval. Label offline cached result and simulated location/attendance.
- Prepare honest evidence: functioning core paths, real event counters, known limitations, dependency/asset licenses, third-party data permissions, actual AI assistance, build/run and test instructions. No made-up metrics.
- Capture actual demo only with permission and consent. Use a backup recording if permitted. Keep local release and consistent data backup if laptop/network supports it.
- Official submission window as published: 13 Dec 2026, 10:00–11:00 Bucharest; follow updated organizer directions. Deliver required links and private repo read access. Retain accessible materials for option period as required; a temporary tunnel alone is insufficient. No assumed overnight build.
- Confirm submission receipt where available; do not rely solely on a live presentation.

## Project-specific open compliance issues

The category change is requested, not confirmed. Remote workstation via AnyDesk, use of ngrok and Android/network arrangement should be confirmed with organizers; no explicit approval established. Article 5.2 allows ideas/sketches/preliminary research but not prebuilt code; these documents are planning notes and not a guarantee that every detail is allowed. Article 8.4 includes a 12-month exclusive acquisition option at EUR 1,000 gross for the project; review consequences before commercialization. See original regulation and written clarifications. No code, assets or final slides are included in this archive.
