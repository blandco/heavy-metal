/** Public by design: it only says which project to talk to. firestore.rules protects the data. */
const LIVE = {
  apiKey: 'AIzaSyCzJi-t0H1angt8NCrIZOUYTV5mwjJmL-c',
  authDomain: 'heavy-metal-game.firebaseapp.com',
  projectId: 'heavy-metal-game',
  appId: '1:811428642862:web:a9012654dbf2c89204dfbf',
};

/** Development talks to the local emulators, which accept any "demo-" project. */
export const FIREBASE_CONFIG = import.meta.env.DEV
  ? { apiKey: 'demo', authDomain: 'demo-heavy-metal.firebaseapp.com', projectId: 'demo-heavy-metal', appId: 'demo' }
  : LIVE;
