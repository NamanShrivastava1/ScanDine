import dotenv from 'dotenv';
dotenv.config();

const requiredVars = ['MONGO_URI'];

requiredVars.forEach((key) => {
  if (!process.env[key]) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
});

const accessTokenSecret = process.env.ACCESS_TOKEN_SECRET || process.env.JWT_SECRET;
const refreshTokenSecret = process.env.REFRESH_TOKEN_SECRET;

if (!accessTokenSecret) {
  throw new Error('Missing required environment variable: ACCESS_TOKEN_SECRET');
}

if (!refreshTokenSecret) {
  throw new Error('Missing required environment variable: REFRESH_TOKEN_SECRET');
}

if (Buffer.byteLength(accessTokenSecret) < 32 || Buffer.byteLength(refreshTokenSecret) < 32) {
  throw new Error('Access and refresh token secrets must each be at least 32 bytes long');
}

if (accessTokenSecret === refreshTokenSecret) {
  throw new Error('ACCESS_TOKEN_SECRET and REFRESH_TOKEN_SECRET must be different');
}

export const config = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: process.env.PORT || 4000,
  MONGO_URI: process.env.MONGO_URI,
  ACCESS_TOKEN_SECRET: accessTokenSecret,
  REFRESH_TOKEN_SECRET: refreshTokenSecret,
  CLIENT_ORIGINS: (
    process.env.CLIENT_ORIGINS || 'http://localhost:8080,https://scan-dine.vercel.app'
  )
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
  REFRESH_TOKEN: process.env.REFRESH_TOKEN,
  EMAIL_USER: process.env.EMAIL_USER,
  IMAGE_KIT_PRIVATE_KEY: process.env.IMAGEKIT_PRIVATE_KEY,
  REDIS_URL: process.env.REDIS_URL,
};

export const warnOptionalVars = (logger) => {
  if (config.NODE_ENV === 'production') {
    if (!config.GOOGLE_CLIENT_ID || !config.GOOGLE_CLIENT_SECRET)
      logger.warn('Google OAuth not configured');
    if (!config.REDIS_URL) logger.warn('Redis not configured');
    if (
      !config.EMAIL_USER ||
      !config.GOOGLE_CLIENT_ID ||
      !config.GOOGLE_CLIENT_SECRET ||
      !config.REFRESH_TOKEN
    )
      logger.warn('Email service not configured');
    if (!config.IMAGE_KIT_PRIVATE_KEY)
      logger.warn('ImageKit not configured — image uploads will fail');
  }
};
