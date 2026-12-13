Faza: BUILD

Start construcție: 12 dec 2026, 10:10, autorizat de owner (a confirmat că organizatorul a dat startul oficial).

# STAREA PROIECTULUI — fotografia curentă
*(12 dec 2026, 15:20. Se rescrie la fiecare /save-memory)*

## Unde suntem

- **Demo-ul se arată pe la 18:00**, din Chrome pe Android, ca aplicație web (fără APK). Freeze la 20:00, locația se închide la 22:00.
- **Instanța demo stabilă** (nu pâlpâie cât lucrăm): build Release cu clientul în `wwwroot`, Production, pe `127.0.0.1:5173`, cu baza în `C:\Users\Razvan\projects\BeyondFest-demo\data\beyondfest.db`. Acum rulează `5028c6b`, pornită la 15:15. Baza e din 15:12 și are **schema finală pentru demo**: ce urmează nu mai cere resetare.
- **URL public:** https://f07d-2a02-2f08-6415-ad00-1165-5562-af8a-84fa.ngrok-free.app → spre 5173. Se schimbă la fiecare repornire a tunelului. Linkurile, parola de organizator și „ce se poate testa” stau în `acces/ACCES-DEMO.txt` (în afara git-ului). Fișierul se rescrie la fiecare deploy cu `python <scratchpad>/access/write_access.py <url> <ready.txt> "<text versiune>"`.
- **Repo:** https://github.com/Razvan1997/beyondfest (privat), `main` la zi cu `origin` (`5028c6b`). **259 de teste trec.**
- **Festivalul** e la **Halo Events Center** (44.4762178, 26.0631944), cu 7 zone, între care „Aleea centrală” (în cruce) și „Zona Partenerilor”. Organizatorul îl poate muta din „⋯” → „Adu festivalul la locația mea”.
- **Nimic nu e încă confirmat pe un telefon real** după felia 2. Totul e văzut în Chrome pe PC, în cadre de 390×844. M2 și M3 nu sunt bifate în PLAN.

## Ce merge (pe `main`, live pe demo)

- **Participant:**
  - Ecranul principal e camera. Harta doar arată: atingi un obiect → „Du-mă acolo”.
  - Pe hartă ești tu, ca figurină 3D cu săgeată după busolă. Harta are urmărire înclinată, „La mine” și „Festival”; spre o țintă apar linia „în linie dreaptă”, banda cu distanța și minutele pe jos, iar lângă țintă „Ai ajuns” → „Deschide camera”.
  - Cufere cu jetoane și premii: voucher, tricou, băutură, șapcă, brățară; insigna spune doar „premiu”. Inventar, un singur clasament, inventarul oricui.
  - Dueluri pe pagină separată: mizele sunt jetoane și obiecte, 3 greșeli fiecare, întrebări scrise de organizator.
  - Schimb pe premii la stand, cu cod QR.
  - Misiuni de la personaje (S1–S3, misiune scrisă de organizator, prezență) cu limita „primii N”.
  - **Regula AR de 1–2 m** (măsurată pe podea; se deblochează la 2,0 m, se blochează peste 2,4 m), cu ieșiri sigure spre GPS. Netestată pe telefon. **`?fara-ar`** în adresă o oprește pe acel telefon, iar `?cu-ar` o repornește.
- **Organizator** (responsive, pe telefon):
  - Aceeași hartă ca participantul (MapLibre `PlayMap`); Google Maps e scos.
  - „Adaugă” / „Pune aici” / „Publică”, cufere cu oră, limită și premiu.
  - Anunțuri pe hartă.
  - **Zone desenate cu degetul**: redenumire, tip, oprire, colțuri, ștergere. Serverul refuză orice modificare care strică S1–S3 sau lasă ceva într-o zonă interzisă.
  - Game Master: scenarii S1–S4 în mod demo, plus „Scrie o misiune”.
  - Tabul „Festivalieri”: clasament, cifre reale, inventare.
  - „Întrebări duel” și „Premii” (scara de premii și standul cu scanner QR).

## În lucru acum (fork-uri în worktree-uri; eu le îmbin în `main`, testez, împing și pun pe demo)

