# Baza de cunoștințe a agenților (auto-învățare)

Fiecare agent din `.claude/agents/` are aici UN fișier de lecții pe domeniul lui. Regulile:

1. **La începutul oricărei sarcini**, agentul își citește fișierul și aplică lecțiile.
2. **La finalul sarcinii**, agentul propune lecțiile noi **reutilizabile** (nu jurnal de activitate): o linie per lecție, formulată ca regulă acționabilă, cu data și ora. Agenții nu au drept de scriere, deci asistentul principal le scrie.
3. **Maximum ~20 de lecții per fișier**: la depășire, ce s-a perimat se șterge sau se contopește. O lecție contrazisă de owner se corectează imediat.
4. O lecție confirmată de mai multe ori se promovează în `CLAUDE.md` sau în agentul însuși.
5. Lecțiile marcate `[pre-event]` sunt cercetare făcută înainte de concurs (permisă: „cercetări preliminare”, Art. 5.2). Se verifică pe versiunile instalate efectiv.

Maparea agent → fișier: architect→`architecture.md` · contract-guardian→`contract.md` · invariants-qa→`qa.md` · xr-specialist→`xr.md` · ai-gamemaster→`ai.md` · ui-designer→`ui.md` · demo-director→`demo.md` · research→`research.md` · motion-designer→`motion.md` · 3d-artist→`3d.md` (singurii agenți cu drept de scriere: motion-designer doar în `pitch/`, 3d-artist doar în `client/src/play/models/`, `client/public/models/`, `tools/models/`; fiecare și în fișierul lui de lecții). Asistentul principal (implementarea feliilor) → `implementation.md`.
