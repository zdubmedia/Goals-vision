// Reads follower-ads reports in the shapes Claude hands them over: a zip
// "data pack", its JSON file, its separate CSV tables, an Excel workbook, or
// the one-file long CSV from the report guide. Pictures and PDFs are listed as
// skipped: their numbers are in the data files.

import { unzipSync } from 'fflate';
import { isISODate, type ISODate } from './dates';
import { int } from './format';
import { parseFollowerReport, REQUIRED_COLUMNS, type FollowerReport, type PageTotals, type ReportAd, type ReportExtras } from './followerReport';
import { parseNumber, tableFromCsv, tableFromRows, type Table } from './tabular';
import type { AdBreakdownRow, AdPhase, AdStats, ContentStats, FollowerDay, Lead, LeadStats, PageMetric, Platform, TopPost } from './types';

/** A file handed to the reader: its name and bytes. */
export interface InputFile {
  name: string;
  bytes: Uint8Array;
}

export interface ReadResult {
  report: FollowerReport | null;
  warnings: string[];
  errors: string[];
  /** File names that were read, and those that weren't (pictures, PDFs, other files). */
  used: string[];
  skipped: string[];
}

/** Reads an Excel workbook into sheets of raw rows; supplied by the browser (read-excel-file). */
export type ReadWorkbook = (bytes: Uint8Array) => Promise<{ sheet: string; data: unknown[][] }[]>;

type Row = Record<string, unknown>;
interface Pieces {
  summary?: Row;
  kpis?: Row[];
  milestones?: Row[];
  daily?: Row[];
  campaigns?: Row[];
  adsByAd?: Row[];
  cities?: Partial<Record<Platform, { city: string; share: number }[]>>;
  long?: Table;
  phases?: Row[];
  phaseSummary?: Row;
  topPosts?: Row[];
  posts?: Row[];
  leads?: Row[];
  leadSummary?: Row;
  dmThreads?: Row[];
  commentThreads?: Row[];
  audience?: Record<string, Row>;
  /** Ads Manager exports with Meta's own column names ("Amount spent (USD)", "Breakdown", …). */
  adsManager?: Row[];
  /** An Ads Manager report with a row per ad, age and gender ("Ad name", "Age", "Gender", "Amount spent (USD)", …). */
  creative?: Row[];
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const SKIP = /\.(pdf|png|jpe?g|gif|webp|heic|svg|txt|md|docx?|pptx?)$/i;

/** "FB follows" → "fb_follows", "Cost Per Result" → "cost_per_result". */
export function key(h: unknown): string {
  return String(h ?? '')
    .replace(/^﻿/, '')
    .trim()
    .toLowerCase()
    .replace(/&amp;/g, '&')
    .replace(/%/g, ' pct')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

function normalizeTable(t: Table): Table {
  return { headers: t.headers.map(key), rows: t.rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [key(k), v]))) };
}

/** Excel stores dates as day counts from 1899-12-30; Date objects and ISO strings pass through. */
export function toISO(v: unknown): ISODate | null {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10);
  const s = String(v ?? '').trim();
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(s);
  if (m && isISODate(m[1])) return m[1];
  const n = Number(s);
  return s && Number.isFinite(n) ? toISO(n) : null;
}

const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : parseNumber(v));
const text = (v: unknown) => String(v ?? '').trim();
const has = (t: Table, ...cols: string[]) => cols.every((c) => t.headers.includes(c));

/** Splits a spreadsheet into tables at blank or title-only rows (a sheet can hold several sections). */
export function sheetTables(data: unknown[][]): Table[] {
  const blocks: unknown[][][] = [];
  let cur: unknown[][] = [];
  for (const row of data) {
    const filled = row.filter((c) => c !== null && c !== undefined && String(c).trim() !== '').length;
    if (filled < 2) {
      if (cur.length) blocks.push(cur);
      cur = [];
    } else cur.push(row);
  }
  if (cur.length) blocks.push(cur);
  return blocks.filter((b) => b.length > 1).map((b) => tableFromRows(b));
}

/** Files the table under what it holds, judged by its column names. */
function classify(raw: Table, p: Pieces) {
  if (REQUIRED_COLUMNS.every((c) => raw.headers.includes(c))) {
    p.long ??= raw;
    return true;
  }
  const t = normalizeTable(raw);
  if (has(t, 'breakdown', 'amount_spent_usd')) {
    p.adsManager = [...(p.adsManager ?? []), ...t.rows];
    return true;
  }
  if (has(t, 'ad_name', 'amount_spent_usd')) {
    p.creative = [...(p.creative ?? []), ...t.rows];
    return true;
  }
  if (has(t, 'phase', 'ad')) return fill(p, 'phases', t.rows);
  if (has(t, 'name', 'temperature')) return fill(p, 'leads', t.rows);
  if (has(t, 'name', 'category', 'summary')) return fill(p, 'dmThreads', t.rows);
  if (has(t, 'post', 'commenters', 'category')) return fill(p, 'commentThreads', t.rows);
  if (has(t, 'title', 'views', 'type')) return fill(p, 'posts', t.rows);
  if (has(t, 'platform', 'metric') && !has(t, 'source') && !has(t, 'segment')) return fill(p, 'kpis', t.rows);
  if (has(t, 'milestone', 'facebook', 'instagram')) return fill(p, 'milestones', t.rows);
  if (has(t, 'date') && (has(t, 'fb_follows') || has(t, 'ig_follows'))) return fill(p, 'daily', t.rows);
  if (has(t, 'ad', 'spend')) return fill(p, 'adsByAd', t.rows);
  if (has(t, 'campaign', 'spend')) return fill(p, 'campaigns', t.rows);
  if (has(t, 'platform', 'type', 'label', 'pct')) {
    const cities: Pieces['cities'] = {};
    for (const r of t.rows) {
      const plat = platformOf(r.platform);
      const pct = num(r.pct);
      if (plat && /city/.test(text(r.type).toLowerCase()) && pct !== null) (cities[plat] ??= []).push({ city: text(r.label), share: Math.round(pct * 100) / 10000 });
    }
    if (Object.keys(cities).length) p.cities ??= cities;
    return true;
  }
  return false;
}

