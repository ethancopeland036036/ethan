import { useState, type FormEvent } from 'react';
import { db, ok } from './api';
import { Field, useLoad, useSave } from './ui';

export function SignIn({ onDone, notice }: { onDone: () => void; notice?: string }) {
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [error, setError] = useState(notice ?? ''), [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    const r = await db.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (r.error) setError(r.error.status === 400 ? 'Wrong email or password.' : r.error.message); else onDone();
  };
  return <main className="gate"><form onSubmit={submit}><h1>The Podcast Game</h1><p className="muted">Owner sign-in</p>
    <Field label="Email"><input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
    <Field label="Password"><input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
    {error ? <p className="error" role="alert">{error}</p> : null}<button className="primary" disabled={busy}>Sign in</button></form></main>;
}

export function TwoStep({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const [code, setCode] = useState(''), [error, setError] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError('');
    const f = (await db.auth.mfa.listFactors()).data?.totp[0];
    const r = f ? await db.auth.mfa.challengeAndVerify({ factorId: f.id, code: code.replace(/\s/g, '') }) : { error: true };
    if (r.error) setError('That code did not work. Try the newest one.'); else onDone();
  };
  return <main className="gate"><form onSubmit={submit}><h1>Two-step code</h1><p className="muted">From your authenticator app.</p>
    <Field label="Six-digit code"><input inputMode="numeric" autoComplete="one-time-code" autoFocus required value={code} onChange={(e) => setCode(e.target.value)} /></Field>
    {error ? <p className="error" role="alert">{error}</p> : null}<button className="primary">Continue</button><button type="button" className="plain" onClick={onCancel}>Sign out</button></form></main>;
}

/** Turning on two-step verification. Once on, the database refuses this account without it. */
export function Security() {
  const q = useLoad(async () => ok(db.auth.mfa.listFactors()));
  const { save, busy } = useSave();
  const [setup, setSetup] = useState<{ id: string; qr: string; secret: string } | null>(null), [code, setCode] = useState('');
  const on = q.data?.totp.some((f) => f.status === 'verified');
  const start = () => save(async () => {
    for (const f of q.data?.all ?? []) if (f.status !== 'verified') await db.auth.mfa.unenroll({ factorId: f.id });
    const r = await ok(db.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Dashboard ${Date.now()}` }));
    setSetup({ id: r.id, qr: r.totp.qr_code, secret: r.totp.secret });
  }, 'Scan the code with your authenticator app');
  const confirm = () => save(async () => { await ok(db.auth.mfa.challengeAndVerify({ factorId: setup!.id, code })); setSetup(null); await q.load(); }, 'Two-step verification is on');
  return <><h1>Security</h1>
    <section><h2>Two-step verification</h2>
      {on ? <p>On. You need a code from your authenticator app each time you sign in.</p> : setup ? <>
        <img className="qr" src={setup.qr} alt="Code for your authenticator app" /><p>Or type this key: <code>{setup.secret}</code></p>
        <div className="line"><Field label="Six-digit code"><input inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} /></Field><button className="primary" disabled={busy} onClick={confirm}>Turn on</button></div>
      </> : <><p>Off. Turn this on before the app goes live: this dashboard controls what every player sees.</p><button className="primary" disabled={busy || !q.data} onClick={start}>Set up</button></>}
    </section></>;
}
