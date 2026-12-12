# Lecții — cercetare (bf-research)

- [pre-event 7 dec] ngrok free: 20k cereri HTTP, 1 GB trafic, 1 domeniu de dezvoltare, credit unic de $5. Hobbyist $10/lună: 100k cereri, 5 GB. Alternativă: Cloudflare Tunnel (`cloudflared`); quick tunnel fără cont, dar cu URL aleator.
- [pre-event 7 dec] Regulament HACKSTAGE: construcție 12 dec 10:00–22:00; locația închisă 22:00–09:00; predare 13 dec 10:00–11:00; codul de dinainte de eveniment interzis (Art. 5.2); echipamentele non-laptop pe rețeaua locației doar cu acord (Art. 5.8).
- [pre-event] Surse de modele cu licență permisivă: Kenney, Quaternius (CC0); poly.pizza (licență per model). Se verifică fiecare model la alegere.
- [build 12 dec] Maps JavaScript API cere proiect Google Cloud cu facturare legată (altfel `BillingNotEnabledMapError`); 10.000 de încărcări de hartă gratuite pe lună, apoi 7 USD/1.000. La activare, în SEE se cer termeni acceptați de titular (tastează „Confirm”): îi acceptă owner-ul, nu Claude.
- [build 12 dec] `@vis.gl/react-google-maps` 1.10.2 exportă `Polygon`, `Polyline`, `Circle`, `AdvancedMarker` (cere `mapId`; `DEMO_MAP_ID` pentru demo), `defaultBounds` cu `padding`; biblioteca de desen Google e scoasă din mai 2026, iar satelitul nu mai are înclinare. API-ul unui pachet nou se citește din `dist/index.d.ts` instalat, nu din memorie.
- [build 12 dec] Esri World Imagery merge fără cheie în Leaflet, dar URL-ul e „legacy” și termenii n-au fost verificați: nu intră în produs.
