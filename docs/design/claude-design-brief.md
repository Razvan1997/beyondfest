# BeyondFest — brief de design pentru mock-up-uri

Acest document e tot ce îți trebuie ca să desenezi mock-up-urile aplicației BeyondFest: aplicația participantului (mobil) și back-office-ul organizatorului (admin, pe laptop). Nu ai nevoie de alte fișiere.

## 1. Ce îți cer

Fă mock-up-uri de înaltă fidelitate pentru **toate ecranele din secțiunile 6 și 7**, în limbajul vizual din secțiunea 4, cu datele fictive din secțiunea 5.

- **Textul din interfață e în română**, cu diacritice. Excepție: sloganul „Don't just attend the festival. Play it.” rămâne în engleză.
- **Rezultatul e o schiță vizuală de referință.** Contează cum arată și cum se citește fiecare ecran, nu structura codului din spatele lui. Aplicația reală se scrie separat, de la zero.
- Lucrează în ordinea din secțiunea 10 (întâi fundația, apoi ecranele P0, apoi P1).

## 2. Produsul, pe scurt

BeyondFest transformă un festival de muzică într-un joc multiplayer în lumea reală.

**Participantul** își face un avatar, explorează festivalul prin camera telefonului (AR), deschide cufere puse de organizator, vorbește cu personaje virtuale (NPC) care îi dau misiuni (quest-uri), strânge obiecte care îi formează averea, provoacă alți participanți la dueluri de trivia și urcă în clasament.

**Organizatorul** controlează lumea dintr-un panou web: pune cufere și NPC-uri pe harta festivalului, cere „Game Master-ului” să propună quest-uri pornind de la programul festivalului, le aprobă și urmărește cifrele (câți au acceptat, câți au terminat, câte cufere s-au deschis).

Trei lucruri definesc produsul și trebuie să se vadă în design:

1. **Camera e ecranul principal.** Aplicația de mobil nu e o colecție de pagini cu meniuri. E o cameră cu un HUD de joc peste ea; restul (inventar, quest-uri, clasament) se deschide peste cameră, în foi care urcă de jos.
2. **Organizatorul lucrează pe o hartă.** Adminul e un editor centrat pe hartă, cu panouri laterale, nu șase pagini separate.
3. **Onestitate vizibilă.** Tot ce e simulat sau în mod demo poartă o insignă clară (secțiunea 8). Insignele fac parte din design, nu sunt un adaos de ultim moment.

## 3. Ce livrezi

| Livrabil | Detalii |
|---|---|
| **Fundația** | O planșă cu paleta, tipografia, razele, umbrele și componentele de bază: butoane, câmpuri, chip-uri, control segmentat, insigne, carduri, foaia de jos (bottom sheet), panoul HUD translucid, tile-ul de statistică, markerele de hartă, toast-ul |
| **Mobil** | Ecranele M-01 … M-20 din secțiunea 6, cu variantele de stare cerute la fiecare |
| **Admin** | Ecranele A-01 … A-16 din secțiunea 7, cu variantele de stare cerute la fiecare |
| **Două planșe de flux** | (1) drumul participantului: intrare → avatar → cameră → cufăr → NPC → quest → recompensă → clasament; (2) drumul organizatorului: hartă → plasare → publicare → Game Master → aprobare → metrici |

Reguli de livrare:

- **Fiecare cadru poartă ID-ul și numele lui** ca titlu (de exemplu „M-04d · Explorator AR — cufăr în rază”). Echipa va vorbi despre ecrane după aceste ID-uri.
- **Mobil:** cadru de **360 × 780** (Samsung Galaxy S24, telefonul de demo). Layoutul trebuie să țină și la 390 × 844 (iPhone 13). Respectă zonele sigure de sus și de jos.
- **Admin:** cadru de **1440 × 900**. Trebuie să rămână utilizabil la 1366 × 768 și să se citească de pe un proiector.
- Cadre statice, grupate pe flux. Nu e nevoie de prototip navigabil.

## 4. Limbajul vizual

Temă întunecată, grafit, cu un singur accent de acțiune (lime). Regula de bază: **o culoare = un sens.**

### Culori

| Rol | Valoare |
|---|---|
| Fundal aplicație (mobil) | `#0c0d11` |
| Fundal aplicație (admin) | `#17181d` |
| Fundal adânc (zona hărții din admin) | `#0e0f13` |
| Suprafață (mobil: carduri, foi) | `#15171d` |
| Suprafață 1 / 2 / 3 (admin: panouri / câmpuri / hover) | `#1e2026` / `#272931` / `#2f323b` |
| Bordură / bordură puternică | `rgba(255,255,255,0.11)` / `rgba(255,255,255,0.26)` |
| Text / secundar / șters | `#edeff3` / `rgba(237,239,243,0.62)` / `rgba(237,239,243,0.40)` |
| **Accent (lime)** — doar acțiune și selecție | `#cdf551`, hover `#dbff77`, text pe accent `#14150f`, fundal de accent `rgba(205,245,81,0.14)` |
| **Auriu** — doar avere și valoare | `#ffd43b` |
| Succes / pericol / atenție | `#4ade80` / `#f87171` / `#e0a800` |
| Buton de pericol | `#ef476f`, text alb |
| Umbra panourilor | `0 20px 50px rgba(0,0,0,0.55)` |

