// Small building blocks for the follower dashboard: part headers, stat tiles,
// ranked bars and the segmented bar.

import type { ReactNode } from 'react';
import type { TermKey } from '../../lib/glossary';
import { Card, cx, InfoTip } from '../../ui/ui';

/** The big divider between "Follower ads" and "Social media impact". */
export function PartHeader({ n, title, children }: { n: number; title: string; children?: ReactNode }) {
  return (
    <div className="border-t-4 border-accent pt-5">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accentink">Part {n}</p>
      <h2 className="mt-1 font-display text-[40px] leading-none tracking-wide text-ink sm:text-5xl">{title}</h2>
      {children && <p className="mt-2 max-w-3xl text-[15px] text-ink2">{children}</p>}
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
