# Art guide

All art loads from atlases in `public/atlases`. Replace a sheet, keep its frame names, and the game picks it up without code changes. Check the result at `/artroom.html`.

## How the current art is made

`npm run art` models each sprite in 3D, renders it from above, and reduces it to the palette. It writes the color sheet, the matching normal map and the JSON. **It overwrites every atlas**, so once a sheet is hand-drawn, remove its line from `tools/art/build.mjs`.

`npm run art seam fx` draws only the sheets you name.

`node tools/art/preview.mjs out.png 3 'heroes:torso_rivet'` makes an enlarged contact sheet.

## Files

| Atlas | Lit | Holds |
| --- | --- | --- |
| `heroes` | yes | Both divers |
| `enemies` | yes | Machines and the boss |
| `props` | yes | Crystals, crates, modules, pickups, pads, pipes, the cannon |
| `terrain` | yes | Floors, walls, rubble |
| `foundry` | yes | Shaft Two: its tileset, machines, challenge props and boss |
| `seam` | yes | Shaft Three: the same, in coal |
| `bottom` | yes | Shaft Four: the same, in crystal |
| `fx` | no | Bullets, flashes, explosions, smoke, glows |
| `trophies` | no | One icon for each boss's trophy, 112x64 |

Each lit atlas is three files: `name.png`, `name_n.png` and `name.json` (Phaser JSON hash). The normal map must have the same size and layout as the color sheet. To add an atlas, list it in `src/data/atlases.json`.

## Avatars and trophies

Signed-in players choose an avatar and wear trophies, so their diver is put together in the browser. `npm run art avatars` draws the pieces from `tools/art/avatars.mjs` into `public/atlases/avatars`, one for each avatar, each trophy and the plain `lamp`, plus `portraits` for the account screen.

- A piece is drawn alone, without an outline, along with how far each pixel is from the camera. The game keeps the nearest pixel, then adds the creases and outline (`src/render/combine.ts`).
- Avatars have every `hero1` frame, without the prefix. Trophies have `torso_{dir}` and `down_0`, which suit every avatar and gun. Boots give `legs` instead of `shapes`, so they get every `legs_` frame and follow the feet.
- These are data files, not images, because some privacy browsers alter pixels read back from an image. They can't be painted by hand.
- A trophy has to read from above at game size. Change the outline of the helmet or shoulders, or make it glow.

Try every combination under "Player 1" at `/artroom.html`.

Fonts are `public/fonts/small`, `medium`, `big` and `chrome`, each a PNG and BMFont XML. They hold capitals, digits and basic punctuation.

## Rules

- Draw at 1:1 for a 640x360 screen. No smoothing and no partial transparency on lit sprites.
- The camera looks down from about 54 degrees above the floor. Show the top and the south face.
- One-pixel outline in `#0b1a24` around every actor and prop.
- Light comes from the game. Keep painted shading soft, with a gentle highlight at the upper left.
- Normal maps: red is right, green is up, blue is toward the viewer. Flat is `#8080ff`.
- A `_glow` frame holds only the pixels that light themselves, such as lamps and eyes. It has the same size as its base frame and is optional.
- `#ff2a5f` pink-red belongs to enemy bullets. Do not use it anywhere else.

## Site icon

`npm run art icons` draws the diver's helmet to `public/favicon.png` and `public/apple-touch-icon.png`.

## Palette

Ramps run dark to light. The source is `tools/art/palette.mjs`.

