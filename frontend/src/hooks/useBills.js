import { useCallback, useEffect, useState } from 'react';
import { api } from '../services/api.js';

export function useBills(pollMs = 8000) {
  const [bills, setBills] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    const [b, s] = await Promise.all([api('bills/?today=1'), api('bills/summary/')]);
    if (b.ok && Array.isArray(b.data)) setBills(b.data);
    if (s.ok) setSummary(s.data);
    setLoading(false);
  }, []);

  useEffect(() => {
    reload();
    const t = setInterval(() => { if (!document.hidden) reload(); }, pollMs);
    return () => clearInterval(t);
  }, [reload, pollMs]);

  return { bills, summary, loading, reload };
}
