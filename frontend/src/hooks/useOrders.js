import { useCallback, useEffect, useState } from 'react';
import { api } from '../services/api.js';

// Orders live in Django/MySQL now. Waiter, kitchen and cashier all read the same
// list, which refreshes every few seconds so a status change shows up everywhere.
export function useOrders(pollMs = 5000) {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    const r = await api('orders/');
    if (r.ok && Array.isArray(r.data)) setOrders(r.data);
    setLoading(false);
  }, []);

  useEffect(() => {
    reload();
    const t = setInterval(() => { if (!document.hidden) reload(); }, pollMs);
    return () => clearInterval(t);
  }, [reload, pollMs]);

  // payload: { table, guests?, customerName?, items: [{ menuItem, qty }] }
  const add = async (payload) => {
    const r = await api('orders/', { method: 'POST', body: payload });
    if (r.ok) await reload();
    return r;
  };

  const setStatus = async (id, status) => {
    const r = await api(`orders/${id}/status/`, { method: 'POST', body: { status } });
    await reload();
    return r;
  };

  // any other action on an order: act('orders/5/serve/', {}) then refresh the list
  const act = async (path, body = {}, method = 'POST') => {
    const r = await api(path, { method, body });
    await reload();
    return r;
  };

  return { orders, loading, add, setStatus, act, reload };
}
