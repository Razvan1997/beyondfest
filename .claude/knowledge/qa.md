# Lecții — teste adversariale (bf-invariants-qa)

- [pre-event] Testul minim pentru claim: N cereri paralele (`Task.WhenAll`) pentru același spawn și jucător → exact un grant în DB și același răspuns pentru toate. Același test cu doi jucători diferiți, după politica spawn-ului.
- [pre-event] Testul minim pentru recompensa de quest: claim de două ori la rând și în paralel → un singur item în inventar.
- [pre-event] Averea afișată = suma valorilor din inventar, verificată printr-un test, nu „la ochi” pe ecran.
- [build 12 dec] Atomicitatea se testează cu defect injectat (trigger `RAISE(ABORT)` pe ultimul tabel scris), nu cu concurență: cererea eșuează, tabelele rămân neschimbate, iar după `DROP TRIGGER` reușește.
- [build 12 dec] După orice test de cursă se verifică tabelele, nu doar răspunsurile: fiecare claim are rândul lui de inventar, niciun rând fără claim, `PrizeGrants.Count == Sum(PrizeStocks.Granted)`.
- [build 12 dec] Dacă sursele se schimbă în timpul reviziei, se rulează din nou și raportul spune pe ce stare e fiecare cifră.
- [build 12 dec] Testul live de concurență se face pe o resursă fără premiu, cu un singur jucător `qa_*` și `isDemo:true`, ca să nu consume stoc și să nu falsifice contorul.
- [build 12 dec] Body-urile se testează brute, nu doar prin DTO: un câmp obligatoriu lipsă dă 400 fără `code`. Limitele din cod (`if`) se dublează cu CHECK în bază când valoarea poate veni și pe alt drum.
- [build 12 dec] „Rândul există deja” se recunoaște după codurile extinse SQLite 2067 și 1555, nu după 19, care prinde și FK, CHECK și triggere.
