const { readAdPageFetcherConfig } = require('./config');

describe('ad page fetcher configuration', () => {
  it('falls back to defaults when nothing is set', () => {
    expect(readAdPageFetcherConfig({})).toEqual({
      timeoutMs: 15_000,
      maxBytes: 2_500_000,
      waitUntil: 'domcontentloaded',
      challengeWaitMs: 5_000,
      cdpEndpoint: undefined,
      channel: 'chromium',
      headless: true,
      noSandbox: false,
      slowMoMs: 0,
      proxy: undefined,
      userAgent: undefined,
      locale: 'de-DE',
      timezoneId: 'Europe/Berlin',
      viewport: { width: 1365, height: 768 },
    });
  });

  it('reads every setting from the environment', () => {
    const config = readAdPageFetcherConfig({
      FETCH_TIMEOUT_MS: '20000',
      MAX_FETCH_BYTES: '1000000',
      PLAYWRIGHT_NAVIGATION_WAIT_UNTIL: 'load',
      PLAYWRIGHT_CHALLENGE_WAIT_MS: '8000',
      PLAYWRIGHT_CDP_ENDPOINT: 'http://host.docker.internal:9222',
      PLAYWRIGHT_BROWSER: 'chromium',
      PLAYWRIGHT_CHANNEL: 'chrome',
      PLAYWRIGHT_HEADLESS: '0',
      PLAYWRIGHT_NO_SANDBOX: '1',
      PLAYWRIGHT_SLOW_MO_MS: '250',
      PLAYWRIGHT_PROXY_SERVER: 'http://proxy.local:8080',
      PLAYWRIGHT_PROXY_USERNAME: 'user',
      PLAYWRIGHT_PROXY_PASSWORD: 'pass',
      PLAYWRIGHT_USER_AGENT: 'Custom/1.0',
      PLAYWRIGHT_LOCALE: 'en-GB',
      PLAYWRIGHT_TIMEZONE: 'Europe/London',
    });

    expect(config).toEqual({
      timeoutMs: 20_000,
      maxBytes: 1_000_000,
      waitUntil: 'load',
      challengeWaitMs: 8_000,
      cdpEndpoint: 'http://host.docker.internal:9222',
      channel: 'chrome',
      headless: false,
      noSandbox: true,
      slowMoMs: 250,
      proxy: {
        server: 'http://proxy.local:8080',
        username: 'user',
        password: 'pass',
      },
      userAgent: 'Custom/1.0',
      locale: 'en-GB',
      timezoneId: 'Europe/London',
      viewport: { width: 1365, height: 768 },
    });
  });

  it('treats an empty value as not set', () => {
    const config = readAdPageFetcherConfig({
      PLAYWRIGHT_CDP_ENDPOINT: '',
      FETCH_TIMEOUT_MS: '',
      PLAYWRIGHT_HEADLESS: '',
    });

    expect(config).toMatchObject({
      cdpEndpoint: undefined,
      timeoutMs: 15_000,
      headless: true,
    });
  });

  it.each(['0', 'false', 'FALSE', 'no'])(
    'runs a visible browser when PLAYWRIGHT_HEADLESS is %s',
    (value) => {
      expect(
        readAdPageFetcherConfig({ PLAYWRIGHT_HEADLESS: value }).headless
      ).toBe(false);
    }
  );

  it('accepts a proxy without credentials', () => {
    const config = readAdPageFetcherConfig({
      PLAYWRIGHT_PROXY_SERVER: 'http://proxy.local:8080',
    });

    expect(config.proxy).toEqual({ server: 'http://proxy.local:8080' });
  });

  it.each([
    [{ FETCH_TIMEOUT_MS: 'abc' }, 'FETCH_TIMEOUT_MS'],
    [{ FETCH_TIMEOUT_MS: '0' }, 'FETCH_TIMEOUT_MS'],
    [{ MAX_FETCH_BYTES: '-5' }, 'MAX_FETCH_BYTES'],
    [{ PLAYWRIGHT_CHALLENGE_WAIT_MS: '-1' }, 'PLAYWRIGHT_CHALLENGE_WAIT_MS'],
    [{ PLAYWRIGHT_SLOW_MO_MS: 'slow' }, 'PLAYWRIGHT_SLOW_MO_MS'],
    [
      { PLAYWRIGHT_NAVIGATION_WAIT_UNTIL: 'sometime' },
      'PLAYWRIGHT_NAVIGATION_WAIT_UNTIL',
    ],
    [{ PLAYWRIGHT_CDP_ENDPOINT: 'not a url' }, 'PLAYWRIGHT_CDP_ENDPOINT'],
    [{ PLAYWRIGHT_CDP_ENDPOINT: 'ftp://host:9222' }, 'PLAYWRIGHT_CDP_ENDPOINT'],
  ])('refuses an invalid value: %j', (env, variable) => {
    expect(() => readAdPageFetcherConfig(env)).toThrow(variable);
  });

  it('refuses a browser other than Chromium', () => {
    expect(() =>
      readAdPageFetcherConfig({ PLAYWRIGHT_BROWSER: 'firefox' })
    ).toThrow('Unsupported Playwright browser: firefox');
  });
});
