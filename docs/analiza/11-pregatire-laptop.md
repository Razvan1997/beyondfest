# 11 — Pregătirea laptopului (seara de 11 dec, de la hotel)

*Scris pe 11 dec 2026, ~16:15, pe PC-ul de acasă. Pentru owner și pentru sesiunea de Claude Code de pe laptop.*

## Pentru Claude de pe laptop: citește întâi

- Faza e **PRE-EVENT**. Pe laptop se instalează doar unelte generale. Fără cod de produs, fără `git init`, fără `dotnet new` sau `npm create` (Art. 5.2).
- **Nu rescrie `.claude/memory/STARE.md` pe laptop.** Până la `/start` nu există git, deci copia de pe PC e cea adevărată. Rezultatele de pe laptop se raportează în sesiunea de pe PC (owner-ul intră prin AnyDesk), iar aceea actualizează `STARE.md`.
- Pe laptop și pe PC rulează același abonament Claude, deci limita de utilizare e comună. Pe laptop ține sesiunea scurtă: instalări și verificări.
- Instalarea de software se face doar după „da” de la owner (regula din `/setup`).

## Rolul laptopului

Laptopul de concurs (8 GB RAM) are trei roluri (`01-hardware-si-remote.md`):

1. **Client remote** spre PC-ul de acasă: AnyDesk, plus Tailscale pentru canalul SSH.
2. **Oglindirea și depanarea telefonului**: telefonul stă pe USB la laptop (`scrcpy`, `adb`, `chrome://inspect`).
3. **Fallback complet**: dacă PC-ul de acasă nu mai răspunde, proiectul rulează local pe laptop (.NET + Node).

## Starea PC-ului de acasă (11 dec)

| Ce | Stare |
|---|---|
| .NET SDK | 10.0.402 |
| Node / npm | 24.20.0 / 11.19.0 |
| Git | 2.55 |
| adb | 1.0.41 (platform-tools 37.0.1) |
| `dotnet-ef` | 10.0.16 (fixat pe linia 10.x) |
| ngrok | 3.39.13, authtoken configurat și acceptat de serviciu; tunel real netestat |
| Tailscale | 1.106.4, logat; numele PC-ului în rețea: `razvan-pc` |
| Utilizator Windows pe PC | `Razvan` |
| AnyDesk | serviciul pornit |
| Windows Update | pe pauză până pe 18 dec |
| Lipsesc pe PC | OpenSSH Server (cere admin), cloudflared (rezerva de tunel) |

Laptopul trebuie să aibă aceleași versiuni majore: **.NET 10** și **Node 24**.

## Pașii de pe laptop

### 0. Folderul și Claude Code

- Folderul `BeyondFest` copiat pe laptop (transfer de fișiere AnyDesk de pe PC, sau stick). Repo-ul git apare abia la `/start`.
- Claude Code instalat cu installerul oficial, logat cu același cont, pornit o dată în folder, cu „trust” acceptat.

### 1. Uneltele

Calea scurtă: `/setup laptop` în Claude Code. Dă raportul, cere confirmarea, instalează prin winget și dă verdictul READY / NOT READY. Scriptul instalează acum Node 24 și `dotnet-ef` 10.x (corectat pe 11 dec).

Echivalentul manual, în PowerShell:

```powershell
winget install --id Git.Git --exact
winget install --id Microsoft.DotNet.SDK.10 --exact
winget install --id OpenJS.NodeJS.24 --exact
winget install --id Google.PlatformTools --exact
winget install --id Genymobile.scrcpy --exact
winget install --id Tailscale.Tailscale --exact
winget install --id GitHub.cli --exact
dotnet tool install --global dotnet-ef --version "10.*"
```

- **Node**: pachetul `OpenJS.NodeJS.24`, nu `OpenJS.NodeJS.LTS`, care aduce acum Node 26.
- **Chrome** și **AnyDesk**: doar dacă lipsesc (`Google.Chrome`, `AnyDesk.AnyDesk`).
- **VLC** (`VideoLAN.VLC`): pentru filmele de pitch, pe ecran complet.
- **VS Code** (`Microsoft.VisualStudioCode`): opțional.

Verificare după instalare, într-un terminal nou: `dotnet --version` începe cu `10.0`, `node -v` începe cu `v24`, `adb version` arată `1.0.41`.

### 2. Conturi

- **Tailscale**: logare cu același cont ca pe PC. `tailscale status` trebuie să arate `razvan-pc`, iar `tailscale ping razvan-pc` să răspundă.
- **GitHub**: `gh auth login`, ca laptopul să poată clona repo-ul privat pe 12 dec, după `/start`.
- **Git**: `git config --global user.name` și `user.email` setate.

### 3. Telefonul (Android, pe USB la laptop)

- Pe telefon: opțiunile de dezvoltator și *USB debugging* pornite; la prima conectare se acceptă cheia RSA.
- `adb devices` arată telefonul ca `device`. Dacă nu apare un Samsung, se instalează driverul USB Samsung.
- `scrcpy` pornește oglindirea.
- În Chrome pe laptop, `chrome://inspect` arată paginile deschise în Chrome pe telefon.
- **Blocantul nr. 1 din `STARE.md`**, pe telefonul de demo (S24): „Google Play Services for AR” instalat din Play Store și „Hit Test” de pe https://immersive-web.github.io/webxr-samples/ cu obiecte care rămân pe podea când te miști.

### 4. Testul de rețea

Laptopul pe rețeaua hotelului sau pe hotspot → AnyDesk pe PC → 30 de minute de lucru real (VS Code + Claude Code). Se notează cât de mare e lag-ul. E blocantul nr. 5 din `STARE.md`.

### 5. Opțional: proba punții adb (varianta 2 de depanare)

Decizia din 11 dec: depanarea telefonului se bazează pe **varianta 1** (aplicația își trimite singură erorile la server, iar owner-ul vede consola în `chrome://inspect` pe laptop). Varianta 2 e un bonus și intră în plan **doar dacă proba de mai jos reușește**. Nu e testată. Limită de timp: 30 de minute.

Condiție: **OpenSSH Server instalat și pornit pe PC** (la scrierea acestui fișier lipsea) și Tailscale logat pe ambele mașini.

1. Pe PC: `adb kill-server` (portul 5037 trebuie să fie liber).
2. Pe laptop, cu telefonul pe USB: `adb devices` arată telefonul.
3. Pe laptop, într-un terminal care rămâne deschis:
   ```powershell
   ssh -N -R 5037:127.0.0.1:5037 Razvan@razvan-pc
   ```
   Parola e cea a contului Windows de pe PC (parola, nu PIN-ul).
4. Pe PC: `adb devices` trebuie să arate telefonul legat la laptop.
5. Pe PC: `adb exec-out screencap -p > captura.png` trebuie să dea o captură validă a ecranului telefonului.

Reușită = pașii 4 și 5 merg și după 10 minute, cu telefonul pe date mobile. Dacă nu merge în 30 de minute, rămâne varianta 1 și nu se mai insistă.

## Ce se raportează înapoi pe PC

- Verdictul `/setup laptop` (READY sau ce blocante au rămas).
- Tailscale: laptopul vede `razvan-pc`, da sau nu.
- Telefonul: `adb devices`, `scrcpy`, `chrome://inspect`, „Hit Test” pe S24.
- Lag-ul AnyDesk pe rețeaua hotelului și pe hotspot.
- Proba punții adb: reușită, eșuată sau nefăcută.
