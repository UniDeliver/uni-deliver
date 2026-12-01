import assert from 'assert';
import { toRiderOrderSummary } from '../utils/rider-order-summary';

function runTests() {
  console.log('🧪 Starting Rider Order Summary Unit Tests...\n');

  console.log('Test 1: Include available summary fields only');
  const orderWithPrivateData = {
    id: 'order-123',
    orderNo: 'UD-20261201-0001',
    restaurantName: 'Campus Bakehouse',
    items: [
      { name: 'Chicken bun', quantity: 2, unitPrice: 500, subtotal: 1000 },
      { name: 'Iced coffee', quantity: 1, unitPrice: 300, subtotal: 300 },
    ],
    deliveryZone: 'Hostel Zone',
    deliveryFee: 100,
    customerName: 'Customer Name',
    customerPhone: '+94771234567',
    customerContact: { name: 'Customer Name', phone: '+94771234567' },
    fullDeliveryAddress: 'Hostel C, Room 12',
    deliveryAddress: {
      addressLine1: 'Hostel C',
      landmark: 'Main gate',
      room: '12',
      instructions: 'Call on arrival',
    },
  };

  const summary = toRiderOrderSummary(orderWithPrivateData);
  assert.deepStrictEqual(summary, {
    id: 'order-123',
    orderNo: 'UD-20261201-0001',
    restaurantName: 'Campus Bakehouse',
    items: [
      { name: 'Chicken bun', quantity: 2 },
      { name: 'Iced coffee', quantity: 1 },
    ],
    deliveryZone: 'Hostel Zone',
    deliveryFee: 100,
  });
  console.log('  ✅ Summary contains only allowlisted order information');

  console.log('\nTest 2: Omit unavailable optional fields');
  assert.deepStrictEqual(toRiderOrderSummary({ id: 'order-456' }), {
    id: 'order-456',
  });
  console.log('  ✅ Optional fields are omitted when unavailable');

  console.log('\nTest 3: Private customer and address fields are completely absent');
  const serializedSummary = JSON.stringify(summary);
  for (const privateValue of [
    'Customer Name',
    '+94771234567',
    'Hostel C',
    'Room 12',
    'Main gate',
    'Call on arrival',
  ]) {
    assert.strictEqual(serializedSummary.includes(privateValue), false);
  }
  for (const privateKey of [
    'customerName',
    'customerPhone',
    'customerContact',
    'fullDeliveryAddress',
    'deliveryAddress',
    'landmark',
    'room',
    'instructions',
  ]) {
    assert.strictEqual(Object.hasOwn(summary, privateKey), false);
  }
  console.log('  ✅ No private customer or delivery details are returned');

  console.log('\n🎉 ALL RIDER ORDER SUMMARY TESTS PASSED!\n');
}

runTests();
