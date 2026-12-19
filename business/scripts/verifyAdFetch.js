require('dotenv').config();

const logger = require('../utils/logger');
const {
  createAdPageFetcher,
  readAdPageFetcherConfig,
} = require('../ads/adPageFetcher');
const { parseAdFromUrl } = require('../ads/parsers/parseAd');

async function main() {
  const url = process.argv[2];
  if (!url) {
    throw new Error('Usage: npm run verify:ad -- <mobile.de-url>');
  }

  const adPageFetcher = createAdPageFetcher({
    config: readAdPageFetcherConfig(process.env),
    logger,
  });

  try {
    const parsed = await parseAdFromUrl(url, {
      adPageFetcher,
      correlationId: `manual-${Date.now()}`,
    });

    console.log(
      JSON.stringify(
        {
          finalUrl: parsed.finalUrl,
          data: parsed.data,
        },
        null,
        2
      )
    );
  } finally {
    await adPageFetcher.close();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
