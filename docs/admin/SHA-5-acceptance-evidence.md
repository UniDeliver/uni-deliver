# SHA-5 · Admin acceptance evidence

**Owner:** M. Sharupan · **Checked:** 2 January 2027, from `develop` at `1b9d6ec` plus the SHA-4 changes · **Status:** Draft. The service provider has not seen it yet.

Everything here ran on one local computer with a test database and a development sign-in. Nothing was checked on a deployed system.

## 1. What was checked

| Check | Result | Where |
| --- | --- | --- |
| Report totals at midnight (Asia/Colombo), at year end, with cancelled and unpaid orders | Pass | `backend/src/test/reports.api.test.ts` |
| One order through assign, reassign, delivery, cash, two corrections and a reversal: report, reconciliation, order page and audit log agree after each step | Pass | `backend/src/test/operations-journey.api.test.ts` |
| A cancelled order adds no money and is not in reconciliation | Pass | `operations-journey.api.test.ts` |
| A rider's share of the fee does not change when the setting changes later | Pass | `operations-journey.api.test.ts` |
| A complaint with the fields the mobile form sends reaches the admin, and the reply reaches the customer | Pass (API only, not on a phone) | `operations-journey.api.test.ts` |
| Admin routes refuse customers, riders, suspended admins and visitors | Pass | `backend/src/test/admin-access.api.test.ts` |
| Two admins acting on the same order or payment: the second gets a conflict | Pass | `admin-access.api.test.ts`, `operations-journey.api.test.ts` |
| Customers see only their own feedback | Pass | `backend/src/test/feedback.api.test.ts` |
| In a browser: a rider's collection and a correction from another session appear without a reload, a correction can be saved, and the order page shows both corrections | Pass | Run by hand-written script, not in the repository |

Totals: 140 backend tests and 6 admin tests passed. To repeat them, run `npm test` in `backend/` (needs MongoDB) and in `admin/`.

## 2. Cross-review of Uthkarsha's order and retry tests

Reviewed: `orders.api.test.ts` and `order-contract.unit.test.ts`. Extra cases were tried against the real API.

**Retries work.** The tests cover two requests at once with one key, and a changed basket with the same key. These also behaved correctly but have no test yet, so they are worth adding:

- a missing key, or one over 128 characters, returns 422
- two customers using the same key get separate orders
- a retry after the price changed or the item sold out returns the original order

**Problems found in checkout.** Each was reproduced on 2 January 2027:

| # | Problem | Seen | Owner |
| --- | --- | --- | --- |
| A | Checkout always charges LKR 100.00 delivery. `orderAdapters` still uses `fixtureDeliveryFeeAdapter`, not the fee service from KIR-2. | A zone set to LKR 150.00 was charged LKR 100.00 | Uthkarsha, Kirisshoban |
| B | Checkout ignores **Accepting orders** and the minimum order amount. | An order was accepted with ordering off and below the minimum | Uthkarsha, Kirisshoban |
| C | The two built-in demo menu items can be ordered even though they are not in the database. | Order created for a "Main Cafeteria" that does not exist | Uthkarsha, Saruhasan |
| D | New orders, customer cancellations and rider status changes send no live event, so the admin site shows them only at its next 30-second refresh. | No `emit` call in `orders.service.ts` | Uthkarsha, Kirisshoban |
| E | Every order is saved with the zone name "Campus", so orders cannot be told apart by zone. | `customerAddressAdapter` | Saruhasan, Uthkarsha |

A to C affect the money in reports: the report correctly adds up what was charged, but the amount charged is wrong.

## 3. Still open

| Blocker | Owner | Stops |
| --- | --- | --- |
| Checkout problems A, B and C above | Uthkarsha, Kirisshoban, Saruhasan | Real orders |
| Admin sign-in does not check the password | Dilrukshi (DIL-2) | Any deployment |
| `PATCH /admin/orders/:id/status` does not exist | Uthkarsha | Mark preparing, Advance status, Cancel order |
| **Settings & Fees** has no page | Dilrukshi | Changing fees from the admin site |
| Service provider walkthrough | Team | Acceptance |
| Decisions D1 to D5 in [SHA-1-report-metrics.md](SHA-1-report-metrics.md) | Team, service provider | Final report definitions |

## 4. Service provider walkthrough

To fill in with the service provider. Use the steps in [SHA-6-release-and-demo.md](SHA-6-release-and-demo.md).

| Workflow | Works for them? | What to change |
| --- | --- | --- |
| Watching orders | | |
| Assigning a rider | | |
| Answering feedback | | |
| Checking the cash | | |
| Reading and exporting reports | | |

Name and date:
