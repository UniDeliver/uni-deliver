# SAR-6 · Mobile Release Build, Customer Smoke Test & Handover

**Owner:** T. Saruhasan (Customer Team) · **Co-Owner (Android Release):** H.M.C.B. Subasinghe (`SUB-6`)  
**Reviewer:** H.K.A. Uthkarsha · **Branch:** `feature/SAR-6-mobile-release-and-handover` · **Date:** 2027-01-02

> Aligns with [`docs/delivery/SUB-6-rider-android-handover.md`](../delivery/SUB-6-rider-android-handover.md). Store publication is **not** claimed in this document until a real Google Play submission succeeds.

---

## 1. Release Configuration & Zero-Secrets Audit

| Artifact | Purpose | Secrets Embedded? |
| --- | --- | --- |
| `mobile/app.json` | App name (`Uni Deliver`), slug (`unideliver-mobile`), scheme (`unideliver`), Android package (`lk.unideliver.mobile`), iOS bundle ID (`lk.unideliver.mobile`). | None |
| `mobile/eas.json` | EAS Build profiles: `development` (dev APK), `preview` (internal campus-test APK), `production` (Android `.aab` with `autoIncrement`). | None |
| `mobile/.env.example` | Documents `EXPO_PUBLIC_API_URL` (no credentials). | None |
| `backend/.env.example` & `admin/.env.local.example` | Secret-free configuration templates for backend and admin portal. | None |

**Required EAS Environment Variables (set in Expo dashboard / `eas env:create`, never committed):**
- `EXPO_PUBLIC_API_URL` — HTTPS URL of the deployed production/staging backend (e.g., `https://<backend-host>/api/v1`).
- `EXPO_PUBLIC_SOCKET_URL` *(optional)* — override Socket.IO origin if hosted separately from the REST API.

---

## 2. Reproducible Android Build & Pre-Flight Steps

Run from the repository root before every Android build:

```bash
# 1. Build shared package and verify backend + mobile tests
npm --prefix backend run build
npm --prefix backend test
npm --prefix mobile run typecheck
npm --prefix mobile test

# 2. Verify offline Android bundle export compiles cleanly
cd mobile
EXPO_NO_TELEMETRY=1 npx expo export --platform android --output-dir /tmp/unideliver-android-check
rm -rf /tmp/unideliver-android-check

# 3. Link EAS project (one-time per Expo org) & configure HTTPS API URL
npx eas-cli init
npx eas-cli env:create --name EXPO_PUBLIC_API_URL --value "https://<your-backend-domain>/api/v1" --environment preview --visibility plaintext
npx eas-cli env:create --name EXPO_PUBLIC_API_URL --value "https://<your-backend-domain>/api/v1" --environment production --visibility plaintext

# 4. Build Android Preview APK (for direct device install & smoke testing)
npm run build:android:preview

# 5. Build Android Production AAB (only after preview smoke tests pass)
npm run build:android:production
```

---

## 3. Customer Smoke-Test Checklist (Installed Build vs. Release Backend)

Execute on a physical Android device installed from the `preview` APK against the live HTTPS backend (pair with Subasinghe's rider checklist in `SUB-6`):

| # | Smoke Test | Expected Result | Status |
| --- | --- | --- | --- |
| 1 | Cold launch & Welcome → Register new customer | Account created (`role: customer`), lands on Customer Home | Pending device run |
| 2 | Sign out → Sign in as approved Rider | Routes automatically to Rider tabs (`/(rider)/(tabs)/available`) | Pending device run |
| 3 | Sign out → Sign in as Customer with Remember Me | Re-opening app restores session via `GET /auth/me` without re-login | Pending device run |
| 4 | Profile → Add Saved Campus Spot + delivery instructions | Saved via `POST /users/me/addresses`, persists across app restart | Pending device run |
| 5 | Home → Search/filter live outlets → Open outlet menu | Live `/api/v1/restaurants` and `/menu` render; unavailable items cannot be ordered | Pending device run |
| 6 | Add items → Cart & Checkout → Change delivery spot → Place COD order | Order created with chosen `deliveryAddressId`, server LKR totals, navigates to Order Tracking | Pending device run |
| 7 | Toggle Airplane Mode → Reconnect | Offline banner displays, pull-to-refresh recovers cleanly | Pending device run |
| 8 | Suspended customer check | Suspended account sees `/account-suspended` and cannot place orders (`403`) | Pending device run |

### Device Evidence Record *(complete after physical install)*
- **Release version / build:** `1.0.0` (EAS build ID: _pending_)
- **Source commit:** _record commit hash of built APK_
- **Backend URL tested:** _record HTTPS release URL_
- **Android device(s) & OS:** _record device model & Android version_
- **Tester & date:** T. Saruhasan / H.M.C.B. Subasinghe

---

## 4. Rollback Procedure

If a release build introduces a regression after distribution:

1. **Mobile APK / EAS distribution rollback:**
   - Stop sharing the faulty preview APK link and re-distribute the last known-good EAS build artifact from the Expo dashboard (Builds → previous green build → Download/Install URL).
   - If the issue is a bad API endpoint, update `EXPO_PUBLIC_API_URL` in EAS environments and trigger a fresh `npm run build:android:preview`.
2. **Backend rollback (if caused by a backend API change):**
   - On the Node.js host (Render/Railway), trigger **Rollback to previous deploy** (last known-good `main` commit) and verify `GET /health` returns `200 { status: "ok" }`.
3. **Database safety:**
   - No destructive schema migrations are run on mobile startup; existing `users`, `addresses`, and `orders` documents remain backwards-compatible.

---

## 5. Individual Demo Segment Script (T. Saruhasan · ~3–4 Minutes)

1. **Authentication & Role Routing (45s):**
   - Show the Campus Hearth Welcome & Login screens. Sign in as a **Customer** → lands on Customer Home; briefly demonstrate that signing in as a **Rider** routes to Rider tabs via server-verified `GET /auth/me`.
2. **Profile & Saved Campus Spots (45s):**
   - Open Customer **Profile**, show the Account Hub, open **Saved Campus Spots**, and add/edit a hostel room + delivery instructions (`POST /users/me/addresses`).
3. **Live Catalogue Browsing & Menu Detail (45s):**
   - On **Home**, search and filter live outlets from MongoDB, open an outlet menu, inspect an item detail sheet, and add items to the basket.
4. **Checkout Handoff & Security Evidence (60s):**
   - Open **Cart & Checkout**, switch delivery spot via the **Saved Campus Spots** modal, place a COD order showing snapshotted address & instructions, and highlight the automated boundary test suite (`137/137` passing tests covering expired tokens, role escalation, suspended accounts, and cross-user address isolation).
