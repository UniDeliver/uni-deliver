# SUB-6 · Rider Android release and field handover

**Status:** Not release-ready. Build identity, EAS project/signing and device verification are not configured.

## Repository state verified

- `mobile/app.json` has Expo app metadata and Android adaptive icon assets, but no `android.package` application ID or `extra.eas.projectId`.
- There is no `mobile/eas.json` or native `mobile/android` project in this checkout.
- `mobile/package.json` defines Expo start/platform scripts but no Android release build script.
- `mobile/src/api/client.ts` requires `EXPO_PUBLIC_API_URL` for a device/release API. Its production fallback is `localhost`, which is not a reachable backend from a store-installed phone.
- Rider profile data comes from the authenticated `/auth/me` user. Rider accept and status mutation helpers exist; available-order and active-delivery read endpoints and the COD collection endpoint are still blocked by their owning contracts.
- No Android emulator/physical-device build or field test has been performed.

## Required approvals and secrets

Before creating release configuration, obtain:

1. The stable Android application ID (`android.package`) approved for the organization.
2. The Expo account/owner and EAS project ID.
3. A signing choice: EAS-managed credentials or an organization-controlled keystore. Keep signing credentials in the secure EAS credential store or another approved secret manager; never commit them.
4. The production HTTPS API URL and release environment values.
5. Approved contracts for rider available/active/detail responses and COD collection before claiming the delivery workflow is end-to-end.

Do not substitute temporary identifiers or production credentials to unblock a preview build.

## Release setup after approval

1. Add the approved Android application ID and EAS project ID to `mobile/app.json`.
2. Add `mobile/eas.json` with the team-approved development/preview/production profiles and Android build type.
3. Set `EXPO_PUBLIC_API_URL` through the corresponding EAS environment; verify it points to the intended API and uses HTTPS for release builds.
4. Restore the locked mobile dependencies, run the mobile lint/type checks and Expo configuration diagnostics.
5. Run an Android preview build, install its artifact on a supported device, and record the build number, commit, device model and OS.
6. Do not submit to Google Play until signing, privacy review, store listing and release approval are complete.

## Rider field-test checklist

- [ ] Rider account can authenticate; customer/admin accounts cannot enter rider routes.
- [ ] Suspended rider sessions are denied by protected APIs.
- [ ] Available requests are loaded from the approved rider API; no sample orders are presented as live.
- [ ] Accept succeeds once under concurrent attempts; a losing request refreshes after HTTP 409.
- [ ] Rider sees only assigned deliveries and approved post-assignment fields.
- [ ] Status transitions reject stale state and invalid transitions.
- [ ] COD collection and delivery completion follow KIR's approved workflow; verify expected, collected and correction handling.
- [ ] Loading, empty, retry, offline and expired-session states are understandable and recover safely.
- [ ] Sign-out clears session data; reassignment removes the former rider's access after refresh.
- [ ] Verify on the agreed Android OS/device matrix, including network loss and app resume.

## Handover record

Complete this section after field verification:

- Release version/build:
- Source commit:
- EAS project:
- Android application ID:
- Test device(s) and Android version(s):
- Tester/date:
- Known issues and support contact:
