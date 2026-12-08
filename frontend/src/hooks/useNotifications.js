import { useCallback, useEffect, useState } from 'react';
import { api } from '../services/api.js';

export function useNotifications(pollMs = 6000) {
  const [data, setData] = useState({ unread: 0, items: [] });

  const reload = useCallback(async () => {
    const r = await api('notifications/');
    if (r.ok && Array.isArray(r.data?.items)) setData(r.data);
  }, []);

  useEffect(() => {
    reload();
    const t = setInterval(() => { if (!document.hidden) reload(); }, pollMs);
    return () => clearInterval(t);
  }, [reload, pollMs]);

  const markRead = async (ids) => {
    await api('notifications/', { method: 'POST', body: ids ? { ids } : {} });
    await reload();
  };

  return { ...data, markRead, reload };
}
