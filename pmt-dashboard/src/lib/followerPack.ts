// Reads follower-ads reports in the shapes Claude hands them over: a zip
// "data pack", its JSON file, its separate CSV tables, an Excel workbook, or
// the one-file long CSV from the report guide. Pictures and PDFs are listed as
// skipped: their numbers are in the data files.

import { unzipSync } from 'fflate';
import { isISODate, type ISODate } from './dates';
import { int } from './format';
import { labelStart, sortPhases } from './phases';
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
  /** Every file and what came of it, in plain words. */
  files: FileNote[];
  /** Columns the report guide asks for that weren't there, with what that means. */
  missing: string[];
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
  /** Dimension keys of the Ads Manager rows already taken (and the file each came from), so the same row from the JSON, the CSVs and the long CSV counts once. */
  amKeys?: Map<string, string>;
  /** The same for the social numbers in long form. */
  socialKeys?: Map<string, string>;
  /** Which file gave each piece first. */
  from: Partial<Record<string, string>>;
  /** Columns of tables nobody recognized, for the message when nothing could be read. */
  columnsSeen: string[];
  /** How many days Meta's % changes compare against ("pct_change_vs_prior_57d"). */
  changeDays?: number;
  // The month report (Claude's Meta pull): report details, social totals and ads in long form, and its tables.
  reportMeta?: Row;
  socialLong?: Row[];
  socialDaily?: Row[];
  monthPosts?: Row[];
  comments?: Row[];
  leadsBySource?: Row[];
  lateLeads?: Row[];
  insights?: Row[];
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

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

/** What one table gave: new numbers, numbers another file already gave, or a table the dashboard doesn't use yet. */
type Use = { status: 'used' | 'same' | 'unused'; what: string; same?: string };

/** Plain names for what each kind of table holds, for the upload summary. */
const PIECE_LABEL: Record<string, string> = {
  summary: 'the campaign summary',
  kpis: 'page totals',
  milestones: 'follower counts by date',
  daily: 'follows day by day',
  campaigns: 'campaign totals',
  adsByAd: 'each ad',
  phases: 'ads by stretch',
  posts: 'every post',
  topPosts: 'top posts',
  leads: 'people who asked about a class',
  dmThreads: 'message threads',
  commentThreads: 'comment threads',
  socialDaily: 'the pages day by day',
  monthPosts: 'posts, reels and stories',
  comments: 'comments',
  leadsBySource: 'where the leads came from',
  lateLeads: 'people who asked after the cut-off',
  insights: 'report notes',
  creative: 'ads by age and gender',
  long: 'the one-file report',
  cities: 'followers by city',
  audience: 'who follows',
};

/** Files the table under what it holds, judged by its column names (never the file name). */
function classify(raw: Table, p: Pieces, file: string): Use[] {
  if (REQUIRED_COLUMNS.every((c) => raw.headers.includes(c))) {
    if (p.long) return [{ status: 'same', what: PIECE_LABEL.long, same: p.from.long }];
    p.long = raw;
    p.from.long = file;
    return [{ status: 'used', what: PIECE_LABEL.long }];
  }
  const t = normalizeTable(raw);
  // The month report's long files: one number per row.
  if (has(t, 'level', 'breakdown', 'segment', 'metric', 'value')) return addAdsManager(p, pivotAdsLong(t.rows), file);
  if (has(t, 'platform', 'breakdown', 'segment', 'metric', 'value')) return addSocialLong(p, t.rows, file);
  if (has(t, 'breakdown') && (has(t, 'amount_spent_usd') || has(t, 'spend'))) return addAdsManager(p, t.rows, file);
  if (has(t, 'date', 'fb_new_follows') || has(t, 'date', 'ig_new_follows')) return fill(p, 'socialDaily', t.rows, file);
  if (has(t, 'type', 'published', 'views')) return fill(p, 'monthPosts', t.rows, file);
  if (has(t, 'platform', 'on', 'type', 'person')) return fill(p, 'comments', t.rows, file);
  if (has(t, 'source', 'leads')) return fill(p, 'leadsBySource', t.rows, file);
  if (has(t, 'name', 'what_happened')) return fill(p, 'lateLeads', t.rows, file);
  if (has(t, 'topic', 'finding')) return fill(p, 'insights', t.rows, file);
  if (has(t, 'ad_name', 'amount_spent_usd')) {
    if (p.creative?.length && p.from.creative !== file) return [{ status: 'same', what: PIECE_LABEL.creative, same: p.from.creative }];
    p.creative = [...(p.creative ?? []), ...t.rows];
    p.from.creative = file;
    return [{ status: 'used', what: PIECE_LABEL.creative }];
  }
  if (has(t, 'phase', 'ad')) return fill(p, 'phases', t.rows, file);
  if (has(t, 'name', 'temperature')) return fill(p, 'leads', t.rows, file);
  if (has(t, 'name', 'category', 'summary')) return fill(p, 'dmThreads', t.rows, file);
  if (has(t, 'post', 'commenters', 'category')) return fill(p, 'commentThreads', t.rows, file);
  if (has(t, 'title', 'views', 'type')) return fill(p, 'posts', t.rows, file);
  if (has(t, 'platform', 'metric') && !has(t, 'source') && !has(t, 'segment')) {
    // "pct_change_vs_prior_57d": Meta compares with the same number of days before.
    const days = Number(/prior_(\d+)d/.exec(t.headers.join(' '))?.[1]);
    if (days && !p.kpis) p.changeDays = days;
    return fill(p, 'kpis', t.rows, file);
  }
  if (has(t, 'milestone', 'facebook', 'instagram')) return fill(p, 'milestones', t.rows, file);
  if (has(t, 'date') && (has(t, 'fb_follows') || has(t, 'ig_follows'))) return fill(p, 'daily', t.rows, file);
  if (has(t, 'ad') && (has(t, 'spend') || has(t, 'amount_spent_usd'))) return fill(p, 'adsByAd', t.rows, file);
  if (has(t, 'campaign', 'spend')) return fill(p, 'campaigns', t.rows, file);
  if (has(t, 'platform', 'type', 'label', 'pct')) {
    const cities: Pieces['cities'] = {};
    for (const r of t.rows) {
      const plat = platformOf(r.platform);
      const pct = num(r.pct);
      if (plat && /city/.test(text(r.type).toLowerCase()) && pct !== null) (cities[plat] ??= []).push({ city: text(r.label), share: Math.round(pct * 100) / 10000 });
    }
    if (!Object.keys(cities).length) return [{ status: 'unused', what: 'followers by type' }];
    if (p.cities) return [{ status: 'same', what: PIECE_LABEL.cities, same: p.from.cities }];
    p.cities = cities;
    p.from.cities = file;
    return [{ status: 'used', what: PIECE_LABEL.cities }];
  }
  return [];
}

