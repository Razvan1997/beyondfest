# 10 — Preliminary research and competition boundaries

## Official source

HACKSTAGE 2026 official rules, authenticated 3 December 2026, checked 6 December 2026: https://hackstage.ai/rules . Romanian version prevails. Organizer contact: hello@hackstage.ai. Recheck latest version and email instructions before building.

Relevant articles (paraphrased; consult original):

- 2.2, 5.1–5.3, 12.5: scheduled 12-hour build on 12 December; ideas, sketches and preliminary research allowed; project work during event. Existing public/open-source components may be used under their licenses. Prior participant-written challenge code is not allowed. Own AI/software tools permitted. Location closed overnight; no assumed overnight work.
- 4.6, 5.8: declare additional hardware as applicable; obtain organizer consent for non-laptop devices on venue network.
- 5.2, 5.5–5.7: disclose dependencies, datasets and AI assistance; submit accessible deliverables on time; only team members build, with mentors advising. Maximum 11 live finalists; pitch 4 min + questions 3 min.
- 6.2: impact 30%, functionality 25%, originality 20%, applicability 15%, presentation 10%.
- 8.1–8.4: promotional rights, non-confidential submitted ideas, and exclusive 12-month organizer option to acquire project economic copyrights for EUR 1,000 gross total, irrespective of placement; third-party components excluded. Review implications before commercialization.
- 9.1–9.5, 10.2: permission for third-party content; consent for real-person AI likeness; AI transparency; fictional test data; confidential organizer data handling; do not film others without consent.

## Preparation boundary

This package contains conceptual notes and preliminary research only. It is not a formal organizer approval of these documents. Do not generate application code, project skeletons, build configuration, migrations, custom production assets or implementation-ready prompts before the authorized build phase. Obtain written clarification about detailed design preparation, custom AI/3D assets, initial project setup and any other ambiguous activity. Use a conservative plan-only phase meanwhile. Category change is requested, not confirmed. No new registration is assumed. Do not share unnecessary confidential project details externally.

## Public references to investigate (not an approved dependency list)

| Area | Official / source link | What to verify |
|---|---|---|
| Claude Code | https://code.claude.com/docs/en/overview | Setup, plan mode and project instructions |
| Claude context | https://support.claude.com/en/articles/14553240-give-claude-context-claude-md-and-better-prompts | CLAUDE.md behavior |
| .NET | https://learn.microsoft.com/aspnet/core/ | Installed SDK, minimal API and auth |
| EF Core | https://learn.microsoft.com/ef/core/ | SQLite transaction/concurrency behavior |
| SignalR | https://learn.microsoft.com/aspnet/core/signalr/ | Client compatibility and fallback |
| React / Vite | https://react.dev/ ; https://vite.dev/ | Minimal SPA setup |
| shadcn/ui | https://ui.shadcn.com/ | Vite integration, accessible components |
| Leaflet | https://leafletjs.com/ ; https://react-leaflet.js.org/ | Map editor and compatible versions |
| OpenStreetMap | https://operations.osmfoundation.org/policies/tiles/ | Attribution and tile usage policy |
| Unity AR samples | https://github.com/Unity-Technologies/arfoundation-samples | Matching Unity/AR packages and sample license |
| ARCore | https://developers.google.com/ar/devices | Actual Android device support |
| AR Foundation | https://docs.unity3d.com/Packages/com.unity.xr.arfoundation@latest | Supported package versions |
| OpenAI | https://platform.openai.com/docs/guides/structured-outputs | Runtime structured output and SDK availability |
| Asset sources | https://kenney.nl/assets ; https://quaternius.com/ ; https://poly.pizza/ ; https://assetstore.unity.com/ | Per-asset license, redistribution, compatible rig/model |

Links are research starting points, not proof of version compatibility or license for any individual asset. No specific assets are selected or bundled. Verify source and terms at selection time; do not use copyrighted Snapchat/Bitmoji assets, artist branding or music without authorization.

## Disclosure plan (during contest)

Maintain a list of libraries/packages and versions, third-party models/icons/audio/datasets with source and license, AI coding tools (including Claude Code), runtime AI provider and which work was generated or assisted, required attribution, and exclusions from redistributable repository. Avoid including organizer confidential material in public artifacts. No keys, tokens or passwords in source control. The original source rules supersede this summary.

## Recheck on 7 December 2026

Official page rechecked; published timing and judging weights unchanged. Article 6.3 describes 1–4 scoring and impact/functionality tie-breaks; article 7.7 sets minimum 2.5 weighted points for a prize. Article 5.6 caps finalists at 11 and pitch/Q&A at 4/3 minutes. Article 5.8 requires organizer consent for non-laptop devices on venue network. AnyDesk/ngrok remote development is not specifically authorized; request written clarification. See docs 12–15. General tooling references: https://ngrok.com/docs/ ; https://github.com/Genymobile/scrcpy ; https://developer.android.com/tools/adb . Verify current plan limits, package compatibility and permissions.
