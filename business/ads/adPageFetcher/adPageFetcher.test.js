const fs = require('fs');
const path = require('path');

const { createAdPageFetcher } = require('.');
const { scriptedBrowser } = require('./testing/scriptedBrowser');

const AD_URL = 'https://mobile.de/ad/1';

function fixture(name) {
  return fs.readFileSync(path.join(__dirname, 'testing/fixtures', name), 'utf8');
}

const config = {
  timeoutMs: 15_000,
  maxBytes: 2_500_000,
  waitUntil: 'domcontentloaded',
  challengeWaitMs: 5_000,
};

function setup() {
  const browser = scriptedBrowser();
  const logged = [];
  const logger = {
    info: (message, meta) => logged.push({ level: 'info', message, ...meta }),
    warn: (message, meta) => logged.push({ level: 'warn', message, ...meta }),
  };
  const fetcher = createAdPageFetcher({ config, logger, browser });

  return { browser, fetcher, logged };
}

describe('ad page fetcher', () => {
  it('returns the HTML of an ad page and the address it ended up at', async () => {
    const { browser, fetcher } = setup();
    browser.visit({
      html: '<html><body>BMW 320d</body></html>',
      url: 'https://suchen.mobile.de/fahrzeuge/details.html?id=1',
    });

    const result = await fetcher.fetch(AD_URL, { correlationId: 'req-1' });

    expect(result).toEqual({
      html: '<html><body>BMW 320d</body></html>',
      finalUrl: 'https://suchen.mobile.de/fahrzeuge/details.html?id=1',
    });
  });

  describe('when the source site does not serve the page', () => {
    it.each([
      [403, { statusCode: 502, message: 'HTTP 403' }],
      [404, { statusCode: 404, message: 'HTTP 404' }],
      [500, { statusCode: 503, message: 'HTTP 500' }],
    ])('fails on HTTP %i from the source site', async (status, failure) => {
      const { browser, fetcher } = setup();
      browser.visit({ status });

      await expect(fetcher.fetch(AD_URL)).rejects.toMatchObject(failure);
    });

    it('fails when the navigation ends without a response', async () => {
      const { browser, fetcher } = setup();
      browser.visit({ noResponse: true });

      await expect(fetcher.fetch(AD_URL)).rejects.toMatchObject({
        statusCode: 503,
        message: 'No response from upstream',
      });
    });

    it('fails when the navigation times out', async () => {
      const { browser, fetcher } = setup();
      browser.visit({ timeout: true });

      await expect(fetcher.fetch(AD_URL)).rejects.toMatchObject({
        statusCode: 503,
        message: 'Fetch timeout',
      });
    });

    it('fails when the browser cannot be reached', async () => {
      const { browser, fetcher } = setup();
      browser.failNextConnect(new Error('connect ECONNREFUSED 127.0.0.1:9222'));

      await expect(fetcher.fetch(AD_URL)).rejects.toMatchObject({
        statusCode: 503,
        message: 'connect ECONNREFUSED 127.0.0.1:9222',
      });
    });
  });

  describe('when what comes back is not a page', () => {
    it('rejects content that is not HTML', async () => {
      const { browser, fetcher } = setup();
      browser.visit({ contentType: 'application/pdf' });

      await expect(fetcher.fetch(AD_URL)).rejects.toMatchObject({
        statusCode: 422,
        message: 'Unexpected content type',
      });
    });

    it('rejects a page larger than the configured limit', async () => {
      const { browser, fetcher } = setup();
      browser.visit({ html: 'x'.repeat(2_500_001) });

      await expect(fetcher.fetch(AD_URL)).rejects.toMatchObject({
        statusCode: 422,
        message: 'Response too large',
      });
    });
  });

  it('waits out a challenge and returns the ad page that follows it', async () => {
    const { browser, fetcher } = setup();
    browser.visit(
      { html: fixture('challenge.html') },
      { html: '<html><body>BMW 320d</body></html>' }
    );

    const result = await fetcher.fetch(AD_URL);

    expect(result.html).toBe('<html><body>BMW 320d</body></html>');
  });

  describe('browser lifetime', () => {
    it('opens the browser on the first fetch and keeps it for the next', async () => {
      const { browser, fetcher } = setup();
      browser.visit({});
      browser.visit({});

      expect(browser.stats.connections).toBe(0);
      await fetcher.fetch(AD_URL);
      await fetcher.fetch(AD_URL);

      expect(browser.stats.connections).toBe(1);
    });

    it('reaches for the browser again after failing to reach it', async () => {
      const { browser, fetcher } = setup();
      browser.failNextConnect(new Error('connect ECONNREFUSED 127.0.0.1:9222'));
      browser.visit({ html: '<html><body>BMW 320d</body></html>' });

      await fetcher.fetch(AD_URL).catch(() => {});
      const result = await fetcher.fetch(AD_URL);

      expect(result.html).toBe('<html><body>BMW 320d</body></html>');
    });

    it('closes the browser when closed', async () => {
      const { browser, fetcher } = setup();
      browser.visit({});
      await fetcher.fetch(AD_URL);

      await fetcher.close();

      expect(browser.stats.closed).toBe(true);
    });

    it('does not open a browser just to close it', async () => {
      const { browser, fetcher } = setup();

      await fetcher.close();

      expect(browser.stats.connections).toBe(0);
    });
  });

  it('leaves no page open, whether the fetch succeeds or fails', async () => {
    const { browser, fetcher } = setup();
    browser.visit({});
    browser.visit({ status: 403 });
    browser.visit({ timeout: true });

    await fetcher.fetch(AD_URL);
    await fetcher.fetch(AD_URL).catch(() => {});
    await fetcher.fetch(AD_URL).catch(() => {});

    expect(browser.stats.openPages).toBe(0);
  });
});
