# 05 — Întrebări deschise și registrul de decizii

## Pentru organizator (trimite în scris acum, la hello@hackstage.ai)

1. **Lucru remote:** ne permiteți ca, din sală, să lucrăm prin conexiune remote (AnyDesk/SSH) pe un PC al echipei aflat acasă, în orele 10:00–22:00? Toți membrii sunt fizic prezenți. (Art. 5.2 cere ca munca să fie „în timpul Evenimentului”, iar regulamentul nu menționează lucrul remote.)
2. **Lucru după 22:00:** e permis să continuăm lucrul de acasă între 12 dec 22:00 și 13 dec 09:00, sau construcția se oprește la 22:00? (Art. 2.2 și 12.5.)
3. **Tunel public:** e în regulă să expunem serverul demo printr-un tunel HTTPS (ngrok sau Cloudflare Tunnel)?
4. **Telefon:** declarăm un telefon Android (Art. 4.6). Dacă folosește doar date mobile proprii, fără rețeaua locației, mai e nevoie de acord conform Art. 5.8?
5. **Schiță de design:** putem aduce o schiță de design (paletă, tipografie, layout) inspirată din alt proiect propriu, fără cod?
6. **Categoria:** confirmați trecerea la „Live & Festivals”?
7. **Instalări prealabile:** ne confirmați că instalarea uneltelor generale (SDK-uri, editor, Claude Code), fără niciun cod de proiect, e permisă înainte de eveniment?
8. **Configurarea asistentului AI:** putem aduce configurarea pregătită dinainte a asistentului de programare (Claude Code: reguli de proiect, instrucțiuni de flux de lucru și agenți de review, fără cod de aplicație)? O declarăm la predare.
9. **Prezentarea:** (a) putem prezenta de pe laptopul nostru filme de motion design create în timpul construcției și o înregistrare a demo-ului real, făcută în aceeași zi, ca rezervă dacă demo-ul live cade? (b) Putem folosi, **doar pentru randarea video-ului de prezentare**, un motor de animație scris de noi înainte de eveniment pentru alt proiect (o unealtă, ca un program de montaj, care nu intră în produs și nu se predă ca parte a lui)? Filmul în sine, capturile și textele le facem pe 12 dec.
10. **Modele 3D:** putem folosi modele 3D publice gratuite (licență CC0, de exemplu Quaternius sau Kenney), descărcate în timpul construcției și declarate în lista de licențe, ca pe orice bibliotecă open-source? Celelalte resurse 3D le facem noi, pe 12 dec. (Ghidul de planificare cere clarificare scrisă pentru asset-urile 3D.)

## Pentru tine / echipă

