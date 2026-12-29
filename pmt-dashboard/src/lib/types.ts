import type { ISODate } from './dates';

// ---------- Meta Ads ----------

export type Level = 'campaign' | 'adset' | 'ad';
export type BreakdownType = 'none' | 'age' | 'gender' | 'platform' | 'placement' | 'device' | 'region';

/** Raw counts. `null` means the export didn't include that column. */
export interface AdMetrics {
  spend: number | null;
  impressions: number | null;
  reach: number | null;
  results: number | null;
  linkClicks: number | null;
  clicksAll: number | null;
  views: number | null;
  /** Instagram profile visits that came from the ads. */
  igProfileVisits: number | null;
  /** Likes, comments, shares, saves and clicks on the ads (Meta: post engagements). */
  postEngagements: number | null;
  /** Meta's own CTR (all), kept only for rows that have no impressions to recompute from. */
  ctrAllReported: number | null;
  /** Extra conversion columns (e.g. "Website schedules"), for future true-booking tracking. */
  conversions?: Record<string, number>;
}

export interface AdRow extends AdMetrics {
  level: Level;
  campaign: string;
  adSet: string;
  ad: string;
  start: ISODate;
  end: ISODate;
  daily: boolean;
  breakdown: BreakdownType;
  /** e.g. '35-44', 'male', 'instagram · Instagram Reels'. Empty when no breakdown. */
  breakdownValue: string;
  /** Meta's top summary row (blank name). Used as the total; never added into sums. */
  isSummary: boolean;
  deliveryStatus?: string;
  resultType?: string;
  attribution?: string;
  /** Meta's relevance rankings (ad set / ad level). */
  rankings?: { quality?: string; engagement?: string; conversion?: string };
}

export interface MetaUpload {
  id: string;
  fileName: string;
  uploadedAt: string;
  level: Level;
  breakdown: BreakdownType;
  daily: boolean;
  start: ISODate;
  end: ISODate;
  rows: AdRow[];
  warnings: string[];
  rawKey?: string;
}

// ---------- Bookings ----------

export type ClassFormat = 'eMTC' | 'MTC' | 'IRC' | '1DPC';
export type ClassKind = 'Basic' | 'Intermediate';

export interface ClassSession {
  id: string;
  location: string;
  format: ClassFormat;
  startDate: ISODate;
  endDate: ISODate;
  time: 'AM' | 'PM' | '';
  capacityOverride?: number | null;
  /** Set when the class stopped appearing on the registration page. */
  droppedOffAt?: ISODate | null;
  note?: string;
}

export interface SeatSnapshot {
  id: string;
  classId: string;
  /** 'YYYY-MM-DDTHH:mm' local time of the screenshot. */
  takenAt: string;
  seatsLeft: number;
  imageKey?: string;
  note?: string;
  readBy?: 'manual' | 'claude';
}

// ---------- Organic ----------

export type Platform = 'instagram' | 'facebook';

export type OrganicMetric =
  | 'views'
  | 'reach'
  | 'viewers'
  | 'followers_total'
  | 'followers_net'
  | 'follows'
  | 'unfollows'
  | 'profile_visits'
  | 'link_taps'
  | 'website_clicks'
  | 'interactions'
  | 'messages'
  | 'video_views';

export interface OrganicEntry {
  id: string;
  platform: Platform;
  metric: OrganicMetric;
  start: ISODate;
  end: ISODate;
  value: number;
  /** Same-length period right before, when the source shows a comparison (e.g. "+521%"). */
  prevValue?: number | null;
  note?: string;
  /** Business Suite totals that may count people who saw ads. */
  includesAds?: boolean;
  source: 'manual' | 'upload' | 'seed';
  uploadId?: string;
}

export interface OrganicUpload {
  id: string;
  fileName: string;
  uploadedAt: string;
  entryCount: number;
  rawKey?: string;
}

// ---------- Other inputs ----------

