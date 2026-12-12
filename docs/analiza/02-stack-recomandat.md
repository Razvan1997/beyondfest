# 02 — Stack: verdict și recomandare

## Verdict pe componentele din planul tău (doc 06)

| Zonă | În plan | Verdict | Comentariu |
|---|---|---|---|
| Backend | ASP.NET Core .NET 10, Minimal APIs, monolit | ✅ Păstrează | Experiența ta în C# e solidă. Un singur proiect, cu foldere pe capabilități |
| Persistență | EF Core + SQLite | ✅ Păstrează | Suficient pentru demo. Tranzacții scurte, index UNIQUE pe (spawn, player) pentru claim, `BEGIN IMMEDIATE` sau retry la `SQLITE_BUSY` |
| Admin | React + TS + Vite | ✅ Păstrează | Același stack ca în RGScreens (React 19 + Vite) |
| UI admin | Tailwind + shadcn/ui + Lucide | ✅ Cu temă proprie | Componente gata făcute și rapide. Pune token-urile RGScreens în tema shadcn (doc 04) |
| Hartă | React Leaflet + tile-uri OSM | ✅ | Respectă atribuirea OSM. Coordonatele demo să fie ale sălii reale, ca GPS-ul să aibă sens |
| Realtime | REST + SignalR opțional | ✅ **SignalR din prima** | În browser e trivial (`@microsoft/signalr`). Riscul de compatibilitate apărea doar cu Unity. Reduce și traficul prin ngrok |
| Auth | Guest JWT + rol admin | ✅ | Join cu cod de eveniment și nickname → JWT. Admin cu o parolă din variabilă de mediu |
| **Mobil** | **Unity 6 + AR Foundation + ARCore** | ⚠️ **Înlocuiește** | Cel mai mare risc din plan (vezi mai jos) |
| Avatar | 2D pe straturi sau 3D modular | ✅ **2D SVG pe straturi** | Cel mai rapid mod de a avea personalizare reală |
| AI runtime | OpenAI sau alt furnizor | 🔁 **Fără model la runtime: mod demo cu scenarii pregătite**, în spatele interfeței `IQuestGenerator` | Decizie 7 dec, vezi doc 06 |

## Problema cu Unity într-un hackathon de 12 ore

