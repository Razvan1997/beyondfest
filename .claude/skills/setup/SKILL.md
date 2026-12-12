---
name: setup
description: Pregătește o mașină pentru BeyondFest — PC-ul de acasă (implicit) sau laptopul de concurs. Verifică uneltele, conturile și setările, instalează ce lipsește prin winget după confirmarea owner-ului și dă un verdict READY / NOT READY. Nu creează niciun cod de proiect.
argument-hint: "[pc|laptop]  (gol = pc)"
disable-model-invocation: true
allowed-tools:
  - "PowerShell(powershell -NoProfile -ExecutionPolicy Bypass -File *)"
  - Read
---

# /setup — mașina pregătită, fără cod de proiect

Argument: **$ARGUMENTS** (gol = `pc`). Ținte:
- `pc`: stația de lucru de acasă (32 GB RAM). Aici rulează Claude Code, serverul, baza de date și tunelul.
- `laptop`: laptopul de concurs (8 GB RAM). Client remote (AnyDesk/Tailscale), oglindirea telefonului (scrcpy/adb) și **fallback complet** (.NET + Node pentru rulare locală).

**Limita fazei PRE-EVENT:** comanda instalează doar unelte generale și setări de sistem. **Nu** rulează `dotnet new`, `npm create`, nu instalează pachete de proiect și nu scrie cod. Art. 5.2: produsul se construiește doar în timpul evenimentului.

## Pași

1. **Raport (nu schimbă nimic):**
   ```
   powershell -NoProfile -ExecutionPolicy Bypass -File "${CLAUDE_SKILL_DIR}/scripts/setup-machine.ps1" -Target <pc|laptop>
   ```
   Ultima linie e `SETUP_SUMMARY {json}`: `ready`, `blockers`, `missing`.

2. **Explică owner-ului raportul, în română**, scurt: ce e OK, ce lipsește și ce e blocant. Explică de ce contează fiecare blocant (de exemplu „fără adb nu poți oglindi telefonul pe proiector”).

3. **Cere confirmarea** înainte de instalare, cu AskUserQuestion: „Instalez prin winget: <lista>? Pe `pc` se dezactivează și sleep și hibernare pe alimentare.” Instalarea de software e o acțiune pe sistem, deci nu o faci fără „da”.

4. **Instalare** (doar după confirmare):
   ```
   powershell -NoProfile -ExecutionPolicy Bypass -File "${CLAUDE_SKILL_DIR}/scripts/setup-machine.ps1" -Target <pc|laptop> -Install
   ```
   Dacă un pachet winget eșuează, rulezi `winget search <nume>` și îi propui owner-ului ID-ul corect. Nu ghicești. Unele instalări cer UAC: owner-ul trebuie să accepte fereastra pe ecran.

5. **Re-rulează raportul** (pasul 1) și arată verdictul final.

6. **Pașii manuali**, ca listă de bifat pentru owner (scriptul nu îi poate face):
   - `pc`: Windows Update → *Pause updates* până după 13 dec; Ethernet dacă e posibil; AnyDesk cu *Unattended Access*, parolă puternică și 2FA; Tailscale logat; `ngrok config add-authtoken <token>` (sau contul Cloudflare); `gh auth login` (necesar ca `/start` să creeze repo-ul privat); folderul `BeyondFest` **copiat** pe PC (repo-ul git se creează abia la `/start`); o dată, Claude Code pornit interactiv în folder, cu „trust” acceptat (altfel permisiunile din `.claude/settings.json` sunt ignorate). **Nu e nevoie de cheie AI**: Game Master-ul rulează în mod demo.
   - `pc`, **accesul colegului**: AnyDesk arată un singur ecran, deci doi oameni nu pot lucra simultan pe același desktop. Pentru al doilea om: Settings → System → Optional features → **OpenSSH Server** (cere admin), serviciul `sshd` pornit automat, apoi colegul intră din VS Code **Remote-SSH** prin Tailscale (`ssh <user>@<pc-tailscale-name>`). Fiecare rulează propriul Claude Code în terminal, în același repo, pe zona lui de foldere.
   - `laptop`: AnyDesk + Tailscale cu același cont; telefonul de demo (Samsung S24) cu *USB debugging*; `adb devices` arată telefonul; `scrcpy` pornește oglindirea; .NET și Node instalate pentru fallback (repo-ul se clonează pe laptop după `/start`, pe 12 dec).
   - **Prezentarea** (doc 07, filme de motion design): pe PC, `ffmpeg` (scriptul îl verifică) și Chrome; pentru **drumul A** (doar dacă organizatorul aprobă motorul RGScreens ca unealtă externă), clona RGScreens cu branch-ul `world-launch` și `pnpm install` în `server/`; pe laptop, `scrcpy` funcțional (cu el se filmează telefonul) și un player video (VLC) pentru filmele pitch-ului, pe ecran complet. Verifică dacă proiectorul sălii are HDMI și dacă ai un clicker cu `PageDown`. Unealta de decupare din Windows 11 (Snipping Tool → Record) pornește pe PC.
   - **Resursele 3D** (doc 08): nimic obligatoriu (se fac în cod). Blender doar dacă owner-ul vrea cufărul mai fin, și numai cu acordul lui (`winget install BlenderFoundation.Blender`).
   - Telefonul de demo: în Play Store, „Google Play Services for AR” instalat; „Hit Test” de pe https://immersive-web.github.io/webxr-samples/ cu obiecte care rămân pe podea când te miști.
   - **Testul de rețea**: laptopul pe hotspot-ul de pe telefon → AnyDesk sau Tailscale pe PC → 30 de minute de lucru real (VS Code + Claude Code). Notează cât de mare e lag-ul.

7. **Actualizează `.claude/memory/STARE.md`**: în „Așteaptă”, marchează rezultatul pentru această mașină (READY sau ce blocante au rămas), cu data. Nu schimbi linia `Faza:`.

## Reguli

- Nu afișezi și nu scrii niciodată valori de secrete (chei API, token ngrok, parole). Scriptul raportează doar prezența lor.
- Dacă owner-ul rulează `/setup` pe 12 dec după 10:00, îi amintești că pentru construcție comanda e `/start`.
