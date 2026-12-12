# 12 — Remote development, deployment and operational readiness

## Owner's preferred setup (not yet organizer-approved)

- Windows workstation at home: all editing, Claude Code, .NET and React development, Unity Android build, persistent database, runtime AI integration.
- Competition laptop: AnyDesk remote control, browser for admin and a minimal second-player client, USB screen mirroring with scrcpy, ADB for installing the APK. No requirement to run the Unity editor on this laptop.
- One physical Android phone: primary participant, camera, GPS, AR, avatar, quests, chests and duels. Exact model, ARCore compatibility and permissions must be checked.
- All team members remain physically present as required. Only the participating team performs development, during authorized hours. Remote workstation use and phone/network access require organizer clarification. Do not equate own software permission with remote development permission.

## Candidate environment

Home PC: preferably 32 GB RAM, recent 6–8+ core CPU, SSD/NVMe with roughly 150 GB free, GPU suitable for Unity editing; 16 GB may work with limited concurrent tools. These are planning estimates, not official minimums. Install standard tools only within permitted preparation boundaries: .NET SDK, Git, Node LTS compatible with Vite, editor, Unity LTS with Android Build Support/SDK/NDK/OpenJDK, Claude Code, AnyDesk and ngrok. No separate Android Studio, local LLM, Docker or database service necessary for the proposed baseline. Check actual versions and hardware during analysis. Laptop: AnyDesk, browser, scrcpy/ADB, sufficient free disk for release and backups. Test USB cable and phone developer options. Claude coding subscription and runtime model API access are separate; verify quotas and account access.

## Single-origin remote release

Prefer one ASP.NET Core deployment serving the compiled React SPA and REST API, optional SignalR hub and health check; one persistent SQLite database on the home workstation. The app binds to a local port, e.g. 5000. ngrok exposes that local server using one public HTTPS origin. No separate public Vite development server; no Node process needed for serving compiled static admin assets. SPA routing must not intercept API or hub requests. Use relative API URLs in browser. Handle trusted forwarded headers safely and verify HTTPS redirects do not loop. Keep external host URL configurable in Android without recompiling. Stable domain availability and actual ngrok quota depend on the account; verify rather than hardcoding a made-up public address. Reference: https://ngrok.com/docs/ and https://ngrok.com/pricing.

Conceptual public routes (names are suggestions): /admin for organizer; /play or /demo-player for second player; /api for game; /hubs/game if SignalR is selected; /health for non-sensitive readiness. Keep admin role authorization separate from player permissions. Public tunnel is not authentication. Never expose the database, development tools, secrets, unauthenticated admin mutations or diagnostic internals. Store runtime AI keys on server, outside git and release archives. Check browser warning/interstitial behavior and non-browser API compatibility. No APK distribution through an unprotected server by default.

## Android and second-player strategy

Build an installable Android APK (not a store-only app bundle) in the authorized window. Transfer it to the laptop/phone using an approved method; install manually or using ADB. Verify on a real phone early; screen sharing does not replace AR compatibility. Bundle essential models, textures and HUD assets to reduce transfer. Provide a server URL setting and reconnect feedback. Use a minimal browser-based player in the React application for the second identity: register/join, view available items, receive/accept challenge, select stake, answer synchronized questions, view settlement and ranking. No browser AR requirement. It must use the same backend rules and real independent sessions; do not make a fake opponent appear as live multiplayer. If duel is not ready, defer it and do not claim it works.

## Network and demo fallback

Prefer event-driven updates if client integration is stable; otherwise use bounded polling only for active screens, with cancellation, backoff and refresh on reconnect. Two clients polling once per second for 12 hours would make 86,400 requests. Check actual ngrok limits and monitor usage rather than assume a plan quota. Avoid streaming camera frames through tunnel: AR rendering stays on device. Laptop mirrors phone via USB. Admin and player sessions should be separate tabs/profiles with pre-tested credentials. No permanent location history for demonstration.

| Failure | Response |
|---|---|
| AnyDesk unavailable | Use latest authorized source snapshot and local release if permitted; do not depend on remote session for presentation |
| Tunnel / home internet / power fails | Self-contained server + built React + consistent database backup on laptop; phone switches URL on approved local network |
| Venue connectivity fails | Approved hotspot or local network; preloaded fictional festival map; saved AI output clearly labeled |
| Runtime AI fails | Show a previously generated and approved mission from the build window; label it, do not claim live generation |
| GPS / AR fails indoors | Use clearly labeled demo-location or camera-overlay fallback; never claim it proves genuine geo-tracking |
| Live demo becomes impossible | Use a recording of an actual working build created during allowed hours, if organizer permits; distinguish recording from live use |

Local fallback requires testing laptop CPU/OS/runtime and firewall, phone reachable LAN IP, Android HTTPS or carefully scoped local HTTP configuration, database persistence, and network permission. A self-contained Windows publish is a candidate. Do not copy a live SQLite database unsafely; use a consistent backup or stop writes first. Avoid exposing a local HTTP server on the public internet. Keep secrets separate. Record actual completed capabilities, build version and known limitations.

## Readiness gates

Before event (general preparation only if permitted): confirm AnyDesk unattended access with strong authentication/2FA, power settings, home connection (Ethernet preferred), available storage, Android AR support, device cable, ordinary tool access and account quotas. No project implementation or project-specific setup before authorization. During event: first physical-device APK/network check, public HTTPS health check, complete admin→phone interaction, second client test, stable release, local fallback and rehearsal. Preserve a repository and organizer access for required retention; a transient ngrok URL alone is insufficient. Verify exact submission instructions. No code or executable scripts are supplied here; build and packaging automation may be implemented only in authorized phase.
