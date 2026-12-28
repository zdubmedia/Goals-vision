// Reads the older one-row-per-number follower report CSV, and applies any report (see followerPack.ts for the monthly
// files) to the campaign: in place for the same month, or as a new month that keeps the last one under pastMonths.

import { daysBetween, isISODate, type ISODate } from './dates';
import { parseNumber, type Table } from './tabular';
import type { AdStats, FollowerAd, FollowerCampaign, FollowerDay, FollowerPage, PageMetric, Platform } from './types';

export const REQUIRED_COLUMNS = ['period_start', 'period_end', 'source', 'platform', 'level', 'ad', 'date', 'breakdown_type', 'breakdown_value', 'metric', 'value'];

interface AdTotals {
  spend: number | null;
  reach: number | null;
  impressions: number | null;
  igFollows: number | null;
  results: number | null;
}

export interface PageTotals {
  newFollows: number | null;
  visits: number | null;
  views: number | null;
  reach: number | null;
  interactions: number | null;
  conversations: number | null;
  unfollows: number | null;
  linkClicks?: number | null;
  threeSecondViews?: number | null;
  watchMinutes?: number | null;
  fromNonFollowers?: FollowerPage['fromNonFollowers'];
  viewsFromAds?: number | null;
  viewsOrganic?: number | null;
  /** Meta's % change against the 30 days before (0.25 = +25%). */
  change?: Partial<Record<PageMetric, number>>;
}

/** Extra details a full data pack carries, copied onto the campaign as they are. */
export type ReportExtras = Partial<
  Pick<
    FollowerCampaign,
    | 'adStats'
    | 'placements'
    | 'platformSplit'
    | 'ageBands'
    | 'genders'
    | 'dailyVisits'
    | 'phases'
    | 'pace'
    | 'previous'
    | 'beforeAds'
    | 'content'
    | 'leads'
    | 'inbox'
    | 'followerMix'
    | 'notes'
  >
>;

export interface ReportAd extends AdTotals {
  metaName: string;
  /** Facebook + Instagram "Follows or likes". */
  followsCredited?: number | null;
  status?: string;
  launched?: ISODate | null;
  lastDelivery?: ISODate | null;
  linkClicks?: number | null;
  engagements?: number | null;
}

export interface FollowerReport {
  periodStart: ISODate;
  periodEnd: ISODate;
  campaign: string;
  totals: AdTotals | null;
  ads: ReportAd[];
  pages: Partial<Record<Platform, PageTotals>>;
  followers: Partial<Record<Platform, { total: number; date: ISODate }>>;
  daily: FollowerDay[];
  /** Followers when the campaign started, when the report gives them. */
  startFollowers?: Partial<Record<Platform, number>>;
  topCities?: Partial<Record<Platform, { city: string; share: number }[]>>;
  baseline?: { start: ISODate; end: ISODate } | null;
  adPeriods?: { label: string; start: ISODate; end: ISODate }[];
  otherCampaigns?: { name: string; spend: number; detail: string }[];
  extra?: ReportExtras;
}

export type ParseResult = { ok: true; report: FollowerReport; warnings: string[] } | { ok: false; errors: string[] };

const s = (v: unknown) => String(v ?? '').trim();
const low = (v: unknown) => s(v).toLowerCase();

function platformOf(v: unknown): Platform | null {
  const p = low(v);
  if (p === 'instagram') return 'instagram';
  if (p === 'facebook') return 'facebook';
  return null;
}

/** Whether a "period" row is the campaign itself (not the before-campaign comparison or a 28-day window). */
function isCampaignPeriod(r: Record<string, unknown>): boolean {
  const text = `${low(r.breakdown_value)} ${low(r.note)}`;
  return /campaign/.test(text) && !/before/.test(text);
}