export interface Annotation {
  id: string;
  date: ISODate;
  label: string;
  kind: 'launch' | 'change' | 'class' | 'note';
}

export type ExtraMetric = 'phone_calls' | 'dms' | 'gbp_calls' | 'gbp_website_clicks';

export interface ExtraEntry {
  id: string;
  metric: ExtraMetric;
  start: ISODate;
  end: ISODate;
  value: number;
  location?: string;
  note?: string;
}

/** Bookings confirmed by real conversion tracking (Pixel / GA4 / manual). */
export interface ConversionEntry {
  id: string;
  date: ISODate;
  count: number;
  revenue?: number | null;
  location?: string;
  source: 'pixel' | 'ga4' | 'manual';
}

export interface Creative {
  adName: string;
  adSet: string;
  headline: string;
  primaryText: string;
  /** Ad images in display order (the first is the cover). */
  imageKeys?: string[];
  /** Older single-image field, still read for saved data. */
  imageKey?: string;
}

/** A file shared with the client (ad layout, ideas guide, ...). */
export interface Resource {
  id: string;
  title: string;
  description: string;
  key: string;
  fileName: string;
  contentType: string;
  size: number;
  addedAt: string;
  /** Cover image for videos. */
  posterKey?: string;
}

// ---------- Follower campaign ----------

/** One follower ad's totals so far, typed in from Meta. */
export interface FollowerAd {
  id: string;
  /** The name PMT sees. */
  name: string;
  /** The ad's name in Ads Manager, used to match uploaded reports. */
  metaName?: string;
  spend: number;
  /** Follows Meta credits to the ad (Facebook + Instagram "Follows or likes"). Null when the report didn't have that column. */
  follows: number | null;
  /** Instagram follows only (Ads Manager). */
  igFollows?: number | null;
  /** Facebook likes only (Ads Manager lists likes, not Facebook follows). */
  fbLikes?: number | null;
  status?: string;
  launched?: ISODate | null;
  lastDelivery?: ISODate | null;
  linkClicks?: number | null;
  /** Likes, comments, shares, saves and clicks on the ad. */
  engagements?: number | null;
  /** Instagram profile + Facebook Page visits (Ads Manager "Results"). */
  profileVisits: number;
  /** Times the ad was seen (impressions). */
  views: number;
  /** People who saw the ad. */
  reach?: number | null;
  imageKeys?: string[];
}

/** Totals for one page over the campaign so far (Meta Business Suite → Insights). */
export interface FollowerPage {
  platform: Platform;
  /** Followers on the campaign's start date. */
  startFollowers: number;
  /** Followers on the "data through" date. */
  nowFollowers: number;
  follows: number;
  /** Null when the report doesn't say. */
  unfollows: number | null;
  /** Instagram profile visits / Facebook Page visits, from any source. */
  visits?: number | null;
  /** People who saw the page's posts and ads (Instagram "Reach", Facebook "Viewers"). */
  reach: number | null;
  views: number | null;
  interactions: number | null;
  /** People who messaged (messaging contacts / conversations started). */
  messagers: number | null;
  linkClicks?: number | null;
  /** Views from the ads and from the posts (organic), when the report splits them. */
  viewsFromAds?: number | null;
  viewsOrganic?: number | null;
  /** Video: views of 3 seconds or more, and minutes watched. */
  threeSecondViews?: number | null;
  watchMinutes?: number | null;
  /** Share of views / reach / interactions from people who don't follow the page (0–1). */
  fromNonFollowers?: Partial<Record<'views' | 'reach' | 'interactions', number>>;
  /** Meta's % change against the same number of days just before, by metric (0.25 = +25%). */
  change?: Partial<Record<PageMetric, number>>;
  /** Top follower cities, e.g. { city: 'San Jose, CA', share: 0.157 }. */
  topCities: { city: string; share: number }[];
}

export interface FollowerCount {
  date: ISODate;
  instagram: number;
  facebook: number;
}

/** New follows on one day, from any source. */
export type FollowerDay = FollowerCount;

