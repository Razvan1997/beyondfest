---
name: start
description: Deschide construcția BeyondFest la HACKSTAGE (12 dec 2026, 10:00) — poarta de autorizare, preflight, repo-ul git privat, scheletul proiectului (.NET 10 + React/Vite + shadcn), tunelul public și milestone-ul M0 (cub AR pe telefon prin URL-ul public). Cu argumentul „repetitie” face doar preflight-ul, fără niciun fișier nou.
argument-hint: "[repetitie]  (gol = start real, cu poarta de autorizare)"
disable-model-invocation: true
---

# /start — ziua de construcție începe aici

Argument: **$ARGUMENTS**

- `repetitie`: rulezi **doar** pașii 1.1 și 2 (preflight), raportezi și te oprești. Nu creezi fișiere, nu faci `git init`, nu schimbi faza. Merge oricând, și înainte de eveniment.
- gol: start real, toți pașii.

Lucrezi în română cu owner-ul. Codul, identificatorii și commit-urile sunt în engleză.

---

## 1. Poarta de autorizare (start real)

1. Citește `.claude/memory/STARE.md`. Dacă prima linie e deja `Faza: BUILD`, nu e un start nou: urmează skill-ul `load-session` și oprește-te.
2. Data și ora locală (`Get-Date`). Dacă e înainte de **12 dec 2026, 10:00**, spune: „Construcția oficială nu a început (Art. 2.2 și 5.2). Pot face doar `/start repetitie`.” Oprește-te.
3. Întreabă owner-ul cu AskUserQuestion: „Organizatorul a dat startul oficial al construcției și echipa aprobă începerea implementării?” Variante: *Da, începem* / *Nu încă*. Ceasul singur **nu** e autorizare.
4. Recitește în STARE.md răspunsurile organizatorului (lucru remote, tunel, telefoane). Dacă lucrul remote **nu** e confirmat, spune-o într-o frază și întreabă dacă lucrăm pe PC (remote) sau pe laptop (local). Nu decizi tu.

## 2. Preflight (în paralel unde se poate)

- Mașina: `powershell -NoProfile -ExecutionPolicy Bypass -File ".claude/skills/setup/scripts/setup-machine.ps1" -Target pc` și citește `SETUP_SUMMARY`. Blocantele se rezolvă întâi.
- Git: `git --version`, `gh auth status` (trebuie să fie logat). Dacă folderul **e deja** un repo (`git rev-parse --is-inside-work-tree`), raportezi starea și branch-ul. Dacă **nu e**, e normal: repo-ul se creează la pasul 3.
- Generatoarele (doar `--help`, nu creează nimic): `npx -y create-vite@latest --help` și `npx -y shadcn@latest init --help`. Confirmi că există flag-urile folosite la pasul 4 (`--no-interactive`, `--no-immediate`; `-t vite`, `-b radix`, `-y`). Dacă s-au schimbat, adaptezi comenzile și o spui.
- Tunel: `ngrok version` și `ngrok config check` (sau `cloudflared --version`).
- Prezentarea (filme de motion design, doc 07): `ffmpeg -version`, `npm view puppeteer-core version` (registrul răspunde), `scrcpy --version` pentru capturi. Din STARE.md: răspunsul organizatorului la întrebarea 9 → **drumul A** (motorul RGScreens ca unealtă externă, doar cu acord scris; atunci verifici și că `world-launch` există în clona RGScreens) sau **drumul B** (motor nou în `pitch/`). Nu creezi `pitch/` aici: îl creează `/motion motor` după M1.
- AI: **nu** e nevoie de cheie (Game Master-ul rulează în mod demo, vezi `docs/analiza/06-ai-game-master-demo.md`).
- Telefonul de demo (Samsung S24): întreabă owner-ul dacă e la laptop pe USB, cu `adb devices` OK și „Google Play Services for AR” instalat. Notează răspunsul.

Raportează un tabel scurt: OK / problemă / ce faci. La `repetitie` **te oprești aici**.

## 3. Faza BUILD + repo-ul privat