export function parseFollowerReport(table: Table): ParseResult {
  const missing = REQUIRED_COLUMNS.filter((c) => !table.headers.includes(c));
  if (missing.length) {
    return {
      ok: false,
      errors: [`This isn't the follower report format: it's missing the column${missing.length > 1 ? 's' : ''} ${missing.join(', ')}. See the report guide.`],
    };
  }
  const rows = table.rows;
  const periodStart = s(rows.find((r) => isISODate(s(r.period_start)))?.period_start);
  const periodEnd = s(rows.find((r) => isISODate(s(r.period_end)))?.period_end);
  if (!isISODate(periodStart) || !isISODate(periodEnd)) return { ok: false, errors: ['period_start and period_end must be dates like 2026-11-01.'] };

  const num = (r: Record<string, unknown>) => parseNumber(r.value);
  const fromAds = (r: Record<string, unknown>) => /ads manager/.test(low(r.source));
  const fromSuite = (r: Record<string, unknown>) => /business suite/.test(low(r.source));
  const noBreakdown = (r: Record<string, unknown>) => !s(r.breakdown_type) && !s(r.date);

  const adTotals = (list: Record<string, unknown>[]): AdTotals => {
    const get = (m: string) => {
      const r = list.find((x) => low(x.metric) === m);
      return r ? num(r) : null;
    };
    return { spend: get('spend'), reach: get('reach'), impressions: get('impressions'), igFollows: get('ig_follows'), results: get('results_profile_and_page_visits') };
  };

  const campaignRows = rows.filter((r) => fromAds(r) && low(r.level) === 'campaign' && noBreakdown(r));
  const totals = campaignRows.length ? adTotals(campaignRows) : null;

  const byAd = new Map<string, Record<string, unknown>[]>();
  for (const r of rows) {
    if (!fromAds(r) || low(r.level) !== 'ad' || !noBreakdown(r) || !s(r.ad)) continue;
    byAd.set(s(r.ad), [...(byAd.get(s(r.ad)) ?? []), r]);
  }
  const ads = [...byAd].map(([metaName, list]) => ({ metaName, ...adTotals(list) }));

  const pages: FollowerReport['pages'] = {};
  const followers: FollowerReport['followers'] = {};
  const days = new Map<ISODate, FollowerDay>();
  for (const r of rows) {
    if (!fromSuite(r)) continue;
    const p = platformOf(r.platform);
    const v = num(r);
    if (!p || v === null) continue;
    const metric = low(r.metric);
    const kind = low(r.breakdown_type);
    if (kind === 'period' && low(r.level) === 'account' && isCampaignPeriod(r)) {
      const t = (pages[p] ??= { newFollows: null, visits: null, views: null, reach: null, interactions: null, conversations: null, unfollows: null });
      if (metric === 'new_follows') t.newFollows = v;
      else if (metric === 'profile_visits' || metric === 'page_visits') t.visits = v;
      else if (metric === 'views') t.views = v;
      else if (metric === 'reach' || metric === 'viewers') t.reach = v;
      else if (metric === 'content_interactions') t.interactions = v;
      else if (metric === 'messaging_conversations_started') t.conversations = v;
      else if (metric === 'unfollows') t.unfollows = v;
    } else if (kind === 'snapshot' && metric === 'followers_total') {
      const date = isISODate(s(r.date)) ? s(r.date) : periodEnd;
      if (!followers[p] || date >= followers[p]!.date) followers[p] = { total: v, date };
    } else if (kind === 'day' && low(r.level) === 'account' && metric === 'new_follows' && isISODate(s(r.date))) {
      const d = days.get(s(r.date)) ?? { date: s(r.date), instagram: 0, facebook: 0 };
      d[p] = v;
      days.set(d.date, d);
    }
  }

  const errors: string[] = [];
  if (!totals?.spend && !ads.length) errors.push('No Ads Manager totals found (campaign or ad rows with spend).');
  if (!Object.keys(pages).length) errors.push('No Business Suite page totals found for the campaign period (breakdown_type "period").');
  if (errors.length) return { ok: false, errors };

  const warnings: string[] = [];
  const adSpend = ads.reduce((n, a) => n + (a.spend ?? 0), 0);
  if (totals?.spend && ads.length && Math.abs(adSpend - totals.spend) > 0.05) {
    warnings.push(`The ads' spend adds up to $${adSpend.toFixed(2)}, but the campaign total says $${totals.spend.toFixed(2)}. Check that every ad is in the file.`);
  }
  for (const p of ['instagram', 'facebook'] as const) {
    if (!pages[p]) warnings.push(`No ${p === 'instagram' ? 'Instagram' : 'Facebook'} page totals; those numbers stay as they were.`);
    else if (pages[p]!.newFollows === null) warnings.push(`No new_follows for ${p === 'instagram' ? 'Instagram' : 'Facebook'}.`);
    if (!followers[p]) warnings.push(`No followers_total for ${p === 'instagram' ? 'Instagram' : 'Facebook'}; "followers now" stays as it was.`);
  }
  if (!days.size) warnings.push('No daily new_follows rows, so the follows-per-day chart stays as it was.');

  return {
    ok: true,
    report: {
      periodStart,
      periodEnd,
      campaign: s(rows.find((r) => s(r.campaign))?.campaign),
      totals,
      ads,
      pages,
      followers,
      daily: [...days.values()].sort((a, b) => (a.date < b.date ? -1 : 1)),
    },
    warnings,
  };
}

