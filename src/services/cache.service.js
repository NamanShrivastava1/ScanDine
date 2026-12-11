import { createClient } from 'redis';
import logger from '../loggers/winston.logger.js';
import { config } from '../config/config.js';

const client = createClient({
  url: config.REDIS_URL,
});

client.on('connect', () => {
  logger.info('Connected to Redis');
});

client.on('error', (error) => {
  logger.error({ err: error }, 'Redis connection error');
});

await client.connect();

export default client;
