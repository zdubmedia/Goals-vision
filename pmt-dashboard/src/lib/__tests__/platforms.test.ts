import { describe, expect, it } from 'vitest';
import { bandOf, versusTypical } from '../benchmarks';
import { seedFollowers, seedNovember, summarizeFollowers } from '../followers';
import { monthView } from '../followerMonths';
import { platformNumbers } from '../platforms';
import { DEFAULT_SETTINGS } from '../seed';

describe('Facebook vs Instagram', () => {
  const f = seedNovember();
  const s = summarizeFollowers(f, DEFAULT_SETTINGS);
  const p = platformNumbers(f, s)!;

  it('follows each platform from what was spent to who followed', () => {
    expect(p.facebook).toMatchObject({ spend: 326.69, reach: 33986, clickers: 1100, linkClicks: 1328, visits: 2292, conversations: 3 });
    expect(p.instagram).toMatchObject({ spend: 198.78, reach: 11979, clickers: 697, linkClicks: 824, visits: 819, followers: 176, conversations: 5 });
    // Facebook: the campaign's 229 Facebook follows plus 14 Instagram follows from people who saw the ad on Facebook.
    expect(p.facebook.followers).toBe(243);
    expect(p.facebook.followersEstimated).toBe(true);
    expect(p.facebook.costPerFollower).toBeCloseTo(1.344, 3);
    expect(p.instagram.costPerFollower).toBeCloseTo(1.129, 3);
    expect(p.facebook.followRate).toBeCloseTo(0.106, 3);
    expect(p.instagram.followRate).toBeCloseTo(0.215, 3);
    expect(p.facebook.share).toBeCloseTo(0.622, 3);
    expect(p.both).toMatchObject({ followers: 419, visits: 3111, reach: 43473, clickers: 1797, conversations: 8 });
  });
});

describe('Facebook vs Instagram in December', () => {
  it('uses Facebook likes when the report has no Facebook follows', () => {
    const f = monthView(seedFollowers(), 1);
    const p = platformNumbers(f, summarizeFollowers(f, DEFAULT_SETTINGS))!;
    expect(p.facebook).toMatchObject({ spend: 291.74, followers: 108, followersEstimated: false });
    expect(p.instagram).toMatchObject({ spend: 206.79, followers: 178 });
    expect(p.both.followers).toBe(286);
  });
});

describe('benchmarks', () => {
  it('sorts numbers into good, OK and needs fixing', () => {
    expect(bandOf('linkCtr', 0.0243)).toBe('good');
    expect(bandOf('linkCtr', 0.012)).toBe('ok');
    expect(bandOf('linkCtr', 0.005)).toBe('warn');
    expect(bandOf('costPerFollower', 1.04)).toBe('good');
    expect(bandOf('costPerFollower', 3)).toBe('ok');
    expect(bandOf('costPerConversation', 65.69)).toBe('warn');
    expect(bandOf('frequency', 2.04)).toBe('ok');
    expect(bandOf('cpm', null)).toBeNull();
  });

  it('says how far ahead of typical a number is', () => {
    expect(versusTypical('linkCtr', 0.0243)).toBe('2.1× typical');
    expect(versusTypical('cpc', 0.24)).toBe('60% below typical');
    expect(versusTypical('cpm', 8)).toBeNull();
  });
});
