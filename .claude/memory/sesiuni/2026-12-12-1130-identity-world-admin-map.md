# Sesiune 12 dec 2026, 10:39–11:30 — feliile `identity-world` și `admin-map`, harta Google

Rol A (owner, de pe laptop prin AnyDesk) + Claude Code pe PC.

## Ce s-a construit (cu dovezi)

| Ora | Ce | Dovada |
|---|---|---|
| 11:03 | Felia 1 `identity-world` | commit `60d373b`; 45 de teste verzi; ecranele de intrare văzute în Chrome pe PC |
| 11:06 | Modelele 3D (primul lot) + ruta de previzualizare + `.glb` servit corect | commit `841e051`; test `Model_files_are_served_as_models_not_as_the_app_shell` |
| 11:06 | Imaginile mock-up-urilor (97 de fișiere) | commit `98f4144` |
| 11:27 | Felia 2 `admin-map` + harta Google + aspectul nou al hărților | commit `e9b8f32`; 62 de teste verzi; `tsc`, `oxlint` (doar cele 2 avertismente vechi), build de client într-un folder separat |
| 11:29 | Cheia Google restricționată pe 6 adrese | consola Google Cloud arată „HTTP referrers, 32 APIs”; harta se încarcă în continuare pe `127.0.0.1:5173` |

Verificat de Claude în Chrome pe PC (nu pe telefon):
- consola organizatorului: plasare din catalog pe harta satelit, refuzul „Nu se poate plasa în Backstage.” (422 de la server), „Publică”, selecția unui marcaj cu raza lui;
- pagina participantului, deschisă și prin URL-ul public: insigna „Live” verde, harta, lista; o resursă publicată prin API a apărut fără reîncărcare (11:21 local, 11:29 prin tunel).

**Neverificat:** orice pe telefon; harta Google deschisă prin URL-ul public (Claude nu introduce parola pe alt host decât cel local); filtrul de referrer după propagarea completă.

## Defecte și reparații

- `ApiError` cu două constructoare nu se deserializa → un singur constructor + `ApiError.Of`.
- `WebApplicationFactory` ignora `UseWebRoot` → `PostConfigure<StaticFileOptions>` cu un `PhysicalFileProvider`.
- `npm run build` în `wwwroot` a oprit `dotnet watch` → `Watch="false"` pe `wwwroot\**` și build de verificare într-un folder separat.
- `apiPost` nu putea chema o rută fără corp → tipul `PostArgs` (corpul devine `undefined`).
- Etichetele de zonă acopereau marcajele pe Leaflet → eticheta e în colțul zonei.
- Din review-ul de contract: aserțiune de `Z` pe `publishedUtc`; numărul de schimbări nepublicate vine doar de la server.

## Decizii și de ce

- **Google Maps pentru organizator (owner, 11:13).** Imaginile din satelit arată locul real, deci organizatorul vede unde pune lucrurile. Leaflet + OSM rămâne pentru participant și ca rezervă automată (fără cheie sau dacă Google refuză cheia).
- **Erori de domeniu tipizate (`ApiError`)** în loc de ProblemDetails cu extensii: codul ajunge în tipurile generate.
- **Fără migrații**: versiunea schemei e un hash; pentru un hackathon de o zi e mai sigur decât migrații scrise în grabă.
- **Poligoanele Google sunt neclickabile**, ca să ajungă click-ul la hartă; serverul decide dacă poziția e bună.
- **Parola de organizator** a ales-o owner-ul (11:21), după ce prima, aleatoare, nu putea fi folosită de nimeni fără afișare.

## Ce s-a încercat și n-a mers

- Trecerea sesiunii de organizator în browser printr-un fișier temporar servit de Vite: refuzată de verificarea de siguranță (ar fi expus tokenul). Soluția: owner-ul a ales parola, iar Claude a intrat pe `127.0.0.1`.
- `Invoke-WebRequest -SkipHttpErrorCheck` și `RandomNumberGenerator.GetInt32` nu există în Windows PowerShell 5.1.
- `resize_window` din extensia Chrome nu îngustează fereastra: paginile de telefon se verifică în coloana centrată.
- Facturarea Google: contul fusese creat, dar nelegat de proiect; owner-ul l-a legat la a doua încercare.

## Agenți

- `bf-architect` (felia 1): deciziile de mai sus. `bf-contract-guardian`: scheletul (13 observații, 8 aplicate), felia 1 și felia 2 — ambele COMPATIBIL.
- `bf-research`: opțiunile de hartă (Google A/B, Esri fără cheie). `bf-3d-artist`: primul lot de modele. Agentul de randare: mock-up-urile.
