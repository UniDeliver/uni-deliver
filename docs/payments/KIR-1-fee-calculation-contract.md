# KIR-1 · Fee Calculation Contract

- **Owner:** R. Kirisshoban
- **Reviewer:** H.M.C.B. Subasinghe
- **Related owners:** L.H.S.H. Dilrukshi (zone & fee settings, `DIL-1`/`DIL-2`), H.K.A. Uthkarsha (checkout & order snapshots, `UTH-1`/`UTH-3`), M. Sharupan (reports & reconciliation, `SHA-1`/`SHA-3`)
- **Status:** Draft for team review (Fee Calculation slice of `KIR-1`)
- **Stitch UI References (Project `15844911321149223708` — *Uni Deliver Food Delivery*, theme *Campus Hearth*):**
  - `Uni Deliver - Cart & Checkout` (`0190256a5cac42179996aa2dd6c62071`) — displays LKR item subtotal, delivery fee, total, and COD badge (`#FEF3C7` / `#B45309`).
  - `Uni Deliver Agent - Earnings` (`91e810b75c894768a72ec3f5e298ae7d`) — displays rider earnings separate from gross COD cash collected.
  - `Uni Deliver Admin - Payment Management` (`c568fdcbf18c4440b2fb91113405a53a`) — displays expected total, collected cash, and fee/payment reconciliation.
  - `Uni Deliver Admin - Complaints & Settings` (`3742c89758ce455393b71a8c58e78fe4`) — admin configuration of delivery zones, fees, and service settings.
- **Shared Package File:** `packages/shared/src/schemas/fee.schema.ts` (exported from `packages/shared/src/index.ts`)
- **Verification Test:** `cd backend && npx tsx --test src/test/fee-contract.unit.test.ts`

---

## 1. Ownership & Service Boundaries

| Concern | Owner | Notes |
| --- | --- | --- |
| Delivery zone & service settings CRUD (`settings` doc `_id: 'global'`) | Dilrukshi | Manages `deliveryZones[]`, `minOrderAmount`, `isAcceptingOrders`, `riderEarningPercentOfFee` |
| Server-side fee calculation contract & service | Kirisshoban | Reads active zone config from `settings`; validates zone/minimum order; computes `deliveryFee`, `total`, and `riderEarning` |
| Order checkout & immutable pricing snapshots | Uthkarsha | Calls Kirisshoban's `DeliveryFeeAdapter`; freezes `pricing: { itemsSubtotal, deliveryFee, total }` on `orders` |
| Reporting & reconciliation UI | Sharupan | Reads frozen order pricing snapshots and Kirisshoban's payment records; never duplicates fee formulas |

Clients (mobile and admin) **never** send trusted delivery fees or totals (SR08). `feeCalculationInputSchema` uses `.strict()` so any client-supplied `deliveryFee` or `total` field is rejected with `422 VALIDATION_ERROR`.

---

## 2. Monetary, Snapshot & Rounding Rules

1. **Currency & minor units:** All LKR amounts (`itemsSubtotal`, `deliveryFee`, `total`, `minOrderAmount`, `riderEarning`) are stored and transferred as **non-negative safe integers in cents** (e.g., `10000` = `LKR 100.00`).
2. **UI formatting (Stitch *Campus Hearth*):** Display with `LKR` prefix and tabular numerals (`amount / 100`), keeping the COD badge distinct from delivery status.
3. **Zone-based fee (v1):** `deliveryFee` equals `zone.fee` from the matched active entry in `settings.deliveryZones[]`. Distance-based pricing is out of scope for v1 (`architecture.md` §8.5).
4. **Order total:** Exact integer addition:
   ```text
   total = itemsSubtotal + deliveryFee
   ```
5. **Rider earnings semantics & rounding:**
   - **Collected food cash (`itemsSubtotal`) is NOT rider income.** Gross COD cash (`total`) is remitted per reconciliation; only the delivery fee contributes to rider earnings.
   - Formula (integer cents, half-up rounding to nearest cent):
     ```text
     riderEarning = Math.round((deliveryFee * riderEarningPercentOfFee) / 100)
     ```
   - With the default `riderEarningPercentOfFee = 100`, `riderEarning === deliveryFee`.
