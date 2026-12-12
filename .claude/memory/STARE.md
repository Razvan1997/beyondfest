Faza: BUILD

Start construcție: 12 dec 2026, 10:10, autorizat de owner (a confirmat că organizatorul a dat startul oficial).
Răspunsurile owner-ului la `/start`: lucrăm **pe PC, remote** (în STARE.md nu era notată o confirmare a organizatorului pentru lucrul remote; alegerea e a owner-ului); telefonul S24 e pregătit complet (USB la laptop, `adb devices`, Play Services for AR, „Hit Test”); organizatorul a spus **da** la întrebarea 9 (motorul RGScreens ca unealtă externă → **drumul A** pentru filme) și la întrebarea 10 (**NPC din bibliotecă CC0**).

URL public: https://3913-2a02-2f08-6615-5200-b829-3cf3-1c54-cd8e.ngrok-free.app (mod `dev`, tunel ngrok spre Vite 5173, pornit 10:23; planul gratuit arată o pagină de avertizare la prima deschidere în browser). Se schimbă la fiecare repornire a tunelului.
Rulează în fundal pe PC: `dotnet watch` (5080), `npm run dev` (5173), `ngrok http 127.0.0.1:5173`.
Repo: https://github.com/Razvan1997/beyondfest (privat). **M0 neconfirmat**: pagina `/play/ar-test` e servită public, dar nu a fost încă rulată pe S24.

# STAREA PROIECTULUI — fotografia curentă
*(9 dec 2026, dimineața. Se rescrie la fiecare /save-memory)*

## Unde suntem

Nu există cod de produs (corect: Art. 5.2). Există planificarea (`docs/planning/`), analiza (`docs/analiza/`) și configurarea Claude Code (`CLAUDE.md`, `.claude/`).

Folderul proiectului e pe **PC-ul de acasă** (32 GB RAM), la `C:\Users\Razvan\projects\BeyondFest` (8 dec). Nu e încă repo git (se creează la `/start`).

Brief de design pentru mock-up-uri (Claude Design): `docs/design/claude-design-brief.md` (8 dec). Ecranele au ID-uri (M-01…M-20 mobil, A-01…A-16 admin). Mock-up-urile sunt schițe de referință: HTML-ul, CSS-ul și SVG-urile produse de unealta de design nu se copiază în produs (Art. 5.2).

Prompt pentru modelele 3D din AR: `docs/design/prompt-modele-3d.md` (8 dec). Descrie piesele (forme, mărimi, culori, animații), fără cod. `bf-3d-artist` îl citește la start. Modelele se fac doar din 12 dec 10:00; o repetiție în modul `PREVIZUALIZARE` înainte de concurs se face în afara folderului, iar codul ei nu se copiază în produs. Propuneri de confirmat: cheile `emerald`, `npc_explorer`, `npc_barista`, tonurile de grafit ale obiectelor, accesoriul NPC violet.

Analiza hărților din BoardApi (9 dec): `docs/analiza/09-harti-zone-si-proximitate.md`. Repo-ul e clonat în `C:\Users\Razvan\projects\BoardApi`, doar pentru citit; din el luăm principii, nu cod (Art. 5.2).

Planurile sunt aliniate la deciziile din 9 dec: `docs/analiza/03` (planul orar), `docs/analiza/06` (S1 și S1b), `docs/analiza/05` (registrul), `docs/analiza/10` (premii și sponsori), `CLAUDE.md` (ideea într-o propoziție, stack, invariantul 9, M3, ordinea tăierilor), șablonul `PLAN.md` din `/start` (feliile 1, 2, 4, 5, 6, 7, 10 și feliile noi 14 și 15), skill-ul `/status` și brief-ul de design.

## Decizii owner din 9 dec 2026

