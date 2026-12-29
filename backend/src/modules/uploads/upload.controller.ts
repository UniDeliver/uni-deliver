
import { Request, Response, NextFunction } from 'express';
import { CloudinaryService } from './cloudinary.service';

export class UploadController {
  static async uploadImage(
    req: Request,
    res: Response,
    next: NextFunction,
  ) {
    try {
      if (!req.file) {
        return res.status(400).json({
          success: false,
          message: 'Please select an image to upload.',
        });
      }

      const folder =
        typeof req.body.folder === 'string' &&
        ['restaurants', 'menu-items'].includes(req.body.folder)
          ? req.body.folder
          : 'general';

      const result = await CloudinaryService.uploadImage(
        req.file,
        folder,
      );

      return res.status(200).json({
        success: true,
        message: 'Image uploaded successfully.',
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }
}
