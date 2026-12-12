# 03 — Plan pentru 12 ore (12 dec, 10:00–22:00) și ordinea tăierilor

Presupuneri, de confirmat: stack-ul web din doc 02, un singur telefon Android cu ARCore, echipă de 2–3 oameni. Pe 13 dec, 09:00–10:00, faci doar ultimele verificări și predarea.

## Ce se poate livra realist

| Prioritate | Funcție | Notă |
|---|---|---|
| P0 | Join + avatar SVG cu 4–5 categorii de opțiuni, salvat pe server | Supraviețuiește la refresh |
| P0 | Admin: hartă Leaflet, plasare **cufăr** și **NPC** independent, publicare | Telefonul vede fără restart (SignalR) |
| P0 | **Zonele festivalului** ca poligoane din seed, desenate pe hartă; serverul respinge o plasare în afara zonelor autorizate sau într-o zonă interzisă | Decizia D19, doc 09. ~1 oră în total. Fără unealtă de desen |
| P0 | Colectare cufăr: GPS în rază → AR pe podea → tap → server acordă o singură dată → inventar + avere | Politica: **o dată per jucător** (fără curse, mai sigur pentru mulțime). Mostrele cu precizie slabă nu deblochează (D20) |
| P0 | **Premiul demo în cufăr:** tipul „premiu” în catalog (fără G, cu loc de ridicare) și un voucher de cafea în cufărul din Sponsor Corner; apare în recompensă și în inventar cu eticheta „De ridicat” | Decizia D21, doc 10. ~30 min, în feliile de cufăr. Sponsor fictiv, etichetat „demo” |
| P0 | AI Game Master (mod demo, doc 06): scenariul S1 → draft JSON validat → aprobare → NPC oferă quest; S4 respins de validator | Fără apel AI; insigna „Mod demo” vizibilă |
| P0 | Quest de **colectare** (2 obiecte după acceptare) → recompensă o singură dată | **Acesta e S1** (decizie owner, 9 dec). Cel mai fiabil pe scenă |
| P0 | Leaderboard + 4–5 metrici reale în admin | Impact 30% din notă: arată numere *înainte și după* |
| P1 | **Ridicarea premiilor:** codul arătat în zona „Punct de premii”, butonul „Ridicat” în admin, stocul, cifrele „Premii acordate” și „Premii ridicate”; împreună cu intrarea în zonă (vizitatori unici pe zonă) | **Primul lucru după M3, înaintea duelului** (decizie owner, 9 dec). 1–1,5 ore. Doc 10 |
| P1 | Quest de **prezență** (scenariul S1b: zonă + fereastră, mod demo de 30–60 s etichetat) | Include intrarea în zonă, înregistrată o dată per jucător, și notificarea din HUD (D20). Jumătatea asta dă metrica pe zone chiar dacă quest-ul se taie |
| P1 | Dezactivarea unei zone din admin; desenarea și editarea zonelor pe hartă | Doar după M3 și doar dacă duelul nu e în pericol. Rezerva pentru desenare: cercul |
| P1 | Duel trivia: telefon vs. `/play` în browser, 3 întrebări, miză blocată, transfer atomic | Doar dacă rămâne timp după ridicarea premiilor. Premiile reale pot fi miză (decizie owner, 12 dec, 15:40) |
| Amânat | Cufere create de jucători, NPC care se mișcă, chat liber cu NPC, voce, mai multe festivaluri | Conform doc 01 |

## Timeline (echipă de 2)

Rolul A: backend, AI, admin. Rolul B: participant, AR, HUD, avatar.

| Ora | A — backend / admin | B — participant / AR | Poartă |
|---|---|---|---|
| 10:00–10:45 | Contracte (DTO-uri, enum-uri, chei de asset), soluție .NET, SQLite, seed festival + catalog + **zonele ca poligoane** | Proiect Vite, rutare `/admin`, `/play`, **smoke test WebXR pe telefon prin tunel** | ⛳ Telefonul vede un cub AR pe podea prin URL-ul public |
| 10:45–12:30 | Join/JWT, citire lume, admin cu hartă (zonele desenate din seed) și plasare + publicare, **verificarea „punct în zonă” cu teste**, hub SignalR | Onboarding + avatar SVG, ecranul cameră cu HUD (`dom-overlay`), mini-hartă | ⛳ **Milestone 1: admin plasează un marker, telefonul îl vede live.** Arată-l juriului |
| 12:30–14:30 | Claim tranzacțional (index unic), inventar, avere, leaderboard; filtrul de precizie pentru mostrele de poziție; tipul „premiu” și voucherul demo în cufărul din Sponsor Corner | Cufăr AR: deblocare GPS (poziția trimisă la ~3 s sau 5 m) → model GLB → tap → animație doar după confirmarea serverului | ⛳ Milestone 2: cufăr colectat o singură dată, chiar de pe 2 clienți |
| 14:30–17:00 | Game Master (mod demo): schemă + scenarii S1–S4 + validator (zona verificată geometric), panou aprobare, quest pe NPC, progres de colectare, recompensă | NPC în AR, dialog, acceptare, jurnal de quest-uri, inventar (bottom sheet) | ⛳ Milestone 3: scenariul S1 (colectare) → draft validat → aprobare → NPC → quest finalizat → metrici actualizate |
| 17:00–19:00 | **Întâi** intrarea în zonă + ridicarea premiilor (cod, „Ridicat”, stoc, cifre). Apoi, dacă rămâne timp: backend duel sau quest de prezență S1b. La 17:15: 25 min de capturi pentru prezentare (`/motion capturi`, cu B) | **Întâi** premiul în inventar cu codul arătat în zonă. Apoi, dacă rămâne timp: `/play` jucător 2 + UI duel | Dacă la 17:00 M3 nu e stabil, **nu începi nimic nou**: întâi M3 |
| 19:00–20:00 | **Feature freeze.** Release (`dotnet publish` + build React), backup DB, copie pe laptop | Fallback camera-overlay, mesaje de eroare, stări goale | Fără funcții noi după 20:00 |
| 20:00–21:30 | Rulare end-to-end de 3 ori, cronometrată, cu scrcpy. Randarea filmelor pitch-ului (`/motion render`) și repetiții: film de deschidere → demo live → film de final | | Prezentarea: doc 07 |
| 21:30–22:00 | README de predare: stack, licențe, unelte AI folosite, limitări cunoscute. Push final | | |

