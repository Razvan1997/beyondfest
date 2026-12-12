---
name: slice
description: Construiește o felie verticală BeyondFest cap-coadă — contract, server, client, test de invariant, verificare pe telefon, commit și bifă în PLAN. Folosește agenții potriviți în paralel. Exemple de felii — identity-world, admin-map, avatar-hud, play-world, chest-claim, chest-ar, ai-quest, npc-quest, metrics, attend-quest, duel.
argument-hint: "<nume-felie> [nota]"
disable-model-invocation: true
---

# /slice — o felie verticală, gata de arătat

Argument: **$ARGUMENTS**. Primul cuvânt e felia din `docs/build/PLAN.md`; restul e o notă a owner-ului.

**Poarta:** dacă `.claude/memory/STARE.md` nu începe cu `Faza: BUILD`, te oprești și spui că felia se construiește doar după `/start`.

## 1. Înțelege (≤ 5 minute)

- Citește rândul feliei din `docs/build/PLAN.md` (rol, dependențe), secțiunea relevantă din `docs/planning/docs/` și `.claude/knowledge/implementation.md`.
- Dacă o dependență nu e gata, spune-o și propune ce parte se poate face fără ea.
- Marchează felia `[~]` în PLAN.

## 2. Planifică, în paralel, doar agenții de care e nevoie

Lansează **în același mesaj** (rulează concurent) agenții potriviți:

| Felia atinge | Agent |
|---|---|
| entități, indexuri, module, dependențe noi | `bf-architect` |
| ecran nou sau HUD | `bf-ui-designer` |
| WebXR, three.js, GPS, camera | `bf-xr-specialist` |
| un model 3D nou sau schimbat (cheie de asset, animație) | `bf-3d-artist` (în fundal; scrie doar în căile lui) |
| scenariile demo S1–S4, schema draftului sau validatorul (AI Game Master, mod demo) | `bf-ai-gamemaster` |
| API-ul unei biblioteci pe care nu-l știi sigur | `bf-research` |

Nu chema agenți pentru decizii evidente: fiecare agent costă timp. O felie mică poate să nu aibă nevoie de niciunul.

## 3. Contractul întâi

- DTO-urile, rutele și mesajele SignalR ale feliei se scriu întâi pe server. Pornești serverul, rulezi `npm run gen:api` în `client/` și abia apoi scrii clientul pe tipurile generate.
- Dacă ai atins contractul: `bf-contract-guardian` pe diff. Un verdict **RUPT** se repară înainte de a merge mai departe.

## 4. Implementează

- Server: `src/BeyondFest.Server/Features/<Capability>/` (endpoint-uri, entități, logică). Invarianții din `CLAUDE.md` sunt legi: autoritate pe server, index UNIQUE + tranzacție, idempotență.
- Client: `client/src/admin/...` sau `client/src/play/...`, componente shadcn și token-urile temei. Stările de încărcare, gol, eroare și succes.
- Orice simulare primește o insignă vizibilă în UI.
- Două persoane pe același repo: atingi doar zona rolului tău. Ce e comun (`client/src/api`, `Program.cs`) se schimbă scurt și se comite imediat.

## 5. Testează

- Un test xUnit pentru invariantul feliei (concurență sau idempotență, dacă felia acordă ceva). `dotnet test` verde.
- `dotnet build` + `npm run build` fără erori.
- Dacă felia atinge claim, recompense, inventar, duel sau AI: `bf-invariants-qa` pe diff. Problemele grave se repară acum.
- **Pe telefon**, prin URL-ul public: owner-ul confirmă că vede ce trebuie. Fără confirmare, felia nu e `[x]`.

## 6. Închide

- `git add` doar fișierele feliei, apoi `git commit -m "feat(<felie>): ..."` + `git pull --rebase` + `git push`.
- PLAN: `[x]` + ora; jurnal de o linie. Dacă a închis un milestone (M1/M2/M3), cere-i lui `bf-demo-director` verdictul „se poate arăta?”.
- `docs/build/AI-DISCLOSURE.md`: o linie despre ce s-a generat sau asistat. `docs/build/LICENSES.md`: pachetele și asset-urile noi.
- Lecțiile propuse de agenți se scriu în fișierele lor din `.claude/knowledge/`.
- Raportează owner-ului în 3–5 rânduri: ce merge, cum se vede pe telefon, ce urmează și ora față de plan. Dacă ești în urmă cu peste 30 de minute față de milestone, recomandă `/status`.
