// Part 1 of the follower dashboard: what the ad money bought.

import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fileUrl } from '../../api';
import { fmtDate, fmtRange, type ISODate } from '../../lib/dates';
import type { summarizeFollowers } from '../../lib/followers';
import { monthLabel } from '../../lib/followerReport';
import { labelStart } from '../../lib/phases';
import { monthName } from '../../lib/followerMonths';
import { compact, int, money, pct } from '../../lib/format';
import type { AdBreakdownRow, AdPhase, FollowerAd, FollowerCampaign, MonthReach } from '../../lib/types';
import { Carousel } from '../../ui/Carousel';
import { Icon } from '../../ui/Icon';
import { Badge, Card, cx, InfoTip, Modal, Section } from '../../ui/ui';
import type { SectionProps } from '../Dashboard';
import { BENCHMARKS, bandOf, versusTypical, type BenchKey } from '../../lib/benchmarks';
import { Fact, RankBars, SegBar, Stat, statusLabel } from './bits';

type Summary = ReturnType<typeof summarizeFollowers>;
type Colors = SectionProps['colors'];

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "November" when the numbers cover a whole calendar month, else null. */
export function wholeMonth(f: FollowerCampaign): string | null {
  const [y, m] = [Number(f.start.slice(0, 4)), Number(f.start.slice(5, 7))];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return f.start.endsWith('-01') && f.asOf === `${f.start.slice(0, 8)}${String(last).padStart(2, '0')}` ? MONTHS[m - 1] : null;
}

/** "November" for a whole month, "December 1–27" for part of one, else null. */
export function monthTitle(f: FollowerCampaign): string | null {
  const whole = wholeMonth(f);
  if (whole) return whole;
  if (f.start.slice(0, 7) !== f.asOf.slice(0, 7)) return null;
  return `${MONTHS[Number(f.start.slice(5, 7)) - 1]} ${Number(f.start.slice(8))}–${Number(f.asOf.slice(8))}`;
}

/** The day a phase starts: from the report, else from its label ("Nov 18-30 (…)"). */
function phaseStart(ph: AdPhase, f: FollowerCampaign): ISODate | null {
  return ph.start ?? labelStart(ph.label, f.start);
}

/** "Follower ads" for the campaign as a whole, else "December follower ads". */
export function periodLabel(f: FollowerCampaign): string {
  return f.basis === 'sofar' || f.basis === 'months' ? 'Follower ads' : monthLabel(f.start);
}

/** Each month's number, for what can't be added across months (the same person can be reached in both). */
export function byMonthText(f: FollowerCampaign, get: (m: MonthReach) => number | null, show: (n: number) => string): string | null {
  if (f.basis !== 'months' || !f.byMonth?.length) return null;
  return f.byMonth
    .map(
      (m) =>
        `${monthName(m.start)} ${(() => {
          const v = get(m);
          return v === null ? 'not in the report' : show(v);
        })()}`,
    )
    .join(' · ');
}

/**
 * What each ad's follows are counted by: Meta's "Follows or likes" when the report had it. Without it, Instagram
 * follows (and Facebook likes), named as such: they leave out Facebook follows, so they're never called follows credited.
 */
function followMeasure(ads: FollowerAd[]): { of: (a: FollowerAd) => number; title: string; note: string; credited: boolean } | null {
  if (ads.every((a) => a.follows !== null && a.follows !== undefined))
    return { of: (a) => a.follows ?? 0, title: 'Followers straight from each ad', note: 'Facebook and Instagram follows Meta credits to each ad.', credited: true };
  if (ads.every((a) => a.igFollows != null && a.fbLikes != null))
    return {
      of: (a) => (a.igFollows ?? 0) + (a.fbLikes ?? 0),
      title: 'Instagram follows and Facebook likes from each ad',
      note: 'Meta’s “Follows or likes” wasn’t in this report, so this counts Instagram follows and Facebook likes (Facebook follows aren’t listed per ad).',
      credited: false,
    };
  if (ads.every((a) => a.igFollows != null))
    return { of: (a) => a.igFollows ?? 0, title: 'Instagram follows from each ad', note: 'Instagram follows Meta ties to each ad.', credited: false };
  return null;
}

/** The name PMT sees for an ad, from its Ads Manager name. */
function adName(f: FollowerCampaign, meta: string): string {
  return f.ads.find((a) => (a.metaName ?? a.name).toLowerCase() === meta.toLowerCase())?.name ?? meta;
}

// ---------- The month in one look ----------