- **Game Master** (agent `a44e8178342208dfc`): ecranul „Misiunea personajului” (atingi personajul pe harta organizatorului și alegi tipul), trimiterea poziției de pe telefon la `POST /api/quests/position` (la ~3 s sau 5 m, cu ecranul de joc deschis), apoi logica seriei de dueluri („câștigă K dueluri la rând, cu adversari diferiți”) și pașii estimați din distanța GPS. Schema e deja în `main`.
- **Camera / AR** (agent `abf223a34fb8e85e0`): apropierea în cameră (săgeată, distanță mare, vibrații, „Ești aproape” sub precizia GPS) și **raza de lumină verticală** deasupra obiectelor. Camera să nu țintească cuferele epuizate sau încă închise. Termen: 16:45.
- **Harta** (agent `aecfdfc2953acc5c5`): design de noapte de festival, până la 16:40. Trebuie reparat și faptul că harta 3D cade pe „Hartă simplă” după 5 s fără primul cadru: fallback doar la eroare reală sau după ~15 s, plus butonul „Încearcă harta 3D”.
- **Sesiunea „Resurse pentru modele 3D”** (peer, alt proces): `LightBeam` R3F pentru raza din AR, pe la 16:15. Deține `client/src/play/models/**`, `client/public/models/**`, `tools/models/**`. Nu le comite nimeni altcineva.

## Cum pornești totul

```bash
# dev: server 5080 (watch, fără hot reload) + Vite 5174 (VITE_GOOGLE_MAPS_KEY=' ' oprește Google)
dotnet watch --project C:/Users/Razvan/projects/BeyondFest/src/BeyondFest.Server --non-interactive --no-hot-reload
BF_WEB_PORT=5174 VITE_GOOGLE_MAPS_KEY=' ' npm --prefix C:/Users/Razvan/projects/BeyondFest/client run dev
# demo stabil: build din main, apoi pornire pe 5173 (păstrează baza)
bash tools/demo/build.sh main            # tipărește APP=<folder>
powershell -NoProfile -ExecutionPolicy Bypass -File tools/demo/run.ps1 -App <folder> -Port 5173
# DOAR la schimbare de schemă: mută data/beyondfest.db* în data/old-HHMM înainte de pornire, apoi:
PYTHONIOENCODING=utf-8 python tools/demo/seed_world.py http://127.0.0.1:5173
python tools/demo/move_festival.py <lat> <lng> [base]     # opțional
# tunel (ngrok spre demo); URL-ul din http://127.0.0.1:4040/api/tunnels
ngrok http 127.0.0.1:5173
# teste și tipuri
dotnet test --artifacts-path C:/Users/Razvan/AppData/Local/Temp/claude/s/331852649617/scratchpad/artifacts
npm --prefix client run gen:api          # cu serverul de dev pe 5080
cd client && npx --no-install tsc -b
```

Scripturile citesc parola de organizator din user-secrets și nu o afișează. **Un server Production refuză să pornească pe o bază făcută de alt build** (hash-ul schemei din `PRAGMA user_version`).

## Predare și prejurizare (afiș primit de owner la 16:00, formularul dash.hackstage.ai/submit)

- **Azi, 20:00–22:00, prejurizare:** se încarcă ce e gata (link online, video, prezentare) în linkul din codul QR de la check-in (vine și pe e-mail), cu categoria aleasă și ideea în două fraze. Juriul și mentorii vin la masă (G172): **3 minute demo + 2 minute întrebări**. Nu e eliminatoriu, dar contează parțial la selecția pentru finală.
- **Afișul spune „Lucrați în continuare peste noapte”.** E prima confirmare scrisă de la organizator că se poate lucra peste noapte (vezi regula din `CLAUDE.md`). Decide owner-ul.
- **Mâine, 10:00:** Stop Code și predarea finală, în același link. Dacă se schimbă complet ideea, echipa e descalificată.
- **Câmpurile formularului:**
  - repo GitHub **public** (obligatoriu; acum e privat, iar trecerea pe public o face doar owner-ul, după `/submit`);
  - link de demo deschis de juriu;
  - video (opțional);
  - descriere ≤ 280 de caractere;
  - stack (opțional);
  - **prezentare PDF obligatorie** (în total până la 5 fișiere).
- **Nimic nu se postează fără OK-ul owner-ului** (16:10).
- **Categoria: Live & Festivals** (confirmată de owner, 16:20). Materialele de predare sunt în `submit/` (nu e în git; owner-ul trimite din browser).

## Decizii în vigoare

