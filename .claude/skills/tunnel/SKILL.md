---
name: tunnel
description: Pornește, verifică sau oprește tunelul HTTPS public BeyondFest (ngrok implicit, Cloudflare ca rezervă) — spre Vite în dezvoltare (hot reload pe telefon) sau spre serverul ASP.NET în release. Scrie URL-ul în STARE.md și verifică /health din exterior.
argument-hint: "dev | release | status | stop | cloudflare"
---

# /tunnel — un singur URL HTTPS pentru telefon, admin și jucătorul 2

Argument: **$ARGUMENTS**

| Mod | Țintă locală | Când |
|---|---|---|
| `dev` | `http://localhost:5173` (Vite, cu proxy spre 5080) | în timpul construcției; telefonul primește hot reload |
| `release` | `http://localhost:5080` (ASP.NET servește build-ul din `wwwroot`) | după `/release` și la demo |
| `cloudflare` | ca `dev` sau `release`, prin `cloudflared` | dacă ngrok nu merge sau s-a terminat cota |
| `status` | — | arată URL-ul curent și verifică `/health` |
| `stop` | — | oprește procesul tunelului |

## Pornire

- Verifică întâi că ținta locală răspunde (`/health` pe 5080; pentru `dev`, Vite pe 5173). Dacă nu răspunde, spune ce să pornească owner-ul. Nu porni tunel spre nimic.
- ngrok: dacă în STARE.md există un domeniu ngrok rezervat, folosește-l (`ngrok http --url=<domeniu> <port>`); altfel `ngrok http <port>`. Rulează **în fundal**. Citește URL-ul public din API-ul local al agentului: `GET http://127.0.0.1:4040/api/tunnels`.
- Cloudflare quick tunnel: `cloudflared tunnel --url http://localhost:<port>`, în fundal. URL-ul `*.trycloudflare.com` apare în output.
- În modul `dev`, Vite trebuie să accepte host-ul tunelului (`server.allowedHosts`), iar HMR trebuie să meargă prin HTTPS (`server.hmr.clientPort: 443`). Dacă vezi „Blocked request. This host is not allowed”, adaugă domeniul în configurație.

## Verificare

- `GET https://<url>/health` → 200. Dacă ngrok afișează o pagină de avertizare pentru browser, notează asta pentru demo. Pentru `fetch` din client se poate trimite header-ul `ngrok-skip-browser-warning`.
- Scrie în `.claude/memory/STARE.md`, secțiunea „Unde suntem”: `URL public: https://... (mod, ora)`.
- Spune-i owner-ului URL-ul și să-l deschidă pe S24 în Chrome.

## Reguli

- Tunelul nu e autentificare: rutele de admin cer rolul de admin în orice mod.
- Nu expui niciodată alte porturi (bază de date, unelte de dev).
- Monitorizează consumul de cereri ngrok dacă planul e cel gratuit (20k): polling-ul agresiv îl consumă.
