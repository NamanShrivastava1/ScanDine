import { validationResult } from 'express-validator';
import mongoose from 'mongoose';

import logger from '../loggers/winston.logger.js';
import menuModel from '../models/menu.model.js';
import { deleteFile, uploadMultipleFiles } from '../services/storage.service.js';
import AppError from '../utils/appError.js';
import categoryImageMap from '../utils/categoryImages.js';

export const addMenuItems = async (req, res, next) => {
  try {
    const error = validationResult(req);
    if (!error.isEmpty()) {
      throw new AppError(error.array()[0].msg || 'Validation failed', 400);
    }

    const { dishName, halfPrice, fullPrice, price, category, description } = req.body;

    const resolvedHalfPrice =
      halfPrice !== undefined && halfPrice !== '' && halfPrice !== null
        ? Number(halfPrice)
        : undefined;
    const resolvedFullPrice =
      fullPrice !== undefined && fullPrice !== '' && fullPrice !== null
        ? Number(fullPrice)
        : price !== undefined && price !== '' && price !== null && resolvedHalfPrice === undefined
          ? Number(price)
          : undefined;

    if (!dishName || !category || (resolvedHalfPrice === undefined && resolvedFullPrice === undefined)) {
      throw new AppError(
        'Dish name, category, and at least one price (half or full) are required',
        400
      );
    }

    const image =
      (typeof categoryImageMap !== 'undefined' && categoryImageMap[category]) ||
      'No Image Available';

    const menu = await menuModel.create({
      dishName,
      halfPrice: resolvedHalfPrice,
      fullPrice: resolvedFullPrice,
      category,
      description,
      image,
      isChefSpecial: Boolean(req.body.isChefSpecial),
      cafe: req.cafe._id,
    });

    res.status(201).json({
      message: 'Menu item added successfully',
      menu,
    });
  } catch (error) {
    next(error);
  }
};

export const getMenuItemsByCafe = async (req, res, next) => {
  try {
    const { cafeId } = req.params;

    if (!cafeId || !mongoose.Types.ObjectId.isValid(cafeId)) {
      throw new AppError('Invalid cafe ID', 400);
    }

    const menuItems = await menuModel.find({ cafe: cafeId });

    res.status(200).json({
      menuItems,
    });
  } catch (error) {
    next(error);
  }
};

export const updateMenuItem = async (req, res, next) => {
  try {
    const { menuItemId } = req.params;

    if (!menuItemId || !mongoose.Types.ObjectId.isValid(menuItemId)) {
      throw new AppError('Invalid menu item ID', 400);
    }

    const existingItem = await menuModel.findOne({ _id: menuItemId, cafe: req.cafe._id });
    if (!existingItem) {
      throw new AppError('Menu item not found', 404);
    }

    const { dishName, halfPrice, fullPrice, category, description, isChefSpecial } = req.body;

    const setFields = {};
    const unsetFields = {};

    if (dishName !== undefined) setFields.dishName = dishName;
    if (category !== undefined) setFields.category = category;
    if (description !== undefined) setFields.description = description;
    if (isChefSpecial !== undefined) setFields.isChefSpecial = Boolean(isChefSpecial);

    if (halfPrice !== undefined) {
      if (halfPrice === null || halfPrice === '') {
        unsetFields.halfPrice = 1;
      } else {
        const parsed = Number(halfPrice);
        if (!Number.isFinite(parsed) || parsed <= 0) {
          throw new AppError('Half price must be a positive number', 400);
        }
        setFields.halfPrice = parsed;
      }
    }

    if (fullPrice !== undefined) {
      if (fullPrice === null || fullPrice === '') {
        unsetFields.fullPrice = 1;
      } else {
        const parsed = Number(fullPrice);
        if (!Number.isFinite(parsed) || parsed <= 0) {
          throw new AppError('Full price must be a positive number', 400);
        }
        setFields.fullPrice = parsed;
      }
    }

    if (Object.keys(setFields).length === 0 && Object.keys(unsetFields).length === 0) {
      throw new AppError('At least one field is required to update', 400);
    }

    const resultingHalf =
      unsetFields.halfPrice !== undefined
        ? undefined
        : setFields.halfPrice !== undefined
          ? setFields.halfPrice
          : existingItem.halfPrice;
    const resultingFull =
      unsetFields.fullPrice !== undefined
        ? undefined
        : setFields.fullPrice !== undefined
          ? setFields.fullPrice
          : existingItem.fullPrice;

    if (resultingHalf === undefined && resultingFull === undefined) {
      throw new AppError('At least one price (half or full) is required', 400);
    }

    const updateQuery = {};
    if (Object.keys(setFields).length > 0) updateQuery.$set = setFields;
    if (Object.keys(unsetFields).length > 0) updateQuery.$unset = unsetFields;

    const updatedMenu = await menuModel.findOneAndUpdate(
      { _id: menuItemId, cafe: req.cafe._id },
      updateQuery,
      { new: true, runValidators: true }
    );

    res.status(200).json({
      message: 'Menu item updated successfully',
      menu: updatedMenu,
    });
  } catch (error) {
    next(error);
  }
};

