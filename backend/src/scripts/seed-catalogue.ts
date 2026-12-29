import 'dotenv/config';
import mongoose from 'mongoose';

import { RestaurantModel } from '../models/restaurant.model';
import { MenuItemModel } from '../models/menu-item.model';
import { SettingsModel } from '../models/settings.model';

const seedCatalogue = async () => {
  try {
    const mongoUri = process.env.MONGODB_URI;

    if (!mongoUri) {
      throw new Error('MONGODB_URI is not configured');
    }

    if (process.env.NODE_ENV === 'production') {
      throw new Error('Seeding production is not allowed');
    }

    await mongoose.connect(mongoUri);

    // Permit only explicitly named development databases.
    if (!['unideliver_dev', 'unideliver_test'].includes(
      mongoose.connection.name
    )) {
      throw new Error('Use a development or test database');
    }

    console.log('MongoDB connected');

    await RestaurantModel.init();
    await MenuItemModel.init();

    const restaurantId = new mongoose.Types.ObjectId(
      '650000000000000000000001'
    );

    // Sample Restaurant
    await RestaurantModel.updateOne(
      { _id: restaurantId },
      {
        $setOnInsert: {
          name: 'Campus Food Corner',
          phone: '0700000000',
          address: 'Pambahinna',
          area: 'Belihuloya',
          categories: ['Rice', 'Fast Food', 'Beverages'],
          isActive: true,
          isOpen: true,
          sortOrder: 1,
        },
      },
      {
        upsert: true,
        runValidators: true,
      }
    );

    // Sample Menu Items
    const menuItems = [
      {
        _id: new mongoose.Types.ObjectId(
          '650000000000000000000002'
        ),
        restaurantId,
        name: 'Chicken Fried Rice',
        description: 'Rice with chicken and vegetables',
        category: 'Rice',
        price: 45000,
        isAvailable: true,
      },
      {
        _id: new mongoose.Types.ObjectId(
          '650000000000000000000003'
        ),
        restaurantId,
        name: 'Chicken Kottu',
        description: 'Kottu with chicken',
        category: 'Fast Food',
        price: 50000,
        isAvailable: true,
      },
      {
        _id: new mongoose.Types.ObjectId(
          '650000000000000000000004'
        ),
        restaurantId,
        name: 'Fresh Juice',
        description: 'Fresh fruit juice',
        category: 'Beverages',
        price: 20000,
        isAvailable: true,
      },
    ];

    for (const item of menuItems) {
      await MenuItemModel.updateOne(
        { _id: item._id },
        { $setOnInsert: item },
        {
          upsert: true,
          runValidators: true,
        }
      );
    }

    // Sample Global Settings
    await SettingsModel.updateOne(
      { _id: 'global' },
      {
        $setOnInsert: {
          deliveryZones: [
            {
              _id: new mongoose.Types.ObjectId(
                '650000000000000000000005'
              ),
              name: 'Pambahinna',
              fee: 10000,
              isActive: true,
            },
            {
              _id: new mongoose.Types.ObjectId(
                '650000000000000000000006'
              ),
              name: 'Balangoda',
              fee: 25000,
              isActive: true,
            },
          ],

          cancellationWindowMinutes: 5,

          serviceHours: {
            open: '08:00',
            close: '21:00',
            timezone: 'Asia/Colombo',
          },

          isAcceptingOrders: false,
          minOrderAmount: 30000,
          riderEarningPercentOfFee: 100,
        },
      },
      {
        upsert: true,
        runValidators: true,
      }
    );

    console.log('Catalogue seed completed successfully');

  } catch (error) {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
};

void seedCatalogue();