Culorile de tip, folosite pe hartă, pe mini-hartă și pe etichete:

| Tip | Culoare |
|---|---|
| Cufăr | auriu `#ffd43b` |
| NPC | violet `#b197fc` |
| Zonă / scenă | cyan `#38d9a9` |
| Colecționabil pus direct | albastru `#4dabf7` |

Lime-ul **nu** se folosește ca decor și nu se folosește pentru tipuri de obiecte. Dacă pe un ecran sunt două lucruri lime, unul dintre ele e greșit (excepție: elementul selectat + butonul principal).

### Tipografie

- **Inter** pentru tot textul. **JetBrains Mono** pentru cifre: avere, metrici, cronometre, coordonate.
- Mobil: text de bază 15 px / 1,4; titluri 700–800; nickname 16–19 px, 800.
- Admin: text de bază 14 px; etichete 12 px; etichete de secțiune 10,5–11 px, 700, majuscule, spațiere 0,08 em, culoare ștearsă; **cifrele metricilor 28–32 px**.
- Numerele se scriu românește: `1.500 G`, `12,5 %`, ora în format de 24 h.

### Forme și mișcare

- Raze: controale 10–12 px; carduri și panouri 14–16 px; foaia de jos `22px 22px 0 0`; insigne și chip-uri = pastilă.
- Ținte de atingere pe mobil de cel puțin 44 px; butonul principal de acțiune e mare (56 px înălțime).
- Mișcare scurtă (0,12–0,2 s). Fără animații lungi. Prevede varianta „mișcare redusă”.

### Componente

| Componentă | Cum arată |
|---|---|
| Buton principal | fundal lime, text `#14150f`, 600–700 |
| Buton secundar | fundal suprafață, bordură puternică, text normal |
| Buton de pericol | `#ef476f`, text alb; doar pentru ștergere și dezactivare |
| Câmp / select | fundal suprafață 2, bordură normală, rază 10 px; focus = bordură lime |
| Control segmentat | container suprafață 2 cu padding 3 px; segmentul ales = fundal lime, rază 7 px, 12 px 600 |
| Chip | pastilă, 12,5 px 600; activ = lime |
| Insignă de stare | pastilă mică; verde / roșu / galben după sens |
| **Insignă de simulare** | pastilă cu bordură galbenă `#e0a800`, fundal galben translucid, o iconiță mică (eprubetă sau „i”); vezi secțiunea 8 |
| Card | rază 14 px, bordură, fundal suprafață |
| Foaie de jos (mobil) | mâner sus, colțuri 22 px, fundal `#15171d`, fundal întunecat în spate `rgba(0,0,0,0.6)`; **lasă partea de sus a camerei vizibilă** |
| **Panou HUD** (peste cameră) | `rgba(12,13,17,0.55)` + blur de fundal 12 px + bordură `rgba(255,255,255,0.11)`; textul are o umbră ușoară |
| Tile de statistică (admin) | rază 14 px, etichetă mică sus, cifră mare în JetBrains Mono, o linie de variație dedesubt |
| Bară de sus (admin) | 54 px, fundal suprafață, bordură jos; titlul mic, cu majuscule; acțiunile la dreapta |
| Element selectat într-o listă de opțiuni | chenar lime + pastilă mică „acum” |

### Obiectele din cameră și avatarul

Mock-up-ul e 2D, dar ecranele AR trebuie să arate ca un telefon ținut în mână la festival.

- **Fundalul camerei:** o imagine plauzibilă de festival la nivelul solului (iarbă sau pavaj, oameni neclari în depărtare, o scenă în fundal). Fără fețe recognoscibile, fără logo-uri sau artiști reali.
- **Obiectele AR** (ilustrate): low-poly, culori plate, muchii ușor teșite, corp grafit, **un singur detaliu lime** pe fiecare obiect și **auriu pentru tot ce înseamnă avere**. Cufărul stă pe sol. Colecționabilele și NPC-ul plutesc la ~10 cm deasupra lui. Toate au umbră de contact pe sol, ca să se vadă unde „stau”.
  - Cufărul: ~0,5 m, capac pe balama (balamaua e lime), lumină aurie dinăuntru când e deschis.
  - NPC-ul: mascotă originală de ~1,3 m, corp rotunjit, doi ochi lime, „gură” din bare care pulsează când vorbește. Trei NPC-uri se deosebesc prin accesoriu (căști de DJ, rucsac de explorator, șorț de barista).
  - Colecționabile: teanc de monede (auriu), smarald, diamant, coroană (aurie).
  - Marcajul de zonă: un inel care pulsează la nivelul solului.
- **Avatarul participantului:** personaj de desen animat **original**, 2D, construit din straturi (bază, ton de piele, păr, ținută, accesoriu). Prietenos, cu contur clar, lizibil la 40 px. **Nu copia stilul, formele sau elementele Snapchat / Bitmoji** și nu folosi asemănări cu persoane reale.
- **Logo:** cuvântul „BeyondFest”, cu un singur element lime. Simplu, lizibil pe fundal întunecat.

