// import { createClient } from 'redis';
// import logger from '../loggers/winston.logger.js';
// import { config } from '../config/config.js';

// const client = createClient({
//   url: config.REDIS_URL,
// });

// client.on('connect', () => {
//   logger.info('Connected to Redis');
// });

// client.on('error', (error) => {
//   logger.error({ err: error }, 'Redis connection error');
// });

// await client.connect();

// export default client;

import { createClient } from 'redis';
import { config } from '../config/config.js';
import logger from '../loggers/winston.logger.js';

const redisClient = createClient({
  url: config.REDIS_URL,

  socket: {
    reconnectStrategy: (retries) => {
      if (retries > 10) {
        return new Error('Redis reconnect failed');
      }

      return Math.min(retries * 500, 5000);
    },
  },
});

redisClient.on('error', (err) => {
  logger.error('Redis Error:', err);
});

redisClient.on('connect', () => {
  logger.info('Redis connecting...');
});

redisClient.on('ready', () => {
  logger.info('Redis connected and ready');
});

redisClient.on('reconnecting', () => {
  logger.info('Redis reconnecting...');
});

await redisClient.connect();

export default redisClient;