function fill<K extends 'kpis' | 'milestones' | 'daily' | 'campaigns' | 'adsByAd' | 'phases' | 'leads' | 'dmThreads' | 'commentThreads' | 'posts'>(
  p: Pieces,
  k: K,
  rows: Row[],
) {
  if (!p[k]?.length) p[k] = rows;
  return true;
}

function platformOf(v: unknown): Platform | null {
  const s = text(v).toLowerCase();
  if (/^(ig|instagram)\b/.test(s)) return 'instagram';
  if (/^(fb|facebook)\b/.test(s)) return 'facebook';
  return null;
}

/** The JSON pack: arrays become tables; the summary and audience have their own shapes. */
function fromJson(data: unknown, p: Pieces): boolean {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  let found = false;
  if (obj.summary && typeof obj.summary === 'object') {
    p.summary ??= obj.summary as Row;
    found = true;
  } else if ('report_range' in obj || 'followers_now' in obj) {
    p.summary ??= obj;
    found = true;
  }
  for (const [k, v] of Object.entries(obj)) {
    if (Array.isArray(v) && v.length && typeof v[0] === 'object' && v[0] !== null) {
      // "top_content" holds the best posts; "content_*" every post.
      if (/^top_/.test(k)) {
        p.topPosts ??= v as Row[];
        found = true;
        continue;
      }
      const headers = Object.keys(v[0] as object);
      found = classify({ headers, rows: v as Row[] }, p) || found;
    }
  }
  const phaseSummary = Object.entries(obj).find(([k, v]) => /phase_summary/.test(k) && v && typeof v === 'object');
  if (phaseSummary) p.phaseSummary ??= phaseSummary[1] as Row;
  const leads = Object.entries(obj).find(([k, v]) => /messages_leads|^leads$/.test(k) && v && typeof v === 'object' && !Array.isArray(v));
  if (leads) {
    const l = leads[1] as Row;
    p.leadSummary ??= l;
    for (const v of Object.values(l))
      if (Array.isArray(v) && v.length && typeof v[0] === 'object') classify({ headers: Object.keys(v[0] as object), rows: v as Row[] }, p);
    found = true;
  }
  const audience = obj.audience as Record<string, Row & { top_cities?: unknown }> | undefined;
  if (audience && typeof audience === 'object') {
    p.audience ??= audience;
    const cities: Pieces['cities'] = {};
    for (const [plat, a] of Object.entries(audience)) {
      const pl = platformOf(plat);
      const tc = a?.top_cities;
      // Either [["San Jose, CA", 14.6], …] or {"San Jose": 14.1, …}.
      const pairs: [string, unknown][] = Array.isArray(tc)
        ? tc.filter((c): c is [string, number] => Array.isArray(c))
        : tc && typeof tc === 'object'
          ? Object.entries(tc)
          : [];
      if (pl && pairs.length) cities[pl] = pairs.map(([city, pct]) => ({ city: String(city), share: Math.round(Number(pct) * 100) / 10000 }));
    }
    if (Object.keys(cities).length) p.cities ??= cities;
  }
  return found;
}

const decode = (b: Uint8Array) => new TextDecoder().decode(b);

/** Reads every file (unpacking zips) into one set of pieces. */
async function collect(files: InputFile[], readWorkbook: ReadWorkbook | null, p: Pieces, used: string[], skipped: string[], errors: string[]) {
  // JSON first: it's the most complete, so its tables win over the same tables as CSV or Excel.
  const order = (n: string) => (/\.zip$/i.test(n) ? 0 : /\.json$/i.test(n) ? 1 : /\.csv$/i.test(n) ? 2 : 3);
  for (const f of [...files].sort((a, b) => order(a.name) - order(b.name))) {
    const name = f.name.split('/').pop() ?? f.name;
    if (!name || name.startsWith('.') || f.name.includes('__MACOSX')) continue;
    try {
      if (/\.zip$/i.test(name)) {
        const inner = Object.entries(unzipSync(f.bytes))
          .filter(([n, b]) => !n.endsWith('/') && b.length)
          .map(([n, b]) => ({ name: n, bytes: b }));
        await collect(inner, readWorkbook, p, used, skipped, errors);
      } else if (/\.json$/i.test(name)) {
        (fromJson(JSON.parse(decode(f.bytes)), p) ? used : skipped).push(name);
      } else if (/\.csv$/i.test(name)) {
        (classify(tableFromCsv(decode(f.bytes)), p) ? used : skipped).push(name);
      } else if (/\.xlsx$/i.test(name) && readWorkbook) {
        let any = false;
        for (const sheet of await readWorkbook(f.bytes)) for (const t of sheetTables(sheet.data)) any = classify(t, p) || any;
        (any ? used : skipped).push(name);
      } else {
        skipped.push(name);
      }
    } catch {
      errors.push(`${name} couldn't be opened.`);
    }
  }
}

export async function readFollowerFiles(files: InputFile[], readWorkbook: ReadWorkbook | null = null): Promise<ReadResult> {
  const p: Pieces = {};
  const used: string[] = [];
  const skipped: string[] = [];
  const errors: string[] = [];
  await collect(files, readWorkbook, p, used, skipped, errors);

  const fromPack = p.kpis || p.campaigns || p.adsByAd || p.daily || p.creative ? packToReport(p) : null;
  if (fromPack && (fromPack.report.totals || Object.keys(fromPack.report.pages).length)) {
    return { report: fromPack.report, warnings: fromPack.warnings, errors, used, skipped };
  }
  if (p.long) {
    const r = parseFollowerReport(p.long);
    return r.ok ? { report: r.report, warnings: r.warnings, errors, used, skipped } : { report: null, warnings: [], errors: [...errors, ...r.errors], used, skipped };
  }
  const why = files.every((f) => SKIP.test(f.name))
    ? 'PDFs and pictures can’t be read for numbers. Add the data files (the .zip, the .json or the .csv tables).'
    : 'No follower numbers were found. Use the data pack (.zip), its .json or .csv files, the Excel workbook, or the CSV from the report guide.';
  return { report: null, warnings: [], errors: [...errors, why], used, skipped };
}

