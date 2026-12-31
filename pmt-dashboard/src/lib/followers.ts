// The follower campaign: its starting numbers and the totals the dashboard shows.

import { daysBetween, type ISODate } from './dates';
import { refresh, recordOf } from './followerMonths';
import { applyFollowerReport, friendlyAdName, newMonthRecord, type PageTotals } from './followerReport';
import { NOV_11_REPORT } from './seed/followerReportNov11';
import { NOV_18_REPORT } from './seed/followerReportNov18';
import { NOV_30_REPORT } from './seed/followerReportNov30';
import { DEC_27_REPORT } from './seed/followerReportDec27';
import type { FollowerCampaign, FollowerPage, Platform, Settings } from './types';

export const PLATFORM_LABEL: Record<Platform, string> = { instagram: 'Instagram', facebook: 'Facebook' };

/** Booking rates for the "if this many followers book" table. */
export const BOOKING_RATES = [0.005, 0.01, 0.02];

export interface FollowerSummary {
  days: number;
  spend: number;
  /** Follows Meta credits to the ads ("Follows or likes"); null when the report didn't have it. */
  adFollows: number | null;
  adViews: number;
  /** People the ads reached (Meta's campaign total). */
  adReach: number | null;
  profileVisits: number;
  /** New follows on both pages, from the ads and on their own. */
  newFollows: number;
  unfollows: number | null;
  startTotal: number;
  nowTotal: number;
  growth: number | null;
  costPerFollower: number | null;
  costPerAdFollower: number | null;
  messagers: number | null;
  profitPerStudent: number;
  breakEvenStudents: number | null;
  /** Break-even as a share of the new followers. */
  breakEvenShare: number | null;
  scenarios: { rate: number; students: number; profit: number; ladderProfit: number }[];
  /** New follows minus unfollows. */
  netFollows: number;
  /** Ads Manager details; null when the report didn't have them. */
  linkClicks: number | null;
  linkCtr: number | null;
  costPerClick: number | null;
  clicksAll: number | null;
  ctrAll: number | null;
  cpm: number | null;
  frequency: number | null;
  costPerVisit: number | null;
  engagements: number | null;
  igFollows: number | null;
  fbLikes: number | null;
  /** Facebook follows Meta ties to the ads: all the follows it credits, less the Instagram ones. */
  fbFollows: number | null;
  /** Visits from the ads, by page. */
  igProfileVisits: number | null;
  fbPageVisits: number | null;
  /** Share of all new follows that Meta credits to the ads. */
  creditedShare: number | null;
  /** The ads before this campaign: cost per new follower, and how many times better this campaign is. */
  previous: { label: string; spend: number; follows: number; costPerFollower: number; timesBetter: number | null } | null;
  /** Growth since before any ads ran. */
  sinceBeforeAds: { total: number; growth: number } | null;
  /** New follows a day before the campaign and during it, from the daily numbers. */
  pace: {
    before: { start: ISODate; end: ISODate; days: number } | null;
    during: number;
    perDay: Record<Platform, { before: number | null; during: number | null }>;
  } | null;
}

