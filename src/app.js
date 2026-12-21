import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import multer from 'multer';

import morganLogger from './loggers/morgan.logger.js';
import cafeRoutes from './routes/cafe.routes.js';
import menuRoutes from './routes/menu.routes.js';
import userRoutes from './routes/user.routes.js';
import AppError from './utils/appError.js';
import { config } from './config/config.js';

const app = express();

app.use(morganLogger);
app.set('trust proxy', 1);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(helmet({ crossOriginResourcePolicy: false }));

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || config.CLIENT_ORIGINS.includes(origin)) return callback(null, true);
      return callback(new AppError('Not allowed by CORS', 403));
    },
    credentials: true,
  })
);

// Rate Limiters
// Public APIs (relaxed)
const publicLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1000,
  message: { status: 'fail', message: 'Too many requests. Please slow down.' },
});

// Auth APIs (strict)
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { status: 'fail', message: 'Too many authentication attempts. Please try again later.' },
});

// Refresh API (called automatically on session checks across tabs/pages)
const refreshLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 120,
  message: { status: 'fail', message: 'Too many session refresh attempts. Please log in again.' },
});

// Login APIs (strict)
const loginLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 10,
  message: { status: 'fail', message: 'Too many login attempts. Please try again in a few minutes.' },
});

// OTP APIs
const verifyOtpLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 10,
  message: { status: 'fail', message: 'Too many OTP verification attempts. Please wait a few minutes.' },
});

const resendOtpLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 5,
  message: { status: 'fail', message: 'Too many OTP resend requests. Please wait a few minutes.' },
});

// Public routes
app.use('/api/v1/cafe/public-cafes', publicLimiter);
app.use('/api/v1/menu/public', publicLimiter);

// Auth routes
app.use('/api/v1/users/register', authLimiter);
app.use('/api/v1/users/forget-password', authLimiter);
app.use('/api/v1/users/refresh', refreshLimiter);

// Login route
app.use('/api/v1/users/login', loginLimiter);

// OTP routes
app.use('/api/v1/users/verify-otp', verifyOtpLimiter);
app.use('/api/v1/users/resend-otp', resendOtpLimiter);

// Routes
app.use('/api/v1/users', userRoutes);
app.use('/api/v1/menu', menuRoutes);
app.use('/api/v1/cafe', cafeRoutes);

// Health Check
app.get('/health', (req, res) => res.json({ status: 'OK' }));

// 404 Handler
app.use((req, res, next) => {
  next(new AppError(`Route ${req.originalUrl} not found`, 404));
});

// Global Error Handler
app.use((error, req, res, _next) => {
  error.statusCode = error.statusCode || 500;
  error.status = error.status || 'error';

  if (error.name === 'JsonWebTokenError') {
    error.statusCode = 401;
    error.status = 'fail';
    error.message = 'Invalid token';
  }

  if (error.name === 'TokenExpiredError') {
    error.statusCode = 401;
    error.status = 'fail';
    error.message = 'Token expired. Please log in again';
  }

  if (error.name === 'CastError') {
    error.statusCode = 400;
    error.status = 'fail';
    error.message = `Invalid ${error.path}: ${error.value}`;
  }

  if (error.code === 11000) {
    error.statusCode = 400;
    error.status = 'fail';
    error.message = 'Duplicate field value entered';
  }

  if (error.name === 'ValidationError') {
    error.statusCode = 400;
    error.status = 'fail';
    error.message = Object.values(error.errors)
      .map((e) => e.message)
      .join(', ');
  }

  if (error instanceof multer.MulterError) {
    error.statusCode = 400;
    error.status = 'fail';
    if (error.code === 'LIMIT_FILE_SIZE') {
      error.message = 'File size exceeds the 5MB limit';
    } else if (error.code === 'LIMIT_UNEXPECTED_FILE') {
      error.message = 'Too many files uploaded or unexpected file field';
    }
  }

  if (error.message === 'Only image files are allowed') {
    error.statusCode = 400;
    error.status = 'fail';
  }

  res.status(error.statusCode).json({
    status: error.status,
    message: error.message,
    ...(error.data && typeof error.data === 'object' ? error.data : {}),
    ...(process.env.NODE_ENV === 'development' && { stack: error.stack }),
  });
});

export default app;
