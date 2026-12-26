import { useState } from 'react';
import { PLACEMENTS, type AdsConfig, type PlacementId } from '@tpg/core';
import { db, ok, type Campaign, type Stat } from './api';
import { loadConfig, putConfig } from './settings';
import { Check, day, Dialog, Field, Loaded, Num, Section, useLoad, useSave } from './ui';

export const PLACE: Record<PlacementId, [string, string]> = {
  lobby_break: ['Lobby', 'After a player taps “I’m ready”, while waiting for the host.'],
  game_over: ['After a game', 'A few seconds after the final results.'],
  rewarded: ['Optional reward', 'Only when a player asks to watch one to open Premium card colors for a day.'],
};

export function AdSettings() {
  const q = useLoad(loadConfig);
  return <><h1>Ad settings</h1><Loaded q={q}>{(c) => <AdForm start={c.ads} />}</Loaded></>;
}
function AdForm({ start }: { start: AdsConfig }) {
  const [a, set] = useState(start);
  const { save, busy } = useSave();
  const place = (id: PlacementId, patch: Partial<AdsConfig['placements'][PlacementId]>) => set({ ...a, placements: { ...a.placements, [id]: { ...a.placements[id], ...patch } } });
  return <>
    <Section title="Everywhere" note="Phones pick up changes the next time the app is opened. Ads never appear on a card or during a round, whatever is set here.">
      <Check label="Show ads" help="The main switch, for sponsors and Google together." value={a.enabled} onChange={(enabled) => set({ ...a, enabled })} />
      <Check label="Use Google ads when no sponsor is live" value={a.networkEnabled} onChange={(networkEnabled) => set({ ...a, networkEnabled })} />
      <div className="grid">
        <Num label="Seconds between ads" value={a.minSecondsBetween} min={30} max={86400} onChange={(minSecondsBetween) => set({ ...a, minSecondsBetween })} />
        <Num label="Most ads a day, per phone" value={a.dailyCap} min={0} max={100} onChange={(dailyCap) => set({ ...a, dailyCap })} />
        <Num label="Close button appears after (seconds)" help="Sponsor ads. 5 at most." value={a.skipAfterSeconds} min={0} max={5} onChange={(skipAfterSeconds) => set({ ...a, skipAfterSeconds })} />
      </div>
    </Section>
    {PLACEMENTS.map((id) => { const p = a.placements[id]; return <Section key={id} title={PLACE[id][0]} note={PLACE[id][1]}>
      <Check label="On" value={p.enabled} onChange={(enabled) => place(id, { enabled })} />
      <div className="grid">
        {id === 'rewarded' ? null : <Num label="Show every" help="1 = every time, 2 = every second time" value={p.everyN} min={1} max={50} onChange={(everyN) => place(id, { everyN })} />}
        <Num label="Most a day here" value={p.dailyCap} min={0} max={100} onChange={(dailyCap) => place(id, { dailyCap })} />
        <Num label="Longest sponsor video (seconds)" value={p.maxSeconds} min={5} max={30} onChange={(maxSeconds) => place(id, { maxSeconds })} />
      </div></Section>; })}
    <button className="primary" disabled={busy} onClick={() => save(() => putConfig('ads', a))}>Save ad settings</button>
  </>;
}