/** "2026-11-01 to 2026-11-18" or "Nov 1 - Nov 18, 2026" → the two dates. */
function rangeOf(v: unknown): { start: ISODate; end: ISODate } | null {
  const iso = text(v).match(/\d{4}-\d{2}-\d{2}/g);
  return iso && iso.length >= 2 ? { start: iso[0], end: iso[1] } : null;
}

function packToReport(p: Pieces): { report: FollowerReport; warnings: string[] } {
  const warnings: string[] = [];
  const summary = p.summary ?? {};

  // Daily follows; a partial last day is left out so it doesn't drag the average down.
  const dayRows = (p.daily ?? [])
    .map((r) => ({ r, date: toISO(r.date) }))
    .filter((x): x is { r: Row; date: ISODate } => !!x.date)
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  const complete = dayRows.filter(({ r }) => !/^y/i.test(text(r.partial_day)));
  // A last day one page hasn't reported yet (null) is left out too.
  while (complete.length && (num(complete[complete.length - 1].r.ig_follows) === null || num(complete[complete.length - 1].r.fb_follows) === null)) complete.pop();
  const daily: FollowerDay[] = complete.map(({ r, date }) => ({ date, instagram: num(r.ig_follows) ?? 0, facebook: num(r.fb_follows) ?? 0 }));
  const dailyVisits = dayRows
    .map(({ r, date }) => ({ date, visits: num(r.ad_profile_page_visits) ?? num(r.ad_visits) }))
    .filter((d): d is { date: ISODate; visits: number } => d.visits !== null);

  // Named stretches of days ("Baseline (pre-ads)", "October ad run", "November follower ads").
  const spans: { label: string; start: ISODate; end: ISODate }[] = [];
  for (const { r, date } of dayRows) {
    const label = text(r.period);
    const last = spans[spans.length - 1];
    if (last && last.label === label) last.end = date;
    else if (label) spans.push({ label, start: date, end: date });
  }
  const campaignSpan = spans.find((s) => /follower/i.test(s.label));
  const baselineSpan = spans.find((s) => /baseline|pre.?ads/i.test(s.label));
  const adPeriods = spans.filter((s) => s !== campaignSpan && /\bads?\b|ad run/i.test(s.label) && !/no ads|pre.?ads|baseline/i.test(s.label));

  const cr = creativePieces(p.creative ?? []);
  const range =
    rangeOf(summary.report_range) ?? (campaignSpan ? { start: campaignSpan.start, end: campaignSpan.end } : null) ?? (cr?.dates.start && cr.dates.end ? cr.dates : null);
  const periodStart = range?.start ?? daily[0]?.date ?? '';
  const periodEnd = range?.end ?? dayRows[dayRows.length - 1]?.date ?? '';

  // Ads: follower campaigns are the ones optimising for profile/page visits or follows.
  const isFollower = (r: Row) =>
    /profile|page visit|follow/i.test(`${text(r.result_type)} ${text(r.objective)} ${text(r.objective_result)} ${text(r.campaign)} ${text(r.ad_set)}`);
  // Rows for another month (e.g. "Oct 1-31" next to "Nov 1-18") belong to other campaigns.
  const reportMonths = [periodStart, periodEnd].filter(Boolean).map((d) => MONTHS[Number(d.slice(5, 7)) - 1]);
  const inPeriod = (r: Row) => {
    const named = MONTHS.filter((m) => new RegExp(`\\b${m}`, 'i').test(text(r.period)));
    return !named.length || !reportMonths.length || named.some((m) => reportMonths.includes(m));
  };
  // Leave out total rows (no campaign name, or named "Total").
  const campaigns = (p.campaigns ?? []).filter((r) => inPeriod(r) && text(r.campaign) && !/^(grand )?total/i.test(text(r.campaign)));
  const follower = campaigns.filter(isFollower);
  const sum = (rows: Row[], k: string) => (rows.some((r) => num(r[k]) !== null) ? rows.reduce((n, r) => n + (num(r[k]) ?? 0), 0) : null);
  const totals = follower.length
    ? {
        spend: sum(follower, 'spend'),
        reach: follower.length === 1 ? num(follower[0].reach) : null,
        impressions: sum(follower, 'impressions'),
        igFollows: sum(follower, 'ig_follows'),
        results: sum(follower, 'results'),
      }
    : null;
  const ads: ReportAd[] = (p.adsByAd ?? [])
    .filter((r) => inPeriod(r) && isFollower(r) && text(r.ad))
    .map((r) => ({
      metaName: text(r.ad),
      spend: num(r.spend),
      reach: num(r.reach),
      impressions: num(r.impressions),
      igFollows: num(r.ig_follows),
      results: num(r.results) ?? num(r.visits),
      ...('follows_or_likes' in r ? { followsCredited: num(r.follows_or_likes) } : {}),
      ...('status' in r ? { status: text(r.status) } : {}),
      ...('launched' in r ? { launched: toISO(r.launched) } : {}),
      ...('last_delivery' in r ? { lastDelivery: toISO(r.last_delivery) } : {}),
      ...('link_clicks' in r ? { linkClicks: num(r.link_clicks) } : {}),
      ...('post_engagements' in r ? { engagements: num(r.post_engagements) } : {}),
    }));
  // The per-ad Ads Manager report is the freshest pull: its numbers win for spend, views, visits, clicks and Instagram follows.
  if (cr) {
    for (const c of cr.ads) {
      const numbers = {
        spend: c.spend,
        impressions: c.impressions,
        results: c.visits,
        linkClicks: c.linkClicks,
        engagements: c.engagements,
        igFollows: c.igFollows,
      };
      const a = ads.find((x) => x.metaName.toLowerCase() === c.name.toLowerCase());
      if (a) Object.assign(a, numbers, a.status === undefined ? { status: c.status } : {});
      else ads.push({ metaName: c.name, reach: null, status: c.status, ...numbers });
    }
  }
  const crTotals = cr ? { spend: cr.totals.spend, reach: null, impressions: cr.totals.impressions, igFollows: cr.totals.igFollows, results: cr.totals.visits } : null;
  const allTotals = crTotals ? { ...crTotals, reach: totals?.reach ?? null } : totals;
  const otherCampaigns = campaigns
    .filter((r) => !isFollower(r))
    .map((r) => ({
      name: text(r.campaign),
      spend: num(r.spend) ?? 0,
      detail: [
        text(r.status),
        (text(r.result_type) || text(r.objective_result)) && `${num(r.results) ?? 0} ${(text(r.result_type) || text(r.objective_result)).toLowerCase()}`,
      ]
        .filter(Boolean)
        .join(', '),
    }));
  if (cr && !otherCampaigns.length) otherCampaigns.push(...cr.others);

  const am = adsManagerPieces(p.adsManager ?? []);
  for (const a of ads) {
    const m = am.byAd.get(a.metaName.toLowerCase());
    if (m && a.igFollows === null) a.igFollows = m.igFollows;
  }

  // Page totals, from the KPI table ("New follows", "Viewers (unique…)", "Messaging contacts", …).
  const pages: FollowerReport['pages'] = {};
  const followers: FollowerReport['followers'] = {};
  const valueKey = (r: Row) =>
    'value' in r ? 'value' : Object.keys(r).find((k) => !['platform', 'metric', 'note', 'period', 'section'].includes(k) && !/prior|change|pct/.test(k));
  const changeKey = (r: Row) => Object.keys(r).find((k) => /change/.test(k));
  const setChange = (t: PageTotals, m: PageMetric, r: Row) => {
    const ck = changeKey(r);
    const c = ck ? num(r[ck]) : null;
    if (c !== null) t.change = { ...t.change, [m]: c / 100 };
  };
  for (const r of p.kpis ?? []) {
    const plat = platformOf(r.platform);
    const vk = valueKey(r);
    const v = vk ? num(r[vk]) : null;
    if (!plat || v === null) continue;
    const m = text(r.metric).toLowerCase();
    const t: PageTotals = (pages[plat] ??= { newFollows: null, visits: null, views: null, reach: null, interactions: null, conversations: null, unfollows: null });
    const nonFollower = /non.?follower/.test(m) ? (/view/.test(m) ? 'views' : /reach|viewer/.test(m) ? 'reach' : /interaction/.test(m) ? 'interactions' : null) : null;
    if (nonFollower) t.fromNonFollowers = { ...t.fromNonFollowers, [nonFollower]: v > 1 ? v / 100 : v };
    else if (/^3.?second/.test(m)) {
      t.threeSecondViews = v;
      setChange(t, 'threeSecondViews', r);
    } else if (/^watch time/.test(m)) {
      t.watchMinutes = v;
      setChange(t, 'watchMinutes', r);
    } else if (/^followers/.test(m)) followers[plat] = { total: v, date: periodEnd };
    else if (/^new follows/.test(m)) {
      t.newFollows = v;
      setChange(t, 'follows', r);
    } else if (/^unfollows/.test(m)) t.unfollows = v;
    else if (/^views/.test(m)) {
      t.views = v;
      setChange(t, 'views', r);
    } else if (/^(viewers|reach)/.test(m)) {
      t.reach = v;
      setChange(t, 'reach', r);
    } else if (/interactions/.test(m)) {
      t.interactions = v;
      setChange(t, 'interactions', r);
    } else if (/(page|profile) visits/.test(m)) {
      t.visits = v;
      setChange(t, 'visits', r);
    } else if (/messag|conversation/.test(m)) {
      t.conversations = v;
      setChange(t, 'messagers', r);
    } else if (/^link clicks/.test(m)) {
      t.linkClicks = v;
      setChange(t, 'linkClicks', r);
    }
  }

  // Followers now and at the start: the summary, else the milestone table.
  const startFollowers: Partial<Record<Platform, number>> = {};
  const fromSummary = (k: string) => summary[k] as Record<string, unknown> | undefined;
  for (const plat of ['instagram', 'facebook'] as const) {
    const now = num(fromSummary('followers_now')?.[plat]);
    if (now !== null) followers[plat] = { total: now, date: periodEnd };
    const s = num(fromSummary('followers_nov1')?.[plat]) ?? num(fromSummary('followers_start')?.[plat]);
    if (s !== null) startFollowers[plat] = s;
  }
  for (const r of p.milestones ?? []) {
    const label = text(r.milestone).toLowerCase();
    for (const plat of ['instagram', 'facebook'] as const) {
      const v = num(r[plat]);
      if (v === null) continue;
      if (/start/.test(label) && startFollowers[plat] === undefined) startFollowers[plat] = v;
      if (/today|now|current/.test(label) && !followers[plat]) followers[plat] = { total: v, date: toISO(r.date) ?? periodEnd };
    }
  }

  // Fill new follows from the daily numbers if the KPI table is missing.
  for (const plat of ['instagram', 'facebook'] as const) {
    if (pages[plat]?.newFollows == null && daily.length && periodStart) {
      const n = dayRows
        .filter(({ date }) => date >= periodStart && date <= periodEnd)
        .reduce((s, { r }) => s + (num(r[plat === 'instagram' ? 'ig_follows' : 'fb_follows']) ?? 0), 0);
      (pages[plat] ??= { newFollows: null, visits: null, views: null, reach: null, interactions: null, conversations: null, unfollows: null }).newFollows = n;
      warnings.push(`${plat === 'instagram' ? 'Instagram' : 'Facebook'} page totals weren't in the files, so new follows were added up from the daily numbers.`);
    }
  }

  if (!allTotals) warnings.push('No follower-ad campaign totals were found (Ads Manager), so the ad numbers stay as they were.');
  if (allTotals?.spend && ads.length) {
    const adSpend = ads.reduce((n, a) => n + (a.spend ?? 0), 0);
    // Business Suite and Ads Manager drift by a few cents; only a real gap is worth a warning.
    if (Math.abs(adSpend - allTotals.spend) > Math.max(0.5, allTotals.spend * 0.002))
      warnings.push(`The ads' spend adds up to $${adSpend.toFixed(2)}, but the campaign total says $${allTotals.spend.toFixed(2)}.`);
  }
  for (const plat of ['instagram', 'facebook'] as const)
    if (!followers[plat]) warnings.push(`No current ${plat === 'instagram' ? 'Instagram' : 'Facebook'} follower total; it stays as it was.`);
  if (!range) warnings.push('The report dates weren’t stated, so they were taken from the daily numbers.');

  return {
    report: {
      periodStart,
      periodEnd,
      campaign: text(follower[0]?.campaign) || (cr?.set ?? ''),
      totals: allTotals,
      ads,
      pages,
      followers,
      daily,
      ...(Object.keys(startFollowers).length ? { startFollowers } : {}),
      ...(p.cities ? { topCities: Object.fromEntries(Object.entries(p.cities).map(([k, v]) => [k, v!.slice(0, 5)])) } : {}),
      ...(baselineSpan ? { baseline: { start: baselineSpan.start, end: baselineSpan.end } } : {}),
      ...(adPeriods.length ? { adPeriods } : {}),
      ...(otherCampaigns.length ? { otherCampaigns } : {}),
      extra: extrasOf(p, summary, follower[0], am, dailyVisits, cr),
    },
    warnings,
  };
}

