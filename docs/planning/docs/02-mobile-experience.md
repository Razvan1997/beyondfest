# 02 — Participant experience and UI concept

## Design intent

Camera-first, not a traditional app with many dashboard screens. Inspiration: Snapchat camera + original cartoon avatar customization, location-based AR games, gaming HUD. Use original assets, not copied brand elements. Dark translucent panels, purple/cyan accent, gold for wealth, high contrast outdoors. Camera area remains unobstructed. Respect safe areas, touch targets, accessibility and reduced motion. Design language can change after Claude's feasibility review.

## Onboarding / avatar creator

- Join a festival using a simple event code or preconfigured demo event.
- Enter nickname; choose a body/base style, skin tone, hair style/color, outfit and optional accessory. MVP can offer a few compatible options using layered 2D artwork or modular 3D prefabs. No face scanning or user photos necessary.
- Live preview and randomize (optional); confirm and save configuration IDs. Server validates available choices; avatar renders consistently in profile, leaderboard and duel views. Reopening app restores identity and appearance.
- Explain camera and location permissions and their purpose. Handle refusal without crashing. Allow non-camera profile/quest access.

## Main screen: AR Explorer

Live rear camera is the background. AR objects appear in camera space/world space according to chosen AR capability. UI remains screen-space over the video, not baked into camera frames. Suggested layout:

| Position | Content |
|---|---|
| Top left | Avatar, nickname, level or rank |
| Top right | Wealth and compact stats |
| Upper left or bottom corner | Mini-map: player, available chests/items, NPCs and current objective |
| Right edge | Inventory, quests, players/duels, leaderboard buttons |
| Center | Visible AR chest, item or NPC; selection reticle only if helpful |
| Bottom | Context action: collect, open, talk; distance or location confidence; expandable objective |

Use a simple zoomable map overlay rather than a complex native mapping engine if needed. Avoid false exact distances if the AR placement is local. Mini-map can use a georeferenced festival image or simple schematic for demo with proper labeling. Nearby objects should update after admin publish without app restart. Include refresh/polling fallback.

## Interaction flows

**Chest:** select nearby marker → location eligible → show virtual chest on detected surface → tap/open → request server collection → show rewards only after server confirms → update inventory/wealth. If another player claims a unique spawn first, display friendly unavailable state.

**NPC:** approach marker → render character → tap Talk → show name, dialogue, quest summary, reward and conditions → Accept or dismiss → quest journal shows progress. NPC remains a world entity independent of rewards and chests.

**Quest journal:** available/active/completed status; objective and progress; location, performance time and reward. Attendance mission uses periodic consented location evidence; camera not required while attending. If GPS or time evidence is missing, show status, not fabricated completion.

**Inventory:** overlay or bottom sheet with item icons, rarity, value, quantity or individual copies, locked-for-duel state; detail view; total wealth. Do not permit a locked item to be wagered again.

**Duel:** player list or simple player code → choose item → opponent sees request and selects item → both agree to stakes → synchronized questions → result → transfer and refreshed inventories. Avoid requiring location sharing between participants; explicit accept/decline. Use a separate dedicated full-screen duel UI if practical; pause AR during duel.

**Leaderboard:** top players and own rank, based on server values; display avatars/nicknames, not personal names or locations. Ranking can be an overlay.

## AR behavior boundaries

Preferred MVP: GPS unlocks interaction near admin location, real AR plane detection places the model locally. This is genuine local AR, but not a shared persistent anchor. If GPS is unreliable indoors, offer a clearly marked demo location switch limited to test environment; never market it as verified attendance. A live camera with 2D overlay is not full world-tracked AR and must be described as fallback. Handle unsupported devices, dark scenes, tracking loss and denied permissions. Camera frames remain local and are not recorded or uploaded.
