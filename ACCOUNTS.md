# Accounts and saved data

Signing in is optional. Guests keep their progress in the browser and never contact Firebase.

- `src/storage.ts` keeps each player's progress apart in the browser.
- `src/account/account.ts` decides who is playing and when to sync. `firebase.ts` is the only file that touches the SDK, and loads on demand.
- `src/account/player-data.ts` merges a browser's progress with the account's. Scores and unlocks only ever add up; settings come from the account unless they were just changed here. Graphics quality and reduced effects stay on the device.
- `firestore.rules` allows each player their own `players/{uid}` document and nothing else. To change its shape, raise `DATA_VERSION` and update the rules and `tests/rules`.

Scores come from the player's browser, so a player can fake their own. That only affects their own table. A shared leaderboard would need scores checked on a server.

## Working on it

Run `npm run emulators` beside `npm run dev`. Development always uses the emulators, never real accounts. No email is sent: the confirmation link appears in the emulator's output. `npm run test:rules` checks the rules, and needs the emulators stopped and Java 21 or later.

Use `npm run dev` to test sign-in, not `npm run preview`, which talks to the live project.
