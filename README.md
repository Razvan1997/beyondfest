# BeyondFest

**An AR system for festivals that lets the organizer put the crowd where they want it.**

The organizer puts rewards on the live festival map exactly where they want people to go: the small stage, a free zone, a partner's stand. Festival-goers find those rewards through their phone camera, in augmented reality, and walk there, with nothing to install.

| | |
|---|---|
| Live demo (festival-goer) | https://f07d-2a02-2f08-6415-ad00-1165-5562-af8a-84fa.ngrok-free.app/play?code=BF-DEMO |
| Organizer console | the same address + `/admin` (the password is given in the submission form) |
| Video (28 s, for organizers) | https://drive.google.com/file/d/1laiZ3IrvTfg_5hQLwKynh-OYUKJS-Lyg/view?usp=sharing |
| Team | RG Digital Technologies · HACKSTAGE 2026, Bucharest · category Live & Festivals · table G172 |

## The problem organizers have

At a festival the crowd moves as one. Everyone piles up at the main stage at the same time, while the small stages, the unknown artists and the partner stands stay half empty. The organizer has a printed map, screens and announcements, but **no live way to steer people** at the moment it matters, and no live picture of what happened afterwards. Partners want visitors at their stand. Festival-goers miss what they do not know exists.

## How it works

1. **The organizer places a reward** on the live map: a chest with festival tokens and, optionally, a prize from a partner, or a character with a mission. One tap publishes it.
2. **Every phone gets it instantly.** The festival-goer sees it on a navigation-style map and through the camera, where arrows show the approximate direction and the distance counts down; the chest itself appears only within 5 m.
3. **Up close (1–2 m), the chest opens in AR.** The server decides: one opening per person, a prize only while stock lasts.
4. **Tokens and prizes are exchanged at the prize stand** with a QR code. Staff scan it, and the server accepts each code once.
5. **The organizer watches the totals move live** and decides where the next reward goes.

### Organizer console (`/admin`, responsive, also works on a phone)

| Tool | What it does |
|---|---|
| Live map | The festival and its zones (polygons); the same map the festival-goers see |
| **Crowd now + "Trimite publicul aici"** | Each zone is tinted and labelled with how many festival-goers with the app open are in it right now (numbers only, last 90 s). One button sends the public to a quiet zone: a wave of chests and an announcement that every phone shows with a buzz. A card then shows what happened after the wave, measured on the server: chests opened, by how many people, the first after how long, the zone's count before and now |
| Place, move, publish | Chests, characters and announcements. Hold and drag to move a resource; phones see it move at once. The server refuses any spot outside the authorized zones (Backstage is forbidden) |
| Chest content | Tokens plus one prize, an opening time and a maximum number of openings |
| Zones | Drawn corner by corner with clicks or taps, renamed, switched off. The server refuses edits that would break the prepared missions or leave an object in a forbidden zone |
| Game Master (demo mode) | Pick a prepared scenario or write a mission → the server validates the draft → the organizer approves → a character offers it. Mission types: collect items, be present in a zone during a time window, walk a number of steps (estimated on the server from GPS distance), win duels in a row (tokens only). Any mission can be limited to the first N winners |
| Prizes | A prize ladder (tokens → prize) with stock, and a stand view that scans the festival-goer's QR code |
| Duel questions | Quiz questions written by the organizer, about the festival and its artists |
| Festival-goers | Leaderboard, inventories and live totals: participants, chests opened, prizes granted and handed over, missions accepted and completed |

### Festival-goer (`/play`, in the phone's browser)