export function Overview({
  f,
  s,
  short,
  colors,
  leadsTotal,
  hot,
}: {
  f: FollowerCampaign;
  s: Summary;
  short: string;
  colors: Colors;
  leadsTotal: number | null;
  hot: number | null;
}) {
  const month = monthTitle(f);
  const [all, setAll] = useState(false);
  const reachByMonth = f.basis === 'months' && !!f.byMonth?.length;
  const perDollar = s.costPerFollower ? 1 / s.costPerFollower : null;
  return (
    <Section
      id="f-results"
      title={month ? `${month} in one look` : 'The campaign so far'}
      subtitle={`Follower ads on Instagram and Facebook, ${fmtRange({ start: f.start, end: f.asOf })}.`}
    >
      <Card className="mb-4 overflow-hidden border-0 bg-gradient-to-br from-navydeep to-navy !p-0 text-white">
        <div className="grid grid-cols-1 gap-6 p-5 sm:grid-cols-[auto,minmax(0,1fr)] sm:items-center sm:p-7">
          <div>
            <p className="flex items-center gap-1.5 text-sm font-semibold text-white/80">
              New followers <InfoTip term="newFollowers" />
            </p>
            <p className="mt-1 text-6xl font-semibold leading-none tracking-tight text-white sm:text-7xl">{int(s.newFollows)}</p>
            <p className="mt-2 text-sm text-white/80">in {s.days} days, Instagram and Facebook</p>
          </div>
          <div className="max-w-xl space-y-3">
            <p className="text-lg leading-snug text-white/90 sm:text-xl">
              For <strong className="text-white">{money(s.spend)}</strong> in follower ads, {short} gained <strong className="text-white">{int(s.newFollows)}</strong> new
              followers. That's <strong className="text-gold">{money(s.costPerFollower)}</strong> per new follower
              {perDollar !== null && perDollar >= 0.9 && perDollar <= 1.1 ? ', about one new follower for every dollar spent' : ''}.
            </p>
            {s.previous?.timesBetter && s.previous.timesBetter >= 1.5 && (
              <p className="text-sm text-white/80">
                {s.previous.label} cost about {money(s.previous.costPerFollower)} per new follower, so this is about{' '}
                <strong className="text-white">{Math.round(s.previous.timesBetter)} times</strong> better.
              </p>
            )}
            <p className="text-sm text-white/70">
              Followers on {fmtDate(f.countedOn ?? f.asOf)}: <strong className="text-white">{int(s.nowTotal)}</strong>, up from {int(s.startTotal)} on {fmtDate(f.start)}.
            </p>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="Spent on follower ads" term="spend" value={money(s.spend)} note={`${money(s.spend / s.days)} a day`} />
        {reachByMonth ? (
          <Stat
            label="People who saw the ads"
            term="reach"
            value={f.byMonth!.map((m) => (m.reach === null ? '—' : compact(m.reach))).join(' · ')}
            note={`${f.byMonth!.map((m) => monthName(m.start)).join(' · ')}, each month on its own (the same person can see the ads in both months, so they aren't added up). ${compact(s.adViews)} ad views in all.`}
          />
        ) : (
          <Stat
            label={s.adReach !== null ? 'People who saw the ads' : 'Times the ads were seen'}
            term={s.adReach !== null ? 'reach' : 'impressions'}
            value={s.adReach !== null ? compact(s.adReach) : compact(s.adViews)}
            note={
              s.adReach !== null
                ? `${compact(s.adViews)} ad views${s.frequency ? `, about ${s.frequency.toFixed(1)} per person` : ''}`
                : 'People reached isn’t in this report'
            }
          />
        )}
        <Stat
          label="Visits to the pages"
          term="adVisits"
          value={int(s.profileVisits)}
          note={[
            s.igProfileVisits !== null && s.fbPageVisits !== null ? `Instagram ${int(s.igProfileVisits)} · Facebook ${int(s.fbPageVisits)}` : null,
            s.costPerVisit !== null ? `${money(s.costPerVisit)} each` : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        />
        {s.linkClicks !== null && (
          <Stat
            label="Link clicks"
            term="linkClicks"
            value={int(s.linkClicks)}
            note={s.linkCtr !== null ? `${pct(s.linkCtr, 2)} click-through rate${s.costPerClick !== null ? ` · ${money(s.costPerClick)} each` : ''}` : undefined}
          />
        )}
        <Stat
          label="New followers"
          term="newFollowers"
          value={int(s.newFollows)}
          note={f.pages.map((p) => `${p.platform === 'instagram' ? 'Instagram' : 'Facebook'} ${int(p.follows)}`).join(' · ')}
        />
        <Stat
          label="Cost per new follower"
          term="costPerFollower"
          value={money(s.costPerFollower)}
          note={s.previous ? `${s.previous.label}: ${money(s.previous.costPerFollower)}` : 'Ad spend ÷ new followers'}
        />
        {s.clicksAll !== null && (
          <Stat
            label="All clicks on the ads"
            term="clicksAll"
            value={int(s.clicksAll)}
            note={s.ctrAll !== null ? `${pct(s.ctrAll, 2)} of ad views clicked (any kind of click)` : undefined}
          />
        )}
        {(leadsTotal !== null || s.messagers !== null) && (
          <Stat
            label="Asked about a class"
            term="interested"
            value={int(leadsTotal ?? s.messagers)}
            note={hot ? `${hot} ready to sign up` : leadsTotal === null ? 'People who messaged' : undefined}
          />
        )}
      </div>

      <Journey s={s} leadsTotal={leadsTotal} />
      <CompareCard s={s} short={short} />
      <ThenAndNow f={f} s={s} colors={colors} />

      <div className="mt-4">
        <button
          type="button"
          aria-expanded={all}
          onClick={() => setAll(!all)}
          className="focus-ring inline-flex items-center gap-1 rounded text-sm font-semibold text-accentink transition-colors hover:underline"
        >
          <Icon name="chevron" className={cx('h-4 w-4 transition-transform duration-200 ease-out', !all && '-rotate-90')} />
          {all ? 'Hide' : 'See'} every ad number
        </button>
        {all && <AllNumbers f={f} s={s} />}
      </div>
    </Section>
  );
}

/** Ad → visit → follow → asked about a class: each step's share of the one before, and what each step cost. */
function Journey({ s, leadsTotal }: { s: Summary; leadsTotal: number | null }) {
  const steps = [
    { label: 'Saw an ad', value: s.adReach, of: '' },
    { label: 'Visited the pages', value: s.profileVisits || null, of: 'of the people who saw an ad' },
    { label: 'Followed PMT', value: s.newFollows || null, of: 'of the visitors' },
    { label: 'Asked about a class', value: leadsTotal, of: 'of the new followers' },
  ].filter((x): x is { label: string; value: number; of: string } => x.value !== null && x.value !== undefined);
  if (steps.length < 3) return null;
  const oneIn = (a: number, b: number) => Math.max(1, Math.round(b / a));
  const [visit, follow] = [steps.find((x) => x.label === 'Visited the pages'), steps.find((x) => x.label === 'Followed PMT')];
  return (
    <Card className="mt-4">
      <p className="text-sm font-semibold text-ink2">From an ad to a future student</p>
      {/* Boxes and arrows alternate in one grid, so every box is the same width. */}
      <ol
        className="mt-3 grid grid-cols-1 gap-2 sm:gap-0 sm:[grid-template-columns:var(--cols)]"
        style={{ ['--cols' as string]: steps.map(() => 'minmax(0,1fr)').join(' 5.5rem ') }}
      >
        {steps.flatMap((st, i) => {
          const prev = steps[i - 1];
          return [
            ...(prev
              ? [
                  <li
                    key={`${st.label}-arrow`}
                    aria-hidden
                    className="flex items-center gap-2 px-3 py-1 text-xs text-ink2 sm:flex-col sm:justify-center sm:gap-0.5 sm:px-1 sm:text-center"
                  >
                    <Icon name="chevron" className="h-4 w-4 shrink-0 text-muted sm:-rotate-90" />
                    <span>
                      <strong className="font-semibold text-ink">{pct(st.value / prev.value, 1)}</strong>
                      <span className="block text-[11px] text-muted">about 1 in {oneIn(st.value, prev.value)}</span>
                    </span>
                  </li>,
                ]
              : []),
            <li key={st.label} className="rounded-lg bg-surface2 px-3 py-3">
              <p className="text-2xl font-semibold leading-none">{compact(st.value)}</p>
              <p className="mt-1 text-xs font-semibold text-ink2">{st.label}</p>
              {prev && (
                <p className="mt-0.5 text-[11px] text-muted">
                  {pct(st.value / prev.value, 1)} {st.of}
                </p>
              )}
              {i > 0 && s.spend > 0 && <p className="mt-0.5 text-[11px] text-muted">{money(s.spend / st.value)} each</p>}
            </li>,
          ];
        })}
      </ol>
      {visit && follow && s.adReach && (
        <p className="mt-3 text-sm text-ink2">
          Out of every 100 people who saw an ad, about <strong className="text-ink">{Math.round((visit.value / s.adReach) * 100)}</strong> visited PMT's pages. Out of
          every 100 visitors, about <strong className="text-ink">{Math.round((follow.value / visit.value) * 100)}</strong> followed. Each follower is someone PMT can now
          keep reaching, for free, until they're ready to book.
        </p>
      )}
    </Card>
  );
}

/** The measures where the ads beat published benchmarks, with the sources. Only the good ones show here; all of them are on the admin's private tab. */
function CompareCard({ s, short }: { s: Summary; short: string }) {
  const items: { key: BenchKey; value: number | null }[] = [
    { key: 'linkCtr', value: s.linkCtr },
    { key: 'ctrAll', value: s.ctrAll },
    { key: 'cpc', value: s.costPerClick },
    { key: 'cpm', value: s.cpm },
    { key: 'costPerFollower', value: s.costPerFollower },
  ];
  const good = items.filter((i) => bandOf(i.key, i.value) === 'good');
  if (good.length < 2) return null;
  const shown = (key: BenchKey, v: number) => (BENCHMARKS[key].format === 'pct' ? pct(v, 2) : money(v));
  const sources = [...new Set(good.map((g) => BENCHMARKS[g.key].source))];
  return (
    <Card className="mt-4">
      <p className="text-sm font-semibold text-ink2">How {short}'s ads compare</p>
      <p className="mt-0.5 text-xs text-muted">Next to published benchmarks for Facebook and Instagram ads.</p>
      <ul className="mt-2 divide-y divide-line">
        {good.map(({ key, value }) => {
          const b = BENCHMARKS[key];
          const vs = versusTypical(key, value!);
          return (
            <li key={key} className="grid grid-cols-[minmax(0,1fr),auto] items-center gap-x-3 py-2.5">
              <div className="min-w-0">
                <p className="text-sm font-semibold">{b.label}</p>
                <p className="text-xs text-muted">
                  Typical: {b.typical}
                  {!vs ? ` · good is ${b.bands.good}` : ''}
                </p>
              </div>
              <div className="flex flex-col items-end gap-1">
                <p className="tabular text-lg font-semibold leading-none">{shown(key, value!)}</p>
                <Badge tone="good" icon="check">
                  {vs ?? 'In the good range'}
                </Badge>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-[11px] text-muted">Sources: {sources.join(' · ')}.</p>
    </Card>
  );
}

/** November next to the stretches before it: follows a day, spend and cost per new follower. */
function ThenAndNow({ f, s, colors }: { f: FollowerCampaign; s: Summary; colors: Colors }) {
  // Earlier stretches (before any ads, earlier months), then this month, worked out now if the report didn't list it.
  const current = periodLabel(f);
  const base = f.pace ?? [];
  const pace = base.some((p) => p.label === current) ? base : [...base, { label: current, perDay: Math.round((s.newFollows / s.days) * 10) / 10 }];
  if (pace.length < 2) return null;
  const now = pace.find((p) => p.label === current) ?? pace[pace.length - 1];
  const before = pace[0];
  const rows = pace.map((p, i) => {
    const last = p.label === current;
    const prev = s.previous && p.label === s.previous.label ? s.previous : null;
    const spend = last ? s.spend : (p.spend ?? prev?.spend ?? (i === 0 ? 0 : null));
    const follows = last ? s.newFollows : (p.follows ?? prev?.follows ?? null);
    return {
      label: last ? `${p.label} (${fmtRange({ start: f.start, end: f.asOf }, false)})` : p.label,
      perDay: p.perDay,
      spend,
      follows,
      cost: last ? s.costPerFollower : spend && follows ? spend / follows : null,
      last,
    };
  });
  return (
    <Card className="mt-4">
      <p className="text-sm font-semibold text-ink2">{monthTitle(f) ?? 'Now'} compared with before</p>
      <p className="mt-0.5 text-xs text-muted">New followers a day, Instagram and Facebook together</p>
      <div className="mt-3">
        <RankBars
          label="New followers a day"
          color={colors.accent}
          quiet={colors.mutedMark}
          rows={pace.map((p) => ({ label: p.label, value: p.perDay, shown: p.perDay.toFixed(1), strong: p === now }))}
        />
      </div>
      {before.perDay > 0 && (
        <p className="mt-3 text-sm text-ink2">
          About <strong className="text-ink">{Math.round(now.perDay / before.perDay)} times</strong> as many new followers a day as before any ads.
        </p>
      )}
      {rows.some((r) => r.cost !== null && !r.last) && (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="py-1.5 pr-3 font-semibold">When</th>
                <th className="py-1.5 pr-3 text-right font-semibold">Spent</th>
                <th className="py-1.5 pr-3 text-right font-semibold">New followers</th>
                <th className="py-1.5 text-right font-semibold">Cost per new follower</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r.label} className={cx(r.last && 'font-semibold')}>
                  <td className="py-2 pr-3">{r.label}</td>
                  <td className="tabular py-2 pr-3 text-right">{r.spend === 0 ? 'No ads' : money(r.spend, 0)}</td>
                  <td className="tabular py-2 pr-3 text-right">{r.follows !== null ? int(r.follows) : `${r.perDay.toFixed(1)} a day`}</td>
                  <td className="tabular py-2 text-right">{r.cost !== null ? money(r.cost) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function AllNumbers({ f, s }: { f: FollowerCampaign; s: Summary }) {
  const n = (v: number | null, show: (x: number) => string) => (v === null ? '—' : show(v));
  const reachMonths = byMonthText(f, (m) => m.reach, int);
  const freqMonths = byMonthText(
    f,
    (m) => m.frequency,
    (x) => x.toFixed(2),
  );
  const creditedMonths = byMonthText(f, (m) => m.followsCredited, int);
  return (
    <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-3">
      <Card>
        <p className="text-sm font-semibold">Who saw the ads</p>
        <dl className="mt-1">
          <Fact label="Spent" term="spend" value={money(s.spend)} />
          <Fact
            label="People reached"
            term="reach"
            value={reachMonths && s.adReach === null ? 'By month' : n(s.adReach, int)}
            note={s.adReach === null ? (reachMonths ?? undefined) : undefined}
          />
          <Fact label="Ad views (impressions)" term="impressions" value={int(s.adViews)} />
          <Fact
            label="Times seen per person"
            term="frequency"
            value={freqMonths && s.frequency === null ? 'By month' : n(s.frequency, (x) => x.toFixed(2))}
            note={s.frequency === null ? (freqMonths ?? undefined) : undefined}
          />
          <Fact label="Cost per 1,000 views" term="cpm" value={n(s.cpm, (x) => money(x))} />
        </dl>
      </Card>
      <Card>
        <p className="text-sm font-semibold">Clicks and visits</p>
        <dl className="mt-1">
          <Fact label="Visits to the pages" term="adVisits" value={int(s.profileVisits)} />
          {s.igProfileVisits !== null && <Fact label="Instagram profile visits" value={int(s.igProfileVisits)} />}
          {s.fbPageVisits !== null && <Fact label="Facebook Page visits" value={int(s.fbPageVisits)} />}
          <Fact label="Cost per visit" term="costPerVisit" value={n(s.costPerVisit, (x) => money(x))} />
          <Fact label="Link clicks" term="linkClicks" value={n(s.linkClicks, int)} />
          <Fact label="Link click-through rate" term="linkCtr" value={n(s.linkCtr, (x) => pct(x, 2))} />
          <Fact label="Cost per link click" term="cpc" value={n(s.costPerClick, (x) => money(x))} />
          <Fact label="All clicks" term="clicksAll" value={n(s.clicksAll, int)} />
          <Fact label="All-click rate" term="ctrAll" value={n(s.ctrAll, (x) => pct(x, 2))} />
        </dl>
      </Card>
      <Card>
        <p className="text-sm font-semibold">Engagement and followers</p>
        <dl className="mt-1">
          <Fact label="Likes, comments, shares and clicks on the ads" term="postEngagements" value={n(s.engagements, int)} />
          <Fact label="New followers" term="newFollowers" value={int(s.newFollows)} />
          <Fact label="Cost per new follower" term="costPerFollower" value={n(s.costPerFollower, (x) => money(x))} />
          {s.adFollows !== null ? (
            s.adFollows > 0 && (
              <Fact
                label="Followed straight from a tap on an ad"
                term="adFollows"
                value={int(s.adFollows)}
                note={
                  s.igFollows !== null && s.fbFollows !== null
                    ? `Instagram ${int(s.igFollows)} · Facebook ${int(s.fbFollows)}`
                    : s.igFollows !== null && s.fbLikes !== null
                      ? `Instagram follows ${int(s.igFollows)} · Facebook likes ${int(s.fbLikes)} (Ads Manager doesn't list Facebook follows)`
                      : undefined
                }
              />
            )
          ) : (
            <Fact
              label="Followed straight from a tap on an ad"
              term="adFollows"
              value={creditedMonths ? 'By month' : 'Not in this report'}
              note={[
                creditedMonths,
                s.igFollows !== null ? `Instagram follows ${int(s.igFollows)}` : null,
                s.fbLikes !== null ? `Facebook likes ${int(s.fbLikes)}` : null,
                creditedMonths ? null : 'Meta’s “Follows or likes” wasn’t in the files',
              ]
                .filter(Boolean)
                .join(' · ')}
            />
          )}
        </dl>
        <p className="mt-2 text-xs text-muted">The rest of the new followers found PMT's pages and posts some other way while the ads were running.</p>
      </Card>
    </div>
  );
}

// ---------- The ads ----------

export function AdsSection({ f, colors, access }: { f: FollowerCampaign; colors: Colors; access: SectionProps['access'] }) {
  const [open, setOpen] = useState<FollowerAd | null>(null);
  // Ads that were off all month (no spend) stay out of the way.
  const ads = f.ads.filter((a) => a.spend > 0).sort((a, b) => b.spend - a.spend);
  const off = f.ads.length - ads.length;
  if (!ads.length) return null;
  const totalSpend = ads.reduce((n, a) => n + a.spend, 0) || 1;
  const measure = followMeasure(ads);
  const byFollows = measure ? [...ads].sort((a, b) => measure.of(b) - measure.of(a)) : [];
  const slides = (a: FollowerAd) =>
    (a.imageKeys ?? []).flatMap((k, i) => {
      const src = fileUrl(k, access);
      return src ? [{ src, alt: `${a.name}, image ${i + 1}` }] : [];
    });

  return (
    <Section
      id="f-ads"
      title="The ads"
      subtitle={`${ads.length} ads ran${off ? ` (${off} older ${off === 1 ? 'ad was' : 'ads were'} off ${monthTitle(f) ? 'all month' : 'the whole time'})` : ''}. Meta moves the budget toward the ads that work, and the ones that didn't were paused.`}
    >
      {measure && (
        <Card>
          <p className="text-sm font-semibold text-ink2">{measure.title}</p>
          <div className="mt-3">
            <RankBars
              label={measure.title}
              color={colors.accent}
              rows={byFollows.map((a) => {
                const n = measure.of(a);
                return { label: a.name, value: n, shown: int(n), sub: `${money(a.spend)} · ${n ? `${money(a.spend / n)} each` : 'none yet'}` };
              })}
            />
          </div>
          <p className="mt-3 text-xs text-muted">{measure.note} People who follow later aren't counted, so each ad's real effect is a bit bigger.</p>
        </Card>
      )}

      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
        {ads.map((a) => {
          const pics = slides(a);
          const status = statusLabel(a.status);
          const ctr = a.linkClicks != null && a.views ? a.linkClicks / a.views : null;
          const live = a.launched ? fmtRange({ start: a.launched, end: a.lastDelivery ?? f.asOf }, false) : null;
          return (
            <Card key={a.id} className="flex flex-col gap-4 sm:flex-row">
              {pics.length > 0 && (
                <button
                  type="button"
                  onClick={() => setOpen(a)}
                  className="focus-ring group relative aspect-square w-full shrink-0 overflow-hidden rounded-lg bg-surface2 transition-transform duration-150 ease-out active:scale-[0.98] motion-reduce:transition-none sm:h-32 sm:w-32"
                  aria-label={`See the ${a.name} ad`}
                >
                  <img
                    src={pics[0].src}
                    alt=""
                    className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.04] motion-reduce:transition-none"
                    loading="lazy"
                  />
                  {pics.length > 1 && <span className="absolute bottom-1 right-1 rounded bg-black/60 px-1 text-[10px] font-semibold text-white">{pics.length}</span>}
                </button>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-semibold leading-snug">{a.name}</p>
                  {status && (
                    <Badge tone={status.running ? 'good' : 'neutral'} icon={status.running ? 'check' : undefined}>
                      {status.label}
                    </Badge>
                  )}
                </div>
                {live && <p className="mt-0.5 text-xs text-muted">Ran {live}</p>}
                <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                  <div>
                    <dt className="text-xs text-muted">Spent</dt>
                    <dd className="font-semibold">
                      {money(a.spend)} <span className="font-normal text-muted">({pct(a.spend / totalSpend, 0)})</span>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">Visits to the pages</dt>
                    <dd className="font-semibold">
                      {int(a.profileVisits)} {a.profileVisits ? <span className="font-normal text-muted">({money(a.spend / a.profileVisits)} each)</span> : null}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">Link clicks</dt>
                    <dd className="font-semibold">
                      {a.linkClicks != null ? int(a.linkClicks) : '—'} {ctr !== null && <span className="font-normal text-muted">({pct(ctr, 1)} CTR)</span>}
                    </dd>
                  </div>
                  {(() => {
                    const n = measure ? measure.of(a) : null;
                    const label = !measure
                      ? 'Follows'
                      : measure.credited
                        ? 'Follows'
                        : measure.title.startsWith('Instagram follows and')
                          ? 'IG follows + FB likes'
                          : 'Instagram follows';
                    return (
                      <div>
                        <dt className="text-xs text-muted">{label}</dt>
                        <dd className="font-semibold">
                          {n === null ? '—' : int(n)} {n ? <span className="font-normal text-muted">({money(a.spend / n)} each)</span> : null}
                        </dd>
                      </div>
                    );
                  })()}
                </dl>
                {measure && a.profileVisits > 0 && (
                  <p className="mt-2 text-xs text-ink2">
                    <strong className="font-semibold text-ink">{((measure.of(a) / a.profileVisits) * 100).toFixed(1)}</strong>{' '}
                    {measure.credited ? 'follows' : measure.title.startsWith('Instagram follows and') ? 'follows and likes' : 'Instagram follows'} for every 100 visits
                  </p>
                )}
              </div>
            </Card>
          );
        })}
      </div>
      {(f.otherCampaigns ?? []).map((c) => (
        <p key={c.name} className="mt-3 text-xs text-muted">
          Not counted here: “{c.name}” ({money(c.spend)}
          {c.detail ? `, ${c.detail}` : ''}), which wasn't a follower ad.
        </p>
      ))}
      <Modal open={!!open} onClose={() => setOpen(null)} title={open?.name ?? ''} wide>
        {open && <Carousel slides={slides(open)} fit="contain" className="aspect-square bg-black/90 sm:aspect-[4/3]" label={`Images for ${open.name}`} />}
      </Modal>
    </Section>
  );
}

// ---------- What we tested ----------

export function TestsSection({ f, colors }: { f: FollowerCampaign; colors: Colors }) {
  const phases = f.phases ?? [];
  const visits = f.dailyVisits ?? [];
  if (!phases.length && visits.length < 3) return null;
  const last = phases[phases.length - 1];
  const switchDay = phases.length > 1 ? phaseStart(last, f) : null;
  const best = last ? [...last.rows].filter((r) => r.igFollows !== null).sort((a, b) => (b.igFollows ?? 0) - (a.igFollows ?? 0)) : [];
  const lastSpend = last ? last.rows.reduce((n, r) => n + (r.spend ?? 0), 0) : 0;

  return (
    <Section
      id="f-tests"
      title={phases.length ? 'What we tested' : 'Visits to the pages, day by day'}
      subtitle={
        phases.length
          ? 'New images go up against the current winner. Meta shifts the budget to whatever turns visits into follows best.'
          : 'Profile and Page visits from the ads each day.'
      }
    >
      {phases.length > 0 && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {phases.map((ph) => {
            const [when, what] = [ph.label.replace(/\s*\(.*\)$/, ''), /\((.*)\)/.exec(ph.label)?.[1]];
            return (
              <Card key={ph.label}>
                <p className="font-semibold">{when}</p>
                {what && <p className="text-xs text-muted">{what[0].toUpperCase() + what.slice(1)}</p>}
                <dl className="mt-2 grid grid-cols-3 gap-3 text-sm">
                  <div>
                    <dt className="text-xs text-muted">Spent a day</dt>
                    <dd className="font-semibold">{ph.spend !== null && ph.days ? money(ph.spend / ph.days) : '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">Cost per visit</dt>
                    <dd className="font-semibold">{ph.spend !== null && ph.visits ? money(ph.spend / ph.visits) : '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">New follows a day</dt>
                    <dd className="font-semibold">{ph.follows !== null && ph.days ? (ph.follows / ph.days).toFixed(1) : '—'}</dd>
                  </div>
                </dl>
              </Card>
            );
          })}
        </div>
      )}

      {last && last.rows.some((r) => r.igFollows !== null) && (
        <Card className="mt-4">
          <p className="text-sm font-semibold">Head to head, {last.label.replace(/\s*\(.*\)$/, '')}</p>
          {best[0] && (
            <p className="mt-1 text-sm text-ink2">
              <strong className="text-ink">{adName(f, best[0].ad)}</strong> got the most Instagram follows ({int(best[0].igFollows)}), from{' '}
              {pct((best[0].spend ?? 0) / (lastSpend || 1), 0)} of the spend
              {best[1] ? `, against ${int(best[1].igFollows)} for ${adName(f, best[1].ad)}` : ''}.
            </p>
          )}
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="py-1.5 pr-3 font-semibold">Ad</th>
                  <th className="py-1.5 pr-3 text-right font-semibold">Share of spend</th>
                  <th className="hidden py-1.5 pr-3 text-right font-semibold sm:table-cell">Visits</th>
                  <th className="py-1.5 pr-3 text-right font-semibold">Instagram follows</th>
                  <th className="hidden py-1.5 pr-3 text-right font-semibold sm:table-cell">Follows per 100 profile visits</th>
                  <th className="py-1.5 text-right font-semibold">Cost per follow</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {[...last.rows]
                  .sort((a, b) => (b.spend ?? 0) - (a.spend ?? 0))
                  .map((r) => (
                    <tr key={r.ad} className={cx(r === best[0] && 'font-semibold')}>
                      <td className="py-2 pr-3">{adName(f, r.ad)}</td>
                      <td className="tabular py-2 pr-3 text-right">{pct((r.spend ?? 0) / (lastSpend || 1), 0)}</td>
                      <td className="tabular hidden py-2 pr-3 text-right sm:table-cell">{int(r.visits)}</td>
                      <td className="tabular py-2 pr-3 text-right">{int(r.igFollows)}</td>
                      <td className="tabular hidden py-2 pr-3 text-right sm:table-cell">
                        {r.igProfileVisits ? (((r.igFollows ?? 0) / r.igProfileVisits) * 100).toFixed(0) : '—'}
                      </td>
                      <td className="tabular py-2 text-right">{r.igFollows ? money((r.spend ?? 0) / r.igFollows) : '—'}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {visits.length >= 3 && (
        <Card className="mt-4">
          <p className="text-sm font-semibold text-ink2">Visits to the pages from the ads, per day</p>
          <div className="mt-2 h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={visits} margin={{ top: 18, right: 8, left: -18, bottom: 0 }} barCategoryGap={2}>
                <CartesianGrid vertical={false} stroke={colors.grid} />
                <XAxis dataKey="date" tickFormatter={(d) => fmtDate(d)} stroke={colors.axis} fontSize={11} tickLine={false} minTickGap={16} />
                <YAxis stroke={colors.axis} fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip cursor={{ fill: colors.accentSoft }} labelFormatter={(d: string) => fmtDate(d, true)} formatter={(v: number) => [int(v), 'Visits']} />
                {switchDay && <ReferenceLine x={switchDay} stroke={colors.ink2} label={{ value: 'New images live', position: 'top', fill: colors.ink2, fontSize: 11 }} />}
                <Bar dataKey="visits" fill={colors.accent} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <details className="mt-2 text-xs">
            <summary className="cursor-pointer text-ink2">See the numbers</summary>
            <p className="mt-1 text-muted">{visits.map((d) => `${fmtDate(d.date)}: ${d.visits}`).join(' · ')}</p>
          </details>
        </Card>
      )}
    </Section>
  );
}

// ---------- Who the ads reached ----------

const followCost = (r: AdBreakdownRow) => (r.newFollowers ? r.spend / r.newFollowers : null);

/** New followers from the ads by age, and men vs women. (Where the money went by platform and placement is on the admin's private tab.) */
export function AudienceSection({ f, colors }: { f: FollowerCampaign; colors: Colors }) {
  const ages = f.ageBands ?? [];
  const genders = f.genders ?? [];
  if (!ages.length && !genders.length) return null;
  const cost = followCost;
  const gSpend = genders.reduce((n, r) => n + r.spend, 0) || 1;
  const gFollow = genders.reduce((n, r) => n + (r.newFollowers ?? 0), 0) || 1;
  const men = genders.find((g) => /^m/i.test(g.label));

  return (
    <Section id="f-audience" title="Who followed from the ads" subtitle="The ads only run to people near PMT's ranges. Here's who followed, by age and by men and women.">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.4fr),minmax(0,1fr)] lg:items-start">
        {ages.length > 0 && (
          <Card>
            <p className="text-sm font-semibold">New followers by age</p>
            <div className="mt-3">
              <RankBars
                label="New followers by age"
                color={colors.accent}
                rows={ages.map((a) => ({
                  label: a.label,
                  value: a.newFollowers ?? 0,
                  shown: int(a.newFollowers),
                  sub: cost(a) !== null ? `${money(cost(a))} each` : undefined,
                }))}
              />
            </div>
          </Card>
        )}
        {men && (
          <Card>
            <p className="text-sm font-semibold">Men and women</p>
            <p className="mt-2 text-3xl font-semibold">{pct((men.newFollowers ?? 0) / gFollow, 0)}</p>
            <p className="text-sm text-ink2">of the new followers from the ads were men, from {pct(men.spend / gSpend, 0)} of the spend.</p>
            <div className="mt-3">
              <SegBar
                label="New followers from the ads, men and women"
                parts={genders.map((g) => ({
                  label: /^m/i.test(g.label) ? 'Men' : /^f|^w/i.test(g.label) ? 'Women' : g.label,
                  value: g.newFollowers ?? 0,
                  color: /^m/i.test(g.label) ? colors.loc[0] : /^f|^w/i.test(g.label) ? colors.loc[2] : colors.mutedMark,
                  text: /^m/i.test(g.label) ? '#fff' : undefined,
                }))}
              />
            </div>
            {genders
              .filter((g) => g !== men)
              .map((g) => (
                <p key={g.label} className="mt-2 text-sm text-ink2">
                  {/^f/i.test(g.label) ? 'Women' : g.label}: {int(g.newFollowers)} new followers, {money(cost(g))} each
                  {men && cost(men) !== null && cost(g)! < cost(men)! ? ', cheaper than men' : ''}.
                </p>
              ))}
          </Card>
        )}
      </div>
    </Section>
  );
}

/** Spend and followers by placement (Facebook Feed, Instagram Reels, …). Admin only. */
export function PlacementsCard({ f, colors }: { f: FollowerCampaign; colors: Colors }) {
  const placements = f.placements ?? [];
  if (!placements.length) return null;
  const cost = followCost;
  const pSpend = placements.reduce((n, r) => n + r.spend, 0) || 1;
  // The cheapest follows among placements with a real share of the budget.
  const cheapest = [...placements].filter((r) => r.spend >= pSpend * 0.05 && cost(r) !== null).sort((a, b) => cost(a)! - cost(b)!)[0];
  return (
    <Card>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-semibold">Placements</p>
        {cheapest && (
          <p className="text-xs text-ink2">
            Cheapest followers: <strong className="text-ink">{cheapest.label}</strong>, {money(cost(cheapest))} each
          </p>
        )}
      </div>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="py-1.5 pr-3 font-semibold">Placement</th>
              <th className="py-1.5 pr-3 text-right font-semibold sm:w-[30%] sm:text-left">Spend</th>
              <th className="hidden py-1.5 pr-3 text-right font-semibold sm:table-cell">Visits</th>
              <th className="py-1.5 pr-3 text-right font-semibold">Followers</th>
              <th className="py-1.5 text-right font-semibold">Cost per follower</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {placements.map((r) => (
              <tr key={r.label} className={cx(r === cheapest && 'font-semibold')}>
                <td className="py-2 pr-3">{r.label}</td>
                <td className="py-2 pr-3">
                  <span className="flex items-center justify-end gap-2 sm:justify-start">
                    <span className="hidden h-2.5 flex-1 sm:block">
                      <span className="block h-full rounded-r-[4px]" style={{ width: `${(r.spend / pSpend) * 100}%`, background: colors.loc[0] }} />
                    </span>
                    <span className="tabular text-right sm:w-20">{money(r.spend, 0)}</span>
                  </span>
                </td>
                <td className="tabular hidden py-2 pr-3 text-right sm:table-cell">{int(r.visits)}</td>
                <td className="tabular py-2 pr-3 text-right">{int(r.newFollowers)}</td>
                <td className="tabular py-2 text-right">{money(cost(r))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-muted">
        Followers per placement are what Ads Manager ties to it: Instagram follows + Facebook likes (not Facebook follows), so they add up to less than all the follows
        from the ads.
      </p>
    </Card>
  );
}
