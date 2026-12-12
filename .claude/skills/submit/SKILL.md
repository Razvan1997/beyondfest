---
name: submit
description: Pregătește predarea BeyondFest (13 dec, 10:00–11:00) — README de proiect (ce face, stack, rulare, cont demo fără secrete, limitări cunoscute), licențe complete, declarația AI, verificarea că niciun secret nu e în repo, accesul juriului la repo și lista de linkuri de predat. Doar în faza BUILD.
argument-hint: "(fără argumente)"
disable-model-invocation: true
---

# /submit — predarea, fără surprize

**Poarta:** doar în `Faza: BUILD`. Verifică instrucțiunile de predare primite de la organizator (cere-i owner-ului textul sau linkul, dacă nu e în STARE.md). Ele au prioritate față de lista de mai jos.

1. **Secrete**: caută în tot repo-ul și în istoric pattern-uri de chei (`sk-`, `ANTHROPIC_API_KEY=`, `OPENAI_API_KEY=`, `authtoken`, `Password=`, connection strings cu parole). `git log -p` pe fișierele de configurare. Dacă găsești ceva: oprește-te, spune-i owner-ului, rotește cheia, iar curățarea istoricului se face doar cu acordul lui.
2. **`README.md`** la rădăcină (în engleză):
   - BeyondFest într-un paragraf + capturi reale;
   - ce merge efectiv (lista din ultimul `/release`) și **limitările cunoscute** (AR local fără ancore geospațiale, GPS aproximativ, ce e simulat și etichetat, ce nu s-a implementat);
   - stack + arhitectură (o diagramă text);
   - rularea locală (pași exacți, variabile de mediu **fără valori**) și rularea release-ului;
   - contul demo (cod eveniment, cum intri ca admin fără să publici parola) și linkurile;
   - echipa: RG Digital Technologies.
3. **`docs/build/LICENSES.md`** complet: pachetele (din `*.csproj` și `client/package.json`, cu licențele lor) + fiecare model, icon sau sunet cu sursa și licența. Atribuirile CC-BY apar și în aplicație, dacă licența o cere.
4. **`docs/build/AI-DISCLOSURE.md`** complet: Claude Code (ce a generat sau asistat, pe felii), furnizorul AI de runtime și datele trimise. Mențiunea că `.claude/`, `docs/planning/` și `docs/analiza/` sunt pregătiri dinainte (planificare și configurare de unelte, nu cod de produs).
5. **Repo**: totul comis și push-uit; tag `submission`; accesul juriului (adaugi conturile cerute de organizator ca colaboratori sau urmezi instrucțiunea lor). Un URL ngrok temporar **nu** e suficient ca livrabil.
6. **Lista de predare** în `docs/build/SUBMISSION.md`: linkul repo, commit-ul sau tag-ul, linkul demo (dacă e cerut), video (dacă e cerut și permis), membrii echipei. O arăți owner-ului, care predă.