type Summary = Record<string, unknown>;
const obj = (v: unknown): Summary | undefined => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Summary) : undefined);
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Everything beyond the basic totals: Ads Manager details, comparisons, content, leads, audience. */
function extrasOf(
  p: Pieces,
  summary: Summary,
  campaign: Row | undefined,
  am: ReturnType<typeof adsManagerPieces>,
  dailyVisits: { date: ISODate; visits: number }[],
  cr: ReturnType<typeof creativePieces>,
): ReportExtras {
  const x: ReportExtras = {};
  const ads = Object.entries(summary).find(([k, v]) => /^ads_/.test(k) && obj(obj(v)?.follower_campaign));
  const fc = obj(obj(ads?.[1])?.follower_campaign) ?? {};
  const c = campaign ?? {};
  const pick = (...vals: unknown[]) => {
    for (const v of vals) {
      const n = num(v);
      if (n !== null) return n;
    }
    return null;
  };
  const stats: AdStats = {
    spend: pick(c.spend, fc.spend, am.totals?.spend),
    reach: pick(c.reach, fc.reach, am.totals?.reach),
    impressions: pick(c.impressions, fc.impressions, am.totals?.impressions),
    frequency: pick(c.frequency, fc.frequency, am.totals?.frequency),
    visits: pick(c.results, fc.profile_page_visits, am.totals?.visits),
    igProfileVisits: pick(c.ig_profile_visits, fc.ig_profile_visits, am.totals?.igProfileVisits),
    fbPageVisits: pick(c.fb_page_visits_est, fc.fb_page_visits_est),
    linkClicks: pick(c.link_clicks, fc.link_clicks, am.totals?.linkClicks),
    clicksAll: pick(c.clicks_all, fc.clicks_all, am.totals?.clicksAll),
    engagements: pick(c.post_engagements, fc.post_engagements, am.totals?.engagements),
    followsCredited: pick(c.follows_or_likes_fb_ig, fc.follows_attributed_fb_ig, am.totals?.newFollowers),
    igFollows: pick(c.ig_follows, fc.ig_follows_attributed, am.totals?.igFollows),
    fbLikes: pick(am.totals?.fbLikes, fc.fb_likes),
    dailyBudget: am.totals?.dailyBudget ?? null,
  };
  if (cr) {
    const t = cr.totals;
    Object.assign(stats, {
      spend: t.spend,
      impressions: t.impressions,
      visits: t.visits,
      igProfileVisits: t.igProfileVisits,
      fbPageVisits: Math.round((t.visits - t.igProfileVisits) * 100) / 100,
      linkClicks: t.linkClicks,
      clicksAll: t.clicksAll,
      engagements: t.engagements,
      igFollows: t.igFollows,
      fbLikes: t.fbLikes,
    });
  }
  if (Object.values(stats).some((v) => v !== null)) x.adStats = stats;
  if (am.placements.length) x.placements = am.placements;
  if (am.platforms.length) x.platformSplit = am.platforms;
  if (am.ages.length) x.ageBands = am.ages;
  else if (cr?.ages.length) x.ageBands = cr.ages;
  if (am.genders.length) x.genders = am.genders;
  else if (cr?.genders.length) x.genders = cr.genders;
  if (dailyVisits.length) x.dailyVisits = dailyVisits;

  // Follows a day in earlier stretches ("baseline_pre_ads": 1.27, "october_ads": 4.94, "november": 17.2).
  const pace = obj(summary.follows_per_day);
  if (pace) {
    x.pace = Object.entries(pace)
      .map(([k, v]) => ({ label: paceLabel(k), perDay: num(v) }))
      .filter((r): r is { label: string; perDay: number } => r.perDay !== null);
  }
  // The month before: "ads_oct": { spend, new_follows_during_run }.
  const prev = Object.entries(summary).find(([k, v]) => /^ads_[a-z]{3}/.test(k) && obj(v) && !obj(obj(v)?.follower_campaign) && num(obj(v)?.spend) !== null);
  if (prev) {
    const v = obj(prev[1])!;
    const follows = num(v.new_follows_during_run) ?? num(v.new_follows);
    const m = MONTHS.indexOf(prev[0].slice(4, 7));
    if (follows !== null) x.previous = { label: m >= 0 ? `${MONTH_NAMES[m]} ads` : 'Earlier ads', spend: num(v.spend)!, follows };
  }
  const before = Object.entries(summary).find(([k]) => /^followers_before/.test(k));
  if (before && obj(before[1])) {
    const ig = num(obj(before[1])!.instagram);
    const fb = num(obj(before[1])!.facebook);
    const date = (p.milestones ?? []).find((r) => /before/i.test(text(r.milestone)));
    if (ig !== null && fb !== null) x.beforeAds = { date: date ? toISO(date.date) : null, instagram: ig, facebook: fb };
  }

  const content = contentOf(summary, p);
  if (content) x.content = content;
  const leads = leadsOf(p);
  if (leads) x.leads = leads.stats;
  if (leads?.inbox) x.inbox = leads.inbox;

  if (p.audience) {
    const mix: ReportExtras['followerMix'] = {};
    for (const [k, a] of Object.entries(p.audience)) {
      const pl = platformOf(k);
      const g = obj(a.gender);
      if (pl) mix[pl] = { men: g ? (num(g.men) ?? 0) / 100 : null, us: num(a.us_pct) !== null ? num(a.us_pct)! / 100 : null };
    }
    if (Object.keys(mix).length) x.followerMix = mix;
  }

  const phases = phasesOf(p);
  if (phases.length) x.phases = phases;
  return x;
}

