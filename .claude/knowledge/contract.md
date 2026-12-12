# Lecții — contract server↔client (bf-contract-guardian)

- [pre-event] Enum-urile se serializează ca string (`JsonStringEnumConverter` global), altfel clientul primește numere și se desincronizează la reordonare.
- [pre-event] Tipurile TS se generează din OpenAPI-ul serverului (`openapi-typescript`). După orice schimbare de DTO sau rută: regenerare + `npm run build` în client înainte de commit.
- [pre-event] Răspunsurile corecte la trivia nu apar în niciun DTO de întrebare; doar în rezultatul duelului, după rezolvare.
