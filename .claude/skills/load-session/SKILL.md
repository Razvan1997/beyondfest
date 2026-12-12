---
name: load-session
description: Reia lucrul BeyondFest dintr-o sesiune salvată — git pull, STARE.md, ultimul jurnal din sesiuni/, PLAN.md, verifică pe disc că starea e reală (build, teste, servere, tunel) și anunță de unde se reia și primul pas.
argument-hint: "[nume-jurnal]  (gol = cel mai nou)"
---

# /load-session — de unde am rămas

1. Dacă folderul e repo git (după `/start`): `git pull --rebase`, ca să ai ce a salvat colegul. Înainte de `/start` nu există repo, deci sari peste pașii de git.
2. Citește integral `.claude/memory/STARE.md`; prima linie îți spune faza.
3. Citește cel mai nou fișier din `.claude/memory/sesiuni/` (sau pe cel numit în argument: **$ARGUMENTS**).
4. În faza BUILD: citește `docs/build/PLAN.md`.
5. **În faza BUILD, verifică realitatea** înainte de a lucra (starea se putea schimba din sesiunea celuilalt). În PRE-EVENT nu există cod, deci treci direct la pasul 6:
   - `git status` și `git log --oneline -10`;
   - `dotnet build` și `dotnet test` (rapid);
   - răspund `http://localhost:5080/health` și URL-ul public din STARE.md? Dacă nu, spune ce trebuie pornit (sau pornește-l în fundal, dacă owner-ul e de acord).
6. Anunță owner-ul într-un paragraf: faza, ora față de plan (ca la `/status`), felia pe care o reiei, primul pas concret. Apoi **apucă-te** dacă STARE.md are un pas următor clar pentru rolul lui. Altfel întreabă ce rol are (A sau B).

## Reguli

- STARE.md bate amintirile: dacă memoria ta personală o contrazice, se verifică pe disc.
- O sesiune care schimbă starea se închide cu `/save-memory`.