| Întrebare | De ce contează |
|---|---|
| Câți membri are echipa și ce știe fiecare (C#, React, 3D/Unity)? | Decide planul de 1, 2 sau 3 oameni din doc 03 și dacă Unity e o opțiune |
| ~~Ce model de telefon?~~ **iPhone 13: WebXR nesuportat (testat 7 dec).** Poți face rost de un Android cu ARCore? Are cineva din echipă unul? | Decide între opțiunea A și B din doc 02 |
| ~~Ai cont pe Claude Console sau OpenAI cu credit și cheie API pentru runtime?~~ **Nu (7 dec): AI Game Master în mod demo, doc 06.** | Abonamentul Claude Code ≠ cheie API |
| Ce internet are PC-ul de acasă (Ethernet, upload)? Există UPS? | E punct unic de eșec |
| Ce plan ngrok folosești (free 20k cereri vs Hobbyist)? Sau Cloudflare? | Limita de cereri |

## Registru de decizii (propunerea mea, pentru aprobarea ta)

| # | Decizie | Propunere | Status | Ce m-ar face să schimb |
|---|---|---|---|---|
| D1 | Loc de muncă | PC acasă prin remote, laptopul ca fallback complet | Propus | Organizatorul interzice lucrul remote → totul pe laptop (merge doar cu stack-ul web) |
| D2 | Canal remote | VS Code Remote-SSH + Tailscale principal, AnyDesk ca rezervă | Propus | Rețeaua locației blochează Tailscale → AnyDesk |
| D3 | Client participant | **React + WebXR (`@react-three/fiber`/`xr`)**, nu Unity | Propus | Un membru are experiență reală cu AR Foundation *și* telefonul nu merge cu WebXR |
| D3b | Telefon demo | **Samsung Galaxy S24 al colegului** (de testat: „Google Play Services for AR” instalabil + WebXR „Hit Test”). Moto g54 5G: rezultat contradictoriu (Hit Test a părut să meargă, dar „Google Play Services for AR” e indisponibil), deci nu ne bazăm pe el. iPhone 13 = jucătorul 2 în Safari | ⚠️ Neconfirmat | Nu găsești niciun Android → opțiunea B din doc 02 |
| D4 | Fallback AR | Camera `getUserMedia` + giroscop (3DoF) + `<model-viewer>` (Quick Look pe iOS, Scene Viewer/WebXR pe Android), etichetat | Propus | — |
| D5 | Backend | .NET 10 Minimal APIs, un proiect, EF Core + SQLite | Fixat (owner) + propus | — |
| D6 | Realtime | SignalR din prima, polling doar ca rezervă | Propus | — |
| D7 | Admin UI | React + Tailwind + shadcn, temă cu token-urile RGScreens | Propus | — |
| D8 | Hartă | React Leaflet + OSM cu coordonatele reale ale sălii | Propus | Fără internet → imagine statică georeferențiată |
| D9 | Avatar | **3D procedural modular**: bust low-poly în R3F (piele, păr, ținută, accesoriu), editat pe categorii; în HUD, în clasament și pe hartă apare ca imagine randată din același model. Înlocuiește SVG-ul 2D pe straturi; resursele 2D rămân doar pictograme | **Decis de owner, 12 dec** | — |
| D10 | Claim | O dată per jucător (nu „primul câștigă”) | Propus | — |
| D11 | Avere | Doar inventar (fără portofel separat); XP separat sau deloc | Propus | — |
| D12 | Quest în demo | **S1 e quest de colectare** (2 teancuri de monede la Discovery Stage), ca M3 să se închidă cu ce e în P0. Prezența e scenariul S1b, P1, în mod demo etichetat. Doc 06 | **Decis (owner, 9 dec)** | — |
| D13 | Duel | P1, telefon vs. `/play` în browser. Vine **după** ridicarea premiilor (D21) și doar dacă rămâne timp; nu începe dacă M3 nu e stabil la 17:00. Premiile reale nu pot fi miză. **Schimbat 12 dec, 15:40 (owner): premiile pot fi miză** (doc 10) | **Decis (owner, 9 dec; schimbat 12 dec)** | — |
| D14 | AI runtime | **Mod demo**: `ScriptedQuestGenerator` cu scenariile S1–S4, validator real, insigna „Mod demo” (doc 06) | **Decis (owner, 7 dec)** | — |
| D15 | Tunel | ngrok Hobbyist sau Cloudflare Tunnel | Deschis | Răspunsul organizatorului |
| D16 | Durată | **12 h**, nu 24 h | Confirmat din regulament | Răspunsul la întrebarea 2 |
| D17 | Design | Schiță din RGScreens, fără cod copiat | Propus | Răspunsul la întrebarea 5 |
| D18 | Resurse 3D | Procedurale în R3F (`bf-3d-artist`, doc 08); NPC CC0 recolorat doar cu acordul organizatorului, altfel mascotă procedurală; fără Claude Design pentru 3D și fără generatoare AI 3D | Propus (8 dec) | Răspunsul la întrebarea 10 |
| D19 | Zonele festivalului | Poligoane (listă de puncte `lat`/`lng`, JSON în SQLite), venite din seed și verificate pe server, în memorie. Desenarea pe hartă e P1, după M3; rezerva e cercul. Doc 09 | **Decis (owner, 9 dec)** | Unealta de desen nu merge cu `react-leaflet` → cod propriu sau cercuri |
| D21 | Premii reale și sponsori | Organizatorul pune premii (vouchere, obiecte de la sponsorii lui) în cufere, pe obiecte sau ca recompensă de misiune, ca să ducă publicul unde vrea. Clientul e organizatorul; sponsorii nu cumpără nimic. Premiile nu au G, nu intră în clasament, nu pot fi miză (schimbat 12 dec, 15:40: pot fi miză la duel); se ridică o dată, cu cod, de la punctul de premii. P0: voucherul demo în cufăr. P1, primul după M3: ridicarea cu cod. Doc 10 | **Decis (owner, 9 dec)** | Ridicarea nu e gata la freeze → rămâne voucherul în inventar, iar ridicarea se spune în pitch ca pas următor |
| D20 | Apropiere și prezență | Mostre de poziție validate pe server (precizie, perimetru, timpul serverului); intrarea în zonă se înregistrează o dată per jucător; notificare în HUD prin SignalR; fără istoric de poziții și fără WhatsApp. Doc 09 | **Decis (owner, 9 dec)** | GPS-ul nu dă precizie utilă lângă sală → doar locația demo, etichetată |
