# 2026-12-12 — BeyondFest · «The forgotten chest» (pitch intro, 16:9, 1920×1080, 60 fps, 26,0 s)

Filmul de deschidere al pitch-ului BeyondFest (HACKSTAGE 2026), făcut pe motorul `marketing/motion` ca unealtă externă
(drumul A din `BeyondFest/docs/analiza/07-prezentare-motion.md`, cu acordul organizatorului la întrebarea 9). Sursele
filmului se copiază în `BeyondFest/pitch/film-source/`; motorul nu se copiază.

## Deciziile owner-ului (12 dec 2026)

- **15:12**: un singur film „wow”, de maximum 30 s, scenariul A „Cufărul uitat”, muzică compusă în cod.
- **~15:30**: filmul explică ideea **din perspectiva festivalierului**. Fără consola organizatorului, fără Game Master,
  draft, validator, Approve sau metrici de admin. (Capturile de admin făcute înainte nu se folosesc; au ieșit din `public/`.)
- **15:40**: **nu există filmare de pe telefon** (fără scrcpy). Momentele de pe telefon și din AR sunt **reconstruite în
  animație**, „cum s-ar întâmpla în realitate”, din piese adevărate (mai jos), cu o etichetă de onestitate pe ecran.
- **15:45**: owner-ul vede filmul doar gata. Lucrul merge cap-coadă până la randarea finală, verificată pe fișierul livrat.

## Mesajul (cuvintele mari, engleză americană)

festivalul devine un joc → descoperi scene pe care altfel le ratai → câștigi jetoane și premii reale de la parteneri →
joci cu ceilalți → logo + „Don't just attend the festival. **Play it.**” și cufărul face cu ochiul.

## Ceasul

120 BPM: o bătaie = exact 30 de cadre la 60 fps (0,5 s). 52 de bătăi = 26,00 s = 1.560 de cadre. Barele încep pe
bătăile 0, 4, 8…; fiecare tăietură cade pe prima bătaie a unei bare. `beat.ts` e singura sursă a timpului; muzica
(`producers/music/score.ts`) e compusă pe aceeași grilă.

## Povestea pe bătăi

| act | bătăi | ce se vede | cuvântul mare |
|---|---|---|---|
| 1 cârligul | 0–4 | noapte, Discovery Stage mică și goală; cufărul (personaj) singur. Capacul se ridică precum pleoapele: ochii lui, în fantă. Clipește (b1,6), se uită la mulțimea de la Main Stage (b2,1) și oftează (b3) | — |
| 2 regula lui trei | 4–16 | 1. sare, tot mai sus (b4, 4,75, 5,5) · 2. bate din capac și strigă „OVER HERE!” (b8,25–10,5) · 3. își aprinde singur lumina (b12,4); nimeni nu vine, lumina pâlpâie (b14,4) și se stinge (b14,9), cufărul se lasă | — |
| 3 jocul | 16–20 | telefonul unui festivalier urcă în cadru, ținut de o mână; pe ecran, captura reală: DJ Vortex 3D în cameră, cu replica „Nova Echo urcă pe Discovery Stage…” | „The festival is now a game.” |
| 4 misiunea | 20–24 | „Acceptă misiunea” (+25 de jetoane, b20) → „Ia jetoanele” (b22); la b23,25 camera plonjează în ecran | „Quests lead you to stages you’d miss.” |
| 5 mulțimea | 24–27 | din ecran, înapoi în lume: festivalierii (figurina reală de pe hartă) pleacă de la Main Stage și vin la cufăr; el nu-i vine să creadă | „…and everyone follows.” |
| respirația | 27–28 | o bătaie de liniște (doar o undă inversă în muzică), anticiparea | — |
| 6 DROP | 28–30 | capacul sare deschis, scena se aprinde, explozie și ploaie de jetoane (iconița reală) | „Win tokens.” |
| 7 recompensele | 30–36 | telefonul revine: „Misiune îndeplinită +25” (29 de jetoane, b30) → cufărul deschis în cameră, +5 (34, b32) → premiul cu cod QR (b34) | „Trade them for real partner prizes.” |
| 8 împreună | 36–40 | clasamentul real cu 4 festivalieri (b36) → „Provoacă la duel”, Tu vs Vlad (b38) | „Play with everyone.” |
| 9 poanta | 40–52 | cufărul gol, fericit, epuizat (limba scoasă, o picătură de sudoare), jetoane pe jos. Logo-ul (b41,5), „Don’t just attend the festival.” (b43), „Play it.” (b44,5), clipitul (b47), ține până la 26 s | — |

## Ce e adevărat și ce e desenat

**Adevărat (capturi și modele din aplicație):**
- Cufărul: modelul AR real `client/src/play/models/Chest.tsx` (varianta starter, luminile aplicației), randat transparent
  la 17 unghiuri ale capacului (0–110°) de `BeyondFest/pitch/tools/chest-sprites/` → `public/…/chest/lid-XXX.png`.
- Iconițele: jetonul (`client/public/models/markers/token.png`) și figurina festivalierului de pe hartă (`me.png`).
- Ecranele de telefon: capturi reale `/play` la 390×844, `deviceScaleFactor` 3, de pe o instanță separată (build-ul
  `main` publicat, port 5191, bază SQLite proprie în scratchpad, lumea demo din `tools/demo/seed_world.py`, scenariul S1
  aprobat pe instanța aceea) → `public/…/phone/`. Textul lor e cel real, în română. Jetoanele și clasamentul din film sunt
  cele din capturi. Unealta: `BeyondFest/pitch/tools/play-capture/capture.mjs`. Fluxul capturat, în ordine: Ana intră
  cu `BF-DEMO`, DJ Vortex îi oferă S1, acceptă, ia cele două teancuri (+2, apoi +25 → 29), deschide cufărul de început
  (+5 → 34), cere codul pentru un voucher de cafea, vede clasamentul și îl provoacă pe Vlad (miza 4 contra 10, neexpediat).
  Vlad (25), Ioana (10) și Radu (5) sunt trei festivalieri de test care au deschis câte un cufăr pe aceeași instanță,
  ca să existe un clasament adevărat. Poziția vine din geolocația emulată a browserului lângă fiecare obiect, iar
  `?fara-ar` (comutatorul de siguranță al aplicației) lasă raza GPS să decidă, ca pe un telefon fără AR.

