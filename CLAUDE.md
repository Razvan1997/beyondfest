# BeyondFest — reguli de proiect

Joc AR multiplayer pentru festivaluri, cu „AI Game Master” pentru organizator. Ideea, într-o propoziție: **organizatorul pune premii pe harta festivalului, acolo unde vrea să ajungă publicul** (la scena mică, într-o zonă liberă, la standul unui sponsor). Clientul e organizatorul; sponsorii lui beneficiază, nu cumpără nimic (`docs/analiza/10-premii-si-sponsori.md`). Echipa **RG Digital Technologies** (2 oameni), la **HACKSTAGE 2026**, București.
Sursele de adevăr: `docs/planning/` (cerințele produsului, docs 01–15), `docs/analiza/` (deciziile de stack și planul pe 12 ore), `.claude/memory/STARE.md` (starea de acum).

Owner-ul comunică în **română**. Codul, identificatorii, commit-urile și documentația tehnică sunt în **engleză**.

## Faza și poarta de construcție (lege)

Faza curentă e scrisă pe prima linie din `.claude/memory/STARE.md` (`Faza: PRE-EVENT` sau `Faza: BUILD`).

- **PRE-EVENT** (până pe 12 dec 2026, ora 10:00): doar analiză, cercetare și pregătirea mașinilor (`/setup`). **Nu se creează cod de produs, schelet de proiect, migrații sau asset-uri.** Art. 5.2 din regulament: codul scris înainte de eveniment nu poate fi folosit, chiar dacă e open-source.
- **BUILD** începe doar prin `/start`, după ce owner-ul confirmă explicit că fereastra oficială s-a deschis. Ceasul sistemului singur nu e autorizare.
- Construcție: **12 dec, 10:00–22:00** (Art. 2.2). Locația se închide la 22:00 (Art. 12.5). Predarea: **13 dec, 10:00–11:00**. Nu planifica muncă peste noapte decât dacă organizatorul a confirmat în scris (vezi STARE.md).
- Ce s-a pregătit înainte (acest `CLAUDE.md`, `.claude/`, `docs/`) e configurare de unelte și planificare, nu produs. Se declară la predare.
- **Repo-ul git se creează la `/start`**, nu înainte: primul commit conține doar materialele pregătite (fără cod), iar scheletul vine într-un commit separat. Astfel juriul vede clar granița. Până atunci, folderul se mută între mașini prin copiere.
- Unde `docs/planning/` cere un apel AI real (docs 05, 08 A4, 13–15), are prioritate decizia de mod demo din `docs/analiza/06-ai-game-master-demo.md`.

## Stack (decis, vezi `docs/analiza/02-stack-recomandat.md`)

| Zonă | Alegere |
|---|---|
| Backend | ASP.NET Core **.NET 10**, Minimal APIs, **un singur proiect** (monolit modular, foldere pe capabilități) |
| Date | EF Core + **SQLite** (un fișier). Tranzacții scurte, indexuri UNIQUE pentru invariante. Valori și avere ca numere întregi, timp ca `DateTime` UTC |
| Realtime | **SignalR** (`/hubs/game`), polling doar ca rezervă |
| Contract | OpenAPI generat de server → tipuri TS generate în client (`openapi-typescript`). Nu se scriu de mână tipuri duplicate |
| Client | **un singur** proiect React + TypeScript + Vite, rute `/admin` (organizator), `/play` (participant AR + jucătorul 2) |
| UI | Tailwind + shadcn/ui, temă după `docs/analiza/04-design-din-RGScreens.md` (grafit, accent lime `#cdf551`, Inter, auriu pentru avere) |
| AR | **WebXR** `immersive-ar` (Chrome Android, ARCore) prin `@react-three/fiber` + `@react-three/xr` + `drei`; HUD prin `dom-overlay`; resurse 3D low-poly **procedurale în R3F**, NPC `.glb` CC0 doar cu acordul organizatorului (doc 08) |
| Fallback AR | camera `getUserMedia` + giroscop (3DoF), **etichetat** „fără tracking spațial” |
| Hartă | React Leaflet + tile-uri OSM (cu atribuire) |
| Zone și apropiere | Zonele festivalului sunt **poligoane** (listă de puncte `lat`/`lng`, JSON în SQLite), venite din seed și verificate pe server, în memorie. Desenarea pe hartă e bonus după M3. Poziția jucătorului ajunge la server ca mostre validate (precizie, perimetru, timpul serverului). Decizii owner 9 dec, `docs/analiza/09-harti-zone-si-proximitate.md` |
| Auth | JWT pentru participant (join cu cod de eveniment + nickname), rol admin cu parolă din configurația serverului |
| AI Game Master | **fără model AI la runtime** (decizie owner, 7 dec): `IQuestGenerator` implementat de `ScriptedQuestGenerator`, care întoarce drafturile **scenariilor demo pregătite** (S1–S4, `docs/analiza/06-ai-game-master-demo.md`). UI-ul arată insigna „Mod demo — scenarii pregătite”. Draftul trece prin validatorul real și prin aprobare. Dialogul NPC și trivia sunt text fix în seed |
| Release | un singur origin: ASP.NET servește build-ul React din `wwwroot` + `/api` + `/hubs` + `/health`; expus prin ngrok sau Cloudflare Tunnel |

