import { NextFunction, Request, Response } from 'express';
import { AdminAssignOrderInput, UpdateOrderStatusInput } from '@unideliver/shared';
import { IUser } from '../../models/user.model';
import { AppError } from '../../utils/errors';
import { AssignmentService } from './assignment.service';
import { OrdersService } from './orders.service';

function currentUser(req: Request): IUser {
  if (!req.user) throw AppError.unauthenticated();
  return req.user;
}

export class OrdersController {
  static async acceptRiderOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await AssignmentService.accept(currentUser(req), String(req.params.id), req.ip);
      res.status(200).json({ data: null });
    } catch (error) {
      next(error);
    }
  }

  static async updateRiderStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await OrdersService.updateRiderStatus(
        currentUser(req),
        String(req.params.id),
        req.body as UpdateOrderStatusInput,
      );
      res.status(200).json({ data: null });
    } catch (error) {
      next(error);
    }
  }

  static async assignAdminOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await AssignmentService.assignOrReassign(
        currentUser(req),
        String(req.params.id),
        req.body as AdminAssignOrderInput,
        req.ip,
      );
      res.status(200).json({ data: null });
    } catch (error) {
      next(error);
    }
  }
}
