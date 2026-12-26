import { useState } from 'react';
import { DEFAULT_CONFIG, isHex, RULE_DEFS, RULE_GROUPS, RULE_KEYS, sanitizeConfig, type PremiumFeature, type PublicConfig, type Rules } from '@tpg/core';
import { db, ok } from './api';
import { Check, Field, Loaded, Num, Section, useLoad, useSave } from './ui';

export async function loadConfig(): Promise<PublicConfig> {
  const rows = (await ok(db.from('app_config').select('key, value'))) as { key: string; value: unknown }[];
  return sanitizeConfig(Object.fromEntries(rows.map((r) => [r.key, r.value])));
}
export const putConfig = (key: string, value: unknown) => ok(db.from('app_config').upsert({ key, value, updated_at: new Date().toISOString() }));

export function Settings() {
  const q = useLoad(async () => ({ config: await loadConfig(), terms: ((await ok(db.from('blocked_terms').select('term').order('term'))) as { term: string }[]).map((t) => t.term) }));
  return <><h1>App settings</h1><p className="muted">These reach phones the next time the app is opened. Nothing here needs a new release.</p>
    <Loaded q={q}>{(d) => <Form start={d.config} terms={d.terms} />}</Loaded></>;
}

const GATES: Record<PremiumFeature, string> = { removeAds: 'Hiding ads', themes: 'Extra card colors', advancedStats: 'Detailed stats', morePresets: 'More saved rule presets', deckTools: 'Changing a whole deck at once' };
const COLORS = { gold: ['Gold', '#D4AF37'], goldSoft: ['Soft gold', '#F5D77A'], background: ['Dark background', '#000000'], surface: ['Dark panels', '#141414'] } as const;

function Save({ onClick, label }: { onClick: () => Promise<unknown>; label: string }) {
  const { save, busy } = useSave();
  return <button className="primary" disabled={busy} onClick={() => save(onClick)}>{label}</button>;
}