Structura (o creează `/start`, nu există înainte):
```
src/BeyondFest.Server/        Program.cs, Features/{Identity,World,Inventory,Quests,Ai,Duels,Metrics}, Data/, wwwroot/
tests/BeyondFest.Tests/       xUnit — invariantele (claim, reward, duel, validare AI)
client/                       React + Vite; src/{admin,play,shared}; src/api/schema.d.ts (generat)
docs/build/                   PLAN.md (felii + bife), AI-DISCLOSURE.md, LICENSES.md, SUBMISSION.md, PITCH.md
tools/models/                 scripturile resurselor 3D (export GLB, previzualizare); componentele în client/src/play/models/ (doc 08)
pitch/                        filmele de motion design ale pitch-ului (motor propriu cadru cu cadru → ffmpeg), create de /motion; vezi docs/analiza/07
```

## Invarianți (nu se încalcă)

1. **Serverul e autoritar**: proprietatea, eligibilitatea, timpul, scorul și recompensele se decid pe server. Clientul nu trimite niciodată sume, avere sau „am terminat”.
2. **Claim atomic și idempotent**: un index UNIQUE (spawn, player) și grantul de inventar în aceeași tranzacție. O cerere repetată întoarce rezultatul existent, nu un al doilea grant.
3. **Recompensa unui quest se acordă o singură dată**: stare persistată + constrângere în DB, nu doar un `if` în cod.
4. **Generatorul de quest-uri (acum scriptat, poate fi AI în viitor) nu scrie în DB și nu acordă nimic.** Produce un draft → `QuestDraftValidator` validează (ID-uri existente, zonă autorizată, ferestre de timp, buget de recompensă, tipuri de obiectiv suportate) → adminul aprobă → abia apoi se publică. Textul liber care nu e un scenariu primește un răspuns onest („doar scenarii pregătite în modul demo”), nu o improvizație. Fără întârzieri false de tip „AI-ul se gândește”.
5. **Averea e derivată** din inventar (suma valorilor). Nu există un câmp de scor care se poate scrie.
6. **Duel**: mizele blocate atomic; un item blocat nu se pune de două ori; plata se face o singură dată; egalitate sau anulare → ambele mize se deblochează. Răspunsurile corecte nu ajung la client înainte de rezolvare.
7. **Secretele stau doar pe server** (parolă admin, token de tunel; o eventuală cheie AI viitoare): `dotnet user-secrets` sau variabile de mediu, niciodată în git, în client sau în capturi.
8. **Onestitate în demo**: orice simulare (AI Game Master în mod demo, locație demo, prezență accelerată, camera-overlay) e **etichetată vizibil** în UI și spusă în pitch. Scenariile pregătite nu se prezintă niciodată ca generare AI live. Nu se afirmă că merge ceva netestat.
9. **Fără bani reali**, fără date personale trimise la AI, date de test fictive (artiști, program, sponsori). **Premiile reale** (vouchere, obiecte de la sponsori; doc 10) nu au valoare în G și nu intră în avere sau clasament; se acordă în limita stocului, în aceeași tranzacție cu claim-ul, și se ridică o singură dată, cu un cod verificat pe server. **Pot fi miză la duel** (decizie owner, 12 dec, 15:40): doar un premiu al jucătorului, încă neridicat și neblocat în alt duel sau la stand; se blochează atomic odată cu duelul, iar câștigătorul îl primește o singură dată. În demo sunt fictive și etichetate. **Fără istoric de poziții**: serverul ține ultima poziție a unui jucător doar în memorie, iar în DB ajung doar evenimente derivate (intrarea în zonă, progresul). Adminul vede numere pe zonă, nu poziții individuale.
10. Coordonate WGS84 (lat/lng), timp UTC pe server și afișare în ora locală, ISO 8601 pe fir.

## Regula timpului (hackathon)

- Milestone-uri: **M0** (10:45) telefonul vede un cub AR prin URL-ul public · **M1** (12:30) admin plasează → telefonul vede live · **M2** (14:30) cufăr colectat o dată · **M3** (17:00) scenariul S1 (quest de colectare) → draft validat → aprobare → NPC → quest finalizat → recompensă → metrici · **Freeze 20:00**.
- Dacă la 17:00 M3 nu e stabil, **nu se începe nimic nou**. După M3, ordinea e: ridicarea premiilor (doc 10), apoi duelul, doar dacă rămâne timp.
- Ordinea tăierilor: animații → duel → quest de prezență → ridicarea premiilor cu cod (voucherul din cufăr rămâne) → mini-hartă → opțiuni de avatar. **Nu se taie niciodată**: cufărul independent, NPC + quest din scenariul Game Master (mod demo), metricile reale.
- Mereu felii verticale (server + client + test + demo), niciodată straturi construite separat. Un demo care funcționează e mai valoros decât trei funcții pe jumătate.