- **13 dec, 08:58 (owner, `/motion`):** al treilea film, **„beneficiile organizatorului”**, „și mai excentric”, gata în ~30 min (înainte de Stop Code, 10:00). Conținutul vine din slide-ul 10 al deck-ului (`submit/BeyondFest jurizare slides.pdf`, „Toată lumea câștigă.”, coloana Organizator, 6 beneficii; „sponsorizare” devine „parteneriate”). Conceptul: organizatorul își joacă festivalul, iar fiecare beneficiu se deblochează ca un achievement (1/6 … 6/6). Cuvintele sunt în română, ca deck-ul, semnătura „Don't just attend the festival. Play it.” rămâne în engleză. Îl face același `bf-motion-designer`, din asset-urile existente (fără instanțe noi). **09:25: GATA** și verificat pe fișier: `pitch/out/beyondfest-beneficii-28s-1080p60.mp4` (28,1 s, 1080p60, `bt709`, −14,0 LUFS, vârf −2,5 dBTP; foaia și 13 still-uri lângă el; în afara git-ului). Beneficiile în film: „Scena mică se umple.”, „Publicul, unde vrei tu.”, „Toată lumea intră în joc.”, „Partenerii câștigă vizitatori.”, „Cozi mai scurte.”, „Se consumă mai mult.”; toast-urile au formularea de pe slide. Finalul: „6/6 · Toată lumea câștigă.”, logo-ul și semnătura, pe un scrim întunecat. Sursele în `pitch/film-source/2026-12-13-beyondfest-beneficii/`. Filmul de 28 s pentru organizatori rămâne și el; owner-ul alege ce film intră la predare.
- **16:20 (owner, `/motion`):** filmul de 26 s din perspectiva festivalierului NU îi place. Filmul se reface **pentru organizatori**, ca să-i convingă: harta 3D a festivalului (mulțimea la Main Stage, zone și standuri goale → organizatorul pune un premiu acolo → mulțimea curge spre el), consola organizatorului pe scurt (capturi reale: plasare, Game Master cu insigna de mod demo), doar două argumente: „trimiți publicul unde vrei” și „valoare pentru parteneri”. Fără cifre de trafic inventate. Ținta: ~17:30, `pitch/out/beyondfest-organizers-<s>s-1080p60.mp4`. Filmul vechi rămâne în `pitch/out/`, dar NU mai e cel final. **17:00: filmul pentru organizatori e GATA** și verificat pe fișier: `pitch/out/beyondfest-organizers-28s-1080p60.mp4` (28 s, 1080p60, −14,1 LUFS, vârf −1,2 dBTP; foaia și 11 still-uri lângă el). Semnătura: „Put the crowd where you want it.” Sursele în `pitch/film-source/2026-12-12-beyondfest-organizers/`. Calea i-a fost trimisă sesiunii coordonatoare, pentru `submit/video/`.
- **15:12 (owner, `/motion`, altă sesiune):** un singur film „wow” de maximum 30 s (16:9, 1080p60), scenariul A „Cufărul uitat”, muzică compusă în cod, pe drumul A (motorul RGScreens `world-launch`, în worktree-ul `../RGScreens-beyondfest`, branch `beyondfest-pitch`); sursele se copiază în `pitch/film-source/`. Îl face `bf-motion-designer`. **15:30 (owner):** filmul arată ideea și scopul **din perspectiva festivalierului**: doar ecranele participantului, fără consola organizatorului, Game Master sau metrici. Cufărul uitat e salvat de o misiune primită de festivalier pe telefon. **15:40 (owner):** fără filmare de pe telefon (scrcpy). Momentele AR sunt **animate**: scenă de festival ilustrată + modelele 3D reale ale aplicației + HUD-ul real din capturile `/play`, cu eticheta „Illustration · real app screens & 3D models” pe scenele compuse. **16:07: filmul e GATA**: `pitch/out/beyondfest-intro-26s-1080p60.mp4` (26 s, 1080p60, `bt709`, AAC, −14,1 LUFS; foaia de cadre și 8 still-uri lângă el; în afara git-ului), verificat pe fișier de agent și de sesiunea „Prezentare motion”. Sursele sunt în `pitch/film-source/` (commit-uri `f15f9c9`, `f9a182e`); worktree-ul RGScreens `beyondfest-pitch` are commit-uri locale, neîmpinse. Ecranele de telefon sunt vederea de cameră reală (cu „fără AR”), pentru că HUD-ul AR nu se poate captura pe PC. De făcut la `/release`: copiat pe laptop și pe stick, rulat o dată pe ecran complet.
- **~14:50 (owner): misiunile personajelor dintr-un catalog.** Organizatorul doar alege tipul și parametrii: prezență, pași, colecție, serie de dueluri. **Fiecare misiune are „Câștigători: primii N”** (1–20; N × recompensă ≤ 500), pentru că la un concert sunt mulți oameni și organizatorul nu vrea să dea multe premii.
  - Pașii se estimează pe server din distanța GPS: fără pedometru, fără istoric de poziții.
  - Turul zonelor și Întrebarea personajului au fost propuse, dar nu sunt alese.
