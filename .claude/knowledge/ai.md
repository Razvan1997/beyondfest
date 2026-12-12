# Lecții — AI Game Master (bf-ai-gamemaster)

- [pre-event 7 dec] Decizie owner: fără model AI la runtime. `ScriptedQuestGenerator` + scenariile S1–S4 din `docs/analiza/06-ai-game-master-demo.md`. Insigna „Mod demo” e obligatorie în UI și în pitch.
- [pre-event] Drafturile scriptate trec prin ACELAȘI `QuestDraftValidator` ca un draft AI: S4 (buget depășit + zonă neautorizată) demonstrează gardul de siguranță live.
- [pre-event] Orele spectacolelor din seed se aliniază cu ora demo-ului, altfel S1 iese din fereastra concertului și e respins pe scenă. Se verifică în dimineața demo-ului.
- [pre-event 9 dec] Decizie owner: S1 e quest de colectare (2 teancuri de monede în zona Discovery Stage), ca M3 să se poată închide cu progresul de colectare din P0. Prezența e S1b (P1); chip-ul ei apare doar dacă serverul suportă `attend`.
- [pre-event 9 dec] „Zonă autorizată” din validator e o verificare geometrică: pozițiile din draft trebuie să fie în poligonul zonei și în nicio zonă interzisă (doc 09, D19). S4 pică pe zona `backstage`, care e interzisă.
- [pre-event] Același scenariu → același draft (determinist). Textul liber primește răspunsul onest „doar scenarii pregătite”, nu o potrivire aproximativă.
