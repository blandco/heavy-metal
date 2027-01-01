import { defineConfig } from 'vite';

// Only index.html ships. artroom.html and announcer.html are developer pages, served by `npm run dev`.
export default defineConfig({
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2000,
  },
});
