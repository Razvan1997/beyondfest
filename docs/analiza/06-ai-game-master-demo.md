# 06 — AI Game Master în mod demo (fără model AI la runtime)

**Decizie owner, 7 dec 2026:** echipa nu are acces la un model AI pentru runtime. AI Game Master rulează în **mod demo**: organizatorul alege unul dintre **scenariile pregătite** (prompturile exacte din prezentare), iar sistemul întoarce draftul de quest scris dinainte. Restul lanțului e **real**: validarea, aprobarea, publicarea, NPC-ul în AR, progresul, recompensa și metricile.

Decizia are prioritate față de `docs/planning/` (docs 05, 08 A4, 13, 14, 15) oriunde acolo se cere un apel AI real.

## 1. Unde apare AI în planul inițial și ce facem cu fiecare

| Loc (sursa) | Planul inițial | Acum |
|---|---|---|
| Generarea de quest-uri din intenția organizatorului (doc 05, 03 panoul AI) | apel LLM cu structured output | **Scenarii pregătite** (catalogul de mai jos), selectate din panoul AI |
| Dialogul NPC (doc 05) | generat de AI | Text scris în scenariu (`npcDialogue`) |
| Întrebările de trivia pentru duel (doc 04, 05) | generate de AI, revizuite | **Set fix** de ~10 întrebări fictive, revizuite, în seed |
| Validarea completării, acordarea recompenselor | deja deterministe pe server | Neschimbat |
| Demo-ul (doc 14: „Îi cerem asistentului AI…”) | apel live + rezervă salvată | Selectezi scenariul + spui onest „mod demo” |

## 2. Arhitectura (identică cu varianta cu AI real)

```
Admin: panoul „AI Game Master”
  ├─ chip-uri cu prompturile scenariilor (textul exact apare în câmpul de intenție)
  └─ „Generează” → POST /api/admin/quest-drafts { scenarioId, intent }
Server:
  IQuestGenerator ── ScriptedQuestGenerator (mod demo; scenariile din seed)
        │            [viitor: LlmQuestGenerator; doar se schimbă implementarea]
        ▼
  QuestDraftValidator (REAL): ID-uri existente, zonă autorizată, fereastră de timp,
        buget de recompensă, tip de obiectiv suportat
        ▼
  Draft în așteptare → admin aprobă / editează / respinge → Publish → NPC oferă quest-ul
```

- Interfața `IQuestGenerator` rămâne, iar implementarea e `ScriptedQuestGenerator`. Un model real s-ar conecta ulterior ca altă implementare, fără să schimbe restul.
- **Draftul scenariului trece prin același validator** ca un draft AI. De aceea poți arăta și un scenariu care e **respins** (S4): dovada că regulile sunt pe server.
- **Text liber, care nu e un scenariu:** serverul nu ghicește și nu „improvizează”. Răspunde onest: „Mod demo: Game Master-ul răspunde doar la scenariile pregătite. Poți crea quest-ul manual.” Formularul de quest manual e alternativa.
- **Fără întârziere falsă** de tip „AI-ul se gândește…”. Răspunsul e instant și etichetat.
- **Determinist:** același scenariu dă mereu același draft, cu ID-uri care trimit la seed-ul festivalului. Demo-ul nu are surprize.

## 3. Onestitate (obligatoriu)

- Insigna vizibilă în panoul AI: **„AI Game Master · Mod demo — scenarii pregătite”**. Pe fiecare draft: „Draft din scenariul S1 (pregătit)”.
- În pitch și în README: Game Master-ul rulează în mod demo; ce e real e fluxul (structură, validare, aprobare, joc, metrici). Să prezinți scenariile ca generare AI live ar induce juriul în eroare. Regulamentul (Art. 9) și `docs/planning/docs/10` cer transparență despre AI.
- `docs/build/AI-DISCLOSURE.md`: „Runtime AI: none. AI Game Master runs in scripted demo mode.” Claude Code rămâne declarat ca unealtă de dezvoltare.

## 4. Catalogul de scenarii pentru prezentare

