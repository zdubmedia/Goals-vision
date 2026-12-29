// The follower campaign, month by month. Each month's report is kept as its own record; the numbers on top are the
// campaign so far: the latest campaign-so-far report when it reaches the newest month, else the months added up.
// People reached, viewers and frequency are never added across months (the same person can be reached in both).

import { daysBetween, type ISODate } from './dates';
import { applyFollowerReport, friendlyAdName, MONTH_NAMES, monthLabel, newMonthRecord, type FollowerReport } from './followerReport';
import { labelStart, sortPhases } from './phases';
import type { AdBreakdownRow, AdStats, ContentStats, FollowerAd, FollowerCampaign, FollowerPage, LeadStats, MonthReach, Platform } from './types';

/** What Meta's changes compare with: the same number of days just before the report ("the 57 days before"). */
export function comparedWith(f: FollowerCampaign): string {
  return `the ${f.changeDays ?? daysBetween(f.start, f.asOf)} days before`;
}

/** What uploads never touch: the words, the ads' names and pictures, and whether PMT sees the tab. */
const SETTINGS = ['enabled', 'name', 'locations', 'areaNote', 'ladderPrice', 'whyHtml', 'nextHtml', 'questions', 'savedRange'] as const;
type Settings = Pick<FollowerCampaign, (typeof SETTINGS)[number]>;

export const monthName = (d: ISODate) => MONTH_NAMES[Number(d.slice(5, 7)) - 1] ?? '';
const monthKey = (d: ISODate) => d.slice(0, 7);
const byStart = (a: FollowerCampaign, b: FollowerCampaign) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0);

function settingsOf(f: FollowerCampaign): Settings {
  return Object.fromEntries(SETTINGS.filter((k) => f[k] !== undefined).map((k) => [k, f[k]])) as Settings;
}

/** A record's own numbers, without the months, the campaign-so-far report or other views attached. */
export function recordOf(f: FollowerCampaign): FollowerCampaign {
  const { months: _m, sofar: _s, byMonth: _b, basis: _ba, pastMonths: _p, savedRange: _r, ...rest } = f;
  return rest;
}

/** The month records, oldest first. A campaign saved before months existed is its own single month. */
export function monthsOf(f: FollowerCampaign): FollowerCampaign[] {
  if (f.months?.length) return [...f.months].sort(byStart);
  return f.sofar || !f.start ? [] : [recordOf(f)];
}

/** The campaign's first day: its earliest record. */
export function campaignStart(f: FollowerCampaign): ISODate {
  return [...monthsOf(f).map((m) => m.start), ...(f.sofar ? [f.sofar.start] : [])].sort()[0] ?? f.start;
}

export interface ReportPlace {
  kind: 'month' | 'sofar';
  /** "December" or "Campaign so far". */
  label: string;
  /** The dates of the record this report replaces, when there is one. */
  replaces: { start: ISODate; end: ISODate } | null;
}

/**
 * Where a report goes. One that starts on the campaign's first day and runs past its first month is "campaign so far";
 * anything else is one month (the month it starts in). The same month again replaces that month.
 */
export function placeOf(f: FollowerCampaign, rep: FollowerReport): ReportPlace {
  const start = rep.periodStart || f.asOf;
  const end = rep.periodEnd || start;
  if (monthKey(start) !== monthKey(end) && start <= campaignStart(f))
    return { kind: 'sofar', label: 'Campaign so far', replaces: f.sofar ? { start: f.sofar.start, end: f.sofar.asOf } : null };
  const same = monthsOf(f).find((m) => monthKey(m.start) === monthKey(start));
  return { kind: 'month', label: monthName(start), replaces: same ? { start: same.start, end: same.asOf } : null };
}

