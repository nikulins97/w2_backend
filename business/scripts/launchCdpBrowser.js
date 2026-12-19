require('dotenv').config();

const { chromium } = require('playwright');

const {
  AUTOMATION_ARGS,
  readBrowserSettings,
} = require('../ads/adPageFetcher/config');

function parseHeadless(value) {
  if (value == null || value === '') return false;
  return !['0', 'false', 'no'].includes(String(value).toLowerCase());
}

async function main() {
  const host = process.env.PLAYWRIGHT_CDP_HOST || '0.0.0.0';
  const port = Number(process.env.PLAYWRIGHT_CDP_PORT || 9222);
  const userDataDir =
    process.env.PLAYWRIGHT_CDP_USER_DATA_DIR ||
    '/tmp/mobilede-playwright-profile';

  // Same channel, locale, timezone and viewport as a Chromium launched by the service.
  const { channel, locale, timezoneId, viewport } = readBrowserSettings(
    process.env
  );

  const context = await chromium.launchPersistentContext(userDataDir, {
    channel,
    headless: parseHeadless(process.env.PLAYWRIGHT_CDP_HEADLESS),
    locale,
    timezoneId,
    viewport,
    args: [
      `--remote-debugging-address=${host}`,
      `--remote-debugging-port=${port}`,
      ...AUTOMATION_ARGS,
    ],
  });

  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', {
      get: () => undefined,
    });
  });

  console.log(`CDP browser listening on http://${host}:${port}`);
  console.log(`User data dir: ${userDataDir}`);

  const shutdown = async () => {
    await context.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
