# Memoria de proiect (.claude/memory)

Memoria durabilă a sesiunilor, versionată cu repo-ul și comună celor doi membri ai echipei.

- `STARE.md`: starea CURENTĂ. Prima linie e faza (`Faza: PRE-EVENT` sau `Faza: BUILD`). E primul fișier citit la `/load-session` și se **rescrie** la fiecare `/save-memory` (e fotografia de acum, nu o arhivă).
- `sesiuni/AAAA-LL-ZZ-HHMM-<felie>.md`: jurnalul fiecărei sesiuni salvate (ce s-a făcut, ce s-a decis, ce a rămas, capcane). Se **adaugă**, nu se șterge.

Regula: orice sesiune serioasă se închide cu `/save-memory`, iar orice sesiune nouă (sau colegul, după `git pull`) începe cu `/load-session`.