/** Puts a report where it belongs and works out the campaign so far again. Text, pictures and the show/hide switch stay. */
export function addReport(f: FollowerCampaign, rep: FollowerReport, newId: () => string): FollowerCampaign {
  const months = monthsOf(f);
  const place = placeOf(f, rep);
  const base = { ...f, ...settingsOf(f) };
  if (place.kind === 'sofar') {
    // The same report again (or a newer one) replaces the last; the first starts from the campaign's first day.
    const start = months[0] ? blankFrom(months[0], months, rep.periodStart) : { ...recordOf(base), start: rep.periodStart, asOf: rep.periodStart };
    const sofar = applyFollowerReport({ ...(f.sofar ?? start), ads: withAllAds((f.sofar ?? start).ads, f.ads) }, rep, newId);
    return refresh({ ...base, months, sofar: { ...recordOf(sofar), updatedAt: new Date().toISOString() }, ads: knownAds(f.ads, sofar.ads) });
  }
  const i = months.findIndex((m) => monthKey(m.start) === monthKey(rep.periodStart || f.asOf));
  let rec: FollowerCampaign;
  if (i >= 0) rec = applyFollowerReport({ ...months[i], ads: withAllAds(months[i].ads, f.ads) }, rep, newId);
  else {
    const before = [...months].reverse().find((m) => m.asOf < rep.periodStart) ?? months[months.length - 1];
    rec = before ? newMonthRecord({ ...before, ads: withAllAds(before.ads, f.ads) }, rep, newId) : applyFollowerReport(recordOf(base), rep, newId);
  }
  rec = { ...recordOf(rec), updatedAt: new Date().toISOString() };
  const next = i >= 0 ? months.map((m, j) => (j === i ? rec : m)) : [...months, rec].sort(byStart);
  return refresh({ ...base, months: next, sofar: f.sofar ?? null, ads: knownAds(f.ads, rec.ads) });
}

/** The campaign on its first day, before any numbers: followers then, the days before the ads, and what came before. */
function blankFrom(first: FollowerCampaign, months: FollowerCampaign[], start: ISODate): FollowerCampaign {
  return {
    ...settingsOf(first),
    enabled: first.enabled,
    name: first.name,
    locations: first.locations,
    areaNote: first.areaNote,
    ladderPrice: first.ladderPrice,
    whyHtml: first.whyHtml,
    nextHtml: first.nextHtml,
    questions: [],
    start,
    asOf: start,
    ads: first.ads.map((a) => ({ id: a.id, name: a.name, ...(a.metaName ? { metaName: a.metaName } : {}), ...zeroAd })),
    pages: first.pages.map((p) => ({
      platform: p.platform,
      startFollowers: p.startFollowers,
      nowFollowers: p.startFollowers,
      follows: 0,
      unfollows: null,
      visits: null,
      reach: null,
      views: null,
      interactions: null,
      messagers: null,
      topCities: p.topCities,
    })),
    history: first.history.filter((h) => h.date <= start),
    daily: first.daily?.filter((d) => d.date < start),
    baseline: first.baseline,
    adPeriods: (first.adPeriods ?? []).filter((p) => !isMonthLabel(p.label, months) && p.end < start),
    beforeAds: first.beforeAds,
    pace: (first.pace ?? []).filter((p) => !isMonthLabel(p.label, months)),
    previous: first.previous,
    followerMix: first.followerMix,
    updatedAt: first.updatedAt,
  };
}

/** Every ad the campaign knows, so a report matches it by its Ads Manager name whichever month it ran in. */
function withAllAds(own: FollowerAd[], all: FollowerAd[]): FollowerAd[] {
  const blank = (a: FollowerAd): FollowerAd => ({
    id: a.id,
    name: a.name,
    ...(a.metaName ? { metaName: a.metaName } : {}),
    spend: 0,
    follows: null,
    igFollows: null,
    profileVisits: 0,
    views: 0,
    reach: null,
  });
  return [...own, ...all.filter((a) => !own.some((o) => o.id === a.id)).map(blank)];
}

