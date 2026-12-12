---
name: smoke
description: Verificarea end-to-end BeyondFest — build, teste, health prin URL-ul public, fluxurile API cheie cu doi jucători (join, lume, claim dublu, quest, metrici), capturi Playwright ale adminului și checklistul de verificat manual pe telefon. Rulează după fiecare milestone și înainte de demo.
argument-hint: "[rapid|complet]  (gol = rapid)"
---

# /smoke — merge cap-coadă, cu dovezi

Argument: **$ARGUMENTS** (`rapid` implicit; `complet` adaugă fluxurile API cu doi jucători și capturile).

Raportezi **rezultatele reale** (output, coduri HTTP, capturi), nu presupuneri. Ce nu ai putut verifica se spune explicit.

## Rapid

1. `dotnet build` și `dotnet test` (rezumatul: trecute/eșuate).
2. `npm run build` în `client/`.
3. Serverul rulează? `GET http://localhost:5080/health`.
4. Tunelul: `GET https://<url-public>/health` (URL-ul e în `.claude/memory/STARE.md` sau îl dă `/tunnel status`).
5. `git status`: ce e necomis.

## Complet (în plus)

6. **Fluxurile API cu doi jucători**, prin URL-ul public, cu `curl` sau un script PowerShell temporar în scratchpad, nu în repo:
   - join jucător 1 și jucător 2 → două JWT;
   - citire lume publicată (cufere + NPC);
   - claim pe același cufăr de la J1, de **2 ori la rând** și **în paralel** → un singur grant, același rezultat;
   - claim de la J2 conform politicii spawn-ului;
   - inventar și avere pentru J1 = suma valorilor;
   - AI Game Master (mod demo): generare S1 → draft valid; generare S4 → respins cu motivele (buget, zonă); text liber → răspunsul onest „doar scenarii pregătite”, fără draft; draftul nu apare în lume înainte de aprobare;
   - (dacă există) acceptare quest → progres → recompensă de 2 ori → un singur grant;
   - rută de admin cu token de participant → 401/403;
   - metricile din admin reflectă acțiunile de mai sus.
7. **Capturi ale adminului** (dacă serverul MCP Playwright e disponibil): `/admin` cu harta, panoul AI și metricile, la 1366×768. Le arăți owner-ului și, dacă ceva arată rău, chemi `bf-ui-designer` cu ele.
8. **Checklist pe telefon** (S24, Chrome, URL public), pe care îl bifează owner-ul:
   - [ ] join + avatar salvat, care rămâne după refresh
   - [ ] „Pornește AR”: camera, podeaua găsită, HUD vizibil
   - [ ] cufărul apare și se deschide; recompensa apare doar după confirmarea serverului
   - [ ] NPC: dialog, acceptare, progres, recompensă
   - [ ] adminul publică ceva nou → apare pe telefon fără restart
   - [ ] scrcpy arată totul pe laptop
   - [ ] insignele de simulare sunt vizibile acolo unde e cazul (inclusiv „AI Game Master · Mod demo” în panoul admin)

## Raport

Un tabel: verificare → OK / EȘEC (cu dovada) → acțiune. La final, un rând: „Demo-ul e arătabil acum: DA/NU, din cauza …”. Eșecurile la invarianți (dublu-grant, autorizare) au prioritate absolută și se trimit la `bf-invariants-qa`.
