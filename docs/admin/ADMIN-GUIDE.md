# Admin guide

How to use the Uni Deliver admin website day to day.

**Owner:** M. Sharupan (SHA-5) · **Status:** Draft, last checked against the code on 2 January 2027

All times and dates are Sri Lanka time (Asia/Colombo). All money is in LKR. Customers pay cash on delivery (COD).

## What is not ready yet

| Part | Today | Waiting for |
| --- | --- | --- |
| Sign-in | The password is **not checked**. Works in development only. | DIL-2 |
| Order buttons **Mark preparing**, **Advance status** and **Cancel order** | Shown but switched off | Status changes: UTH |
| Settings & Fees | The menu link opens a "not found" page | DIL |

Update this table when a part is ready.

---

## 1. Sign in and sign out

1. Open the admin website. On your own computer it is <http://localhost:3000>. [SETUP.md](../../SETUP.md) explains how to start it.
2. Enter your admin email and password, then click **Sign in**.
3. To leave, click **Sign out** at the bottom of the menu.

The browser remembers your sign-in, so the dashboard may open straight away next time. Only admin accounts can sign in.

## 2. Overview

Start here. The numbers are for today, except **In progress** and **Open complaints**, which count everything open right now.

| Tile | Meaning |
| --- | --- |
| Orders today | Orders placed today, and how many were cancelled |
| Delivered | Orders delivered today, and the middle (median) delivery time |
| Food value | Price of the food delivered. This is owed to the outlets. **It is not our income.** |
| Delivery fees | Fees on delivered orders, and the platform's share |
| COD collected | Cash riders recorded. A ⚠ means it does not match the delivered orders. |
| In progress | Orders not finished yet, and how many are waiting for a rider |
| Open complaints | Complaints that are open or in review |
| On time | Share of deliveries finished within 45 minutes of the order being placed |

- **Live orders in progress:** click an order to open it.
- **Needs attention:** slow orders, high-priority complaints and cash that does not match. Check this list first.
- **Orders placed today, by hour:** shows the busy hours. Point at a bar for the number, or open **Show as table**.

The page refreshes every 30 seconds while its browser tab is open. **Refresh** updates it at once.

### Live updates

Overview, Orders and Reconciliation also update at once when a rider is assigned, cash is collected or a payment is corrected. For cash and corrections, a small message appears at the bottom right for 10 seconds. Click **Open** to see the order. New orders, cancellations and a rider's progress can take up to 30 seconds to appear.

## 3. Orders

### Find an order

- Search by order number or customer name.
- Use the buttons at the top (**In progress**, **Waiting for rider**, …) and the **Payment**, **Rider** and **Placed** filters. They work together.
- Click a row to open the order.

### Slow orders

**In status** shows how long an order has been at its current step. Slow orders get a ⚠:

| Step | Warning after | Alert after |
| --- | --- | --- |
| Pending, no rider yet | 5 min | 10 min |
| Accepted | 20 min | 30 min |
| Preparing | 20 min | 30 min |
| Picked up | 20 min | 35 min |
| Out for delivery | 20 min | 35 min |

### Order page

It shows the items and prices as they were when the order was placed, the customer and drop-off, the rider, a timeline, the payment and any feedback tickets. Phone numbers are partly hidden.

Delivery and payment have **separate** labels: an order can be on its way and still unpaid.

### Actions

> **Assign rider** and **Reassign rider** work. The others are switched off until their backend is ready. The order page says which ones are not available.

| Button | When you see it | What it does |
| --- | --- | --- |
| Assign rider | Pending, no rider | You choose an available rider. The order becomes accepted. |
| Reassign rider | Accepted or preparing | Gives the order to another rider. Needs a reason. |
| Mark preparing | Accepted | The outlet has started the food |
| Advance status | Preparing or picked up | Moves the order to the next step. Needs a reason. |
| Cancel order | Pending, accepted or preparing | Cancels the order. Needs a reason. |