/** The campaign's list of ads (names and pictures), with any new ad from a report added. */
function knownAds(all: FollowerAd[], fresh: FollowerAd[]): FollowerAd[] {
  return [...all, ...fresh.filter((a) => !all.some((o) => o.id === a.id)).map((a) => ({ ...a, name: a.name || friendlyAdName(a.metaName ?? '') }))];
}

/** One month as the page shows it: its own numbers, with the campaign's words, ad names and pictures. */
export function monthView(f: FollowerCampaign, i: number): FollowerCampaign {
  const months = monthsOf(f);
  const m = months[i];
  return { ...recordOf(m), ...settingsOf(f), ads: dress(m.ads, f.ads), pastMonths: months.slice(0, i), basis: 'month' };
}

/** The choices on the page: "Campaign so far", then each month, oldest first. None when there's only one month. */
export function monthChoices(f: FollowerCampaign): { label: string; start: ISODate; end: ISODate; view: () => FollowerCampaign }[] {
  const months = monthsOf(f);
  if (months.length < 2 && f.basis !== 'sofar') return [];
  return [
    { label: 'Campaign so far', start: f.start, end: f.asOf, view: () => f },
    ...months.map((m, i) => ({ label: monthName(m.start), start: m.start, end: m.asOf, view: () => monthView(f, i) })),
  ];
}

/** The ads' names and pictures come from the campaign's list, by id. */
function dress(ads: FollowerAd[], looks: FollowerAd[]): FollowerAd[] {
  return ads.map((a) => {
    const l = looks.find((x) => x.id === a.id);
    return l ? { ...a, name: l.name, ...(l.metaName ? { metaName: l.metaName } : {}), ...(l.imageKeys ? { imageKeys: l.imageKeys } : { imageKeys: undefined }) } : a;
  });
}

const zeroAd = { spend: 0, follows: null, igFollows: null, profileVisits: 0, views: 0, reach: null };
const isMonthLabel = (label: string, months: FollowerCampaign[]) => months.some((m) => label === monthLabel(m.start));

/** Works out the numbers on top again from the months and the campaign-so-far report. */
export function refresh(f: FollowerCampaign): FollowerCampaign {
  const months = monthsOf(f);
  const newest = months[months.length - 1];
  const sofar = f.sofar && (!newest || f.sofar.asOf >= newest.asOf) ? f.sofar : null;
  const added = months.length > 1 ? combine(months) : (newest ?? null);
  const view: FollowerCampaign = sofar ? { ...(added ?? {}), ...defined(sofar) } : (added ?? recordOf(f));
  const basis: FollowerCampaign['basis'] = sofar ? 'sofar' : months.length > 1 ? 'months' : 'month';
  return {
    ...recordOf(view),
    ...settingsOf(f),
    ads: dress(view.ads, f.ads).concat(f.ads.filter((a) => !view.ads.some((v) => v.id === a.id)).map((a) => ({ ...a, ...zeroAd }))),
    months,
    sofar: f.sofar ?? null,
    basis,
    ...(months.length > 1 ? { byMonth: months.map(reachOf) } : {}),
  };
}

/** A record's fields that have a value (a campaign-so-far report fills the rest from the months). */
function defined(f: FollowerCampaign): Partial<FollowerCampaign> {
  return Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined && v !== null)) as Partial<FollowerCampaign>;
}

function reachOf(m: FollowerCampaign): MonthReach {
  return {
    start: m.start,
    end: m.asOf,
    reach: m.adStats?.reach ?? m.adReach ?? null,
    frequency: m.adStats?.frequency ?? null,
    pages: Object.fromEntries(m.pages.map((p) => [p.platform, p.reach])) as MonthReach['pages'],
    followsCredited: m.adStats?.followsCredited ?? null,
  };
}

// ---------- Adding months up ----------

type Num = number | null | undefined;
/** A total only when every month has the number; otherwise unknown (never a partial total shown as the whole). */
const add = (xs: Num[]): number | null => (xs.length && xs.every((x) => x !== null && x !== undefined) ? round((xs as number[]).reduce((a, b) => a + b, 0)) : null);
const round = (n: number) => Math.round(n * 100) / 100;
const sum = (xs: number[]) => round(xs.reduce((a, b) => a + b, 0));

