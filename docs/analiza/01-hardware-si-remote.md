# 01 — Hardware, lucru remote, tunel, telefon

## Setup-ul tău

| Mașină | Rol propus |
|---|---|
| PC desktop acasă (32 GB RAM, CPU mai bun) | Stația de lucru principală: Claude Code, .NET, Node, baza de date, serverul care rulează în demo |
| Laptop la concurs (8 GB RAM) | Client remote + oglindire telefon (scrcpy/USB) + browser pentru admin și jucătorul 2 + **fallback complet** |
| Telefon Android | Participantul AR (cameră, GPS) |
| Laptopul acesta | Nu e folosit la concurs |

## Se poate lucra direct pe laptopul de 8 GB?

Depinde aproape în întregime de stack:

| Ce rulezi local | RAM aproximativ | Pe 8 GB |
|---|---|---|
| Unity 6 Editor + proiect AR + build Android (Gradle) | 6–10 GB doar Unity și Gradle | **Nu**: swap continuu, build-uri de 10+ minute |
| `dotnet watch` (API + EF Core + SQLite) | ~0,5–1 GB | Da |
| Vite dev server (React) | ~0,3–0,6 GB | Da |
| VS Code + extensii C#/TS | ~1–1,5 GB | Da |
| Chrome cu 4–6 tab-uri (admin, player, docs) | ~1,5–2,5 GB | Da, dacă nu ții multe tab-uri |
| Claude Code (CLI) | ~0,3–0,5 GB | Da (modelul rulează în cloud) |
| Windows | ~2–3 GB | — |

Aceste cifre sunt estimări de lucru, nu măsurători pe laptopul tău. **Cu stack-ul web recomandat, totalul e ~6–8 GB: strâmt, dar funcțional.** Cu Unity, nu.

**Concluzie:** continuă cu remote pe PC-ul de 32 GB, cum ai plănuit. Alege însă un stack care **poate** rula și pe laptop, ca o cădere a conexiunii remote să nu te blocheze.

## AnyDesk: păstrează-l, dar nu ca singur canal

AnyDesk transmite **imagine** (pixeli), deci pe un Wi-Fi de eveniment aglomerat apar lag, artefacte și deconectări. Pentru scris cod se pot folosi canale care transmit **text**:

| Variantă | Ce transmite | Rezistență pe rețea slabă | Observații |
|---|---|---|---|
| AnyDesk (planul actual) | ecranul întreg | Slabă–medie | Simplu, vezi tot desktop-ul. Bun ca rezervă |
| **Tailscale + SSH / VS Code Remote-SSH** | text și fișiere | **Bună** | VS Code rulează pe laptop, iar compilarea și Claude Code rulează pe PC. Tailscale creează o rețea privată fără porturi deschise |
| VS Code Remote Tunnels | text și fișiere | Bună | Fără Tailscale, prin contul GitHub/Microsoft |
| Claude Code Remote Control | sesiunea Claude Code | Bună | Controlezi sesiunea Claude Code de acasă din browser. Verifică disponibilitatea pe contul tău |

**Recomandare:** canalul principal pentru cod să fie **VS Code Remote-SSH prin Tailscale**, cu terminalul și Claude Code rulând pe PC. AnyDesk rămâne pentru ce cere interfață grafică pe PC (de exemplu un browser de acolo). Toate se instalează ca unelte generale, înainte de eveniment, fără nimic specific proiectului.

## Riscuri de tip „punct unic de eșec” acasă

- **Curent sau internet acasă**: dacă pică, pierzi tot. Pune PC-ul pe Ethernet, dezactivează sleep, hibernare și Windows Update pe 12–13 dec. Ideal ar fi un UPS.
- **Codul nu trebuie să existe doar pe PC.** Fă push în repo privat GitHub după fiecare felie funcțională. Laptopul face `git pull` și rulează local dacă PC-ul dispare.
- **Seara de 12 dec:** locația se închide la 22:00. Dacă *ai voie* să lucrezi seara (vezi întrebările din doc 05), poți lucra pe PC direct de acasă. Dacă nu, nu planifica asta.

## Tunelul public (ngrok)

De pe https://ngrok.com/pricing (citit azi):

