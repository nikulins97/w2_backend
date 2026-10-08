require('dotenv').config();

const { closeBrowser } = require('../ads/parsers/browser');
const { parseAdFromUrl } = require('../ads/parsers/parseAd');

async function main() {
  const url = process.argv[2];
  if (!url) {
    throw new Error('Usage: npm run verify:ad -- <mobile.de-url>');
  }

  const parsed = await parseAdFromUrl(url, {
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
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeBrowser();
  });
