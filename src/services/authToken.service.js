import crypto from 'crypto';

import jwt from 'jsonwebtoken';

import { config } from '../config/config.js';
import AppError from '../utils/appError.js';

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

const JWT_ISSUER = 'scandine-api';
const JWT_AUDIENCE = 'scandine-client';
const JWT_ALGORITHM = 'HS256';
const REFRESH_COOKIE_PATH = '/api/v1/users/refresh';

const cookieDefaults = () => ({
  httpOnly: true,
  secure: config.NODE_ENV === 'production',
  sameSite: config.NODE_ENV === 'production' ? 'none' : 'lax',
});

export const createAccessToken = (user, sessionId) =>
  jwt.sign(
    { tokenType: 'access', sid: sessionId.toString(), jwtVersion: user.jwtVersion },
    config.ACCESS_TOKEN_SECRET,
    {
      algorithm: JWT_ALGORITHM,
      audience: JWT_AUDIENCE,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      issuer: JWT_ISSUER,
      subject: user._id.toString(),
    }
  );

export const createRefreshToken = (user, sessionId) =>
  jwt.sign(
    { tokenType: 'refresh', sid: sessionId.toString(), jwtVersion: user.jwtVersion },
    config.REFRESH_TOKEN_SECRET,
    {
      algorithm: JWT_ALGORITHM,
      audience: JWT_AUDIENCE,
      expiresIn: REFRESH_TOKEN_TTL_SECONDS,
      issuer: JWT_ISSUER,
      subject: user._id.toString(),
    }
  );

const verifyToken = (token, secret, tokenType) => {
  const decoded = jwt.verify(token, secret, {
    algorithms: [JWT_ALGORITHM],
    audience: JWT_AUDIENCE,
    issuer: JWT_ISSUER,
  });

  if (
    typeof decoded === 'string' ||
    decoded.tokenType !== tokenType ||
    typeof decoded.sub !== 'string' ||
    typeof decoded.sid !== 'string' ||
    !/^[a-f\d]{24}$/i.test(decoded.sid) ||
    !Number.isInteger(decoded.jwtVersion)
  ) {
    throw new AppError('Invalid token', 401);
  }

  return decoded;
};

export const verifyAccessToken = (token) =>
  verifyToken(token, config.ACCESS_TOKEN_SECRET, 'access');

export const verifyRefreshToken = (token) =>
  verifyToken(token, config.REFRESH_TOKEN_SECRET, 'refresh');

export const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

export const tokenHashesMatch = (left, right) => {
  if (!left || !right) return false;
  return crypto.timingSafeEqual(Buffer.from(left, 'hex'), Buffer.from(right, 'hex'));
};

export const setAuthCookies = (res, accessToken, refreshToken) => {
  res.cookie('token', accessToken, {
    ...cookieDefaults(),
    maxAge: ACCESS_TOKEN_TTL_SECONDS * 1000,
    path: '/',
  });
  res.cookie('refreshToken', refreshToken, {
    ...cookieDefaults(),
    maxAge: REFRESH_TOKEN_TTL_SECONDS * 1000,
    path: REFRESH_COOKIE_PATH,
  });
};

export const clearAuthCookies = (res) => {
  res.clearCookie('token', { ...cookieDefaults(), path: '/' });
  res.clearCookie('refreshToken', { ...cookieDefaults(), path: REFRESH_COOKIE_PATH });
};

export const isTrustedOrigin = (origin, referer) => {
  if (origin) {
    return config.CLIENT_ORIGINS.includes(origin);
  }
  if (referer) {
    try {
      return config.CLIENT_ORIGINS.includes(new URL(referer).origin);
    } catch {
      return false;
    }
  }
  return false;
};
