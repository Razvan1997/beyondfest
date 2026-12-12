# «Put the crowd where you want it» — filmul BeyondFest pentru organizatori

Filmul de pitch adresat **organizatorilor de festival**: 1920×1080, 60 fps, **28,0 s** (56 de bătăi la 120 BPM), MP4 H.264
`yuv420p` BT.709, muzică compusă în cod. Cerut de owner pe 12 dec, la 16:20. Înlocuiește perspectiva festivalierului din
filmul de 26 s (`../2026-12-12-beyondfest/`), care rămâne livrat separat, cu numele lui.

Se livrează ca `BeyondFest/pitch/out/beyondfest-organizers-28s-1080p60.mp4`, împreună cu foaia și still-urile cu același prefix.

## Decizii

- **Scenariul C, „Festivalul explodat”:** harta 3D a festivalului, noaptea. Ton serios și premium. Fără personaj: cufărul apare doar ca obiect real (`Chest.tsx`, varianta `rare`, cu `LightBeam.tsx`).
- **Două argumente**, formulate pe limba organizatorului (precizarea owner-ului de la 16:30):
  1. **Artiștii lui:** publicul ajunge la scena mică (Discovery Stage, unde S1 promovează concertul lui Nova Echo).
  2. **Partenerii lui:** premiile lor aduc oameni la standuri.
