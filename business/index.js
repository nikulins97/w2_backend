require('dotenv').config();
const express = require('express');
const prisma = require('./db');
const logger = require('./utils/logger');
const requestLogger = require('./middleware/requestLogger');
const {
  createAdPageFetcher,
  readAdPageFetcherConfig,
} = require('./ads/adPageFetcher');
const createAdRoutes = require('./ads/routes');

const app = express();

app.use(express.json({ limit: '32kb' }));
app.use(requestLogger);

const PORT = process.env.PORT || 4000;

app.get('/status', (req, res) => {
  res.json({ status: 'Running', service: 'business' });
});

let adPageFetcher;
let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;

  try {
    if (adPageFetcher) await adPageFetcher.close();
    await prisma.$disconnect();
    logger.info('Business service shutdown complete', { signal });
  } catch (error) {
    logger.error('Shutdown error', { signal, error: error.message });
  }
}

const startServer = async () => {
  try {
    // Invalid fetcher settings stop the service here, not on the first fetch.
    adPageFetcher = createAdPageFetcher({
      config: readAdPageFetcherConfig(process.env),
      logger,
    });
    app.use('/ads', createAdRoutes({ adPageFetcher }));

    await prisma.$connect();
    logger.info('Database connected');

    if (!process.env.INTERNAL_SERVICE_TOKEN) {
      logger.warn('INTERNAL_SERVICE_TOKEN is not set — internal routes will fail');
    }

    app.listen(PORT, () => {
      logger.info(`Business service listening on port ${PORT}`);
    });
  } catch (error) {
    logger.error('Launch error', { error: error.message });
    process.exit(1);
  }
};

process.on('beforeExit', async () => {
  await shutdown('beforeExit');
});
process.on('SIGINT', async () => {
  await shutdown('SIGINT');
  process.exit(0);
});
process.on('SIGTERM', async () => {
  await shutdown('SIGTERM');
  process.exit(0);
});

startServer();