const blank = { sponsor: '', headline: '', kind: 'image', media_url: '', click_url: '', seconds: 5, weight: 1, placements: ['lobby_break'], starts_at: new Date().toISOString(), ends_at: null, status: 'draft', approved: false } as unknown as Campaign;
export function Campaigns() {
  const q = useLoad(async () => {
    const [list, stats] = await Promise.all([ok(db.from('ad_campaigns').select('*').neq('status', 'removed').order('created_at', { ascending: false })), ok(db.from('ad_stats_daily').select('*').order('day', { ascending: false }).limit(1000))]);
    return { list: list as Campaign[], stats: stats as Stat[] };
  });
  const { save, busy } = useSave();
  const [edit, setEdit] = useState<Campaign | null>(null);
  const status = (c: Campaign, s: Campaign['status'], done: string) => save(async () => { await ok(db.from('ad_campaigns').update({ status: s }).eq('id', c.id)); await q.load(); }, done);
  return <><div className="head"><h1>Sponsor campaigns</h1><button className="primary" onClick={() => setEdit(blank)}>New campaign</button></div>
    <Loaded q={q}>{({ list, stats }) => list.length === 0 ? <p className="muted">No campaigns yet. Sponsor ads run before Google ads and cost nothing to serve except storage traffic.</p> : <div className="scroll"><table>
      <thead><tr><th>Sponsor</th><th>Where</th><th>Dates</th><th>State</th><th className="n">Shown</th><th className="n">Finished</th><th className="n">Opened</th><th><span className="sr">Actions</span></th></tr></thead>
      <tbody>{list.map((c) => {
        const s = stats.filter((x) => x.campaign_id === c.id), sum = (k: 'impressions' | 'completes' | 'clicks') => s.reduce((n, x) => n + x[k], 0).toLocaleString();
        const now = Date.now(), over = c.ends_at && Date.parse(c.ends_at) <= now, later = Date.parse(c.starts_at) > now;
        const state = c.status === 'live' ? (over ? 'Ended' : later ? 'Scheduled' : 'Live') : c.status === 'paused' ? 'Paused' : 'Draft';
        return <tr key={c.id}><td><strong>{c.sponsor}</strong><br /><small>{c.headline}</small></td><td>{c.placements.map((p) => PLACE[p as PlacementId][0]).join(', ')}</td><td>{day(c.starts_at)}{c.ends_at ? ` to ${day(c.ends_at)}` : ' onwards'}</td>
          <td><span className={`state ${state.toLowerCase()}`}>{state}</span></td><td className="n">{sum('impressions')}</td><td className="n">{sum('completes')}</td><td className="n">{sum('clicks')}</td>
          <td className="actions"><button onClick={() => setEdit(c)}>Edit</button>
            {c.status === 'live' ? <button disabled={busy} onClick={() => status(c, 'paused', 'Paused')}>Pause</button> : <button disabled={busy || !c.approved} title={c.approved ? '' : 'Approve it first: open Edit'} onClick={() => status(c, 'live', 'Live')}>Go live</button>}
            <button className="danger" disabled={busy} onClick={() => { if (confirm(`Remove ${c.sponsor}? It stops running. Its numbers are kept.`)) void status(c, 'removed', 'Removed'); }}>Remove</button></td></tr>;
      })}</tbody></table></div>}</Loaded>
    {edit ? <CampaignForm start={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); void q.load(); }} /> : null}</>;
}

