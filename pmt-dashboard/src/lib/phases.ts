// The stretches of a campaign ("Nov 1-17 (original 4 ads)"), put in date order.

import { isISODate, type ISODate } from './dates';
import type { AdPhase } from './types';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** "Nov 18 - Dec 27 (new images live)" → 2026-11-18, the year taken from the report (a later month name than the report's start is the same year). */
export function labelStart(label: string, periodStart: string): ISODate | null {
  const m = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})\b/i.exec(label);
  if (!m) return null;
  const mi = MONTHS.indexOf(m[1].toLowerCase());
  const y = Number(periodStart.slice(0, 4)) || new Date().getUTCFullYear();
  const year = periodStart && mi < Number(periodStart.slice(5, 7)) - 1 ? y + 1 : y;
  const iso = `${year}-${String(mi + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  return isISODate(iso) ? iso : null;
}

/** Stretches in date order (by their first day when known, else by the first number in the label). */
export function sortPhases(phases: AdPhase[]): AdPhase[] {
  const day = (ph: AdPhase) => Number((/(\d+)/.exec(ph.label) ?? [])[1] ?? 0);
  return [...phases].sort((a, b) => (a.start && b.start && a.start !== b.start ? (a.start < b.start ? -1 : 1) : day(a) - day(b)));
}