type FillKey =
  | 'kpis'
  | 'milestones'
  | 'daily'
  | 'campaigns'
  | 'adsByAd'
  | 'phases'
  | 'leads'
  | 'dmThreads'
  | 'commentThreads'
  | 'posts'
  | 'socialDaily'
  | 'monthPosts'
  | 'comments'
  | 'leadsBySource'
  | 'lateLeads'
  | 'insights';

/** The first file with a table wins; the same table in a later file counts once. */
function fill(p: Pieces, k: FillKey, rows: Row[], file: string): Use[] {
  if (p[k]?.length) return [{ status: 'same', what: PIECE_LABEL[k], same: p.from[k] }];
  p[k] = rows;
  p.from[k] = file;
  return [{ status: 'used', what: PIECE_LABEL[k] }];
}

/** The dimensions that tell one Ads Manager row from another (level, breakdown, ad, platform, placement, age, day, …). */
const AM_DIMS = ['level', 'breakdown', 'ad_name', 'platform', 'placement', 'device', 'age', 'gender', 'date', 'week', 'region', 'hour', 'reporting_starts'];

/** Other names the same Ads Manager column goes by, so every file reads alike. */
const AM_ALIASES: [string, string[]][] = [
  ['amount_spent_usd', ['spend', 'amount_spent']],
  ['reporting_starts', ['reporting_start']],
  ['reporting_ends', ['reporting_end']],
  ['ad_name', ['ad']],
  ['delivery', ['delivery_status', 'status']],
  ['results', ['results_profile_page_visits', 'visits']],
  ['instagram_follows', ['ig_follows']],
  ['facebook_likes', ['facebook_page_likes', 'fb_likes']],
  ['instagram_profile_visits', ['ig_profile_visits']],
  ['clicks_all', ['all_clicks']],
];

function withAliases(r: Row): Row {
  const out = { ...r };
  for (const [canon, others] of AM_ALIASES) {
    if (text(out[canon]) !== '') continue;
    const k = others.find((o) => text(out[o]) !== '');
    if (k) out[canon] = out[k];
  }
  return out;
}

/** "Totals (no breakdown)", "None" and blank are the whole ad set (or ad); anything else is the breakdown's name. */
function amKind(r: Row): string {
  const k = text(r.breakdown).toLowerCase();
  return /^(none|totals.*|)$/.test(k) ? '' : k;
}
const isAdLevel = (r: Row) => /^ad$/i.test(text(r.level));
const USED_BREAKDOWNS = ['', 'day', 'platform', 'placement', 'age', 'gender'];

/** What an Ads Manager row is, in plain words, and whether the dashboard uses it. */
function amUse(r: Row): { used: boolean; what: string } {
  const k = amKind(r);
  const name = k === '' ? '' : /time of day|hour/.test(k) ? 'hour of day' : k;
  if (isAdLevel(r)) return k === '' ? { used: true, what: 'each ad' } : { used: false, what: `each ad by ${name}` };
  const words: Record<string, string> = {
    '': 'ad set totals',
    day: 'visits by day',
    platform: 'Facebook vs Instagram',
    placement: 'placements',
    age: 'ages',
    gender: 'genders',
  };
  return USED_BREAKDOWNS.includes(k) ? { used: true, what: words[k] } : { used: false, what: `by ${name}` };
}

/** Adds Ads Manager rows, skipping any already taken from another file of the same pull. */
function addAdsManager(p: Pieces, rows: Row[], file: string): Use[] {
  const seen = (p.amKeys ??= new Map());
  const used = new Set<string>();
  const unused = new Set<string>();
  const same = new Map<string, string>();
  for (const raw of rows) {
    const r = withAliases(raw);
    const k = AM_DIMS.map((d) => text(r[d]).toLowerCase()).join('|');
    const u = amUse(r);
    const from = seen.get(k);
    if (from !== undefined) {
      if (u.used) same.set(u.what, from);
      else unused.add(u.what);
      continue;
    }
    seen.set(k, file);
    (p.adsManager ??= []).push(r);
    (u.used ? used : unused).add(u.what);
  }
  return [
    ...[...used].map((what) => ({ status: 'used' as const, what })),
    ...[...same].filter(([what]) => !used.has(what)).map(([what, from]) => ({ status: 'same' as const, what, same: from })),
    ...[...unused].map((what) => ({ status: 'unused' as const, what })),
  ];
}

/** Social numbers in long form: the first file to give a number wins. */
function addSocialLong(p: Pieces, rows: Row[], file: string): Use[] {
  const seen = (p.socialKeys ??= new Map());
  let fresh = 0;
  let from = '';
  for (const r of rows) {
    const k = [r.platform, r.breakdown, r.segment, r.metric].map((v) => text(v).toLowerCase()).join('|');
    const had = seen.get(k);
    if (had !== undefined) {
      from ||= had;
      continue;
    }
    seen.set(k, file);
    fresh++;
    (p.socialLong ??= []).push(r);
  }
  return fresh ? [{ status: 'used', what: 'Facebook and Instagram numbers' }] : [{ status: 'same', what: 'Facebook and Instagram numbers', same: from }];
}

/** The long ads file (one metric per row) back into Ads Manager rows, with the same column names as its tables. */
function pivotAdsLong(rows: Row[]): Row[] {
  const groups = new Map<string, Row>();
  for (const r of rows) {
    const g = [r.level, r.breakdown, r.ad, r.segment, r.reporting_start].map(text).join('|');
    let row = groups.get(g);
    if (!row) {
      row = {
        reporting_starts: r.reporting_start ?? r.reporting_starts,
        reporting_ends: r.reporting_end ?? r.reporting_ends,
        campaign_name: r.campaign,
        ad_set_name: r.ad_set,
        level: r.level,
        breakdown: r.breakdown,
        ...(text(r.ad) ? { ad_name: r.ad } : {}),
        ...segmentDims(text(r.breakdown), text(r.segment)),
      };
      groups.set(g, row);
    }
    const k = key(r.metric);
    row[/^usd$/i.test(text(r.unit)) && !/_usd$/.test(k) ? `${k}_usd` : k] = r.value;
  }
  return [...groups.values()];
}

