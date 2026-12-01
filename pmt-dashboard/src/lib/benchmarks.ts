// Rough benchmarks for Meta follower ads (small local business), from the research saved in
// docs/meta-follower-benchmarks.md. The good / OK / warning bands are judgment calls built on those
// sources, not published thresholds: judge on 14–30 days and a few hundred visits, not one week.

export type BenchKey = 'cpm' | 'linkCtr' | 'ctrAll' | 'cpc' | 'costPerVisit' | 'followRate' | 'costPerFollower' | 'costPerConversation' | 'frequency';
export type Band = 'good' | 'ok' | 'warn';

export interface Benchmark {
  key: BenchKey;
  /** Plain words. */
  label: string;
  format: 'money' | 'pct' | 'times';
  higherIsBetter: boolean;
  /** At or better than this is good. */
  good: number;
  /** Worse than this needs fixing. */
  warn: number;
  bands: { good: string; ok: string; warn: string };
  /** What's typical, in short. */
  typical: string;
  /** A single typical figure to compare against, when the sources give one. */
  typicalValue?: number;
  source: string;
}

export const BENCHMARKS: Record<BenchKey, Benchmark> = {
  cpm: {
    key: 'cpm',
    label: 'Cost to show the ads 1,000 times',
    format: 'money',
    higherIsBetter: false,
    good: 10,
    warn: 25,
    bands: { good: 'under $10', ok: '$10–$25', warn: 'over $25 (outside Nov–Dec)' },
    typical: '$8.32 Meta average; $19–$23 in the US',
    typicalValue: 8.32,
    source: 'Gupta Media 2025 (billions of ad views)',
  },
  linkCtr: {
    key: 'linkCtr',
    label: 'Link click-through rate',
    format: 'pct',
    higherIsBetter: true,
    good: 0.019,
    warn: 0.008,
    bands: { good: 'over 1.9%', ok: '0.8%–1.9%', warn: 'under 0.8%' },
    typical: '1.18% median; top quarter 1.95%+',
    typicalValue: 0.0118,
    source: 'Databox (2,800+ companies, Oct–Nov 2026)',
  },
  ctrAll: {
    key: 'ctrAll',
    label: 'All-click rate',
    format: 'pct',
    higherIsBetter: true,
    good: 0.03,
    warn: 0.011,
    bands: { good: 'over 3%', ok: '1.1%–3%', warn: 'under 1.1%' },
    typical: '1.90% median',
    typicalValue: 0.019,
    source: 'Databox (2,800+ companies, Oct–Nov 2026)',
  },
  cpc: {
    key: 'cpc',
    label: 'Cost per link click',
    format: 'money',
    higherIsBetter: false,
    good: 0.6,
    warn: 1.2,
    bands: { good: 'under $0.60', ok: '$0.60–$1.20', warn: 'over $1.20' },
    typical: '$0.60 median for traffic ads',
    typicalValue: 0.6,
    source: 'WordStream/LocaliQ 2026 (1,377 US traffic campaigns)',
  },
  costPerVisit: {
    key: 'costPerVisit',
    label: 'Cost per profile or Page visit',
    format: 'money',
    higherIsBetter: false,
    good: 0.2,
    warn: 0.45,
    bands: { good: 'under $0.20', ok: '$0.20–$0.45', warn: 'over $0.45' },
    typical: '$0.10–$0.17 in case studies',
    source: 'Paid case studies (VirtueCore, a med spa, Reddit advertisers)',
  },
  followRate: {
    key: 'followRate',
    label: 'Visitors who follow',
    format: 'pct',
    higherIsBetter: true,
    good: 0.2,
    warn: 0.05,
    bands: { good: 'over 20%', ok: '5%–20%', warn: 'under 5% (fix the profile); under 2%, stop spending' },
    typical: '15–19%',
    typicalValue: 0.17,
    source: 'Flick (26k–45k accounts) and paid case studies',
  },
  costPerFollower: {
    key: 'costPerFollower',
    label: 'Cost per new follower',
    format: 'money',
    higherIsBetter: false,
    good: 1.5,
    warn: 5,
    bands: { good: 'under $1.50', ok: '$1.50–$5', warn: 'over $5' },
    typical: '$0.80–$1.50 in paid case studies',
    source: 'Paid case studies (VirtueCore, a med spa, Reddit advertisers)',
  },
  costPerConversation: {
    key: 'costPerConversation',
    label: 'Cost per message conversation',
    format: 'money',
    higherIsBetter: false,
    good: 3,
    warn: 10,
    bands: { good: 'under $3', ok: '$3–$10', warn: 'over $10' },
    typical: '$1–$5 for ads built for messages',
    source: 'Vendor guides for message ads (2026)',
  },
  frequency: {
    key: 'frequency',
    label: 'Times each person saw the ads',
    format: 'times',
    higherIsBetter: false,
    good: 2,
    warn: 3,
    bands: { good: 'under 2', ok: '2–3', warn: 'over 3 with clicks falling' },
    typical: '3.01 median',
    typicalValue: 3.01,
    source: 'Databox (2,800+ companies, Oct–Nov 2026)',
  },
};

/** Good, OK or needs fixing, for one number. */
export function bandOf(key: BenchKey, value: number | null | undefined): Band | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  const b = BENCHMARKS[key];
  if (b.higherIsBetter) return value >= b.good ? 'good' : value < b.warn ? 'warn' : 'ok';
  return value <= b.good ? 'good' : value > b.warn ? 'warn' : 'ok';
}

/** "2.1× the typical rate" / "60% less than typical", when a number beats a single typical figure. */
export function versusTypical(key: BenchKey, value: number): string | null {
  const b = BENCHMARKS[key];
  if (b.typicalValue === undefined || value <= 0) return null;
  if (b.higherIsBetter) {
    const times = value / b.typicalValue;
    return times >= 1.15 ? `${times.toFixed(1)}× typical` : null;
  }
  const less = 1 - value / b.typicalValue;
  return less >= 0.15 ? `${Math.round(less * 100)}% below typical` : null;
}
