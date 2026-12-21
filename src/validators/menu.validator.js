import { body, validationResult } from 'express-validator';

function validateRequest(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const errorArray = errors.array();
    return res.status(400).json({
      status: 'fail',
      message: errorArray[0]?.msg || 'Validation failed',
      errors: errorArray,
    });
  }
  next();
}

const ALLOWED_CATEGORIES = [
  'Starters',
  'Main Course',
  'Dessert',
  'Drinks',
  'Snacks',
  'Breakfast',
  'Coffee & Tea',
  'Beverages',
];

export const validateMenu = [
  body('dishName').trim().notEmpty().withMessage('Dish name is required'),
  body('halfPrice')
    .optional({ values: 'falsy' })
    .isFloat({ gt: 0 })
    .withMessage('Half price must be a positive number'),
  body('fullPrice')
    .optional({ values: 'falsy' })
    .isFloat({ gt: 0 })
    .withMessage('Full price must be a positive number'),
  body('price')
    .optional({ values: 'falsy' })
    .isFloat({ gt: 0 })
    .withMessage('Price must be a positive number'),
  body().custom((value) => {
    if (!value.halfPrice && !value.fullPrice && !value.price) {
      throw new Error('At least one price (half or full) is required');
    }
    return true;
  }),
  body('category')
    .trim()
    .notEmpty()
    .withMessage('Category is required')
    .isIn(ALLOWED_CATEGORIES)
    .withMessage('Invalid menu category'),

  validateRequest,
];
