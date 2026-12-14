import mongoose from 'mongoose';
import {
  AdminFeedbackQuery,
  AdminFeedbackResponseInput,
  AdminUpdateFeedbackInput,
  CreateFeedbackInput,
  FEEDBACK_DAILY_LIMIT,
  FeedbackDto,
  FeedbackStatus,
  PageMeta,
  canTransitionFeedback,
  localRangeUtc,
  toLocalDate,
} from '@unideliver/shared';
import { FeedbackModel, IFeedback, IFeedbackStatusEntry } from '../../models/feedback.model';
import { IUser, UserModel } from '../../models/user.model';
import { AppError } from '../../utils/errors';
import { AuditService } from '../audit/audit.service';
import {
  FeedbackRecord,
  PRIORITY_RANK,
  defaultPriority,
  followUpDecision,
  formatTicketNo,
  toAdminFeedbackDto,
  toCustomerFeedbackDto,
} from './feedback.rules';
import { findCustomerOrder } from './order-lookup';

const notFound = () => new AppError('FEEDBACK_NOT_FOUND', 404, 'Feedback not found.');
const stale = () =>
  new AppError('FEEDBACK_STALE', 409, 'This ticket was changed by someone else. Refresh to see the latest state.');

function isObjectId(id: string): boolean {
  return mongoose.isValidObjectId(id) && /^[a-f0-9]{24}$/i.test(id);
}

function asRecord(doc: IFeedback): FeedbackRecord {
  return doc.toObject() as unknown as FeedbackRecord;
}

function statusEntry(user: IUser, status: FeedbackStatus, note?: string): IFeedbackStatusEntry {
  return {
    status,
    at: new Date(),
    byUserId: user._id as mongoose.Types.ObjectId,
    byRole: user.role === 'admin' ? 'admin' : 'customer',
    ...(note ? { note } : {}),
  };
}

async function nextTicketNo(now: Date): Promise<string> {
  const prefix = formatTicketNo(now, 0).slice(0, -4);
  const last = await FeedbackModel.findOne({ ticketNo: { $regex: `^${prefix}` } })
    .sort({ ticketNo: -1 })
    .select('ticketNo')
    .lean();
  const seq = last ? Number(last.ticketNo.slice(-4)) + 1 : 1;
  return formatTicketNo(now, seq);
}

