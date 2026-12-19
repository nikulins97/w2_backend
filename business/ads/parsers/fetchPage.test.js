jest.mock('../../utils/logger', () => ({
  info: jest.fn(),
  warn: jest.fn(),
}));

jest.mock('./browser', () => ({
  newPageContext: jest.fn(),
}));

const logger = require('../../utils/logger');
const { newPageContext } = require('./browser');
const { fetchPage, isAkamaiChallenge } = require('./fetchPage');

function makePageContext({
  closeContext = true,
  response,
  html = '<html></html>',
  pageUrl = 'https://suchen.mobile.de/fahrzeuge/details.html?id=1',
}) {
  const page = {
    goto: jest.fn().mockResolvedValue(response),
    content: jest.fn().mockResolvedValue(html),
    waitForLoadState: jest.fn().mockResolvedValue(undefined),
    waitForNavigation: jest.fn().mockResolvedValue(null),
    waitForTimeout: jest.fn().mockResolvedValue(undefined),
    url: jest.fn().mockReturnValue(pageUrl),
    close: jest.fn().mockResolvedValue(undefined),
  };
  const context = {
    close: jest.fn().mockResolvedValue(undefined),
  };

  newPageContext.mockResolvedValue({ closeContext, context, page });

  return { context, page };
}

function makeResponse({
  ok = true,
  status = 200,
  url = 'https://suchen.mobile.de/fahrzeuge/details.html?id=1',
  headers = { 'content-type': 'text/html; charset=utf-8' },
} = {}) {
  return {
    ok: jest.fn().mockReturnValue(ok),
    status: jest.fn().mockReturnValue(status),
    url: jest.fn().mockReturnValue(url),
    headers: jest.fn().mockReturnValue(headers),
  };
}

describe('fetchPage', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('loads HTML through Playwright and returns the final URL', async () => {
    const response = makeResponse();
    const { context, page } = makePageContext({
      response,
      html: '<html><body>ok</body></html>',
    });

    const result = await fetchPage('https://mobile.de/ad/1', {
      correlationId: 'req-1',
    });

    expect(newPageContext).toHaveBeenCalledWith({ correlationId: 'req-1' });
    expect(page.goto).toHaveBeenCalledWith('https://mobile.de/ad/1', {
      timeout: 15000,
      waitUntil: 'domcontentloaded',
    });
    expect(result).toEqual({
      html: '<html><body>ok</body></html>',
      finalUrl: 'https://suchen.mobile.de/fahrzeuge/details.html?id=1',
    });
    expect(logger.info).toHaveBeenCalledWith(
      'Page fetched',
      expect.objectContaining({ status: 200 })
    );
    expect(page.close).toHaveBeenCalled();
    expect(context.close).toHaveBeenCalled();
  });

  it('maps upstream 403 responses to a gateway error', async () => {
    const response = makeResponse({ ok: false, status: 403 });
    makePageContext({ response });

    await expect(fetchPage('https://mobile.de/ad/blocked')).rejects.toMatchObject({
      message: 'HTTP 403',
      statusCode: 502,
    });
    expect(logger.warn).toHaveBeenCalledWith(
      'Upstream blocked request',
      expect.objectContaining({ status: 403 })
    );
  });

  it('maps Playwright navigation timeouts to service unavailable', async () => {
    const timeout = new Error('Timeout 15000ms exceeded');
    timeout.name = 'TimeoutError';
    const { context, page } = makePageContext({
      response: makeResponse(),
    });
    page.goto.mockRejectedValue(timeout);

    await expect(fetchPage('https://mobile.de/ad/slow')).rejects.toMatchObject({
      message: 'Fetch timeout',
      statusCode: 503,
    });
    expect(page.close).toHaveBeenCalled();
    expect(context.close).toHaveBeenCalled();
  });

  it('rejects HTML that exceeds the configured max size', async () => {
    const response = makeResponse();
    makePageContext({
      response,
      html: 'x'.repeat(2_500_001),
    });

    await expect(fetchPage('https://mobile.de/ad/large')).rejects.toMatchObject({
      message: 'Response too large',
      statusCode: 422,
    });
  });

  it('waits for Akamai challenge reload before returning HTML', async () => {
    const response = makeResponse();
    const { page } = makePageContext({
      response,
      html: '<html><body>placeholder</body></html>',
    });
    page.content
      .mockResolvedValueOnce('<div id="sec-if-cpt-container"></div>')
      .mockResolvedValueOnce('<html><body>vehicle page</body></html>');

    const result = await fetchPage('https://mobile.de/ad/challenge');

    expect(page.waitForNavigation).toHaveBeenCalled();
    expect(page.waitForTimeout).toHaveBeenCalled();
    expect(result.html).toBe('<html><body>vehicle page</body></html>');
  });

  it('keeps externally managed browser contexts open', async () => {
    const response = makeResponse();
    const { context, page } = makePageContext({
      closeContext: false,
      response,
      html: '<html><body>ok</body></html>',
    });

    await fetchPage('https://mobile.de/ad/external-context');

    expect(page.close).toHaveBeenCalled();
    expect(context.close).not.toHaveBeenCalled();
  });
});

describe('isAkamaiChallenge', () => {
  it('detects Akamai challenge markers', () => {
    expect(isAkamaiChallenge('<div id="sec-if-cpt-container"></div>')).toBe(
      true
    );
    expect(isAkamaiChallenge('<html><body>vehicle page</body></html>')).toBe(
      false
    );
  });
});