/** "Facebook | Facebook Reels | In-app" under Placement → platform, placement and device columns. */
function segmentDims(breakdown: string, seg: string): Row {
  const b = breakdown.toLowerCase();
  const parts = seg.split(' | ');
  if (/^platform/.test(b)) return { platform: seg };
  if (/^placement/.test(b)) return { platform: parts[0], placement: parts[1], device: parts[2] };
  if (/age and gender/.test(b)) return { age: parts[0], gender: parts[1] };
  if (/^age/.test(b)) return { age: seg };
  if (/^gender/.test(b)) return { gender: seg };
  if (/^day/.test(b)) return { date: seg };
  if (/^week/.test(b)) return { week: seg };
  if (/^region/.test(b)) return { region: seg };
  if (/time of day|hour/.test(b)) return { hour: seg };
  return {};
}

function platformOf(v: unknown): Platform | null {
  const s = text(v).toLowerCase();
  if (/^(ig|instagram)\b/.test(s)) return 'instagram';
  if (/^(fb|facebook)\b/.test(s)) return 'facebook';
  return null;
}

const isTable = (v: unknown): v is Row[] => Array.isArray(v) && v.length > 0 && typeof v[0] === 'object' && v[0] !== null && !Array.isArray(v[0]);
const asTable = (rows: Row[]): Table => ({ headers: [...new Set(rows.flatMap((r) => Object.keys(r)))], rows });
const plainKey = (k: string) => k.replace(/_/g, ' ');

/** The JSON pack: arrays become tables, at the top or one level down; the summary, report details and audience have their own shapes. */
function fromJson(data: unknown, p: Pieces, file: string): Use[] {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return isTable(data) ? classify(asTable(data), p, file) : [];
  const obj = data as Record<string, unknown>;
  const uses: Use[] = [];
  const once = (piece: keyof Pieces, set: () => void): Use => {
    if (p[piece] !== undefined) return { status: 'same', what: PIECE_LABEL[piece] ?? 'report details', same: p.from[piece] };
    set();
    p.from[piece] = file;
    return { status: 'used', what: PIECE_LABEL[piece] ?? 'report details' };
  };
  const table = (k: string, v: Row[]) => {
    // "top_content" holds the best posts; "content_*" every post.
    if (/^top_/.test(k)) {
      uses.push(once('topPosts', () => (p.topPosts = v)));
      return;
    }
    const got = classify(asTable(v), p, file);
    uses.push(...(got.length ? got : [{ status: 'unused' as const, what: plainKey(k) }]));
  };
  if (obj.summary && typeof obj.summary === 'object') uses.push(once('summary', () => (p.summary = obj.summary as Row)));
  else if ('report_range' in obj || 'followers_now' in obj) uses.push(once('summary', () => (p.summary = obj)));
  // The month report: report details, then groups of tables ("tables": Ads Manager, "social": the pages and inbox).
  const meta = obj.report as Row | undefined;
  if (meta && typeof meta === 'object' && !Array.isArray(meta) && ['reporting_start', 'reporting_end', 'reporting_starts'].some((k) => k in meta)) {
    if (!p.reportMeta) {
      p.reportMeta = meta;
      uses.push({ status: 'used', what: 'report details' });
    }
  }
  for (const [k, v] of Object.entries(obj)) {
    if (isTable(v)) table(k, v);
    else if (v && typeof v === 'object' && !Array.isArray(v) && !/^(summary|audience|report)$/.test(k) && !/phase_summary|comparison|messages_leads|^leads$/.test(k))
      for (const [k2, t] of Object.entries(v as Record<string, unknown>)) if (isTable(t)) table(k2, t);
  }
  const phaseSummary = Object.entries(obj).find(([k, v]) => /phase_summary/.test(k) && v && typeof v === 'object');
  if (phaseSummary) p.phaseSummary ??= phaseSummary[1] as Row;
  const leads = Object.entries(obj).find(([k, v]) => /messages_leads|^leads$/.test(k) && v && typeof v === 'object' && !Array.isArray(v));
  if (leads) {
    const l = leads[1] as Row;
    uses.push(once('leadSummary', () => (p.leadSummary = l)));
    for (const [k, v] of Object.entries(l)) if (isTable(v)) table(k, v);
  }
  const audience = obj.audience as Record<string, Row & { top_cities?: unknown }> | undefined;
  if (audience && typeof audience === 'object') {
    uses.push(once('audience', () => (p.audience = audience)));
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
    if (Object.keys(cities).length && !p.cities) {
      p.cities = cities;
      p.from.cities = file;
    }
  }
  return uses;
}

const decode = (b: Uint8Array) => new TextDecoder().decode(b);

/** One file of the upload, how it went, in plain words. */
export interface FileNote {
  name: string;
  status: 'used' | 'same' | 'unused' | 'skipped' | 'error';
  detail: string;
}

/** Why a file isn't read, by its type. */
function skipReason(name: string): string | null {
  if (/\.pdf$/i.test(name)) return 'a PDF: its numbers are in the data files';
  if (/\.(png|jpe?g|gif|webp|heic|svg)$/i.test(name)) return 'a picture';
  if (/\.(md|txt|docx?|rtf)$/i.test(name)) return 'a written summary, not a table of numbers';
  if (/\.(pptx?|key)$/i.test(name)) return 'slides';
  if (/\.(json|csv|xlsx|zip)$/i.test(name)) return null;
  return 'not a file type the dashboard reads';
}

interface Loaded {
  name: string;
  order: number;
  tables: { table: Table; sheet?: string }[];
  json?: unknown;
}

/** Unpacks zips (and zips inside zips), leaving out hidden files and Mac folders. */
function unpack(files: InputFile[], notes: FileNote[]): InputFile[] {
  const out: InputFile[] = [];
  for (const f of files) {
    const name = f.name.split('/').pop() ?? f.name;
    if (!name || name.startsWith('.') || f.name.includes('__MACOSX')) continue;
    if (/\.zip$/i.test(name)) {
      try {
        const inner = Object.entries(unzipSync(f.bytes))
          .filter(([n, b]) => !n.endsWith('/') && b.length)
          .map(([n, b]) => ({ name: n, bytes: b }));
        out.push(...unpack(inner, notes));
      } catch {
        notes.push({ name, status: 'error', detail: 'This zip couldn’t be opened.' });
      }
    } else out.push({ name, bytes: f.bytes });
  }
  return out;
}