1. `.claude/memory/STARE.md`: prima linie devine `Faza: BUILD`, iar dedesubt scrii „Start construcție: <data ora>, autorizat de owner”.
2. Repo (dacă nu există deja). Primul commit conține **doar** materialele pregătite înainte (planificare + configurarea Claude Code, fără cod), ca juriul să vadă granița:
   ```
   git init -b main
   git add CLAUDE.md README.md .gitignore .mcp.json .claude docs
   git commit -m "chore: planning docs and Claude Code configuration prepared before the event (no application code)"
   gh repo create beyondfest --private --source . --remote origin --push
   ```
   Dacă numele e luat, întreabă owner-ul ce nume vrea. Laptopul (fallback) face apoi `git clone` din acest repo. Colegul lucrează pe același PC (VS Code Remote-SSH), deci nu are nevoie de clonă.
3. Creează `docs/build/` din șabloanele din `${CLAUDE_SKILL_DIR}/templates/`: `PLAN.md`, `AI-DISCLOSURE.md`, `LICENSES.md`. Le completezi cu data de azi.

## 4. Scheletul (M0). Comenzi standard; cod nou, scris acum

Pornește `bf-research` în fundal pentru versiunile compatibile curente: `@react-three/fiber`, `@react-three/xr`, `@react-three/drei`, `three`, `react-leaflet`, `leaflet`, `openapi-typescript`, cu React-ul instalat de `create-vite`. Între timp rulezi partea de .NET.

**Server (.NET 10):**
```
dotnet new sln -n BeyondFest
dotnet new webapi -n BeyondFest.Server -o src/BeyondFest.Server -f net10.0 --use-minimal-apis
dotnet new xunit -n BeyondFest.Tests -o tests/BeyondFest.Tests -f net10.0
dotnet sln add src/BeyondFest.Server tests/BeyondFest.Tests
dotnet add tests/BeyondFest.Tests reference src/BeyondFest.Server
dotnet add src/BeyondFest.Server package Microsoft.EntityFrameworkCore.Sqlite
dotnet add src/BeyondFest.Server package Microsoft.EntityFrameworkCore.Design
dotnet add src/BeyondFest.Server package Microsoft.AspNetCore.Authentication.JwtBearer
```
Template-ul `webapi` include deja OpenAPI. Șterge exemplul WeatherForecast.

`Program.cs` minim, scris acum:
- JSON camelCase + `JsonStringEnumConverter` global; `AddOpenApi()` + `MapOpenApi()`; `AddSignalR()` + un hub gol pe `/hubs/game`.
- `GET /health` → `{ status: "ok", version, utc }`.
- `UseDefaultFiles()` + `UseStaticFiles()` + `MapFallbackToFile("index.html")` **ultimul**, fără să prindă `/api`, `/hubs` sau `/health`.
- `ForwardedHeaders` pentru tunel (X-Forwarded-Proto/For); fără redirect HTTPS forțat în spatele tunelului (evită buclele).
- Port fix `http://localhost:5080` (`launchSettings.json`).
- `DbContext` pe SQLite (`Data Source=beyondfest.db`) + `EnsureCreated`. Foldere `Features/{Identity,World,Inventory,Quests,Ai,Duels,Metrics}`.
- `Features/Ai`: doar interfața `IQuestGenerator` (implementarea scriptată vine în felia `ai-quest`).

**Client (React + Vite + Tailwind + shadcn).** Ordinea contează: shadcn cere Tailwind și alias-ul `@/` **înainte** de `init`.
```
npx -y create-vite@latest client --template react-ts --no-interactive --no-immediate
cd client
npm install
npm install tailwindcss @tailwindcss/vite
npm install -D @types/node
```
- `src/index.css`: înlocuiește conținutul cu `@import "tailwindcss";`.
- `tsconfig.json` **și** `tsconfig.app.json`: `compilerOptions.baseUrl: "."` + `paths: { "@/*": ["./src/*"] }`.
- `vite.config.ts`: plugin-urile `react()` + `tailwindcss()`; `resolve.alias` `@` → `path.resolve(__dirname, "./src")`.
- Apoi: `npx shadcn@latest init -t vite -b radix -y`. Dacă tot cere ceva interactiv (Claude nu are TTY), citește eroarea și `--help` și adaugă flag-ul lipsă (de exemplu `-p <preset>`). Nu insista orbește.
- Pachetele aplicației (cu versiunile de la `bf-research`):
  ```
  npm install three @react-three/fiber @react-three/drei @react-three/xr @microsoft/signalr @tanstack/react-query react-router-dom leaflet react-leaflet
  npm install -D openapi-typescript @types/three @types/leaflet
  ```
