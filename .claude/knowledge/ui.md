# Lecții — UI (bf-ui-designer)

- [pre-event] Token-urile vin din `docs/analiza/04-design-din-RGScreens.md`, ca schiță. Codul CSS din RGScreens nu se copiază (Art. 5.2).
- [pre-event] Lime-ul se vede bine peste imaginea camerei afară; panourile HUD translucide + blur păstrează camera vizibilă.
- [build 12 dec] Hartă atrăgătoare, ieftin: încadrare pe perimetru (`defaultBounds`), văl întunecat peste tot ce e în afara festivalului (poligon cu gaură), satelit fără etichete, controale proprii în locul celor Google, marcaje-disc cu iconiță și puls doar la cele publicate, etichete de zonă în colț (nu peste marcaje). Pe Leaflet, tile-urile OSM se trec în paletă de noapte doar prin filtru CSS pe `.leaflet-tile-pane`.
- [build 12 dec] `maplibre-gl` 6 e doar ESM, cu worker separat: în Vite, `import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'` și `setWorkerUrl(workerUrl)`.
- [build 12 dec] Marcajele HTML de pe hartă se randează cu `createPortal` în elementul marcajului; click-ul pe hartă se ignoră când `event.originalEvent.target.closest('[data-bf-marker]')`, fiindcă `stopPropagation` din React vine prea târziu.
- [build 12 dec] Numele zonelor se scriu pe sol, ca strat de simboluri (`text-pitch-alignment: 'map'`), nu ca pastile HTML: pastilele se bat cu marcajele pe telefon.
- [build 12 dec] Layoutul de telefon se verifică într-un iframe de 412 px pe același origin; `resize_window` nu îngustează fereastra.
- [build 12 dec] Un `<fieldset>` nu se micșorează sub conținut: într-un panou îngust primește `min-w-0`, iar rândurile de butoane devin grilă, nu flex.
- [build 12 dec] `index.css` e atins de mai mulți agenți: se adaugă doar la sfârșit (Edit sau deschidere în mod „append”), niciodată rescris dintr-un script.
- [build 12 dec] HMR-ul merge doar prin tunel (`hmr.clientPort: 443`): pe `127.0.0.1:5173` pagina se reîncarcă de mână după o schimbare.
- [build 12 dec] Părul și hainele închise dispar pe grafit: avatarele mici stau pe un disc gri mediu.
- [build 12 dec] Schimbările dintr-un editor se derivă din starea cea mai nouă (`setDraft(current => …)`); altfel două atingeri rapide pierd una.
- [build 12 dec] Peste cameră: pastile `bg-[rgb(12_13_17/0.68)]` + `backdrop-blur` cu text alb; obiectul din rază stă cu centrul la ~51% din înălțime, ca să nu intre sub panoul de jos.