If you see **"This order changed. The latest state has been loaded."**, someone else changed the order first. Nothing you did was saved. Check the order and try again if it is still needed.

If you see **"That rider is no longer available. Choose another rider."**, the rider went offline while you were choosing. The order has not changed.

An admin cannot mark an order as delivered. That happens when the rider completes the delivery.

## 4. Reconciliation

Use it at the end of the day to check the cash from each rider.

1. Choose the dates, and a rider if you want.
2. Look at **Difference**. Zero means the cash matches.
3. Check every order marked **Mismatch** or **Unpaid**.
4. **Cash per rider** shows how much each rider should hand over.

| State | Meaning |
| --- | --- |
| OK | The cash matches the order total |
| Mismatch | Too little or too much was recorded |
| Unpaid | Delivered, but no cash is recorded |
| Corrected | An admin fixed the amount, and it now matches |

**To correct an amount:** click **Correct**, then choose **Adjust amount** (for example `50.00` or `-50.00`) or **Reverse collection**. Write a reason of at least 10 characters and check the result shown before you save. The original record is always kept. **History** and the order page show every correction.

If someone else corrected the payment first, yours is not saved and the latest amount is loaded. Check it before you try again.

## 5. Riders

- **Add a rider:** click **+ Add Rider** and enter the name, phone (like `+94771234567`) and vehicle number. The password is optional. Without one, the rider uses "Forgot password" in the mobile app.
- **Suspend:** the rider can no longer use the app. **Activate** turns the account back on. Before you suspend a rider, check on the Orders page that they have no order in progress.
- **Available / Offline** shows whether the rider is taking orders.

Riders cannot sign up by themselves.

## 6. Customers

Search by name, email, phone or drop-off point. **Suspend** stops a customer from using the app, and **Activate** allows it again. There is no confirmation question, so check the name before you click.

## 7. Reports

1. Choose **Today**, **Last 7 days**, **Last 30 days** or your own dates (up to 92 days).
2. Read the totals, the **Daily breakdown** and the **Riders** table.
3. Click **Export CSV** on a table to save it for Excel or Google Sheets.

An order counts on the day each thing happened. An order placed at 23:50 and delivered at 00:25 is *placed* on the first day and *delivered* on the next.

Exports contain no customer names or phone numbers. Each export is recorded in the audit log. How every number is calculated: [SHA-1-report-metrics.md](SHA-1-report-metrics.md).

## 8. Feedback and complaints

The list shows the highest priority first, then the oldest. Payment, missing item and rider behaviour complaints start as high priority.

1. Open a ticket and click **Mark in review**, so others know you are handling it.
2. Write to the customer and click **Send reply**. For a note only admins can see, tick **Internal note** first.
3. Click **Resolve…** and write what was done.
4. Later, click **Close**. Closed tickets cannot be opened again.

- **Dismiss…** is for spam, duplicates or things we do not handle. It needs a reason and cannot be undone.
- A customer can reopen a resolved ticket by replying within 7 days.
- You can change the priority at the top of the ticket.

---

## Daily checklist

**Start of the day**
- [ ] Overview: check **Needs attention**
- [ ] Riders: enough riders are **Available**
- [ ] Feedback: open high-priority complaints first

**During the day**
- [ ] Orders: look for ⚠, especially under **Waiting for rider**

**End of the day**
- [ ] Orders: nothing is left in progress
- [ ] Reconciliation: check each rider's cash
- [ ] Reports: check today's totals and export them if needed

## If something goes wrong

| You see | What to do |
| --- | --- |
| "Couldn't load …" | Click **Retry**. If it stays, check that the backend is running. |
| "Couldn't refresh. Showing data from …" | The numbers are old. The page keeps trying by itself. |
| "Access denied: Administrator privileges required." | The account is not an admin account |
| "Sample data" | Nothing on that part of the page is real |
| A button is grey | That action is not available yet, or something required is missing |
