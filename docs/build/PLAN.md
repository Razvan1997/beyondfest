# BeyondFest — plan de construcție (12 dec 2026)

Rol A = backend + AI + admin · Rol B = participant AR + HUD + avatar.
Legenda: `[ ]` de făcut · `[~]` în lucru · `[x]` gata și verificat pe telefon · `[-]` tăiat (cu motiv).

## Milestone-uri

- [x] **M0** (10:45): telefonul vede un cub AR pe podea prin URL-ul public — atins la 10:34, confirmat de owner pe telefonul Android de demo
- [x] **M1** (12:30): admin plasează un marker → telefonul îl vede live — atins la 11:35, confirmat de owner („merge pe telefon, apare live”)
- [ ] **M2** (14:30): cufăr colectat o singură dată, inventar + avere actualizate, test de concurență verde
- [ ] **M3** (17:00): scenariul S1 (colectare, mod demo) → draft validat → aprobare → NPC oferă quest → finalizat → recompensă → metrici reale
- [ ] **Freeze** (20:00): release, backup DB, fallback pe laptop, 3 rulări end-to-end cronometrate
- [ ] **Pitch** (21:30): filmul de deschidere + filmul de final + rezerva demo, randate și verificate, copiate pe laptop și pe stick, 2 repetiții cronometrate

## Felii

| # | Felie | Rol | Depinde de | Status | Notă |
|---|---|---|---|---|---|
| 1 | `identity-world`: join cu cod + nickname → JWT; festival seed, cu zonele ca poligoane (listă de puncte `lat`/`lng`, JSON); GET lume publicată | A | — | [x] | doc 09, D19 · început 10:40 · cod și teste gata la 11:00 · confirmat de owner pe telefon la 11:35 |
| 2 | `admin-map`: hartă Leaflet cu zonele desenate din seed, plasare cufăr/NPC, publicare, SignalR „world changed”; serverul respinge plasarea în afara zonelor autorizate sau într-o zonă interzisă (test) | A | 1 | [~] | doc 09, D19 · început 11:07 · cod și teste gata la 11:23 · harta organizatorului e **Google Maps (satelit)**, cerută de owner la 10:50 (el a legat facturarea și a acceptat termenii); Leaflet + OSM rămâne harta participantului și rezerva organizatorului · confirmat de owner la 11:35: telefonul vede live ce se publică |
| 3 | `avatar-hud`: onboarding, avatar SVG (4–5 categorii), ecran AR cu HUD | B | 1 | [ ] | |
| 4 | `play-world`: markerii publicați în AR, deblocare GPS (poziția trimisă la ~3 s sau 5 m, doar cu ecranul de joc deschis), mod de locație demo etichetat, pe aceeași conductă | B | 2, 3 | [ ] | → M1 · doc 09, D20 |
| 5 | `chest-claim`: claim atomic + inventar + avere (valori întregi) + leaderboard + test de concurență; mostrele cu precizie slabă nu deblochează; tipul „premiu” în catalog (fără G, cu loc de ridicare) și voucherul demo în cufărul din Sponsor Corner | A | 2 | [ ] | doc 09, D20 · doc 10, D21 |
| 6 | `chest-ar`: cufăr GLB pe podea, tap → animație după confirmarea serverului; recompensa și inventarul arată și premiul demo, cu eticheta „De ridicat” | B | 4, 5 | [ ] | → M2 · doc 10 |
| 7 | `ai-quest` (mod demo): schema draftului + `ScriptedQuestGenerator` cu scenariile S1–S4 + `QuestDraftValidator` (zona verificată geometric; teste: S1–S3 trec, S4 respins) + panoul cu chip-uri și insigna „Mod demo” + aprobare + quest pe NPC | A | 2 | [ ] | doc 06 |
| 8 | `npc-quest`: NPC în AR, dialog, acceptare, jurnal, progres de colectare, recompensă | B | 6, 7 | [ ] | → M3 |
| 9 | `metrics`: acceptări, finalizări, colectări, jucători; înainte/după | A | 5, 7 | [ ] | → M3 |
| 10 | `attend-quest` (P1): întâi intrarea în zonă, înregistrată o dată per jucător (metrica pe zone + notificare în HUD), apoi scenariul S1b: zonă + fereastră, mod demo accelerat etichetat | A | 7 | [ ] | doc 09, D20 |
| 14 | `zone-editor` (P1, bonus): dezactivarea unei zone din admin, apoi desenarea și editarea pe hartă; rezerva e cercul | A | M3 stabil, duelul în grafic | [ ] | doc 09, D19 |
| 15 | `prize-pickup` (P1, **primul după M3**): intrarea în zonă (vizitatori unici) + codul arătat în zona „Punct de premii” + butonul „Ridicat” în admin + stoc + cifrele „Premii acordate / ridicate”. Teste: fără acordare peste stoc, cod validat o singură dată | A+B | M3 stabil | [ ] | doc 10, D21 |
| 11 | `duel` (P1): telefon vs. iPhone/browser, 3 întrebări din setul fix de trivia (fără AI), mize blocate, transfer atomic; premiile reale nu pot fi miză | A+B | felia 15 gata și timp rămas | [ ] | |
| 13 | `ar-assets`: registrul cheie → model + obiectul de rezervă, `chest_starter` și `coin_bundle` (P0, până la ~12:15), apoi NPC (P0, până la ~14:30) și P1; previzualizări în 4 unghiuri, apoi testul pe telefon | Claude (`bf-3d-artist`) + B | M0 | [ ] | doc 08 → feliile 6 și 8 |
| 12 | `pitch-motion`: `/motion scenarii` (10:00) → `motor` (~13:00, în fundal) → `capturi` (după M3, 25 min) → `film` → `render` (20:00) | Claude (`bf-motion-designer`) + A | M1, M3 | [ ] | doc 07 |