- **Discret:** misiunile pe tema festivalului (o linie mică peste captura Game Master) și implicarea prin AR (două ecrane de telefon).
- **Nu intră:** cifre live, procente, promisiuni numerice, „fără aplicație”, „AI generates”. Pe ecran scrie „partner”, niciodată „sponsor”.
- **Semnătura aleasă:** „Put the crowd where you want it.”, sub logo-ul „BeyondFest.”. A doua variantă, „Your festival, played.”, a rămas pe dinafară: prima spune beneficiul, a doua doar jocul. Linia festivalierului („Don't just attend the festival. Play it.”) nu apare, pentru că filmul vorbește cu organizatorul.

## Povestea pe bătăi (`beat.ts`; 1 bătaie = 30 de cadre)

| Bătăi | Cadre | Ce se vede | Pe ecran |
|---|---|---|---|
| 0–5 | 0–150 | Harta noaptea se înclină din 30° în 52°. Mulțimea e strânsă la Main Stage, cu strălucire caldă; luminile scenei bat pe măsură | „Everyone is at / the main stage.” |
| 5–9,5 | 150–285 | Camera trece la Discovery Stage, unde scena e goală și stau 2–3 oameni | „Your new artists / play to an empty field.” |
| 9,5–14 | 285–420 | Camera trece la standul din Partner Zone (gol), apoi se ridică peste toată harta | „Your partners’ stands, too.” |
| 14–18 | 420–540 | Harta se întunecă. Fereastra 1 (captură reală): cufărul partenerului ales în catalog, apoi crop pe hartă cu ciorna în Discovery Stage, inel pe „Publică”, apoi toast-ul „Publicat” | „Put a prize where / you want people to go.” · „Organizer console · real screens” |
| 18–23,5 | 540–705 | Fereastra 2 (captură reală): Game Master, inel pe insigna „Mod demo — scenarii pregătite”, S1 validat, inel și apăsare pe „Aprobă și publică”, apoi banda „Aprobat și publicat” | „Missions on your / festival’s theme.” (mic) |
| 23,5–26 | 705–780 | Respirația: camera coboară peste Discovery Stage, încă goală. **b25 e o bătaie de liniște** | — |
| **26** | **780** | **DROP:** cufărul plasat se aprinde în Discovery Stage, cu raza de lumină; după o jumătate de bătaie se aprinde și cel din Partner Zone. Zonele alese se conturează lime. Aberația apare doar aici | — |
| 26–33,5 | 780–1005 | Traseul se desenează pe bătaie, iar mulțimea curge pe Aleea centrală spre Discovery Stage. Telefonul (ecrane reale): misiunea DJ Vortex „Descoperă Nova Echo”, apoi „Misiune îndeplinită” | „Bring the crowd / to your new artists.” |
| 33,5–41,5 | 1005–1245 | Camera trece în Partner Zone; al doilea traseu; standul se umple și strălucește auriu. Telefonul: premiul cu QR („Voucher de cafea · PREMIU”) | „Your partners’ prizes / bring people to their stands.” |
| 41,5–56 | 1245–1680 | Zoom-out pe toată harta, zonele aprinse pulsează lent (b48,5 și b52,5) | „BeyondFest.” (b44,5) · „Put the crowd where you want it.” (b46) |

Pauza cea mai lungă fără un eveniment vizual nou e de 1,75 s (b52,5–56, cardul final).

## Ce e real și ce e desenat

**Real** (din aplicație, pe instanța mea de capturi, nu pe 5080, 5173 sau 5174):
- **Zonele:** poligoanele vin din `GET /api/admin/world` (seed-ul `tools/demo/seed_world.py`), în `zones.ts` (generat) și `public/…/world.json`. Pe ecran, etichetele sunt traduse în engleză („Zona Partenerilor” → „Partner Zone”, „Punct de premii” → „Prize Point”, „Aleea centrală” → „Central Alley”).
- **Poziția cufărului plasat** e cea din captură (44.47642, 26.06420), iar a cufărului partenerului e din seed.
- **Sprite-urile 3D** sunt modelele aplicației, randate transparent din unghiul camerei filmului: `Landmark.tsx` (`stage`, `sponsor_stand`, `prize_stand`), `Chest.tsx` (`rare`, capacul la 100°) și `LightBeam.tsx` (lime, `normal`). Raza are 7 m și iese din cadrul sprite-ului, așa că filmul folosește `map/beam-fade.png`: același PNG, cu alfa stins progresiv în partea de sus (ffmpeg `geq`), ca să nu rămână o margine tăiată. Unealta: `BeyondFest/pitch/tools/chest-sprites/entry-map.tsx` + `capture-map.mjs`, servite de `serve.mjs` cu `CHEST_ENTRY=entry-map.tsx`.
- **Consola organizatorului:** `public/…/console/*.png`, capturi la 1920×1080 dsf 2 făcute cu `BeyondFest/pitch/tools/admin-capture/organizers.mjs`: plasare → ciornă → „Publică” → Game Master S1 → draft validat → „Aprobă și publică”. Cutiile din `rects.json` poziționează inelele.
- **Telefonul:** `p2-mission`, `p6-done` și `p11-qr`, ecrane `/play` reale, capturate pentru filmul vechi (vezi README-ul lui). Poartă insigna aplicației „Cameră · fără tracking spațial”.

**Desenat** (cadrul):
- mulțimea (oameni stilizați), traseele, strălucirile, mișcările de cameră, ramele ferestrelor și ale telefonului;
- inelele lime de pe butoane;
- cuvintele, logo-ul, semnătura;
- eticheta permanentă „Illustration · real app screens, zones & 3D models”.

Nu e scris nimic peste interfață. Filmul nu arată nicio cifră: fereastra „Misiuni publicate · cifre reale” n-a fost folosită, pentru că arăta zerouri, iar owner-ul nu vrea cifre în film.

## Cum se face

```bash
# media: public/2026-12-12-beyondfest-organizers/ (în afara git-ului)
#   console/  node BeyondFest/pitch/tools/admin-capture/organizers.mjs http://127.0.0.1:5191 <out> 1300,585
#   map/      CHEST_PORT=5185 CHEST_ENTRY=entry-map.tsx node BeyondFest/pitch/tools/chest-sprites/serve.mjs
#             CHEST_PORT=5185 node BeyondFest/pitch/tools/chest-sprites/capture-map.mjs <out>
#   phone/    copiate din public/2026-12-12-beyondfest/phone/
bash marketing/motion/films/2026-12-12-beyondfest-organizers/producers/deliver.sh       # partitura → master → imagine → mux → BeyondFest/pitch/out
bash marketing/motion/films/2026-12-12-beyondfest-organizers/producers/verify.sh <mp4> <dir>   # ffprobe, ebur128, foaie, still-uri, salturi
```

Instanța de capturi:
- e build-ul publicat, copiat în scratchpad și pornit pe 5191 cu `run-instance.ps1`, cu propria bază SQLite;
- secretele vin din user-secrets și ajung doar în env;
- parola se tastează din script și nu e afișată niciodată;
- ecranul de login nu e capturat.

## Capcane

- **Harta 3D fără depth buffer:**
  - planul solului e desenat de motor (`r.group` cu `rotX`);
  - tot ce stă în picioare (oameni, sprite-uri, etichete) e desenat în spațiul ecranului, în punctul dat de `project()`;
  - `project()` reproduce exact `makeView` din motor (`DIST0 = 540 / tan 15°`), apoi totul se sortează de departe spre aproape;
  - dacă schimbi `fov`-ul camerei, schimbă și `DIST0`.
- **Raza de lumină la scara reală acoperă harta:** e redusă la 0,72 și la opacitate 0,6, iar la final scade la 25%, ca să nu taie logo-ul.
- **Cuvintele stau în stânga sus, ferestrele în dreapta, telefonul la x 1530:** linia lungă „bring people to their stands.” are 70 px ca să nu intre sub telefon.
- **Bucățile randorului se refolosesc după numărul de cadre:** după orice schimbare de cod, mută bucățile atinse din `out/<id>/chunks`.
- **Partitura** se reface doar dacă lipsește `out/<id>/score.wav`.
- **Fără flash alb pe tot cadrul la drop:** un `add` alb de 0,1 peste tot cadrul (cu bloom) a făcut cadrele 781–782 gri, ca o ceață. Lumina drop-ului vine acum din premii (raza + strălucirea), din împingerea camerei și din aberație.
- **Telefonul se stinge în timp ce iese pe jos:** la opacitate plină și 12 subcadre, ieșirea rapidă lasă copii în trepte (cadrele 1020 și 1260 din prima randare).
- **Fereastra împinsă în spate rămâne opacă și se întunecă (`brightness`):** semitransparentă, lăsa mulțimea și etichetele hărții să se vadă prin captură. La schimbarea capturilor, cele noi se suprapun peste cea veche, fără să o stingă pe aceasta, ca să nu scadă opacitatea totală la mijlocul tranziției.
