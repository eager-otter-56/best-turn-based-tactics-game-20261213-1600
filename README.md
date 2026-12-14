# ⚡ THUNDERHEAD

[![make.fun competition](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/eager-otter-56/best-turn-based-tactics-game-20261213-1600/rank.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/eager-otter-56/best-turn-based-tactics-game-20261213-1600/reward.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600)

**Turn-based tactics on the storm-deck of a breaking sky-fortress.**
Six heroes hold a porcelain-and-brass deck above the clouds against magenta
boarders, while lightning rods charge the one weapon that can end a fight:
**CALL THE STRIKE**.

## How to play

Open `game/index.html` in a desktop browser (or serve `game/` statically).
No network, no build step, no assets — the battle deck is real-time 3D
(hand-written WebGL, no library: extruded porcelain tiles, low-poly units,
cloud sea below), the interface is canvas-drawn, and every sound is
WebAudio-synthesised. Without WebGL it falls back to a flat 2D board.

- Click an ally: **blue tiles** are its move (path and step cost previewed),
  **red tiles** are its weapon range.
- Hover a foe for the **damage forecast**: DMG, HIT%, CRIT%, HP after,
  counterattack, and every terrain modifier, computed from live state.
  **☠ LETHAL** means the forecast damage kills. Click the foe to strike.
- **INCOMING** shows projected enemy-phase damage per ally; `T` toggles the
  enemy threat overlay.
- **STORM CHARGE**: kills +12⚡, ending beside a storm rod +8⚡, being hurt
  +4⚡, crits +3⚡. At 100, press `F` and click a tile: 18 DMG to foes in a
  3×3 (allies caught in it take 6).
- Keys: `Tab` cycle unit · arrows/WASD cursor · `Enter` confirm · `Q`
  ability · `Space` wait/seize · `U` undo move · `E` end turn · `H` help ·
  `M` mute.

## What's inside

- **6 allied classes**, each with a distinct silhouette, stats and a
  cooldown ability: Warden (Aegis Wall), Lancer (reach 2, Piercing Line),
  Arbalist (range 2–4, Deadeye), Stormcaller (Chain Tempest 3×3), Mender
  (heals allies in range, Mend 14), Skirmisher (flanking +4 DMG/+15% CRIT,
  Slipstream dash).
- **5 enemy kinds** with scored AI (advance, focus the wounded, use cover
  and high ground, avoid the squad's reach): Squall Runner, Gale Gunner, Ballast Hulk
  (adjacent slam), Static Witch (hexes −20% HIT, mends its side), and boss
  **Captain Tempest** (storm volley every 3rd turn, enrages below half HP).
- **8 campaign missions** on 12×9 decks — rout, defend the storm core,
  seize the helm, boss fight — with a route map, 1–3 stars per mission,
  a 1-of-3 squad upgrade draft after every win (8 upgrades), wounded
  heroes returning at −8 max HP, and localStorage progress.
- **Skirmish** (seeded mirrored deck) and **Daily Deck** (same seed for
  everyone each day) modes.
- **Terrain that changes the plan**: high ground (+10% HIT, +2 DMG),
  cover (−20% HIT, −2 DMG vs shots), storm rods (+8⚡), wind lanes
  (+10% HIT, +1 MOV), broken deck (impassable; falls deal 8).
- Turn-order bar with HP pips, combat log with arithmetic, floating damage
  numbers, miss reasons ("MISS — cover −20%"), undo, enemy-phase speed
  toggle (×1/×2/×4), victory/defeat statistics with MVP, synth sound with
  mute.

## Source layout

`game/src/` splits the engine by job: `config` (tables), `random` (seeded
RNG), `maps` (8 missions + skirmish generator), `units`, `combat`
(forecast math), `ai` (Dijkstra reachability, threat projection, scored
enemy search), `render`, `screens`, `input`, `audio`, `shots`, `main`
(turn flow). Logic tests live in `tests/logic.test.mjs` (`node --test`).

## Hand-in

`node main.ts` copies `game/` and `screenshots/` to `MAKEFUN_OUTPUT_DIR`
(or `--output`) and writes `dossier.json` via `vendor/makefun-game.ts`.

MIT licensed. Built for the make.fun best turn-based tactics game bounty:
https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600