6. **Immutability / Snapshots (NFR08):** Updating a zone's `fee` or `riderEarningPercentOfFee` in `settings` affects **new orders only**. Existing orders retain their frozen `pricing` snapshot.

---

## 3. Calculation Inputs, Outputs & Validation Rules

### 3.1 Input (`FeeCalculationInput` / `feeCalculationInputSchema`)

| Field | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `zoneId` | `string` | Required, 24-hex ObjectId | References `settings.deliveryZones[]._id` |
| `itemsSubtotal` | `number` | Required, safe integer `>= 0` | Server-computed sum of item subtotals (cents) |
| `restaurantId` | `string` | Optional, 24-hex ObjectId | Reserved for future restaurant-specific overrides; matches `DeliveryFeeAdapter` |

### 3.2 Output (`FeeCalculationResultDto` / `feeCalculationResultSchema`)

| Field | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `zoneId` | `string` | 24-hex ObjectId | Matched active zone ID |
| `zoneName` | `string` | Non-empty string | Snapshot of `zone.name` |
| `deliveryFee` | `number` | Safe integer `>= 0` | Zone fee in cents |
| `itemsSubtotal` | `number` | Safe integer `>= 0` | Echoed server-validated subtotal in cents |
| `total` | `number` | Safe integer `>= 0` | `itemsSubtotal + deliveryFee` |
| `riderEarning` | `number` | Safe integer `>= 0` | `Math.round((deliveryFee * riderEarningPercentOfFee) / 100)` |
| `riderEarningPercentOfFee` | `number` | `0..100` | Config percentage applied |
| `currency` | `'LKR'` | Literal `'LKR'` | Explicit currency code |

### 3.3 Validation & Error Codes

| HTTP Status | Error Code | Condition |
| --- | --- | --- |
| `422` | `VALIDATION_ERROR` | `zoneId` is not a 24-hex ObjectId, `itemsSubtotal` is negative/non-integer/unsafe, or unexpected fields (e.g. client `deliveryFee`) are supplied |
| `409` | `SERVICE_CLOSED` | Global `settings` document is missing or `settings.isAcceptingOrders === false` |
| `422` | `UNSUPPORTED_DELIVERY_ZONE` | No zone in `settings.deliveryZones` matches `zoneId`, or the matched zone has `isActive === false` |
| `422` | `BELOW_MIN_ORDER_AMOUNT` | `settings.minOrderAmount` is configured (`> 0`) and `itemsSubtotal < settings.minOrderAmount` |
| `500` | `INVALID_FEE_CONFIGURATION` | Stored `zone.fee` is not a non-negative safe integer, `minOrderAmount` is invalid, or `riderEarningPercentOfFee` is outside `0..100` |

---

## 4. Proposed API Endpoints (Implemented in `KIR-2`)

