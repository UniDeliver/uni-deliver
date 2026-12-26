import { Router } from 'express';
import { Role } from '@unideliver/shared';

import { authenticate } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';

import * as restaurantController from './restaurant.controller';

const router = Router();

router.use(
  authenticate,
  authorize(Role.CUSTOMER, Role.RIDER, Role.ADMIN)
);

router.get(
  '/',
  restaurantController.getRestaurants
);

router.get(
  '/:id/menu',
  restaurantController.getRestaurantMenu
);

router.get(
  '/:id',
  restaurantController.getRestaurantById
);

export default router;