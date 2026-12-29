import { Router } from 'express';
import { Role } from '@unideliver/shared';

import { authenticate } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';

import * as settingsController from './settings.controller';

const router = Router();

router.get(
  '/',
  authenticate,
  authorize(Role.ADMIN),
  settingsController.getSettings
);

export default router;