export type PageMetric = 'follows' | 'views' | 'reach' | 'interactions' | 'linkClicks' | 'visits' | 'messagers' | 'threeSecondViews' | 'watchMinutes' | 'viewsOrganic';

/** The follower campaign's Ads Manager totals. */
export interface AdStats {
  spend: number | null;
  reach: number | null;
  impressions: number | null;
  frequency: number | null;
  /** Profile and Page visits (the campaign's result). */
  visits: number | null;
  igProfileVisits: number | null;
  fbPageVisits: number | null;
  linkClicks: number | null;
  clicksAll: number | null;
  engagements: number | null;
  /** Follows Meta credits to the ads, Facebook + Instagram ("Follows or likes"). */
  followsCredited: number | null;
  igFollows: number | null;
  fbLikes: number | null;
  /** Facebook follows Meta ties to the ads, when a report has them (Ads Manager itself only lists Facebook likes). */
  fbFollows?: number | null;
  /** Message conversations started from the ads. */
  conversations?: number | null;
  dailyBudget?: number | null;
}

/** One row of an Ads Manager breakdown (placement, platform, age, gender). */
export interface MonthReach {
  start: ISODate;
  end: ISODate;
  /** People the ads reached that month, and how often each saw them. */
  reach: number | null;
  frequency: number | null;
  /** People who saw each page's posts and ads that month. */
  pages: Partial<Record<Platform, number | null>>;
  /** Follows Meta credited to the ads that month ("Follows or likes"), when the report had it. */
  followsCredited: number | null;
}
export interface AdBreakdownRow {
  label: string;
  spend: number;
  impressions: number | null;
  visits: number | null;
  linkClicks: number | null;
  /** Instagram follows + Facebook likes Meta ties to this row. */
  newFollowers: number | null;
  /** Details the per-platform breakdown carries (Ads Manager's own columns). */
  reach?: number | null;
  frequency?: number | null;
  uniqueLinkClicks?: number | null;
  clicksAll?: number | null;
  igProfileVisits?: number | null;
  igFollows?: number | null;
  fbLikes?: number | null;
  conversations?: number | null;
}

/** A stretch of the campaign (e.g. before and after new images launched). */
export interface AdPhase {
  label: string;
  /** The stretch's first day, when the label names it ("Nov 18 - Dec 27" → 2026-11-18). */
  start?: ISODate | null;
  days: number | null;
  spend: number | null;
  visits: number | null;
  follows: number | null;
  rows: { ad: string; spend: number | null; visits: number | null; igProfileVisits: number | null; igFollows: number | null }[];
}

export interface TopPost {
  date: string;
  type: string;
  platform: string;
  title: string;
  views: number | null;
  viewers: number | null;
  interactions: number | null;
}

/** What went out on the pages. */
export interface ContentStats {
  feedPosts: number | null;
  reels: number | null;
  carousels: number | null;
  photos: number | null;
  stories: number | null;
  onFacebook: number | null;
  onInstagram: number | null;
  both: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  top: TopPost[];
}

/** Someone who asked about a class (names shortened). */
export interface Lead {
  name: string;
  temperature: string;
  source: string;
  platform: string;
  date: string;
  from: string;
  range: string;
  interest: string;
  asked: string;
  outcome: string;
  /** Which ad or post brought them. Only the admin sees this. */
  adSource?: string;
  /** Where the conversation stands. Only the admin sees this. */
  status?: string;
  /** Still waiting on PMT. Only the admin sees this. */
  followUp?: boolean;
  /** What PMT should do next. Only the admin sees this. */
  nextStep?: string;
}

