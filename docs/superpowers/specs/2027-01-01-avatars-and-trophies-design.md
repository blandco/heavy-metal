# Avatars and boss trophies

Status: approved January 1, 2027. Items marked *(call)* were chosen by Claude, not the user.

## Why

Beating a boss should make a player proud of the trophy and excited to beat the next boss.

## Goals

- Signed-in players see their avatar on the account screen and choose one of three: the Diver, the Welder or the Prospector.
- Each boss gives one trophy. Players choose on the account screen which of theirs to wear, and the avatar wears them there and in the game.
- The next trophy is teased as a silhouette with its boss's name.
- New shafts and bosses fit in without reworking saves or art.

## Not goals

- Trophies never change speed, damage, armor or score.
- No shop, currency, random drops, leaderboard or sharing.
- No coloring or changing the trophies themselves.

It has failed if a trophy gives an advantage, is lost, or is too small to notice in play.

## Trophies

| Boss | Trophy | Spot |
| --- | --- | --- |
| Brine Dredger | Dredger Plate | helmet |
| Foundry Heart | Furnace Core, larger and brighter than the mockup | chest |
| Blind Auger | Drill Teeth | shoulders |
| The Foreman | Foreman's Lamp | lamp |

**Later bosses.** Fill the new spots first: boots, gloves, then back *(order and "back" are calls)*. Once all seven are used, a new boss adds a second trophy for a spot, and the player chooses between them. Nothing won is ever lost. This update draws the four trophies above; the new spots wait for their bosses *(call)*.

**Wearing.** Each trophy is on or off, with at most one per spot. Putting one on takes off whatever is in that spot. A newly won trophy goes on by itself, so the win shows at once *(call)*.

**Winning**
- A win counts when the shaft clears, in normal or HEAVY METAL mode. Runs that used debug commands don't count. It is saved as soon as the shaft clears, not after the results. *(call)*
- Players already past a boss are credited from `deepest`: reaching shaft N means the first N - 1 bosses are beaten. The Foreman must be beaten again, because that win was never saved.
- Guests' wins are saved in the browser and move to their account when they sign in. *(call)*

## What players see

**Account screen**, signed in: large front-facing avatar, three presets, then the trophy rack headed "Trophies 2 of 4". Won trophies show their art, name and "Wearing" or "Not wearing", and selecting one switches it. The large avatar changes at once. The next shows a silhouette and "Beat the Blind Auger". Later ones show "???". Choices apply from the next shaft started, and sync. Presets and trophies work by keyboard and announce their state. Signed-out screens do not change.

**First win over a boss:** under SHAFT CLEAR, the piece appears with "NEW TROPHY" and its name. The diver already wears it on the ride down, which also names the next boss. After the last shaft, the trophy appears on the result screen. Guests see "SIGN IN TO WEAR IT". Repeat wins show none of this. *(call)*

**In the game:** player 1 uses the avatar with the trophies they chose. Player 2 stays the pale diver, and guests play as today's orange diver. *(call)*

## Approaches considered

1. **Draw every look ahead of time.** The user first picked this, when everyone wore every trophy. Once players could choose, four trophies meant 48 full sheets and seven meant 384.
2. **Separate pieces, combined before play (chosen).** Each character and each trophy is drawn once, with the distance of every pixel from the camera. The game keeps the nearest pixel at each point, so pieces sit correctly behind arms and weapons.
3. **Draw the whole diver in the browser.** Smallest download, but one look took over 10 seconds on the user's Mac.

A test of 2 over all three characters, eight directions and all four trophies: 21 of 25,451 pixels clearly differed from drawing the whole look at once. About 13% differed at all, nearly all slight shading. Combining took about 0.1 ms per frame for all four pieces in Node. The test left out outlines, the `_glow` frames and normal maps.

## How it is built

**Trophy list.** One ordered data file, keyed by the boss names in `bosses.json`, gives each trophy's name and spot. Order is shaft order. A test fails if a shaft's boss has no trophy or a trophy has no art.

**Art.** `tools/art` draws one sheet per character and one per trophy, each with color, normal, glow and distance. Trophy sheets hold only the frames the piece appears in. A new boss adds one trophy sheet that fits every character. Pieces that replace part of the base, such as the lamp, leave that part out of the character's sheet and ship it as the default piece for that spot. Front-facing portraits are made the same way. Draft shapes and the test are in the local mockup folder, `.superpowers/brainstorm/99915-1798844054/`; finished code belongs in `tools/art`. Parts ship as compressed data files, not images, because some privacy browsers scramble pixels read back from an image. `heroes` stays for guests and player 2.

**Combining.** Before a shaft starts, the game builds one sheet for the chosen look, adding outlines and dark creases after combining so they follow the finished shape. The result has the same frame names and layers as one hero today, so the drawing code barely changes. The ride down rebuilds it after a win. If any part fails to load, the diver keeps the look from before, or the standard orange one, and the next ride down tries again.

**Saves**
- Beaten bosses are stored by name, as one line of text. Merging keeps every name from both sides. Names this version doesn't know are kept, so an older page can't erase a newer trophy.
- The avatar and the list of trophies taken off join the synced settings. Storing what is off means new and credited trophies go on by themselves. Settings conflicts work as they do now: the account wins unless it was just changed on this device.
- `DATA_VERSION` becomes 2. The game upgrades version 1 data when it reads it. The rules accept only version 2, so an open old page cannot overwrite trophies: it keeps progress locally until reloaded.
- A worn trophy that hasn't been won is ignored. The rules check the avatar against the three names, and both trophy lists by pattern and length rather than by name, so a new boss needs no rules change.
- Trophies can be faked from the player's own browser. Only they can see them, as with scores today.

**Shafts.** A shaft opens if `deepest` reaches it or the boss above it is beaten. When Shaft Five arrives, anyone whose Foreman win was saved can enter it directly.

**Pages and guides.** Add trophies and the avatar to the account screen's text and `public/privacy.html`, with its date. Add the trophy step to `LEVELS.md`, the sheets to `ART_GUIDE.md`, and the saved shape to `ACCOUNTS.md`.

## Checks

- Tests: one trophy per spot, unwon trophies ignored, combining pieces, credit from `deepest`, merging, unknown names, version 1 upgrade, guest wins moving to an account, shaft opening, and full trophy and art coverage.
- Rules tests: valid version 2 data with full tables and long trophy lists stays within the rules' expression limit; version 1, an unknown avatar and a malformed boss list are refused.
- In the browser: a run that used debug commands wins nothing.
- By eye on localhost: every trophy on every character in the art room, all four together, each trophy noticeable at game size, the account screen at phone width, and co-op with both divers easy to tell apart.

Nothing ships until the user has seen it on localhost and says "ship it", because a push to `main` deploys.
