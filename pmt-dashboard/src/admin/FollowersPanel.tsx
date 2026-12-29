import { useState, type ReactNode } from 'react';
import { api, fileUrl } from '../api';
import { sanitize } from '../dashboard/sections/Insights';
import { fmtDate, fmtRange } from '../lib/dates';
import readXlsxFile from 'read-excel-file/browser';
import { readFollowerFiles, type FileNote, type ReadResult } from '../lib/followerPack';
import type { FollowerReport } from '../lib/followerReport';
import { addReport, monthName, monthsOf, placeOf, refresh } from '../lib/followerMonths';
import { PLATFORM_LABEL, seedFollowers } from '../lib/followers';
import { fmtDateTime, int, money } from '../lib/format';
import type { FollowerAd, FollowerCampaign, FollowerCount, FollowerPage } from '../lib/types';
import { Icon } from '../ui/Icon';
import { Badge, Button, Card, cx, Field, inputClass, Note } from '../ui/ui';
import { PanelTitle, useAdmin } from './AdminApp';
import { compressImage, newId } from './files';
import { RichEditor } from './RichEditor';

export function FollowersPanel() {
  const { state, save, toast } = useAdmin();
  const saved = state.followers ?? seedFollowers();
  const [f, setF] = useState<FollowerCampaign>(() => structuredClone(saved));
  // Bumped to reload the text boxes after Undo.
  const [resetKey, setResetKey] = useState(0);
  const dirty = JSON.stringify(f) !== JSON.stringify(saved);
  const set = (patch: Partial<FollowerCampaign>) => setF((x) => ({ ...x, ...patch }));
  const short = state.settings.clientShortName;

  const saveAll = async () => {
    const now = new Date().toISOString();
    const words = { whyHtml: sanitize(f.whyHtml), nextHtml: sanitize(f.nextHtml) };
    // A record edited by hand counts as updated now.
    const stamp = (c: FollowerCampaign, before: FollowerCampaign | null | undefined): FollowerCampaign => {
      const next = { ...c, history: withCounts(c) };
      return JSON.stringify(next) === JSON.stringify(before) ? c : { ...next, updatedAt: now };
    };
    const next: FollowerCampaign =
      f.months?.length || f.sofar
        ? {
            ...refresh({
              ...f,
              ...words,
              months: monthsOf(f).map((m) =>
                stamp(
                  m,
                  saved.months?.find((x) => x.start === m.start),
                ),
              ),
              sofar: f.sofar ? stamp(f.sofar, saved.sofar) : null,
            }),
          }
        : { ...f, ...words, history: withCounts(f), updatedAt: now };
    if (await save((st) => ({ ...st, followers: { ...next, enabled: st.followers?.enabled ?? false } }), 'Follower numbers saved.')) setF(structuredClone(next));
  };

  const setShown = async (enabled: boolean) => {
    if (
      await save(
        (st) => ({ ...st, followers: { ...(st.followers ?? saved), enabled } }),
        enabled ? `${short} can now see the follower dashboard.` : `Hidden from ${short}.`,
      )
    ) {
      setF((x) => ({ ...x, enabled }));
    }
  };

  // Each month is kept on its own; the number boxes below edit one of them (or the campaign-so-far report). The words,
  // the ads' names and pictures, and the show/hide switch belong to the whole campaign.
  const multi = !!(f.months?.length || f.sofar);
  const records = multi
    ? [
        ...monthsOf(f).map((m) => ({ label: `${monthName(m.start)} (${fmtRange({ start: m.start, end: m.asOf }, false)})`, rec: m })),
        ...(f.sofar ? [{ label: `Campaign-so-far report (${fmtRange({ start: f.sofar.start, end: f.sofar.asOf }, false)})`, rec: f.sofar }] : []),
      ]
    : [];
  const [sel, setSel] = useState(() => Math.max(0, monthsOf(f).length - 1));
  const at = Math.min(sel, Math.max(0, records.length - 1));
  const rec: FollowerCampaign = multi ? records[at].rec : f;
  const isSofar = multi && !!f.sofar && at === records.length - 1;
  /** Changes the numbers of the record being edited, then works out the campaign so far again. */
  const setRec = (patch: Partial<FollowerCampaign>) =>
    setF((x) => {
      if (!(x.months?.length || x.sofar)) return { ...x, ...patch };
      if (isSofar) return refresh({ ...x, sofar: { ...x.sofar!, ...patch } });
      return refresh({ ...x, months: monthsOf(x).map((m, i) => (i === at ? { ...m, ...patch } : m)) });
    });
  /** Names and pictures: the campaign's own list of ads. */
  const setLooks = (ads: FollowerAd[]) => setF((x) => (x.months?.length || x.sofar ? refresh({ ...x, ads }) : { ...x, ads }));
  const updLook = (id: string, patch: Partial<FollowerAd>) => setLooks(f.ads.map((a) => (a.id === id ? { ...a, ...patch } : a)));
  /** One ad's numbers in the record being edited (added to it if it wasn't there). */
  const updAd = (id: string, patch: Partial<FollowerAd>) => {
    if (!multi) return updLook(id, patch);
    const look = f.ads.find((a) => a.id === id)!;
    const has = rec.ads.some((a) => a.id === id);
    setRec({
      ads: has
        ? rec.ads.map((a) => (a.id === id ? { ...a, ...patch } : a))
        : [
            ...rec.ads,
            { id, name: look.name, ...(look.metaName ? { metaName: look.metaName } : {}), spend: 0, follows: null, profileVisits: 0, views: 0, reach: null, ...patch },
          ],
    });
  };
  const removeAd = (id: string) =>
    setF((x) => {
      const drop = (c: FollowerCampaign): FollowerCampaign => ({ ...c, ads: c.ads.filter((a) => a.id !== id) });
      if (!(x.months?.length || x.sofar)) return drop(x);
      return refresh({ ...drop(x), months: monthsOf(x).map(drop), sofar: x.sofar ? drop(x.sofar) : null });
    });
  const updPage = (i: number, patch: Partial<FollowerPage>) => setRec({ pages: rec.pages.map((p, j) => (j === i ? { ...p, ...patch } : p)) });

  const addImages = async (id: string, files: File[]) => {
    try {
      const keys: string[] = [];
      for (const file of files) keys.push((await api.uploadFile(await compressImage(file, 1600), 'image/jpeg')).key);
      setF((x) => {
        const ads = x.ads.map((a) => (a.id === id ? { ...a, imageKeys: [...(a.imageKeys ?? []), ...keys] } : a));
        return x.months?.length || x.sofar ? refresh({ ...x, ads }) : { ...x, ads };
      });
      toast('Image added. Press Save when you’re done.');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Upload failed.', 'error');
    }
  };

  return (
    <>
      <PanelTitle title="Follower ads">
        The numbers behind the Follower ads tab. Each month, drop all of Claude's report files below at once, check what was found, and press Save. Each month is kept on
        its own, and the campaign so far adds them up (people reached is never added across months). You can also type numbers in by hand, and add each ad's pictures
        under Ads.
      </PanelTitle>

      <Card className={f.enabled ? '!border-good/60' : '!border-warn/70'}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="flex items-center gap-2 font-semibold">
              {f.enabled ? (
                <Badge tone="good" icon="eye">
                  {short} can see it
                </Badge>
              ) : (
                <Badge tone="neutral" icon="eyeOff">
                  Hidden from {short}
                </Badge>
              )}
            </p>
            <p className="mt-1 text-sm text-ink2">
              {f.enabled
                ? `${short}'s link opens on the Follower ads tab, with a Website ads tab next to it.`
                : `Check it on the Dashboard tab first. While it's hidden, ${short} only sees the website ads.`}
            </p>
          </div>
          <Button variant={f.enabled ? 'secondary' : 'primary'} icon={f.enabled ? 'eyeOff' : 'eye'} onClick={() => void setShown(!f.enabled)}>
            {f.enabled ? `Hide from ${short}` : `Show to ${short}`}
          </Button>
        </div>
      </Card>

      {f.savedRange && (
        <Note tone="warn">
          <strong className="font-semibold">The saved follower numbers weren't split into months.</strong> They cover {fmtRange(f.savedRange)}, not November 1–30, so
          nothing was changed and December wasn't added. Ask Claude to look at it before uploading.
        </Note>
      )}
      <BackupLink />

      <div className="sticky top-14 z-30 -mx-2 flex items-center justify-end gap-2 rounded-lg px-2 py-2 backdrop-blur">
        <span className="mr-auto text-xs text-muted">Last saved {fmtDateTime(saved.updatedAt)}</span>
        {dirty && <span className="text-sm text-ink2">Unsaved changes</span>}
        <Button
          disabled={!dirty}
          onClick={() => {
            setF(structuredClone(saved));
            setResetKey((k) => k + 1);
          }}
        >
          Undo
        </Button>
        <Button variant="primary" icon="check" disabled={!dirty} onClick={() => void saveAll()}>
          Save
        </Button>
      </div>

      <ReportUpload
        f={f}
        onApply={(next, kind) => {
          setF(next);
          const months = monthsOf(next);
          setSel(
            kind === 'sofar' && next.sofar
              ? months.length
              : Math.max(
                  0,
                  months.findIndex((m) => m.start === kind),
                ),
          );
          toast('Numbers filled in from the report. Check them, then press Save.');
        }}
      />

      {multi && (
        <Card>
          <Field
            label="Numbers to edit by hand"
            hint="The dates, spend, ad numbers and page numbers below belong to this month. Names, pictures and words are for the whole campaign."
          >
            <select className={inputClass} value={at} onChange={(e) => setSel(Number(e.target.value))}>
              {records.map((r, i) => (
                <option key={r.label} value={i}>
                  {r.label}
                </option>
              ))}
            </select>
          </Field>
        </Card>
      )}

      <Group title="Campaign">
        <Field label="Name (report title)" className="sm:col-span-2">
          <input className={inputClass} value={f.name} onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <Field label="Start date">
          <input type="date" className={inputClass} value={rec.start} onChange={(e) => e.target.value && setRec({ start: e.target.value })} />
        </Field>
        <Field label="Numbers through" hint="The last day the numbers below cover.">
          <input type="date" className={inputClass} value={rec.asOf} onChange={(e) => e.target.value && setRec({ asOf: e.target.value })} />
        </Field>
        <Field label="Ranges" hint="Separate with commas." className="sm:col-span-2">
          <input
            className={inputClass}
            value={f.locations.join(', ')}
            onChange={(e) =>
              set({
                locations: e.target.value
                  .split(',')
                  .map((x) => x.trim())
                  .filter(Boolean),
              })
            }
          />
        </Field>
        <Field label="Where the ads run" className="sm:col-span-2">
          <input className={inputClass} value={f.areaNote} onChange={(e) => set({ areaNote: e.target.value })} />
        </Field>
        <Num
          label="Campaign spend ($)"
          value={rec.adSpend ?? null}
          step={0.01}
          onChange={(v) => setRec({ adSpend: v })}
          hint="Ads Manager campaign total. Leave empty to add up the ads below."
        />
        <Num
          label="People reached by the ads"
          value={rec.adReach ?? null}
          onChange={(v) => setRec({ adReach: v })}
          hint="Ads Manager, campaign total (reach can't be added up across ads)."
        />
        <Field label="Followers counted on" hint="The day the “followers now” totals were read.">
          <input type="date" className={inputClass} value={rec.countedOn ?? rec.asOf} onChange={(e) => e.target.value && setRec({ countedOn: e.target.value })} />
        </Field>
      </Group>

      <Card>
        <h2 className="text-base font-semibold">The ads</h2>
        <p className="mt-1 text-sm text-ink2">
          From Meta Ads Manager, each ad's totals since the start date. “Name in Ads Manager” must match exactly for uploads to find the ad.
        </p>
        <ul className="mt-3 space-y-3">
          {f.ads.map((look) => {
            const a = rec.ads.find((x) => x.id === look.id) ?? { ...look, spend: 0, follows: null, igFollows: null, profileVisits: 0, views: 0, reach: null };
            return (
              <li key={look.id} className="rounded-lg border border-line p-3">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
                  <Field label="Name PMT sees" className="col-span-2 sm:col-span-3">
                    <input className={inputClass} value={look.name} onChange={(e) => updLook(look.id, { name: e.target.value })} />
                  </Field>
                  <Field label="Name in Ads Manager" className="col-span-2 sm:col-span-3">
                    <input className={inputClass} value={look.metaName ?? ''} onChange={(e) => updLook(look.id, { metaName: e.target.value })} />
                  </Field>
                  <Num label="Spent ($)" value={a.spend} step={0.01} onChange={(v) => updAd(look.id, { spend: v ?? 0 })} />
                  <Num
                    label="Follows credited (Follows or likes)"
                    value={a.follows}
                    onChange={(v) => updAd(look.id, { follows: v })}
                    hint="Empty when the report didn't have it."
                  />
                  <Num label="Instagram follows" value={a.igFollows ?? null} onChange={(v) => updAd(look.id, { igFollows: v })} />
                  <Num label="Results (profile + Page visits)" value={a.profileVisits} onChange={(v) => updAd(look.id, { profileVisits: v ?? 0 })} />
                  <Num label="Impressions" value={a.views} onChange={(v) => updAd(look.id, { views: v ?? 0 })} />
                  <Num label="Reach" value={a.reach ?? null} onChange={(v) => updAd(look.id, { reach: v })} />
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {(look.imageKeys ?? []).map((k) => (
                    <span key={k} className="relative">
                      <img src={fileUrl(k, { kind: 'admin' }) ?? undefined} alt="" className="h-14 w-14 rounded-md object-cover" />
                      <button
                        type="button"
                        aria-label="Remove image"
                        onClick={() => updLook(look.id, { imageKeys: (look.imageKeys ?? []).filter((x) => x !== k) })}
                        className="focus-ring absolute -right-1.5 -top-1.5 rounded-full bg-ink px-1.5 text-xs font-bold text-page"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                  <label className="focus-ring inline-flex cursor-pointer items-center rounded-md border border-line px-2.5 py-1 text-xs font-semibold hover:bg-surface2">
                    Add ad image
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      className="sr-only"
                      onChange={(e) => {
                        const list = [...(e.target.files ?? [])];
                        e.target.value = '';
                        if (list.length) void addImages(look.id, list);
                      }}
                    />
                  </label>
                  <Button size="sm" icon="trash" className="ml-auto" onClick={() => removeAd(look.id)}>
                    Remove ad
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
        <Button
          icon="plus"
          className="mt-3"
          onClick={() => setLooks([...f.ads, { id: newId('fad'), name: 'New ad', spend: 0, follows: null, profileVisits: 0, views: 0 }])}
        >
          Add an ad
        </Button>
      </Card>

      {rec.pages.map((p, i) => (
        <Card key={p.platform}>
          <h2 className="text-base font-semibold">{PLATFORM_LABEL[p.platform]}</h2>
          <p className="mt-1 text-sm text-ink2">
            From Business Suite Insights, with the dates set from the start date to “Numbers through”. Leave a box empty if you don't have it.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Num label={`Followers on ${fmtDate(rec.start)}`} value={p.startFollowers} onChange={(v) => updPage(i, { startFollowers: v ?? 0 })} />
            <Num label="Followers now (lifetime)" value={p.nowFollowers} onChange={(v) => updPage(i, { nowFollowers: v ?? 0 })} />
            <Num label="Follows" value={p.follows} onChange={(v) => updPage(i, { follows: v ?? 0 })} />
            <Num label="Unfollows" value={p.unfollows} onChange={(v) => updPage(i, { unfollows: v })} />
            <Num label={p.platform === 'facebook' ? 'Page visits' : 'Profile visits'} value={p.visits ?? null} onChange={(v) => updPage(i, { visits: v })} />
            <Num label={p.platform === 'facebook' ? 'Viewers' : 'Reach'} value={p.reach} onChange={(v) => updPage(i, { reach: v })} />
            <Num label="Views" value={p.views} onChange={(v) => updPage(i, { views: v })} />
            <Num label="Content interactions" value={p.interactions} onChange={(v) => updPage(i, { interactions: v })} />
            <Num label="Conversations started" value={p.messagers} onChange={(v) => updPage(i, { messagers: v })} />
          </div>
          <Field label="Top cities (one per line: city, then %)" className="mt-3" hint="From Insights → Audience → Top cities. Leave empty to hide.">
            <textarea
              className={inputClass}
              rows={4}
              value={p.topCities.map((c) => `${c.city} ${Math.round(c.share * 1000) / 10}%`).join('\n')}
              onChange={(e) => updPage(i, { topCities: parseCities(e.target.value) })}
            />
          </Field>
        </Card>
      ))}

      <Card>
        <h2 className="text-base font-semibold">Followers over time</h2>
        <p className="mt-1 text-sm text-ink2">
          Saving adds the start and “Numbers through” counts here automatically. The growth line shows on the dashboard once there are 3 dates.
        </p>
        <ul className="mt-3 divide-y divide-line text-sm">
          {withCounts(rec).map((h) => (
            <li key={h.date} className="flex items-center justify-between gap-3 py-1.5">
              <span>{fmtDate(h.date, true)}</span>
              <span className="tabular text-ink2">
                Instagram {h.instagram} · Facebook {h.facebook}
              </span>
              <Button
                size="sm"
                icon="trash"
                disabled={h.date === rec.start || h.date === rec.asOf}
                onClick={() => setRec({ history: rec.history.filter((x) => x.date !== h.date) })}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <h2 className="text-base font-semibold">What people are asking</h2>
        <p className="mt-1 text-sm text-ink2">Short summaries of questions in messages and comments. No names.</p>
        <ul className="mt-3 space-y-2">
          {f.questions.map((q, i) => (
            <li key={i} className="flex gap-2">
              <input className={inputClass} value={q} onChange={(e) => set({ questions: f.questions.map((x, j) => (j === i ? e.target.value : x)) })} />
              <Button size="sm" icon="trash" onClick={() => set({ questions: f.questions.filter((_, j) => j !== i) })}>
                Remove
              </Button>
            </li>
          ))}
        </ul>
        <Button icon="plus" className="mt-3" onClick={() => set({ questions: [...f.questions, ''] })}>
          Add a question
        </Button>
      </Card>

      <Card>
        <h2 className="text-base font-semibold">Why followers matter</h2>
        <p className="mt-1 text-sm text-ink2">The value points {short} reads next to the “what it takes to pay for the ads” box.</p>
        <div className="mt-3">
          <RichEditor key={`why-${resetKey}`} html={f.whyHtml} onChange={(whyHtml) => set({ whyHtml })} label="Why followers matter" />
        </div>
        <div className="mt-3 sm:w-72">
          <Num
            label="Price of Basic + Intermediate + ARC Level 1 ($)"
            value={f.ladderPrice}
            onChange={(v) => set({ ladderPrice: v ?? 0 })}
            hint="Used for “if they keep training” in the value table."
          />
        </div>
      </Card>

      <Card>
        <h2 className="text-base font-semibold">Next steps</h2>
        <div className="mt-3">
          <RichEditor key={`next-${resetKey}`} html={f.nextHtml} onChange={(nextHtml) => set({ nextHtml })} label="Next steps" />
        </div>
      </Card>

      {dirty && <Note tone="warn">You have unsaved changes. Press Save at the top.</Note>}
    </>
  );
}

/** History with the start and latest counts filled in from the page numbers. */
function withCounts(f: FollowerCampaign): FollowerCount[] {
  const count = (pick: (p: FollowerPage) => number) => (platform: FollowerPage['platform']) => {
    const p = f.pages.find((x) => x.platform === platform);
    return p ? pick(p) : 0;
  };
  const startOf = count((p) => p.startFollowers);
  const nowOf = count((p) => p.nowFollowers);
  const rows = new Map(f.history.map((h) => [h.date, h]));
  rows.set(f.start, { date: f.start, instagram: startOf('instagram'), facebook: startOf('facebook') });
  const countedOn = f.countedOn ?? f.asOf;
  rows.set(countedOn, { date: countedOn, instagram: nowOf('instagram'), facebook: nowOf('facebook') });
  return [...rows.values()].filter((h) => h.date >= f.start && h.date <= countedOn).sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** Downloads the dashboard as it was saved before months were kept separately. */
function BackupLink() {
  const { toast } = useAdmin();
  const [busy, setBusy] = useState(false);
  const get = async () => {
    setBusy(true);
    try {
      const b = await api.backup();
      const url = URL.createObjectURL(new Blob([JSON.stringify(b, null, 2)], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `pmt-dashboard-backup-${b.savedAt.slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not get the backup.', 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <p className="text-xs text-muted">
      A copy of the dashboard as it was saved before each month was kept on its own (November) is stored on the server.{' '}
      <button type="button" className="focus-ring rounded font-semibold text-accentink underline" disabled={busy} onClick={() => void get()}>
        {busy ? 'Getting it…' : 'Download the backup'}
      </button>
    </p>
  );
}

const FILE_TONE: Record<FileNote['status'], string> = { used: 'Used', same: 'Same numbers', unused: 'Not used yet', skipped: 'Skipped', error: 'Couldn’t open' };

function ReportUpload({ f, onApply }: { f: FollowerCampaign; onApply: (next: FollowerCampaign, kind: 'sofar' | string) => void }) {
  const [res, setRes] = useState<ReadResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);

  const read = async (list: File[]) => {
    if (!list.length) return;
    setBusy(true);
    try {
      const files = await Promise.all(list.map(async (file) => ({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) })));
      setRes(await readFollowerFiles(files, readWorkbook));
    } catch {
      setRes({ report: null, warnings: [], errors: ['Those files could not be opened.'], used: [], skipped: [], files: [], missing: [] });
    } finally {
      setBusy(false);
    }
  };
  const r = res?.report ?? null;
  const ig = r?.pages.instagram;
  const fb = r?.pages.facebook;
  const place = r ? placeOf(f, r) : null;
  const newAds = r ? r.ads.filter((a) => !f.ads.some((x) => (x.metaName ?? '').toLowerCase() === a.metaName.toLowerCase())) : [];
  const credited = r?.extra?.adStats ? r.extra.adStats.followsCredited : undefined;

  return (
    <Card>
      <h2 className="text-base font-semibold">Upload the report</h2>
      <p className="mt-1 max-w-3xl text-sm text-ink2">
        Drop in everything Claude's report gives you, all at once: the <strong>.json</strong>, the <strong>CSV .zip</strong>, the two <strong>ALL_METRICS</strong> CSVs,
        the <strong>Excel</strong> workbook and the PDF, for one month or for the campaign so far. Any of the data files works on its own too; the same numbers in several
        files are only counted once, and PDFs and pictures are skipped. Nothing changes for PMT until you press Save.
      </p>
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void read([...e.dataTransfer.files]);
        }}
        className={cx(
          'mt-3 flex cursor-pointer flex-col items-center gap-1 rounded-lg border-2 border-dashed px-4 py-6 text-center',
          over ? 'border-accent bg-accent/5' : 'border-line hover:border-accent',
        )}
      >
        <Icon name="upload" className="h-6 w-6 text-ink2" />
        <span className="font-semibold">{busy ? 'Reading…' : 'Drop the report files here, or tap to choose'}</span>
        <span className="text-xs text-muted">.zip · .json · .csv · .xlsx (PDFs and pictures are skipped)</span>
        <input
          type="file"
          multiple
          accept=".zip,.json,.csv,.xlsx,.pdf,.md,image/*,application/zip,application/json,text/csv"
          className="sr-only"
          disabled={busy}
          onChange={(e) => {
            const list = [...(e.target.files ?? [])];
            e.target.value = '';
            void read(list);
          }}
        />
      </label>
      <p className="mt-2 flex flex-wrap gap-3 text-sm">
        <a className="font-semibold text-accentink underline" href="/report-kit/follower-report-guide.md" download>
          Download the report guide (what to pull each month, with the request to paste into Claude)
        </a>
      </p>

      {res && !r && (
        <div className="mt-3 space-y-2">
          <Note tone="warn">
            <strong className="font-semibold">Nothing could be used.</strong> {res.errors.join(' ')}
          </Note>
          <FileList files={res.files} />
        </div>
      )}
      {r && res && place && (
        <div className="mt-4 rounded-lg border border-line p-3">
          <p className="text-sm font-semibold">Found:</p>
          <ul className="mt-2 space-y-1 text-sm">
            <li>
              <strong>Dates:</strong> {fmtRange({ start: r.periodStart, end: r.periodEnd })}
            </li>
            <li className="rounded-md bg-accent/10 px-2 py-1">
              {place.kind === 'sofar' ? (
                <>
                  <strong>Read as the campaign so far.</strong> It starts on the campaign's first day, so it's used as is for the campaign totals while it reaches the
                  newest month. {place.replaces ? `It replaces the campaign-so-far report you uploaded before (${fmtRange(place.replaces, false)}).` : ''} Each month's
                  own numbers stay as they are.
                </>
              ) : (
                <>
                  <strong>Read as one month: {place.label}.</strong>{' '}
                  {place.replaces
                    ? `It replaces the ${place.label} numbers saved before (${fmtRange(place.replaces, false)}).`
                    : `Added as its own month; ${
                        monthsOf(f)
                          .map((m) => monthName(m.start))
                          .join(' and ') || 'the saved numbers'
                      } ${monthsOf(f).length === 1 ? 'stays' : 'stay'} as ${monthsOf(f).length === 1 ? 'it is' : 'they are'}.`}{' '}
                  The campaign so far adds the months up, except people reached, which can't be added across months.
                </>
              )}
            </li>
            {r.totals && (
              <li>
                <strong>Follower ads:</strong> {r.ads.length} ads, {money(r.totals.spend)} spent,{' '}
                {r.totals.reach !== null ? `${int(r.totals.reach)} people reached, ` : ''}
                {int(r.totals.results)} page visits,{' '}
                {credited != null ? `${int(credited)} follows credited to the ads` : 'follows credited to the ads: not in these files (left as it was)'}
              </li>
            )}
            {r.extra && <ExtrasFound x={r.extra} />}
            {(['instagram', 'facebook'] as const).map((p) => {
              const t = p === 'instagram' ? ig : fb;
              const now = r.followers[p];
              const start = r.startFollowers?.[p];
              return t || now ? (
                <li key={p}>
                  <strong>{PLATFORM_LABEL[p]}:</strong> {t ? `${int(t.newFollows)} new follows` : 'no page totals'}
                  {t?.unfollows != null ? `, ${int(t.unfollows)} unfollows` : ''}
                  {start !== undefined ? `, ${int(start)} followers at the start` : ''}
                  {now ? `, ${int(now.total)} on ${fmtDate(now.date)}` : ''}
                  {t?.views != null ? `, ${int(t.views)} views` : ''}
                  {t?.conversations != null ? `, ${int(t.conversations)} messaged` : ''}
                </li>
              ) : null;
            })}
            {r.daily.length > 0 && (
              <li>
                <strong>Follows per day:</strong> {r.daily.length} days ({fmtRange({ start: r.daily[0].date, end: r.daily[r.daily.length - 1].date }, false)})
                {r.baseline ? `, with no ads ${fmtRange(r.baseline, false)} to compare against` : ''}
              </li>
            )}
            {r.otherCampaigns?.map((c) => (
              <li key={c.name}>
                <strong>Not counted:</strong> {c.name} ({money(c.spend)}
                {c.detail ? `, ${c.detail}` : ''}), not a follower ad
              </li>
            ))}
            {newAds.length > 0 && (
              <li>
                <strong>New ads to add:</strong> {newAds.map((a) => a.metaName).join(', ')}
              </li>
            )}
          </ul>
          {res.missing.length > 0 && (
            <div className="mt-2">
              <Note tone="warn">
                <strong className="font-semibold">Not in these files:</strong>
                <ul className="mt-1 list-disc pl-5">
                  {res.missing.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              </Note>
            </div>
          )}
          {res.warnings.map((w) => (
            <div key={w} className="mt-2">
              <Note tone="warn">{w}</Note>
            </div>
          ))}
          <FileList files={res.files} />
          {f.savedRange && (
            <div className="mt-2">
              <Note tone="warn">The saved numbers weren't split into months (see the note at the top), so this can't be added yet.</Note>
            </div>
          )}
          <div className="mt-3 flex gap-2">
            <Button
              variant="primary"
              icon="check"
              disabled={!!f.savedRange}
              onClick={() => {
                onApply(
                  addReport(f, r, () => newId('fad')),
                  place.kind === 'sofar' ? 'sofar' : r.periodStart.slice(0, 7) + '-01',
                );
                setRes(null);
              }}
            >
              Use these numbers
            </Button>
            <Button onClick={() => setRes(null)}>Cancel</Button>
          </div>
        </div>
      )}
    </Card>
  );
}

/** Every file, and what came of it. */
function FileList({ files }: { files: FileNote[] }) {
  if (!files.length) return null;
  const skipped = files.filter((x) => x.status === 'skipped' || x.status === 'error').length;
  return (
    <details className="mt-2 text-xs" open={skipped > 0 && files.length <= 8}>
      <summary className="cursor-pointer text-ink2">
        {files.length} file{files.length === 1 ? '' : 's'}: {files.filter((x) => x.status === 'used').length} used
        {files.some((x) => x.status === 'same') ? `, ${files.filter((x) => x.status === 'same').length} with the same numbers as another file` : ''}
        {files.some((x) => x.status === 'unused') ? `, ${files.filter((x) => x.status === 'unused').length} not used yet` : ''}
        {skipped ? `, ${skipped} skipped` : ''}
      </summary>
      <ul className="mt-1 max-h-72 space-y-1 overflow-auto rounded-md border border-line p-2">
        {files.map((x) => (
          <li key={x.name} className="grid grid-cols-1 gap-x-2 sm:grid-cols-[minmax(0,16rem),minmax(0,1fr)]">
            <span className="break-all font-semibold text-ink">{x.name}</span>
            <span className="text-ink2">
              <span className={cx('font-semibold', x.status === 'skipped' || x.status === 'error' ? 'text-ink' : 'text-muted')}>{FILE_TONE[x.status]}.</span>{' '}
              {x.detail.replace(/^(Used|Skipped|Not used yet): ?/, '')}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** The extra pieces the dashboard's sections are built from, one line each. */
function ExtrasFound({ x }: { x: NonNullable<FollowerReport['extra']> }) {
  const parts = [
    x.placements?.length ? `${x.placements.length} placements` : null,
    x.ageBands?.length ? 'ages' : null,
    x.genders?.length ? 'men and women' : null,
    x.phases?.length ? `${x.phases.length} test stretches` : null,
    x.dailyVisits?.length ? `visits for ${x.dailyVisits.length} days` : null,
  ].filter(Boolean);
  const c = x.content;
  const l = x.leads;
  return (
    <>
      {parts.length > 0 && (
        <li>
          <strong>Ad details:</strong> {parts.join(', ')}
        </li>
      )}
      {c && (
        <li>
          <strong>Content:</strong> {int(c.feedPosts)} posts ({int(c.reels)} reels), {int(c.stories)} stories, {c.top.length} top posts
        </li>
      )}
      {x.notes && x.notes.length > 0 && (
        <li>
          <strong>Report notes:</strong> {x.notes.length} findings, on your Platform breakdown tab
        </li>
      )}
      {l && (
        <li>
          <strong>Conversations:</strong> {int(l.total)} people asked about a class (
          {Object.entries(l.byTemperature)
            .map(([k, v]) => `${v} ${k.toLowerCase()}`)
            .join(', ')}
          ), {l.people.length} logged{x.inbox ? ', plus the inbox check (only you see it)' : ''}
        </li>
      )}
    </>
  );
}

/** Every sheet of an Excel workbook, as raw rows. */
async function readWorkbook(bytes: Uint8Array) {
  const sheets = await readXlsxFile(new Blob([bytes as Uint8Array<ArrayBuffer>]));
  return sheets.map((s) => ({ sheet: s.sheet, data: s.data as unknown[][] }));
}

function parseCities(text: string): FollowerPage['topCities'] {
  return text.split('\n').flatMap((line) => {
    const m = /^(.*?)[\s,]+(\d+(?:\.\d+)?)\s*%?\s*$/.exec(line.trim());
    return m && m[1] ? [{ city: m[1].trim(), share: Number(m[2]) / 100 }] : [];
  });
}

function Num({ label, value, onChange, step = 1, hint }: { label: string; value: number | null; onChange: (v: number | null) => void; step?: number; hint?: string }) {
  return (
    <Field label={label} hint={hint}>
      <input
        type="number"
        min={0}
        step={step}
        inputMode="decimal"
        className={inputClass}
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value.trim() === '' ? null : Math.max(0, Number(e.target.value)))}
      />
    </Field>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <h2 className="text-base font-semibold">{title}</h2>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-4">{children}</div>
    </Card>
  );
}
