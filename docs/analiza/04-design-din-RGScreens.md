# 04 — Limbaj vizual preluat din RGScreens

Sursa: `github.com/Razvan1997/RGScreens`, fișierele `studio/src/styles.css` (`:root`) și `mobile/src/styles.css`.
Stack-ul RGScreens: monorepo pnpm, server NestJS + Prisma, `studio` (admin) și `mobile` (PWA) pe React 19 + Vite, **CSS scris manual cu variabile**, fără Tailwind sau bibliotecă de componente. Fontul e Inter. Au și o variantă de temă deschisă.

> ⚠️ **Regulament, Art. 5.2:** „Nu poate fi folosit codul dezvoltat de participanți înainte de Eveniment pentru provocarea aleasă, chiar dacă a fost publicat ca open-source.” **Nu copia fișierele CSS sau componentele din RGScreens.** Valorile de mai jos sunt o *schiță de design* (culori, proporții, tipare), ceea ce e permis („ideea, schițe și cercetări preliminare”). Codul se scrie din nou în timpul evenimentului. Dacă vrei siguranță totală, întreabă organizatorul (doc 05).

## Paletă (temă întunecată)

| Rol | Valoare RGScreens | Folosire în BeyondFest |
|---|---|---|
| Fundal app | `#0c0d11` (mobile), `#17181d` (studio) | Fundal admin și ecrane non-AR |
| Fundal adânc | `#0e0f13` | Zona hărții din admin |
| Suprafață 1 / 2 / 3 | `#15171d` → `#1e2026` / `#272931` / `#2f323b` | Carduri, panouri, input-uri |
| Bordură | `rgba(255,255,255,0.11)`, puternică `0.26` | |
| Text | `#edeff3`; secundar `rgba(237,239,243,0.62)`; șters `0.40` | |
| **Accent** | **`#cdf551` (lime)**, hover `#dbff77`, cerneală pe accent `#14150f`, fundal accent `rgba(205,245,81,0.14)` | Butoane principale, selecție, chenarul elementului activ |
| OK / pericol / atenție | `#4ade80` / `#f87171` / `#e0a800` | Status spawn, erori, „nesalvat” |
| Umbră panou | `0 20px 50px rgba(0,0,0,0.55)` | Panouri plutitoare și HUD |

**Adăugiri specifice BeyondFest**, care respectă regula RGScreens „o culoare = un sens”:
- **Auriu pentru avere:** `#ffd43b`. RGScreens îl folosește deja pentru tipul „ceas”, ca hartă de tipuri.
- **Culori de tip pe hartă:** cufăr = auriu `#ffd43b`, NPC = violet `#b197fc`, zonă/scenă = cyan `#38d9a9`, colecționabil direct = albastru `#4dabf7`. Accentul lime rămâne **doar** pentru selecție și acțiune, ca în RGScreens.
- Planul tău (doc 02) propunea violet/cyan ca accent. Recomand lime-ul RGScreens ca accent de acțiune și violet/cyan doar ca tipuri de obiect. Ai continuitate de brand (RG Digital Technologies), iar lime-ul se vede bine peste imaginea camerei afară.

## Tipografie și forme

- Inter (variabil); body 15px/1,4; titluri 700–800; nickname 16–19px, 800.
- Raze: input-uri și butoane 12px, carduri 14–16px, bottom sheet `22px 22px 0 0`, insigne 20px (pastilă).
- Ținte de atingere ≥ 44px; padding pe butoane de 15–16px.
- `env(safe-area-inset-*)` pe toate marginile (RGScreens face deja asta în `mobile`).

## Sistemul de componente al studio-ului RGScreens (pentru admin)

Măsurat din `studio/src/styles.css` (7 dec 2026). Valorile se refac în tema shadcn/Tailwind, nu se copiază CSS-ul.

