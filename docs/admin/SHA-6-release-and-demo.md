# SHA-6 · Admin release checklist and demo

**Owner:** M. Sharupan, with Dilrukshi for the release · **Status:** Draft written on 2 January 2027. **Nothing on this page has been done yet.**

Tick a box only after doing it on the released version, and write the date next to it.

## 1. Before the release

- [ ] The blockers in [SHA-5-acceptance-evidence.md](SHA-5-acceptance-evidence.md#3-still-open) are closed, or the team has accepted them in writing
- [ ] CI is green on the commit being released. Commit:
- [ ] Backend settings: `NODE_ENV=production`, `DEV_AUTH_BYPASS` not set, a long random `JWT_SECRET`, `CORS_ORIGINS` is the admin address, Firebase keys are set
- [ ] Admin build settings: `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_SOCKET_URL` point to the released backend
- [ ] `NEXT_PUBLIC_ORDERS_SOURCE` and `NEXT_PUBLIC_PAYMENTS_SOURCE` are not `fixture`
- [ ] The database has been backed up, and the backup has been restored once as a test
- [ ] The previous version is written down, so the team can go back to it. Version:

## 2. Smoke test on the released site

About one order, start to finish. Write the order number here:

- [ ] A wrong password is refused. A customer account cannot open the admin site.
- [ ] Overview loads and shows no "Sample data" label
- [ ] A new order from the mobile app appears in **Orders**
- [ ] Assign a rider. The rider sees the order.
- [ ] The rider collects the cash. The pop-up appears on the admin site.
- [ ] The rider completes the delivery. **Reconciliation** shows the order as **OK**.
- [ ] Add a correction of -50.00, then one of 50.00. The state goes to **Mismatch**, then **Corrected**.
- [ ] **Reports** for today matches the order: food value, delivery fee, COD collected
- [ ] Export a CSV and open it
- [ ] Send a complaint from the mobile app, reply to it, and see the reply on the phone
- [ ] Turn the admin computer's network off and on. The page catches up by itself.

If a step fails, write down the order number, the time and what you saw, and do not continue the release.

## 3. Operations demo (about 5 minutes)

Prepare: the admin site signed in, one rider **Available**, a customer phone and a rider phone.

| Step | Show | Say |
| --- | --- | --- |
| 1 | Overview | Today's numbers. Food value is owed to the outlets and is not our income. |
| 2 | Place an order on the customer phone, then open it in Orders | Prices are saved with the order, so later menu changes do not affect it |
| 3 | Assign rider | Only available riders are listed, and the action is recorded |
| 4 | Rider delivers and collects the cash | The admin page updates by itself |
| 5 | Reconciliation: add a correction | The original record stays. A reason is required. |
| 6 | Reports | The total follows the correction |
| 7 | Feedback: answer a complaint | The customer sees the reply, but never an internal note |

Until the order status service exists, do not demo **Mark preparing**, **Advance status** or **Cancel order** on the admin site.

A new order can take up to 30 seconds to appear. Click **Refresh** to show it at once.

## 4. Known issues at release

Copy what is still open from [SHA-5-acceptance-evidence.md](SHA-5-acceptance-evidence.md#3-still-open) and the issue table in [PROGRESS.md](../../PROGRESS.md), with an owner for each.

| Issue | Effect | Owner | Workaround |
| --- | --- | --- | --- |
| | | | |
