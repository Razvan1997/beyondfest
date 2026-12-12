# Lecții — arhitectură (bf-architect)

- [pre-event] Un singur origin (ASP.NET servește build-ul React + `/api` + `/hubs` + `/health`) elimină CORS și dă un singur URL HTTPS pentru telefon, admin și jucătorul 2. Fallback-ul SPA (`MapFallbackToFile`) se pune ultimul și nu trebuie să prindă `/api`, `/hubs` sau `/health`.
- [pre-event] SQLite sub scrieri concurente: tranzacții scurte, unicitatea garantată de index UNIQUE (nu de `if`), tratarea `DbUpdateException` pe încălcarea indexului ca „deja revendicat” (409 sau rezultatul existent). Fără tranzacții care țin deschis un apel AI sau o așteptare.
- [pre-event 9 dec] SQLite rămâne recomandarea și pentru scenă (owner-ul a întrebat de SQL Server): mai puține piese care pot cădea, iar baza se mută pe laptopul de rezervă ca un fișier. La pornire se verifică modul WAL și timpul de așteptare la blocare (busy timeout). Fișierul `.db` nu intră în git.
- [pre-event 9 dec] Valorile obiectelor și averea sunt numere întregi (`int`/`long`), nu `decimal`, iar timpul se ține ca `DateTime` UTC, nu `DateTimeOffset`: furnizorul SQLite din EF Core nu face în SQL sume, comparații sau ordonări pe `decimal` și `DateTimeOffset`. De confirmat pe versiunea instalată pe 12 dec.
- [pre-event] SignalR doar pentru notificări de tip „s-a schimbat X” + snapshot REST la reconectare. Starea autoritară se citește mereu prin REST.
- [pre-event] Prin tunelul public (ngrok free: 20k cereri) polling-ul la 1 s de pe 2 clienți timp de 12 h înseamnă ~86k cereri. SignalR (o conexiune WebSocket) rezolvă problema.
