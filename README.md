# BeyondFest

**An AR system for festivals that lets the organizer put the crowd where they want it.**

<p align="center">
  <a href="https://drive.google.com/file/d/1laiZ3IrvTfg_5hQLwKynh-OYUKJS-Lyg/view?usp=sharing"><img src="docs/media/film-preview.gif" width="100%" alt="BeyondFest film for organizers: the crowd piles up at the main stage, the organizer places prizes, people walk to the new artist's stage and the partner's stand"></a>
  <br>
  <sub>▶ Click the preview to watch the full film (28 s, 1080p, Google Drive). The film is an illustration built from the app's real screens, zones and 3D models.</sub>
</p>

<p align="center">
  <a href="https://f07d-2a02-2f08-6415-ad00-1165-5562-af8a-84fa.ngrok-free.app/play?code=BF-DEMO"><img src="https://img.shields.io/badge/Live_demo-open_on_a_phone-cdf551?style=for-the-badge&labelColor=14150f" alt="Live demo"></a>
  <a href="https://drive.google.com/file/d/1laiZ3IrvTfg_5hQLwKynh-OYUKJS-Lyg/view?usp=sharing"><img src="https://img.shields.io/badge/Film-28_s-cdf551?style=for-the-badge&labelColor=14150f" alt="Film"></a>
  <a href="#the-pitch-deck"><img src="https://img.shields.io/badge/Pitch_deck-12_slides-cdf551?style=for-the-badge&labelColor=14150f" alt="Pitch deck"></a>
  <a href="#see-it"><img src="https://img.shields.io/badge/Screens-real_app-cdf551?style=for-the-badge&labelColor=14150f" alt="Screens"></a>
</p>

The organizer puts rewards on the live festival map exactly where they want people to go: the small stage, a free zone, a partner's stand. Festival-goers find those rewards through their phone camera, in augmented reality, and walk there, with nothing to install.

| | |
|---|---|
| Live demo (festival-goer) | https://f07d-2a02-2f08-6415-ad00-1165-5562-af8a-84fa.ngrok-free.app/play?code=BF-DEMO |
| Organizer console | the same address + `/admin` (the password is given in the submission form) |
| Video (28 s, for organizers) | https://drive.google.com/file/d/1laiZ3IrvTfg_5hQLwKynh-OYUKJS-Lyg/view?usp=sharing |
| Team | RG Digital Technologies · HACKSTAGE 2026, Bucharest · category Live & Festivals · table G172 |

## See it

Real screens from the festival-goer app (the interface is in Romanian), with the labelled demo location and fictional players and prizes. Captured at phone size in a desktop browser, so there is no camera picture behind the overlay.

<table>
  <tr>
    <td align="center" width="25%"><img src="docs/media/screens/01-intrare.jpg" width="200" alt="Join screen"><br><b>Join</b><br><sub>Event code + nickname. No account, no personal data</sub></td>
    <td align="center" width="25%"><img src="docs/media/screens/04-harta-ghidare.jpg" width="200" alt="Map guidance"><br><b>The map leads you</b><br><sub>Follow mode, distance and walking time to the target</sub></td>
    <td align="center" width="25%"><img src="docs/media/screens/06b-misiune-oferta.jpg" width="200" alt="Character offers a mission"><br><b>A character offers a mission</b><br><sub>DJ Vortex: "Discover Nova Echo" at the Discovery Stage</sub></td>
    <td align="center" width="25%"><img src="docs/media/screens/05-cufar-deschis.jpg" width="200" alt="Chest opened"><br><b>The chest opens</b><br><sub>Tokens and a partner's prize, after the server confirms</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/media/screens/07b-misiune-finalizata.jpg" width="200" alt="Mission complete"><br><b>Mission complete</b><br><sub>The reward is granted once, by the server</sub></td>
    <td align="center"><img src="docs/media/screens/08-clasament.jpg" width="200" alt="Leaderboard"><br><b>One leaderboard</b><br><sub>Tap anyone to see their inventory</sub></td>
    <td align="center"><img src="docs/media/screens/10-inventar-altcuiva.jpg" width="200" alt="Another player's inventory"><br><b>Challenge to a duel</b><br><sub>Quiz duels with stakes, locked by the server</sub></td>
    <td align="center"><img src="docs/media/screens/09-premii-qr.jpg" width="200" alt="Prize stand QR code"><br><b>Real prizes at the stand</b><br><sub>A QR code the stand scans; each code works once</sub></td>
  </tr>