- `vite.config.ts` (completare): `server.port 5173`; `server.proxy` pentru `/api`, `/hubs` (`ws: true`), `/health` → `http://localhost:5080`; `server.allowedHosts` pentru domeniul tunelului; `server.hmr.clientPort: 443` (HMR prin tunel); `build.outDir: '../src/BeyondFest.Server/wwwroot'`, `emptyOutDir: true`.
- Script `gen:api`: `openapi-typescript http://localhost:5080/openapi/v1.json -o src/api/schema.d.ts`.
- Rute: `/admin`, `/play`, `/play/ar-test`. Tema shadcn cu token-urile din `docs/analiza/04-design-din-RGScreens.md` (dark implicit, `--primary` lime `#cdf551` + text `#14150f`, `--radius: 0.625rem`, Inter + JetBrains Mono pentru cifre).

## 5. Dev loop + tunel

- `dotnet watch --project src/BeyondFest.Server` și `npm run dev` (în `client/`), ambele **în fundal**.
- Urmează skill-ul `tunnel` în modul `dev` (tunel către 5173). Verifici `https://<url>/health` din browser și de pe telefon.

## 6. M0: cub AR pe telefon

Cu `bf-xr-specialist`: pagina `/play/ar-test` cu buton „Pornește AR” → `immersive-ar` cu `hit-test` + `dom-overlay` → reticul pe podea → tap plasează un cub cu umbră, plus detectarea suportului și mesajul de fallback.
Owner-ul deschide URL-ul public pe S24 în Chrome. **M0 e atins doar când owner-ul confirmă** că vede cubul pe podea și că rămâne pe loc când se mișcă.

## 7. Commit + plan

- `git add -A && git commit -m "chore: scaffold BeyondFest (server, client, M0 AR test)" && git push` (acum e un singur om pe repo, deci `-A` e sigur; de aici înainte fiecare adaugă doar zona lui).
- M0 bifat în `docs/build/PLAN.md`; în `docs/build/AI-DISCLOSURE.md`, „scheletul și M0 generate cu Claude Code”.
- Anunță owner-ul în 5–8 rânduri: ce merge, URL-ul public, rolurile pentru următoarea felie (A: `/slice identity-world`; B: `/slice avatar-hud`), ora și cât mai e până la M1 (12:30). Spune-i colegului să intre prin VS Code Remote-SSH și să ruleze `/load-session`.
- Pornește `bf-3d-artist` **în fundal** cu P0 din doc 08 (registrul, obiectul de rezervă, `chest_starter`, `coin_bundle`), cu interfața convenită cu rolul B. Răspunsul de la întrebarea 10 (din STARE.md) decide dacă NPC-ul vine din biblioteca CC0 sau e mascota procedurală.
- Urmează skill-ul `save-memory`.

## Dacă ceva eșuează

- O instalare npm eșuează din versiuni: `bf-research` cu eroarea exactă. Nu forțezi `--force` sau `--legacy-peer-deps` fără să înțelegi conflictul.
- WebXR nu pornește pe S24: `bf-xr-specialist` (chrome://inspect, adb logcat). Dacă în 45 de minute nu merge, treci pe fallback-ul camera-overlay **etichetat** și continui cu restul. Nu blochezi ziua pe AR.
- Tunelul nu merge: skill-ul `tunnel` cu `cloudflare`.
- `gh repo create` eșuează (auth sau rețea): continui local cu `git`, iar repo-ul de pe GitHub îl creezi mai târziu. Nu blochezi construcția pe GitHub.
