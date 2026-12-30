import { z } from 'zod';

/**
 * KIR-1 Fee calculation contract (docs/payments/KIR-1-fee-calculation-contract.md).
 *
 * All monetary amounts are non-negative safe integers in LKR cents (minor units).
 * Delivery fees are zone-based using Dilrukshi's managed `settings.deliveryZones`.
 */

const objectIdRegex = /^[a-fA-F0-9]{24}$/;
const objectIdSchema = z.string().regex(objectIdRegex, 'Must be a valid 24-character hex ObjectId');

export const FEE_ERROR_CODES = {
  UNSUPPORTED_DELIVERY_ZONE: 'UNSUPPORTED_DELIVERY_ZONE',
  BELOW_MIN_ORDER_AMOUNT: 'BELOW_MIN_ORDER_AMOUNT',
  SERVICE_CLOSED: 'SERVICE_CLOSED',
  INVALID_FEE_CONFIGURATION: 'INVALID_FEE_CONFIGURATION',
} as const;

export type FeeErrorCode = (typeof FEE_ERROR_CODES)[keyof typeof FEE_ERROR_CODES];

/** Request payload for POST /api/v1/fees/calculate and internal fee calculation. */
export const feeCalculationInputSchema = z
  .object({
    zoneId: objectIdSchema,
    itemsSubtotal: z.number().int().nonnegative().safe(),
    restaurantId: objectIdSchema.optional(),
  })
  .strict();

export type FeeCalculationInput = z.infer<typeof feeCalculationInputSchema>;

/** Active delivery zone option returned by GET /api/v1/fees/zones. */
export const deliveryZoneOptionSchema = z.object({
  id: objectIdSchema,
  name: z.string().trim().min(1).max(100),
  fee: z.number().int().nonnegative().safe(),
});

export type DeliveryZoneOptionDto = z.infer<typeof deliveryZoneOptionSchema>;

/** Server-computed fee quote returned by POST /api/v1/fees/calculate. */
export const feeCalculationResultSchema = z.object({
  zoneId: objectIdSchema,
  zoneName: z.string().trim().min(1).max(100),
  deliveryFee: z.number().int().nonnegative().safe(),
  itemsSubtotal: z.number().int().nonnegative().safe(),
  total: z.number().int().nonnegative().safe(),
  riderEarning: z.number().int().nonnegative().safe(),
  riderEarningPercentOfFee: z.number().min(0).max(100),
  currency: z.literal('LKR'),
});

export type FeeCalculationResultDto = z.infer<typeof feeCalculationResultSchema>;

/** Minimal settings view required by the pure fee calculator (owned by Dilrukshi's settings model). */
export interface FeeSettingsConfig {
  deliveryZones: ReadonlyArray<{
    id: string;
    name: string;
    fee: number;
    isActive: boolean;
  }>;
  isAcceptingOrders: boolean;
  minOrderAmount?: number;
  riderEarningPercentOfFee: number;
}

export type FeeCalculationOutcome =
  | { ok: true; data: FeeCalculationResultDto }
  | {
      ok: false;
      code: FeeErrorCode;
      httpStatus: 409 | 422 | 500;
      message: string;
      details?: Record<string, unknown>;
    };

/**
 * Computes rider earning in integer LKR cents from the delivery fee only.
 * Collected food cash (`itemsSubtotal`) is never included in rider earnings.
 */
export function calculateRiderEarning(
  deliveryFee: number,
  riderEarningPercentOfFee: number,
): number {
  if (!Number.isSafeInteger(deliveryFee) || deliveryFee < 0) {
    throw new RangeError('deliveryFee must be a non-negative safe integer in cents');
  }
  if (
    typeof riderEarningPercentOfFee !== 'number'
    || !Number.isFinite(riderEarningPercentOfFee)
    || riderEarningPercentOfFee < 0
    || riderEarningPercentOfFee > 100
  ) {
    throw new RangeError('riderEarningPercentOfFee must be a finite number between 0 and 100');
  }
  return Math.round((deliveryFee * riderEarningPercentOfFee) / 100);
}

/**
 * Pure contract evaluation for zone-based delivery fee calculation.
 * Rejects closed service, unsupported/inactive zones, sub-minimum orders, and invalid config.
 */
export function calculateDeliveryFeeQuote(
  input: FeeCalculationInput,
  settings: FeeSettingsConfig | null | undefined,
): FeeCalculationOutcome {
  if (!settings || !settings.isAcceptingOrders) {
    return {
      ok: false,
      code: FEE_ERROR_CODES.SERVICE_CLOSED,
      httpStatus: 409,
      message: 'Delivery service is currently not accepting orders.',
    };
  }

  if (
    typeof settings.riderEarningPercentOfFee !== 'number'
    || !Number.isFinite(settings.riderEarningPercentOfFee)
    || settings.riderEarningPercentOfFee < 0
    || settings.riderEarningPercentOfFee > 100
  ) {
    return {
      ok: false,
      code: FEE_ERROR_CODES.INVALID_FEE_CONFIGURATION,
      httpStatus: 500,
      message: 'Rider earning percentage configuration is invalid.',
    };
  }

  if (
    settings.minOrderAmount !== undefined
    && (!Number.isSafeInteger(settings.minOrderAmount) || settings.minOrderAmount < 0)
  ) {
    return {
      ok: false,
      code: FEE_ERROR_CODES.INVALID_FEE_CONFIGURATION,
      httpStatus: 500,
      message: 'Minimum order amount configuration is invalid.',
    };
  }

  const zone = settings.deliveryZones.find(z => z.id === input.zoneId && z.isActive);
  if (!zone) {
    return {
      ok: false,
      code: FEE_ERROR_CODES.UNSUPPORTED_DELIVERY_ZONE,
      httpStatus: 422,
      message: 'The selected delivery zone is not supported or is currently inactive.',
    };
  }

  if (!Number.isSafeInteger(zone.fee) || zone.fee < 0) {
    return {
      ok: false,
      code: FEE_ERROR_CODES.INVALID_FEE_CONFIGURATION,
      httpStatus: 500,
      message: 'Delivery zone fee configuration is invalid.',
    };
  }

  if (settings.minOrderAmount !== undefined && input.itemsSubtotal < settings.minOrderAmount) {
    return {
      ok: false,
      code: FEE_ERROR_CODES.BELOW_MIN_ORDER_AMOUNT,
      httpStatus: 422,
      message: 'Order subtotal is below the minimum order amount.',
      details: {
        itemsSubtotal: input.itemsSubtotal,
        minOrderAmount: settings.minOrderAmount,
      },
    };
  }

  const total = input.itemsSubtotal + zone.fee;
  if (!Number.isSafeInteger(total)) {
    return {
      ok: false,
      code: FEE_ERROR_CODES.INVALID_FEE_CONFIGURATION,
      httpStatus: 500,
      message: 'Computed order total exceeds safe integer bounds.',
    };
  }

  const riderEarning = calculateRiderEarning(zone.fee, settings.riderEarningPercentOfFee);

  return {
    ok: true,
    data: {
      zoneId: zone.id,
      zoneName: zone.name.trim(),
      deliveryFee: zone.fee,
      itemsSubtotal: input.itemsSubtotal,
      total,
      riderEarning,
      riderEarningPercentOfFee: settings.riderEarningPercentOfFee,
      currency: 'LKR',
    },
  };
}
