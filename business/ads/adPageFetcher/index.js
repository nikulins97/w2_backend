const { browserFor } = require('./browsers');
const { readAdPageFetcherConfig } = require('./config');
const { isChallenge } = require('./detection');

function failure(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function mapHttpStatus(status) {
  return status >= 500 ? 503 : status === 404 ? 404 : 502;
}

function isHtml(contentType) {
  return (
    !contentType ||
    contentType.includes('text/html') ||
    contentType.includes('application/xhtml')
  );
}

/**
 * Ad page fetcher: takes the address of an ad and answers with the HTML of
 * its ad page, or with a named failure.
 *
 * It owns the browser for as long as the process runs. Where the browser comes
 * from is the one thing that varies, and sits behind `browser.connect()`.
 *
 * @param {object} deps
 * @param {object} deps.config see ./config.js
 * @param {{ info: Function, warn: Function }} deps.logger
 * @param {{ connect: () => Promise<object> }} [deps.browser] where pages come
 *   from; chosen from the config when omitted, see ./browsers.js
 * @returns {{
 *   fetch: (url: string, options?: { correlationId?: string }) => Promise<{ html: string, finalUrl: string }>,
 *   close: () => Promise<void>,
 * }}
 */
function createAdPageFetcher({ config, logger, browser = browserFor(config) }) {
  let sessionPromise;

  function getSession() {
    if (!sessionPromise) {
      const pending = Promise.resolve().then(() => browser.connect());
      pending.catch(() => {
        if (sessionPromise === pending) sessionPromise = undefined;
      });
      sessionPromise = pending;
    }
    return sessionPromise;
  }

  async function fetch(url, options = {}) {
    const startedAt = Date.now();
    let page;
    let status;
    let finalUrl = url;

    const logMeta = (extra) => ({
      correlationId: options.correlationId,
      url,
      finalUrl,
      status,
      durationMs: Date.now() - startedAt,
      ...extra,
    });

    try {
      const session = await getSession();
      page = await session.openPage({ correlationId: options.correlationId });

      const response = await page.goto(url, {
        timeoutMs: config.timeoutMs,
        waitUntil: config.waitUntil,
      });
      if (!response) throw failure(503, 'No response from upstream');

      status = response.status;
      finalUrl = page.url() || response.url || url;

      if (status < 200 || status > 299) {
        throw failure(mapHttpStatus(status), `HTTP ${status}`);
      }
      if (!isHtml(response.contentType)) {
        throw failure(422, 'Unexpected content type');
      }

      let html = await page.content();

      if (isChallenge(html)) {
        logger.info(
          'Akamai challenge detected, waiting for browser reload',
          logMeta()
        );

        const remainingMs = config.timeoutMs - (Date.now() - startedAt);
        const waitMs = Math.min(config.challengeWaitMs, Math.max(0, remainingMs));
        if (waitMs > 0) {
          await page.waitForReload({ waitMs, waitUntil: config.waitUntil });
        }

        finalUrl = page.url() || finalUrl;
        html = await page.content();
      }

      if (Buffer.byteLength(html, 'utf8') > config.maxBytes) {
        throw failure(422, 'Response too large');
      }

      logger.info('Page fetched', logMeta());

      return { html, finalUrl };
    } catch (e) {
      if (e.statusCode) {
        logger.warn(
          status === 403 ? 'Upstream blocked request' : 'Page fetch failed',
          logMeta({ error: e.message })
        );
        throw e;
      }

      if (e.name === 'TimeoutError' || /Timeout/i.test(e.message || '')) {
        logger.warn('Page fetch timeout', logMeta({ error: e.message }));
        throw failure(503, 'Fetch timeout');
      }

      logger.warn('Page fetch failed', logMeta({ error: e.message }));
      throw failure(503, e.message || 'Fetch failed');
    } finally {
      if (page) await page.close().catch(() => {});
    }
  }

  async function close() {
    if (!sessionPromise) return;

    const pending = sessionPromise;
    sessionPromise = undefined;
    const session = await pending;
    await session.close();
  }

  return { fetch, close };
}

module.exports = { createAdPageFetcher, readAdPageFetcherConfig };
