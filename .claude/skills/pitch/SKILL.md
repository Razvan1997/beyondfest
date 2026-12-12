---
name: pitch
description: Pregătește pitch-ul BeyondFest de 4 minute + Q&A de 3 minute DIN CE MERGE EFECTIV — scenariul pe secunde, discursul în română adaptat, potrivirea cu filmele de prezentare, operatorii, rezervele pentru pașii riscanți și răspunsurile pentru juriu, cu matricea de dovezi. Doar în faza BUILD.
argument-hint: "[repetitie]  (repetitie = cronometrare și feedback după o rulare)"
disable-model-invocation: true
---

# /pitch — povestea spusă cu dovezi

**Poarta:** doar în `Faza: BUILD`. Materialele finale de prezentare se creează în timpul evenimentului.

1. Adună adevărul: `docs/analiza/07-prezentare-motion.md` (planul filmelor, scenariul ales și rezervele), `docs/analiza/06-ai-game-master-demo.md` (scenariile S1–S4, fluxul de demo, textul de pitch și Q&A pentru modul demo), `docs/build/PLAN.md` (ce e `[x]`), ultimul raport `/smoke complet`, STARE.md (URL, release) și metricile reale din admin.
2. Cere-i lui `bf-demo-director`, cu aceste fapte:
   - **scenariul 0:00–4:00** (pornind de la `docs/planning/docs/14-pitch-and-live-demo.md`), cu ce e pe ecran, cine vorbește și cine operează (2 oameni: vorbitorul + operatorul pe laptop, admin, scrcpy și jucătorul 2);
   - **discursul în română**, adaptat: se scoate tot ce nu merge (duelul doar dacă e `[x]`); cifrele sunt doar cele reale, din demo;
   - **rezervele** pentru fiecare pas riscant (scenariu care nu se încarcă → refresh pe panou, S1 se reia din seed; GPS în sală → locația demo etichetată; podea negăsită → covoraș sau fallback etichetat; tunel căzut → release-ul de pe laptop);
   - **Q&A**: răspunsuri de 10–20 de secunde (sursa: `docs/planning/docs/15-jury-questions-and-submission.md`), adaptate la ce merge;
   - **AI Game Master în mod demo**: se spune explicit (de exemplu „Game Master-ul rulează azi în mod demo, cu scenarii pregătite; tot ce urmează după draft e real”). S4 (respins de validator) se arată dacă intră în timp. Nicio formulare de tip „AI-ul a generat acum”;
   - **matricea de dovezi**: afirmație → live / înregistrat / simulat etichetat / nu există. Generarea de quest-uri = „simulat etichetat (scenarii pregătite)”.
3. **Fără slide-uri clasice.** Structura e: **filmul de deschidere** (35–45 s) → **demo live** (admin + scrcpy) → **filmul de final** (20–25 s, cifrele reale ale sesiunii + logo). Filmele le face skill-ul `motion` (`scenarii` → `motor` → `capturi` → `film` → `render`, doc 07). Aici verifici că discursul se potrivește cu filmele: peste filmul 1 vorbitorul tace sau spune doar fraza de deschidere; după filmul 2 rămâne pe ecran logo-ul pentru Q&A. Corecturile de text le trimiți lui `bf-motion-designer`. Rezerva demo-ului live: `pitch/out/beyondfest-demo-rezerva.mp4`.
4. Salvează în `docs/build/PITCH.md`: scenariul, discursul, Q&A și matricea.

## `repetitie`

Owner-ul face o rulare cronometrată, cu filmele pe ecran complet și clickerul, exact ca pe scenă (inclusiv trecerea pe admin și scrcpy și înapoi). Tu ceri durata reală pe segmente și ce s-a împotmolit, apoi propui tăieri de text (nu vorbit mai repede) până când intră în 3:50. Actualizezi `docs/build/PITCH.md`.