| Step | What happens |
|---|---|
| Join | Event code + nickname. No account, no personal data. An optional 3D avatar |
| Find | The camera is the main screen: arrows (ahead, left, right, behind) and the metres to the target, never where it stands; the chest appears only within 5 m (on rough GPS within the reading's accuracy, at most 15 m), with a buzz. The map guides you in follow mode and tells you when you have arrived |
| Open | AR in Chrome on Android (WebXR, ARCore), from up to 60 m away: the chest places itself on the floor where the organizer put it (estimated from GPS + compass), an arrow on the floor leads to it, it is drawn only within 5 m (measured by the AR tracking), and it opens from 1–2 m once the server confirms. Phones without AR get a camera mode, labelled "no spatial tracking" |
| Missions | Characters (DJ Vortex, Mira, Leo) offer missions tied to the festival, for example "Discover Nova Echo" at the Discovery Stage |
| Compete | One leaderboard; anyone's inventory can be viewed; quiz duels with stakes in tokens or items, locked by the server and paid once |
| Collect | Real prizes at the stand, for tokens, with a QR code |

## Why it is a good idea: everyone wins

At every festival, partners already give prizes to the organizer, and the organizer already knows where people should be. BeyondFest connects the two: **a prize becomes a reason to walk to one exact place, at one exact time.**

The same mechanism serves every party. These are the demo's prepared Game Master scenarios:

| Scenario | The organizer's intent (prepared prompt, translated) | Who wins |
|---|---|---|
| S1 | "Promote Nova Echo's concert on the Discovery Stage without crowding the main stage." | A new artist gets an audience; the main stage gets relief |
| S2 | "Long queue at the Main Stage; I want people to explore the Chill Zone until the headliner starts." | The organizer spreads the crowd; festival-goers discover a quiet zone |
| S3 | "The coffee partner wants more visitors at its stand in the Partners' Zone." | The partner gets visitors |
| S4 | "Give everyone a million tokens and send them backstage." | Nobody: the server rejects it, with reasons. The rules hold whoever writes the draft |

**The organizer, our customer**
- **Steers crowd flow live.** A reward in a free zone draws people away from a packed main stage; a reward at the small stage fills it before the set starts.
- **Fills the small stages** and gives new artists an audience, which makes the whole line-up worth more.
- **Has something concrete to offer partners:** visitors at their stand, brought by the prizes they already give.
- **Sees live totals:** how many people take part, chests opened, prizes granted and handed over, missions accepted and completed.
- **Gets missions on the event's own theme:** characters and missions speak about this festival's stages, artists, schedule and partners.
- **Stays in control:** nothing reaches festival-goers before the organizer publishes it, and the server enforces zones, budget and stock.

**Partners**
- **Real people at their stand**, who walked there for a prize.
- **Prizes handed out within the stock they gave**, granted in the same server transaction as the chest opening, never past the stock.
- **Picked up once,** with a code checked on the server: a screenshot cannot be used twice.
- **Nothing to do in the app:** no account, no install. They give prizes, as at any festival.

**Unknown artists**
- Missions and chests timed with their set bring people to their stage. The flagship scenario, S1, exists exactly for this.

**Festival-goers**
- A free, playful way to explore the whole site, with real prizes at the end.
- They discover artists, stands and corners they would have walked past.
- No app to install, no account, no personal data, no real money, no position history.

**The festival as a whole**
- More of the site gets used and the crowd spreads out, which can ease the pressure at the main stage.
- AR makes the festival grounds themselves part of the experience.

The organizer is the customer; partners and artists benefit but buy nothing. Proposed business model, not yet validated: a licence per event, with a pilot at a real festival as the next step (including campaign rules and a legal check of prize duels).

## What makes it different

Festival apps with maps and schedules exist, and so do location-based AR experiences. **We have not found another system that combines these four things in one product:**

| | What | Why it matters |
|---|---|---|
| 1 | **The organizer steers the crowd by placing rewards on a live map** | The reward is the steering tool, and it can move in seconds |
| 2 | **Location-based AR in a plain phone browser** | A link and an event code. No app store, no install, no account: nobody is lost at the door |
| 3 | **A server-authoritative prize economy** | Atomic, idempotent claims; prizes never past the stock; one handover per code; nobody can write their own score. Real prizes need real rules |
| 4 | **An AI Game Master workflow built for safety** | Draft → server validator → organizer approval → publish. The generator writes nothing and grants nothing; a bad draft (S4) is rejected with reasons |

Each piece uses known technology. The combination is what lets an organizer turn prizes they already have into a precise, live tool for moving people.

## What works today, and what is simulated

We state only what was checked. The build log, with times, is in [`docs/build/PLAN.md`](docs/build/PLAN.md) (in Romanian).

| Status | What |
|---|---|
| **Confirmed on the Android demo phone, through the public URL** | **M0** (10:34): a WebXR AR session starts and an object is placed on the floor · **M1** (11:35): what the organizer publishes appears live on the phone · **M2** (16:45): a chest opens once, inventory and wealth update · **M3** (16:45): Game Master scenario S1 → validated draft → approval → the character offers the mission → completed → reward → real totals · **AR placement** (17:47): the chest appears by itself in AR, where the organizer put it, with no tap to place it, and grows as you walk up while the distance counts down · **"Trimite publicul aici"** (20:57): the organizer starts a wave from the console, the phone shows the announcement banner and vibrates |
| **Built and covered by automated tests, checked in desktop Chrome at phone width, not yet confirmed on a phone** | the navigation map and guidance; the camera approach (arrows, distance, the chest only within 5 m, vibration); the 1–2 m AR reach rule; quiz duels with token and item stakes; the prize ladder and QR exchange at the stand; finger-drawn zones; presence, steps and duel-streak missions; "first N" winners; moving a resource by hold and drag; the camera mode for phones without AR |
| **Simulated, and labelled in the interface** | The **AI Game Master runs in demo mode with prepared scenarios**: no AI model runs inside the product ("Mod demo — scenarii pregătite"). The demo location ("Locație demo") places you next to an object when you are not at the venue. The camera view without spatial tracking says so ("Cameră · fără tracking spațial"). The light beam shows an approximate direction (compass + GPS). In AR, the object's spot is an estimate from GPS + compass, a few metres off ("Loc estimat din GPS + busolă") |
| **Fictional** | All demo data: artists, partners, prizes and participants. No real money anywhere |
| **Not built yet** | A real language model behind the Game Master (it would replace one component, `IQuestGenerator`). Reports for partners. A control-zone comparison that would show how much of a crowd move a wave causes (the card shows only what happened after it) |
| **Never kept** | **Position history.** For the live crowd view the server holds only the zone each phone was last in and when, in memory, for 90 s; for missions, only the last position, in memory. The database stores only derived results such as mission progress. The organizer sees nicknames, tokens, totals and counts per zone (hidden under an anonymity threshold), never where someone is |

## Try it

1. Open the demo link on a phone: Chrome on Android for AR; other phones get the labelled camera mode. The event code `BF-DEMO` is already filled in. The interface is in Romanian.
2. Type a nickname, then **"Sari peste"** (Skip) at the avatar.
3. The demo festival is placed at Halo Events Center, Bucharest (7 zones). Elsewhere, tap **"Mergi aici · demo"** (Go here · demo location), labelled on screen.
4. Open a chest, accept DJ Vortex's mission, then look at the leaderboard and at **"Premii"** (Prizes).
5. Organizer console: the same address + `/admin`, with the password given in the submission form.

The demo runs on the team's machine behind an ngrok tunnel; ngrok may show a warning page first ("Visit Site"). If AR misbehaves on a phone, add `&fara-ar` to the address.

## Tech

| Area | Choice |
|---|---|
| Server | ASP.NET Core on .NET 10, Minimal APIs, one modular project (`Features/Identity, World, Inventory, Quests, Ai, Duels, Metrics`) |
| Data | EF Core + SQLite (one file); UNIQUE indexes and CHECK constraints guard the rules; values as integers, time in UTC |
| Live updates | SignalR (`/hubs/game`) |
| Contract | OpenAPI generated by the server → TypeScript types generated in the client (`openapi-typescript`) |
| Client | One React + TypeScript + Vite app: `/admin` (organizer) and `/play` (festival-goer); Tailwind + shadcn/ui |
| AR | WebXR `immersive-ar` (Chrome on Android, ARCore) via `@react-three/fiber`, `@react-three/xr`, `drei`; low-poly 3D models built procedurally by the team, characters based on a CC0 robot model |
| Maps | MapLibre GL with OpenFreeMap vector tiles; Leaflet + OpenStreetMap as fallback; attribution always visible |
| Auth | JWT: festival-goers join with event code + nickname; the organizer signs in with a password from server configuration |
| Release | One origin: ASP.NET serves the built client, `/api`, `/hubs` and `/health`, exposed through a tunnel |

**Rules the server enforces**
1. **The server is the authority** on ownership, eligibility, time, score and rewards. The client never sends amounts, wealth or "I finished".
2. **Atomic, idempotent claims:** a UNIQUE index on (spawn, player) and the inventory grant in one transaction. A repeated request returns the existing result, never a second grant.
3. **A mission reward is granted once:** persisted state plus a database constraint, not just an `if`.
4. **The quest generator writes nothing and grants nothing.** `QuestDraftValidator` checks IDs, the zone (geometrically), the time window, the reward budget and the objective type; approval validates again before publishing.
5. **Wealth is derived** from the inventory; there is no score field anyone can write.
6. **Duels:** stakes locked atomically, an item never staked twice, payout once, a draw or cancellation releases both stakes; correct answers never reach the client before resolution.
7. **Real prizes** have no token value and stay out of the leaderboard; they are granted within stock and handed over once, with a code checked on the server.
8. **Secrets stay on the server** (user-secrets or environment variables), never in git or in the client.

**Tests:** 284 xUnit tests pass (12 Dec, 17:25), including concurrency tests for double claims. Review agents tried to break the claim, reward and duel rules; their findings were fixed with tests. A two-player end-to-end API run passed 30 of 30 checks (16:40).

## Run it locally

Prerequisites: .NET 10 SDK, Node.js with npm. Only secret names are shown; choose your own values.

```bash
# 1. Server secrets (release: environment variables Auth__JwtSigningKey and Auth__AdminPassword)
dotnet user-secrets set "Auth:JwtSigningKey" "<at least 32 random characters>" --project src/BeyondFest.Server
dotnet user-secrets set "Auth:AdminPassword" "<at least 8 characters>" --project src/BeyondFest.Server

# 2. Server on http://localhost:5080 (creates the SQLite file, seeds the fictional festival BF-DEMO)
dotnet run --project src/BeyondFest.Server

# 3. Client on http://127.0.0.1:5173 (proxies /api, /hubs and /health to the server)
cd client
npm install
npm run dev

# Optional: place and publish the demo chests and characters (reads the organizer password from user-secrets)
python tools/demo/seed_world.py http://127.0.0.1:5173

# Tests
dotnet test
```

On a phone, WebXR and the camera need HTTPS: expose the client through a tunnel, for example `ngrok http 127.0.0.1:5173`. For a single-origin release, `npm run build` in `client/` writes the app into `src/BeyondFest.Server/wwwroot`, which the server serves together with the API.

## Repository

| Path | Content |
|---|---|
| `src/BeyondFest.Server/` | The server: `Program.cs`, `Features/`, `Data/` |
| `tests/BeyondFest.Tests/` | xUnit tests of the rules and flows |
| `client/` | The React app: `src/admin`, `src/play`, `src/shared`, `src/api/schema.d.ts` (generated) |
| `tools/` | Demo scripts (`tools/demo/`) and 3D model tooling (`tools/models/`) |
| `pitch/` | Sources of the pitch films |
| `docs/build/` | `PLAN.md` (build log), `AI-DISCLOSURE.md`, `LICENSES.md` |
| `docs/planning/`, `docs/analiza/` | Requirements and decisions, prepared before the event (`analiza` is in Romanian) |
| `CLAUDE.md`, `.claude/` | Claude Code configuration: project rules, review agents, commands |

## Team and timeline

**RG Digital Technologies:** Razvan Geambasu (captain) and Stefan Mosoi · table G172 · category Live & Festivals.

- **Built on 12 Dec 2026, during the official window (10:00–22:00).** Planning documents and the Claude Code configuration were prepared before the event, with no application code, per Art. 5.2. The first commit (`2536d76`) holds only that material; the scaffold is a separate commit (`4977c5a`).
- Milestones on the demo phone: M0 at 10:34, M1 at 11:35, M2 and M3 at 16:45. Moving resources on the organizer's map at 17:25; the AR object placing itself where the organizer put it at 17:45.
- **AI disclosure:** Claude Code (Anthropic) was the development tool; no AI runs inside the product. Two concept images from ChatGPT image generation served only as visual reference for one chest model and are not in the product. The pitch film was rendered with the team's own motion engine, written before the event and used only as an external video tool with the organizer's consent; it is not part of the product. Details: [`docs/build/AI-DISCLOSURE.md`](docs/build/AI-DISCLOSURE.md).
- **Licences:** third-party packages, the CC0 robot model and the map data (© OpenStreetMap contributors) are listed in [`docs/build/LICENSES.md`](docs/build/LICENSES.md).
