---
name: release
description: Feature freeze și release BeyondFest — build de producție (React în wwwroot + dotnet publish self-contained), backup consistent al bazei de date, tunel în modul release, pachet de fallback pentru laptop, verificare /smoke complet și tag git. Se rulează la freeze (20:00) și ori de câte ori vrei un release stabil de rezervă.
argument-hint: "[freeze]  (gol = release de rezervă, fără blocarea funcțiilor)"
disable-model-invocation: true
---

# /release — ce arătăm juriului trebuie să existe și pe laptop

Argument: **$ARGUMENTS**. `freeze` = după release nu mai intră funcții noi (doar reparații de bug-uri), iar asta se scrie în STARE.md și PLAN.

1. **Curat**: `git status` fără modificări necomise (dacă sunt, întreabă owner-ul ce facem cu ele). `dotnet test` verde.
2. **Build client** în `client/`: `npm run build` (iese în `src/BeyondFest.Server/wwwroot`).
3. **Publish server**, self-contained, ca să ruleze pe laptop fără nimic instalat:
   ```
   dotnet publish src/BeyondFest.Server -c Release -r win-x64 --self-contained true -o artifacts/release/BeyondFest
   ```
4. **Backup DB consistent**: oprește scrierile sau folosește backup-ul SQLite (`sqlite3 beyondfest.db ".backup artifacts/release/beyondfest.db"`, sau `SqliteConnection.BackupDatabase` dintr-o unealtă mică). **Nu** copia fișierul `.db` cât timp serverul scrie (fișierele `-wal` și `-shm`). Seed-ul demo trebuie să fie reproductibil și fără acest backup.
5. **Pornește release-ul** local din `artifacts/release/BeyondFest` pe portul 5080 (configurația prin variabile de mediu; secretele **nu** intră în pachet), apoi `/tunnel release` și `/smoke complet`.
6. **Pachetul de fallback** pentru laptop: arhivă `artifacts/BeyondFest-release-<ora>.zip` cu publish-ul, backup-ul DB, filmele pitch-ului (`pitch/out/beyondfest-intro-*.mp4`, `beyondfest-final-*.mp4`, `beyondfest-demo-rezerva.mp4`, dacă există; altfel rulezi întâi `motion render`) și un `RUN-ON-LAPTOP.txt` (pașii: dezarhivezi, setezi variabila de mediu pentru parola de admin, rulezi `BeyondFest.Server.exe --urls http://0.0.0.0:5080`, pornești tunelul). Owner-ul îl copiază pe laptop (AnyDesk file transfer sau Tailscale) și **testează pornirea acolo**.
7. **Git**: `git tag release-<HHMM>` + `git push --tags`. `artifacts/` nu intră în git.
8. **Actualizează** PLAN (Freeze bifat, dacă e cazul) și STARE.md (ultimul release, URL-ul, unde e pachetul de fallback, ce s-a verificat). Apoi `/save-memory`.

Raport final: versiunea sau tag-ul, rezultatul `/smoke complet`, starea fallback-ului pe laptop (testat sau nu) și ce funcții sunt **efectiv** în release, adică lista pe care o folosește `/pitch`.
