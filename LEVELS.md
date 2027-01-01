# Adding a level

A level is one JSON file. The engine reads it, and everything it names is looked up in a registry, so a level made of existing parts needs no code.

## The short version

1. Copy `src/data/levels/foundry.json` and edit it.
2. Import it in `src/levels.ts` and add it to `LEVELS`, in the order it is played.
3. Run `npm test`. `tests/level.test.ts` checks every listed level: names, reachable pads, and a bot that must finish it.

The lift ride, carry-over, level select and ending all follow from that list.

## The file

| Field | Meaning |
| --- | --- |
| `name` | Shown on arrival, on the lift and in the level select |
| `theme` | A key of `src/data/themes.json` |
| `boss` | A key of `BOSSES` |
| `music` | `level` and `boss`, each a song in `src/audio/music.ts` |
| `pads` | Which challenge each digit starts |
| `outro` | Shown on the ride down, or as the ending if it is the last level |
| `parSeconds` | Time bonus target |
| `zones` | Floor, ambient color and lamp strength from a row upward |
| `waves` | Machines that enter from the top; `pack` sends several per column, `behind` brings them in from below |
| `rows` | The map, top row first, 20 characters each |

`fromRow` and `row` count from the bottom, where the players start.

| Tile | | Tile | |
| --- | --- | --- | --- |
| `.` | floor | `#` | wall |
| `~` | water, slows | `%` | cracked wall, needs a blast |
| `s` | slag, burns players | `c` `k` `p` | crystal, crate, pillar |
| `^ v < >` | conveyor | `=` and the pipe character | rail |
| `x` | parked cart | `X` `V` | cart rolling on a rail: across, up and down |
| `W T D` | walker, turret, drill | `B L M` | shieldbearer, slag lobber, spark mite |
| `G U F S` | gas pocket, lurker, flitter, snuffer | `O R E H` | beacon, mirror, mender, tether (place two) |
| `r b d h` | rivet gun, brine cutter, charges, armor | `1 2 3 4` | challenge pads |

## Map rules

- The top 12 rows are the boss arena. Keep them free of pads.
- The camera stops with a pad about six rows from the top of the view. Leave five open rows above it and four below.
- Keep a route to every pad that breaks nothing and burns nobody. The test enforces this.
- Give nothing away behind `%` that a player needs. Nobody is ever put down in a walled-off pocket.
- Beacons go dark while a challenge runs, so they may stand near a pad.
- Every digit on the map needs an entry in `pads`.
- Place each of the four pads twice, so a failed or skipped one is not the last chance.
- The first four pads should all be reachable in about 90 seconds.

## New parts

Each kind of part has a rules entry and a look. For enemies and bosses the compiler lists what is missing.

| To add | Numbers | Rules | Look |
| --- | --- | --- | --- |
| Enemy | `data/enemies.json` | `sim/enemies`, then `BEHAVIORS` | `ENEMY_LOOKS` in `render/enemy-looks.ts` |
| Challenge | `data/challenges.json` | `sim/challenges`, then `RULES` | `pad_{name}` in the `props` atlas; extra floor markings in `render/hazards-view.ts` |
| Boss | `data/bosses.json` | extend `Boss` in `sim/bosses`, then `BOSSES` | `BOSS_LOOKS` in `render/boss-looks.ts` |
| Trophy, one for each boss | `data/trophies.json`, in shaft order | none | `TROPHIES` in `tools/art/avatars.mjs`, then `npm run art avatars` |
| Theme | `data/themes.json` | none | an atlas with the tile frames in `ART_GUIDE.md`, listed in `data/atlases.json` |
| Song | none | `SONGS` in `audio/music.ts` | none |
| Map letter | none | `ENTITIES` or `TILES` in `sim/level.ts` | `render/level-view.ts` for tiles |

A boss gets more stages by returning `true` from `nextStage`. Draw a boss made of pieces with the `part(i)` argument of its look. The shared `Boss` class handles health, the HEAVY METAL damage cap and missing-module drops.

Every boss gives a trophy, and the tests fail without one. Trophies only change how the diver looks. Each goes in a `spot`, and one shows in each spot at a time. Use up the empty spots first: boots, gloves, then back. After that, share one, and players choose between the two. Beaten bosses are saved by name, so never rename one.

A theme atlas may include its own `pillar_0` or `crystal_{n}`. Anything it leaves out comes from `props`.

Light beams live in `world.beams`, rebuilt every tick. Call `world.shine` for one that stops at walls, and say whom it hurts. They are drawn for you.

An enemy can name the only thing that hurts it with `onlyHurtBy`, block shots with `blocks`, and send them back with `reflects`.

The rules in `src/sim` never import Phaser. They push events, and the view, HUD and audio react to them. A new event goes in `SimEvent` in `sim/types.ts`.

Look at new art at `/artroom.html`, which can spawn every enemy.
