// Small building blocks for the follower dashboard: part headers, stat tiles,
// ranked bars and the segmented bar.

import type { ReactNode } from 'react';
import type { TermKey } from '../../lib/glossary';
import { Card, cx, InfoTip } from '../../ui/ui';

export type BandTone = 'ads' | 'impact' | 'next';

const BAND: Record<BandTone, { bg: string; ink: string; dot: string }> = {
  ads: { bg: 'bg-bandads', ink: 'text-bandadsink', dot: 'bg-accent text-white' },
  impact: { bg: 'bg-bandimpact', ink: 'text-bandimpactink', dot: 'bg-bandimpactink text-white dark:text-navydeep' },
  next: { bg: 'bg-bandnext', ink: 'text-bandnextink', dot: 'bg-gold text-navydeep' },
};

/**
 * One part of the story on its own background color, so it's clear where one part ends and the next begins.
 * Full width on phones, a rounded panel on bigger screens. Sections inside are split by a hairline.
 */
export function Band({
  tone,
  n,
  title,
  intro,
  links,
  children,
}: {
  tone: BandTone;
  n: number;
  title: string;
  intro: ReactNode;
  links?: { id: string; label: string }[];
  children: ReactNode;
}) {
  const b = BAND[tone];
  return (
    <div className={cx('-mx-4 px-4 py-8 sm:mx-0 sm:rounded-[28px] sm:px-8 sm:py-10', b.bg)}>
      <header>
        <div className="flex items-center gap-3">
          <span aria-hidden className={cx('grid h-9 w-9 place-items-center rounded-full text-base font-bold', b.dot)}>
            {n}
          </span>
          <p className={cx('text-xs font-semibold uppercase tracking-[0.2em]', b.ink)}>Part {n}</p>
        </div>
        <h2 className="mt-3 font-display text-[44px] leading-none tracking-wide text-ink sm:text-6xl">{title}</h2>
        <p className="mt-2 max-w-3xl text-[15px] text-ink2">{intro}</p>
        {links && links.length > 0 && (
          <nav aria-label={`In ${title}`} className="no-print mt-4 flex flex-wrap gap-2">
            {links.map((l) => (
              <a
                key={l.id}
                href={`#${l.id}`}
                className="focus-ring rounded-full bg-surface/70 px-3 py-1 text-xs font-semibold text-ink2 ring-1 ring-inset ring-line transition duration-150 ease-out hover:bg-surface hover:text-ink active:scale-[0.97] motion-reduce:transition-none"
              >
                {l.label}
              </a>
            ))}
          </nav>
        )}
      </header>
      <div className="mt-10 space-y-10 [&>section+section]:border-t [&>section+section]:border-line [&>section+section]:pt-10">{children}</div>
    </div>
  );
}

/** A headline number: label, value, a short note and an optional change. */
export function Stat({
  label,
  term,
  value,
  note,
  delta,
  badge,
}: {
  label: string;
  term?: TermKey;
  value: string;
  note?: ReactNode;
  delta?: ReactNode;
  badge?: ReactNode;
}) {
  return (
    <Card className="flex flex-col">
      <div className="flex items-start justify-between gap-2">
        <p className="flex items-center gap-1 text-[13px] font-semibold text-ink2">
          {label} {term && <InfoTip term={term} />}
        </p>
        {badge}
      </div>
      <p className={cx('mt-2 text-[28px] font-semibold leading-none tracking-tight sm:text-[32px]', value === '—' && 'text-muted')}>{value}</p>
      <div className="mt-auto space-y-1 pt-2">
        {delta}
        {note && <p className="text-xs leading-snug text-muted">{note}</p>}
      </div>
    </Card>
  );
}

export interface BarRow {
  label: ReactNode;
  value: number;
  /** What's printed at the bar's tip (defaults to the value). */
  shown?: string;
  /** A second line under the label. */
  sub?: ReactNode;
  /** Highlighted in the accent; the rest go quiet (emphasis). */
  strong?: boolean;
}

/**
 * Horizontal bars on one baseline, value at the tip. One series: one color, or
 * emphasis (the strong row in the accent, the rest gray) when one row is the point.
 */
export function RankBars({ rows, color, quiet, label }: { rows: BarRow[]; color: string; quiet?: string; label: string }) {
  const max = Math.max(...rows.map((r) => r.value), 0) || 1;
  const emphasis = rows.some((r) => r.strong);
  return (
    <ul className="space-y-3" aria-label={label}>
      {rows.map((r, i) => (
        <li key={i} className="grid grid-cols-1 gap-1 sm:grid-cols-[minmax(0,13rem),minmax(0,1fr)] sm:items-center sm:gap-3">
          <div className="min-w-0 text-sm">
            <span className={cx('block leading-snug', r.strong ? 'font-semibold text-ink' : 'text-ink')}>{r.label}</span>
            {r.sub && <span className="block text-xs text-muted">{r.sub}</span>}
          </div>
          <div className="flex items-center gap-2">
            <span className="h-3 min-w-0 flex-1">
              <span
                className="block h-full rounded-r-[4px]"
                style={{ width: `${Math.max(1, (r.value / max) * 100)}%`, background: emphasis && !r.strong ? quiet : color }}
              />
            </span>
            <span className="tabular w-16 shrink-0 text-right text-sm font-semibold">{r.shown ?? r.value}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}

export interface SegPart {
  label: string;
  value: number;
  color: string;
  /** Text color inside the block (defaults to dark ink, which reads on the accent, gold and light grays). */
  text?: string;
}

/** One whole split into a few parts, read at a glance: blocks with 2px gaps, figures inside where they fit, a legend below. */
export function SegBar({ parts, label, unit = '' }: { parts: SegPart[]; label: string; unit?: string }) {
  const total = parts.reduce((n, p) => n + p.value, 0) || 1;
  const shown = parts.filter((p) => p.value > 0);
  return (
    <div>
      <div className="flex h-7 gap-[2px]" role="img" aria-label={`${label}: ${shown.map((p) => `${p.label} ${p.value}${unit}`).join(', ')}`}>
        {shown.map((p) => {
          const share = p.value / total;
          return (
            <span
              key={p.label}
              className="flex items-center rounded-[4px] px-2 text-xs font-semibold"
              style={{ width: `${share * 100}%`, background: p.color, color: p.text ?? '#1b2530' }}
              title={`${p.label}: ${p.value}${unit}`}
            >
              {share >= 0.12 ? `${p.value}${unit}` : ''}
            </span>
          );
        })}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink2">
        {shown.map((p) => (
          <li key={p.label} className="inline-flex items-center gap-1.5">
            <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} />
            {p.label}
            {p.value / total < 0.12 && <span className="tabular font-semibold text-ink">{`${p.value}${unit}`}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A labelled number in a definition list. */
export function Fact({ label, value, term, note }: { label: string; value: string; term?: TermKey; note?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-line py-2 last:border-b-0">
      <dt className="flex items-center gap-1 text-sm text-ink2">
        {label} {term && <InfoTip term={term} />}
      </dt>
      <dd className="text-right">
        <span className="tabular font-semibold">{value}</span>
        {note && <span className="block text-xs text-muted">{note}</span>}
      </dd>
    </div>
  );
}

/** "Active" → Running, "Paused"/"Off" → Paused. */
export function statusLabel(status: string | undefined): { label: string; running: boolean } | null {
  if (!status) return null;
  if (/active|running|on$/i.test(status)) return { label: 'Running', running: true };
  if (/pause|off|stop|inactive/i.test(status)) return { label: 'Paused', running: false };
  return { label: status, running: false };
}
