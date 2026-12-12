# 08 — Resursele 3D pentru AR (cufăr, NPC, colecționabile)

**Status:** plan (8 dec 2026). Resursele se fac **doar pe 12 dec**, în fereastra de construcție (Art. 5.2; doc 10 din planificare cere și „clarificare scrisă” pentru asset-urile 3D, de unde întrebarea **10** din doc 05). Acum alegem doar lista, stilul, limitele și metoda.

**Descrierea pe piese** (forme, mărimi, culori, animații) și promptul gata de dat lui Claude: `docs/design/prompt-modele-3d.md`. Acolo apar, ca propuneri, trei chei care lipsesc din tabelul de mai jos: `emerald` (scenariul S2 cere smaralde), `npc_explorer` și `npc_barista` (NPC-urile din S2 și S3, aceeași mascotă cu alt accesoriu).

## 1. Ce ne trebuie (≈ 7 resurse, legate de cheile de asset din catalog)

Catalogul din `docs/planning/docs/03-admin-and-world.md` cere 3–5 colecționabile și 1–2 NPC, fiecare cu o **cheie de asset**. Clientul are un registru `cheie → componentă 3D`; o cheie necunoscută afișează un obiect de rezervă sigur (doc 09).

| Cheie (propusă) | Ce e | Animație | Metodă | Prioritate |
|---|---|---|---|---|
| `chest_starter` | Cufărul (~0,5 m) | capacul se deschide pe balama + lumină aurie din interior | procedural (1) | **P0** (M2, 14:30) |
| `chest_rare` | Același cufăr, alte culori și ornamente | idem | variantă a lui `chest_starter` | P1 |
| `coin_bundle` | Teanc de monede | rotire lentă + plutire | procedural (1) | **P0** |
| `diamond` | Nestemată (obiectul rar) | rotire + sclipire | procedural (1) | P1 |
| `crown` | Coroana (recompensa quest-ului) | apare din cufăr | procedural (1) | P1 |
| `npc_dj` | NPC-ul Game Master („The DJ”) | idle, salut, „vorbește”, bucurie | CC0 Quaternius (3) dacă întrebarea 10 = da; altfel **mascotă procedurală** | **P0** (M3, 17:00) |
| `zone_marker` | Marcajul zonei / portal deasupra podelei | inel care pulsează lent | procedural (1) | P1 |
| `guide_arrow` | Săgeata spre obiectiv | plutire | procedural (1) | P2 |
| — | Confetti la deschiderea cufărului | particule | în cod | P1 |
| `fallback` | Obiectul pentru o cheie necunoscută | — | cubul de la M0, cu bordura lime | **P0** |

Avatarul jucătorului e **3D procedural modular** (D9, schimbat de owner pe 12 dec): un bust low-poly în `client/src/play/models/avatar/`, cu piele, păr, ținută și accesoriu, pe chei fixate de server. Unde nu poate sta un canvas (HUD, clasament, hartă), apare ca imagine randată din același model. Resursele 2D rămân doar pictograme.

Iconițele din inventar (2D) se obțin **din aceleași modele**: același randor de previzualizare scoate câte un PNG pe fundal transparent pentru fiecare cheie. Astfel inventarul și AR-ul arată identic.

## 2. Stilul

- **Low-poly cu culori plate** (flat shading, fără texturi fotografice), muchii ușor teșite. Arată bine pe camera telefonului și ascunde lipsa detaliilor.
- Paleta din doc 04: grafit pentru corp, **lime `#cdf551` pe un singur lucru** per obiect (balamaua, ochii NPC-ului, inelul marcajului), **auriu `#ffd43b` pentru avere** (monede, coroană, lumina din cufăr).
- Același material de bază pentru toate (`MeshStandardMaterial`, rugozitate ~0,6, fără metal real în afară de auriu). Un NPC din bibliotecă se **recolorează** în aceeași paletă, ca să pară din aceeași lume.
- Scală reală: cufăr ~0,5 m, NPC ~1,2–1,4 m, monede ~0,25 m. Pivotul fiecărui model e **la bază**, în centru, ca să stea exact pe podeaua găsită de hit-test.

## 3. Limitele pentru telefon (S24, cu marjă pentru telefoane mai slabe)

- Scena întreagă **sub ~50.000 de triunghiuri**; o piesă procedurală sub ~3.000, NPC-ul sub ~15.000.
- Fiecare `.glb` **sub ~2–5 MB**, comprimat cu `gltf-transform` (meshopt; Draco doar dacă e mare). Texturi de maximum 1024 px.
- 1–2 lumini, umbră de contact doar sub obiectul activ, fără post-processing.
- Testul real e pe telefon: FPS stabil cu cufărul + NPC-ul + HUD-ul pe ecran (în `chrome://inspect` → Performance sau contorul `stats` doar în dev).

## 4. Metodele, în ordinea preferinței