| Ramp | Colors | Used for |
| --- | --- | --- |
| salt | `#6f868e` `#90a6ab` `#b7c7c7` `#d5dfdc` `#f3f6f0` | Salt floors, rubble |
| rock | `#122a35` `#1c3d49` `#2a5560` `#3d6f78` `#5b9096` | Tunnels, walls |
| iron | `#15181f` `#242934` `#383e4b` `#565d6b` `#838b98` | Foundry floors and wall tops |
| brick | `#1e1212` `#33201d` `#4b2f28` `#694538` `#8c6350` | Foundry wall faces, hot rooms |
| water | `#062630` `#0c3a46` `#17606c` `#2f8f95` `#7fd0cb` | Reference for the water shader |
| orange | `#6e2a0c` `#b84a0c` `#ee6a14` `#ff8f33` `#ffc27a` | Player 1, hazards, modules |
| teal | `#0a3440` `#125260` `#1f7f88` `#39a9aa` `#8fdcd2` | Player 2 trim, tanks |
| suit | `#5a6a70` `#8a9a9c` `#b9c6c2` `#dfe6de` `#ffffff` | Player 2 |
| steel | `#26343d` `#3d4e58` `#5f727b` `#8fa2a9` `#cfdadc` | Guns, machine parts |
| dark | `#0e1a21` `#18262e` `#26363f` `#374a54` `#526973` | Rubber, barrels |
| rust | `#3a1a10` `#62301a` `#8f4b26` `#b56a38` `#d99a5e` | Machine hulls, cracked walls |
| brass | `#5b3c12` `#8f6420` `#c2913a` `#e6bd62` `#fbe6a6` | Helmets, fittings |
| glass | `#062630` `#0c3a46` `#155565` `#3c98a0` `#d9f6ee` | Visors |
| wood | `#38261a` `#5a3d28` `#7f5a3b` `#a27a52` `#c9a478` | Crates |
| cobalt | `#14235a` `#213c94` `#335dcc` `#5b89ee` `#a9c6ff` | The Welder |
| moss | `#1f3a14` `#34601f` `#50882d` `#79b046` `#bfdf8a` | The Prospector |
| skin | `#6b3a26` `#96583a` `#bf7d55` `#dda27a` `#f3cba8` | The Prospector |
| lamp | `#ffd873` `#ffe79c` `#fff3c4` `#fffbe6` `#ffffff` | Lamps (glows) |
| eye | `#d11f2f` `#ff3b3b` `#ff6a4d` `#ff9c70` `#ffe0c0` | Machine eyes (glows) |
| crystal | `#2aa7a5` `#4fd0c6` `#86eadb` `#bff8ec` `#ffffff` | Crystals (glows) |
| danger | `#ff2a5f` `#ff5a86` `#ffffff` | Enemy bullets only |
| hot | `#d94a0a` `#ff7a1a` `#ffa63d` `#ffd873` `#fff6d0` | Molten and powered parts (glows) |
| coal | `#0a0b0f` `#14161c` `#20232b` `#323640` `#59606d` | Shaft Three floors and walls |
| shale | `#12121c` `#1e1f30` `#2f3048` `#474a68` `#6f7495` | Shaft Three boss room |
| ice | `#0d1630` `#182848` `#2a4470` `#4d739f` `#9fc4dc` | Shaft Four crystal floors, wall faces |
| night | `#0a0c1c` `#131730` `#1f2547` `#323a68` `#565f95` | Shaft Four stone and metal |
| fungus | `#12603e` `#1c8f5c` `#35c77c` `#7cf0a2` `#c9ffd4` | Glowing growths, nests (glows) |
| violet | `#4a28a0` `#6a3fd0` `#8d62f0` `#b28cff` `#e2d2ff` | Snuffer, Shaft Four crystals (glows) |
| ember | `#8a3a08` `#c25410` `#ee6a14` `#ff8f33` `#ffb45a` | Floor plates, arrows (glows) |
| aqua | `#0f5a60` `#1f8d90` `#2aa7a5` `#4fd0c6` `#86eadb` | Floor plates (glows) |
| glare | `#7a5cf0` `#a78bff` `#cdbcff` `#eee6ff` `#ffffff` | Enemy light: beacons, tethers, the Foreman (glows) |

## Frames

`{dir}` is one of `e se s sw w nw n ne`. Frame numbers start at 0. "Anchor" is the point in the frame that touches the ground.

