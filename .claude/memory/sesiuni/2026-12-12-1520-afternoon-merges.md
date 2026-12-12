# 12 dec 2026, 11:30 → 15:20: după-amiaza fork-urilor (rolul A, sesiunea coordonatorului)

## Ce s-a construit (toate pe `main`, puse pe demo; 259 de teste trec la `5028c6b`)

- **Lumea:**
  - festivalul e la Halo Events Center, cu zona „Aleea centrală”;
  - `POST /api/admin/festival/move` mută perimetrul, zonele, resursele, anunțurile și pozițiile din drafturi (`b5bf279`, `555cd64`);
  - formularea „Partener” peste tot.
- **Organizator:**
  - complet responsive;
  - aceeași hartă MapLibre ca participantul (`f4fe088`), cu Google Maps scos (`176a843`);
  - anunțuri;
  - cufere cu oră, limită și premiu;
  - tabul „Festivalieri” (`1005097`);
  - misiune scrisă de organizator (`fbbfcfe`);
  - zone cu degetul (`382366f`) și protecțiile lor (`1136c58`);
  - Game Master pe telefon.
- **Participant:**
  - figurina 3D cu săgeată pe hartă (`90da0dd`);
  - harta e doar de privit, cu „Du-mă acolo”;
  - dueluri cu obiecte;
  - schimb pe premii cu QR;
  - regula AR de 1–2 m (`ff66eb0`) și ieșirile ei sigure (`6f415ae`);
  - `?fara-ar` (`e90ca32`);
  - camera arată și personajul cel mai apropiat (`93e707a`);
  - harta cu urmărire și ghidare (`5028c6b`);
  - Mira și Leo ca modele 3D (peer, `6186ff1`).
- **Misiuni:** prezență, limita „primii N”, schema finală pentru seria de dueluri și pași (`69ce63b`).

## Defecte găsite și reparate

- **P0 (`bf-invariants-qa`):** un duel cu miza voucherul S3, câștigat de cineva care avea deja voucherul aceluiași quest, se bloca pentru totdeauna. Cauza: UNIQUE `PrizeGrants(QuestId, PlayerId)` la transfer. Indexul a devenit ne-unic; plata unică rămâne păzită de rândurile UNIQUE de completion și de jetoane (`81d60e5`, cu test).
- **P2:** o întrebare editată în timpul duelului îi judeca diferit pe cei doi jucători. Acum răspunde 409 `QuestionInUse` (`81d60e5`).
- **Mutarea festivalului** rulează într-o tranzacție (`81d60e5`).
- **Cardul quest-ului** spunea „nu mai era pe stoc” după ce premiul fusese pierdut la duel; acum citește din `QuestCompletion.PrizeKey`. Dublu-tap la „Scrie o misiune” dădea 500 sau două drafturi. Zone key netrimat. Aprobarea citea zonele înaintea tranzacției. Toate reparate în fork-ul Game Master (`ec09130`).
- **Zone:**
  - Z1: pornirea unei zone interzise peste un cufăr;
  - Z6: oprirea unei zone cu lucruri în ea;
  - Z7: editările care strică S1–S3;
  - Z5: FK-ul `Spawn→Zone` era CASCADE;
  - Z2/Z3: lipseau tranzacțiile.

  Toate refuzate sau reparate, cu teste (`e80e6b8`).
- **Camera** nu arăta personajele cât timp exista vreun cufăr neluat: le sorta mereu după obiecte (`93e707a`).
- **`bf-xr-specialist`:** P1–P5, adică drumul AR obligatoriu, netestat și cu căi fără ieșire (partea 3D picată, podea negăsită, camera care nu revine, dialogul NPC închis la un pas înapoi). Întâi a intrat întrerupătorul `?fara-ar`, apoi reparațiile (`6f415ae`).
- **Personajul pus de owner a „dispărut”:** la 14:38 am pornit demo-ul cu date noi (schemă schimbată), iar asta i-a șters și personajul, și mutarea festivalului. Lecția: anunți înainte și strângi schimbările de schemă (fork-ul face întâi un safe point cu schema finală).

## Decizii

Sunt în `STARE.md`: catalogul de misiuni cu „primii N”, insigna „premiu”, pașii din GPS, seria de dueluri cu adversari diferiți, protecția S1–S3 la editarea zonelor.

## Ce n-a mers sau a rămas deschis

- Harta 3D cade pe „Hartă simplă” după 5 s fără primul cadru (văzut pe build-ul demo). Reparația e la fork-ul hărții.
- Nimic de după felia 2 nu e confirmat pe un telefon real.
- Întrebarea despre miza din obiecte (invariantul 9 din `CLAUDE.md`) n-a primit încă răspuns de la owner.
- Fork-ul „organizer extras” a ajuns la limita de 200 de pași, a fost reluat și a terminat. Recomandare: fork-uri mai mici.
