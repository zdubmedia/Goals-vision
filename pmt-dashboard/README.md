# PMT ad results dashboard

A private web dashboard that shows Pacific Motorcycle Training (PMT) what their Facebook and Instagram ads delivered. It covers ad results, the "halo" on Instagram and Facebook, estimated bookings from the registration pages, and return on ad spend. Built for ZDub Media.

- **PMT's view** (read-only): a private link, e.g. `https://<site>.netlify.app/r/<long-code>`. Works on a phone. PMT can filter by dates and location, download a PDF, and look at past weekly snapshots.
- **Your admin** at `https://<site>.netlify.app/admin`, behind your admin password. This is where you upload data, add registration screenshots, write notes and share the link.

---

## Part 1 — Using it (no tech needed)

### Your weekly routine (about 15 minutes)

1. **Download the Meta files** (see below) and drop them on **Admin → Meta data**.
2. **Screenshot the registration pages** for each location and add them on **Admin → Bookings**.
3. **Type in the Instagram/Facebook numbers** on **Admin → Social** (or upload a Business Suite export).
4. **Update your notes** on **Admin → Ads & notes → Insights & next steps**.
5. **Save a weekly snapshot** on **Admin → Share**, so PMT can look back at this week later.

### Downloading files from Meta Ads Manager