1. **Procedural, în cod R3F** (Claude scrie componentele din forme simple: cutii teșite, cilindri, tori, `LatheGeometry`, `ExtrudeGeometry`). Pentru toate obiectele de joc. Fără fișiere, fără licențe, animate direct din cod (capacul se rotește pe balama când serverul confirmă claim-ul). ~15–30 min pe obiect, în fundal.
2. **Script Python pentru Blender**, rulat fără interfață (`blender -b -P make_chest.py`), cu export `.glb`. Doar dacă vrem cufărul mai fin (bevel real, ornamente). Blender (gratuit, ~350 MB) **se instalează doar cu acordul owner-ului**; nu e în lista obligatorie a lui `/setup`.
3. **Bibliotecă CC0** (Quaternius, Kenney; poly.pizza doar pentru modelele marcate CC0): pentru **NPC**, pentru că un personaj animat (mers, salut, idle) e greu de făcut de la zero într-o zi. Se descarcă pe 12 dec, se verifică licența pe pagina modelului, se recolorează, se comprimă și se trece în `docs/build/LICENSES.md`. **Doar dacă organizatorul răspunde „da” la întrebarea 10.**
4. **Generatoare AI 3D** (Meshy, Tripo, Rodin): **nu**. Costă, scot plase cu prea multe poligoane, calitatea e variabilă și ar trebui declarate separat.

**De ce nu Claude Design:** face design 2D și pagini HTML (logo, iconițe, texturi, ecrane, previzualizări). O scenă three.js văzută acolo e doar o schiță; nu scoate un `.glb` pe care aplicația să-l încarce.

**Rezerva pentru NPC (dacă întrebarea 10 = nu sau biblioteca nu merge în 30 de minute):** mascotă procedurală: corp rotunjit care plutește, doi ochi lime care clipesc și se întorc spre jucător, „gură” din bare care pulsează când vorbește. Poate fi chiar mai originală decât un personaj de bibliotecă.

**Fallback-ul `<model-viewer>` (D4, iPhone / Quick Look)** are nevoie de **fișiere `.glb`**, nu de componente. Piesele procedurale se exportă în `.glb` cu `GLTFExporter` din three.js (un script mic, rulat în Chrome fără fereastră), deci aceeași sursă servește ambele drumuri. Se face doar pentru cufăr și NPC și doar dacă fallback-ul B intră în plan.

## 5. Unde stau și cine lucrează

- `client/src/play/models/` — componentele procedurale + registrul `cheie → componentă` + `Fallback`.
- `client/public/models/` — fișierele `.glb` (din bibliotecă sau exportate), comprimate.
- `tools/models/` — scripturile (export GLB, Blender opțional, randorul de previzualizare); `tools/models/out/` (imaginile) nu intră în git.
- **`bf-3d-artist`** le face **în fundal**, pe interfața convenită cu rolul B: `<Chest variant open onOpened />`, `<Npc state="idle|talk|wave|cheer" lookAt />`, `<Collectible kind />`. Rolul B le pune în scena AR; `bf-xr-specialist` verifică plasarea și performanța.

## 6. Verificarea (ca la filme: pe imagini, nu pe încredere)

1. Pentru fiecare resursă, o pagină doar de dezvoltare (`/play/dev/models?key=…`) o arată din **4 unghiuri** + animația în 3 momente, pe un fundal gri care imită camera.
2. Captură cu Playwright (MCP-ul din `.mcp.json`) sau Chrome fără fereastră → `tools/models/out/<cheie>-sheet.png`. Agentul **privește imaginea** și repară proporțiile, culorile și pivotul înainte să i-o arate owner-ului.
3. Apoi pe telefon, prin URL-ul public: obiectul stă pe podea (nu plutește, nu intră în ea), are mărimea potrivită, animația pornește **doar după confirmarea serverului**, FPS-ul rămâne stabil.

## 7. Orarul pe 12 dec

| Ora | Ce | Pentru |
|---|---|---|
| 10:45 (după M0) | `bf-3d-artist` în fundal: registrul + `fallback` + `chest_starter` + `coin_bundle` + pagina de previzualizare | M2 (14:30) |
| ~12:30 | `zone_marker`, `diamond`, `crown`, confetti | M2 / M3 |
| ~13:00 | NPC: CC0 (dacă întrebarea 10 = da) recolorat + comprimat, **sau** mascota procedurală; stările idle / talk / wave / cheer | M3 (17:00) |
| după 17:00 | `chest_rare`, `guide_arrow`, iconițele PNG pentru inventar, GLB-uri pentru `<model-viewer>` (doar dacă e nevoie) | lustru |

**Tăieri:** `guide_arrow` → `chest_rare` (rămâne `chest_starter` pentru toate) → animațiile NPC în afară de idle și talk → confetti. **Nu se taie:** cufărul cu capacul care se deschide, NPC-ul, obiectul de rezervă.

## 8. Reguli

- Fără resurse create înainte de 12 dec 10:00. Acum doar lista și regulile din acest document.
- Fiecare resursă terță: sursa (URL), autorul, licența și dacă cere atribuire, în `docs/build/LICENSES.md`, în aceeași felie.
- Nimic copiat din jocuri, mărci, artiști reali sau Snapchat/Bitmoji (doc 10).
- În `docs/build/AI-DISCLOSURE.md`: ce piese a scris Claude Code (componentele procedurale, scripturile).
