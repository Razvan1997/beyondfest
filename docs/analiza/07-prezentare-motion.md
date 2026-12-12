# 07 — Prezentarea finală: filme de motion design, după `world-launch` din RGScreens

**Decizie owner, 7 dec 2026:** prezentarea de la final se face cu **filme de motion design**, ca pe branch-ul `world-launch` din RGScreens (`marketing/motion/` + `/create-motion-video`). **Fără Remotion, fără slide-uri clasice.** Documentul ăsta e **planificare**: idei, scenarii, reguli. Filmul, capturile, muzica și randarea se fac doar în fereastra de construcție (Art. 5.2), prin `/motion`.

## 1. Ce e în RGScreens `world-launch` (citit, nu copiat)

| Piesă | Ce face |
|---|---|
| `marketing/motion/engine/` (~1.250 de linii, TypeScript) | Compozitor **WebGL2** propriu: straturi în 3D, cameră, **motion blur real** (8–16 subcadre pe cadru, obturator 180°), lumină liniară, glow, aberație, grăunte, glitch. API: `start({ width, height, fps, frames, fonts, samples, draw })` cu `quad`, `image`, `text`, `group`, `camera`, `post` |
| `marketing/motion/tools/render.mjs` + `websocket.mjs` | Împachetează filmul (esbuild), îl rulează în Chrome headless **pe placa video**, convertește cadrele în YUV BT.709 pe GPU și le trimite printr-un WebSocket direct în **ffmpeg**, pe bucăți reluabile. Scoate și still-uri și foi de contact |
| `films/<data>-<nume>/` | Un folder per film: `film.ts`, `beat.ts` (ceasul pe bătăile muzicii), `acts/` (actele), `sound.ts`, `producers/` (capturi, muzică, mix, livrare), `README.md` (povestea, ce e real, capcanele) |
| `.claude/commands/create-motion-video.md` | Rețeta: plan → inventar → **3–4 scenarii, owner-ul alege** → capturi reale → acte pe bătăi → verificare pe cadre → sunet → livrare |

Filmele de acolo: „Cursorul care n-a mai putut să se oprească” (84 s, crazy și amuzant), „Just one clip” (71 s, produsul pe muzica lui), „The badger wants in” și „One tab” (reel-uri premium de 24–25 s, cu muzica **compusă în cod**).

### Regulile pe care le luăm (sunt reguli de lucru, nu cod)

