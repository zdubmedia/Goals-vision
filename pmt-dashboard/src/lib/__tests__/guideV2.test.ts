// The tests from the follower report guide (v2, Part 1), run on the real December 2026 files and the campaign-so-far zip.

import { readFileSync, readdirSync } from 'node:fs';
import readXlsxFile from 'read-excel-file/node';
import { describe, expect, it } from 'vitest';
import { addReport, comparedWith, monthsOf, monthView, placeOf } from '../followerMonths';
import { sortPhases } from '../phases';
import { readFollowerFiles, type ReadResult } from '../followerPack';
import type { FollowerReport } from '../followerReport';
import { seedFollowers, seedNovember, summarizeFollowers } from '../followers';
import { DEFAULT_SETTINGS } from '../seed';
import type { FollowerCampaign } from '../types';

const decDir = new URL('./fixtures/pack-dec27/', import.meta.url);
const dec = readdirSync(decDir).map((name) => ({ name, bytes: new Uint8Array(readFileSync(new URL(name, decDir))) }));
const pick = (re: RegExp) => dec.filter((f) => re.test(f.name));
const sofarZip = {
  name: 'PMT_Dashboard_Upload_Nov1-Dec27_2026.zip',
  bytes: new Uint8Array(readFileSync(new URL('./fixtures/pack-sofar-dec27/PMT_Dashboard_Upload_Nov1-Dec27_2026.zip', import.meta.url))),
};
const pdf = { name: 'PMT_December_Owner_Report.pdf', bytes: new TextEncoder().encode('%PDF-1.4 owner report') };
const workbook = async (b: Uint8Array) => (await readXlsxFile(Buffer.from(b))).map((s) => ({ sheet: s.sheet, data: s.data as unknown[][] }));
const read = (files: { name: string; bytes: Uint8Array }[]) => readFollowerFiles(files, workbook);
const sum = (f: FollowerCampaign) => summarizeFollowers(f, DEFAULT_SETTINGS);
let n = 0;
const newId = () => `fad-test-${++n}`;

/** Everything test A asks December to show, from the report and from the December month on the dashboard. */
function expectDecember(r: ReadResult) {
  expect(r.errors).toEqual([]);
  const rep = r.report!;
  // One month, Dec 1–27, 2026.
  expect([rep.periodStart, rep.periodEnd]).toEqual(['2026-12-01', '2026-12-27']);
  const nov = seedNovember();
  expect(placeOf(nov, rep)).toEqual({ kind: 'month', label: 'December', replaces: null });
  const x = rep.extra!;
  // Spend $498.53 (Facebook 291.74 / Instagram 206.79).
  expect(x.adStats?.spend).toBe(498.53);
  expect(x.platformSplit?.map((p) => [p.label, p.spend])).toEqual([
    ['Facebook', 291.74],
    ['Instagram', 206.79],
  ]);
  // Visits / link clicks / all clicks, reach / impressions, Instagram follows / Facebook likes.
  expect(x.adStats).toMatchObject({ visits: 2823, linkClicks: 1982, clicksAll: 3768, reach: 49635, impressions: 94282, igFollows: 187, fbLikes: 99 });
  // No "Follows or likes" column in December: left empty, never swapped for Instagram follows + Facebook likes.
  expect(x.adStats?.followsCredited).toBeNull();
  expect(r.missing.join(' ')).toMatch(/Follows or likes/);
  // Ads: V2 $370.04, ad3 $119.38, ad4 $9.11.
  expect(rep.ads.filter((a) => (a.spend ?? 0) > 0).map((a) => [a.metaName, a.spend])).toEqual([
    ['Learn right way V2 staging hi', 370.04],
    ['ad3 - Learn2Ride the right way', 119.38],
    ['ad4 - parents under21', 9.11],
  ]);
  // Facebook 1,034, +179 net (183 new / 4 unfollowed). Instagram 906, +199 (209 / 10).
  expect(rep.followers.facebook?.total).toBe(1034);
  expect(rep.followers.instagram?.total).toBe(906);
  expect(rep.pages.facebook).toMatchObject({ newFollows: 183, unfollows: 4 });
  expect(rep.pages.instagram).toMatchObject({ newFollows: 209, unfollows: 10 });
  // Views: Facebook 95,650, Instagram 32,210 (views from ads + organic views, not 35,829).
  expect(rep.pages.facebook?.views).toBe(95650);
  expect(rep.pages.instagram?.views).toBe(32210);
  // Posts / stories 53 / 80.
  expect([x.content?.feedPosts, x.content?.stories]).toEqual([53, 80]);
  // 21 people asking (3 hot / 10 warm / 8 early).
  expect(x.leads?.total).toBe(21);
  expect(x.leads?.byTemperature).toEqual({ Hot: 3, Warm: 10, Early: 8 });

  // The same numbers on the dashboard's December, added next to the saved November.
  const f = addReport(nov, rep, newId);
  const d = monthView(f, 1);
  const s = sum(d);
  expect([d.start, d.asOf]).toEqual(['2026-12-01', '2026-12-27']);
  expect(s.spend).toBe(498.53);
  expect([s.profileVisits, s.linkClicks, s.clicksAll]).toEqual([2823, 1982, 3768]);
  expect([s.adReach, s.adViews]).toEqual([49635, 94282]);
  expect([s.igFollows, s.fbLikes]).toEqual([187, 99]);
  const page = (p: string) => d.pages.find((x) => x.platform === p)!;
  expect([page('facebook').nowFollowers, page('facebook').nowFollowers - page('facebook').startFollowers]).toEqual([1034, 179]);
  expect([page('instagram').nowFollowers, page('instagram').nowFollowers - page('instagram').startFollowers]).toEqual([906, 199]);
  expect([page('facebook').views, page('instagram').views]).toEqual([95650, 32210]);
  expect(d.leads?.total).toBe(21);
  return rep;
}

