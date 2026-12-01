// Facebook vs Instagram, from the ads' per-platform breakdown: what was spent where, and what it bought.

import type { FollowerSummary } from './followers';
import type { AdBreakdownRow, FollowerCampaign } from './types';

export interface PlatformNumbers {
  label: string;
  spend: number;
  share: number | null;
  reach: number | null;
  impressions: number | null;
  cpm: number | null;
  /** People who tapped the ad's button (unique link clicks). */
  clickers: number | null;
  linkClicks: number | null;
  cpc: number | null;
  linkCtr: number | null;
  clicksAll: number | null;
  ctrAll: number | null;
  /** Profile and Page visits from the ad. */
  visits: number | null;
  costPerVisit: number | null;
  followers: number | null;
  /** True when Facebook's follows come from the campaign total rather than the per-platform rows. */
  followersEstimated: boolean;
  followRate: number | null;
  costPerFollower: number | null;
  conversations: number | null;
  costPerConversation: number | null;
  frequency: number | null;
}

const div = (a: number | null | undefined, b: number | null | undefined) => (a != null && b ? a / b : null);

function numbersFor(label: string, r: Partial<AdBreakdownRow> & { spend: number }, total: number, followers: number | null, estimated: boolean): PlatformNumbers {
  return {
    label,
    spend: r.spend,
    share: div(r.spend, total),
    reach: r.reach ?? null,
    impressions: r.impressions ?? null,
    cpm: r.impressions ? (r.spend / r.impressions) * 1000 : null,
    clickers: r.uniqueLinkClicks ?? null,
    linkClicks: r.linkClicks ?? null,
    cpc: div(r.spend, r.linkClicks),
    linkCtr: div(r.linkClicks, r.impressions),
    clicksAll: r.clicksAll ?? null,
    ctrAll: div(r.clicksAll, r.impressions),
    visits: r.visits ?? null,
    costPerVisit: div(r.spend, r.visits),
    followers,
    followersEstimated: estimated,
    followRate: div(followers, r.visits),
    costPerFollower: div(r.spend, followers),
    conversations: r.conversations ?? null,
    costPerConversation: div(r.spend, r.conversations),
    frequency: r.frequency ?? div(r.impressions, r.reach),
  };
}

/**
 * Facebook, Instagram and both together. Follows "straight from the ad": Instagram's are its own Instagram follows;
 * Facebook's are the campaign's Facebook follows (they can only happen on Facebook) plus the Instagram follows from
 * people who saw the ad on Facebook. Without the campaign's Facebook follows, the rows' Facebook likes stand in.
 */
export function platformNumbers(f: FollowerCampaign, s: FollowerSummary): { facebook: PlatformNumbers; instagram: PlatformNumbers; both: PlatformNumbers } | null {
  const rows = f.platformSplit ?? [];
  const fb = rows.find((r) => /facebook/i.test(r.label));
  const ig = rows.find((r) => /instagram/i.test(r.label));
  if (!fb || !ig) return null;
  const total = fb.spend + ig.spend;
  const fbFollows = s.fbFollows !== null ? s.fbFollows + (fb.igFollows ?? 0) : fb.newFollowers;
  const igFollows = ig.igFollows ?? ig.newFollowers;
  const sum = (k: keyof AdBreakdownRow) => (rows.every((r) => typeof r[k] === 'number') ? rows.reduce((n, r) => n + (r[k] as number), 0) : null);
  const both = numbersFor(
    'Both',
    {
      spend: s.spend,
      reach: s.adReach,
      impressions: s.adViews,
      uniqueLinkClicks: sum('uniqueLinkClicks'),
      linkClicks: s.linkClicks ?? sum('linkClicks'),
      clicksAll: s.clicksAll ?? sum('clicksAll'),
      visits: s.profileVisits,
      conversations: sum('conversations'),
      frequency: s.frequency,
    },
    s.spend,
    fbFollows !== null && igFollows !== null ? fbFollows + igFollows : null,
    false,
  );
  return {
    facebook: numbersFor('Facebook', fb, total, fbFollows, s.fbFollows !== null),
    instagram: numbersFor('Instagram', ig, total, igFollows, false),
    both: { ...both, share: 1 },
  };
}