/** A CSV in long form (one number per row). It comes last: the tables give the same numbers more directly. */
const isLongTable = (t: Table) => {
  const h = t.headers.map(key);
  return h.includes('metric') && h.includes('value') && (h.includes('segment') || h.includes('breakdown_type'));
};

/** Reads every file into one set of pieces, JSON first, then CSV tables, then Excel, then the long CSVs, and notes what each gave. */
async function collect(files: InputFile[], readWorkbook: ReadWorkbook | null, p: Pieces, notes: FileNote[]) {
  const loaded: Loaded[] = [];
  for (const f of unpack(files, notes)) {
    const why = skipReason(f.name);
    if (why) {
      notes.push({ name: f.name, status: 'skipped', detail: `Skipped: ${why}.` });
      continue;
    }
    try {
      if (/\.json$/i.test(f.name)) loaded.push({ name: f.name, order: 0, tables: [], json: JSON.parse(decode(f.bytes)) });
      else if (/\.csv$/i.test(f.name)) {
        const t = tableFromCsv(decode(f.bytes));
        loaded.push({ name: f.name, order: isLongTable(t) ? 3 : 1, tables: [{ table: t }] });
      } else if (/\.xlsx$/i.test(f.name)) {
        if (!readWorkbook) {
          notes.push({ name: f.name, status: 'skipped', detail: 'Skipped: Excel files can’t be read here.' });
          continue;
        }
        const sheets = await readWorkbook(f.bytes);
        loaded.push({ name: f.name, order: 2, tables: sheets.flatMap((s) => sheetTables(s.data).map((table) => ({ table, sheet: s.sheet }))) });
      }
    } catch {
      notes.push({ name: f.name, status: 'error', detail: 'Couldn’t be opened. It may be damaged or not really this file type.' });
    }
  }
  loaded.sort((a, b) => a.order - b.order);
  for (const f of loaded) {
    const uses: Use[] = f.json !== undefined ? fromJson(f.json, p, f.name) : [];
    const unusedSheets = new Set<string>();
    for (const { table, sheet } of f.tables) {
      const got = classify(table, p, f.name);
      uses.push(...got);
      if (!got.length) {
        if (sheet) unusedSheets.add(sheet);
        else p.columnsSeen.push(`${f.name}: ${table.headers.slice(0, 12).join(', ')}${table.headers.length > 12 ? ', …' : ''}`);
      }
    }
    notes.push(noteFor(f.name, uses, [...unusedSheets]));
  }
}

const list = (xs: string[]) => [...new Set(xs)].join(', ');
const shortName = (name: string) => name.split('/').pop() ?? name;

function noteFor(name: string, uses: Use[], unusedSheets: string[]): FileNote {
  const used = uses.filter((u) => u.status === 'used').map((u) => u.what);
  const same = uses.filter((u) => u.status === 'same');
  const unused = [...uses.filter((u) => u.status === 'unused').map((u) => u.what), ...unusedSheets.map((s) => `the “${s}” sheet`)];
  const notYet = unused.length ? `Not used yet: ${list(unused)}.` : '';
  if (used.length) return { name, status: 'used', detail: [`Used: ${list(used)}.`, notYet].filter(Boolean).join(' ') };
  if (same.length) {
    const from = [...new Set(same.map((u) => shortName(u.same ?? '')).filter(Boolean))];
    return { name, status: 'same', detail: [`Same numbers as ${from.length ? list(from) : 'another file'}, so used once.`, notYet].filter(Boolean).join(' ') };
  }
  if (unused.length) return { name, status: 'unused', detail: notYet };
  return { name, status: 'skipped', detail: 'Skipped: no columns the dashboard knows.' };
}

export async function readFollowerFiles(files: InputFile[], readWorkbook: ReadWorkbook | null = null): Promise<ReadResult> {
  const p: Pieces = { from: {}, columnsSeen: [] };
  const notes: FileNote[] = [];
  await collect(files, readWorkbook, p, notes);
  const used = notes.filter((n) => n.status === 'used' || n.status === 'same').map((n) => n.name);
  const skipped = notes.filter((n) => n.status !== 'used' && n.status !== 'same').map((n) => n.name);
  const errors: string[] = [];
  const done = (report: FollowerReport, warnings: string[]): ReadResult => ({
    report,
    warnings,
    errors,
    used,
    skipped,
    files: notes,
    missing: missingColumns(p, report),
  });

  const fromPack = isMonthPack(p) ? monthPackToReport(p) : p.summary || p.kpis || p.campaigns || p.adsByAd || p.daily || p.creative || p.leads ? packToReport(p) : null;
  // Anything usable is enough: the summary says what wasn't there.
  if (fromPack && hasNumbers(fromPack.report)) return done(fromPack.report, fromPack.warnings);
  if (p.long) {
    const r = parseFollowerReport(p.long);
    if (r.ok) return done(r.report, r.warnings);
    errors.push(...r.errors);
  }
  const why = files.every((f) => skipReason(f.name))
    ? 'PDFs, pictures and written summaries can’t be read for numbers. Add the data files (the .json, the CSV .zip or the .csv tables).'
    : 'No follower numbers were found in these files.';
  const seen = p.columnsSeen.length ? ` Columns seen: ${p.columnsSeen.join(' · ')}` : '';
  return { report: null, warnings: [], errors: [...errors, `${why}${seen}`], used, skipped, files: notes, missing: [] };
}

/** True when the report holds any number worth showing. */
function hasNumbers(r: FollowerReport): boolean {
  return !!(
    r.totals ||
    Object.keys(r.pages).length ||
    Object.keys(r.followers).length ||
    r.ads.length ||
    r.daily.length ||
    Object.values(r.extra ?? {}).some((v) => v !== undefined && v !== null)
  );
}

