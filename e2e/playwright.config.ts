import { defineConfig, devices } from '@playwright/test';
import { API, OUT, ROOT, WEB } from './stack/places.ts';

/*
 * The journeys a reader takes, on the built app and the real API (npm run test:browser). They need
 * the dev stack's Postgres and file store, and the voice files (npm run voices -w frontend). Each test
 * makes a library of its own, so they run at once.
 */
/** The size the tests measure pages in. */
const VIEW = { width: 1100, height: 760 };
/**
 * What the tests' Chrome goes without: the computer's own pause key, which goes to every browser with a
 * sound playing and would stop a test's voice. Chrome keeps only the last such list it's given, so what
 * Playwright turns off itself (its chromiumSwitches.ts) is here too.
 */
const CHROME_WITHOUT = [
  'HardwareMediaKeyHandling',
  'AvoidUnnecessaryBeforeUnloadCheckSync', 'DestroyProfileOnBrowserClose', 'HttpsUpgrades', 'HttpsFirstBalancedModeAutoEnable',
  'LensOverlay', 'MediaRouter', 'PaintHolding', 'ThirdPartyStoragePartitioning', 'AvoidCorsURLLoaderRestartOnRedirect',
  'OptimizationHints', 'NetworkTimeServiceQuerying', 'AimEnabled', 'PreconnectToSearch',
];
const reuse = Boolean(process.env.E2E_REUSE);

export default defineConfig({
  testDir: './tests',
  outputDir: `${OUT}/results`,
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  timeout: 30_000,
  expect: { timeout: 10_000 },
  reporter: 'list',
  use: {
    baseURL: WEB,
    // No moving parts to wait for.
    contextOptions: { reducedMotion: 'reduce' },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  // Safari's own engine too: it lays out pages, keeps files and handles touch its own way.
  projects: [
    { name: 'chrome', use: { ...devices['Desktop Chrome'], viewport: VIEW, launchOptions: { args: [`--disable-features=${CHROME_WITHOUT.join(',')}`] } } },
    { name: 'safari', use: { ...devices['Desktop Safari'], viewport: VIEW, deviceScaleFactor: 1 } },
  ],
  // E2E_REUSE=1: uses a stack left running (npx tsx e2e/stack/api.ts, and app.ts), to try one test over and over.
  webServer: [
    { command: 'npx tsx e2e/stack/api.ts', cwd: ROOT, url: `${API}/health`, timeout: 60_000, reuseExistingServer: reuse, gracefulShutdown: { signal: 'SIGTERM', timeout: 3000 } },
    { command: 'npx tsx e2e/stack/app.ts', cwd: ROOT, url: WEB, timeout: 90_000, reuseExistingServer: reuse, gracefulShutdown: { signal: 'SIGTERM', timeout: 3000 } },
  ],
});
