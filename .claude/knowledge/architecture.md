# Lecții — arhitectură (bf-architect)

- [pre-event] Un singur origin (ASP.NET servește build-ul React + `/api` + `/hubs` + `/health`) elimină CORS și dă un singur URL HTTPS pentru telefon, admin și jucătorul 2. Fallback-ul SPA (`MapFallbackToFile`) se pune ultimul și nu trebuie să prindă `/api`, `/hubs` sau `/health`.
- [pre-event] SQLite sub scrieri concurente: tranzacții scurte, unicitatea garantată de index UNIQUE (nu de `if`), tratarea `DbUpdateException` pe încălcarea indexului ca „deja revendicat” (409 sau rezultatul existent). Fără tranzacții care țin deschis un apel AI sau o așteptare.
- [pre-event 9 dec] SQLite rămâne recomandarea și pentru scenă (owner-ul a întrebat de SQL Server): mai puține piese care pot cădea, iar baza se mută pe laptopul de rezervă ca un fișier. La pornire se verifică modul WAL și timpul de așteptare la blocare (busy timeout). Fișierul `.db` nu intră în git.
- [pre-event 9 dec] Valorile obiectelor și averea sunt numere întregi (`int`/`long`), nu `decimal`, iar timpul se ține ca `DateTime` UTC, nu `DateTimeOffset`: furnizorul SQLite din EF Core nu face în SQL sume, comparații sau ordonări pe `decimal` și `DateTimeOffset`. De confirmat pe versiunea instalată pe 12 dec.
- [pre-event] SignalR doar pentru notificări de tip „s-a schimbat X” + snapshot REST la reconectare. Starea autoritară se citește mereu prin REST.
- [pre-event] Prin tunelul public (ngrok free: 20k cereri) polling-ul la 1 s de pe 2 clienți timp de 12 h înseamnă ~86k cereri. SignalR (o conexiune WebSocket) rezolvă problema.
- [build 12 dec] Schema fără migrații: versiunea e un hash SHA-256 (nu `GetHashCode`) din `GenerateCreateScript()` + `SeedVersion`, în `PRAGMA user_version` (`Data/DatabaseInitializer.cs`); nepotrivire: Development șterge și reface din seed, Production refuză să pornească. Centrul festivalului nu intră în hash: la mutarea lui, seed-ul reașază zonele și păstrează jucătorii.
- [build 12 dec] PRAGMA se citește și se scrie prin `DbConnection`, nu prin `SqlQuery<int>`; `PRAGMA journal_mode=WAL` se rulează la fiecare pornire.
- [build 12 dec] Hot reload nu re-rulează codul de pornire (rute `Map*`, model EF, seed, auth): după asemenea schimbări e nevoie de restart real; semnul e 404 pe ruta nouă în timp ce testele trec.
- [build 12 dec] JWT: `MapInboundClaims = false`, `sub`/`role`/`festival` citite doar prin `User.PlayerId()` și `User.FestivalId()`; cheia de cel puțin 32 de caractere verificată după `Build()`; `Auth:*` citit leneș, ca testele să-l poată suprascrie.
- [build 12 dec] Tot ce are termen (token, fereastra festivalului, orele spectacolelor) trebuie să țină până pe 13 dec, ora 11:00: tokenul 7 zile, festivalul din seed 12–14 dec.
- [build 12 dec] Un token valid al unui jucător care nu mai există (după reset) se respinge cu 401 în `OnTokenValidated`; clientul șterge sesiunea la 401 și revine la join.
- [build 12 dec] Rândurile din seed au `Key` stabil cu UNIQUE (FestivalId, Key) și Guid-uri deterministe (`SeedIds.For`); scenariile și testele trimit la chei.
- [build 12 dec] Vederea de admin are rută separată (`/api/admin/world`); niciodată un DTO a cărui formă depinde de rol.
- [build 12 dec] Zonele (cel mult 10) se citesc din DB la fiecare verificare, fără cache; JSON-ul poligonului se scrie și se citește într-un singur loc (`PolygonConverter`).
- [build 12 dec] Erorile de domeniu sunt `ApiError {code, message, suggestions}` tipat, vizibil în `schema.d.ts` (decizia asistentului principal, peste propunerea cu ProblemDetails + extensie); clientul decide după `code`. Erorile de cadru rămân ProblemDetails.
- [build 12 dec] Release-ul și laptopul de rezervă au nevoie de `Auth__JwtSigningKey` și `Auth__AdminPassword` ca variabile de mediu; fără ele serverul refuză să pornească.
