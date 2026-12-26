import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

export const Toast = createContext<(text: string, bad?: boolean) => void>(() => {});

/** Loads data, with loading and error states and a reload function. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [state, set] = useState<{ data?: T; error?: string }>({});
  const run = useRef(0);
  const load = useCallback(async () => {
    const id = ++run.current;
    try { const data = await fn(); if (id === run.current) set({ data }); } catch (e) { if (id === run.current) set({ error: (e as Error).message }); }
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load]);
  return { ...state, load };
}
export function Loaded<T>({ q, children }: { q: { data?: T; error?: string; load: () => void }; children: (d: T) => ReactNode }) {
  if (q.error) return <p className="error" role="alert">{q.error} <button onClick={q.load}>Try again</button></p>;
  if (q.data === undefined) return <p className="muted">Loading…</p>;
  return <>{children(q.data)}</>;
}

/** Runs a save, disables the button meanwhile and reports the result. */
export function useSave() {
  const toast = useContext(Toast);
  const [busy, setBusy] = useState(false);
  const save = async (fn: () => Promise<unknown>, done = 'Saved') => {
    setBusy(true);
    try { await fn(); toast(done); return true; } catch (e) { toast((e as Error).message, true); return false; } finally { setBusy(false); }
  };
  return { busy, save };
}

export const Field = ({ label, help, children }: { label: string; help?: string; children: ReactNode }) => <label className="field"><span>{label}</span>{children}{help ? <small>{help}</small> : null}</label>;
export const Check = ({ label, help, value, onChange }: { label: string; help?: string; value: boolean; onChange: (v: boolean) => void }) => <label className="check"><input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} /><span>{label}{help ? <small>{help}</small> : null}</span></label>;
export function Num({ label, help, value, min, max, onChange }: { label: string; help?: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => { setText(String(value)); }, [value]);
  return <Field label={label} help={help}><input type="number" min={min} max={max} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => { const n = Math.min(max, Math.max(min, Math.round(Number(text) || 0))); setText(String(n)); onChange(n); }} /></Field>;
}
export const Section = ({ title, note, children }: { title: string; note?: string; children: ReactNode }) => <section><h2>{title}</h2>{note ? <p className="muted">{note}</p> : null}{children}</section>;

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} onClose={onClose} aria-label={title}><header><h2>{title}</h2><button className="plain" onClick={() => ref.current?.close()}>Close</button></header>{children}</dialog>;
}
export const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