export class FeedbackService {
  /** F1 POST /feedback */
  static async create(customer: IUser, input: CreateFeedbackInput): Promise<FeedbackDto> {
    const now = new Date();
    const today = toLocalDate(now);
    const { start, end } = localRangeUtc(today, today);
    const todayCount = await FeedbackModel.countDocuments({
      customerId: customer._id,
      createdAt: { $gte: start, $lt: end },
    });
    if (todayCount >= FEEDBACK_DAILY_LIMIT) {
      throw AppError.tooManyRequests(`You can send up to ${FEEDBACK_DAILY_LIMIT} requests a day.`);
    }

    let orderNo: string | undefined;
    if (input.orderId) {
      const order = await findCustomerOrder(input.orderId, String(customer._id));
      if (!order) throw new AppError('ORDER_NOT_FOUND', 404, 'Order not found.');
      orderNo = order.orderNo;

      if (input.kind === 'complaint') {
        const existing = await FeedbackModel.findOne({
          orderId: input.orderId,
          topic: input.topic,
          kind: 'complaint',
          status: { $nin: ['closed', 'dismissed'] },
        })
          .select('ticketNo')
          .lean();
        if (existing) {
          throw new AppError(
            'FEEDBACK_ALREADY_OPEN',
            409,
            'You already have an open complaint about this for this order.',
            { ticketNo: existing.ticketNo },
          );
        }
      }
    }

    const priority = defaultPriority(input.kind, input.topic);

    // The ticket number is unique; retry if two submissions race for the same sequence.
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const doc = await FeedbackModel.create({
          ticketNo: await nextTicketNo(now),
          customerId: customer._id,
          orderId: input.orderId,
          orderNo,
          kind: input.kind,
          topic: input.topic,
          rating: input.kind === 'feedback' ? input.rating : undefined,
          message: input.message,
          status: 'open',
          priority,
          priorityRank: PRIORITY_RANK[priority],
          thread: [],
          statusHistory: [statusEntry(customer, 'open')],
        });
        return toCustomerFeedbackDto(asRecord(doc));
      } catch (err: any) {
        if (err?.code === 11000 && err?.keyPattern?.ticketNo) continue;
        throw err;
      }
    }
    throw AppError.internal('Could not allocate a ticket number. Please try again.');
  }

  /** F2 GET /feedback/mine */
  static async listMine(customer: IUser, page: number, limit: number): Promise<{ items: FeedbackDto[]; meta: PageMeta }> {
    const filter = { customerId: customer._id };
    const [docs, total] = await Promise.all([
      FeedbackModel.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
      FeedbackModel.countDocuments(filter),
    ]);
    return { items: docs.map(d => toCustomerFeedbackDto(asRecord(d))), meta: { page, limit, total } };
  }

  /** F3 GET /feedback/:id. Another customer's ticket is a 404, never a 403. */
  static async getById(user: IUser, id: string): Promise<FeedbackDto> {
    if (!isObjectId(id)) throw notFound();
    const doc = await FeedbackModel.findById(id);
    if (!doc) throw notFound();

    if (user.role === 'admin') {
      const customer = await UserModel.findById(doc.customerId).select('name').lean();
      return toAdminFeedbackDto(asRecord(doc), customer?.name);
    }
    if (String(doc.customerId) !== String(user._id)) throw notFound();
    return toCustomerFeedbackDto(asRecord(doc));
  }

  /** F4 POST /feedback/:id/messages */
  static async addFollowUp(customer: IUser, id: string, message: string): Promise<FeedbackDto> {
    if (!isObjectId(id)) throw notFound();
    const doc = await FeedbackModel.findOne({ _id: id, customerId: customer._id });
    if (!doc) throw notFound();

    const decision = followUpDecision(doc.status, doc.resolvedAt, new Date());
    if (decision === 'closed') {
      throw new AppError('FEEDBACK_CLOSED', 409, 'This request is closed. Please open a new one.');
    }

    const entry = {
      byRole: 'customer' as const,
      byUserId: customer._id,
      message,
      visibleToCustomer: true,
      at: new Date(),
    };
    const update: mongoose.UpdateQuery<IFeedback> = { $push: { thread: entry } };
    if (decision === 'reopen') {
      update.$set = { status: 'in_review' };
      update.$unset = { resolvedAt: 1 };
      (update.$push as Record<string, unknown>).statusHistory = statusEntry(customer, 'in_review', 'Customer follow-up');
    }

    const updated = await FeedbackModel.findOneAndUpdate({ _id: doc._id, status: doc.status }, update, { returnDocument: 'after' });
    if (!updated) throw stale();

    if (decision === 'reopen') {
      await AuditService.record({
        actor: customer,
        action: 'feedback.status.update',
        entity: 'feedback',
        entityId: String(doc._id),
        before: { status: doc.status },
        after: { status: 'in_review' },
      });
    }
    return toCustomerFeedbackDto(asRecord(updated));
  }

  /** F5 GET /admin/feedback: highest priority first, then oldest. */
  static async adminList(query: AdminFeedbackQuery): Promise<{ items: FeedbackDto[]; meta: PageMeta }> {
    const filter: mongoose.QueryFilter<IFeedback> = {};
    if (query.status) filter.status = { $in: query.status };
    if (query.kind) filter.kind = query.kind;
    if (query.topic) filter.topic = query.topic;
    if (query.priority) filter.priority = query.priority;
    if (query.orderNo) filter.orderNo = query.orderNo;
    if (query.from || query.to) {
      const { start, end } = localRangeUtc(query.from ?? query.to!, query.to ?? query.from!);
      filter.createdAt = { $gte: start, $lt: end };
    }

    const { page, limit } = query;
    const [docs, total] = await Promise.all([
      FeedbackModel.find(filter)
        .sort({ priorityRank: -1, createdAt: 1 })
        .skip((page - 1) * limit)
        .limit(limit),
      FeedbackModel.countDocuments(filter),
    ]);

    const customers = await UserModel.find({ _id: { $in: docs.map(d => d.customerId) } })
      .select('name')
      .lean();
    const names = new Map(customers.map(c => [String(c._id), c.name]));
    return {
      items: docs.map(d => toAdminFeedbackDto(asRecord(d), names.get(String(d.customerId)))),
      meta: { page, limit, total },
    };
  }

  /** F6 PATCH /admin/feedback/:id */
  static async adminUpdate(admin: IUser, id: string, input: AdminUpdateFeedbackInput): Promise<FeedbackDto> {
    if (!isObjectId(id)) throw notFound();
    const doc = await FeedbackModel.findById(id);
    if (!doc) throw notFound();

    if (input.expectedStatus && input.expectedStatus !== doc.status) throw stale();

    const set: Record<string, unknown> = {};
    const push: Record<string, unknown> = {};
    const unset: Record<string, 1> = {};
    const before: Record<string, unknown> = {};
    const after: Record<string, unknown> = {};

    if (input.status && input.status !== doc.status) {
      if (!canTransitionFeedback(doc.status, input.status)) {
        throw new AppError(
          'INVALID_FEEDBACK_TRANSITION',
          409,
          `A ticket cannot move from ${doc.status} to ${input.status}.`,
        );
      }
      set.status = input.status;
      before.status = doc.status;
      after.status = input.status;
      push.statusHistory = statusEntry(admin, input.status, input.resolutionSummary ?? input.reason);
      if (input.status === 'resolved') {
        set.resolvedAt = new Date();
        set.resolutionSummary = input.resolutionSummary;
      } else if (input.status === 'in_review') {
        unset.resolvedAt = 1;
      }
    }

    if (input.priority && input.priority !== doc.priority) {
      set.priority = input.priority;
      set.priorityRank = PRIORITY_RANK[input.priority];
      before.priority = doc.priority;
      after.priority = input.priority;
    }

    if (Object.keys(after).length === 0) return toAdminFeedbackDto(asRecord(doc));

    const update: mongoose.UpdateQuery<IFeedback> = { $set: set };
    if (Object.keys(push).length) update.$push = push;
    if (Object.keys(unset).length) update.$unset = unset;

    // Filtering on the status we read makes concurrent admin changes fail instead of overwrite.
    const updated = await FeedbackModel.findOneAndUpdate({ _id: doc._id, status: doc.status }, update, { returnDocument: 'after' });
    if (!updated) throw stale();

    await AuditService.record({
      actor: admin,
      action: after.status ? 'feedback.status.update' : 'feedback.priority.update',
      entity: 'feedback',
      entityId: String(doc._id),
      before,
      after,
    });

    const customer = await UserModel.findById(updated.customerId).select('name').lean();
    return toAdminFeedbackDto(asRecord(updated), customer?.name);
  }

  /** F7 POST /admin/feedback/:id/responses */
  static async adminRespond(admin: IUser, id: string, input: AdminFeedbackResponseInput): Promise<FeedbackDto> {
    if (!isObjectId(id)) throw notFound();
    const doc = await FeedbackModel.findById(id);
    if (!doc) throw notFound();

    if (input.visibleToCustomer && (doc.status === 'closed' || doc.status === 'dismissed')) {
      throw new AppError('FEEDBACK_CLOSED', 409, 'This ticket is closed. Add an internal note instead.');
    }

    const update: mongoose.UpdateQuery<IFeedback> = {
      $push: {
        thread: {
          byRole: 'admin',
          byUserId: admin._id,
          message: input.message,
          visibleToCustomer: input.visibleToCustomer,
          at: new Date(),
        },
      },
    };
    const movesToReview = input.visibleToCustomer && doc.status === 'open';
    if (movesToReview) {
      update.$set = { status: 'in_review' };
      (update.$push as Record<string, unknown>).statusHistory = statusEntry(admin, 'in_review', 'Replied to customer');
    }

    const updated = await FeedbackModel.findOneAndUpdate({ _id: doc._id, status: doc.status }, update, { returnDocument: 'after' });
    if (!updated) throw stale();

    if (movesToReview) {
      await AuditService.record({
        actor: admin,
        action: 'feedback.status.update',
        entity: 'feedback',
        entityId: String(doc._id),
        before: { status: 'open' },
        after: { status: 'in_review' },
      });
    }
    // TODO(KIR-1): send the `feedback.reply` push to the customer once the notification service exists.

    const customer = await UserModel.findById(updated.customerId).select('name').lean();
    return toAdminFeedbackDto(asRecord(updated), customer?.name);
  }
}
