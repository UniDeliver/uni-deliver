# KIR-1 · Realtime Notifications (Socket.IO & FCM) Contract & Provider Setup Feasibility

- **Owner:** R. Kirisshoban
- **Reviewer:** H.M.C.B. Subasinghe
- **Related owners:** T. Saruhasan (Expo mobile config, push-token registration & password reset, `SAR-2`/`SAR-4`), H.K.A. Uthkarsha (order lifecycle triggers, `UTH-3`/`UTH-4`), H.M.C.B. Subasinghe (rider alerts, `SUB-3`/`SUB-4`), M. Sharupan (admin dashboard realtime alerts, `SHA-3`/`SHA-4`)
- **Status:** Ready for team & partner review (completes notification events & provider feasibility slice of `KIR-1`)
- **Shared Package File:** `packages/shared/src/schemas/notification.schema.ts` (exported from `packages/shared/src/index.ts`)
- **Verification Test:** `cd backend && npx tsx --test src/test/notification-contract.unit.test.ts`

---

## 1. Socket.IO Realtime Events Contract

### 1.1 Handshake Authentication & Room Authorization

- Clients connect to the backend Socket.IO server with `auth: { token }` (either backend session JWT or Firebase ID token for admin).
- During the handshake, the server verifies the token using the **exact same verification and MongoDB user lookup** as the REST `authenticate` middleware:
  - Invalid or expired token → reject connection with `UNAUTHENTICATED`.
  - Suspended account (`status !== 'active'`) → reject connection with `ACCOUNT_SUSPENDED`.
- **Server-assigned rooms only** (clients cannot pass arbitrary room names or subscribe to another user's room):

| Account Role (`status === 'active'`) | Rooms Joined Automatically |
| --- | --- |
| `customer` | `user:<userId>` |
| `rider` | `user:<userId>`, `riders` |
| `admin` | `user:<userId>`, `admins` |
| Any `suspended` account | None (connection rejected) |

Room assignment is defined in a single pure helper: `authorizedRoomsForUser({ userId, role, status })` in `packages/shared/src/schemas/notification.schema.ts`.

### 1.2 Server → Client Event Catalog

All payloads are **minimal**, include `eventId` (UUID for deduplication) and `occurredAt` (ISO-8601 UTC timestamp), and **never carry customer phone numbers, full street/room addresses, passwords, or auth tokens**. Clients always refetch authoritative state over REST on receipt and on reconnect (matches `admin/src/realtime/admin-realtime.ts` and `architecture.md` §10.1).

| Event | Authorized Room(s) | Payload Fields (`.strict()`) | Consumer Action |
| --- | --- | --- | --- |
| `order:new` | `admins`, `riders` | `{ eventId, occurredAt, orderId, orderNo, restaurantName, zoneName, deliveryFee, total }` | Admin refreshes live orders/KPIs; riders refresh available list |
| `order:updated` | `user:<customerId>`, `user:<riderId>` *(if assigned)*, `admins` | `{ eventId, occurredAt, orderId, orderNo, status, riderId }` | Refetch affected order detail & list |
| `order:taken` | `riders`, `admins` | `{ eventId, occurredAt, orderId, riderId }` | Remove from other riders' available list; admin refreshes order |
| `order:cancelled` | `user:<customerId>`, `user:<riderId>` *(if assigned)*, `admins`, `riders` | `{ eventId, occurredAt, orderId, cancelledByRole }` | Remove from available/active views; refetch order detail |
| `payment:collected` | `user:<customerId>`, `user:<riderId>`, `admins` | `{ eventId, occurredAt, orderId, orderNo, amountCollected, netCollected, paymentStatus: 'collected' }` | Update payment badge & reconciliation/history views via refetch |
| `payment:corrected` | `user:<riderId>` *(if assigned)*, `admins` | `{ eventId, occurredAt, orderId, orderNo, netCollected, reconciliationState }` | Admin refreshes reconciliation/reports; rider refreshes earnings history (never sent to customers) |

### 1.3 Delivery Guarantees & Reconnect Behavior

1. **Emit only after commit:** Events are emitted strictly after the database write succeeds.
2. **Non-blocking transport:** Socket.IO or push provider failures are caught, logged without PII/secrets, and **never** roll back or fail an already-committed order or payment mutation.
3. **Deduplication & reconnect:** Clients ignore duplicate `eventId`s seen in the current session, refetch active queries whenever `connect` fires with `reconnected: true`, and fall back to pull-to-refresh / 30 s polling (`admin`) while disconnected.

---

## 2. Push Notification Contract (Expo Push / FCM Android)

### 2.1 Device Token Lifecycle (Already Scaffolded in `users.routes.ts`)

- **Register / refresh:** `POST /api/v1/users/me/push-token` (`customer`, `rider`, body `{ token }` validated by `registerPushTokenSchema`). Deduplicated per user in `users.pushTokens`.
- **Remove on logout:** `DELETE /api/v1/users/me/push-token` (called before clearing local session token so logged-out devices never receive another user's alerts).
- **Automatic pruning:** When Expo/FCM returns `DeviceNotRegistered` / `UNREGISTERED`, `notifications.service.ts` removes the invalid token from `users.pushTokens`.

### 2.2 Push Event Matrix & Deep-Link Data Payload

Every push carries a strict `data` object validated by `pushNotificationDataSchema`: `{ type, eventId, orderId, orderNo? }`.

| `type` | Trigger | Authorized Recipients | Deep-Link Target |
| --- | --- | --- | --- |
| `order_new` | Customer places order | Active `rider` accounts with registered tokens | `/(rider)/available` |
| `order_accepted` | Rider accepts order | Order's `customer` | `/(customer)/order/[orderId]` |
| `order_assigned` | Admin assigns/reassigns rider | Newly assigned `rider` | `/(rider)/delivery/[orderId]` |
| `order_picked_up` | Order moves to `picked_up` | Order's `customer` | `/(customer)/order/[orderId]` |
| `order_out_for_delivery` | Order moves to `out_for_delivery` | Order's `customer` | `/(customer)/order/[orderId]` |
| `order_delivered` | Order moves to `delivered` | Order's `customer` | `/(customer)/order/[orderId]` |
| `order_cancelled` | Order cancelled | Order's `customer` and assigned `rider` (if any) | Role-specific order detail |
| `payment_collected` | Rider records COD | Order's `customer` | `/(customer)/order/[orderId]` |

**Privacy rule:** Push title/body and `data` never include customer phone numbers, hostel room details, or internal admin notes.

### 2.3 Adapter Interface & Test Doubles (`KIR-2`)

In `KIR-2`, the backend exposes transport interfaces (`RealtimeEmitter` and `PushTransport`) configured via environment variables:
- `test` / `development` (default when provider credentials are omitted): in-memory / no-op test doubles that record emitted events for automated tests without requiring live Firebase/Expo credentials.
- `production` (or opted-in staging): real Socket.IO server + Expo Push / FCM v1 transport.

---

## 3. Provider Setup & Phone / Push Feasibility Notes (Separate from Core Coding)

Per `KIR-1` work step 6 and `PROGRESS.md` issue #3, external provider setup is evaluated separately so core development and automated testing are never blocked by third-party credentials.

### 3.1 Android Push Notifications (Expo Push + FCM HTTP v1)

| Aspect | Assessment |
| --- | --- |
| **Recommended stack** | Expo Notifications (`expo-notifications`) on mobile + Expo Push Service backed by **Firebase Cloud Messaging (FCM HTTP v1)** for Android. |
| **Cost** | Free for Firebase FCM and Expo Push at university-campus scale. |
| **Important Expo Go constraint** | Starting with Expo SDK 53+, remote Android push notifications are **not** supported inside Expo Go; real push delivery verification (`KIR-4` / `KIR-5`) requires an **EAS Android development/preview APK** configured with `google-services.json` and an FCM v1 service-account key uploaded to EAS. |
| **Required env vars (names only)** | `PUSH_PROVIDER=expo\|fcm\|noop`, `EXPO_ACCESS_TOKEN` (optional security token for Expo Push), `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` (already used by `backend/src/config/firebase.ts`). |
| **Fallback when unconfigured** | `noop` transport logs structured event metadata (no secrets/PII) and succeeds without interrupting order/payment flows; in-app Socket.IO + REST polling continue working. |

### 3.2 Password-Reset Code Delivery (Email & SMS — `PROGRESS.md` Issue #3)

Currently `backend/src/modules/auth/auth.service.ts` hashes a 6-digit reset code, logs `devCode` in development, and logs a warning in production because no email/SMS provider is wired.

| Channel | Candidate Providers | Feasibility for Sri Lanka (+94) / Campus Pilot | Recommendation |
| --- | --- | --- | --- |
| **Email** | Resend, Brevo, or Gmail/SMTP via Nodemailer | High — free tiers (100–300 emails/day) easily cover university traffic; needs only a verified sender email/domain and API key/SMTP credentials. | **Primary channel for v1 release.** Low setup friction, zero cost, works immediately for email-based password recovery. |
| **SMS (+94)** | Notify.lk / Text.lk (local SL gateways) or Firebase Phone Auth | Medium — local gateways cost ~LKR 1–2/SMS and require pre-paid credit + sender-ID registration; Firebase Phone Auth requires Blaze billing beyond minimal free quota. | **Optional / post-approval.** Treat as a separately tracked external dependency; mark blocked if service provider does not supply gateway credentials/budget before `R1`. |

**Required env vars (names only, never committed):**
- Email: `MAIL_PROVIDER=console|smtp|resend`, `MAIL_FROM`, `RESEND_API_KEY` (or `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`)
- SMS (optional): `SMS_PROVIDER=console|notifylk`, `SMS_USER_ID`, `SMS_API_KEY`, `SMS_SENDER_ID`

### 3.3 Secret Hygiene

- Never commit `.env`, `google-services.json` private keys, or Firebase service-account JSON files to Git.
- Never log push tokens, JWTs, reset codes (in production), or API keys in application or audit logs.

---

## 4. Open Decisions / Approvals

1. **Admin realtime events (`order:new`, `order:cancelled`, `payment:collected`, `payment:corrected`):** Confirm with **Sharupan** that `admin/src/realtime/admin-realtime.ts` will subscribe to these events in `SHA-4` (currently it binds `order:updated` and `order:taken`, which match our schema verbatim).
2. **Android EAS build for real push testing:** Coordinate with **Saruhasan** and **Subasinghe** (`SAR-4`/`SUB-4`) to generate a shared Android development APK once `google-services.json` is attached to the Firebase project.
3. **Password-reset provider choice (with Saruhasan & Service Provider):** Confirm whether v1 release uses email delivery only (Resend/SMTP) or also budgets for a Sri Lankan SMS gateway (Notify.lk/Text.lk).

---

## 5. Planned Implementation Subtasks (`KIR-2` & `KIR-4` Notification Slice)

| Subtask | Phase | Scope | Estimate |
| --- | --- | --- | --- |
| `KIR-2.5` | P2 | `RealtimeEmitter` & `PushTransport` interfaces, env config, and in-memory/noop test doubles | 3 units |
| `KIR-4.1` | P4 | Authenticated Socket.IO server (`socket.io` + `authorizedRoomsForUser`) wired into `server.ts` | 6 units |
| `KIR-4.2` | P4 | Expo/FCM push transport, token pruning on invalid token, and post-commit emitters for orders/payments | 6 units |
| `KIR-4.3` | P4 | Rider alert UI + consumer screen integration with Saruhasan, Uthkarsha, Subasinghe, and Sharupan | 5 units |
| `KIR-4.4` | P4 | Unauthorized room/socket isolation tests, provider-failure resilience tests, and physical Android check | 3 units |
