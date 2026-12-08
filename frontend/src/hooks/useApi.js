import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from '../services/api.js';

/**
 * Load a GET endpoint. Use this for any new page:
 *   const { data, loading, error, reload } = useApi('inventory/items/', { poll: 15000 });
 * Pass path = null to wait (for example until a form is valid).
 */
export function useApi(path, { poll = 0 } = {}) {
  const [state, setState] = useState({ data: null, loading: Boolean(path), error: '' });

  const load = useCallback(async () => {
    if (!path) return;
    const r = await api(path);
    setState((s) => ({ data: r.ok ? r.data : s.data, loading: false, error: r.ok ? '' : errorMessage(r.data) }));
  }, [path]);

  useEffect(() => {
    setState((s) => ({ ...s, loading: Boolean(path) }));
    load();
    if (!poll || !path) return undefined;
    const t = setInterval(() => { if (!document.hidden) load(); }, poll);
    return () => clearInterval(t);
  }, [load, path, poll]);

  return { ...state, reload: load };
}