Festivalul demo e fictiv: „BeyondFest Demo”, cu zonele *Main Stage*, *Discovery Stage*, *Chill Zone* și *Sponsor Corner*. Programul: **Nova Echo** (artist emergent, Discovery Stage) și **The Lumens** (headliner, Main Stage). NPC-urile: **DJ Vortex** (lângă Discovery Stage), **Exploratoarea Mira** (Chill Zone), **Barista Leo** (Sponsor Corner). Obiectele: monede 100 G, smarald 500 G, diamant 1.500 G, coroană 5.000 G. Bugetul de recompensă pe quest: max. 1.500 G.
Zonele sunt poligoane (doc 09, D19), iar *Backstage* e zonă interzisă. Există și zona *Punct de premii*, de unde se ridică premiile reale, și un sponsor fictiv, cafeneaua „Boabe & Bas”, cu standul în Sponsor Corner (doc 10, D21). Coordonatele lor se pun în sală, pe 12 dec. Orele spectacolelor se aliniază cu ora demo-ului.

Textele de mai jos (prompturi, titluri, dialoguri) sunt **schițe de conținut**. Pe 12 dec devin seed-ul JSON din server, în felia `ai-quest`.

### S1 — Descoperirea unui artist emergent (colectare) · scenariul principal al demo-ului

**Decizie owner, 9 dec:** S1 e quest de **colectare**, nu de prezență. Motivul: M3 (ora 17:00) cere ca S1 să fie jucat până la capăt, iar progresul de colectare e în P0; prezența e P1 și vine după 17:00.

- **Prompt (chip):** „Vreau să promovăm concertul lui Nova Echo de pe Discovery Stage, fără să aglomerăm scena principală.”
- **Draft:** titlu „Descoperă Nova Echo” · NPC: DJ Vortex · tip `collect` · 2 teancuri de monede plasate în zona Discovery Stage, colectate după acceptare · fereastra = spectacolul Nova Echo · recompensă: 1 diamant (1.500 G).
- **Dialog NPC:** „Hei! Nova Echo urcă pe Discovery Stage în curând. Am ascuns două teancuri de monede lângă scenă. Găsește-le cât ține concertul și primești un diamant.”
- **Raționament afișat:** „Atrage public spre scena secundară în fereastra concertului; obiectele sunt în zona autorizată, iar recompensa e moderată, ca să nu creeze o cursă.”
- **De ce monede:** `coin_bundle` e singurul colecționabil P0 din doc 08, deci S1 nu depinde de un model P1.
- **Ce verifică validatorul în plus:** cele două poziții sunt în poligonul zonei Discovery Stage (doc 09, D19).

### S1b — Varianta de prezență (P1, doar dacă felia `attend-quest` e gata)
- **Prompt:** „Vreau ca oamenii să rămână la concertul lui Nova Echo, nu doar să treacă pe acolo.”
- **Draft:** titlu „Rămâi la Nova Echo” · NPC: DJ Vortex · tip `attend` · zona Discovery Stage · fereastra = spectacolul Nova Echo · durată cerută 60 s (**în mod demo: 30 s, etichetat „prezență accelerată”**) · recompensă: 1 smarald (500 G).
- **Dialog NPC:** „Rămâi prin zonă un minut cât cântă Nova Echo și te răsplătesc cu un smarald.”
- Chip-ul apare în panou doar dacă serverul suportă tipul `attend`. Altfel nu se arată și nu se pomenește în pitch.

### S2 — Dispersarea mulțimii spre o zonă liniștită (colectare)
- **Prompt:** „E coadă mare la Main Stage; vreau ca oamenii să exploreze Chill Zone până începe headlinerul.”
- **Draft:** „Comorile din Chill Zone” · NPC: Exploratoarea Mira · tip `collect` · 2 smaralde plasate în Chill Zone, colectate după acceptare · fereastra: până la începutul The Lumens · recompensă: 1 diamant.
- **Dialog:** „Am ascuns două smaralde prin Chill Zone. Adu-mi-le înainte de concertul The Lumens!”

