describe('browser manager', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
    jest.clearAllMocks();
  });

  function loadBrowserModule() {
    const close = jest.fn().mockResolvedValue(undefined);
    const newPage = jest.fn().mockResolvedValue({});
    const addInitScript = jest.fn().mockResolvedValue(undefined);
    const newContext = jest.fn().mockResolvedValue({ addInitScript, newPage });
    const version = jest.fn().mockReturnValue('140.0.7339.16');
    const launch = jest.fn().mockResolvedValue({ close, newContext, version });
    const cdpNewPage = jest.fn().mockResolvedValue({});
    const cdpAddInitScript = jest.fn().mockResolvedValue(undefined);
    const cdpContext = {
      addInitScript: cdpAddInitScript,
      newPage: cdpNewPage,
    };
    const connectOverCDP = jest.fn().mockResolvedValue({
      close,
      contexts: jest.fn().mockReturnValue([cdpContext]),
      newContext,
      version,
    });

    jest.doMock('playwright', () => ({
      chromium: { connectOverCDP, launch },
    }));

    const browserModule = require('./browser');
    return {
      addInitScript,
      browserModule,
      cdpAddInitScript,
      cdpNewPage,
      close,
      connectOverCDP,
      launch,
      newContext,
      newPage,
    };
  }

  it('launches Chromium lazily and reuses it', async () => {
    const { browserModule, launch } = loadBrowserModule();

    await browserModule.getBrowser();
    await browserModule.getBrowser();

    expect(launch).toHaveBeenCalledTimes(1);
    expect(launch).toHaveBeenCalledWith(expect.objectContaining({
      channel: 'chromium',
      headless: true,
      args: ['--disable-blink-features=AutomationControlled'],
    }));
  });

  it('creates an isolated browser context with desktop locale settings', async () => {
    const { addInitScript, browserModule, newContext, newPage } = loadBrowserModule();

    await browserModule.newPageContext({ correlationId: 'req-1' });

    expect(newContext).toHaveBeenCalledWith(
      expect.objectContaining({
        userAgent:
          'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.7339.16 Safari/537.36',
        locale: 'de-DE',
        timezoneId: 'Europe/Berlin',
        isMobile: false,
        hasTouch: false,
        extraHTTPHeaders: expect.objectContaining({
          'Accept-Language': 'de-DE,de;q=0.9,en;q=0.8',
          'X-Request-Id': 'req-1',
        }),
      })
    );
    expect(addInitScript).toHaveBeenCalled();
    expect(newPage).toHaveBeenCalled();
  });

  it('passes proxy settings to Chromium when configured', async () => {
    process.env.PLAYWRIGHT_PROXY_SERVER = 'http://proxy.local:8080';
    process.env.PLAYWRIGHT_PROXY_USERNAME = 'user';
    process.env.PLAYWRIGHT_PROXY_PASSWORD = 'pass';
    const { browserModule, launch } = loadBrowserModule();

    await browserModule.getBrowser();

    expect(launch).toHaveBeenCalledWith(expect.objectContaining({
      headless: true,
      proxy: {
        server: 'http://proxy.local:8080',
        username: 'user',
        password: 'pass',
      },
    }));
  });

  it('adds no-sandbox flags when configured for Docker', async () => {
    process.env.PLAYWRIGHT_NO_SANDBOX = '1';
    const { browserModule, launch } = loadBrowserModule();

    await browserModule.getBrowser();

    expect(launch).toHaveBeenCalledWith(expect.objectContaining({
      args: [
        '--disable-blink-features=AutomationControlled',
        '--no-sandbox',
        '--disable-setuid-sandbox',
      ],
    }));
  });

  it('connects to a host browser over CDP when configured', async () => {
    process.env.PLAYWRIGHT_CDP_ENDPOINT = 'http://host.docker.internal:9222';
    const {
      browserModule,
      cdpAddInitScript,
      cdpNewPage,
      connectOverCDP,
      launch,
    } = loadBrowserModule();

    const result = await browserModule.newPageContext();

    expect(connectOverCDP).toHaveBeenCalledWith(
      'http://host.docker.internal:9222'
    );
    expect(launch).not.toHaveBeenCalled();
    expect(cdpAddInitScript).toHaveBeenCalled();
    expect(cdpNewPage).toHaveBeenCalled();
    expect(result.closeContext).toBe(false);
  });

  it('fails fast for unsupported browser names', async () => {
    process.env.PLAYWRIGHT_BROWSER = 'firefox';
    const { browserModule, launch } = loadBrowserModule();

    await expect(browserModule.getBrowser()).rejects.toThrow(
      'Unsupported Playwright browser: firefox'
    );
    expect(launch).not.toHaveBeenCalled();
  });

  it('closes the singleton browser', async () => {
    const { browserModule, close } = loadBrowserModule();

    await browserModule.getBrowser();
    await browserModule.closeBrowser();

    expect(close).toHaveBeenCalled();
  });
});
