# «Beneficii»: organizatorul își joacă festivalul

Al treilea film de pitch, cerut de owner pe 13 dec, la 08:58: o prezentare „și mai excentrică” a beneficiilor pentru
organizator.
- **Format:** 1920×1080, 60 fps, **28,125 s** (60 de bătăi la 128 BPM), MP4 H.264 `yuv420p` BT.709.
- **Producție:** filmul e făcut **nativ**, în motorul nostru cadru cu cadru (WebGL2 → ffmpeg). Muzica e compusă în cod. Fără Remotion.
- **Livrare:** `BeyondFest/pitch/out/beyondfest-beneficii-28s-1080p60.mp4`, plus foaia și still-urile cu același prefix.
- **Sursa conținutului:** slide-ul 10 din `submit/BeyondFest jurizare slides.pdf`, coloana „PENTRU Organizator”, cu 6 puncte. „Contracte de sponsorizare mai valoroase” devine „Parteneriate mai valoroase”, pentru că textul vizibil nu conține niciodată „sponsor”.

## Concept

Festivalul e jocul de strategie al organizatorului:
- Fiecare mutare deblochează un beneficiu, ca un achievement: toast-ul „BENEFICIU DEBLOCAT · n/6”, cu insignă aurie și iconița modelului 3D real, plus chime-ul de monedă.
- HUD-ul arată „ORGANIZATOR · n/6”. Contorul numără **beneficii, nu date**: nu există nicio cifră de trafic, vânzări sau oameni.
- Excentricul vine din:
  - titluri trântite (scale cu overshoot, ușor rotite, apoi drepte);
  - două whip-pan-uri și un whip-zoom pe harta 3D, cu motion blur;
  - ștampile („AGLOMERAT”, „GOL”);
  - personaje care sar ca stickere;
  - **ștergeri cu blocuri lime / violet / auriu**, care ascund fiecare tăietură. Nu există flash alb pe tot cadrul.
- **Limba:** cuvintele sunt în română, ca deck-ul. Semnătura e în engleză: „Don't just attend the festival.” / „Play it.” (lime).

## Pe bătăi (`beat.ts`; 1 bătaie = 28,125 cadre)

| Bătăi | Ce se vede |
|---|---|
| 0–8 | „Festivalul tău.” Main Stage dă pe dinafară (ștampila „AGLOMERAT”). Whip spre Discovery Stage („GOL”), apoi whip spre Zona Partenerilor („GOL”) |
| 8–12 | Ștergere. „Hai să-l jucăm.” Apare HUD-ul „ORGANIZATOR · 0/6”; insert real din consolă (ciorna cufărului în Discovery Stage, inel pe „Publică”, „Publicat”) |
| 12–18 | **1/6** „Scena mică se umple.”: cufărul cade în Discovery Stage, se aprinde raza, mulțimea curge pe traseu. *Promovarea artiștilor mai puțin cunoscuți* |
| 18–24 | **2/6** „Publicul, unde vrei tu.”: whip-zoom pe tot festivalul; publicul pleacă spre Chill Zone și Punctul de premii. *Distribuirea strategică a publicului pe zone* |
| 24–30 | **3/6** „Toată lumea intră în joc.”: DJ Vortex, Mira și Leo sar ca stickere „MISIUNE” în zonele lor. *Implicare mai mare a publicului* |
| 30–36 | **4/6** „Partenerii câștigă vizitatori.”: Zona Partenerilor se umple; telefonul arată premiul cu QR (ecran `/play` real). *Parteneriate mai valoroase* |
| 36–42 | **5/6** „Cozi mai scurte.”: o coadă lungă la un stand („AGLOMERAT”) se împarte pe trei standuri. *Cozi mai mici la activările brandurilor* |
| 42–48 | **6/6** „Se consumă mai mult.”: vouchere, băuturi și jetoane zboară spre bar (Leo). *Consum și vânzări mai mari* |
| 48–60 | Ștergere. „6/6 · Toată lumea câștigă.”, apoi etichetele Organizator · Parteneri · Festivalieri, ploaia de premii (iconițele reale), „BeyondFest.”, „Don't just attend the festival.” și „Play it.” |

## Ce e real și ce e desenat

**Real:**
- poligoanele zonelor (`zones.ts`, din `/api/admin/world`, același set ca în filmul organizatorilor), cu numele din aplicație;
- sprite-urile 3D din aplicație (`Landmark`, `Chest`, `LightBeam`), randate de `pitch/tools/chest-sprites`;
- iconițele modelelor 3D reale (`client/public/models/markers/*.png`, afișate la cel mult 230 px);
- inserturile: captura consolei (`place-2-draft`, `place-3-published`) și ecranul `/play` cu QR (`p11-qr`).

**Desenat:** mulțimea, traseele, coada, zborul obiectelor, HUD-ul, toast-urile, ștampilele, ștergerile, titlurile și eticheta permanentă „Ilustrație · ecrane, zone și modele 3D reale din aplicație”.

## Fonturi (diacritice)

Subseturile „latin” ale casei (`Inter-latin.woff2`, `JetBrainsMono-600-latin.woff2`) nu au ă, ș, ț (U+0103, U+0219, U+021B).
- Filmul își înregistrează propriile familii, `InterRO` și `MonoRO` (`lib.ts → loadRomanianFonts`), din fețele variabile @fontsource-variable latin + latin-ext, cu `unicode-range`. Fișierele sunt în `public/…/fonts/`.
- `start()` pornește abia după ce cele patru fețe s-au încărcat.

## Randare

```bash
bash marketing/motion/films/2026-12-13-beyondfest-beneficii/producers/deliver.sh      # partitura → master → imagine → mux → pitch/out
bash marketing/motion/films/2026-12-13-beyondfest-beneficii/producers/verify.sh <mp4> <dir>
```

## Capcane

Am încercat două randări în paralel (`render.mjs --from/--to` în două procese), dar nu merg: al doilea Chrome headless nu pornește lângă primul (`Failed to launch the browser process`). Bucățile se randează una după alta, iar `deliver.sh` le refolosește pe cele deja făcute.

`-shortest` din mux a tăiat ultimele 3 cadre ale cardului final (1685 de cadre în loc de 1688): durata imaginii, 28,133 s (1688 de cadre), nu se potrivește cu cea a sunetului, 28,125 s, pentru că 60 de bătăi la 128 BPM nu cad pe un număr întreg de cadre. Data viitoare alege numărul de bătăi astfel încât `FRAMES` să fie întreg.
