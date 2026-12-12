# 09 — Safety, privacy and reliability

## Safety requirements

- Authorized festival locations only. Exclude exits, roads, restricted backstage, emergency access and congested zones. No incentives to run or rush to unique treasure. Consider per-player claims and time windows instead of races. Allow organizer to deactivate unsafe placements and missions immediately.
- Encourage participants to stop walking before looking through camera. Avoid demanding phone camera use during concerts. Provide map/list alternative and accessible options where possible.
- NPCs are fictional and non-offensive. No real-person likeness, voice or brand without authorization. No unsolicited messages or sharing precise locations with other participants. Duel invitations are consensual and rate-limited.
- No real-money economy, purchasing stakes, cash-out or real-world prize promise tied to gambling-like mechanics. Any future monetization/prizes need separate legal review.

## Privacy and security

Camera frames processed locally; no recording, uploading, facial recognition or photo-based avatar requirement. Obtain permission and explain purpose for location and camera. Use fictitious test identities and schedule. Collect minimum location evidence for active interaction/attendance, avoid long-term trails, expose only aggregates to admins by default. Server retention policy and access restrictions should be explicit; delete demo personal data when no longer needed, subject to organizer submission obligations. Do not send personal data or exact participant coordinates to external AI. Production requires separate GDPR review; this design is not legal compliance certification.

Role-based authorization; session identity from server; input limits; validate location/radius, time windows, resource IDs, stake ownership, state transitions and reward limits. Store secrets outside repo and clients. Use supported secure transport; no broad network-security bypass. Log event IDs/results without secrets or raw location unless necessary. Avoid exposing admin endpoints to public anonymous clients. Restrict any demo location override to explicit test mode, label in UI and never accept as production evidence.

## Test scenarios

| Risk | Minimal verification |
|---|---|
| Double claim | Two clients attempt unique chest; exactly one succeeds; retry does not duplicate |
| Duplicate quest reward | Concurrent claim and repeated request issue one grant |
| Bad proximity | Outside radius / poor accuracy / expired spawn rejected |
| Attendance | In-zone time within schedule advances; gaps, invalid samples and outside zone do not |
| AI validation | Reject nonexistent references, unsupported objectives, invalid time or reward |
| AI outage | Manual draft available with honest label, no false success |
| Duel double stake | Locked item cannot be reused or transferred before resolution |
| Duel score and payout | Late/duplicate answers rejected; tie unlocks; winner transfer occurs once |
| Unauthorized action | Participant cannot publish placements or edit wealth; cross-event access rejected |
| Reconnect | Both clients restore server state after disconnect; no lost or duplicate grants |
| AR tracking | Unsupported device, permission denial, poor light and lost tracking handled |
| Assets | Missing asset key yields safe visual fallback |
| Camera privacy | No frames transmitted or stored; consent for filming/demo |

## Technical risks and fallback

Unity Android setup / ARCore hardware compatibility: early real-device test in authorized build window. If unavailable, choose visibly labeled camera overlay or map fallback and state what is missing. Indoor GPS: controlled demonstration location mode, not proof of actual presence. Venue networking: permission, reachable endpoint, local mock map with proper licensing; AI requires connectivity. SignalR in Unity: REST polling with server snapshots. SQLite contention: short transactions, uniqueness constraints, explicit conflict handling. Time: preserve chest and NPC quest loops before duel/polish. Record actual risks in final README during contest.
