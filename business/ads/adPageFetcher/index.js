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

function closedFailure() {
  return new AdPageFetchError('SOURCE_UNAVAILABLE', 'Ad page fetcher is closed');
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
 * It owns the browser for as long as the process runs: opens it on the first
 * fetch, opens it again after losing it, and fetches one page at a time, the
 * rest waiting for their turn. Where the browser comes from is the one thing
 * that varies, and sits behind `browser.connect()`.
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
  let closed = false;
  // Settles when the last fetch asked for so far is over, however it ended.
  let lastFetchOver = Promise.resolve();

  /** The browser, opened on first use and again after it was lost. */
  function getSession() {
    if (!sessionPromise) {
      const forget = () => {
        if (sessionPromise === pending) sessionPromise = undefined;
      };
      const pending = Promise.resolve()
        .then(() => browser.connect())
        .then((session) => {
          session.onDisconnected(forget);
          return session;
        });
      pending.catch(forget);
      sessionPromise = pending;
    }
    return sessionPromise;
  }

  /**
   * A browser that cannot open a page is of no use, even if word of its end
   * has not come yet: it is let go of, and the next fetch opens another.
   */
  async function openPage() {
    const pending = getSession();
    const session = await pending;

    try {
      return await session.openPage();
    } catch (e) {
      if (sessionPromise === pending) sessionPromise = undefined;
      session.close().catch(() => {});
      throw e;
    }
  }

  /** One fetch at a time: each waits for the ones asked for before it. */
  function fetch(url, options = {}) {
    const askedAt = Date.now();
    const result = lastFetchOver.then(() => fetchNow(url, options, askedAt));
    lastFetchOver = result.catch(() => {});
    return result;
  }

  async function fetchNow(url, options, askedAt) {
    const startedAt = Date.now();
    let page;
    let status;
    let finalUrl = url;

    const logMeta = (extra) => ({
      correlationId: options.correlationId,
      url,
      finalUrl,
      status,
      queuedMs: startedAt - askedAt,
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
      if (closed) throw closedFailure();

      page = await openPage();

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
      // Closing takes the browser away from under the fetch in flight.
      const error = closed ? closedFailure() : asFetchError(e);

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

  /**
   * Closes for good: the fetch in flight is interrupted, the ones waiting for
   * their turn and any later ones are turned away, all as SOURCE_UNAVAILABLE.
   */
  async function close() {
    closed = true;

    const pending = sessionPromise;
    sessionPromise = undefined;
    const session = pending ? await pending.catch(() => null) : null;
    if (session) await session.close();

    await lastFetchOver;
  }

  return { fetch, close };
}

module.exports = { createAdPageFetcher, readAdPageFetcherConfig };
