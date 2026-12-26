import { useState } from 'react';
import { db, ok, type Report } from './api';
import { Dialog, Loaded, useLoad, useSave } from './ui';

const KIND = { player: 'Nickname', card: 'Card', deck: 'Shared deck', ad: 'Ad' } as const;
export function Reports() {
  const [all, setAll] = useState(false);
  const q = useLoad(async () => { let r = db.from('reports').select('*').order('created_at', { ascending: false }).limit(200); if (!all) r = r.eq('status', 'open'); return (await ok(r)) as Report[]; }, [all]);
  const { save, busy } = useSave();
  const [deck, setDeck] = useState<{ code: string; name: string; hidden: boolean; cards: { name: string }[] } | null>(null);
  const close = async (r: Report, status: Report['status']) => { await ok(db.from('reports').update({ status, resolved_at: new Date().toISOString() }).eq('id', r.id)); await q.load(); };
  // What "Take action" does depends on what was reported.
  const act = (r: Report) => save(async () => {
    if (r.kind === 'deck') await ok(db.from('shared_decks').delete().eq('code', r.target_id));
    if (r.kind === 'ad') await ok(db.from('ad_campaigns').update({ status: 'paused' }).eq('id', r.target_id));
    if (r.kind === 'player') { const term = r.content.trim().toLowerCase(); if (term.length >= 2) await ok(db.from('blocked_terms').upsert({ term }, { ignoreDuplicates: true })); }
    if (r.kind === 'card') await ok(db.from('identities').update({ active: false }).eq('name', r.content));
    await close(r, 'actioned');
  }, 'Done');
  const ACTION = { player: 'Block this nickname', card: 'Hide this card', deck: 'Delete this deck', ad: 'Pause this ad' } as const;
  return <><div className="head"><h1>Reports</h1><button onClick={() => setAll(!all)}>{all ? 'Show open only' : 'Show all'}</button></div>
    <Loaded q={q}>{(list) => list.length === 0 ? <p className="muted">Nothing waiting. Your policy promises a look within 24 hours.</p> : <div className="scroll"><table><thead><tr><th>What</th><th>Reason</th><th>Details</th><th>When</th><th><span className="sr">Actions</span></th></tr></thead><tbody>{list.map((r) => <tr key={r.id}>
      <td><small>{KIND[r.kind]}</small><br /><strong>{r.content || r.target_id}</strong></td><td>{r.reason.replace('_', ' ')}</td><td>{r.details}</td><td>{new Date(r.created_at).toLocaleString()}</td>
      <td className="actions">{r.kind === 'deck' ? <button onClick={() => void save(async () => { const d = await db.from('shared_decks').select('code, name, hidden, cards').eq('code', r.target_id).maybeSingle(); if (!d.data) throw new Error('This deck is already gone.'); setDeck(d.data); }, 'Opened')}>View deck</button> : null}
        {r.status === 'open' ? <><button className="danger" disabled={busy} onClick={() => act(r)}>{ACTION[r.kind]}</button><button disabled={busy} onClick={() => save(async () => { if (r.kind === 'deck') await ok(db.from('shared_decks').update({ hidden: false }).eq('code', r.target_id)); await close(r, 'dismissed'); }, 'Dismissed')}>Dismiss</button></> : <span className="muted">{r.status === 'actioned' ? 'Action taken' : 'Dismissed'}</span>}</td></tr>)}</tbody></table></div>}</Loaded>
    {deck ? <Dialog title={deck.name} onClose={() => setDeck(null)}><p className="muted">Code {deck.code}{deck.hidden ? '. Hidden until you decide.' : ''}</p><ul>{deck.cards.map((c, i) => <li key={i}>{c.name}</li>)}</ul></Dialog> : null}</>;
}
export function History() {
  const q = useLoad(async () => (await ok(db.from('audit_log').select('id, at, action, entity, entity_id').order('at', { ascending: false }).limit(200))) as { id: number; at: string; action: string; entity: string; entity_id: string }[]);
  return <><h1>History</h1><p className="muted">The last 200 changes made in this dashboard.</p><Loaded q={q}>{(l) => <div className="scroll"><table><thead><tr><th>When</th><th>Change</th><th>Item</th></tr></thead><tbody>{l.map((x) => <tr key={x.id}><td>{new Date(x.at).toLocaleString()}</td><td>{({ insert: 'Added', update: 'Changed', delete: 'Deleted' } as Record<string, string>)[x.action]} {x.entity.replace(/_/g, ' ')}</td><td>{x.entity_id}</td></tr>)}</tbody></table></div>}</Loaded></>;
}
