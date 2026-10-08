const { chromium } = require('playwright');

const DEFAULT_ARGS = ['--disable-blink-features=AutomationControlled'];

let browserPromise;

function parseHeadless(value) {
  if (value == null || value === '') return true;
  return !['0', 'false', 'no'].includes(String(value).toLowerCase());
}

function buildProxyConfig() {
  const server = process.env.PLAYWRIGHT_PROXY_SERVER;
  if (!server) return undefined;

  return {
    server,
    ...(process.env.PLAYWRIGHT_PROXY_USERNAME
      ? { username: process.env.PLAYWRIGHT_PROXY_USERNAME }
      : {}),
    ...(process.env.PLAYWRIGHT_PROXY_PASSWORD
      ? { password: process.env.PLAYWRIGHT_PROXY_PASSWORD }
      : {}),
  };
}

async function getBrowser() {
  if (!browserPromise) {
    const browserName = process.env.PLAYWRIGHT_BROWSER || 'chromium';
    if (browserName !== 'chromium') {
      throw new Error(`Unsupported Playwright browser: ${browserName}`);
    }

    const slowMo = Number(process.env.PLAYWRIGHT_SLOW_MO_MS || 0);
    const proxy = buildProxyConfig();

    browserPromise = chromium
      .launch({
        channel: process.env.PLAYWRIGHT_CHANNEL || 'chromium',
        headless: parseHeadless(process.env.PLAYWRIGHT_HEADLESS),
        args: DEFAULT_ARGS,
        ...(slowMo > 0 ? { slowMo } : {}),
        ...(proxy ? { proxy } : {}),
      })
      .catch((error) => {
        browserPromise = undefined;
        throw error;
      });
  }

  return browserPromise;
}

async function newPageContext(options = {}) {
  const browser = await getBrowser();
  const chromiumVersion = browser.version();
  const userAgent =
    process.env.PLAYWRIGHT_USER_AGENT ||
    `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromiumVersion} Safari/537.36`;

  const context = await browser.newContext({
    userAgent,
    locale: process.env.PLAYWRIGHT_LOCALE || 'de-DE',
    timezoneId: process.env.PLAYWRIGHT_TIMEZONE || 'Europe/Berlin',
    viewport: { width: 1365, height: 768 },
    isMobile: false,
    hasTouch: false,
    extraHTTPHeaders: {
      'Accept-Language': 'de-DE,de;q=0.9,en;q=0.8',
      ...(options.correlationId
        ? { 'X-Request-Id': options.correlationId }
        : {}),
    },
  });
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', {
      get: () => undefined,
    });
  });
  const page = await context.newPage();

  return { context, page };
}

async function closeBrowser() {
  if (!browserPromise) return;

  const browser = await browserPromise;
  browserPromise = undefined;
  await browser.close();
}

module.exports = {
  closeBrowser,
  getBrowser,
  newPageContext,
};
