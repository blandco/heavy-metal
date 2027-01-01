import { defineConfig } from 'vite';

// Only index.html ships. artroom.html and announcer.html are developer pages, served by `npm run dev`.
export default defineConfig({
  // Loaded on demand, so without this the dev server reloads the page at the first sign-in.
  optimizeDeps: { include: ['firebase/app', 'firebase/auth', 'firebase/firestore/lite'] },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2000,
  },
});
