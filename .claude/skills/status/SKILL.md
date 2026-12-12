---
name: status
description: Unde suntem față de ceas — ora curentă vs. milestone-urile BeyondFest (M0–M3, freeze 20:00), feliile gata, în lucru și blocate, cât timp mai e și ce se taie acum, cu verdictul bf-demo-director despre costul în notă.
argument-hint: "(fără argumente)"
---

# /status — ceasul nu negociază

1. Ora locală (`Get-Date`) și faza din `.claude/memory/STARE.md`.
2. Citește `docs/build/PLAN.md`: milestone-urile (M0 10:45 · M1 12:30 · M2 14:30 · M3 17:00 · Freeze 20:00 · final 22:00) și starea feliilor.
3. `git log --oneline -15` și `git status`, ca să vezi ce s-a livrat efectiv.
4. Calculează:
   - milestone-ul curent țintă și **minutele de avans sau întârziere**;
   - timpul rămas până la freeze și până la 22:00;
   - feliile `[~]` de prea mult timp (peste 90 de minute) = candidate la simplificare.
5. Dacă întârzierea e peste 30 de minute sau M3 nu e stabil după 17:00, cere-i lui `bf-demo-director` tăierile recomandate. Ordinea implicită: animații → duel → quest de prezență → ridicarea premiilor cu cod (voucherul din cufăr rămâne) → mini-hartă → opțiuni de avatar. Nu se taie: cufărul, NPC + quest din scenariul Game Master (mod demo), metricile reale.

Răspuns (scurt, de citit în 20 de secunde):
```
Ora 15:10 · ținta M2 (14:30) · întârziere 40 min · până la freeze 4h50
Gata: 1, 2, 3, 5 · În lucru: 4 (B, 70 min), 6 (B) · Blocat: —
Recomandare: <o acțiune concretă acum>
Tăieri propuse: <dacă e cazul, cu costul în notă>
```
Dacă owner-ul aprobă o tăiere, o marchezi `[-]` în PLAN, cu motivul.
