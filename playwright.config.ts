import { defineConfig, devices } from '@playwright/test';

// Choix de cookies déjà fait (refus) : le bandeau de consentement ne masque pas les éléments testés.
// tests/consent.spec.ts repart d'un navigateur vierge pour tester le bandeau lui-même.
const consentGiven = { cookies: [], origins: [{ origin: 'http://localhost:3200', localStorage: [{ name: 'de-consent', value: JSON.stringify({ v: 2, ads: false, visit: false, at: Date.now() }) }] }] };

export default defineConfig({
  testDir: './tests',
  timeout: 60_000,
  fullyParallel: true,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:3200',
    storageState: consentGiven,
    trace: 'off',
    launchOptions: { executablePath: process.env.PW_CHROMIUM || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: { command: 'LEAD_LOCAL_SINK=1 RATE_LIMIT_MAX=6 npx next start -p 3200', url: 'http://localhost:3200', reuseExistingServer: true, timeout: 120_000 },
});