| Method | Path | Roles | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/v1/fees/zones` | `customer`, `rider`, `admin` | Returns active delivery zones (`id`, `name`, `fee`), `minOrderAmount`, `isAcceptingOrders`, and `currency: 'LKR'` for checkout/address UI |
| `POST` | `/api/v1/fees/calculate` | `customer`, `admin` | Server-side fee preview using `FeeCalculationInput` → `{ data: FeeCalculationResultDto }` |

Internal order creation (`POST /api/v1/orders` and `POST /api/v1/orders/quote`) invokes the same backend fee service directly through `DeliveryFeeAdapter` rather than duplicating fee logic.

---

## 5. Worked Examples & Sample Payloads

### 5.1 Worked Rounding Examples

| `itemsSubtotal` | `deliveryFee` | `riderEarningPercentOfFee` | `total` | `riderEarning` | Display |
| --- | --- | --- | --- | --- | --- |
| `85000` (LKR 850.00) | `10000` (LKR 100.00) | `100` | `95000` | `10000` | Total LKR 950.00 · Rider LKR 100.00 |
| `110000` (LKR 1,100.00) | `12500` (LKR 125.00) | `85` | `122500` | `10625` | Total LKR 1,225.00 · Rider LKR 106.25 |
| `50000` (LKR 500.00) | `10001` (LKR 100.01) | `33` | `60001` | `3300` | `10001 * 33 / 100 = 3300.33` → `3300` |
| `50000` (LKR 500.00) | `10000` (LKR 100.00) | `0` | `60000` | `0` | Platform retains 100% of fee |

### 5.2 Valid Request (`POST /api/v1/fees/calculate`)

```json
{
  "zoneId": "65f1a2b3c4d5e6f7a8b9c0e1",
  "itemsSubtotal": 85000,
  "restaurantId": "65f1a2b3c4d5e6f7a8b9c0d1"
}
```

### 5.3 Valid Response (`200 OK`)

```json
{
  "data": {
    "zoneId": "65f1a2b3c4d5e6f7a8b9c0e1",
    "zoneName": "Hostel Block C",
    "deliveryFee": 10000,
    "itemsSubtotal": 85000,
    "total": 95000,
    "riderEarning": 10000,
    "riderEarningPercentOfFee": 100,
    "currency": "LKR"
  }
}
```

### 5.4 Invalid / Rejected Responses

**Unsupported or inactive zone (`422`):**
```json
{
  "error": {
    "code": "UNSUPPORTED_DELIVERY_ZONE",
    "message": "The selected delivery zone is not supported or is currently inactive."
  }
}
```

**Below minimum order amount (`422`):**
```json
{
  "error": {
    "code": "BELOW_MIN_ORDER_AMOUNT",
    "message": "Order subtotal is below the minimum order amount.",
    "details": {
      "itemsSubtotal": 20000,
      "minOrderAmount": 50000
    }
  }
}
```

---

## 6. Open Decisions & Cross-Team Approvals Needed Before `KIR-2`

1. **Drop-off point → `deliveryZones._id` mapping (Uthkarsha & Dilrukshi):**
   `customerAddressAdapter` in `backend/src/modules/orders/order.adapters.ts` currently falls back to string slugs (`'campus'`, `'hostel-c'`) when a saved address has no `zoneId`, whereas `settings.service.ts` looks up `deliveryZones._id` (24-hex ObjectId). Confirm whether registration drop-off points will map to seeded `deliveryZones` IDs or if every checkout address must carry a valid `zoneId` ObjectId.
2. **`DeliveryFeeAdapter` signature (Uthkarsha):**
   `DeliveryFeeAdapter.calculate({ restaurantId, zoneId })` currently returns `Promise<number>` and does not receive `itemsSubtotal`. Confirm whether `minOrderAmount` and `isAcceptingOrders` checks stay inside Kirisshoban's fee service (extending the adapter input with `itemsSubtotal`) or are checked separately by `OrdersService`.
3. **Rider earnings policy & snapshotting (Dilrukshi, Subasinghe & Service Provider):**
   Confirm the production value of `riderEarningPercentOfFee` (currently defaults to `100` in `settings.model.ts`) and whether `riderEarning` should be snapshotted on the COD payment record in `KIR-2`/`KIR-3` so historical rider earnings never shift if the percentage changes later.

---

## 7. Planned `KIR-2` Implementation Subtasks (Fee Slice)

| Subtask | Scope | Estimate |
| --- | --- | --- |
| `KIR-2.1` | Backend `fees.service.ts` reading Dilrukshi's `settings.service.ts` and delegating to `calculateDeliveryFeeQuote` | 3 units |
| `KIR-2.2` | `GET /api/v1/fees/zones` and `POST /api/v1/fees/calculate` routes + `DeliveryFeeAdapter` implementation | 3 units |
| `KIR-2.3` | Unit & API tests for fee boundaries, unsupported/inactive zones, invalid config, and rounding | 2 units |
