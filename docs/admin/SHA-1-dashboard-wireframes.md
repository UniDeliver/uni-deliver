# SHA-1 · Admin dashboard wireframes

**Owner:** M. Sharupan · **Reviewer:** L.H.S.H. Dilrukshi · **Status:** Draft for team review

Low-fidelity sketches for the admin website pages owned by SHA-2/SHA-3. They sit inside Dilrukshi's admin shell
(sidebar + header from `admin/app/(dashboard)/layout.tsx`). Numbers use the worked example in
`SHA-1-report-metrics.md` §5. All money is shown as `LKR 1,234.00`.

Sidebar entries (to agree with Dilrukshi): **Overview · Orders · Reconciliation · Reports · Feedback** (Sharupan) and
Restaurants · Riders · Customers · Settings (Dilrukshi).

---

## 1. Overview (`/`)

Replaces the hard-coded KPI tiles ("Total Revenue", "+12% from yesterday", etc.).

```
┌──────────────────────────────────────────────────────────────────────────────────────────────┐
│ Operations overview                    Today · Mon 7 Dec 2026 (Asia/Colombo)  ● Live  [↻]    │
├──────────────────────────────────────────────────────────────────────────────────────────────┤
│ ┌ Orders today ─────┐ ┌ Delivered ─────────┐ ┌ Food value ───────┐ ┌ Delivery fees ─────┐    │
│ │ 4                 │ │ 3                  │ │ LKR 2,400.00      │ │ LKR 350.00         │    │
│ │ 1 cancelled (25%) │ │ median 35 min      │ │ owed to outlets   │ │ rider share 100%   │    │
│ └───────────────────┘ └────────────────────┘ └───────────────────┘ └────────────────────┘    │
│ ┌ COD collected ────┐ ┌ Waiting for rider ─┐ ┌ Open complaints ──┐                            │
│ │ LKR 2,750.00      │ │ 0                  │ │ 2  (1 high)       │                            │
│ │ ✓ reconciled      │ │ oldest –           │ │                   │                            │
│ └───────────────────┘ └────────────────────┘ └───────────────────┘                            │
├───────────────────────────────────────────────────────┬──────────────────────────────────────┤
│ Live orders (in progress)                 [View all →] │ Needs attention                      │
│ ─────────────────────────────────────────────────────  │ ──────────────────────────────────── │
│ UD-…0045  Campus Café   Hostel B   OUT_FOR_DELIVERY    │ ⚠ UD-…0045 out for delivery 22 min   │
│           Rider: Kasun  LKR 750.00  UNPAID   22 min ⚠  │ ⚠ FB-…0003 complaint · missing item  │
│                                                        │ ⚠ 1 reconciliation mismatch (12-06)  │
│ (empty state: "No orders in progress right now")       │                                      │
├───────────────────────────────────────────────────────┴──────────────────────────────────────┤
│ Orders by hour (placed)   ▁ ▁ ▂ ▅ ▇ ▃ ▂ ▁ ▄ ▂                                                   │
└──────────────────────────────────────────────────────────────────────────────────────────────┘
```

- Tiles come from `GET /admin/reports/summary?from=today&to=today` plus live counts.
- "Food value" is labelled *owed to outlets* so it is not read as income.
- The "✓ reconciled" line becomes "⚠ LKR 50.00 difference" linking to Reconciliation when totals disagree.

## 2. Orders (`/orders`)

```
┌──────────────────────────────────────────────────────────────────────────────────────────────┐
│ Orders                                                                                       │
│ [Search order no. / phone…]  Status [All ▾]  Payment [All ▾]  Rider [All ▾]  Date [Today ▾]    │
│ Chips: (Pending 0) (Active 1) (Delivered 3) (Cancelled 1)                                    │
├────────────┬───────┬──────────────┬──────────┬──────────────────┬─────────┬────────┬─────────┤
│ Order      │ Time  │ Outlet       │ Zone     │ Status           │ Payment │ Total  │ Rider   │
├────────────┼───────┼──────────────┼──────────┼──────────────────┼─────────┼────────┼─────────┤
│ UD-…0045   │ 19:00 │ Campus Café  │ Hostel B │ OUT_FOR_DELIVERY │ UNPAID  │ 750.00 │ Kasun   │
│ UD-…0044   │ 13:20 │ Rice & Curry │ Library  │ CANCELLED (cust) │ –       │ 600.00 │ –       │
│ UD-…0043   │ 13:05 │ Campus Café  │ Hostel A │ DELIVERED        │ COLLECT.│ 900.00 │ Nimal   │
│ …                                                                                            │
├──────────────────────────────────────────────────────────────────────────────────────────────┤
│ Showing 1–20 of 57                                                    [‹ Prev]  1 2 3  [Next ›] │
└──────────────────────────────────────────────────────────────────────────────────────────────┘
```

