import type { UpdateSettingsInput } from '@unideliver/shared';
import { adminApiClient } from '../../lib/api';

type SettingsInput = UpdateSettingsInput;
type DeliveryZoneSetting = NonNullable<SettingsInput['deliveryZones']>[number];
type ServiceHoursSetting = NonNullable<SettingsInput['serviceHours']>;

export interface AdminSettingsDto {
  deliveryZones: DeliveryZoneSetting[];
  cancellationWindowMinutes: number;
  serviceHours: ServiceHoursSetting;
  isAcceptingOrders: boolean;
  minOrderAmount?: number;
  riderEarningPercentOfFee: number;
}

export const settingsApi = {
  get(token: string | null) {
    return adminApiClient<AdminSettingsDto>('/admin/settings', token);
  },
};
