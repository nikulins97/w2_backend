/**
 * A browser for tests. Each fetch opens a page that plays the next scripted
 * visit: the list of documents the page shows in order. The first document
 * answers the navigation; each following one appears after a reload.
 *
 * A document is `{ status, contentType, html, url }`, or one of:
 * - `{ timeout: true }`: the navigation times out the way Playwright reports it
 * - `{ noResponse: true }`: the navigation ends without a response
 */
function scriptedBrowser() {
  const visits = [];
  const connectFailures = [];
  const stats = { connections: 0, openPages: 0, closed: false };

  function openPage() {
    const documents = visits.shift();
    if (!documents) {
      throw new Error('scriptedBrowser: no visit scripted for this fetch');
    }

    let shown = documents[0];
    let requestedUrl;
    stats.openPages += 1;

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
    async connect() {
      const failure = connectFailures.shift();
      if (failure) throw failure;

      stats.connections += 1;
      return {
        async openPage() {
          return openPage();
        },
        async close() {
          stats.closed = true;
        },
      };
    },
  };
}

module.exports = { scriptedBrowser };