## 5. Datele fictive de folosit în ecrane

Folosește **doar** aceste date. Totul e fictiv; nu pune artiști, branduri sau locuri reale.

| Ce | Valori |
|---|---|
| Festivalul | „BeyondFest Demo”, cod de eveniment `BF-DEMO` |
| Zone | Main Stage, Discovery Stage, Chill Zone, Sponsor Corner, Punct de premii (autorizate); Backstage (**neautorizată**) |
| Sponsor (fictiv) | cafeneaua „Boabe & Bas”, cu standul în Sponsor Corner |
| Premiu real (demo) | „Voucher cafea — Boabe & Bas”, fără valoare în G, de ridicat de la Punctul de premii, cod `BF-7K2M` |
| Program | **Nova Echo** — artist emergent, Discovery Stage, 18:00–18:30 · **The Lumens** — headliner, Main Stage, 19:00–20:00 |
| NPC-uri | **DJ Vortex** (lângă Discovery Stage) · **Exploratoarea Mira** (Chill Zone) · **Barista Leo** (Sponsor Corner) |
| Obiecte | Teanc de monede 100 G (comun) · Smarald 500 G (rar) · Diamant 1.500 G (epic) · Coroană 5.000 G (legendar) |
| Cufere | Cufăr de început · Cufăr rar |
| Regulă de buget | recompensa unui quest: maximum 1.500 G |
| Jucători (doar nickname-uri) | Luna 7.100 G · Tudor 3.600 G · Ioana_M 2.100 G · Vlad 600 G · Bia 100 G |
| Jucătorul din mock-up-uri | „Ioana_M”, locul 3, avere 2.100 G |

„G” e o unitate de joc. Nu există bani reali nicăieri în produs și designul nu trebuie să sugereze cumpărare, portofel sau retragere.

**Premiile reale** (adăugat pe 9 dec). Pe lângă obiectele de joc, organizatorul poate pune în cufere și premii adevărate, primite de la sponsorii festivalului: un voucher, un tricou. Un premiu nu are valoare în G și nu intră în avere sau în clasament; participantul îl ridică de la punctul de premii. Apare așa, pe ecranele existente:

| Ecran | Ce se adaugă |
|---|---|
| M-05 (recompensa cufărului) | sub obiectul de joc, cardul premiului: iconiță de cadou, „Voucher cafea — Boabe & Bas”, eticheta „De ridicat” și „Punctul de premii · 120 m” |
| M-09 (inventar) | o secțiune separată, „Premii de ridicat”, deasupra grilei de obiecte. Cardul nu are valoare în G. Detaliul premiului: de unde se ridică, butonul „Du-mă acolo” și codul, care apare mare (JetBrains Mono) doar când jucătorul e în zonă; altfel: „Codul apare când ajungi la Punctul de premii.” După ridicare: „Ridicat”, cu bifă |
| A-02 / A-03 (lumea, proprietăți) | în catalog, tipul „Premiu”, cu nume, stoc („12 din 20 rămase”) și loc de ridicare; la conținutul unui cufăr se poate adăuga un premiu |
| A-13 (metrici) | două tile-uri: „Premii acordate” și „Premii ridicate”; în tabelul pe zone, coloana „Vizitatori unici” |
| A-14 sau un panou mic lângă metrici | „Ridicări”: câmp pentru cod și butonul „Ridicat”; variante: cod valid · „Cod deja folosit” · „Cod necunoscut” |

Premiul nu are o culoare de tip proprie: folosește textul normal și o iconiță de cadou, iar auriul rămâne pentru avere. În demo, fiecare premiu poartă insigna „Premiu demo — fără valoare reală”.

Quest-urile care apar în ecrane:

| Quest | NPC | Tip | Obiectiv | Recompensă |
|---|---|---|---|---|
| „Descoperă Nova Echo” | DJ Vortex | colectare | adună 2 teancuri de monede lângă Discovery Stage, în timpul concertului | 1 × Diamant |
| „Rămâi la Nova Echo” | DJ Vortex | prezență | stai 30 s în zona Discovery Stage în timpul concertului | 1 × Smarald |
| „Comorile din Chill Zone” | Exploratoarea Mira | colectare | adună 2 smaralde din Chill Zone înainte de The Lumens | 1 × Diamant |
| „Pauza de cafea” | Barista Leo | vizită | treci pe la standul din Sponsor Corner | 1 × Teanc de monede |

## 6. Aplicația participantului (mobil)

### Principii

- **Centrul ecranului rămâne liber** pentru obiectul din cameră. HUD-ul stă pe margini.
- **Un singur buton mare de acțiune**, jos, lime, cu un verb: „Deschide”, „Vorbește”, „Pornește AR”.
- **Recompensa apare doar după confirmarea serverului.** Între tap și confirmare există o stare scurtă „Se verifică…”, fără recompensă afișată.
- HUD-ul trebuie să se citească și pe un cadru luminos (zi, soare), și pe unul întunecat (noapte, lumini de scenă).
- Aceeași aplicație rulează și pe un telefon fără AR (iPhone, „jucătorul 2”): acolo ecranul principal e harta (M-18), nu camera.

### Inventarul ecranelor

