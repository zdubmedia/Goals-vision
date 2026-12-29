// Part 2 of the follower dashboard: what the ads and the daily content did for the pages.

import { useMemo } from 'react';
import { CartesianGrid, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { addDays, daysBetween, fmtDate, fmtRange, isISODate } from '../../lib/dates';
import { monthLabel } from '../../lib/followerReport';
import { comparedWith } from '../../lib/followerMonths';
import { PLATFORM_LABEL, type summarizeFollowers } from '../../lib/followers';
import { compact, int, money, pct } from '../../lib/format';
import type { TermKey } from '../../lib/glossary';
import type { FollowerCampaign, FollowerPage, Lead, PageMetric, Platform } from '../../lib/types';
import { Icon } from '../../ui/Icon';
import { Badge, Card, cx, Delta, Section } from '../../ui/ui';
import type { SectionProps } from '../Dashboard';
import { sanitize } from '../sections/Insights';
import { RankBars, SegBar, Stat } from './bits';

type Summary = ReturnType<typeof summarizeFollowers>;
type Colors = SectionProps['colors'];

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthName = (d: string) => MONTH_NAMES[Number(d.slice(5, 7)) - 1];

/** The month before this one, when the dashboard kept it, and how many days each covers (to compare day for day). */
function prevMonthOf(f: FollowerCampaign) {
  const prev = f.pastMonths?.[f.pastMonths.length - 1];
  return prev
    ? { f: prev, days: Math.max(1, daysBetween(prev.start, prev.asOf)), name: monthName(prev.start), nowDays: Math.max(1, daysBetween(f.start, f.asOf)) }
    : null;
}

/** Meta compares with the same number of days just before the report: "the 27 days before", "the 57 days before". */
const metaVs = comparedWith;

/** Change against the month before, day for day: (this ÷ its days) ÷ (that ÷ its days) − 1. */
function perDayChange(now: number, prevValue: number | null | undefined, pm: NonNullable<ReturnType<typeof prevMonthOf>>) {
  return prevValue ? now / pm.nowDays / (prevValue / pm.days) - 1 : null;
}

const byPlatform = (pages: FollowerPage[]) => [...pages].sort((a, b) => (a.platform === 'instagram' ? -1 : b.platform === 'instagram' ? 1 : 0));
const platColor = (p: Platform, colors: Colors) => (p === 'instagram' ? colors.accent : colors.loc[0]);

// ---------- Follower growth ----------

export function GrowthSection({ f, s, colors, short }: { f: FollowerCampaign; s: Summary; colors: Colors; short: string }) {
  const pages = byPlatform(f.pages);
  return (
    <Section
      id="f-growth"
      title="Follower growth"
      subtitle={`Followers on ${fmtDate(f.start)} and on ${fmtDate(f.countedOn ?? f.asOf)}, and new follows from any source.`}
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {pages.map((p) => (
          <PageCard key={p.platform} p={p} color={platColor(p.platform, colors)} prev={prevMonthOf(f)} vsMeta={metaVs(f)} />
        ))}
      </div>
      {s.sinceBeforeAds && (
        <p className="mt-3 text-sm text-ink2">
          Before any ads, {short} had about <strong className="text-ink">{int(s.sinceBeforeAds.total)}</strong> followers. Now it's{' '}
          <strong className="text-ink">{int(s.nowTotal)}</strong>, up <strong className="text-ink">{pct(s.sinceBeforeAds.growth, 0)}</strong>.
        </p>
      )}
      {(f.daily?.length ?? 0) >= 3 ? <FollowsPerDay f={f} colors={colors} /> : <GrowthChart f={f} colors={colors} />}
    </Section>
  );
}

function PageCard({ p, color, prev, vsMeta }: { p: FollowerPage; color: string; prev: ReturnType<typeof prevMonthOf>; vsMeta: string }) {
  const gained = p.nowFollowers - p.startFollowers;
  // Meta's own change when the report has it, else day for day against the month before.
  const fromPrev = prev ? perDayChange(p.follows, prev.f.pages.find((x) => x.platform === p.platform)?.follows, prev) : null;
  const change = p.change?.follows ?? fromPrev;
  const vs = p.change?.follows !== undefined ? vsMeta : `${prev?.name}, per day`;
  return (
    <Card>
      <p className="flex items-center gap-2 font-semibold">
        <span aria-hidden className="h-3 w-3 rounded-full" style={{ background: color }} /> {PLATFORM_LABEL[p.platform]}
      </p>
      <div className="mt-3 flex items-end gap-3">
        <p className="tabular text-xl text-ink2">{int(p.startFollowers)}</p>
        <Icon name="chevron" className="mb-1.5 h-5 w-5 -rotate-90 text-muted" />
        <p className="tabular text-4xl font-semibold leading-none">{int(p.nowFollowers)}</p>
        <span className="mb-1 text-sm font-semibold text-goodink">
          {gained >= 0 ? '+' : '−'}
          {int(Math.abs(gained))}
        </span>
      </div>
      <p className="mt-1 text-xs text-muted">
        {int(p.follows)} new follow{p.follows === 1 ? '' : 's'}
        {p.unfollows === null ? '' : p.unfollows > 0 ? `, ${int(p.unfollows)} unfollowed` : ', nobody unfollowed'}
      </p>
      {change !== null && change !== undefined && (
        <p className="mt-2">
          <Delta value={change} vs={vs} />
        </p>
      )}
    </Card>
  );
}

function FollowsPerDay({ f, colors }: { f: FollowerCampaign; colors: Colors }) {
  // From the no-ads stretch (or a month before the campaign) to the latest day.
  const from = f.baseline?.start ?? addDays(f.start, -31);
  const data = (f.daily ?? []).filter((d) => d.date >= from && d.date <= f.asOf);
  const last = data[data.length - 1]?.date;
  const inData = (d: string) => data.find((x) => x.date >= d)?.date;
  return (
    <Card className="mt-4">
      <p className="text-sm font-semibold text-ink2">New follows per day</p>
      <div className="mt-2 h-56">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 16, right: 12, left: -18, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={colors.grid} />
            {(f.adPeriods ?? [])
              .filter((p) => p.end >= from && p.start <= f.asOf)
              .map((p) => (
                <ReferenceArea key={p.start} x1={inData(p.start)} x2={data.filter((d) => d.date <= p.end).pop()?.date} fill={colors.mutedMark} fillOpacity={0.25} />
              ))}
            {last && last >= f.start && <ReferenceArea x1={data.find((d) => d.date >= f.start)?.date} x2={last} fill={colors.accentSoft} fillOpacity={0.9} />}
            <XAxis dataKey="date" tickFormatter={(d) => fmtDate(d)} stroke={colors.axis} fontSize={11} tickLine={false} minTickGap={20} />
            <YAxis stroke={colors.axis} fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
            <Tooltip labelFormatter={(d: string) => fmtDate(d, true)} formatter={(v: number, k: string) => [int(v), k === 'instagram' ? 'Instagram' : 'Facebook']} />
            <Line type="monotone" dataKey="instagram" stroke={colors.accent} strokeWidth={2} dot={false} isAnimationActive={false} />
            <Line type="monotone" dataKey="facebook" stroke={colors.loc[0]} strokeWidth={2} dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-1 flex flex-wrap gap-4 text-xs text-ink2">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4" style={{ background: colors.accent }} /> Instagram
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4" style={{ background: colors.loc[0] }} /> Facebook
        </span>
        {(f.adPeriods ?? [])
          .filter((p) => p.end >= from && p.start <= f.asOf)
          .map((p) => (
            <span key={p.start} className="inline-flex items-center gap-1.5">
              <span className="inline-block h-3 w-4 rounded-sm" style={{ background: colors.mutedMark, opacity: 0.4 }} /> {p.label}
            </span>
          ))}
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-3 w-4 rounded-sm" style={{ background: colors.accentSoft }} /> {monthLabel(f.start)}
        </span>
      </div>
      <p className="mt-2 text-xs text-muted">New follows from any source, not only the ads.</p>
    </Card>
  );
}

function GrowthChart({ f, colors }: { f: FollowerCampaign; colors: Colors }) {
  const data = useMemo(() => [...f.history].sort((a, b) => (a.date < b.date ? -1 : 1)), [f.history]);
  // Two points only make a straight line; the cards above already say it.
  if (data.length < 3) return null;
  return (
    <Card className="mt-4">
      <p className="text-sm font-semibold text-ink2">Followers over time</p>
      <div className="mt-2 h-56">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={colors.grid} />
            <XAxis dataKey="date" tickFormatter={(d) => fmtDate(d)} stroke={colors.axis} fontSize={11} tickLine={false} minTickGap={16} />
            <YAxis stroke={colors.axis} fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} domain={['dataMin - 20', 'dataMax + 20']} />
            <Tooltip labelFormatter={(d: string) => fmtDate(d, true)} formatter={(v: number, k: string) => [int(v), k === 'instagram' ? 'Instagram' : 'Facebook']} />
            <Line type="monotone" dataKey="instagram" stroke={colors.accent} strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
            <Line type="monotone" dataKey="facebook" stroke={colors.loc[0]} strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

// ---------- Reach and engagement ----------

const REACH_ROWS: { key: PageMetric; label: string; term?: TermKey; get: (p: FollowerPage) => number | null | undefined }[] = [
  { key: 'views', label: 'Views', get: (p) => p.views },
  { key: 'reach', label: 'People reached', term: 'reach', get: (p) => p.reach },
  { key: 'interactions', label: 'Engagement', term: 'interactions', get: (p) => p.interactions },
  { key: 'visits', label: 'Profile and Page visits', term: 'profileVisits', get: (p) => p.visits },
  { key: 'linkClicks', label: 'Link clicks', term: 'linkTaps', get: (p) => p.linkClicks },
  { key: 'messagers', label: 'People who messaged', term: 'messagers', get: (p) => p.messagers },
  { key: 'viewsOrganic', label: 'Views of the posts (not the ads)', get: (p) => p.viewsOrganic },
];

/**
 * Both pages together, and the change: Meta's own against the same number of days before (rebuilt from each page's change) when the
 * report has it, else day for day against the month before that the dashboard kept.
 */
function combined(pages: FollowerPage[], row: (typeof REACH_ROWS)[number], prev: ReturnType<typeof prevMonthOf>) {
  const vals = pages.map((p) => ({ now: row.get(p), ch: p.change?.[row.key] }));
  const known = vals.filter((v): v is { now: number; ch: number | undefined } => v.now !== null && v.now !== undefined);
  if (!known.length) return null;
  const now = known.reduce((n, v) => n + v.now, 0);
  const withChange = known.filter((v): v is { now: number; ch: number } => v.ch !== undefined && v.ch > -1);
  const before = withChange.reduce((n, v) => n + v.now / (1 + v.ch), 0);
  const nowWithChange = withChange.reduce((n, v) => n + v.now, 0);
  if (withChange.length === known.length && before > 0) return { now, change: nowWithChange / before - 1, basis: 'meta' as const };
  if (prev) {
    const prevVals = prev.f.pages.filter((p) => pages.some((x) => x.platform === p.platform && row.get(x) != null)).map((p) => row.get(p));
    const prevNow = prevVals.every((v) => v != null) ? prevVals.reduce<number>((n, v) => n + (v as number), 0) : null;
    return { now, change: perDayChange(now, prevNow, prev), basis: 'month' as const };
  }
  return { now, change: null, basis: null };
}

export function ReachSection({ f, short, colors }: { f: FollowerCampaign; short: string; colors: Colors }) {
  const pages = byPlatform(f.pages);
  const prev = prevMonthOf(f);
  const rows = REACH_ROWS.map((r) => ({ ...r, total: combined(pages, r, prev) })).filter((r) => r.total && r.total.now > 0);
  if (rows.length < 2) return null;
  const hasChange = rows.some((r) => r.total!.change !== null && r.total!.basis === 'meta');
  const monthChange = rows.some((r) => r.total!.change !== null && r.total!.basis === 'month');
  return (
    <Section
      id="f-reach"
      title="Reach and engagement"
      subtitle={`Everything that happened on ${short}'s Instagram and Facebook, ${fmtRange({ start: f.start, end: f.asOf }, false)}: the ads plus the daily posts, reels and stories.`}
    >
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        {rows.map((r) => (
          <Stat
            key={r.key}
            label={r.label}
            term={r.term}
            value={compact(r.total!.now)}
            delta={r.total!.change !== null ? <Delta value={r.total!.change} vs={r.total!.basis === 'meta' ? metaVs(f) : `${prev?.name}, per day`} /> : undefined}
            note={pages
              .filter((p) => r.get(p) != null)
              .map((p) => `${PLATFORM_LABEL[p.platform]} ${compact(r.get(p))}`)
              .join(' · ')}
          />
        ))}
      </div>
      <NewPeopleCard pages={pages} short={short} colors={colors} />
      {monthChange && prev && (
        <p className="mt-3 text-xs text-muted">
          Changes compare day for day with {prev.name}: this report covers {prev.nowDays} days and {prev.name} {prev.days}, so totals alone wouldn't be fair.
        </p>
      )}
      {hasChange && (
        <p className="mt-3 text-xs text-muted">
          Changes are Meta's own, against {metaVs(f)}. Those days already had {f.previous ? `the ${f.previous.label}` : 'some ads'} running, so the jump from no ads at
          all is even bigger.
        </p>
      )}
    </Section>
  );
}

/** How much of what was seen came from people who don't follow yet: the audience the follower ads turn into followers. */
function NewPeopleCard({ pages, short, colors }: { pages: FollowerPage[]; short: string; colors: Colors }) {
  const rows = pages.filter((p) => p.fromNonFollowers?.views != null);
  if (!rows.length) return null;
  const share = (p: FollowerPage) => Math.round(p.fromNonFollowers!.views! * 100);
  const fb = pages.find((p) => p.platform === 'facebook')?.fromNonFollowers?.interactions;
  return (
    <Card className="mt-4">
      <p className="text-sm font-semibold">Reaching new people</p>
      <p className="mt-1 text-sm text-ink2">
        Most of the people seeing {short}'s posts and ads don't follow {short} yet:{' '}
        {rows.map((p, i) => (
          <span key={p.platform}>
            {i > 0 && (i === rows.length - 1 ? ' and ' : ', ')}
            <strong className="text-ink">{share(p)}%</strong> of {PLATFORM_LABEL[p.platform]} views
          </span>
        ))}
        . They're the audience the follower ads turn into followers.
      </p>
      <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {rows.map((p) => (
          <div key={p.platform}>
            <p className="mb-1.5 text-xs font-semibold text-ink2">{PLATFORM_LABEL[p.platform]} views</p>
            <SegBar
              label={`${PLATFORM_LABEL[p.platform]} views, by people who follow ${short} and people who don't yet`}
              unit="%"
              parts={[
                { label: `Don't follow yet`, value: share(p), color: colors.accent },
                { label: 'Followers', value: 100 - share(p), color: colors.mutedMark, text: colors.ink },
              ]}
            />
          </div>
        ))}
      </div>
      {fb != null && (
        <p className="mt-3 text-xs text-muted">On Facebook, {Math.round(fb * 100)}% of the likes, comments and shares also came from people who don't follow yet.</p>
      )}
    </Card>
  );
}

// ---------- What we posted ----------

export function ContentSection({ f, colors, short }: { f: FollowerCampaign; colors: Colors; short: string }) {
  const c = f.content;
  if (!c) return null;
  const posts = c.feedPosts ?? (c.reels ?? 0) + (c.carousels ?? 0) + (c.photos ?? 0);
  const reactions = [c.likes, c.comments, c.shares, c.saves].reduce<number>((n, v) => n + (v ?? 0), 0);
  const kinds = [
    { label: 'Reels', value: c.reels ?? 0, color: colors.accent },
    { label: 'Carousels', value: c.carousels ?? 0, color: colors.loc[0], text: '#fff' },
    { label: 'Photos', value: c.photos ?? 0, color: colors.loc[2] },
  ].filter((k) => k.value > 0);
  const top = c.top.filter((t) => t.views !== null).slice(0, 6);
  const video = byPlatform(f.pages).filter((p) => p.watchMinutes != null || p.threeSecondViews != null);
  const days = Math.max(1, Math.round((Date.parse(f.asOf) - Date.parse(f.start)) / 86_400_000) + 1);
  return (
    <Section
      id="f-content"
      title="What we posted"
      subtitle={`The ads bring people in. Daily content gives them a reason to stay, and to trust ${short} when they're ready to ride.`}
    >
      <div className={cx('grid grid-cols-2 gap-3 sm:gap-4', video.length ? 'lg:grid-cols-3' : 'lg:grid-cols-4')}>
        <Stat label="Posts and reels" value={int(posts)} note={`About ${(posts / days).toFixed(1)} a day`} />
        <Stat label="Reels" value={int(c.reels)} note="Short videos, the format Instagram and Facebook push the most" />
        <Stat label="Stories" value={int(c.stories)} note={c.stories ? `About ${(c.stories / days).toFixed(1)} a day` : undefined} />
        <Stat
          label="Reactions to the posts"
          value={int(reactions)}
          note={`${int(c.likes)} likes · ${int(c.comments)} comments · ${int(c.shares)} shares · ${int(c.saves)} saves`}
        />
        {video.map((p) =>
          p.watchMinutes != null ? (
            <Stat
              key={`${p.platform}-watch`}
              label="Time spent watching the videos"
              value={`${Math.floor(p.watchMinutes / 60)}h ${p.watchMinutes % 60}m`}
              delta={p.change?.watchMinutes !== undefined ? <Delta value={p.change.watchMinutes} vs={metaVs(f)} /> : undefined}
              note={PLATFORM_LABEL[p.platform]}
            />
          ) : null,
        )}
        {video.map((p) =>
          p.threeSecondViews != null ? (
            <Stat
              key={`${p.platform}-3s`}
              label="Video views of 3 seconds or more"
              value={compact(p.threeSecondViews)}
              delta={p.change?.threeSecondViews !== undefined ? <Delta value={p.change.threeSecondViews} vs={metaVs(f)} /> : undefined}
              note={PLATFORM_LABEL[p.platform]}
            />
          ) : null,
        )}
      </div>
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr),minmax(0,1.4fr)] lg:items-start">
        {kinds.length > 1 && (
          <Card>
            <p className="text-sm font-semibold">The {int(posts)} posts</p>
            <div className="mt-3">
              <SegBar label="Posts by type" parts={kinds} />
            </div>
            {c.onFacebook !== null && c.onInstagram !== null && (
              <p className="mt-4 text-sm text-ink2">
                {int(c.onInstagram)} went out on Instagram and {int(c.onFacebook)} on Facebook{c.both ? `, ${int(c.both)} of them on both` : ''}.
              </p>
            )}
            <p className="mt-2 text-xs text-muted">Stories aren't in this count. They disappear after a day, so they're counted on their own.</p>
          </Card>
        )}
        {top.length > 0 && (
          <Card>
            <p className="text-sm font-semibold">Most-watched posts</p>
            <div className="mt-3">
              <RankBars
                label="Most-watched posts, by views"
                color={colors.accent}
                rows={top.map((t) => ({
                  label: t.title,
                  value: t.views ?? 0,
                  shown: compact(t.views),
                  sub: [t.type, fmtDate(t.date.slice(0, 10)), t.interactions !== null ? `${int(t.interactions)} likes, comments and shares` : null]
                    .filter(Boolean)
                    .join(' · '),
                }))}
              />
            </div>
          </Card>
        )}
      </div>
    </Section>
  );
}

