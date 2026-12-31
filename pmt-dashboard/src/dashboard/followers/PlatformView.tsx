// The admin's private tab: Facebook vs Instagram, benchmarks, placements and ideas to test. Never on PMT's link
// (the server leaves the per-platform rows and placements out of PMT's copy).

import type { ReactNode } from 'react';
import { BENCHMARKS, bandOf, type Band, type BenchKey } from '../../lib/benchmarks';
import { fmtRange } from '../../lib/dates';
import { followersByWeek, followersNotByDay, summarizeFollowers } from '../../lib/followers';
import { int, money, pct } from '../../lib/format';
import { platformNumbers, type PlatformNumbers } from '../../lib/platforms';
import type { FollowerCampaign } from '../../lib/types';
import { Icon } from '../../ui/Icon';
import { Badge, Card, cx, Section } from '../../ui/ui';
import type { SectionProps } from '../Dashboard';
import { PlacementsCard } from './AdsPart';

export const PLATFORM_NAV = [
  { id: 'p-weeks', label: 'By week' },
  { id: 'p-notes', label: 'Report notes' },
  { id: 'p-split', label: 'Facebook vs Instagram' },
  { id: 'p-bench', label: 'Benchmarks' },
  { id: 'p-placements', label: 'Placements' },
  { id: 'p-ideas', label: 'Ideas to test' },
];

type Trio = { facebook: PlatformNumbers; instagram: PlatformNumbers; both: PlatformNumbers };
type Colors = SectionProps['colors'];

const oneIn = (rate: number | null) => (rate ? `1 in ${Math.max(1, Math.round(1 / rate))}` : '—');
const fmtBench = (key: BenchKey, v: number | null) =>
  v === null ? '—' : BENCHMARKS[key].format === 'money' ? money(v) : BENCHMARKS[key].format === 'pct' ? pct(v, key === 'followRate' ? 1 : 2) : v.toFixed(2);

export function PlatformView({ f, state, colors }: SectionProps & { f: FollowerCampaign }) {
  const s = summarizeFollowers(f, state.settings);
  const p = platformNumbers(f, s);
  const short = state.settings.clientShortName;
  return (
    <>
      <Card className="!border-warn/70">
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <Badge tone="neutral" icon="eyeOff">
            Only you see this
          </Badge>
          <span>
            Not on {short}'s link. The numbers behind where the ad money goes, {fmtRange({ start: f.start, end: f.asOf })}.
          </span>
        </p>
      </Card>
      <WeeksSection f={f} />
      {(f.notes?.length ?? 0) > 0 && <NotesSection notes={f.notes!} />}
      {p ? (
        <>
          <SplitSection p={p} f={f} colors={colors} />
          <BenchSection p={p} />
        </>
      ) : (
        <Card>
          <p className="text-sm text-ink2">
            No Facebook vs Instagram rows yet. Upload the Ads Manager export broken down by platform (the report guide says how) to fill this tab.
          </p>
        </Card>
      )}
      {(f.placements?.length ?? 0) > 0 && (
        <Section id="p-placements" title="Placements" subtitle="Where inside Facebook and Instagram the ads showed, and what each spot bought.">
          <PlacementsCard f={f} colors={colors} />
        </Section>
      )}
      <IdeasSection p={p} />
    </>
  );
}

// ---------- New followers week by week ----------