| Frame name | Size | Count | Anchor |
| --- | --- | --- | --- |
| `hero1_legs_idle_{dir}_0` | 64x64 | 1 | 32, 42 |
| `hero1_legs_walk_{dir}_{n}` | 64x64 | 8 | 32, 42 |
| `hero1_torso_{gun}_{dir}` | 64x64 | 1 | 32, 42 |
| `hero1_down_0` | 64x64 | 1 | 32, 42 |
| `walker_walk_{dir}_{n}` | 56x56 | 6 | 28, 36 |
| `turret_idle_{dir}_0` | 56x56 | 1 | 28, 36 |
| `drill_mound_{n}`, `drill_erupt_{n}`, `drill_surface_{n}` | 64x80 | 4 each | 32, 54 |
| `cart_roll_{e or w}_{n}` | 64x56 | 4 | 32, 36 |
| `powder_roll_{e or s}_{n}` | 64x56 | 4 | 32, 36 |
| `boss_idle_{n}`, `boss_enraged_{n}` | 144x128 | 4 each | 72, 74 |
| `crystal_{n}` | 40x56 | 3 variants | 20, 34 |
| `crate_0`, `pillar_0`, `target_0` | 40x56 | 1 | 20, 34 |
| `module_{coil, lens, piston, core}` | 40x40 | 1 | 20, 27 |
| `pickup_{rivetGun, brineCutter, charges, armor}` | 40x40 | 1 | 20, 27 |
| `pad_{name of a challenge}`, `pad_done` | 56x48 | 1 | 28, 28 |
| `charge_0` | 24x32 | 1 | 12, 22 |
| `cannon_0` | 128x80 | 1 | center |
| `pipe_v_0` | 40x128 | 1 | center |
| `floor_salt_{n}`, `floor_tunnel_{n}` | 32x32 | 64: an 8x8 seamless picture | tile |
| `wall_top_{n}` | 32x32 | 16: a 4x4 seamless picture | tile |
| `wall_face_{n}`, `wall_cracked_{n}`, `rubble_{n}` | 32x32 | 4 variants | tile |
| `rail_h`, `rail_v` | 32x32 | 1 | tile |
| `belt_{n, s, w or e}_{n}` | 32x32 | 4; the pattern moves 4 pixels a frame | tile |
| `wall_edge_{mask}` | 32x32 | 1 to 7: north 1, east 2, west 4 | tile |

The `foundry` atlas has the same tile frames in its own look, with floors `floor_iron_{n}`, `floor_grate_{n}` and `floor_brick_{n}`, its own `pillar_0` and `crystal_{n}`, and these:

| Frame name | Size | Count | Anchor |
| --- | --- | --- | --- |
| `bearer_walk_{dir}_{n}` | 64x64 | 6 | 32, 42 |
| `lobber_idle_{dir}_0`, `lobber_aim_{dir}_0` | 64x64 | 1 | 32, 42 |
| `mite_run_{dir}_{n}` | 32x32 | 4 | 16, 21 |
| `husk_0` | 64x64 | 1 | 32, 42 |
| `shell_0` | 20x24 | 1 | 10, 15 |
| `generator_{n}` | 72x64 | 4 | 36, 40 |
| `switch_{off, next, done}_0` | 40x40 | 1 | 20, 22 |
| `crucible_idle_{n}`, `crucible_cracked_{n}` | 144x128 | 4 each | 72, 80 |
| `core_walk_{n}`, `core_enraged_{n}` | 96x96 | 6 each | 48, 62 |
| `core_leap_0` | 96x96 | 1 | 48, 62 |

The `seam` atlas has floors `floor_boards_{n}`, `floor_coal_{n}` and `floor_shale_{n}`, and these:

| Frame name | Size | Count | Anchor |
| --- | --- | --- | --- |
| `auger_body_cracked_{n}` | 96x96 | 8 | 48, 60 |
| `auger_body_plated_{n}` | 96x96 | 8 | 48, 60 |
| `auger_head_{cracked or plated}_{0 to 15}_{n}` | 96x96 | 2; directions in sixteenths of a turn | 48, 60 |
| `crystal_{n}` | 40x56 | 3 | 20, 34 |
| `flitter_fly_{dir}_{n}` | 40x40 | 4 | 20, 26 |
| `hive_{n}` | 64x64 | 4 | 32, 42 |
| `lamp_off_0` | 40x56 | 1 | 20, 42 |
| `lamp_on_0` | 40x56 | 1 | 20, 42 |
| `lantern_0` | 48x64 | 1 | 24, 48 |
| `lurker_walk_{dir}_{n}` | 64x64 | 4 | 32, 42 |
| `pillar_0` | 40x56 | 1 | 20, 34 |
| `plate_{0 to 3}_{on or off}` | 44x44 | 1 | 22, 24 |
| `snuffer_aim_{dir}_0` | 64x72 | 1 | 32, 50 |
| `snuffer_idle_{dir}_{n}` | 64x72 | 4 | 32, 50 |
| `vent_0` | 40x40 | 1 | 20, 22 |