export function summarizeFollowers(f: FollowerCampaign, settings: Settings): FollowerSummary {
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const st = f.adStats ?? null;
  const spend = st?.spend ?? f.adSpend ?? sum(f.ads.map((a) => a.spend));
  const adFollowsList = f.ads.filter((a) => a.spend > 0).map((a) => a.follows);
  const adFollows = st ? (st.followsCredited ?? null) : adFollowsList.length && adFollowsList.every((x) => x !== null) ? sum(adFollowsList as number[]) : null;
  const newFollows = sum(f.pages.map((p) => p.follows));
  const startTotal = sum(f.pages.map((p) => p.startFollowers));
  const nowTotal = sum(f.pages.map((p) => p.nowFollowers));
  const known = (xs: (number | null | undefined)[]) => xs.filter((n): n is number => n !== null && n !== undefined);
  const messages = known(f.pages.map((p) => p.messagers));
  const unfollows = known(f.pages.map((p) => p.unfollows));
  const profitPerStudent = settings.prices.Basic * settings.profitMargin;
  const breakEvenStudents = spend && profitPerStudent ? Math.ceil(spend / profitPerStudent - 1e-9) : null;
  const adViews = st?.impressions ?? sum(f.ads.map((a) => a.views));
  const visits = st?.visits ?? sum(f.ads.map((a) => a.profileVisits));
  const ratio = (a: number | null | undefined, b: number | null | undefined) => (a != null && b ? a / b : null);
  const costPerFollower = newFollows ? spend / newFollows : null;
  const prev = f.previous && f.previous.follows ? { ...f.previous, costPerFollower: f.previous.spend / f.previous.follows } : null;
  const beforeTotal = f.beforeAds ? f.beforeAds.instagram + f.beforeAds.facebook : null;
  return {
    days: Math.max(1, daysBetween(f.start, f.asOf)),
    spend,
    adFollows,
    adViews,
    adReach: st?.reach ?? f.adReach ?? null,
    profileVisits: visits,
    newFollows,
    unfollows: unfollows.length ? sum(unfollows) : null,
    startTotal,
    nowTotal,
    growth: startTotal ? nowTotal / startTotal - 1 : null,
    costPerFollower,
    costPerAdFollower: adFollows ? spend / adFollows : null,
    messagers: messages.length ? sum(messages) : null,
    profitPerStudent,
    breakEvenStudents,
    breakEvenShare: breakEvenStudents !== null && newFollows ? breakEvenStudents / newFollows : null,
    scenarios: BOOKING_RATES.map((rate) => {
      const students = newFollows * rate;
      return { rate, students, profit: students * profitPerStudent, ladderProfit: students * f.ladderPrice * settings.profitMargin };
    }),
    pace: paceOf(f),
    netFollows: newFollows - (unfollows.length ? sum(unfollows) : 0),
    linkClicks: st?.linkClicks ?? null,
    linkCtr: ratio(st?.linkClicks, st?.impressions),
    costPerClick: st?.linkClicks ? spend / st.linkClicks : null,
    clicksAll: st?.clicksAll ?? null,
    ctrAll: ratio(st?.clicksAll, st?.impressions),
    cpm: adViews ? (spend / adViews) * 1000 : null,
    frequency: st?.frequency ?? ratio(st?.impressions, st?.reach),
    costPerVisit: visits ? spend / visits : null,
    engagements: st?.engagements ?? null,
    igFollows: st?.igFollows ?? null,
    fbLikes: st?.fbLikes ?? null,
    // A report that lists Facebook follows gives them; one that only has Facebook likes says null; older ones are worked out.
    fbFollows: st?.fbFollows !== undefined ? st.fbFollows : st?.followsCredited != null && st.igFollows != null ? st.followsCredited - st.igFollows : null,
    igProfileVisits: st?.igProfileVisits ?? null,
    fbPageVisits: st?.fbPageVisits ?? (st?.visits != null && st.igProfileVisits != null ? st.visits - st.igProfileVisits : null),
    creditedShare: adFollows !== null && newFollows ? adFollows / newFollows : null,
    previous: prev ? { ...prev, timesBetter: costPerFollower ? prev.costPerFollower / costPerFollower : null } : null,
    sinceBeforeAds: beforeTotal ? { total: beforeTotal, growth: nowTotal / beforeTotal - 1 } : null,
  };
}

function paceOf(f: FollowerCampaign): FollowerSummary['pace'] {
  const daily = f.daily ?? [];
  // Compare with days that had no ads at all when the report marks them, else every day before the campaign.
  const before = f.baseline ? daily.filter((d) => d.date >= f.baseline!.start && d.date <= f.baseline!.end) : daily.filter((d) => d.date < f.start);
  const during = daily.filter((d) => d.date >= f.start && d.date <= f.asOf);
  if (!during.length) return null;
  const avg = (list: typeof daily, p: Platform) => (list.length ? list.reduce((n, d) => n + d[p], 0) / list.length : null);
  return {
    before: before.length ? { start: before[0].date, end: before[before.length - 1].date, days: before.length } : null,
    during: during.length,
    perDay: {
      instagram: { before: avg(before, 'instagram'), during: avg(during, 'instagram') },
      facebook: { before: avg(before, 'facebook'), during: avg(during, 'facebook') },
    },
  };
}

