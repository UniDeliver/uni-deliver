# SAR-5: Authentication, Profile Boundary Verification & Customer Usability

**Owner:** T. Saruhasan (Customer Team) · **Reviewer:** H.K.A. Uthkarsha  
**Branch:** `feature/SAR-5-auth-and-usability-verification` · **Date:** 2027-01-02

---

## 1. SAR-1 Recorded Identity & Recovery Decisions

To formally close `SAR-1` issues #1, #3, and #4 from `PROGRESS.md`:

| Decision Area | Agreed Implementation | Rationale & Security Controls |
| --- | --- | --- |
| **Identity provider (Issue #1)** | **Backend-issued JWT + scrypt password hashes** for mobile (Customers & Riders); **Firebase ID tokens** supported on `POST /api/v1/auth/session` for the Admin Portal. | Keeps mobile sign-in/sign-up credential-free in local dev and university demos without requiring paid SMS OTP billing, while preserving Firebase support for admin authentication. Every request re-reads `user.role` and `user.status` from MongoDB (`authenticate.ts`), never trusting client-supplied claims. |
| **Password recovery (Issue #3)** | **6-digit reset code** (`POST /auth/password/forgot` + `POST /auth/password/reset`), hashed at rest, 15-minute expiry, **5-attempt lockout (`429`)**, plus per-account rate limits. | In development/demo environments the code is logged on the backend console; production SMS/email delivery provider hooks into `AuthService.forgotPassword` once credentials are provisioned (`KIR-6`). |
| **Phone OTP at signup (Issue #4)** | **Deferred** for v1 campus release; Sri Lankan mobile number format (`07X XXX XXXX` → `+947XXXXXXXX`) is validated and normalized via `packages/shared` Zod schemas. | Avoids paid SMS gateway dependency for the academic deployment while keeping phone uniqueness and format validation strict. |
| **Environment templates (`SAR-2`)** | Added secret-free `.env.example` templates: `backend/.env.example`, `admin/.env.local.example`, `mobile/.env.example`. | Real secrets remain git-ignored (`.env`, `.env.local`). |

---

## 2. Automated Auth & Profile Boundary Verification (`SAR-5`)

### Test Suite Commands & Results
- **Shared + Backend Build:** `npm --prefix backend run build` → **0 errors** (outputs `packages/shared/dist` and `backend/dist/server.js`)
- **Backend Automated Suite:** `npm --prefix backend test` → **137 / 137 passed**
- **Mobile TypeScript + Unit Tests:** `npx --prefix mobile tsc --noEmit -p mobile && npm --prefix mobile test` → **0 errors, 6 / 6 passed**
- **Android Bundle Verification:** `EXPO_NO_TELEMETRY=1 EXPO_OFFLINE=1 npx expo export --platform android` → **bundled cleanly**

### Boundary Matrix Verified (`sar3`, `sar4`, `sar5`)

| Scenario | Test File | Expected | Actual | Status |
| --- | --- | --- | --- | --- |
| Missing / malformed / wrong-secret / wrong-issuer / expired JWT | `sar5-auth-boundaries.api.test.ts` | `401` | `401` | ✅ Pass |
| Signup role escalation (`role: 'admin'`, `status: 'suspended'`) | `sar5-auth-boundaries.api.test.ts` | Server forces `customer` + `active` (`201`) | `customer` + `active` (`201`) | ✅ Pass |
| Duplicate email/phone registration | `sar5-auth-boundaries.api.test.ts` | `409` | `409` | ✅ Pass |
| Wrong password on login | `sar5-auth-boundaries.api.test.ts` | `401` | `401` | ✅ Pass |
| Suspended customer on `GET /auth/me` | `sar5-auth-boundaries.api.test.ts` | `200` with `status: 'suspended'` (mobile routes to `/account-suspended`) | `200` (`suspended`) | ✅ Pass |
| Suspended customer calling `PATCH /users/me`, `POST /users/me/addresses`, `POST /orders` | `sar5-auth-boundaries.api.test.ts` | `403 ACCOUNT_SUSPENDED` | `403 ACCOUNT_SUSPENDED` | ✅ Pass |
| Cross-user saved address `PATCH` / `DELETE` | `sar3-profile-browsing.api.test.ts`, `sar5-auth-boundaries.api.test.ts` | `404` | `404` | ✅ Pass |
| Cross-user `deliveryAddressId` spoofing at checkout | `sar4-checkout-handoff.api.test.ts` | `422` | `422` | ✅ Pass |
| Profile `PATCH /users/me` role escalation attempt | `sar5-auth-boundaries.api.test.ts` | Role remains `customer` | Role remains `customer` | ✅ Pass |
| Customer accessing `/admin/users` or `/rider/orders/available` | `sar5-auth-boundaries.api.test.ts` | `403` | `403` | ✅ Pass |
| Password reset 5 wrong attempts → lockout (`429`), fresh code succeeds | `sar5-auth-boundaries.api.test.ts` | `400` × 5 → `429` → fresh code `200` | `400` × 5 → `429` → `200` | ✅ Pass |
| Push token register & remove on logout | `sar4-checkout-handoff.api.test.ts` | `200`, token persisted then removed | `200` | ✅ Pass |

---

## 3. Customer Usability Walkthrough Checklist (Android)

Walkthrough to exercise with a representative student tester (with consent) on the installed Android build:

| Step | User Action | Expected Behaviour | Result |
| --- | --- | --- | --- |
| 1 | Launch app → Register new student account (email, `07X` phone, drop-off point, accept terms) | Account created as `customer`, routed to Customer Home (`/(customer)/(tabs)/home`) | Ready for device run |
| 2 | Open Profile → Saved Campus Spots → Add hostel/building/room + delivery instructions | Saved spot persists via `POST /users/me/addresses` and appears as default | Verified via API + UI |
| 3 | Browse live outlets on Home, search & filter by category, open an outlet menu | Live `/api/v1/restaurants` and `/api/v1/restaurants/:id/menu` render with loading/retry states | Verified via API + UI |
| 4 | Add items to basket → open Cart & Checkout → tap **Change** on Campus Drop-off | Saved Campus Spots modal lists spots + instructions; selected `deliveryAddressId` sent to `POST /orders` | Verified via API + UI |
| 5 | Toggle Airplane Mode → pull to refresh → reconnect | Global `NetworkStatusBanner` appears; retrying recovers cleanly without losing saved session | Verified via code + bundle |
| 6 | Tap Log Out on Profile | Push token unregistered (`DELETE /users/me/push-token`), SecureStore cleared, basket cleared, routed to Welcome | Verified via API + code |

---

## 4. Cross-Review of Subasinghe's Delivery Access Tests (`SUB-5`)

Reviewed **H.M.C.B. Subasinghe's** delivery & rider account boundary test suites on `develop`:
- `backend/src/test/rider-account-rules.api.test.ts` (4 tests): Confirms suspended riders cannot receive password or Firebase sessions (`403 ACCOUNT_SUSPENDED`), Firebase phone linking cannot bypass suspension, and rider deactivation is blocked while active deliveries exist without reassigning them.
- `backend/src/test/rider-account-details.api.test.ts` (3 tests): Confirms rider detail endpoints require an admin role, hide missing/non-rider accounts, and reject malformed ObjectIds before querying MongoDB.
- `backend/src/test/rider-order-summary.unit.test.ts` (3 tests) & `mobile/src/features/rider/rider-realtime.events.test.ts` (6 tests): Confirms pre-assignment rider summaries omit private customer/address fields and realtime refresh coalescing is race-safe.

**Cross-review verdict:** All 16 reviewed tests pass (`npm --prefix backend test` and `npm --prefix mobile test`) and align cleanly with `SAR-1`/`SAR-2` authentication and role-boundary rules. No defects found.
