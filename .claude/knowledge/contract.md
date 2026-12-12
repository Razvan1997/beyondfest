# Lecții — contract server↔client (bf-contract-guardian)

- [pre-event] Enum-urile se serializează ca string (`JsonStringEnumConverter` global), altfel clientul primește numere și se desincronizează la reordonare.
- [pre-event] Tipurile TS se generează din OpenAPI-ul serverului (`openapi-typescript`). După orice schimbare de DTO sau rută: regenerare + `npm run build` în client înainte de commit.
- [pre-event] Răspunsurile corecte la trivia nu apar în niciun DTO de întrebare; doar în rezultatul duelului, după rezolvare.
- [build 12 dec] Opțiunile JSON pentru HTTP și SignalR se setează dintr-o singură funcție (`ConfigureJson` în `Program.cs`): `NumberHandling = Strict` (altfel orice `int` sau `double` iese `number | string` în `schema.d.ts`), `RespectNullableAnnotations` și `RespectRequiredConstructorParameters` (altfel un câmp obligatoriu ajunge `null` în handler: 500 în loc de 400), `JsonStringEnumConverter(allowIntegerValues: false)`.
- [build 12 dec] `DateTime` citit din SQLite are `Kind=Unspecified` și pleacă fără `Z` (JS îl citește ca oră locală): convenția EF `Properties<DateTime>().HaveConversion<UtcDateTimeConverter>()` din `AppDbContext`, cu test pe JSON-ul brut.
- [build 12 dec] Endpoint-urile întorc DTO-ul direct sau `TypedResults` (`Results<Ok<T>, NotFound<ApiError>, Conflict<ApiError>>`); `Results.Ok(x)` și `Results.NoContent()` ascund tipul și codul din OpenAPI.
- [build 12 dec] Erori: `AddProblemDetails()` + `UseExceptionHandler()` + `UseStatusCodePages()` + `RouteHandlerOptions.ThrowOnBadRequest = false` (altfel JSON greșit dă 500 în Development și 400 în Production). Erorile de domeniu sunt `ApiError {code, message, suggestions}`, cu `code` enum generat.
- [build 12 dec] Payload-urile SignalR sunt DTO-uri întoarse și de un endpoint HTTP (altfel nu au tip generat); numele evenimentelor stau într-un fișier pe server, cu oglindă în `client/src/api/`.
- [build 12 dec] `schema.d.ts` nu se rezolvă de mână la conflict (cu `skipLibCheck`, o referință ruptă devine `any` fără eroare): se regenerează.
- [build 12 dec] `gen:api` merge doar cu serverul în Development; la eșec iese cu cod 1 și nu atinge fișierul. Fără `--enum` (`TS1294` cu `erasableSyntaxOnly`).
- [build 12 dec] De evitat în DTO-uri: `long`, `decimal`, `TimeSpan`, `DateTimeOffset`. ID-uri `Guid`, durate în secunde ca `int`. Cheile de dicționar nu trec în camelCase.
- [build 12 dec] Clientul apelează serverul doar prin `apiGet`/`apiPost` din `client/src/api/client.ts`, tipate pe `paths`: o rută redenumită sau un corp greșit rupe build-ul clientului.
- [build 12 dec] `OkBody` din `client/src/api/client.ts` vede doar 200: endpoint-urile noi întorc `TypedResults.Ok`, nu `Created`. Wrapper-ul nu substituie `{id}` și nu are DELETE/PUT: ID-urile merg în corp, cu POST, până se adaugă `params`.
- [build 12 dec] Refuz de domeniu = valoare nouă în `ApiErrorCode` + `.Produces<ApiError>(status)` + regenerare; un corp fără `code` e eroare generică în client.
- [build 12 dec] SignalR: mesaj subțire („lumea s-a schimbat”), clientul invalidează interogarea și reface GET-ul tipat; grupurile se decid în `OnConnectedAsync` din claim-uri; clientul folosește `accessTokenFactory` și șterge sesiunea la 401 pe `negotiate`.
- [build 12 dec] Timpul de pe fir se compară cu `Date.parse`, nu ca text (fracțiile de secundă au lungimi diferite). `LatLng {lat, lng}` intră direct în Leaflet; nu se trece prin GeoJSON, unde ordinea e `[lng, lat]`.
- [build 12 dec] „Schema la zi” se verifică prin generare în scratchpad din `/openapi/v1.json` și diff cu `client/src/api/schema.d.ts`: trebuie să iasă identic.
- [build 12 dec] Review-ul de contract nu rulează `dotnet build` sau `dotnet test` peste `dotnet watch`: doar GET pe serverul pornit și o sondă în scratchpad (sau `dotnet test --artifacts-path <scratchpad>`).