1. Open [Ads Manager](https://adsmanager.facebook.com). Pick the date range at the top right. **"Maximum" or the campaign start date to today** works best for the totals files.
2. Click the **Ad sets** tab (this gives the per-location numbers).
3. Click **Reports → Export table data → .csv** (or .xlsx). Keep **"Include summary row"** ticked. That gives the *ad sets total* file.
4. Do the same with a breakdown: **Breakdown → By time → Day**, then export again. That gives the *ad sets by day* file.
5. Optional, for the audience section: on the **Campaigns** tab, use **Breakdown → By delivery → Age**, then **Gender**, then **Placement**, exporting each one separately.
6. Optional, for the ad gallery: the **Ads** tab, exported without a breakdown.

Drop each file on **Admin → Meta data**. The dashboard tells you what kind of report it found and the dates it covers. If a file overlaps dates you already uploaded, it tells you it will *replace* those numbers (nothing is counted twice). If something looks wrong, it explains in plain words.

> Why do totals files matter? "People reached" can't be added up day by day (the same person shows up on several days). The dashboard only shows reach for date ranges you exported as a total.

### Adding registration-page screenshots (bookings)

1. Open a location's page on register.msi5.com and take a screenshot.
2. On **Admin → Bookings**, tap the box to choose the screenshot. The time it was taken fills in automatically; fix it if needed.
3. Choose the **location**, then for each class on the screenshot pick it from the list (or "+ New class…"). Type **seats left**, or tick **Sold out**.
4. Use **"Another class from this screenshot"** to record several classes from one image. Then **Save**.

If screenshot reading is turned on (see Part 2), a **"Read seats with Claude"** button fills these in for you. Always check the numbers against the image before saving.

Capacity rules are automatic:
- A class is 12 seats.
- A Basic class on the same weekend and location as an Intermediate class is 10.
- IRC and 1DPC are 6 each, shown together as one 12-seat Intermediate class.

You can override any class's seats in the list below the form. If a class disappears from the registration page, tick **Dropped off page**. The dashboard keeps its last count and flags it.

### Instagram & Facebook numbers

On **Admin → Social**, pick the platform and what the number is. Then pick the period (e.g. "Last 30 days" ending yesterday) and type the number. Enter the same metric for "Last 60 days" too, and the dashboard works out the 30 days before by subtraction. If Business Suite shows a "% vs previous period", type it in the optional box.

### Sharing with PMT

**Admin → Share** shows PMT's private link. Press **Copy** and text or email it to them.
- **Make a new link** if the old one gets passed around. The old link stops working immediately.
- **Extra password** (optional): PMT is asked for it once per device.
- **What PMT sees**: on **Admin → Settings**, untick any section to hide it from PMT. You still see it, faded, with a "Hidden from PMT" tag.
- **PDF**: the **PDF** button at the top of the report opens the print window. Choose "Save as PDF".

### Feedback pages (new ad ideas, social posts)

On **Admin → Feedback**:
1. Choose **Ad ideas** (PMT taps ♥ on favorites) or **Social posts** (PMT picks Yes, post it / Needs changes / No), give it a name, and press **Create**.
2. Add each ad or post: images and videos (several = PMT swipes through them), a label, and the text or caption. Press **Save**.
3. **Copy** the link and text it to PMT. It only shows this batch, and it's separate from the results report.
4. PMT's answers appear on the batch page, and you get an email when they press **Submit**. They can reopen the link, change answers and submit again; the newest answers count.

**One-time email setup** (Netlify → your **pmt-results** project → **Forms** → **Form notifications** → **Add notification** → **Email notification**): event "New form submission", form **pmt-feedback**, email **zdubmedia@gmail.com**. Netlify's free plan includes 100 form submissions a month.

### Follower ads (the campaign running now)

PMT's link has two tabs at the top: **Follower ads** (opens first) and **Website ads** (the Oct 7–23 dashboard, unchanged). The follower tab tells the story in two parts (`src/dashboard/followers/`):

- **Part 1, Follower ads** (`AdsPart.tsx`): the month in one look (net new followers, spend, reach, visits, link clicks and click-through rate, cost per follower vs. October, follows credited to the ads, people who asked about a class, and the ad → visit → follow → asked path; "See every ad number" opens the rest), one card per ad with its status and results, what we tested (each stretch of the image test, head to head, visits per day), and where the ads ran (Facebook vs. Instagram, placements, ages, men and women).
- **Part 2, Social media impact** (`ImpactPart.tsx`): follower growth (each page, since before any ads, follows a day before vs. during), reach and engagement against the month before, what we posted (posts, reels, stories, the most-watched posts), people reaching out (how close they are to booking, ranges, top questions, each conversation), where followers live, why followers matter (stranger → follower → student → lifelong student, and what it takes to pay for the ads), and next steps.
- **Three parts on their own background colors** (`Band` in `bits.tsx`): orange for the ads, blue for social media impact, gold for why it matters and next steps, so it's clear where each part starts.
- **Platform breakdown** (admin only, a third tab next to Follower ads and Website ads; `PlatformView.tsx`): new followers week by week on Instagram and Facebook (7-day blocks from the 1st of each month, with the visits from the ads; anything the day-by-day numbers don't have yet gets its own row, so the weeks add up to the month); Facebook vs Instagram from spend to people reached, clicks, visits and follows, with cost per click, visit and follower per platform; a benchmark scorecard (Good / OK / Fix) for every measure, overall and per platform; the placements table; and ideas to test worked out from the numbers. PMT's link never shows this tab, and the server leaves the per-platform rows and placements out of PMT's copy. Fed by the Ads Manager export broken down by platform (`_platform.csv` in the guide).
- **Benchmarks** (`src/lib/benchmarks.ts`, research in `docs/meta-follower-benchmarks.md`): PMT's page shows a small "How PMT's ads compare" card with only the measures in the Good band, each with its typical figure and source; the full scorecard is on the private tab.
- **Only you see** (admin): the inbox check (response rates, leads after the cut-off), the "Follow up" flags, each person's source, where it stands and next step, what each ad cost per lead, and the report's own findings (on the Platform breakdown tab). The server removes them from PMT's copy, in every month too, along with any answer that says nobody has replied yet.

**Updating it each month (about 5 minutes):** ask Claude in a chat for the report, using **`public/report-kit/follower-report-guide.md`** (the guide's Part 2, also downloadable from Admin → Follower ads; the request to paste is at the bottom). It gives the month (the JSON, the CSV zip, the Excel workbook and the two `ALL_METRICS_long.csv` files, as in December 2026) and the campaign so far. Then on **Admin → Follower ads**:
1. **Drop the files on the upload box, in any mix.** Any one data file works alone (except the Excel workbook, which is laid out for reading: on its own it gives the social side but not the ads); the same table in several files is used once (JSON first, then CSV, then Excel, then the long CSVs). PDFs, pictures and written summaries are skipped, each with the reason.
2. Check the **Found** summary: the dates, whether it was read as **one month** or **the campaign so far**, what it replaces, the headline numbers, every file and what came of it, and any expected column that was missing (for example "Follows or likes").
3. **Use these numbers**, look the page over, then **Save**. Nothing changes for PMT until Save, and uploads never touch the text, the ads' pictures or the show/hide switch.

**Months add up; they don't overwrite** (`src/lib/followerMonths.ts`). Each month is kept as its own record under `months`; the same dates uploaded again replace that month. A report that starts on the campaign's first day and runs past its first month is the **campaign so far** (`sofar`), used as is. The numbers on top are the campaign so far: the latest campaign-so-far report when it reaches at least as far as the newest month, otherwise the months added up. People reached, viewers and frequency are never added across months (November 43,473 + December 49,635 would be 93,108; Meta's real figure is 76,560): without a campaign-so-far report they're shown month by month. Rates are worked out from the combined totals. If a report has no "Follows or likes" column, follows credited to the ads stays empty for that month (shown as "not in the report"), never swapped for Instagram follows + Facebook likes. The page has **Showing** buttons: Campaign so far, November, December (for you and for PMT). Built in: November 2026 (`followerReportNov30.ts`) and December 1–27 (`followerReportDec27.ts`, generated by reading the December files). On the first load after this update the server keeps the saved data exactly as it was (`backup/before-months`, downloadable from Admin → Follower ads), then reads the saved November as the November record and adds December next to it, but only if the saved dates are Nov 1–30; otherwise it changes nothing and the admin page says so.

How the month report is read (`src/lib/followerPack.ts`, `monthPackToReport`): each table is recognized by its columns, never its file name (headers are lowercased and stripped of punctuation, with aliases such as `Ad name`/`Ad`, `Delivery`/`Status`, `Results (Profile & Page visits)`/`visits`, `Facebook (Page) likes`/`fb_likes`, `Amount spent (USD)`/`spend`, `Reporting starts`/`reporting_start`). Placement, platform, age and gender come from the ad set rows only. Tables the dashboard doesn't use yet (region, hour, week, age by gender, each ad by X, the workbook's other sheets) are listed as "not used yet" and never cause a rejection; a file is refused only when nothing usable was found, and then the message lists the columns it saw. Social totals: followers now = `Total followers`, new follows = the sum of the daily new follows, unfollows = new follows − net, Instagram views = `Views from ads` + `Views organic`. Leads: "Source" (which ad or post), "Where it stands" and "Next step" are for the admin only, and leads after the cut-off aren't added to the count.

Older formats still work: the November data pack (`summary`/`kpis`/`phases` tables), the per-ad Ads Manager export, and the one-row-per-number CSV.

You can still type any number in by hand on the same page.

**Show to PMT / Hide from PMT** switches the whole tab. The update that kept each month on its own also switched it on once (asked for on Dec 30, 2026); after the next save the switch is yours again. While it's hidden, PMT's link shows only the website ads, and the follower numbers aren't sent to PMT's browser at all.

How the numbers are worked out:
- **New followers** = Instagram new follows + Facebook new follows (Business Suite Insights, any source), before unfollows. It's the number every follower figure on the page uses; unfollows aren't shown anywhere. **Cost per new follower** = ad spend ÷ new followers. **Follows credited to the ads** is Business Suite's "Follows or likes" from the ads (419 in November); Ads Manager's stricter count (Instagram follows + Facebook likes, 344) is under "See every ad number" and in the placement table.
- **Link click-through rate** = link clicks ÷ ad views. **Cost per visit** = spend ÷ profile and Page visits from the ads.
- **Follows a day** uses the report's own before/during numbers (before any ads, October ads, November), and the daily chart compares with the no-ads stretch.
- **Reach and engagement changes** are Meta's own, against the 30 days before; both pages are combined from each page's change.
- **What it takes to pay for the ads** = ad spend ÷ (Basic price × profit margin), rounded up. The "if some followers book" table multiplies the new followers by 0.5%, 1% and 2%; "keep training" uses the Basic + Intermediate + ARC Level 1 price set on the same page.

### Files for PMT (guides, ad layouts)

On **Admin → Files for PMT**, press **Choose files to add** and pick one or more files: PDF, Word, PowerPoint, Excel or images up to 20 MB, or videos up to 300 MB. They appear right away in a **Files from ZDub Media** section at the bottom of PMT's dashboard, where PMT can open or download them. Change the title PMT sees, add a short description, reorder with **Up**/**Down**, or **Remove** a file. The section stays hidden from PMT while there are no files.

### Profit and "did the ads pay for themselves?"

- PMT's **profit margin** (Settings, default **14%**) turns class fees into profit: $425 × 14% = **$59.50 a student**. Break-even is the number of students whose profit covers the ad spend.
- Sign-ups can't be traced to the ads until the Meta Pixel is on the registration "thank you" page. So the ROI section has a **slider for the share of sign-ups that came from the ads**. It starts at the conservative guess set in Settings (default **10%**), and PMT can move it.
- Once tracked bookings are entered, the slider is replaced by the exact count.

### What only you see

- **Health alerts** at the top of your dashboard. They cover:
  - ad fatigue (frequency above 2.5)
  - cost per visit up more than 40% vs the week before
  - an ad set spending under 70% of its daily budget
  - an ad set that stopped delivering
- **Every class in detail** (seat maps and screenshots) under the bookings list. PMT sees the simple list: seats booked per class in the chosen dates, with classes that had none left off.
- The admin pages themselves.

---

## Part 2 — Technical (setup, deploy, redeploy)

### What it's built with

- React + TypeScript (Vite), Tailwind, Recharts. Papa Parse and read-excel-file read the CSV and XLSX files.
- Netlify Functions (`netlify/functions/`) run the API in `server/handler.ts`.
- Netlify Blobs store the data (one JSON state document) and the uploaded files (screenshots, logos, raw Meta exports). No separate database account is needed.
- Seed data from the campaign brief loads automatically the first time the site runs (`src/lib/seed/`).

### Environment variables (Netlify → Site configuration → Environment variables)

| Name | Required | What it does |
|---|---|---|
| `ADMIN_PASSWORD` | yes | Your admin login. Set it as a plain variable with scope "All": on the free Netlify plan a variable marked secret is not saved. |
| `SESSION_SECRET` | recommended | Any long random string. Signs login sessions. If you change it, everyone has to log in again. |
| `ANTHROPIC_API_KEY` | optional | Turns on "Read seats with Claude" for screenshots. Costs a cent or so per screenshot. |

Change a variable, then redeploy (below) for it to take effect.

### Deploy / redeploy

From this folder (`pmt-dashboard/`):

```bash
npm install
npm test            # unit + API tests
npm run build       # production build into dist/
npx netlify-cli deploy --prod --build   # first time: choose "Create & configure a new project"
```

Or connect the GitHub repo in Netlify (**Add new project → Import from Git**). Set **Base directory** to `pmt-dashboard`; the build command and publish folder come from `netlify.toml`. After that, every push redeploys automatically.

Redeploying never touches the saved data. It lives in Netlify Blobs, not in the code.

### Local development

```bash
npm install
npm run dev     # http://localhost:5173/admin  (password: dev-password)
```

Local data is saved in `.localdata/` (git-ignored). Delete that folder to reset to the seed data.

### How the numbers are calculated

- **Meta summary row** (blank name) is used as the total and never added into sums.
- **Reach and frequency are never added** across ad sets or days. Campaign reach comes from the summary row. For one location with two ad sets, reach shows as "at least" the larger one.
- **Rates are recomputed from raw counts**, not averaged from Meta's percentages:
  - cost per visit = spend ÷ landing page views
  - click rate = link clicks ÷ impressions
  - frequency = impressions ÷ reach
- **Re-uploads replace, never double count.** A newer daily file replaces older rows for the days it covers. A newer totals file replaces an older one with the same start date. Daily data can mix levels: older campaign-level days plus newer ad-set-level days are stitched together day by day.
- **Seats sold** in a period = seats left going into the period − seats left at the end. A class first seen during the period starts from its first screenshot. "Booked before tracking" = capacity − first seats-left value.
- **"Normal"** compares a class within a week of its date (or sold out) with the typical fill set per location in Settings (default: mornings full, afternoons half).
- **Organic rolling windows** (e.g. last 30/60/90 days) are turned into non-overlapping periods by subtraction (60 − 30 = the 30 days before).
- **Profit** = class fees × the profit margin in Settings. **Break-even** = ad spend ÷ profit per student, rounded up. In the ROI section, students from the ads = seats sold × the slider's share, rounded to whole students.
- **True conversion tracking**: once bookings tracked from the ads are entered (Admin → Social → "Bookings confirmed from ads"), they replace the screenshot estimates in the KPI, funnel and ROI sections.
- **Older saved data** is brought up to date when it loads (`src/lib/upgrade.ts`): new settings get their defaults, and new sections start switched on.
- **Shared files** larger than 4 MB are uploaded in 4 MB pieces. Videos are played back piece by piece (range requests); other files are sent whole, which Netlify caps at about 20 MB, hence that limit. A client can only open images and the files listed in Files for PMT.

### Phase 2: automatic Meta sync (not built yet)

The upload pipeline (`parseMetaTable` → `MetaUpload`) is the single entry point for ad data. A scheduled Netlify Function can call the Meta Marketing API Insights endpoint with a long-lived token, use the same column names, and save the result as an upload. You'll need a Meta developer app and a system-user access token with `ads_read`.

---

## Test checklist (run before each release)

Automated (`npm test`: 73 tests):

- [x] Campaign totals tie to the final Oct 7–23 Meta report (pulled Oct 24):
  - $503.36 spend
  - 1,583 website visits
  - 2,090 link clicks
  - 82,465 impressions
  - 3,271 clicks (all)
  - 40,928 reach
  - 222 Instagram profile visits and 7,106 post engagements from the ads
- [x] Cost per visit $0.32, CPM $6.10 and frequency 2.01 are recomputed from raw counts. The day-by-day ad set rows add up to the totals to the cent.
- [x] Reach is not double counted:
  - the ad sets add up to 44,329, but campaign reach stays 40,928
  - Woodland's two ad sets show "at least 15,594"
- [x] The four ad sets add up to the campaign spend. Woodland beginner ($0.24/visit) is the best performer.
- [x] Daily rows add up to the totals. "Last 7 days" (Oct 17–23) = $234.30, 549 visits and 35,025 ad views.
- [x] Placement "Other" row = the $0.31 / 1 visit missing from the listed rows. The age and gender rows' $0.04 rounding is not flagged.
- [x] Health alerts flag Cloverdale's ad (no spend after Oct 19), the cost-per-visit rise (+78% last week) and Meta's "Bottom 10%" conversion ranking (admin only).
- [x] Re-uploading the same daily file doesn't double the numbers. A newer file for some days replaces only those days. A newer totals file replaces the older one.
- [x] Ad-set-level days and a newer campaign-level day stitch together without double counting.
- [x] Capacity rules: 12 by default, 10 when sharing the range with Intermediate, 6 for each of IRC and 1DPC. Overrides work.
- [x] Seats sold Oct 6–23:
  - **39 in total** (Woodland 19, Eureka 12, Cloverdale 8), ≈ $16,575
  - 32 seats booked before the campaign
- [x] Running total matches the brief from Oct 9 on: 16, 17, 18, 22, 23, 24, 29, 39. Oct 7 shows **9**, not the 8 in the brief, because both "10/7" and "10/7 eve" readings are dated Oct 7 and there are no 10/8 screenshots.
- [x] A class that dropped off the page keeps its last value and is flagged.
- [x] Profit at 14%: $59.50 a student, $2,320.50 on the 39 seats, and $503.36 of ads breaks even at 9 students (23% of seats sold).
- [x] Older saved data gets the 14% margin, the 10% starting share and the new Files section.
- [x] Follower data pack (Nov 1–18) reads the same from the .zip, the JSON alone and the CSVs alone: $293.09 follower-ad spend, 28,785 reached, 1,903 page visits, 113 Instagram follows from the ads ($2.59 each); 324 new followers ($0.90 each); Instagram 466 → 632, Facebook 597 → 744; 10.4 Instagram follows a day vs 1.1 with no ads (Aug 20 – Oct 6). The $27.83 website-traffic campaign is listed as not counted. PDFs and pictures are skipped with a clear message; Excel sheets with title rows, sections and day-number dates are read.
- [x] The one-file report CSV (Nov 1–11) still reads: $187.79 spent, 80 Instagram follows from the ads, 220 new followers. A file in another format is refused, and ads that don't add up to the campaign total are flagged.
- [x] The November 2026 final pack (the social report JSON + the Ads Manager CSV exports, dropped in as the two zips) reads exactly like the numbers built into the dashboard: $525.45 spent, 43,473 reached, 3,111 visits, 2,152 link clicks (2.43%), 507 new followers ($1.04 each, against $6.00 in October), 419 follows credited to the ads, 6 ads with their status, 7 placements, 2 test stretches, 52 posts and 111 stories, 18 people who asked about a class. The client summary, internal breakdown and the long all-metrics CSV are skipped.
- [x] The follower tab stays out of the client's data until it's switched on, and PMT's copy never includes the inbox check, follow-up flags, where each conversation stands, next steps or "no reply yet" notes.
- [x] The report guide v2 tests (`src/lib/__tests__/guideV2.test.ts`, privacy in `server/handler.test.ts`):
  - A. December alone (all files together, the JSON alone, the zip alone): Dec 1–27, one month; $498.53 (Facebook 291.74 / Instagram 206.79); 2,823 visits, 1,982 link clicks, 3,768 clicks; 49,635 reached, 94,282 views; 187 Instagram follows, 99 Facebook likes; V2 $370.04, ad3 $119.38, ad4 $9.11; Facebook 1,034 (+179: 183 new, 4 unfollowed), Instagram 906 (+199: 209, 10); views Facebook 95,650, Instagram 32,210; 53 posts, 80 stories; 21 people asking (3 hot, 10 warm, 8 early).
  - B. December on top of the saved November: $1,024.04 and 5,934 visits for the campaign, November still viewable, reach shown by month (not 93,108).
  - C. December uploaded twice: totals unchanged.
  - D. The campaign-so-far zip: Nov 1–Dec 27, $1,024.18, 5,937 visits, 76,560 reached, 772 follows credited, 6 ads, 1,940 followers, 39 people asking; uploading December afterwards doesn't change it.
  - E. PMT's copy has neither "Never got a reply" nor "Re-open with January dates".
  - F. A CSV with no usable columns is refused with the columns it had.
- [x] A shared PDF can't be opened from PMT's link until it's listed in Files for PMT. Then it opens whole, with its file name; "Download" saves it. Unsupported types and PDFs over 20 MB are refused.
- [x] Organic "month before" (60d − 30d):
  - views 6,758
  - net followers +25
  - interactions 151
  - profile visits 143
  - bio taps 6
- [x] API:
  - wrong passwords are rejected
  - the client link only works with the current token
  - the optional password gate works
  - a stale save is rejected instead of overwriting
  - screenshots are only served to a valid link
  - weekly snapshots open for the client

Manual click-through (done with a headless browser):

- [x] Admin login (wrong password rejected).
- [x] A non-Meta CSV shows a clear error. A real ad-set daily export is detected, previewed and added.
- [x] Re-uploading says "This replaces…" and the history marks the old file "Replaced". Totals include the new day once.
- [x] A "not delivering" health alert appears for an inactive ad set (admin only).
- [x] Adding a screenshot and seat count updates the bookings total. The client can open the screenshot.
- [x] A section hidden in Settings disappears from the client view.
- [x] The password-protected link asks for the password and rejects a wrong one.
- [x] The "Past weekly reports" menu appears after saving a snapshot. A wrong link shows a friendly message.
- [x] Phone width (390px) has no sideways scrolling. Dark mode and the PDF export work.
