# 09 — Hărți, zone și apropiere: ce învățăm din BoardApi

**Status:** analiză (9 dec 2026); deciziile D19 și D20 confirmate de owner în aceeași zi. Sursa: repo-ul privat `Razvan1997/BoardApi`, clonat în `C:\Users\Razvan\projects\BoardApi` doar pentru citit. De acolo luăm **principiile**, descrise în cuvinte. Niciun rând de cod din BoardApi nu se copiază în BeyondFest (Art. 5.2); tot ce urmează se scrie din nou pe 12 dec.

## 1. Verdict

| Ce are BoardApi | Îl facem și noi? | Cum |
|---|---|---|
| Hartă cu străzi în admin | Da (era deja în plan) | React Leaflet cu tile-uri care arată străzile |
| Zone desenate ca poligoane | Principiul da, implementarea nu | Poligon = listă de puncte, salvată ca text. Zonele vin din seed (P0); desenarea pe hartă e P1 |
| Verificarea „punctul e în zonă?” pe server | Da | În memorie, fără bază de date spațială |
| Detecția de apropiere (șoferul la sub 100 m) | **Da, e piesa cea mai utilă** | E același mecanism ca „cufăr în rază”, intrarea în zonă și quest-ul de prezență |
| Mesajul automat pe WhatsApp | Nu | Notificare în aplicație, prin SignalR |
| Istoricul de poziții, rutarea, aplicația nativă a șoferului | Nu | Nu ne trebuie și încalcă regulile noastre de confidențialitate |

## 2. Cum funcționează în BoardApi

### 2.1 Harta și zonele de livrare

Pagina de admin (`deliveryZonesAdmin.html`) folosește Leaflet 1.9.4 cu pluginul leaflet-draw 1.0.4, încărcate de pe CDN, și tile-uri CARTO Voyager (hartă cu străzi, fără cheie).

- **Ecranul:** lista zonelor în stânga, harta în dreapta. Click pe o zonă din listă centrează harta pe ea.
- **Desenarea:** „Adaugă zonă” pornește unealta de poligon. Adminul pune vârfurile pe hartă; la închiderea conturului apare un formular (nume, tip) și zona se salvează. Vârfurile se pot muta ulterior. Unealta nu lasă conturul să se intersecteze cu el însuși.
- **Stările:** culoarea spune tipul (verde gratuită, galben taxabilă), iar o zonă dezactivată apare roșie, cu contur punctat. Eticheta cu numele se poate trage cu mouse-ul.
- **Drumul datelor:** poligonul pleacă spre server ca text (format WKT, în ordinea longitudine–latitudine) și se salvează în SQL Server, într-o coloană de tip `geometry`, prin biblioteca NetTopologySuite.
- **Verificarea unui punct** se face în două feluri: în SQL, la verificarea adresei, și în memorie, la calculul taxei (se încarcă zonele active și se testează punctul pe fiecare).
- **Suprapuneri:** dacă punctul cade în două zone, câștigă cea gratuită.
- **Fără nicio zonă configurată:** livrare gratuită oriunde, cu un avertisment în log.

### 2.2 Detecția de sosire a șoferului

- **Telefonul șoferului** urmărește poziția cu precizie mare și o trimite la server dacă au trecut 2 secunde sau s-a deplasat 5 m. Ține ecranul aprins. Distanța o calculează și local, dar doar pentru interfață.
- **Serverul filtrează mostrele:** le respinge pe cele cu precizie mai slabă de 150 m, din afara României, cu viteză imposibilă (peste 200 km/h) sau cu semne de GPS fals, și ignoră mostrele mai dese de 2 secunde.
- **Decizia:** serverul calculează distanța în linie dreaptă până la destinație (formula Haversine). Sub 100 m, dacă sosirea n-a mai fost marcată, schimbă starea în „Ajuns” și ridică steagul „notificare trimisă”, salvate împreună. Steagul face ca mesajul să plece **o singură dată**, oricâte poziții mai vin.
- **Efectele vin după salvare:** un eveniment live către pagina clientului și, separat, mesajele WhatsApp, cu reîncercări, fără să întârzie răspunsul către telefon.
- **Sosirea nu încheie livrarea.** Șoferul confirmă manual.
- **GPS-ul în browser se oprește când se stinge ecranul.** Pentru urmărire în fundal, BoardApi a avut nevoie de o aplicație nativă.

