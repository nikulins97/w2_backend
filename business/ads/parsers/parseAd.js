const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');

const logger = require('../../utils/logger');
const { parseJsonLdVehicle } = require('./jsonLdVehicle');

async function saveUnsupportedHtml(html, finalUrl, options = {}) {
  const dir = process.env.DEBUG_UNSUPPORTED_HTML_DIR;
  if (!dir) return;

  try {
    await fs.mkdir(dir, { recursive: true });
    const hash = crypto
      .createHash('sha256')
      .update(finalUrl)
      .digest('hex')
      .slice(0, 12);
    const file = path.join(dir, `unsupported-${Date.now()}-${hash}.html`);

    await fs.writeFile(file, html, 'utf8');
    logger.warn('Unsupported page HTML saved', {
      correlationId: options.correlationId,
      finalUrl,
      file,
    });
  } catch (error) {
    logger.warn('Failed to save unsupported page HTML', {
      correlationId: options.correlationId,
      finalUrl,
      error: error.message,
    });
  }
}

/**
 * Fetch URL and parse vehicle ad (schema.org Vehicle JSON-LD).
 * @param {string} url normalized http(s) URL
 * @param {object} options
 * @param {{ fetch: Function }} options.adPageFetcher see ../adPageFetcher
 * @param {string} [options.correlationId]
 */
async function parseAdFromUrl(url, options) {
  const { html, finalUrl } = await options.adPageFetcher.fetch(url, {
    correlationId: options.correlationId,
  });

  const parsed = parseJsonLdVehicle(html, finalUrl);
  if (!parsed) {
    await saveUnsupportedHtml(html, finalUrl, {
      correlationId: options.correlationId,
    });

    const err = new Error(
      'Unsupported page: no schema.org Vehicle JSON-LD found'
    );
    err.statusCode = 422;
    err.code = 'UNSUPPORTED_PAGE';
    throw err;
  }

  return {
    ...parsed,
    finalUrl,
  };
}

module.exports = { parseAdFromUrl };
