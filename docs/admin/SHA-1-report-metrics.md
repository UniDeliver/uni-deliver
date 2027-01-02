# SHA-1 · Admin report metric definitions

**Task:** SHA-1 Admin operations, reports, feedback and reconciliation contracts
**Owner:** M. Sharupan · **Reviewer:** L.H.S.H. Dilrukshi
**Status:** Draft for team review · **Depends on:** UTH-1 (order schema), KIR-1 (fee/COD contract)

This document fixes what every number on the admin dashboard and reports page means, which records it is calculated from,
and how a "day" is defined. Every metric is computed on the **server** from authoritative records (`orders`, and later
Kirisshoban's payment/correction records). The admin website never adds money up itself.

---

## 1. Ground rules

| Rule | Decision |
| --- | --- |
| Money unit | Integer **LKR cents** (minor units), same as `architecture.md` §8. `LKR 1,250.00 = 125000`. Formatting to rupees happens only in the UI. |
| Price source | Always the **snapshot** stored on the order (`pricing.itemsSubtotal`, `pricing.deliveryFee`, `pricing.total`). Never re-read current menu prices or zone fees. |
| Service timezone | `Asia/Colombo` (UTC+05:30, no daylight saving). Taken from `settings.serviceHours.timezone`. |
| Report day | `[00:00, 24:00)` local time. In UTC a day `D` runs from `D-1 18:30:00Z` (inclusive) to `D 18:30:00Z` (exclusive). |
| Date range | `from` and `to` are local calendar dates (`YYYY-MM-DD`), both inclusive. Maximum range 92 days. |
| Food cash is not revenue | Cash collected for food is owed to the outlet. It is **never** reported as platform revenue. |
| Delivered ≠ paid | "Delivered" and "COD collected" are separate states and separate metrics. |

---

## 2. Which date each metric uses

An order moves through several timestamps. Each metric uses exactly one of them, so an order that crosses midnight is
counted on a predictable day.

| Basis | Field | Used for |
| --- | --- | --- |
| Placed date | `placedAt` | Order counts (demand) |
| Delivered date | `deliveredAt` | Food value, delivery fees, delivery performance |
| Cancelled date | `cancellation.at` | Cancellation counts |
| Collected date | `payment.collectedAt` (net of corrections) | COD collected |

---

## 3. Metric definitions

### 3.1 Order volume

| Metric | Definition |
| --- | --- |
| **Orders placed** | Count of orders with `placedAt` in range, any status. |
| **Orders delivered** | Count of orders with `status = delivered` and `deliveredAt` in range. |
| **Orders cancelled** | Count of orders with `status = cancelled` and `cancellation.at` in range. Split by `cancellation.byRole` (customer / admin). |
| **Orders in progress** (live only) | Count of orders currently in `pending`, `accepted`, `preparing`, `picked_up` or `out_for_delivery`. A live snapshot, not a date-range metric. |
| **Waiting for a rider** (live only) | Count of `pending` orders with `riderId = null`, plus the age of the oldest one. |
| **Cancellation rate** | `orders cancelled ÷ orders placed` for the same range, shown as a percentage. |

### 3.2 Money

| Metric | Definition | Notes |
| --- | --- | --- |
| **Gross food value (GFV)** | Σ `pricing.itemsSubtotal` of orders delivered in range. | Money owed to outlets. Not platform revenue. |
| **Delivery fees charged** | Σ `pricing.deliveryFee` of orders delivered in range. | The only income the platform earns in v1. |
| **Rider share of fees** | Σ `round(deliveryFee × riderEarningPercentOfFee ÷ 100)` per order, using the percentage saved with the COD payment when the cash was collected. Orders with no payment yet use the default (100%). | Formula owned by Kirisshoban (KIR-1). Rounded per order, half-up, to the cent. |
| **Platform fee income** | `Delivery fees charged − Rider share of fees`. | With the current default of 100% this is 0. Confirm with the service provider. |
| **COD collected** | Σ net collected amount with collection date in range, after applying admin corrections. | Comes from Kirisshoban's payment service. |
| **COD outstanding** | Σ `pricing.total` of delivered orders whose payment is not collected. | Should always be 0 if the rule "delivered requires collected" (`architecture.md` §9) stays. Kept as a safety check. |
| **Average order value** | `(GFV + delivery fees charged) ÷ orders delivered`. | Empty range shows "–", never divide by zero. |

**Revenue wording:** the UI never shows a tile called "Revenue". It shows **"Delivery fees"** and, if the team keeps a
platform share, **"Platform fee income"**. This replaces the current hard-coded "Total Revenue" tile.

### 3.3 Delivery performance

All durations are taken from `statusHistory` timestamps of orders delivered in range.

| Metric | Definition |
| --- | --- |
| **Time to accept** | `accepted.at − placedAt`, median and 90th percentile, in minutes. |
| **Delivery time** | `deliveredAt − placedAt`, median and 90th percentile. |
| **On-time rate** | % of delivered orders with delivery time ≤ target. Target proposed: **45 minutes** (decision needed, §6). |
| **Orders per rider** | Delivered count grouped by `riderId`, with each rider's median delivery time. |
| **Reassignments** | Count of times an admin gave an order to another rider in range: `order.reassign` entries in `auditLogs`, by their `at` time. The first assignment is not counted. |

Medians are used instead of averages so one very late order does not hide normal performance.

### 3.4 Customer feedback (from the feedback service, see `SHA-1-feedback-contract.md`)

| Metric | Definition |
| --- | --- |
| **Open complaints** | Live count with status `open` or `in_review`. |
| **New feedback** | Count created in range, split by category. |
| **Median time to resolve** | `resolvedAt − createdAt` for items resolved in range. |

---

## 4. Reconciliation check

For every delivered order whose payment is collected and not corrected, the following must hold:

```
amountCollected = pricing.total = pricing.itemsSubtotal + pricing.deliveryFee
```

So for any range, on orders that are both delivered and collected in that range:

```
COD collected = Gross food value + Delivery fees charged
```

Any order where this fails is listed on the reconciliation screen as a **mismatch** (see
`SHA-1-operations-and-reconciliation.md`). The report also shows the totals side by side so an admin can see a difference
at a glance.

---

## 5. Worked example

Seed data for testing SHA-3/SHA-5. Report date: **2026-12-07 (Asia/Colombo)**. Rider share setting: 100%.

| Order | Placed (local) | Final state (local) | Items subtotal | Fee | Total | Payment |
| --- | --- | --- | --- | --- | --- | --- |
| UD-A | 12-07 12:10 | delivered 12:48 | 120000 | 15000 | 135000 | collected 135000 at 12:47 |
| UD-B | 12-07 13:05 | delivered 13:40 | 80000 | 10000 | 90000 | collected 90000 at 13:39 |
| UD-C | 12-07 13:20 | cancelled 13:22 by customer | 50000 | 10000 | 60000 | – |
| UD-D | 12-07 19:00 | out_for_delivery (still open) | 60000 | 15000 | 75000 | unpaid |
| UD-E | **12-06** 23:50 | delivered **12-07** 00:25 | 40000 | 10000 | 50000 | collected 50000 at 00:24 |

Expected report for 2026-12-07:

| Metric | Value | Working |
| --- | --- | --- |
| Orders placed | **4** | A, B, C, D (E was placed on 12-06) |
| Orders delivered | **3** | A, B, E |
| Orders cancelled | **1** (customer 1, admin 0) | C |
| Orders in progress (live) | **1** | D |
| Cancellation rate | **25%** | 1 ÷ 4 |
| Gross food value | **LKR 2,400.00** (240000) | 120000 + 80000 + 40000 |
| Delivery fees charged | **LKR 350.00** (35000) | 15000 + 10000 + 10000 |
| Rider share / Platform fee income | **LKR 350.00 / LKR 0.00** | 100% of fees to riders |
| COD collected | **LKR 2,750.00** (275000) | 135000 + 90000 + 50000 |
| Reconciliation | **OK** | 240000 + 35000 = 275000 |
| Average order value | **LKR 916.67** | 275000 ÷ 3 = 91666.67 → shown rounded |
| Delivery time (median) | **35 min** | A 38, B 35, E 35 → sorted 35, 35, 38 → median 35. The test must not return the mean (36). |
| On-time rate (45 min) | **100%** | All three ≤ 45 min |

The same dataset for **2026-12-06** must give: orders placed 1 (E), orders delivered 0, GFV 0, fees 0, COD collected 0.
This proves the midnight boundary is handled.

**Correction case:** if UD-B was first recorded as collected 85000 and an admin correction later adds +5000 with a reason,
COD collected for the day is still 275000 (net), and UD-B shows a "corrected" badge with the audit trail.

---

## 6. Decisions needed from the team

| # | Question | Proposed answer | Ask |
| --- | --- | --- | --- |
| D1 | `architecture.md` §11.3 says "revenue = Σ pricing.total". This conflicts with the guide ("never count food cash as platform revenue"). | Replace with the definitions in §3.2 of this document. | Saruhasan (architecture owner) |
| D2 | Must COD be collected before an order can become `delivered` (`architecture.md` §9)? The guide expects "unpaid delivered orders" to be possible. | Keep the rule, but still report "COD outstanding" as a safety check. | Kirisshoban, Subasinghe |
| D3 | Rider share of the delivery fee. | Keep `riderEarningPercentOfFee`, snapshot it on the order at delivery. | Kirisshoban, service provider |
| D4 | On-time target. | 45 minutes from placement. | Service provider |
| D5 | Day boundary for services open past midnight. | Calendar day in Asia/Colombo, no "business day" offset. | Team |
