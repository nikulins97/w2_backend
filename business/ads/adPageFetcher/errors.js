/** The ways a fetch can fail, and the HTTP status `business` answers with for each. */
const STATUS_BY_CODE = {
  BLOCKED: 502,
  AD_PAGE_NOT_FOUND: 404,
  SOURCE_UNAVAILABLE: 503,
  FETCH_TIMEOUT: 503,
  NOT_A_PAGE: 422,
};

class AdPageFetchError extends Error {
  /**
   * @param {keyof typeof STATUS_BY_CODE} code
   * @param {string} message
   */
  constructor(code, message) {
    super(message);
    this.name = 'AdPageFetchError';
    this.code = code;
    this.statusCode = STATUS_BY_CODE[code];
  }
}

function blocked(reason) {
  const error = new AdPageFetchError(
    'BLOCKED',
    `Blocked by source site (${reason})`
  );
  error.reason = reason;
  return error;
}

/** The failure for a page response whose status is not 2xx. */
function httpFailure(status) {
  if (status === 403 || status === 429) return blocked(`HTTP ${status}`);
  if (status === 404 || status === 410) {
    return new AdPageFetchError('AD_PAGE_NOT_FOUND', `HTTP ${status}`);
  }
  return new AdPageFetchError('SOURCE_UNAVAILABLE', `HTTP ${status}`);
}

module.exports = { AdPageFetchError, blocked, httpFailure };