| Element | RGScreens | În BeyondFest admin |
|---|---|---|
| Topbar | înălțime 54px, padding 0 20px, bordură jos, fundal `--surface`; „crumb” 11px, 700, uppercase, letter-spacing 0.08em, `--muted`; acțiunile aliniate la dreapta | Bara de sus: „BeyondFest · <festival>”, starea tunelului, butonul „Publică” |
| Conținut | padding 20px, scroll pe zona de conținut | La fel |
| Buton | padding 8px 14px, rază 10px, bordură `--border-strong`, fundal `--surface`, 600; hover `--surface-2`; tranziție 0.15s | `Button` variant `outline` |
| Buton principal | fundal lime `--accent`, text `--accent-ink`, hover `#dbff77` | `Button` default |
| Buton pericol | `#ef476f`, text alb | Ștergere sau dezactivare spawn |
| Input / select | fundal `--surface-2`, bordură `--border`, rază 10px, padding 9px 12px; focus = bordură lime | `Input`, `Select` |
| Control segmentat | container `--surface-2` cu padding 3px și rază 10px; elementul ales are fundal lime, rază 7px, 12px 600 | Tipul de resursă: Cufăr / Colecționabil / NPC; filtrele hărții |
| Chip-uri | pastilă (rază 999px), padding 6px 14px, 12,5px 600; activ = lime | Filtre rapide, etichete de stare |
| Card / panou | rază 14px, bordură `--border`, fundal `--surface`; panou cu padding 18px 20px | Cardurile din sidebar, panoul AI |
| Secțiune de panou | padding 14px, bordură jos; etichetă 10,5px, 700, uppercase, letter-spacing 0.08em, `--muted` | Grupurile de proprietăți ale spawn-ului selectat |
| Statistică | rază 14px, padding 11px 16px, min. 150px | Metricile (acceptări, finalizări, colectări) |
| Cifre | **JetBrains Mono** pentru valori numerice | Avere, metrici, cronometre |
| Mișcare | tranziții scurte 0.12–0.15s pe bordură și fundal; fără animații lungi | La fel |

**Scara tipografică.** Studio-ul e dens: cel mai des 11–13,5px, greutăți 600/700. Pentru admin pe proiectorul juriului, tot sistemul urcă cu un pas: text de bază 14px, etichete 12px, cifrele metricilor 28–32px. Raporturile rămân aceleași.

**Raze.** Cele mai folosite sunt 8, 10 și 12px pentru controale, 14px pentru carduri și panouri, și pastila de 999px. În shadcn: `--radius: 0.625rem` (10px), cu cardurile la 14px.

## Tipare de componente de refolosit ca idee

| Tipar RGScreens | Echivalent BeyondFest |
|---|---|
| Ecran de login centrat, logo + input + buton lime | Join festival: cod eveniment + nickname |
| Listă de carduri (miniatură, nume, subtitlu, chevron) cu punct de status verde/roșu | Inventar, jurnal de quest-uri, listă de jucători pentru duel |
| **Bottom sheet** cu mâner, scrim `rgba(0,0,0,0.6)`, animație de urcare de 0,2 s | Dialog NPC, detalii cufăr, inventar, rezultat duel. Lasă camera vizibilă sus |
| Opțiune selectată = chenar lime + pastilă „acum” | Opțiunile din creatorul de avatar |
| Studio: panouri laterale, umbre de panou, culori pe tip de obiect | Admin: hartă în centru, sidebar cu catalogul, panou AI în dreapta |

## HUD peste camera AR

Imaginea camerei e fundalul, deci panourile trebuie să fie **translucide**:
- Panouri HUD: `rgba(12,13,17,0.55)` + `backdrop-filter: blur(12px)` + bordura `rgba(255,255,255,0.11)`.
- Text cu umbră ușoară pentru contrast afară.
- Așezare (doc 02): sus-stânga avatar + nickname; sus-dreapta avere (auriu); colț mini-hartă; margine dreaptă butoane rotunde (inventar, quest-uri, duel, clasament); jos un singur buton mare de acțiune lime („Deschide”, „Vorbește”).
- Respectă `prefers-reduced-motion` și lasă centrul ecranului liber.

## Pentru implementare (în ziua concursului)

Dacă folosiți shadcn/ui, puneți valorile de mai sus ca variabile CSS ale temei (`--background`, `--card`, `--primary` = lime, `--primary-foreground` = `#14150f`, `--destructive`, `--border`, `--radius: 0.75rem`) și setați tema întunecată ca implicită. Așa componentele gata făcute arată „ca RGScreens” fără să copiați cod.
