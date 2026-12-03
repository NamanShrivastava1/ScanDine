import { createClient } from 'redis';
import { config } from '../config/config.js';

const client = createClient({
  url: config.REDIS_URL,
});

client.on('connect', () => {
  console.info('Connected to Redis');
});

client.on('error', (error) => {
  console.error({ err: error }, 'Redis connection error');
});

await client.connect();

export default client;