function byDate<T extends { date: ISODate }>(lists: (T[] | undefined)[]): T[] {
  const m = new Map<ISODate, T>();
  for (const l of lists) for (const d of l ?? []) m.set(d.date, d);
  return [...m.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** The months added up. Rates are worked out on the page from these totals; reach, viewers and frequency stay empty. */
export function combine(months: FollowerCampaign[]): FollowerCampaign {
  const first = months[0];
  const last = months[months.length - 1];
  const stats = months.map((m) => m.adStats ?? null);
  const statSum = (k: keyof AdStats) => add(stats.map((s) => (s ? (s[k] as Num) : null)));
  const adStats: AdStats | null = stats.every((s) => !s)
    ? null
    : {
        spend: statSum('spend'),
        reach: null,
        impressions: statSum('impressions'),
        frequency: null,
        visits: statSum('visits'),
        igProfileVisits: statSum('igProfileVisits'),
        fbPageVisits: statSum('fbPageVisits'),
        linkClicks: statSum('linkClicks'),
        clicksAll: statSum('clicksAll'),
        engagements: statSum('engagements'),
        followsCredited: statSum('followsCredited'),
        igFollows: statSum('igFollows'),
        fbLikes: statSum('fbLikes'),
        fbFollows: statSum('fbFollows'),
        conversations: statSum('conversations'),
        dailyBudget: last.adStats?.dailyBudget ?? null,
      };
  const labels = new Set(months.map((m) => monthLabel(m.start)));
  return {
    ...recordOf(last),
    start: first.start,
    asOf: last.asOf,
    countedOn: last.countedOn,
    adSpend: add(months.map((m) => m.adStats?.spend ?? m.adSpend)),
    adReach: null,
    adStats,
    ads: combineAds(months),
    pages: combinePages(months),
    daily: byDate(months.map((m) => m.daily)),
    dailyVisits: byDate(months.map((m) => m.dailyVisits)),
    history: byDate(months.map((m) => m.history)),
    baseline: first.baseline,
    beforeAds: first.beforeAds,
    previous: first.previous,
    adPeriods: (first.adPeriods ?? []).filter((p) => !labels.has(p.label) && p.end < first.start),
    pace: (first.pace ?? []).filter((p) => !labels.has(p.label)),
    otherCampaigns: mergeBy(
      months.flatMap((m) => m.otherCampaigns ?? []),
      (c) => c.name,
      (a, b) => ({ ...a, spend: round(a.spend + b.spend), detail: '' }),
    ),
    placements: combineRows(months.map((m) => m.placements)),
    platformSplit: combineRows(months.map((m) => m.platformSplit)),
    ageBands: combineRows(months.map((m) => m.ageBands)),
    genders: combineRows(months.map((m) => m.genders)),
    phases: sortPhases(months.flatMap((m) => (m.phases ?? []).map((ph) => ({ ...ph, start: ph.start ?? labelStart(ph.label, m.start) })))),
    content: combineContent(months.map((m) => m.content ?? null)),
    leads: combineLeads(months.map((m) => m.leads ?? null)),
    inbox: months.some((m) => m.inbox) ? { platforms: last.inbox?.platforms ?? [], notes: months.flatMap((m) => m.inbox?.notes ?? []) } : null,
    notes: months.flatMap((m) => (m.notes ?? []).map((n) => ({ ...n, topic: months.length > 1 ? `${monthName(m.start)}: ${n.topic}` : n.topic }))),
    followerMix: last.followerMix,
    changeDays: null,
    updatedAt: months.map((m) => m.updatedAt).sort()[months.length - 1],
  };
}

function mergeBy<T>(list: T[], keyOf: (t: T) => string, merge: (a: T, b: T) => T): T[] {
  const m = new Map<string, T>();
  for (const t of list) {
    const k = keyOf(t);
    const had = m.get(k);
    m.set(k, had ? merge(had, t) : t);
  }
  return [...m.values()];
}

function combineAds(months: FollowerCampaign[]): FollowerAd[] {
  const ids = [...new Set([...last(months).ads, ...months.flatMap((m) => m.ads)].map((a) => a.id))];
  return ids.map((id) => {
    const all = months.flatMap((m) => m.ads.filter((a) => a.id === id));
    // Only the months the ad ran in count (a month it was off adds nothing, and has nothing to say about it).
    const ran = all.filter((a) => a.spend > 0 || a.profileVisits > 0);
    const rows = ran.length ? ran : all.slice(-1);
    const latest = all[all.length - 1];
    return {
      id,
      name: latest.name,
      ...(latest.metaName ? { metaName: latest.metaName } : {}),
      spend: sum(rows.map((a) => a.spend)),
      follows: add(rows.map((a) => a.follows)),
      igFollows: add(rows.map((a) => a.igFollows)),
      fbLikes: add(rows.map((a) => a.fbLikes)),
      profileVisits: sum(rows.map((a) => a.profileVisits)),
      views: sum(rows.map((a) => a.views)),
      reach: rows.length === 1 ? (rows[0].reach ?? null) : null,
      linkClicks: add(rows.map((a) => a.linkClicks)),
      engagements: add(rows.map((a) => a.engagements)),
      ...(latest.status !== undefined ? { status: latest.status } : {}),
      launched:
        rows
          .map((a) => a.launched)
          .filter((d): d is ISODate => !!d)
          .sort()[0] ?? null,
      // The last day it ran: from the last month it ran in (still running when that's the newest month and no day is given).
      lastDelivery: (() => {
        const ranIn = months.map((m, j) => (m.ads.some((a) => a.id === id && (a.spend > 0 || a.profileVisits > 0)) ? j : -1));
        const i = Math.max(...ranIn);
        if (i < 0) return latest.lastDelivery ?? null;
        return months[i].ads.find((a) => a.id === id)!.lastDelivery ?? (i === months.length - 1 ? null : months[i].asOf);
      })(),
    };
  });
}

const last = <T>(xs: T[]) => xs[xs.length - 1];

function combinePages(months: FollowerCampaign[]): FollowerPage[] {
  const platforms = [...new Set(months.flatMap((m) => m.pages.map((p) => p.platform)))] as Platform[];
  return platforms.map((platform) => {
    const ps = months.map((m) => m.pages.find((p) => p.platform === platform));
    const have = ps.filter((p): p is FollowerPage => !!p);
    const f = (k: keyof FollowerPage) => add(ps.map((p) => (p ? (p[k] as Num) : null)));
    return {
      platform,
      startFollowers: have[0].startFollowers,
      nowFollowers: last(have).nowFollowers,
      follows: sum(have.map((p) => p.follows)),
      unfollows: f('unfollows'),
      visits: f('visits'),
      reach: null,
      views: f('views'),
      interactions: f('interactions'),
      messagers: f('messagers'),
      linkClicks: f('linkClicks'),
      viewsFromAds: f('viewsFromAds'),
      viewsOrganic: f('viewsOrganic'),
      threeSecondViews: f('threeSecondViews'),
      watchMinutes: f('watchMinutes'),
      topCities: last(have).topCities,
    };
  });
}

/** Breakdown rows by label: spend, views, visits and clicks add up; reach, frequency and unique clicks can't. */
function combineRows(lists: (AdBreakdownRow[] | undefined)[]): AdBreakdownRow[] | undefined {
  if (lists.some((l) => !l?.length)) return undefined;
  const labels = [...new Set(lists.flatMap((l) => l!.map((r) => r.label)))];
  return labels
    .map((label) => {
      const rs = lists.map((l) => l!.find((r) => r.label === label));
      const f = (k: keyof AdBreakdownRow) => add(rs.map((r) => (r ? (r[k] as Num) : 0)));
      const row: AdBreakdownRow = {
        label,
        spend: sum(rs.map((r) => r?.spend ?? 0)),
        impressions: f('impressions'),
        visits: f('visits'),
        linkClicks: f('linkClicks'),
        newFollowers: f('newFollowers'),
      };
      if (rs.some((r) => r && 'reach' in r))
        Object.assign(row, {
          reach: null,
          frequency: null,
          uniqueLinkClicks: null,
          clicksAll: f('clicksAll'),
          igProfileVisits: f('igProfileVisits'),
          igFollows: f('igFollows'),
          fbLikes: f('fbLikes'),
          conversations: f('conversations'),
        });
      return row;
    })
    .sort((a, b) => (a.label === 'Other' ? 1 : b.label === 'Other' ? -1 : b.spend - a.spend));
}

function combineContent(list: (ContentStats | null)[]): ContentStats | null {
  if (list.some((c) => !c)) return null;
  const cs = list as ContentStats[];
  const f = (k: Exclude<keyof ContentStats, 'top'>) => add(cs.map((c) => c[k]));
  return {
    feedPosts: f('feedPosts'),
    reels: f('reels'),
    carousels: f('carousels'),
    photos: f('photos'),
    stories: f('stories'),
    onFacebook: f('onFacebook'),
    onInstagram: f('onInstagram'),
    both: f('both'),
    likes: f('likes'),
    comments: f('comments'),
    shares: f('shares'),
    saves: f('saves'),
    top: cs
      .flatMap((c) => c.top)
      .sort((a, b) => (b.views ?? 0) - (a.views ?? 0))
      .slice(0, 8),
  };
}

function combineLeads(list: (LeadStats | null)[]): LeadStats | null {
  const ls = list.filter((l): l is LeadStats => !!l);
  if (!ls.length) return null;
  const counts = (pairs: [string, number][]) => {
    const m = new Map<string, number>();
    for (const [k, v] of pairs) m.set(k, (m.get(k) ?? 0) + v);
    return m;
  };
  const kinds = mergeBy(
    ls.flatMap((l) => l.kinds ?? []),
    (k) => k.label,
    (a, b) => ({ label: a.label, messages: a.messages + b.messages, comments: a.comments + b.comments }),
  );
  const bySource = mergeBy(
    ls.flatMap((l) => l.bySource ?? []),
    (b) => b.source,
    (a, b) => ({ source: a.source, leads: a.leads + b.leads, spend: a.spend !== null && b.spend !== null ? round(a.spend + b.spend) : null }),
  );
  const late = ls.reduce((n, l) => n + (l.late ?? 0), 0);
  const complete = ls.length === list.length;
  return {
    total: sum(ls.map((l) => l.total)),
    byTemperature: Object.fromEntries(counts(ls.flatMap((l) => Object.entries(l.byTemperature)))),
    viaDm: complete ? add(ls.map((l) => l.viaDm)) : null,
    viaComment: complete ? add(ls.map((l) => l.viaComment)) : null,
    askedLicense: complete ? add(ls.map((l) => l.askedLicense)) : null,
    givenLink: complete ? add(ls.map((l) => l.givenLink)) : null,
    rangeDemand: [...counts(ls.flatMap((l) => l.rangeDemand.map((r) => [r.range, r.count] as [string, number])))]
      .map(([range, count]) => ({ range, count }))
      .sort((a, b) => b.count - a.count),
    topQuestions: [...new Set(ls.flatMap((l) => l.topQuestions))],
    people: ls.flatMap((l) => l.people),
    goodSigns: [...new Set(ls.flatMap((l) => l.goodSigns))],
    ...(kinds.length ? { kinds } : {}),
    ...(bySource.length ? { bySource: bySource.sort((a, b) => b.leads - a.leads) } : {}),
    ...(late ? { late } : {}),
  };
}
