import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { setupFiles: ['tools/remote/told.ts'], testTimeout: 900000, hookTimeout: 900000 } });