1. **Owner-ul alege scenariul** dintre 3–4 variante. Nicio linie de film înainte.
2. **Adevărul:** interfața = **capturi reale** din BeyondFest (admin + telefon). Desenat e doar cadrul: personajul, camera, etichetele, cuvintele mari, logo-ul. Nu se scrie peste interfață; o stare se face real în aplicație și se capturează. AI Game Master apare cu insigna „Demo mode”.
3. **Cifrele** = cele din captura aceluiași cadru sau din metricile reale ale sesiunii de demo. Nimic inventat.
4. **Pe ecran: engleză americană**, scurtă, adaptată. Discuția și scenariile: română.
5. **Totul pe bătăi** (`beat.ts`, o singură sursă). Tăieturi pe prima bătaie a măsurii. Niciodată mai mult de ~2 s fără un eveniment vizual nou.
6. **Cârlig în primele 2 secunde**, un personaj sau o idee care ține filmul, liniște scurtă înainte de drop, final = poantă + semnătură (logo + „Don't just attend the festival. Play it.”).
7. **Capcanele deja plătite** (în `.claude/knowledge/motion.md`): fără pulsuri cu salt (dublă expunere), aberație doar la impact, fără flash colorat pe scene închise (lumina e liniară), umbra unei forme transparente = silueta ei, textul pe plăci socotit de la înălțimea majusculelor, backslash-uri pierdute la scriere.
8. **Verificare pe cadre**: still-uri și foi de contact, act cu act, privite de Claude și de owner. Proba prin eliminare când cauza nu e evidentă.
9. **Starea filmului stă pe disc**: README-ul filmului se scrie de la început și se ține la zi.
10. **Material terț în afara git-ului**, cu sursa scrisă în README. Muzica: compusă în cod (ca în „One tab”) sau de pe Pixabay Music (licență Pixabay, fără atribuire), descărcată pe 12 dec.

## 2. Motorul: două drumuri (Art. 5.2)

Motorul din RGScreens e **cod scris de echipă înainte de eveniment**. Nu e parte din produs, ci o unealtă de făcut video (ca un program de montaj), dar regulamentul interzice folosirea codului pre-eveniment „chiar dacă e open-source”. De aceea **întrebăm organizatorul** (întrebarea 9 din doc 05) și pregătim ambele drumuri:

| | **Drumul A — motorul RGScreens ca unealtă externă** | **Drumul B — motor nou, scris pe 12 dec** |
|---|---|---|
| Când | doar cu **acordul scris** al organizatorului | implicit, dacă nu avem acord până pe 12 dec, 10:00 |
| Unde | un worktree RGScreens pe branch-ul `world-launch` (ex. `../RGScreens-beyondfest`, branch `beyondfest-pitch`). Motorul **nu se copiază** în repo-ul BeyondFest | `pitch/` în repo-ul BeyondFest |
| Ce se scrie pe 12 dec | doar filmul BeyondFest: `films/2026-12-12-beyondfest/` (`beat.ts`, `acts/`, `sound.ts`, `README.md`) + capturile în `public/2026-12-12-beyondfest/` | motorul **mic** (Canvas 2D sau WebGL2: straturi, cameră 2.5D, easing, motion blur prin subcadre, text) + randorul (puppeteer-core → Chrome → PNG cadru cu cadru → ffmpeg) + filmul. Doar ce cere scenariul ales |
| Cost în timp | ~4 h de lucru în fundal, ca în RGScreens | ~1–1,5 h în plus pentru motor și randor, apoi la fel |
| Ce intră în BeyondFest | MP4-urile, README-ul filmului și **o copie a surselor filmului** (`pitch/film-source/`), plus declarația în `AI-DISCLOSURE.md` / `SUBMISSION.md` | totul, scris în timpul evenimentului |
| Pregătire pe PC (înainte) | RGScreens clonat, `world-launch` scos, `pnpm install` în `server/` (pentru `tsx`/esbuild și `puppeteer-core`), ffmpeg (Gyan.FFmpeg prin winget) | ffmpeg; restul se instalează pe 12 dec în `pitch/` |

**Drumul B nu reproduce motorul RGScreens linie cu linie.** Se scrie de la zero, cât cere scenariul. Din RGScreens se iau doar ideile (API-ul pe `draw(r, t)`, subcadrele pentru motion blur, randarea cadru cu cadru, nu filmarea ecranului).

## 3. Ce livrăm

| # | Film | Format | Rol | Obligatoriu? |
|---|---|---|---|---|
| 1 | **Filmul de deschidere** | 16:9, 1920×1080, 60 fps, **35–45 s** | Primele ~40 s ale pitch-ului: oportunitatea, ideea și bucla produsului (intenție → quest → AR → recompensă → metrici), cu capturi reale. Merge și fără sunet | **Da** |
| 2 | **Filmul de final** | 16:9, **20–25 s** | Rezultatele sesiunii de demo (cifre reale, etichetate „demo session”), valoarea pentru fani, artiști, branduri și organizatori, apoi logo + „Play it.” | **Da** |
| 3 | **Înregistrarea demo de rezervă** | 16:9, 60–90 s | Fluxul real filmat pe 12 dec (admin + telefon). Minimum: înregistrarea scrcpy brută. Dacă e timp: compusă în motor, cu admin în stânga și telefonul în ramă | **Da** (minimum brut) |

Între filmul 1 și filmul 2 e **demo-ul live** (admin + scrcpy). Fără slide-uri clasice. Pentru Q&A rămâne pe ecran ultimul cadru al filmului 2 (logo).

**Cum se rulează pe scenă:** cele două MP4 se deschid pe laptop într-un player fără interfață vizibilă (VLC pe ecran complet sau o pagină HTML simplă cu două `<video>` și tastele `→`/`PageDown`). Rezervă: aceleași fișiere pe stick.

## 4. Scenariile propuse (3, owner-ul alege; se pot alege și pe 12 dec)

Toate respectă regula 2: interfața e din capturi reale. Ce diferă e povestea.

### A · „Cufărul pe care nu-l găsea nimeni” (crazy + amuzant) — **(Recommended)**
- **Gluma care îl ține:** un cufăr AR (personaj original: capac care clipește, un lacăt pe post de gură) stă singur la Discovery Stage. Toată lumea e la Main Stage. Încearcă tot mai disperat să fie găsit (sare, face semne, își aprinde singur lumina).
- **Cum crește:** organizatorul scrie intenția în panoul Game Master (captură reală, insigna „Demo mode”) → draftul validat aterizează pe bătaie → aprobare → pe harta din admin apare drumul spre Discovery Stage → **drop**: mulțimea de avataruri curge pe hartă spre el, camera plonjează în telefon, cufărul e deschis în AR (captură scrcpy reală) → ploaie de diamante → contorii din metrici urcă.
- **Poanta:** cufărul gol, fericit, epuizat. Apoi logo-ul BeyondFest și „Don't just attend the festival. **Play it.**”, iar cufărul face cu ochiul.
- **De ce:** originalitate (20%) și „ține minte” produsul; gluma vine **din funcție** (exact problema pe care o rezolvă quest-ul: oameni trimiși spre scena secundară).

### B · „De la intenție la joc în 40 de secunde” (speedrun premium)
- Cronometru mare în colț, split-uri pe fiecare pas: intenție → draft validat (00:06) → aprobat (00:09) → NPC în AR (00:15) → quest acceptat → colectat → recompensă → metrici (00:38). Ferestre reale care plutesc într-o cameră întunecată și vin pe rând în față (stilul „One tab”).
- **De ce:** funcționalitate (25%) și claritate; cel mai sigur ca execuție.

### C · „Festivalul explodat” (premium 3D)
- Harta festivalului se înclină în 3D; zonele (Main Stage, Discovery Stage, Chill Zone, Sponsor Corner) se ridică precum niște plăci; traseele quest-urilor se desenează pe bătaie; deasupra fiecărei zone se aprinde captura reală a ce se întâmplă acolo (NPC, cufăr, duel). Final: zoom-out, toate zonele pulsează pe drop, logo.
- **De ce:** impact vizual mare; cere mai multă muncă de cameră.

Filmul 2 (final) e scurt și la fel în toate: cifrele reale ale sesiunii se numără crescător (JetBrains Mono, auriu pentru avere), patru coloane de valoare, logo.

## 5. Capturile (sesiunea de filmare, ~25 de minute după M3)

| Ce | Cu ce | Unde ajunge |
|---|---|---|
| Telefonul (AR, NPC, cufăr, inventar) | `scrcpy --record=<fișier>.mp4`, telefonul pe USB, „Nu deranja” pornit | `public/<film>/phone/` |
| Adminul (stări statice, rezoluție mare) | Playwright MCP la 1920×1080 cu `deviceScaleFactor` 2 (capturi 3840×2160, ca în RGScreens) | `public/<film>/ui/` |
| Adminul (gesturi: drag pe hartă, click pe Approve) | înregistrare de ecran (Snipping Tool → Record) sau capturi pas cu pas cu Playwright | `public/<film>/ui/` |
| Dreptunghiurile ferestrelor (pentru „pop” din click) | citite din pagină cu Playwright (`getBoundingClientRect`) | `public/<film>/rects.json` |

Reguli: doar date fictive, fără token-uri, parole sau notificări în cadru. Stările se fac **real** în aplicație. MP4-urile mari nu intră în git.

## 6. Unde intră în cele 12 ore

| Ora | Cine | Ce |
|---|---|---|
| 10:00 | owner | Confirmi drumul A sau B (după răspunsul organizatorului) și scenariul (A, B sau C). Se scriu în STARE.md |
| ~13:00 (după M1) | Claude în fundal (`bf-motion-designer`) | Drumul B: motorul mic + randorul + o probă de 3 s randată. Drumul A: worktree-ul și folderul filmului |
| ~14:30 (după M2) | Claude în fundal | Muzica (compusă în cod sau Pixabay), `beat.ts`, actele care nu depind de capturi (cârligul, finalul cu logo), still-uri pentru owner |
| ~17:15 (după M3) | A + B, 25 min | `/motion capturi`: o rulare completă filmată |
| 17:45–19:45 | Claude în fundal; owner-ul verifică foile de contact | actele cu capturi, filmul 2 cu cifrele, înregistrarea de rezervă |
| 20:00 (Freeze) | Claude | `/motion render`: cele două filme + rezerva, verificate (ffprobe, foaie de cadre), copiate pe laptop și pe stick |
| 20:00–21:30 | A + B | Repetiții cronometrate: film 1 → demo live → film 2 (`/pitch repetitie`) |

**Tăieri** (dacă la 18:00 suntem în urmă): sunetul (efectele) → motion blur cu multe subcadre → actele 3D. **Nu se taie:** filmul 1 (măcar 30 s), filmul 2 (măcar cifrele + logo-ul), înregistrarea brută de rezervă.

## 7. Riscuri

| Risc | Răspuns |
|---|---|
| Fără acord pentru motorul RGScreens | Drumul B, pregătit de la început; scenariul B e cel mai ieftin pe motor mic |
| Randarea pe GPU e lentă pe PC | Probă de 3 s la ~13:00, care măsoară ms/cadru; dacă e prea lent: 30 fps și mai puține subcadre |
| Laptopul de 8 GB | Nu randează. Doar redă MP4-urile |
| Sunet în sală incert | Filmele merg și mute: mesajul e în text și imagine |
| Prezentarea pare „mai mult” decât produsul | Doar capturi reale; insigna de mod demo vizibilă; cifre doar din sesiunea reală |
| Agentul de motion ia timp din produs | Rulează în fundal, doar în `pitch/` (sau în worktree-ul RGScreens). Produsul are prioritate; oamenii intervin doar la capturi și la still-uri |

## 8. Regulament și declarare

- Art. 5.2: scenariile și regulile de mai sus sunt idei și schițe (permise). Codul filmului (și motorul, pe drumul B), capturile, muzica și randările se fac pe 12 dec.
- Drumul A se folosește **doar** cu acord scris; la predare se declară explicit că motorul de randare e o unealtă proprie preexistentă, folosită doar pentru video, și se atașează sursele filmului.
- `docs/build/AI-DISCLOSURE.md`: Claude Code a scris codul filmului (și al motorului, pe drumul B). `docs/build/LICENSES.md`: muzica, efectele sonore, ffmpeg, puppeteer-core.
