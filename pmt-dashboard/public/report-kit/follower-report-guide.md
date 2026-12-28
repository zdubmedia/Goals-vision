# PMT follower ads: the monthly report

How to update the Follower ads dashboard each month. The December 2026 report (Dec 1–27) is the model.

## Each month

1. In Chrome, with Claude, pull the month's report from Meta Ads Manager, Meta Business Suite, the Instagram professional dashboard and PMT's inboxes (the request is at the bottom of this guide). Claude gives you six files:
   - `pmt_meta_<start>_to_<end>.json` (everything in one file)
   - `pmt_meta_<start>_to_<end>_CSVs.zip` (the same tables as CSVs)
   - `pmt_social_<start>_to_<end>_ALL_METRICS_long.csv`
   - `pmt_meta_ads_<start>_to_<end>_ALL_METRICS_long.csv`
   - `PMT_Meta_Report_<dates>.xlsx` (the workbook to read)
   - `PMT_<Month>_Owner_Report.pdf` (for the owners)
2. Open the dashboard, **Admin → Follower ads**, and drop **all six files** on the upload box at once.
3. Check the **Found** summary: dates, spend, followers, posts, people who asked about a class, report notes. A later month than the one on screen says **A new month**.
4. Press **Use these numbers**, look the page over, then **Save**.
5. Update **Next steps** on the same page (it carries over from last month), and press **Show to PMT** when it's ready.

### What happens on a new month

- The month on screen is kept as it is and can still be opened from the **Month** menu at the top of the page (for you and for PMT).
- The new month starts from the old month's followers. The ads keep their pictures and friendly names, and your text and the show/hide switch stay.
- The comparisons build up by themselves: the "compared with before" table gets a row for the last month, and changes in Reach and engagement compare day for day with the last month.
- Dropping the same month again just updates it.

### What PMT sees, and what only you see

PMT's link never gets: the inbox check (response rates, leads after the cut-off), each person's next step, answers that say nobody has replied yet, what each ad cost per lead, the Facebook vs Instagram split, placements and the report notes. Those are on your **Platform breakdown** tab and in the admin view.

### If something goes wrong

- **Any one data file works on its own**: the JSON is the most complete; the CSV zip or the two ALL_METRICS CSVs give the same numbers. The same numbers in several files are only counted once.
- **The Excel workbook alone isn't enough.** It's laid out for reading, with titles and notes. Add the JSON, the zip or the two ALL_METRICS CSVs.
- **PDFs and pictures are skipped**; their numbers are already in the data files.
- **A number missing from the files keeps its old value.** You can type any number in by hand on the same page.

## The request to paste into Claude

Copy everything in the box, change the dates, and paste it into Claude in Chrome with Ads Manager and Business Suite open.

```
Pull PMT's monthly follower-ads report for <start date> to <end date> (Pacific Motorcycle Training,
ad account 204640840932257, the follower campaign and its ad set), from Meta Ads Manager, Meta Business
Suite, the Instagram professional dashboard and PMT's Facebook and Instagram inboxes. Use the same files,
names and columns as the December 2026 report (pmt_meta_2026-12-01_to_2026-12-27):

1. pmt_meta_<start>_to_<end>.json with:
   - "report": client, account_id, campaign, ad_set, reporting_start, reporting_end (YYYY-MM-DD),
     attribution, budget (e.g. "$18.00 daily"), pulled_on, source
   - "tables": Ads Manager exports with Meta's own column names (Reporting starts, Reporting ends,
     Campaign name, Ad set name, Level, Breakdown, Results, Amount spent (USD), Reach, Frequency,
     Impressions, Link clicks, Unique link clicks, Clicks (all), Instagram profile visits,
     Instagram follows, Facebook likes, Post engagements, Messaging conversations started, …):
     adset_totals, ads (Level "Ad", with Ad name and Delivery), platform, placement
     (Platform, Placement, Device), age, gender, age_x_gender, daily (Date), weekly, region,
     hour_of_day, and the per-ad versions ads_x_platform, ads_x_placement, ads_x_age,
     ads_x_gender, ads_x_week, ads_x_day
   - "social":
     social_totals (reporting_start, reporting_end, platform, breakdown, segment, metric, value,
       unit, source): for Facebook, Instagram and Combined: Net new followers, Total followers,
       New follows, Unfollows, Views, Views from ads, Views organic, Viewers / Reach,
       Interactions, Link clicks, Page or profile visits, Messaging contacts, Response rate,
       Posts, Reels, Stories, People interested in a class; plus "Followers by city"
       and "Age and gender" segments
     social_daily (Date, FB/IG views, viewers or reach, interactions, link clicks, Page or
       profile visits, new follows, views from ads, views organic)
     posts_reels_stories (Platform, Type, Published, Views, Reach (IG), Viewers (FB),
       Interactions, Likes, Comments, Shares, Saves, …): every post, reel and story
     class_leads (Name shortened to first name + last initial, Temperature Hot/Warm/Early,
       Platform, Came in through, First contact, Source, Lives in, Nearest range, Interest,
       What they said, Where it stands, Next step)
     comments (Platform, On, Type, Person, Date): every comment, with Type one of
       Class interest, Ride guide, Tech guide, Ride/road talk, Praise / past student,
       Out of area, Other
     leads_by_source (Source, Leads, Ad spend (USD), Ad spend per lead (USD))
     leads_after_cutoff (Name, Where, Lives in, Range, What happened, Next step)
   - "audience": per platform, men/women % and top countries
   - "insights": [{ topic, finding, action }], the findings and what to do about each
2. pmt_meta_<start>_to_<end>_CSVs.zip: each table above as its own CSV
3. pmt_social_<start>_to_<end>_ALL_METRICS_long.csv: every social number, one row each
   (reporting_start, reporting_end, platform, breakdown, segment, metric, value, unit, source)
4. pmt_meta_ads_<start>_to_<end>_ALL_METRICS_long.csv: every Ads Manager number, one row each
   (reporting_start, reporting_end, account_id, campaign, ad_set, ad, level, breakdown, segment,
   metric, value, unit, source)
5. PMT_Meta_Report_<dates>.xlsx: the same numbers as a readable workbook
6. PMT_<Month>_Owner_Report.pdf: a short plain-English summary for the owners

New follows are the daily "new follows" from Business Suite (before unfollows); total followers are
the lifetime counts on the last day. Don't guess any number: leave it out if Meta doesn't show it.
```
