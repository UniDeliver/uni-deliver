# SHA-1 · Order monitoring, assignment and payment reconciliation

**Owner:** M. Sharupan · **Reviewer:** L.H.S.H. Dilrukshi
**Uses services of:** Uthkarsha (orders, UTH-1/UTH-3), Subasinghe (assignment, SUB-1/SUB-3), Kirisshoban (COD and corrections, KIR-1/KIR-3)
**Status:** Draft for team review

The admin website **does not own** order, assignment or payment business rules. It reads data and calls the owners'
services. This document lists exactly what the admin screens need from each owner, so the contracts can be agreed
before SHA-2 starts.

---

## 1. Order monitoring

### 1.1 Order list (`/orders`)

Read endpoint (owned by Uthkarsha, admin view): `GET /admin/orders`

| Query param | Type | Notes |
| --- | --- | --- |
| `status` | `OrderStatus` or comma list | e.g. `pending,accepted` |
| `payment` | `unpaid` \| `collected` | |
| `riderId` | ObjectId | |
| `restaurantId` | ObjectId | |
| `zoneId` | string | |
| `q` | string | Matches `orderNo` or customer phone (last 4 digits) |
| `from`, `to` | `YYYY-MM-DD` | Local Asia/Colombo dates on `placedAt`, inclusive |
| `sort` | `placedAt` \| `-placedAt` | Default `-placedAt` |
| `page`, `limit` | int | Default 1 / 20, max 100 |

Row fields the admin needs: `id, orderNo, placedAt, status, restaurantSnapshot.name, deliveryAddress.zoneName,
customerContact.name, pricing.total, payment.status, riderId, riderName, minutesInCurrentStatus`.

**Stuck order highlighting** (computed in the UI from `statusHistory`):

| Status | Warn after | Alert after |
| --- | --- | --- |
| `pending` with no rider | 5 min | 10 min |
| `accepted` / `preparing` | 20 min | 30 min |
| `picked_up` / `out_for_delivery` | 20 min | 35 min |

Thresholds are proposals; they should move to `settings` once Dilrukshi's settings page exists.

### 1.2 Order detail (`/orders/[id]`)

`GET /admin/orders/:id` returns the full order (all snapshots, `statusHistory`, `payment`, `cancellation`) plus:
- the rider's name and phone,
- the order's COD record and any corrections (from Kirisshoban),
- linked feedback tickets (from the feedback service).

The page shows **two separate badges**: delivery status (`DELIVERED`) and payment status (`COD COLLECTED` /
`UNPAID` / `CORRECTED`). They are never merged into one "complete" badge.

### 1.3 Live updates

The dashboard joins the `admins` Socket.IO room (`architecture.md` §10.1). On `order:new`, `order:updated`,
`order:cancelled` it **refetches** the affected order and the KPI query; it never edits the cached data using only the
event payload. If the socket is disconnected the page polls every 30 s and shows "Live updates paused".

---

## 2. Operational actions

Every action calls the owner's endpoint and sends `expectedStatus` so a stale screen cannot overwrite a newer change.
A `409` shows "This order changed. Refresh to see the latest state." and reloads the order.

| Action (button) | Shown when | Endpoint (owner) | Body | Audit action |
| --- | --- | --- | --- | --- |
| Assign rider | `pending`, no rider | `PATCH /admin/orders/:id/assign` (Subasinghe) | `{ riderId, expectedStatus: 'pending' }` | `order.assign` |
| Reassign rider | `accepted`, `preparing` | `PATCH /admin/orders/:id/assign` (Subasinghe) | `{ riderId, expectedStatus, expectedRiderId, reason }` | `order.reassign` |
| Mark preparing | `accepted` | `PATCH /admin/orders/:id/status` | `{ to: 'preparing', expectedStatus }` | `order.status.update` |
| Cancel order | `pending`, `accepted`, `preparing` | `PATCH /admin/orders/:id/status` | `{ to: 'cancelled', expectedStatus, reason }` | `order.status.update` |
| Advance status (override) | `preparing` → `picked_up` → `out_for_delivery` | `PATCH /admin/orders/:id/status` | `{ to, expectedStatus, reason }` | `order.status.update` |

- **Reason is required** for reassign, cancel and any override (3–240 characters).
- `expectedRiderId` is the rider shown when the admin pressed Reassign. Subasinghe's assignment
  contract uses the same name, and a rider who has changed since gives a `409`.
- **No Unassign button.** `ORDER_TRANSITIONS` (`packages/shared`) does not allow `accepted → pending`, although
  `architecture.md` §9 lists it. Admins use Reassign. Uthkarsha to confirm which one is right.
- **Open with Uthkarsha:** the status body above uses `to`/`reason`, but the shared status schema uses `status`/`note` and
  has no `expectedStatus`. One shape must be agreed before the status buttons are turned on.
- **Turning buttons on:** `ORDER_ENDPOINTS_LIVE` in `admin/src/features/orders/actions.ts` has one switch for
  `assignment` (Assign, Reassign) and one for `status` (Mark preparing, Advance, Cancel). Set each to `true` once its
  endpoint is in `develop`. `assignment` is on since 30 December 2026; `status` is still off.