- **~14:45 (owner):** insigna premiilor spune doar „premiu”, fără „premiu demo” / „fără valoare reală”. Partenerul premiilor proprii e „BeyondFest”.
- **Owner, mai devreme azi:**
  - Harta participantului e doar de privit; obiectele se deschid din camera AR, de la 1–2 m.
  - Miza la duel sunt obiectele.
  - Cuvântul „Partener” înlocuiește „sponsor” în tot textul vizibil.
  - Festivalul e la Halo Events Center.
  - Commit-urile se împing pe `main`.
  - Partea de organizator e complet responsive (Android și iPhone 13).
- **16:00 (owner): misiunea „Dueluri la rând” dă doar jetoane**, niciodată premii de la parteneri (seria se poate aranja între prieteni; `bf-invariants-qa`). Tot la 16:00: slider de mărime a obiectelor pe harta organizatorului și bare de derulare proprii în toată aplicația.
- **15:40 (owner): premiile pot fi miză la duel.** Trecut în `CLAUDE.md` (invariantul 9), doc 10, doc 03, doc 05 și PLAN (`224ea04`): doar un premiu neridicat și neblocat în alt duel sau la stand; câștigătorul îl primește o singură dată.
- **11:21 (owner):** parola de organizator e una simplă, de demo (în user-secrets). Înainte de release trebuie una mai lungă.
- **10:55 (Claude, cu `bf-architect` și `bf-contract-guardian`):** `ApiError {code, message, suggestions}`, rutele întorc 200, fără migrații, mesaje SignalR fără date.

## Capcane

- **Schimbare de schemă = demo cu date noi:** owner-ul reintră și replasează. Se anunță înainte; backup-urile vechi sunt în `BeyondFest-demo/data/old-HHMM`.
- **`dotnet watch` poate compila la mijlocul unei editări** și nu mai vede un fișier nou: TaskStop, apoi îl repornești.
- **Clasificatorul din Chrome cere des „repetă apelul”:** întâi o captură separată, apoi acțiuni una câte una. Lucrezi doar în tab-ul tău; un fork poate închide tab-uri.
- **Python pe Windows** scrie româna doar cu `PYTHONIOENCODING=utf-8`.
- **`seed_world.py` n-are `__main__`:** dacă îl imporți, rulează seed-ul (e idempotent).
- **La `git add` adaugi doar fișierele tale**, niciodată `-A`: în working copy sunt fișierele peer-ului (`client/src/play/models/**`) și `.claude/worktrees/`.
- **Harta MapLibre trece pe „Hartă simplă” dacă nu randează în 5 s** (în reparație, vezi mai sus).
- Lecțiile zilei: `.claude/knowledge/{contract,implementation,research,ui,architecture,3d,xr,qa}.md`. Lecțiile propuse de fork-uri și de reviewer-i azi după-amiază nu sunt încă scrise acolo.

## Pasul următor

- **Owner:** pe telefonul cu AR, lângă un cufăr, deschizi `…/play?code=BF-DEMO`. Verifici regula de 1–2 m (cu ruleta: cercul se face verde la ~2 m), apoi harta cu urmărirea, apoi organizatorul pe telefon (zone cu degetul, „Pune aici”). Spui ce nu merge. Dacă AR te blochează, folosești `&fara-ar`.
- **Claude (coordonator):** îmbini safe point-urile celor 3 fork-uri pe măsură ce vin (test, `tsc`, push, build, deploy, fișierul de acces). Rulezi `bf-contract-guardian` pe schimbările de contract (unul rulează acum pe `966f3e8..6f415ae`). După 17:00 nu mai începi nimic nou. Înainte de freeze: PLAN.md, AI-DISCLOSURE.md, LICENSES.md, lecțiile, parola mai lungă.
