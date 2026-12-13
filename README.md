# Time Tracking & Purchases

A baby-blue and lavender dashboard for purchase orders, with a time clock where staff clock in and out and mark absences.

- **Dashboard**: spend this month, open orders, spend by month, top suppliers, recent orders, and who is in today.
- **Purchases**: every item bought for an order, from the Sold Log Google Sheet, with search and filters for status, source, person in charge and dates.
- **Time clock** (`/kiosk`): staff tap their name, enter their PIN, then **Clock in**, **Clock out** or **Absent today**. The live clock is the white digital clock from the Figma "Vintage timers" file, tinted baby blue and lavender.
- **Timesheets**: hours per person per week, fixing missed clock-outs, and CSV export.
- **Absences**: absences recorded by staff or by an admin.
- **Staff**: add people, reset PINs, deactivate people, and set up a device as the time clock.

Stack: Next.js (App Router, TypeScript), Neon Postgres (HTTPS driver), Google Sheets API (service account), hosted on Railway.

## Sign-in

- **Admin**: one password (`ADMIN_PASSWORD`) for the whole dashboard.
- **Time clock device**: an admin opens **Staff → Use this device as the time clock** on the shared tablet or PC. That browser can open `/kiosk` for about a year and has no admin access. Each person then confirms with their own 4–8 digit PIN. After 5 wrong PINs, that person is locked out for 5 minutes.

## Connect the Google Sheet

Purchases come from the `orders` tab of the Sold Log sheet. Each row is one eBay order and the item bought for it in Japan. The app finds the header row (the one with **Order Number**) within the first 6 rows and reads only these columns:

| Column | Used as |
|---|---|
| Order Number | order |
| Purchase Date (falls back to Sold Date) | purchase date, used for monthly spend |
| Sold Date | sold date |
| Identity (falls back to JP Keyword) | item |
| Category | category |
| EC site (`メルカリ - Merukari` → `Merukari`) | source |
| Product Cost | cost |
| Purchase URL | item link |
| In Charge of | person in charge |
| Sourced / Stocked / Labeled / Shipped / Returned / Refunded / Out of stock | status |

Status is the furthest step ticked: **To buy → Purchased → Stocked → Labeled → Shipped**, or **Returned / Refunded / Out of stock**. Spend leaves out *To buy* and *Out of stock*. Buyer names, addresses and other columns are never fetched.

The app reads the sheet with a Google **service account**, a robot Google account with read-only access:

1. In [Google Cloud Console](https://console.cloud.google.com/), create or pick a project. Then go to **APIs & Services → Library** and enable the **Google Sheets API**.
2. Go to **IAM & Admin → Service Accounts → Create service account**. It needs no roles.
3. Open the service account, go to **Keys → Add key → JSON**, and download the file.
4. Open the Sold Log sheet. Click **Share** and add the service account's email (`…@….iam.gserviceaccount.com`) as a **Viewer**.
5. In Railway, set `GOOGLE_SERVICE_ACCOUNT_JSON` to the entire contents of the JSON key file. `GOOGLE_SHEET_ID` and `GOOGLE_SHEET_TAB` are already set.

The app caches orders for 60 seconds; **Refresh from Drive** reloads them now. Until the sheet is connected, the app shows sample orders and says so in a banner.

## Environment variables

See `.env.example`. Railway holds the real values. For local development:

```bash
railway link
railway variables --kv > .env
npm install
npm run dev
```

The database tables are created automatically the first time the app connects.