/** A short name for PMT: "ad3 - Learn2Ride the right way" → "Learn2Ride the right way". */
export function friendlyAdName(metaName: string): string {
  const n = metaName.replace(/^ad\s*\d+\s*[-–:]\s*/i, '').trim() || metaName;
  return n[0].toUpperCase() + n.slice(1);
}

/** The campaign with the report's numbers in; names, text, images and questions are kept. */
export function applyFollowerReport(f: FollowerCampaign, rep: FollowerReport, newId: () => string): FollowerCampaign {
  const ads: FollowerAd[] = f.ads.map((a) => ({ ...a }));
  for (const r of rep.ads) {
    const match = ads.find((a) => (a.metaName ?? '').toLowerCase() === r.metaName.toLowerCase());
    const numbers: Omit<FollowerAd, 'id' | 'name'> = {
      spend: r.spend ?? 0,
      follows: r.followsCredited ?? r.igFollows ?? 0,
      igFollows: r.igFollows,
      profileVisits: r.results ?? 0,
      views: r.impressions ?? 0,
      reach: r.reach,
      ...(r.status !== undefined ? { status: r.status } : {}),
      ...(r.launched !== undefined ? { launched: r.launched } : {}),
      ...(r.lastDelivery !== undefined ? { lastDelivery: r.lastDelivery } : {}),
      ...(r.linkClicks !== undefined ? { linkClicks: r.linkClicks } : {}),
      ...(r.engagements !== undefined ? { engagements: r.engagements } : {}),
    };
    if (match) Object.assign(match, numbers);
    else ads.push({ id: newId(), name: friendlyAdName(r.metaName), metaName: r.metaName, ...numbers });
  }

  const pages = f.pages.map((p) => {
    const t = rep.pages[p.platform];
    const now = rep.followers[p.platform];
    if (!t && !now) return p;
    return {
      ...p,
      ...(t
        ? {
            follows: t.newFollows ?? p.follows,
            // A number the report doesn't have keeps its old value.
            unfollows: t.unfollows ?? p.unfollows,
            visits: t.visits ?? p.visits,
            reach: t.reach ?? p.reach,
            views: t.views ?? p.views,
            interactions: t.interactions ?? p.interactions,
            messagers: t.conversations ?? p.messagers,
            linkClicks: t.linkClicks ?? p.linkClicks,
            ...(t.threeSecondViews != null ? { threeSecondViews: t.threeSecondViews } : {}),
            ...(t.viewsFromAds != null ? { viewsFromAds: t.viewsFromAds } : {}),
            ...(t.viewsOrganic != null ? { viewsOrganic: t.viewsOrganic } : {}),
            ...(t.watchMinutes != null ? { watchMinutes: t.watchMinutes } : {}),
            ...(t.fromNonFollowers ? { fromNonFollowers: { ...p.fromNonFollowers, ...t.fromNonFollowers } } : {}),
            ...(t.change ? { change: { ...p.change, ...t.change } } : {}),
          }
        : {}),
      ...(now ? { nowFollowers: now.total } : {}),
      ...(rep.startFollowers?.[p.platform] !== undefined ? { startFollowers: rep.startFollowers[p.platform]! } : {}),
      ...(rep.topCities?.[p.platform]?.length ? { topCities: rep.topCities[p.platform]! } : {}),
    };
  });

  const countedOn = rep.followers.instagram?.date ?? rep.followers.facebook?.date ?? rep.periodEnd;
  const count = (platform: Platform) => pages.find((p) => p.platform === platform)?.nowFollowers ?? 0;
  const start = (platform: Platform) => pages.find((p) => p.platform === platform)?.startFollowers ?? 0;
  const history = [...f.history.filter((h) => h.date !== countedOn), { date: countedOn, instagram: count('instagram'), facebook: count('facebook') }].sort((a, b) =>
    a.date < b.date ? -1 : 1,
  );

  return {
    ...f,
    asOf: rep.periodEnd,
    countedOn,
    adReach: rep.totals?.reach ?? f.adReach ?? null,
    adSpend: rep.totals?.spend ?? null,
    ads,
    pages,
    // New days replace the same days; older days (the before-ads stretch) stay.
    daily: mergeDays(f.daily ?? [], rep.daily),
    history: rep.startFollowers ? history.map((h) => (h.date === f.start ? { date: f.start, instagram: start('instagram'), facebook: start('facebook') } : h)) : history,
    ...(rep.baseline !== undefined ? { baseline: rep.baseline } : {}),
    ...(rep.adPeriods ? { adPeriods: rep.adPeriods } : {}),
    ...(rep.otherCampaigns ? { otherCampaigns: rep.otherCampaigns } : {}),
    ...Object.fromEntries(Object.entries(rep.extra ?? {}).filter(([, v]) => v !== undefined)),
    // Ads Manager numbers a file doesn't have keep their old values.
    ...(rep.extra?.adStats && f.adStats ? { adStats: mergeStats(f.adStats, rep.extra.adStats) } : {}),
  };
}

