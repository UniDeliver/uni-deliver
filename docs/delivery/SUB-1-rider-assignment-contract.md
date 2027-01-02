# SUB-1 · Rider Assignment and Delivery Contract

**Owner:** H.M.C.B. Subasinghe  
**Reviewer:** R. Kirisshoban  
**Related owners:** H.K.A. Uthkarsha (orders/lifecycle), M. Sharupan (admin operations)  
**Status:** Admin assignment, rider acceptance/status updates, rejection persistence, available/active projections and rider mobile list states are implemented. COD collection and the exact `itemCount` meaning remain owner-blocked.

This contract reuses the canonical `OrderModel`, `OrderStatus`, and shared order DTOs. It does not define a second order model or copy shared types. A documented API or proposal is not considered implemented until its route and service exist in the backend.

## 1. What exists today

### Implemented in code

- The canonical order aggregate is `backend/src/models/order.model.ts`. It stores `riderId`, `status`, `statusHistory`, item and pricing snapshots, a delivery-address snapshot, COD payment snapshot and cancellation record.
- `backend/src/modules/orders/orders.service.ts` creates customer orders, atomically cancels pending customer-owned orders, and conditionally updates rider-owned delivery status with `expectedStatus`.
- `backend/src/modules/orders/assignment.service.ts` shares one conditional `pending`/unassigned claim between admin assignment and rider acceptance; reassignment conditionally matches status and `expectedRiderId`.
- Admin rider assignment and rider accept/status routes are mounted separately from the customer-only `orders.routes.ts`.
- `GET /api/v1/admin/riders?available=true` returns the allowlisted `AdminRiderDto` fields and counts orders in the shared active-delivery status set.
- Shared types include `OrderDto` and `RiderAvailableOrderDto` in `packages/shared/src/types/order.types.ts`.
- Shared lifecycle roles and transitions are defined by `ORDER_TRANSITIONS` and `canTransitionOrderStatus` in `packages/shared/src/schemas/order.schema.ts`.
- Shared rider status-update validation accepts `status`, required `expectedStatus`, and optional `note` (max 240 characters). The cancellation reason schema allows 3–240 characters.

### Documented, but not implemented

- `architecture.md` §7.5 lists rider available, accept, reject, active-order, status-update and collect-payment endpoints. Available, accept, reject, active/detail and status-update endpoints are implemented; COD collection remains outside this change.
- `architecture.md` §8.4 lists `rejectedByRiderIds`; it is now persisted on the canonical `OrderModel`.
- `architecture.md` §9 describes atomic acceptance and conditional status updates.
- `docs/admin/SHA-1-operations-and-reconciliation.md` §2 proposes admin assign/reassign request shapes and requires `expectedStatus`.

The proposals below use those documents as design inputs. They do not claim the endpoints, assignment rules or rejection storage are already available.

## 2. Rider available orders

### Endpoint

```http
GET /api/v1/rider/orders/available
Authorization: Bearer <rider-token>
```

The path and rider role are documented in `architecture.md` §7.5. The route and its `RiderAvailableOrderDto` projection are implemented; the exact meaning of `itemCount` still requires Uthkarsha's decision.

### Eligibility rules

An order is eligible when it is pending and unassigned:

```text
status = pending
riderId = null
```

It must also be excluded if the current rider rejected it. The canonical `OrderModel` persists `rejectedByRiderIds`, and the available-order query excludes orders rejected by the current rider.

Orders assigned to another rider are excluded because they no longer satisfy `riderId = null`. Cancelled and other non-pending orders are excluded because they no longer satisfy `status = pending`.

The requesting rider must also have an active account and `rider.isAvailable = true`. The available-list and accept operations use the same eligibility check; an unavailable rider receives `409 RIDER_NOT_ELIGIBLE` from either operation. Suspended accounts and non-rider roles remain rejected by the route authorization middleware.

For admin rider selection, include active accounts that are available and do not filter by zone. The rider order list has no zone filter in its current contract. Sorting and pagination are not specified by the existing shared rider DTO or endpoint contract; do not add them without agreement.

