import { DROP_OFF_POINTS } from '@unideliver/shared';
import { IUser } from '../../models/user.model';

export interface CatalogueItem {
  menuItemId: string;
  restaurantId: string;
  restaurantName: string;
  name: string;
  unitPrice: number;
  available: boolean;
}

export interface CatalogueAdapter {
  getItems(menuItemIds: readonly string[]): Promise<CatalogueItem[]>;
}

export interface ResolvedDeliveryAddress {
  label: string;
  zoneId: string;
  zoneName: string;
  addressLine1: string;
  landmark?: string;
  instructions?: string;
}

export interface AddressAdapter {
  resolve(
    customer: Pick<IUser, 'addresses' | 'dropOffPoint'>,
    deliveryAddressId?: string,
  ): Promise<ResolvedDeliveryAddress | null>;
}

export interface DeliveryFeeAdapter {
  calculate(input: { restaurantId: string; zoneId: string }): Promise<number>;
}

export interface OrderAdapters {
  catalogue: CatalogueAdapter;
  addresses: AddressAdapter;
  deliveryFees: DeliveryFeeAdapter;
}

export const FIXTURE_CATALOGUE_ITEMS: readonly CatalogueItem[] = [
  {
    menuItemId: '65f1a2b3c4d5e6f7a8b9c0d2',
    restaurantId: '65f1a2b3c4d5e6f7a8b9c0d1',
    restaurantName: 'Main Cafeteria',
    name: 'Chicken Rice Bowl',
    unitPrice: 85000,
    available: true,
  },
  {
    menuItemId: '65f1a2b3c4d5e6f7a8b9c0d3',
    restaurantId: '65f1a2b3c4d5e6f7a8b9c0d1',
    restaurantName: 'Main Cafeteria',
    name: 'Fresh Lime Juice',
    unitPrice: 25000,
    available: true,
  },
];

/** Replace with Dilrukshi's live menu adapter without changing order pricing logic. */
export const fixtureCatalogueAdapter: CatalogueAdapter = {
  async getItems(menuItemIds) {
    const requestedIds = new Set(menuItemIds);
    return FIXTURE_CATALOGUE_ITEMS.filter(item => requestedIds.has(item.menuItemId));
  },
};

/** Resolves saved customer addresses first, then the registration drop-off point. */
export const customerAddressAdapter: AddressAdapter = {
  async resolve(customer, deliveryAddressId) {
    if (deliveryAddressId) {
      const saved = customer.addresses.find(address => String(address._id) === deliveryAddressId);
      if (!saved) return null;
      return {
        label: saved.label,
        zoneId: saved.zoneId ? String(saved.zoneId) : 'campus',
        zoneName: 'Campus',
        addressLine1: [saved.addressLine1, saved.addressLine2].filter(Boolean).join(', '),
        ...(saved.landmark ? { landmark: saved.landmark } : {}),
        ...(saved.instructions ? { instructions: saved.instructions } : {}),
      };
    }

    const savedDefault = customer.addresses.find(address => address.isDefault) ?? customer.addresses[0];
    if (savedDefault) {
      return {
        label: savedDefault.label,
        zoneId: savedDefault.zoneId ? String(savedDefault.zoneId) : 'campus',
        zoneName: 'Campus',
        addressLine1: [savedDefault.addressLine1, savedDefault.addressLine2].filter(Boolean).join(', '),
        ...(savedDefault.landmark ? { landmark: savedDefault.landmark } : {}),
        ...(savedDefault.instructions ? { instructions: savedDefault.instructions } : {}),
      };
    }

    const dropOff = DROP_OFF_POINTS.find(point => point.id === customer.dropOffPoint);
    if (!dropOff) return null;
    return {
      label: dropOff.label,
      zoneId: dropOff.id,
      zoneName: 'Campus',
      addressLine1: dropOff.label,
    };
  },
};

/** Replace with Kirisshoban's live delivery-fee calculation; this fixture returns LKR 100.00. */
export const fixtureDeliveryFeeAdapter: DeliveryFeeAdapter = {
  async calculate() {
    return 10000;
  },
};

export const orderAdapters: OrderAdapters = {
  catalogue: fixtureCatalogueAdapter,
  addresses: customerAddressAdapter,
  deliveryFees: fixtureDeliveryFeeAdapter,
};
