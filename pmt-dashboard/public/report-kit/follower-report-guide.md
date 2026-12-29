# PMT follower ads: report guide, version 2, Part 2

Written Dec 28, 2026. For whoever pulls the report (Claude in a chat): what to deliver, so the files keep working on the dashboard.

## What to deliver

Two sets, both read-only from Meta. Don't change anything in Ads Manager, and don't send messages.

1. **The month** (for example Dec 1–31): the JSON, the CSV zip, the Excel workbook and the two long CSVs, with the same table and column names as the December 2026 files.
2. **The campaign so far** (campaign start through the same last day): a second CSV set in the same layout with ad set totals, ads, platform, placement, age and gender, plus the social totals. The dashboard needs it because reach can't be added across months.

## Rules for the numbers

- Dates in every ads row: `Reporting starts` and `Reporting ends`, as YYYY-MM-DD.
- Ad names exactly as in Ads Manager.
- Include `Follows or likes` for each ad (Business Suite → Insights → Ads). The December files didn't have it. That table can include today, so note the time it was read.
- Reach and viewers are Meta's own totals for the full range, never a sum of days or months.
- Give Instagram views as `Views from ads` and `Views organic`, leaving out views on Facebook.
- Followers: report **net**. Also include `New follows` and `Unfollows` in the social totals so the dashboard can check them.
- Shorten names to first name + last initial. No phone numbers, emails or addresses.
- Leads: put only what the person said in `What they said`. Private notes go in `Where it stands` and `Next step`.

## Check before sending

- [ ] The ads' spend adds up to the campaign's spend, within 50 cents.
- [ ] Each breakdown (age, gender, platform, placement, day) adds up to the same spend and visits.
- [ ] Followers at the start + net new = followers now, within a few.
- [ ] Hot + warm + early = total people.

## Request to paste into Claude

> Pull PMT's follower ads and social report for **[month]**, following the attached guide, Part 2. Campaign: **[name]**, started **[date]**. Give me the month and the campaign so far, in the same file formats and column names as the December 2026 files. Read only: don't change anything in Ads Manager and don't send any messages. Run the checks and tell me if any fail.
