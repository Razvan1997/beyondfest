Faza: BUILD

Start construcție: 12 dec 2026, 10:10, autorizat de owner (a confirmat că organizatorul a dat startul oficial).

# STAREA PROIECTULUI — fotografia curentă
*(12 dec 2026, 11:30. Se rescrie la fiecare /save-memory)*

## Unde suntem

- **M0 atins la 10:34** (confirmat de owner pe telefon). Rămâne de confirmat că cubul stă pe loc când te plimbi în jurul lui.
- **M1 (12:30) — codul e gata din 11:27, așteaptă confirmarea owner-ului pe telefon.** Verificat de Claude în Chrome pe PC, inclusiv prin URL-ul public: organizatorul plasează pe hartă → „Publică” → pagina participantului arată resursa fără reîncărcare, cu insigna „Live” verde. **Nimic din feliile 1 și 2 nu a fost încă văzut pe telefon.**
- **URL public:** https://3913-2a02-2f08-6615-5200-b829-3cf3-1c54-cd8e.ngrok-free.app (mod `dev`, tunel ngrok spre Vite 5173, pornit 10:23). Se schimbă la fiecare repornire a tunelului. Planul gratuit arată o pagină de avertizare la prima deschidere.
- **Repo:** https://github.com/Razvan1997/beyondfest (privat), branch `main`, la zi cu `origin`. Ultimele commit-uri: `60d373b` (felia 1), `841e051` (modele 3D), `98f4144` (mock-up-uri), `e9b8f32` (felia 2). Fără release sau tag.
- **Rulează în fundal pe PC**, pornite de sesiunea de Claude Code a rolului A: `dotnet watch` (5080, task `b9vd4zzxw`), Vite (5173, task `bjyxpmr4n`), ngrok (task `bmg5e2s3q`; 4040 e API-ul lui local). Se opresc doar acestea, după id.
- Planul și bifele: `docs/build/PLAN.md`.

## Felii

- **1 `identity-world` — `[~]`, cod gata (11:00), neconfirmat pe telefon.** Join cu `BF-DEMO` + nickname → token de 7 zile; autentificarea organizatorului; festivalul de test cu 6 zone-poligon; `GET /api/world`.
- **2 `admin-map` — `[~]`, cod gata (11:27), neconfirmat pe telefon.** Catalog fix (`Features/World/Catalog.cs`), plasare ca ciornă cu regula de zonă pe server, publicare, scoatere de pe hartă, mesajul SignalR `WorldChanged`. Consola organizatorului: catalog, hartă, proprietăți, „Publică”. Pagina participantului: harta și lista „Pe hartă acum”, live. 62 de teste verzi. Verdict `bf-contract-guardian`: COMPATIBIL.
- **13 `ar-assets` — primul lot în repo** (registru, obiect de rezervă, `chest_starter`, `coin_bundle`, `npc_dj` CC0). Verificate doar pe foi de contact; nevăzute pe telefon. `emerald`, `npc_explorer`, `npc_barista` nu au încă model (cad pe obiectul de rezervă).
- **Gata, doar în dezvoltare:** raportarea erorilor de pe telefon (`POST`/`GET /api/dev/client-log`), pagina `/play/dev/models`.
- **Neîncepute:** 3, 4, 5–12, 14, 15. **Tăiat:** nimic.
- În baza de dev sunt acum 4 resurse publicate de probă (două cufere, DJ Vortex, un smarald) și jucătorii de probă `Proba_Harta`, `Proba_Tunel`.

## Cum pornești totul

```powershell
# server (5080), cu hot reload
dotnet watch --project C:\Users\Razvan\projects\BeyondFest\src\BeyondFest.Server --non-interactive
# client (5173), cu proxy spre 5080
npm --prefix C:\Users\Razvan\projects\BeyondFest\client run dev
# tunel public spre client; URL-ul se citește din http://127.0.0.1:4040/api/tunnels
ngrok http 127.0.0.1:5173
# teste (din rădăcina repo-ului; cu serverul pornit, într-un folder separat de artefacte)
dotnet test --artifacts-path C:\Users\Razvan\AppData\Local\Temp\bf-artifacts
# verificarea build-ului de client FĂRĂ a scrie în wwwroot (altfel cade dotnet watch)
npm --prefix C:\Users\Razvan\projects\BeyondFest\client run build -- --outDir C:\Users\Razvan\AppData\Local\Temp\bf-client-build --emptyOutDir
# tipurile TS din contract (serverul trebuie să ruleze)
npm --prefix C:\Users\Razvan\projects\BeyondFest\client run gen:api
# ce a raportat telefonul
Invoke-RestMethod http://localhost:5080/api/dev/client-log
# secretele serverului (doar numele se afișează în sesiuni; valorile le vede owner-ul)
dotnet user-secrets list --project C:\Users\Razvan\projects\BeyondFest\src\BeyondFest.Server
```

Serverul nu pornește fără `Auth:JwtSigningKey` și `Auth:AdminPassword` (user-secrets în dezvoltare; în release variabilele de mediu `Auth__JwtSigningKey` și `Auth__AdminPassword`). Harta Google cere `VITE_GOOGLE_MAPS_KEY` în `client/.env.local` (în afara git-ului; pe laptopul de rezervă trebuie creat de mână). Fără cheie, consola merge pe Leaflet + OSM.

## Decizii în vigoare

**12 dec, 11:21 (owner):** parola de organizator a fost aleasă de owner și pusă în user-secrets. E o parolă simplă de demo; URL-ul public e deschis oricui îl are, deci înainte de release se schimbă cu una mai lungă.

