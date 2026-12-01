# PMT follower ads: report guide

How to pull the follower-ads and social numbers so they drop straight into the PMT dashboard (**Admin → Follower ads → Upload the report**).

If Claude (or another AI assistant) pulls the report for you, give it this whole guide. The request to paste is at the bottom, and so is a short note you can save in Claude's memory or project instructions.

---

## The short version

1. **When:** at the end of each month (and mid-month if you want a check-in). Pull everything from the **campaign's start date through the latest day**. The dashboard shows totals for the whole campaign, not just the last week.
2. **Ask Claude for the "dashboard data pack"** (request at the bottom). The November 2026 final pack is the model to copy:
   - one **social report JSON** (`pmt_social_report_<month>_final.json`)
   - the **Ads Manager CSV exports** (`pmt_meta_ads_<yyyy-mm>_*.csv`)
   - a client summary and an internal creative breakdown (for you to read; the dashboard skips them)
3. **Upload:** Admin → Follower ads → drop the **.zip** files (or the JSON and CSVs) on the upload box → check the "Found" summary → **Use these numbers** → **Save**.

The upload box reads **.zip**, **.json**, **.csv** and **.xlsx** files, several at once. **PDFs, Markdown, pictures and screenshots are fine to include but are skipped**, because their numbers are already in the data files. Nothing changes for PMT until you press Save. Uploads never touch your text, ad pictures or the show/hide switch.

---

## What each part of the dashboard needs

The dashboard finds each table by its **column names**, so file names don't matter, but column names do. When the JSON and a CSV hold the same table, the JSON wins.

### From the social report JSON

| JSON key | What it feeds | Must have |
|---|---|---|
| `summary` | Dates, followers before/now, follows a day before vs. during the ads, content counts | `report_range` (`"2026-11-01 to 2026-11-30"`), `followers_now`, `followers_nov1` (or `followers_start`), `followers_before_oct_ads_est`, `follows_per_day`, `posts_published_nov`, `ads_nov.follower_campaign`, `ads_oct` |
| `kpis` | Each page's month totals and the change against the 30 days before | `platform`, `metric`, `value`, `pct_change_vs_prior_30d` |
| `daily` | Follows per day, and ad visits per day | `date`, `period`, `fb_follows`, `ig_follows`, `ad_profile_page_visits`, `partial_day` (`Yes` for an unfinished day) |
| `ads_campaigns` | Which campaign is the follower campaign; others are "not counted" | `period`, `campaign`, `objective`/`result_type`, `spend` |
| `ads_by_ad` | One card per ad | `ad` (name **exactly** as in Ads Manager), `status`, `launched`, `last_delivery`, `spend`, `visits`, `link_clicks`, `follows_or_likes` |
| `ads_creative_phases` + `ads_phase_summary` | "What we tested": each stretch of the test, head to head | `phase`, `ad`, `spend`, `visits`, `ig_profile_visits`, `ig_follows` |
| `content_nov` / `top_content` | "What we posted" and the most-watched posts | `date`, `type`, `platform`, `title`, `views`, `interactions` |
| `audience` | Where followers live | `facebook`/`instagram` → `top_cities`, `gender`, `us_pct` |
| `messages_leads` | "People reaching out" | `unique_interested_people`, `leads_by_temperature` (Hot / Warm / Early), `range_demand`, `top_questions`, `leads` (one row per person) |

`kpis` metric names the dashboard understands (start of the name): `Followers`, `New follows`, `Unfollows`, `Views`, `Reach` (IG) / `Viewers` (FB), `Content interactions`, `Link clicks`, `Profile visits` (IG) / `Page visits` (FB), `Messaging contacts`. Reach and viewers must be Meta's **deduplicated** totals, never a sum of days.

Also from Business Suite → **Content → Overview** (one row per page): `3-second video views`, `Watch time (minutes)`, and the followers / non-followers split as `Views from non-followers (%)`, `Reach from non-followers (%)`, `Interactions from non-followers (%)`. **Instagram `Views` must be Instagram's own number** from that screen (29.8K in November), not including views of reels crossposted to Facebook, because Facebook's views already count those.

In `daily`, label each day's `period`: a label with **follower** for the follower campaign, **baseline** or **pre-ads** for days with no ads at all, and **ad run** / **ads** for other ad runs (they're shaded on the chart).

In `messages_leads.leads`, shorten names to first name + last initial ("Travis B."). Each person has `name`, `temperature`, `source` (DM or Comment), `platform`, `date`, `range`, `interest`, `asked`, `outcome`, `follow_up` (true/false). **`follow_up`, `messaging_insights` and `dm_threads` notes are only shown to you, never to PMT.** An answer that says "no reply yet" is hidden from PMT too.

### From the Ads Manager CSV exports