## 3. Corespondența cu BeyondFest

| În BoardApi | La noi |
|---|---|
| Zona de livrare | Zonele festivalului: autorizate (Main Stage, Discovery Stage, Chill Zone, Sponsor Corner) și interzise (Backstage) |
| „Livrăm la adresa asta?” | „Se poate pune un cufăr aici?” (ecranul A-03) · „Zona din draft e autorizată?” (validatorul) · „Jucătorul e în zonă?” (prezența) |
| Zonă activă sau inactivă | Oprirea imediată a unei zone, pentru siguranță |
| Destinația și cei 100 m | Cufărul sau NPC-ul și raza lui de interacțiune |
| Steagul „notificare trimisă” | Intrarea în zonă, înregistrată o dată per jucător |
| WhatsApp: „Șoferul a ajuns” | Notificare în HUD: „DJ Vortex e la 12 m” |
| Confirmarea manuală a livrării | Butonul „Deschide”; serverul verifică din nou la claim |

## 4. Cum facem noi

### 4.1 Zonele

- **Forma:** o listă ordonată de puncte `lat`/`lng` (WGS84), salvată ca JSON într-o coloană text. Nu folosim coloane spațiale: pe SQLite ar cere extensia SpatiaLite, iar testele BoardApi notează chiar ele că modelul lor nu rulează pe SQLite.
- **Tipul și starea:** autorizată, scenă sau interzisă; activă sau inactivă.
- **Regula:** un punct e valid dacă se află în cel puțin o zonă autorizată activă și în nicio zonă interzisă. Fără zone autorizate, nimic nu e valid (invers față de BoardApi, unde lipsa zonelor permite tot).
- **Verificarea** se face pe server, în memorie (sunt cel mult zece zone), cu algoritmul clasic de numărare a intersecțiilor unei raze cu laturile poligonului. E o singură funcție, cu teste, folosită de plasare, de validatorul de drafturi și de prezență.
- **Un poligon primit de la admin** se validează: cel puțin trei puncte, în perimetrul festivalului, fără autointersectare, sub o suprafață maximă.
- **În contract** câmpurile se numesc explicit `lat` și `lng`. Perechile fără nume se inversează ușor (vezi secțiunea 6).

Ce se construiește și când:

| Ce | Prioritate | Cost estimat |
|---|---|---|
| Zonele din seed, desenate pe harta din admin și pe mini-hartă, colorate după tip; verificarea punctului pe server, cu teste | P0 | ~1 oră (server + client) |
| Dezactivarea unei zone din admin | P1 | ~15 min |
| Desenarea și editarea unei zone pe hartă | P1, doar după M3 | 1–1,5 ore, cu risc de bibliotecă |

Pentru desenare, în React sunt două drumuri, de ales pe 12 dec cu `bf-research`: o unealtă de desen compatibilă cu versiunea instalată de `react-leaflet`, sau cod propriu (click pe hartă adaugă un vârf, vârfurile se trag cu mouse-ul). Rezerva e cercul: centru și rază.

### 4.2 Apropierea

- **Telefonul** trimite poziția doar cât ecranul de joc e deschis, la aproximativ 3 secunde sau la 5 m de mers. Mostra conține `lat`, `lng` și precizia.
- **Serverul** folosește timpul lui, nu pe al telefonului. Respinge mostrele cu precizie prea slabă (propunere: peste 30–50 m, de reglat pe telefonul real) și pe cele din afara perimetrului. O mostră respinsă nu avansează nimic, iar jucătorul vede motivul: „Semnal GPS slab (±60 m)”.
- **Fiecare mostră validă răspunde la trei întrebări:**
  1. *E în raza unui cufăr sau NPC?* (propunere: 15–20 m). Se deblochează butonul de acțiune. La claim, serverul verifică din nou.
  2. *A intrat într-o zonă?* Se înregistrează o singură dată per jucător și zonă (index UNIQUE). De aici vin metrica „participanți unici pe zonă” și notificarea din HUD.
  3. *Are un quest de prezență activ în zona asta?* Progresul crește cu timpul dintre două mostre valide consecutive din zonă, plafonat (de exemplu la 10 secunde), ca pauzele de semnal să nu se numere.
