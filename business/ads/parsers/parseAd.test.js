const { parseAdFromUrl } = require('./parseAd');

function vehicleHtml() {
  return `
    <html>
      <head>
        <script type="application/ld+json">
          {
            "@type": "Vehicle",
            "brand": { "name": "BMW" },
            "model": "320d",
            "modelDate": "2021",
            "mileageFromOdometer": { "value": 42000 },
            "offers": { "price": "24500", "priceCurrency": "EUR" },
            "vehicleEngine": { "fuelType": "Diesel" },
            "vehicleTransmission": "Automatic",
            "bodyType": "Sedan"
          }
        </script>
      </head>
      <body></body>
    </html>
  `;
}

/** An ad page fetcher that serves one prepared page per address. */
function fetcherServing(pages) {
  return {
    async fetch(url) {
      return pages[url];
    },
  };
}

describe('parseAdFromUrl', () => {
  it('fetches the ad page and reads the car from its Vehicle JSON-LD', async () => {
    const adPageFetcher = fetcherServing({
      'https://mobile.de/ad/1': {
        html: vehicleHtml(),
        finalUrl: 'https://suchen.mobile.de/fahrzeuge/details.html?id=1',
      },
    });

    const parsed = await parseAdFromUrl('https://mobile.de/ad/1', {
      adPageFetcher,
      correlationId: 'req-1',
    });

    expect(parsed.finalUrl).toBe(
      'https://suchen.mobile.de/fahrzeuge/details.html?id=1'
    );
    expect(parsed.data).toMatchObject({
      brand: 'BMW',
      model: '320d',
      year: 2021,
      mileage: 42000,
      price: 24500,
      currency: 'EUR',
      site: 'suchen.mobile.de',
    });
  });

  it('reports an unsupported page when the page carries no car data', async () => {
    const adPageFetcher = fetcherServing({
      'https://mobile.de/about': {
        html: '<html><body>About us</body></html>',
        finalUrl: 'https://mobile.de/about',
      },
    });

    await expect(
      parseAdFromUrl('https://mobile.de/about', { adPageFetcher })
    ).rejects.toMatchObject({
      code: 'UNSUPPORTED_PAGE',
      statusCode: 422,
      message: 'Unsupported page: no schema.org Vehicle JSON-LD found',
    });
  });
});
