---
name: save-memory
description: Fotografia amănunțită a sesiunii BeyondFest în .claude/memory (STARE.md rescris + jurnal nou în sesiuni/), suficient de precisă încât o sesiune nouă sau colegul să reia lucrul fără să redescopere nimic. Comite și împinge memoria.
argument-hint: "[slug-scurt-al-temei]"
---

# /save-memory — ca oricine să poată relua de aici

Argument: **$ARGUMENTS** (slug opțional, de exemplu `chest-claim`).

## Ce scrii (ambele, mereu)

1. **`.claude/memory/STARE.md`**, rescris complet (e fotografia de ACUM):
   - prima linie: `Faza: PRE-EVENT` sau `Faza: BUILD` (păstrezi faza reală);
   - **Unde suntem**: ora, milestone-ul atins, URL-ul public și modul tunelului, ultimul release sau tag;
   - **Felii**: ce e gata, ce e în lucru (cine, de cât timp, ce mai lipsește concret) și ce e tăiat;
   - **Cum pornești totul** (comenzile reale, copiabile, cu căi): server, client, tunel, teste;
   - **Decizii în vigoare** (cu data și ora) și ce așteaptă decizie;
   - **Capcane** care ar mușca o sesiune nouă (scurt, cu trimitere la lecțiile din `.claude/knowledge/`);
   - **Pasul următor** concret, pentru fiecare rol (A și B).
2. **`.claude/memory/sesiuni/AAAA-LL-ZZ-HHMM-<slug>.md`**, fișier NOU: ce s-a construit (cu dovezi: teste, commit-uri), ce defecte s-au găsit și cum s-au reparat, ce s-a decis și de ce, ce s-a încercat și **n-a mers**.

## Reguli

- Cifrele și stările se iau din surse (`git log`, `dotnet test`, PLAN.md, `/health`), nu din memorie.
- Comenzile se scriu complete, nu descrise.
- Ce e deja în PLAN.md, CLAUDE.md sau în teste se **trimite** prin link, nu se recopiază.
- Secretele nu apar niciodată, nici măcar parțial.
- La final, **dacă folderul e repo git** (`git rev-parse --is-inside-work-tree`; repo-ul există doar după `/start`): `git add .claude/memory && git commit -m "chore(memory): <slug>" && git pull --rebase && git push`, ca și colegul să vadă starea. Înainte de `/start` nu există repo: doar salvezi fișierele. Îi spui owner-ului într-un rând ce s-a salvat.
