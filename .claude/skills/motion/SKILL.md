---
name: motion
description: Filmele de motion design ale pitch-ului BeyondFest, după rețeta RGScreens world-launch (motor propriu cadru cu cadru → ffmpeg, filme pe bătăi, capturi reale, scenariul ales de owner) — filmul de deschidere, filmul de final și înregistrarea demo de rezervă. Pași — scenarii, motor, capturi, film, render, status. Fără Remotion. Doar în faza BUILD.
argument-hint: "scenarii | motor | capturi | film | render | status"
---

# /motion — filmele pitch-ului, din ce merge efectiv

Argument: **$ARGUMENTS** (gol = `status`).

**Poarta:** dacă `.claude/memory/STARE.md` nu începe cu `Faza: BUILD`, te oprești: codul filmelor, capturile, muzica și randările se fac doar în fereastra de construcție (Art. 5.2). Planul, scenariile și regulile sunt în `docs/analiza/07-prezentare-motion.md`.

**Cine lucrează:** `bf-motion-designer`, **în fundal**. Asistentul principal îi dă pasul și ce e `[x]` în PLAN, apoi se întoarce la produs. Owner-ul alege scenariul și verifică foile de contact.

**Produsul are prioritate.** Dacă un milestone e în întârziere, `/motion` așteaptă (excepție: `render` la Freeze).

## `scenarii` (10:00–10:15, owner)

1. Citește în STARE.md răspunsul organizatorului la întrebarea 9 (motorul RGScreens ca unealtă externă). **Drumul A** doar cu acord scris; altfel **drumul B**. Notează drumul în STARE.md.
2. Arată-i owner-ului cele trei scenarii din doc 07 §4 (A · cufărul pe care nu-l găsea nimeni, B · speedrun, C · festivalul explodat) prin AskUserQuestion, cu o previzualizare pe secunde pentru fiecare și varianta recomandată prima. Adaptează-le la ce va merge (de exemplu, fără duel dacă nu e planificat).
3. Scrie alegerea în STARE.md și creează README-ul filmului (povestea pe bătăi, încă fără capturi).

## `motor` (~13:00, după M1, în fundal)

- **Drumul B:** în `pitch/` (proiect Node separat de `client/`): `npm init -y`, `npm i -D puppeteer-core esbuild typescript`. Agentul scrie motorul mic și randorul (cerințele în agent). Verifică `ffmpeg -version`. **Proba:** o scenă de 3 s cu text, o imagine și motion blur, randată în MP4 + o foaie de contact. Raportezi ms/cadru și estimezi cât durează filmele finale. Dacă e prea lent: 30 fps sau mai puține subcadre.
- **Drumul A:** `git worktree add -b beyondfest-pitch ../RGScreens-beyondfest origin/world-launch` în clona RGScreens a owner-ului, apoi `pnpm install` în `server/` dacă lipsește. Creezi `marketing/motion/films/2026-12-12-beyondfest/` după filmul-model ales. Aceeași probă de 3 s cu `node marketing/motion/tools/render.mjs <film> --stills 0,90,170`.
- Commit doar `pitch/` („feat(pitch): motion engine probe”).

## `capturi` (~25 min, după M3, A + B)

Ghidezi echipa printr-o rulare completă, filmată (detaliile în doc 07 §5):
1. Telefonul pe USB, „Nu deranja”: `scrcpy --record=<public>/phone/run-<HHmm>.mp4`.
2. Adminul: capturi Playwright la 1920×1080 cu `deviceScaleFactor` 2 pentru fiecare stare din scenariu (panoul Game Master cu insigna, draftul validat, harta cu drumul, metricile), plus dreptunghiurile ferestrelor (`getBoundingClientRect`) în `rects.json`. Gesturile: înregistrare de ecran sau pași capturați unul câte unul.
3. Fluxul: S1 → draft validat → Approve → NPC în AR → acceptare → colectare → recompensă → inventar și clasament → metrici; la final, S4 respins.
4. Verifici cadrele: fără parole, token-uri sau notificări. Ce nu e bun se refilmează acum.
5. Notezi metricile reale după rulare (pentru filmul 2) în `<public>/metrics.json`.

## `film` (17:45–19:45, în fundal)

1. Muzica: compusă în cod sau de pe Pixabay Music (sursa în README, fișierul în afara git-ului). `beat.ts`: grila.
2. Actele, pe bătăi, după scenariu: întâi cele fără capturi (cârligul, finalul cu logo), apoi cele cu capturi.
3. Filmul 2: cifrele reale numărate crescător, cele patru coloane de valoare, logo, „Play it.”.
4. Rezerva: înregistrarea scrcpy tăiată la 60–90 s; dacă e timp, compusă (admin în stânga, telefonul în ramă, eticheta „Recorded during the HACKSTAGE build · 12 Dec 2026”).
5. După fiecare act: still-uri + foaie de contact, privite de agent, apoi de owner. Proba prin eliminare când un cadru arată greșit.

## `render` (la Freeze, pe PC)

1. Randările pornesc detașat (`Start-Process`, cu log), pe bucăți reluabile.
2. Verificare pe fișierele livrate: `ffprobe` (durata, 60 fps, `yuv420p`, `bt709`), o foaie de cadre din fiecare MP4, iar dacă au sunet, `ebur128` (~−14 LUFS, vârf sub −1 dBTP).
3. Fișierele: `pitch/out/beyondfest-intro-<s>s-1080p60.mp4`, `beyondfest-final-<s>s-1080p60.mp4`, `beyondfest-demo-rezerva.mp4`. Le pui în pachetul de fallback de la `/release` (`artifacts/`) și pe stick. Nu intră în git.
4. Pe laptop: le rulezi o dată pe ecran complet (VLC sau pagina HTML cu `→`/`PageDown`).
5. Notezi în STARE.md unde sunt fișierele și ce s-a verificat. Drumul A: copiezi sursele filmului în `pitch/film-source/`.

## `status`

Tabel: drumul (A/B), scenariul, actele (gata / lipsă / așteaptă capturi), capturile, `metrics.json`, randările (există / ora / verificate), verificarea pe laptop. Plus următorul pas.

## La final, la orice pas

- Lecțiile noi ale lui `bf-motion-designer` intră în `.claude/knowledge/motion.md`.
- Bifezi felia `pitch-motion` în `docs/build/PLAN.md`. În `docs/build/LICENSES.md` treci muzica și efectele sonore (sursa, licența), puppeteer-core și ffmpeg. În `docs/build/AI-DISCLOSURE.md`, ce a scris Claude Code (filmul; pe drumul B și motorul).