function WeeksSection({ f }: { f: FollowerCampaign }) {
  const weeks = followersByWeek(f);
  if (!weeks.length) return null;
  const hasVisits = weeks.some((w) => w.visits !== null);
  const gap = followersNotByDay(f, weeks);
  const total = (k: 'instagram' | 'facebook') => weeks.reduce((n, w) => n + w[k], 0) + gap[k];
  const visits = weeks.reduce((n, w) => n + (w.visits ?? 0), 0) + (gap.visits ?? 0);
  return (
    <Section
      id="p-weeks"
      title="New followers by week"
      subtitle="Everyone who started following on Instagram and Facebook, from the ads or on their own, week by week from the 1st of each month (a month's last week can be shorter)."
    >
      <Card className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="py-1.5 pr-3 font-semibold">Week</th>
              <th className="py-1.5 pr-3 text-right font-semibold">Instagram</th>
              <th className="py-1.5 pr-3 text-right font-semibold">Facebook</th>
              <th className={cx('py-1.5 text-right font-semibold', hasVisits && 'pr-3')}>New followers</th>
              {hasVisits && <th className="py-1.5 text-right font-semibold">Visits from the ads</th>}
            </tr>
          </thead>
          <tbody className="tabular divide-y divide-line">
            {weeks.map((w) => (
              <tr key={w.start}>
                <td className="py-2 pr-3">{fmtRange({ start: w.start, end: w.end }, false)}</td>
                <td className="py-2 pr-3 text-right">{int(w.instagram)}</td>
                <td className="py-2 pr-3 text-right">{int(w.facebook)}</td>
                <td className={cx('py-2 text-right font-semibold', hasVisits && 'pr-3')}>{int(w.instagram + w.facebook)}</td>
                {hasVisits && <td className="py-2 text-right">{w.visits === null ? '—' : int(w.visits)}</td>}
              </tr>
            ))}
            {gap.instagram + gap.facebook + (gap.visits ?? 0) > 0 && (
              <tr className="text-ink2">
                <td className="py-2 pr-3">Not in the day-by-day numbers yet</td>
                <td className="py-2 pr-3 text-right">{int(gap.instagram)}</td>
                <td className="py-2 pr-3 text-right">{int(gap.facebook)}</td>
                <td className={cx('py-2 text-right', hasVisits && 'pr-3')}>{int(gap.instagram + gap.facebook)}</td>
                {hasVisits && <td className="py-2 text-right">{gap.visits ? int(gap.visits) : '—'}</td>}
              </tr>
            )}
            <tr className="font-semibold">
              <td className="py-2 pr-3">All {weeks.length} weeks</td>
              <td className="py-2 pr-3 text-right">{int(total('instagram'))}</td>
              <td className="py-2 pr-3 text-right">{int(total('facebook'))}</td>
              <td className={cx('py-2 text-right', hasVisits && 'pr-3')}>{int(total('instagram') + total('facebook'))}</td>
              {hasVisits && <td className="py-2 text-right">{int(visits)}</td>}
            </tr>
          </tbody>
        </table>
      </Card>
    </Section>
  );
}

// ---------- What the report itself says ----------

function NotesSection({ notes }: { notes: NonNullable<FollowerCampaign['notes']> }) {
  return (
    <Section id="p-notes" title="What the report says" subtitle="The findings that came with this month's report, and what to do with each.">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {notes.map((n) => (
          <Card key={n.topic + n.finding}>
            <p className="text-xs font-semibold uppercase tracking-wide text-accentink">{n.topic}</p>
            <p className="mt-1 text-sm">{n.finding}</p>
            {n.action && (
              <p className="mt-2 border-l-2 border-line pl-2 text-xs text-ink2">
                <span className="font-semibold">What to do:</span> {n.action}
              </p>
            )}
          </Card>
        ))}
      </div>
    </Section>
  );
}

// ---------- Facebook vs Instagram ----------

