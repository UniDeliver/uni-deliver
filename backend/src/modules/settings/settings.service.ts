import { SettingsModel } from '../../models/settings.model';

// Retrieve global service settings
export const getSettings = async () => {
  return SettingsModel.findById('global').lean();
};

// Retrieve active delivery zones
export const getActiveDeliveryZones = async () => {
  const settings = await getSettings();

  if (!settings) {
    return null;
  }

  return settings.deliveryZones.filter(
    (zone) => zone.isActive
  );
};

// Retrieve delivery fee for a selected zone
export const getDeliveryFee = async (zoneId: string) => {
  const zones = await getActiveDeliveryZones();

  if (!zones) {
    return null;
  }

  const zone = zones.find(
    (item) => String(item._id) === zoneId
  );

  return zone ? zone.fee : null;
};