/** The first placeholder questions, swapped for the real ones below if nobody edited them. */
export const FIRST_SEED_QUESTIONS = ['Asked whether classes are taught in Spanish', 'Asked which range is closest to them'];

/** From PMT's messages and ad comments, Nov 7–11. No names. */
export const SEED_QUESTIONS = [
  'Lives in Watsonville and asked if classes are taught in Spanish. Pointed to the Salinas range at Laguna Seca. (Instagram message)',
  'Asked if there’s a class near Sacramento. (Comment on the “Learn to ride the right way” ad)',
  'Already has an M1 license and wants practice on a training bike. Asked the price and location, and needs an interpreter. (Instagram message)',
  'Lives in Monterey and asked the price and whether a training bike is included. Answered: $425 at the Salinas range, bike included, plus helmet and gloves if needed. (Facebook comment)',
  'Said “Yes, looking for more information” and was asked where they live and whether they already have a license. (Facebook comment)',
];

/** When the Nov 1–10 screenshots were taken (11:09 AM Pacific). */
export const FIRST_SEED_TIME = '2026-11-10T19:09:00.000Z';
/** When the Nov 1–11 report was pulled. */
export const NOV_11_TIME = '2026-11-12T20:00:00.000Z';
/** When the Nov 1–18 data pack was pulled (about 1:15pm Pacific). */
export const NOV_18_TIME = '2026-11-18T21:15:00.000Z';
/** When the November final report was pulled (about 1am Pacific, Dec 1). */
export const NOV_30_TIME = '2026-12-01T09:00:00.000Z';
/** When the December report (Dec 1–27) was pulled. */
export const DEC_27_TIME = '2026-12-28T20:00:00.000Z';

/** Short names PMT sees for ads that arrived in reports, by their Ads Manager name. */
const FRIENDLY: Record<string, string> = {
  'Learn right way V2 staging hi': 'Learn to ride the right way (V2, new photo)',
  'Learn right way V3 white helmet': 'Learn to ride the right way (V3, white helmet)',
};

/** Each first ad's name in Ads Manager, so uploaded reports find it. */
const META_NAMES: Record<string, string> = {
  'fad-1': 'ad1 - Been off the Bike 4 years?',
  'fad-2': 'ad 2 - dreading DMV test',
  'fad-3': 'ad3 - Learn2Ride the right way',
  'fad-4': 'ad4 - parents under21',
};

/** The campaign as it starts out: November and December, each its own month, and the two added up. */
export function seedFollowers(): FollowerCampaign {
  // A new dashboard starts with the follower tab hidden from the client.
  return { ...upgradeFollowers(firstSeedFollowers()), enabled: false };
}

/** The first day and last day the saved November record must cover before December is added next to it. */
export const NOVEMBER = { start: '2026-11-01', end: '2026-11-30' } as const;

export interface FollowerWeek {
  start: ISODate;
  end: ISODate;
  instagram: number;
  facebook: number;
  /** Visits to the pages from the ads, when the report has them day by day. */
  visits: number | null;
}

/** New followers (from any source) in 7-day blocks from the 1st of each month, so no week spans two months; a month's last block can be shorter. */
export function followersByWeek(f: FollowerCampaign): FollowerWeek[] {
  const visits = new Map((f.dailyVisits ?? []).map((d) => [d.date, d.visits]));
  const weeks = new Map<ISODate, FollowerWeek>();
  for (const d of f.daily ?? []) {
    if (d.date < f.start || d.date > f.asOf) continue;
    const first = Math.floor((Number(d.date.slice(8, 10)) - 1) / 7) * 7 + 1;
    const start = `${d.date.slice(0, 8)}${String(first).padStart(2, '0')}`;
    const w = weeks.get(start) ?? { start, end: d.date, instagram: 0, facebook: 0, visits: null };
    if (d.date > w.end) w.end = d.date;
    w.instagram += d.instagram;
    w.facebook += d.facebook;
    const v = visits.get(d.date);
    if (v !== undefined) w.visits = (w.visits ?? 0) + v;
    weeks.set(start, w);
  }
  return [...weeks.values()].sort((a, b) => (a.start < b.start ? -1 : 1));
}

