const { readAdPageFetcherConfig } = require('./config');
const { buildLaunchOptions, buildContextOptions } = require('./browsers');

describe('Chromium launch options', () => {
  it('launches headless Chromium without the automation flag by default', () => {
    expect(buildLaunchOptions(readAdPageFetcherConfig({}))).toEqual({
      channel: 'chromium',
      headless: true,
      args: ['--disable-blink-features=AutomationControlled'],
    });
  });

  it('adds the no-sandbox flags when configured for Docker', () => {
    const config = readAdPageFetcherConfig({ PLAYWRIGHT_NO_SANDBOX: '1' });

    expect(buildLaunchOptions(config).args).toEqual([
      '--disable-blink-features=AutomationControlled',
      '--no-sandbox',
      '--disable-setuid-sandbox',
    ]);
  });

  it('passes the proxy, slow motion and visible mode through', () => {
    const config = readAdPageFetcherConfig({
      PLAYWRIGHT_HEADLESS: '0',
      PLAYWRIGHT_SLOW_MO_MS: '250',
      PLAYWRIGHT_PROXY_SERVER: 'http://proxy.local:8080',
      PLAYWRIGHT_PROXY_USERNAME: 'user',
      PLAYWRIGHT_PROXY_PASSWORD: 'pass',
    });

    expect(buildLaunchOptions(config)).toMatchObject({
      headless: false,
      slowMo: 250,
      proxy: {
        server: 'http://proxy.local:8080',
        username: 'user',
        password: 'pass',
      },
    });
  });
});

describe('browser context options for launched Chromium', () => {
  it('presents a German desktop Chrome of the running version', () => {
    const options = buildContextOptions(
      readAdPageFetcherConfig({}),
      '140.0.7339.16',
      { correlationId: 'req-1' }
    );

    expect(options).toEqual({
      userAgent:
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.7339.16 Safari/537.36',
      locale: 'de-DE',
      timezoneId: 'Europe/Berlin',
      viewport: { width: 1365, height: 768 },
      isMobile: false,
      hasTouch: false,
      extraHTTPHeaders: {
        'Accept-Language': 'de-DE,de;q=0.9,en;q=0.8',
        'X-Request-Id': 'req-1',
      },
    });
  });

  it('uses the configured user agent instead of the derived one', () => {
    const config = readAdPageFetcherConfig({ PLAYWRIGHT_USER_AGENT: 'Custom/1.0' });

    expect(buildContextOptions(config, '140.0.7339.16').userAgent).toBe(
      'Custom/1.0'
    );
  });
});
