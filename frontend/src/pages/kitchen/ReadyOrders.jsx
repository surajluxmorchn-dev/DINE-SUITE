// frontend/src/pages/kitchen/ReadyOrders.jsx
import './ReadyOrders.css';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, Bell, Check, ChefHat, ChevronDown, MoreVertical,
} from 'lucide-react';
import { useOrders } from '../../hooks/useOrders.js';
import { useApi } from '../../hooks/useApi.js';
import { api, errorMessage } from '../../services/api.js';
import { clock, STATIONS, where } from '../../utils/format.js';

const OPEN = ['new', 'accepted', 'preparing', 'ready'];
const TABS = [
  ['all', 'All Orders'],
  ['preparing', 'Preparing'],
  ['ready', 'Ready'],
  ['delayed', 'Delayed'],
];
const API_ORIGIN = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000').replace(/\/api\/?$/i, '').replace(/\/+$/, '');
const imageSrc = (src) => (src && (src.startsWith('http') ? src : `${API_ORIGIN}${src}`));

const tableText = (o) => (o.orderType === 'dine_in' && o.table ? `T${o.table}` : where(o));
const itemsOf = (o) => o.items.filter((i) => i.status !== 'cancelled');
const itemsText = (o) => itemsOf(o).map((i) => i.name).join(', ') || '—';
const isLate = (o, now) => o.status !== 'ready' && itemsOf(o).some((i) => (
  ['pending', 'preparing'].includes(i.status)
  && Math.floor((now - (i.startedAt || o.createdAt)) / 60000) > (i.targetMin || 10)
));
const readyLine = (o) => (o.orderType === 'dine_in'
  ? `Order #${o.kot} is ready for delivery to table ${tableText(o)}`
  : `Order #${o.kot} is ready for pickup`);