The `bottom` atlas has floors `floor_crystal_{n}`, `floor_inlay_{n}` and `floor_vein_{n}`, and these:

| Frame name | Size | Count | Anchor |
| --- | --- | --- | --- |
| `beacon_idle_0` | 56x72 | 1 | 28, 50 |
| `beacon_turned_0` | 56x72 | 1 | 28, 50 |
| `boulder_0` | 40x56 | 1 | 20, 34 |
| `crystal_{n}` | 40x56 | 3 | 20, 34 |
| `emitter_{dir}` | 64x64 | 1 | 32, 42 |
| `mender_fly_{dir}_{n}` | 64x64 | 4 | 32, 42 |
| `mind_fly_{n}` | 48x40 | 4 | 24, 26 |
| `mirror_idle_{dir}_{n}` | 64x64 | 4 | 32, 42 |
| `overseer_open_{n}` | 144x128 | 4 | 72, 80 |
| `overseer_shield_{n}` | 144x128 | 4 | 72, 80 |
| `pillar_0` | 40x56 | 1 | 20, 34 |
| `prism_{dir}` | 56x64 | 1 | 28, 42 |
| `receiver_off_0` | 56x72 | 1 | 28, 50 |
| `receiver_on_0` | 56x72 | 1 | 28, 50 |
| `rock_0` | 28x28 | 1 | 14, 18 |
| `salvage_enraged_{n}` | 144x128 | 4 | 72, 80 |
| `salvage_idle_{n}` | 144x128 | 4 | 72, 80 |
| `tether_fly_{n}` | 40x40 | 4 | 20, 26 |
| `wreck_{n}` | 72x70 | 4 | 36, 42 |

`{gun}` is `rivet`, `cutter` or `heavyMetal`. Player 2 uses `hero2_` with the same names. Legs and torso are separate because aim and movement are independent; recoil and bobbing move the torso in code.

Anchors, frame counts and animation speeds live in `src/data/sprites.json`. Change them there if new art uses different values.

## Effects

These are unlit and centered on their position. The game tints the white ones.

| Frame name | Size | Count | White |
| --- | --- | --- | --- |
| `bullet_rivetGun_{dir}` | 18x18 | 1 | no |
| `bullet_brineCutter_{dir}` | 28x28 | 1 | no |
| `bullet_heavyMetal_{dir}` | 64x64 | 1 | no |
| `muzzle_{dir}_{n}` | 40x40 | 3 | no |
| `enemy_bullet_{n}` | 16x16 | 2 | no |
| `explosion_{n}` | 64x64 | 8 | no |
| `casing_{n}` | 8x8 | 4 | no |
| `reticle` | 15x15 | 1 | no |
| `arrow` | 24x16 | 1 | no |
| `smoke_{n}` | 32x32 | 5 | yes |
| `splash_{n}` | 32x24 | 5 | yes |
| `shard_{n}` | 9x9 | 4 | yes |
| `scorch_0`, `scorch_1` | 72x56, 40x32 | 1 | yes |
| `glow`, `ring` | 128x128 | 1 | yes |
| `burst_0`, `burst_1` | 372x128, 492x172 | 1 | no |
| `burst_metal_0`, `burst_metal_1` | 372x128, 432x164 | 1 | no |
| `infinity` | 44x22 | 1 | no |
| `shaft` | 96x192 | 1 | yes |
| `shadow` | 48x28 | 1 | yes |
| `warn` | 48x32 | 1 | yes |
| `blast` | 192x192, radius 90 | 1 | yes |
| `pour_{n}` | 62x64, tiles downward | 4 | no |
| `cloud_{n}` | 148x148 | 3 | yes |
| `white` | 8x8 | 1 | yes |
| `spark` | 3x3 | 1 | yes |
| `pixel` | 2x2 | 1 | yes |

`scorch_0` is the large mark and `scorch_1` the small one.
