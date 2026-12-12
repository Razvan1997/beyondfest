Faza: BUILD

Start construcție: 12 dec 2026, 10:10, autorizat de owner (a confirmat că organizatorul a dat startul oficial).

# STAREA PROIECTULUI — fotografia curentă
*(12 dec 2026, 10:36. Se rescrie la fiecare /save-memory)*

## Unde suntem

- **M0 atins la 10:34**: pe telefonul Android de demo (Chrome 158), prin URL-ul public, pagina `/play/ar-test` a pornit sesiunea AR și owner-ul a văzut cubul. Serverul a primit „support: supported” și două evenimente „cube placed”. **De confirmat cu owner-ul:** cubul rămâne pe loc când te plimbi în jurul lui.
- **URL public:** https://3913-2a02-2f08-6615-5200-b829-3cf3-1c54-cd8e.ngrok-free.app (mod `dev`, tunel ngrok spre Vite 5173, pornit 10:23). Se schimbă la fiecare repornire a tunelului. Planul gratuit arată o pagină de avertizare la prima deschidere în browser.
- **Repo:** https://github.com/Razvan1997/beyondfest (privat), branch `main`. Commit-uri: `2536d76` (doar planificare + configurarea Claude Code) și `4977c5a` (schelet + pagina de test AR). Fără release sau tag.
- **Rulează în fundal pe PC**, pornite de sesiunea de Claude Code a rolului A: `dotnet watch` (5080), Vite (5173), ngrok (4040 e API-ul lui local).
- Planul și bifele: `docs/build/PLAN.md`.

## Felii

- **Gata:** scheletul. Server .NET 10 cu `/health`, hub gol `/hubs/game`, SQLite prin EF Core (`EnsureCreated`), 3 teste verzi (`tests/BeyondFest.Tests/HealthAndRoutingTests.cs`). Client React + Vite + Tailwind + shadcn cu tema BeyondFest, rutele `/admin`, `/play`, `/play/ar-test`, tipuri generate în `client/src/api/schema.d.ts`.
- **Gata, doar în dezvoltare:** raportarea erorilor de pe telefon. Clientul trimite la `POST /api/dev/client-log`; ultimele 200 se citesc cu `GET /api/dev/client-log`. Nu se mapează în release.
- **În lucru, în fundal (pornite 10:24–10:27, fără rezultat raportat încă):**
  - `bf-3d-artist`: registrul de modele, obiectul de rezervă, `chest_starter`, `coin_bundle`, apoi NPC-ul (felia 13).
  - `bf-contract-guardian`: review-ul contractului din `4977c5a`.
  - randarea mock-up-urilor din arhiva de design ca imagini, câte una pe ecran, în `docs/design/mockups/`.
- **Neîncepute:** feliile 1–12, 14, 15 din `docs/build/PLAN.md`.
- **Tăiat:** nimic.

## Cum pornești totul

```powershell
# server (5080), cu hot reload
dotnet watch --project C:\Users\Razvan\projects\BeyondFest\src\BeyondFest.Server --non-interactive
# client (5173), cu proxy spre 5080
npm --prefix C:\Users\Razvan\projects\BeyondFest\client run dev
# tunel public spre client; URL-ul se citește din http://127.0.0.1:4040/api/tunnels
ngrok http 127.0.0.1:5173
# teste și verificări
dotnet test C:\Users\Razvan\projects\BeyondFest\BeyondFest.slnx
npm --prefix C:\Users\Razvan\projects\BeyondFest\client run build
# tipurile TS din contract (serverul trebuie să ruleze)
npm --prefix C:\Users\Razvan\projects\BeyondFest\client run gen:api
# ce a raportat telefonul
Invoke-RestMethod http://localhost:5080/api/dev/client-log
```

## Decizii în vigoare

**12 dec, la `/start` (owner):**
- Lucrăm **pe PC, remote**. În STARE.md nu era notată o confirmare a organizatorului pentru lucrul remote; alegerea e a owner-ului.
- Telefonul S24 e pregătit complet (USB la laptop, `adb devices`, Play Services for AR, „Hit Test”).
- Organizatorul a spus **da** la întrebarea 9 (motorul RGScreens ca unealtă externă → **drumul A** pentru filme; clona RGScreens de pe PC are branch-ul `world-launch`) și la întrebarea 10 (**NPC din bibliotecă CC0**).
- **Designul aplicației e cel din arhiva owner-ului** (`docs/Sections 6–7 design screens.zip`, 10:20). Se construiește după el, ca referință vizuală. HTML-ul, CSS-ul și JS-ul din arhivă sunt din 9 dec și nu se copiază în produs (Art. 5.2); codul se scrie nou.

**11 dec — depanarea telefonului de la distanță (owner):** baza e varianta 1 (clientul își raportează singur erorile la server, plus `chrome://inspect` pe laptop). Varianta 2 (adb-ul laptopului dat PC-ului prin SSH peste Tailscale) rămâne bonus, netestată. Detalii: `docs/analiza/11-pregatire-laptop.md`.

**9 dec (owner):** S1 e quest de colectare, prezența e S1b (P1); zonele sunt poligoane din seed (D19); apropierea se validează pe server, fără istoric de poziții (D20); SQLite; premii reale și sponsori (D21); după M3 întâi ridicarea premiilor, apoi duelul. Detalii: `docs/analiza/06`, `09`, `10`.

**7 dec (owner):** echipă de 2 (A: backend + AI + admin; B: participant AR + HUD + avatar); stack-ul din `CLAUDE.md`; AI Game Master în mod demo, fără model AI la runtime (`docs/analiza/06`); prezentarea prin filme de motion design (`docs/analiza/07`); resurse 3D procedurale (`docs/analiza/08`).

## Așteaptă decizie

- Fișierele din 9 dec care nu sunt documente (`docs/3d models/`, arhiva de design) sunt ținute în afara git-ului prin `.git/info/exclude`. Owner-ul decide dacă intră în repo ca material de referință declarat.
- Scenariul filmelor de pitch (recomandat A).
- Propunerile din promptul 3D și din brief (chei noi, culori, rarități, ore, butonul de resetare) și cum se resetează datele de demo.

## Capcane

- **OpenSSH Server lipsește pe PC**, deci colegul nu poate intra prin VS Code Remote-SSH. Lipsesc și cloudflared (rezerva de tunel) și scrcpy (pe PC e opțional).
- **PATH vechi**: o sesiune pornită înainte de instalările din 11 dec nu vede `ngrok` și `tailscale` după nume. Într-un terminal nou merg.
- **Pachetele NuGet se fixează pe 10.0.x.** Ultimele versiuni EF Core și ASP.NET sunt 11 și nu merg cu .NET 10.
- **TypeScript 7 în client**: fără `baseUrl` în tsconfig (doar `paths`), iar `openapi-typescript` rulează cu TypeScript 5 izolat prin `npx` (scriptul `gen:api`).
- **`shadcn init`** cere și presetul ca să nu întrebe: `npx shadcn@latest init -t vite -b radix -p nova -y`.
- **Avertisment la compilare**: pachetul tranzitiv `Microsoft.Bcl.Cryptography` 10.0.2 are o vulnerabilitate cunoscută (NU1903). De rezolvat în felia 1.
- **`react-leaflet` are licența Hippocratic-2.1**, trecută în `docs/build/LICENSES.md`.
- **iPhone**: pagina de test AR raportează corect „nesuportat”. iPhone-ul rămâne jucătorul 2, fără AR.
- **Hit-test-ul a întors y ≈ 1,04 m** la cuburile plasate. Obiectele se pun pe poza hit-test-ului, nu la y = 0.
- AR pe telefon: lecțiile sunt în `.claude/knowledge/xr.md`.
- Windows Update e pe pauză până pe 18 dec; sleep și hibernare sunt oprite.

## Pasul următor

- **Rol A (owner):** `/slice identity-world` (join cu cod + nickname → JWT, festivalul din seed cu zonele ca poligoane, lumea publicată). Apoi `/slice admin-map`.
- **Rol B (coleg):** `/slice avatar-hud`, după `/load-session`. Înainte trebuie rezolvat accesul lui la PC (OpenSSH Server) sau lucrează pe o clonă a repo-ului.
- **Claude, când termină agenții din fundal:** comite modelele 3D și imaginile mock-up-urilor, aplică ce găsește review-ul de contract.
- **M1 e la 12:30**: admin plasează un marker → telefonul îl vede live.