- **S1 e quest de colectare** (2 teancuri de monede la Discovery Stage), ca M3 să se închidă cu ce e în P0. Prezența e scenariul **S1b**, P1 (D12, doc 06).
- **D19 — zonele festivalului** sunt poligoane din seed (listă de puncte `lat`/`lng`, JSON), verificate pe server, în memorie. Desenarea pe hartă e bonus după M3; rezerva e cercul (doc 09).
- **D20 — apropierea** e validată pe server din mostre de poziție (precizie, perimetru, timpul serverului). Intrarea în zonă se înregistrează o dată per jucător; notificare în HUD prin SignalR; fără istoric de poziții, fără WhatsApp (doc 09).
- **Baza de date rămâne SQLite** (owner-ul a întrebat de SQL Server). Valori și avere ca numere întregi, timp ca `DateTime` UTC.
- **D21 — premii reale și sponsori** (doc 10). Ideea, în cuvintele owner-ului: organizatorul are deja sponsorii; nu le vinde nimic, doar își împinge publicul spre ei, cu vouchere și premii puse în cufere și obiecte, iar câștigătorii le ridică dintr-o zonă amenajată de el. Fraza de pitch: „Organizatorul pune premii pe hartă, acolo unde vrea să ajungă publicul.” Premiile nu au G, nu intră în clasament, nu pot fi miză. P0: voucherul demo în cufărul din Sponsor Corner. P1: ridicarea cu cod.
- **După M3, întâi ridicarea premiilor, apoi duelul**, doar dacă rămâne timp (D13). Ordinea tăierilor: animații → duel → prezență → ridicarea cu cod → mini-hartă → opțiuni de avatar.

Mock-up-urile din Claude Design au fost făcute înainte de deciziile din 9 dec. Diferă: M-04g (obiectivul activ), M-06 (replica lui DJ Vortex) și A-08 (draftul valid), din cauza lui S1; M-05, M-09, catalogul din A-02/A-03 și A-13 nu au încă premiile reale. Brief-ul e actualizat; mock-up-urile se pot completa sau se pot lăsa, fiind doar schițe.

## Decizie owner din 11 dec 2026 — depanarea telefonului de la distanță

Telefonul e la concurs, pe USB la laptop; PC-ul de acasă nu are telefon legat. **Baza (varianta 1):** clientul își trimite singur erorile și starea AR la server, doar în dev (se scrie în prima felie, pe 12 dec), iar owner-ul vede consola telefonului în `chrome://inspect` pe laptop și dă mai departe prin AnyDesk ce contează (text lipit, capturi ca fișier). **Bonus (varianta 2):** adb-ul laptopului dat PC-ului printr-un tunel SSH peste Tailscale (`ssh -R 5037`), doar dacă proba din seara de 11 dec reușește; cere OpenSSH Server pe PC și Tailscale logat pe ambele. Netestat.

## Decizii în vigoare (owner, 7 dec 2026)

- Echipa: **2 oameni**. Rolul A: backend + AI + admin. Rolul B: participant AR + HUD + avatar.
- Stack: .NET 10 + SQLite + SignalR + React/Vite + WebXR (vezi `CLAUDE.md`). Fără Unity.
- Lucru: remote prin AnyDesk de pe laptopul de concurs (8 GB RAM) pe PC-ul de acasă (32 GB RAM). Laptopul e fallback complet.
- Telefon de demo propus: **Samsung Galaxy S24** (al colegului). iPhone 13 = jucătorul 2 (Safari, fără AR). Moto g54 = nu.
- Design: schiță după RGScreens (`docs/analiza/04-design-din-RGScreens.md`), fără cod copiat.
- **AI Game Master în mod demo** (fără model AI la runtime): scenariile pregătite S1–S4, validatorul real, insigna „Mod demo” în UI și în pitch. Vezi `docs/analiza/06-ai-game-master-demo.md`.
- **Repo-ul git se creează la `/start`** (12 dec). Până atunci, folderul se copiază pe PC.
- **Prezentarea finală = filme de motion design**, ca pe RGScreens `world-launch` (`marketing/motion`, `/create-motion-video`), **fără Remotion și fără slide-uri**: film de deschidere (35–45 s) → demo live → film de final (20–25 s) + înregistrarea demo de rezervă. Plan, scenarii (A cufărul, B speedrun, C festivalul explodat) și drumurile pentru motor în `docs/analiza/07-prezentare-motion.md`; se face pe 12 dec cu `/motion` (agentul `bf-motion-designer`, în fundal).
- **Motorul de motion:** drumul A (motorul RGScreens ca unealtă externă) **doar cu acord scris** al organizatorului (întrebarea 9); altfel drumul B (motor mic nou, scris pe 12 dec). Scenariul: _de ales (recomandat A)_.
- **Resursele 3D din AR** (propus 8 dec): procedurale în R3F, făcute pe 12 dec de `bf-3d-artist` (doc 08); NPC-ul dintr-o bibliotecă CC0 doar dacă organizatorul spune „da” la întrebarea 10, altfel mascotă procedurală. Nu prin Claude Design (nu scoate `.glb`), fără generatoare AI 3D.

