# Elatio (Android)

The Elatio app for the operations team, on the BuyerJourney database (https://buyerjourney.workflowcloud.in).
Same username and password as BuyerJourney.

Screens:
- **Daily Attendance**: Check In / Check Out with GPS. Late (over 5 min) and overtime use the same rules as the desktop.
- **Daily Photo**: six items (Site Enter, Work Photo, Work Video, Subah Ki Baat, Hisab Site Wise, Site Exit).
  Real photos and videos are uploaded to `Files/MobileApp/DailyPhoto/...` on the NAS and the tick is set in Daily Photo.
- **Day Tracker**: "Reached a site" / "Leave this site" with GPS. Travel rows between sites and km are added automatically
  (saved distances first, otherwise an estimate from GPS marked "approx").
- **Task Manager**: own tasks, Mark done, Need more time. The Head reviews more-time requests and can filter by member.
- **Head only**: Team Today and the full BuyerJourney website.

Server side: the `/api/m/...` endpoints in BuyerJourney `app.py` (members can only read and write their own records).
GPS points and uploaded files are logged in the `tblMobileLog` table.

## Get the APK

GitHub builds the APK every time the code changes (`.github/workflows/build-apk.yml`).

1. Open the repository's **Releases** page on your phone.
2. Tap the newest **Elatio-…apk** to download it.
3. Open the download and allow "Install unknown apps" when Android asks.

To rebuild by hand: **Actions → Build APK → Run workflow**.
Each new APK installs over the old one and keeps the sign-in.