/** New followers in the page totals that the day-by-day numbers don't have (a day Meta hadn't reported yet), so the weeks still add up to the month. */
export function followersNotByDay(f: FollowerCampaign, weeks: FollowerWeek[]): { instagram: number; facebook: number; visits: number | null } {
  const gap = (k: Platform) => Math.max(0, (f.pages.find((p) => p.platform === k)?.follows ?? 0) - weeks.reduce((n, w) => n + w[k], 0));
  const byDay = weeks.some((w) => w.visits !== null) ? weeks.reduce((n, w) => n + (w.visits ?? 0), 0) : null;
  const visits = byDay !== null && f.adStats?.visits != null ? Math.max(0, f.adStats.visits - byDay) : null;
  return { instagram: gap('instagram'), facebook: gap('facebook'), visits };
}

/** November as it stood before December's report came in. */
export function seedNovember(): FollowerCampaign {
  return upgradeFollowers(firstSeedFollowers(), { through: 'november' });
}

/**
 * Fills in what older saved campaigns lack, and brings never-edited starting numbers up to the latest report that came
 * with the dashboard. A campaign saved as one record becomes its months: the saved November stays the November record,
 * and December's report (which came with the dashboard) is added as its own month, but only when the saved dates are
 * Nov 1–30. Otherwise nothing is changed and savedRange says what was found.
 */
export function upgradeFollowers(f: FollowerCampaign, opts: { through?: 'november' } = {}): FollowerCampaign {
  if (f.months?.length || f.sofar) {
    const top = { ...f, ...textUpdates(f) };
    return refresh(JSON.stringify(top.questions) === JSON.stringify(FIRST_SEED_QUESTIONS) ? { ...top, questions: SEED_QUESTIONS } : top);
  }
  const { pastMonths, ...cur } = f;
  const one = upgradeRecord(cur);
  if (opts.through === 'november') return one;
  // Saved after the December update of the dashboard: December on top, November under pastMonths.
  const records = [...(pastMonths ?? []).map((m) => upgradeRecord(m)), one];
  const first = records[0];
  if (first.start !== NOVEMBER.start || first.asOf !== NOVEMBER.end)
    return { ...one, ...(pastMonths ? { pastMonths } : {}), savedRange: { start: first.start, end: first.asOf } };
  let n = 0;
  const newId = () => `fad-dec-${++n}`;
  if (!records.some((r) => r.start === DEC_27_REPORT.periodStart))
    records.push({ ...newMonthRecord(records[records.length - 1], DEC_27_REPORT, newId), updatedAt: DEC_27_TIME });
  const settings = { ...one, ...textUpdates(one) };
  // Zach asked (Dec 30, 2026) for the follower tab to be shown to PMT with this update. It happens once, while the saved
  // numbers are read as months for the first time; after the next save the show/hide switch is his again.
  return refresh({
    ...settings,
    enabled: true,
    nextHtml: settings.nextHtml === NEXT ? DEC_NEXT : settings.nextHtml,
    months: records.map(recordOf),
    sofar: null,
  });
}