**De ce ecranele de telefon sunt în starea „cameră”, nu din sesiunea AR (12 dec, 16:00–16:10):** am încercat
emulatorul XR de dezvoltare al aplicației (`?xr-emulate`, servit de un Vite propriu, `BeyondFest/pitch/tools/play-dev/`,
spre instanța de capturi). În sesiunea emulată, captura arată camera sintetică a emulatorului (o cameră gri) pe tot
ecranul, fără HUD-ul din dom-overlay. Cu fundalul ascuns, pagina arată două HUD-uri suprapuse (camera sub sesiune) și
insigna „AR emulat · doar în dezvoltare”. Un browser de birou nu izolează dom-overlay-ul ca telefonul, iar ca să iasă
curat ar fi trebuit tăiat din interfață. Au rămas capturile oneste din vederea de cameră, cu notițele lor reale
(„Cameră · fără tracking spațial”, „Fără AR pe acest telefon…”).

**Desenat (cadrul):** telefonul și mâna care îl ține (siluetă grafit), fața cufărului (ochii din fantă, gura pe lacăt, clipitul), sărituri, scena de noapte (Discovery
Stage, luminile, mulțimea de la Main Stage), camera, avatarurile care curg pe hartă, ploaia de
jetoane, cuvintele mari, logo-ul (wordmark-ul „BeyondFest.” din Inter, ca în bara aplicației; nu există altă siglă).

**Ilustrat în locul unei filmări:** vederea camerei din telefon. În capturi, camera telefonului e un fișier de cameră
falsă (`--use-file-for-fake-video-capture`, o noapte cu lumini difuze, generată cu ffmpeg), pentru că pe PC Chrome
prindea o cameră virtuală reală. Pe scenele compuse stă eticheta **„Illustration · real app screens & 3D models”**.

## Sunetul

Muzica e compusă în cod pe grila filmului (`producers/music/score.ts`, sintetizatorul `synth.mjs` al filmului
`2026-10-18-one-tab`, importat, nu copiat), fără material terț. `producers/deliver.sh` face muzica, randarea pe bucăți,
montajul și livrarea.

## Cum se reface

```bash
bash marketing/motion/films/2026-12-12-beyondfest/producers/deliver.sh            # final: 60 fps, motion blur complet
PREVIEW=1 bash marketing/motion/films/2026-12-12-beyondfest/producers/deliver.sh  # previzualizare: 30 fps, 1 subcadru
bash marketing/motion/films/2026-12-12-beyondfest/producers/sheet.sh <out.jpg> 4 out/…/stills/f*.jpg  # foaie numerotată
```

## Randarea și verificarea (12 dec, PC)

- Final: 1.560 de cadre, 1080p60, 8 subcadre (12 pe mișcările rapide: încercările, plonjonul, drop-ul), 1 pe cele
  două tăieturi (cadrele 720 și 1200), în **4,8 min** (147–238 ms/cadru). Previzualizarea, la 30 fps cu un subcadru,
  a durat 3,3 min (190–276 ms/cadru): costul e drumul cadrului (citirea YUV + codarea), nu subcadrele.
- Pe fișierul livrat (`producers/verify.sh`): ffprobe (h264, `yuv420p`, `bt709` pe primare, transfer și matrice, 60 fps,
  1.560 de cadre, 26,000 s), ebur128 (−14,1 LUFS, vârf real −1,6 dBTP, LRA 8), foaia de contact cu un cadru pe bătaie,
  still-urile și cele mai mari diferențe între cadre consecutive (doar pe tăieturi și în ploaia de jetoane).

## Capcanele plătite aici

- Instanța de capturi trebuie să ruleze dintr-o **copie** a build-ului: folderele `BeyondFest-demo/app-*` se șterg la
  fiecare deploy al coordonatorului, iar serverul rămâne „sănătos” pe `/health`, dar `/play` dă 404 (fără `wwwroot`).
- Chrome headless pe PC prinde camera virtuală reală (Iriun) dacă nu i se dă un fișier de cameră falsă.
- Aberația motorului e o fracție din cadru (0,006 la impact), nu pixeli: 2,2 a vopsit tot cadrul în roșu și verde.
- Cuvintele mari se desenează în spațiul ecranului (`screen: true`): în lume, zoomul și tremurul de la drop le
  dublează prin motion blur. Cuvântul de pe drop intră la o jumătate de bătaie după impact.
- Un cuvânt care își alege poziția după ceasul filmului sare dacă iese peste o schimbare de regulă (b32: din lume în
  scena cu telefonul) și apare dublat; poziția se alege după bătaia cuvântului.
- Jetoanele care cad trec peste cuvântul de pe drop: cât stă „Win tokens.” pe ecran, se sting înaintea cutiei lui
  (`wordClear` în `scene.ts`).
- Scorul se refolosește din `out/…/score.wav`: după orice schimbare în `beat.ts` care mută un sunet, se mută sau se
  șterge fișierul.
- Git Bash transformă `goto:/play?x` în cale Windows: scripturile de captură rulează cu `MSYS_NO_PATHCONV=1`.