/** Columns the report guide asks for that these files didn't have, and what that means for the page. */
function missingColumns(p: Pieces, r: FollowerReport): string[] {
  const out: string[] = [];
  const am = p.adsManager ?? [];
  const st = r.extra?.adStats;
  if (st && st.followsCredited == null)
    out.push('“Follows or likes” (ads): follows credited to the ads stays as it was. Instagram follows and Facebook likes are shown on their own.');
  if (am.length) {
    if (!am.some((x) => amKind(x) === '' && !isAdLevel(x))) out.push('An ad set totals row (Level “Ad set”, no breakdown): the ad totals stay as they were.');
    if (st && st.reach == null) out.push('“Reach” (ads): people reached stays as it was.');
    if (!am.some((x) => toISO(x.reporting_starts)) && !p.reportMeta) out.push('“Reporting starts” and “Reporting ends”: the dates came from the other tables.');
  }
  if (p.socialLong?.length) {
    for (const plat of ['facebook', 'instagram'] as const) {
      const name = plat === 'facebook' ? 'Facebook' : 'Instagram';
      if (!r.followers[plat]) out.push(`“Total followers” (${name}): ${name}’s follower count stays as it was.`);
    }
    const ig = r.pages.instagram;
    if (ig && (ig.viewsFromAds == null || ig.viewsOrganic == null))
      out.push('“Views from ads” and “Views organic” (Instagram): Instagram views use Meta’s “Views”, which also counts reels watched on Facebook.');
  }
  return out;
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
  // A row that doesn't say which campaign it's from is matched by the ad's name.
  const saysCampaign = (r: Row) => [r.result_type, r.objective, r.objective_result, r.campaign, r.ad_set].some((v) => text(v));
  const ads: ReportAd[] = (p.adsByAd ?? [])
    .filter((r) => inPeriod(r) && (isFollower(r) || !saysCampaign(r)) && text(r.ad))
    .map((r) => ({
      metaName: text(r.ad),
      spend: num(r.spend),
      reach: num(r.reach),
      impressions: num(r.impressions),
      igFollows: num(r.ig_follows),
      results: num(r.results) ?? num(r.visits),
      ...('follows_or_likes' in r ? { followsCredited: num(r.follows_or_likes) } : {}),
      ...('fb_likes' in r ? { fbLikes: num(r.fb_likes) } : {}),
      ...('status' in r ? { status: /^off$/i.test(text(r.status)) ? 'Paused' : text(r.status) } : {}),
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
  let allTotals = crTotals ? { ...crTotals, reach: totals?.reach ?? null } : totals;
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
  // A pack whose summary has no ads or campaign totals: the Ads Manager tables stand in.
  if (!ads.length && am.ads.length) ads.push(...am.ads);
  const amt = am.totals;
  if (!allTotals && amt) allTotals = { spend: amt.spend, reach: amt.reach, impressions: amt.impressions, igFollows: amt.igFollows, results: amt.visits };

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
      extra: extrasOf(p, summary, follower[0], am, dailyVisits, cr, periodStart),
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
  periodStart: string,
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
    followsCredited: pick(c.follows_or_likes_fb_ig, fc.follows_attributed_fb_ig, am.totals?.followsOrLikes),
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

  const phases = phasesOf(p, periodStart);
  if (phases.length) x.phases = phases;
  if (p.changeDays) x.changeDays = p.changeDays;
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
  [/ride guide/i, 'Asked for the ride guide'],
  [/tech guide/i, 'Asked for the tech guide'],
  [/ride|road/i, 'Ride and road talk'],
  [/praise|past student|testimonial|ugc|community/i, 'Past students and other riders'],
  [/customer service/i, 'Help with a giveaway or order'],
  [/out of area/i, 'Outside the area'],
  [/feedback/i, 'Feedback on a post'],
  [/not relevant|spam/i, 'Spam or unreadable'],
  [/^other$/i, 'Other'],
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

/** Per-ad results in each stretch of the campaign, plus the stretch totals, in date order. */
function phasesOf(p: Pieces, periodStart: string): AdPhase[] {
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
    const dated = { ...ph, start: labelStart(ph.label, periodStart) };
    return t ? { ...dated, days: num(t.days), spend: num(t.spend), visits: num(t.visits), follows: num(t.new_follows_fb_ig) ?? num(t.new_follows) } : dated;
  });
  // By the full date: "Nov 18 - Dec 27" comes after "Nov 1-17", and "Dec 1-27" after "Nov 18-30".
  return sortPhases(phases);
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
    visits: val(r, 'results_profile_page_visits', 'results'),
    linkClicks: val(r, 'link_clicks'),
    newFollowers: val(r, 'new_followers_ig_follows_fb_likes') ?? (val(r, 'instagram_follows') ?? 0) + (val(r, 'facebook_page_likes', 'facebook_likes') ?? 0),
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
    fbLikes: val(r, 'facebook_page_likes', 'facebook_likes'),
    conversations: val(r, 'messaging_conversations_started'),
  });
  const kind = amKind;
  // Breakdowns are read for the ad set only: the same breakdown per ad, or for the campaign as well, would count twice.
  // (A file with campaign rows and no ad set rows uses the campaign's.)
  const adSet = (r: Row) => /ad set/i.test(text(r.level));
  const forBreakdown = (k: string) => {
    const all = rows.filter((r) => kind(r) === k && !isAdLevel(r));
    return all.some(adSet) ? all.filter(adSet) : all;
  };
  const none = rows.filter((r) => kind(r) === '');
  const totalRow = none.find(adSet) ?? none.find((r) => /campaign/i.test(text(r.level)));
  const totals = totalRow
    ? {
        spend: val(totalRow, 'amount_spent_usd'),
        reach: val(totalRow, 'reach'),
        impressions: val(totalRow, 'impressions'),
        frequency: val(totalRow, 'frequency'),
        visits: val(totalRow, 'results_profile_page_visits', 'results'),
        igProfileVisits: val(totalRow, 'instagram_profile_visits'),
        linkClicks: val(totalRow, 'link_clicks'),
        clicksAll: val(totalRow, 'clicks_all'),
        engagements: val(totalRow, 'post_engagements'),
        igFollows: val(totalRow, 'instagram_follows'),
        fbLikes: val(totalRow, 'facebook_page_likes', 'facebook_likes'),
        conversations: val(totalRow, 'messaging_conversations_started'),
        newFollowers: val(totalRow, 'new_followers_ig_follows_fb_likes'),
        followsOrLikes: val(totalRow, 'follows_or_likes'),
        dailyBudget: /daily/i.test(text(totalRow.budget)) ? parseNumber(text(totalRow.budget).replace(/[^0-9.]/g, '')) : null,
      }
    : null;
  const byAd = new Map<string, { igFollows: number | null }>();
  const adName = (r: Row) => text(r.ad) || text(r.ad_name);
  const adRows = none.filter((r) => isAdLevel(r) && adName(r));
  for (const r of adRows) byAd.set(adName(r).toLowerCase(), { igFollows: val(r, 'instagram_follows') });
  // Each ad on its own (the month report's "ads" table).
  const ads: ReportAd[] = adRows.map((r) => ({
    metaName: adName(r),
    spend: val(r, 'amount_spent_usd'),
    reach: val(r, 'reach'),
    impressions: val(r, 'impressions'),
    igFollows: val(r, 'instagram_follows'),
    results: val(r, 'results_profile_page_visits', 'results'),
    // Meta's "Follows or likes" only; without it the ad's credited follows stay as they were.
    followsCredited: val(r, 'follows_or_likes'),
    fbLikes: val(r, 'facebook_page_likes', 'facebook_likes'),
    ...(text(r.delivery) ? { status: /^off$/i.test(text(r.delivery)) ? 'Paused' : text(r.delivery) } : {}),
    linkClicks: val(r, 'link_clicks'),
    engagements: val(r, 'post_engagements'),
  }));
  // Visits per day from the ads (the Day breakdown).
  const days = forBreakdown('day')
    .map((r) => ({ date: toISO(r.date), visits: val(r, 'results_profile_page_visits', 'results') }))
    .filter((d): d is { date: ISODate; visits: number } => !!d.date && d.visits !== null)
    .sort((a, b) => (a.date < b.date ? -1 : 1));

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
  for (const r of forBreakdown('placement')) {
    // "Facebook" + "Feed" → "Facebook Feed"; "Facebook" + "Facebook Reels" stays "Facebook Reels".
    const pl = text(r.placement);
    const label = pl.toLowerCase().startsWith(text(r.platform).toLowerCase()) ? pl : `${text(r.platform)} ${pl}`.trim();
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
    ads,
    days,
    campaign: text(totalRow?.campaign_name),
    placements: fold([...placements.values()]),
    platforms: fold(
      forBreakdown('platform').map((r) => toPlatformRow(r, text(r.platform))),
      true,
    ),
    ages: forBreakdown('age')
      .filter((r) => known(text(r.age)))
      .map((r) => toRow(r, text(r.age).replace('–', '-')))
      .sort((a, b) => (a.label < b.label ? -1 : 1)),
    genders: forBreakdown('gender')
      .filter((r) => known(text(r.gender)))
      .map((r) => toRow(r, text(r.gender))),
  };
}

