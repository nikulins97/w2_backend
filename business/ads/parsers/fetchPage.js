const logger = require('../../utils/logger');
const { newPageContext } = require('./browser');

const MAX_BYTES = Number(process.env.MAX_FETCH_BYTES || 2_500_000);

function mapHttpStatus(status) {
  return status >= 500 ? 503 : status === 404 ? 404 : 502;
}

function assertHtmlContentType(contentType) {
  if (
    contentType &&
    !contentType.includes('text/html') &&
    !contentType.includes('application/xhtml')
  ) {
    const err = new Error('Unexpected content type');
    err.statusCode = 422;
    throw err;
  }
}

function isAkamaiChallenge(html) {
  return (
    html.includes('sec-if-cpt-container') ||
    html.includes('Powered and protected by') ||
    html.includes('/akam/13/pixel_')
  );
}

async function waitForAkamaiChallenge(page, timeoutMs, startedAt) {
  const challengeWaitMs = Number(process.env.PLAYWRIGHT_CHALLENGE_WAIT_MS || 5_000);
  const elapsed = Date.now() - startedAt;
  const remaining = Math.max(0, timeoutMs - elapsed);
  const waitMs = Math.min(challengeWaitMs, remaining);

  if (waitMs <= 0) return;

  await Promise.race([
    page.waitForNavigation({
      waitUntil: process.env.PLAYWRIGHT_NAVIGATION_WAIT_UNTIL || 'domcontentloaded',
      timeout: waitMs,
    }).catch(() => null),
    page.waitForTimeout(waitMs),
  ]);

  await page.waitForLoadState('domcontentloaded', {
    timeout: Math.min(3_000, waitMs),
  }).catch(() => null);
}

/**
 * @param {string} url
 * @param {object} [options]
 * @param {string} [options.correlationId]
 * @returns {Promise<{ html: string, finalUrl: string }>}
 */
async function fetchPage(url, options = {}) {
  const timeoutMs = Number(process.env.FETCH_TIMEOUT_MS || 15_000);
  const waitUntil = process.env.PLAYWRIGHT_NAVIGATION_WAIT_UNTIL || 'domcontentloaded';
  const startedAt = Date.now();
  let context;
  let closeContext = true;
  let page;
  let status;
  let finalUrl = url;

  try {
    ({ closeContext = true, context, page } = await newPageContext({
      correlationId: options.correlationId,
    }));

    const res = await page.goto(url, {
      timeout: timeoutMs,
      waitUntil,
    });

    if (!res) {
      const err = new Error('No response from upstream');
      err.statusCode = 503;
      throw err;
    }

    status = res.status();
    finalUrl = page.url() || res.url() || url;

    if (!res.ok()) {
      const err = new Error(`HTTP ${status}`);
      err.statusCode = mapHttpStatus(status);
      throw err;
    }

    const contentType = res.headers()['content-type'] || '';
    assertHtmlContentType(contentType);

    let html = await page.content();
    if (isAkamaiChallenge(html)) {
      logger.info('Akamai challenge detected, waiting for browser reload', {
        correlationId: options.correlationId,
        url,
        finalUrl,
        status,
        durationMs: Date.now() - startedAt,
      });

      await waitForAkamaiChallenge(page, timeoutMs, startedAt);
      finalUrl = page.url() || finalUrl;
      html = await page.content();
    }

    if (Buffer.byteLength(html, 'utf8') > MAX_BYTES) {
      const err = new Error('Response too large');
      err.statusCode = 422;
      throw err;
    }

    logger.info('Page fetched', {
      correlationId: options.correlationId,
      url,
      finalUrl,
      status,
      durationMs: Date.now() - startedAt,
    });

    return { html, finalUrl };
  } catch (e) {
    if (e.statusCode) {
      logger.warn(status === 403 ? 'Upstream blocked request' : 'Page fetch failed', {
        correlationId: options.correlationId,
        url,
        finalUrl,
        status,
        durationMs: Date.now() - startedAt,
        error: e.message,
      });
      throw e;
    }

    if (e.name === 'TimeoutError' || /Timeout/i.test(e.message || '')) {
      const err = new Error('Fetch timeout');
      err.statusCode = 503;
      logger.warn('Page fetch timeout', {
        correlationId: options.correlationId,
        url,
        finalUrl,
        durationMs: Date.now() - startedAt,
        error: e.message,
      });
      throw err;
    }

    const err = new Error(e.message || 'Fetch failed');
    err.statusCode = 503;
    logger.warn('Page fetch failed', {
      correlationId: options.correlationId,
      url,
      finalUrl,
      status,
      durationMs: Date.now() - startedAt,
      error: e.message,
    });
    throw err;
  } finally {
    if (page) await page.close().catch(() => {});
    if (context && closeContext) await context.close().catch(() => {});
  }
}

module.exports = { fetchPage, isAkamaiChallenge, MAX_BYTES, mapHttpStatus };
