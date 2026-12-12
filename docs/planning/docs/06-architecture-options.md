# 06 — Architecture options for Claude to evaluate

## Fixed boundaries

One ASP.NET Core modular monolith with game rules, REST API, persistence and optional real-time hub in one server process. One database. Web admin is not Blazor; React preferred. Mobile client is independent but not a backend service. Resource catalog is a module and asset collection, not a microservice. Avoid distributed queues, Kubernetes, separate Node backend or complex enterprise patterns for this demo.

Conceptual flow: Mobile app and React admin → authenticated HTTPS/REST (optional SignalR notifications) → .NET monolith → database. Server alone contacts runtime AI. React can be served as compiled static files by ASP.NET Core or separately during development; mobile accesses the same API. Models bundled with app where practical.

## Proposed baseline (not locked except .NET and non-Blazor)

| Area | Candidate | Reason / check |
|---|---|---|
| Backend | ASP.NET Core .NET 10, Minimal APIs | Team C# experience; confirm installed SDK and compatible packages |
| Persistence | EF Core + SQLite | Single-host demo; validate concurrency and transactions; PostgreSQL only if needed and ready |
| Admin | React + TypeScript + Vite | Fast SPA, no server-side rendering required |
| Admin design | Tailwind + shadcn/ui + Lucide | Existing UI components; keep setup minimal |
| Maps | Leaflet / React Leaflet + authorized map tiles or festival image | Click-to-place coordinates; verify provider terms/connectivity |
| Mobile | Unity 6 LTS + C# | Native AR Foundation, prefabs, HUD; build time and experience risk |
| AR | AR Foundation + matching ARCore XR plugin (Android) | World-tracked local placement; check phone support and lighting |
| Avatar | Modular 2D layers or 3D prefab | Choose simplest customizable original asset pipeline |
| Networking | REST first, SignalR for notifications if feasible | Polling fallback; validate Unity compatibility before committing |
| Auth | Server-issued guest session / JWT bearer + admin role | No complex account portal; credentials not hardcoded |
| AI | OpenAI or other authorized provider SDK/API | Structured draft generation; no personal data |

## Mobile alternatives to compare

A. Unity native: strongest fit for 3D AR/HUD; risk editor setup, Android SDK, actual APK deployment, compatible phone, developer familiarity. Verify sample on real hardware during authorized build time before feature work. ARCore support is device-specific.

B. Native Android + ARCore: genuine AR with direct native controls; adds Kotlin/Java or bindings and separate learning effort. Consider only if team expertise outweighs Unity risk.

C. Web/PWA with camera and WebXR where supported: easy sharing and React reuse; inconsistent browser/device support for world-tracked AR, secure context requirements, location/camera permissions. A camera overlay using 2D/3D rendered in screen space is a fallback, not equivalent to tracked AR. Compare honest demo coverage rather than calling it native AR. Do not assume iOS WebXR support.

D. .NET MAUI or React Native with AR plugin/native bridge: potential UI productivity, but plugin maintenance and native integration risk; use only with verified working setup and familiarity.

Evaluate each against true AR, avatar, HUD, GPS, build/deploy speed, two-device compatibility, team skills, offline behavior and time. Recommend one primary and one clearly labeled fallback. Precise geospatial/VPS anchoring is not needed for demo; GPS eligibility and local AR are sufficient. If the team has no AR-capable device, state the limitation and choose an honest alternative.

## Architecture style

Group features by capability (identity/players, festival/world/resources, inventory/economy, NPC/quests, trivia/duels, rankings/metrics, AI). One application project or a few internal projects as Claude recommends. No generic repository over EF Core, unnecessary mediator, event sourcing or multi-layer ceremony. Keep dependencies explicit and contracts stable early. Use transactions, uniqueness constraints and concurrency guards for all valuable state transitions. Polling should be modest and stop when inactive. For local dev, ensure same-origin or constrained CORS; use TLS or carefully isolated demo network with explicit permission. Do not disable platform network security globally; choose a supported local dev configuration.

## Deployment concept

One laptop/server or approved hosted endpoint; two devices connect to it. Verify organizer permission for phones on venue network, firewall, client isolation, TLS, camera/GPS permission, internet for AI and maps. Own hotspot only if permitted and not disruptive. Do not assume any network setup is authorized. Keep an authorized local/offline demonstration path for the core backend and map. No secrets in submitted artifacts. Production scaling and availability are separate from MVP.

## v2 deployment preference

Evaluate the owner’s preferred single-origin AnyDesk/ngrok setup, one Android phone and browser opponent from doc 12. Do not treat remote development as approved. Minimize request traffic, keep state authoritative, and consider an approved local fallback.