function paceLabel(k: string): string {
  if (/baseline|pre_?ads/.test(k)) return 'Before any ads';
  if (/break|no_ads/.test(k)) return 'Break, no ads';
  const m = MONTHS.findIndex((mm) => k.startsWith(mm));
  if (m >= 0) return /ads/.test(k) ? `${MONTH_NAMES[m]} ads` : `${MONTH_NAMES[m]} follower ads`;
  return k.replace(/_/g, ' ');
}

function contentOf(summary: Summary, p: Pieces): ContentStats | null {
  const posts = obj(Object.entries(summary).find(([k]) => /^posts_published/.test(k))?.[1]);
  const top: TopPost[] = (p.topPosts ?? [...(p.posts ?? [])].sort((a, b) => (num(b.views) ?? 0) - (num(a.views) ?? 0))).slice(0, 8).map((r) => ({
    date: text(r.date),
    type: text(r.type),
    platform: text(r.platform),
    title: text(r.title),
    views: num(r.views),
    viewers: num(r.viewers) ?? num(r.reach),
    interactions: num(r.interactions),
  }));
  if (!posts && !top.length) return null;
  const g = (k: string) => (posts ? num(posts[k]) : null);
  const byType = (re: RegExp) => (p.posts?.length ? p.posts.filter((r) => re.test(text(r.type))).length : null);
  return {
    feedPosts: g('total_feed_items') ?? (p.posts?.length || null),
    reels: g('reels') ?? byType(/reel/i),
    carousels: g('carousels_multi_photo') ?? byType(/carousel|multi/i),
    photos: g('photos') ?? byType(/^photo/i),
    stories: g('stories_approx') ?? g('stories'),
    onFacebook: g('on_facebook'),
    onInstagram: g('on_instagram'),
    both: g('crossposted_fb_and_ig'),
    likes: g('likes_on_feed_posts'),
    comments: g('comments_on_feed_posts'),
    shares: g('shares_on_feed_posts'),
    saves: g('saves_on_feed_posts'),
    top,
  };
}