### Response fields

The existing shared contract is `RiderAvailableOrderDto`. Its fields, and only its fields, are:

| Field | Type | Source/meaning |
|---|---|---|
| `id` | string | Existing order ID |
| `orderNo` | string | Existing order number |
| `restaurantId` | string | Existing restaurant ID |
| `restaurantName` | string | Existing restaurant snapshot name |
| `zoneName` | string | Existing `deliveryAddress.zoneName` |
| `itemCount` | number | Item count; whether this means line items or total quantity needs confirmation |
| `deliveryFee` | number | Existing `pricing.deliveryFee`, integer LKR minor units |
| `total` | number | Existing `pricing.total`, integer LKR minor units |
| `placedAt` | string | Existing order placement time, ISO timestamp |

Proposed response envelope, following the backend's `{ data: ... }` convention:

```json
{
  "data": {
    "items": [
      {
        "id": "64f000000000000000000001",
        "orderNo": "UD-20261225-0001",
        "restaurantId": "64f000000000000000000010",
        "restaurantName": "Campus Cafe",
        "zoneName": "Hostel B",
        "itemCount": 3,
        "deliveryFee": 15000,
        "total": 75000,
        "placedAt": "2026-12-25T14:10:00.000Z"
      }
    ]
  }
}
```

The item fields follow the existing shared DTO. The `{ items: [...] }` wrapper is a proposed endpoint response shape, not an already-published rider response contract.

## 3. Customer privacy

### Before assignment

The available-list response must be built as an explicit projection to `RiderAvailableOrderDto`. Never serialize the Mongoose order document directly.

The pre-assignment payload must not contain:

- Customer ID, name, phone or email.
- Full or partial delivery address, room/building details, landmark or instructions.
- Item names or per-item quantities.
- Payment collection details or status history.
- Internal idempotency or request-fingerprint data.

The safe summary helper in `backend/src/utils/rider-order-summary.ts` is an allowlist, but its output shape is not the same as `RiderAvailableOrderDto`. The mapping must be reconciled with the shared DTO rather than silently changing the shared contract.

### After assignment

`OrderDto` is documented as the full customer order DTO; it includes `customerId`, `idempotencyKey`, full delivery address, items and payment data. It is not a safe rider response as-is.

Only the currently assigned rider should be authorized to view delivery details. The current order model contains no customer contact snapshot; whether and how to look up and expose the customer's name or phone is unresolved. Do not add contact fields to the order or return a whole `UserDto` without agreement.

After reassignment, the former rider must lose access to future reads and mutations. Data already displayed or cached on a device should be cleared/refetched when assignment changes; notification/reconnect behavior is outside the current backend implementation.

## 4. Admin assignment and reassignment

### Admin endpoints

Assignment is implemented through:

```http
PATCH /api/v1/admin/orders/:id/assign
Authorization: Bearer <admin-token>
Content-Type: application/json
```

Initial assignment request:

```json
{
  "riderId": "64f000000000000000000020",
  "expectedStatus": "pending"
}
```

Initial assignment is allowed only for `pending` orders without a rider. It immediately changes the order to `accepted`; the rider does not need to confirm an admin assignment. The initial request does not require a reason.

Reassignment request:

```json
{
  "riderId": "64f000000000000000000021",
  "expectedStatus": "accepted",
  "expectedRiderId": "64f000000000000000000020",
  "reason": "Original rider became unavailable"
}
```

Reassignment is allowed only from `accepted` or `preparing`. It requires a 3–240 character reason and the `expectedRiderId` the administrator saw. The conditional update must match both the expected status and current rider ID; a stale rider ID returns HTTP 409. Reassignment preserves the current order status and changes only `riderId`; no rider confirmation is required.

`GET /api/v1/admin/riders?available=true` returns only `id`, `name`, and `activeDeliveries`. With `available=true`, only active accounts whose rider profile is available are returned. Do not apply zone filtering. `activeDeliveries` counts that rider's orders in `accepted`, `preparing`, `picked_up`, or `out_for_delivery`.

### Assignment response

No canonical assignment response DTO or endpoint response is published. A response should confirm the current order ID, order number, status and assigned rider ID/name, or the admin client can refetch its existing admin order detail. The exact shape must be agreed before implementation; do not reuse the full customer `OrderDto` for an admin operation.

Use the existing audit infrastructure for assignment and reassignment. Record `order.assign` for initial admin assignment and rider acceptance, and `order.reassign` for reassignment. Include the actor and before/after rider IDs using the existing audit entry shape; include the reassignment reason in the audit record.

The order mutation and its audit entry run in one MongoDB transaction with the same session. A transaction-unsupported topology fails the request explicitly; assignment never falls back to a non-transactional write. Local standalone MongoDB must be configured as a replica set, or use a transaction-capable Atlas/sharded deployment.

## 5. Rider accept and reject

### Accept

Implemented endpoint:

```http
POST /api/v1/rider/orders/:id/accept
Authorization: Bearer <rider-token>
```

The shared atomic claim changes a pending, unassigned order to `accepted`, assigns the authenticated rider, appends an accepted status-history entry, and records `order.assign`. The request body is a strict empty JSON object; the mutation returns `{ data: null }`.

An accept must only succeed for an active authenticated rider and an eligible order. The service must not trust a rider ID supplied by the client.

### Reject

Documented endpoint:

```http
POST /api/v1/rider/orders/:id/reject
Authorization: Bearer <rider-token>
```

Rejection records the authenticated rider in `rejectedByRiderIds`, leaves the order pending/unassigned, and hides it only for that rider. The implemented request is a strict empty JSON object and repeated rejection is idempotent. No rejection reason is persisted.

No canonical reject success response is defined. The service should return a success envelope only after a durable rejection has been recorded; repeated rejection behavior (idempotent success versus conflict) needs agreement.

## 6. Atomic assignment and race rules

### Rider acceptance

The atomic operation must condition the update on all eligibility facts stored on the order:

```text
_id = requested order
status = pending
riderId = null
current rider not recorded as rejected (once rejection persistence is approved)
```

One conditional `findOneAndUpdate` on the existing `OrderModel` must set `riderId`, set `status = accepted`, and append the accepted history entry together. Do not read, check in application memory, then save: two concurrent riders could both pass that check.

If the conditional update matches no document, architecture specifies `409 ORDER_ALREADY_TAKEN`. The response must not disclose customer data.

### Customer cancellation versus rider acceptance

The current customer cancellation service already uses a conditional update requiring `status = pending`; acceptance must use the same pending-state condition. Therefore only one operation can win:

- Cancellation wins: order becomes `cancelled`; accept no longer matches.
- Accept wins: order becomes `accepted` and assigned; customer cancellation no longer matches.

Current code returns `ORDER_NOT_CANCELLABLE` after a lost customer cancellation attempt. Architecture proposes `ORDER_ALREADY_TAKEN` for a lost rider acceptance. Any other error distinction should use existing project error conventions and be agreed with Uthkarsha.

### Admin assignment versus rider acceptance

Admin assignment and rider acceptance must call the same atomic assignment service, which conditions on `status = pending` and `riderId = null`. Exactly one may assign the order. The losing request receives HTTP 409 and refetches state.

### Reassignment races

Reassignment must condition on `expectedStatus` and `expectedRiderId` from the admin's current view. A stale rider ID returns HTTP 409. Reassignment is limited to `accepted` or `preparing`, preserves status, and cannot revive a cancelled or terminal order.

## 7. Assigned-rider access permissions

All rider endpoints must use `authenticate` and `authorize(Role.RIDER)`, which reloads the user and checks account status. Suspended accounts must be rejected by the existing authorization middleware.

For active/detail reads and status updates, the database query must include `riderId = authenticated rider ID`. A rider must not:

- Read another rider's assigned-order details.
- Change `riderId`, assign/reassign an order, or cancel an order through rider endpoints.
- Update status for an unassigned order or another rider's order.
- Skip a lifecycle transition or mutate a terminal order.
- View customer contact/address data before assignment.

For privacy, return not-found for an order that is not visible to the requesting rider if that matches the backend's error conventions.

## 8. Delivery transition matrix

The following matrix is the existing shared `ORDER_TRANSITIONS` contract. The “assigned rider” constraint comes from the architecture; the current schema helper checks actor role only and does not itself enforce order ownership.

| From | To | Shared allowed roles | Rider-specific condition |
|---|---|---|---|
| `pending` | `accepted` | rider, admin | Rider must win atomic claim; admin assignment uses same order state |
| `pending` | `cancelled` | customer, admin | Customer must own order; existing service currently allows only pending |
| `accepted` | `preparing` | admin, rider | Rider must be assigned |
| `accepted` | `cancelled` | admin | Admin only |
| `preparing` | `picked_up` | admin, rider | Rider must be assigned |
| `preparing` | `cancelled` | admin | Admin only |
| `picked_up` | `out_for_delivery` | admin, rider | Rider must be assigned |
| `out_for_delivery` | `delivered` | admin, rider | Rider must be assigned and payment must already be recorded as collected; COD collection API is still owned by KIR |
| `delivered` | — | none | Terminal |
| `cancelled` | — | none | Terminal |

Every successful rider status transition appends `statusHistory`. Rider transitions and assignment audit events are implemented; transition notifications are not.

The shared schema validates `{ status, expectedStatus, note? }`, with `note` limited to 240 characters. The rider status service conditionally matches the expected current status and assigned rider before changing the status.

## 9. API proposal and examples

The accept and status routes below are implemented. The other routes remain blocked or pending.

### Available list

```http
GET /api/v1/rider/orders/available
Authorization: Bearer <rider-token>
```

Response: see the exact `RiderAvailableOrderDto` fields in §2. No customer data is included.

### Accept

```http
POST /api/v1/rider/orders/64f000000000000000000001/accept
Authorization: Bearer <rider-token>
Content-Type: application/json

{}
```

The implemented accept and assignment mutations return the existing `{ data: null }` envelope; clients refetch their relevant list/detail data. No new assignment response DTO is introduced.

### Reject

```http
POST /api/v1/rider/orders/64f000000000000000000001/reject
Authorization: Bearer <rider-token>
Content-Type: application/json

{}
```

Response body and idempotent retry behavior require agreement. It must not include customer information.

### Admin assign/reassign

```http
PATCH /api/v1/admin/orders/64f000000000000000000001/assign
Authorization: Bearer <admin-token>
Content-Type: application/json

{
  "riderId": "64f000000000000000000020",
  "expectedStatus": "pending"
}
```

For reassignment, include `expectedRiderId` and a required 3–240 character `reason`, in addition to `riderId` and `expectedStatus`. The admin client refetches after success or a 409; no new assignment response DTO is approved.

### Assigned order status

Architecture endpoint:

```http
PATCH /api/v1/rider/orders/:id/status
Authorization: Bearer <rider-token>
Content-Type: application/json
```

The shared schema requires `status` and `expectedStatus`, with optional `note`:

```json
{
  "status": "picked_up",
  "expectedStatus": "preparing",
  "note": "Collected from outlet"
}
```

The assigned-rider endpoint must return only the agreed rider projection, never `OrderDto` wholesale. The assigned-rider response type and customer-contact fields have not been agreed.

## 10. Validation and expected tests

### Validation rules grounded in current shared schemas

- `status` must be a value from the existing `OrderStatus` enum.
- Shared status-update object is strict and accepts `status`, required `expectedStatus`, plus optional `note`.
- `note` is trimmed and limited to 240 characters.
- Cancellation reason, when supplied, is trimmed and limited to 3–240 characters.
- Monetary values in the canonical order model are integer LKR minor units.

### Proposed rider/admin validation

These are implementation requirements, not existing rider schemas:

- Authentication required; rider routes require active `Role.RIDER`; admin assignment requires active `Role.ADMIN`.
- Validate order and rider IDs as MongoDB ObjectIds.
- Do not accept rider identity from the rider's request body.
- Assignment target must exist, have an active account and be available. Do not zone-filter the admin rider picker.
- Initial assignment requires `expectedStatus = pending` and no current rider; it sets status to `accepted`.
- Reassignment requires `expectedStatus` of `accepted` or `preparing`, a matching `expectedRiderId`, and a trimmed 3–240 character reason. It preserves status and only changes the rider.
- Initial assignment does not require a reason.
- Assignment and rider acceptance use the same atomic service and return HTTP 409 for a competing claim. Reassignment returns HTTP 409 for a stale `expectedRiderId`.
- Record the existing audit events `order.assign` and `order.reassign`; do not create a second audit model or service.
- Reject only pending, unassigned orders. Its persistent record must be supported by an approved schema field before the route is implemented.
- Status mutation verifies the allowed transition and `riderId` ownership in the conditional service operation.
- Delivery completion additionally conditions on `payment.status = collected`, matching SHA-1's rule that rider delivery follows COD collection. This does not implement cash collection or reconciliation.
- Unknown request fields should be rejected, consistent with the shared strict schemas.

### Test scenarios required before marking SUB-1 complete

1. Available list contains pending, unassigned orders only.
2. Orders assigned to another rider are excluded.
3. Cancelled and non-pending orders are excluded.
4. A rider's rejected order is excluded once rejection persistence is implemented.
5. Available response includes only `RiderAvailableOrderDto` fields; serialized output contains no customer name, phone, address, room, landmark, instructions, or private order fields.
6. Non-rider, unauthenticated, and suspended accounts cannot access rider endpoints.
7. Two riders accept the same order concurrently; exactly one succeeds and the other receives `409 ORDER_ALREADY_TAKEN`.
8. Rider accept versus customer cancellation race has exactly one winning state.
9. Rider accept versus admin assignment race has exactly one winning assignment.
10. A rider cannot read or update another rider's assigned order.
11. A former rider loses access after reassignment.
12. Stale expected status or stale assigned-rider value cannot overwrite a newer update.
13. Invalid lifecycle transition, repeat update, and terminal-order update are rejected without duplicate history entries.
14. Rejection leaves the order pending and unassigned for other riders.

Use synthetic customer/test data; do not put real customer details in test output.

## 11. Unresolved decisions for team agreement

### Uthkarsha — UTH-1/UTH-2

1. Confirm whether `itemCount` means distinct line items or the sum of item quantities. The current implementation uses the sum of item quantities; it remains an owner decision.
3. Reconcile `toRiderOrderSummary` output with `RiderAvailableOrderDto`; confirm which representation the endpoint must return without expanding the shared type arbitrarily.
4. Approve an assigned-rider order projection. `OrderDto` includes `customerId` and `idempotencyKey` and must not be returned wholesale.
5. Decide whether an assigned rider may receive customer name/phone, which address components they may see, and when they become visible.
6. Confirm the shared status endpoint's stale-update behavior against UTH-3; the implementation now requires `expectedStatus` and performs a conditional update.
7. Confirm whether customer cancellation remains pending-only or must also enforce the architecture's cancellation time window.
8. KIR must provide the rider COD-collection API/contract and its payment-record semantics. Delivery completion now rejects orders whose canonical payment status is not `collected`; collection, partial/over-collection, corrections and reconciliation remain outside SUB-1.
9. Confirm rider eligibility and whether availability/zone filters apply to the available-order list.
10. Confirm repeat accept/reject and repeated status-update response behavior.

### Sharupan — SHA-1/SHA-3

The admin assignment decisions recorded in §4 and §10 are confirmed and are no longer open. The assignment response DTO remains intentionally unspecified; clients refetch the existing admin order detail after success or a 409.

Do not invent rejection persistence, assigned-rider contact/address fields, or COD collection rules. Keep those items blocked until their owners approve the corresponding contracts.