/** One saved record brought up to date: the November reports that came with the dashboard, and repairs of older saves. */
function upgradeRecord(f: FollowerCampaign): FollowerCampaign {
  let next: FollowerCampaign = { ...f, ads: f.ads.map((a) => (a.metaName || !META_NAMES[a.id] ? a : { ...a, metaName: META_NAMES[a.id] })) };
  // Reports that came in with an update of the dashboard itself, applied in order while nobody has saved over them.
  let n = 0;
  const newId = () => `fad-new-${++n}`;
  if (next.updatedAt === FIRST_SEED_TIME) next = { ...applyFollowerReport(next, NOV_11_REPORT, newId), updatedAt: NOV_11_TIME };
  if (next.updatedAt === NOV_11_TIME) next = { ...applyFollowerReport(next, NOV_18_REPORT, newId), updatedAt: NOV_18_TIME };
  if (next.updatedAt === NOV_18_TIME) next = { ...applyFollowerReport(next, NOV_30_REPORT, newId), updatedAt: NOV_30_TIME };
  // November saved before the dashboard could read the final files (every ad at 0 visits, no Ads Manager totals),
  // or with the first reading of them: the final numbers fill in. Text, pictures and the show/hide switch stay.
  if (missesNovemberFinal(next)) next = applyFollowerReport(next, NOV_30_REPORT, newId);
  // November saved before the app-screen numbers were added: Instagram's own views, video and non-follower shares.
  if (next.start === NOV_30_REPORT.periodStart && next.asOf === NOV_30_REPORT.periodEnd && !next.pages.some((p) => p.fromNonFollowers))
    next = { ...next, pages: next.pages.map((p) => withScreens(p, NOV_30_REPORT.pages[p.platform])) };
  // …or before the Facebook vs Instagram rows carried the whole path (reach, clicks, follows): they fill in.
  const split = NOV_30_REPORT.extra?.platformSplit;
  if (next.start === NOV_30_REPORT.periodStart && next.asOf === NOV_30_REPORT.periodEnd && split && (next.platformSplit ?? []).every((r) => r.reach == null))
    next = { ...next, platformSplit: split };
  next = { ...next, ads: next.ads.map((a) => (a.metaName && FRIENDLY[a.metaName] && a.name === friendlyAdName(a.metaName) ? { ...a, name: FRIENDLY[a.metaName] } : a)) };
  // November's Facebook follows (229) came from the Ads Manager screen; later months only have Facebook likes.
  if (next.start === NOV_30_REPORT.periodStart && next.adStats && next.adStats.fbFollows === undefined && next.adStats.followsCredited === 419)
    next = { ...next, adStats: { ...next.adStats, fbFollows: 229 } };
  if (next.start === DEC_27_REPORT.periodStart && next.nextHtml === NEXT) next = { ...next, nextHtml: DEC_NEXT };
  // Newer wording replaces the first text, unless it was already edited.
  next = { ...next, ...textUpdates(next) };
  // The real questions replace the first placeholders, unless those were already edited.
  if (JSON.stringify(next.questions) === JSON.stringify(FIRST_SEED_QUESTIONS)) next = { ...next, questions: SEED_QUESTIONS };
  return next;
}

function textUpdates(f: FollowerCampaign): Partial<FollowerCampaign> {
  return { ...(f.whyHtml === SEED_WHY ? { whyHtml: WHY } : {}), ...(f.nextHtml === SEED_NEXT ? { nextHtml: NEXT } : {}) };
}

function withScreens(p: FollowerPage, s: PageTotals | undefined): FollowerPage {
  if (!s) return p;
  const doubled = p.platform === 'instagram' && p.views === 41052;
  return {
    ...p,
    ...(doubled ? { views: s.views } : {}),
    threeSecondViews: s.threeSecondViews ?? p.threeSecondViews,
    watchMinutes: s.watchMinutes ?? p.watchMinutes,
    fromNonFollowers: s.fromNonFollowers,
    change: {
      ...p.change,
      ...(doubled && s.change?.views !== undefined ? { views: s.change.views } : {}),
      ...(s.change?.threeSecondViews !== undefined ? { threeSecondViews: s.change.threeSecondViews } : {}),
      ...(s.change?.watchMinutes !== undefined ? { watchMinutes: s.change.watchMinutes } : {}),
    },
  };
}

function missesNovemberFinal(f: FollowerCampaign): boolean {
  if (f.start !== NOV_30_REPORT.periodStart || f.asOf > NOV_30_REPORT.periodEnd) return false;
  return !f.adStats || f.adStats.spend === 525.45 || f.ads.every((a) => !a.profileVisits);
}

