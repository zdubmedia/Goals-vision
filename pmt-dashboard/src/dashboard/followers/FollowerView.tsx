// The follower dashboard. Part 1: what the ad money bought. Part 2: what the ads and the daily content did for the pages.

import { summarizeFollowers } from '../../lib/followers';
import type { FollowerCampaign } from '../../lib/types';
import { Badge, Card, Section } from '../../ui/ui';
import type { SectionProps } from '../Dashboard';
import { sanitize } from '../sections/Insights';
import { ResourcesSection } from '../sections/Resources';
import { AdsSection, Overview, TestsSection, WhereAdsSection } from './AdsPart';
import { PartHeader } from './bits';
import { ContentSection, GrowthSection, LeadsSection, ReachSection, WhereSection, WhySection } from './ImpactPart';

export const FOLLOWER_NAV = [
  { id: 'f-results', label: 'Results' },
  { id: 'f-ads', label: 'Ads' },
  { id: 'f-tests', label: 'Tests' },
  { id: 'f-placements', label: 'Placements' },
  { id: 'f-growth', label: 'Followers' },
  { id: 'f-reach', label: 'Reach' },
  { id: 'f-content', label: 'Content' },
  { id: 'f-messages', label: 'Messages' },
  { id: 'f-where', label: 'Where' },
  { id: 'f-why', label: 'Why it matters' },
  { id: 'f-next', label: 'Next steps' },
];

export function FollowerView(props: SectionProps & { f: FollowerCampaign }) {
  const { f, state, colors, access, mode } = props;
  const s = summarizeFollowers(f, state.settings);
  const short = state.settings.clientShortName;
  const leads = f.leads ?? null;

  return (
    <>
      {mode === 'admin' && !f.enabled && (
        <Card className="no-print !border-warn/70">
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <Badge tone="neutral" icon="eyeOff">
              Hidden from {short}
            </Badge>
            <span>
              {short} can’t see the follower dashboard yet. Switch it on in <strong>Follower ads → Show to {short}</strong>.
            </span>
          </p>
        </Card>
      )}

      <PartHeader n={1} title="Follower ads">
        Ads shown only to people within about 50 miles of {short}'s ranges, built to do one thing: turn local riders into followers.
      </PartHeader>
      <Overview f={f} s={s} short={short} leadsTotal={leads?.total ?? null} hot={leads?.byTemperature.Hot ?? null} />
      <AdsSection f={f} colors={colors} access={access} />
      <TestsSection f={f} colors={colors} />
      <WhereAdsSection f={f} colors={colors} />

      <PartHeader n={2} title="Social media impact">
        New followers land on pages that were rebuilt and kept fresh with daily posts, reels and stories. Here's what that did.
      </PartHeader>
      <GrowthSection f={f} s={s} colors={colors} short={short} />
      <ReachSection f={f} short={short} />
      <ContentSection f={f} colors={colors} short={short} />
      <LeadsSection f={f} s={s} colors={colors} short={short} admin={mode === 'admin'} />
      <WhereSection f={f} short={short} />
      <WhySection f={f} s={s} short={short} settings={state.settings} />

      {f.nextHtml.trim() && (
        <Section id="f-next" title="Next steps" subtitle={`From ${state.settings.agencyName}.`}>
          <Card>
            <div className="prose-insights max-w-3xl text-[15px]" dangerouslySetInnerHTML={{ __html: sanitize(f.nextHtml) }} />
          </Card>
        </Section>
      )}

      {state.settings.sections.resources && <ResourcesSection {...props} hidden={false} />}
    </>
  );
}