Export from Ads Manager with a **Breakdown** column. Every file needs the columns `Level`, `Breakdown` and `Amount spent (USD)`; the dashboard reads them at campaign / ad set level:

| File (any name) | `Breakdown` | What it feeds |
|---|---|---|
| `_adset_totals.csv` / `_ads.csv` | none | Spend, reach, ad views, how often people saw the ads, link clicks, click-through rate, all clicks, follows credited to the ads (`Follows or likes`), Instagram follows, Facebook likes, daily budget, each ad's status |
| `_placement.csv` | placement | The placements table |
| `_platform.csv` | platform | Facebook vs. Instagram |
| `_age.csv` | age | New followers by age |
| `_gender.csv` | gender | Men and women |
| `_daily.csv`, `_ads_by_week.csv` | day / week | Backup for visits per day |

The `_ALL_METRICS_long.csv`, region, hour-of-day and weekday files can come along in the zip; they're skipped.

### The quickest Ads Manager pull: one report by ad, age and gender

In Ads Manager, open the follower campaign, pick the month, choose **Breakdown → Age and Gender**, and export (**Reports → Export table data → .xlsx**). Keep these columns: `Ad name`, `Ad set name`, `Delivery status`, `Result type`, `Results`, `Reach`, `Impressions`, `Amount spent (USD)`, `Link clicks`, `Clicks (all)`, `Post engagements`, `Instagram profile visits`, `Instagram follows`, `Facebook likes`, `Reporting starts`, `Reporting ends`.

Drop that .xlsx in on its own or with the rest. It fills every ad's spend, visits, link clicks and Instagram follows, the totals (Instagram profile visits + Facebook Page visits = all visits), ages and men/women. When it comes with the other files, its numbers win, because it's usually the latest pull. Another ad set in the same file (a website-traffic test, for example) is listed as "not counted here".

---

## Quick checks before uploading

- [ ] The dates start on the campaign's start date. The upload warns you if they don't.
- [ ] Reach / viewers are Meta's deduplicated totals, not a sum of daily numbers.
- [ ] The ads' spend adds up to the follower campaign's spend (within about 50 cents).
- [ ] Ad names match Ads Manager exactly (a new name becomes a new ad card; add its picture under Ads).
- [ ] Lead names are shortened, and anything internal is in `follow_up` / `messaging_insights`, not in `asked` or `outcome`.
- [ ] Followers now are higher than last time, or there's a reason they aren't.

After **Use these numbers**, look over the Follower ads page on the Dashboard tab, then press **Save**.

---

## Another option: the one-file CSV

The dashboard still reads the older single CSV with one row per number (`report_date,period_start,period_end,source,platform,level,…,metric,value,unit,note`, template: `follower-report-template.csv`). It only fills the basics (spend, follows, page totals), so prefer the data pack.

---

## Request to paste into Claude

> Pull PMT's follower-ads and social report for **[month]** from Meta Business Suite (Insights: Results, Audience, Content, Inbox) and Meta Ads Manager, following the "PMT follower ads: report guide" (attached). Campaign: **[campaign name]**, started **[start date]**; cover the campaign start through **[end date]**. Deliver it in the same shape as the November 2026 final pack:
> - `pmt_social_report_<month>_final.json` with `summary`, `kpis`, `daily`, `ads_campaigns`, `ads_by_ad`, `ads_creative_phases`, `ads_phase_summary`, `content_<mon>`, `top_content`, `audience`, `messages_leads` and `notes`
> - the Ads Manager CSV exports with a Breakdown column: ads, ad set totals, placement, platform, age, gender, daily and ads by week
> - a client summary (.md) and an internal creative breakdown with inbox follow-ups (.md)
>
> Use the exact key and column names in the guide. Reach and viewers must be Meta's deduplicated totals. Ad names exactly as in Ads Manager. Shorten lead names to first name + last initial and keep internal notes in `follow_up` / `messaging_insights`. Run the guide's quick checks and tell me if any fail.

## Note to save in Claude's memory or project instructions

> When I ask for PMT's follower or social report ("pull followers", "pull the Meta data", "month-end report"), deliver a dashboard data pack shaped like the November 2026 final: a `pmt_social_report_<month>_final.json` (summary, kpis, daily, ads_campaigns, ads_by_ad, ads_creative_phases, ads_phase_summary, content, top_content, audience, messages_leads, notes) plus the Ads Manager CSV exports with a Breakdown column (ads, adset_totals, placement, platform, age, gender, daily, ads_by_week), a client summary and an internal creative breakdown. Cover the campaign start through the end date. Use Meta's deduplicated reach/viewers, ad names exactly as in Ads Manager, and lead names as first name + last initial. I upload the files at pmt-results.netlify.app/admin → Follower ads.
