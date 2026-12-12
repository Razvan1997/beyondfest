# Lecții — implementare (asistentul principal)

- [pre-event] Felii verticale: server + client + test + verificare pe telefon, apoi commit. Niciodată straturi construite separat „pentru mai târziu”.
- [pre-event] După orice schimbare de DTO: regenerează tipurile TS și rulează `bf-contract-guardian` înainte de commit.
- [build 12 dec] Cât rulează `dotnet watch`, testele se rulează cu `dotnet test --artifacts-path <scratchpad>` (din rădăcină; soluția e `BeyondFest.slnx`), ca să nu se bată pe `bin/` cu serverul pornit.
- [build 12 dec] `npm run build` scrie în `wwwroot` și a dărâmat `dotnet watch` (eroare internă la rescrierea folderului). Verificarea de build se face cu `npm run build -- --outDir <scratchpad> --emptyOutDir`; în `wwwroot` se construiește doar la `/release`. `wwwroot` are acum `Watch="false"` în `.csproj`.
- [build 12 dec] În `WebApplicationFactory`, `UseSetting` ajunge la server (bate și user-secrets), dar `UseWebRoot` nu: fișierele statice de test se dau prin `PostConfigure<StaticFileOptions>` cu un `PhysicalFileProvider`.
- [build 12 dec] Un record cu două constructoare nu se poate deserializa cu System.Text.Json: un singur constructor, plus o metodă statică pentru forma scurtă.
- [build 12 dec] Secretele de dezvoltare se generează și se verifică fără afișare (`dotnet user-secrets`, doar numele cheilor în output). În Windows PowerShell 5.1 nu există `RandomNumberGenerator.GetInt32`.
- [build 12 dec] Ecranele se verifică întâi în Chrome (extensia), pe `http://127.0.0.1:5173`, apoi le confirmă owner-ul pe telefon; parola de organizator nu se tastează prin unelte, login-ul reușit se verifică prin API fără afișare.