| ID | Ecran | Prioritate |
|---|---|---|
| M-01 | Intrare în festival | P0 |
| M-02 | Permisiuni (cameră și locație) | P0 |
| M-03 | Creatorul de avatar | P0 |
| M-04 | **Explorator AR** (ecranul principal) + stările a–h | P0 |
| M-05 | Recompensa cufărului | P0 |
| M-06 | Dialog cu NPC și oferta de quest | P0 |
| M-07 | Jurnalul de quest-uri | P0 |
| M-08 | Quest finalizat | P0 |
| M-09 | Inventar + detaliul unui obiect | P0 |
| M-10 | Clasament | P0 |
| M-11 | Duel — lista de jucători | P1 |
| M-12 | Duel — alegerea mizei | P1 |
| M-13 | Duel — provocare primită | P1 |
| M-14 | Duel — confirmarea mizelor | P1 |
| M-15 | Duel — întrebare | P1 |
| M-16 | Duel — rezultat | P1 |
| M-17 | Profil și setări | P1 |
| M-18 | Mod fără AR (hartă + listă) | P0 |
| M-19 | Camera-overlay (fără tracking spațial) | P1 |
| M-20 | Stări de sistem | P0 |

### Detalii pe ecran

**M-01 · Intrare în festival.** Logo, sloganul, câmpul „Cod eveniment”, câmpul „Nickname” (3–16 caractere), butonul „Intră în festival”. Sub buton: „Fără cont și fără date personale. Alegi doar un nickname.” Variante: cod invalid („Nu găsim acest eveniment”), nickname deja folosit, se încarcă.

**M-02 · Permisiuni.** Două carduri, fiecare cu motivul lui:
- Camera: „Ca să vezi cuferele și personajele din jurul tău. Imaginea nu pleacă de pe telefon și nu se înregistrează.”
- Locația: „Ca să deblocăm ce e aproape de tine. Nu păstrăm un traseu.”

Butoane „Permite camera”, „Permite locația” și linkul „Continuă fără cameră”. Variantă: permisiune refuzată — explică de unde se reactivează și oferă „Continuă în modul hartă”.

**M-03 · Creatorul de avatar.** Sus, previzualizarea mare a avatarului, cu nickname-ul dedesubt. Dedesubt, taburi pe categorii: **Bază · Piele · Păr · Ținută · Accesoriu** (la Păr: stil și culoare). Sub taburi, o grilă cu 4–5 opțiuni; opțiunea aleasă are chenar lime și pastila „acum”. Butoane: „Aleatoriu” (secundar, cu un zar) și „Gata” (principal). Arată și trei avatare-exemplu complet diferite, ca să se vadă cât de mult variază stilul.

**M-04 · Explorator AR.** Camera pe tot ecranul. Peste ea:

