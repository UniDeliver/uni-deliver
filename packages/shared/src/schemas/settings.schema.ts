import { z } from 'zod';

export const deliveryZoneSchema = z.object({
  _id: z.string().regex(/^[a-fA-F0-9]{24}$/).optional(),
  name: z.string().trim().min(1).max(100),
  fee: z.number().int().nonnegative(),
  isActive: z.boolean().default(true),
});

export const serviceHoursSchema = z.object({
  open: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  close: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  timezone: z.literal('Asia/Colombo'),
});

export const updateSettingsSchema = z.object({
  deliveryZones: z.array(deliveryZoneSchema),
  cancellationWindowMinutes: z.number().int().nonnegative(),
  serviceHours: serviceHoursSchema,
  isAcceptingOrders: z.boolean(),
  minOrderAmount: z.number().int().nonnegative().optional(),
  riderEarningPercentOfFee: z.number().min(0).max(100),
}).partial();

export type UpdateSettingsInput = z.infer<
  typeof updateSettingsSchema
>;