/** Nov 1–10 numbers from Meta Business Suite (ads and Insights), plus the week 1 report's value points. */
function firstSeedFollowers(): FollowerCampaign {
  const now = FIRST_SEED_TIME;
  return {
    enabled: false,
    name: 'Follower ads · All 7 ranges',
    start: '2026-11-01',
    asOf: '2026-11-10',
    locations: ['Eureka', 'Cloverdale', 'Woodland / Sacramento', 'Livermore', 'San Bruno', 'South San Francisco', 'Salinas'],
    areaNote: 'Ads run to people within about 50 miles of each range (a little wider around Eureka).',
    ads: [
      { id: 'fad-3', name: 'Learn to ride the right way', spend: 120.97, follows: 126, profileVisits: 896, views: 22300 },
      { id: 'fad-4', name: 'Parents of riders under 21', spend: 10.69, follows: 13, profileVisits: 70, views: 1215 },
      { id: 'fad-2', name: 'Dreading the DMV test?', spend: 10.86, follows: 10, profileVisits: 78, views: 1638 },
      { id: 'fad-1', name: 'Been off the bike for years?', spend: 17.03, follows: 5, profileVisits: 63, views: 1830 },
    ],
    pages: [
      {
        platform: 'instagram',
        startFollowers: 466,
        nowFollowers: 571,
        follows: 111,
        unfollows: 6,
        reach: 6600,
        views: 10800,
        interactions: 186,
        messagers: 8,
        topCities: [
          { city: 'San Francisco, CA', share: 0.044 },
          { city: 'San Jose, CA', share: 0.04 },
          { city: 'Salinas, CA', share: 0.028 },
          { city: 'Livermore, CA', share: 0.026 },
          { city: 'Sacramento, CA', share: 0.021 },
        ],
      },
      {
        platform: 'facebook',
        startFollowers: 599,
        nowFollowers: 682,
        follows: 83,
        unfollows: 0,
        reach: 13700,
        views: 24500,
        interactions: 163,
        messagers: 1,
        topCities: [
          { city: 'San Jose, CA', share: 0.157 },
          { city: 'Livermore, CA', share: 0.023 },
          { city: 'San Francisco, CA', share: 0.023 },
          { city: 'Salinas, CA', share: 0.018 },
          { city: 'Fremont, CA', share: 0.013 },
        ],
      },
    ],
    history: [
      { date: '2026-11-01', instagram: 466, facebook: 599 },
      { date: '2026-11-10', instagram: 571, facebook: 682 },
    ],
    questions: SEED_QUESTIONS,
    ladderPrice: 1300,
    whyHtml: SEED_WHY,
    nextHtml: SEED_NEXT,
    updatedAt: now,
  };
}

const SEED_WHY = `<p>Every follower is a local rider, or rider-to-be, who raised their hand and said "show me more." The ads only reach people near PMT's ranges, and Meta shows them to people interested in riding. Now PMT can reach them again and again, for free.</p>
<ol>
<li><strong>The warmest audience there is.</strong> Meta can show ads to people who already follow PMT. Industry benchmarks show warm audiences like this book 5–15% of the time, compared with 1–3% for strangers. (General benchmarks, not PMT numbers.)</li>
<li><strong>People buy from brands they follow.</strong> In a Sprout Social survey, 9 in 10 people said they'll buy from brands they follow.</li>
<li><strong>Locals check out businesses on social.</strong> 73% of people used social media to find a local business in the past month (SOCi, 2025). An active page full of students and coaches puts a nervous first-timer at ease.</li>
<li><strong>Free reach for open seats.</strong> Every post about open seats, new dates or gift certificates goes out free to local riders who already care.</li>
<li><strong>One follower can take every class.</strong> A beginner today can be an Intermediate or ARC student next year. A follower is worth a rider's whole journey, not just one class.</li>
<li><strong>Word of mouth.</strong> Followers tag friends and share posts with their riding buddies.</li>
<li><strong>A live focus group.</strong> Comments and messages show what riders worry about and want next, which makes the next ads better.</li>
<li><strong>Value to partners.</strong> A large, local rider audience is something dealerships, gear shops and event organizers want to reach.</li>
</ol>`;

const SEED_NEXT = `<h3>Our plan for the next two weeks</h3>
<ol>
<li><strong>Raise the budget to about $20 a day</strong> (about $600 a month).</li>
<li><strong>Make more of what's working.</strong> The "Learn to ride the right way" ad brings in most of the follows. We'll make new versions of it and keep testing the parent and DMV ads.</li>
<li><strong>Welcome every new follower.</strong> Each one gets a personal message within a day, and the page keeps posting open seats by town, riding tips and student wins.</li>
<li><strong>Show class offers to followers.</strong> A small ad will show Basic and Intermediate classes to people who already follow PMT, the cheapest audience to book.</li>
</ol>
<h3>How we'll see which followers become students</h3>
<ul>
<li>Add "Instagram" and "Facebook" to the "How did you hear about us?" question when people book.</li>
<li>Finish the Meta Pixel sign-up tracking, so bookings can be traced back to the ads.</li>
<li>Note every message conversation that turns into a booking.</li>
</ul>`;

