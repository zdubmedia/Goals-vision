// Part 1 of the follower dashboard: what the ad money bought.

import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fileUrl } from '../../api';
import { fmtDate, fmtRange, type ISODate } from '../../lib/dates';
import type { summarizeFollowers } from '../../lib/followers';
import { compact, int, money, pct } from '../../lib/format';
import type { AdBreakdownRow, AdPhase, FollowerAd, FollowerCampaign } from '../../lib/types';
import { Carousel } from '../../ui/Carousel';
import { Icon } from '../../ui/Icon';
import { Badge, Card, cx, InfoTip, Modal, Section } from '../../ui/ui';
import type { SectionProps } from '../Dashboard';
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

/** The day a phase starts, from its label ("Nov 18-30 (…)") and the campaign's month. */
function phaseStart(ph: AdPhase, f: FollowerCampaign): ISODate | null {
  const d = /(\d{1,2})/.exec(ph.label.replace(/^[^\d]*/, ''))?.[1];
  return d ? `${f.start.slice(0, 8)}${d.padStart(2, '0')}` : null;
}

/** The name PMT sees for an ad, from its Ads Manager name. */
function adName(f: FollowerCampaign, meta: string): string {
  return f.ads.find((a) => (a.metaName ?? a.name).toLowerCase() === meta.toLowerCase())?.name ?? meta;
}

// ---------- The month in one look ----------

