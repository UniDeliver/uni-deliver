# SHA-1 · Customer feedback and complaint contract

**Owner:** M. Sharupan (service) · **Consumer:** H.K.A. Uthkarsha (customer form, UTH-4) · **Reviewer:** L.H.S.H. Dilrukshi
**Status:** Draft for team review · **Shared code:** `packages/shared/src/schemas/feedback.schema.ts`

This replaces the minimal draft in `architecture.md` §8.6 (`status: open | resolved`, one admin note). Customers need to
see a reply, admins need a queue with priorities, and every change must be audited.

---

## 1. Flow

```
Customer (mobile)                         Admin (website)
──────────────────                        ───────────────
Order detail / Help screen
  └─ "Report a problem" or "Give feedback"
        │ POST /feedback
        ▼
     [OPEN] ───────────────────────────►  Feedback queue (newest / highest priority first)
        │                                   │ admin opens item
        │                                   ▼
        │                                [IN_REVIEW]  ── admin sets priority, adds internal notes
        │                                   │
        │   ◄── customer-visible reply ─────┤ POST /admin/feedback/:id/responses
        │   customer may add a follow-up ──►│ POST /feedback/:id/messages (re-opens if RESOLVED)
        │                                   ▼
        │                                [RESOLVED]  ── resolution summary required
        │                                   │ no customer follow-up for 7 days, or admin closes
        ▼                                   ▼
  Customer sees status + replies         [CLOSED]  (terminal)

  Spam / duplicate / out of scope ──► [DISMISSED] (terminal, reason required)
```

### Status transitions

| From | To | Who | Condition |
| --- | --- | --- | --- |
| `open` | `in_review` | admin | – |
| `open`, `in_review` | `resolved` | admin | `resolutionSummary` required |
| `open`, `in_review` | `dismissed` | admin | `reason` required |
| `resolved` | `in_review` | customer (follow-up message) or admin | Within 7 days of resolution |
| `resolved` | `closed` | admin, or automatic after 7 days | – |
| `closed`, `dismissed` | – | – | Terminal |

Any other transition returns `409 INVALID_FEEDBACK_TRANSITION`. Every transition is appended to `statusHistory` and
written to `auditLogs` (`action: 'feedback.status.update'`).

---

## 2. Data model (`feedback` collection)

```ts
{
  _id: ObjectId,
  ticketNo: string,              // "FB-20261207-0003", unique, shown to customer and admin
  customerId: ObjectId,
  orderId?: ObjectId,            // optional; must belong to customerId
  orderNo?: string,              // snapshot for display
  kind: 'complaint' | 'feedback' | 'suggestion',
  topic: 'late_delivery' | 'missing_item' | 'wrong_item' | 'food_quality'
       | 'rider_behaviour' | 'payment' | 'app_problem' | 'other',
  rating?: 1 | 2 | 3 | 4 | 5,    // only for kind = 'feedback'
  message: string,               // 10–1000 chars, trimmed
  status: 'open' | 'in_review' | 'resolved' | 'closed' | 'dismissed',
  priority: 'low' | 'normal' | 'high',          // set by server/admin, never by customer
  thread: [{
    byRole: 'customer' | 'admin',
    byUserId: ObjectId,
    message: string,             // 1–1000 chars
    visibleToCustomer: boolean,  // false = internal admin note
    at: Date
  }],
  statusHistory: [{ status, at: Date, byUserId: ObjectId, byRole, note?: string }],
  resolutionSummary?: string,
  resolvedAt?: Date,
  createdAt: Date,
  updatedAt: Date
}
// Indexes:
//   { customerId: 1, createdAt: -1 }
//   { status: 1, priority: -1, createdAt: 1 }   ← admin queue
//   { orderId: 1 }
//   { ticketNo: 1 } unique
```

**Default priority** (server rule, admin can change): `high` for complaints with topic `payment`, `missing_item` or
`rider_behaviour`; `normal` for other complaints; `low` for feedback and suggestions.

---

## 3. Endpoints (`/api/v1`)

All responses use the standard `{ data, meta }` / `{ error }` envelope from `architecture.md` §7.4.

| # | Method | Path | Role | Purpose |
| --- | --- | --- | --- | --- |
| F1 | POST | `/feedback` | customer | Submit feedback or a complaint |
| F2 | GET | `/feedback/mine?page=&limit=` | customer | List own items (newest first) |
| F3 | GET | `/feedback/:id` | customer (owner), admin | Detail. Customers never see internal notes. |
| F4 | POST | `/feedback/:id/messages` | customer (owner) | Add a follow-up |
| F5 | GET | `/admin/feedback?status=&kind=&topic=&priority=&orderNo=&from=&to=&page=&limit=` | admin | Queue |
| F6 | PATCH | `/admin/feedback/:id` | admin | Change status and/or priority |
| F7 | POST | `/admin/feedback/:id/responses` | admin | Reply to customer or add internal note |

### F1 `POST /feedback`

Request:

```json
{
  "kind": "complaint",
  "topic": "missing_item",
  "orderId": "6754a1f0c2b9e1a2b3c4d5e6",
  "message": "My order came without the iced coffee."
}
```

Response `201`:

```json
{
  "data": {
    "id": "6754b2a1c2b9e1a2b3c4d5f0",
    "ticketNo": "FB-20261207-0003",
    "kind": "complaint",
    "topic": "missing_item",
    "orderId": "6754a1f0c2b9e1a2b3c4d5e6",
    "orderNo": "UD-20261207-0042",
    "status": "open",
    "createdAt": "2026-12-07T08:15:00.000Z"
  }
}
```

Rules:
- `orderId`, if given, must belong to the caller. Otherwise `404 ORDER_NOT_FOUND` (do not reveal that it exists).
- `rating` is accepted only when `kind = feedback`; otherwise `422 VALIDATION_ERROR`.
- One complaint **per order per topic** while it is not `closed`/`dismissed`: a second one returns
  `409 FEEDBACK_ALREADY_OPEN` with the existing `ticketNo` in `details`.
- Rate limit: 5 submissions per customer per day → `429 RATE_LIMITED`.
- Fields such as `status`, `priority`, `customerId` in the body are ignored.

### F3 `GET /feedback/:id` (customer view)

```json
{
  "data": {
    "id": "6754b2a1c2b9e1a2b3c4d5f0",
    "ticketNo": "FB-20261207-0003",
    "kind": "complaint",
    "topic": "missing_item",
    "orderNo": "UD-20261207-0042",
    "status": "resolved",
    "message": "My order came without the iced coffee.",
    "thread": [
      { "byRole": "admin", "message": "Sorry about that. We have refunded LKR 450 in cash with your next order.", "at": "2026-12-07T09:02:00.000Z" }
    ],
    "resolutionSummary": "Missing item confirmed with outlet.",
    "createdAt": "2026-12-07T08:15:00.000Z",
    "updatedAt": "2026-12-07T09:02:00.000Z"
  }
}
```

Thread entries with `visibleToCustomer: false` and the admin's user ID are removed for customers. A customer asking for
another customer's item gets `404 FEEDBACK_NOT_FOUND`, never `403`, so IDs cannot be probed.

### F6 `PATCH /admin/feedback/:id`

```json
{ "status": "resolved", "resolutionSummary": "Missing item confirmed with outlet.", "expectedStatus": "in_review" }
```

- `expectedStatus` gives optimistic concurrency: if another admin changed it first → `409 FEEDBACK_STALE`.
- `priority` may be sent alone to re-prioritise.

### F7 `POST /admin/feedback/:id/responses`

```json
{ "message": "Checked with the outlet; item was missed.", "visibleToCustomer": false }
```

A customer-visible reply on an `open` item moves it to `in_review` automatically. Replies trigger a push notification to
the customer through Kirisshoban's notification service (`type: 'feedback.reply'`, `feedbackId`).

---

## 4. Errors

| Code | HTTP | When |
| --- | --- | --- |
| `VALIDATION_ERROR` | 422 | Body/query fails the shared zod schema |
| `UNAUTHENTICATED` | 401 | Missing or invalid token |
| `FORBIDDEN` | 403 | Wrong role (e.g. rider calls F1, customer calls F5) |
| `ACCOUNT_SUSPENDED` | 403 | Suspended account |
| `ORDER_NOT_FOUND` | 404 | `orderId` missing or not the caller's |
| `FEEDBACK_NOT_FOUND` | 404 | Unknown ID, or another customer's item |
| `FEEDBACK_ALREADY_OPEN` | 409 | Duplicate complaint for same order + topic |
| `INVALID_FEEDBACK_TRANSITION` | 409 | Transition not in §1 table |
| `FEEDBACK_STALE` | 409 | `expectedStatus` does not match |
| `FEEDBACK_CLOSED` | 409 | Follow-up on a `closed`/`dismissed` item, or on `resolved` after 7 days |
| `RATE_LIMITED` | 429 | More than 5 submissions in a day |

---

## 5. Permissions summary

| Action | Customer | Rider | Admin |
| --- | --- | --- | --- |
| Submit | Own, optional own order | ✗ | ✗ |
| Read | Own only, no internal notes | ✗ | All |
| Follow-up | Own, not closed/dismissed | ✗ | – |
| Reply / internal note | ✗ | ✗ | ✓ |
| Change status / priority | ✗ | ✗ | ✓ (audited) |

Riders are out of scope for v1 feedback. Complaints about a rider reach the admin, who follows up offline.

---

## 6. Customer form (for UTH-4)

- Entry points: order detail screen ("Report a problem", pre-fills `orderId`) and profile/help ("Send feedback").
- Fields: kind (segmented), topic (picker; hidden for suggestions → `other`), rating (feedback only), message.
- After submit: show `ticketNo` and a "My requests" list from F2 with status chips.
- Logging must not include message text (may contain personal details).

## 7. Open decisions

| # | Question | Proposal |
| --- | --- | --- |
| F-D1 | Auto-close resolved items after 7 days? | Yes, via a daily job (SHA-3). |
| F-D2 | Can customers attach photos (e.g. wrong item)? | Not in v1; depends on Dilrukshi's image-storage decision. |
| F-D3 | Compensation (refund on next order) | Recorded only as text in v1; no money movement. |