// ---------- The month report (Claude's Meta pull: JSON, CSV zip, long CSVs, Excel) ----------

/** The month report's files: report details, social totals or the long ads file, without the November pack's summary. */
function isMonthPack(p: Pieces): boolean {
  return !!(p.reportMeta || p.socialLong?.length || p.adsManager?.length || p.socialDaily?.length || p.monthPosts?.length) && !p.summary && !p.kpis;
}

const DAY_KEYS: Record<string, Platform> = { fb: 'facebook', ig: 'instagram' };

function monthPackToReport(p: Pieces): { report: FollowerReport; warnings: string[] } {
  const warnings: string[] = [];
  const meta = p.reportMeta ?? {};
  const am = adsManagerPieces(p.adsManager ?? []);
  const firstDate = (...vals: unknown[]) => vals.map(toISO).find(Boolean) ?? null;
  const am0 = p.adsManager?.[0] ?? {};
  const s0 = p.socialLong?.[0] ?? {};
  const days0 = (p.socialDaily ?? [])
    .map((r) => toISO(r.date))
    .filter((d): d is ISODate => !!d)
    .sort();
  const periodStart = firstDate(meta.reporting_start, meta.reporting_starts, s0.reporting_start, s0.reporting_starts, am0.reporting_starts) ?? days0[0] ?? '';
  const periodEnd = firstDate(meta.reporting_end, meta.reporting_ends, s0.reporting_end, s0.reporting_ends, am0.reporting_ends) ?? days0[days0.length - 1] ?? '';

  // Page totals ("Totals"), day by day ("Day"), followers by city and by age and gender. The first value of each wins.
  const totals = new Map<string, number>();
  const days = new Map<ISODate, Map<string, number>>();
  const cities: Partial<Record<Platform, { city: string; share: number }[]>> = {};
  const men: Partial<Record<Platform, number>> = {};
  const put = (m: Map<string, number>, k: string, v: number) => {
    if (!m.has(k)) m.set(k, v);
  };
  for (const r of p.socialLong ?? []) {
    const plat = platformOf(r.platform) ?? (/combined/i.test(text(r.platform)) ? 'combined' : null);
    const b = text(r.breakdown).toLowerCase();
    const v = num(r.value);
    if (!plat || v === null) continue;
    if (b === 'totals') put(totals, `${plat}|${key(r.metric)}`, v);
    else if (b === 'day') {
      const d = toISO(r.segment);
      if (d) put(days.get(d) ?? days.set(d, new Map()).get(d)!, `${plat}|${key(r.metric)}`, v);
    } else if (/city/.test(b) && plat !== 'combined') {
      const list = (cities[plat] ??= []);
      if (!list.some((c) => c.city === text(r.segment))) list.push({ city: text(r.segment), share: v > 1 ? v / 100 : v });
    } else if (/age and gender/.test(b) && plat !== 'combined' && /\bmen\b|\bmale\b/i.test(text(r.segment)) && !/women/i.test(text(r.segment)))
      men[plat] = (men[plat] ?? 0) + (v > 1 ? v / 100 : v);
  }
  // The wide day-by-day table ("FB new follows", "IG views", …) fills any day the long file didn't have.
  for (const r of p.socialDaily ?? []) {
    const d = toISO(r.date);
    if (!d) continue;
    const m = days.get(d) ?? days.set(d, new Map()).get(d)!;
    for (const [k, v] of Object.entries(r)) {
      const plat = DAY_KEYS[k.slice(0, 2)];
      const n = num(v);
      if (plat && k[2] === '_' && n !== null) put(m, `${plat}|${k.slice(3)}`, n);
    }
  }
  const tot = (plat: Platform | 'combined', ...names: string[]) => {
    for (const n of names) {
      const hit = [...totals.entries()].find(([k]) => k === `${plat}|${n}` || k.startsWith(`${plat}|${n}_`));
      if (hit) return hit[1];
    }
    return null;
  };
  const sorted = [...days.entries()].sort(([a], [b]) => (a < b ? -1 : 1));
  const dayVal = (m: Map<string, number>, plat: Platform, ...names: string[]) => names.map((n) => m.get(`${plat}|${n}`)).find((v) => v !== undefined) ?? null;
  const daily: FollowerDay[] = sorted
    .map(([date, m]) => ({ date, instagram: dayVal(m, 'instagram', 'new_follows'), facebook: dayVal(m, 'facebook', 'new_follows') }))
    .filter((d): d is FollowerDay => d.instagram !== null && d.facebook !== null);

  const pages: FollowerReport['pages'] = {};
  const followers: FollowerReport['followers'] = {};
  const startFollowers: Partial<Record<Platform, number>> = {};
  for (const plat of ['facebook', 'instagram'] as const) {
    const net = tot(plat, 'net_new_followers');
    const total = tot(plat, 'total_followers');
    // Meta's daily follows are before unfollows; the month's net is after them.
    const gross = daily.length ? daily.reduce((n, d) => n + d[plat], 0) : null;
    const any = [net, total, tot(plat, 'views')].some((v) => v !== null);
    if (!any && gross === null) continue;
    const fromAds = tot(plat, 'views_from_ads');
    const organic = tot(plat, 'views_organic');
    pages[plat] = {
      newFollows: gross ?? net,
      unfollows: gross !== null && net !== null ? Math.max(0, gross - net) : null,
      visits: tot(plat, 'page_or_profile_visits', 'page_visits', 'profile_visits'),
      // Instagram's "Views" also counts its reels watched on Facebook: its own views are from ads + organic.
      views: plat === 'instagram' && fromAds !== null && organic !== null ? fromAds + organic : tot(plat, 'views'),
      reach: tot(plat, 'viewers', 'reach'),
      interactions: tot(plat, 'interactions'),
      conversations: tot(plat, 'messaging_contacts'),
      linkClicks: tot(plat, 'link_clicks'),
      viewsFromAds: fromAds,
      viewsOrganic: organic,
    };
    if (total !== null) followers[plat] = { total, date: periodEnd };
    if (total !== null && net !== null) startFollowers[plat] = total - net;
  }
  if (!Object.keys(pages).length) warnings.push('No Facebook or Instagram page totals were in the files, so the page numbers stay as they were.');
  if (!am.totals) warnings.push('No Ads Manager totals were in the files, so the ad numbers stay as they were.');

  // Who follows: the JSON's audience (men/women, countries, cities), else the long file's.
  const audience = (p.audience ?? {}) as Record<string, Row>;
  const mix: ReportExtras['followerMix'] = {};
  for (const [k, a] of Object.entries(audience)) {
    const plat = platformOf(k);
    if (!plat || !a) continue;
    const us = Array.isArray(a.countries) ? (a.countries as [string, number][]).find((c) => /united states|^us$/i.test(String(c[0])))?.[1] : undefined;
    mix[plat] = { men: num(a.men) !== null ? Math.round(num(a.men)! * 10) / 1000 : null, us: us !== undefined ? Math.round(Number(us) * 10) / 1000 : null };
    if (!cities[plat] && Array.isArray(a.cities)) cities[plat] = (a.cities as [string, number][]).map(([c, v]) => ({ city: String(c), share: Number(v) / 100 }));
  }
  for (const plat of ['facebook', 'instagram'] as const) if (!mix[plat] && men[plat] !== undefined) mix[plat] = { men: Math.round(men[plat]! * 1000) / 1000, us: null };

  const budget = parseNumber(text(meta.budget).replace(/[^0-9.]/g, '')) || null;
  const t = am.totals;
  const extra: ReportExtras = {};
  if (t) {
    extra.adStats = {
      spend: t.spend,
      reach: t.reach,
      impressions: t.impressions,
      frequency: t.frequency,
      visits: t.visits,
      igProfileVisits: t.igProfileVisits,
      fbPageVisits: t.visits !== null && t.igProfileVisits !== null ? Math.round((t.visits - t.igProfileVisits) * 100) / 100 : null,
      linkClicks: t.linkClicks,
      clicksAll: t.clicksAll,
      engagements: t.engagements,
      // Only Meta's own "Follows or likes": Instagram follows + Facebook likes leaves out Facebook follows, so it isn't swapped in.
      followsCredited: t.followsOrLikes,
      igFollows: t.igFollows,
      fbLikes: t.fbLikes,
      fbFollows: null,
      conversations: t.conversations ?? null,
      dailyBudget: budget ?? t.dailyBudget ?? null,
    };
  }
  if (am.placements.length) extra.placements = am.placements;
  if (am.platforms.length) extra.platformSplit = am.platforms;
  if (am.ages.length) extra.ageBands = am.ages;
  if (am.genders.length) extra.genders = am.genders;
  if (am.days.length) extra.dailyVisits = am.days;
  const content = monthContent(p.monthPosts ?? []);
  if (content) extra.content = content;
  const leads = monthLeads(p, tot);
  if (leads) {
    extra.leads = leads.stats;
    if (leads.inbox) extra.inbox = leads.inbox;
  }
  if (Object.keys(mix).length) extra.followerMix = mix;
  const notes = (p.insights ?? []).map((r) => ({ topic: text(r.topic), finding: text(r.finding), action: text(r.action) })).filter((n) => n.finding);
  if (notes.length) extra.notes = notes;
  if (p.changeDays) extra.changeDays = p.changeDays;

  return {
    report: {
      periodStart,
      periodEnd,
      campaign: text(meta.campaign) || am.campaign,
      totals: t ? { spend: t.spend, reach: t.reach, impressions: t.impressions, igFollows: t.igFollows, results: t.visits } : null,
      ads: am.ads,
      pages,
      followers,
      daily,
      ...(Object.keys(startFollowers).length ? { startFollowers } : {}),
      ...(Object.keys(cities).length ? { topCities: Object.fromEntries(Object.entries(cities).map(([k, v]) => [k, v!.slice(0, 5)])) } : {}),
      extra,
    },
    warnings,
  };
}