## 3. Order detail (`/orders/[id]`)

```
┌──────────────────────────────────────────────────────────────────────────────────────────────┐
│ ← Orders   UD-20261207-0045          [ OUT_FOR_DELIVERY ]  [ UNPAID ]                          │
├───────────────────────────────────────────────┬──────────────────────────────────────────────┤
│ Items (snapshot at order time)                │ Timeline                                     │
│  2 × Chicken kottu        LKR 600.00          │ ● 19:00 Placed (customer)                    │
│  1 × Iced coffee          LKR   0.00          │ ● 19:03 Accepted (rider Kasun)               │
│  ───────────────────────────────────          │ ● 19:10 Preparing (rider)                    │
│  Items subtotal           LKR 600.00          │ ● 19:28 Picked up (rider)                    │
│  Delivery fee (Hostel B)  LKR 150.00          │ ● 19:30 Out for delivery (rider)  22 min ⚠   │
│  Total (COD)              LKR 750.00          │                                              │
├───────────────────────────────────────────────┤ Payment                                      │
│ Customer  Ama P. · 07X XXX 1234               │  Expected LKR 750.00 · Not collected yet     │
│ Drop-off  Hostel B, Room 214 · "Call at gate" │                                              │
│ Rider     Kasun · 07X XXX 5678                │ Feedback                                     │
│                                               │  none                                        │
├───────────────────────────────────────────────┴──────────────────────────────────────────────┤
│ Actions:  [Reassign rider]  [Cancel order]          (only actions allowed for this status)    │
└──────────────────────────────────────────────────────────────────────────────────────────────┘
```

Action dialog (example: cancel):

```
┌ Cancel UD-20261207-0045? ───────────────────────────┐
│ The customer and rider will be notified.             │
│ Reason (required)                                    │
│ [Outlet closed early                              ]  │
│                              [Keep order] [Cancel ●] │
└──────────────────────────────────────────────────────┘
```

## 4. Reconciliation (`/reconciliation`)

```
┌──────────────────────────────────────────────────────────────────────────────────────────────┐
│ COD reconciliation             Date [6 Dec 2026 ▾]   Rider [All ▾]   State [All ▾]             │
│ Expected LKR 5,200.00 · Collected (net) LKR 5,150.00 · Difference −LKR 50.00 ⚠                 │
├─────────────┬──────────┬───────────┬───────────┬─────────────┬───────────┬────────┬──────────┤
│ Order       │ Rider    │ Expected  │ Collected │ Corrections │ Net       │ Diff.  │ State    │
├─────────────┼──────────┼───────────┼───────────┼─────────────┼───────────┼────────┼──────────┤
│ UD-…0031    │ Nimal    │ 900.00    │ 850.00    │ –           │ 850.00    │ −50.00 │ MISMATCH │ [Correct]
│ UD-…0030    │ Kasun    │ 1,350.00  │ 1,350.00  │ –           │ 1,350.00  │ 0.00   │ OK       │
│ UD-…0027    │ Kasun    │ 500.00    │ 450.00    │ +50.00      │ 500.00    │ 0.00   │ CORRECTED│ [History]
├─────────────┴──────────┴───────────┴───────────┴─────────────┴───────────┴────────┴──────────┤
│ Per rider:  Kasun 6 deliveries · expected 3,100.00 · net 3,100.00 ✓                           │
│             Nimal 4 deliveries · expected 2,100.00 · net 2,050.00 ⚠ −50.00                    │
└──────────────────────────────────────────────────────────────────────────────────────────────┘
```

Correction dialog:

```
┌ Correct payment · UD-20261206-0031 ──────────────────┐
│ Expected 900.00 · Currently collected 850.00          │
│ Type  (●) Adjust amount   ( ) Reverse collection      │
│ Amount  [+ 50.00 ]                                    │
│ Reason (required)                                     │
│ [Rider handed over extra LKR 50 at end of shift   ]   │
│ After this: net 900.00 · difference 0.00 ✓            │
│ The original record is kept. This change is audited.  │
│                             [Back] [Save correction]  │
└───────────────────────────────────────────────────────┘
```

## 5. Reports (`/reports`)

```
┌──────────────────────────────────────────────────────────────────────────────────────────────┐
│ Reports     Range [1 Dec – 7 Dec 2026 ▾]  (Asia/Colombo)                      [Export CSV]   │
├──────────────────────────────────────────────────────────────────────────────────────────────┤
│ Orders placed 57 · Delivered 49 · Cancelled 5 (8.8%)                                         │
│ Food value LKR 41,800.00 · Delivery fees LKR 6,150.00 · COD collected (net) LKR 47,950.00 ✓   │
│ Median delivery 37 min · On-time (≤45 min) 86%                                               │
├──────────────────────────────────────────────────────────────────────────────────────────────┤
│ Daily breakdown                                                                              │
│ Date    Placed Deliv. Canc.  Food value   Fees      COD (net)   Median  On-time              │
│ 12-07   4      3      1      2,400.00     350.00    2,750.00    35 min  100%                 │
│ 12-06   …                                                                                    │
├──────────────────────────────────────────────────────────────────────────────────────────────┤
│ Riders                                                                                       │
│ Rider   Delivered  Median time  On-time  Fees earned  Reassigned                             │
│ Kasun   21         34 min       90%      3,150.00     0                                      │
│ Nimal   18         40 min       78%      2,600.00     1                                      │
└──────────────────────────────────────────────────────────────────────────────────────────────┘
```

Empty range: every number shows `0` or `–` and the table says "No orders in this period".

## 6. Feedback (`/feedback`)

```
┌──────────────────────────────────────────────────────────────────────────────────────────────┐
│ Feedback & complaints   Status [Open + In review ▾]  Kind [All ▾]  Topic [All ▾]  Priority [▾] │
├──────────────┬────────┬───────────┬──────────────┬──────────┬────────────┬──────────┬────────┤
│ Ticket       │ Prio.  │ Kind      │ Topic        │ Order    │ Status     │ Age      │        │
├──────────────┼────────┼───────────┼──────────────┼──────────┼────────────┼──────────┼────────┤
│ FB-…0003     │ HIGH   │ complaint │ missing item │ UD-…0042 │ OPEN       │ 25 min   │ [Open] │
│ FB-…0002     │ normal │ complaint │ late deliv.  │ UD-…0039 │ IN_REVIEW  │ 3 h      │ [Open] │
│ FB-…0001     │ low    │ feedback  │ ★★★★☆        │ –        │ OPEN       │ 1 d      │ [Open] │
└──────────────┴────────┴───────────┴──────────────┴──────────┴────────────┴──────────┴────────┘
```

Ticket detail:

```
┌──────────────────────────────────────────────────────────────────────────────────────────────┐
│ ← Feedback   FB-20261207-0003  complaint · missing item     [OPEN]   Priority [High ▾]        │
│ Order UD-20261207-0042 →   Customer Ama P.   Submitted 13:45                                   │
├──────────────────────────────────────────────────────────────────────────────────────────────┤
│ Customer: "My order came without the iced coffee."                                           │
│ 🔒 Internal note (admin): Checked with outlet; item was missed.                               │
│ Admin → customer: "Sorry about that…"                                                        │
├──────────────────────────────────────────────────────────────────────────────────────────────┤
│ [Write a reply…                                              ]  ( ) Internal note  [Send]    │
│ [Mark in review]  [Resolve…]  [Dismiss…]                                                     │
└──────────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## States every page must handle

| State | Behaviour |
| --- | --- |
| Loading | Skeleton rows/tiles, no fake numbers |
| Empty | Clear message, filters still visible |
| Error | "Couldn't load … [Retry]"; keep the last good data visible with a "stale" label |
| Stale action (409) | Toast + automatic refetch of the record |
| Live disconnected | Banner "Live updates paused – refreshing every 30 s" |
| Fixture data (SHA-2) | Yellow "Sample data" banner until live services exist |
