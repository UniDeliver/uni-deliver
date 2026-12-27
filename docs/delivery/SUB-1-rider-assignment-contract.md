# SUB-1 · Rider Assignment and Delivery Contract

**Owner:** H.M.C.B. Subasinghe  
**Reviewer:** R. Kirisshoban  
**Related owners:** H.K.A. Uthkarsha (orders/lifecycle), M. Sharupan (admin operations)  
**Status:** Design draft; proposed rules below require the approvals listed at the end.

This contract reuses the canonical `OrderModel`, `OrderStatus`, and shared order DTOs. It does not define a second order model or copy shared types. A documented API or proposal is not considered implemented until its route and service exist in the backend.

## 1. What exists today

### Implemented in code

- The canonical order aggregate is `backend/src/models/order.model.ts`. It stores `riderId`, `status`, `statusHistory`, item and pricing snapshots, a delivery-address snapshot, COD payment snapshot and cancellation record.
- `backend/src/modules/orders/orders.service.ts` creates customer orders and atomically cancels only orders that are still `pending` and owned by that customer. It does not implement rider assignment, acceptance, rejection, active-order listing, or rider status changes.
- `backend/src/modules/orders/orders.routes.ts` applies `authenticate` and `authorize(Role.CUSTOMER)` to its order routes. It is not a rider API.
- Shared types include `OrderDto` and `RiderAvailableOrderDto` in `packages/shared/src/types/order.types.ts`.
- Shared lifecycle roles and transitions are defined by `ORDER_TRANSITIONS` and `canTransitionOrderStatus` in `packages/shared/src/schemas/order.schema.ts`.
- Shared status-update validation accepts `status` and optional `note` (max 240 characters); it does not accept an `expectedStatus` field. The cancellation reason schema allows 3–240 characters.

### Documented, but not implemented

- `architecture.md` §7.5 lists rider available, accept, reject, active-order, status-update and collect-payment endpoints.
- `architecture.md` §8.4 lists `rejectedByRiderIds`, but that field is **not present** in the canonical model or shared order type.
- `architecture.md` §9 describes atomic acceptance and conditional status updates.
- `docs/admin/SHA-1-operations-and-reconciliation.md` §2 proposes admin assign/reassign request shapes and requires `expectedStatus`.

The proposals below use those documents as design inputs. They do not claim the endpoints, assignment rules or rejection storage are already available.

## 2. Rider available orders

### Endpoint

```http
GET /api/v1/rider/orders/available
Authorization: Bearer <rider-token>
```

The path and rider role are documented in `architecture.md` §7.5. The route and response implementation are pending.

### Eligibility rules

An order is eligible when it is pending and unassigned:

```text
status = pending
riderId = null
```

It must also be excluded if the current rider rejected it. That exclusion is specified by `architecture.md` §9, but cannot be implemented against the current `OrderModel` until Uthkarsha approves and adds the rejection persistence contract. Do not query or write an undocumented field.

Orders assigned to another rider are excluded because they no longer satisfy `riderId = null`. Cancelled and other non-pending orders are excluded because they no longer satisfy `status = pending`.

Zone filtering, sorting and pagination are not specified by the existing shared rider DTO or endpoint contract; do not add them without agreement.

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

### Proposed admin endpoints

SHA-1 specifies assignment through:

```http
PATCH /api/v1/admin/orders/:id/assign
Authorization: Bearer <admin-token>
Content-Type: application/json
```

Initial assignment proposal:

```json
{
  "riderId": "64f000000000000000000020",
  "expectedStatus": "pending"
}
```

SHA-1 proposes initial assignment only for `pending` orders without a rider. The shared lifecycle allows `pending -> accepted` by admin, and `architecture.md` describes admin assignment as an accept action. Whether assignment must set `status` to `accepted` immediately is still an owner decision.

Reassignment proposal:

```json
{
  "riderId": "64f000000000000000000021",
  "expectedStatus": "accepted",
  "reason": "Original rider became unavailable"
}
```

SHA-1 proposes reassignment from `accepted` or `preparing`, with a required reason. The backend endpoint does not exist. Reassignment must check the expected current status and current rider assignment, validate that the target rider is eligible, and record an auditable change. Whether it preserves status, returns the order to `pending`, or requires rider acknowledgement needs agreement.

SHA-1 also proposes `GET /api/v1/admin/riders?available=true` for a rider picker, but this SUB-1 document does not define a new rider-list DTO.

### Proposed assignment response

No canonical assignment response DTO or endpoint response is published. A response should confirm the current order ID, order number, status and assigned rider ID/name, or the admin client can refetch its existing admin order detail. The exact shape must be agreed before implementation; do not reuse the full customer `OrderDto` for an admin operation.

Sensitive assignment and reassignment should be auditable. SHA-1 names `order.assign` and `order.reassign`; confirm the audit payload and reason requirements with Sharupan.

## 5. Rider accept and reject

### Accept

Documented endpoint:

```http
POST /api/v1/rider/orders/:id/accept
Authorization: Bearer <rider-token>
```

The architecture's atomic claim changes a pending, unassigned order to `accepted`, assigns the current rider, and appends an accepted status-history entry. Request body and success response shape are not defined by the shared contract. Proposed request: an empty JSON object; order identity comes from the path and rider identity from the authenticated user.

An accept must only succeed for an active authenticated rider and an eligible order. The service must not trust a rider ID supplied by the client.

### Reject

Documented endpoint:

```http
POST /api/v1/rider/orders/:id/reject
Authorization: Bearer <rider-token>
```

Architecture proposes that rejection records the current rider in `rejectedByRiderIds`, leaves the order pending/unassigned, and hides it only for that rider. The field is absent from the model, so this behavior is blocked until the persistence contract is approved and implemented. No rejection reason or request body is specified.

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

Both operations must atomically require `status = pending` and `riderId = null`. Exactly one may assign the order. The losing request must receive a conflict and refetch state.

### Reassignment races

Reassignment must condition on the expected status and the rider currently assigned at the time the admin confirmed the action. This prevents a stale admin screen from overwriting a newer assignment. A reassignment cannot revive a cancelled or terminal order. Whether reassignment may occur after `picked_up` is unresolved; SHA-1 currently proposes it only from `accepted` or `preparing`.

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
| `out_for_delivery` | `delivered` | admin, rider | Rider must be assigned; COD condition unresolved |
| `delivered` | — | none | Terminal |
| `cancelled` | — | none | Terminal |

Every successful transition should append `statusHistory`. The order service currently implements customer cancellation history but does not implement the rider transitions, assignment audit, or transition notifications.

The shared schema currently validates `{ status, note? }`, with `note` limited to 240 characters. Architecture requires expected-current-status conditional updates; SHA-1 uses an `expectedStatus` request convention, but it is not currently part of `updateOrderStatusSchema`. The owners must agree on one request contract before implementation.

## 9. API proposal and examples

All routes below are documented/planned, not currently implemented.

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

Proposed success envelope, containing only the result needed to identify the accepted assignment:

```json
{
  "data": {
    "id": "64f000000000000000000001",
    "orderNo": "UD-20261225-0001",
    "status": "accepted",
    "riderId": "64f000000000000000000020"
  }
}
```

The response shape is a proposal pending agreement; it is not an existing shared DTO.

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

For reassignment, SHA-1's proposed payload adds `reason` and supplies the expected current status. Response should confirm assignment or require the admin client to refetch the existing admin order detail.

### Assigned order status

Architecture endpoint:

```http
PATCH /api/v1/rider/orders/:id/status
Authorization: Bearer <rider-token>
Content-Type: application/json
```

The existing shared schema provides `status` and optional `note`. Proposed stale-write-safe example (requires adding/approving `expectedStatus` in the shared request contract):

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
- Shared status-update object is strict and accepts only `status` plus optional `note`.
- `note` is trimmed and limited to 240 characters.
- Cancellation reason, when supplied, is trimmed and limited to 3–240 characters.
- Monetary values in the canonical order model are integer LKR minor units.

### Proposed rider/admin validation

These are implementation requirements, not existing rider schemas:

- Authentication required; rider routes require active `Role.RIDER`; admin assignment requires active `Role.ADMIN`.
- Validate order and rider IDs as MongoDB ObjectIds.
- Do not accept rider identity from the rider's request body.
- Assignment target must exist and be an eligible rider; active/available eligibility needs agreement.
- Assignment/reassignment must validate an expected current status. Reassignment reason follows SHA-1's required-reason proposal.
- Reject only pending, unassigned orders. Its persistent record must be supported by an approved schema field before the route is implemented.
- Status mutation must verify both allowed transition and `riderId` ownership in the same service operation.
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

1. Add and own persistence for `rejectedByRiderIds` on the existing `OrderModel`, or approve another existing-store design. The architecture currently mentions the field but the model does not contain it.
2. Confirm whether `itemCount` means distinct line items or the sum of item quantities.
3. Reconcile `toRiderOrderSummary` output with `RiderAvailableOrderDto`; confirm which representation the endpoint must return without expanding the shared type arbitrarily.
4. Approve an assigned-rider order projection. `OrderDto` includes `customerId` and `idempotencyKey` and must not be returned wholesale.
5. Decide whether an assigned rider may receive customer name/phone, which address components they may see, and when they become visible.
6. Confirm `expectedStatus` in rider status requests and in the shared schema; current schema does not include it.
7. Confirm whether customer cancellation remains pending-only or must also enforce the architecture's cancellation time window.
8. Confirm the condition for `delivered` versus COD collection. The shared schema permits the transition; architecture says collection is required; UTH-1 says COD is recorded separately.
9. Confirm rider eligibility and whether availability/zone filters apply to the available-order list.
10. Confirm repeat accept/reject and repeated status-update response behavior.

### Sharupan — SHA-1/SHA-3

1. Confirm admin assignment's exact status effect: pending-to-accepted immediately, or assigned-pending until rider acknowledgement.
2. Confirm reassign eligibility and whether status is preserved or reset; SHA-1 proposes reassignment only from `accepted` or `preparing`.
3. Confirm required reassignment reason, audit fields/action names and admin success response/refetch behavior.
4. Confirm eligible rider criteria for the admin picker (`active`, `available/online`, zone, active-delivery count).
5. Confirm whether admin assignment and rider acceptance call the same atomic assignment service and use the same conflict response.

Until these decisions are recorded, implement only behavior already represented by the canonical model and shared contract; do not invent schema fields, response DTOs, status transitions, or rider-visible customer data.
