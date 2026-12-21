import crypto from 'crypto';

import { validationResult } from 'express-validator';
import mongoose from 'mongoose';

import logger from '../loggers/winston.logger.js';
import refreshSessionModel from '../models/refreshSession.model.js';
import userModel from '../models/user.model.js';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_TOKEN_TTL_SECONDS,
  clearAuthCookies,
  createAccessToken,
  createRefreshToken,
  hashToken,
  setAuthCookies,
  tokenHashesMatch,
  verifyRefreshToken,
} from '../services/authToken.service.js';
import cacheClient from '../services/cache.service.js';
import { sendMail } from '../services/email.service.js';
import AppError from '../utils/appError.js';
import {
  otpVerificationTemplate,
  resendOtpTemplate,
  resetPasswordTemplate,
} from '../utils/emailTemplates.js';

const OTP_TTL_SECONDS = 5 * 60;

const createTokenPair = async (user, familyId = new mongoose.Types.ObjectId()) => {
  const sessionId = new mongoose.Types.ObjectId();
  const refreshToken = createRefreshToken(user, sessionId);
  const accessToken = createAccessToken(user, sessionId);

  await refreshSessionModel.create({
    _id: sessionId,
    user: user._id,
    familyId,
    tokenHash: hashToken(refreshToken),
    expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000),
  });

  return { accessToken, refreshToken, sessionId };
};

const respondWithTokens = (res, tokenPair, message) => {
  setAuthCookies(res, tokenPair.accessToken, tokenPair.refreshToken);
  res.status(200).json({ message, expiresIn: ACCESS_TOKEN_TTL_SECONDS });
};

export const sanitizeUser = (user) => {
  return {
    _id: user._id,
    fullname: user.fullname,
    email: user.email,
    mobile: user.mobile,
    isVerified: user.isVerified,
  };
};

export const registerUser = async (req, res, next) => {
  try {
    const error = validationResult(req);
    if (!error.isEmpty()) {
      throw new AppError(error.array()[0].msg || 'Validation failed', 400);
    }

    const fullname = req.body.fullname?.trim();
    const email = req.body.email?.trim().toLowerCase();
    const mobile = req.body.mobile?.trim();
    const password = req.body.password;

    if (!fullname || !email || !mobile || !password) {
      throw new AppError('All fields are required', 400);
    }

    const isUserExists = await userModel
      .findOne({
        $or: [{ email }, { mobile }],
      })
      .select('+password');
    if (isUserExists) {
      const isRegistrationRetry =
        !isUserExists.isVerified &&
        isUserExists.email === email &&
        isUserExists.mobile === mobile &&
        (await isUserExists.comparePassword(password));

      if (isRegistrationRetry) {
        return res.status(200).json({
          success: true,
          message:
            'This account still needs email verification. Continue to verification or resend the OTP.',
          userId: isUserExists._id,
        });
      }

      throw new AppError('User with this email or mobile already exists', 400);
    }

    const hashedPassword = await userModel.hashPassword(password);

    const otp = Math.floor(100000 + crypto.randomInt(900000)).toString();

    const hashedOtp = crypto.createHash('sha256').update(otp).digest('hex');

    const user = await userModel.create({
      fullname,
      email,
      mobile,
      password: hashedPassword,
    });

    const otpKey = `otp:verification:${user._id}`;
    try {
      await cacheClient.set(otpKey, hashedOtp, {
        EX: OTP_TTL_SECONDS,
      });
      await sendMail(email, 'Verify your ScanDine Account', otpVerificationTemplate(fullname, otp));
    } catch (emailError) {
      const cleanupResults = await Promise.allSettled([
        cacheClient.del(otpKey),
        userModel.deleteOne({ _id: user._id }),
      ]);
      const cleanupErrors = cleanupResults
        .filter((result) => result.status === 'rejected')
        .map((result) => result.reason);
      const userCleanup = cleanupResults[1];
      if (userCleanup.status === 'fulfilled' && userCleanup.value.deletedCount !== 1) {
        cleanupErrors.push(new Error('The unverified user record could not be removed'));
      }

      if (cleanupErrors.length) {
        logger.error('[AUTH] Registration rollback failed after email delivery error', {
          userId: user._id.toString(),
          emailError: emailError.message,
          cleanupErrors: cleanupErrors.map((error) => error.message),
        });
      } else {
        logger.warn('[AUTH] Registration rolled back after email delivery error', {
          userId: user._id.toString(),
          reason: emailError.message,
        });
      }

      throw new AppError('Unable to send verification email. Please try again later.', 503);
    }

    const safeUser = sanitizeUser(user);

    res.status(201).json({
      success: true,
      message: 'User registered successfully. Please verify your email using the OTP sent.',
      safeUser,
      userId: user._id,
    });
  } catch (error) {
    next(error);
  }
};

