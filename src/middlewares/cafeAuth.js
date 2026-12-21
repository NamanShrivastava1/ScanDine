const mongoose = require('mongoose');
const cafeModel = require('../models/cafe.model');

const authenticateCafe = async (req, res, next) => {
  try {
    // 1. Check authenticated user
    if (!req.user || !req.user._id) {
      return res.status(401).json({
        success: false,
        message: 'User authentication required',
      });
    }

    // 2. Get requested cafe ID
    const { cafeId } = req.params;

    if (!cafeId || !mongoose.Types.ObjectId.isValid(cafeId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid cafe ID',
      });
    }

    // 3. Verify cafe belongs to authenticated user
    const cafe = await cafeModel.findOne({
      _id: cafeId,
      user: req.user._id,
    });

    if (!cafe) {
      return res.status(403).json({
        success: false,
        message: 'You are not authorized to access this cafe',
      });
    }

    // 4. Attach authorized cafe to request
    req.cafe = cafe;

    next();
  } catch (error) {
    console.error('Cafe authentication error:', error);

    return res.status(500).json({
      success: false,
      message: 'Internal server error',
    });
  }
};

module.exports = authenticateCafe;