- Setup: Unity Hub, Editor 6 LTS, Android Build Support, SDK/NDK/JDK, apoi pachetele AR Foundation și ARCore XR Plugin în versiuni compatibile. Instalarea poți s-o faci înainte, dar **proiectul** și primul build AR se fac abia în ziua concursului.
- Primul build Android al unui proiect AR durează adesea 10–20 de minute, iar erorile de Gradle sau manifest sunt frecvente. Fiecare iterație înseamnă build + instalare APK.
- Ai **două coduri client separate** (Unity C# și React TS): contracte API duplicate, iar jucătorul 2 din browser trebuie scris separat.
- Pe 8 GB, Unity nu rulează. Fallback-ul pe laptop dispare.
- Dacă nimeni din echipă n-a mai livrat un APK cu AR Foundation, riscul ca la ora 3 să nu ai încă AR pe telefon e mare.

## Recomandare: participant = aplicație web React cu WebXR

**Chrome pe Android suportă WebXR `immersive-ar`, bazat pe ARCore.** Primești:
- **AR real cu tracking în spațiu**: API-ul `hit-test` detectează suprafețe și poți plasa cufărul sau NPC-ul pe podea. Nu e doar un overlay 2D.
- **`dom-overlay`**: HUD-ul (avatar, avere, mini-hartă, butoane) e HTML/CSS normal, deasupra camerei AR. Exact ce cere doc 02.
- Geolocation API funcționează normal în paralel, pentru deblocarea pe GPS.
- Cerință: **context securizat (HTTPS)**, pe care ngrok sau Cloudflare îl dau automat.

Stack client recomandat:

| Rol | Bibliotecă |
|---|---|
| Randare 3D | three.js prin `@react-three/fiber` + `@react-three/drei` |
| Sesiune AR | `@react-three/xr` (hit-test, dom-overlay) |
| Modele | **procedurale în R3F** (cufăr, colecționabile, marcaje), scrise pe 12 dec; NPC `.glb` CC0 (Quaternius, Kenney) doar cu acordul organizatorului, cu licența verificată la alegere. Detalii: doc 08 |
| Avatar | SVG pe straturi (bază, piele, păr, haine, accesoriu). Poate fi și DiceBear rulat local, după ce verifici licența *stilului* ales |
| Stare și API | `@tanstack/react-query` + `@microsoft/signalr` |

**Avantaje față de Unity:**

| Criteriu | Unity | WebXR React |
|---|---|---|
| AR adevărat pe Android ARCore | ✅ | ✅ (în Chrome) |
| Timp până la „văd un cub pe podea” | 1–3 h | ~30–45 min |
| Iterație | build + instalare APK | refresh în browser |
| Un singur cod pentru admin, participant și jucătorul 2 | ❌ | ✅ (același proiect, rute `/admin`, `/play`) |
| Rulează pe laptopul de 8 GB | ❌ | ✅ |
| Distribuire | APK + adb | URL |
| Calitate 3D și animații | Mai bună | Suficientă pentru demo |
| iOS | Nu e țintă | Safari nu are WebXR AR, deci tot doar Android |

**Fallback, în aceeași aplicație:** dacă `immersive-ar` nu e disponibil (telefon fără ARCore, permisiuni refuzate, lumină slabă), folosește `getUserMedia` (camera spate) + scena 3D desenată peste imagine, cu eticheta **„Camera overlay — fără tracking”**. Ultima rezervă e o hartă/listă. Totul e etichetat onest, cum cere planul.

## ✅ Actualizare 7 dec: telefonul demo e Samsung Galaxy S24 al colegului (nu Moto g54 5G)

**Rezultat contradictoriu pe 7 dec:** pe Moto g54 5G demo-ul „Hit Test” a părut să meargă, dar Play Store spune că „Google Play Services for AR” nu e disponibil. Pe Android, WebXR AR în Chrome depinde de acest serviciu, deci **nu ne bazăm pe Moto g54**. Telefonul de demo devine cel al colegului (mai performant), după același test: serviciul AR instalabil din Play Store + „Hit Test” cu obiecte ancorate când te miști. Restul secțiunii e valabil pentru orice telefon Android care trece testul.

**Cum arată efectiv:** în `immersive-ar`, Chrome desenează imaginea camerei ca fundal pe tot ecranul. Obiectele 3D (cufăr, NPC) sunt randate peste ea și **ancorate în lume**: când te miști, cufărul rămâne pe podea. HUD-ul HTML stă deasupra (`dom-overlay`). Asta e cerința „văd obiecte virtuale pe imaginea camerei”.
- Nu ai acces la pixelii bruți ai camerei. Nu e nevoie pentru afișare; ar conta doar pentru fotografii cu obiecte sau computer vision (în Chrome e o funcție separată, experimentală). scrcpy oglindește ecranul compus (cameră + obiecte + HUD), deci juriul vede tot.

**Ca obiectele să arate „reale” în prezentare:**
- **Umbră de contact pe podea** (un plan transparent care primește doar umbra, numit „shadow catcher”). Cel mai mare câștig vizual: obiectul pare așezat, nu plutind.
- **Estimarea luminii** din WebXR, ca lumina obiectelor să se potrivească cu sala, plus o lumină de mediu (HDR) simplă.
- **Animații** incluse în GLB: capacul cufărului care se deschide, NPC care stă „idle” și face cu mâna. Modelele Quaternius și Kenney au animații; licența fiecărui model se verifică la alegere.
- Particule sau strălucire la deschidere, sunet scurt, vibrație (`navigator.vibrate`).

**Performanță pe Moto g54** (procesor de gamă medie): modele low-poly (sub ~50k triunghiuri în scenă), texturi de 1024 px, 1–2 lumini, umbră doar sub obiectul activ. Sesiunile AR încălzesc telefonul și consumă bateria: ține telefonul în USB (scrcpy) sau ia o baterie externă.

**Riscuri pentru demo:**
- Detectarea podelei are nevoie de **lumină și textură**. Pe o podea lucioasă și uniformă sau sub lumini de scenă slabe poate eșua. Testează *în sala de concurs* dimineața. Ca rezervă, un covoraș sau un poster cu model pe podea.
- Sesiunea AR pornește doar după un **tap** al utilizatorului, iar prima dată apar cererea de permisiune pentru cameră și eventual instalarea ARCore. Fă-le înainte de demo, să nu apară pe scenă.
- GPS-ul în interior e imprecis: mod de locație demo, etichetat (deja prevăzut).

## ⚠️ Actualizare 7 dec: telefonul disponibil e un iPhone 13

Testul pe https://immersive-web.github.io/webxr-samples/ a dat „browser not supported”. Pe iOS, toate browserele folosesc WebKit, iar WebXR AR nu există pe iPhone. Consecințe:

| Variantă | iPhone 13 + dezvoltare pe Windows |
|---|---|
| WebXR `immersive-ar` | ❌ nesuportat |
| Unity → iOS | ❌ build-ul cere Mac + Xcode (și cont Apple pentru instalare) |
| Swift + ARKit nativ | ❌ Mac + Xcode |
| React Native / Expo cu AR | ❌/⚠️ build iOS în cloud (EAS) cere cont Apple Developer plătit; risc mare |
| scrcpy pentru oglindire pe laptop | ❌ doar Android. iPhone ar avea nevoie de AirPlay pe rețeaua locației (alt acord, alt risc) |
| **AR Quick Look** (pornit din Safari) | ✅ AR real ARKit cu plasare pe suprafață, dar în vizualizatorul Apple, fără HUD-ul tău |

### Opțiunea A (recomandată): un telefon Android cu ARCore pentru demo

- Împrumutat de la un coechipier sau prieten, ori cumpărat second-hand. Multe telefoane Samsung din seria A și Pixel sunt pe lista ARCore. Verifică modelul exact pe https://developers.google.com/ar/devices și rulează demo-ul „Hit Test” *înainte* să-l iei.
- Tot planul de mai sus rămâne neschimbat: WebXR, HUD HTML, scrcpy prin USB, fără APK.
- **iPhone-ul devine jucătorul 2** în Safari (join, inventar, duel, clasament; fără AR). Duelul arată astfel ca unul real între **două telefoane**, mai convingător decât un browser pe laptop.
- Declari ambele telefoane la confirmare (Art. 4.6) și le folosești pe date mobile (Art. 5.8).

### Opțiunea B: doar iPhone-ul, cu AR onest în două niveluri

Aceeași aplicație web React, cu două moduri etichetate clar:
1. **Explorer: cameră + giroscop (3DoF).** `getUserMedia` (camera spate) + three.js cu `DeviceOrientationEvent` (pe iOS cere permisiune explicită, după un tap). Obiectele stau fixe când **rotești** telefonul, dar nu când te deplasezi. HUD-ul HTML, mini-harta și butoanele funcționează. Eticheta e „Camera overlay — orientare, fără tracking spațial”.
2. **„Vezi în AR”: AR Quick Look** pentru cufăr sau NPC, prin componenta web `<model-viewer>` (Google, open-source), cu `ar-modes="webxr scene-viewer quick-look"`. Pe iPhone deschide ARKit real cu modelul pe podea, iar pe Android folosește WebXR sau Scene Viewer automat. Quick Look acceptă un **buton de acțiune personalizat** („Deschide cufărul”), iar pagina primește un eveniment la apăsare. Din el faci claim-ul pe server și arăți recompensa când utilizatorul revine în pagină. Verifică exact cum funcționează evenimentul în documentația `<model-viewer>` și Apple, în ziua concursului.
   - Modelele: GLB pentru Android. `<model-viewer>` poate genera USDZ pentru iOS, dar asta trebuie verificat. Unealta oficială de conversie (Reality Converter) e doar pe Mac.
   - Limită: în Quick Look ieși din HUD-ul tău, deci demo-ul arată ca „pagina mea → AR Apple → înapoi în pagina mea”.
3. **Oglindire pe ecranul juriului:** fără scrcpy, rămâne AirPlay către un receiver pe laptop (pe Windows prin aplicații terțe), care cere aceeași rețea Wi-Fi pentru ambele. Alternativa e să ții telefonul sub o cameră de documente sau webcam. Testează înainte.

**Recomandarea mea: A.** Un telefon Android cu ARCore elimină trei riscuri deodată: AR-ul complet cu HUD, oglindirea prin USB și dependența de rețeaua locației pentru oglindire. Opțiunea B rămâne planul de rezervă, scris în același cod (`<model-viewer>` merge și pe Android).

**Când rămâne Unity totuși:** doar dacă un membru al echipei a livrat deja un APK cu AR Foundation *și* poate lucra exclusiv pe PC-ul puternic. Chiar și atunci, ai pierde jucătorul 2 „gratis” în browser.

## Forma soluției

```
Telefon (Chrome, WebXR) ─┐
Laptop: /admin (Chrome) ─┼─ HTTPS ─ ngrok/cloudflared ─ PC acasă: un singur proces ASP.NET Core
Laptop: /play (jucător 2)─┘                                  ├─ /api/*      (REST, Minimal APIs)
                                                             ├─ /hubs/game  (SignalR)
                                                             ├─ /health
                                                             ├─ React build (wwwroot, SPA fallback)
                                                             ├─ SQLite (un fișier)
                                                             └─ ScriptedQuestGenerator (mod demo, fără apeluri externe)
```

Un singur origin, deci fără CORS. Un singur `dotnet publish` dă release-ul, iar același folder rulează și pe laptop ca fallback.

Module în backend (foldere, nu proiecte separate): `Identity`, `World` (festival, zone, spawn-uri, catalog), `Inventory` (claim, avere), `Quests` (NPC, player-quest, evidență), `Ai` (scenarii demo + validare draft), `Duels`, `Metrics`.

## AI runtime — mod demo (decizie owner, 7 dec 2026)

- **Nu există model AI la runtime.** AI Game Master rulează în mod demo: `IQuestGenerator` e implementat de `ScriptedQuestGenerator`, care întoarce draftul scenariului ales (S1–S4). Detaliile complete, cu prompturile exacte și textul de pitch, sunt în `06-ai-game-master-demo.md`.
- Arhitectura din doc 05 rămâne valabilă: draft structurat (JSON) → `QuestDraftValidator` real pe server → admin aprobă → publicare. Generatorul nu scrie niciodată în DB.
- Câștig: dispare riscul unui apel lent sau căzut pe scenă, nu trebuie cheie API sau credit, iar felia `ai-quest` scade cu ~45–60 de minute.
- Cost: originalitatea „AI generativ” se susține doar ca arhitectură pregătită (un `LlmQuestGenerator` se poate pune în spatele aceleiași interfețe). Se spune onest în pitch, iar UI-ul arată insigna „Mod demo — scenarii pregătite”.