/** What went out: posts, reels, carousels, photos and stories, counted once when crossposted, and the most-watched posts. */
function monthContent(rows: Row[]): ContentStats | null {
  if (!rows.length) return null;
  const story = (r: Row) => /story/i.test(text(r.type));
  const feed = rows.filter((r) => !story(r));
  const count = (list: Row[], re: RegExp) => list.filter((r) => re.test(text(r.type))).length;
  const on = (re: RegExp) => feed.filter((r) => re.test(text(r.platform))).length;
  const sum = (k: string) => feed.reduce((n, r) => n + (num(r[k]) ?? 0), 0);
  const top: TopPost[] = [...feed]
    .sort((a, b) => (num(b.views) ?? 0) - (num(a.views) ?? 0))
    .slice(0, 8)
    .map((r) => ({
      date: text(r.published),
      type: text(r.type),
      platform: /both/i.test(text(r.platform)) ? 'Both' : text(r.platform),
      title: text(r.post),
      views: num(r.views),
      viewers: num(r.reach_ig) ?? num(r.viewers_fb),
      interactions: num(r.interactions),
    }));
  return {
    feedPosts: feed.length,
    reels: count(feed, /reel/i),
    carousels: count(feed, /carousel|multi/i),
    photos: count(feed, /photo/i),
    stories: rows.length - feed.length,
    onFacebook: on(/facebook|both/i),
    onInstagram: on(/instagram|both/i),
    both: on(/both/i),
    likes: sum('likes'),
    comments: sum('comments'),
    shares: sum('shares'),
    saves: sum('saves'),
    top,
  };
}