## Ordinea tăierilor

animații → duel → quest de prezență → ridicarea premiilor cu cod (voucherul din cufăr rămâne) → mini-hartă → opțiuni de avatar.
La resursele 3D: `guide_arrow` → `chest_rare` → animațiile NPC în afară de idle și talk → confetti. Nu se taie: cufărul cu capacul animat, NPC-ul, obiectul de rezervă.
În filme: efectele sonore → motion blur cu multe subcadre → actele 3D → rezerva compusă (rămâne înregistrarea scrcpy brută). Nu se taie: filmul de deschidere (măcar 30 s) și filmul de final (măcar cifrele + logo-ul).
Nu se taie: cufărul independent, NPC + quest din scenariul Game Master (mod demo), metricile reale.

## Jurnal (cel mai nou sus)

- 11:35 — **M1 atins**, cu 55 de minute înainte de termen. Owner-ul a confirmat pe telefon, prin URL-ul public: ce publică organizatorul apare live la participant. Feliile 1 și 2 sunt bifate. Cheia Google Maps e restricționată pe adresele noastre din 11:29.

- 11:23 — Felia 2 `admin-map`, cod și teste gata. Server: catalogul fix (2 cufere, 2 colecționabile, 3 NPC), `POST /api/admin/spawns` (ciornă; serverul decide zona, raza și starea și refuză poziția dintr-o zonă neautorizată sau din afara zonelor), `POST /api/admin/world/publish`, `POST /api/admin/spawns/remove`, mesajul SignalR „WorldChanged” către grupul festivalului. 62 de teste verzi (inclusiv: un participant conectat la hub primește anunțul la publicare și nimic la o ciornă). Client: consola organizatorului cu catalog, hartă, proprietăți și „Publică”; pagina participantului cu harta și lista „Pe hartă acum”, actualizate live. Verificat în Chrome pe PC: plasare din interfață, refuzul din Backstage, publicare, apariția la participant fără reîncărcare. **Nevăzut încă pe telefon.**
- 11:13 — Decizie owner: harta organizatorului pe Google Maps (imagini din satelit), ca să vadă mai ușor unde plasează. Owner-ul a legat un cont de facturare la proiectul lui Google Cloud, a acceptat termenii și a activat Maps JavaScript API; cheia stă doar în `client/.env.local` (în afara git-ului). Fără cheie sau dacă Google nu se încarcă, consola trece singură pe Leaflet + OpenStreetMap. Harta participantului rămâne Leaflet + OSM. Locul festivalului e în continuare un punct de test din București, etichetat „Locație demo” pe ambele hărți.
- 11:06 — Modelele 3D din primul lot (registru, obiect de rezervă, cufăr, teanc de monede, NPC CC0) și imaginile mock-up-urilor sunt în repo, în două commit-uri separate. Serverul servește fișierele `.glb` (test).

- 11:00 — Felia 1 `identity-world`, cod și teste gata: join cu cod + nickname → token (7 zile), autentificarea organizatorului cu parola din configurația serverului, festivalul de test „BeyondFest Demo” (`BF-DEMO`) cu 6 zone ca poligoane în jurul unui centru configurabil, `GET /api/world` (participant) și `GET /api/admin/world` (organizator), funcția punct-în-zonă cu teste. 45 de teste verzi, inclusiv 12 intrări simultane cu același nickname → un singur jucător. Ecranele de intrare (participant și organizator) verificate în Chrome pe PC. **Nevăzut încă pe telefon.** Centrul festivalului e deocamdată un punct din București, nu sala reală.
- 10:59 — `npm run build` în `wwwroot` a oprit `dotnet watch` (eroare internă a uneltei); serverul a fost repornit într-un minut. De acum verificarea de build se face într-un folder separat.

- 10:34 — **M0 atins.** Pe telefonul Android de demo (Chrome 158), prin URL-ul public, sesiunea AR a pornit și două cuburi au fost plasate; owner-ul a confirmat că vede cubul. De confirmat: că rămâne pe loc când te plimbi în jurul lui. Pe iPhone pagina arată corect mesajul „nesuportat”.
- 10:23 — Schelet gata: server .NET 10 (`/health`, hub gol `/hubs/game`, SQLite, 3 teste verzi), client React + Vite + Tailwind + shadcn cu tema BeyondFest, rutele `/admin`, `/play`, `/play/ar-test`, tipuri TS generate din OpenAPI. Tunel ngrok pornit spre Vite. Pagina de test AR e scrisă și servită public; **M0 așteaptă confirmarea owner-ului pe S24** (nimic din ea nu a rulat încă pe telefon).
- 10:16 — Primul commit (doar planificare + configurarea Claude Code) și repo-ul privat `beyondfest`. Fișierele din 9 dec care nu sunt documente (`docs/3d models/`, arhiva de design) au rămas în afara git-ului, până decide owner-ul.
- 10:10 — Start construcție, autorizat de owner. Lucrăm pe PC, remote.
