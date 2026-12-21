import mongoose from 'mongoose';

import cafeModel from '../models/cafe.model.js';
import AppError from '../utils/appError.js';
import { getAuthenticatedUser } from './auth.js';

export const authenticateCafe = async (req, res, next) => {
  try {
    const user = await getAuthenticatedUser(req);
    const { cafeId } = req.params;

    let cafe;
    if (cafeId !== undefined) {
      if (!mongoose.Types.ObjectId.isValid(cafeId)) {
        throw new AppError('Invalid cafe ID', 400);
      }
      cafe = await cafeModel.findOne({
        _id: cafeId,
        user: user._id,
      });
    } else {
      cafe = await cafeModel.findOne({ user: user._id });
    }

    if (!cafe) {
      throw new AppError('Cafe not found or you are not authorized to access it', 404);
    }

    req.user = user;
    req.cafe = cafe;
    next();
  } catch (error) {
    next(error);
  }
};