## Așteaptă (blocante înainte de 12 dec)

1. **S24**: în Play Store, „Google Play Services for AR” instalat; „Hit Test” de pe https://immersive-web.github.io/webxr-samples/ cu obiecte care rămân pe podea când te miști.
2. **Email organizator** (hello@hackstage.ai), cu întrebările din `docs/analiza/05-intrebari-si-decizii.md` (lucru remote, după 22:00, tunel, telefoane pe date mobile, schița de design, categoria, configurarea Claude Code pregătită înainte, filmele de prezentare, modelele 3D CC0).
3. **`/setup`** rulat pe PC-ul de acasă și pe laptop (`/setup laptop`), cu raport verde. Verificare manuală pe PC, 8 dec (nu `/setup` complet): **OK** Git 2.55, .NET SDK 10.0.402, Node 24.20, gh (logat, cu drept `repo`), VS Code, adb, ffmpeg, AnyDesk, Chrome, Ethernet 1 Gbps, sleep și hibernare oprite pe alimentare. **ngrok 3.39.13 instalat pe PC (11 dec)**, cu authtoken configurat și acceptat de serviciu (sesiune de agent fără tunel, „client session established”); un tunel real spre un server, cu telefonul, e încă netestat. winget a pus 3.3.1, adus la zi cu `ngrok update`; winget îl arată în continuare ca 3.3.1. **`dotnet-ef` 10.0.16 instalat (11 dec)**, global, fixat pe linia 10.x ca să se potrivească cu EF Core 10. **Tailscale 1.106.4 instalat și logat pe PC (11 dec)**; numele PC-ului în rețea e `razvan-pc`. **Windows Update pe pauză până pe 18 dec** (11 dec, valorile scrise în registru; de confirmat cu ochiul în Settings). **Raportul `/setup` pe PC: READY (12 dec, 08:55)**, fără blocante; identitatea git globală e setată. Într-o sesiune pornită înainte de instalări, raportul arată ngrok și Tailscale ca lipsă (PATH vechi); într-un terminal nou se găsesc. **Lipsesc pe PC:** cloudflared, scrcpy, OpenSSH Server. **Laptopul:** neverificat; owner-ul îl pregătește în seara de 11 dec, de la hotel, după `docs/analiza/11-pregatire-laptop.md`. Scriptul `/setup` instalează acum Node 24 (`OpenJS.NodeJS.24`; PC-ul are 24.20, iar `OpenJS.NodeJS.LTS` ar aduce 26) și `dotnet-ef` 10.x.
4. **Tunel**: cont ngrok (de preferat Hobbyist) sau Cloudflare, testat.
5. **Test AnyDesk pe hotspot** (laptop pe 4G → PC acasă, 30 de minute de lucru real).
6. ~~Folderul `BeyondFest` copiat pe PC~~ (făcut, 8 dec). ~~`gh auth login`~~ (făcut, verificat 8 dec). Configurarea proiectului se încarcă pe PC: hook-ul SessionStart a rulat și agenții `bf-*` apar (8 dec).
7. **OpenSSH Server** și **Tailscale** pe PC (pentru colegul pe VS Code Remote-SSH). De verificat și dacă abonamentul Claude Code duce două sesiuni în paralel 12 ore.
8. **Mock-up-urile** există în Claude Design (owner, 8 dec). De exportat ca imagini (PNG sau PDF) în `docs/design/mockups/`, ca referință pentru 12 dec. Fără HTML, CSS sau SVG din unealtă.
9. **Decizii încă deschise** (nu blochează startul): scenariul filmelor de prezentare (recomandat A); propunerile din promptul 3D și din brief (chei noi, culori, rarități, ore, butonul de resetare); cum se resetează datele de demo. (Cum ajung erorile telefonului la server: decis pe 11 dec, vezi mai sus.)

## Pasul următor

Owner-ul, în seara de 11 dec, pe laptop: pașii din `docs/analiza/11-pregatire-laptop.md` (unelte, Tailscale, telefon, testul de rețea, opțional proba punții adb), cu rezultatele raportate în sesiunea de pe PC. Pe PC mai rămâne OpenSSH Server (cere admin).
Rămân și testul S24 și emailul către organizator (cele două lucruri care pot schimba planul), apoi `/setup` pe PC pentru verdict și `/start repetitie`.
La concurs (12 dec, 10:00): `/start`.