</table>

## The problem organizers have

At a festival the crowd moves as one. Everyone piles up at the main stage at the same time, while the small stages, the unknown artists and the partner stands stay half empty. The organizer has a printed map, screens and announcements, but **no live way to steer people** at the moment it matters, and no live picture of what happened afterwards. Partners want visitors at their stand. Festival-goers miss what they do not know exists.

## How it works

1. **The organizer places a reward** on the live map: a chest with festival tokens and, optionally, a prize from a partner, or a character with a mission. One tap publishes it.
2. **Every phone gets it instantly.** The festival-goer sees it on a navigation-style map and through the camera, where arrows show the approximate direction and the distance counts down; the chest itself appears only within 5 m.
3. **Up close (1–2 m), the chest opens in AR.** The server decides: one opening per person, a prize only while stock lasts.
4. **Tokens and prizes are exchanged at the prize stand** with a QR code. Staff scan it, and the server accepts each code once.
5. **The organizer watches the totals move live** and decides where the next reward goes.

### Organizer console (`/admin`, responsive, also works on a phone)

<p align="center">
  <img src="docs/media/console/map-published.jpg" width="100%" alt="Organizer console: the festival map with zones, chests and characters; a chest just published">
  <br><sub><b>The live map.</b> Zones, chests, characters and stands on the festival. One tap publishes, and every phone sees it at once. Backstage is forbidden: the server refuses anything placed there.</sub>
</p>

<p align="center">
  <img src="docs/media/console/game-master-draft.jpg" width="100%" alt="AI Game Master in demo mode: a prepared scenario turned into a validated mission draft waiting for approval">
  <br><sub><b>AI Game Master, demo mode (labelled).</b> The organizer picks what they want; the prepared draft goes through the real server validator and waits for approval. Nothing reaches the public before the organizer approves it.</sub>
</p>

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

### The 3D objects

Every object in the AR view and on the map is a low-poly 3D model built in code by the team (the characters wear our accessories on a CC0 robot model). Shown here as the images the app renders from them.

<table>
  <tr>
    <td align="center"><img src="docs/media/models/chest_starter.png" width="96" alt="Starter chest"><br><sub>Starter chest</sub></td>
    <td align="center"><img src="docs/media/models/chest_starter_open.png" width="96" alt="Opened chest"><br><sub>Opened</sub></td>
    <td align="center"><img src="docs/media/models/chest_rare.png" width="96" alt="Rare chest"><br><sub>Rare chest</sub></td>
    <td align="center"><img src="docs/media/models/npc_dj.png" width="96" alt="DJ Vortex"><br><sub>DJ Vortex</sub></td>
    <td align="center"><img src="docs/media/models/npc_explorer.png" width="96" alt="Explorer Mira"><br><sub>Explorer Mira</sub></td>
    <td align="center"><img src="docs/media/models/npc_barista.png" width="96" alt="Barista Leo"><br><sub>Barista Leo</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/media/models/token.png" width="96" alt="Token"><br><sub>Token</sub></td>
    <td align="center"><img src="docs/media/models/coin_bundle.png" width="96" alt="Token stack"><br><sub>Token stack</sub></td>
    <td align="center"><img src="docs/media/models/voucher.png" width="96" alt="Voucher"><br><sub>Voucher</sub></td>
    <td align="center"><img src="docs/media/models/tshirt.png" width="96" alt="T-shirt"><br><sub>T-shirt</sub></td>
    <td align="center"><img src="docs/media/models/cap.png" width="96" alt="Cap"><br><sub>Cap</sub></td>
    <td align="center"><img src="docs/media/models/wristband.png" width="96" alt="Wristband"><br><sub>Wristband</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/media/models/drink.png" width="96" alt="Drink"><br><sub>Drink</sub></td>
    <td align="center"><img src="docs/media/models/stage.png" width="96" alt="Stage"><br><sub>Stage</sub></td>
    <td align="center"><img src="docs/media/models/partner_stand.png" width="96" alt="Partner stand"><br><sub>Partner stand</sub></td>
    <td align="center"><img src="docs/media/models/prize_stand.png" width="96" alt="Prize stand"><br><sub>Prize stand</sub></td>
    <td align="center"><img src="docs/media/models/announcement.png" width="96" alt="Announcement"><br><sub>Announcement</sub></td>
    <td></td>
  </tr>