export interface LeadStats {
  total: number;
  byTemperature: Record<string, number>;
  viaDm: number | null;
  viaComment: number | null;
  askedLicense: number | null;
  givenLink: number | null;
  rangeDemand: { range: string; count: number }[];
  topQuestions: string[];
  people: Lead[];
  goodSigns: string[];
  /** Everyone who messaged or commented, sorted by why ("Asked about a class", "Just said hi", …). */
  kinds?: { label: string; messages: number; comments: number }[];
  /** Where the people who asked came from (an ad, a post, a message), with the ad spend behind each when known. */
  bySource?: { source: string; leads: number; spend: number | null }[];
  /** People who asked after the report's cut-off date. */
  late?: number;
}

/** Inbox health. Only the admin sees this. */
export interface InboxNotes {
  platforms: { platform: Platform; responseRate: number | null; responseTime: string }[];
  notes: string[];
}

export interface FollowerCampaign {
  /** Shown to the client when true. Admins always see it. */
  enabled: boolean;
  name: string;
  start: ISODate;
  /** The last day the numbers cover. */
  asOf: ISODate;
  /** The day the "followers now" totals were read, when it isn't asOf. */
  countedOn?: ISODate;
  /** People the ads reached, from Meta's campaign total (ad reach can't be added up). */
  adReach?: number | null;
  /** The campaign's own spend total, when known (the ads' amounts can be a few cents off it). */
  adSpend?: number | null;
  /** New follows per day, including some days before the campaign for comparison. */
  daily?: FollowerDay[];
  /** Days with no ads at all, to compare the campaign's daily follows against. */
  baseline?: { start: ISODate; end: ISODate } | null;
  /** Other ad runs to mark on the follows-per-day chart (e.g. the October website ads). */
  adPeriods?: { label: string; start: ISODate; end: ISODate }[];
  /** Ads that ran in the same dates but weren't follower ads, so aren't counted here. */
  otherCampaigns?: { name: string; spend: number; detail: string }[];
  locations: string[];
  areaNote: string;
  ads: FollowerAd[];
  pages: FollowerPage[];
  /** Follower totals on different dates, for the growth line. */
  history: FollowerCount[];
  /** Short summaries of what people asked in messages and comments (no names). */
  questions: string[];
  adStats?: AdStats | null;
  placements?: AdBreakdownRow[];
  /** Facebook vs Instagram placements. */
  platformSplit?: AdBreakdownRow[];
  ageBands?: AdBreakdownRow[];
  genders?: AdBreakdownRow[];
  /** Profile and Page visits from the ads, per day. */
  dailyVisits?: { date: ISODate; visits: number }[];
  phases?: AdPhase[];
  /** New follows a day in earlier stretches, for comparison (e.g. before any ads), with what was spent and gained when known. */
  pace?: { label: string; perDay: number; spend?: number | null; follows?: number | null }[];
  /** The ads before this campaign, for comparison. */
  previous?: { label: string; spend: number; follows: number } | null;
  /** Followers before any ads ran. */
  beforeAds?: { date: ISODate | null; instagram: number; facebook: number } | null;
  content?: ContentStats | null;
  leads?: LeadStats | null;
  inbox?: InboxNotes | null;
  /** Share of followers who are men / in the US, by platform (0–1). */
  followerMix?: Partial<Record<Platform, { men: number | null; us: number | null }>>;
  /** Findings from the report itself ("V2 is tiring", …). Only the admin sees these. */
  notes?: { topic: string; finding: string; action: string }[];
  /** How many days Meta's % changes compare against (a 57-day report compares with the 57 days before). */
  changeDays?: number | null;
  /**
   * Each month's report on its own, oldest first. The numbers above are the campaign so far: the latest campaign-so-far
   * report when it reaches the newest month, else the months added up (without reach, which can't be added).
   */
  months?: FollowerCampaign[];
  /** The latest report that starts on the campaign's first day and runs past one month. */
  sofar?: FollowerCampaign | null;
  /** Where the campaign-so-far numbers came from. */
  basis?: 'sofar' | 'months' | 'month';
  /** Reach and frequency month by month, when the months were added up (people reached can't be added across months). */
  byMonth?: MonthReach[];
  /** Set when the saved follower numbers weren't Nov 1–30 when the months came in: they were left as they were. */
  savedRange?: { start: ISODate; end: ISODate } | null;
  /** Older saved data only: earlier months, before each month became its own record. */
  pastMonths?: FollowerCampaign[];
  /** Basic + Intermediate + ARC Level 1, for "a rider who keeps training" in the value table. */
  ladderPrice: number;
  whyHtml: string;
  nextHtml: string;
  updatedAt: string;
}

