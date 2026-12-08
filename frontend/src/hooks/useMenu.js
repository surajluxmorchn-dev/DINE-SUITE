import { useCallback, useEffect, useState } from 'react';
import { api } from '../services/api.js';

// all: also return dishes that are switched off (waiter sees them greyed out, kitchen can switch them on)
export function useMenu({ all = false } = {}) {
  const [menu, setMenu] = useState([]);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    const r = await api(all ? 'menu/?all=1' : 'menu/');
    if (r.ok && Array.isArray(r.data)) setMenu(r.data);
    setLoading(false);
  }, [all]);

  useEffect(() => {
    reload();
    const timer = setInterval(() => { if (!document.hidden) reload(); }, 5000);
    return () => clearInterval(timer);
  }, [reload]);

  return { menu, loading, reload };
}
