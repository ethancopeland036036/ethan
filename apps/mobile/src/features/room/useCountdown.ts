import { useEffect, useState } from 'react';
import { useRoom } from './store';

/** Whole seconds until a server time, corrected for this phone's clock. null when there is no timer. */
export function useCountdown(iso: string | null | undefined): number | null {
  const offset = useRoom((s) => s.clockOffset);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!iso) return;
    setNow(Date.now());
    const h = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(h);
  }, [iso]);
  return iso ? Math.max(0, Math.ceil((Date.parse(iso) - now - offset) / 1000)) : null;
}
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
