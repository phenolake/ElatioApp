# Elatio (Android)

The Elatio app for the operations team. It opens the BuyerJourney dashboard
(https://buyerjourney.workflowcloud.in) full-screen on the phone.

- Stays signed in between launches (cookies and site storage are kept).
- Android back button goes back a page; press it twice on the first page to close.
- Pages on workflowcloud.in stay in the app. Phone, WhatsApp, email, maps and other websites open in their own apps.
- Shows a "Try again" screen when there is no internet.
- File uploads (photos, documents) and downloads work as they do in Chrome.

The web address is `START_URL` at the top of `App.tsx`.

## Get the APK

GitHub builds the APK every time the code changes (`.github/workflows/build-apk.yml`).

1. Open the repository's **Releases** page on your phone.
2. Tap the newest **Elatio-…apk** to download it.
3. Open the download and allow "Install unknown apps" when Android asks.

To rebuild by hand: **Actions → Build APK → Run workflow**.
Each new APK installs over the old one and keeps the sign-in.