/** Interested people, what they asked, and (for the admin only) inbox health. */
function leadsOf(p: Pieces): { stats: LeadStats; inbox: ReportExtras['inbox'] } | null {
  const l = p.leadSummary ?? {};
  const people: Lead[] = (p.leads ?? []).map((r) => ({
    name: text(r.name),
    temperature: text(r.temperature),
    source: text(r.source),
    platform: text(r.platform),
    date: text(r.date),
    from: text(r.from),
    range: text(r.range),
    interest: text(r.interest),
    asked: text(r.asked),
    outcome: text(r.outcome),
    followUp: /^(true|yes|1)$/i.test(text(r.follow_up)),
  }));
  if (!people.length && num(l.unique_interested_people) === null) return null;

  const temps = obj(l.leads_by_temperature);
  const byTemperature: Record<string, number> = {};
  if (temps) for (const [k, v] of Object.entries(temps)) byTemperature[k] = num(v) ?? 0;
  else for (const pp of people) byTemperature[pp.temperature] = (byTemperature[pp.temperature] ?? 0) + 1;
  const src = obj(l.leads_by_source);
  const fromSource = (re: RegExp) =>
    src
      ? Object.entries(src)
          .filter(([k]) => re.test(k))
          .reduce((n, [, v]) => n + (num(v) ?? 0), 0)
      : null;

  // Demand by range; San Bruno and South SF are offered together, so equal counts are the same people.
  let rangeDemand = Object.entries(obj(l.range_demand) ?? {}).map(([range, v]) => ({ range, count: num(v) ?? 0 }));
  const sb = rangeDemand.find((r) => /san bruno/i.test(r.range));
  const ssf = rangeDemand.find((r) => /south san francisco|south sf/i.test(r.range));
  if (sb && ssf && sb.count === ssf.count) rangeDemand = [...rangeDemand.filter((r) => r !== sb && r !== ssf), { range: 'San Bruno / South SF', count: sb.count }];
  if (!rangeDemand.length) {
    const counts = new Map<string, number>();
    for (const pp of people) if (pp.range) counts.set(pp.range.replace(/\s*\(.*\)$/, ''), (counts.get(pp.range.replace(/\s*\(.*\)$/, '')) ?? 0) + 1);
    rangeDemand = [...counts].map(([range, count]) => ({ range, count }));
  }
  rangeDemand.sort((a, b) => b.count - a.count);

  // Everyone who reached out, by why. Threads like "Follow-back exchanges (6)" count as 6; comment threads count each commenter.
  const kindCount = new Map<string, { messages: number; comments: number }>();
  const tally = (rows: Row[] | undefined, field: 'messages' | 'comments') => {
    for (const r of rows ?? []) {
      const label = KINDS.find(([re]) => re.test(text(r.category)))?.[1];
      if (!label) continue;
      const n =
        Number(/\((\d+)\)\s*$/.exec(text(r.name))?.[1] ?? 0) ||
        (field === 'comments'
          ? text(r.commenters)
              .split(',')
              .filter((c) => c.trim()).length
          : 1);
      const k = kindCount.get(label) ?? { messages: 0, comments: 0 };
      k[field] += n;
      kindCount.set(label, k);
    }
  };
  tally(p.dmThreads, 'messages');
  tally(p.commentThreads, 'comments');
  const kinds = KINDS.map(([, label]) => label)
    .filter((label, i, all) => all.indexOf(label) === i && kindCount.has(label))
    .map((label) => ({ label, ...kindCount.get(label)! }));

  const goodSigns = (p.dmThreads ?? []).filter((r) => /praise|past student|testimonial|ugc/i.test(text(r.category))).map((r) => `${text(r.summary)} (${text(r.name)})`);

  const mi = obj(l.messaging_insights);
  const platforms = (['instagram', 'facebook'] as const).flatMap((pl) => {
    const m = obj(mi?.[pl]);
    return m ? [{ platform: pl, responseRate: num(m.response_rate_pct) !== null ? num(m.response_rate_pct)! / 100 : null, responseTime: text(m.avg_response_time) }] : [];
  });
  const notes = [
    ...people.filter((pp) => pp.followUp).map((pp) => `${pp.name}: ${pp.outcome}`),
    ...[...(p.dmThreads ?? []), ...(p.commentThreads ?? [])]
      .filter((r) => /feedback|customer service|unclear/i.test(text(r.category)))
      .map((r) => `${text(r.name) || text(r.commenters)} (${text(r.category).toLowerCase()}): ${text(r.summary)}`),
  ];

  return {
    stats: {
      total: num(l.unique_interested_people) ?? people.length,
      byTemperature,
      viaDm: num(l.new_dm_conversations_with_interested_people) ?? fromSource(/dm/i),
      viaComment: num(l.interested_people_comment_only) ?? (src ? num(src.Comment) : null),
      askedLicense: num(l.asked_about_licensing_or_dmv) ?? num(l.asked_about_licensing),
      givenLink: num(l.leads_given_range_or_booking_link),
      rangeDemand,
      topQuestions: Array.isArray(l.top_questions) ? l.top_questions.map(text) : [],
      people,
      goodSigns,
      ...(kinds.length ? { kinds } : {}),
    },
    inbox: platforms.length || notes.length ? { platforms, notes } : null,
  };
}