- A `409` with code `RIDER_NOT_ELIGIBLE` means the chosen rider went offline or was suspended. The order is unchanged, so
  the dialog stays open, reloads the riders and asks for another choice.
- Cancel and override need a confirmation dialog that names the order number.
- The rider picker lists only **active** riders who are online, with their current number of active deliveries.
  Data comes from Subasinghe's `GET /admin/riders?available=true`.
- `delivered` cannot be set from the admin website; it follows COD collection by the rider (or a correction, §3).

---

## 3. Payment reconciliation and corrections

### 3.1 Reconciliation screen (`/reconciliation`)

For a chosen day or range it lists every delivered order with:

| Column | Source |
| --- | --- |
| Order no., rider, delivered at | Order |
| Expected (`pricing.total`) | Order snapshot |
| Collected (original) | Kirisshoban's COD record |
| Corrections (net) | Kirisshoban's correction records |
| Collected (net) | Collected + corrections |
| Difference | Collected (net) − Expected |
| State | `OK` · `MISMATCH` · `UNPAID` · `CORRECTED` |

Filters: state, rider. Summary bar shows **per rider**: deliveries, expected cash, collected cash, difference. This is
what an admin uses at the end of the day to collect cash from riders.

Read contract needed from Kirisshoban: `GET /admin/payments?from=&to=&riderId=&state=` returning, per order,
`{ orderId, orderNo, riderId, riderName, deliveredAt, expected, collected, corrections: [{ id, amount, reason, byUserId, at }], netCollected, state }`
(`AdminPaymentRowDto` in `packages/shared/src/schemas/payment.schema.ts`). `orderNo`, rider and `deliveredAt` were added
because the table shows them. `collected` is `null` until the rider records a collection.

State rules used by the screen (`packages/shared/src/reporting/reconciliation.ts`, to be confirmed in KIR-1): net 0 is
`UNPAID` (including a fully reversed collection), any other wrong net is `MISMATCH` even after a correction, and a
correct net is `CORRECTED` when there are corrections, otherwise `OK`.

### 3.2 Correction dialog

Opened from a row or the order detail page. Calls Kirisshoban's audited service; the admin website does not change
payment records itself.

`POST /admin/payments/:orderId/corrections` (Kirisshoban)

```json
{
  "type": "adjust",
  "amount": 5000,
  "reason": "Rider entered 850.00 instead of 900.00; confirmed cash with rider.",
  "expectedNetCollected": 85000
}
```

| Field | Rule |
| --- | --- |
| `type` | `adjust` (amount ± cents) or `reverse` (cancel a wrongly recorded collection) |
| `amount` | Non-zero integer cents for `adjust`; not sent for `reverse` |
| `reason` | Required, 10–500 chars |
| `expectedNetCollected` | Optimistic concurrency, `409 PAYMENT_STALE` if different |

Rules the UI relies on (to be confirmed in KIR-1):
- The original collection is **never edited or deleted**; corrections are new records.
- Only an order with a recorded collection can be corrected, and the net can never go below zero.
- Every correction writes `auditLogs` (`action: 'payment.correction'`, before/after net amounts).
- Reports use the net amount (see `SHA-1-report-metrics.md` §5).
- The dialog shows the resulting net and difference before the admin confirms.

---

## 4. Admin permissions

All endpoints in this document require `role = admin` and an active account. v1 has a single admin role; the table
records which actions are **sensitive** so a finer role (e.g. "operator" vs "finance") can be added later without
redesign.

| Capability | v1 admin | Sensitive (reason + audit) |
| --- | --- | --- |
| View dashboard, orders, reports | ✓ | |
| Assign rider | ✓ | |
| Reassign / cancel / override status | ✓ | ✓ |
| View reconciliation | ✓ | |
| Create payment correction | ✓ | ✓ |
| View and respond to feedback | ✓ | |
| Change feedback status | ✓ | ✓ (audit only) |
| Export report CSV | ✓ | ✓ (audit only; no customer phone numbers in export) |

---

## 5. Contracts requested from other owners

| From | What | Needed by |
| --- | --- | --- |
| Uthkarsha (UTH-1) | `GET /admin/orders`, `GET /admin/orders/:id`, `PATCH /admin/orders/:id/status` with `expectedStatus` and `reason` | SHA-2 |
| Subasinghe (SUB-1) | `PATCH /admin/orders/:id/assign`, `GET /admin/riders?available=true` with active-delivery count | SHA-2 |
| Kirisshoban (KIR-1) | `GET /admin/payments`, `POST /admin/payments/:orderId/corrections`, rider-share formula | SHA-2 |
| Kirisshoban (KIR-1) | Push event `feedback.reply` for customers | SHA-3 |
| Dilrukshi (DIL-1) | Sidebar entries for Orders, Reports, Reconciliation, Feedback in the admin shell | SHA-2 |
