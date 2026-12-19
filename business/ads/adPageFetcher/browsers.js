/**
 * The two places a page can come from: a Chromium launched by this process,
 * or an already running browser reached over CDP.
 *
 * Both satisfy the same small interface, so the fetcher never sees Playwright:
 *
 *   browser.connect()  -> session
 *   session.openPage() -> page
 *   session.onDisconnected(listener)  the browser crashed or the connection dropped
 *   session.close()                   whatever its pages are doing then rejects
 *   page.goto(url, { timeoutMs, waitUntil }) -> { status, contentType, url } | null
 *   page.waitForReload({ waitMs, waitUntil }) -> { status, contentType, url } | null
 *     waits for the page to load a new document; null if it did not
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

function buildContextOptions(config, browserVersion) {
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
    },
  };
}

/** Runs inside the page. */
function maskWebdriver() {
  Object.defineProperty(navigator, 'webdriver', {
    get: () => undefined,
  });
}

function describeResponse(response) {
  return {
    status: response.status(),
    contentType: response.headers()['content-type'] || '',
    url: response.url(),
  };
}

function wrapPage(page, close) {
  // The response the page's current document came with. Kept up to date from
  // the moment the page opens, so a reload is noticed whenever it happens.
  let lastDocument;
  let answeredWith;

  page.on('response', (response) => {
    const request = response.request();
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
      lastDocument = response;
    }
  });

  return {
    async goto(url, { timeoutMs, waitUntil }) {
      const response = await page.goto(url, { timeout: timeoutMs, waitUntil });
      answeredWith = lastDocument;

      return response ? describeResponse(response) : null;
    },

    async waitForReload({ waitMs, waitUntil }) {
      if (lastDocument === answeredWith) {
        await page
          .waitForNavigation({ waitUntil, timeout: waitMs })
          .catch(noop);
      }
      await page
        .waitForLoadState('domcontentloaded', {
          timeout: Math.min(3_000, waitMs),
        })
        .catch(noop);

      if (lastDocument === answeredWith) return null;

      answeredWith = lastDocument;
      return describeResponse(lastDocument);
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
        async openPage() {
          const context = await browser.newContext(
            buildContextOptions(config, browser.version())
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

        onDisconnected: (listener) => browser.on('disconnected', listener),

        // Takes the pages and their contexts with it.
        close: () => browser.close(),
      };
    },
  };
}

/**
 * A browser that is already running, reached over CDP. Pages open in its
 * existing context, which belongs to that browser and is left open. The
 * browser presents itself as it is; only `navigator.webdriver` is masked.
 */
function hostBrowserOverCdp(config) {
  return {
    async connect() {
      const { chromium } = require('playwright');
      const browser = await chromium.connectOverCDP(config.cdpEndpoint);
      // Init scripts add up on a context, so each context is masked once.
      const masked = new WeakSet();
      const openPages = new Set();

      return {
        async openPage() {
          const context = browser.contexts()[0] || (await browser.newContext());
          if (!masked.has(context)) {
            await context.addInitScript(maskWebdriver);
            masked.add(context);
          }
          const page = await context.newPage();
          openPages.add(page);

          return wrapPage(page, async () => {
            openPages.delete(page);
            await page.close();
          });
        },

        onDisconnected: (listener) => browser.on('disconnected', listener),

        // For a browser reached over CDP, closing only drops the connection:
        // the browser stays up, so the pages opened here are closed first.
        async close() {
          await Promise.all([...openPages].map((page) => page.close().catch(noop)));
          await browser.close();
        },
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