// ---------- People reaching out ----------

const TEMPERATURE: Record<string, { label: string; tone: 'accent' | 'gold' | 'neutral' }> = {
  Hot: { label: 'Ready to sign up', tone: 'accent' },
  Warm: { label: 'Interested', tone: 'gold' },
  Early: { label: 'Just looking', tone: 'neutral' },
};
const tempOf = (t: string) => TEMPERATURE[t] ?? { label: t, tone: 'neutral' as const };

export function LeadsSection({ f, s, colors, short, admin }: { f: FollowerCampaign; s: Summary; colors: Colors; short: string; admin: boolean }) {
  const leads = f.leads;
  if (!leads && !f.questions.length && s.messagers === null) return null;
  if (!leads) return <OldMessages f={f} s={s} short={short} />;
  const segColor: Record<string, { color: string; text?: string }> = {
    Hot: { color: colors.accent },
    Warm: { color: colors.loc[2] },
    Early: { color: colors.mutedMark, text: colors.ink },
  };
  const temps = Object.entries(leads.byTemperature).map(([k, v]) => ({
    label: tempOf(k).label,
    value: v,
    ...(segColor[k] ?? { color: colors.mutedMark, text: colors.ink }),
  }));
  const groups = ['Hot', 'Warm', 'Early', ...new Set(leads.people.map((l) => l.temperature))]
    .filter((t, i, all) => all.indexOf(t) === i)
    .map((t) => ({ t, people: leads.people.filter((l) => l.temperature === t) }))
    .filter((g) => g.people.length);
  return (
    <Section
      id="f-messages"
      title="People reaching out"
      subtitle="Every message and comment in the month, sorted by why people reached out, and everyone who asked about a class by name."
    >
      {leads.kinds && leads.kinds.length > 1 && <KindsCard kinds={leads.kinds} total={leads.total} />}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.1fr),minmax(0,1fr)] lg:items-start">
        <Card>
          <div className="flex items-end gap-3">
            <p className="text-6xl font-semibold leading-none">{int(leads.total)}</p>
            <p className="pb-1 text-sm text-ink2">people asked {short} about a class</p>
          </div>
          {temps.length > 0 && (
            <div className="mt-4">
              <SegBar label="How close they are to booking" parts={temps} />
            </div>
          )}
          <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-3 text-sm">
            {leads.viaDm !== null && (
              <div>
                <dt className="text-xs text-muted">By direct message</dt>
                <dd className="text-xl font-semibold">{int(leads.viaDm)}</dd>
              </div>
            )}
            {leads.viaComment !== null && (
              <div>
                <dt className="text-xs text-muted">In the comments</dt>
                <dd className="text-xl font-semibold">{int(leads.viaComment)}</dd>
              </div>
            )}
            {leads.askedLicense !== null && (
              <div>
                <dt className="text-xs text-muted">Asked about getting their license</dt>
                <dd className="text-xl font-semibold">{int(leads.askedLicense)}</dd>
              </div>
            )}
            {leads.givenLink !== null && (
              <div>
                <dt className="text-xs text-muted">Sent class dates or a booking link</dt>
                <dd className="text-xl font-semibold">{int(leads.givenLink)}</dd>
              </div>
            )}
          </dl>
        </Card>
        <div className="space-y-4">
          {leads.bySource && leads.bySource.length > 0 && <SourceCard rows={leads.bySource} admin={admin} colors={colors} />}
          {leads.rangeDemand.length > 0 && (
            <Card>
              <p className="text-sm font-semibold">Ranges they asked about</p>
              <div className="mt-3">
                <RankBars label="Ranges people asked about" color={colors.loc[0]} rows={leads.rangeDemand.map((r) => ({ label: r.range, value: r.count }))} />
              </div>
            </Card>
          )}
          {leads.topQuestions.length > 0 && (
            <Card>
              <p className="text-sm font-semibold">What they ask most</p>
              <ul className="mt-2 space-y-1.5">
                {leads.topQuestions.map((q) => (
                  <li key={q} className="flex items-start gap-2 text-sm">
                    <Icon name="info" className="mt-0.5 h-4 w-4 shrink-0 text-accentink" /> {q}
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>

      {groups.length > 0 && (
        <div className="mt-6">
          <p className="text-base font-semibold">Who asked about a class, and what they want</p>
          <div className="mt-3 space-y-4">
            {groups.map((g) => (
              <PeopleGroup key={g.t} temperature={g.t} people={g.people} admin={admin} />
            ))}
          </div>
        </div>
      )}

      {leads.goodSigns.length > 0 && (
        <Card className="mt-4">
          <p className="text-sm font-semibold">Good signs</p>
          <ul className="mt-2 space-y-1.5">
            {leads.goodSigns.map((g) => (
              <li key={g} className="flex items-start gap-2 text-sm">
                <Icon name="star" className="mt-0.5 h-4 w-4 shrink-0 text-accentink" /> {g}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {admin && f.inbox && <InboxCard f={f} short={short} />}
    </Section>
  );
}

/** Where the people who asked came from. The admin also sees what each ad cost per lead. */
function SourceCard({ rows, admin, colors }: { rows: NonNullable<NonNullable<FollowerCampaign['leads']>['bySource']>; admin: boolean; colors: Colors }) {
  const fromAds = rows.filter((r) => /^ad|ad[: ]|learn|v\d/i.test(r.source) && !/dm|message|organic|post/i.test(r.source)).reduce((n, r) => n + r.leads, 0);
  const total = rows.reduce((n, r) => n + r.leads, 0);
  return (
    <Card>
      <p className="text-sm font-semibold">Where they came from</p>
      {fromAds > 0 && (
        <p className="mt-0.5 text-xs text-muted">
          {fromAds} of {total} started on an ad.
        </p>
      )}
      <div className="mt-3">
        <RankBars
          label="Where the people who asked came from"
          color={colors.accent}
          rows={rows.map((r) => ({
            label: friendlySource(r.source),
            value: r.leads,
            sub: admin && r.spend ? `${money(r.spend)} of ad spend, ${money(r.spend / r.leads)} a lead (only you see this)` : undefined,
          }))}
        />
      </div>
    </Card>
  );
}

/** "ad3 - Learn2Ride the right way" → "Ad: Learn2Ride the right way"; "Learn right way V2 staging hi" → "Ad: Learn to ride the right way (V2)". */
function friendlySource(src: string): string {
  if (/v2/i.test(src) && /learn/i.test(src)) return 'Ad: Learn to ride the right way (V2)';
  if (/v3/i.test(src) && /learn/i.test(src)) return 'Ad: Learn to ride the right way (V3)';
  const m = /^ad\s*\d+\s*-\s*(.+)$/i.exec(src);
  if (m) return `Ad: ${m[1]}`;
  if (/^dm/i.test(src)) return 'Messages (Meta credits them to the ads)';
  return src;
}

/** Every message and comment, by why people reached out. */
function KindsCard({ kinds, total }: { kinds: NonNullable<NonNullable<FollowerCampaign['leads']>['kinds']>; total: number }) {
  const messages = kinds.reduce((n, k) => n + k.messages, 0);
  const comments = kinds.reduce((n, k) => n + k.comments, 0);
  const asked = kinds.find((k) => /class/i.test(k.label));
  const withMessages = messages > 0;
  return (
    <Card className="mb-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-semibold">Everyone who reached out, sorted</p>
        <p className="text-xs text-muted">
          {withMessages ? `${int(messages)} message threads · ` : ''}
          {int(comments)} {withMessages ? 'commenters' : 'comments'}
        </p>
      </div>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="py-1.5 pr-3 font-semibold">Why they reached out</th>
              {withMessages && <th className="py-1.5 pr-3 text-right font-semibold">Messages</th>}
              <th className="py-1.5 text-right font-semibold">Comments</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {kinds.map((k) => {
              const main = k === asked;
              return (
                <tr key={k.label} className={cx(main && 'font-semibold')}>
                  <td className="py-2 pr-3">
                    <span className="inline-flex items-center gap-2">
                      <span aria-hidden className={cx('h-2.5 w-2.5 rounded-full', main ? 'bg-accent' : 'bg-line')} />
                      {k.label}
                    </span>
                  </td>
                  {withMessages && <td className="tabular py-2 pr-3 text-right">{k.messages || '—'}</td>}
                  <td className="tabular py-2 text-right">{k.comments || '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {asked && withMessages && (
        <p className="mt-2 text-xs text-muted">
          {int(total)} different people asked about a class; some commented first and then messaged, so they show up in both columns.
        </p>
      )}
    </Card>
  );
}

/** "DM" → "Message", "Comment -> DM" → "Comment, then a message". */
const sourceLabel = (src: string) => (/comment.*(dm|message)/i.test(src) ? 'Comment, then a message' : /^dm|message/i.test(src) ? 'Message' : src || 'Comment');

function PeopleGroup({ temperature, people, admin }: { temperature: string; people: Lead[]; admin: boolean }) {
  const t = tempOf(temperature);
  return (
    <Card className="!p-0">
      <div className="flex items-center gap-2 border-b border-line px-4 py-3 sm:px-5">
        <Badge tone={t.tone}>{t.label}</Badge>
        <span className="text-sm text-ink2">
          {people.length} {people.length === 1 ? 'person' : 'people'}
        </span>
      </div>
      <ul className="divide-y divide-line">
        {people.map((l, i) => {
          const wants = [l.interest, l.range || l.from].filter(Boolean).join(' · ');
          return (
            <li key={`${l.name}-${i}`} className="grid grid-cols-1 gap-1 px-4 py-3 sm:grid-cols-[minmax(0,13rem),minmax(0,1fr)] sm:gap-4 sm:px-5">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 font-semibold leading-snug">
                  {l.name}
                  {admin && l.followUp && (
                    <Badge tone="warn" icon="alert">
                      Follow up
                    </Badge>
                  )}
                </p>
                <p className="text-xs text-muted">
                  {[`${sourceLabel(l.source)} on ${l.platform}`, l.date && isISODate(l.date) ? fmtDate(l.date) : l.date].filter(Boolean).join(' · ')}
                </p>
              </div>
              <div className="min-w-0 space-y-1">
                {wants && (
                  <p className="text-sm">
                    <span className="font-semibold">Wants:</span> {wants}
                  </p>
                )}
                {l.asked && <p className="text-sm text-ink2">{l.asked}</p>}
                {l.outcome && (
                  <p className="text-xs text-muted">
                    <span className="font-semibold">{`PMT's answer:`}</span> {l.outcome}
                  </p>
                )}
                {admin && l.status && (
                  <p className="text-xs text-ink2">
                    <span className="font-semibold">Where it stands (only you see this):</span> {l.status}
                  </p>
                )}
                {admin && l.adSource && (
                  <p className="text-xs text-ink2">
                    <span className="font-semibold">Came from (only you see this):</span> {l.adSource}
                  </p>
                )}
                {admin && l.nextStep && (
                  <p className="text-xs text-ink2">
                    <span className="font-semibold">Next step (only you see this):</span> {l.nextStep}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** Response rates and loose ends. Only the admin sees this. */
function InboxCard({ f, short }: { f: FollowerCampaign; short: string }) {
  const inbox = f.inbox!;
  return (
    <Card className="mt-4 !border-warn/70">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold">Inbox check</p>
        <Badge tone="neutral" icon="eyeOff">
          Only you see this, not {short}
        </Badge>
      </div>
      {inbox.platforms.length > 0 && (
        <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          {inbox.platforms.map((p) => (
            <div key={p.platform} className="contents">
              <div>
                <dt className="text-xs text-muted">{PLATFORM_LABEL[p.platform]} response rate</dt>
                <dd className="font-semibold">{pct(p.responseRate, 1)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">{PLATFORM_LABEL[p.platform]} response time</dt>
                <dd className="font-semibold">{p.responseTime || '—'}</dd>
              </div>
            </div>
          ))}
        </dl>
      )}
      {inbox.notes.length > 0 && (
        <ul className="mt-3 space-y-1 border-t border-line pt-3 text-sm text-ink2">
          {inbox.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Before the conversations were logged: the message count and the questions. */
function OldMessages({ f, s, short }: { f: FollowerCampaign; s: Summary; short: string }) {
  const pages = byPlatform(f.pages).filter((p) => p.messagers !== null);
  return (
    <Section id="f-messages" title="People reaching out" subtitle="Questions in messages and comments show who's getting close to booking.">
      <Card>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-[auto,minmax(0,1fr)]">
          {s.messagers !== null && (
            <div>
              <p className="text-5xl font-semibold leading-none">{int(s.messagers)}</p>
              <p className="mt-1 text-sm text-ink2">people messaged {short}</p>
              <p className="mt-1 text-xs text-muted">{pages.map((p) => `${PLATFORM_LABEL[p.platform]} ${p.messagers}`).join(' · ')}</p>
            </div>
          )}
          {f.questions.length > 0 && (
            <div>
              <p className="text-sm font-semibold">What people are asking</p>
              <ul className="mt-2 space-y-1.5">
                {f.questions.map((q) => (
                  <li key={q} className="flex items-start gap-2 text-[15px]">
                    <Icon name="info" className="mt-1 h-4 w-4 shrink-0 text-accentink" /> {q}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </Card>
    </Section>
  );
}

// ---------- Where followers live ----------

export function WhereSection({ f, short }: { f: FollowerCampaign; short: string }) {
  const pages = byPlatform(f.pages);
  const mix = f.followerMix ?? {};
  return (
    <Section id="f-where" title={`All ${f.locations.length} ranges`} subtitle={f.areaNote}>
      <Card>
        <ul className="flex flex-wrap gap-2">
          {f.locations.map((l) => (
            <li key={l} className="rounded-full bg-surface2 px-3 py-1 text-sm font-semibold">
              {l}
            </li>
          ))}
        </ul>
        {pages.some((p) => p.topCities.length || mix[p.platform]) && (
          <>
            <p className="mt-5 text-sm font-semibold">Where {short}'s followers live</p>
            <div className="mt-2 grid grid-cols-1 gap-5 sm:grid-cols-2">
              {pages.map((p) => {
                const m = mix[p.platform];
                if (!p.topCities.length && !m) return null;
                return (
                  <div key={p.platform}>
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted">{PLATFORM_LABEL[p.platform]}</p>
                    {m && (
                      <p className="mt-1 text-sm text-ink2">
                        {[m.us !== null ? `${pct(m.us, 0)} in the US` : null, m.men !== null ? `${pct(m.men, 0)} men` : null].filter(Boolean).join(' · ')}
                      </p>
                    )}
                    {p.topCities.length > 0 && (
                      <ul className="mt-1.5 space-y-1">
                        {p.topCities.map((c) => (
                          <li key={c.city} className="flex justify-between gap-3 text-sm">
                            <span>{c.city}</span>
                            <span className="tabular text-ink2">{pct(c.share, 1)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="mt-3 text-xs text-muted">Share of all followers, from Meta. The ads only run near the ranges, so new followers are local riders.</p>
          </>
        )}
      </Card>
    </Section>
  );
}

// ---------- Why followers matter ----------

const JOURNEY = [
  { title: 'Sees an ad', text: 'A local rider who has never heard of PMT.' },
  { title: 'Follows', text: 'Cheap to reach, and free to reach again.' },
  { title: 'Gets to know PMT', text: 'Daily reels, posts and stories build trust.' },
  { title: 'Books a class', text: 'When they are ready, PMT is who they know.' },
  { title: 'Keeps training', text: 'Intermediate, ARC, track days. A student for life.' },
];

export function WhySection({ f, s, short, settings }: { f: FollowerCampaign; s: Summary; short: string; settings: SectionProps['state']['settings'] }) {
  return (
    <Section
      id="f-why"
      title="Why followers matter"
      subtitle="Most people don't book the first time they see an ad. Followers are the net that catches them until they're ready."
    >
      <ol className="grid grid-cols-1 gap-2 sm:grid-cols-5">
        {JOURNEY.map((j, i) => (
          <li key={j.title} className={cx('rounded-lg p-3', i === 1 ? 'bg-accent/10 ring-1 ring-inset ring-accent/30' : 'bg-surface2')}>
            <p className="text-xs font-semibold text-muted">Step {i + 1}</p>
            <p className="font-semibold">{j.title}</p>
            <p className="mt-0.5 text-xs text-ink2">{j.text}</p>
          </li>
        ))}
      </ol>
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.3fr),minmax(0,1fr)] lg:items-start">
        <Card>
          <div className="prose-insights text-[15px]" dangerouslySetInnerHTML={{ __html: sanitize(f.whyHtml) }} />
        </Card>
        <ValueCard s={s} short={short} marginPct={Math.round(settings.profitMargin * 1000) / 10} price={settings.prices.Basic} />
      </div>
    </Section>
  );
}

function ValueCard({ s, short, marginPct, price }: { s: Summary; short: string; marginPct: number; price: number }) {
  return (
    <Card className="flex flex-col gap-4">
      <div className="rounded-lg bg-gold/15 p-4">
        <p className="text-sm text-ink2">What it takes to pay for the ads</p>
        <p className="mt-1 text-lg font-semibold leading-snug">
          Each student is about <span className="text-accentink">{money(s.profitPerStudent)}</span> of profit for {short} ({marginPct}% of {money(price, 0)}).{' '}
          {s.breakEvenStudents !== null && (
            <>
              The {money(s.spend)} spent is covered by{' '}
              <span className="text-accentink">
                {s.breakEvenStudents} student{s.breakEvenStudents === 1 ? '' : 's'}
              </span>
              {s.breakEvenShare !== null && <>, about 1 in {Math.max(1, Math.round(1 / s.breakEvenShare))} of the new followers booking</>}.
            </>
          )}
        </p>
      </div>
      <div>
        <p className="text-sm font-semibold">If some of the {int(s.newFollows)} new followers book a class</p>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="py-1 pr-2 font-semibold">Followers who book</th>
                <th className="py-1 pr-2 text-right font-semibold">Students</th>
                <th className="py-1 pr-2 text-right font-semibold">Profit, one class</th>
                <th className="py-1 text-right font-semibold">If they keep training</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {s.scenarios.map((r) => (
                <tr key={r.rate}>
                  <td className="py-1.5 pr-2">
                    {pct(r.rate, r.rate < 0.01 ? 1 : 0)} <span className="text-muted">(1 in {Math.round(1 / r.rate)})</span>
                  </td>
                  <td className="tabular py-1.5 pr-2 text-right">{r.students < 1 ? '<1' : Math.round(r.students)}</td>
                  <td className="tabular py-1.5 pr-2 text-right">{money(r.profit, 0)}</td>
                  <td className="tabular py-1.5 text-right font-semibold">{money(r.ladderProfit, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-muted">
          “Keep training” means Basic, then Intermediate and ARC Level 1. There’s no reliable published number for how many followers become students, so these are
          what-ifs, not promises. Sign-up tracking will show {short}'s real rate.
        </p>
      </div>
    </Card>
  );
}
