# Meta follower ads: benchmarks for PMT

Research Zach ran in December 2026 (a separate chat), saved here so the dashboard and future reports can use it. Benchmarks for follower ads are thin: ad-side numbers (CPM, CTR, CPC) are well documented, follower-side numbers (follow rate, cost per follower, cost per message) barely exist and come mostly from case studies.

The dashboard uses this in two places (`src/lib/benchmarks.ts`):
- **Admin → Platform breakdown → How we compare** (private): every measure, overall and per platform, marked Good / OK / Fix.
- **PMT's page → "How PMT's ads compare"**: only the measures in the Good band, each with its typical figure and source.

## Bands used by the dashboard

Judgment calls built on the sources below, not published thresholds. Judge on 14–30 days and a few hundred profile visits, not one week.

| Measure | Good | OK | Needs fixing | Typical (source) |
|---|---|---|---|---|
| CPM (cost per 1,000 views) | under $10 | $10–$25 | over $25 outside Nov–Dec | $8.32 Meta average, 2025 (Gupta Media); $19–$23 US ecommerce (Vaizle, Superads) |
| Link CTR | over 1.9% | 0.8%–1.9% | under 0.8% | 1.18% median, top quarter 1.95% (Databox, 2,800+ companies, Oct–Nov 2026) |
| CTR (all clicks) | over 3% | 1.1%–3% | under 1.1% | 1.90% median (Databox) |
| Cost per link click | under $0.60 | $0.60–$1.20 | over $1.20 | $0.60 median for traffic campaigns (WordStream/LocaliQ 2026, 1,377 US campaigns) |
| Cost per profile/Page visit | under $0.20 | $0.20–$0.45 | over $0.45 | $0.10–$0.17 in case studies |
| Visitors who follow | over 20% | 5%–20% | under 5% (fix the profile); under 2% (stop spending) | 15–19% (Flick, 26k–45k accounts, organic; VirtueCore paid 15%) |
| Cost per new follower | under $1.50 | $1.50–$5 | over $5 | $0.80–$1.50 in paid case studies |
| Cost per message conversation | under $3 | $3–$10 | over $10 | $1–$5 for ads built for messages (vendor guides) |
| Frequency | under 2 | 2–3 | over 3 with CTR falling | 3.01 median (Databox) |

## Industry context
- WordStream/LocaliQ traffic campaigns: 1.93% CTR, $0.60 CPC overall (2026). By industry (2025): Sports & Recreation 2.60% / $0.41; Education & Instruction 1.45% / $0.86; Health & Fitness 1.63% / $0.80; Personal Services 1.70% / $1.00; Automotive (for sale) 1.47% / $0.79. Motorcycle training sits between Sports & Recreation and Education.
- Lead campaigns (WordStream 2025): Education & Instruction 10.08% lead conversion, $28.22 per lead; Sports & Recreation $19.30 per lead.
- No published ad benchmarks for motorcycle training (MSF, Total Control, CMSP). CMSP trains 50,000+ riders a year at 100+ sites; other Sacramento-area providers compete in the same auction.
- Paid follower case studies: VirtueCore (UK) £542 spend, 4,658 visits, 699 follows (15.0%), £0.78 per follower, £0.12 per visit (Reels £0.10, Stories £0.14, Facebook placements £0.53–0.60); a med spa $96 → $0.27 per follower, $0.17 per visit; Reddit advertiser ~$400 → 270 follows (~$1.48).
- Warning example: a mentor's student got 152 visits at $0.43 and 2 follows (1.3%, ~$32.70 per follower). At a typical 15% the same spend gives ~23 follows at ~$2.90. A follow rate that low is a profile problem, not normal.

## What Meta offers now (2023–2026)
- Traffic → Instagram profile (Aug 2023): optimizes for profile visits, Instagram placements only, fixed "Visit Instagram Profile" button.
- Engagement → "Maximize Instagram profile and Facebook Page visits": the closest thing to a cross-platform follower campaign (what PMT runs).
- Page-like campaigns are gone: folded into Engagement; accounts now see "Page likes performance goal is no longer available" (fall 2026, date unconfirmed). Facebook "likes" became "follows" (Nov 15, 2025).
- "Instagram follows" became an Ads Manager column on July 7, 2025: reporting only, you can't optimize for it. Follows can be credited to Facebook placements when someone sees the ad on Facebook and follows on Instagram.
- Andromeda (Meta's ad retrieval, 2024–25): creative variety is the main lever for finding new people. Keep roughly 6–10 different ads running and refresh when 7-day frequency passes 3 and CTR drops.

## How to read the funnel
The two levers that move cost per follower most are **cost per visit** (placements and creative) and **follow rate** (the profile). CPM and CTR matter less. There's no published click → visit drop-off, follower → DM rate or DM → enrolled rate; PMT has to build those from its own data.

## Counting students (the state CMSP site can't run the Pixel)
1. Track the "Book" click on PMT's site as a custom conversion (Pixel + Conversions API), and log it in GA4 with UTMs.
2. UTMs on every ad and bio link.
3. Tag every DM by source (Business Suite labels or a simple CRM) and note when the person says they registered.
4. Match class rosters to DM contacts and Book-click leads; upload matched enrollments to Meta as offline events through the Conversions API.
5. Ask "How did you hear about us?" (site, DMs, first day of class).
6. Optional: a PMT-side perk code redeemed in person; a dedicated phone number on the profiles; a "confirm your seat" page after booking that fires a Pixel event.

## Recommendations from the research
1. Ads Manager columns: Instagram profile visits, cost per profile visit, Instagram follows, and a custom metric for spend ÷ Instagram follows.
2. Check follow rate weekly; under 10%, fix the bio, pinned posts and highlights before raising spend.
3. Test Instagram-only placements for profile visits alongside the cross-platform Engagement goal.
4. Keep 6–10 distinct creatives running; refresh on frequency over 3 with CTR falling.
5. Start the Book-click conversion and the roster-match sheet now; within a season PMT will have follower → DM → enrollment rates nobody publishes.

## Caveats
- US CPMs vary 2–3× across vendors (different samples). WordStream doesn't say whether its CTR is link or all clicks.
- Every paid follow-rate case comes from an agency showing a win, and paid follow counts can include organic follows.
- Sources not individually checked: Revealbot, AdEspresso, Varos, Tinuiti, Skai, Hootsuite, Sprout Social, Rival IQ, Statista; some figures came through secondary summaries.
