import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'e2e',
  timeout: 30_000,
  use: { baseURL: 'http://localhost:4176', viewport: { width: 1280, height: 860 } },
  webServer: { command: 'npx vite preview --port 4176 --strictPort', url: 'http://localhost:4176', reuseExistingServer: !process.env.CI },
});