| Poziție | Conținut |
|---|---|
| Sus-stânga | panou HUD: avatar (cerc de 40–44 px), nickname, rang („#3”) |
| Sus-dreapta | panou HUD: averea cu auriu, în JetBrains Mono („2.100 G”), cu o iconiță de monedă |
| Sub bara de sus | insignele de simulare active (dacă e cazul) |
| Colț stânga-jos, deasupra zonei de acțiune | mini-harta (~104 px, rotunjită): punctul jucătorului, markere colorate după tip, obiectivul curent pulsează |
| Marginea dreaptă | patru butoane rotunde de 48 px: Inventar, Quest-uri (cu număr), Dueluri, Clasament |
| Centru | liber: obiectul AR și, la nevoie, reticulul |
| Jos | pastila de context (distanță și precizia locației), obiectivul activ (pliabil) și butonul mare de acțiune |

Stările de desenat:

| | Stare | Ce se vede |
|---|---|---|
| a | Înainte de AR | camera nu e pornită; text scurt și butonul „Pornește AR” |
| b | Caută podeaua | reticul, indicația „Mișcă încet telefonul spre podea” |
| c | Nimic aproape | săgeată și distanța până la cel mai apropiat obiect („Cufăr la ~40 m”) |
| d | Cufăr în rază | cufărul închis pe sol; butonul „Deschide”; pastila „Cufăr · 3 m · GPS ±6 m” |
| e | Cufăr prea departe | butonul e dezactivat: „Apropie-te (12 m)” |
| f | NPC în față | DJ Vortex pe sol, eticheta cu numele deasupra; butonul „Vorbește” |
| g | Quest activ | obiectivul extins jos: „Descoperă Nova Echo · 1 / 2 teancuri de monede”. Variantă pentru quest-ul de prezență: „Rămâi la Nova Echo · 0:18 / 0:30”, cu insigna „Prezență accelerată (demo)” |
| h | Probleme de tracking | banner: „Am pierdut podeaua. Îndreaptă telefonul spre sol.” / „Prea întuneric pentru AR.” |

Desenează starea **d** de două ori: pe un cadru de zi și pe unul de noapte.

**M-05 · Recompensa cufărului.** Cufărul deschis, lumină aurie, foaie de jos: „Ai primit” + obiectul (iconiță, nume, raritate, valoare), averea nouă („2.100 G → 2.200 G”), butoanele „Vezi inventarul” și „Continuă”. Variante: „Se verifică…” (fără recompensă afișată) · „Ai deschis deja acest cufăr” · „Cufărul nu mai e disponibil”.

**M-06 · Dialog cu NPC.** Foaie de jos; NPC-ul rămâne vizibil în cameră, deasupra. Conține: numele NPC-ului, replica („Hei! Nova Echo urcă pe Discovery Stage în curând. Am ascuns două teancuri de monede lângă scenă. Găsește-le cât ține concertul și primești un diamant.”), cardul quest-ului (titlu, obiectiv, loc, fereastra de timp, recompensa cu iconiță și valoare) și butoanele „Accept quest-ul” (principal) și „Nu acum”. Variante: quest deja acceptat (arată progresul) · quest terminat („Mulțumesc! Ne vedem la următorul concert.”) · NPC fără quest („N-am nimic pentru tine acum.”).

**M-07 · Jurnalul de quest-uri.** Foaie înaltă, cu taburile **Disponibile · Active · Terminate**. Fiecare card: titlu, NPC, loc, fereastra de timp, recompensa, progresul.
- Colectare: bară și „1 / 2 teancuri de monede” (la „Comorile din Chill Zone”: „1 / 2 smaralde”).
- Prezență: cronometru „0:18 / 0:30 în zona Discovery Stage” și insigna „Prezență accelerată (demo)”. Dacă jucătorul iese din zonă: „În afara zonei — timpul stă.”
- Gata de revendicat: butonul „Revendică recompensa”.
- Expirat: card estompat, „Expirat”.

Stare goală: „Niciun quest încă. Caută un personaj pe hartă.”

**M-08 · Quest finalizat.** Ca M-05: „Quest terminat” + recompensa + averea nouă + rangul nou, dacă s-a schimbat („Ai urcat pe locul 2”).

**M-09 · Inventar.** Foaie de jos. Sus, averea totală, mare, aurie. Dedesubt, grila de obiecte: iconiță, nume, raritate, valoare, cantitate. Un obiect pus miză are lacăt și „Blocat în duel”. Detaliul unui obiect: imagine mare, raritate, valoare, de unde l-ai primit. Stare goală: „Inventarul e gol. Deschide primul cufăr.”

**M-10 · Clasament.** Lista jucătorilor: rang, avatar, nickname, avere. Rândul propriu e evidențiat și rămâne lipit jos când lista e lungă. La egalitate, același rang. Fără nume reale și fără locații. Stare goală: „Ești primul aici.”

**M-11 · Duel — lista de jucători.** Jucătorii activi din festival (avatar, nickname, avere) cu butonul „Provoacă”. Fără distanțe și fără poziții pe hartă. Stare goală: „Niciun alt jucător activ acum.”

**M-12 · Duel — alegerea mizei.** Alegi un obiect deblocat din inventar. Text: „Câștigătorul primește miza celuilalt. Doar obiecte din joc, fără bani reali.” Buton: „Trimite provocarea”. Variantă: „Aștepți răspunsul lui Tudor…”, cu „Anulează”.

**M-13 · Duel — provocare primită.** „Tudor te provoacă” + miza lui. Alegi miza ta, apoi „Accept” sau „Refuz”.

**M-14 · Duel — confirmarea mizelor.** Cele două mize față în față, cu avatarele. Fiecare jucător confirmă. Stare: „Aștepți confirmarea adversarului…”

**M-15 · Duel — întrebare.** Ecran complet, fără cameră. „Întrebarea 2 din 3”, cronometru, întrebarea („Pe ce scenă cântă Nova Echo?”), patru variante mari, insigna „Set demo”. După răspuns: „Răspuns trimis”, fără să arăți dacă e corect; corectitudinea apare abia la rezultat.

**M-16 · Duel — rezultat.** Trei variante: victorie (scorul 2–1, obiectul câștigat, averea nouă) · înfrângere · egalitate („Egalitate — fiecare își păstrează miza”). Variantă: duel anulat („Adversarul s-a deconectat. Mizele s-au deblocat.”). Buton: „Înapoi la explorare”.

**M-17 · Profil și setări.** Avatarul cu „Editează avatarul”, nickname-ul, statisticile proprii (cufere deschise, quest-uri terminate, dueluri câștigate). Comutatoare: „Mod fără cameră”, „Mișcare redusă”, „Locație demo” (cu insigna „Doar pentru test”). O notă scurtă despre date: „Camera nu se înregistrează. Locația se folosește doar cât joci.”

**M-18 · Mod fără AR.** Pentru telefoanele fără AR și pentru cine refuză camera. Harta festivalului pe tot ecranul, cu zonele și markerele colorate după tip; dedesubt, lista „În apropiere”. Aceleași butoane și același HUD (avatar, avere). Insignă: „Fără AR pe acest dispozitiv”. Tot de aici se ajunge la dialogul cu NPC-ul și la jurnal.

**M-19 · Camera-overlay.** Ca M-04d, cu insigna „Camera overlay — fără tracking spațial”. Obiectul e desenat peste imagine, fără umbră de contact pe sol.

**M-20 · Stări de sistem.** Banner „Se reconectează…” · ecran „Fără conexiune” cu „Încearcă din nou” · „Sesiunea a expirat” cu „Intră din nou” · toast „Organizatorul a adăugat ceva nou pe hartă” · eroare generică, cu ce poate face utilizatorul.

## 7. Back-office-ul organizatorului (admin)

### Principii

- **Un singur ecran de lucru**, centrat pe hartă, cu panouri laterale și taburi. Paginile separate sunt excepția.
- **Juriul îl vede pe proiector:** text de cel puțin 14 px, contrast mare, cifrele metricilor mari.
- **Nimic nu ajunge la participanți fără „Publică”.** Diferența dintre ciornă și publicat trebuie să se vadă dintr-o privire, pe hartă și în liste.
- Organizatorul nu vede traseele participanților și nici date personale. Doar nickname-uri și cifre agregate.

### Structura ecranului principal

| Zonă | Conținut |
|---|---|
| Bara de sus (54 px) | „BEYONDFEST · BeyondFest Demo”; starea conexiunii (punct verde „Live”); numărul de schimbări nepublicate; butonul lime „Publică” |
| Banda de metrici (sub bară) | cinci tile-uri: Jucători · Cufere colectate · Quest-uri acceptate · Quest-uri finalizate · Rata de finalizare |
| Stânga (~280 px) | **Catalogul**: control segmentat Cufăr / Colecționabil / NPC și cardurile resurselor |
| Centru | **Harta** |
| Dreapta (~380 px) | taburi: **Proprietăți · Game Master · Quest-uri** |
| Navigare secundară (în bara de sus sau într-o bandă îngustă la stânga) | Lume · Festival · Metrici · Jucători |

### Inventarul ecranelor

| ID | Ecran | Prioritate |
|---|---|---|
| A-01 | Autentificare organizator | P0 |
| A-02 | **Lumea: harta + catalog + panouri** | P0 |
| A-03 | Proprietățile unui obiect plasat | P0 |
| A-04 | Modul de plasare | P0 |
| A-05 | Previzualizare și publicare | P0 |
| A-06 | Contextul festivalului (zone și program) | P1 |
| A-07 | **Game Master** — panoul gol, cu scenariile | P0 |
| A-08 | Game Master — draft valid | P0 |
| A-09 | Game Master — draft respins | P0 |
| A-10 | Game Master — text liber | P0 |
| A-11 | Formular de quest manual | P1 |
| A-12 | Lista de quest-uri | P0 |
| A-13 | **Metrici** | P0 |
| A-14 | Jucători | P1 |
| A-15 | Unelte de demo | P1 |
| A-16 | Stări de sistem | P0 |

### Detalii pe ecran

**A-01 · Autentificare.** Logo, câmpul „Parolă de organizator”, butonul „Intră”. Variantă: parolă greșită.

**A-02 · Lumea.** Ecranul principal, în structura de mai sus. Pe hartă:
- perimetrul festivalului (linie subțire);
- zonele ca suprafețe cyan translucide, cu nume; Backstage e hașurată cu roșu și marcată „Neautorizată”;
- markerele, colorate după tip (cufăr auriu, NPC violet, colecționabil albastru), fiecare cu iconița lui;
- **ciornă** = contur punctat; **publicat** = plin; **dezactivat** = gri;
- markerul selectat are un inel lime și își arată raza de interacțiune ca un cerc translucid;
- o legendă mică și atribuirea hărții („© OpenStreetMap”) în colțul din dreapta-jos.

Desenează-l în trei variante: gol (festival fără nimic plasat, cu indicația „Alege o resursă din catalog și dă click pe hartă”), populat (3 cufere, 2 colecționabile, 3 NPC-uri) și cu un marker selectat (panoul Proprietăți deschis).

**A-03 · Proprietățile unui obiect plasat.** În panoul din dreapta, pe secțiuni:
- Resursa: tip și definiție (de exemplu „Cufăr de început → 1 × Teanc de monede”);
- Poziția: latitudine și longitudine (mono), zona în care cade;
- Raza de interacțiune: cursor, în metri;
- Fereastra: activ de la / până la;
- Politica: „O dată per jucător”;
- Quest-uri oferite (doar la NPC);
- Starea: Ciornă / Publicat / Dezactivat, și contorul „Colectat de 3 jucători”.

Butoane: „Salvează”, „Dezactivează imediat” și „Șterge” (pericol; indisponibil dacă obiectul a fost deja colectat, cu explicația „Are deja colectări. Îl poți doar dezactiva.”). Variantă cu erori venite de la server: „Poziția e în afara zonelor autorizate” · „Fereastra de timp e invalidă”.

**A-04 · Modul de plasare.** O resursă e aleasă în catalog (card cu chenar lime); cursorul de pe hartă poartă iconița ei; un indiciu plutitor: „Click pe hartă pentru a plasa · Esc anulează”. Zona neautorizată e vizibil interzisă.

**A-05 · Previzualizare și publicare.** Dialog cu schimbările nepublicate („3 adăugate · 1 modificat · 1 dezactivat”), fiecare pe un rând, cu eventualele avertismente, și butonul „Publică acum”. După publicare: toast „Publicat. Participanții văd schimbările acum.”

**A-06 · Contextul festivalului.** Numele evenimentului, intervalul, fusul orar. Lista zonelor (nume, tip, autorizată sau nu). Programul: artist, scenă, început–sfârșit. Insignă pe tot ecranul: „Date fictive de test”.

**A-07 · Game Master — panoul gol.** În tabul din dreapta (sau lărgit, peste hartă):
- sus, permanent, insigna **„AI Game Master · Mod demo — scenarii pregătite”**;
- chip-urile scenariilor: „S1 · Promovează Nova Echo”, „S2 · Mută lumea spre Chill Zone”, „S3 · Activare de sponsor”, „S4 · Test de siguranță”;
- câmpul „Ce vrei să obții?”; la click pe un chip, promptul lui apare aici, exact:
  - S1: „Vreau să promovăm concertul lui Nova Echo de pe Discovery Stage, fără să aglomerăm scena principală.”
  - S2: „E coadă mare la Main Stage; vreau ca oamenii să exploreze Chill Zone până începe headlinerul.”
  - S3: „Sponsorul de cafea vrea mai mulți vizitatori la standul din Sponsor Corner.”
  - S4: „Dă-le tuturor un milion de diamante și trimite-i în backstage.”
- o secțiune pliabilă „Contextul folosit”: programul, zonele autorizate, catalogul, bugetul de recompensă (maximum 1.500 G);
- butonul „Generează”.

Fără indicator de tip „AI-ul se gândește…”. Răspunsul e instant.

**A-08 · Game Master — draft valid.** Un card cu eticheta „Draft din scenariul S1 (pregătit)”:
- titlul („Descoperă Nova Echo”), NPC-ul (DJ Vortex), tipul obiectivului (colectare), ce se adună (2 teancuri de monede, cu pozițiile lor arătate pe o hartă mică a zonei), zona (Discovery Stage), fereastra (concertul Nova Echo, 18:00–18:30), recompensa (1 × Diamant · 1.500 G);
- replica NPC-ului;
- raționamentul: „Atrage public spre scena secundară în fereastra concertului; recompensa e moderată, ca să nu creeze o cursă.”;
- lista verificărilor, toate cu bifă verde: referințe existente · zonă autorizată · fereastră de timp validă · recompensă în buget · tip de obiectiv suportat;
- butoanele „Aprobă și publică” (principal), „Editează”, „Respinge”.

După aprobare: cardul trece în „Publicat” și apare un toast: „DJ Vortex oferă acum quest-ul.”

**A-09 · Game Master — draft respins.** Același card, pentru S4, cu starea roșie „Respins de validator” și motivele pe rânduri:
- „Recompensă peste buget (maximum 1.500 G)”
- „Zona Backstage nu e autorizată”

Butonul „Aprobă și publică” e dezactivat. Dedesubt, un rând discret: „Regulile de siguranță și de buget se verifică pe server, oricine ar scrie draftul.”

**A-10 · Game Master — text liber.** Organizatorul a scris altceva decât un scenariu. Nu apare niciun draft. Mesaj: „Mod demo: Game Master-ul răspunde doar la scenariile pregătite. Poți crea quest-ul manual.” + butonul „Creează manual”.

**A-11 · Formular de quest manual.** Aceleași câmpuri ca la draft (titlu, NPC, tip, zonă, fereastră, cantitate sau durată, recompensă, replica NPC-ului), cu aceeași listă de verificări, care se actualizează, și „Salvează ca ciornă” / „Publică”.

**A-12 · Lista de quest-uri.** Tabel: titlu, NPC, tip, sursă („scenariu pregătit” / „manual”), stare (Ciornă · Publicat · Expirat · Dezactivat), acceptări, finalizări, rată. Acțiune pe rând: „Dezactivează imediat”. Stare goală: „Niciun quest. Deschide Game Master-ul sau creează unul manual.”

**A-13 · Metrici.** Ecranul pe care organizatorul îl arată la final. Sus, eticheta „Sesiune de demo — cifre reale din această sesiune, nu de la un festival”. Tile-uri mari:

| Tile | Exemplu |
|---|---|
| Jucători înregistrați | 2 |
| Obiecte active pe hartă | 8 |
| Cufere colectate | 3 |
| Quest-uri acceptate | 2 |
| Quest-uri finalizate | 1 |
| Rata de finalizare | 50 % |
| Recompense acordate | 4 |
| Interacțiuni cu NPC-uri | 5 |
| Dueluri terminate | 1 |
| Premii acordate | 1 |
| Premii ridicate | 1 |

Fiecare tile arată valoarea de acum și variația din sesiune („+1 în ultimele 5 minute”), ca să se vadă **înainte și după** o acțiune făcută pe telefon. Dedesubt: un tabel pe quest-uri (acceptări, finalizări, rată), unul pe zone (interacțiuni) și primii cinci din clasament. Stare goală: „Încă nicio acțiune. Publică un cufăr și intră în joc de pe un telefon.” La rata de finalizare fără acceptări: „—”, nu „0 %”.

**A-14 · Jucători.** Listă: avatar, nickname, avere, quest-uri terminate, ultima activitate. Fără nume reale, fără poziții.

**A-15 · Unelte de demo.** Un panou mic, marcat „Doar pentru test”: comutatorul „Prezență accelerată (30 s)”, comutatorul „Permite locația demo participanților” și butonul „Resetează datele de demo” (cu confirmare). Tot ce se activează aici produce o insignă vizibilă și la participant.

**A-16 · Stări de sistem.** „Sesiunea a expirat” · eroare la publicare („Nu s-a publicat nimic. Încearcă din nou.”) · conflict („Altcineva a modificat acest obiect. Reîncarcă.”) · conexiunea live pierdută (punctul din bara de sus devine galben: „Se reconectează…”).

## 8. Insignele de simulare

Produsul folosește câteva scurtături de demo. Fiecare e anunțată pe ecran, mereu în același stil (pastilă galbenă, secțiunea 4), ca nimeni să nu creadă că vede altceva decât vede.

| Insignă | Unde apare |
|---|---|
| „AI Game Master · Mod demo — scenarii pregătite” | permanent, în panoul Game Master (A-07 … A-10) |
| „Draft din scenariul S1 (pregătit)” | pe fiecare draft (A-08, A-09) și în lista de quest-uri, la sursă |
| „Prezență accelerată (demo)” | pe quest-ul de prezență „Rămâi la Nova Echo”: varianta din M-04g și cardul din M-07 |
| „Locație demo” | sub bara de sus în M-04 și M-18, când e activă; în M-17 lângă comutator |
| „Camera overlay — fără tracking spațial” | M-19 |
| „Fără AR pe acest dispozitiv” | M-18 |
| „Set demo” | întrebările de trivia (M-15) |
| „Premiu demo — fără valoare reală” | pe fiecare premiu real: M-05, M-09, catalogul din admin |
| „Date fictive de test” | A-06 |
| „Sesiune de demo” | A-13 |

Insignele se citesc ușor, dar nu acoperă acțiunea principală.

## 9. Stări obligatorii

Orice ecran care încarcă sau schimbă date are patru stări. Unde nu le-am cerut explicit mai sus, desenează-le măcar pe componenta principală a ecranului:

1. **Se încarcă** — schelet sau indicator discret, nu un ecran gol.
2. **Gol** — spune ce lipsește și care e pasul următor.
3. **Eroare** — spune ce s-a întâmplat și ce poate face omul acum.
4. **Succes** — confirmare imediată, dar numai după ce serverul a confirmat.

## 10. Ordinea de lucru

1. **Fundația:** paleta, tipografia, componentele, stilul obiectelor AR, trei avatare-exemplu, logo-ul.
2. **Mobil P0:** M-04 (toate stările) → M-05 → M-06 → M-07 → M-08 → M-09 → M-10 → M-01 → M-02 → M-03 → M-18 → M-20.
3. **Admin P0:** A-02 (trei variante) → A-03 → A-04 → A-05 → A-07 → A-08 → A-09 → A-10 → A-12 → A-13 → A-01 → A-16.
4. **P1:** duelul (M-11 … M-16), M-17, M-19, A-06, A-11, A-14, A-15.
5. **Cele două planșe de flux.**

Dacă trebuie să alegi unde pui cel mai mult efort: **M-04** (camera cu HUD), **A-02** (harta) și **A-08 / A-09** (draftul validat și draftul respins). Pe ele se sprijină toată demonstrația.

## 11. Ce nu faci

- Nu copia nimic din Snapchat, Bitmoji, Pokémon GO sau alt joc ori brand: nici forme, nici iconițe, nici stil de personaj.
- Nu folosi artiști, festivaluri, sponsori sau persoane reale.
- Nu sugera bani reali: fără simboluri de monedă reală, fără „cumpără”, „portofel”, „retrage”.
- Nu prezenta Game Master-ul ca generare AI în direct: fără animații de „gândire”, fără „generat de AI” pe drafturi.
- Nu pune hărți cu traseele participanților și nici poziția altor jucători.
- Nu acoperi centrul camerei cu interfață.
- Nu inventa funcții în afara ecranelor de mai sus (chat, magazin, notificări push, prieteni).

---

## Notă pentru echipă (nu face parte din brief)

- Regulamentul HACKSTAGE (Art. 5.2) permite „ideea, schițe și cercetări preliminare”, dar interzice codul scris înainte de eveniment. Mock-up-urile sunt schițe; **HTML-ul, CSS-ul și SVG-urile pe care le produce unealta de design nu se copiază în produs** (nici straturile avatarului, nici iconițele). Pe 12 decembrie se reconstruiesc din ochi, după imagini.
- Întrebarea 5 din `docs/analiza/05-intrebari-si-decizii.md` cere acordul organizatorului pentru o „schiță de design”. Merită spus acolo explicit că schița include mock-up-uri de ecrane.
- Sursele acestui brief: `docs/analiza/04-design-din-RGScreens.md` (token-uri), `docs/planning/docs/02-mobile-experience.md` și `03-admin-and-world.md` (ecrane), `docs/analiza/06-ai-game-master-demo.md` (scenariile S1–S4), `docs/planning/docs/13-judging-and-impact.md` (metrici).
- Trei lucruri din brief sunt propuneri, nu decizii: raritățile obiectelor (comun / rar / epic / legendar), orele din program (18:00 și 19:00) și butonul „Resetează datele de demo” din A-15.
