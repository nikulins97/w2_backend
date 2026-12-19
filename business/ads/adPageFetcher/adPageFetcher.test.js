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

/** Lets the fetches that were started get as far as they can on their own. */
function underway() {
  return new Promise((resolve) => setImmediate(resolve));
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

  describe('when the source site blocks the fetch', () => {
    it.each([403, 429])('reports a block on HTTP %i', async (status) => {
      const { browser, fetcher } = setup();
      browser.visit({ status });

      await expect(fetcher.fetch(AD_URL)).rejects.toMatchObject({
        code: 'BLOCKED',
        statusCode: 502,
        message: `Blocked by source site (HTTP ${status})`,
      });
    });

    it('reports a block when a challenge gives way to an access denied page', async () => {
      const { browser, fetcher } = setup();
      browser.visit(
        { html: fixture('challenge.html') },
        { html: fixture('access-denied.html') }
      );

      await expect(fetcher.fetch(AD_URL)).rejects.toMatchObject({
        code: 'BLOCKED',
        statusCode: 502,
        message: 'Blocked by source site (access denied page)',
      });
    });

    it('reports a block when the page after a challenge comes with HTTP 403', async () => {
      const { browser, fetcher } = setup();
      browser.visit(
        { html: fixture('challenge.html') },
        { status: 403, html: fixture('access-denied.html') }
      );

      await expect(fetcher.fetch(AD_URL)).rejects.toMatchObject({
        code: 'BLOCKED',
        message: 'Blocked by source site (HTTP 403)',
      });
    });

    it('reports a block when a challenge does not give way in time', async () => {
      const { browser, fetcher } = setup();
      browser.visit({ html: fixture('challenge.html') });

      await expect(fetcher.fetch(AD_URL)).rejects.toMatchObject({
        code: 'BLOCKED',
        message: 'Blocked by source site (challenge not passed)',
      });
    });

    it('reports a block when an access denied page is served straight away', async () => {
      const { browser, fetcher } = setup();
      browser.visit({ html: fixture('access-denied.html') });

      await expect(fetcher.fetch(AD_URL)).rejects.toMatchObject({
        code: 'BLOCKED',
        message: 'Blocked by source site (access denied page)',
      });
    });

    it.each([
      ['with HTTP 200', { html: fixture('access-denied.html') }, 'access denied page'],
      ['with HTTP 403', { status: 403, html: fixture('access-denied.html') }, 'HTTP 403'],
    ])(
      'logs why it was blocked and the error reference of a block page served %s',
      async (_label, blockPage, reason) => {
        const { browser, fetcher, logged } = setup();
        browser.visit({ html: fixture('challenge.html') }, blockPage);

        await fetcher.fetch(AD_URL, { correlationId: 'req-1' }).catch(() => {});

        expect(logged).toContainEqual(
          expect.objectContaining({
            level: 'warn',
            correlationId: 'req-1',
            reason,
            errorReference: '0.1cec1702.1791566573.6c1667a6',
          })
        );
      }
    );
  });

  describe('when the source site does not serve the page', () => {
    it.each([404, 410])('reports that the ad page is gone on HTTP %i', async (status) => {
      const { browser, fetcher } = setup();
      browser.visit({ status });

      await expect(fetcher.fetch(AD_URL)).rejects.toMatchObject({
        code: 'AD_PAGE_NOT_FOUND',
        statusCode: 404,
        message: `HTTP ${status}`,
      });
    });

    it.each([400, 500, 503])('reports the source as unavailable on HTTP %i', async (status) => {
      const { browser, fetcher } = setup();
      browser.visit({ status });

      await expect(fetcher.fetch(AD_URL)).rejects.toMatchObject({
        code: 'SOURCE_UNAVAILABLE',
        statusCode: 503,
        message: `HTTP ${status}`,
      });
    });

    it('reports that the ad page is gone when a challenge gives way to HTTP 404', async () => {
      const { browser, fetcher } = setup();
      browser.visit({ html: fixture('challenge.html') }, { status: 404 });

      await expect(fetcher.fetch(AD_URL)).rejects.toMatchObject({
        code: 'AD_PAGE_NOT_FOUND',
        statusCode: 404,
      });
    });

    it('reports the source as unavailable when the navigation ends without a response', async () => {
      const { browser, fetcher } = setup();
      browser.visit({ noResponse: true });

      await expect(fetcher.fetch(AD_URL)).rejects.toMatchObject({
        code: 'SOURCE_UNAVAILABLE',
        statusCode: 503,
        message: 'No response from upstream',
      });
    });

    it('reports a timeout when the navigation takes too long', async () => {
      const { browser, fetcher } = setup();
      browser.visit({ timeout: true });

      await expect(fetcher.fetch(AD_URL)).rejects.toMatchObject({
        code: 'FETCH_TIMEOUT',
        statusCode: 503,
        message: 'Fetch timeout',
      });
    });

    it('reports the source as unavailable when the browser cannot be reached', async () => {
      const { browser, fetcher } = setup();
      browser.failNextConnect(new Error('connect ECONNREFUSED 127.0.0.1:9222'));

      await expect(fetcher.fetch(AD_URL)).rejects.toMatchObject({
        code: 'SOURCE_UNAVAILABLE',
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
        code: 'NOT_A_PAGE',
        statusCode: 422,
        message: 'Unexpected content type',
      });
    });

    it('rejects a page larger than the configured limit', async () => {
      const { browser, fetcher } = setup();
      browser.visit({ html: 'x'.repeat(2_500_001) });

      await expect(fetcher.fetch(AD_URL)).rejects.toMatchObject({
        code: 'NOT_A_PAGE',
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

    it('reaches for the browser again after losing it', async () => {
      const { browser, fetcher } = setup();
      browser.visit({});
      browser.visit({ html: '<html><body>BMW 320d</body></html>' });
      await fetcher.fetch(AD_URL);

      browser.disconnect();
      const result = await fetcher.fetch(AD_URL);

      expect(result.html).toBe('<html><body>BMW 320d</body></html>');
      expect(browser.stats.connections).toBe(2);
    });

    it('reaches for the browser again after failing to open a page in it', async () => {
      const { browser, fetcher } = setup();
      browser.visit({});
      browser.visit({ html: '<html><body>BMW 320d</body></html>' });
      await fetcher.fetch(AD_URL);

      browser.crash();

      await expect(fetcher.fetch(AD_URL)).rejects.toMatchObject({
        code: 'SOURCE_UNAVAILABLE',
        statusCode: 503,
      });
      await expect(fetcher.fetch(AD_URL)).resolves.toMatchObject({
        html: '<html><body>BMW 320d</body></html>',
      });
      expect(browser.stats.connections).toBe(2);
    });

    it('reports the source as unavailable when the browser is lost during a fetch', async () => {
      const { browser, fetcher } = setup();
      browser.visit({ hang: true });
      browser.visit({ html: '<html><body>BMW 320d</body></html>' });

      const inFlight = fetcher.fetch(AD_URL);
      await underway();
      browser.disconnect();

      await expect(inFlight).rejects.toMatchObject({
        code: 'SOURCE_UNAVAILABLE',
        statusCode: 503,
      });
      await expect(fetcher.fetch(AD_URL)).resolves.toMatchObject({
        html: '<html><body>BMW 320d</body></html>',
      });
    });
  });

  describe('one fetch at a time', () => {
    it('fetches ad pages one after another, in the order they were asked for', async () => {
      const { browser, fetcher } = setup();
      browser.visit({ html: 'first' });
      browser.visit({ html: 'second' });
      browser.visit({ html: 'third' });

      const results = await Promise.all([
        fetcher.fetch('https://mobile.de/ad/1'),
        fetcher.fetch('https://mobile.de/ad/2'),
        fetcher.fetch('https://mobile.de/ad/3'),
      ]);

      expect(results.map((result) => result.html)).toEqual([
        'first',
        'second',
        'third',
      ]);
      expect(browser.stats.maxOpenPages).toBe(1);
    });

    it('goes on to the next fetch after one fails', async () => {
      const { browser, fetcher } = setup();
      browser.visit({ status: 403 });
      browser.visit({ html: 'second' });

      const [first, second] = await Promise.allSettled([
        fetcher.fetch('https://mobile.de/ad/1'),
        fetcher.fetch('https://mobile.de/ad/2'),
      ]);

      expect(first.reason).toMatchObject({ code: 'BLOCKED' });
      expect(second.value).toMatchObject({ html: 'second' });
      expect(browser.stats.maxOpenPages).toBe(1);
    });
  });

  describe('when closed', () => {
    const closedFailure = {
      code: 'SOURCE_UNAVAILABLE',
      statusCode: 503,
      message: 'Ad page fetcher is closed',
    };

    it('closes the browser', async () => {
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

    it('interrupts the fetch in flight and leaves no page open', async () => {
      const { browser, fetcher } = setup();
      browser.visit({ hang: true });

      const inFlight = fetcher.fetch(AD_URL);
      await underway();
      await fetcher.close();

      await expect(inFlight).rejects.toMatchObject(closedFailure);
      expect(browser.stats.openPages).toBe(0);
      expect(browser.stats.closed).toBe(true);
    });

    it('turns away the fetches that were waiting for their turn', async () => {
      const { browser, fetcher } = setup();
      browser.visit({ hang: true });
      browser.visit({});

      const inFlight = fetcher.fetch('https://mobile.de/ad/1');
      const waiting = fetcher.fetch('https://mobile.de/ad/2');
      inFlight.catch(() => {});
      await underway();
      await fetcher.close();

      await expect(waiting).rejects.toMatchObject(closedFailure);
      expect(browser.stats.connections).toBe(1);
    });

    it('turns away any later fetch without opening a browser', async () => {
      const { browser, fetcher } = setup();
      browser.visit({});

      await fetcher.close();

      await expect(fetcher.fetch(AD_URL)).rejects.toMatchObject(closedFailure);
      expect(browser.stats.connections).toBe(0);
    });

    it('can be closed twice', async () => {
      const { browser, fetcher } = setup();
      browser.visit({});
      await fetcher.fetch(AD_URL);

      await fetcher.close();

      await expect(fetcher.close()).resolves.toBeUndefined();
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
