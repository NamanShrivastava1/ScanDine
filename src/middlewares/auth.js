import refreshSessionModel from '../models/refreshSession.model.js';
import userModel from '../models/user.model.js';
import AppError from '../utils/appError.js';
import { isTrustedOrigin, verifyAccessToken } from '../services/authToken.service.js';

const extractAccessToken = (req) => {
  const cookieToken = req.cookies?.token;
  if (cookieToken) return { token: cookieToken, fromCookie: true };

  const authorization = req.get('authorization');
  const match = authorization?.match(/^Bearer\s+(\S+)$/i);
  return match ? { token: match[1], fromCookie: false } : {};
};

export const getAuthenticatedUser = async (req) => {
  const { token, fromCookie } = extractAccessToken(req);
  if (!token) {
    throw new AppError('Authentication token is missing', 401);
  }

  if (
    fromCookie &&
    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) &&
    !isTrustedOrigin(req.get('origin'))
  ) {
    throw new AppError('Untrusted request origin', 403);
  }

  const decoded = verifyAccessToken(token);
  const user = await userModel.findById(decoded.sub);
  if (!user || user.jwtVersion !== decoded.jwtVersion) {
    throw new AppError('Invalid or expired token', 401);
  }

  const session = await refreshSessionModel.exists({
    _id: decoded.sid,
    user: user._id,
    revokedAt: null,
    expiresAt: { $gt: new Date() },
  });
  if (!session) {
    throw new AppError('Session expired. Please log in again', 401);
  }

  req.auth = decoded;
  req.accessToken = token;
  return user;
};

export const requireTrustedOrigin = (req, res, next) => {
  if (!isTrustedOrigin(req.get('origin'))) {
    return next(new AppError('Untrusted request origin', 403));
  }
  next();
};

export const authenticateUser = async (req, res, next) => {
  try {
    req.user = await getAuthenticatedUser(req);
    next();
  } catch (error) {
    next(error);
  }
};
