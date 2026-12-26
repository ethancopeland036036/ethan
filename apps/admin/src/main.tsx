import { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { configured, db } from './api';
import { AdSettings, Campaigns } from './ads';
import { Security, SignIn, TwoStep } from './auth';
import { Categories, People } from './content';
import { History, Reports } from './reports';
import { Settings } from './settings';
import { Toast } from './ui';
import './style.css';

const PAGES = { campaigns: ['Campaigns', Campaigns], ads: ['Ad settings', AdSettings], reports: ['Reports', Reports], people: ['People', People], categories: ['Categories', Categories], settings: ['App settings', Settings], history: ['History', History], security: ['Security', Security] } as const;
type PageId = keyof typeof PAGES;
const here = (): PageId => { const h = location.hash.slice(1); return h in PAGES ? (h as PageId) : 'campaigns'; };

function App() {
  const [gate, setGate] = useState<'wait' | 'in' | 'code' | 'open'>('wait'), [notice, setNotice] = useState('');
  const [page, setPage] = useState<PageId>(here), [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const check = useCallback(async () => {
    const { data } = await db.auth.getSession();
    if (!data.session) return setGate('in');
    const level = (await db.auth.mfa.getAuthenticatorAssuranceLevel()).data;
    if (level?.nextLevel === 'aal2' && level.currentLevel !== 'aal2') return setGate('code');
    // This only decides what to draw. The database checks every read and write itself.
    const { data: rows } = await db.from('admins').select('user_id').eq('user_id', data.session.user.id);
    if (rows?.length) return setGate('open');
    await db.auth.signOut();
    setNotice('This account is not an administrator.');
    setGate('in');
  }, []);
  useEffect(() => { void check(); const h = () => setPage(here()); addEventListener('hashchange', h); const s = db.auth.onAuthStateChange((e) => { if (e === 'SIGNED_OUT') setGate('in'); }); return () => { removeEventListener('hashchange', h); s.data.subscription.unsubscribe(); }; }, [check]);
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(null), msg.bad ? 7000 : 3000); return () => clearTimeout(t); }, [msg]);
  if (!configured) return <main className="gate"><p>Set VITE_SUPABASE_URL and VITE_SUPABASE_KEY in apps/admin/.env.local, then start again.</p></main>;
  if (gate === 'wait') return null;
  if (gate === 'in') return <SignIn key={notice} notice={notice} onDone={() => void check()} />;
  if (gate === 'code') return <TwoStep onDone={() => void check()} onCancel={() => void db.auth.signOut()} />;
  const Page = PAGES[page][1];
  return <Toast.Provider value={(text, bad) => setMsg({ text, bad })}>
    <div className="shell"><nav aria-label="Pages"><strong>The Podcast Game</strong>{(Object.keys(PAGES) as PageId[]).map((k) => <a key={k} href={`#${k}`} aria-current={k === page ? 'page' : undefined}>{PAGES[k][0]}</a>)}<button className="plain" onClick={() => void db.auth.signOut()}>Sign out</button></nav><main><Page /></main></div>
    <div className={`toast${msg ? ' on' : ''}${msg?.bad ? ' bad' : ''}`} role="status" popover="manual" ref={(e) => { if (e && msg) { try { e.hidePopover(); e.showPopover(); } catch { /* not supported: still visible */ } } }}>{msg?.text}</div>
  </Toast.Provider>;
}
createRoot(document.getElementById('root')!).render(<App />);
