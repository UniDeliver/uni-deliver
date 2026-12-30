# KIR-1 · COD Collection, Invoice Summary, Rider History & Audited Corrections Contract

- **Owner:** R. Kirisshoban
- **Reviewer:** H.M.C.B. Subasinghe
- **Related owners:** H.K.A. Uthkarsha (order snapshots & checkout, `UTH-1`/`UTH-3`), H.M.C.B. Subasinghe (rider assignment & delivery transitions, `SUB-1`/`SUB-3`), M. Sharupan (admin reconciliation & reports, `SHA-1`/`SHA-3`), L.H.S.H. Dilrukshi (settings & `riderEarningPercentOfFee`, `DIL-1`/`DIL-3`)
- **Status:** Ready for team & partner review (completes COD, invoice, rider history, and correction contracts for `KIR-1`)
- **Stitch UI References (Project `15844911321149223708` — *Uni Deliver Food Delivery*, theme *Campus Hearth*):**
  - `Uni Deliver Agent - Active Delivery` (`f779894b4def4a3b93fcb5743cb702a8`) — rider COD confirmation separate from delivery status.
  - `Uni Deliver Agent - Earnings` (`91e810b75c894768a72ec3f5e298ae7d`) — rider earnings history distinct from gross cash collected.
  - `Uni Deliver Admin - Payment Management` (`c568fdcbf18c4440b2fb91113405a53a`) — admin reconciliation table, per-rider cash totals, and correction dialog.
  - `Uni Deliver - Order History` (`cd09be1f7a2f4496b13fb47eb88f65c9`) — customer invoice / bill summary view.
- **Shared Package Files:**
  - `packages/shared/src/schemas/payment.schema.ts`
  - `packages/shared/src/reporting/reconciliation.ts`
- **Verification Tests:**
  - `cd backend && npx tsx --test src/test/payment-contract.unit.test.ts`
  - `cd backend && npx tsx --test src/test/reconciliation.unit.test.ts`

---

## 1. Core Data & Ownership Rules

1. **Authoritative payment service:** Kirisshoban owns COD collection recording, duplicate-collection protection, invoice summaries, rider payment/earnings history, and audited admin corrections (`KIR-1`/`KIR-2`/`KIR-3`). Other modules call this service instead of mutating `order.payment` directly.
2. **Separate delivery & payment states:** `OrderStatus` (`delivered`) and `PaymentStatus` (`unpaid` / `collected`) plus `ReconciliationState` (`ok` / `mismatch` / `unpaid` / `corrected`) are separate records and UI badges. Marking an order delivered never implicitly fabricates a COD record, and recording COD never skips `ORDER_TRANSITIONS`.
3. **Integer minor units & immutable snapshots (NFR08):**
   - All LKR currency values (`expected`, `amountCollected`, `deliveryFee`, `riderEarning`, correction `amount`, `netCollected`) are stored and transferred as **safe integers in cents** (`85000` = `LKR 850.00`).
   - Every COD record snapshots `expected` (`order.pricing.total`), `itemsSubtotal` (`order.pricing.itemsSubtotal`), `deliveryFee` (`order.pricing.deliveryFee`), `riderEarningPercentOfFee`, and `riderEarning` at collection time so later catalogue or settings edits never alter historical invoices, rider history, or reports.
4. **Rider earnings semantics (explicit rule):**
   - **Collected food cash (`itemsSubtotal`) is NOT rider income.**
   - Gross COD cash collected by a rider (`netCollected`) represents cash in hand to be reconciled with the service provider; rider earning is derived solely from the delivery fee (`calculateRiderEarning(deliveryFee, riderEarningPercentOfFee)` from `KIR-1-fee-calculation-contract.md`).
5. **Append-only corrections:** The original COD collection record is **never edited or deleted**. Admin adjustments and reversals append immutable correction entries and write `auditLogs` (`action: 'payment.correction'`).

---

## 2. COD Record Data Model (Implemented in `KIR-2`)

Stored in a dedicated `codPayments` collection referencing authoritative `orders._id`, while keeping `orders.payment` (`status`, `amountCollected`, `collectedAt`) synchronized for order-read views and reports:

```ts
{
  _id: ObjectId,
  orderId: ObjectId,                        // UNIQUE index: at most one COD record per order
  orderNo: string,                          // frozen order number
  customerId: ObjectId,
  riderId: ObjectId,                        // assigned rider responsible for the delivery
  collectionId: string,                     // UNIQUE index (8-128 chars): idempotency key per collection
  method: 'cod',
  expected: number,                         // frozen order.pricing.total (cents)
  itemsSubtotalSnapshot: number,            // frozen order.pricing.itemsSubtotal (cents)
  deliveryFeeSnapshot: number,              // frozen order.pricing.deliveryFee (cents)
  riderEarningPercentOfFeeSnapshot: number, // 0..100 from settings at collection time
  riderEarning: number,                     // integer cents, computed from deliveryFeeSnapshot only
  amountCollected: number,                  // original rider-recorded amount (cents); immutable
  collectedAt: Date,                        // server timestamp; never trusted from client
  collectedByUserId: ObjectId,
  collectedByRole: 'rider' | 'admin',
  note?: string,                            // optional rider note (<= 240 chars)
  corrections: [{
    _id: ObjectId,
    type: 'adjust' | 'reverse',
    amount: number,                         // signed non-zero integer cents (reverse = -netAtTime)
    reason: string,                         // 10-500 chars
    byUserId: ObjectId,
    at: Date
  }],
  netCollected: number,                     // amountCollected + sum(corrections.amount)
  createdAt: Date,
  updatedAt: Date
}
// Indexes:
//   { orderId: 1 } unique
//   { collectionId: 1 } unique
//   { riderId: 1, collectedAt: -1 }
```

---

## 3. Rider COD Collection Contract

### Endpoint (`KIR-2` / `KIR-3`)

```http
POST /api/v1/rider/orders/:orderId/collect-payment
Authorization: Bearer <rider-or-admin-token>
```

### Permissions
- Active `rider` who is currently assigned to the order (`order.riderId === req.user.id`), **or** active `admin`.
- Unassigned riders, customers, and suspended accounts receive `403 FORBIDDEN` / `403 ACCOUNT_SUSPENDED`.

### Request Body (`collectCodPaymentSchema`, `.strict()`)

| Field | Type | Rules |
| --- | --- | --- |
| `amountCollected` | `number` | Required, non-negative safe integer in cents; **must equal frozen `order.pricing.total`** |
| `collectionId` | `string` | Required, trimmed `8–128` chars (client UUID per collection attempt) |
| `note` | `string` | Optional, trimmed `1–240` chars |

### Duplicate-Collection Protection & Validation Rules
1. **Eligible order status:** Order must be in `out_for_delivery` or `delivered`. Orders in `pending`, `accepted`, `preparing`, `picked_up`, or `cancelled` return `409 ORDER_NOT_ELIGIBLE_FOR_COD`.
2. **Exact frozen-amount check:** If `amountCollected !== order.pricing.total`, return `422 PAYMENT_AMOUNT_MISMATCH` with `{ expected, amountCollected }` (SR08).
3. **Atomic idempotency & duplicate protection:**
   - If a COD record already exists for `orderId` with the **same `collectionId`** and **same `amountCollected`**, return `200 OK` with the existing record (safe retry on poor campus network).
   - If a COD record already exists for `orderId` with a **different `collectionId`** (or reused `collectionId` on another order / mismatched amount), return `409 PAYMENT_ALREADY_COLLECTED`.
   - Enforced atomically via MongoDB unique indexes `{ orderId: 1 }` and `{ collectionId: 1 }` plus conditional `order.payment.status === 'unpaid'` update.
4. **Audit & events:** Writes `auditLogs` (`action: 'payment.collect'`) and emits `payment:collected` only after persistence succeeds.

### Sample Payloads

**Valid Request (`201 Created`, or `200 OK` on idempotent retry):**
```json
{
  "amountCollected": 95000,
  "collectionId": "cod-65f1a2b3-9f2c-41d8-b4a1-0001",
  "note": "Exact cash received at Hostel Block C gate"
}
```

**Valid Response:**
```json
{
  "data": {
    "id": "6601a2b3c4d5e6f7a8b9c101",
    "orderId": "65f1a2b3c4d5e6f7a8b9c0f0",
    "orderNo": "UD-20261229-0042",
    "riderId": "65f1a2b3c4d5e6f7a8b9c0a1",
    "collectionId": "cod-65f1a2b3-9f2c-41d8-b4a1-0001",
    "method": "cod",
    "expected": 95000,
    "itemsSubtotal": 85000,
    "deliveryFee": 10000,
    "riderEarning": 10000,
    "amountCollected": 95000,
    "netCollected": 95000,
    "reconciliationState": "ok",
    "collectedAt": "2026-12-29T14:22:10.000Z",
    "collectedByUserId": "65f1a2b3c4d5e6f7a8b9c0a1",
    "collectedByRole": "rider",
    "note": "Exact cash received at Hostel Block C gate"
  }
}
```