export const loginUser = async (req, res, next) => {
  try {
    const error = validationResult(req);
    if (!error.isEmpty()) {
      throw new AppError(error.array()[0].msg || 'Validation failed', 400);
    }

    const email = req.body.email?.trim().toLowerCase();
    const password = req.body.password;

    if (!email || !password) {
      throw new AppError('Email and password are required', 400);
    }

    const user = await userModel.findOne({ email }).select('+password');
    if (!user) {
      throw new AppError('Invalid email or password', 401);
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      throw new AppError('Invalid email or password', 401);
    }

    if (!user.isVerified) {
      const err = new AppError('Email not verified. Please verify your email to continue.', 403);
      err.data = { userId: user._id };
      throw err;
    }

    const tokenPair = await createTokenPair(user);
    respondWithTokens(res, tokenPair, 'Login successful');
  } catch (error) {
    next(error);
  }
};

export const refreshAuthToken = async (req, res, next) => {
  try {
    const presentedToken = req.cookies?.refreshToken;
    if (!presentedToken) {
      clearAuthCookies(res);
      throw new AppError('Refresh token is missing', 401);
    }

    let decoded;
    try {
      decoded = verifyRefreshToken(presentedToken);
    } catch (error) {
      clearAuthCookies(res);
      throw error;
    }

    const session = await refreshSessionModel
      .findOne({ _id: decoded.sid, user: decoded.sub })
      .select('+tokenHash');
    if (!session) {
      clearAuthCookies(res);
      throw new AppError('Invalid or expired refresh token', 401);
    }

    const now = new Date();
    const presentedHash = hashToken(presentedToken);
    if (
      session.revokedAt ||
      session.expiresAt <= now ||
      !tokenHashesMatch(session.tokenHash, presentedHash)
    ) {
      await refreshSessionModel.updateMany(
        { familyId: session.familyId, revokedAt: null },
        { $set: { revokedAt: now } }
      );
      clearAuthCookies(res);
      throw new AppError('Refresh token reuse detected. Please log in again', 401);
    }

    const user = await userModel.findById(session.user);
    if (!user || user.jwtVersion !== decoded.jwtVersion) {
      await refreshSessionModel.updateMany(
        { familyId: session.familyId, revokedAt: null },
        { $set: { revokedAt: now } }
      );
      clearAuthCookies(res);
      throw new AppError('Session expired. Please log in again', 401);
    }

    const tokenPair = await createTokenPair(user, session.familyId);
    const rotation = await refreshSessionModel.updateOne(
      {
        _id: session._id,
        tokenHash: presentedHash,
        revokedAt: null,
        expiresAt: { $gt: now },
      },
      { $set: { revokedAt: now } }
    );

    if (rotation.modifiedCount !== 1) {
      await refreshSessionModel.deleteOne({ _id: tokenPair.sessionId });
      await refreshSessionModel.updateMany(
        { familyId: session.familyId, revokedAt: null },
        { $set: { revokedAt: now } }
      );
      clearAuthCookies(res);
      throw new AppError('Refresh token reuse detected. Please log in again', 401);
    }

    respondWithTokens(res, tokenPair, 'Token refreshed successfully');
  } catch (error) {
    next(error);
  }
};

export const getUserProfile = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const user = await userModel.findById(userId).select('-password');
    if (!user) {
      throw new AppError('User not found', 404);
    }

    const safeUser = sanitizeUser(user);
    res.status(200).json({
      message: 'User profile retrieved successfully',
      safeUser,
    });
  } catch (error) {
    next(error);
  }
};

export const getCurrentUser = (req, res, next) => {
  try {
    const user = req.user;
    if (!user) {
      throw new AppError('Not authenticated', 401);
    }
    if (!user.isVerified) {
      throw new AppError('Please verify your email to access this resource', 403);
    }

    const safeUser = sanitizeUser(user);

    res.status(200).json({ safeUser });
  } catch (error) {
    next(error);
  }
};

