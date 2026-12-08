import { useCallback, useEffect, useState } from 'react';
import { api } from '../services/api.js';

// Live floor. Status per table: available / occupied / billing_pending / reserved / cleaning / out_of_service
export function useTables(pollMs = 5000) {
  const [tables, setTables] = useState([]);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    const r = await api('tables/');
    if (r.ok && Array.isArray(r.data)) setTables(r.data);
    setLoading(false);
  }, []);

  useEffect(() => {
    reload();
    const t = setInterval(() => { if (!document.hidden) reload(); }, pollMs);
    return () => clearInterval(t);
  }, [reload, pollMs]);

  return { tables, loading, reload };
}