/** Everyone who asked about a class (names shortened in the report), what the comments were about, and where the leads came from. */
function monthLeads(p: Pieces, tot: (plat: Platform | 'combined', ...names: string[]) => number | null): { stats: LeadStats; inbox: ReportExtras['inbox'] } | null {
  const people: Lead[] = (p.leads ?? []).map((r) => {
    const stands = Object.keys(r).find((k) => k.startsWith('where_it_stands'));
    // "Came in through" is how they reached out (PMT sees it); "Source" is which ad or post brought them, and
    // "Where it stands" and "Next step" are inbox notes: only the admin sees those three.
    const cameIn = 'came_in_through' in r;
    return {
      name: text(r.name),
      temperature: text(r.temperature),
      source: cameIn ? text(r.came_in_through) : text(r.source),
      platform: text(r.platform),
      date: text(r.first_contact) || text(r.date),
      from: text(r.lives_in) || text(r.from),
      range: text(r.nearest_range) || text(r.range),
      interest: text(r.interest),
      asked: text(r.what_they_said) || text(r.asked),
      outcome: stands ? '' : text(r.outcome),
      ...(cameIn && text(r.source) ? { adSource: text(r.source) } : {}),
      ...(stands && text(r[stands]) ? { status: text(r[stands]) } : {}),
      ...(text(r.next_step) ? { nextStep: text(r.next_step) } : {}),
    };
  });
  const total = tot('combined', 'people_interested_in_a_class') ?? (people.length || null);
  if (total === null) return null;
  const byTemperature: Record<string, number> = {};
  for (const pp of people) byTemperature[pp.temperature] = (byTemperature[pp.temperature] ?? 0) + 1;
  if (!people.length)
    for (const t of ['Hot', 'Warm', 'Early']) {
      const v = (tot('facebook', `leads_${t.toLowerCase()}`) ?? 0) + (tot('instagram', `leads_${t.toLowerCase()}`) ?? 0);
      if (v) byTemperature[t] = v;
    }
  // Each person counts once, at the first range named ("Livermore or San Bruno" → Livermore); San Bruno and South SF are offered together.
  const counts = new Map<string, number>();
  for (const pp of people) {
    const first = pp.range
      .replace(/\s*\(.*\)$/, '')
      .split(/,\s*|\s+or\s+/)[0]
      .trim();
    const r = /san bruno|south s(an )?f/i.test(first) ? 'San Bruno / South SF' : first;
    if (r) counts.set(r, (counts.get(r) ?? 0) + 1);
  }
  // Comments by what they were about.
  const kinds = new Map<string, number>();
  for (const r of p.comments ?? []) {
    const cat = text(r.type);
    const label = KINDS.find(([re]) => re.test(cat))?.[1] ?? (cat || 'Other');
    kinds.set(label, (kinds.get(label) ?? 0) + 1);
  }
  const order = KINDS.map(([, l]) => l);
  const kindList = [...kinds.entries()]
    .sort(([a], [b]) => (order.indexOf(a) === -1 ? 99 : order.indexOf(a)) - (order.indexOf(b) === -1 ? 99 : order.indexOf(b)))
    .map(([label, comments]) => ({ label, messages: 0, comments }));
  const bySource = (p.leadsBySource ?? [])
    .map((r) => ({ source: text(r.source), leads: num(r.leads) ?? 0, spend: num(r.ad_spend_usd) }))
    .filter((r) => r.source && r.leads);
  const late = (p.lateLeads ?? []).map((r) => {
    const where = [text(r.where), text(r.range)].filter(Boolean).join(', ');
    return `${text(r.name)}${where ? ` (${where})` : ''}: ${text(r.what_happened)}${text(r.next_step) ? ` Next: ${text(r.next_step)}` : ''}`;
  });
  const platforms = (['instagram', 'facebook'] as const).flatMap((pl) => {
    const rate = tot(pl, 'response_rate');
    return rate !== null ? [{ platform: pl, responseRate: rate > 1 ? rate / 100 : rate, responseTime: '' }] : [];
  });
  return {
    stats: {
      total,
      byTemperature,
      viaDm: people.length ? people.filter((x) => /dm|message/i.test(x.source)).length : null,
      viaComment: people.length ? people.filter((x) => !/dm|message/i.test(x.source)).length : null,
      askedLicense: null,
      givenLink: null,
      rangeDemand: [...counts].map(([range, count]) => ({ range, count })).sort((a, b) => b.count - a.count),
      topQuestions: [],
      people,
      goodSigns: [],
      ...(kindList.length ? { kinds: kindList } : {}),
      ...(bySource.length ? { bySource } : {}),
      ...(late.length ? { late: late.length } : {}),
    },
    inbox: platforms.length || late.length ? { platforms, notes: late.map((l) => `After the cut-off: ${l}`) } : null,
  };
}

export { labelStart, sortPhases } from './phases';