**Prezentarea în paralel:** de la ~13:00, `bf-motion-designer` face în fundal filmele de motion design în `pitch/` (rețeta RGScreens `world-launch`, doc 07). Oamenii intervin doar la alegerea scenariului (10:00), la capturi (25 min) și la verificarea foilor de contact.

**Resursele 3D în paralel:** după M0 (10:45), `bf-3d-artist` face în fundal cufărul, monedele și obiectul de rezervă (gata pe la 12:15, pentru M2), apoi NPC-ul (pe la 14:30, pentru M3). Rolul B le pune în scenă; vezi doc 08.

**Echipă de 3:** al treilea om preia admin + AI de la A (A rămâne pe game core) și se ocupă de pitch și de filmele de prezentare în ultimele 2 ore.
**Echipă de 1:** taie duelul și quest-ul de prezență din start și folosește un avatar cu 3 categorii.

## Ordinea tăierilor dacă rămâi în urmă

1. Animații și efecte (confetti, tranziții)
2. Duelul (păstrează-l doar ca „următorul pas” în pitch, fără să spui că funcționează)
3. Quest-ul de prezență (păstrează doar configurarea vizibilă în admin)
4. Ridicarea premiilor cu cod (voucherul rămâne în cufăr și în inventar; ridicarea se spune ca pas următor)
5. Mini-harta din HUD (înlocuită cu săgeată + distanță)
6. Opțiunile avatarului, reduse la 3 categorii

Desenarea zonelor pe hartă nu e în listă pentru că nu e în plan decât ca bonus: se face doar dacă M3 e stabil și duelul nu e în pericol. Zonele din seed și verificarea lor pe server rămân oricum.

**Nu tai niciodată:** cufărul independent, NPC + quest din scenariul Game Master (mod demo) și metricile reale. Ele sunt identitatea produsului și cântăresc 55% din notă (impact + funcționalitate).

## Reguli de date (SQLite, recomandare menținută pe 9 dec)

- Valorile obiectelor și averea sunt numere întregi, iar timpul e `DateTime` în UTC. Pe SQLite, EF Core nu face în baza de date sume și comparații pe `decimal` și `DateTimeOffset`. De confirmat pe versiunea instalată.
- O zonă e o listă de puncte `lat`/`lng`, salvată ca JSON. Verificarea se face în memorie, pe server.
- Serverul nu păstrează istoricul pozițiilor: ultima poziție stă doar în memorie, iar în baza de date ajung doar evenimentele derivate (intrarea în zonă, progresul).

## Invariante de testat (rapid, după fiecare felie)

- Doi clienți revendică același cufăr: exact un grant per politică; repetarea cererii nu dublează.
- Recompensa de quest e acordată o singură dată, chiar la dublu-click sau retry.
- Spawn expirat sau nepublicat: respins.
- Plasare în afara zonelor autorizate sau într-o zonă interzisă: respinsă. Fără nicio zonă autorizată, orice plasare e respinsă.
- Mostră de poziție cu precizie slabă sau din afara perimetrului: nu deblochează nimic și nu avansează niciun progres.
- (Prezență) Intrarea în zonă se înregistrează o singură dată per jucător și zonă; timpul din afara zonei și pauzele de semnal nu se numără.
- Draft (scenariu) cu ID inexistent, recompensă prea mare sau fereastră imposibilă: respins vizibil.
- (Duel) Itemul blocat nu poate fi pus din nou ca miză; la egalitate, ambele mize se deblochează. Un premiu real poate fi miză doar dacă e neridicat și neblocat (decizie owner, 12 dec, 15:40).
- (Premii) Un premiu nu se acordă peste stoc, nici la cereri simultane; un cod de ridicare se validează o singură dată.
