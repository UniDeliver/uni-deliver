
import { Router } from 'express';
import { Role } from '@unideliver/shared';

import { authenticate } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { uploadImage } from '../../middleware/upload.middleware';

import { UploadController } from './upload.controller';

const router = Router();

// Admin-only access
router.use(
  authenticate,
  authorize(Role.ADMIN)
);

// Image upload route
router.post(
  '/image',
  uploadImage,
  UploadController.uploadImage
);

export default router;