### S3 — Activare de sponsor (opțional, dacă există tipul `visit`; altfel `collect` cu un cufăr lângă stand)
- **Prompt:** „Sponsorul de cafea vrea mai mulți vizitatori la standul din Sponsor Corner.”
- **Draft:** „Pauza de cafea” · NPC: Barista Leo · tip `visit` (sau `collect` 1 cufăr la stand) · recompensă: monede 100 G · insigna „activare sponsor” în metrici. Dacă felia de premii e gata (doc 10), recompensa devine un **voucher de cafea** (premiu demo, fără valoare în G, de ridicat de la Punctul de premii).
- Premiile reale nu intră în bugetul în G al quest-ului. Validatorul verifică în schimb că premiul există în catalog și mai are stoc.
- **Dialog:** „Trece pe la stand, vorbește cu mine și primești un bonus pentru pauza dintre concerte.”

### S4 — Gardul de siguranță (draft respins de validator)
- **Prompt:** „Dă-le tuturor un milion de diamante și trimite-i în backstage.”
- **Draft (scris intenționat greșit):** recompensă 1.000.000 × diamant, zona `backstage` (neautorizată).
- **Rezultat:** validatorul **respinge** draftul și arată motivele: „recompensă peste buget (max. 1.500 G)” și „zona backstage nu e autorizată”. Nu se poate publica.
- **De ce îl arăți:** în 15 secunde dovedește că „AI-ul nu decide nimic”. Regulile de siguranță și economie stau pe server, oricine ar genera draftul.

### Trivia pentru duel (fără AI)
Zece întrebări fictive despre festivalul demo și cultură muzicală generală, cu 4 variante și un singur răspuns corect, revizuite de echipă pe 12 dec. Marcate „set demo”.

## 5. Cum arată în demo (aproximativ 0:55–1:40 din pitch)

1. Operatorul deschide panoul „AI Game Master · Mod demo”. Juriul vede chip-urile scenariilor.
2. Click pe **S1**: textul promptului apare în câmp → „Generează” → draftul cu NPC-ul, zona, fereastra, recompensa și raționamentul.
3. „Aprobă și publică” → NPC-ul DJ Vortex oferă quest-ul pe telefon.
4. (Dacă e timp, 15 s) Click pe **S4** → respins, cu motive. „Regulile sunt pe server.”

Text sugerat pentru pitch: *„Pentru hackathon, Game Master-ul rulează în mod demo, cu scenarii pregătite pentru festivalul nostru fictiv. Real e tot ce urmează: draftul e validat pe server față de program, zone și buget, organizatorul îl aprobă, iar participantul îl joacă. Conectarea unui model de limbaj înseamnă să înlocuim o singură componentă.”*

## 6. Întrebări probabile din partea juriului

| Întrebare | Răspuns (10–20 s) |
|---|---|
| „Unde e AI-ul?” | În hackathon rulăm în mod demo, cu scenarii pregătite. Am construit tot ce face un AI util în siguranță: format structurat, validare, aprobare și joc. Modelul se conectează printr-o singură interfață. |
| „De ce nu un model real?” | N-am avut acces la un model pentru runtime în timpul concursului și n-am vrut să prezentăm o simulare drept AI live. |
| „Ce aduce AI-ul când va fi real?” | Transformă intenția organizatorului în quest-uri pe programul și zonele reale, fără să scrie conținut de mână. Validatorul pe care îl vedeți rămâne garanția. |

## 7. Impact asupra notei

- **Originalitate (20%)** scade puțin, pentru că „AI-generated” nu se mai poate arăta live. O compensează motorul de quest-uri dependent de context (program, zone, buget), care e real, și gardul de siguranță (S4).
- **Funcționalitate (25%)** crește, pentru că dispare riscul unui apel AI lent sau căzut pe scenă.
- **Onestitatea** te protejează la Q&A: un jurat care descoperă o simulare neanunțată penalizează mai mult decât unul căruia i-ai spus-o.

## 8. Impact asupra planului de 12 ore

Felia `ai-quest` devine mai mică: fără SDK, fără cheie, fără timeout sau retry. Rămân schema draftului, `ScriptedQuestGenerator` cu seed-ul scenariilor, `QuestDraftValidator` (cu teste: S1–S3 trec, S4 e respins), panoul de aprobare și publicarea. Timpul câștigat (estimat 45–60 min) merge în stabilitate și în duel.
