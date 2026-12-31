import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { applyFollowerReport, friendlyAdName, parseFollowerReport } from '../followerReport';
import { addReport, monthsOf, monthView } from '../followerMonths';
import { followersByWeek, followersNotByDay, seedFollowers, seedNovember, summarizeFollowers, upgradeFollowers } from '../followers';
import { DEFAULT_SETTINGS } from '../seed';
import { tableFromCsv } from '../tabular';
import type { FollowerCampaign } from '../types';
import * as REPORTS from '../seed/followerReportDec27';

const csv = readFileSync(new URL('./fixtures/follower-report-nov11.csv', import.meta.url), 'utf8');

describe('follower report CSV', () => {
  const parsed = parseFollowerReport(tableFromCsv(csv));

  it('reads the Nov 1–11 report like the PDF', () => {
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const r = parsed.report;
    expect(parsed.warnings).toEqual([]);
    expect(r).toMatchObject({ periodStart: '2026-11-01', periodEnd: '2026-11-11' });
    expect(r.totals).toEqual({ spend: 187.79, reach: 18072, impressions: 31276, igFollows: 80, results: 1282 });
    expect(r.ads.map((a) => [a.metaName, a.spend, a.igFollows])).toContainEqual(['ad3 - Learn2Ride the right way', 140.78, 60]);
    expect(r.pages.instagram).toMatchObject({ newFollows: 125, visits: 523, reach: 10310, conversations: 10 });
    expect(r.pages.facebook).toMatchObject({ newFollows: 95, visits: 1630, reach: 21387, conversations: 1 });
    expect(r.followers).toEqual({ instagram: { total: 583, date: '2026-11-12' }, facebook: { total: 697, date: '2026-11-12' } });
    expect(r.daily).toHaveLength(28);
  });

  it('refuses a file in another format', () => {
    const r = parseFollowerReport(tableFromCsv('Campaign name,Amount spent\nX,10'));
    expect(r.ok).toBe(false);
  });

  it('warns when the ads do not add up to the campaign total', () => {
    const short = csv
      .split('\n')
      .filter((l) => !l.includes('ad4 - parents under21'))
      .join('\n');
    const r = parseFollowerReport(tableFromCsv(short));
    expect(r.ok && r.warnings.join(' ')).toMatch(/adds up to \$174\.87/);
  });

  it('turns Ads Manager names into short ones', () => {
    expect(friendlyAdName('ad3 - Learn2Ride the right way')).toBe('Learn2Ride the right way');
    expect(friendlyAdName('ad 2 - dreading DMV test')).toBe('Dreading DMV test');
  });
});

describe('follower campaign', () => {
  const f = seedNovember();
  const s = summarizeFollowers(f, DEFAULT_SETTINGS);

  it('starts from the November final pack, keeping the friendly ad names', () => {
    expect(f.asOf).toBe('2026-11-30');
    expect(f.ads.map((a) => a.name)).toEqual([
      'Learn to ride the right way',
      'Parents of riders under 21',
      'Dreading the DMV test?',
      'Been off the bike for years?',
      'Learn to ride the right way (V2, new photo)',
      'Learn to ride the right way (V3, white helmet)',
    ]);
    expect(f.ads.map((a) => a.status)).toEqual(['Active', 'Active', 'Paused', 'Paused', 'Active', 'Paused']);
    expect(s.spend).toBeCloseTo(525.51); // Ads Manager's on-screen total
    expect(s.adFollows).toBe(419); // follows Meta ties to a tap on an ad
    expect([s.igFollows, s.fbFollows]).toEqual([190, 229]);
    expect(s.linkClicks).toBe(2152);
    expect(s.igProfileVisits).toBe(972);
    expect(s.fbPageVisits).toBe(2139);
    expect(s.profileVisits).toBe(3111);
    expect(s.adReach).toBe(43473);
    expect(s.newFollows).toBe(507);
    expect(s.unfollows).toBe(18);
    expect(s.netFollows).toBe(489);
    expect(s.messagers).toBe(17);
    expect(s.startTotal).toBe(1067);
    expect(s.nowTotal).toBe(1556);
    expect(s.sinceBeforeAds?.total).toBe(970);
    // Instagram's own views; the file's 41,052 also counted reels crossposted to Facebook.
    expect(f.pages.find((p) => p.platform === 'instagram')).toMatchObject({ views: 29760, fromNonFollowers: { views: 0.76 } });
    expect(f.pages.find((p) => p.platform === 'facebook')).toMatchObject({ views: 89680, watchMinutes: 1091, threeSecondViews: 4079 });
    expect(f.leads?.total).toBe(18);
    expect(f.content?.reels).toBe(36);
    expect(f.otherCampaigns?.[0]).toMatchObject({ name: 'New Traffic Campaign', spend: 27.83 });
  });

  it('works out cost per follower both ways, and against October', () => {
    expect(s.costPerFollower).toBeCloseTo(1.04, 2);
    expect(s.costPerAdFollower).toBeCloseTo(1.25, 2);
    expect(s.previous?.costPerFollower).toBeCloseTo(6.0, 1);
    expect(Math.round(s.previous!.timesBetter!)).toBe(6);
    expect(s.linkCtr).toBeCloseTo(2152 / 88618, 4);
  });

  it('compares follows a day with the stretch that had no ads at all', () => {
    expect(s.pace?.before).toEqual({ start: '2026-08-20', end: '2026-10-06', days: 48 });
    expect(s.pace?.perDay.instagram.before).toBeCloseTo(51 / 48);
    expect(s.pace?.perDay.facebook.before).toBeCloseTo(10 / 48);
    // Instagram didn't report Nov 30, so the daily numbers stop at Nov 29.
    expect(s.pace?.during).toBe(29);
    expect(s.pace?.perDay.instagram.during).toBeCloseTo(255 / 29);
    expect(s.pace?.perDay.facebook.during).toBeCloseTo(245 / 29);
  });

  it('shows what it takes to pay for the ads at a 14% margin', () => {
    expect(s.profitPerStudent).toBeCloseTo(59.5);
    // $525.51 ÷ $59.50 = 8.83, so 9 students: about 1 in 56 of 507 followers.
    expect(s.breakEvenStudents).toBe(9);
    expect(Math.round(1 / s.breakEvenShare!)).toBe(56);
  });

  it('fills in November when it was saved from files the old upload box misread', () => {
    // The old box read every ad's visits and follows as 0 and had no Ads Manager totals.
    const misread: FollowerCampaign = {
      ...f,
      updatedAt: '2026-12-01T18:00:00.000Z',
      adStats: undefined,
      ads: f.ads.map((a) => ({
        ...a,
        profileVisits: 0,
        follows: 0,
        name: a.id.startsWith('fad-new') ? friendlyAdName(a.metaName!) : a.name,
        imageKeys: a.id === 'fad-3' ? ['img-1'] : undefined,
      })),
      whyHtml: '<p>My own words</p>',
      enabled: true,
    };
    const up = upgradeFollowers(misread, { through: 'november' });
    const u = summarizeFollowers(up, DEFAULT_SETTINGS);
    expect([u.profileVisits, u.linkClicks, u.adFollows, u.spend]).toEqual([3111, 2152, 419, 525.51]);
    expect(up.ads.find((a) => a.id === 'fad-3')).toMatchObject({ profileVisits: 1968, follows: 242, imageKeys: ['img-1'] });
    expect(up.ads.map((a) => a.name)).toContain('Learn to ride the right way (V2, new photo)');
    expect(up).toMatchObject({ whyHtml: '<p>My own words</p>', enabled: true, updatedAt: '2026-12-01T18:00:00.000Z' });
    // Once filled in, it's left alone.
    expect(upgradeFollowers(up, { through: 'november' })).toEqual(up);
  });

  it('adds the app-screen numbers to a November saved before them, and stops counting crossposted views twice', () => {
    const before: FollowerCampaign = {
      ...f,
      pages: f.pages.map(({ fromNonFollowers: _n, watchMinutes: _w, threeSecondViews: _t, ...p }) => (p.platform === 'instagram' ? { ...p, views: 41052 } : p)),
    };
    const up = upgradeFollowers(before, { through: 'november' });
    expect(up.pages.find((p) => p.platform === 'instagram')?.views).toBe(29760);
    expect(up.pages.find((p) => p.platform === 'facebook')).toMatchObject({ watchMinutes: 1091, fromNonFollowers: { views: 0.934 } });
    expect(upgradeFollowers(up, { through: 'november' })).toEqual(up);
  });

  it('leaves a campaign someone already saved alone, apart from filling in Ads Manager names', () => {
    const edited = { ...f, asOf: '2026-11-15', updatedAt: '2026-11-15T08:00:00.000Z', ads: f.ads.map((a) => ({ ...a, metaName: undefined })) };
    const up = upgradeFollowers(edited, { through: 'november' });
    expect(up.asOf).toBe('2026-11-15');
    expect(up.ads.find((a) => a.id === 'fad-3')?.metaName).toBe('ad3 - Learn2Ride the right way');
  });

  it('adds an ad it has not seen before', () => {
    const parsed = parseFollowerReport(tableFromCsv(csv));
    if (!parsed.ok) throw new Error('parse');
    const rep = { ...parsed.report, ads: [...parsed.report.ads, { metaName: 'ad5 - gift cards', spend: 5, reach: 100, impressions: 120, igFollows: 1, results: 3 }] };
    const next = applyFollowerReport(f, rep, () => 'new-id');
    expect(next.ads.find((a) => a.id === 'new-id')).toMatchObject({ name: 'Gift cards', metaName: 'ad5 - gift cards', spend: 5 });
  });
});

describe('months kept on their own', () => {
  const f = seedFollowers();
  const s = summarizeFollowers(f, DEFAULT_SETTINGS);
  const dec = monthView(f, 1);

  it('counts new followers week by week, adding up to each month and never spanning two months', () => {
    // November's day-by-day numbers stop at Nov 29; the 7 Facebook followers of Nov 30 are kept as their own row.
    for (const [i, ig, fb, gap] of [
      [0, 255, 252, 7],
      [1, 209, 183, 0],
    ] as const) {
      const m = monthView(f, i);
      const weeks = followersByWeek(m);
      const rest = followersNotByDay(m, weeks);
      expect(weeks.every((w) => w.start.slice(0, 7) === w.end.slice(0, 7))).toBe(true);
      expect([weeks.reduce((n, w) => n + w.instagram, 0) + rest.instagram, weeks.reduce((n, w) => n + w.facebook, 0) + rest.facebook]).toEqual([ig, fb]);
      expect(rest.facebook).toBe(gap);
      expect(weeks.reduce((n, w) => n + (w.visits ?? 0), 0) + (rest.visits ?? 0)).toBe(m.adStats?.visits);
    }
    const dec = followersByWeek(monthView(f, 1));
    expect(dec.map((w) => `${w.start.slice(8)}-${w.end.slice(8)}`)).toEqual(['01-07', '08-14', '15-21', '22-27']);
    expect(dec.reduce((n, w) => n + (w.visits ?? 0), 0)).toBe(2823);
    expect(followersByWeek(f)).toHaveLength(9); // Nov 1-7 … Nov 29-30, Dec 1-7 … Dec 22-27
  });

  it('dates each ad from the months it ran: still running in December, or stopped in November', () => {
    const ran = Object.fromEntries(f.ads.map((a) => [a.id, [a.launched, a.lastDelivery ?? null]]));
    expect(ran['fad-new-1']).toEqual(['2026-11-18', null]); // V2: running through December
    expect(ran['fad-1']).toEqual(['2026-11-01', '2026-11-12']); // off all December
  });
  const ds = summarizeFollowers(dec, DEFAULT_SETTINGS);

  it('keeps November and December as their own months and adds them up', () => {
    expect(monthsOf(f).map((m) => [m.start, m.asOf])).toEqual([
      ['2026-11-01', '2026-11-30'],
      ['2026-12-01', '2026-12-27'],
    ]);
    expect(f.basis).toBe('months');
    expect([f.start, f.asOf]).toEqual(['2026-11-01', '2026-12-27']);
    expect(summarizeFollowers(monthView(f, 0), DEFAULT_SETTINGS).newFollows).toBe(507);
    expect(s.spend).toBeCloseTo(1024.04, 2);
    expect(s.profileVisits).toBe(5934);
    expect(s.newFollows).toBe(507 + 392);
    expect([s.startTotal, s.nowTotal]).toEqual([1067, 1940]);
    // People reached is never added across months: shown month by month instead.
    expect(s.adReach).toBeNull();
    expect(s.frequency).toBeNull();
    expect(f.byMonth?.map((m) => m.reach)).toEqual([43473, 49635]);
    // December's report has no "Follows or likes", so the campaign total isn't known; November's 419 stays its own.
    expect(s.adFollows).toBeNull();
    expect(f.byMonth?.map((m) => m.followsCredited)).toEqual([419, null]);
  });

  it('shows December on its own, compared with November', () => {
    expect(ds.spend).toBeCloseTo(498.53);
    expect([ds.newFollows, ds.unfollows, ds.netFollows]).toEqual([392, 14, 378]);
    expect([ds.startTotal, ds.nowTotal]).toEqual([1562, 1940]);
    expect(ds.costPerFollower).toBeCloseTo(1.27, 2);
    expect(ds.adFollows).toBeNull();
    expect(ds.fbFollows).toBeNull();
    expect(dec.pages.find((p) => p.platform === 'instagram')?.views).toBe(32210);
    expect(dec.previous).toEqual({ label: 'November follower ads', spend: 525.51, follows: 507 });
    expect(dec.pace?.map((p) => [p.label, p.spend ?? null, p.follows ?? null])).toEqual([
      ['Before any ads', null, null],
      ['October ads', 503.72, 84],
      ['November follower ads', 525.51, 507],
    ]);
    expect(dec.adPeriods?.map((p) => p.label)).toEqual(['October ad run', 'November follower ads']);
    expect(dec.pastMonths?.map((m) => m.start)).toEqual(['2026-11-01']);
    expect(dec.history.find((h) => h.date === '2026-12-01')).toEqual({ date: '2026-12-01', instagram: 707, facebook: 855 });
  });

  it('compares the campaign so far with what came before the follower ads', () => {
    expect(f.previous).toEqual({ label: 'October ads', spend: 503.72, follows: 84 });
    expect(f.pace?.map((p) => p.label)).toEqual(['Before any ads', 'October ads']);
    expect(f.adPeriods?.map((p) => p.label)).toEqual(['October ad run']);
  });

  it('keeps the ads’ pictures, the text and the show/hide switch when a saved November gets its December', () => {
    const nov = seedNovember();
    const saved: FollowerCampaign = {
      ...nov,
      enabled: true,
      whyHtml: '<p>My own words</p>',
      updatedAt: '2026-12-02T10:00:00.000Z',
      ads: nov.ads.map((a) => (a.id === 'fad-3' ? { ...a, imageKeys: ['img-1'] } : a)),
    };
    const up = upgradeFollowers(saved);
    expect(up).toMatchObject({ start: '2026-11-01', asOf: '2026-12-27', enabled: true, whyHtml: '<p>My own words</p>' });
    expect(up.ads.find((a) => a.id === 'fad-3')).toMatchObject({ imageKeys: ['img-1'] });
    expect(up.ads.find((a) => a.id === 'fad-3')?.spend).toBeCloseTo(306.35 + 119.38, 2);
    expect(monthView(up, 0).ads.find((a) => a.id === 'fad-3')).toMatchObject({ imageKeys: ['img-1'], spend: 306.35 });
    expect(monthView(up, 1).ads.find((a) => a.id === 'fad-3')).toMatchObject({ imageKeys: ['img-1'], spend: 119.38 });
    // Loading it again changes nothing.
    expect(upgradeFollowers(up)).toEqual(up);
  });

  it('leaves the saved numbers alone when they are not November 1–30', () => {
    const nov = seedNovember();
    const odd = { ...nov, asOf: '2026-11-18', updatedAt: '2026-11-19T10:00:00.000Z' };
    const up = upgradeFollowers(odd);
    expect(up.months).toBeUndefined();
    expect(up.savedRange).toEqual({ start: '2026-11-01', end: '2026-11-18' });
    expect([up.start, up.asOf]).toEqual(['2026-11-01', '2026-11-18']);
    expect(up.enabled).toBe(nov.enabled); // not switched on for PMT either
  });

  it('switches the tab on for PMT once, when a hidden saved November is read as months', () => {
    const hidden = { ...seedNovember(), enabled: false };
    const up = upgradeFollowers(hidden);
    expect(up.enabled).toBe(true);
    // Hidden again by the admin and saved: it stays hidden.
    expect(upgradeFollowers({ ...up, enabled: false }).enabled).toBe(false);
  });

  it('replaces the month when the same month comes in again', () => {
    const { DEC_27_REPORT } = REPORTS;
    const again = addReport(f, DEC_27_REPORT, () => 'x');
    expect(monthsOf(again)).toHaveLength(2);
    expect(summarizeFollowers(again, DEFAULT_SETTINGS)).toEqual(s);
  });
});
