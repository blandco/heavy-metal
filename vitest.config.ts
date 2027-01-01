import { configDefaults, defineConfig } from 'vitest/config';

// The rules tests need the Firestore emulator: `npm run test:rules`.
export default defineConfig({ test: { exclude: [...configDefaults.exclude, 'tests/rules/**'] } });