export interface ArchiveMeta {
  id: string;
  label: string;
  createdAt: string;
  range: { start: ISODate; end: ISODate };
}

// ---------- Settings ----------

export const SECTION_KEYS = [
  'kpis',
  'moneyBought',
  'overTime',
  'locations',
  'creatives',
  'funnel',
  'audience',
  'organic',
  'bookings',
  'roi',
  'insights',
  'tracking',
  'resources',
] as const;
export type SectionKey = (typeof SECTION_KEYS)[number];

export interface LocationSetting {
  name: string;
  /** Words that identify this location in ad set names (case-insensitive). */
  keywords: string[];
  /** Typical fill before ads, as a share of capacity (0–1). */
  normalFillAM: number | null;
  normalFillPM: number | null;
  normalFillIntermediate: number | null;
  registrationUrl?: string;
}

export interface BenchmarkBand {
  /** Below `good` is great (for costs) — above `good` is great for rates. */
  good: number;
  typical: number;
}

export interface Settings {
  clientName: string;
  clientShortName: string;
  campaignName: string;
  agencyName: string;
  agencyUrl?: string;
  campaignStart: ISODate;
  /** Date of the "before" registration screenshots. */
  bookingsBaselineDate: ISODate;
  prices: Record<ClassKind, number>;
  seatsPerClass: number;
  sharedRangeCap: number;
  intermediateSplitSeats: number;
  locations: LocationSetting[];
  adSetBudgets: Record<string, number | null>;
  benchmarks: {
    costPerVisit: BenchmarkBand;
    cpc: BenchmarkBand;
    cpm: BenchmarkBand;
    linkCtr: BenchmarkBand;
  };
  alerts: {
    frequency: number;
    costPerVisitRise: number;
    underspend: number;
  };
  /** Where the "share of sign-ups from the ads" slider starts (0–1). */
  adCreditShare: number;
  /** PMT's profit on each class fee (0–1). */
  profitMargin: number;
  sections: Record<SectionKey, boolean>;
  pmtLogoKey?: string | null;
  agencyLogoKey?: string | null;
}

export interface ShareSettings {
  token: string;
  passwordHash?: string | null;
}

export interface AppState {
  version: number;
  updatedAt: string;
  dataUpdatedAt: string;
  settings: Settings;
  uploads: MetaUpload[];
  classes: ClassSession[];
  snapshots: SeatSnapshot[];
  organic: OrganicEntry[];
  organicUploads: OrganicUpload[];
  annotations: Annotation[];
  extras: ExtraEntry[];
  conversions: ConversionEntry[];
  creatives: Creative[];
  resources: Resource[];
  /** The follower campaign. Left out of the client's copy until it's switched on. */
  followers?: FollowerCampaign;
  insightsHtml: string;
  insightsUpdatedAt: string;
  archive: ArchiveMeta[];
  /** Admin only: stripped from anything the client sees. */
  share?: ShareSettings;
  adminNotes?: string;
}

// ---------- Screenshot reading ----------

/** What Claude read from a registration-page screenshot. */
export interface VisionClass {
  title: string;
  dates: string;
  time: 'AM' | 'PM' | '';
  seatsLeft: number | null;
  seatsTotal: number | null;
  soldOut: boolean;
}

export interface VisionResult {
  location: string | null;
  classes: VisionClass[];
  notes: string;
}

/** A creative's images, oldest single-image data included. */
export function creativeImages(c: Creative): string[] {
  return c.imageKeys?.length ? c.imageKeys : c.imageKey ? [c.imageKey] : [];
}
