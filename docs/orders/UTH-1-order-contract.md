# UTH-1: Orders, Pricing Snapshots & Lifecycle Contract

- **Owner:** H.K.A. Uthkarsha
- **Reviewer:** T. Saruhasan
- **Shared Package Files:**
  - `packages/shared/src/schemas/order.schema.ts`
  - `packages/shared/src/types/order.types.ts`
- **Verification Test:** `cd backend && npx tsx src/test/order-contract.unit.test.ts`

## 1. Monetary & Snapshot Conventions
- All LKR currency amounts (`unitPrice`, `subtotal`, `itemsSubtotal`, `deliveryFee`, `total`, `expected`, `amountCollected`) are stored and transferred as **integer minor units (cents)** (e.g., `150000` = LKR 1,500.00).
- Item prices and delivery fees are validated and frozen at checkout as immutable snapshots (`OrderItemSnapshotDto`, `OrderPricingSnapshotDto`).
- Customer checkout requests require a customer-scoped `idempotencyKey` (8–128 chars) to prevent duplicate order creation on retries.

## 2. Order Lifecycle Transition Matrix (`ORDER_TRANSITIONS`)

| Current Status | Allowed Next Status | Allowed Actor Roles | Notes |
| :--- | :--- | :--- | :--- |
| `pending` | `accepted` | `rider`, `admin` | Rider or admin accepts order |
| `pending` | `cancelled` | `customer`, `admin` | **Customer cancellation allowed ONLY in `pending`** |
| `accepted` | `preparing` | `admin`, `rider` | Outlet/admin marks preparation started |
| `accepted` | `cancelled` | `admin` | Customer can no longer cancel |
| `preparing` | `picked_up` | `rider`, `admin` | Rider collects order from outlet |
| `preparing` | `cancelled` | `admin` | Admin override only |
| `picked_up` | `out_for_delivery` | `rider`, `admin` | Rider en route to drop-off point |
| `out_for_delivery` | `delivered` | `rider`, `admin` | Delivery completed (COD recorded separately) |
| `delivered` | *(Terminal)* | — | No further status transitions |
| `cancelled` | *(Terminal)* | — | No further status transitions |

## 3. Sample Checkout Request (`POST /api/v1/orders`)

### Valid Request
```json
{
  "restaurantId": "65f1a2b3c4d5e6f7a8b9c0d1",
  "items": [
    { "menuItemId": "65f1a2b3c4d5e6f7a8b9c0d2", "quantity": 2 }
  ],
  "deliveryAddress": {
    "label": "Hostel C",
    "zoneName": "Pambahinna Campus",
    "addressLine1": "New Girls Hostel, Room 12",
    "instructions": "Call when at the gate"
  },
  "paymentMethod": "cod",
  "idempotencyKey": "order-req-12345678"
}