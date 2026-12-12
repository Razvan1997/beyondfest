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
- [build 12 dec] Un filtru de mișcare din GPS se testează cu un model staționar: două puncte la ~1,5× precizia, alternate la 3 s, trebuie să dea 0 pași; viteza se măsoară față de mostra anterioară, nu față de ultimul punct numărat, iar pragul de zgomot e suma preciziilor.
- [build 12 dec] Orice „prin locație demo” pe care îl poartă un claim trebuie purtat și de finalizarea unei misiuni; altfel metricile numără prezența simulată drept reală. O misiune care cere ecranul pornit mai mult de 30 s are nevoie de Wake Lock, altfel nu se poate termina pe un telefon real.
- [build 12 dec] Recompensele din dueluri se testează cu dueluri câștigate prin abandon și cu conturi noi (join-ul e liber, deci „adversari diferiți” nu protejează). Un job de fundal peste toți jucătorii se testează cu un trigger care strică doar un jucător (ceilalți trebuie să avanseze) și se măsoară în gol (tranzacții și interogări, la 1000 de rânduri). Quest-urile rămân Published după `EndsUtc`.
- [build 12 dec] Un steag „gata” ținut în memorie (oprit, trimis, plătit) se pune doar după commit-ul din DB; se testează cu un trigger care blochează scrierea, apoi reîncercarea trebuie să termine treaba.
- [build 12 dec] O trusă pregătită (conturi demo) se testează față de regulile grantului de mai târziu (o bucată de premiu pe jucător, stocul) și cu o resetare pentru demo-ul live. O sondă pe instanța live nu încearcă niciodată un claim la limita razei (raza cufărului e 30 m): un 200 acolo schimbă inventarul real.