export const logoutUser = async (req, res, next) => {
  try {
    await refreshSessionModel.updateOne(
      { _id: req.auth.sid, user: req.user._id, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );

    clearAuthCookies(res);
    res.status(200).json({ message: 'Logged out successfully' });
  } catch (error) {
    next(error);
  }
};

export const deleteUser = async (req, res, next) => {
  try {
    const userId = req.user._id;

    const user = await userModel.findOneAndDelete({ _id: userId });
    if (!user) {
      throw new AppError('User not found', 404);
    }

    await refreshSessionModel.deleteMany({ user: userId });
    clearAuthCookies(res);
    res.status(200).json({
      message: 'User account and associated data deleted successfully',
    });
  } catch (error) {
    next(error);
  }
};

export const verifyOtp = async (req, res, next) => {
  try {
    const { userId, otp } = req.body;

    if (!userId || !otp) {
      throw new AppError('User ID and OTP are required', 400);
    }

    const user = await userModel.findById(userId);
    if (!user) {
      throw new AppError('User not found', 404);
    }

    if (user.isVerified) {
      throw new AppError('User already verified', 400);
    }

    const otpKey = `otp:verification:${user._id}`;
    const storedOtp = await cacheClient.get(otpKey);
    if (!storedOtp) {
      throw new AppError('OTP has expired. Please request a new one', 400);
    }

    const normalizedOtp = String(otp).trim();
    const hashedOtp = crypto.createHash('sha256').update(normalizedOtp).digest('hex');

    const hashedBuffer = Buffer.from(hashedOtp);
    const storedBuffer = Buffer.from(storedOtp);
    const isOtpValid =
      hashedBuffer.length === storedBuffer.length &&
      crypto.timingSafeEqual(hashedBuffer, storedBuffer);

    if (!isOtpValid) {
      throw new AppError('Invalid OTP', 400);
    }

    user.isVerified = true;
    await user.save();
    await cacheClient.del(otpKey);

    res.status(200).json({ message: 'Email verified successfully' });
  } catch (error) {
    next(error);
  }
};

export const resendOtp = async (req, res, next) => {
  try {
    const { userId } = req.body;

    if (!userId) {
      throw new AppError('User ID is required', 400);
    }

    const user = await userModel.findById(userId);
    if (!user) {
      throw new AppError('User not found', 404);
    }

    if (user.isVerified) {
      throw new AppError('User already verified', 400);
    }

    const otp = Math.floor(100000 + crypto.randomInt(900000)).toString();
    const hashedOtp = crypto.createHash('sha256').update(otp).digest('hex');

    await cacheClient.set(`otp:verification:${user._id}`, hashedOtp, {
      EX: OTP_TTL_SECONDS,
    });

    try {
      await sendMail(
        user.email,
        'Your New ScanDine Verification Code',
        resendOtpTemplate(user.fullname, otp)
      );
    } catch (emailError) {
      logger.error('[AUTH] Failed to resend verification OTP email', {
        userId: user._id.toString(),
        error: emailError.message,
      });
      throw new AppError('Unable to send verification email. Please try again later.', 503);
    }

    res.status(200).json({
      message: 'OTP sent successfully. Please verify your email',
      userId: user._id,
    });
  } catch (error) {
    next(error);
  }
};

export const forgetPassword = async (req, res, next) => {
  try {
    const email = req.body.email?.trim().toLowerCase();

    if (!email) {
      throw new AppError('Email is required', 400);
    }

    const user = await userModel.findOne({ email });

    if (!user) {
      throw new AppError('User not found', 404);
    }

    const otp = Math.floor(100000 + crypto.randomInt(900000)).toString();
    const hashedOtp = crypto.createHash('sha256').update(otp).digest('hex');

    await cacheClient.set(`otp:password-reset:${user._id}`, hashedOtp, {
      EX: OTP_TTL_SECONDS,
    });

    try {
      await sendMail(
        user.email,
        'Reset Your ScanDine Password',
        resetPasswordTemplate(user.fullname, otp)
      );
    } catch (emailError) {
      logger.error('[AUTH] Failed to send password reset email', {
        userId: user._id.toString(),
        error: emailError.message,
      });
      throw new AppError('Unable to send password reset email. Please try again later.', 503);
    }

    res.status(200).json({
      message: 'Password reset OTP sent successfully',
      userId: user._id,
    });
  } catch (error) {
    next(error);
  }
};

export const resetPassword = async (req, res, next) => {
  try {
    const { userId, otp, newPassword } = req.body;

    if (!userId || !otp || !newPassword) {
      throw new AppError('User ID, OTP, and new password are required', 400);
    }

    if (typeof newPassword !== 'string' || newPassword.length < 6) {
      throw new AppError('Password must be at least 6 characters long', 400);
    }

    const user = await userModel.findById(userId).select('+password');
    if (!user) {
      throw new AppError('User not found', 404);
    }

    const otpKey = `otp:password-reset:${user._id}`;
    const storedOtp = await cacheClient.get(otpKey);
    if (!storedOtp) {
      throw new AppError('Password reset OTP has expired', 400);
    }

    const normalizedOtp = String(otp).trim();
    const hashedOtp = crypto.createHash('sha256').update(normalizedOtp).digest('hex');
    const hashedBuffer = Buffer.from(hashedOtp);
    const storedBuffer = Buffer.from(storedOtp);

    if (
      hashedBuffer.length !== storedBuffer.length ||
      !crypto.timingSafeEqual(hashedBuffer, storedBuffer)
    ) {
      throw new AppError('Invalid OTP', 400);
    }

    user.password = await userModel.hashPassword(newPassword);
    user.jwtVersion += 1;

    await user.save();
    await refreshSessionModel.updateMany(
      { user: user._id, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    await cacheClient.del(otpKey);

    clearAuthCookies(res);

    res.status(200).json({
      message: 'Password reset successful. Please login with your new password',
    });
  } catch (error) {
    next(error);
  }
};
