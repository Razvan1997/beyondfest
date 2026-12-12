# Lecții — AR / WebXR (bf-xr-specialist)

- [pre-event 7 dec] iPhone 13 (Safari și Chrome pe iOS): WebXR AR nesuportat, testat pe immersive-web.github.io/webxr-samples. iOS = jucătorul 2 fără AR sau fallback etichetat.
- [pre-event 7 dec] Moto g54 5G: rezultat contradictoriu („Hit Test” a părut să meargă, dar „Google Play Services for AR” e indisponibil în Play Store). Nu e telefon de demo.
- [pre-event 7 dec] Telefonul de demo propus: Samsung Galaxy S24 (al colegului). De confirmat: Play Services for AR instalat + „Hit Test” cu obiecte care rămân pe podea când te miști.
- [pre-event] Sesiunea `immersive-ar` pornește doar dintr-un gest al utilizatorului și doar pe HTTPS (sau localhost). Prin tunelul public condiția e îndeplinită automat.
- [pre-event] Detectarea podelei eșuează pe suprafețe lucioase sau uniforme și la lumină slabă. Covorașul sau posterul cu model pe podea e rezerva din sală.
- [build 12 dec] `@react-three/xr` 6.6: `createXRStore({ emulate: false })` pe paginile care detectează suportul real; emulatorul se injectează singur pe `localhost` și raportează `immersive-ar` ca suportat.
- [build 12 dec] Feature-uri în store: `true` = opțional, `'required'` = obligatoriu, `false` = necerut; `local-floor` e mereu obligatoriu. Pe telefon oprește explicit `handTracking`, `layers`, `meshDetection`, `planeDetection`.
- [build 12 dec] Reticul: `useXRHitTest(fn, 'viewer', 'plane')`; dă mereu explicit tipul, fiindcă implicitul include și `'mesh'`.
- [build 12 dec] Tap în AR pe telefon: `useXRInputSourceEvent('all', 'select', fn, [])`. HUD-ul anulează `beforexrselect` cu listener nativ prin callback ref; React nu are prop pentru el.
- [build 12 dec] `<XRDomOverlay>` randează într-un root React separat pe `document.body`: unul singur montat, fără contexte (router, provideri) sau hook-uri R3F în interior; portalurile shadcn (dialog, toast) nu se văd în AR.
- [build 12 dec] Fără fundal pe scenă în AR: three curăță transparent doar când `scene.background` e null, altfel acoperă camera.
- [build 12 dec] Vite 8 prin tunel: `server.allowedHosts` cu domeniul tunelului și `server.host: '127.0.0.1'`, altfel cererea e blocată sau agentul ngrok nu găsește serverul.
- [build 12 dec] Test de control când AR-ul nostru nu pornește: exemplul `webxr_ar_hittest` de pe threejs.org, pe același telefon (aceeași versiune de three, fără codul nostru).
- [build 12 dec] `getUserMedia` și `immersive-ar` nu țin camera simultan: oprești track-urile în același tap, înainte de `enterAR()`, fără `await`; repornești stream-ul când `session` devine null. (din spec, netestat pe telefon)
- [build 12 dec] R3F 9.8: în sesiune XR cadrele rulează cu `frameloop="demand"`, nu cu `"never"`; în modul cameră `demand` cât nu e nimic animat și `dpr` maxim 1,5.
- [build 12 dec] Ecranul principal e modul cameră, etichetat „Cameră · fără tracking spațial”; sesiunea AR e un moment scurt per cufăr, cu HUD redus. Un singur canvas WebGL viu lângă cameră.