**Rejected — Amount Tampering / Mismatch (`422`):**
```json
{
  "error": {
    "code": "PAYMENT_AMOUNT_MISMATCH",
    "message": "Collected COD amount must exactly match the frozen order total.",
    "details": {
      "expected": 95000,
      "amountCollected": 90000
    }
  }
}
```

**Rejected — Duplicate Collection (`409`):**
```json
{
  "error": {
    "code": "PAYMENT_ALREADY_COLLECTED",
    "message": "COD payment has already been recorded for this order."
  }
}
```

---

## 4. Invoice Summary Contract

### Endpoint (`KIR-2` / `KIR-3`)

```http
GET /api/v1/orders/:orderId/invoice
Authorization: Bearer <token>
```

### Permissions
- `customer`: only when `order.customerId === req.user.id`.
- `rider`: only when `order.riderId === req.user.id`.
- `admin`: any order.
- Unauthorized users receive `403 FORBIDDEN`.

### Response (`OrderInvoiceDto`)
Returns frozen order & payment snapshots without exposing internal admin correction reasons or unrelated user PII:

```json
{
  "data": {
    "orderId": "65f1a2b3c4d5e6f7a8b9c0f0",
    "orderNo": "UD-20261229-0042",
    "placedAt": "2026-12-29T13:50:00.000Z",
    "deliveredAt": "2026-12-29T14:23:00.000Z",
    "orderStatus": "delivered",
    "restaurantName": "Main Cafeteria",
    "deliveryZoneName": "Hostel Block C",
    "items": [
      {
        "menuItemId": "65f1a2b3c4d5e6f7a8b9c0d2",
        "name": "Chicken Rice Bowl",
        "unitPrice": 85000,
        "quantity": 1,
        "subtotal": 85000
      }
    ],
    "pricing": {
      "itemsSubtotal": 85000,
      "deliveryFee": 10000,
      "total": 95000
    },
    "payment": {
      "method": "cod",
      "status": "collected",
      "expected": 95000,
      "amountCollected": 95000,
      "netCollected": 95000,
      "reconciliationState": "ok",
      "collectedAt": "2026-12-29T14:22:10.000Z",
      "correctionsCount": 0
    },
    "currency": "LKR"
  }
}
```

---

## 5. Rider Payment & Earnings History Contract

### Endpoint (`KIR-2` / `KIR-3`)

```http
GET /api/v1/rider/payments/history?from=2026-12-01&to=2026-12-29&page=1&limit=20
Authorization: Bearer <rider-or-admin-token>
```

### Query Validation (`riderPaymentHistoryQuerySchema`)
- `from`, `to`: optional `YYYY-MM-DD` (Asia/Colombo local calendar days, inclusive). If both are provided, `from <= to` and span `<= 90` days (matches `REPORT_MAX_RANGE_DAYS`).
- `riderId`: optional ObjectId, honoured **only** for `admin` callers; riders are always scoped to `req.user.id`.
- `page`: integer `>= 1` (default `1`); `limit`: integer `1..100` (default `20`).

### Response (`RiderPaymentHistoryResponseDto`)
Explicitly separates **gross COD cash collected** (food + delivery fee to remit/reconcile) from **rider earnings** (delivery-fee share only):

```json
{
  "data": {
    "summary": {
      "deliveriesCount": 1,
      "grossCashCollected": 95000,
      "foodCashSubtotal": 85000,
      "deliveryFeeTotal": 10000,
      "riderEarningsTotal": 10000,
      "currency": "LKR"
    },
    "items": [
      {
        "orderId": "65f1a2b3c4d5e6f7a8b9c0f0",
        "orderNo": "UD-20261229-0042",
        "restaurantName": "Main Cafeteria",
        "zoneName": "Hostel Block C",
        "deliveredAt": "2026-12-29T14:23:00.000Z",
        "collectedAt": "2026-12-29T14:22:10.000Z",
        "itemsSubtotal": 85000,
        "deliveryFee": 10000,
        "expectedTotal": 95000,
        "netCollected": 95000,
        "riderEarning": 10000,
        "reconciliationState": "ok"
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 1
    }
  }
}
```

---

## 6. Privileged Audited Corrections & Admin Reconciliation Contract (Confirmed for Sharupan)

This section **confirms** Sharupan's proposed contract in `docs/admin/SHA-1-operations-and-reconciliation.md` §3 and `packages/shared/src/schemas/payment.schema.ts`.