function mergeStats(old: AdStats, fresh: AdStats): AdStats {
  const out = { ...old };
  for (const [k, v] of Object.entries(fresh) as [keyof AdStats, number | null | undefined][]) if (v !== null && v !== undefined) out[k] = v;
  return out;
}

function mergeDays(old: FollowerDay[], fresh: FollowerDay[]): FollowerDay[] {
  const byDate = new Map(old.map((d) => [d.date, d]));
  for (const d of fresh) byDate.set(d.date, d);
  return [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "November follower ads", for the month a campaign starts in. */
export function monthLabel(start: ISODate): string {
  return `${MONTH_NAMES[Number(start.slice(5, 7)) - 1]} follower ads`;
}

/** Whether a report covers a later month than the one the campaign holds now. */
export function isNewMonth(f: FollowerCampaign, rep: FollowerReport): boolean {
  return !!rep.periodStart && rep.periodStart > f.asOf;
}

/** Applies a report: the same month updates in place; a later month starts a new one and keeps this one under pastMonths. */
export function applyReport(f: FollowerCampaign, rep: FollowerReport, newId: () => string): FollowerCampaign {
  return isNewMonth(f, rep) ? startNewMonth(f, rep, newId) : applyFollowerReport(f, rep, newId);
}

/**
 * A new month: this month is kept as it stands (and stays viewable), and the new one starts from its followers, ads (with
 * their pictures), text and the comparisons it has built up: follows a day before any ads, each earlier month's spend and
 * new followers, and the months shaded on the follows-per-day chart.
 */
export function startNewMonth(f: FollowerCampaign, rep: FollowerReport, newId: () => string): FollowerCampaign {
  const { pastMonths = [], ...prev } = f;
  const label = monthLabel(prev.start);
  const spend = prev.adStats?.spend ?? prev.adSpend ?? prev.ads.reduce((n, a) => n + a.spend, 0);
  const follows = prev.pages.reduce((n, p) => n + p.follows, 0);
  const days = Math.max(1, daysBetween(prev.start, prev.asOf));
  const pace = [...(prev.pace ?? [])].map((p) =>
    p.label === label
      ? { ...p, spend, follows }
      : prev.previous && p.label === prev.previous.label && p.spend == null
        ? { ...p, spend: prev.previous.spend, follows: prev.previous.follows }
        : p,
  );
  if (!pace.some((p) => p.label === label)) pace.push({ label, perDay: Math.round((follows / days) * 10) / 10, spend, follows });
  const count = (plat: 'instagram' | 'facebook') => prev.pages.find((p) => p.platform === plat)?.nowFollowers ?? 0;
  const base: FollowerCampaign = {
    enabled: prev.enabled,
    name: prev.name,
    start: rep.periodStart,
    asOf: rep.periodStart,
    locations: prev.locations,
    areaNote: prev.areaNote,
    ladderPrice: prev.ladderPrice,
    whyHtml: prev.whyHtml,
    nextHtml: prev.nextHtml,
    questions: [],
    ads: prev.ads.map((a) => ({
      id: a.id,
      name: a.name,
      ...(a.metaName ? { metaName: a.metaName } : {}),
      ...(a.imageKeys ? { imageKeys: a.imageKeys } : {}),
      spend: 0,
      follows: 0,
      igFollows: null,
      profileVisits: 0,
      views: 0,
      reach: null,
    })),
    pages: prev.pages.map((p) => ({
      platform: p.platform,
      startFollowers: p.nowFollowers,
      nowFollowers: p.nowFollowers,
      follows: 0,
      unfollows: null,
      visits: null,
      reach: null,
      views: null,
      interactions: null,
      messagers: null,
      topCities: p.topCities,
    })),
    history: [...prev.history.filter((h) => h.date !== rep.periodStart), { date: rep.periodStart, instagram: count('instagram'), facebook: count('facebook') }].sort(
      (a, b) => (a.date < b.date ? -1 : 1),
    ),
    daily: prev.daily,
    baseline: prev.baseline,
    adPeriods: [...(prev.adPeriods ?? []).filter((p) => p.label !== label), { label, start: prev.start, end: prev.asOf }],
    beforeAds: prev.beforeAds,
    pace,
    previous: { label, spend, follows },
    followerMix: prev.followerMix,
    updatedAt: prev.updatedAt,
    pastMonths: [...pastMonths, prev].slice(-12),
  };
  return applyFollowerReport(base, rep, newId);
}