/** Why people reached out, by the category the report gives each thread. Internal threads (PMT's own team) aren't counted. */
const KINDS: [RegExp, string][] = [
  [/class interest/i, 'Asked about a class'],
  [/unclear/i, 'Just said hi'],
  [/praise|past student|testimonial|ugc|community/i, 'Past students and other riders'],
  [/customer service/i, 'Help with a giveaway or order'],
  [/out of area/i, 'Outside the area'],
  [/feedback/i, 'Feedback on a post'],
  [/not relevant|spam/i, 'Spam or unreadable'],
];

/** The Ads Manager report with a row per ad, age and gender: totals, each ad, ages and genders for the follower ad set. */
function creativePieces(rows: Row[]) {
  const named = rows.filter((r) => text(r.ad_name));
  if (!named.length) return null;
  const setOf = (r: Row) => text(r.ad_set_name) || text(r.campaign_name);
  // The follower ad set is the one whose results are profile and Page visits (or follows).
  const followerSets = new Set(named.filter((r) => /profile|page visit|follow/i.test(text(r.result_type))).map(setOf));
  if (!followerSets.size) return null;
  const follower = named.filter((r) => followerSets.has(setOf(r)));
  const COLS = {
    spend: 'amount_spent_usd',
    impressions: 'impressions',
    visits: 'results',
    linkClicks: 'link_clicks',
    clicksAll: 'clicks_all',
    engagements: 'post_engagements',
    igProfileVisits: 'instagram_profile_visits',
    igFollows: 'instagram_follows',
    fbLikes: 'facebook_likes',
  } as const;
  type Sums = Record<keyof typeof COLS, number>;
  const add = (list: Row[]): Sums =>
    Object.fromEntries(Object.entries(COLS).map(([k, col]) => [k, Math.round(list.reduce((n, r) => n + (num(r[col]) ?? 0), 0) * 100) / 100])) as Sums;
  const group = (list: Row[], by: (r: Row) => string) => {
    const m = new Map<string, Row[]>();
    for (const r of list) {
      const k = by(r);
      if (k) m.set(k, [...(m.get(k) ?? []), r]);
    }
    return [...m];
  };
  const known = (label: string) => !/^(unknown|uncategorized|)$/i.test(label);
  const toRow = (label: string, s: Sums): AdBreakdownRow => ({
    label,
    spend: s.spend,
    impressions: s.impressions,
    visits: s.visits,
    linkClicks: s.linkClicks,
    newFollowers: s.igFollows + s.fbLikes,
  });
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const first = (k: string) => toISO(named.find((r) => toISO(r[k]))?.[k]);
  return {
    set: [...followerSets][0],
    dates: { start: first('reporting_starts'), end: first('reporting_ends') },
    totals: add(follower),
    ads: group(follower, (r) => text(r.ad_name)).map(([name, rs]) => ({
      name,
      status: rs.some((r) => /^active/i.test(text(r.delivery_status))) ? 'Active' : 'Paused',
      ...add(rs),
    })),
    ages: group(follower, (r) => text(r.age))
      .filter(([k]) => known(k))
      .map(([k, rs]) => toRow(k, add(rs)))
      .sort((a, b) => (a.label < b.label ? -1 : 1)),
    genders: group(follower, (r) => text(r.gender))
      .filter(([k]) => known(k))
      .map(([k, rs]) => toRow(cap(k), add(rs))),
    others: group(
      named.filter((r) => !followerSets.has(setOf(r))),
      setOf,
    ).map(([name, rs]) => {
      const s = add(rs);
      const type = text(rs.find((r) => text(r.result_type))?.result_type);
      return { name, spend: s.spend, detail: type ? `${int(s.visits)} ${type.toLowerCase()}` : '' };
    }),
  };
}

/** Per-ad results in each stretch of the campaign, plus the stretch totals. */
function phasesOf(p: Pieces): AdPhase[] {
  const days = (label: string) => (/(\d+)\D+(\d+)/.exec(label.replace(/[a-z]+/gi, ' ')) ?? []).slice(1, 3).join('-');
  const totals = Object.entries(p.phaseSummary ?? {}).map(([k, v]) => ({ key: days(k), v: obj(v) ?? {} }));
  const byPhase = new Map<string, AdPhase>();
  for (const r of p.phases ?? []) {
    const label = text(r.phase);
    if (!label) continue;
    const ph = byPhase.get(label) ?? { label, days: null, spend: null, visits: null, follows: null, rows: [] };
    ph.rows.push({ ad: text(r.ad), spend: num(r.spend), visits: num(r.visits), igProfileVisits: num(r.ig_profile_visits), igFollows: num(r.ig_follows) });
    byPhase.set(label, ph);
  }
  const phases = [...byPhase.values()].map((ph) => {
    const t = totals.find((x) => x.key && x.key === days(ph.label))?.v;
    return t ? { ...ph, days: num(t.days), spend: num(t.spend), visits: num(t.visits), follows: num(t.new_follows_fb_ig) ?? num(t.new_follows) } : ph;
  });
  const first = (ph: AdPhase) => Number(days(ph.label).split('-')[0] || 0);
  return phases.sort((a, b) => first(a) - first(b));
}