- **Telefonul calculează și el distanța**, dar numai pentru interfață: săgeata, „Cufăr la ~40 m”, mini-harta.
- **Locația demo** intră pe aceeași conductă. Se schimbă doar sursa poziției, iar interfața o etichetează. Verificările rămân cele reale.
- **Confidențialitate:** serverul ține ultima poziție doar în memorie. În baza de date ajung doar evenimentele derivate (intrarea în zonă, progresul). Nu păstrăm trasee și nu arătăm poziții individuale pe harta adminului; adminul vede numere pe zonă.
- **Limita, spusă onest:** prezența se măsoară doar cât aplicația e deschisă și ecranul aprins.

## 5. Ce nu luăm și de ce

- **WhatsApp:** cere cont de business, șabloane aprobate și numere de telefon, adică date personale.
- **Coloana spațială și formatul WKT:** nu merg simplu pe SQLite și nu aduc nimic la zece zone.
- **Istoricul de poziții:** contrazice regula noastră „fără trasee ale participanților”.
- **Rutarea, navigația, aplicația nativă:** nu au echivalent la un festival pe jos.
- **Filtrul de viteză de 200 km/h:** e gândit pentru mașini. La pietoni, cu GPS care sare, ar respinge mostre bune. Apărarea împotriva GPS-ului fals rămâne „lucru de viitor” (doc 15 din planificare).
- **leaflet-draw de pe CDN:** pluginul e vechi, iar adminul nostru e React.

## 6. Capcane văzute în BoardApi

1. **Ordinea coordonatelor.** Formatul WKT și biblioteca de geometrie folosesc longitudine–latitudine; Leaflet folosește latitudine–longitudine. BoardApi are comentarii de avertizare exact pe asta.
2. **Efectul după salvare.** Starea și steagul se salvează întâi, notificarea pleacă după. Altfel, la o eroare, mesajul pleacă de două ori sau deloc.
3. **Pragurile depind de mijlocul de transport.** 100 m și ±150 m merg pentru o mașină pe stradă. La un festival pe jos sunt de cinci până la zece ori prea mari.
4. **Serverul BoardApi acceptă orice poligon care se poate citi.** Validarea formei există doar în unealta de desen. La noi validează serverul.
5. **Lipsa configurării nu trebuie să însemne „permis”.**
6. **Scara hărții.** BoardApi lucrează la nivel de oraș (zoom maxim 19). Pentru o scenă sau o sală trebuie zoom peste nivelul nativ al tile-urilor, altfel nu se poate plasa precis.

## 7. Unde intră în plan

- Zonele din seed și verificarea punctului intră în felia de lume și plasare (înainte de M1) și sunt refolosite de validatorul de drafturi (M3).
- Raza cufărului e deja în felia de claim (M2). Se adaugă doar filtrul de precizie.
- Intrarea în zonă și notificarea din HUD sunt jumătatea ieftină a feliei de prezență (P1). Dau metrica pe zone chiar dacă quest-ul de prezență se taie.
- Desenarea zonelor pe hartă se face doar dacă M3 e stabil și duelul nu e în pericol.

Decizii confirmate de owner pe 9 dec, trecute în registrul din doc 05: **D19** (zone ca poligoane din seed, verificate în memorie; desenarea P1) și **D20** (apropiere validată pe server, intrare în zonă o dată per jucător, notificare prin SignalR, fără istoric de poziții). Planul orar (doc 03) și lista de felii (`PLAN.md`) le conțin.

## 8. De verificat pe 12 dec

- unealta de desen compatibilă cu versiunile instalate de `leaflet` și `react-leaflet`;
- termenii de folosire ai tile-urilor (OpenStreetMap standard; CARTO doar dacă vrem o hartă închisă la culoare și termenii o permit);
- zoomul mărit peste nivelul nativ al tile-urilor, la coordonatele reale ale sălii;
- raza de interacțiune și pragul de precizie, pe S24, afară, lângă sală.
