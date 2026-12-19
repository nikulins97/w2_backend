/**
 * A browser for tests. Each fetch opens a page that plays the next scripted
 * visit: the list of documents the page shows in order. The first document
 * answers the navigation; each following one appears after a reload.
 *
 * A document is `{ status, contentType, html, url }`, or one of:
 * - `{ timeout: true }`: the navigation times out the way Playwright reports it
 * - `{ noResponse: true }`: the navigation ends without a response
 * - `{ hang: true }`: the navigation stays in flight until the browser goes away
 *
 * Like a real browser, it fails whatever is in flight once it is closed or
 * lost (`disconnect()`, `crash()`), and can open no more pages on that
 * connection.
 */
function scriptedBrowser() {
  const visits = [];
  const connectFailures = [];
  const stats = { connections: 0, openPages: 0, maxOpenPages: 0, closed: false };
  let current;

  function gone() {
    return new Error('page.goto: Target page, context or browser has been closed');
  }

  function openPage(connection) {
    if (connection.gone) throw gone();

    const documents = visits.shift();
    if (!documents) {
      throw new Error('scriptedBrowser: no visit scripted for this fetch');
    }

    let shown = documents[0];
    let requestedUrl;
    stats.openPages += 1;
    stats.maxOpenPages = Math.max(stats.maxOpenPages, stats.openPages);

    const answer = () => ({
      status: shown.status,
      contentType: shown.contentType,
      url: shown.url || requestedUrl,
    });

    return {
      async goto(url) {
        requestedUrl = url;
        if (shown.timeout) {
          const error = new Error('page.goto: Timeout 15000ms exceeded.');
          error.name = 'TimeoutError';
          throw error;
        }
        if (shown.hang) {
          return new Promise((_resolve, reject) => {
            connection.inFlight.push(() => reject(gone()));
          });
        }
        if (shown.noResponse) return null;
        return answer();
      },
      async waitForReload() {
        const next = documents[documents.indexOf(shown) + 1];
        if (!next) return null;
        shown = next;
        return answer();
      },
      async content() {
        if (connection.gone) throw gone();
        return shown.html;
      },
      url() {
        return shown.url || requestedUrl;
      },
      async close() {
        stats.openPages -= 1;
      },
    };
  }

  function drop(connection) {
    connection.gone = true;
    connection.inFlight.splice(0).forEach((fail) => fail());
  }

  return {
    stats,
    visit(...documents) {
      visits.push(
        documents.map((document) => ({
          status: 200,
          contentType: 'text/html; charset=utf-8',
          html: '<html><body>ad page</body></html>',
          ...document,
        }))
      );
    },
    failNextConnect(error) {
      connectFailures.push(error);
    },
    /** The browser goes away, or the connection to it is lost. */
    disconnect() {
      if (!current) return;
      if (!current.gone) drop(current);
      current.listeners.splice(0).forEach((listener) => listener());
    },
    /** The browser dies, and the word of it has not come yet: see `disconnect()`. */
    crash() {
      if (current && !current.gone) drop(current);
    },
    async connect() {
      const failure = connectFailures.shift();
      if (failure) throw failure;

      const connection = { gone: false, inFlight: [], listeners: [] };
      current = connection;
      stats.connections += 1;

      return {
        async openPage() {
          return openPage(connection);
        },
        onDisconnected(listener) {
          connection.listeners.push(listener);
        },
        async close() {
          drop(connection);
          stats.closed = true;
        },
      };
    },
  };
}

module.exports = { scriptedBrowser };
