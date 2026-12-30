import {
  DeliveryZoneOptionDto,
  FeeCalculationInput,
  FeeCalculationResultDto,
  FeeSettingsConfig,
  calculateDeliveryFeeQuote,
} from '@unideliver/shared';
import { getSettings } from '../settings/settings.service';
import { AppError } from '../../utils/errors';

function toFeeSettingsConfig(
  settings: NonNullable<Awaited<ReturnType<typeof getSettings>>>,
): FeeSettingsConfig {
  return {
    deliveryZones: settings.deliveryZones.map(zone => ({
      id: String(zone._id ?? ''),
      name: zone.name,
      fee: zone.fee,
      isActive: zone.isActive,
    })),
    isAcceptingOrders: settings.isAcceptingOrders,
    ...(settings.minOrderAmount !== undefined ? { minOrderAmount: settings.minOrderAmount } : {}),
    riderEarningPercentOfFee: settings.riderEarningPercentOfFee,
  };
}

export class FeesService {
  /** Returns active delivery zones and service ordering flags for checkout/address UI. */
  static async listActiveZones(): Promise<{
    zones: DeliveryZoneOptionDto[];
    isAcceptingOrders: boolean;
    minOrderAmount: number | null;
    currency: 'LKR';
  }> {
    const settings = await getSettings();
    if (!settings) {
      return {
        zones: [],
        isAcceptingOrders: false,
        minOrderAmount: null,
        currency: 'LKR',
      };
    }

    return {
      zones: settings.deliveryZones
        .filter(zone => zone.isActive && zone._id)
        .map(zone => ({
          id: String(zone._id),
          name: zone.name,
          fee: zone.fee,
        })),
      isAcceptingOrders: settings.isAcceptingOrders,
      minOrderAmount: settings.minOrderAmount ?? null,
      currency: 'LKR',
    };
  }

  /** Calculates an authoritative server-side fee quote from Dilrukshi's global settings. */
  static async calculateQuote(input: FeeCalculationInput): Promise<FeeCalculationResultDto> {
    const settings = await getSettings();
    const config = settings ? toFeeSettingsConfig(settings) : null;
    const outcome = calculateDeliveryFeeQuote(input, config);

    if (!outcome.ok) {
      throw new AppError(outcome.code, outcome.httpStatus, outcome.message, outcome.details ?? null);
    }

    return outcome.data;
  }
}