describe('Test A: December alone', () => {
  it('reads all the December files together', async () => {
    const r = await read([...dec, pdf]);
    expectDecember(r);
    // Every file is accounted for, in plain words.
    expect(r.files.find((x) => x.name === pdf.name)).toMatchObject({ status: 'skipped' });
    expect(r.files.find((x) => /\.xlsx$/.test(x.name))?.detail).toMatch(/Same numbers as pmt_meta_2026-12-01_to_2026-12-27\.json/);
    expect(r.files.find((x) => /_region\.csv$/.test(x.name))).toMatchObject({ status: 'unused' });
  });

  it('reads the JSON alone', async () => {
    expectDecember(await read(pick(/\.json$/)));
  });

  it('reads the CSV zip alone', async () => {
    expectDecember(await read(pick(/_CSVs\.zip$/)));
  });
});

describe('Test B: December on top of the saved November', () => {
  const f = seedFollowers();
  const s = sum(f);

  it('adds the months up for the campaign', () => {
    expect([f.start, f.asOf]).toEqual(['2026-11-01', '2026-12-27']);
    expect(s.spend).toBeGreaterThan(1023.5);
    expect(s.spend).toBeLessThan(1024.5);
    expect(s.profileVisits).toBeGreaterThanOrEqual(5934);
    expect(s.profileVisits).toBeLessThanOrEqual(5937);
  });

  it('keeps November viewable', () => {
    const nov = monthView(f, 0);
    expect([nov.start, nov.asOf]).toEqual(['2026-11-01', '2026-11-30']);
    expect(sum(nov).spend).toBeCloseTo(525.51, 2);
    expect(sum(nov).adReach).toBe(43473);
  });

  it('never adds reach across months (not 93,108)', () => {
    expect(s.adReach).not.toBe(93108);
    expect(s.adReach).toBeNull();
    expect(f.byMonth?.map((m) => [m.start, m.reach])).toEqual([
      ['2026-11-01', 43473],
      ['2026-12-01', 49635],
    ]);
  });
});

describe('Test C: December uploaded twice', () => {
  it('leaves the totals unchanged', async () => {
    const rep = (await read(pick(/\.json$/))).report!;
    const once = addReport(seedNovember(), rep, newId);
    const twice = addReport(once, rep, newId);
    expect(monthsOf(twice)).toHaveLength(2);
    expect(sum(twice)).toEqual(sum(once));
    expect(placeOf(once, rep)).toMatchObject({ kind: 'month', replaces: { start: '2026-12-01', end: '2026-12-27' } });
  });
});

