# Lecții — motion design (bf-motion-designer)

Sursa lecțiilor `[pre-event]`: RGScreens, branch-ul `world-launch` (`marketing/motion/README.md`, README-urile filmelor, `.claude/commands/create-motion-video.md`). Se iau regulile, nu codul (Art. 5.2).

- [pre-event 7 dec] Fără Remotion. Filmele se fac pe un motor propriu (drumul A: motorul RGScreens ca unealtă externă, doar cu acord scris; drumul B: motor mic nou în `pitch/`). Drumul și scenariul sunt scrise în STARE.md.
- [pre-event] Cadrele se CER la momentul exact `i/fps` și se randează sincron; nu se filmează ecranul (o filmare pierde cadre și nu se poate repeta).
- [pre-event] Serverul local trebuie să onoreze `Range` (206 + `content-range` + `content-length`); altfel un `<video>` din pagină nu se poate căuta, iar refuzul e TĂCUT: clipul iese înghețat pe primul cadru.
- [pre-event] Orice puls care sare 0 → 1 pe bătaie tipărește o imagine DUBLĂ cu motion blur: atacul ține măcar 1–2 cadre, iar orice anvelopă „de la momentul X” e zero înainte de X.
- [pre-event, 12 dec] Aberația cromatică doar la impacturi: pe o interfață cu muchii fine, 5 px de separare RGB se citesc drept text dublat. În motorul RGScreens aberația e o fracție din cadru (0,005–0,02), nu pixeli.
- [pre-event] Lumina e liniară: pe o scenă închisă la culoare, un flash colorat de 4% vopsește tot cadrul. Lovitura se dă din tremur și aberație, nu din flash colorat.
- [pre-event] Bloom + un cuvânt mare lime = ceață verzuie pe tot cadrul. Cât stă cuvântul pe ecran: bloom ~0,05 cu prag ~0,97.
- [pre-event] Umbra unei forme transparente (săgeată, decupaj, personaj) e SILUETA ei (aceeași textură, tentă neagră, blur, opacitate ~0,3), nu un dreptunghi.
- [pre-event] Textul pe o placă se centrează de la înălțimea majusculelor (Inter: 0,727 em), nu de la linia de bază; se verifică pe pixeli, pe cadrul randat.
- [pre-event] Blurul de mișcare la IEȘIREA unui element arată a lag. Blur doar la venire.
- [pre-event] WebGL: o placă fără textură leagă o textură albă (altfel „feedback loop” și desenul e aruncat); y-ul lumii e în jos, ca în CSS.
- [pre-event] Backslash-urile se pot pierde la scrierea prin heredoc: regexurile se construiesc din șiruri, iar conținutul bogat se scrie cu Write/Edit, nu prin `node -e`.
- [pre-event] Bucățile randate se refolosesc după numărul de cadre: după orice schimbare de cod se șterg bucățile atinse, altfel livrezi versiunea veche.
- [pre-event] Verificarea finală se face pe MP4-ul livrat, nu pe bucăți: ffprobe (cadre, fps, `bt709`) + o foaie de cadre. Un salt de un cadru se găsește cu diferența medie între cadre consecutive.
- [pre-event] Muzica: grila se citește pe vârfurile tobei dintr-un fișier decodat ÎNTREG; o bătaie = cadre întregi când se poate (120 BPM → 30 de cadre la 60 fps). Varianta fără licență: muzica compusă în cod, pe aceeași grilă.
- [pre-event] Gluma vine DIN funcție (ce face produsul), cu regula lui trei și o bătaie de liniște înainte de poantă; reacția personajului e poanta.
- [12 dec] Instanța de capturi rulează dintr-o COPIE a build-ului publicat, cu baza ei: folderele `BeyondFest-demo/app-*` se șterg la deploy, iar `/health` rămâne „ok” în timp ce `/play` dă 404.
- [12 dec] Ecranele „AR” se capturează din aplicația reală, cu geolocație emulată lângă obiect, `?fara-ar` și `--use-file-for-fake-video-capture` (un y4m neutru, etichetat în film). Fără fișier, Chrome headless prinde camera virtuală reală a PC-ului. Atenție: capturile fără AR arată notițele „fără AR”/„fără tracking spațial”, nepotrivite într-un film despre AR.
- [12 dec] Cuvintele mari se desenează cu `screen: true`; altfel zoomul și tremurul camerei le dublează prin motion blur. Poziția unui cuvânt se alege după bătaia lui, nu după ceasul filmului.
- [12 dec] Personajul din modelul AR real: sprite-uri transparente la unghiuri fixe, randate dintr-o pagină Vite proprie în `pitch/tools/` (`fs.allow` + `dedupe`, `cacheDir` propriu), cu fața desenată în coordonatele sprite-ului măsurate pe o grilă.
- [12 dec] Pe PC, motorul face ~170 ms/cadru la 1080p60 cu 8–12 subcadre (26 s în ~5 min). Costul e citirea YUV și codarea, nu subcadrele: previzualizarea cu un subcadru nu câștigă timp, deci randezi direct la calitate completă.
- [12 dec] Git Bash transformă `x:/cale?q` în cale Windows: scripturile care primesc URL-uri ca argumente rulează cu `MSYS_NO_PATHCONV=1`.
- [12 dec] Filmul de pitch spune ideea din perspectiva festivalierului (decizie owner): doar ecranele participantului, fără consola organizatorului; momentele AR se animă din modelele și capturile reale, cu eticheta „Illustration”.
- [12 dec] Emulatorul XR de dev nu dă un HUD AR capturabil în headless: canvasul lui acoperă dom-overlay-ul, iar fără el se suprapun HUD-ul camerei și al sesiunii. HUD-ul real din AR se ia doar de pe telefon (scrcpy); altfel rămâi la vederea de cameră, cu notițele ei reale.
- [12 dec] Hartă 3D fără depth buffer: solul îl desenează motorul (`group` cu `rotX`), iar tot ce stă în picioare se desenează `screen: true`, în punctul dat de un `project()` care reproduce `makeView` (`DIST0 = H/2 / tan(fov/2)`), sortat de departe spre aproape.
- [12 dec] Fără flash alb `add` pe tot cadrul la drop: cu bloom-ul face cadrul gri. Lumina drop-ului vine din obiect, plus punch-ul și aberația. Orice element care iese repede din cadru se stinge cât iese (12 subcadre lasă copii în trepte).
- [12 dec] O captură care se retrage rămâne opacă și se întunecă (`brightness`); dacă devine transparentă, scena se vede prin ea. Pe orice salt peste ~20 din `tblend` extragi o bandă de cadre (n−3…n+2): foaia cu un cadru pe bătaie nu-l arată.