export default function ReadyOrders() {
  const { orders, loading, reload } = useOrders(4000);
  const { data: menu } = useApi('menu/?all=1');
  const [tab, setTab] = useState('all');
  const [section, setSection] = useState('all');
  const [now, setNow] = useState(Date.now());
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');
  const [focusId, setFocusId] = useState(null);
  const [menuAt, setMenuAt] = useState(null);
  const [noteErr, setNoteErr] = useState('');
  const [alertInfo, setAlertInfo] = useState(null);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!msg) return undefined;
    const t = setTimeout(() => setMsg(''), 4000);
    return () => clearTimeout(t);
  }, [msg]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') setMenuAt(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!menuAt) return undefined;
    const close = () => setMenuAt(null);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [menuAt]);

  const active = orders.filter((o) => OPEN.includes(o.status));
  const inProcess = active.filter((o) => o.status !== 'ready');
  const readyOrders = active
    .filter((o) => o.status === 'ready')
    .sort((a, b) => (b.readyAt || b.createdAt) - (a.readyAt || a.createdAt));
  const delayed = active.filter((o) => isLate(o, now));
  const latestReady = readyOrders[0] || null;
  const focus = readyOrders.find((o) => o.id === focusId) || latestReady;
  const menuMap = new Map((menu || []).map((m) => [m.id, m]));

  const counts = {
    all: active.length,
    preparing: inProcess.length,
    ready: readyOrders.length,
    delayed: delayed.length,
  };

  const visible = active.filter((o) => {
    if (tab === 'preparing' && o.status === 'ready') return false;
    if (tab === 'ready' && o.status !== 'ready') return false;
    if (tab === 'delayed' && !isLate(o, now)) return false;
    if (section !== 'all' && !itemsOf(o).some((i) => (i.station || 'main') === section)) return false;
    return true;
  }).sort((a, b) => a.createdAt - b.createdAt);

  const focusItem = focus ? itemsOf(focus)[0] : null;
  const focusImage = focusItem ? menuMap.get(focusItem.id)?.image : '';

  useEffect(() => {
    setNoteErr('');
    setAlertInfo(null);
  }, [focus?.id]);

  const sendAlert = async (order) => {
    if (!order || busy) return;
    setMenuAt(null);
    setErr('');
    setMsg('');
    setNoteErr('');
    setBusy(`notify-${order.id}`);
    const r = await api('notifications/', { method: 'POST', body: { orderId: order.id } });
    setBusy('');
    if (!r.ok) {
      const text = errorMessage(r.data);
      setErr(text);
      setNoteErr(text);
      return;
    }
    setFocusId(order.id);
    setAlertInfo({
      id: order.id,
      text: r.data?.waiter ? `Alert sent to ${r.data.waiter}` : 'Alert sent to the waiter',
      at: Date.now(),
    });
    setMsg(`Waiter notified for KOT #${order.kot}.`);
  };

  const markReady = async (order) => {
    if (!order || busy) return;
    if (order.onHold) { setMenuAt(null); setErr('This order is on hold. Resume it first.'); return; }
    setMenuAt(null);
    setErr('');
    setMsg('');
    setBusy(`ready-${order.id}`);
    const steps = ['new', 'accepted'].includes(order.status) ? ['preparing', 'ready'] : ['ready'];
    let failed = null;
    for (const status of steps) {
      const r = await api(`orders/${order.id}/status/`, { method: 'POST', body: { status } });
      if (!r.ok) { failed = r; break; }
    }
    await reload();
    setBusy('');
    if (failed) { setErr(errorMessage(failed.data)); return; }
    setFocusId(order.id);
    setMsg(`KOT #${order.kot} marked ready.`);
  };

  const openMenu = (e, order) => {
    if (menuAt?.order?.id === order.id) { setMenuAt(null); return; }
    const r = e.currentTarget.getBoundingClientRect();
    const width = 205;
    setMenuAt({
      order,
      top: Math.max(10, Math.min(r.bottom + 6, window.innerHeight - 150)),
      left: Math.max(10, Math.min(r.right - width, window.innerWidth - width - 10)),
    });
  };

  return (
    <div className="ro-page">
      <header className="ro-head">
        <div>
          <h1>Kitchen Order Ticket <span>(Ready Notification)</span></h1>
          <p>Watch every open ticket and alert the floor the moment a dish is ready.</p>
        </div>
      </header>

      {err && <div className="ro-alert is-error" role="alert">{err}</div>}
      {msg && <div className="ro-alert is-ok" role="status">{msg}</div>}

      <section className="ro-top">
        <div className="ro-stats" aria-label="Kitchen ticket summary">
          <div className="ro-stat is-total"><b>{counts.all}</b><span>Total Orders</span></div>
          <div className="ro-stat is-process"><b>{counts.preparing}</b><span>In process</span></div>
          <div className="ro-stat is-ready"><b>{counts.ready}</b><span>Ready</span></div>
          <div className="ro-stat is-delayed"><b>{counts.delayed}</b><span>Delayed</span></div>
        </div>

        {latestReady ? (
          <div className="ro-banner" role="status">
            <span className="ro-banner-check"><Check size={34} strokeWidth={2.6} /></span>
            <div>
              <b>Order #{latestReady.kot} is ready</b>
              <small>{tableText(latestReady)} · {itemsText(latestReady)}</small>
            </div>
          </div>
        ) : (
          <div className="ro-banner is-idle">
            <span className="ro-banner-check"><Bell size={28} /></span>
            <div>
              <b>No ready tickets yet</b>
              <small>Ready orders will be announced here.</small>
            </div>
          </div>
        )}
      </section>

      <div className="ro-toolbar">
        <div className="ro-tabs" role="tablist" aria-label="Filter tickets">
          {TABS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              className={`ro-tab is-${key} ${tab === key ? 'is-on' : ''}`}
              onClick={() => setTab(key)}
            >
              {label} <span>({counts[key]})</span>
            </button>
          ))}
        </div>
        <label className="ro-section">
          <select value={section} onChange={(e) => setSection(e.target.value)} aria-label="Filter by kitchen section">
            <option value="all">All Sections</option>
            {Object.entries(STATIONS).map(([key, label]) => (
              <option key={key} value={key}>{label}</option>
            ))}
          </select>
          <ChevronDown size={17} />
        </label>
      </div>

      {loading && !active.length ? (
        <div className="ro-state"><span className="ro-spinner" />Loading kitchen tickets...</div>
      ) : visible.length === 0 ? (
        <div className="ro-state">
          <span><ChefHat size={27} /></span>
          <h3>No tickets in this view</h3>
          <p>Switch the tab or section. New kitchen tickets appear automatically.</p>
        </div>
      ) : (
        <div className="ro-table-wrap">
          <table className="ro-table">
            <thead>
              <tr>
                <th>Orders #</th>
                <th>Table</th>
                <th>Items</th>
                <th>Status</th>
                <th>Time</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {visible.map((o) => (
                <tr
                  key={o.id}
                  className={`${focus?.id === o.id ? 'is-focus' : ''} ${o.status === 'ready' ? 'is-selectable' : ''}`}
                  onClick={() => { if (o.status === 'ready') setFocusId(o.id); }}
                >
                  <td>
                    <Link className="ro-kot" to={`/kitchen/ticket/${o.id}`}>#{o.kot}</Link>
                  </td>
                  <td className="ro-table-cell">{tableText(o)}</td>
                  <td className="ro-items">{itemsText(o)}</td>
                  <td>
                    <span className={`ro-pill is-${o.status === 'ready' ? 'ready' : 'preparing'}`}>
                      {o.status === 'ready' ? 'Ready' : 'Preparing'}
                    </span>
                  </td>
                  <td className="ro-time">{clock(o.createdAt)}</td>
                  <td className="ro-row-actions">
                    {o.status === 'ready' ? (
                      <div className="ro-notify">
                        <button
                          type="button"
                          className="ro-bell"
                          title={`Notify waiter for KOT #${o.kot}`}
                          aria-label={`Notify waiter for KOT #${o.kot}`}
                          disabled={Boolean(busy)}
                          onClick={() => sendAlert(o)}
                        >
                          <Bell size={18} />
                        </button>
                        <button
                          type="button"
                          className="ro-notify-text"
                          disabled={Boolean(busy)}
                          onClick={() => sendAlert(o)}
                        >
                          {busy === `notify-${o.id}` ? 'Sending...' : 'Notify'}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="ro-kebab"
                        aria-label={`Actions for KOT #${o.kot}`}
                        aria-expanded={menuAt?.order?.id === o.id}
                        onClick={(e) => openMenu(e, o)}
                      >
                        <MoreVertical size={19} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <section className="ro-note">
        <div className="ro-note-head">
          <Bell size={19} />
          <b>Ready Notification</b>
        </div>

        {focus ? (
          <>
            <button
              type="button"
              className="ro-note-order"
              onClick={() => setFocusId(focus.id)}
              title={`Focus KOT #${focus.kot}`}
            >
              <span className="ro-note-photo">
                {focusImage
                  ? <img src={imageSrc(focusImage)} alt="" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                  : <ChefHat size={30} />}
              </span>
              <span className="ro-note-copy">
                <b>Order #{focus.kot}</b>
                <span>{tableText(focus)} Ready</span>
              </span>
            </button>

            <div className="ro-note-split"><span /><em>Notify Waiter</em><span /></div>

            <button
              type="button"
              className="ro-send"
              disabled={Boolean(busy)}
              onClick={() => sendAlert(focus)}
            >
              {busy === `notify-${focus.id}` ? 'Sending alert...' : 'Send Alert'}
            </button>

            {alertInfo?.id === focus.id && (
              <div className="ro-note-ok" role="status">
                <Check size={14} /> {alertInfo.text} · {clock(alertInfo.at)}
              </div>
            )}
            {noteErr && <div className="ro-note-err" role="alert">{noteErr}</div>}
          </>
        ) : (
          <div className="ro-note-empty">No ready order selected. Mark a ticket ready to alert the waiter.</div>
        )}
      </section>

      {latestReady ? (
        <div className="ro-flash" role="status">
          <span>Kitchen : {readyLine(latestReady)}</span>
          <b>{clock(latestReady.readyAt || latestReady.createdAt)}</b>
        </div>
      ) : (
        <div className="ro-flash is-idle">Kitchen board is clear. New ready tickets are announced here.</div>
      )}

      {menuAt && (
        <>
          <div className="ro-menu-catch" onClick={() => setMenuAt(null)} />
          <div className="ro-menu" style={{ top: menuAt.top, left: menuAt.left }} role="menu">
            <button
              type="button"
              role="menuitem"
              disabled={Boolean(busy) || menuAt.order.onHold}
              onClick={() => markReady(menuAt.order)}
            >
              <Check size={15} /> Mark as Ready
            </button>
            <Link to={`/kitchen/ticket/${menuAt.order.id}`} role="menuitem" onClick={() => setMenuAt(null)}>
              <ArrowRight size={15} /> View Ticket
            </Link>
          </div>
        </>
      )}
    </div>
  );
}