import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';

import blacklistTokenModel from '../models/blacklistToken.model.js';
import cafeModel from '../models/cafe.model.js';
import userModel from '../models/user.model.js';
import AppError from '../utils/appError.js';

export const authenticateCafe = async (req, res, next) => {
  try {
    // 1. Extract authentication token
    const token = req.cookies?.token || req.headers.authorization?.split(' ')[1];

    if (!token) {
      throw new AppError('Authentication token is missing', 401);
    }

    // 2. Check whether the token has been blacklisted
    const isBlacklisted = await blacklistTokenModel.findOne({ token });

    if (isBlacklisted) {
      throw new AppError('Session expired. Please log in again', 401);
    }

    // 3. Verify JWT signature and expiration
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // 4. Find the authenticated user
    const user = await userModel.findById(decoded._id);

    if (!user) {
      throw new AppError('Invalid or expired token', 401);
    }

    // 5. Validate session version
    if (user.jwtVersion !== decoded.jwtVersion) {
      throw new AppError('Session expired. Please log in again', 401);
    }

    // 6. Get cafe ID from route parameters
    const { cafeId } = req.params;

    if (!cafeId || !mongoose.Types.ObjectId.isValid(cafeId)) {
      throw new AppError('Invalid cafe ID', 400);
    }

    // 7. Verify that the cafe belongs to the authenticated user
    const cafe = await cafeModel.findOne({
      _id: cafeId,
      user: user._id,
    });

    if (!cafe) {
      throw new AppError('Cafe not found or you are not authorized to access it', 404);
    }

    // 8. Attach authenticated user and authorized cafe
    req.user = user;
    req.cafe = cafe;

    // 9. Continue to the controller
    next();
  } catch (error) {
    next(error);
  }
};