**12 dec, 11:13 (owner):** harta organizatorului e **Google Maps, cu imagini din satelit**, ca să vadă ușor unde plasează. Owner-ul a legat contul de facturare „BeyondFest” la proiectul lui Google Cloud („Default Gemini Project”), a acceptat termenii SEE și a activat Maps JavaScript API. Cheia „Maps Platform API Key” e restricționată (11:29, de Claude, la cererea owner-ului de a face configurarea) pe: `https://*.ngrok-free.app/*`, `https://*.trycloudflare.com/*`, `http://localhost:5173/*`, `http://127.0.0.1:5173/*`, `http://localhost:5080/*`, `http://127.0.0.1:5080/*`. Harta participantului rămâne Leaflet + OSM (tabelul de stack din `CLAUDE.md` spune încă doar Leaflet: de actualizat de owner). Owner-ul a cerut și un aspect mai atrăgător al hărții: făcut la 11:26 (văl peste ce e în afara festivalului, marcaje noi, controale proprii).

**12 dec, 10:55 (Claude, cu `bf-architect` și `bf-contract-guardian`):** erorile de domeniu sunt `ApiError {code, message, suggestions}` cu `ApiErrorCode` în tipurile generate; rutele întorc 200 (nu 201); ID-urile merg în corpul POST; fără migrații (versiunea schemei = hash în `PRAGMA user_version`; în Development baza se recreează, în Production serverul refuză să pornească); mesajele SignalR sunt anunțuri fără date, iar clientul recitește prin REST.

**12 dec, la `/start` (owner):** lucrăm pe PC, remote; S24 pregătit; organizatorul a spus da la întrebarea 9 (drumul A pentru filme) și la 10 (NPC din bibliotecă CC0); designul e cel din arhiva owner-ului, reconstruit în cod nou (Art. 5.2).

**11 dec, 9 dec, 7 dec:** neschimbate — vezi jurnalul `sesiuni/2026-12-12-1036-start-m0.md` și `docs/analiza/06`, `07`, `08`, `09`, `10`, `11`.

## Așteaptă decizie sau confirmare

- **Owner, pe telefon:** feliile 1 și 2 (pașii sunt în „Pasul următor”). După confirmare: `[x]` în PLAN, M1 bifat, verdictul `bf-demo-director`.
- **Coordonatele reale ale locului** (`Festival:CenterLat`/`CenterLng` în `appsettings.json`). Acum e un punct de test din București (Piața Unirii), etichetat „Locație demo” pe ambele hărți. Contează din felia 4 (deblocarea prin GPS).
- Fișierele din 9 dec care nu sunt documente (`docs/3d models/`, arhiva de design): intră sau nu în repo.
- Scenariul filmelor de pitch (recomandat A). Propunerile din promptul 3D și din brief.
- Mock-up-urile din `docs/design/mockups/` conțin un tile Esri în cadrele cu mini-harta AR; e declarat în `docs/build/LICENSES.md` ca neverificat și în afara produsului.

## Capcane

- **O tabelă nouă recreează baza de dev la repornirea serverului:** dispar jucătorii și lumea publicată, toți primesc 401 și reintră. Anunță înainte și replasează după. Vezi `.claude/knowledge/implementation.md`.
- **`npm run build` în `wwwroot` cu `dotnet watch` pornit oprește serverul.** Build-ul de verificare se face într-un folder separat.
- **Secretul schimbat nu se vede fără repornirea serverului** (`IOptions` se citește o dată).
- **HMR nu merge pe `127.0.0.1:5173`** (portul de HMR e 443, pentru tunel): după o schimbare se reîncarcă pagina.
- **Testul de hub acoperă doar LongPolling.** Drumul din browser (WebSocket cu token în query) e verificat doar manual, prin insigna „Live”.
- **OpenSSH Server lipsește pe PC**, deci colegul nu poate intra prin VS Code Remote-SSH. Lipsesc și cloudflared și scrcpy.
- Pachetele NuGet rămân pe 10.0.x; TypeScript 7 în client (fără enum-uri, `import type`); `react-leaflet` e Hippocratic-2.1; iPhone-ul e jucătorul 2, fără AR; hit-test-ul a întors y ≈ 1,04 m; Windows Update e pe pauză până pe 18 dec.
- Lecțiile zilei: `.claude/knowledge/{contract,implementation,research,ui,architecture,3d,xr}.md`.

## Pasul următor

- **Owner, acum:** pe telefon `…/play?code=BF-DEMO` → intri cu un nickname → vezi harta și „Pe hartă acum”. Pe laptop `…/admin` → parola → alegi din catalog → click într-o zonă → „Publică”. Pe telefon trebuie să apară fără reîncărcare. Spui ce vezi.
- **Rol A (owner + Claude), după confirmare:** `/slice chest-claim` (felia 5: claim atomic `UNIQUE(spawn, player)` + inventar + avere + clasament + test de concurență). Capcanele de contract pentru ea sunt în `.claude/knowledge/contract.md` (claim repetat = 200; grup `player:<id>`; starea spawn-ului verificată în tranzacție).
- **Rol B (coleg):** `/slice avatar-hud`, după `/load-session`. Întâi accesul la PC (OpenSSH Server) sau o clonă a repo-ului.
- **M2 e la 14:30:** cufăr colectat o singură dată, inventar + avere actualizate, test de concurență verde.
- **Înainte de release:** parolă de organizator mai lungă; `Auth__*` și `VITE_GOOGLE_MAPS_KEY` pe laptopul de rezervă; coordonatele reale.