| Plan | Cereri HTTP | Trafic | Domenii |
|---|---|---|---|
| Free | **20k** (credit unic de $5, care nu acoperă traficul) | 1 GB | 1 domeniu de dezvoltare |
| Hobbyist ($10/lună) | 100k | 5 GB | 10 domenii ngrok |

Doc 12 din planul tău calculează deja că polling-ul la 1 s de pe 2 clienți, timp de 12 ore, înseamnă **86.400 de cereri**, adică de 4 ori limita planului free. Opțiuni:

1. **SignalR (WebSocket) în loc de polling**: o conexiune deschisă pentru actualizări, nu mii de cereri. În browser funcționează direct cu pachetul `@microsoft/signalr`. Polling rămâne doar ca rezervă.
2. **ngrok Hobbyist pentru o lună ($10)**: domeniu stabil, 100k cereri. Merită pentru liniște.
3. **Alternativă gratuită: Cloudflare Tunnel (`cloudflared`)**. Varianta „quick tunnel” nu cere cont, dar dă un URL aleator la fiecare pornire. Un URL stabil cere un domeniu adăugat în Cloudflare.

Verifică și dacă planul free ngrok afișează o pagină de avertizare înainte de site pentru trafic din browser. Pe pagina de prețuri nu apare. Testeaz-o înainte de eveniment cu un `ngrok http` pe un port oarecare.

## Telefonul și rețeaua locației

- Art. 5.8: **orice echipament în afară de laptopuri** se conectează la rețeaua locației **doar cu acordul organizatorului**. Art. 4.6: declari hardware-ul suplimentar la confirmare.
- **Soluție simplă:** telefonul folosește **datele mobile (4G/5G)**, nu Wi-Fi-ul locației. Accesează serverul prin URL-ul public HTTPS (ngrok/Cloudflare), deci nu are nevoie de rețeaua locației. Telefonul tot trebuie declarat, dar nu mai depinzi de acordul pentru rețea.
- Oglindirea pe laptop se face prin **USB cu scrcpy**, deci nu trece prin rețea. **scrcpy merge doar cu Android.** Pentru iPhone ar fi nevoie de AirPlay pe aceeași rețea Wi-Fi (vezi actualizarea din doc 02).
- Cu stack-ul WebXR recomandat **nu mai ai APK de instalat**: telefonul deschide doar un URL în Chrome.

## Dacă rămâi totuși pe APK (Unity sau Android nativ)

Fluxul plănuit: build pe PC → transfer → instalare pe telefon la concurs. Variante, de la cea mai simplă:

1. **Transfer de fișiere AnyDesk** (PC → laptop), apoi `adb install -r app.apk` prin USB. Nimic public, iar adb e oricum pe laptop pentru scrcpy. **Recomandat.**
2. **Tailscale și pe telefon:** telefonul descarcă APK-ul direct de pe PC (de exemplu dintr-un folder servit doar în rețeaua Tailscale). Nu trece prin internetul public.
3. **Release privat pe GitHub** sau Google Drive (link privat), descărcat de pe laptop sau telefon. Funcționează, dar e mai lent la fiecare iterație.
4. **Nu** pune APK-ul pe serverul public al demo-ului fără autentificare (și doc 12 cere asta).

Calculează un ciclu complet (build + transfer + instalare) la **5–15 minute**. Într-o zi de 12 ore, asta limitează serios câte iterații pe telefon îți permiți. Cu varianta WebXR ciclul e un refresh în Chrome, iar APK-ul dispare complet.

## Ce poți face *înainte* de eveniment (fără cod de proiect)

Pe PC: .NET 10 SDK, Node 22 LTS, pnpm, Git, VS Code, Claude Code (login verificat), ngrok sau cloudflared (cont și token), Tailscale, AnyDesk cu parolă puternică și 2FA, setări de energie.
Pe laptop: Chrome, VS Code, Tailscale, AnyDesk, scrcpy + adb, .NET 10 SDK și Node 22 (pentru fallback), driverele USB ale telefonului.
Pe telefon: activează opțiunile de dezvoltator și USB debugging, confirmă că e pe lista ARCore (https://developers.google.com/ar/devices), instalează „Google Play Services for AR”. Deschide în Chrome demo-urile publice WebXR de la https://immersive-web.github.io/webxr-samples/ („Immersive AR Session”, „Hit Test”). E un test al dispozitivului, nu cod de proiect.