function Form({ start, terms }: { start: PublicConfig; terms: string[] }) {
  const [c, set] = useState(start), [words, setWords] = useState(terms.join('\n'));
  const { save, busy } = useSave();
  const up = (p: Partial<PublicConfig>) => set({ ...c, ...p });
  return <>
    <Section title="Announcement" note="A short message on the home screen. Each player can dismiss it.">
      <Field label="Title"><input maxLength={80} value={c.announcement?.title ?? ''} onChange={(e) => up({ announcement: { id: '', title: e.target.value, body: c.announcement?.body ?? '' } })} /></Field>
      <Field label="Message"><textarea maxLength={400} rows={3} value={c.announcement?.body ?? ''} onChange={(e) => up({ announcement: { id: '', title: c.announcement?.title ?? '', body: e.target.value } })} /></Field>
      <div className="line"><Save label="Publish" onClick={() => putConfig('announcement', c.announcement?.title.trim() ? { ...c.announcement, title: c.announcement.title.trim(), id: Date.now().toString(36) } : {})} />
        <button disabled={busy} onClick={() => save(async () => { await putConfig('announcement', {}); up({ announcement: null }); }, 'Announcement removed')}>Remove</button></div>
    </Section>
    <Section title="Features">
      <Check label="Rooms" help="Off: only Quick Play works. Useful during maintenance." value={c.features.multiplayer} onChange={(multiplayer) => up({ features: { ...c.features, multiplayer } })} />
      <Check label="Sharing custom decks" value={c.features.deckSharing} onChange={(deckSharing) => up({ features: { ...c.features, deckSharing } })} />
      <Check label="Premium offer" help="Off: hides the Premium page. People who bought it keep it." value={c.features.premium} onChange={(premium) => up({ features: { ...c.features, premium } })} />
      <div className="grid"><Num label="Most players in a room" help="Tested up to 20." value={c.maxPlayers} min={2} max={100} onChange={(maxPlayers) => up({ maxPlayers })} />
        <Field label="Oldest app version allowed" help="Older versions are asked to update."><input value={c.minSupportedVersion} pattern="\d+\.\d+\.\d+" onChange={(e) => up({ minSupportedVersion: e.target.value })} /></Field></div>
      <Save label="Save features" onClick={async () => { if (!/^\d+\.\d+\.\d+$/.test(c.minSupportedVersion)) throw new Error('Write the version like 1.0.0'); await putConfig('features', c.features); await putConfig('maxPlayers', c.maxPlayers); await putConfig('minSupportedVersion', c.minSupportedVersion); }} />
    </Section>
    <Section title="What Premium includes" note="Ticked: needs Premium. Unticked: free for everyone. Prices are set in App Store Connect and Play Console.">
      {(Object.keys(GATES) as PremiumFeature[]).map((k) => <Check key={k} label={GATES[k]} value={c.premium[k]} onChange={(v) => up({ premium: { ...c.premium, [k]: v } })} />)}
      <Num label="Free saved presets" value={c.freePresetLimit} min={1} max={100} onChange={(freePresetLimit) => up({ freePresetLimit })} />
      <Save label="Save Premium" onClick={async () => { await putConfig('premium', c.premium); await putConfig('freePresetLimit', c.freePresetLimit); }} />
    </Section>
    <Section title="Default rules" note="What a new room starts with, and what Reset to Defaults returns to.">
      {RULE_GROUPS.map((g) => <fieldset key={g}><legend>{g}</legend><div className="grid">{RULE_KEYS.filter((k) => RULE_DEFS[k].group === g && (RULE_DEFS[k].when?.(c.defaultRules) ?? true)).map((k) => {
        const d = RULE_DEFS[k], v = c.defaultRules[k], put = (x: unknown) => up({ defaultRules: { ...c.defaultRules, [k]: x } as Rules });
        return d.type === 'bool' ? <Check key={k} label={d.label} value={v as boolean} onChange={put} />
          : d.type === 'enum' ? <Field key={k} label={d.label}><select value={v as string} onChange={(e) => put(e.target.value)}>{d.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></Field>
            : <Num key={k} label={`${d.label}${d.unit ? ` (${d.unit})` : ''}`} help={d.zero ? `0 = ${d.zero.toLowerCase()}` : undefined} value={v as number} min={d.min} max={d.max} onChange={put} />;
      })}</div></fieldset>)}
      <div className="line"><Save label="Save rules" onClick={() => putConfig('defaultRules', c.defaultRules)} /><button onClick={() => up({ defaultRules: DEFAULT_CONFIG.defaultRules })}>Use the original rules</button></div>
    </Section>
    <Section title="Colors" note="For the app’s own screens. The icon and store pictures need a release.">
      <div className="grid">{(Object.keys(COLORS) as (keyof typeof COLORS)[]).map((k) => <Field key={k} label={COLORS[k][0]}><input type="color" value={c.theme[k] ?? COLORS[k][1]} onChange={(e) => up({ theme: { ...c.theme, [k]: e.target.value.toUpperCase() } })} /></Field>)}</div>
      <div className="line"><Save label="Save colors" onClick={() => putConfig('theme', Object.fromEntries(Object.entries(c.theme).filter(([, v]) => isHex(v))))} /><button onClick={() => up({ theme: {} })}>Original colors</button></div>
    </Section>
    <Section title="Blocked words" note="One per line. Nicknames, shared decks and room cards that contain them are refused.">
      <Field label="Words"><textarea rows={8} value={words} onChange={(e) => setWords(e.target.value)} /></Field>
      <Save label="Save words" onClick={async () => {
        const next = [...new Set(words.split('\n').map((w) => w.trim().toLowerCase()).filter((w) => w.length >= 2))];
        const now = ((await ok(db.from('blocked_terms').select('term'))) as { term: string }[]).map((t) => t.term);
        const add = next.filter((w) => !now.includes(w)), gone = now.filter((w) => !next.includes(w));
        if (add.length) await ok(db.from('blocked_terms').insert(add.map((term) => ({ term }))));
        if (gone.length) await ok(db.from('blocked_terms').delete().in('term', gone));
        setWords(next.join('\n'));
      }} />
    </Section>
  </>;
}