const local = (iso: string | null) => { if (!iso) return ''; const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
const videoSeconds = (f: File) => new Promise<number>((res, rej) => { const v = document.createElement('video'); v.preload = 'metadata'; v.onloadedmetadata = () => { URL.revokeObjectURL(v.src); res(v.duration); }; v.onerror = () => rej(new Error('This video cannot be read. Use an MP4 (H.264).')); v.src = URL.createObjectURL(f); });

function CampaignForm({ start, onClose, onSaved }: { start: Campaign; onClose: () => void; onSaved: () => void }) {
  const [c, set] = useState(start);
  const { save, busy } = useSave();
  const up = (patch: Partial<Campaign>) => set({ ...c, ...patch });
  // New artwork or a new link has to be approved again.
  const material = (patch: Partial<Campaign>) => up({ ...patch, approved: false });
  const upload = (f?: File) => f && save(async () => {
    const ext = ({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'video/mp4': 'mp4' } as Record<string, string>)[f.type];
    if (!ext) throw new Error('Use a PNG, JPG, WebP or MP4 file.');
    if (f.size > 50 * 1024 * 1024) throw new Error('The file is over 50 MB.');
    const seconds = ext === 'mp4' ? Math.ceil(await videoSeconds(f)) : 5;
    if (seconds > 30) throw new Error('Videos can be 30 seconds at most.');
    const path = `${crypto.randomUUID()}.${ext}`;
    const { error } = await db.storage.from('sponsor').upload(path, f, { contentType: f.type, cacheControl: '31536000' });
    if (error) throw new Error(error.message);
    material({ kind: ext === 'mp4' ? 'video' : 'image', seconds, media_url: db.storage.from('sponsor').getPublicUrl(path).data.publicUrl });
  }, 'Uploaded');
  const submit = () => save(async () => {
    if (!c.sponsor.trim()) throw new Error('Enter the sponsor’s name.');
    if (!c.media_url) throw new Error('Add an image or video.');
    if (!c.placements.length) throw new Error('Choose at least one place.');
    if (c.click_url && !/^https:\/\//.test(c.click_url)) throw new Error('The link must start with https://');
    const { id, created_at: _created, ...rest } = c;
    const row = { ...rest, sponsor: c.sponsor.trim(), click_url: c.click_url || null, status: c.status === 'live' && !c.approved ? 'paused' : c.status };
    await ok(id ? db.from('ad_campaigns').update(row).eq('id', id) : db.from('ad_campaigns').insert(row));
    onSaved();
  });
  return <Dialog title={start.id ? 'Edit campaign' : 'New campaign'} onClose={onClose}>
    <div className="grid"><Field label="Sponsor"><input value={c.sponsor} maxLength={60} onChange={(e) => up({ sponsor: e.target.value })} /></Field><Field label="Headline (optional)"><input value={c.headline} maxLength={90} onChange={(e) => material({ headline: e.target.value })} /></Field></div>
    <Field label="Image or video" help="PNG, JPG, WebP or MP4, up to 50 MB and 30 seconds. Upright 9:16 fits best. Videos start silent."><input type="file" accept="image/png,image/jpeg,image/webp,video/mp4" disabled={busy} onChange={(e) => void upload(e.target.files?.[0])} /></Field>
    {c.media_url ? c.kind === 'video' ? <video className="preview" src={c.media_url} controls muted playsInline /> : <img className="preview" src={c.media_url} alt="Preview" /> : null}
    <Field label="Link (optional)"><input type="url" placeholder="https://" value={c.click_url ?? ''} onChange={(e) => material({ click_url: e.target.value })} /></Field>
    <fieldset><legend>Where it can run</legend>{PLACEMENTS.map((p) => <Check key={p} label={PLACE[p][0]} value={c.placements.includes(p)} onChange={(v) => up({ placements: v ? [...c.placements, p] : c.placements.filter((x) => x !== p) })} />)}</fieldset>
    <div className="grid"><Field label="Starts"><input type="datetime-local" value={local(c.starts_at)} onChange={(e) => e.target.value && up({ starts_at: new Date(e.target.value).toISOString() })} /></Field><Field label="Ends (optional)"><input type="datetime-local" value={local(c.ends_at)} onChange={(e) => up({ ends_at: e.target.value ? new Date(e.target.value).toISOString() : null })} /></Field>
      <Num label="Share of showings" help="2 runs twice as often as 1. 0 stops it." value={c.weight} min={0} max={100} onChange={(weight) => up({ weight })} />{c.kind === 'image' ? <Num label="Seconds on screen" value={c.seconds} min={1} max={30} onChange={(seconds) => up({ seconds })} /> : null}</div>
    <Check label="Approved" help="I have the right to use this. It is truthful, suits players aged 13 and over, and contains no gambling, alcohol, tobacco, drugs, weapons, adult or political content." value={c.approved} onChange={(approved) => up({ approved })} />
    <button className="primary" disabled={busy} onClick={submit}>Save campaign</button>
  </Dialog>;
}
