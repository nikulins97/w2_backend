jest.mock('./fetchPage', () => ({
  fetchPage: jest.fn(),
}));

const { fetchPage } = require('./fetchPage');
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

describe('parseAdFromUrl', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('fetches the page and parses Vehicle JSON-LD', async () => {
    fetchPage.mockResolvedValue({
      html: vehicleHtml(),
      finalUrl: 'https://suchen.mobile.de/fahrzeuge/details.html?id=1',
    });

    const parsed = await parseAdFromUrl('https://mobile.de/ad/1', {
      correlationId: 'req-1',
    });

    expect(fetchPage).toHaveBeenCalledWith('https://mobile.de/ad/1', {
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
});