function SplitSection({ p, f, colors }: { p: Trio; f: FollowerCampaign; colors: Colors }) {
  const { facebook: fb, instagram: ig, both } = p;
  const page = (plat: 'facebook' | 'instagram') => f.pages.find((x) => x.platform === plat)?.follows ?? null;
  const allNew = { facebook: page('facebook'), instagram: page('instagram'), both: f.pages.reduce((n, x) => n + x.follows, 0) };
  const rows: { label: string; strong?: boolean; cell: (x: PlatformNumbers, k: keyof typeof allNew) => [ReactNode, ReactNode?] }[] = [
    { label: 'Spent', strong: true, cell: (x, k) => [money(x.spend), k !== 'both' && x.share !== null ? `${pct(x.share, 0)} of the budget` : null] },
    { label: 'People who saw the ad', strong: true, cell: (x, k) => [int(x.reach), k === 'both' ? 'different people; some saw it on both' : null] },
    { label: 'Times the ad was shown', cell: (x) => [int(x.impressions), x.cpm !== null ? `${money(x.cpm)} per 1,000` : null] },
    {
      label: 'People who clicked the ad',
      strong: true,
      cell: (x) => [int(x.clickers), x.clickers !== null && x.reach ? `${pct(x.clickers / x.reach, 1)} of the people who saw it` : null],
    },
    { label: 'Link clicks', cell: (x) => [int(x.linkClicks), x.linkCtr !== null ? `${pct(x.linkCtr, 2)} of views · ${money(x.cpc)} each` : null] },
    { label: 'All clicks', cell: (x) => [int(x.clicksAll), x.ctrAll !== null ? `${pct(x.ctrAll, 2)} of views` : null] },
    {
      label: 'Visits to the profile or Page',
      strong: true,
      cell: (x) => [int(x.visits), x.visits !== null && x.reach ? `${pct(x.visits / x.reach, 1)} of the people who saw it · ${money(x.costPerVisit)} each` : null],
    },
    {
      label: 'Followed straight from the ad',
      strong: true,
      cell: (x) => [
        <>
          {x.followersEstimated ? 'about ' : ''}
          {int(x.followers)}
          {x.followersEstimated ? '*' : ''}
        </>,
        x.followRate !== null ? `${oneIn(x.followRate)} visitors (${pct(x.followRate, 1)}) · ${money(x.costPerFollower)} each` : null,
      ],
    },
    { label: 'Message conversations started', cell: (x) => [int(x.conversations), x.costPerConversation !== null ? `${money(x.costPerConversation)} each` : null] },
    {
      label: 'Every new follower on that page',
      cell: (x, k) => [int(allNew[k]), allNew[k] ? `${money(x.spend / allNew[k]!)} each, counting people who followed another way too` : null],
    },
  ];
  const cols: [keyof typeof allNew, PlatformNumbers, string][] = [
    ['facebook', fb, colors.loc[0]],
    ['instagram', ig, colors.accent],
    ['both', both, colors.ink2],
  ];

  // Plain-words takeaways, worked out from the numbers.
  const says: string[] = [];
  const pair = <K extends keyof PlatformNumbers>(k: K) => [fb[k] as number | null, ig[k] as number | null] as const;
  const [fv, iv] = pair('costPerVisit');
  if (fv !== null && iv !== null) {
    const [lo, hi] = fv <= iv ? [fb, ig] : [ig, fb];
    says.push(`${lo.label} gets people to the pages for less: ${money(lo.costPerVisit)} a visit vs ${money(hi.costPerVisit)} on ${hi.label}.`);
  }
  const [fr, ir] = pair('followRate');
  if (fr !== null && ir !== null) {
    const [hi, lo] = fr >= ir ? [fb, ig] : [ig, fb];
    says.push(`${hi.label} visitors follow more often: ${oneIn(hi.followRate)}, against ${oneIn(lo.followRate)} on ${lo.label}.`);
  }
  const [fc, ic] = pair('costPerFollower');
  if (fc !== null && ic !== null) {
    const [lo, hi] = fc <= ic ? [fb, ig] : [ig, fb];
    says.push(`Per follower, ${lo.label} costs ${money(lo.costPerFollower)} and ${hi.label} ${money(hi.costPerFollower)}.`);
  }
  const big = (fb.share ?? 0) >= (ig.share ?? 0) ? fb : ig;
  if (big.share !== null && big.costPerVisit !== null && fv !== null && iv !== null && big.costPerVisit === Math.min(fv, iv))
    says.push(`Meta put ${pct(big.share, 0)} of the budget on ${big.label}: the campaign is set to get the most visits, and visits are cheaper there.`);

  return (
    <Section id="p-split" title="Facebook vs Instagram" subtitle="Where the ad was shown, from what was spent to who followed.">
      <Card className="!p-0">
        <div className="hidden grid-cols-[minmax(0,1.3fr),repeat(3,minmax(0,1fr))] gap-3 border-b border-line px-4 py-3 text-xs font-semibold text-muted sm:grid sm:px-5">
          <span />
          {cols.map(([k, x, c]) => (
            <span key={k} className="flex items-center gap-1.5">
              <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: c }} />
              {x.label}
            </span>
          ))}
        </div>
        <dl className="divide-y divide-line">
          {rows.map((r) => (
            <div key={r.label} className="grid grid-cols-3 gap-x-3 gap-y-1 px-4 py-3 sm:grid-cols-[minmax(0,1.3fr),repeat(3,minmax(0,1fr))] sm:px-5">
              <dt className={cx('col-span-3 text-sm sm:col-span-1', r.strong ? 'font-semibold text-ink' : 'text-ink2')}>{r.label}</dt>
              {cols.map(([k, x, c]) => {
                const [main, sub] = r.cell(x, k);
                return (
                  <dd key={k} className="min-w-0">
                    <span className="mb-0.5 flex items-center gap-1 text-[11px] text-muted sm:hidden">
                      <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: c }} />
                      {x.label}
                    </span>
                    <span className={cx('tabular block', r.strong ? 'text-lg font-semibold' : 'font-semibold')}>{main}</span>
                    {sub && <span className="block text-[11px] leading-snug text-muted">{sub}</span>}
                  </dd>
                );
              })}
            </div>
          ))}
        </dl>
      </Card>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.2fr),minmax(0,1fr)] lg:items-start">
        <Card>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm font-semibold">Side by side</p>
            <p className="flex gap-3 text-xs text-ink2">
              {[fb, ig].map((x, i) => (
                <span key={x.label} className="inline-flex items-center gap-1.5">
                  <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: i ? colors.accent : colors.loc[0] }} />
                  {x.label}
                </span>
              ))}
            </p>
          </div>
          <div className="mt-3 space-y-4">
            <Pair label="Cost per 1,000 views" hint="lower is better" a={fb.cpm} b={ig.cpm} show={(v) => money(v)} colors={colors} />
            <Pair label="Cost per visit" hint="lower is better" a={fb.costPerVisit} b={ig.costPerVisit} show={(v) => money(v)} colors={colors} />
            <Pair label="Visitors who follow" hint="higher is better" a={fb.followRate} b={ig.followRate} show={(v) => pct(v, 1)} colors={colors} />
            <Pair label="Cost per follower" hint="lower is better" a={fb.costPerFollower} b={ig.costPerFollower} show={(v) => money(v)} colors={colors} />
          </div>
        </Card>
        {says.length > 0 && (
          <Card>
            <p className="text-sm font-semibold">What it says</p>
            <ul className="mt-2 space-y-2">
              {says.map((t) => (
                <li key={t} className="flex items-start gap-2 text-sm">
                  <Icon name="info" className="mt-0.5 h-4 w-4 shrink-0 text-accentink" /> {t}
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>

      {!fb.followersEstimated && f.adStats?.fbFollows === null && (
        <p className="mt-3 text-xs text-muted">
          Facebook here counts the Instagram follows and Facebook Page likes Ads Manager ties to the Facebook placements; Ads Manager doesn't list Facebook follows. The
          last row counts every new follower each page got.
        </p>
      )}
      {fb.followersEstimated && (
        <p className="mt-3 text-xs text-muted">
          * Ads Manager's per-platform report counts Facebook likes, not follows. The campaign shows Facebook follows on its own, and those can only happen on Facebook,
          so they're counted here together with the Instagram follows from people who saw the ad on Facebook.
          {(f.platformSplit ?? []).find((r) => /facebook/i.test(r.label))?.newFollowers != null &&
            ` With likes only it would be ${int((f.platformSplit ?? []).find((r) => /facebook/i.test(r.label))!.newFollowers)}.`}{' '}
          Visits go to either page: some people who saw the ad on Facebook went to the Instagram profile.
        </p>
      )}
    </Section>
  );
}

/** Two bars for one measure, Facebook and Instagram, on the same scale, values at the tips. */
function Pair({ label, hint, a, b, show, colors }: { label: string; hint: string; a: number | null; b: number | null; show: (v: number) => string; colors: Colors }) {
  if (a === null || b === null) return null;
  const max = Math.max(a, b) || 1;
  return (
    <div>
      <p className="text-sm">
        {label} <span className="text-xs text-muted">({hint})</span>
      </p>
      <div className="mt-1 space-y-1" aria-label={`${label}: Facebook ${show(a)}, Instagram ${show(b)}`} role="img">
        {[
          [a, colors.loc[0]],
          [b, colors.accent],
        ].map(([v, c], i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="h-3 min-w-0 flex-1">
              <span className="block h-full rounded-r-[4px]" style={{ width: `${Math.max(1, ((v as number) / max) * 100)}%`, background: c as string }} />
            </span>
            <span className="tabular w-16 shrink-0 text-right text-sm font-semibold">{show(v as number)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------- Benchmarks ----------

const BENCH_ORDER: [BenchKey, keyof PlatformNumbers][] = [
  ['cpm', 'cpm'],
  ['linkCtr', 'linkCtr'],
  ['ctrAll', 'ctrAll'],
  ['cpc', 'cpc'],
  ['costPerVisit', 'costPerVisit'],
  ['followRate', 'followRate'],
  ['costPerFollower', 'costPerFollower'],
  ['costPerConversation', 'costPerConversation'],
  ['frequency', 'frequency'],
];

function BandPill({ band }: { band: Band | null }) {
  if (!band) return null;
  if (band === 'good')
    return (
      <Badge tone="good" icon="check">
        Good
      </Badge>
    );
  if (band === 'ok') return <Badge tone="neutral">OK</Badge>;
  return (
    <Badge tone="warn" icon="alert">
      Fix
    </Badge>
  );
}

function BenchSection({ p }: { p: Trio }) {
  const cols: [string, PlatformNumbers][] = [
    ['All', p.both],
    ['Facebook', p.facebook],
    ['Instagram', p.instagram],
  ];
  const sources = [...new Set(BENCH_ORDER.map(([k]) => BENCHMARKS[k].source))];
  return (
    <Section id="p-bench" title="How we compare" subtitle="Each number next to published benchmarks for Facebook and Instagram ads: good, OK, or needs fixing.">
      <Card className="!p-0">
        <div className="hidden grid-cols-[minmax(0,1.5fr),repeat(3,minmax(0,1fr))] gap-3 border-b border-line px-4 py-3 text-xs font-semibold text-muted sm:grid sm:px-5">
          <span>Measure</span>
          {cols.map(([l]) => (
            <span key={l}>{l}</span>
          ))}
        </div>
        <dl className="divide-y divide-line">
          {BENCH_ORDER.map(([key, field]) => {
            const b = BENCHMARKS[key];
            return (
              <div key={key} className="grid grid-cols-3 gap-x-3 gap-y-1 px-4 py-3 sm:grid-cols-[minmax(0,1.5fr),repeat(3,minmax(0,1fr))] sm:px-5">
                <dt className="col-span-3 sm:col-span-1">
                  <span className="block text-sm font-semibold">{b.label}</span>
                  <span className="block text-[11px] leading-snug text-muted">
                    Good: {b.bands.good} · Typical: {b.typical}
                  </span>
                </dt>
                {cols.map(([l, x]) => {
                  const v = x[field] as number | null;
                  return (
                    <dd key={l} className="min-w-0">
                      <span className="mb-0.5 block text-[11px] text-muted sm:hidden">{l}</span>
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className="tabular font-semibold">{fmtBench(key, v)}</span>
                        <BandPill band={bandOf(key, v)} />
                      </span>
                    </dd>
                  );
                })}
              </div>
            );
          })}
        </dl>
      </Card>
      <div className="mt-3 space-y-1 text-xs text-muted">
        <p>
          "Followed" here means straight from the ad. The bands are judgment calls built on the sources below, not Meta's own: judge on 2–4 weeks and a few hundred
          visits, not a single week. Message cost runs high because these ads are built for visits, not messages.
        </p>
        <p>Sources: {sources.join(' · ')}. Full notes: docs/meta-follower-benchmarks.md in the project.</p>
      </div>
    </Section>
  );
}

// ---------- Ideas to test ----------

function IdeasSection({ p }: { p: Trio | null }) {
  const ideas: { title: string; text: string }[] = [];
  if (p) {
    const { facebook: fb, instagram: ig } = p;
    if (fb.followRate && ig.followRate && ig.followRate >= fb.followRate * 1.5)
      ideas.push({
        title: 'Give Instagram its own ad set and budget',
        text: `Instagram visitors follow ${(ig.followRate / fb.followRate).toFixed(1)}× as often, but Meta keeps putting most of the money on Facebook because its visits are cheaper. A separate Instagram-only ad set shows what Instagram can do with its own budget.`,
      });
    if (fb.followRate && fb.followRate >= ig.followRate! * 1.5)
      ideas.push({
        title: 'Give Facebook its own ad set and budget',
        text: 'Facebook visitors follow far more often than Instagram ones here. Test a Facebook-only ad set.',
      });
    if (bandOf('costPerConversation', p.both.costPerConversation) === 'warn')
      ideas.push({
        title: 'If you want more messages, test an ad built for them',
        text: `The follower ads cost ${money(p.both.costPerConversation)} per message conversation, because they're built for visits. A small "send a message" ad, or a "DM RIDE" line in a couple of ads, would show what messages really cost.`,
      });
    if ((p.both.frequency ?? 0) >= 2)
      ideas.push({
        title: 'Keep new images coming',
        text: `Each person saw the ads about ${p.both.frequency!.toFixed(1)} times. Refresh when it passes 3 and clicks start dropping, and keep 6–10 different ads running so Meta can keep finding new people.`,
      });
    if (p.both.followRate !== null && p.both.followRate < 0.1)
      ideas.push({ title: 'Fix the profile before spending more', text: 'Under 10% of visitors follow. Tighten the bio, pinned posts and highlights first.' });
  }
  ideas.push({
    title: 'Start counting students',
    text: 'Track the "Book" click on the website as a custom conversion, ask "how did you hear about us?", and match class rosters to the people who messaged. That gives the follower → student rate nobody publishes.',
  });
  return (
    <Section id="p-ideas" title="Ideas to test" subtitle="Worked out from the numbers above and the benchmark research.">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {ideas.map((i) => (
          <Card key={i.title}>
            <p className="font-semibold">{i.title}</p>
            <p className="mt-1 text-sm text-ink2">{i.text}</p>
          </Card>
        ))}
      </div>
    </Section>
  );
}