## Definition of Done (per felie)

Merge pe telefonul de demo prin URL-ul public · testul de invariant al feliei trece (`dotnet test`) · `npm run build` și `dotnet build` fără erori · commit + push · bifat în `docs/build/PLAN.md` · ce s-a simulat e etichetat · dependențele și asset-urile noi sunt trecute în `docs/build/LICENSES.md`.

## Agenți (`.claude/agents/`)

| Agent | Când |
|---|---|
| `bf-architect` | Înainte de orice decizie structurală: modul nou, dependență nouă, formă de date, flux între server și client |
| `bf-contract-guardian` | Obligatoriu la orice diff care atinge DTO-uri, enum-uri, rute API, mesaje SignalR sau tipurile generate |
| `bf-invariants-qa` | După fiecare felie care atinge claim, recompense, inventar, duel sau validarea AI. Tester adversarial |
| `bf-xr-specialist` | Orice lucru cu WebXR, three.js sau R3F: plasare, HUD, performanță, fallback, depanare pe telefon |
| `bf-ai-gamemaster` | Scenariile demo ale AI Game Master (S1–S4), schema draftului, regulile validatorului și testele lor; prezentarea onestă a modului demo |
| `bf-ui-designer` | Ecrane noi în admin sau participant: layout, token-uri, HUD peste cameră, stări goale și de eroare |
| `bf-demo-director` | Vocea juriului: fiecare felie e judecată pe criteriile oficiale (impact 30%, funcționalitate 25%, originalitate 20%, aplicabilitate 15%, prezentare 10%) și onestitatea demo-ului |
| `bf-research` | Documentație și versiuni de biblioteci de pe web, ca să nu aglomerezi contextul principal |
| `bf-motion-designer` | Filmele de motion design ale pitch-ului (deschidere, final, rezerva demo), după rețeta RGScreens `world-launch`, în fundal. Scrie cod doar în `pitch/` |
| `bf-3d-artist` | Resursele 3D ale AR (cufăr cu capac animat, NPC, colecționabile, marcaje), procedural în R3F, după doc 08, în fundal, verificate pe imagini. Scrie doar în `client/src/play/models/`, `client/public/models/`, `tools/models/` |

Asistentul principal implementează. Agenții planifică, verifică și dau verdicte; excepția sunt `bf-motion-designer` și `bf-3d-artist`, care lucrează în fundal, fiecare doar în căile lui. Lucrul independent rulează **în paralel**.

## Comenzi (`.claude/skills/`)

`/setup` pregătește o mașină (PC acasă sau laptop) · `/start` deschide construcția la concurs · `/slice <nume>` construiește o felie verticală cap-coadă · `/smoke` rulează verificarea end-to-end · `/status` arată ora vs. plan și ce tai · `/tunnel` pornește tunelul public · `/release` face freeze, release și fallback pe laptop · `/pitch` pregătește pitch-ul și Q&A din ce merge efectiv · `/motion` face filmele de motion design ale pitch-ului din capturi reale · `/submit` pregătește predarea (README, licențe, declarația AI) · `/save-memory` și `/load-session` salvează și reiau starea între sesiuni și între cei doi membri.

## Auto-învățare și memorie (ca în RGScreens)

- Fiecare agent își citește la start fișierul din `.claude/knowledge/`, iar la final propune lecții noi: o linie, regulă acționabilă, cu data. Asistentul principal le scrie. Maximum ~20 de lecții pe fișier.
- `.claude/memory/STARE.md` e fotografia de acum. Se rescrie la `/save-memory`; jurnalul merge în `.claude/memory/sesiuni/`. Orice sesiune care schimbă starea se închide cu `/save-memory`, iar orice sesiune nouă începe cu `/load-session`.
- Cu doi oameni pe același repo: fiecare lucrează pe zona lui (A: `src/` + `client/src/admin`, B: `client/src/play`), cu commit-uri mici și pull înainte de push. Contractul (OpenAPI) se schimbă doar cu `bf-contract-guardian`.
- Accesul la PC-ul de acasă: A prin AnyDesk (ecranul), B prin VS Code Remote-SSH peste Tailscale. Fiecare are sesiunea lui de Claude Code, în același working copy, pe un singur dev server (5080 + 5173). La `git commit` adaugi doar fișierele zonei tale (`git add src/` sau `git add client/src/play`), nu `git add -A`, ca să nu comiți munca neterminată a celuilalt.