const WHY = `<p><strong>Why follower ads, instead of sending people straight to the website?</strong> Most people who see an ad on Facebook or Instagram aren't ready to book a class that day. When an ad sends a stranger to a booking page before they're ready, they leave, and the money spent reaching them is gone. Follower ads cast a net instead: the ad asks for a follow, and PMT keeps the person.</p>
<ol>
<li><strong>Only local, interested people.</strong> The ads only run within about 50 miles of PMT's ranges, and Meta shows them to people interested in riding. These followers aren't random accounts around the world; they're riders and riders-to-be who can take a class.</li>
<li><strong>The pages earn the follow.</strong> The profiles were rebuilt (bio, photo, branding, clear messaging), and new posts, reels and Stories go out every day, so a visitor has a reason to follow.</li>
<li><strong>Followers can be reached again and again, for free.</strong> Every post about open seats, new dates, gift certificates or riding tips reaches them without paying for another ad.</li>
<li><strong>Trust builds over time.</strong> Seeing real students, coaches and classes week after week helps a nervous first-timer get to know, like and trust PMT. When they're ready, PMT is who they call.</li>
<li><strong>The warmest audience to advertise to.</strong> Meta can show class offers to people who already follow PMT. Warm audiences typically book far more often than strangers (industry benchmarks: 5–15% versus 1–3%).</li>
<li><strong>Keep training.</strong> The message to every follower: don't stop at the license. Basic, then Intermediate, ARC, Track ARC and Ride to Mastery. A follower becomes a student, and a student becomes a lifelong student, worth many classes instead of one.</li>
</ol>`;

const NEXT = `<h3>Our plan for December and January</h3>
<ol>
<li><strong>Keep the follower ads running</strong> at about $21 a day.</li>
<li><strong>Lead with the winning image.</strong> The new "Learn to ride the right way" photo (V2) turned the most visits into follows. We'll keep testing fresh versions of it and pause what doesn't work, like ad1 and V3 in November.</li>
<li><strong>Give parents their own ad.</strong> The "Is your kid asking to ride?" ad had the best click-through rate. Its own ad set lets it get its own budget.</li>
<li><strong>Answer every comment and message within a few hours</strong>, and follow up with everyone who asked about a class.</li>
<li><strong>Nurture the followers</strong> with open seats by range, student wins, real coaches on camera and the "keep training" message, so followers turn into students.</li>
</ol>
<h3>Counting the followers who become students</h3>
<ul>
<li>Add "Instagram" and "Facebook" to the "How did you hear about us?" question when people book.</li>
<li>Check the people who asked about a class against PMT's bookings.</li>
<li>Finish the Meta Pixel sign-up tracking, so bookings can be traced back to the ads.</li>
</ul>`;

/** The plan after December's report. Replaces November's plan when that was never edited. */
export const DEC_NEXT = `<h3>Our plan for January</h3>
<ol>
<li><strong>Fresh ads.</strong> The "Learn to ride the right way" photo (V2) is still the best for follows, but it got more expensive in the last week of December. A new version is built and ready to go.</li>
<li><strong>Keep the "Learn2Ride the right way" ad on.</strong> It brought 11 of the 21 people who asked about a class, for about $11 each.</li>
<li><strong>Keep Facebook in the mix.</strong> Instagram turns more visits into followers, but most of the people who asked about a class came through Facebook.</li>
<li><strong>More posts like the Christmas one.</strong> "Ten California rides on one map" reached 14,061 people with no ad money. A local list, a strong opinion and a guide people comment to get.</li>
<li><strong>Post ahead for busy weeks</strong>, so there's no quiet stretch like Dec 11–15.</li>
<li><strong>Help in Spanish.</strong> 5 of the 21 people who asked wrote in Spanish. A Spanish reply ready to send, and one Spanish ad to test.</li>
<li><strong>Answer every comment and message within a few hours</strong>, and follow up with everyone who asked about a class.</li>
</ol>
<h3>Counting the followers who become students</h3>
<ul>
<li>Add "Instagram" and "Facebook" to the "How did you hear about us?" question when people book.</li>
<li>Check the people who asked about a class against PMT's bookings.</li>
<li>Finish the Meta Pixel sign-up tracking, so bookings can be traced back to the ads.</li>
</ul>`;