</table>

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

## The pitch deck

The 12 slides we present to the jury (in Romanian). Click a slide to open it larger; the PDF itself is attached to the HACKSTAGE submission.

<table>
  <tr>
    <td width="33%"><a href="docs/media/slides/slide-01.jpg"><img src="docs/media/slides/slide-01.jpg" alt="Slide 1: BeyondFest, Don't just attend the festival. Play it."></a></td>
    <td width="33%"><a href="docs/media/slides/slide-02.jpg"><img src="docs/media/slides/slide-02.jpg" alt="Slide 2: the organizer's problem, everyone crowds the best-known places"></a></td>
    <td width="33%"><a href="docs/media/slides/slide-03.jpg"><img src="docs/media/slides/slide-03.jpg" alt="Slide 3: the idea, prizes exactly where the organizer wants the public"></a></td>
  </tr>
  <tr>
    <td><a href="docs/media/slides/slide-04.jpg"><img src="docs/media/slides/slide-04.jpg" alt="Slide 4: what the organizer gains"></a></td>
    <td><a href="docs/media/slides/slide-05.jpg"><img src="docs/media/slides/slide-05.jpg" alt="Slide 5: how it works on the festival-goer's phone"></a></td>
    <td><a href="docs/media/slides/slide-06.jpg"><img src="docs/media/slides/slide-06.jpg" alt="Slide 6: live guidance through the camera at HACKSTAGE"></a></td>
  </tr>
  <tr>
    <td><a href="docs/media/slides/slide-07.jpg"><img src="docs/media/slides/slide-07.jpg" alt="Slide 7: missions on the festival's theme"></a></td>
    <td><a href="docs/media/slides/slide-08.jpg"><img src="docs/media/slides/slide-08.jpg" alt="Slide 8: the organizer is in control"></a></td>
    <td><a href="docs/media/slides/slide-09.jpg"><img src="docs/media/slides/slide-09.jpg" alt="Slide 9: quiz duels on the festival's theme"></a></td>
  </tr>
  <tr>
    <td><a href="docs/media/slides/slide-10.jpg"><img src="docs/media/slides/slide-10.jpg" alt="Slide 10: everyone wins"></a></td>
    <td><a href="docs/media/slides/slide-11.jpg"><img src="docs/media/slides/slide-11.jpg" alt="Slide 11: how BeyondFest makes money"></a></td>
    <td><a href="docs/media/slides/slide-12.jpg"><img src="docs/media/slides/slide-12.jpg" alt="Slide 12: the phone stops distracting from the festival, it connects you to it"></a></td>
  </tr>
</table>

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
| `docs/media/` | The images in this README: app screens, organizer console, 3D models, slides, film preview |
| `docs/planning/`, `docs/analiza/` | Requirements and decisions, prepared before the event (`analiza` is in Romanian) |
| `CLAUDE.md`, `.claude/` | Claude Code configuration: project rules, review agents, commands |

## Team and timeline

**RG Digital Technologies:** Razvan Geambasu (captain) and Stefan Mosoi · table G172 · category Live & Festivals.

- **Built on 12 Dec 2026, during the official window (10:00–22:00).** Planning documents and the Claude Code configuration were prepared before the event, with no application code, per Art. 5.2. The first commit (`2536d76`) holds only that material; the scaffold is a separate commit (`4977c5a`).
- Milestones on the demo phone: M0 at 10:34, M1 at 11:35, M2 and M3 at 16:45. Moving resources on the organizer's map at 17:25; the AR object placing itself where the organizer put it at 17:45.
- **AI disclosure:** Claude Code (Anthropic) was the development tool; no AI runs inside the product. Two concept images from ChatGPT image generation served only as visual reference for one chest model and are not in the product. The pitch film was rendered with the team's own motion engine, written before the event and used only as an external video tool with the organizer's consent; it is not part of the product. Details: [`docs/build/AI-DISCLOSURE.md`](docs/build/AI-DISCLOSURE.md).
- **Licences:** third-party packages, the CC0 robot model and the map data (© OpenStreetMap contributors) are listed in [`docs/build/LICENSES.md`](docs/build/LICENSES.md).
