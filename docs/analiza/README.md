# BeyondFest — analiză pre-hackathon

**Data:** 7 decembrie 2026 · **Eveniment:** HACKSTAGE 2026, 12–13 decembrie, București
**Surse citite:** `W:\BeyondFest_Claude_Code_Planning_v2.zip` (CLAUDE.md, README, docs 01–15), regulamentul oficial https://hackstage.ai/rules (verificat azi), pagina de prețuri ngrok, repo-ul `Razvan1997/RGScreens` (clonat doar pentru design).
**Status:** doar analiză. Nu există cod, scaffolding sau asset-uri, așa cum cer CLAUDE.md și Art. 5.2 din regulament.

## Pe scurt

1. **Ai 12 ore de lucru, nu 24.** Art. 2.2 fixează construcția pe 12 dec, 10:00–22:00. Art. 12.5 închide locația 22:00–09:00 și nu poți rămâne acolo. Pe 13 dec, 10:00–11:00 e predarea. Planifică pe 12 ore efective (vezi `03-plan-12h-si-taieri.md`).
2. **Laptopul cu 8 GB RAM merge doar cu un stack fără Unity.** Cu Unity + build Android, nu. Cu stack-ul web recomandat mai jos (.NET + React + Chrome), 8 GB RAM e strâmt dar funcțional. Recomandarea: **lucru remote pe PC-ul cu 32 GB RAM, iar laptopul pregătit ca fallback complet.** AnyDesk păstrează-l, dar ca rezervă: pentru cod e mai rezistent un canal text (SSH/VS Code Remote prin Tailscale). Detalii în `01-hardware-si-remote.md`.
3. **Stack-ul e bun, cu o singură schimbare majoră: renunță la Unity pentru aplicația participantului.** Folosește o aplicație web React cu **WebXR (Chrome pe Android, bazat pe ARCore)**. E AR real cu detectare de suprafețe și HUD HTML peste cameră, fără APK, fără Gradle și fără Unity Editor. O servește același server .NET, prin același URL HTTPS. Al doilea jucător (browser) devine *aceeași aplicație*, fără AR. Unity rămâne opțiune doar dacă cineva din echipă a mai livrat un APK cu AR Foundation. Detalii în `02-stack-recomandat.md`.
   **⚠️ Actualizare: telefonul tău e un iPhone 13, care nu suportă WebXR AR** (testat). De pe Windows nu poți face nici build iOS, iar scrcpy nu merge cu iPhone. Recomandare: **fă rost de un telefon Android cu ARCore** pentru demo, iar iPhone-ul devine jucătorul 2 (duel între două telefoane). Rezerva pentru iPhone: cameră + giroscop + AR Quick Look prin `<model-viewer>`. Detalii în doc 02.
4. **Design:** ia din RGScreens *limbajul vizual* (grafit închis, accent lime `#cdf551`, Inter, carduri rotunjite, bottom sheets), **nu** fișierele CSS. Art. 5.2 interzice codul scris de tine înainte de eveniment, chiar și open-source. Am descris sistemul ca „schiță de design”, ceea ce e permis. Vezi `04-design-din-RGScreens.md`.
5. **Trimite azi, în scris, întrebări organizatorului** (hello@hackstage.ai): lucrul remote pe PC-ul de acasă, ngrok, telefonul pe rețea și schimbarea categoriei. Regulamentul nu menționează lucrul remote, dar Art. 5.2 cere ca „toată munca la proiect” să se facă „în timpul Evenimentului”. Lista e în `05-intrebari-si-decizii.md`.

## Fișiere

| Fișier | Conținut |
|---|---|
| `01-hardware-si-remote.md` | 8 GB vs remote, AnyDesk vs alternative, tunel (ngrok/Cloudflare), telefonul și rețeaua |
| `02-stack-recomandat.md` | Verdict pe fiecare componentă din stack, comparație Unity vs WebXR, AI runtime |
| `03-plan-12h-si-taieri.md` | Plan orar pentru 12 h, primul milestone, ce tai și în ce ordine |
| `04-design-din-RGScreens.md` | Token-uri vizuale extrase (culori, tipografie, componente) adaptate pentru admin și HUD AR |
| `05-intrebari-si-decizii.md` | Întrebări pentru organizator, decizii pe care le iei tu, registru de decizii |
| `06-ai-game-master-demo.md` | AI Game Master în mod demo: scenariile S1–S4 cu prompturile exacte, fluxul de demo, textul de pitch și Q&A |
| `07-prezentare-motion.md` | Prezentarea finală: filme de motion design după RGScreens `world-launch` (motor propriu, filme pe bătăi, capturi reale), drumurile A/B pentru motor (Art. 5.2), cele 3 scenarii, capturile, orarul și rezervele |
| `08-resurse-3d.md` | Resursele 3D din AR: lista pe chei de asset, stilul, limitele pentru telefon, metodele (procedural în R3F, NPC CC0 cu acord, fără Claude Design și fără AI 3D), verificarea și orarul |
| `10-premii-si-sponsori.md` | Premiile reale și sponsorii: ideea într-o propoziție, cine cu cine lucrează (clientul e organizatorul), obiecte de joc față de premii, drumul unui premiu, regulile, ce se arată în demo și cum se spune în pitch |
| `09-harti-zone-si-proximitate.md` | Ce învățăm din BoardApi (alt proiect al echipei, doar principii, fără cod): zonele festivalului ca poligoane, verificarea „punct în zonă” pe server, detecția de apropiere, ce nu luăm și capcanele |
