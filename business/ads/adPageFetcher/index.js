const { browserFor } = require('./browsers');
const { readAdPageFetcherConfig } = require('./config');
const { errorReference, isAccessDenied, isChallenge } = require('./detection');
const { AdPageFetchError, blocked, httpFailure } = require('./errors');

/** Anything that went wrong on the way to the page, as one of the named failures. */
function asFetchError(e) {
  if (e instanceof AdPageFetchError) return e;
  if (e.name === 'TimeoutError' || /Timeout/i.test(e.message || '')) {
    return new AdPageFetchError('FETCH_TIMEOUT', 'Fetch timeout');
  }
  return new AdPageFetchError('SOURCE_UNAVAILABLE', e.message || 'Fetch failed');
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
 * its ad page, or rejects with an `AdPageFetchError` whose `code` names what
 * went wrong:
 *
 *   BLOCKED             the site refused: HTTP 403 or 429, an access denied
 *                       page, or a challenge that did not give way in time
 *   AD_PAGE_NOT_FOUND   HTTP 404 or 410
 *   SOURCE_UNAVAILABLE  any other HTTP error, no response, or no browser
 *   FETCH_TIMEOUT       the page did not load in time
 *   NOT_A_PAGE          not HTML, or larger than the configured limit
 *
 * A page that is none of these is returned as it is; whether it carries an ad
 * is for the caller to find out.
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

    /** Takes note of what the page was answered with; fails unless that is an HTML page. */
    const accept = (response) => {
      status = response.status;
      finalUrl = page.url() || response.url || finalUrl;

      if (status < 200 || status > 299) throw httpFailure(status);
      if (!isHtml(response.contentType)) {
        throw new AdPageFetchError('NOT_A_PAGE', 'Unexpected content type');
      }
    };

    try {
      const session = await getSession();
      page = await session.openPage();

      const response = await page.goto(url, {
        timeoutMs: config.timeoutMs,
        waitUntil: config.waitUntil,
      });
      if (!response) {
        throw new AdPageFetchError('SOURCE_UNAVAILABLE', 'No response from upstream');
      }
      accept(response);

      let html = await page.content();

      if (isChallenge(html)) {
        logger.info(
          'Akamai challenge detected, waiting for browser reload',
          logMeta()
        );

        const remainingMs = config.timeoutMs - (Date.now() - startedAt);
        const waitMs = Math.min(config.challengeWaitMs, Math.max(0, remainingMs));
        const reloaded =
          waitMs > 0
            ? await page.waitForReload({ waitMs, waitUntil: config.waitUntil })
            : null;
        if (reloaded) accept(reloaded);

        finalUrl = page.url() || finalUrl;
        html = await page.content();
        if (isChallenge(html)) throw blocked('challenge not passed');
      }

      if (isAccessDenied(html)) throw blocked('access denied page');
      if (Buffer.byteLength(html, 'utf8') > config.maxBytes) {
        throw new AdPageFetchError('NOT_A_PAGE', 'Response too large');
      }

      logger.info('Page fetched', logMeta());

      return { html, finalUrl };
    } catch (e) {
      const error = asFetchError(e);

      if (error.code === 'BLOCKED') {
        const shown = page ? await page.content().catch(() => '') : '';
        logger.warn(
          'Blocked by source site',
          logMeta({
            error: error.message,
            code: error.code,
            reason: error.reason,
            errorReference: errorReference(shown),
          })
        );
      } else {
        logger.warn(
          error.code === 'FETCH_TIMEOUT' ? 'Page fetch timeout' : 'Page fetch failed',
          logMeta({ error: e.message, code: error.code })
        );
      }

      throw error;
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
