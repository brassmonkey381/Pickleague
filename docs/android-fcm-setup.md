# Android push (FCM v1) — setup

The other half of the notification system. iOS push has been verified working
end to end since 2026-08-06; Android has never had credentials, so
`send-push` has nothing to deliver to.

The code side is done and on this branch. Everything below needs your Firebase
and Expo accounts, so it can't be run from here.

---

## What's already wired

`mobile/app.config.js` reads `mobile/google-services.json`, which is
**committed** (Brian 11-29, bug hunt Q1). It is Firebase client config, not a
secret. There is no EAS file variable: `@expo/fingerprint` hashes the file's
contents, so the EAS builder and the PC that publishes OTAs must read the same
committed file. With an EAS variable on one side only, Android updates would
target a runtime no phone has.

If the file is missing the key is **omitted entirely** and an Android build
prints a warning. This is deliberate: `googleServicesFile` pointing at a missing
path fails the build outright.

Changing the file's contents changes the Android fingerprint, so it needs a new
Android build. Download it once, before the first Android build, and leave it.

---

## 1. Firebase project

1. <https://console.firebase.google.com> → add project (or reuse one).
2. Add an **Android** app. Package name must be exactly `club.pickleague.app` —
   it must match `android.package` in `app.json` or FCM will not route.
3. Download the generated `google-services.json`.

The SHA-1 signing certificate is only needed for Google Sign-In, which this app
does not use. Skip it.

## 2. Commit the file

Save it as `mobile/google-services.json` and commit it on the branch you build
from. Do not create a `GOOGLE_SERVICES_JSON` EAS variable.

## 3. Upload the FCM v1 service account to EAS

FCM v1 authenticates with a **service-account JSON**, which is NOT the same file
as `google-services.json`.

1. Firebase console → Project settings → **Service accounts** → Generate new
   private key. This downloads a JSON file.
2. Upload it:

```bash
npx eas credentials --platform android
# → production → Google Service Account → Manage your Google Service Account Key
#   for Push Notifications (FCM V1) → upload the JSON from step 1
```

**Treat that file as a secret.** It authenticates as your Firebase project.
Do not put it in the repo, and delete the download when you're done.

## 4. Build and verify

```bash
npx eas build --platform android --profile production
```

Install, allow notifications, then confirm a token was actually stored:

```sql
select platform, count(*)
from push_tokens
group by platform;
```

An Android row appearing is the real signal — registration silently no-ops
without credentials, which is exactly how iOS push stayed broken for 30 days
and 1,975 undelivered notifications.

Then insert a `notifications` row for that user and read `net._http_response`
newest-first. Expect `{"sent":N,"pruned":0}`.

> A 401 there means `send-push` got redeployed without `--no-verify-jwt`. That
> is a recurring trap, documented in `docs/app-store-golive.md`.

## 5. While you're in there

The same service-account JSON unblocks Play Store submits — add
`serviceAccountKeyPath` to `submit.production.android` in `eas.json`. Not needed
until you actually have a Play listing.

## 6. The rest of the Android build config (AND-011, build-15)

- **Builds:** `eas.json` preview builds an APK on channel `preview`; production builds an AAB on channel
  `production`. Submit goes to the Play internal track as a draft (`play-service-account.json`, gitignored).
  The first AAB is uploaded by hand in Play Console; EAS Submit works only after that.
- **App Links:** `app.json` `android.intentFilters` (autoVerify) list the app's path prefixes on
  `pickleague.club` and `www.pickleague.club`. Prefixes only, so `/g/` (not `/g`, which would also catch
  `/guides`). `/invite/`, `/home`, `/friends` and `/routines` are included. Verification needs
  `mobile/public/.well-known/assetlinks.json` with the Play App Signing SHA-256 (after the first upload).
- **Permissions:** the foreground-service permissions are removed and `FOREGROUND_SERVICE_LOCATION` is blocked.
  Background location stays (check-in automation).
- **Fingerprint:** `mobile/fingerprint.config.js` drops the Maps key and the googleServicesFile path from the
  hashed config, so iOS and Android keep their runtimes. google-services.json's contents are hashed, which is why
  the file is committed. Check with `state/fp-parity-test.sh`.
