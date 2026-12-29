import { readdirSync, readFileSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { readFollowerFiles, sheetTables, toISO } from '../followerPack';

const dir = new URL('./fixtures/pack-nov18/', import.meta.url);
const files = readdirSync(dir).map((name) => ({ name, bytes: new Uint8Array(readFileSync(new URL(name, dir))) }));
const json = files.filter((f) => f.name.endsWith('.json'));
const csvs = files.filter((f) => f.name.endsWith('.csv'));

describe('reading the follower data pack', () => {
  const expectNov18 = async (input: { name: string; bytes: Uint8Array }[]) => {
    const r = await readFollowerFiles(input);
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    const rep = r.report!;
    expect(rep).toMatchObject({ periodStart: '2026-11-01', periodEnd: '2026-11-18', campaign: "NTC - PMT follower ads Nov'26" });
    expect(rep.totals).toEqual({ spend: 293.09, reach: 28785, impressions: 51757, igFollows: 113, results: 1903 });
    expect(rep.ads.map((a) => a.metaName)).toEqual([
      'ad3 - Learn2Ride the right way',
      'ad 2 - dreading DMV test',
      'ad4 - parents under21',
      'ad1 - Been off the Bike 4 years?',
    ]);
    expect(rep.pages.instagram).toMatchObject({
      newFollows: 176,
      unfollows: 10,
      views: 24116,
      reach: 10700,
      interactions: 325,
      visits: 731,
      conversations: 8,
      linkClicks: 594,
    });
    expect(rep.pages.facebook).toMatchObject({ newFollows: 148, unfollows: 1, reach: 28600, visits: 2587, conversations: 3 });
    expect(rep.followers).toEqual({ instagram: { total: 632, date: '2026-11-18' }, facebook: { total: 744, date: '2026-11-18' } });
    expect(rep.startFollowers).toEqual({ instagram: 466, facebook: 597 });
    expect(rep.baseline).toEqual({ start: '2026-08-20', end: '2026-10-06' });
    expect(rep.adPeriods).toEqual([{ label: 'October ad run', start: '2026-10-07', end: '2026-10-23' }]);
    expect(rep.otherCampaigns?.map((c) => c.name)).toEqual(['New Traffic Campaign']);
    expect(rep.topCities?.facebook?.[0]).toEqual({ city: 'San Jose, CA', share: 0.146 });
    // Partial Nov 18 left out.
    expect(rep.daily).toHaveLength(90);
    expect(rep.daily[rep.daily.length - 1]).toEqual({ date: '2026-11-17', instagram: 8, facebook: 8 });
    return r;
  };

  it('reads the JSON file on its own', async () => {
    await expectNov18(json);
  });

  it('reads the CSV tables on their own', async () => {
    await expectNov18(csvs);
  });

  it('reads a zip with folders, pictures and a PDF, skipping what has no numbers', async () => {
    const zip = zipSync({
      'pack/csv/': new Uint8Array(),
      ...Object.fromEntries(files.map((f) => [`pack/csv/${f.name}`, f.bytes])),
      'pack/report.pdf': strToU8('%PDF-1.4 not really'),
      'pack/screenshots/ads.jpg': new Uint8Array([0xff, 0xd8, 0xff]),
      '__MACOSX/pack/._report.pdf': strToU8('junk'),
    });
    const r = await expectNov18([{ name: 'PMT_Nov2026_Dashboard_Data_Pack.zip', bytes: zip }]);
    expect(r.skipped).toEqual(expect.arrayContaining(['report.pdf', 'ads.jpg']));
  });

  it('says plainly when only pictures and PDFs were given', async () => {
    const r = await readFollowerFiles([{ name: 'report.pdf', bytes: strToU8('%PDF') }]);
    expect(r.report).toBeNull();
    expect(r.errors.join(' ')).toMatch(/PDFs, pictures and written summaries can’t be read/);
  });

  it('still reads the one-file CSV from the guide', async () => {
    const long = readFileSync(new URL('./fixtures/follower-report-nov11.csv', import.meta.url));
    const r = await readFollowerFiles([{ name: 'report.csv', bytes: new Uint8Array(long) }]);
    expect(r.report?.totals?.spend).toBe(187.79);
  });

  it('reads an Excel workbook through its sheets, sections and date numbers', async () => {
    const daily = [
      ['Date', 'Period', 'Ads running', 'FB follows', 'IG follows'],
      [46327, 'November follower ads', 'Yes', 2, 10],
      [46328, 'November follower ads', 'Yes', 14, 25],
    ];
    const ads = [
      ['CAMPAIGNS'],
      ['Period', 'Campaign', 'Result Type', 'Results', 'Reach', 'Impressions', 'Spend', 'IG follows'],
      ['Nov 1-2', 'Follower ads', 'Profile and Page visits', 120, 3000, 5000, 40, 35],
      ['', '', '', '', '', '', 40, 35],
      [],
      ['ADS'],
      ['Period', 'Ad', 'Ad set', 'Result Type', 'Results', 'Reach', 'Impressions', 'Spend', 'IG follows'],
      ['Nov 1-2', 'ad3 - Learn2Ride the right way', 'Follower ADS', 'Profile and Page visits', 120, 3000, 5000, 40, 35],
    ];
    const r = await readFollowerFiles([{ name: 'report.xlsx', bytes: new Uint8Array([1]) }], async () => [
      { sheet: 'Daily', data: daily },
      { sheet: 'Ads', data: ads },
    ]);
    expect(r.report?.totals).toMatchObject({ spend: 40, igFollows: 35 });
    expect(r.report?.ads).toHaveLength(1);
    expect(r.report?.otherCampaigns).toBeUndefined(); // the unnamed total row isn't a campaign
    expect(r.report?.daily).toEqual([
      { date: '2026-11-01', instagram: 10, facebook: 2 },
      { date: '2026-11-02', instagram: 25, facebook: 14 },
    ]);
    // Without page totals, new follows are added up from the days, with a warning.
    expect(r.report?.pages.instagram?.newFollows).toBe(35);
    expect(r.warnings.join(' ')).toMatch(/added up from the daily numbers/);
  });

  it('splits sheets into tables and turns Excel day numbers into dates', () => {
    expect(sheetTables([['Title'], ['a', 'b'], [1, 2], [], ['c', 'd'], [3, 4]]).map((t) => t.headers)).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
    expect(toISO(46327)).toBe('2026-11-01');
    expect(toISO(46254)).toBe('2026-08-20');
    expect(toISO('2026-11-01 14:10')).toBe('2026-11-01');
  });
});

describe('reading the November final pack (social report JSON + Ads Manager CSVs)', () => {
  const dir30 = new URL('./fixtures/pack-nov30/', import.meta.url);
  const files30 = readdirSync(dir30).map((name) => ({ name, bytes: new Uint8Array(readFileSync(new URL(name, dir30))) }));

  it('reads the whole month, ads, placements, content and conversations', async () => {
    const r = await readFollowerFiles(files30);
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    const rep = r.report!;
    expect(rep).toMatchObject({ periodStart: '2026-11-01', periodEnd: '2026-11-30' });
    // The per-ad Ads Manager report is the freshest pull, so its spend and views win.
    expect(rep.totals).toMatchObject({ spend: 525.52, reach: 43473, impressions: 88619, igFollows: 190, results: 3111 });
    expect(rep.ads.map((a) => [a.metaName, a.followsCredited, a.status])).toEqual([
      ['ad3 - Learn2Ride the right way', 242, 'Active'],
      ['Learn right way V2 staging hi', 111, 'Active'],
      ['ad4 - parents under21', 39, 'Active'],
      ['ad 2 - dreading DMV test', 17, 'Paused'],
      ['ad1 - Been off the Bike 4 years?', 6, 'Paused'],
      ['Learn right way V3 white helmet', 4, 'Paused'],
    ]);
    expect(rep.pages.facebook).toMatchObject({ newFollows: 252, unfollows: 3, visits: 4348, linkClicks: 1449 });
    expect(rep.pages.instagram).toMatchObject({ newFollows: 255, unfollows: 15, visits: 1141, linkClicks: 878 });
    expect(rep.followers).toEqual({ facebook: { total: 850, date: '2026-11-30' }, instagram: { total: 706, date: '2026-11-30' } });
    const x = rep.extra!;
    expect(x.adStats).toMatchObject({
      followsCredited: 419,
      igFollows: 190,
      fbLikes: 154,
      visits: 3111,
      igProfileVisits: 972,
      fbPageVisits: 2139,
      linkClicks: 2152,
      clicksAll: 3843,
      engagements: 2699,
      dailyBudget: 21,
    });
    expect(rep.ads.map((a) => [a.spend, a.results, a.linkClicks, a.igFollows])).toEqual([
      [306.35, 1968, 1320, 99],
      [120.56, 635, 443, 49],
      [51.33, 249, 199, 26],
      [21.75, 146, 109, 13],
      [18.77, 79, 57, 2],
      [6.76, 34, 24, 1],
    ]);
    expect(x.placements?.map((p) => p.label)).toEqual([
      'Facebook Feed',
      'Facebook Reels',
      'Instagram Reels',
      'Instagram Feed',
      'Instagram Stories',
      'Facebook Stories',
      'Other',
    ]);
    expect(x.genders?.map((g) => [g.label, g.newFollowers])).toEqual([
      ['Female', 82],
      ['Male', 258],
    ]);
    expect(x.phases?.map((p) => [p.days, p.follows])).toEqual([
      [17, 315],
      [13, 193],
    ]);
    expect(x.content).toMatchObject({ feedPosts: 52, reels: 36, stories: 111 });
    expect(x.leads).toMatchObject({ total: 18, byTemperature: { Hot: 4, Warm: 11, Early: 3 } });
    expect(x.inbox?.platforms).toHaveLength(2);
    // Everyone who reached out, sorted by why. PMT's own team isn't counted.
    expect(x.leads?.kinds).toEqual([
      { label: 'Asked about a class', messages: 9, comments: 13 },
      { label: 'Just said hi', messages: 2, comments: 0 },
      { label: 'Past students and other riders', messages: 9, comments: 0 },
      { label: 'Help with a giveaway or order', messages: 1, comments: 1 },
      { label: 'Outside the area', messages: 0, comments: 1 },
      { label: 'Feedback on a post', messages: 0, comments: 1 },
      { label: 'Spam or unreadable', messages: 4, comments: 0 },
    ]);
    // Instagram didn't report Nov 30, so the day is left out.
    expect(rep.daily[rep.daily.length - 1].date).toBe('2026-11-29');
  });

  it('gives the same numbers as the ones built into the dashboard', async () => {
    const { NOV_30_FILES, NOV_30_REPORT } = await import('../seed/followerReportNov30');
    expect((await readFollowerFiles(files30)).report).toEqual(NOV_30_FILES);
    // The dashboard shows Ads Manager's own on-screen totals.
    expect(NOV_30_REPORT.extra?.adStats).toMatchObject({ spend: 525.51, impressions: 88618 });
  });

  it('reads video and non-follower rows in the page totals', async () => {
    const json = {
      summary: { report_range: '2026-12-01 to 2026-12-31' },
      kpis: [
        { platform: 'Facebook', metric: 'New follows', value: 10, pct_change_vs_prior_30d: 50 },
        { platform: 'Facebook', metric: '3-second video views', value: 4079, pct_change_vs_prior_30d: 1300 },
        { platform: 'Facebook', metric: 'Watch time (minutes)', value: 1091, pct_change_vs_prior_30d: 1200 },
        { platform: 'Facebook', metric: 'Views from non-followers (%)', value: 93.4 },
        { platform: 'Instagram', metric: 'Reach from non-followers (%)', value: 97.5 },
      ],
    };
    const r = await readFollowerFiles([{ name: 'dec.json', bytes: strToU8(JSON.stringify(json)) }]);
    expect(r.report?.pages.facebook).toMatchObject({ newFollows: 10, threeSecondViews: 4079, watchMinutes: 1091, fromNonFollowers: { views: 0.934 } });
    expect(r.report?.pages.facebook?.change).toMatchObject({ follows: 0.5, threeSecondViews: 13, watchMinutes: 12 });
    expect(r.report?.pages.instagram?.fromNonFollowers).toEqual({ reach: 0.975 });
  });

  it('reads the per-ad Ads Manager report (by ad, age and gender) on its own', async () => {
    const r = await readFollowerFiles(files30.filter((f) => f.name.startsWith('ads_manager_by_ad')));
    expect(r.errors).toEqual([]);
    const rep = r.report!;
    expect(rep).toMatchObject({ periodStart: '2026-11-01', periodEnd: '2026-11-30', campaign: "Follower ADS PMT NOV'26" });
    expect(rep.totals).toEqual({ spend: 525.52, reach: null, impressions: 88619, igFollows: 190, results: 3111 });
    expect(rep.ads.map((a) => [a.metaName, a.status, a.results])).toEqual([
      ['ad3 - Learn2Ride the right way', 'Active', 1968],
      ['Learn right way V2 staging hi', 'Active', 635],
      ['ad4 - parents under21', 'Active', 249],
      ['ad 2 - dreading DMV test', 'Paused', 146],
      ['ad1 - Been off the Bike 4 years?', 'Paused', 79],
      ['Learn right way V3 white helmet', 'Paused', 34],
    ]);
    expect(rep.extra?.adStats).toMatchObject({ visits: 3111, igProfileVisits: 972, fbPageVisits: 2139, linkClicks: 2152, clicksAll: 3843, engagements: 2699 });
    expect(rep.extra?.genders?.map((g) => [g.label, g.newFollowers])).toEqual([
      ['Male', 258],
      ['Female', 82],
    ]);
    expect(rep.extra?.ageBands?.map((a) => a.label)).toEqual(['18-24', '25-34', '35-44', '45-54', '55-64', '65+']);
    // The website-traffic ad set in the same report isn't a follower ad.
    expect(rep.otherCampaigns).toEqual([{ name: 'NOV21 wood IRC 1week ads', spend: 27.83, detail: '138 landing page views' }]);
  });
});

describe('reading the December month report (JSON, CSV zip, long CSVs)', () => {
  const dir = new URL('./fixtures/pack-dec27/', import.meta.url);
  const all = readdirSync(dir).map((name) => ({ name, bytes: new Uint8Array(readFileSync(new URL(name, dir))) }));
  const pick = (re: RegExp) => all.filter((f) => re.test(f.name));
  const core = (rep: Awaited<ReturnType<typeof readFollowerFiles>>['report']) => ({
    period: [rep!.periodStart, rep!.periodEnd],
    totals: rep!.totals,
    pages: rep!.pages,
    followers: rep!.followers,
    start: rep!.startFollowers,
    daily: rep!.daily,
    ads: rep!.ads.map((a) => [a.metaName, a.spend, a.results, a.followsCredited, a.linkClicks]),
    split: rep!.extra?.platformSplit,
    placements: rep!.extra?.placements,
    ages: rep!.extra?.ageBands,
    genders: rep!.extra?.genders,
    visits: rep!.extra?.dailyVisits,
    stats: { ...rep!.extra?.adStats, dailyBudget: undefined },
  });

  it('reads the JSON on its own: ads, pages, posts, leads and the report notes', async () => {
    const r = await readFollowerFiles(pick(/\.json$/));
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    const rep = r.report!;
    expect(rep).toMatchObject({ periodStart: '2026-12-01', periodEnd: '2026-12-27', campaign: "NTC - PMT follower ads Nov'26" });
    expect(rep.totals).toEqual({ spend: 498.53, reach: 49635, impressions: 94282, igFollows: 187, results: 2823 });
    // No "Follows or likes" column in December: Instagram follows and Facebook likes stay separate, and "Off" means Paused.
    expect(rep.ads.map((a) => [a.metaName, a.spend, a.followsCredited, a.igFollows, a.fbLikes, a.status])).toEqual([
      ['Learn right way V2 staging hi', 370.04, null, 167, 62, 'Active'],
      ['ad3 - Learn2Ride the right way', 119.38, null, 18, 36, 'Active'],
      ['ad4 - parents under21', 9.11, null, 2, 1, 'Paused'],
      ['ad1 - Been off the Bike 4 years?', 0, null, null, null, 'Paused'],
      ['Learn right way V3 white helmet', 0, null, null, null, 'Paused'],
      ['ad 2 - dreading DMV test', 0, null, null, null, 'Paused'],
    ]);
    // Meta's daily follows are before unfollows: 183 + 209 new, 378 net.
    expect(rep.pages.facebook).toMatchObject({ newFollows: 183, unfollows: 4, visits: 3981, views: 95650, reach: 51151, viewsOrganic: 24783, conversations: 7 });
    expect(rep.pages.instagram).toMatchObject({ newFollows: 209, unfollows: 10, visits: 1011, views: 32210, reach: 17600, viewsOrganic: 13516 });
    expect(rep.followers).toEqual({ facebook: { total: 1034, date: '2026-12-27' }, instagram: { total: 906, date: '2026-12-27' } });
    expect(rep.startFollowers).toEqual({ facebook: 855, instagram: 707 });
    expect(rep.daily).toHaveLength(27);
    const x = rep.extra!;
    expect(x.adStats).toMatchObject({
      followsCredited: null,
      igFollows: 187,
      fbLikes: 99,
      fbFollows: null,
      visits: 2823,
      linkClicks: 1982,
      clicksAll: 3768,
      conversations: 5,
      dailyBudget: 18,
    });
    expect(x.platformSplit?.map((p) => [p.label, p.spend, p.reach, p.newFollowers])).toEqual([
      ['Facebook', 291.74, 38542, 108],
      ['Instagram', 206.79, 13892, 178],
    ]);
    expect(x.placements?.map((p) => p.label)).toEqual([
      'Facebook Feed',
      'Instagram Reels',
      'Instagram Feed',
      'Facebook Reels',
      'Instagram Stories',
      'Facebook Stories',
      'Other',
    ]);
    expect(x.content).toMatchObject({ feedPosts: 53, reels: 28, carousels: 15, photos: 10, stories: 80, onFacebook: 26, onInstagram: 32, both: 5 });
    expect(x.leads).toMatchObject({ total: 21, byTemperature: { Hot: 3, Warm: 10, Early: 8 }, viaDm: 16, viaComment: 5, late: 3 });
    expect(x.leads?.rangeDemand[0]).toEqual({ range: 'Livermore', count: 8 });
    expect(x.leads?.kinds?.find((k) => k.label === 'Ride and road talk')?.comments).toBe(37);
    expect(x.leads?.bySource?.[0]).toEqual({ source: 'ad3 - Learn2Ride the right way', leads: 11, spend: 119.38 });
    expect(x.leads?.people[0]).toMatchObject({ name: 'Passport P.', range: 'Livermore', nextStep: 'Confirm he booked Jan 16.' });
    expect(x.notes).toHaveLength(12);
    expect(x.inbox?.notes).toHaveLength(3);
    expect(x.followerMix?.facebook).toMatchObject({ us: 0.952 });
  });

  it('gives the same numbers from the CSV zip, from the two long CSVs, and from all of them together', async () => {
    const json = core((await readFollowerFiles(pick(/\.json$/))).report);
    expect(core((await readFollowerFiles(pick(/\.zip$/))).report)).toEqual(json);
    expect(core((await readFollowerFiles(pick(/ALL_METRICS_long\.csv$/))).report)).toEqual(json);
    // The same rows come in three times here; each counts once.
    const r = await readFollowerFiles(all);
    expect(r.errors).toEqual([]);
    expect(core(r.report)).toEqual(json);
  });

  it('gives the same numbers as the ones built into the dashboard', async () => {
    const { DEC_27_REPORT } = await import('../seed/followerReportDec27');
    expect((await readFollowerFiles(all)).report).toEqual(DEC_27_REPORT);
  });
});