/** Ads Manager exports: campaign totals, per-ad Instagram follows, and the breakdowns. */
function adsManagerPieces(rows: Row[]) {
  const val = (r: Row, ...keys: string[]) => {
    for (const k of keys) {
      const n = num(r[k]);
      if (n !== null) return n;
    }
    return null;
  };
  const toRow = (r: Row, label: string): AdBreakdownRow => ({
    label,
    spend: val(r, 'amount_spent_usd') ?? 0,
    impressions: val(r, 'impressions'),
    visits: val(r, 'results_profile_page_visits'),
    linkClicks: val(r, 'link_clicks'),
    newFollowers: val(r, 'new_followers_ig_follows_fb_likes') ?? (val(r, 'instagram_follows') ?? 0) + (val(r, 'facebook_page_likes') ?? 0),
  });
  // The Facebook vs Instagram rows carry the whole path, for the private platform breakdown.
  const toPlatformRow = (r: Row, label: string): AdBreakdownRow => ({
    ...toRow(r, label),
    reach: val(r, 'reach'),
    frequency: val(r, 'frequency'),
    uniqueLinkClicks: val(r, 'unique_link_clicks'),
    clicksAll: val(r, 'clicks_all'),
    igProfileVisits: val(r, 'instagram_profile_visits'),
    igFollows: val(r, 'instagram_follows'),
    fbLikes: val(r, 'facebook_page_likes'),
    conversations: val(r, 'messaging_conversations_started'),
  });
  const kind = (r: Row) => text(r.breakdown).toLowerCase();
  // Breakdowns are read at campaign / ad set level; the same breakdown per ad would count twice.
  const whole = (r: Row) => !/^ad$/i.test(text(r.level));
  const none = rows.filter((r) => /^(none)?$/.test(kind(r)));
  const totalRow = none.find((r) => /ad set|campaign/i.test(text(r.level)));
  const totals = totalRow
    ? {
        spend: val(totalRow, 'amount_spent_usd'),
        reach: val(totalRow, 'reach'),
        impressions: val(totalRow, 'impressions'),
        frequency: val(totalRow, 'frequency'),
        visits: val(totalRow, 'results_profile_page_visits'),
        igProfileVisits: val(totalRow, 'instagram_profile_visits'),
        linkClicks: val(totalRow, 'link_clicks'),
        clicksAll: val(totalRow, 'clicks_all'),
        engagements: val(totalRow, 'post_engagements'),
        igFollows: val(totalRow, 'instagram_follows'),
        fbLikes: val(totalRow, 'facebook_page_likes'),
        newFollowers: val(totalRow, 'new_followers_ig_follows_fb_likes'),
        dailyBudget: /daily/i.test(text(totalRow.budget)) ? parseNumber(text(totalRow.budget).replace(/[^0-9.]/g, '')) : null,
      }
    : null;
  const byAd = new Map<string, { igFollows: number | null }>();
  for (const r of none.filter((r) => /^ad$/i.test(text(r.level)) && text(r.ad))) byAd.set(text(r.ad).toLowerCase(), { igFollows: val(r, 'instagram_follows') });

  // Tiny rows (under 1% of spend) fold into "Other" so the chart stays readable.
  const fold = (list: AdBreakdownRow[], keepAll = false) => {
    const total = list.reduce((n, r) => n + r.spend, 0);
    const big = keepAll ? list : list.filter((r) => r.spend >= total * 0.01);
    const small = keepAll ? [] : list.filter((r) => r.spend < total * 0.01);
    const sum = (k: keyof AdBreakdownRow) => small.reduce((n, r) => n + ((r[k] as number | null) ?? 0), 0);
    return [
      ...big.sort((a, b) => b.spend - a.spend),
      ...(small.length
        ? [
            {
              label: 'Other',
              spend: sum('spend'),
              impressions: sum('impressions'),
              visits: sum('visits'),
              linkClicks: sum('linkClicks'),
              newFollowers: sum('newFollowers'),
            },
          ]
        : []),
    ];
  };
  const placements = new Map<string, AdBreakdownRow>();
  for (const r of rows.filter((r) => kind(r) === 'placement' && whole(r))) {
    const label = `${text(r.platform)} ${text(r.placement)}`.trim();
    const row = toRow(r, label);
    const prevRow = placements.get(label);
    placements.set(
      label,
      prevRow
        ? {
            label,
            spend: prevRow.spend + row.spend,
            impressions: (prevRow.impressions ?? 0) + (row.impressions ?? 0),
            visits: (prevRow.visits ?? 0) + (row.visits ?? 0),
            linkClicks: (prevRow.linkClicks ?? 0) + (row.linkClicks ?? 0),
            newFollowers: (prevRow.newFollowers ?? 0) + (row.newFollowers ?? 0),
          }
        : row,
    );
  }
  const known = (label: string) => !/^(unknown|uncategorized|)$/i.test(label);
  return {
    totals,
    byAd,
    placements: fold([...placements.values()]),
    platforms: fold(
      rows.filter((r) => kind(r) === 'platform' && whole(r)).map((r) => toPlatformRow(r, text(r.platform))),
      true,
    ),
    ages: rows
      .filter((r) => kind(r) === 'age' && whole(r) && known(text(r.age)))
      .map((r) => toRow(r, text(r.age).replace('–', '-')))
      .sort((a, b) => (a.label < b.label ? -1 : 1)),
    genders: rows.filter((r) => kind(r) === 'gender' && whole(r) && known(text(r.gender))).map((r) => toRow(r, text(r.gender))),
  };
}