describe('Test D: the campaign-so-far zip', () => {
  let rep: FollowerReport;

  it('reads it as Nov 1 – Dec 27, the campaign so far', async () => {
    const r = await read([sofarZip]);
    expect(r.errors).toEqual([]);
    rep = r.report!;
    expect([rep.periodStart, rep.periodEnd]).toEqual(['2026-11-01', '2026-12-27']);
    expect(placeOf(seedFollowers(), rep)).toEqual({ kind: 'sofar', label: 'Campaign so far', replaces: null });
    // The two written summaries in the zip are listed as skipped, with the reason.
    expect(r.files.filter((x) => x.status === 'skipped').map((x) => x.detail)).toEqual([
      'Skipped: a written summary, not a table of numbers.',
      'Skipped: a written summary, not a table of numbers.',
    ]);
  });

  it('shows $1,024.18, 5,937 visits, 76,560 reached, 772 follows credited, 6 ads, 1,940 followers and 39 people asking', () => {
    const f = addReport(seedFollowers(), rep, newId);
    const s = sum(f);
    expect(f.basis).toBe('sofar');
    expect(s.spend).toBe(1024.18);
    expect(s.profileVisits).toBe(5937);
    expect(s.adReach).toBe(76560);
    expect(s.adFollows).toBe(772);
    expect(f.ads.filter((a) => a.spend > 0)).toHaveLength(6);
    expect(s.nowTotal).toBe(1940);
    expect(f.leads?.total).toBe(39);
    // The months stay as they were.
    expect(monthsOf(f).map((m) => sum(m).spend)).toEqual([525.51, 498.53]);
  });

  it('keeps the campaign total when December is uploaded afterwards', async () => {
    const decRep = (await read(pick(/\.json$/))).report!;
    const before = addReport(seedFollowers(), rep, newId);
    const after = addReport(before, decRep, newId);
    expect(sum(after)).toEqual(sum(before));
    expect(after.basis).toBe('sofar');
  });

  it('works the same when the zip comes first and November and December after it', async () => {
    const decRep = (await read(pick(/\.json$/))).report!;
    const f = addReport(addReport(seedNovember(), rep, newId), decRep, newId);
    expect(f.basis).toBe('sofar');
    expect(sum(f).spend).toBe(1024.18);
    expect(sum(f).adReach).toBe(76560);
  });
});

describe('Test F: a bad file', () => {
  it('names the columns it found', async () => {
    const r = await read([{ name: 'export.csv', bytes: new TextEncoder().encode('Campaign,Clicks,Notes\nX,10,hi\n') }]);
    expect(r.report).toBeNull();
    expect(r.errors.join(' ')).toMatch(/No follower numbers were found in these files\. Columns seen: export\.csv: Campaign, Clicks, Notes/);
    expect(r.files).toEqual([{ name: 'export.csv', status: 'skipped', detail: 'Skipped: no columns the dashboard knows.' }]);
  });
});

describe('the three page fixes', () => {
  it('names the comparison period from the data: “the 57 days before”', async () => {
    const sofar = addReport(seedNovember(), (await read([sofarZip])).report!, newId);
    expect(comparedWith(sofar)).toBe('the 57 days before');
    expect(comparedWith(monthView(seedFollowers(), 1))).toBe('the 27 days before');
  });

  it('sorts what we tested by full date, not by day number', () => {
    const rows = (label: string, start?: string) => ({ label, start, days: null, spend: null, visits: null, follows: null, rows: [] });
    expect(
      sortPhases([rows('Dec 1-27 (new images)', '2026-12-01'), rows('Nov 18-30 (all live)', '2026-11-18'), rows('Nov 1-17 (first ads)', '2026-11-01')]).map(
        (p) => p.label,
      ),
    ).toEqual(['Nov 1-17 (first ads)', 'Nov 18-30 (all live)', 'Dec 1-27 (new images)']);
    // The campaign so far keeps them in date order too.
    const phases = seedFollowers().phases ?? [];
    expect(phases.map((p) => p.start)).toEqual([...phases.map((p) => p.start)].sort());
  });

  it('keeps ads whose rows don’t say which campaign they are from, matched by name', async () => {
    const pack = {
      summary: { report_range: '2026-11-01 to 2026-11-30' },
      campaigns: [{ campaign: 'Follower ads', result_type: 'Profile visits', spend: 30, results: 20, ig_follows: 4 }],
      ads_by_ad: [
        { ad: 'ad3 - Learn2Ride the right way', spend: 20, results: 15, ig_follows: 3 },
        { ad: 'ad4 - parents under21', spend: 10, results: 5, ig_follows: 1 },
      ],
    };
    const r = await read([{ name: 'pack.json', bytes: new TextEncoder().encode(JSON.stringify(pack)) }]);
    expect(r.report?.ads.map((a) => [a.metaName, a.spend])).toEqual([
      ['ad3 - Learn2Ride the right way', 20],
      ['ad4 - parents under21', 10],
    ]);
  });
});

// Test E (privacy: PMT's view has neither "Never got a reply" nor "Re-open with January dates") runs against the
// server in server/handler.test.ts, "keeps the follower dashboard from the client until it is switched on".