export const deleteMenuItem = async (req, res, next) => {
  try {
    const { menuItemId } = req.params;

    if (!menuItemId || !mongoose.Types.ObjectId.isValid(menuItemId)) {
      throw new AppError('Invalid menu item ID', 400);
    }

    const deletedMenuItem = await menuModel.findOneAndDelete({
      _id: menuItemId,
      cafe: req.cafe._id,
    });

    if (!deletedMenuItem) {
      throw new AppError('Menu item not found', 404);
    }

    if (deletedMenuItem.images && Array.isArray(deletedMenuItem.images)) {
      await Promise.allSettled(
        deletedMenuItem.images.filter((img) => img.fileId).map((img) => deleteFile(img.fileId))
      ).catch((err) => {
        logger.warn('Failed to cleanup menu item images on delete', { error: err.message });
      });
    }

    res.status(200).json({
      message: 'Menu item deleted successfully',
      menu: deletedMenuItem,
    });
  } catch (error) {
    next(error);
  }
};

export const getMyMenuItems = async (req, res, next) => {
  try {
    // Get cafeId from authenticated cafe middleware
    const cafeId = req.cafe._id;
    const menuItems = await menuModel.find({ cafe: cafeId });

    res.status(200).json({
      menuItems,
    });
  } catch (error) {
    next(error);
  }
};

export const publicMenuController = async (req, res, next) => {
  try {
    const { cafeId } = req.params;

    if (!cafeId || !mongoose.Types.ObjectId.isValid(cafeId)) {
      throw new AppError('Invalid cafe ID', 400);
    }

    // Fetch from DB
    const menuItems = await menuModel
      .find({ cafe: cafeId, isAvailable: true })
      .select('dishName description halfPrice fullPrice images category isChefSpecial isAvailable');

    if (!menuItems || menuItems.length === 0) {
      const emptyResponse = { categories: [] };
      return res.status(200).json(emptyResponse);
    }

    // Group items by category
    const categoriesMap = {};
    for (const item of menuItems) {
      if (!categoriesMap[item.category]) {
        categoriesMap[item.category] = [];
      }
      categoriesMap[item.category].push(item);
    }

    const categories = Object.entries(categoriesMap).map(([category, items]) => ({
      category,
      items,
    }));

    const response = { categories };

    return res.status(200).json(response);
  } catch (error) {
    next(error);
  }
};

export const toggleMenuItemAvailability = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid menu item ID', 400);
    }

    const menuItem = await menuModel.findOne({ _id: id, cafe: req.cafe._id });

    if (!menuItem) {
      throw new AppError('Menu item not found', 404);
    }

    menuItem.isAvailable = !menuItem.isAvailable;
    await menuItem.save();

    res.status(200).json({
      message: 'Availability updated successfully',
      menuItemId: menuItem._id,
      isAvailable: menuItem.isAvailable,
    });
  } catch (error) {
    next(error);
  }
};

export const uploadMenuItemImages = async (req, res, next) => {
  try {
    const { menuItemId } = req.params;

    if (!menuItemId || !mongoose.Types.ObjectId.isValid(menuItemId)) {
      throw new AppError('Invalid menu item ID', 400);
    }

    if (!req.files || req.files.length === 0) {
      throw new AppError('No image files provided', 400);
    }

    if (req.files.length > 5) {
      throw new AppError('Maximum 5 images allowed per menu item', 400);
    }

    const menuItem = await menuModel.findOne({ _id: menuItemId, cafe: req.cafe._id });

    if (!menuItem) {
      throw new AppError('Menu item not found', 404);
    }

    // Delete old images if they exist
    if (menuItem.images && Array.isArray(menuItem.images)) {
      try {
        await Promise.all(
          menuItem.images.map((img) => {
            if (img.fileId) {
              return deleteFile(img.fileId);
            }
          })
        );
      } catch (error) {
        console.warn('Failed to delete old images:', error.message);
      }
    }

    // Upload new images
    const fileNames = req.files.map((file, index) => `menu-${menuItemId}-${index}-${Date.now()}`);
    const uploadedImages = await uploadMultipleFiles(req.files, fileNames, 'scandine/menu');

    // Update menu item with new images
    menuItem.images = uploadedImages.map((img) => ({
      url: img.url,
      fileId: img.fileId,
      fileName: img.fileName,
    }));

    await menuItem.save();

    res.status(200).json({
      message: `${uploadedImages.length} image(s) uploaded successfully`,
      images: menuItem.images,
      menuItem,
    });
  } catch (error) {
    next(error);
  }
};