### 6.1 List Reconciliation Rows
```http
GET /api/v1/admin/payments?from=2026-12-29&to=2026-12-29&riderId=&state=
Authorization: Bearer <admin-token>
```
- Uses `adminPaymentsQuerySchema` (`from`, `to` Asia/Colombo delivery days `<= 90` days, optional `riderId`, optional `state`).
- Returns `{ data: { items: AdminPaymentRowDto[] } }` where each row has `{ orderId, orderNo, riderId, riderName, deliveredAt, expected, collected, corrections, netCollected, state }`.
- **Confirmed state rules (`packages/shared/src/reporting/reconciliation.ts`):**
  - `netCollected = (collected ?? 0) + sum(corrections.amount)`
  - `netCollected === 0 && expected !== 0` → `'unpaid'` (includes a fully reversed collection)
  - `netCollected !== expected` → `'mismatch'` (even after a partial/wrong correction)
  - `netCollected === expected && corrections.length > 0` → `'corrected'`
  - `netCollected === expected && corrections.length === 0` → `'ok'`

### 6.2 Create Audited Correction / Reversal
```http
POST /api/v1/admin/payments/:orderId/corrections
Authorization: Bearer <admin-token>
```
- Role: active `admin` only (`403 FORBIDDEN` for customer/rider).
- Request body: `createPaymentCorrectionSchema` (`.strict()`):
  - `{ type: 'adjust', amount: <non-zero int cents>, reason: <10..500 chars>, expectedNetCollected: <int cents> }`
  - `{ type: 'reverse', reason: <10..500 chars>, expectedNetCollected: <int cents> }`

### 6.3 Correction Validation & Concurrency Rules (`validatePaymentCorrection`)

| HTTP Status | Error Code | Condition |
| --- | --- | --- |
| `409` | `PAYMENT_NOT_COLLECTED` | Order has no original COD collection record (`collected === null`); only collected orders can be corrected |
| `409` | `PAYMENT_STALE` | `expectedNetCollected !== currentNetCollected` (stale admin screen) |
| `409` | `PAYMENT_ALREADY_REVERSED` | `type === 'reverse'` when `currentNetCollected === 0` |
| `422` | `INVALID_CORRECTION_AMOUNT` | `type === 'adjust'` results in `nextNetCollected < 0` or exceeds safe integer bounds |

- Every accepted correction:
  1. Appends a new immutable `PaymentCorrectionDto` entry (never edits or deletes `amountCollected` or prior corrections).
  2. Updates `netCollected` and synchronizes `orders.payment.status` (`'unpaid'` if `netCollected === 0`, `'collected'` otherwise) and `orders.payment.amountCollected = netCollected` so report totals (`SHA-3`) reflect the net amount automatically.
  3. Writes `auditLogs` with `action: 'payment.correction'`, `entity: 'codPayment'`, `before: { netCollected, state }`, `after: { netCollected, state, correctionId, type, amount, reason }`.
  4. Emits `payment:corrected` to `admins` and `user:<riderId>` after commit.

---

## 7. Open Decisions / Sign-Offs

1. **Service-provider confirmation on rider earnings formula (Mr. H. T. M. Bhashitha):** Confirm whether riders keep `100%` of `deliveryFee` (`riderEarningPercentOfFee = 100`) or another split, and confirm that food cash is remitted in full at end-of-day settlement.
2. **Delivery vs. COD order of operations (with Subasinghe & Uthkarsha):** `architecture.md` §9 states `out_for_delivery -> delivered` requires `payment.status === 'collected'`, while `SHA-1` reconciliation explicitly supports delivered-but-`unpaid` rows (e.g., if a collection is later reversed or if delivery is recorded before cash entry). Confirm in `SUB-3`/`KIR-3` that `collect-payment` accepts both `out_for_delivery` and `delivered`, and that reversing a payment on a `delivered` order moves payment state to `unpaid` without reverting `OrderStatus.DELIVERED`.

---

## 8. Planned Implementation Subtasks (`KIR-2` & `KIR-3` Payment Slice)

| Subtask | Phase | Scope | Estimate |
| --- | --- | --- | --- |
| `KIR-2.4` | P2 | `CodPaymentModel` schema + unique indexes (`orderId`, `collectionId`) + payment summary read APIs | 4 units |
| `KIR-3.1` | P3 | `POST /api/v1/rider/orders/:orderId/collect-payment` atomic service + rider COD collection screen | 8 units |
| `KIR-3.2` | P3 | `GET /api/v1/orders/:orderId/invoice` + `GET /api/v1/rider/payments/history` + rider earnings UI | 7 units |
| `KIR-3.3` | P3 | `GET /api/v1/admin/payments` + `POST /api/v1/admin/payments/:orderId/corrections` with audit log | 6 units |
| `KIR-3.4` | P3 | Concurrency, duplicate collection, amount tampering, cross-rider access & correction tests | 4 units |
