/**
 * The two places a page can come from: a Chromium launched by this process,
 * or an already running browser reached over CDP.
 *
 * Both satisfy the same small interface, so the fetcher never sees Playwright:
 *
 *   browser.connect()  -> session
 *   session.openPage() -> page
 *   session.close()
 *   page.goto(url, { timeoutMs, waitUntil }) -> { status, contentType, url } | null
 *   page.waitForReload({ waitMs, waitUntil })
 *   page.content() -> html
 *   page.url()
 *   page.close()
 *
 * `page.goto` rejects with an error named `TimeoutError` when it times out.
 */
const { AUTOMATION_ARGS } = require('./config');

const noop = () => {};

function buildLaunchOptions(config) {
  return {
    channel: config.channel,
    headless: config.headless,
    args: [
      ...AUTOMATION_ARGS,
      ...(config.noSandbox ? ['--no-sandbox', '--disable-setuid-sandbox'] : []),
    ],
    ...(config.slowMoMs > 0 ? { slowMo: config.slowMoMs } : {}),
    ...(config.proxy ? { proxy: config.proxy } : {}),
  };
}

function buildContextOptions(config, browserVersion, { correlationId } = {}) {
  return {
    userAgent:
      config.userAgent ||
      `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${browserVersion} Safari/537.36`,
    locale: config.locale,
    timezoneId: config.timezoneId,
    viewport: config.viewport,
    isMobile: false,
    hasTouch: false,
    extraHTTPHeaders: {
      'Accept-Language': 'de-DE,de;q=0.9,en;q=0.8',
      ...(correlationId ? { 'X-Request-Id': correlationId } : {}),
    },
  };
}

/** Runs inside the page. */
function maskWebdriver() {
  Object.defineProperty(navigator, 'webdriver', {
    get: () => undefined,
  });
}

function wrapPage(page, close) {
  return {
    async goto(url, { timeoutMs, waitUntil }) {
      const response = await page.goto(url, { timeout: timeoutMs, waitUntil });
      if (!response) return null;

      return {
        status: response.status(),
        contentType: response.headers()['content-type'] || '',
        url: response.url(),
      };
    },

    async waitForReload({ waitMs, waitUntil }) {
      await Promise.race([
        page.waitForNavigation({ waitUntil, timeout: waitMs }).catch(() => null),
        page.waitForTimeout(waitMs),
      ]);
      await page
        .waitForLoadState('domcontentloaded', {
          timeout: Math.min(3_000, waitMs),
        })
        .catch(() => null);
    },

    content: () => page.content(),
    url: () => page.url(),
    close,
  };
}

/** A Chromium launched and owned by this process; every page gets its own context. */
function launchedChromium(config) {
  return {
    async connect() {
      const { chromium } = require('playwright');
      const browser = await chromium.launch(buildLaunchOptions(config));

      return {
        async openPage(options) {
          const context = await browser.newContext(
            buildContextOptions(config, browser.version(), options)
          );
          try {
            await context.addInitScript(maskWebdriver);
            const page = await context.newPage();

            return wrapPage(page, async () => {
              await page.close().catch(noop);
              await context.close().catch(noop);
            });
          } catch (error) {
            await context.close().catch(noop);
            throw error;
          }
        },

        close: () => browser.close(),
      };
    },
  };
}

/**
 * A browser that is already running, reached over CDP. Pages open in its
 * existing context, which belongs to that browser and is left open.
 */
function hostBrowserOverCdp(config) {
  return {
    async connect() {
      const { chromium } = require('playwright');
      const browser = await chromium.connectOverCDP(config.cdpEndpoint);

      return {
        async openPage() {
          const context = browser.contexts()[0] || (await browser.newContext());
          await context.addInitScript(maskWebdriver);
          const page = await context.newPage();

          return wrapPage(page, () => page.close());
        },

        // For a browser reached over CDP this only drops the connection.
        close: () => browser.close(),
      };
    },
  };
}

function browserFor(config) {
  return config.cdpEndpoint
    ? hostBrowserOverCdp(config)
    : launchedChromium(config);
}

module.exports = {
  browserFor,
  buildContextOptions,
  buildLaunchOptions,
  hostBrowserOverCdp,
  launchedChromium,
};