export function Overview({ f, s, short, leadsTotal, hot }: { f: FollowerCampaign; s: Summary; short: string; leadsTotal: number | null; hot: number | null }) {
  const month = wholeMonth(f);
  const net = s.unfollows !== null ? s.netFollows : s.newFollows;
  const [all, setAll] = useState(false);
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
              {s.unfollows !== null ? 'New followers (net)' : 'New followers'} <InfoTip term="netFollowers" />
            </p>
            <p className="mt-1 text-6xl font-semibold leading-none tracking-tight text-white sm:text-7xl">+{int(net)}</p>
            {s.growth !== null && (
              <p className="mt-2 text-sm text-white/80">
                up {pct(s.growth, 0)} in {s.days} days
              </p>
            )}
          </div>
          <div className="max-w-xl space-y-2">
            <p className="text-lg leading-snug text-white/90 sm:text-xl">
              For <strong className="text-white">{money(s.spend)}</strong> in follower ads, {short} grew from <strong className="text-white">{int(s.startTotal)}</strong>{' '}
              to <strong className="text-white">{int(s.nowTotal)}</strong> followers. That's <strong className="text-gold">{money(s.costPerFollower)}</strong> per new
              follower.
            </p>
            {s.previous?.timesBetter && s.previous.timesBetter >= 1.5 && (
              <p className="text-sm text-white/80">
                {s.previous.label} cost about {money(s.previous.costPerFollower)} per new follower, so this is about{' '}
                <strong className="text-white">{Math.round(s.previous.timesBetter)} times</strong> more efficient.
              </p>
            )}
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="Spent on follower ads" term="spend" value={money(s.spend)} note={`${money(s.spend / s.days)} a day`} />
        <Stat
          label="People who saw the ads"
          term="reach"
          value={s.adReach !== null ? compact(s.adReach) : compact(s.adViews)}
          note={s.adReach !== null ? `${compact(s.adViews)} ad views${s.frequency ? `, about ${s.frequency.toFixed(1)} per person` : ''}` : 'Times the ads were seen'}
        />
        <Stat label="Visits to the pages" term="adVisits" value={int(s.profileVisits)} note={s.costPerVisit !== null ? `${money(s.costPerVisit)} each` : undefined} />
        <Stat
          label="Link clicks"
          term="linkClicks"
          value={s.linkClicks !== null ? int(s.linkClicks) : '—'}
          note={s.linkCtr !== null ? `${pct(s.linkCtr, 2)} click-through rate${s.costPerClick !== null ? ` · ${money(s.costPerClick)} each` : ''}` : undefined}
        />
        <Stat
          label="New follows"
          term="newFollowers"
          value={int(s.newFollows)}
          note={f.pages.map((p) => `${p.platform === 'instagram' ? 'Instagram' : 'Facebook'} ${int(p.follows)}`).join(' · ')}
        />
        <Stat
          label="Cost per new follower"
          term="costPerFollower"
          value={money(s.costPerFollower)}
          note={s.previous ? `${s.previous.label}: ${money(s.previous.costPerFollower)}` : 'Ad spend ÷ every new follow'}
        />
        <Stat
          label="Follows credited to the ads"
          term="adFollows"
          value={int(s.adFollows)}
          note={[
            s.creditedShare !== null ? `${pct(s.creditedShare, 0)} of new follows` : null,
            s.costPerAdFollower !== null ? `${money(s.costPerAdFollower)} each` : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        />
        <Stat
          label="Asked about a class"
          term="interested"
          value={leadsTotal !== null ? int(leadsTotal) : s.messagers !== null ? int(s.messagers) : '—'}
          note={hot ? `${hot} ready to sign up` : leadsTotal === null ? 'People who messaged' : undefined}
        />
      </div>

      <Journey s={s} leadsTotal={leadsTotal} />

      <div className="mt-4">
        <button
          type="button"
          aria-expanded={all}
          onClick={() => setAll(!all)}
          className="focus-ring inline-flex items-center gap-1 rounded text-sm font-semibold text-accentink hover:underline"
        >
          <Icon name="chevron" className={cx('h-4 w-4 transition', !all && '-rotate-90')} />
          {all ? 'Hide' : 'See'} every ad number
        </button>
        {all && <AllNumbers s={s} />}
      </div>
    </Section>
  );
}

/** Ad → visit → follow → asked about a class, with the rate between each step. */
function Journey({ s, leadsTotal }: { s: Summary; leadsTotal: number | null }) {
  const steps = [
    { label: 'Saw an ad', value: s.adReach },
    { label: 'Visited the pages', value: s.profileVisits },
    { label: 'Followed PMT', value: s.newFollows },
    { label: 'Asked about a class', value: leadsTotal },
  ].filter((x): x is { label: string; value: number } => x.value !== null && x.value !== undefined);
  if (steps.length < 3) return null;
  return (
    <Card className="mt-4">
      <p className="text-sm font-semibold text-ink2">From an ad to a future student</p>
      <ol className="mt-3 grid grid-cols-2 gap-3 sm:flex sm:items-stretch sm:gap-0">
        {steps.map((st, i) => (
          <li key={st.label} className="flex items-center sm:flex-1">
            {i > 0 && (
              <span className="hidden flex-col items-center px-2 text-[11px] text-muted sm:flex" aria-hidden>
                <Icon name="chevron" className="h-4 w-4 -rotate-90" />
                {pct(st.value / steps[i - 1].value, 1)}
              </span>
            )}
            <div className="w-full rounded-lg bg-surface2 px-3 py-3">
              <p className="text-2xl font-semibold leading-none">{compact(st.value)}</p>
              <p className="mt-1 text-xs text-ink2">{st.label}</p>
              {i > 0 && <p className="mt-0.5 text-[11px] text-muted sm:hidden">{pct(st.value / steps[i - 1].value, 1)} of the step before</p>}
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-xs text-muted">Each follower is now someone PMT can keep reaching, for free, until they're ready to book.</p>
    </Card>
  );
}

function AllNumbers({ s }: { s: Summary }) {
  const n = (v: number | null, f: (x: number) => string) => (v === null ? '—' : f(v));
  return (
    <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-3">
      <Card>
        <p className="text-sm font-semibold">Reach</p>
        <dl className="mt-1">
          <Fact label="Spent" term="spend" value={money(s.spend)} />
          <Fact label="People reached" term="reach" value={n(s.adReach, int)} />
          <Fact label="Ad views (impressions)" term="impressions" value={int(s.adViews)} />
          <Fact label="Times seen per person" term="frequency" value={n(s.frequency, (x) => x.toFixed(2))} />
          <Fact label="Cost per 1,000 views" term="cpm" value={n(s.cpm, (x) => money(x))} />
        </dl>
      </Card>
      <Card>
        <p className="text-sm font-semibold">Clicks and visits</p>
        <dl className="mt-1">
          <Fact label="Visits to the pages" term="adVisits" value={int(s.profileVisits)} />
          <Fact label="Cost per visit" term="costPerVisit" value={n(s.costPerVisit, (x) => money(x))} />
          <Fact label="Link clicks" term="linkClicks" value={n(s.linkClicks, int)} />
          <Fact label="Link click-through rate" term="linkCtr" value={n(s.linkCtr, (x) => pct(x, 2))} />
          <Fact label="Cost per link click" term="cpc" value={n(s.costPerClick, (x) => money(x))} />
          <Fact label="All clicks" term="clicksAll" value={n(s.clicksAll, int)} />
          <Fact label="All-click rate" term="ctrAll" value={n(s.ctrAll, (x) => pct(x, 2))} />
        </dl>
      </Card>
      <Card>
        <p className="text-sm font-semibold">Engagement and follows</p>
        <dl className="mt-1">
          <Fact label="Likes, comments, shares and clicks on the ads" term="postEngagements" value={n(s.engagements, int)} />
          <Fact label="Follows credited to the ads" term="adFollows" value={int(s.adFollows)} />
          <Fact label="Cost per credited follow" value={n(s.costPerAdFollower, (x) => money(x))} />
          {(s.igFollows !== null || s.fbLikes !== null) && (
            <Fact
              label="Ads Manager's stricter count"
              value={int((s.igFollows ?? 0) + (s.fbLikes ?? 0))}
              note={`${int(s.igFollows)} Instagram follows · ${int(s.fbLikes)} Facebook likes`}
            />
          )}
          <Fact label="All new follows (any source)" term="newFollowers" value={int(s.newFollows)} />
          <Fact label="Cost per new follower" term="costPerFollower" value={n(s.costPerFollower, (x) => money(x))} />
        </dl>
      </Card>
    </div>
  );
}

// ---------- The ads ----------

export function AdsSection({ f, colors, access }: { f: FollowerCampaign; colors: Colors; access: SectionProps['access'] }) {
  const [open, setOpen] = useState<FollowerAd | null>(null);
  const ads = [...f.ads].sort((a, b) => b.spend - a.spend);
  if (!ads.length) return null;
  const totalSpend = ads.reduce((n, a) => n + a.spend, 0) || 1;
  const byFollows = [...ads].sort((a, b) => b.follows - a.follows);
  const slides = (a: FollowerAd) =>
    (a.imageKeys ?? []).flatMap((k, i) => {
      const src = fileUrl(k, access);
      return src ? [{ src, alt: `${a.name}, image ${i + 1}` }] : [];
    });
  const credited = ads.some((a) => a.igFollows != null && a.follows !== a.igFollows);

  return (
    <Section id="f-ads" title="The ads" subtitle={`${ads.length} ads ran. Meta moves the budget toward the ads that work, and the ones that didn't were paused.`}>
      <Card>
        <p className="text-sm font-semibold text-ink2">Follows credited to each ad</p>
        <div className="mt-3">
          <RankBars
            label="Follows credited to each ad"
            color={colors.accent}
            rows={byFollows.map((a) => ({
              label: a.name,
              value: a.follows,
              shown: int(a.follows),
              sub: `${money(a.spend)} · ${a.follows ? `${money(a.spend / a.follows)} per follow` : 'no follows'}`,
            }))}
          />
        </div>
        <p className="mt-3 text-xs text-muted">
          {credited ? 'Facebook and Instagram follows Meta ties to each ad.' : 'Instagram follows Meta ties to each ad.'} People who follow later aren't counted, so each
          ad's real effect is a bit bigger.
        </p>
      </Card>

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
                  className="focus-ring relative aspect-square w-full shrink-0 overflow-hidden rounded-lg bg-surface2 sm:h-32 sm:w-32"
                  aria-label={`See the ${a.name} ad`}
                >
                  <img src={pics[0].src} alt="" className="h-full w-full object-cover" loading="lazy" />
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
                  <div>
                    <dt className="text-xs text-muted">Follows</dt>
                    <dd className="font-semibold">
                      {int(a.follows)} {a.follows ? <span className="font-normal text-muted">({money(a.spend / a.follows)} each)</span> : null}
                    </dd>
                  </div>
                </dl>
                {a.profileVisits > 0 && (
                  <p className="mt-2 text-xs text-ink2">
                    <strong className="font-semibold text-ink">{((a.follows / a.profileVisits) * 100).toFixed(1)}</strong> follows for every 100 visits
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
      title="What we tested"
      subtitle="New images go up against the current winner. Meta shifts the budget to whatever turns visits into follows best."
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

// ---------- Where the ads ran, and who saw them ----------

export function WhereAdsSection({ f, colors }: { f: FollowerCampaign; colors: Colors }) {
  const placements = f.placements ?? [];
  const platforms = f.platformSplit ?? [];
  const ages = f.ageBands ?? [];
  const genders = f.genders ?? [];
  if (!placements.length && !platforms.length && !ages.length) return null;
  const totalSpend = (rows: AdBreakdownRow[]) => rows.reduce((n, r) => n + r.spend, 0) || 1;
  const cost = (r: AdBreakdownRow) => (r.newFollowers ? r.spend / r.newFollowers : null);
  const pSpend = totalSpend(placements);
  // The cheapest follows among placements with a real share of the budget.
  const cheapest = [...placements].filter((r) => r.spend >= pSpend * 0.05 && cost(r) !== null).sort((a, b) => cost(a)! - cost(b)!)[0];
  const gSpend = totalSpend(genders);
  const gFollow = genders.reduce((n, r) => n + (r.newFollowers ?? 0), 0) || 1;
  const men = genders.find((g) => /^m/i.test(g.label));

  return (
    <Section
      id="f-placements"
      title="Where the ads ran, and who saw them"
      subtitle="Ads only run to people near PMT's ranges. Meta places them wherever they get the most visits for the money."
    >
      {platforms.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {platforms.map((p) => (
            <Card key={p.label}>
              <p className="font-semibold">{p.label} placements</p>
              <dl className="mt-2 grid grid-cols-3 gap-3 text-sm">
                <div>
                  <dt className="text-xs text-muted">Share of spend</dt>
                  <dd className="text-xl font-semibold">{pct(p.spend / totalSpend(platforms), 0)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">New followers</dt>
                  <dd className="text-xl font-semibold">{int(p.newFollowers)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Cost each</dt>
                  <dd className="text-xl font-semibold">{money(cost(p))}</dd>
                </div>
              </dl>
            </Card>
          ))}
        </div>
      )}

      {placements.length > 0 && (
        <Card className="mt-4">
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
                  <th className="py-1.5 pr-3 text-right font-semibold">New followers</th>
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
            Followers here are the ones Meta can tie to a placement (Instagram follows + Facebook likes), so they add up to less than all new follows.
          </p>
        </Card>
      )}

      {(ages.length > 0 || genders.length > 0) && (
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.4fr),minmax(0,1fr)] lg:items-start">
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
      )}
    </Section>
  );
}
