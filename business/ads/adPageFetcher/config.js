const AUTOMATION_ARGS = ['--disable-blink-features=AutomationControlled'];
const WAIT_UNTIL = ['load', 'domcontentloaded', 'networkidle', 'commit'];
const CDP_PROTOCOLS = ['http:', 'https:', 'ws:', 'wss:'];

function invalid(name, raw, expectation) {
  return new Error(
    `Invalid configuration: ${name} must be ${expectation}, got "${raw}"`
  );
}

/** An empty value counts as not set: docker-compose passes unset variables as ''. */
function read(env, name) {
  const raw = env[name];
  return raw == null || raw === '' ? undefined : String(raw);
}

function readNumber(env, name, fallback, { allowZero }) {
  const raw = read(env, name);
  if (raw === undefined) return fallback;

  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0 || (value === 0 && !allowZero)) {
    throw invalid(
      name,
      raw,
      allowZero ? 'zero or a positive number' : 'a positive number'
    );
  }
  return value;
}

function readHeadless(env) {
  const raw = read(env, 'PLAYWRIGHT_HEADLESS');
  if (raw === undefined) return true;
  return !['0', 'false', 'no'].includes(raw.toLowerCase());
}

function readWaitUntil(env) {
  const name = 'PLAYWRIGHT_NAVIGATION_WAIT_UNTIL';
  const raw = read(env, name) || 'domcontentloaded';
  if (!WAIT_UNTIL.includes(raw)) {
    throw invalid(name, raw, `one of ${WAIT_UNTIL.join(', ')}`);
  }
  return raw;
}

function readCdpEndpoint(env) {
  const name = 'PLAYWRIGHT_CDP_ENDPOINT';
  const raw = read(env, name);
  if (raw === undefined) return undefined;

  let protocol;
  try {
    ({ protocol } = new URL(raw));
  } catch {
    throw invalid(name, raw, 'a URL');
  }
  if (!CDP_PROTOCOLS.includes(protocol)) {
    throw invalid(name, raw, 'an http(s) or ws(s) URL');
  }
  return raw;
}

function readProxy(env) {
  const server = read(env, 'PLAYWRIGHT_PROXY_SERVER');
  if (!server) return undefined;

  const username = read(env, 'PLAYWRIGHT_PROXY_USERNAME');
  const password = read(env, 'PLAYWRIGHT_PROXY_PASSWORD');
  return {
    server,
    ...(username ? { username } : {}),
    ...(password ? { password } : {}),
  };
}

/**
 * How the browser presents itself. Shared with scripts/launchCdpBrowser.js so
 * a launched Chromium and a host browser started by that script look alike.
 */
function readBrowserSettings(env = process.env) {
  return {
    channel: read(env, 'PLAYWRIGHT_CHANNEL') || 'chromium',
    locale: read(env, 'PLAYWRIGHT_LOCALE') || 'de-DE',
    timezoneId: read(env, 'PLAYWRIGHT_TIMEZONE') || 'Europe/Berlin',
    viewport: { width: 1365, height: 768 },
  };
}

/**
 * Read and check everything the ad page fetcher needs, once.
 * Throws on an invalid value so the service fails at start, not on first fetch.
 *
 * `cdpEndpoint` decides where pages come from: set means an already running
 * browser reached over CDP, unset means a Chromium launched by this process.
 */
function readAdPageFetcherConfig(env = process.env) {
  const browserName = read(env, 'PLAYWRIGHT_BROWSER') || 'chromium';
  if (browserName !== 'chromium') {
    throw new Error(`Unsupported Playwright browser: ${browserName}`);
  }

  return {
    timeoutMs: readNumber(env, 'FETCH_TIMEOUT_MS', 15_000, { allowZero: false }),
    maxBytes: readNumber(env, 'MAX_FETCH_BYTES', 2_500_000, { allowZero: false }),
    waitUntil: readWaitUntil(env),
    challengeWaitMs: readNumber(env, 'PLAYWRIGHT_CHALLENGE_WAIT_MS', 5_000, {
      allowZero: true,
    }),
    cdpEndpoint: readCdpEndpoint(env),
    headless: readHeadless(env),
    noSandbox: read(env, 'PLAYWRIGHT_NO_SANDBOX') === '1',
    slowMoMs: readNumber(env, 'PLAYWRIGHT_SLOW_MO_MS', 0, { allowZero: true }),
    proxy: readProxy(env),
    userAgent: read(env, 'PLAYWRIGHT_USER_AGENT'),
    ...readBrowserSettings(env),
  };
}

module.exports = {
  AUTOMATION_ARGS,
  readAdPageFetcherConfig,
  readBrowserSettings,
};
