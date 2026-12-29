import {
  Request,
  Response,
  NextFunction,
} from 'express';

import * as settingsService from './settings.service';

// GET /admin/settings
export const getSettings = async (
  _req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const settings = await settingsService.getSettings();

    if (!settings) {
      return res.status(404).json({
        error: {
          code: 'NOT_FOUND',
          message: 'Service settings not found',
        },
      });
    }

    return res.status(200).json({
      data: settings,
    });
  } catch (error) {
    next(error);
  }
};