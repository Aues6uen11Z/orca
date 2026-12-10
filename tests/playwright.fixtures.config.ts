import { defineConfig } from '@stablyai/playwright-test'

export default defineConfig({
  testDir: './e2e/golden-journeys',
  testMatch: 'golden-trae-model-metadata.spec.ts',
  captureGitInfo: { commit: false, diff: false },
  forbidOnly: Boolean(process.env.CI),
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: 'list',
  use: { headless: true, trace: 'retain-on-failure', screenshot: 'only-on-failure' }
})
